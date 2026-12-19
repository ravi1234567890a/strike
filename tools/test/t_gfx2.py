"""Graphics close-ups: dynamic sun shadows of a player on the sunlit A-site floor (off vs high),
and the lightmap filter (bilinear vs bicubic) on a baked shadow edge."""
from lib import *
import time, json


def main():
    with Game(GAME_DIR, size=(1280, 720)) as g:
        start(g, bots=1, shoot=False, team='T')
        skip_freeze(g); ticks(g, 5)
        host_eval(g, "h.health=100000; return 1")
        g.js("window.__vxgfx.applyPreset('ultra')"); time.sleep(1)
        p = site_node(g, SITE_A)
        teleport(g, p, 0); ticks(g, 3)
        # park the bot 4 m in front of us, facing us, and stop its brain
        host_eval(g, """const b=r.bots[0]; b.brain.update=()=>{}; b.brain.goalFor=()=>null;
            const yaw=window.__voxstrike.player.yaw; const f=[-Math.sin(0.35), 0, -Math.cos(0.35)];
            b.ms.place([h.pos[0]+f[0]*4, h.pos[1], h.pos[2]+f[2]*4], 0); return 1""")
        g.js("(()=>{const p=window.__voxstrike.player; p.yaw=0.35; p.pitch=-0.35; return 1})()")
        time.sleep(2)
        for q in ["off", "high"]:
            g.js(f"window.__vxgfxSet('shadows','{q}')"); time.sleep(1.5)
            g.shot(f"{OUT}/gfx_shadow_{q}.png")
        print("shadow uniforms on:", g.js("window.__vxgfx.uniforms.vxShadowOn.value"))
        # lightmap filter on a baked shadow edge (look down at the floor near a wall)
        g.js("(()=>{const p=window.__voxstrike.player; p.yaw=2.3; p.pitch=-0.6; return 1})()"); time.sleep(1)
        for f in ["bilinear", "bicubic"]:
            g.js(f"window.__vxgfxSet('lmFilter','{f}')"); time.sleep(1.5)
            g.shot(f"{OUT}/gfx_lm_{f}.png")
        g.js("window.__vxgfxSet('perfHud', true)"); time.sleep(2)
        g.shot(f"{OUT}/gfx_perfhud.png")
        print("perf hud:", g.js("document.getElementById('vx-perf-gfx').textContent"))
        print("preset now:", g.js("window.__voxstrike && JSON.stringify(window.__debug ? 0 : 0)"), g.js("localStorage.getItem('voxstrike.settings.v1') ? 1 : 0"))
        print("errors", g.errors[:5])


if __name__ == '__main__':
    main()
