"""5v5 fill in Defuse, team-size change, switch to the original Team Deathmatch and back."""
from lib import *
import time

def teams(g):
    return host_eval(g, "const c={T:0,CT:0}; for(const e of r.entities) c[e.team]++; return {mode:r.rules.mode, size:r.rules.teamSize, bots:r.bots.length, T:c.T, CT:c.CT, dm:!!r.dm}")

def main():
    with Game(GAME_DIR, size=(640, 360)) as g:
        g.boot(); time.sleep(1)
        g.page.get_by_text("PLAY", exact=True).first.click(); time.sleep(1)
        g.page.click('#vx-solo'); g.wait("window.__voxstrike.state==='playing'", 240); time.sleep(2)
        print('defuse start:', teams(g))
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{teamSize:3}})"); time.sleep(1.5)
        print('3v3:', teams(g))
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{teamSize:5}})"); time.sleep(1.5)
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{mode:'dm', botCount:6}})"); time.sleep(3)
        print('TDM:', teams(g))
        hp = host_eval(g, "return {money:h.money??null, alive:h.alive}")
        print('TDM me', hp, 'hud money', g.js("document.getElementById('hud-money')&&document.getElementById('hud-money').textContent"))
        # die and check the original respawn timer brings us back
        host_eval(g, "r.applyDamage(h,'head',999,{armorPenetration:1},null,null,null,{},null); return 1")
        time.sleep(1); print('dead:', host_eval(g, "return h.alive"))
        try:
            wait_js(g, f"[...{ROOM}.humans.values()][0].alive", 60); print('TDM respawned: True')
        except Exception as e: print('TDM respawn FAILED', e)
        g.shot(f'{OUT}/tdm.png')
        g.page.evaluate("window.__voxstrike.session.net.send('rules',{rules:{mode:'defuse'}})"); time.sleep(3)
        print('back to defuse:', teams(g), dm(g)['phase'])
        print('errors', g.errors, [l for l in g.logs if l[0]=='error' and 'peerjs' not in l[1] and 'WebSocket' not in l[1] and 'TUNNEL' not in l[1]][:5])
if __name__ == '__main__':
    main()
