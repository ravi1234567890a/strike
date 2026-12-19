"""Grenade interactions and effect visuals: molotov put out by smoke, molotov fizzling in smoke,
HE hole in smoke, C4 explosion.  Screenshots in the shots folder."""
from lib import *
import time

def nade(g, type_, off, yaw_fwd=True):
    # place a grenade on the floor `off` metres in front of the player (already at rest)
    return host_eval(g, f"""const v=window.__voxstrike.camera.getWorldDirection(new window.__vxf.T.Vector3()); const L=Math.hypot(v.x,v.z);
      const p=[h.pos[0]+v.x/L*{off}, h.pos[1]+0.3, h.pos[2]+v.z/L*{off}]; r.dmNadeSetup();
      const n={{id:r.nadeId++, type:'{type_}', owner:h.id, team:h.team, pos:p, vel:[0,-1,0], rest:false, age:0, bounces:0, landed:false}};
      r.nades.push(n); r.io.broadcast({{t:'nadeNew', id:n.id, type:n.type, pos:p, vel:n.vel, by:h.eid, tick:r.tick}}); return n.id""")

def state(g):
    return host_eval(g, "return {fires:r.fires.map(f=>f.id), smokes:r.smokes.length, nades:r.nades.length}")

VIEW_YAW = float(__import__('os').environ.get('VIEW_YAW', '0'))

def main():
    with Game(GAME_DIR, size=(960, 540)) as g:
        start(g, bots=0, shoot=False, team='T')
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{teamSize:1}})"); time.sleep(1)
        skip_freeze(g); ticks(g, 5)
        host_eval(g, "h.health=100000; return 1")
        teleport(g, site_node(g, SITE_A), 0); ticks(g, 5)
        for yaw in [0, 1.57, 3.14, 4.71]:
            g.js(f"(()=>{{const p=window.__voxstrike.player; p.yaw={yaw}; p.pitch=-0.12; return 1}})()"); time.sleep(0.8); g.shot(f'{OUT}/fx_view_{yaw}.png')
        g.js(f"(()=>{{const p=window.__voxstrike.player; p.yaw=float(YAW); p.pitch=-0.12; return 1}})()".replace('float(YAW)', str(VIEW_YAW)))
        # 1) molotov, then smoke on top -> fire out
        nade(g, 'molotov', 6); time.sleep(1.5); ticks(g, 30)
        print('vm', g.js("JSON.stringify({vis:window.__voxstrike.vmGroup.visible, alive:window.__voxstrike.player.alive, S:__vxdm.S.c4Out||__vxdm.S.nadeOut, mv:window.__voxstrike.weapons.current.vm.mount.visible, par:!!window.__voxstrike.weapons.current.vm.mount.parent, rootv:window.__voxstrike.weapons.current.vm.root.visible, pos:window.__voxstrike.vmGroup.position.toArray().map(x=>+x.toFixed(2)), cam:window.__voxstrike.vmCamera.children.length})"))
        print('fire lit:', state(g)); time.sleep(1.0); g.shot(f'{OUT}/fx_fire.png')
        print('diag', g.js("""JSON.stringify((()=>{const G=window.__voxstrike,w=G.weapons.current; const chain=[]; let o=w.vm.gunMeshes[0]; while(o){chain.push((o.name||o.type).slice(0,14)+':'+o.visible); o=o.parent;} return {alive:G.player.alive, hp:G.player.health, chain, op:w.vm.gunMeshes[0].material.opacity, cam:G.vmCamera.parent&&G.vmCamera.parent.type}})())"""))
        nade(g, 'smoke', 6); ticks(g, 120); time.sleep(0.6)
        print('after smoke on fire:', state(g), 'client fires', g.js("VXP.fires.size"))
        time.sleep(1.2); g.shot(f'{OUT}/fx_smoke.png')
        # 2) molotov into the smoke -> fizzles, no fire
        nade(g, 'molotov', 6); ticks(g, 30); time.sleep(0.4)
        print('molotov in smoke:', state(g))
        # 3) HE in the smoke -> temporary hole for line of sight
        nade(g, 'he', 6.5); ticks(g, 100); time.sleep(0.2)
        print('smoke clearUntil-time after HE:', host_eval(g, "return r.smokes.map(s=>+(s.clearUntil-r.time).toFixed(2))"))
        g.shot(f'{OUT}/fx_he_in_smoke.png')
        time.sleep(4)
        # 4) HE in the open
        host_eval(g, "r.smokes=[]; return 1"); g.js("VXP.clear()")
        nade(g, 'he', 7); ticks(g, 96); time.sleep(0.15); g.shot(f'{OUT}/fx_he.png'); time.sleep(0.5); g.shot(f'{OUT}/fx_he2.png')
        nade(g, 'flash', 9); ticks(g, 96); time.sleep(0.05); g.shot(f'{OUT}/fx_flash.png')
        time.sleep(2)
        # 5) C4: plant in front and blow it
        host_eval(g, """const v=window.__voxstrike.camera.getWorldDirection(new window.__vxf.T.Vector3()); const L=Math.hypot(v.x,v.z);
          const p=[h.pos[0]+v.x/L*14, h.pos[1], h.pos[2]+v.z/L*14]; m.bomb={state:'planted',carrier:null,pos:p,site:'A'}; m.phase='planted'; m.t=0.05; return 1""")
        wait_js(g, "__vxdm.S.snap && __vxdm.S.snap.phase==='ended'", 60); time.sleep(0.35); g.shot(f'{OUT}/fx_c4.png'); time.sleep(1.5); g.shot(f'{OUT}/fx_c4b.png')
        print('fx counts', g.js("JSON.stringify(VXP.counts)"))
        print('errors', g.errors, [l for l in g.logs if l[0] in ('error','warning') and ('fx' in l[1] or 'Error' in l[1])][:6])
if __name__ == '__main__':
    main()
