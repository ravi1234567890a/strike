"""Adaptive resolution: on a slow software renderer the scale must step down; with it off it must stay 1."""
from lib import *
import time

def main():
    with Game(GAME_DIR, size=(640, 360)) as g:
        start(g, bots=2, shoot=False)
        skip_freeze(g)
        print('first-run preset:', g.page.evaluate("(()=>{for(const k of Object.keys(localStorage)){try{const v=JSON.parse(localStorage[k]);if(v&&v.video&&v.video.preset)return k+' -> '+v.video.preset+' cores='+navigator.hardwareConcurrency}catch{}}return 'none cores='+navigator.hardwareConcurrency})()"))
        t0 = time.time(); last = None
        while time.time() - t0 < 4:
            a = g.page.evaluate("window.VXGFX.adapt")
            if a != last: print(f't+{time.time()-t0:4.0f}s adapt={a}', 'buffer', g.page.evaluate("(()=>{const c=document.querySelector('canvas');return c.width+'x'+c.height})()")); last = a
            time.sleep(3)
        print('final adapt', g.page.evaluate("window.VXGFX.adapt"))
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
main()
