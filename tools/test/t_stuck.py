"""Bots-only rounds fast-forwarded; log every time a bot that should be moving makes no progress."""
from lib import *
import json as J, os, collections

def main():
    rounds = int(os.environ.get('ROUNDS', '8'))
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=9, shoot=True, team=os.environ.get('TEAM', 'CT'))
        g.js("window.__voxstrike.renderWorld=function(){}")
        host_eval(g, """window.__st={hist:{},eps:[],cnt:0};
          window.__sample=function(){const m=r.dm; if(!m||m.phase==='freeze'||m.phase==='matchover') {window.__st.hist={};return}
            for(const b of r.bots){ if(!b.alive) continue; const br=b.brain; const st=window.__st; const hh=st.hist[b.id]||(st.hist[b.id]=[]); hh.push([r.tick,b.pos[0],b.pos[1],b.pos[2]]); while(hh.length>5) hh.shift();
              if(hh.length<5) continue; const a=hh[0], z=hh[hh.length-1]; const moved=Math.hypot(z[1]-a[1],z[3]-a[3]);
              let hold=null; try{hold=VXT.hold(br)}catch(e){}
              const should=!br.target && !br.wantUse && !(hold&&(hold.wait||hold.near)) && br.path && br.pathIdx<br.path.length;
              const nx0=br.path&&br.path[br.pathIdx]; const arrived=nx0&&Math.hypot(nx0[0]-b.pos[0],nx0[2]-b.pos[2])<1.2&&br.path.length-br.pathIdx<=1;
              if(should && !arrived && moved<0.6){ const key=b.id+':'+Math.round(b.pos[0]/2)+','+Math.round(b.pos[2]/2); if(!st.seen||!st.seen[key]){ st.seen=st.seen||{}; st.seen[key]=1; const nx=br.path[br.pathIdx]; st.eps.push({id:b.id,team:b.team,round:m.round,phase:m.phase,t:+(m.t||0).toFixed(1),pos:b.pos.map(v=>+v.toFixed(1)),next:nx&&nx.map(v=>+v.toFixed(1)),pathLeft:br.path.length-br.pathIdx,ground:b.ms.onGround,duck:b.ms.ducked}); } st.cnt++; } } };
          return 1""")
        t0 = time.time()
        while time.time() - t0 < 900:
            for _ in range(10):
                ff(g, 1, chunk=60); host_eval(g, "window.__sample(); return 1")
            d = dm(g)
            if d['round'] >= rounds: break
        res = J.loads(g.js("JSON.stringify(window.__st.eps)")); cnt = g.js("window.__st.cnt")
        print('stuck samples', cnt, 'distinct episodes', len(res))
        for e in res[:40]: print('  ', e)
        open('/home/claude/out/stuck.json','w').write(J.dumps(res))
        print('navfix', g.js('JSON.stringify(window.__voxstrike.session.lan.host.core.match.nav._vxNavFix)'), 'nudges', host_eval(g, 'return r.bots.reduce((a,b)=>a+(b.brain.vxNudges||0),0)'))
        print('errors', g.errors)
main()
