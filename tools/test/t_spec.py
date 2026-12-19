"""Spectating after death and dropping the bomb with G."""
from lib import *
import time, json

def main():
    with Game(GAME_DIR, size=(1280, 720)) as g:
        start(g, bots=3, shoot=False, team='T')
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{teamSize:3}})"); time.sleep(2)
        skip_freeze(g); ticks(g, 5)
        # give me the bomb
        host_eval(g, "m.bomb={state:'carried',carrier:h.id,pos:null,site:null}; for (const x of r.humans.values()) r.dmSendMe(x); return 1")
        time.sleep(1)
        g.page.keyboard.press("5"); time.sleep(1.2)
        print("c4 out:", g.js("__vxdm.S.c4Out"))
        me = host_eval(g, "return h.pos.map(x=>+x.toFixed(2))")
        g.page.keyboard.press("g"); time.sleep(1.0)
        b = dm(g)["bomb"]
        print("after G:", b["state"], "pos", b["pos"] and [round(x, 2) for x in b["pos"]], "me", me, "c4Out", g.js("__vxdm.S.c4Out"),
              "gun still held:", g.js("window.__voxstrike.weapons.current && window.__voxstrike.weapons.current.cfg.id"))
        ticks(g, 120)
        print("2 s later (standing still):", dm(g)["bomb"]["state"])
        g.shot(f"{OUT}/spec_dropped.png")
        # walk onto it: teleport onto the bomb
        host_eval(g, "h.ms.place([m.bomb.pos[0], h.pos[1], m.bomb.pos[2]], 0); return 1"); ticks(g, 20)
        print("after walking over it:", dm(g)["bomb"]["state"], dm(g)["bomb"].get("carrier") == me)
        # die and spectate
        host_eval(g, "h.health=1; r.applyDamage(h, 'chest', 500, {}, null, null, [0,0,1], 0, null); return 1")
        time.sleep(1.0)
        print("alive:", g.js("window.__voxstrike.player.alive"), "spectating (1s):", g.js("!!(window.__vxspec.SP.active)"))
        time.sleep(3.0)
        print("spectating (4s):", g.js("JSON.stringify({a:window.__vxspec.SP.active, t: window.__vxspec.target && [window.__vxspec.target.name, window.__vxspec.target.team], me: window.__voxstrike.player.team})"))
        g.shot(f"{OUT}/spec_eye.png")
        print("bar:", g.js("document.getElementById('vx-spec').innerText.replace(/\\s+/g,' ')"))
        g.page.keyboard.press("Space"); time.sleep(1.5)
        g.shot(f"{OUT}/spec_chase.png")
        print("chase:", g.js("window.__vxspec.SP.chase"))
        g.page.mouse.click(640, 360); time.sleep(0.8)
        print("after mouse1:", g.js("window.__vxspec.target && window.__vxspec.target.name"))
        print("errors", g.errors[:5])

if __name__ == '__main__':
    main()
