/* VoxStrike Defuse: client side (HUD, input rules, buy menu, net handlers).
 * Viewmodels / models / sounds live in client-fx.js and are reached via VXF.
 * Bundle names used: EI = game, WS = HUD, Tb/Ce = input, _I = prediction,
 * nI = net client, sI = session, QS buy menu, ue = settings, Et/lt = getElementById,
 * rt(tag, class, text) = DOM helper, yu(n) = price text, x0(cfg) = weapon icon.
 */
const VXC = (() => {
  const { siteAt, MIRAGE_SITES, CS: RULES, GRENADES } = VXD;
  const BIT_USE = 16384, BIT_C4 = 32768, MOVE = 127;
  const S = {
    on: false,            // Defuse mode is active in this room
    snap: null,           // last dm snapshot from the host
    at: 0,                // performance.now() when it arrived
    me: { money: 0, kit: false, nades: {}, armor: 0, helmet: false, bomb: false },
    c4Out: false,
    nadeOut: false,
    nadeSel: null,
    msgs: [],
    lastBeep: 0,
  };
  let game = null;

  const kb = () => ue.get("keybinds");
  const net = () => game && game.session && game.session.net;
  const myId = () => net() && net().id;
  const phase = () => (S.on && S.snap ? S.snap.phase : null);

  // Live clock: the host sends the phase clock 10x/s; interpolate between.
  const since = () => (performance.now() - S.at) / 1000;
  function clockLeft() {
    const s = S.snap;
    if (!s) return 0;
    if (s.phase === "live") return Math.max(0, (s.roundClock ?? 0) - since());
    if (s.phase === "freeze" || s.phase === "planted" || s.phase === "ended") return Math.max(0, s.t - since());
    return 0;
  }

  // ----------------------------------------------------- locks (shared rules)
  const isFrozen = () => S.on && (phase() === "freeze" || phase() === "matchover");
  function useHeld() {
    if (!Ce.enabled) return false;
    const k = kb();
    return Ce.down.has(k.use) || (S.c4Out && Ce.down.has(k.fire));
  }
  /* Mirrors Room.dmUseNow on the host: while true you may not move, shoot,
   * reload or swap weapons (planting / defusing). */
  function usingNow() {
    if (!S.on || !S.snap || !game.player.alive || !useHeld()) return false;
    const ms = game.player.ms, snap = S.snap;
    if (snap.phase === "live" && S.me.bomb && S.c4Out) return !!(ms.onGround && siteAt(ms.pos, MIRAGE_SITES));
    if (snap.phase === "planted" && game.player.team === "CT" && snap.bomb.pos) {
      const b = snap.bomb.pos;
      return !!(ms.onGround && Math.hypot(ms.pos[0] - b[0], ms.pos[1] - b[1], ms.pos[2] - b[2]) <= RULES.defuseReach);
    }
    return false;
  }
  const busyNow = () => S.on && (usingNow() || isFrozen());

  const WEAPON_ACTIONS = new Set(["fire", "altFire", "reload", "inspect", "drop"]);
  const SWITCH_ACTIONS = new Set(["slot1", "slot2", "slot3", "lastWeapon", "nextWeapon", "prevWeapon"]);
  function blocked(name) {
    if (!S.on || !game) return false;
    if (WEAPON_ACTIONS.has(name)) return isFrozen() || usingNow() || S.c4Out || S.nadeOut;
    if (SWITCH_ACTIONS.has(name)) return usingNow();
    return false;
  }
  const isDown = Tb.prototype.isDown, pressed = Tb.prototype.pressed;
  Tb.prototype.isDown = function (n) { return blocked(n) ? false : isDown.call(this, n); };
  Tb.prototype.pressed = function (n) { return blocked(n) ? false : pressed.call(this, n); };

  const buttons = _I.prototype.buttons;
  _I.prototype.buttons = function () {
    let b = buttons.call(this);
    if (!S.on) return b;
    if (busyNow()) {
      const duck = b & 32;
      b &= ~MOVE;
      if (usingNow()) b |= S.c4Out ? 32 : duck;   // mirror the host: kneel to plant, keep crouch to defuse
    }
    if (S.c4Out) b |= BIT_C4;
    if (useHeld()) b |= BIT_USE;
    return b;
  };

  // --------------------------------------------------------------- DOM + CSS
  const css = `
#dm{position:fixed;inset:0;pointer-events:none;z-index:40;font-family:Stratum2,'Barlow Semi Condensed',system-ui,sans-serif;color:#eef2f6;text-shadow:0 1px 3px #000a}
#dm .banner{position:absolute;left:50%;top:22%;transform:translateX(-50%);font-size:44px;font-weight:800;letter-spacing:.12em;opacity:0;transition:opacity .25s;text-align:center;white-space:nowrap}
#dm .banner small{display:block;font-size:18px;letter-spacing:.2em;font-weight:600;opacity:.85;margin-top:4px}
#dm .banner.on{opacity:1}
#dm .banner.T{color:#f2b13a}#dm .banner.CT{color:#6fb4ff}
#dm .prog{position:absolute;left:50%;top:44%;transform:translateX(-50%);width:300px;opacity:0;transition:opacity .12s}
#dm .prog.on{opacity:1}
#dm .prog .lbl{text-align:center;font-weight:700;letter-spacing:.18em;font-size:15px;margin-bottom:6px}
#dm .prog .bar{height:10px;background:#0009;border:1px solid #fff5;border-radius:2px;overflow:hidden}
#dm .prog .bar i{display:block;height:100%;width:0;background:#f2a01c}
#dm .prog.def .bar i{background:#6fb4ff}
#dm .money{position:absolute;left:22px;bottom:150px;font-size:26px;font-weight:800;color:#8fd46b;letter-spacing:.04em}
#dm .money small{display:block;font-size:13px;font-weight:600;color:#cfd6dd;letter-spacing:.14em;margin-top:2px}
#dm .gear{position:absolute;left:22px;bottom:120px;font-size:13px;letter-spacing:.14em;font-weight:700;color:#cfd6dd}
#dm .gear b{color:#f2a01c;font-weight:800}
#dm .timer{position:absolute;left:50%;top:78px;transform:translateX(-50%);font-size:15px;font-weight:700;letter-spacing:.2em;opacity:0}
#dm .timer.on{opacity:1}
#dm .timer.hot{color:#ff5a4d}
#dm .hint{position:absolute;left:50%;bottom:210px;transform:translateX(-50%);font-size:15px;letter-spacing:.14em;font-weight:700;opacity:0;transition:opacity .15s;text-align:center}
#dm .hint.on{opacity:1}
#dm .flash{position:absolute;inset:0;background:#fff;opacity:0}
#dm .msgs{position:absolute;left:50%;bottom:260px;transform:translateX(-50%);text-align:center;font-weight:700;letter-spacing:.14em;font-size:15px;color:#ff8a7a}
#bm .bm-cols{grid-template-columns:repeat(5,minmax(0,1fr))}
#dm .final{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:520px;background:#0b0d11e8;border:1px solid #ffffff1a;padding:26px 34px 22px;text-align:center;display:none;letter-spacing:.12em}
#dm .final.on{display:block}
#dm .final h1{margin:0;font-size:15px;font-weight:700;letter-spacing:.32em;color:#9aa3ad}
#dm .final h2{margin:10px 0 4px;font-size:40px;font-weight:800}
#dm .final h2.T{color:#f2b13a}#dm .final h2.CT{color:#6fb4ff}
#dm .final .fs{font-size:56px;font-weight:800;margin:4px 0 14px;font-variant-numeric:tabular-nums}
#dm .final .fs .T{color:#f2b13a}#dm .final .fs .CT{color:#6fb4ff}#dm .final .fs i{font-style:normal;color:#5d646d;margin:0 18px}
#dm .final .mvp{font-size:14px;color:#d9dee5;margin-bottom:12px}#dm .final .mvp b{color:#ffd76a}
#dm .final .next{font-size:12px;color:#8a929b}
#scoreboard.vx .sb-hist{display:flex;gap:2px;padding:6px 14px 8px;background:#0c0e12d9;align-items:center}
#scoreboard.vx .sb-hist span{width:18px;height:18px;display:grid;place-items:center;font-size:11px;font-weight:800;color:#0b0d11;border-radius:2px}
#scoreboard.vx .sb-hist span.T{background:#e5b25d}#scoreboard.vx .sb-hist span.CT{background:#7db3e8}
#scoreboard.vx .sb-hist span.e{background:#ffffff14}
#scoreboard.vx .sb-hist span.half{width:2px;background:#ffffff55;margin:0 4px;border-radius:0}
#scoreboard.vx td.money{color:#a6e86c}
#scoreboard.vx td.st{font-size:12px;letter-spacing:.1em;color:#ffd76a}
#scoreboard.vx tr.dead td{opacity:.45}
#bm .bm-col h3{display:flex;gap:8px;align-items:center;margin:0 0 4px;font-size:14px;letter-spacing:.2em}
#bm .bm-item{height:clamp(54px,10.5vh,78px)}
#bm .bm-item .bm-glyph{position:absolute;left:0;right:0;top:14%;font-size:26px;line-height:1.3;width:auto}
#bm .bm-col.nade .bm-item .cnt{position:absolute;right:6px;bottom:3px;font-size:13px;font-weight:700;color:#f2a01c}
#bm .bm-item.poor{opacity:.45}
#bm .bm-item.gone{opacity:.35;pointer-events:none}
#bm .bm-note{grid-column:1/-1;text-align:center;letter-spacing:.14em;font-size:13px;opacity:.8;margin-top:8px}
#bm .bm-glyph{display:inline-block;width:46px;text-align:center;font-weight:800;opacity:.9}
`;
  const root = { el: null };
  function buildDom() {
    if (root.el) return;
    const st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "dm";
    d.innerHTML = `
<div class="banner" id="dm-banner"></div>
<div class="timer" id="dm-timer"></div>
<div class="prog" id="dm-prog"><div class="lbl" id="dm-prog-l"></div><div class="bar"><i id="dm-prog-b"></i></div></div>
<div class="hint" id="dm-hint"></div>
<div class="msgs" id="dm-msgs"></div>
<div class="money" id="dm-money"></div>
<div class="gear" id="dm-gear"></div>
<div class="flash" id="dm-flash"></div>
<div class="final" id="dm-final"></div>`;
    document.body.appendChild(d);
    root.el = d;
    for (const id of ["banner", "timer", "prog", "prog-l", "prog-b", "hint", "msgs", "money", "gear", "flash", "final"]) root[id] = d.querySelector("#dm-" + id);
  }

  let bannerT = 0;
  function banner(text, sub = "", team = "") {
    buildDom();
    root.banner.className = "banner on " + team;
    root.banner.innerHTML = text + (sub ? `<small>${sub}</small>` : "");
    clearTimeout(bannerT);
    bannerT = setTimeout(() => root.banner.classList.remove("on"), 3500);
  }
  function toast(text) {
    buildDom();
    root.msgs.textContent = text;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (root.msgs.textContent = ""), 1600);
  }

  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  // ------------------------------------------------------------ net handlers
  const REASON = {
    eliminated: "ENEMY ELIMINATED", time: "TIME RAN OUT", bomb: "THE BOMB EXPLODED", defuse: "THE BOMB HAS BEEN DEFUSED",
  };
  // ------------------------------------------------------- announcer (browser text-to-speech)
  // The sound pack has no announcer lines, so the CS ones are spoken by the browser's voice.
  ru.audio.announcer = true;
  try {
    const raw = JSON.parse(localStorage.getItem(np) || "null");
    const a = raw && raw.audio;
    ue.data.audio.announcer = a && typeof a.announcer === "boolean" ? a.announcer : true;
  } catch { ue.data.audio.announcer = true; }
  ZS.audio.push(["announcer", "Announcer voice", "toggle", { desc: "\u201cBomb has been planted\u201d, \u201cTerrorists win\u201d\u2026 spoken by the browser's text-to-speech voice." }]);
  let voicePick = null;
  function pickVoice() {
    if (voicePick !== null) return voicePick;
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    if (!vs.length) return null;
    const en = vs.filter((v) => /^en(-|_|$)/i.test(v.lang));
    // the natural / neural / network voices sound far less robotic than the built-in offline ones
    const pref = [/natural|neural/i, /online/i, /Google (US|UK) English/i, /Samantha|Aria|Jenny|Guy|Daniel|Alex|Karen|Serena/i, /en-US/i, /en-GB/i];
    for (const re of pref) { const v = en.find((x) => re.test(x.name)) || (re.source.startsWith("en-") ? en.find((x) => re.test(x.lang)) : null); if (v) return (voicePick = v); }
    return (voicePick = en[0] || vs[0] || null);
  }
  const voiceQ = [];
  // Recorded lines win when present: assets/audio/announcer/<name>.mp3. Otherwise the browser voice.
  const CLIPS = { "Bomb has been planted.": "bomb_planted", "Bomb has been defused.": "bomb_defused", "Terrorists win.": "terrorists_win", "Counter-Terrorists win.": "counter_terrorists_win" };
  function speak(text, vol) {
    try {
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1; u.pitch = 1; u.volume = vol;
      const v = pickVoice(); if (v) u.voice = v;
      speechSynthesis.speak(u);
      voiceQ.push(text);
    } catch {}
  }
  function voice(text) {
    try {
      const a = ue.get("audio");
      if (!a.announcer) return;
      const vol = Math.min(1, (a.master ?? 1) * (a.effects ?? 1));
      if (vol < 0.02) return;
      const key = CLIPS[text];
      if (key && ye.ctx) {
        const path = "announcer/" + key + ".mp3";
        Promise.resolve(ye.loadSample(path)).then((buf) => {
          if (buf) { ye.playSample([path], { volume: 1.2, rateJitter: 0 }); voiceQ.push(text + " [recorded]"); } else speak(text, vol);
        }, () => speak(text, vol));
      } else speak(text, vol);
    } catch {}
  }

  function onEvent(ev) {
    const me = myId();
    switch (ev.type) {
      case "round_start":
        S.c4Out = false; S.nadeOut = false;
        VXF.reset();
        game.hud.setRoster(game.bots.entities, game.player);
        banner(`ROUND ${S.snap ? S.snap.round : ""}`, "BUY TIME", "");
        break;
      case "round_live":
        VXF.beep("live");
        banner("GO!", "", "");
        break;
      case "plant_start":
        if (ev.id === me) VXF.plantStart();
        break;
      case "bomb_planted":
        VXF.planted(S.snap.bomb.pos, ev.id === me);
        game.hud.notice(`THE BOMB HAS BEEN PLANTED · SITE ${ev.site}`);
        banner("BOMB PLANTED", `SITE ${ev.site}`, "T");
        voice("Bomb has been planted.");
        S.c4Out = false;
        break;
      case "bomb_dropped": VXF.dropped(S.snap.bomb.pos); game.hud.notice("THE BOMB HAS BEEN DROPPED"); break;
      case "bomb_pickup": VXF.pickedUp(); if (ev.id === me) game.hud.notice("YOU PICKED UP THE BOMB"); break;
      case "defuse_start": if (ev.id === me) VXF.defuseStart(ev.need); break;
      case "defuse_abort": if (ev.id === me) VXF.defuseStop(false); break;
      case "round_end": {
        const w = ev.winner;
        VXF.roundEnd(ev.reason);
        banner(w === "T" ? "TERRORISTS WIN" : "COUNTER-TERRORISTS WIN", REASON[ev.reason] || "", w);
        if (ev.reason === "defuse") voice("Bomb has been defused.");
        voice(w === "T" ? "Terrorists win." : "Counter-Terrorists win.");
        S.c4Out = false;
        game.updateScores();
        break;
      }
      case "halftime":
        banner("SIDES SWITCHED", ev.ot ? "OVERTIME HALFTIME \u00b7 $10,000" : "HALFTIME", "");
        break;
      case "overtime":
        banner("OVERTIME", `First to ${13 + 3 * (ev.ot || 1)} \u00b7 everyone starts with $10,000`, "");
        break;
      case "match_over": {
        const s = ev.score;
        showFinal(ev);
        break;
      }
      default: break;
    }
  }

  // ------------------------------------------------- radar: the bomb (Terrorists' view, like CS)
  const radarUpdate = XS.prototype.update;
  XS.prototype.update = function (dt, me, ents) {
    radarUpdate.call(this, dt, me, ents);
    try {
      if (!S.on || !S.snap || this.pending !== 0 || me.team !== "T") return;
      const b = S.snap.bomb;
      let pos = null, carried = false;
      if (b.state === "dropped" || b.state === "planted") pos = b.pos;
      else if (b.state === "carried") {
        const pl = S.pl || {};
        const c = ents.find((e) => e.alive && e !== me && e.eid != null && pl[e.eid] && pl[e.eid][2]);
        if (c) { pos = c.pos; carried = true; }
      }
      if (!pos) return;
      const cv = this.canvas, sz = cv.width, o = sz / 2, l = o / qS;
      const sn = Math.sin(me.yaw), cs_ = Math.cos(me.yaw), h = me.pos[0], u = me.pos[2];
      let x = ((pos[0] - h) * cs_ - (pos[2] - u) * sn) * l, y = ((pos[0] - h) * sn + (pos[2] - u) * cs_) * l;
      const E = Math.hypot(x, y), w = o * 0.88;
      if (E > w) { x *= w / E; y *= w / E; }
      const c2 = cv.getContext("2d");
      const k = sz / 220, bx = o + x + (carried ? 7 * k : 0), by = o + y - (carried ? 7 * k : 0);
      const pulse = b.state === "planted" ? 0.6 + 0.4 * Math.abs(Math.sin(performance.now() / 260)) : 1;
      c2.save();
      c2.globalAlpha = pulse;
      c2.fillStyle = b.state === "planted" ? "#ff3b30" : "#ff9f1a";
      c2.strokeStyle = "#1a1a1a"; c2.lineWidth = 1.5 * k;
      c2.beginPath(); c2.rect(bx - 6 * k, by - 4 * k, 12 * k, 8 * k); c2.fill(); c2.stroke();
      c2.fillStyle = "#1a1a1a"; c2.font = `800 ${Math.round(6 * k)}px Arial,sans-serif`; c2.textAlign = "center"; c2.textBaseline = "middle";
      c2.fillText("C4", bx, by + 0.3 * k);
      c2.restore();
    } catch {}
  };

  // ------------------------------------------------- CS-style scoreboard
  const GLYPH = { eliminated: "\u2620", time: "\u23F1", bomb: "\u2739", defuse: "\u2702" };
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sbOrig = WS.prototype.scoreboard;
  WS.prototype.scoreboard = function (open, list, me) {
    const el = lt("scoreboard");
    if (!S.on || !S.snap) { el && el.classList.remove("vx"); return sbOrig.call(this, open, list, me); }
    el.classList.toggle("hidden", !open);
    if (!open) return;
    el.classList.add("vx");
    const snap = S.snap, myTeam = game.player.team, pl = S.pl || {};
    const head = el.querySelector(".sb-head span");
    if (head) head.textContent = `MIRAGE \u00B7 DEFUSE \u00B7 ROUND ${Math.min(snap.round, 24)}`;
    const meEid = game.session.net && game.session.net.eid;
    let html = "";
    const hist = S.hist || [];
    html += '<div class="sb-hist">';
    for (let r = 0; r < 24; r++) {
      if (r === 12) html += '<span class="half"></span>';
      const h = hist[r];
      html += h ? `<span class="${h[0]}" title="${esc(REASON[h[1]] || "")}">${GLYPH[h[1]] || ""}</span>` : '<span class="e"></span>';
    }
    html += "</div>";
    for (const team of ["CT", "T"]) {
      const rows = list.filter((l) => l.team === team).sort((a, b) => (b.kills || 0) - (a.kills || 0) || (a.deaths || 0) - (b.deaths || 0));
      html += `<div class="sb-team ${team}"><span>${team === "T" ? "TERRORISTS" : "COUNTER-TERRORISTS"}</span><span>${snap.score[team] || 0}</span></div>`;
      html += "<table><thead><tr><th>PLAYER</th><th>MONEY</th><th>K</th><th>D</th><th>HS%</th><th></th></tr></thead><tbody>";
      for (const l of rows) {
        const eid = l === me ? meEid : l.eid;
        const info = pl[eid] || [];
        const hs = l.kills ? Math.round((l.headshots || 0) / l.kills * 100) : 0;
        const mine = team === myTeam;                      // CS only shows your own team's money
        const st = !l.alive ? "DEAD" : mine && info[2] ? "C4" : mine && info[1] ? "KIT" : "";
        html += `<tr class="${l === me ? "me" : ""} ${l.alive ? "" : "dead"}"><td><img class="pfp sb-pfp" src="${md(l.name)}" alt="">${esc(l === me ? l.name + " (you)" : l.name)}</td>`
          + `<td class="money">${mine && info[0] != null ? "$" + info[0].toLocaleString("en-US") : ""}</td><td>${l.kills || 0}</td><td>${l.deaths || 0}</td><td>${hs}%</td><td class="st">${st}</td></tr>`;
      }
      html += "</tbody></table>";
    }
    if (html !== this._vxBoard) { this._vxBoard = html; lt("sb-body").innerHTML = html; this._board = null; }
  };

  // ------------------------------------------------- match end screen
  function showFinal(ev) {
    buildDom();
    const s = ev.score, w = s.T > s.CT ? "T" : "CT";
    let mvp = null;
    try { for (const p of game.bots.entities) if (p && p.name && (!mvp || (p.kills || 0) > (mvp.kills || 0))) mvp = p; } catch {}
    root.final.innerHTML = `<h1>MATCH OVER</h1><h2 class="${w}">${w === "T" ? "TERRORISTS WIN" : "COUNTER-TERRORISTS WIN"}</h2>`
      + `<div class="fs"><span class="CT">${s.CT}</span><i>:</i><span class="T">${s.T}</span></div>`
      + (mvp ? `<div class="mvp">MVP &nbsp;<b>${esc(mvp.name)}</b> &nbsp;${mvp.kills || 0} kills</div>` : "")
      + `<div class="next">A NEW MATCH STARTS IN A FEW SECONDS</div>`;
    root.final.classList.add("on");
    S.final = true;
  }
  function hideFinal() { if (root.final) root.final.classList.remove("on"); S.final = false; }

  const listen = nI.prototype.listen;
  nI.prototype.listen = function (h) {
    const restart = h.restart;
    h.restart = (m) => { if (m.quiet) { game.resetMatchQuiet(); return; } S.snap = null; restart(m); };
    h.dm = (m) => {
      if (m.off) { S.on = false; S.snap = null; hideAll(); return; }
      S.on = true; S.snap = m.s; S.at = performance.now();
      if (m.pl) S.pl = m.pl;
      if (m.hist) S.hist = m.hist;
      if (S.final && m.s.round === 1 && m.s.phase === "freeze") hideFinal();
      for (const ev of m.ev || []) onEvent(ev);
      VXF.sync(S);
    };
    h.dmme = (m) => {
      const wasBomb = S.me.bomb;
      S.me = m;
      if (!m.bomb) { S.c4Out = false; }
      if (m.bomb && !wasBomb) game.hud.notice("YOU HAVE THE BOMB · PRESS 5");
      if (game.overlay === "buy") game.buyMenu.open(game.player.team);
    };
    h.dmmsg = (m) => { VXF.beep("deny"); toast(m.text); };
    h.dmflash = (m) => VXF.flashed(m);
    h.nadeNew = (m) => VXF.nadeNew(m);
    h.nadeBoom = (m) => VXF.nadeBoom(m);
    h.fireOut = (m) => VXF.nades.fireOut?.(m);
    return listen.call(this, h);
  };

  function hideAll() {
    if (!root.el) return;
    root.prog.classList.remove("on"); root.timer.classList.remove("on"); root.hint.classList.remove("on");
    root.money.textContent = ""; root.gear.textContent = ""; hideFinal();
    const hm = lt("hud-money"); if (hm) hm.textContent = "$16,000";      // Team DM: money never runs out
    VXF.reset();
  }

  // --------------------------------------------------------------- the frame
  const sessionLeave = sI.prototype.leave;
  sI.prototype.leave = function () { S.on = false; S.snap = null; S.me = { money: 0, kit: false, nades: {}, bomb: false }; S.c4Out = S.nadeOut = false; hideAll(); return sessionLeave.call(this); };

  // Quiet per-round reset (no "MATCH RESTARTED" notice).
  EI.prototype.resetMatchQuiet = function () {
    this.effects.clear(); this.drops.clear(); this.map.world.resetBreakables();
  };

  const frame = EI.prototype.frame;
  EI.prototype.frame = function (dt) {
    game = this;
    // Own clock: the game's dt can be zero or negative when it is driven by the background timer.
    const nowMs = performance.now();
    const myDt = Math.min(0.1, Math.max(0, (nowMs - (this._vxT || nowMs)) / 1000));
    this._vxT = nowMs;
    if (root.el) root.el.style.visibility = this.overlay === "buy" ? "hidden" : "";
    if (this.state === "playing" && S.on) {
      buildDom();
      const outNow = !!(S.c4Out || S.nadeOut || VXF.defusing());
      // the gun comes back after a grenade / C4 / kit: play its draw animation like a normal weapon switch
      const W = this.weapons;
      if (this._vxWasOut && !outNow && this.player.alive && W && W.currentSlot && performance.now() - (this._vxEquipAt || 0) > 250) {
        try { this._vxEquipAt = performance.now(); W.switchTo(W.currentSlot, true); } catch (e) { console.error("[equip]", e); }
      }
      this._vxWasOut = outNow;
      this.vmGroup.visible = this.player.alive && !outNow && !this._vmHidden;
      this.hudTick(myDt);
      VXF.frame(myDt, S, this);
    } else if (root.el) {
      VXF.hideVm?.();
    }
    // The game's loop mixes requestAnimationFrame timestamps with performance.now() (its background
    // timer), so its dt is often NEGATIVE on slow machines: animations stall and the viewmodel draw timer
    // runs backwards, parking the gun ~1.7 m below the screen.  Drive the game with one steady clock.
    const w = this.weapons;
    if (w && !(w.drawT >= 0)) w.drawT = 0;
    const steady = Math.min(0.05, myDt);
    this._dt = steady;
    return frame.call(this, steady);
  };

  EI.prototype.hudTick = function (dt) {
    const snap = S.snap, p = this.player;
    if (!snap) return;
    const alive = p.alive;
    // timer line under the clock
    const left = clockLeft();
    let tl = "";
    if (snap.phase === "freeze") tl = `FREEZE TIME ${Math.ceil(left)}`;
    else if (snap.phase === "planted") tl = `BOMB ${mmss(left)}`;
    root.timer.textContent = tl;
    root.timer.classList.toggle("on", !!tl);
    root.timer.classList.toggle("hot", snap.phase === "planted" && left < 10);
    // money / gear
    const hm = lt("hud-money"), mt = "$" + (S.me.money ?? 0).toLocaleString("en-US");
    if (hm.textContent !== mt) hm.textContent = mt;
    root.money.innerHTML = "";
    const nades = Object.entries(S.me.nades || {}).filter(([, n]) => n > 0).map(([k, n]) => `${k.toUpperCase()}${n > 1 ? "×" + n : ""}`);
    root.gear.innerHTML = alive ? [S.me.bomb ? "<b>5</b> C4" : "", nades.length ? `<b>4</b> ${nades.join(" ")}` : ""].filter(Boolean).join("&nbsp;&nbsp;·&nbsp;&nbsp;") : "";
    // progress
    const me = myId();
    let pg = null;
    if (snap.plant && snap.plant.id === me) pg = { f: snap.plant.progress + since(), n: snap.plant.need, l: "PLANTING BOMB", c: "" };
    else if (snap.defuse && snap.defuse.id === me) pg = { f: snap.defuse.progress + since(), n: snap.defuse.need, l: "DEFUSING", c: "def" };
    if (pg) {
      root.prog.className = "prog on " + pg.c;
      root["prog-l"].textContent = pg.l;
      root["prog-b"].style.width = Math.min(100, (pg.f / pg.n) * 100) + "%";
    } else root.prog.classList.remove("on");
    // hints
    let hint = "";
    if (alive && snap.phase === "planted" && p.team === "CT" && snap.bomb.pos) {
      const b = snap.bomb.pos, d = Math.hypot(p.ms.pos[0] - b[0], p.ms.pos[1] - b[1], p.ms.pos[2] - b[2]);
      if (d <= RULES.defuseReach + 0.4 && !pg) hint = `HOLD ${la(kb().use)} TO DEFUSE${S.me.kit ? "" : " · NO KIT"}`;
    } else if (alive && S.me.bomb && snap.phase === "live") {
      if (!S.c4Out) { if (siteAt(p.ms.pos, MIRAGE_SITES)) hint = "PRESS 5 TO EQUIP THE BOMB"; }
      else if (!pg) hint = siteAt(p.ms.pos, MIRAGE_SITES) ? "HOLD FIRE TO PLANT" : "YOU MUST BE ON A BOMBSITE";
    }
    root.hint.textContent = hint;
    root.hint.classList.toggle("on", !!hint);
    // buy window ended while the menu is open
    if (this.overlay === "buy" && !snap.buyOpen) this.resume();
  };

  // Top bar: round clock and wins instead of kill counts.
  const setClock = WS.prototype.setClock;
  WS.prototype.setClock = function (t) {
    if (!S.on || !S.snap) return setClock.call(this, t);
    const sn = S.snap, left = clockLeft();
    let n;
    if (sn.phase === "live") n = mmss(left);
    else if (sn.phase === "freeze") n = mmss(left);
    else if (sn.phase === "planted") n = "\u2622";
    else n = mmss(Math.max(0, (sn.roundClock ?? 0)));
    if (this._clock !== n) { this._clock = n; lt("hud-time").textContent = n; }
    lt("hud-time").style.color = sn.phase === "planted" ? "#ff5a4d" : "";
  };
  const updateScores = EI.prototype.updateScores;
  EI.prototype.updateScores = function () {
    if (!S.on || !S.snap) return updateScores.call(this);
    this.hud.setScores(S.snap.score.T, S.snap.score.CT);
  };
  const deathTimer = WS.prototype.deathTimer;
  WS.prototype.deathTimer = function (t) {
    if (!S.on) return deathTimer.call(this, t);
    lt("death-timer").textContent = S.snap && S.snap.phase !== "ended" ? "YOU WILL RETURN NEXT ROUND" : "NEXT ROUND STARTING…";
  };
  // Dead players keep looking at where they died, no scoreboard changes needed.

  // ------------------------------------------------------------ keys (4 / 5 / G)
  let suppressDrop = 0;
  const wrapDrops = () => {
    const d = game && game.drops;
    if (!d || d.vxWrapped) return;
    d.vxWrapped = true;
    const throwHeld = d.throwHeld.bind(d);
    d.throwHeld = (...a) => (performance.now() < suppressDrop ? undefined : throwHeld(...a));
  };
  setInterval(wrapDrops, 1000);
  window.addEventListener("keydown", (e) => {
    if (!game || !S.on || game.state !== "playing" || game.overlay || !Ce.enabled || Ce.capture || e.repeat) return;
    if (!game.player.alive) return;
    if (usingNow()) return;
    if (e.code === "Digit5") {
      if (S.me.bomb) { S.c4Out = !S.c4Out; S.nadeOut = false; VXF.equipC4(S.c4Out); }
      else toast("YOU DO NOT HAVE THE BOMB");
    } else if (e.code === kb().drop && S.c4Out && S.me.bomb) {
      // G with the bomb in hand drops the bomb (not the gun behind it)
      Ce.pressedCodes && Ce.pressedCodes.delete(e.code);
      suppressDrop = performance.now() + 250;
      S.c4Out = false; VXF.equipC4(false);
      game.session.net && game.session.net.send("dmdrop", {});
    } else if (e.code === "Digit4") {
      VXF.cycleNade(S);
    } else if (S.c4Out || S.nadeOut) {
      const k = kb();
      if ([k.slot1, k.slot2, k.slot3, k.lastWeapon].includes(e.code)) {
        S.c4Out = false; S.nadeOut = false; VXF.equipC4(false); VXF.hideNade?.();
        // go to the weapon that was asked for, with its draw animation (the game blocks weapon keys while a grenade is out)
        try {
          const g = game, W = g && g.weapons, want = e.code === k.slot1 ? 1 : e.code === k.slot2 ? 2 : e.code === k.slot3 ? 3 : (W && (W.lastSlot || W.currentSlot));
          if (W && g.player && g.player.alive && W.slots && W.slots[want]) { g._vxEquipAt = performance.now(); W.switchTo(want, true); }
        } catch {}
      }
    }
  });
  window.addEventListener("wheel", () => {
    if (S.on && (S.c4Out || S.nadeOut) && !usingNow()) { S.c4Out = false; S.nadeOut = false; VXF.equipC4(false); VXF.hideNade?.(); }
  }, { passive: true });

  // ------------------------------------------------------------- buy menu
  const openOverlay = EI.prototype.openOverlay;
  EI.prototype.openOverlay = function (name) {
    if (name === "buy" && S.on && S.snap && !S.snap.buyOpen) { this.hud.notice("BUY TIME IS OVER"); return; }
    return openOverlay.call(this, name);
  };

  const COLS = [
    ["PISTOLS", (l) => [...l.start, ...l.pistol].map((id) => ({ k: "gun", id }))],
    ["MID-TIER", (l) => l.mid.map((id) => ({ k: "gun", id }))],
    ["RIFLES", (l) => l.rifle.map((id) => ({ k: "gun", id }))],
    ["EQUIPMENT", (_l, team) => [
      { k: "vest", id: "vest", name: "Kevlar Vest", price: 650, glyph: "\u25A4" },
      { k: "vesthelm", id: "vesthelm", name: "Kevlar + Helmet", price: 1000, glyph: "\u25A3" },
      ...(team === "CT" ? [{ k: "kit", id: "kit", name: "Defuse Kit", price: RULES.kitPrice, glyph: "\u2702" }] : []),
    ]],
    ["GRENADES", (_l, team) => Object.entries(GRENADES).filter(([, g]) => g.teams.includes(team)).map(([id, g]) => ({
      k: "nade", id, name: { flash: "Flashbang", he: "HE Grenade", smoke: "Smoke Grenade", decoy: "Decoy Grenade", molotov: "Molotov", incendiary: "Incendiary Grenade" }[id],
      price: g.price, glyph: { flash: "\u2736", he: "\u25CF", smoke: "\u2601", decoy: "\u25CC", molotov: "\u2668", incendiary: "\u2668" }[id],
    }))],
  ];
  let sel = -1, cols = [];
  const buyMenu = () => game.buyMenu;

  function renderBuy(team) {
    const el = Et("bm"), l = _r()[team];
    const money = S.me.money ?? 0;
    const owned = Object.values(game.weapons.slots).filter(Boolean).map((s) => s.cfg.id);
    el.textContent = "";
    cols = COLS.map(([, f]) => f(l, team));
    const head = rt("div", "bm-head");
    head.append(rt("span", "bm-money", `$${money}`), rt("span", `bm-side ${team}`, team === "T" ? "TERRORIST" : "COUNTER-TERRORIST"), rt("span", "bm-close", `B / ESC  CLOSE · ${Math.ceil(clockBuy())}s`));
    const wrap = rt("div", "bm-cols");
    COLS.forEach(([title], gi) => {
      const col = rt("div", "bm-col" + (gi === sel ? " on" : "") + (gi === 4 ? " nade" : ""));
      const h3 = rt("h3");
      h3.append(rt("kbd", "", String(gi + 1)), document.createTextNode(title));
      col.append(h3);
      cols[gi].forEach((it, ii) => {
        let price, name, icon, cls = "bm-item";
        if (it.k === "gun") {
          const cfg = Ke.weaponConfig(it.id); price = cfg.price; name = cfg.name; icon = x0(cfg);
          if (owned.includes(it.id)) cls += " owned";
        } else {
          price = it.price; name = it.name; icon = rt("span", "bm-glyph", it.glyph);
          if (it.k === "kit" && S.me.kit) cls += " owned";
          if ((it.k === "vest" && S.me.armor >= 100) || (it.k === "vesthelm" && S.me.armor >= 100 && S.me.helmet)) cls += " owned";
          if (it.k === "vesthelm" && S.me.armor >= 100 && !S.me.helmet) price = 350;
          if (it.k === "nade" && (S.me.nades?.[it.id] ?? 0) > 0 && it.id !== "flash") cls += " owned";
        }
        if (price > money) cls += " poor";
        const b = rt("button", cls);
        b.type = "button";
        const cnt = it.k === "nade" && S.me.nades?.[it.id] ? rt("span", "cnt", `×${S.me.nades[it.id]}`) : null;
        b.append(rt("kbd", "", String(ii + 1)), rt("span", "bm-price", yu(price)), icon, rt("span", "bm-name", name));
        if (cnt) b.append(cnt);
        b.onmouseenter = () => ye.uiHover();
        b.onclick = () => buy(it);
        col.append(b);
      });
      wrap.append(col);
    });
    el.append(head, wrap, rt("div", "bm-note", "Press a column number, then an item number"));
  }
  const clockBuy = () => {
    const s = S.snap;
    if (!s) return 0;
    if (s.phase === "freeze") return clockLeft() + RULES.buyTime;
    return Math.max(0, RULES.buyTime - (RULES.roundTime - clockLeft()));
  };
  function buy(it) {
    ye.uiClick();
    net()?.send("dmbuy", { k: it.k, id: it.id });
  }

  function patchBuyMenu(g) {
    const bm = g.buyMenu;
    if (bm._dm) return;
    bm._dm = true;
    const open = bm.open, key = bm.key;
    bm.open = (team) => { if (!S.on) return open(team); sel = sel < 0 ? -1 : sel; renderBuy(team); };
    bm.key = (code) => {
      if (!S.on) return key(code);
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
      if (!m) return false;
      const d = Number(m[1]) - 1;
      if (sel < 0) { if (d < COLS.length) { sel = d; renderBuy(g.player.team); } }
      else {
        const it = cols[sel][d];
        sel = -1;
        if (it) buy(it);
        renderBuy(g.player.team);
      }
      return true;
    };
  }
  const bindUI = EI.prototype.bindUI;
  EI.prototype.bindUI = function () { const r = bindUI.call(this); patchBuyMenu(this); game = this; return r; };

  // -------------------------------------------------- admin: mode selector
  const renderPanel = sI.prototype.renderPanel;
  sI.prototype.renderPanel = function () {
    renderPanel.call(this);
    try {
      let sel2 = document.getElementById("room-mode");
      const host = document.getElementById("room-diff");
      if (!sel2 && host) {
        const wrapEl = document.createElement("label");
        wrapEl.style.cssText = "display:flex;gap:8px;align-items:center;margin-top:8px";
        wrapEl.innerHTML = '<span style="letter-spacing:.12em;font-size:12px;opacity:.8">MODE</span><select id="room-mode"><option value="defuse">Defuse (competitive)</option><option value="dm">Team Deathmatch</option></select>'
          + '<span style="letter-spacing:.12em;font-size:12px;opacity:.8;margin-left:10px">TEAMS</span><select id="room-size"><option value="5">5 v 5</option><option value="3">3 v 3</option><option value="2">2 v 2</option><option value="1">1 v 1</option></select>';
        host.parentElement.appendChild(wrapEl);
        sel2 = wrapEl.querySelector("#room-mode");
        sel2.onchange = () => { if (this.net?.isAdmin) { this.net.send("rules", { rules: { mode: sel2.value } }); window.VXM_setMode?.(sel2.value); } };
        const sz = wrapEl.querySelector("#room-size");
        sz.onchange = () => { if (this.net?.isAdmin) { this.net.send("rules", { rules: { teamSize: Number(sz.value) } }); window.VXM_setSize?.(Number(sz.value)); } };
      }
      if (sel2) {
        const rr = (this.net && ue.room) || {};
        sel2.value = rr.mode || "defuse";
        sel2.disabled = !(this.net && this.net.isAdmin);
        const sz = document.getElementById("room-size");
        if (sz) { sz.value = String(rr.teamSize || 5); sz.disabled = sel2.disabled || sel2.value !== "defuse"; }
        const bots = document.getElementById("room-bots");
        if (bots) bots.disabled = sel2.disabled || sel2.value === "defuse";
      }
    } catch (e) { console.warn("[defuse] mode selector", e); }
  };

  const api = { S, banner, toast, usingNow, busyNow, clockLeft, since, voiceQ, get game() { return game; } };
  window.__vxdm = api;   // debugging / test hook
  return api;
})();
