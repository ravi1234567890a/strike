"""Full match soak: fast-forward bot rounds through halftime and match end."""
from lib import *
import time

def main():
    with Game(GAME_DIR, size=(480, 270)) as g:
        start(g, bots=9, shoot=True, team='CT')
        g.js("window.__voxstrike.renderWorld=function(){}")
        seen = []; last = None; t0 = time.time(); half = None
        heap0 = g.js("performance.memory?performance.memory.usedJSHeapSize:0")
        while time.time() - t0 < 900:
            ff(g, 20, chunk=300)
            d = dm(g)
            if d is None: print('dm gone'); break
            key = (d['round'], d['phase'])
            if d['phase'] == 'ended' and last != key:
                seen.append((d['round'], d['winner'], d['reason'], dict(d['score'])))
                print('round', d['round'], d['winner'], d['reason'], d['score'], 'money me', [p['money'] for p in d['players'] if p['id']=='p1'])
            if d['round'] == 13 and half is None and d['phase'] == 'freeze':
                half = host_eval(g, "return {me:h.team, money:m.players.get(h.id).money}"); print('after halftime:', half)
            last = key
            if d['phase'] == 'matchover':
                print('MATCH OVER', d['score'], d['winner']); ff(g, 14, chunk=300)
                print('after restart:', json.dumps(dm(g) and {k: dm(g)[k] for k in ('round','phase','score')})); break
        heap1 = g.js("performance.memory?performance.memory.usedJSHeapSize:0")
        print('heap MB', round(heap0/1e6), '->', round(heap1/1e6), 'sim minutes', round(host_eval_room(g, 'return r.tick')/3600, 1))
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1] and 'TUNNEL' not in l[1]][:8])
if __name__ == '__main__':
    main()
