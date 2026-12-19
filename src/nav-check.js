/* VoxStrike: nav validator (Phase 0, workstream C).
 *
 * Walks a test bot along every edge of the nav graph with the game's own movement code and the
 * same steering the bot brain uses (turn toward the next node, accelerate, jump when stuck), and
 * reports the edges it cannot cross: ledges, boards, missing jumps, drops off the map.  The list
 * is the Phase 3 fix list for navigation, instead of guessing from bots that look stuck.
 *
 * The same code runs in two places:
 *   - in the game:  VXNAV.run()            (uses the live room's map; results in the console)
 *   - in Node:      node tools/navcheck/run.mjs   (same physics, extracted from the base game)
 * It only needs the collision world, the nav graph and the movement step (e0) + constants (yt).
 */
const VXNAV = (() => {
  const DT = 1 / 60;
  const DEF = {
    speed: 5.461,        // m/s: AK-47 / XM1014 class, the slowest weapon bots usually carry (AWP 3.81 aside)
    limit: 3,            // seconds an edge may take (plan: "cannot cross in 3 s")
    reach: 0.8,          // metres: the bot brain counts a node as reached at 0.8 m (x/z)
    levelTol: 1.2,       // metres: reached x/z but this far above/below the node = wrong level
  };

  // One frame of bot locomotion, copied from the bot brain's update() (no target, no crowding).
  function stepBot(world, ms, wish, speed, st, dt, P) {
    const ux = wish ? wish[0] * speed : 0, uz = wish ? wish[2] * speed : 0;
    const f = Math.min(1, dt * (ms.onGround ? 6 : 1.5));
    ms.vel[0] += (ux - ms.vel[0]) * f;
    ms.vel[2] += (uz - ms.vel[2]) * f;
    ms.vel[1] -= P.yt.gravity * dt;
    const x0 = ms.pos[0], z0 = ms.pos[2];
    const g = P.e0(world, ms.pos, ms.vel, dt, P.yt.halfWidth, P.yt.standHeight, ms);
    ms.onGround = g.onGround;
    const moved = Math.hypot(ms.pos[0] - x0, ms.pos[2] - z0);
    if (wish && moved < speed * dt * 0.2) st.stuck += dt; else st.stuck = 0;
    if (st.stuck > 0.35 && ms.onGround) { ms.vel[1] = P.yt.jumpSpeed; st.jumps++; st.stuck = 0; }
  }

  function settle(world, p, P) {
    const ms = { pos: [p[0], p[1] + 0.05, p[2]], vel: [0, 0, 0], onGround: false, ducked: false };
    const st = { stuck: 0, jumps: 0 };
    for (let i = 0; i < 90 && !ms.onGround; i++) stepBot(world, ms, null, 0, st, DT, P);
    for (let i = 0; i < 6; i++) stepBot(world, ms, null, 0, st, DT, P);
    return ms;
  }

  // Try to walk from node a to node b. Returns { ok, why, t, jumps, end }.
  function walkEdge(world, a, b, P, o) {
    const ms = settle(world, a.p, P);
    const start = [...ms.pos];
    const dist = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
    const limit = Math.max(o.limit, (dist / o.speed) * 1.5 + 0.5);
    const st = { stuck: 0, jumps: 0 };
    let t = 0, low = ms.pos[1], best = Infinity, bestT = 0;
    while (t < limit) {
      const dx = b.p[0] - ms.pos[0], dz = b.p[2] - ms.pos[2], d = Math.hypot(dx, dz);
      if (d < o.reach && ms.onGround) {      // still falling off a ledge: judge where it lands
        if (Math.abs(ms.pos[1] - b.p[1]) <= o.levelTol) return { ok: true, t, jumps: st.jumps, start, end: [...ms.pos] };
        return { ok: false, why: ms.pos[1] < b.p[1] ? "below" : "above", t, jumps: st.jumps, start, end: [...ms.pos] };
      }
      if (d < best - 0.05) { best = d; bestT = t; }
      stepBot(world, ms, d > 0.05 ? [dx / d, 0, dz / d] : null, o.speed, st, DT, P);
      low = Math.min(low, ms.pos[1]);
      t += DT;
      if (ms.pos[1] < Math.min(a.p[1], b.p[1]) - 4) return { ok: false, why: "fell", t, jumps: st.jumps, start, end: [...ms.pos] };
    }
    const why = t - bestT > 1 ? "blocked" : "slow";
    return { ok: false, why, t, jumps: st.jumps, start, end: [...ms.pos], closest: +best.toFixed(2) };
  }

  // Breadth-first reachability over the edges that passed.
  function reach(nodes, okEdge, from) {
    const seen = new Uint8Array(nodes.length), q = [from];
    seen[from] = 1;
    while (q.length) {
      const i = q.shift();
      for (const e of nodes[i].edges) if (!seen[e.to] && okEdge(i, e.to)) { seen[e.to] = 1; q.push(e.to); }
    }
    return seen;
  }

  /* Check every directed edge.  world: collision world, nav: nav graph, P: { e0, yt }.
   * opts.onProgress(done, total) is called every 200 edges. */
  function validate(world, nav, P, opts = {}) {
    const o = { ...DEF, ...opts };
    const nodes = nav.nodes, r3 = (v) => v.map((x) => +x.toFixed(2));
    const t0 = Date.now();
    const total = nodes.reduce((s, n) => s + n.edges.length, 0);
    const fails = [], jumpOnly = [], badNodes = [];
    const pass = new Set();
    let done = 0;
    for (const n of nodes) {
      const s = settle(world, n.p, P);
      if (Math.abs(s.pos[1] - n.p[1]) > 1) badNodes.push({ node: n.i, p: r3(n.p), settled: r3(s.pos) });
    }
    for (const a of nodes) {
      for (const e of a.edges) {
        const b = nodes[e.to];
        const r = walkEdge(world, a, b, P, o);
        if (r.ok) {
          pass.add(a.i + ">" + b.i);
          if (r.jumps) jumpOnly.push({ from: a.i, to: b.i, a: r3(a.p), b: r3(b.p), jumps: r.jumps, t: +r.t.toFixed(2) });
        } else {
          fails.push({ from: a.i, to: b.i, a: r3(a.p), b: r3(b.p), why: r.why, t: +r.t.toFixed(2), end: r3(r.end), closest: r.closest,
            rise: +(b.p[1] - a.p[1]).toFixed(2), len: +Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]).toFixed(2) });
        }
        if (++done % 200 === 0 && o.onProgress) o.onProgress(done, total);
      }
    }
    // Edges that fail in both directions are the ones worth fixing first (no route at all).
    const failSet = new Set(fails.map((f) => f.from + ">" + f.to));
    for (const f of fails) f.bothWays = failSet.has(f.to + ">" + f.from);
    const byWhy = {};
    for (const f of fails) byWhy[f.why] = (byWhy[f.why] || 0) + 1;

    // Reachability with only the edges that work, from the node nearest each spawn / site.
    const spots = {};
    for (const [k, p] of Object.entries(o.spots || {})) {
      let best = 0, bd = Infinity;
      for (const n of nodes) { const d = (n.p[0] - p[0]) ** 2 + ((n.p[1] - p[1]) * 3) ** 2 + (n.p[2] - p[2]) ** 2; if (d < bd) { bd = d; best = n.i; } }
      spots[k] = best;
    }
    const okEdge = (i, j) => pass.has(i + ">" + j);
    const reachable = {};
    for (const [k, i] of Object.entries(spots)) {
      const seen = reach(nodes, okEdge, i);
      reachable[k] = Object.fromEntries(Object.entries(spots).map(([k2, j]) => [k2, !!seen[j]]));
      reachable[k]._nodes = seen.reduce((s, x) => s + x, 0);
    }
    return {
      when: new Date().toISOString(), seconds: +((Date.now() - t0) / 1000).toFixed(1), options: { speed: o.speed, limit: o.limit, reach: o.reach, levelTol: o.levelTol },
      nodes: nodes.length, edges: total, passed: total - fails.length, failed: fails.length, byWhy,
      bothWays: fails.filter((f) => f.bothWays).length / 2,
      badNodes, isolated: (nav.isolated || []).length, spots, reachable,
      fails: fails.sort((x, y) => (y.bothWays - x.bothWays) || x.from - y.from || x.to - y.to),
      jumpOnly,
    };
  }

  // In the game: check the live room's map.  Results are logged and kept on window.__vxNavReport.
  function run(opts = {}) {
    const g = typeof window !== "undefined" && window.__voxstrike;
    const room = g && g.session && g.session.lan && g.session.lan.host && g.session.lan.host.core && g.session.lan.host.core.match;
    const world = room ? room.world : g && g.map && g.map.world, nav = room ? room.nav : g && g.map && g.map.nav;
    if (!world || !nav) throw new Error("start a match first (the nav graph loads with the map)");
    const rep = validate(world, nav, { e0, yt }, opts);
    window.__vxNavReport = rep;
    console.log(`[nav] ${rep.passed}/${rep.edges} edges OK, ${rep.failed} failed`, rep.byWhy, rep);
    return rep;
  }

  const api = { validate, walkEdge, run, DEF };
  if (typeof window !== "undefined") window.VXNAV = api;
  return api;
})();
