"""Bots: after the plant, remove the Ts; CT bots must walk to the bomb and defuse it."""
from lib import *
def main():
    with Game(GAME_DIR, size=(320, 180)) as g:
        start(g, bots=8, shoot=True, team='CT')
        g.page.evaluate('window.__voxstrike.renderWorld = function(){}')
        host_eval(g, "m.cfg.freezeTime=3; m.t=Math.min(m.t,3); return 1")
        for i in range(200):
            ff(g, 2)
            if dm(g)['phase'] == 'planted': break
        print('planted after', (i+1)*2, 's', dm(g)['bomb'])
        host_eval(g, "for (const e of r.entities) if (e.team==='T' && e.alive) r.applyDamage(e,'chest',9999,{armorPenetration:1},null,null,null,{},null); return 1")
        last=None
        for i in range(40):
            ff(g, 2)
            d = dm(g)
            alive = host_eval(g, "return r.entities.filter(e=>e.alive&&e.team==='CT').map(e=>[e.id, e.pos.map(v=>+v.toFixed(1)), e.brain&&e.brain.wantUse])")
            key=(d['phase'], bool(d['defuse']))
            if i % 3 == 0: print(f"   t+{(i+1)*2}s", [(a[0], a[1][0], a[1][2]) for a in alive], host_eval(g, "return r.entities.filter(e=>e.alive&&e.team==='CT'&&e.brain).map(e=>[e.id, e.brain.goal&&e.brain.goal.kind||e.brain.mode||null, e.brain.stuck|0, (e.brain.path||[]).length])"))
            if key!=last:
                last=key; print(f"[+{(i+1)*2:3d}s] {d['phase']} t={d['t']:.1f} defuse={d['defuse']} win={d['winner']}/{d['reason']} bomb@{d['bomb']['pos']} CT={alive}")
            if d['phase']=='ended': break
        print('errors', g.errors)
main()
