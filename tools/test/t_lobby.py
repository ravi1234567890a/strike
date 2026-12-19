"""One-click hosting + server browser, end to end, with two browser windows:
host presses HOST GAME (server starts and advertises), guest opens FIND GAMES, sees the server with
name/map/mode/players/ping, presses JOIN, and ends up in the host's match.  Uses a local PeerJS
signalling server (the public one is unreachable from the test sandbox)."""
from lib import *
from harness import FAKE_PICKER
import subprocess, time, os, json

PEER_DIR = "/tmp/claude-0/s/501615931260/scratchpad/peersrv"
SETUP = """() => { window.VXR.cfg.base = 'ws://127.0.0.1:9123/peerjs?key=peerjs'; window.__vxNet = 'testnet1'; return 1 }"""

def main():
    srv = subprocess.Popen(["node", "server.js"], cwd=PEER_DIR,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    time.sleep(1.5)
    try:
        with Game(GAME_DIR, size=(960, 540)) as g:
            # ---- host window
            g.boot(); g.page.evaluate(SETUP)
            g.page.get_by_text("PLAY", exact=True).first.click(); time.sleep(0.8)
            g.page.click('#lan-host')
            g.wait("document.getElementById('vx-host-note') && /SERVER RUNNING|COULD NOT/.test(document.getElementById('vx-host-note').textContent)", 90)
            print('host note:', g.js("document.getElementById('vx-host-note').textContent"))
            print('host peers line:', g.js("document.getElementById('lan-peers').textContent"))
            g.shot(f'{OUT}/lobby_host.png')
            # ---- guest window (second browser context, same machine)
            ctx2 = g.browser.new_context(viewport={"width": 960, "height": 540}); ctx2.add_init_script(FAKE_PICKER)
            p2 = ctx2.new_page(); errs2 = []; p2.on("pageerror", lambda e: errs2.append(str(e)))
            p2.goto(f"http://127.0.0.1:{g.port}/voxstrike-lan.html"); p2.wait_for_selector("#vl-pick", timeout=30000); p2.click("#vl-pick")
            p2.wait_for_function("() => window.__voxstrike && window.__voxstrike.state === 'menu'", timeout=180000)
            p2.evaluate(SETUP)
            p2.evaluate("() => { const s = window.__voxstrike; return 1 }")
            p2.get_by_text("PLAY", exact=True).first.click(); time.sleep(0.8)
            p2.click('#lan-join')
            p2.wait_for_function("() => document.querySelectorAll('#vxmp-body tr.srv').length > 0", timeout=30000)
            rows = p2.evaluate("() => [...document.querySelectorAll('#vxmp-body tr.srv')].map(r => r.innerText.replace(/\\s+/g,' '))")
            print('server list:', rows)
            p2.screenshot(path=f'{OUT}/lobby_browser.png')
            p2.click('#vxmp-body button.join')
            # host: the guest shows up as connected, then the host starts the match for everyone
            g.wait("window.__voxstrike.lanUI.host && window.__voxstrike.lanUI.host.peers.some(p => p.state === 'connected')", 90)
            print('host peers line:', g.js("document.getElementById('lan-peers').textContent"))
            time.sleep(1.5)
            print('guest sees:', p2.evaluate("() => document.getElementById('loading-text').textContent + ' | state=' + window.__voxstrike.state"))
            g.page.evaluate("document.getElementById('lan-start').click()")
            g.wait("window.__voxstrike.state === 'playing'", 120)
            p2.wait_for_function("() => window.__voxstrike.state === 'playing'", timeout=120000)
            print('guest state:', p2.evaluate("() => window.__voxstrike.state")); time.sleep(4)
            try: p2.screenshot(path=f'{OUT}/lobby_guest_ingame.png', timeout=60000)
            except Exception as e: print('guest screenshot skipped (two software-GL games on one CPU):', str(e)[:60])
            print('humans in room:', g.js(f"[...{ROOM}.humans.values()].map(h => h.name + ':' + h.team)"))
            # host still advertises with the new status
            p3 = ctx2.new_page(); p3.goto(f"http://127.0.0.1:{g.port}/voxstrike-lan.html")
            p3.wait_for_function("() => window.VXL && window.VXR", timeout=60000); p3.evaluate(SETUP)
            info = p3.evaluate("async () => JSON.stringify(await window.VXL.scan())")
            print('rescan from a third player:', info)
            print('errors host', g.errors, 'guest', errs2)
    finally:
        srv.kill()

if __name__ == '__main__':
    main()
