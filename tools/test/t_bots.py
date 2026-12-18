"""Let bots play: do Ts plant and CTs go for the defuse?  Human idles (frozen on spawn is fine)."""
import sys
from lib import *

def main():
    secs = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=8, shoot=True, team='CT')
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{difficulty:'hard'}})")
        g.page.evaluate('window.__voxstrike.renderWorld = function(){}')
        seen = []
        t0 = time.time(); last = None
        # speed the test up: shorten freeze and the round clock isn't touched
        host_eval(g, "m.cfg.freezeTime=3; m.t=Math.min(m.t,3); return 1")
        while time.time() - t0 < secs:
            d = dm(g)
            if d:
                key = (d['round'], d['phase'], d['bomb']['state'], d['winner'])
                if key != last:
                    last = key
                    print(f"[{int(time.time()-t0):4d}s tick {host_eval(g,'return r.tick')}] round {d['round']} {d['phase']:8s} bomb={d['bomb']['state']:8s} site={d['bomb'].get('site')} winner={d['winner']} reason={d['reason']} score={d['score']} t={d['t']:.1f}")
            time.sleep(1.5)
        print('alive:', host_eval(g, "return r.entities.map(e=>e.team+(e.alive?'+':'-')).join(' ')"))
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
if __name__ == '__main__':
    main()
