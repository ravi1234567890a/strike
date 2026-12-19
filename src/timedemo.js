/* VoxStrike: timedemo benchmark (Phase 0, workstream A).
 *
 * Settings > DEBUG > Timedemo > RUN (from the main menu).  Plays one fixed-seed 5 v 5 Defuse round on
 * Mirage with a scripted camera: T spawn -> mid -> A site, then a smoke, a molotov and a C4 blast on A.
 * Records every frame (perf.js hooks) and shows average fps, 1 % lows and the worst frame, with
 * COPY RESULTS and a CSV download.  Results are kept for the debug report.
 *
 * To keep runs comparable: Math.random is seeded for the run, nobody can be hurt (bots still fight,
 * so the shooting, sounds and effects cost the same), and the freeze time is skipped.
 */
const VXTD = (() => {
  const SEED = 20261219, SPEED = 5.5, EYE = 1.7, WARMUP = 1, SITE_TIME = 16;
  const { MIRAGE_SITES, siteAt } = VXD;
  let run = null;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const roomOf = (g) => g.session && g.session.lan && g.session.lan.host && g.session.lan.host.core && g.session.lan.host.core.match;
  async function until(fn, ms, what) {
    const t0 = performance.now();
    while (!fn()) { if (performance.now() - t0 > ms) throw new Error("timed out waiting for " + what); await sleep(100); }
  }

  // ------------------------------------------------------------ banner and result panel
  let banner = null;
  function showBanner(text) {
    if (!banner) {
      banner = document.createElement("div");
      banner.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:70;pointer-events:none;background:#0b0f14d8;color:#ffd166;font:600 13px/1 system-ui,sans-serif;letter-spacing:.12em;padding:8px 14px;border-radius:4px;border:1px solid #ffd16655";
      document.body.appendChild(banner);
    }
    banner.style.display = text ? "" : "none";
    banner.textContent = text || "";
  }
  function panel(title, body, buttons) {
    const old = document.getElementById("vx-td-panel"); if (old) old.remove();
    const p = document.createElement("div");
    p.id = "vx-td-panel";
    p.style.cssText = "position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:#000a";
    const box = document.createElement("div");
    box.style.cssText = "background:#141a22;color:#e6ebf0;border:1px solid #ffffff26;border-radius:6px;padding:20px 22px;max-width:640px;width:calc(100% - 40px);font:13px/1.5 system-ui,sans-serif;box-shadow:0 10px 40px #000a";
    const h = document.createElement("div"); h.textContent = title; h.style.cssText = "font-weight:700;letter-spacing:.14em;font-size:15px;margin-bottom:10px";
    const pre = document.createElement("pre"); pre.textContent = body;
    pre.style.cssText = "white-space:pre-wrap;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;background:#0b0f14;padding:10px;border-radius:4px;max-height:50vh;overflow:auto;margin:0 0 12px";
    const row = document.createElement("div"); row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center";
    const note = document.createElement("span"); note.style.cssText = "color:#9aa3ad;font-size:12px;margin-left:auto";
    for (const [text, fn] of buttons) {
      const b = document.createElement("button"); b.textContent = text;
      b.style.cssText = "background:#2a2f38;color:#e6ebf0;border:1px solid #ffffff2a;border-radius:4px;padding:7px 14px;font:600 12px system-ui,sans-serif;letter-spacing:.1em;cursor:pointer";
      b.onclick = async () => { const msg = await fn(); note.textContent = msg || ""; if (msg === null) p.remove(); };
      row.appendChild(b);
    }
    row.appendChild(note);
    box.append(h, pre, row); p.appendChild(box); document.body.appendChild(p);
  }

  // ------------------------------------------------------------ camera path
  function buildPath(room) {
    const nav = room.nav, sp = room.data && room.data.spawns;
    const tSpawn = (sp && sp.T && sp.T[0] && sp.T[0].pos) || [57.6, 7.3, -25.2];
    const ctSpawn = (sp && sp.CT && sp.CT[0] && sp.CT[0].pos) || null;
    const A = room.dm && room.dm.sites && room.dm.sites.A || MIRAGE_SITES.A;
    const aCentre = [(A.min[0] + A.max[0]) / 2, (A.min[1] + A.max[1]) / 2, (A.min[2] + A.max[2]) / 2];
    const nT = nav.nearest(tSpawn, false), nA = nav.nearest(aCentre, false);
    // mid: the nav node nearest the straight midpoint between the spawns (top mid on Mirage; the
    // shortest T -> CT walk goes through A, so "halfway along that walk" would not be mid)
    const mid = ctSpawn ? nav.nearest([(tSpawn[0] + ctSpawn[0]) / 2, (tSpawn[1] + ctSpawn[1]) / 2, (tSpawn[2] + ctSpawn[2]) / 2], false) : null;
    const legs = mid ? [nav.path(nT.i, mid.i), nav.path(mid.i, nA.i)] : [nav.path(nT.i, nA.i)];
    const raw = [nT.p];
    for (const l of legs) if (l) raw.push(...l);
    const pts = [raw[0]];
    for (const p of raw) if (dist(p, pts[pts.length - 1]) > 2) pts.push(p);
    if (dist(raw[raw.length - 1], pts[pts.length - 1]) > 0.5) pts.push(raw[raw.length - 1]);
    const solidEye = (q) => { try { return !!(room.world && room.world.solidPoint && room.world.solidPoint(q[0], q[1] + EYE, q[2])); } catch { return false; } };
    // Catmull-Rom through the points, resampled every 0.25 m
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    const dense = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const n = Math.max(2, Math.ceil(dist(p1, p2) / 0.25));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const c = [0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3));
        // where the curve cuts a corner through a wall, follow the straight nav edge instead
        dense.push(solidEye(c) ? [0, 1, 2].map((j) => p1[j] + (p2[j] - p1[j]) * t) : c);
      }
    }
    dense.push(pts[pts.length - 1]);
    const acc = [0];
    for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + dist(dense[i - 1], dense[i]));
    const length = acc[acc.length - 1];
    const at = (s) => {
      s = Math.max(0, Math.min(length, s));
      let lo = 0, hi = acc.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] < s) lo = m; else hi = m; }
      const f = acc[hi] > acc[lo] ? (s - acc[lo]) / (acc[hi] - acc[lo]) : 0;
      return [0, 1, 2].map((j) => dense[lo][j] + (dense[hi][j] - dense[lo][j]) * f);
    };
    const siteNodes = nav.nodes.filter((n) => siteAt(n.p, room.dm && room.dm.sites || MIRAGE_SITES) === "A");
    return { at, length, aCentre, siteNodes, end: dense[dense.length - 1] };
  }

  // ------------------------------------------------------------ host-side events
  function throwNade(room, type, pos, vel) {
    const owner = room.bots.find((b) => b.team === "T") || room.entities[0];
    room.dmNadeSetup();
    const n = { id: room.nadeId++, type, owner: owner.id, team: "T", pos: [...pos], vel: [...vel], rest: false, age: 0, bounces: 0, landed: false };
    room.nades.push(n);
    room.io.broadcast({ t: "nadeNew", id: n.id, type, pos: n.pos, vel: n.vel, by: owner.eid, tick: room.tick });
  }
  function forceC4(room, pos, seconds) {
    const m = room.dm;
    if (m && (m.phase === "live" || m.phase === "planted")) {
      const tp = [...m.players.values()].find((p) => p.team === "T");
      m.plant = null; m.defuse = null;
      m.bomb = { state: "planted", carrier: null, pos: [...pos], site: "A" };
      m.phase = "planted"; m.t = seconds;
      m.emit("bomb_planted", { id: tp && tp.id, site: "A" });
      return "planted";
    }
    // round already over: show the same blast without the rules engine
    setTimeout(() => { try { room.io.broadcast({ t: "boom", p: [pos[0], pos[1] + 0.2, pos[2]], r: 14, big: 1 }); } catch {} }, seconds * 1000);
    return "effect only";
  }

  // ------------------------------------------------------------ the run
  async function start() {
    const g = window.__voxstrike;
    if (run || !g || g.state !== "menu") return;
    const saved = { mode: localStorage.getItem("voxstrike.mode.v1"), size: localStorage.getItem("voxstrike.teamsize.v1"), tlMode: Tl.mode, tlSize: Tl.teamSize, random: Math.random };
    const restoreMenu = () => {
      for (const [k, v] of [["voxstrike.mode.v1", saved.mode], ["voxstrike.teamsize.v1", saved.size]]) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }
      Tl.mode = saved.tlMode; Tl.teamSize = saved.tlSize;
    };
    run = { rows: [], t0: 0, active: false };
    const cleanups = [];
    const finish = (err) => {
      if (!run) return;
      const r = run; run = null;
      for (const c of cleanups.reverse()) { try { c(); } catch {} }
      Math.random = saved.random;
      showBanner(null);
      try { window.__input.locked = false; } catch {}
      if (g.state === "playing" || g.state === "loading") { try { g.toMenu(); } catch (e) { console.error("[timedemo] toMenu", e); } }
      if (err) { console.error("[timedemo]", err); panel("TIMEDEMO STOPPED", String(err.message || err) + "\n\nNothing was saved. You can run it again from Settings > DEBUG.", [["CLOSE", () => null]]); return; }
      results(g, r);
    };
    try {
      showBanner("TIMEDEMO · LOADING");
      Math.random = mulberry32(SEED);
      try { localStorage.setItem("voxstrike.mode.v1", "defuse"); localStorage.setItem("voxstrike.teamsize.v1", "5"); } catch {}
      await VXM.startOffline();
      restoreMenu();
      if (g.state !== "playing") throw new Error("The offline match did not start. " + ((document.getElementById("menu-status") || {}).textContent || ""));
      await until(() => g.state === "playing" && roomOf(g) && roomOf(g).dm && roomOf(g).dm.phase === "freeze", 120000, "the match to start");
      const room = roomOf(g), m = room.dm;
      run.room = room;
      // nobody can be hurt during the run (removed again in cleanup)
      room.applyDamage = function () {};
      cleanups.push(() => { delete room.applyDamage; });
      // the game only runs input / HUD while it believes the pointer is locked (same as the tests)
      window.__input.locked = true; window.__input.lockTarget = g.canvas;
      await sleep(1500);                                     // let bots buy
      if (m.phase === "freeze") m.t = 0.02;
      const path = buildPath(room);
      const flight = Math.max(20, Math.min(60, path.length / SPEED));
      const total = flight + SITE_TIME;
      const site = path.siteNodes.length ? path.siteNodes : [{ p: path.aCentre }];
      const smokeAt = site.reduce((b, n) => (dist(n.p, path.aCentre) < dist(b.p, path.aCentre) ? n : b)).p;
      const fireAt = (site.filter((n) => dist(n.p, smokeAt) > 6 && dist(n.p, smokeAt) < 10)[0] || site[site.length - 1]).p;
      const c4At = (site.filter((n) => dist(n.p, smokeAt) > 2 && dist(n.p, smokeAt) < 4)[0] || { p: smokeAt }).p;
      run.info = { path: `${path.length.toFixed(0)} m, ${total.toFixed(0)} s`, bots: room.bots.length, C4: "" };
      const events = [
        [flight + 0.5, () => throwNade(room, "smoke", [smokeAt[0], smokeAt[1] + 2, smokeAt[2]], [0, -1, 0])],
        [flight + 2.5, () => throwNade(room, "molotov", [fireAt[0], fireAt[1] + 1.5, fireAt[2]], [0, -1, 0])],
        [flight + 5.0, () => { run.info.C4 = forceC4(room, c4At, 5); }],
      ];
      // camera: fly the path, then pan across the site
      const cam = { look: null };
      const rw = EI.prototype.renderWorld;
      EI.prototype.renderWorld = function (e) {
        if (run && run.active && this === g) {
          const t = (performance.now() - run.t0) / 1000;
          let pos, target;
          if (t < flight) {
            const s = (t / flight) * path.length;
            const p = path.at(s), q = path.at(s + 6);
            pos = [p[0], p[1] + EYE, p[2]]; target = [q[0], q[1] + EYE - 0.2, q[2]];
          } else {
            const e2 = path.end, k = Math.sin((t - flight) * 0.35) * 0.6;
            const dx = path.aCentre[0] - e2[0], dz = path.aCentre[2] - e2[2], a = Math.atan2(dz, dx) + k;
            pos = [e2[0], e2[1] + EYE + 0.3, e2[2]]; target = [e2[0] + Math.cos(a) * 10, smokeAt[1] + 1.2, e2[2] + Math.sin(a) * 10];
          }
          cam.look = cam.look ? cam.look.map((v, i) => v + (target[i] - v) * 0.12) : target;
          this.camera.position.set(pos[0], pos[1], pos[2]);
          this.camera.lookAt(cam.look[0], cam.look[1], cam.look[2]);
          this.camera.updateMatrixWorld(true);
        }
        return rw.call(this, e);
      };
      cleanups.push(() => { EI.prototype.renderWorld = rw; });
      const rec = (row) => {
        if (!run || !run.active) return;
        const t = (performance.now() - run.t0) / 1000;
        run.rows.push({ ...row, t });
        while (events.length && t >= events[0][0]) { try { events.shift()[1](); } catch (e) { console.error("[timedemo] event", e); } }
      };
      VXPERF.listeners.add(rec);
      cleanups.push(() => VXPERF.listeners.delete(rec));
      run.t0 = performance.now(); run.active = true;
      while ((performance.now() - run.t0) / 1000 < total) {
        if (g.state !== "playing") throw new Error("The match ended before the timedemo finished (left to the menu?).");
        const left = Math.ceil(total - (performance.now() - run.t0) / 1000);
        showBanner(`TIMEDEMO · DON'T TOUCH ANYTHING · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
        await sleep(250);
      }
      run.active = false;
      finish(null);
    } catch (e) {
      restoreMenu();
      finish(e);
    }
  }

  function results(g, r) {
    const s = VXSTATS.summarize(r.rows, { warmup: WARMUP });
    const v = ue.get("video"), gi = g.renderer ? VXPERF.gpu(g.renderer) : {};
    const size = new Sb.Vector2();
    try { g.renderer.getDrawingBufferSize(size); } catch {}
    const info = {
      build: VXPERF.BUILD.commit,
      GPU: gi.renderer,
      Screen: `${screen.width}x${screen.height} at ${devicePixelRatio}x, render ${size.x}x${size.y}`,
      Settings: `scale ${v.resolutionScale}, shadows ${v.shadows}, AA ${v.aa}, aniso ${v.aniso}, effects ${v.fxq}, bloom ${v.bloom ? "on" : "off"}, FPS cap ${v.fpsCap || "none"}, vsync ${v.vsync ? "on" : "off"}`,
      Run: `${r.info ? r.info.path : "?"}, ${r.info ? r.info.bots : "?"} bots, C4 ${r.info && r.info.C4 || "not reached"}, seed ${SEED}`,
      Browser: navigator.userAgent.replace(/^Mozilla\/5\.0 /, ""),
    };
    const text = VXSTATS.text(s, info);
    const csv = VXSTATS.toCSV(r.rows);
    const when = new Date().toISOString();
    try { localStorage.setItem(VXPERF.LAST_KEY, JSON.stringify({ when, summary: s, text, info })); } catch {}
    try { localStorage.setItem(VXPERF.LAST_KEY + ".csv", csv); } catch { try { localStorage.removeItem(VXPERF.LAST_KEY + ".csv"); } catch {} }
    window.__vxTimedemo = { summary: s, text, csv, rows: r.rows };
    panel("TIMEDEMO RESULTS", text + "\n\nPress COPY RESULTS, then paste them into a message.", [
      ["COPY RESULTS", async () => ((await VXPERF.copy(text)) ? "Copied." : "Could not copy.")],
      ["DOWNLOAD CSV", () => { VXPERF.download(`voxstrike-timedemo-${when.slice(0, 10)}.csv`, csv); return "Saved to Downloads."; }],
      ["CLOSE", () => null],
    ]);
  }

  const api = { start, get running() { return !!run; }, mulberry32, buildPath };
  window.VXTD = api;
  return api;
})();
