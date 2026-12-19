// VoxStrike Defuse mode: rules engine (step 1).
// Pure logic, no rendering/networking. The host room core drives it each tick.
// Values follow CS2 Premier/Competitive (gamemode_competitive.cfg, weapons.vdata and Valve
// release notes up to the July 2025 update). Distances are metres (the map's world units).

export const CS = Object.freeze({
  // Timers (seconds)
  freezeTime: 15,         // mp_freezetime 15 (Valve matchmaking; tournaments use 20)
  buyTime: 20,            // buy window length after freeze ends
  roundTime: 115,         // 1:55
  bombTimer: 40,
  plantTime: 3.2,
  defuseTime: 10,
  defuseTimeKit: 5,
  roundEndDelay: 7,
  // Reach (metres)
  defuseReach: 1.6,       // ~62 units
  pickupReach: 1.0,       // walk over it
  // Match
  startMoney: 800,
  maxMoney: 16000,
  halfRounds: 12,
  winRounds: 13,
  // Economy
  winEliminate: 3250,
  winTimeCT: 3250,
  winBomb: 3500,          // bomb exploded (T) or defused (CT)
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
  lossStart: 1,           // mp_starting_losses 1: a lost pistol round pays $1,900
  plantLossBonus: 600,    // each T, bomb planted but round lost
  planterBonus: 300,
  defuserBonus: 300,
  teamKillPenalty: -300,
  ctKillAward: 50,        // every CT gets $50 for each T eliminated (July 2025 update)
  kitPrice: 400,
  // Overtime: MR3 (best of 6) with $10,000, sides switch after 3; repeats on 15-15, 18-18, ...
  overtime: true,
  otHalfRounds: 3,
  otStartMoney: 10000,
  // Utility
  smokeDuration: 18,
  molotovDuration: 7,
  grenadeLimitTotal: 4,
  flashLimit: 2,
  grenadeLimitEach: 1,
});

// Kill rewards by weapon class.
export const KILL_REWARD = Object.freeze({
  knife: 1500, smg: 600, p90: 300, shotgun: 900, xm1014: 600,
  rifle: 300, pistol: 300, sniper: 300, awp: 100, mg: 300,
  grenade: 300, zeus: 100,
});

export const GRENADES = Object.freeze({
  flash:      { price: 200, teams: ['T', 'CT'] },
  he:         { price: 300, teams: ['T', 'CT'] },
  smoke:      { price: 300, teams: ['T', 'CT'] },
  decoy:      { price: 50,  teams: ['T', 'CT'] },
  molotov:    { price: 400, teams: ['T'] },
  incendiary: { price: 500, teams: ['CT'] },
});

// Mirage bombsite volumes (metres, map coordinates).
// Derived from the map's site-textured floors and the nav graph, not from
// original entity data, so tune after a play-test.
export const MIRAGE_SITES = Object.freeze({
  A: { min: [5, 5.5, 18],   max: [23, 10, 35] },
  B: { min: [-35, 5.5, -42], max: [-19, 10, -26] },
});

export function siteAt(pos, sites = MIRAGE_SITES) {
  for (const [name, b] of Object.entries(sites)) {
    if (pos[0] >= b.min[0] && pos[0] <= b.max[0] &&
        pos[1] >= b.min[1] && pos[1] <= b.max[1] &&
        pos[2] >= b.min[2] && pos[2] <= b.max[2]) return name;
  }
  return null;
}

const other = t => (t === 'T' ? 'CT' : 'T');
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class DefuseMatch {
  constructor({ sites = MIRAGE_SITES, rng = Math.random, cfg = {} } = {}) {
    this.cfg = { ...CS, ...cfg };
    this.sites = sites;
    this.rng = rng;
    this.players = new Map();
    this.round = 0;                // rounds completed
    this.score = { T: 0, CT: 0 };
    this.lossIdx = { T: this.cfg.lossStart, CT: this.cfg.lossStart };
    this.ot = 0;                   // overtime period (0 = regulation)
    this.freshRound = false;       // first round of a half: everyone starts from the pistol
    this._switched = false;
    this.phase = 'idle';           // idle|freeze|live|planted|ended|matchover
    this.t = 0;                    // phase clock
    this.clock = 0;                // match clock (seconds), for short timers
    this.liveElapsed = 0;
    this.winner = null;
    this.reason = null;
    this.bomb = { state: 'none', carrier: null, pos: null, site: null };
    this.plant = null;             // { id, progress }
    this.defuse = null;            // { id, progress, need }
    this.events = [];
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  addPlayer(id, team) {
    const p = {
      id, team, money: this.cfg.startMoney, alive: true, hasKit: false,
      grenades: { flash: 0, he: 0, smoke: 0, decoy: 0, molotov: 0, incendiary: 0 },
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (this.plant && this.plant.id === id) this.plant = null;
    if (this.defuse && this.defuse.id === id) this.defuse = null;
    if (this.bomb.state === 'carried' && this.bomb.carrier === id) {
      // Hand the bomb to another living terrorist; otherwise it is gone this round.
      const next = this.alive('T')[0];
      this.bomb = next ? { state: 'carried', carrier: next.id, pos: null, site: null }
                       : { state: 'none', carrier: null, pos: null, site: null };
    }
  }

  setTeam(id, team) {
    const p = this.players.get(id);
    if (!p || p.team === team) return;
    p.team = team;
    if (this.bomb.state === 'carried' && this.bomb.carrier === id) this.removePlayer(id), this.players.set(id, p);
    if (this.defuse && this.defuse.id === id) this.defuse = null;
  }

  list(team) { return [...this.players.values()].filter(p => !team || p.team === team); }
  alive(team) { return this.list(team).filter(p => p.alive); }
  addMoney(p, n) { p.money = Math.max(0, Math.min(this.cfg.maxMoney, p.money + n)); }

  startRound() {
    this.round++;
    this.freshRound = this.round === 1 || this._switched;
    this._switched = false;
    this.phase = 'freeze';
    this.t = this.cfg.freezeTime;
    this.liveElapsed = 0;
    this.winner = this.reason = null;
    this.plant = this.defuse = null;
    for (const p of this.players.values()) p.alive = true;
    const ts = this.alive('T');
    this.bomb = { state: 'none', carrier: null, pos: null, site: null };
    if (ts.length) {
      const c = ts[Math.floor(this.rng() * ts.length) % ts.length];
      this.bomb = { state: 'carried', carrier: c.id, pos: null, site: null };
    }
    this.emit('round_start', { round: this.round });
  }

  roundClock() { return this.phase === 'live' ? this.cfg.roundTime - this.liveElapsed : null; }
  buyOpen() {
    if (this.phase === 'freeze') return true;
    return this.phase === 'live' && this.liveElapsed < this.cfg.buyTime;
  }

  // ---- purchases -------------------------------------------------------
  buyKit(id) {
    const p = this.players.get(id);
    if (!p || !p.alive || p.team !== 'CT' || p.hasKit) return false;
    if (!this.buyOpen() || p.money < this.cfg.kitPrice) return false;
    p.money -= this.cfg.kitPrice; p.hasKit = true; return true;
  }

  grenadeCount(p) { return Object.values(p.grenades).reduce((a, b) => a + b, 0); }

  canCarryGrenade(p, type) {
    const g = GRENADES[type];
    if (!g || !g.teams.includes(p.team)) return false;
    if (this.grenadeCount(p) >= this.cfg.grenadeLimitTotal) return false;
    const lim = type === 'flash' ? this.cfg.flashLimit : this.cfg.grenadeLimitEach;
    // Molotov and incendiary share one slot in CS.
    const held = (type === 'molotov' || type === 'incendiary')
      ? p.grenades.molotov + p.grenades.incendiary : p.grenades[type];
    return held < lim;
  }

  buyGrenade(id, type) {
    const p = this.players.get(id);
    if (!p || !p.alive || !this.buyOpen() || !this.canCarryGrenade(p, type)) return false;
    const price = GRENADES[type].price;
    if (p.money < price) return false;
    p.money -= price; p.grenades[type]++; return true;
  }

  // ---- combat results --------------------------------------------------
  killed(victimId, killerId, weaponClass, victimPos = null) {
    const v = this.players.get(victimId);
    if (!v || !v.alive || !['freeze', 'live', 'planted'].includes(this.phase)) return;
    v.alive = false;
    v.hasKit = false;
    for (const k of Object.keys(v.grenades)) v.grenades[k] = 0;
    if (this.defuse && this.defuse.id === victimId) this.defuse = null;
    if (this.plant && this.plant.id === victimId) this.plant = null;
    if (this.bomb.state === 'carried' && this.bomb.carrier === victimId) {
      this.bomb = { state: 'dropped', carrier: null, pos: victimPos, site: null };
      this.emit('bomb_dropped', { id: victimId });
    }
    if (v.team === 'T' && this.cfg.ctKillAward) {
      for (const c of this.list('CT')) this.addMoney(c, this.cfg.ctKillAward);
    }
    const k = killerId && this.players.get(killerId);
    if (k && k.id !== v.id) {
      this.addMoney(k, k.team === v.team ? this.cfg.teamKillPenalty : (KILL_REWARD[weaponClass] ?? 300));
    }
    this.emit('kill', { victim: victimId, killer: killerId });
  }

  // ---- per-tick update -------------------------------------------------
  // inputs[id] = { pos:[x,y,z], onGround:boolean, use:boolean }
  update(dt, inputs = {}) {
    this.clock += dt;
    if (this.phase === 'freeze') {
      this.pickupBomb(inputs);
      this.t -= dt;
      if (this.t <= 0) { this.phase = 'live'; this.liveElapsed = -this.t; this.t = 0; this.emit('round_live'); }
      return;
    }
    if (this.phase === 'ended') {
      this.t -= dt;
      if (this.t <= 0) this.afterRound();
      return;
    }
    if (this.phase === 'live') {
      this.liveElapsed += dt;
      this.pickupBomb(inputs);
      this.updatePlant(dt, inputs);
      if (this.phase !== 'live') return;
      if (this.checkElimination()) return;
      if (this.liveElapsed >= this.cfg.roundTime) this.endRound('CT', 'time');
      return;
    }
    if (this.phase === 'planted') {
      this.t -= dt;
      this.updateDefuse(dt, inputs);
      if (this.phase !== 'planted') return;
      if (this.alive('CT').length === 0) { this.endRound('T', 'eliminated'); return; }
      if (this.t <= 0) this.endRound('T', 'bomb');
    }
  }

  // G with the bomb in hand: it lands at pos; the dropper cannot take it back for a moment.
  dropBomb(id, pos) {
    if (this.bomb.state !== 'carried' || this.bomb.carrier !== id) return false;
    if (this.phase !== 'freeze' && this.phase !== 'live') return false;
    if (this.plant && this.plant.id === id) this.plant = null;
    this.bomb = { state: 'dropped', carrier: null, pos: [...pos], site: null, dropBy: id, dropAt: this.clock };
    this.emit('bomb_dropped', { id, manual: true });
    return true;
  }

  pickupBomb(inputs) {
    if (this.bomb.state !== 'dropped') return;
    for (const p of this.alive('T')) {
      if (p.id === this.bomb.dropBy && this.clock - this.bomb.dropAt < 1.5) continue;
      const inp = inputs[p.id];
      if (inp && dist(inp.pos, this.bomb.pos) <= this.cfg.pickupReach) {
        this.bomb = { state: 'carried', carrier: p.id, pos: null, site: null };
        this.emit('bomb_pickup', { id: p.id });
        return;
      }
    }
  }

  updatePlant(dt, inputs) {
    if (this.bomb.state !== 'carried') { this.plant = null; return; }
    const id = this.bomb.carrier, p = this.players.get(id), inp = inputs[id];
    const ok = p && p.alive && inp && inp.use && inp.onGround && siteAt(inp.pos, this.sites);
    if (!ok) { this.plant = null; return; }
    if (!this.plant) { this.plant = { id, progress: 0 }; this.emit('plant_start', { id }); }
    this.plant.progress += dt;
    if (this.plant.progress >= this.cfg.plantTime) {
      const site = siteAt(inp.pos, this.sites);
      this.bomb = { state: 'planted', carrier: null, pos: [...inp.pos], site };
      this.plant = null;
      this.phase = 'planted';
      this.t = this.cfg.bombTimer;
      this.addMoney(p, this.cfg.planterBonus);
      p.planted = true;
      this.emit('bomb_planted', { id, site });
    }
  }

  updateDefuse(dt, inputs) {
    // Keep the current defuser while they stay valid; otherwise pick a new one.
    const valid = p => {
      const inp = inputs[p.id];
      return p.alive && inp && inp.use && inp.onGround &&
        dist(inp.pos, this.bomb.pos) <= this.cfg.defuseReach;
    };
    if (this.defuse) {
      const p = this.players.get(this.defuse.id);
      if (!valid(p)) { this.emit('defuse_abort', { id: this.defuse.id }); this.defuse = null; }
    }
    if (!this.defuse) {
      const c = this.alive('CT').find(valid);
      if (c) {
        const need = c.hasKit ? this.cfg.defuseTimeKit : this.cfg.defuseTime;
        this.defuse = { id: c.id, progress: 0, need };
        this.emit('defuse_start', { id: c.id, need });
      }
    }
    if (this.defuse) {
      this.defuse.progress += dt;
      if (this.defuse.progress >= this.defuse.need) {
        const d = this.players.get(this.defuse.id);
        this.addMoney(d, this.cfg.defuserBonus);
        this.bomb.state = 'defused';
        this.defuse = null;
        this.endRound('CT', 'defuse');
      }
    }
  }

  checkElimination() {
    const ct = this.alive('CT').length, t = this.alive('T').length;
    if (ct === 0 && this.list('CT').length) { this.endRound('T', 'eliminated'); return true; }
    if (t === 0 && this.list('T').length && this.bomb.state !== 'planted') {
      this.endRound('CT', 'eliminated'); return true;
    }
    return false;
  }

  // ---- round end & economy --------------------------------------------
  lossPayout(team) {
    return Math.min(this.cfg.lossBase + this.cfg.lossStep * this.lossIdx[team], this.cfg.lossMax);
  }

  endRound(winner, reason) {
    if (this.phase === 'ended') return;
    const loser = other(winner);
    const planted = ['planted', 'defused', 'exploded'].includes(this.bomb.state);
    if (reason === 'bomb') this.bomb.state = 'exploded';
    const winPay = reason === 'bomb' || reason === 'defuse' ? this.cfg.winBomb
      : reason === 'time' ? this.cfg.winTimeCT : this.cfg.winEliminate;
    for (const p of this.list(winner)) this.addMoney(p, winPay);
    const loss = this.lossPayout(loser);
    for (const p of this.list(loser)) {
      // Surviving Ts get nothing when the clock runs out with no plant.
      let pay = (reason === 'time' && loser === 'T' && p.alive) ? 0 : loss;
      if (loser === 'T' && planted) pay += this.cfg.plantLossBonus;
      this.addMoney(p, pay);
    }
    this.lossIdx[loser] = Math.min(this.lossIdx[loser] + 1, 4);
    this.lossIdx[winner] = Math.max(this.lossIdx[winner] - 1, 0);
    this.score[winner]++;
    this.winner = winner; this.reason = reason;
    this.phase = 'ended';
    this.t = this.cfg.roundEndDelay;
    this.plant = this.defuse = null;
    this.emit('round_end', { winner, reason, score: { ...this.score } });
  }

  // Rounds needed to win: 13 in regulation, then 16, 19, ... in each overtime.
  winTarget() { return this.cfg.winRounds + this.cfg.otHalfRounds * this.ot; }

  afterRound() {
    const c = this.cfg, need = this.winTarget(), reg = 2 * c.halfRounds;
    if (this.score.T >= need || this.score.CT >= need) {
      this.phase = 'matchover'; this.emit('match_over', { score: { ...this.score } }); return;
    }
    if (this.round === c.halfRounds) this.halftime(false);
    else if (this.round >= reg) {
      if (!c.overtime) { this.phase = 'matchover'; this.emit('match_over', { score: { ...this.score }, draw: true }); return; }
      const k = this.round - reg, per = 2 * c.otHalfRounds;
      if (k % per === 0) this.overtime(k / per + 1);
      else if (k % per === c.otHalfRounds) this.halftime(true);
    }
    this.startRound();
  }

  // Start of an overtime period: same sides, everyone gets the overtime money.
  overtime(n) {
    this.ot = n;
    for (const p of this.players.values()) p.money = this.cfg.otStartMoney;
    this.lossIdx = { T: this.cfg.lossStart, CT: this.cfg.lossStart };
    this.emit('overtime', { ot: n, score: { ...this.score } });
  }

  halftime(ot = false) {
    for (const p of this.players.values()) {
      p.team = other(p.team);
      p.money = ot ? this.cfg.otStartMoney : this.cfg.startMoney;
      p.hasKit = false;
      for (const k of Object.keys(p.grenades)) p.grenades[k] = 0;
    }
    this.score = { T: this.score.CT, CT: this.score.T };
    this.lossIdx = { T: this.cfg.lossStart, CT: this.cfg.lossStart };
    this._switched = true;
    this.emit('halftime', { score: { ...this.score }, ot });
  }

  // Compact, serialisable state for network snapshots / HUD.
  snapshot() {
    return {
      phase: this.phase, round: this.round, ot: this.ot, need: this.winTarget(),
      t: this.t, roundClock: this.roundClock(), score: { ...this.score },
      bomb: { state: this.bomb.state, pos: this.bomb.pos, site: this.bomb.site, carrier: this.bomb.carrier },
      plant: this.plant && { ...this.plant, need: this.cfg.plantTime },
      defuse: this.defuse && { ...this.defuse },
      winner: this.winner, reason: this.reason, buyOpen: this.buyOpen(),
    };
  }
}
