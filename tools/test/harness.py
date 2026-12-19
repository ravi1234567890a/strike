"""Headless-Chromium harness that boots the real VoxStrike page.

The game reads its files through the File System Access API (a folder picker).
Headless Chrome can't show that picker, so we inject a fake `showDirectoryPicker`
that serves the game folder over a local HTTP server.

    from harness import Game
    with Game("/path/to/voxstrike-lan") as g:
        g.boot()                 # menu ready
        g.start_solo(bots=4)     # host a LAN room with no friends -> playing
        print(g.js("__voxstrike.state"))
"""
import functools
import http.server
import socketserver
import threading
import time

from playwright.sync_api import sync_playwright

FAKE_PICKER = r"""
(() => {
  const origFetch = window.fetch.bind(window);
  const base = location.origin;
  const nf = () => new DOMException('not found', 'NotFoundError');
  class FFile {
    constructor(p) { this.p = p; this.kind = 'file'; this.name = p.split('/').pop(); }
    async getFile() {
      const r = await origFetch(base + '/' + this.p.split('/').map(encodeURIComponent).join('/'));
      if (!r.ok) throw nf();
      return new File([await r.blob()], this.name);
    }
  }
  class FDir {
    constructor(p) { this.p = p; this.kind = 'directory'; this.name = p.split('/').pop(); }
    async getDirectoryHandle(n) {
      const p = this.p ? this.p + '/' + n : n;
      const r = await origFetch(base + '/' + p.split('/').map(encodeURIComponent).join('/') + '/');
      if (!r.ok) throw nf();
      return new FDir(p);
    }
    async getFileHandle(n) {
      const p = this.p ? this.p + '/' + n : n;
      const r = await origFetch(base + '/' + p.split('/').map(encodeURIComponent).join('/'), { method: 'HEAD' });
      if (!r.ok) throw nf();
      return new FFile(p);
    }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
  }
  window.showDirectoryPicker = async () => new FDir('');
})();
"""


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k):
        pass


class Game:
    def __init__(self, game_dir, size=(640, 360), headless=True):
        self.game_dir = game_dir
        self.size = size
        self.logs = []
        self.errors = []
        self._headless = headless

    def __enter__(self):
        handler = functools.partial(_Quiet, directory=self.game_dir)
        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
        self.srv.daemon_threads = True
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.pw = sync_playwright().start()
        self.browser = self.pw.chromium.launch(
            headless=self._headless,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=WebRtcHideLocalIpsWithMdns", "--allow-loopback-in-peer-connection",
                  "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required",
                  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                  "--disable-backgrounding-occluded-windows"])
        self.ctx = self.browser.new_context(viewport={"width": self.size[0], "height": self.size[1]})
        self.ctx.add_init_script(FAKE_PICKER)
        self.page = self.ctx.new_page()
        self.page.on("console", lambda m: self.logs.append((m.type, m.text)))
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        return self

    def __exit__(self, *exc):
        try:
            self.browser.close()
            self.pw.stop()
        finally:
            self.srv.shutdown()

    # -- helpers ---------------------------------------------------------
    def js(self, expr, arg=None):
        return self.page.evaluate(f"() => ({expr})") if arg is None else self.page.evaluate(expr, arg)

    def wait(self, expr, timeout=120):
        self.page.wait_for_function(f"() => !!({expr})", timeout=timeout * 1000)

    def boot(self, timeout=180):
        self.page.goto(f"http://127.0.0.1:{self.port}/voxstrike-lan.html")
        self.page.wait_for_selector("#vl-pick", timeout=30000)
        self.page.click("#vl-pick")
        self.wait("window.__voxstrike && window.__voxstrike.state === 'menu'", timeout)

    def start_solo(self, team="T", timeout=240):
        """Host a LAN room with no guests (that is how single player works)."""
        self.js("window.__voxstrike.lanUI.openHost() && 0")
        self.wait("!document.getElementById('lan-start').classList.contains('hidden')", 120)
        self.page.evaluate("document.getElementById('lan-start').click()")
        self.wait("window.__voxstrike.state === 'playing'", timeout)

    @property
    def room(self):
        return "window.__voxstrike.session.lan.host.core.match"

    def shot(self, path):
        self.page.screenshot(path=path)
