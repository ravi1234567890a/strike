/* VoxStrike Defuse: host side (runs inside the room core, i.e. on whichever
 * machine is hosting the LAN room).  Everything here patches the existing
 * game classes by prototype, so the minified game code stays untouched.
 *
 * Bundle names used (from the Vite build): PI = room, P0/DI = bot/human entity,
 * II = bot brain, Tl = default rules, rl = per-team loadout lists, x1 = damage,
 * El = view vector, M0 = projectile physics step, Is = tick rate.
 * `VXD` is the rules engine (src/rules/defuse-rules.mjs) wrapped by the builder.
 */
const VXH = (() => {
  const { CS: RULES, DefuseMatch, GRENADES, MIRAGE_SITES, siteAt } = VXD;
  const BIT_USE = 16384, BIT_C4 = 32768;           // spare button bits (12-13 are scope)
  const MOVE_MASK = 127;                            // movement/jump/duck/walk
  const ACT_MASK = fn.FIRE | fn.RELOAD | fn.MELEE | fn.HEAVY;
  const BUY_RADIUS = 32;                            // metres from your spawn
  const STATE_EVERY = 6;                            // ticks between state broadcasts (10 Hz)
  const PRICE = { vest: 650, vesthelm: 1000, helmOnly: 350, kit: RULES.kitPrice };

  Tl.mode = "defuse";
  Tl.teamSize = 5;                                  // Defuse fills both teams with bots to N v N

  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const killClass = (cfg) => {
    if (!cfg) return "rifle";
    if (cfg.category === "melee") return "knife";
    if (cfg.id === "awm") return "awp";
    if (cfg.id === "kriss-vector") return "p90";      // the P90 pays $300 in CS2, not the SMG $600
    if (cfg.id === "zeus") return "zeus";
    if (cfg.category === "shotgun") return cfg.id === "aa-12" ? "xm1014" : "shotgun";
    if (cfg.category === "smg") return "smg";
    return cfg.category || "rifle";
  };

  // ------------------------------------------------------------------ room
  const P = PI.prototype;
  const orig = {};
  for (const k of ["step", "runCmd", "respawn", "applyDamage", "receive", "setRules", "removeHuman",
                   "resetMatch", "setTeam", "broadcastRoster", "addHuman", "findTarget", "splash", "syncBots"]) orig[k] = P[k];

  P.dmOn = function () { return !!this.dm; };

  // Defuse: bots fill both sides up to teamSize v teamSize (5v5 like CS); TDM keeps the bot slider.
  P.syncBots = function () {
    if (this.rules.mode !== "defuse") return orig.syncBots.call(this);
    const n = Math.max(1, Math.min(5, this.rules.teamSize || 5));
    const keep = this.rules.botCount;
    this.rules.botCount = Math.max(0, 2 * n - this.humans.size);
    try { orig.syncBots.call(this); } finally { this.rules.botCount = keep; }
  };

  P.setRules = function (e) {
    const prev = this.rules.mode || "defuse";
    const mode = e && (e.mode === "dm" || e.mode === "defuse") ? e.mode : prev;
    const ts = Number(e && e.teamSize);
    const teamSize = Number.isFinite(ts) && ts >= 1 && ts <= 5 ? Math.round(ts) : (this.rules.teamSize || 5);
    this.rules = { ...D0(e, this.rules), mode, teamSize };
    this.syncBots();
    this.io.broadcast({ t: "rules", rules: this.rules });
    if (mode !== prev) this.dmModeChanged();
  };

  P.dmModeChanged = function () {
    this.dm = null;
    this.dmStopNades?.();
    if (this.rules.mode === "defuse") {
      for (const e of this.entities) e.dmFresh = true;
    } else {
      // Back to deathmatch: everyone alive at full health.
      this.io.broadcast({ t: "dm", off: true });
      for (const e of this.entities) { this._dmForce = true; this.respawn(e, true); this._dmForce = false; }
    }
  };

  P.removeHuman = function (e) {
    orig.removeHuman.call(this, e);
    if (this.dm) this.dmSyncPlayers();
    if (!this.humans.size) this.dm = null;
  };

  P.resetMatch = function (...a) {
    orig.resetMatch.apply(this, a);
    if (this.rules.mode === "defuse") { this.dm = null; for (const e of this.entities) e.dmFresh = true; }
  };

  P.broadcastRoster = function () {
    orig.broadcastRoster.call(this);
    if (this.dm) this.dmSyncPlayers();
  };

  P.setTeam = function (e, t) {
    const had = e.team;
    orig.setTeam.call(this, e, t);
    if (!this.dm || had === e.team) return;
    const p = this.dm.players.get(e.id);
    if (p) this.dm.setTeam(e.id, e.team);
    e.dmFresh = true;
    if (this.dm.phase !== "freeze" && e.alive) this.dmSilentKill(e);   // CS kills you for switching mid-round
    else if (p) this.dmReset(e, p, true);          // switched during freeze: new spawn, clean loadout
  };

  P.dmSilentKill = function (e) {
    e.alive = false; e.deadAt = this.time;
    this.dm?.killed(e.id, null, "rifle", [...e.pos]);
    this.io.broadcast({ t: "kill", a: 0, v: e.eid, head: false, flags: {}, score: this.scoreOf(e) });
  };

  P.respawn = function (e, t) {
    // In Defuse the round decides when you come back, not a timer.
    if (this.dm && this._dmAuto && !this._dmForce && !e.alive) return;
    return orig.respawn.call(this, e, t);
  };

  P.addHuman = function (...a) {
    const e = orig.addHuman.apply(this, a);
    if (e) e.dmFresh = true;
    return e;
  };

  // ------------------------------------------------------------- the match
  P.dmBegin = function () {
    const m = new DefuseMatch({ sites: MIRAGE_SITES });
    this.dm = m;
    this.dmEvents = [];
    this.dmHist = [];
    this.dmNext = 0;
    this.dmSyncPlayers();
    m.startRound();
    this.dmHandle(m.drain());
  };

  P.dmSyncPlayers = function () {
    const m = this.dm;
    if (!m) return;
    const ids = new Set();
    for (const e of this.entities) {
      ids.add(e.id);
      const p = m.players.get(e.id);
      if (!p) { const q = m.addPlayer(e.id, e.team); q.alive = e.alive; }
      else if (p.team !== e.team) m.setTeam(e.id, e.team);
    }
    for (const id of [...m.players.keys()]) if (!ids.has(id)) m.removePlayer(id);
  };

  /* Reset one entity for a new round.  Survivors keep gun and armour; the dead
   * (and everyone after halftime / a restart) go back to the default pistol. */
  P.dmReset = function (e, p, fresh) {
    const keep = e.alive && !fresh && !e.dmFresh;
    const armor = keep ? e.armor : 0, helmet = keep ? e.helmet : false;
    if (!e.bot && !keep) { e.slots[1] = null; e.slots[2] = null; }
    const oldCfg = e.cfg, oldMag = e.mag;
    this._dmForce = true;
    orig.respawn.call(this, e, true);
    this._dmForce = false;
    if (e.bot && keep && oldCfg) { e.cfg = oldCfg; e.mag = Math.max(oldMag || 0, 1); }
    e.armor = armor; e.helmet = helmet;
    e.c4Out = false; e.dmUseBit = false; e.dmUse = false;
    e.dmSpawn = [...e.pos];
    e.dmFresh = false;
    if (e.bot) this.dmBotBuy(e, p, keep);
    else this.io.send(e, { t: "inv", ...this.inventory(e) });
    p.alive = true;
  };

  P.dmRoundStart = function () {
    const m = this.dm;
    try { VXT.roundStart(this); } catch (e) { console.error("[bots] round plan", e); }
    const fresh = m.freshRound;   // first round of a half (or of an overtime half)
    this.drops.clear();
    this.world.resetBreakables();
    this.dmStopNades?.();
    this.io.broadcast({ t: "restart", quiet: 1 });   // clients reset effects/drops/breakables
    for (const e of this.entities) {
      const p = m.players.get(e.id);
      if (!p) continue;
      this.dmReset(e, p, fresh);
    }
    for (const e of this.entities) {
      if (e.brain) { e.brain.dmKey = null; e.brain.dmSite = null; }
    }
    this.dmPickBotSites();
    this.sendScores();
  };

  P.dmPickBotSites = function () {
    const m = this.dm, names = Object.keys(m.sites);
    const siteT = names[Math.random() * names.length | 0];
    // CTs split between the sites like a real CT setup (alternating, random start); Ts mostly stack one site.
    const cts = this.bots.filter((b) => b.team === "CT").sort(() => Math.random() - 0.5);
    const first = Math.random() * names.length | 0;
    cts.forEach((b, i) => { b.brain.dmSite = names[(first + i) % names.length]; });
    for (const b of this.bots) if (b.team === "T") b.brain.dmSite = Math.random() < 0.8 ? siteT : names[Math.random() * names.length | 0];
  };

  P.dmBotBuy = function (b, p, keep) {
    try { return VXT.buyBot(this, b, p, keep); } catch (e) { console.error("[bots] buy", e); }
    if (keep && b.cfg) { return; }
    const t = this.teams[b.team];
    const price = (id) => this.cfgOf(id)?.price ?? 0;
    const pistol = this.cfgOf(t.pistol);
    let cfg = pistol;
    const m = this.dm;
    const pistolRound = m.freshRound && !m.ot;
    if (!pistolRound) {
      const opts = t.botWeapons.map((id) => this.cfgOf(id)).filter((c) => c && c.enabled !== false && c.price <= p.money - 650)
        .sort((x, y) => y.price - x.price);
      if (opts.length) cfg = opts[Math.min(opts.length - 1, Math.random() < 0.25 ? 1 : 0)];
      else if (p.money >= 700) cfg = this.cfgOf(t.botWeapons.find((id) => price(id) <= p.money)) || pistol;
    }
    if (cfg.id !== t.pistol) p.money -= cfg.price;
    b.cfg = cfg; b.mag = cfg.stats.magazine; b.reloadUntil = 0;
    if (p.money >= 1000 && !pistolRound) { p.money -= 1000; b.armor = 100; b.helmet = true; }
    else if (p.money >= 650) { p.money -= 650; b.armor = 100; b.helmet = false; }
    if (b.team === "CT" && p.money >= 400 && Math.random() < 0.8) { p.money -= 400; p.hasKit = true; }
  };

  // ------------------------------------------------------------------ tick
  P.step = function () {
    if (!this.dm && (this.rules.mode || "defuse") === "defuse" && this.humans.size) this.dmBegin();
    this._dmAuto = true;
    orig.step.call(this);
    this._dmAuto = false;
    if (this.dm) this.dmTick();
  };

  P.dmUseNow = function (e) {
    const m = this.dm;
    if (!m || !e.alive || !e.dmUseBit) return false;
    if (m.phase === "live" && m.bomb.state === "carried" && m.bomb.carrier === e.id)
      return !!(e.c4Out && e.ms.onGround && siteAt(e.pos, m.sites));
    const p = m.players.get(e.id);
    if (m.phase === "planted" && p && p.team === "CT")
      return !!(e.ms.onGround && dist3(e.pos, m.bomb.pos) <= m.cfg.defuseReach);
    return false;
  };

  P.dmTick = function () {
    const m = this.dm;
    this.dmSyncPlayersLazy?.();
    const inputs = {};
    for (const e of this.entities) {
      if (!e.alive) continue;
      const p = m.players.get(e.id);
      if (!p) continue;
      let use;
      if (e.bot) use = !!e.brain.wantUse;
      else use = this.dmUseNow(e);
      e.dmUse = use;
      inputs[e.id] = { pos: [...e.pos], onGround: !!e.ms.onGround, use };
    }
    m.update(1 / Is, inputs);
    this.dmNadeTick?.(1 / Is);
    const ev = m.drain();
    if (ev.length) this.dmHandle(ev);
    if (this.tick % STATE_EVERY === 0 || ev.length) this.dmBroadcast(ev);
    if (this.tick % Is === 0) for (const h of this.humans.values()) this.dmSendMe(h);
    if (m.phase === "matchover") {
      this.dmOverAt = this.dmOverAt || this.time + 12;
      if (this.time > this.dmOverAt) { this.dmOverAt = 0; this.resetMatch(true); }
    }
  };

  P.dmBroadcast = function (ev = []) {
    // scoreboard extras: money / kit / bomb per entity, and the round history strip
    const pl = {};
    for (const e of this.entities) {
      const p = this.dm.players.get(e.id);
      if (p) pl[e.eid] = [p.money, p.hasKit ? 1 : 0, this.dm.bomb.carrier === e.id ? 1 : 0];
    }
    this.io.broadcast({ t: "dm", s: this.dm.snapshot(), ev, pl, hist: this.dmHist || [] });
  };

  P.dmSendMe = function (h) {
    const p = this.dm?.players.get(h.id);
    if (!p) return;
    this.io.send(h, {
      t: "dmme", money: p.money, kit: p.hasKit, nades: p.grenades,
      armor: Math.round(h.armor), helmet: !!h.helmet,
      bomb: this.dm.bomb.state === "carried" && this.dm.bomb.carrier === h.id,
      near: this.dmInBuyZone(h),
    });
  };

  P.dmInBuyZone = function (e) {
    return !!(e.dmSpawn && Math.hypot(e.pos[0] - e.dmSpawn[0], e.pos[2] - e.dmSpawn[2]) <= BUY_RADIUS);
  };

  P.dmHandle = function (events) {
    const m = this.dm;
    for (const ev of events) {
      switch (ev.type) {
        case "round_start":
          this.dmRoundStart();
          break;
        case "halftime":
          for (const e of this.entities) {
            e.team = e.team === "T" ? "CT" : "T";
            e.dmFresh = true;
            if (!e.bot) { e.loadout = this.cleanLoadout(e.team, e.loadout); e.slots[1] = e.slots[2] = e.slots[3] = null; }
          }
          this.broadcastRoster();
          break;
        case "round_end":
          (this.dmHist = this.dmHist || []).push([ev.winner, ev.reason]);
          if (ev.reason === "bomb") this.dmExplode();
          for (const h of this.humans.values()) this.dmSendMe(h);
          break;
        case "bomb_planted":
          for (const h of this.humans.values()) this.dmSendMe(h);
          break;
        case "bomb_dropped": case "bomb_pickup":
          for (const h of this.humans.values()) this.dmSendMe(h);
          break;
        default: break;
      }
    }
  };

  // CS-style falloff: ~500 damage at the bomb, gone by ~44 m (1750 units).
  P.dmExplode = function () {
    const m = this.dm, pos = m.bomb.pos;
    if (!pos) return;
    const sigma = 44 / 3;
    this.io.broadcast({ t: "boom", p: [pos[0], pos[1] + 0.2, pos[2]], r: 14, big: 1 });
    for (const e of this.entities) {
      if (!e.alive) continue;
      const d = dist3([e.pos[0], e.pos[1] + 1, e.pos[2]], pos);
      if (d > 44) continue;
      const dmg = 500 * Math.exp(-(d * d) / (2 * sigma * sigma));
      if (this.world.raycast([pos[0], pos[1] + 0.5, pos[2]], [0, 1, 0], 0.01)) { /* planted under geometry: still blast */ }
      this.applyDamage(e, "chest", dmg, { armorPenetration: 0.5 }, null, null, null, {}, null);
    }
  };

  // ---------------------------------------------------------- combat hooks
  P.applyDamage = function (e, part, dmg, info, att, cfg, dir, flags, at) {
    const was = e.alive;
    orig.applyDamage.call(this, e, part, dmg, info, att, cfg, dir, flags, at);
    if (this.dm && was && !e.alive) {
      this.dm.killed(e.id, att && att.id, killClass(cfg), [...e.pos]);
      const ev = this.dm.drain();
      if (ev.length) { this.dmHandle(ev); this.dmBroadcast(ev); }
      for (const h of this.humans.values()) this.dmSendMe(h);
    }
  };

  P.findTarget = function (e, t) {
    const r = orig.findTarget.call(this, e, t);
    if (!r || !this.smokes?.length) return r;
    const a = [e.pos[0], e.pos[1] + 1.6, e.pos[2]], b = [r.pos[0], r.pos[1] + 1.4, r.pos[2]];
    return this.dmSmoked(a, b) ? null : r;
  };

  // --------------------------------------------------------------- commands
  P.runCmd = function (e, t) {
    const m = this.dm;
    if (!m) return orig.runCmd.call(this, e, t);
    e.dmUseBit = !!(t.buttons & BIT_USE);
    const wasOut = e.c4Out;
    e.c4Out = !!(t.buttons & BIT_C4) && m.bomb.state === "carried" && m.bomb.carrier === e.id;
    if (e.c4Out !== wasOut) e.shooter.clear();
    let b = t.buttons;
    const frozen = m.phase === "freeze" || m.phase === "matchover";
    const lock = this.dmUseNow(e);
    if (frozen || lock) {
      const duck = b & 32;
      b &= ~MOVE_MASK;
      if (lock) b |= e.c4Out ? 32 : duck;       // the planter kneels (CS); a defuser may stay crouched
    }
    if (frozen || lock || e.c4Out || e.nadeOut) b &= ~ACT_MASK;
    e.reloading && (lock || e.c4Out) && (e.reloading = false);
    return orig.runCmd.call(this, e, b === t.buttons ? t : { ...t, buttons: b });
  };

  // -------------------------------------------------------------- purchases
  P.receive = function (e, t) {
    if (!this.dm) return orig.receive.call(this, e, t);
    switch (t.t) {
      case "buy": return;                 // old free-for-all buy menu
      case "dmbuy": return this.dmBuy(e, t);
      case "dmdrop": return this.dmDropBomb(e);
      case "nade": return this.dmThrow?.(e, t);
      default: return orig.receive.call(this, e, t);
    }
  };

  P.dmMsg = function (e, text) { this.io.send(e, { t: "dmmsg", text }); };

  /* G with the bomb out: toss it a metre ahead (short of walls), onto the floor. */
  P.dmDropBomb = function (e) {
    const m = this.dm;
    if (!m || !e.alive || m.bomb.state !== "carried" || m.bomb.carrier !== e.id) return;
    const yaw = e.yaw ?? (e.ms && e.ms.yaw) ?? 0;
    const dir = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const o = [e.pos[0], e.pos[1] + 0.9, e.pos[2]];
    let d = 1.9;
    try { const h = this.world.raycast(o, dir, 2.3); if (h) d = Math.max(0.15, h.t - 0.35); } catch {}
    const p = [o[0] + dir[0] * d, o[1], o[2] + dir[2] * d];
    try { const f = this.world.raycast(p, [0, -1, 0], 4); p[1] = f ? p[1] - f.t + 0.02 : e.pos[1]; } catch { p[1] = e.pos[1]; }
    if (m.dropBomb(e.id, p)) {
      e.c4Out = false;
      const ev = m.drain();
      if (ev.length) { this.dmHandle(ev); this.dmBroadcast(ev); }
    }
  };

  P.dmBuy = function (e, t) {
    const m = this.dm, p = m.players.get(e.id);
    if (!p || !e.alive) return;
    if (!m.buyOpen()) return this.dmMsg(e, "BUY TIME IS OVER");
    if (!this.dmInBuyZone(e)) return this.dmMsg(e, "YOU ARE NOT IN A BUY ZONE");
    const pay = (n) => { if (p.money < n) { this.dmMsg(e, "NOT ENOUGH MONEY"); return false; } p.money -= n; return true; };
    switch (String(t.k)) {
      case "gun": {
        const cfg = this.cfgOf(String(t.id));
        if (!cfg || cfg.enabled === false) return;
        const l = rl[e.team];
        const allowed = [...l.start, ...l.pistol, ...l.mid, ...l.rifle].includes(cfg.id);
        if (!allowed || cfg.slot === 3) return;
        const have = e.slots[cfg.slot];
        if (have && have.id === cfg.id) return this.dmMsg(e, "ALREADY CARRYING");
        if (!pay(cfg.price)) return;
        this.setSlot(e, cfg.slot, cfg.id);
        this.equip(e, cfg.slot);
        this.io.send(e, { t: "inv", ...this.inventory(e) });
        break;
      }
      case "vest": {
        if (e.armor >= 100) return this.dmMsg(e, "ALREADY WEARING ARMOR");
        if (!pay(PRICE.vest)) return;
        e.armor = 100; e.helmet = false; break;
      }
      case "vesthelm": {
        const upgrade = e.armor >= 100 && !e.helmet;
        if (e.armor >= 100 && e.helmet) return this.dmMsg(e, "ALREADY WEARING ARMOR");
        if (!pay(upgrade ? PRICE.helmOnly : PRICE.vesthelm)) return;
        e.armor = 100; e.helmet = true; break;
      }
      case "kit": {
        if (e.team !== "CT") return;
        if (p.hasKit) return this.dmMsg(e, "ALREADY HAVE A DEFUSE KIT");
        if (!m.buyKit(e.id)) return this.dmMsg(e, "NOT ENOUGH MONEY");
        break;
      }
      case "nade": {
        const type = String(t.id);
        if (!GRENADES[type]) return;
        if (!m.canCarryGrenade(p, type)) return this.dmMsg(e, "CANNOT CARRY ANY MORE");
        if (!m.buyGrenade(e.id, type)) return this.dmMsg(e, "NOT ENOUGH MONEY");
        break;
      }
      default: return;
    }
    this.dmSendMe(e);
  };

  return { BIT_USE, BIT_C4, MOVE_MASK, ACT_MASK, killClass };
})();
