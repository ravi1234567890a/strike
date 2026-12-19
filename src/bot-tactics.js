/* VoxStrike Defuse: team tactics for bots.
 *
 * Each side gets a team brain that picks a plan every round (T: default, execute, split, rush, fake;
 * CT: standard, stacks, aggressive), gives every bot a job (entry, second, support, lurker, AWPer /
 * anchor, mid, rotator, aggressor), buys as a team, throws real grenades and talks on team radio.
 * Positions are not hand-placed: they are worked out from the map's nav graph (T attack routes into
 * each site, staging points, CT hold spots that can see those routes, mid, retake regroup, post-plant).
 * Fighting itself is still the original bot brain (aim, strafe, shoot).
 */
const VXT = (() => {
  const { siteAt } = VXD;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const centre = (box) => [(box.min[0] + box.max[0]) / 2, box.min[1] + 1.2, (box.min[2] + box.max[2]) / 2];
  const weighted = (opts) => { let s = 0; for (const o of opts) s += Math.max(0, o.w); let r = Math.random() * s; for (const o of opts) { r -= Math.max(0, o.w); if (r <= 0) return o; } return opts[opts.length - 1]; };

  // ================================================================ map analysis (once per room)
  function dijkstra(nav, srcs) {
    const n = nav.nodes.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    for (const s of srcs) dist[s] = 0;
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) break;
      done[u] = 1;
      const pu = nav.nodes[u].p;
      for (const e of nav.nodes[u].edges) {
        const w = d3(pu, nav.nodes[e.to].p) * (e.vxPen || 1);
        if (dist[u] + w < dist[e.to]) { dist[e.to] = dist[u] + w; prev[e.to] = u; }
      }
    }
    return { dist, prev };
  }
  const pathTo = (prev, t) => { const out = []; for (let u = t; u >= 0; u = prev[u]) out.push(u); return out.reverse(); };

  function los(world, a, b, ha = 1.55, hb = 1.4) {
    const o = [a[0], a[1] + ha, a[2]], t = [b[0], b[1] + hb, b[2]];
    const v = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], L = Math.hypot(...v);
    if (L < 0.5) return true;
    return !world.raycast(o, [v[0] / L, v[1] / L, v[2] / L], L - 0.3);
  }

  // pick up to `count` nodes from `cands` (sorted best first) at least `gap` metres apart
  function spread(nodes, cands, count, gap) {
    const out = [];
    for (const i of cands) { if (out.length >= count) break; if (out.every((j) => d2(nodes[i].p, nodes[j].p) >= gap)) out.push(i); }
    return out;
  }

  function analyse(room) {
    const nav = room.nav, nodes = nav.nodes, world = room.world, dm = room.dm;
    const sp = room.data && room.data.spawns || {};
    const avg = (arr, fb) => { if (!arr || !arr.length) return fb; const s = [0, 0, 0]; for (const x of arr) { const p = x.pos || x; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map((v) => v / arr.length); };
    const tSpawn = avg(sp.T, [56, 7.3, -21]), ctSpawn = avg(sp.CT, [-22, 4.2, 20]);
    const nT = nav.nearest(tSpawn, false).i, nCT = nav.nearest(ctSpawn, false).i;
    const fT = dijkstra(nav, [nT]), fCT = dijkstra(nav, [nCT]);
    const sites = {};
    for (const [name, box] of Object.entries(dm.sites)) {
      const c = centre(box);
      const inside = nodes.filter((n) => siteAt(n.p, dm.sites) === name).map((n) => n.i);
      const nc = inside.length ? inside : [nav.nearest(c, false).i];
      const f = dijkstra(nav, nc);
      sites[name] = { name, box, c, inside: nc, f };
    }
    // ---- T attack routes into each site (diverse shortest paths)
    for (const s of Object.values(sites)) {
      const pen = [];
      const routes = [];
      for (let k = 0; k < 6 && routes.length < 3; k++) {
        const r = dijkstra(nav, [nT]);
        let end = s.inside[0], best = Infinity;
        for (const i of s.inside) if (r.dist[i] < best) { best = r.dist[i]; end = i; }
        if (!isFinite(best)) break;
        const path = pathTo(r.prev, end);
        const overlap = routes.length ? Math.max(...routes.map((q) => path.filter((i) => q.nodes.includes(i)).length / path.length)) : 0;
        for (let j = 1; j < path.length; j++) {
          // penalise the middle of the route so the next search finds a different way in
          if (j < path.length * 0.25) continue;
          for (const e of nodes[path[j - 1]].edges) if (e.to === path[j]) { e.vxPen = (e.vxPen || 1) * 4; pen.push(e); }
        }
        if (overlap < 0.65) routes.push({ nodes: path });
      }
      for (const e of pen) e.vxPen = 1;
      for (const rt of routes) {
        const dS = s.f.dist;
        const entIdx = rt.nodes.findIndex((i) => dS[i] <= 5);
        rt.entrance = rt.nodes[Math.max(0, entIdx < 0 ? rt.nodes.length - 1 : entIdx)];
        let stage = rt.nodes[0];
        for (const i of rt.nodes) if (dS[i] >= 15 && siteAt(nodes[i].p, dm.sites) !== s.name) stage = i;
        rt.stage = stage;
        let ctl = rt.nodes[0], bestc = Infinity;
        for (const i of rt.nodes) { const fr = fT.dist[i] / Math.max(1, fT.dist[i] + dS[i]); if (Math.abs(fr - 0.55) < bestc) { bestc = Math.abs(fr - 0.55); ctl = i; } }
        rt.control = ctl;
        let agg = null;
        for (const i of rt.nodes) if (dS[i] >= 18 && dS[i] <= 32) agg = i;
        rt.aggro = agg;
        const back = rt.nodes[Math.max(0, rt.nodes.indexOf(agg ?? stage) - 6)];
        rt.aggroWatch = back;
      }
      s.routes = routes;
      // CT side entrance (where rotations and CT smokes come in)
      let best = Infinity, end = s.inside[0];
      for (const i of s.inside) if (fCT.dist[i] < best) { best = fCT.dist[i]; end = i; }
      const ctPath = pathTo(fCT.prev, end);
      s.ctPath = ctPath;
      s.ctEntrance = ctPath.find((i) => s.f.dist[i] <= 5) ?? end;
      // CT hold spots: near the site, able to see at least one T route entrance
      const ents = routes.map((r) => r.entrance);
      const cands = [];
      for (const n of nodes) {
        const dd = d2(n.p, s.c);
        if (dd < 2 || dd > 20 || Math.abs(n.p[1] - s.c[1]) > 3.5) continue;
        let watch = null, wd = 0;
        for (const e of ents) {
          const ep = nodes[e].p, dist = d3(n.p, ep);
          if (dist < 6 || dist > 45) continue;
          if (los(world, n.p, ep)) { if (!watch || dist > wd) { watch = e; wd = dist; } }
        }
        if (watch != null) cands.push({ i: n.i, watch, score: wd - Math.abs(dd - 9) * 0.6 });
      }
      cands.sort((a, b) => b.score - a.score);
      const pickIdx = spread(nodes, cands.map((c) => c.i), 10, 3.5);
      s.holds = pickIdx.map((i) => { const c = cands.find((x) => x.i === i); return { i, watch: c.watch }; });
      if (!s.holds.length) s.holds = s.inside.slice(0, 4).map((i) => ({ i, watch: ents[0] ?? s.inside[0] }));
    }
    // ---- mid: halfway on the T spawn -> CT spawn path
    const midPath = pathTo(fT.prev, nCT);
    let mid = midPath[midPath.length >> 1], bm = Infinity;
    for (const i of midPath) { const v = Math.abs(fT.dist[i] - fCT.dist[i]); if (v < bm) { bm = v; mid = i; } }
    const midWatch = midPath[Math.max(0, midPath.indexOf(mid) - 8)];
    room._tac = { nT, nCT, fT, fCT, sites, mid, midWatch, midPath };
    return room._tac;
  }
  const tac = (room) => room._tac || analyse(room);

  // spots around a point that can see it (post-plant, guard, regroup)
  function spotsSeeing(room, target, rMin, rMax, count, gap) {
    const nodes = room.nav.nodes, c = [];
    for (const n of nodes) {
      const dd = d2(n.p, target);
      if (dd < rMin || dd > rMax || Math.abs(n.p[1] - target[1]) > 4) continue;
      if (los(room.world, n.p, target, 1.5, 0.3)) c.push({ i: n.i, s: Math.random() + (dd > rMin + 3 ? 0.5 : 0) });
    }
    c.sort((a, b) => b.s - a.s);
    return spread(nodes, c.map((x) => x.i), count, gap);
  }

  // ================================================================ personalities and radio
  const NAMES_OK = true;
  function persona(b) {
    if (!b.vxP) b.vxP = { aggr: Math.random(), lurk: Math.random(), awp: Math.random(), util: 0.4 + Math.random() * 0.6, patience: Math.random() };
    return b.vxP;
  }
  function radio(room, team, from, text) {
    const now = room.time, k = "_vxRadio" + team;
    if (room[k] && now - room[k] < 2.5) return;
    room[k] = now;
    for (const h of room.humans.values()) if (h.team === team) room.io.send(h, { t: "chat", id: from.id, name: from.name, team, text, to: "team", dead: !from.alive });
  }

  // ================================================================ economy (team buy)
  const allowed = (room, team, id) => { const l = rl[team]; const c = room.cfgOf(id); return c && c.enabled !== false && [...l.start, ...l.pistol, ...l.mid, ...l.rifle].includes(id) ? c : null; };
  const firstOk = (room, team, ids, money) => { for (const id of ids) { const c = allowed(room, team, id); if (c && c.price <= money) return c; } return null; };
  const RIFLE = { T: ["akm", "galil-ar"], CT: ["m4a1", "m4a4", "famas-f1"] };
  const FORCE = { T: ["galil-ar", "mac-10", "ump-45", "mp7", "tec-9"], CT: ["famas-f1", "mp9", "ump-45", "mp7", "five-seven"] };
  const PISTOL_UP = { T: ["p250", "tec-9", "desert-eagle"], CT: ["p250", "five-seven", "desert-eagle"] };
  const AWP = ["awm"];
  const NADES = {
    entry: ["flash", "flash", "he"], second: ["flash", "he"], support: ["smoke", "flash", "fire"], lurker: ["smoke", "flash"], awper: ["flash"],
    anchor: ["fire", "he", "smoke"], mid: ["smoke", "flash"], rotator: ["flash", "fire"], aggressor: ["flash", "he"],
  };

  function teamBuyType(room, team) {
    const dm = room.dm, ps = [...dm.players.values()].filter((p) => p.team === team);
    const r = dm.round, half = dm.cfg.halfRounds;
    if (dm.freshRound && !dm.ot) return "pistol";
    const avg = ps.reduce((a, p) => a + p.money, 0) / Math.max(1, ps.length);
    const need = team === "T" ? 3900 : 4600;
    const lossNext = dm.lossPayout ? dm.lossPayout(team) : 1900;
    const need13 = dm.winTarget ? dm.winTarget() - 1 : half;
    const lastRound = dm.score.T === need13 || dm.score.CT === need13 || r === 2 * half;
    if (avg >= need) return "full";
    if (lastRound && avg >= 1800) return "force";
    // anti-eco / bonus round after winning the pistol round: force with SMGs
    if (!dm.ot && (r === 2 || r === half + 2) && avg >= 2200) return "force";
    if (avg + lossNext >= need + 600 || avg < 2000) return "eco";
    return Math.random() < 0.45 ? "force" : "eco";
  }

  function buyBot(room, b, p, keep) {
    const plan = room._vxPlan && room._vxPlan[b.team];
    const role = plan && plan.roles.get(b.id) || "second";
    const type = plan ? plan.buy : teamBuyType(room, b.team);
    const t = room.teams[b.team], pistol = room.cfgOf(t.pistol), team = b.team;
    const dm = room.dm;
    let cfg = keep && b.cfg ? b.cfg : pistol;
    const has = cfg && cfg.slot === 1;           // already has a primary from last round
    const spend = (c) => { if (c && c.id !== cfg.id) { p.money -= c.price; cfg = c; } };
    if (type === "full" && !has) {
      if (role === "awper" && p.money >= 4750 + 1000) spend(allowed(room, team, AWP[0]));
      else spend(firstOk(room, team, RIFLE[team], p.money - 1000) || firstOk(room, team, FORCE[team], p.money - 650));
    } else if (type === "force" && !has) {
      spend(firstOk(room, team, FORCE[team], p.money - 650) || firstOk(room, team, PISTOL_UP[team], p.money));
    } else if (type === "eco" && !has && p.money >= 300 && Math.random() < 0.35) {
      spend(firstOk(room, team, PISTOL_UP[team].slice(0, 1), p.money));
    } else if (type === "pistol" && Math.random() < 0.25 && role !== "support") {
      spend(firstOk(room, team, ["p250"], p.money - 650 < 0 ? 0 : p.money));
    }
    b.cfg = cfg; b.mag = cfg.stats.magazine; b.reloadUntil = 0;
    // armour
    if (!(keep && b.armor > 0)) {
      if (type !== "eco" && type !== "pistol" && p.money >= 1000) { p.money -= 1000; b.armor = 100; b.helmet = true; }
      else if ((type !== "eco" || Math.random() < 0.3) && p.money >= 650 && !(type === "pistol" && role === "support")) { p.money -= 650; b.armor = 100; b.helmet = false; }
    }
    // kit: CS teams usually have 2-3 kits on a full buy
    if (team === "CT" && type !== "eco" && p.money >= 400 && (role === "anchor" || role === "rotator" || Math.random() < 0.5)) dm.buyKit(b.id);
    // grenades by job
    const wants = type === "eco" ? (Math.random() < 0.4 ? ["flash"] : []) : type === "pistol" ? (role === "support" ? ["flash", "smoke"] : role === "entry" ? ["flash"] : []) : (NADES[role] || ["flash"]);
    for (const w of wants) {
      const ty = w === "fire" ? (team === "T" ? "molotov" : "incendiary") : w;
      if (Math.random() < 0.15 + 0.85 * persona(b).util) dm.buyGrenade(b.id, ty);
    }
  }

  // ================================================================ round planning
  const T_PLANS = ["default", "exec", "split", "rush", "fake"];
  function roundStart(room) {
    const dm = room.dm, T = tac(room), names = Object.keys(T.sites);
    room._vxPlan = room._vxPlan || {};
    const hist = room._vxHist = room._vxHist || { T: [], CT: [] };
    for (const team of ["T", "CT"]) {
      const bots = room.bots.filter((b) => b.team === team);
      const humans = [...room.humans.values()].filter((h) => h.team === team);
      const plan = { team, roles: new Map(), assign: new Map(), buy: teamBuyType(room, team), phase: "setup", sightings: [], util: [], said: new Set() };
      // roles: by personality, varied a little each round
      const order = bots.map((b) => ({ b, P: persona(b), j: Math.random() * 0.35 }));
      if (team === "T") {
        const roles = ["entry", "support", "second", "lurker", "awper"].slice(0, Math.max(0, 5 - humans.length));
        const byAggr = [...order].sort((x, y) => (y.P.aggr + y.j) - (x.P.aggr + x.j));
        const byLurk = [...order].sort((x, y) => (y.P.lurk + y.j) - (x.P.lurk + x.j));
        const byAwp = [...order].sort((x, y) => (y.P.awp + y.j) - (x.P.awp + x.j));
        const take = (list, role) => { const o = list.find((x) => !plan.roles.has(x.b.id)); if (o) plan.roles.set(o.b.id, role); };
        if (roles.includes("entry")) take(byAggr, "entry");
        if (roles.includes("lurker") && bots.length >= 4) take(byLurk, "lurker");
        if (roles.includes("awper") && bots.length >= 5) take(byAwp, "awper");
        for (const o of order) if (!plan.roles.has(o.b.id)) plan.roles.set(o.b.id, [...plan.roles.values()].includes("support") ? "second" : "support");
        // plan: avoid repeating the last two rounds, eco rounds rush or stack
        const last = hist.T.slice(-2);
        const opts = [
          { w: 0.28, plan: "default" }, { w: 0.2, plan: "exec" }, { w: 0.18, plan: "split" },
          { w: plan.buy === "eco" ? 0.4 : 0.12, plan: "rush" }, { w: bots.length >= 4 ? 0.12 : 0, plan: "fake" },
        ].map((o) => ({ ...o, w: o.w * (last.includes(o.plan) ? 0.35 : 1) }));
        plan.kind = weighted(opts).plan;
        const lastSite = hist.T.length ? hist.T[hist.T.length - 1].site : null;
        plan.site = pick(names.filter((n) => n !== lastSite || Math.random() < 0.35)) || pick(names);
        plan.other = names.find((n) => n !== plan.site) || plan.site;
        const roundTime = dm.cfg.roundTime;
        plan.execAt = plan.kind === "rush" ? 0 : plan.kind === "default" ? rnd(40, 62) : plan.kind === "fake" ? rnd(42, 55) : rnd(22, 45);
        plan.fakeAt = plan.execAt - rnd(9, 13);
        plan.deadline = roundTime - 28;           // go no matter what with 28 s left
        hist.T.push({ plan: plan.kind, site: plan.site });
        // hand the bomb to the support/second if a bot carries it (bots drop it to a teammate in CS)
        const carrier = dm.bomb.state === "carried" ? dm.bomb.carrier : null;
        if (carrier && room.bots.some((b) => b.id === carrier)) {
          const want = bots.find((b) => plan.roles.get(b.id) === "support") || bots.find((b) => plan.roles.get(b.id) === "second");
          if (want) dm.bomb.carrier = want.id;
        }
      } else {
        const n = bots.length;
        const variants = [
          { w: 0.4, kind: "standard", split: { A: 2, mid: 1, B: 2 } },
          { w: 0.15, kind: "stackA", split: { A: 3, mid: 1, B: 1 } },
          { w: 0.15, kind: "stackB", split: { A: 1, mid: 1, B: 3 } },
          { w: 0.2, kind: "aggressive", split: { A: 2, mid: 1, B: 2 }, aggro: true },
          { w: 0.1, kind: "retake", split: { A: 1, mid: 3, B: 1 } },
        ].map((v) => ({ ...v, w: v.w * (hist.CT.slice(-1).includes(v.kind) ? 0.4 : 1) }));
        const v = weighted(variants);
        plan.kind = v.kind;
        hist.CT.push(v.kind);
        // fill per-site counts for this team size
        const slots = [];
        const want = { ...v.split };
        const total = want.A + want.mid + want.B;
        for (let i = 0; i < n; i++) {
          const order2 = ["A", "B", "mid", "A", "B", "mid"];
          let k = order2.find((s) => want[s] > 0 && slots.filter((x) => x === s).length < want[s]);
          if (!k || i >= total) k = i % 2 ? "B" : "A";
          slots.push(k);
        }
        const bs = shuffle([...order]);
        const awpPick = bs.slice().sort((x, y) => y.P.awp - x.P.awp)[0];
        bs.forEach((o, i) => {
          const where = n <= 2 ? (i === 0 ? names[0] : names[1] || names[0]) : slots[i];
          const role = where === "mid" ? (Math.random() < 0.5 ? "mid" : "rotator") : (v.aggro && o.P.aggr > 0.55 && !plan.aggroUsed ? (plan.aggroUsed = "aggressor") : "anchor");
          plan.roles.set(o.b.id, o === awpPick && n >= 4 && role === "anchor" && o.P.awp > 0.5 ? "awper" : role);
          plan.assign.set(o.b.id, { site: where === "mid" ? null : where });
        });
      }
      room._vxPlan[team] = plan;
    }
  }

  // ================================================================ assignments (where each bot goes now)
  const P = (room, i) => room.nav.nodes[i].p;
  // a nearby free node when a teammate already stands on (or is heading to) this spot
  function freeSpot(room, b, spot) {
    if (!spot) return spot;
    const mates = room.bots.filter((x) => x !== b && x.team === b.team && x.alive && x.brain && x.brain.vx && x.brain.vx.spot).map((x) => x.brain.vx.spot);
    if (!mates.some((m) => d2(m, spot) < 1.6)) return spot;
    let best = null, bd = Infinity;
    for (const n of room.nav.nodes) {
      const dd = d2(n.p, spot);
      if (dd < 1.6 || dd > 7 || Math.abs(n.p[1] - spot[1]) > 1.5) continue;
      if (mates.some((m) => d2(m, n.p) < 1.6)) continue;
      if (dd < bd) { bd = dd; best = n.p; }
    }
    return best || spot;
  }
  function setSpot(room, b, spot, watch, opts = {}) {
    const br = b.brain; if (!br) return;
    if (!opts.exact) spot = freeSpot(room, b, spot);
    const cur = br.vx;
    const same = cur && cur.spot && spot && d2(cur.spot, spot) < 0.5 && cur.mode === (opts.mode || "hold");
    br.vx = { spot: spot && [...spot], watch: watch && [...watch], mode: opts.mode || "hold", walk: !!opts.walk, until: opts.until || 0 };
    if (!same) { br.dmKey = null; }     // forces a re-plan of the path
  }

  function siteSpots(room, s, count) {
    const nodes = room.nav.nodes;
    const ins = shuffle([...s.inside]);
    return spread(nodes, ins, count, 3).map((i) => nodes[i].p);
  }

  function tickT(room, plan, T) {
    const dm = room.dm, now = dm.liveElapsed, bots = room.bots.filter((b) => b.team === "T" && b.alive);
    if (!bots.length) return;
    const site = T.sites[plan.site], other = T.sites[plan.other];
    const igl = bots[0];
    if (dm.phase === "planted") {
      if (plan.phase !== "post") {
        plan.phase = "post";
        const bp = dm.bomb.pos, spots = spotsSeeing(room, bp, 5, 16, bots.length + 2, 4);
        bots.forEach((b, k) => {
          const role = plan.roles.get(b.id);
          const sp = role === "lurker" && k < spots.length ? null : spots[k % Math.max(1, spots.length)];
          if (sp != null) setSpot(room, b, P(room, sp), bp);
        });
        radio(room, "T", igl, `Bomb down ${dm.bomb.site || ""}, play the crossfire`);
      }
      return;
    }
    // bomb on the floor: the closest non-lurker goes for it
    if (dm.bomb.state === "dropped" && dm.bomb.pos) {
      const cand = bots.filter((b) => plan.roles.get(b.id) !== "lurker").sort((a, b) => d3(a.pos, dm.bomb.pos) - d3(b.pos, dm.bomb.pos))[0];
      if (cand) setSpot(room, cand, dm.bomb.pos, null, { mode: "move", exact: true });
    }
    const go = (kind) => {
      if (plan.phase === "exec") return;
      plan.phase = "exec"; plan.execStart = now;
      const sSpots = siteSpots(room, site, bots.length + 1);
      const plantSpot = sSpots[0] || site.c;
      bots.forEach((b, k) => {
        const role = plan.roles.get(b.id);
        if (role === "lurker") {
          // flank: come in behind the CT rotation path of the target site
          const cp = site.ctPath, fl = cp[Math.max(0, cp.length - 1 - Math.min(cp.length - 1, 10))];
          setSpot(room, b, P(room, fl), site.c, { mode: "move", walk: true });
          return;
        }
        const carrying = dm.bomb.carrier === b.id;
        const target = carrying ? plantSpot : sSpots[(k + 1) % Math.max(1, sSpots.length)] || site.c;
        setSpot(room, b, target, null, { mode: "move", until: role === "entry" ? now + 0.9 : 0 });
      });
      // utility for the hit
      for (const b of bots) {
        const role = plan.roles.get(b.id), pp = dm.players.get(b.id); if (!pp) continue;
        const g = pp.grenades;
        if (g.smoke > 0 && (role === "support" || role === "lurker" || role === "second")) plan.util.push({ b, type: "smoke", at: P(room, site.ctEntrance), when: now + rnd(0, 1.2) });
        if (g.flash > 0 && (role === "entry" || role === "second")) plan.util.push({ b, type: "flash", at: [site.c[0], site.c[1] + 3, site.c[2]], when: now + rnd(0.4, 1.4) });
        if (g.molotov > 0) plan.util.push({ b, type: "molotov", at: P(room, pick(site.holds).i), when: now + rnd(0.6, 2) });
      }
      const line = { exec: `Go ${plan.site}, smoke and flash in`, split: `Split ${plan.site}, hit together`, rush: `Rush ${plan.site}, no stopping!`, fake: `Now ${plan.site}, they rotated`, default: `They're weak ${plan.site}, let's go` }[kind] || `Go ${plan.site}`;
      radio(room, "T", igl, line);
    };
    if (plan.phase === "setup") {
      if (!plan.setupDone) {
        plan.setupDone = true;
        const routes = site.routes.length ? site.routes : [{ stage: site.inside[0], control: site.inside[0], entrance: site.inside[0], nodes: [] }];
        const oRoutes = other.routes.length ? other.routes : routes;
        bots.forEach((b, k) => {
          const role = plan.roles.get(b.id);
          let node, watch;
          if (plan.kind === "rush") { const r = routes[0]; node = r.entrance; watch = site.c; }
          else if (plan.kind === "default") {
            // spread over the map: different routes for different people
            const all = [...routes, ...oRoutes, { control: T.mid, entrance: T.midWatch }];
            const r = role === "lurker" ? pick(oRoutes) : all[k % all.length];
            node = r.control; watch = P(room, r.entrance ?? r.control);
          } else if (role === "lurker") { const r = pick(oRoutes); node = r.control; watch = P(room, r.entrance); }
          else if (plan.kind === "fake" && (role === "second" || role === "awper")) { const r = pick(oRoutes); node = r.stage; watch = P(room, r.entrance); b.brain.vxFaker = true; }
          else if (plan.kind === "split") { const r = routes[k % routes.length]; node = r.stage; watch = P(room, r.entrance); }
          else { const r = role === "awper" ? routes[routes.length - 1] : routes[0]; node = r.stage; watch = P(room, r.entrance); }
          setSpot(room, b, P(room, node), watch, { mode: plan.kind === "rush" ? "move" : "hold", walk: role === "lurker" });
        });
        const line = { rush: `Rush ${plan.site}! Everyone together`, exec: `Take ${plan.site}, wait for the smokes`, split: `Split ${plan.site}, two ways in`, fake: `Fake ${plan.other}, then hit ${plan.site}`, default: "Default, spread out and look for picks" }[plan.kind];
        radio(room, "T", igl, line);
        if (plan.kind === "rush") go("rush");
      }
      // fake: make noise at the other site, then everyone goes to the real one
      if (plan.kind === "fake" && !plan.faked && now >= plan.fakeAt) {
        plan.faked = true;
        for (const b of bots) if (b.brain.vxFaker) {
          const pp = dm.players.get(b.id);
          const ty = pp && ["smoke", "flash", "he", "molotov"].find((g) => pp.grenades[g] > 0);
          if (ty) plan.util.push({ b, type: ty, at: other.c, when: now });
          setSpot(room, b, P(room, site.routes[0] ? site.routes[0].stage : site.inside[0]), site.c, { mode: "move" });
          b.brain.vxFaker = false;
        }
      }
      // default: decide late, on information (fewer CTs seen at a site = go there)
      if (plan.kind === "default" && now >= plan.execAt - 6 && !plan.decided) {
        plan.decided = true;
        const seen = { A: 0, B: 0 };
        for (const s of plan.sightings) if (now - s.t < 25 && seen[s.site] != null) seen[s.site]++;
        const names = Object.keys(T.sites);
        if (names.length === 2 && seen[names[0]] !== seen[names[1]]) plan.site = seen[names[0]] < seen[names[1]] ? names[0] : names[1];
        plan.other = names.find((n) => n !== plan.site) || plan.site;
      }
      if (now >= plan.execAt || now >= plan.deadline) go(plan.kind);
    }
  }

  function tickCT(room, plan, T) {
    const dm = room.dm, now = dm.liveElapsed, bots = room.bots.filter((b) => b.team === "CT" && b.alive);
    if (!bots.length) return;
    const names = Object.keys(T.sites);
    const speaker = bots[0];
    if (dm.phase === "planted" && dm.bomb.pos) {
      const bp = dm.bomb.pos, bSite = dm.bomb.site || names.find((n) => d2(T.sites[n].c, bp) < 25) || names[0];
      if (plan.phase !== "regroup" && plan.phase !== "retake") {
        plan.phase = "regroup"; plan.regroupStart = now;
        // regroup ~15 m from the bomb on the CT side
        const s = T.sites[bSite], cp = s.ctPath;
        let rg = cp[0];
        for (const i of cp) if (d3(P(room, i), bp) >= 14) rg = i;
        plan.regroup = P(room, rg);
        const spots = spotsSeeing(room, plan.regroup, 0, 6, bots.length, 1.6);
        bots.forEach((b, k) => setSpot(room, b, spots[k] != null ? P(room, spots[k]) : plan.regroup, bp));
        radio(room, "CT", speaker, `Bomb planted ${bSite}, group up for the retake`);
      }
      const left = dm.t;
      const near = bots.filter((b) => d3(b.pos, plan.regroup) < 7).length;
      const must = left < (bots.some((b) => dm.players.get(b.id)?.hasKit) ? 15 : 20);
      if (plan.phase === "regroup" && (near >= Math.max(1, bots.length - 1) || must || bots.length === 1)) {
        plan.phase = "retake";
        const defuser = bots.filter((b) => dm.players.get(b.id)?.hasKit).sort((a, b) => d3(a.pos, bp) - d3(b.pos, bp))[0]
          || bots.slice().sort((a, b) => d3(a.pos, bp) - d3(b.pos, bp))[0];
        const guards = spotsSeeing(room, bp, 3, 9, bots.length, 2.5);
        bots.forEach((b, k) => {
          if (b === defuser) setSpot(room, b, bp, null, { mode: "move", exact: true });
          else setSpot(room, b, guards[k] != null ? P(room, guards[k]) : bp, [bp[0] * 2 - b.pos[0], bp[1], bp[2] * 2 - b.pos[2]], { mode: "move" });
          const pp = dm.players.get(b.id);
          if (pp && pp.grenades.flash > 0 && b !== defuser) plan.util.push({ b, type: "flash", at: [bp[0], bp[1] + 3, bp[2]], when: now + rnd(0, 0.6) });
        });
        radio(room, "CT", defuser, defuser === bots[0] ? "Going for the defuse, cover me" : "Retake now! I've got the kit");
      }
      return;
    }
    if (!plan.setupDone) {
      plan.setupDone = true;
      const used = new Set();
      for (const b of bots) {
        const role = plan.roles.get(b.id), a = plan.assign.get(b.id) || {};
        if (!a.site || role === "mid" || role === "rotator") {
          setSpot(room, b, P(room, T.mid), P(room, T.midWatch));
          continue;
        }
        const s = T.sites[a.site];
        if (role === "aggressor") {
          const r = s.routes.find((x) => x.aggro != null) || s.routes[0];
          if (r && r.aggro != null) { setSpot(room, b, P(room, r.aggro), P(room, r.aggroWatch), { until: rnd(14, 24) }); b.brain.vxAggroSite = a.site; continue; }
        }
        let holds = s.holds.filter((h) => !used.has(h.i));
        if (role === "awper") holds = holds.slice().sort((x, y) => d3(P(room, y.i), P(room, y.watch)) - d3(P(room, x.i), P(room, x.watch)));
        else holds = shuffle(holds);
        const h = holds[0] || s.holds[0];
        used.add(h.i);
        setSpot(room, b, P(room, h.i), P(room, h.watch));
      }
      const anchorB = bots.find((b) => plan.assign.get(b.id)?.site === names[1]);
      const sayer = anchorB || speaker;
      radio(room, "CT", sayer, { standard: "Standard setup, two each site", stackA: `Stacking ${names[0]} this round`, stackB: `Stacking ${names[1]||names[0]} this round`, aggressive: "I'll push for info, fall back after", retake: "Playing for the retake, stay alive" }[plan.kind] || "Setting up");
    }
    // aggressor falls back to his site after the early peek
    for (const b of bots) {
      const br = b.brain;
      if (br.vxAggroSite && br.vx && br.vx.until && now > br.vx.until) {
        const s = T.sites[br.vxAggroSite], h = pick(s.holds);
        setSpot(room, b, P(room, h.i), P(room, h.watch));
        br.vxAggroSite = null;
      }
    }
    // information -> rotations
    const recent = plan.sightings.filter((s) => now - s.t < 6);
    for (const sName of names) {
      const ids = new Set(recent.filter((s) => s.site === sName).map((s) => s.who));
      plan.rotatedSites = plan.rotatedSites || new Set();
      if (plan.rotatedSites.has(sName) || ids.size < 2) continue;
      plan.rotatedSites.add(sName);
      const s = T.sites[sName];
      const free = s.holds.slice();
      shuffle(free);
      let moved = 0;
      for (const b of bots) {
        const role = plan.roles.get(b.id), a = plan.assign.get(b.id) || {};
        const isHere = a.site === sName;
        const goes = role === "mid" || role === "rotator" || (!isHere && ids.size >= 3 && moved === 0 && role !== "awper");
        if (!goes || isHere) continue;
        const h = free.pop() || s.holds[0];
        setSpot(room, b, P(room, h.i), P(room, h.watch), { mode: "hold" });
        a.site = sName; plan.assign.set(b.id, a); moved++;
      }
      // the anchor there throws something at them
      const anchor = bots.find((b) => (plan.assign.get(b.id) || {}).site === sName);
      const last = recent.filter((x) => x.site === sName).pop();
      const pp = anchor && dm.players.get(anchor.id);
      if (pp && last) {
        const ty = ["incendiary", "he", "molotov", "flash"].find((g) => pp.grenades[g] > 0);
        if (ty) plan.util.push({ b: anchor, type: ty, at: last.pos, when: now + 0.3 });
      }
      radio(room, "CT", anchor || speaker, `${ids.size >= 3 ? "Lots" : "Two"} ${sName}! Rotate ${sName}`);
    }
  }

  // ================================================================ grenade throws
  const G = 9.81 * 2.07;
  // Solve the throw: which strength and pitch put the grenade closest to the target from this eye position.
  function solveThrow(room, eye, target) {
    const dx = target[0] - eye[0], dz = target[2] - eye[2], R = Math.hypot(dx, dz), h = target[1] - eye[1];
    const yaw0 = Math.atan2(-dx, -dz);
    const speeds = R > 18 ? [["full", 18.5], ["mid", 9.5]] : R > 7 ? [["mid", 9.5], ["full", 18.5], ["lob", 4.2]] : [["lob", 4.2], ["mid", 9.5]];
    const cands = [];
    for (const [k, v] of speeds) {
      const disc = v ** 4 - G * (G * R * R + 2 * h * v * v);
      if (disc < 0) continue;
      for (const sign of [-1, 1]) {
        const th = Math.atan((v * v + sign * Math.sqrt(disc)) / (G * Math.max(0.1, R)));
        if (th <= 1.25) cands.push({ k, v, th });
      }
    }
    let choice = null;
    const tryYaw = (off) => {
      const yaw = yaw0 + off;
      for (const c of cands) {
        const land = simulate(room, eye, yaw, c.th, c.v);
        const err = land ? d3(land, target) : 99;
        if (!choice || err < choice.err) choice = { k: c.k, th: c.th, err, yaw };
        if (err < 2) return true;
      }
      return false;
    };
    if (tryYaw(0)) return choice;
    // the direct flight hits a wall or a ceiling: aim a little to either side and let it bounce in
    if (!choice || choice.err > 3) for (const off of [0.1, -0.1, 0.22, -0.22, 0.4, -0.4]) if (tryYaw(off)) break;
    return choice;
  }
  const eyeOf = (b) => (b.ms.eyePos ? b.ms.eyePos() : [b.pos[0], b.pos[1] + 1.6, b.pos[2]]);
  // maxErr: only throw if the grenade is predicted to land within this many metres of the target
  function throwAt(room, b, type, target, maxErr) {
    const dm = room.dm, p = dm.players.get(b.id);
    if (!p || !(p.grenades[type] > 0) || !room.dmThrow) return false;
    const e0 = eyeOf(b);
    if (Math.hypot(target[0] - e0[0], target[2] - e0[2]) > 19) return false;     // out of range: keep walking
    const choice = solveThrow(room, e0, target);
    if (!choice || (maxErr != null && choice.err > maxErr)) return false;
    // dmThrow aims a little above the crosshair; invert that so the grenade leaves at angle th
    let pitch = choice.th;
    for (let i = 0; i < 5; i++) pitch = choice.th - (10 * Math.PI / 180) * (1 - Math.abs(pitch) / (Math.PI / 2));
    b.ms.yaw = choice.yaw; b.ms.pitch = pitch;
    b.lastCmd = { yaw: choice.yaw, pitch };
    room.dmThrow(b, { type, k: choice.k });
    b.lastCmd = null;
    (room._vxThrowLog || (room._vxThrowLog = [])).push({ type, err: +choice.err.toFixed(2), k: choice.k, round: dm.round });
    return true;
  }
  function simulate(room, eye, yaw, th, v) {
    const dir = [-Math.sin(yaw) * Math.cos(th), Math.sin(th), -Math.cos(yaw) * Math.cos(th)];
    const n = { pos: [eye[0] + dir[0] * 0.4, eye[1] + dir[1] * 0.4 - 0.12, eye[2] + dir[2] * 0.4], vel: [dir[0] * v, dir[1] * v, dir[2] * v], rest: false };
    for (let i = 0; i < 240; i++) { if (VXG.stepNade(room.world, n, 1 / 60)) return n.pos; if (n.rest) return n.pos; }
    return n.pos;
  }

  // ================================================================ per-tick team brain
  function regionOf(T, pos, nav) {
    const ni = nav.nearest(pos, false).i;
    let best = null, bd = 28;
    for (const s of Object.values(T.sites)) if (s.f.dist[ni] < bd) { bd = s.f.dist[ni]; best = s.name; }
    return best;
  }
  function tick(room) {
    const dm = room.dm;
    if (!dm || !room.nav || !room._vxPlan) return;
    if (dm.phase !== "live" && dm.phase !== "planted") return;
    const now = room.time;
    if (room._vxNext && now < room._vxNext) return;
    room._vxNext = now + 0.2;
    const T = tac(room);
    // information: who sees whom, where
    for (const b of room.bots) {
      if (!b.alive || !b.brain || !b.brain.target) continue;
      const plan = room._vxPlan[b.team]; if (!plan) continue;
      const tg = b.brain.target, site = regionOf(T, tg.pos, room.nav);
      if (site) plan.sightings.push({ site, who: tg.id, t: dm.liveElapsed, pos: [...tg.pos] });
      if (plan.sightings.length > 60) plan.sightings.splice(0, plan.sightings.length - 60);
      if (b.team === "CT" && !plan.said.has("spot" + site) && site) { plan.said.add("spot" + site); radio(room, "CT", b, `Contact ${site}`); }
    }
    if (room._vxPlan.T) tickT(room, room._vxPlan.T, T);
    if (room._vxPlan.CT) tickCT(room, room._vxPlan.CT, T);
    // grenades queued by the plans
    for (const team of ["T", "CT"]) {
      const plan = room._vxPlan[team]; if (!plan) continue;
      plan.util = plan.util.filter((u) => {
        if (!u.b.alive) return false;
        if (dm.liveElapsed < u.when) return true;
        if (u.b.brain && u.b.brain.target && u.type !== "flash") return true;      // busy fighting: later
        if (!(dm.players.get(u.b.id)?.grenades[u.type] > 0)) return false;
        if (u.until == null) u.until = dm.liveElapsed + 40;                        // how long it keeps trying (they walk there first)
        if (u.nextTry && now < u.nextTry) return true;
        u.nextTry = now + 0.5;
        // throw only when the solved flight really lands at the target; otherwise try again from the
        // next spot along the bot's route, and give up (keeping the grenade) when time runs out
        if (throwAt(room, u.b, u.type, u.at, u.type === "smoke" ? 3.5 : 3)) return false;
        if (dm.liveElapsed < u.until) return true;
        (room._vxExpired || (room._vxExpired = [])).push(u.type + "@" + Math.round(u.b.pos[0]) + "," + Math.round(u.b.pos[2]) + "->" + u.at.map((v) => Math.round(v)).join(","));
        return false;
      });
    }
  }

  // ================================================================ hooks used by bots.js
  function goal(brain) {
    const v = brain.vx, dm = brain.m.dm;
    if (!v || !v.spot || !dm || (dm.phase !== "live" && dm.phase !== "planted")) return null;
    return { p: v.spot, hold: v.mode === "hold" };
  }
  function hold(brain) {
    const v = brain.vx, dm = brain.m.dm;
    if (!v || !v.spot || !dm || (dm.phase !== "live" && dm.phase !== "planted")) return null;
    if (v.until && dm.liveElapsed < v.until && v.mode === "move") return { wait: true, watch: v.watch };    // entry waits for the flash
    return { near: d2(brain.bot.pos, v.spot) < 1.1 && Math.abs(brain.bot.pos[1] - v.spot[1]) < 2, watch: v.watch, walk: v.walk, hold: v.mode === "hold" };
  }
  function reset(room) { room._vxPlan = {}; for (const b of room.bots) if (b.brain) b.brain.vx = null; }

  const api = { analyse, roundStart, tick, goal, hold, buyBot, reset, throwAt, solveThrow, tac, persona };
  window.VXT = api;      // test / debug hook
  return api;
})();
