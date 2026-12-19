"""Switching from a grenade / C4 back to the gun plays the draw animation (game.state === 'drawing')."""
from lib import *
import time

def st(g): return g.js("(()=>{const v=window.__voxstrike; return v.state+'|'+v.currentSlot+'|'+(v.vmGroup&&v.vmGroup.visible)})()")
def gs(g): return g.js("window.__voxstrike.state")

def main():
    with Game(GAME_DIR, size=(480, 270)) as g:
        start(g, bots=2, shoot=False, team='T')
        host_eval(g, "m.players.get(h.id).money=16000; return 1"); time.sleep(0.4)
        for t in ['he', 'flash']:
            g.page.evaluate("t=>window.__voxstrike.session.net.send('dmbuy',{k:'nade',id:t})", t)
        ticks(g, 10); skip_freeze(g); ticks(g, 20)
        # the game's weapon state is exposed on the client game object; find the field
        probe = "(()=>{const v=window.__voxstrike; return JSON.stringify({s:v.weaponState||null,cs:v.currentSlot,drawT:v.drawT,st:v.state, ws:(v.player&&v.player.weaponState)||null})})()"
        print('baseline', g.js(probe))
        draw = "(()=>{const v=window.__voxstrike; return [v.currentSlot, v.drawT, v.state, v.vmGroup.visible].join('|')})()"
        for label, key in [('slot key 2', 'Digit2'), ('slot key 1', 'Digit1'), ('Q last', 'KeyQ')]:
            g.page.keyboard.press('Digit4'); wait_js(g, "__vxdm.S.nadeOut === true", 10); ticks(g, 15)
            print(label, 'nade out; gun visible:', g.js("window.__voxstrike.vmGroup.visible"))
            g.page.evaluate("window.__drawLog=[]; const v=window.__voxstrike.weapons; const o=v.switchTo.bind(v); v.switchTo=function(a,b){ window.__drawLog.push([a,b,v.currentSlot]); return o(a,b)}")
            g.page.keyboard.press(key); ticks(g, 8)
            print('   after', key, 'switchTo calls:', g.js("JSON.stringify(window.__drawLog)"), 'nadeOut', g.js("__vxdm.S.nadeOut"), 'gun visible', g.js("window.__voxstrike.vmGroup.visible"))
            g.page.evaluate("delete window.__voxstrike.weapons.switchTo")
        # throw ends -> gun returns with a draw
        g.page.keyboard.press('Digit4'); wait_js(g, "__vxdm.S.nadeOut === true", 10); ticks(g, 20)
        g.page.evaluate("window.__drawLog=[]; const v=window.__voxstrike.weapons; const o=v.switchTo.bind(v); v.switchTo=function(a,b){ window.__drawLog.push([a,b]); return o(a,b)}")
        g.page.mouse.down(); time.sleep(0.15); g.page.mouse.up()
        wait_js(g, "__vxdm.S.nadeOut === false", 30); ticks(g, 10)
        print('after throw: switchTo calls', g.js("JSON.stringify(window.__drawLog)"), 'gun visible', g.js("window.__voxstrike.vmGroup.visible"))
        # C4 equip / unequip not tested here (needs the bomb); same code path
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1]][:5])
main()
