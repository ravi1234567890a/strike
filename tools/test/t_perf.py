"""Phase 0 tooling in the real game (headless Chromium): performance overlay, Settings > DEBUG
buttons, debug report, a full timedemo run, and the in-game nav check against the Node one.

    python3 -I tools/test/t_perf.py            (needs: pip install playwright && playwright install chromium)
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from harness import Game

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GAME_DIR = os.environ.get("VOXSTRIKE_DIR", os.path.join(ROOT, "voxstrike-lan"))
OVERLAY_ON = "localStorage.setItem('voxstrike.settings.v1', JSON.stringify({debug:{perfOverlay:true}}));"


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        raise SystemExit(1)


with Game(GAME_DIR) as g:
    g.ctx.add_init_script(OVERLAY_ON)
    g.boot()
    check(g.js("!window.__defuseError"), "add-on started without errors")
    check(g.js("!!(window.VXPERF && window.VXTD && window.VXSTATS && window.VXNAV)"), "Phase 0 modules loaded")

    # Settings > DEBUG has the new toggle and buttons
    g.js("window.__voxstrike.settingsUI.open('debug') && 0")
    body = g.js("document.getElementById('settings-body').innerText")
    check("Performance overlay" in body and "Timedemo" in body and "Debug report" in body, "Settings > DEBUG shows overlay toggle, timedemo and debug report")
    g.js("window.__voxstrike.settingsUI.close() && 0")

    rep = g.js("VXPERF.report()")
    check("VoxStrike debug report" in rep and "GPU:" in rep and "Build:" in rep, "debug report has version, GPU and settings")

    # full timedemo from the main menu (software rendering is slow, so allow plenty of time)
    t0 = time.time()
    g.js("VXTD.start() && 0")
    g.wait("document.getElementById('vx-td-panel')", 900)
    text = g.js("document.getElementById('vx-td-panel').innerText")
    print(text)
    check("TIMEDEMO RESULTS" in text, f"timedemo finished in {time.time() - t0:.0f} s")
    last = json.loads(g.js("localStorage.getItem('voxstrike.timedemo.last')") or "null")
    check(last and last["summary"]["frames"] > 100, "results saved for the debug report")
    check(last["info"]["Run"].find("C4 planted") >= 0 or last["info"]["Run"].find("C4 effect only") >= 0, "smoke, molotov and C4 happened: " + last["info"]["Run"])
    g.wait("window.__voxstrike.state === 'menu'", 60)
    check(g.js("Math.random.toString().includes('native')"), "Math.random restored after the run")
    check("Last timedemo (" in g.js("VXPERF.report()"), "debug report includes the timedemo")

    # in-game: overlay visible, nav check gives the same answer as the Node runner
    g.start_solo()
    time.sleep(2)
    check(g.js("(()=>{const b=document.getElementById('vx-perf');return !!b && b.style.display!=='none' && /fps/.test(b.innerText)})()"), "performance overlay shows in a match")
    nav = g.js("(()=>{const r=VXNAV.run();return {passed:r.passed,edges:r.edges}})()")
    node = json.load(open(os.path.join(ROOT, "tools", "navcheck", "nav-report.json")))
    check(nav["edges"] == node["edges"] and abs(nav["passed"] - node["passed"]) <= 2, f"in-game nav check {nav} matches Node ({node['passed']}/{node['edges']})")

    check(not g.errors, "no page errors: " + "; ".join(g.errors[:3]))
print("t_perf OK")
