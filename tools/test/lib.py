"""Helpers shared by the scenario tests (they drive the real game headlessly)."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from harness import Game

OUT = '/tmp/claude-0/s/501615931260/scratchpad/shots'
os.makedirs(OUT, exist_ok=True)
GAME_DIR = '/home/claude/voxstrike/voxstrike-lan'

ROOM = "window.__voxstrike.session.lan.host.core.match"
SITE_A = ([5, 5.5, 18], [23, 10, 35])
SITE_B = ([-35, 5.5, -42], [-19, 10, -26])


def start(g, bots=2, shoot=False, team=None):
    g.boot()
    g.start_solo()
    g.js("(()=>{const g=window.__voxstrike; window.__input.locked=true; window.__input.lockTarget=g.canvas; return 1})()")
    g.page.evaluate(f"window.__voxstrike.session.net.send('rules',{{rules:{{botCount:{bots},botsShoot:{str(shoot).lower()}}}}})")
    if team and team != g.js("window.__voxstrike.player.team"):
        g.page.evaluate("window.__voxstrike.switchTeam()")
    time.sleep(1.5)


def me(g):
    return g.js(f"(()=>{{const r={ROOM}; const h=[...r.humans.values()][0]; return h.id}})()")


def dm(g):
    return json.loads(g.js(f"JSON.stringify((()=>{{const r={ROOM}; const m=r.dm; if(!m) return null; return {{phase:m.phase,t:m.t,round:m.round,score:m.score,bomb:m.bomb,plant:m.plant,defuse:m.defuse,winner:m.winner,reason:m.reason,players:[...m.players.values()].map(p=>({{id:p.id,team:p.team,money:p.money,alive:p.alive,kit:p.hasKit}}))}}}})())"))


def host_eval(g, body):
    """Run JS with r=room, h=first human, m=dm engine."""
    return g.page.evaluate(f"() => {{ const r={ROOM}; const h=[...r.humans.values()][0]; const m=r.dm; {body} }}")


def site_node(g, box):
    lo, hi = box
    return host_eval(g, f"const n=r.nav.nodes.find(n=>n.p[0]>={lo[0]}&&n.p[0]<={hi[0]}&&n.p[1]>={lo[1]}&&n.p[1]<={hi[1]}&&n.p[2]>={lo[2]}&&n.p[2]<={hi[2]}); return n&&n.p")


def teleport(g, pos, yaw=0):
    host_eval(g, f"h.ms.place({json.dumps(pos)}, {yaw}); return 1")
    time.sleep(0.4)


def skip_freeze(g):
    host_eval(g, "m.t=0.02; return 1")
    time.sleep(0.5)


def wait_js(g, expr, timeout=60):
    g.page.wait_for_function(f"() => !!({expr})", timeout=timeout * 1000)


def ticks(g, n, timeout=120):
    """Wait for the host simulation (not wall-clock time: software GL makes it slow)."""
    t0 = host_eval_room(g, "return r.tick")
    wait_js(g, f"{ROOM}.tick >= {t0 + n}", timeout)


def host_eval_room(g, body):
    return g.page.evaluate(f"() => {{ const r={ROOM}; {body} }}")


def ff(g, seconds, chunk=120):
    """Fast-forward the host simulation (bypasses the real-time throttle)."""
    n = int(seconds * 60)
    done = 0
    while done < n:
        k = min(chunk, n - done)
        g.page.evaluate(f"() => {{ const r={ROOM}; for (let i=0;i<{k};i++) r.step(); }}")
        done += k
