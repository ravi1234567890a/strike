"""Movement fuzzer: many simulated players run, jump, crouch and strafe randomly all over the map while
the breakable boards/doors are broken and restored under them (the real-world trigger for getting stuck
inside geometry).  A "pop" is a single 1/60 s step that shoves a player sideways more than 0.3 m (running moves 0.11 m)
or upward more than 1 m (a crouch-jump tuck is 0.46 m plus jump speed) - i.e. being pushed through geometry.  Run with the safety net
OFF (original engine) and ON."""
from lib import *
import time, json

FUZZ = """(cfg) => {
  const P = window.__vxPhys, r = window.__voxstrike.session.lan.host.core.match, w = r.world, nav = r.nav;
  P.stats.enabled = cfg.enabled; for (const k of ['steps','startStuck','backToFree','crouchFree','undoSolid','rescued']) P.stats[k] = 0;
  let seed = cfg.seed; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const B = P.dn, breakables = w.models.filter(m => m.breakable >= 0);
  const freeNodes = nav.nodes.filter(n => !P.solid(w, [n.p[0], n.p[1] + 0.05, n.p[2]], false));
  // bias half the movers to start next to breakables so doorways get traffic
  const nearBreak = freeNodes.filter(n => breakables.some(b => Math.hypot(n.p[0] - (b.min[0]+b.max[0])/2, n.p[2] - (b.min[2]+b.max[2])/2) < 6));
  const movers = [];
  for (let i = 0; i < cfg.n; i++) { const pool = (i % 2 && nearBreak.length) ? nearBreak : freeNodes; const node = pool[(rnd() * pool.length) | 0]; const m = new P.n0(); m.place([node.p[0], node.p[1] + 0.05, node.p[2]], rnd() * 6.28); movers.push({ m, btn: 0, yaw: rnd() * 6.28, t: 0, turn: 0 }); }
  let pops = 0, popSamples = [], below = 0;
  for (const b of breakables) w._setBroken(b, true);
  for (let s = 0; s < cfg.steps; s++) {
    if (s % 240 === 120) for (const b of breakables) w._setBroken(b, false);     // boards come back while people stand there
    if (s % 240 === 0) for (const b of breakables) w._setBroken(b, true);
    for (const o of movers) {
      if (--o.t <= 0) {
        o.t = 6 + (rnd() * 54) | 0; o.btn = 0;
        if (rnd() < 0.85) o.btn |= B.FORWARD; if (rnd() < 0.2) o.btn |= B.BACK;
        if (rnd() < 0.3) o.btn |= (rnd() < 0.5 ? B.LEFT : B.RIGHT);
        if (rnd() < 0.35) o.btn |= B.JUMP; if (rnd() < 0.25) o.btn |= B.DUCK; if (rnd() < 0.15) o.btn |= B.WALK;
        o.turn = (rnd() - 0.5) * 0.12;
      }
      o.yaw += o.turn;
      const before = [o.m.pos[0], o.m.pos[1], o.m.pos[2]], wasFree = !P.solid(w, before, o.m.ducked);
      const prevBack = P.stats.backToFree;
      o.m.step(w, (o.btn & ~B.JUMP) | ((o.btn & B.JUMP) && (s % 40 < 2) ? B.JUMP : 0), o.yaw, 0, 250 * P.U, 1 / 60);
      const mvH = Math.hypot(o.m.pos[0] - before[0], o.m.pos[2] - before[2]), mvUp = o.m.pos[1] - before[1];
      const backed = P.stats.backToFree !== prevBack;
      if ((mvH > 0.3 || mvUp > 1.0) && !backed) { pops++; if (popSamples.length < 5) popSamples.push([before.map(x => +x.toFixed(2)), o.m.pos.map(x => +x.toFixed(2)), wasFree ? 'from free' : 'from inside solid']); }
      if (o.m.pos[1] < -2) below++;
    }
  }
  for (const b of breakables) w._setBroken(b, false);
  let insideEnd = 0; for (const o of movers) if (P.solid(w, o.m.pos, o.m.ducked)) insideEnd++;
  const st = P.stats;
  return { breakables: breakables.length, steps: cfg.n * cfg.steps, pops, popSamples, belowMap: below, insideAtEnd: insideEnd, startStuck: st.startStuck, backToFree: st.backToFree, crouchFree: st.crouchFree, undoSolid: st.undoSolid, rescued: st.rescued };
}"""

def main():
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=0, shoot=False, team='CT')
        g.js("window.__voxstrike.renderWorld=function(){}")
        res = {}
        for enabled in (False, True):
            r = g.page.evaluate(FUZZ, {"enabled": enabled, "n": 80, "steps": 6000, "seed": 777})
            res[enabled] = r
            print('safety net', 'ON ' if enabled else 'OFF', json.dumps(r))
        ok = res[True]['pops'] == 0 and res[True]['insideAtEnd'] == 0
        print('RESULT', 'PASS' if ok else 'FAIL', '| pops original:', res[False]['pops'], '-> fixed:', res[True]['pops'])
        print('errors', g.errors)
if __name__ == '__main__':
    main()
