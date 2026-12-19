"""Planter kneels while planting; announcer lines queued; radar bomb marker drawn."""
from lib import *

def main():
    with Game(GAME_DIR, size=(640, 360)) as g:
        start(g, bots=2, shoot=False, team='T')
        skip_freeze(g); ticks(g, 5)
        print('speechSynthesis in page:', g.page.evaluate("typeof window.speechSynthesis + '/' + typeof SpeechSynthesisUtterance"))
        host_eval(g, "m.bomb={state:'carried',carrier:h.id,pos:null,site:null}; return 1")
        teleport(g, site_node(g, SITE_A))
        wait_js(g, "__vxdm.S.me.bomb === true", 60)
        print('ducked before plant:', host_eval(g, "return (Object.keys(h).filter(k=>h[k]&&typeof h[k]=='object'&&'ducked' in h[k]).map(k=>k+':'+h[k].ducked+'/'+h[k].duckAmount.toFixed(2)).join(','))"))
        g.page.keyboard.press('Digit5'); wait_js(g, "__vxdm.S.c4Out === true", 20); ticks(g, 10)
        g.page.mouse.down()
        wait_js(g, f"{ROOM}.dm.plant && {ROOM}.dm.plant.progress > 0.8", 60)
        ticks(g, 6)
        print('ducked mid-plant (host):', host_eval(g, "return (Object.keys(h).filter(k=>h[k]&&typeof h[k]=='object'&&'ducked' in h[k]).map(k=>k+':'+h[k].ducked+'/'+h[k].duckAmount.toFixed(2)).join(','))"))
        g.shot(f'{OUT}/kneel_mid.png')
        wait_js(g, f"{ROOM}.dm.phase === 'planted'", 80)
        g.page.mouse.up(); ticks(g, 40)
        print('voiceQ:', g.page.evaluate("__vxdm.voiceQ"))
        ticks(g, 120)
        print('ducked after plant, W released (should settle false):', host_eval(g, "return (Object.keys(h).filter(k=>h[k]&&typeof h[k]=='object'&&'ducked' in h[k]).map(k=>k+':'+h[k].ducked+'/'+h[k].duckAmount.toFixed(2)).join(','))"))
        g.shot(f'{OUT}/kneel_after.png')
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
main()
