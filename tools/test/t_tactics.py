"""Bot team tactics: plans vary by round, every bot has its own job and spot, grenades get thrown."""
from lib import *
import time, collections

def main():
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=9, shoot=True, team=__import__('os').environ.get('TEAM','CT'))
        g.js("window.__voxstrike.renderWorld=function(){}")
        host_eval(g, "window.__thrown=[]; const o=r.dmThrow.bind(r); r.dmThrow=function(e,t){ if(e.bot) window.__thrown.push([e.team,t.type,r.dm.round]); return o(e,t)}; window.__radio=[]; const s=r.io.send.bind(r.io); r.io.send=(e,x)=>{ if(x.t==='chat') window.__radio.push(x.team+' '+x.name+': '+x.text); return s(e,x)}; return 1")
        an = host_eval(g, "const T=VXT.tac(r); return Object.fromEntries(Object.entries(T.sites).map(([k,s])=>[k,{routes:s.routes.length, holds:s.holds.length, inside:s.inside.length}]))")
        print('map analysis:', an)
        seen = set(); last_round = 0; t0 = time.time()
        while time.time() - t0 < 600:
            ff(g, 6, chunk=360)
            d = dm(g)
            if d['phase'] == 'live' and d['round'] not in seen and d['t'] < d.get('t', 0) + 1:
                info = host_eval(g, """const pl=r._vxPlan; const out={}; for (const tm of ['T','CT']) { const p=pl[tm]; if(!p) continue; out[tm]={kind:p.kind, site:p.site, buy:p.buy, roles:[...p.roles.entries()].map(([id,ro])=>id+':'+ro).join(' ')}; } return out""")
                seen.add(d['round']); print(f"R{d['round']}", info)
            if d['phase'] == 'live' and d['round'] in seen and d['round'] != last_round:
                ff(g, 25, chunk=360)
                spots = host_eval(g, "return r.bots.filter(b=>b.alive).map(b=>b.team+':'+(b.brain.vx&&b.brain.vx.spot?b.brain.vx.spot.map(v=>Math.round(v)).join(','):'-'))")
                print('   spots @25s', spots)
                last_round = d['round']
            if d['phase'] == 'ended' and d.get('_p') is None:
                pass
            if d['round'] >= int(__import__('os').environ.get('ROUNDS','7')): break
        print('throw log (type, predicted miss m):', host_eval(g, "return (r._vxThrowLog||[]).map(x=>x.type+':'+x.err)"))
        print('gave up:', host_eval(g, "return r._vxExpired||[]"))
        print('final score', dm(g)['score'])
        th = g.js("JSON.stringify(window.__thrown)"); import json as J; th = J.loads(th)
        print('grenades thrown by bots:', len(th), collections.Counter((x[0], x[1]) for x in th))
        rad = J.loads(g.js("JSON.stringify(window.__radio)"))
        print('radio lines:', len(rad)); [print('   ', x) for x in rad[:18]]
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1] and 'TUNNEL' not in l[1]][:5])
if __name__ == '__main__':
    main()
