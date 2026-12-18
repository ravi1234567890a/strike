"""Buy menu: server-side validation + the UI."""
from lib import *
import time

def inv(g):
    return host_eval(g, "const p=m.players.get(h.id); return {money:p.money,kit:p.hasKit,armor:h.armor,helmet:!!h.helmet,nades:p.nades&&JSON.parse(JSON.stringify(p.nades)),slots:Object.fromEntries(Object.entries(h.slots).map(([k,s])=>[k,s&&s.id]))}")

def buy(g, k, id=None):
    g.page.evaluate("([k,id])=>window.__voxstrike.session.net.send('dmbuy',{k,id})", [k, id])
    time.sleep(0.2); ticks(g, 4)

def main():
    with Game(GAME_DIR, size=(960, 540)) as g:
        start(g, bots=2, shoot=False, team='CT')
        wait_js(g, "__vxdm.S.snap && __vxdm.S.snap.phase==='freeze'", 60)
        teleport(g, host_eval(g, "return [...h.pos]"), 0)
        print('team', g.js('__voxstrike.player.team'), 'start', inv(g))
        # not enough money for rifle
        buy(g, 'gun', 'm4a1'); print('m4a1 w/ 800 ->', inv(g))
        # vest 650 ok
        buy(g, 'vest'); print('vest ->', inv(g))
        # kit 400 not affordable now (150 left)
        buy(g, 'kit'); print('kit w/150 ->', inv(g))
        host_eval(g, "m.players.get(h.id).money=16000; return 1"); ticks(g,2)
        buy(g, 'vesthelm'); print('helm upgrade (350 expected) ->', inv(g))
        buy(g, 'vesthelm'); print('again (no charge) ->', inv(g))
        buy(g, 'kit'); print('kit ->', inv(g))
        buy(g, 'kit'); print('kit again ->', inv(g))
        buy(g, 'gun', 'm4a1'); print('m4a1 ->', inv(g))
        buy(g, 'gun', 'ak-47'); print('T gun akm for CT (should be rejected) ->', inv(g)['slots'])
        for t in ['flash','flash','flash','he','smoke','incendiary','molotov','decoy']:
            buy(g, 'nade', t)
        print('nades ->', inv(g))
        # UI
        g.page.keyboard.press('KeyB'); time.sleep(0.8)
        print('menu visible:', g.js("!!document.querySelector('#bm, .buymenu, [id*=buy]') && getComputedStyle(document.querySelector('#bm, .buymenu, [id*=buy]')).display"))
        g.shot(f'{OUT}/buy_menu.png')
        print('imgs', g.js("JSON.stringify([...document.querySelectorAll('#bm img')].slice(0,6).map(i=>[i.complete,i.naturalWidth,i.src.slice(0,40),i.style.visibility]))")); time.sleep(3); g.page.keyboard.press('Digit4'); time.sleep(0.4); g.shot(f'{OUT}/buy_menu2.png')
        # buy time over
        host_eval(g, "m.phase='live'; m.liveElapsed=30; return 1"); ticks(g,3)
        buy(g, 'vest'); print('after buy time (money should be unchanged):', inv(g)['money'])
        print('errors', g.errors)
if __name__=='__main__':
    main()
