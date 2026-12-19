"""Weapon skins: the SKINS tab lists CS finishes with thumbnails, equipping one changes the viewmodel,
the wear picker works, and other players receive the finish.  Screenshots in the shots folder."""
from lib import *
import time, json

def equip(g, weapon, name, wear=None):
    idx = g.js(f"(()=>{{const s=window.__vxskins.by.get('{weapon}').filter(x=>x.n==={json.dumps(name)})[0]; return s?s.i:0}})()")
    assert idx, (weapon, name)
    g.js(f"window.__debug.skins.equipSkin('{weapon}', {idx})")
    if wear is not None:
        g.js(f"window.__vxskins.setWear('{weapon}', {wear})")
    return idx

def main():
    with Game(GAME_DIR, size=(1280, 720)) as g:
        g.boot()
        print("catalogue:", g.js("window.__vxskins.count"), "weapons with skins:", g.js("window.__vxskins.by.size"))
        print("prices famas/mp7:", g.js("JSON.stringify(window.__debug.assets.config.weapons.filter(w=>w.id==='famas-f1'||w.id==='mp7').map(w=>[w.id,w.price]))"))
        # open INVENTORY -> SKINS
        g.page.click("button.m-tab[data-open='loadout']"); time.sleep(0.8)
        g.page.click("button.inv-view:has-text('SKINS')"); time.sleep(1.0)
        g.page.click("button.sb-weapon:has-text('AK-47')"); time.sleep(4)
        g.shot(f"{OUT}/skins_browser_ak.png")
        cards = g.js("document.querySelectorAll('.skin-card').length")
        ready = g.js("document.querySelectorAll('.skin-card img.ready').length")
        print("AK cards:", cards, "thumbnails ready:", ready)
        # equip by clicking the Case Hardened card, then pick a wear
        g.page.click(".skin-card:has-text('Case Hardened')"); time.sleep(1.5)
        print("equipped AK:", g.js("document.querySelector('.sb-hero-skin').textContent"))
        print("wear row:", g.js("document.querySelector('.vx-wear') && document.querySelector('.vx-wear').innerText.replace(/\\s+/g,' ')"))
        g.page.click(".vx-wear-b:has-text('BS')"); time.sleep(0.6)
        print("after BS:", g.js("document.querySelector('.vx-wear').innerText.replace(/\\s+/g,' ')"),)
        g.shot(f"{OUT}/skins_browser_wear.png")
        g.page.click("button.sb-weapon:has-text('Karambit')"); time.sleep(4)
        g.shot(f"{OUT}/skins_browser_karambit.png")
        g.page.keyboard.press("Escape"); time.sleep(0.5)
        g.js("document.querySelectorAll('.m-modal').forEach(m=>m.classList.add('hidden'))")
        # in game: equip a few and look at them
        equip(g, "glock-19", "Fade")
        equip(g, "usp", "Blood Tiger")
        equip(g, "akm", "Redline")
        equip(g, "skeleton-knife", "Doppler Phase 2")
        equip(g, "m9", "Doppler Phase 2")
        g.start_solo()
        g.js("(()=>{const g=window.__voxstrike; window.__input.locked=true; window.__input.lockTarget=g.canvas; return 1})()")
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{botCount:0,botsShoot:false,teamSize:1}})")
        time.sleep(1.5)
        skip_freeze(g); ticks(g, 5)
        host_eval(g, "h.health=100000; return 1")
        teleport(g, site_node(g, SITE_A), 0); ticks(g, 3)
        g.js("(()=>{const p=window.__voxstrike.player; p.yaw=0.3; p.pitch=0.25; return 1})()")
        time.sleep(2.5)
        print("vm skin material:", g.js("(()=>{const w=window.__voxstrike.weapons.current; return w.cfg.id+':'+w.vm.gunMeshes.map(m=>m.material.type+(m.material.userData.skin?'+skin':'')).join(',')})()"))
        g.shot(f"{OUT}/skins_glock_fade.png")
        # knife
        g.page.keyboard.press("3"); time.sleep(2.5)
        print("knife:", g.js("(()=>{const w=window.__voxstrike.weapons.current; return w.cfg.id+':'+w.vm.gunMeshes.map(m=>m.material.type+(m.material.userData.skin?'+skin':'')).join(',')})()"))
        g.shot(f"{OUT}/skins_knife.png")
        # rifle: give the AK
        host_eval(g, "m.players.get(h.id).money=16000; m.phase='freeze'; m.t=20; h.ms.place(h.dmSpawn, 0); return 1"); time.sleep(0.8)
        g.page.evaluate("window.__voxstrike.session.net.send('dmbuy',{k:'gun',id:'akm'})"); time.sleep(2)
        g.page.keyboard.press("1"); time.sleep(2.5)
        g.js("(()=>{const p=window.__voxstrike.player; p.yaw=2.2; p.pitch=0.0; return 1})()"); time.sleep(0.5)
        print("rifle:", g.js("(()=>{const w=window.__voxstrike.weapons.current; return w.cfg.id+':'+w.vm.gunMeshes.map(m=>m.material.type+(m.material.userData.skin?'+skin':'')).join(',')})()"))
        g.shot(f"{OUT}/skins_ak_redline.png")
        # what the host knows about my skins (others see these on my world weapon)
        print("host roster skins:", host_eval(g, "return JSON.stringify([...r.humans.values()].map(x=>x.skins))"))
        print("errors", g.errors[:5])
        print("warnings", [l for l in g.logs if l[0] in ('error', 'warning') and 'skin' in l[1].lower()][:8])

if __name__ == '__main__':
    main()
