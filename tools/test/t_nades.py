"""Grenades: buy, equip with 4, throw with the mouse, then check host effects."""
from lib import *
import time

def throw(g, button='left'):
    g.page.mouse.down(button=button); time.sleep(0.15); g.page.mouse.up(button=button)

def main():
    with Game(GAME_DIR, size=(640, 360)) as g:
        start(g, bots=2, shoot=False, team='T')
        g.js("window.__voxstrike.renderWorld=window.__voxstrike.renderWorld")
        host_eval(g, "m.players.get(h.id).money=16000; return 1"); time.sleep(0.5)
        for t in ['he', 'flash', 'smoke', 'molotov']:
            g.page.evaluate("t=>window.__voxstrike.session.net.send('dmbuy',{k:'nade',id:t})", t)
        ticks(g, 10); time.sleep(1)
        print('host grenades', host_eval(g, "return JSON.stringify(m.players.get(h.id).grenades)"))
        g.page.keyboard.press('Digit4'); time.sleep(1)
        throw(g); time.sleep(1)
        print('throw during freeze (should be refused):', host_eval(g, "return (r.nades||[]).length"), host_eval(g, "return JSON.stringify(m.players.get(h.id).grenades)"))
        skip_freeze(g); ticks(g, 5)
        # put an enemy bot 4 m in front of the player and look slightly down
        host_eval(g, """const b=r.entities.find(e=>e.bot&&e.team!==h.team); const v=window.__voxstrike.camera.getWorldDirection(new window.__vxf.T.Vector3()); const L=Math.hypot(v.x,v.z); const d=[v.x/L,0,v.z/L]; b.ms.place([h.pos[0]+d[0]*4,h.pos[1],h.pos[2]+d[2]*4],0); b.health=100; b.armor=0; window.__vb=b.id; return 1""")
        sel = g.js("__vxdm.S.nadeSel"); print('selected', sel, 'out', g.js("__vxdm.S.nadeOut"))
        res = {}
        order = g.js("JSON.stringify(Object.keys(__vxdm.S.me.nades).filter(k=>__vxdm.S.me.nades[k]>0))")
        for i in range(4):
            if not g.js("__vxdm.S.nadeOut"): g.page.keyboard.press('Digit4'); time.sleep(0.6)
            sel = g.js("__vxdm.S.nadeSel")
            hp0 = host_eval(g, """const b=r.entities.find(e=>e.id===window.__vb); b.health=100; b.alive=true; b.armor=0;
              const v=window.__voxstrike.camera.getWorldDirection(new window.__vxf.T.Vector3()); const L=Math.hypot(v.x,v.z); const d=[v.x/L,0,v.z/L];
              b.ms.place([h.pos[0]+d[0]*4,h.pos[1],h.pos[2]+d[2]*4], Math.atan2(d[0],d[2])); b.yaw=Math.atan2(d[0],d[2]); b.pitch=0;
              window.__hold && clearInterval(window.__hold); const p0=[...b.pos]; window.__hold=setInterval(()=>{b.ms.place(p0,b.yaw)},50);
              if(!r._dbgDet){r._dbgDet=1; const o=r.dmDetonate; r.dmDetonate=function(n){window.__det=[n.type,n.pos.map(x=>+x.toFixed(2)),Math.hypot(n.pos[0]-b.pos[0],n.pos[2]-b.pos[2]).toFixed(2)]; const rr=o.call(this,n); window.__det.push(+(Math.max(0,(b.blindUntil||0)-r.time)).toFixed(2)); return rr}; const sd=r.io.send.bind(r.io); r.io.send=(e,x)=>{if(x.t==='dmflash') window.__pf=x; return sd(e,x)}}
              return b.health""")
            throw(g, 'right'); time.sleep(2.5); ticks(g, 200)
            res[sel] = host_eval(g, "const b=r.entities.find(e=>e.id===window.__vb); return {hp:Math.round(b.health), blind:Math.max(0,(b.blindUntil||0)-r.time).toFixed(2), smokes:r.smokes.length, fires:r.fires.length, nades:r.nades.length}")
            print(sel, res[sel], 'det', g.js('JSON.stringify(window.__det)'), 'player flash msg', g.js('JSON.stringify(window.__pf||null)'))
            g.shot(f'{OUT}/nade_{sel}.png')
        print('left', host_eval(g, "return JSON.stringify(m.players.get(h.id).grenades)"))
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
if __name__ == '__main__':
    main()
