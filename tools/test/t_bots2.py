import sys
from lib import *
def main():
    secs = int(sys.argv[1]) if len(sys.argv) > 1 else 240
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=8, shoot=True, team='CT')
        g.page.evaluate('window.__voxstrike.renderWorld = function(){}')
        host_eval(g, "m.cfg.freezeTime=3; m.t=Math.min(m.t,3); return 1")
        last = None; t=0
        while t < secs:
            ff(g, 2); t += 2
            d = dm(g)
            info = host_eval(g, """
              const carrier = r.bots.find(b=>b.id===m.bomb.carrier);
              const alive = r.entities.filter(e=>e.alive);
              return {T: alive.filter(e=>e.team==='T').length, CT: alive.filter(e=>e.team==='CT').length,
                      carrier: carrier ? {pos: carrier.pos.map(v=>+v.toFixed(1)), use: carrier.brain.wantUse, site: carrier.brain.dmSite} : null}""")
            key = (d['round'], d['phase'], d['bomb']['state'])
            if key != last or t % 20 == 0:
                last = key
                print(f"[game {t:4d}s] r{d['round']} {d['phase']:8s} bomb={d['bomb']['state']:8s} t={d['t']:.1f} alive T{info['T']} CT{info['CT']} score={d['score']} win={d['winner']}/{d['reason']} carrier={info['carrier']}")
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
main()
