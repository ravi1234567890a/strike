"""Defuse scenario: CT with/without kit holds E next to a planted bomb; cannot move/shoot meanwhile."""
import sys
from lib import *

def setup_planted(g, kit, slow=False):
    host_eval(g, f"""
      const p=m.players.get(h.id); p.hasKit={str(kit).lower()};
      {'m.cfg.defuseTime=60; m.cfg.defuseTimeKit=40;' if slow else ''}
      const pos=[...h.pos]; pos[0]+=0.9;
      m.bomb={{state:'planted',carrier:null,pos:pos,site:'A'}}; m.phase='planted'; m.t=38; m.plant=null; return 1""")

def main():
    with Game(GAME_DIR, size=(960, 540)) as g:
        start(g, bots=2, shoot=False, team='CT')
        print('my team', g.js('__voxstrike.player.team'))
        skip_freeze(g); ticks(g, 5)
        teleport(g, site_node(g, SITE_A), 0)
        # 1) no kit, slow so we can screenshot
        setup_planted(g, False, slow=True)
        wait_js(g, "__vxdm.S.snap && __vxdm.S.snap.phase==='planted'", 60)
        # far from bomb? not far: 0.9 m. press E
        mag0 = host_eval(g, "return r.cur(h).w.mag"); p0 = host_eval(g, "return [...h.pos]")
        g.page.keyboard.down('KeyE'); g.page.keyboard.down('KeyW'); g.page.mouse.down()
        wait_js(g, f"{ROOM}.dm.defuse && {ROOM}.dm.defuse.progress > 0.4", 90)
        d = dm(g); print('no kit defuse need:', d['defuse']['need'] if d['defuse'] else None)
        g.shot(f'{OUT}/defuse_nokit.png')
        p1 = host_eval(g, "return [...h.pos]")
        print('moved while defusing:', round(max(abs(a-b) for a, b in zip(p0, p1)), 3), '| mag', mag0, host_eval(g, "return r.cur(h).w.mag"))
        g.page.keyboard.up('KeyE'); g.page.keyboard.up('KeyW'); g.page.mouse.up()
        wait_js(g, f"!{ROOM}.dm.defuse", 120); print('after release defuse (aborted):', dm(g)['defuse'])
        # 2) with kit: need == 5 (real values)
        host_eval(g, "m.cfg.defuseTime=10; m.cfg.defuseTimeKit=5; m.players.get(h.id).hasKit=true; return 1")
        ticks(g, 5)
        host_eval(g, "m.cfg.defuseTimeKit=40; return 1")
        g.page.keyboard.down('KeyE')
        wait_js(g, f"{ROOM}.dm.defuse && {ROOM}.dm.defuse.progress > 0.5", 90)
        time.sleep(1.0); g.shot(f'{OUT}/defuse_kit.png'); print('kit defuse', dm(g)['defuse'])
        time.sleep(2.0); g.shot(f'{OUT}/defuse_kit2.png')
        g.page.keyboard.up('KeyE')
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
if __name__=='__main__':
    main()
