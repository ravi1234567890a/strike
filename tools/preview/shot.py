"""Render GLBs in headless Chromium: python3 -I shot.py <serve_dir> <out.png> <models,comma> [az el clip t]"""
import sys, json, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright
serve, out, models = sys.argv[1], sys.argv[2], sys.argv[3]
az = sys.argv[4] if len(sys.argv) > 4 else '0.5'; el = sys.argv[5] if len(sys.argv) > 5 else '0.5'
clip = sys.argv[6] if len(sys.argv) > 6 else ''; t = sys.argv[7] if len(sys.argv) > 7 else '0.5'
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=serve)
H.log_message = lambda *a, **k: None
srv = socketserver.TCPServer(('127.0.0.1', 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1400, 'height': 520})
    logs = []; pg.on('console', lambda m: logs.append(m.text)); pg.on('pageerror', lambda e: logs.append('ERR ' + str(e)))
    pg.goto(f'http://127.0.0.1:{port}/preview.html?m={models}&az={az}&el={el}&clip={clip}&t={t}')
    try:
        pg.wait_for_function('window.__done===true', timeout=60000)
    except Exception as e:
        print('timeout', e, logs[:5])
    print(json.dumps(pg.evaluate('window.__info'), indent=1) if pg.evaluate('!!window.__info') else logs[:8])
    pg.screenshot(path=out); b.close()
