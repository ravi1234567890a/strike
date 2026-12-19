"""Graphics: screenshots of fixed viewpoints and frame-time measurement for each quality preset.
PRESETS env: comma list (default: whatever presets the build offers, else 'current').
Software GL (SwiftShader) is CPU-bound, so the ms numbers are only good for comparing presets."""
from lib import *
import os, time, json

VIEWS = [  # name, position source, yaw, pitch
    ("a_site", "A", 0.0, -0.10),
    ("a_site_b", "A", 2.3, -0.05),
    ("b_site", "B", 0.8, -0.08),
    ("t_spawn", "T", 3.6, -0.05),
]

MEASURE = """async () => {
  const G = window.__voxstrike, ts = [];
  let last = performance.now();
  await new Promise(res => { let n = 0; const f = () => { const t = performance.now(); ts.push(t - last); last = t; if (++n < 70) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  ts.splice(0, 10); ts.sort((a, b) => a - b);
  const info = G.renderer.info;
  return { avg: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(1), p50: +ts[ts.length >> 1].toFixed(1), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(1),
           calls: info.render.calls, tris: info.render.triangles, programs: (info.programs || []).length, textures: info.memory.textures };
}"""


def pos_for(g, key):
    if key in ("A", "B"):
        return site_node(g, SITE_A if key == "A" else SITE_B)
    sp = g.js("JSON.stringify(window.__voxstrike.map.def.spawns.%s[0].pos)" % key)
    return json.loads(sp)


def main():
    with Game(GAME_DIR, size=(1280, 720)) as g:
        start(g, bots=4, shoot=False, team='T')
        skip_freeze(g); ticks(g, 5)
        host_eval(g, "h.health=100000; return 1")
        presets = os.environ.get("PRESETS")
        avail = g.js("JSON.stringify(window.__vxgfx && window.__vxgfx.presets ? Object.keys(window.__vxgfx.presets) : [])")
        avail = json.loads(avail)
        presets = presets.split(",") if presets else (avail or ["current"])
        print("presets:", presets)
        results = {}
        for pr in presets:
            if pr != "current":
                g.js(f"window.__vxgfx.applyPreset('{pr}')"); time.sleep(1.5)
            res = {}
            for name, key, yaw, pitch in VIEWS:
                p = pos_for(g, key)
                teleport(g, p, yaw); ticks(g, 3)
                g.js(f"(()=>{{const p=window.__voxstrike.player; p.yaw={yaw}; p.pitch={pitch}; return 1}})()")
                time.sleep(1.2)
                g.shot(f"{OUT}/gfx_{pr}_{name}.png")
                res[name] = g.page.evaluate(MEASURE)
            results[pr] = res
            print(pr, json.dumps(res))
        print("errors", g.errors[:5])
        print("warnings", [l for l in g.logs if l[0] in ('error', 'warning')][:8])


if __name__ == '__main__':
    main()
