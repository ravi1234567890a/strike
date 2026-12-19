/* VoxStrike: performance overlay and debug report (Phase 0, workstreams A and H).
 *
 *   Settings > DEBUG > Performance overlay   frame ms, game code ms, render ms, simulation ms,
 *                                            draw calls, triangles, particles, JS memory, render
 *                                            size, and a graph of the last 120 frame times.
 *   Settings > DEBUG > Copy debug report     version, browser, GPU, settings, last timedemo and
 *                                            recent console errors, as text to paste in a message.
 *   Settings > DEBUG > Run timedemo          see timedemo.js.
 * No function key is used (Chromebook keyboards have none by default).
 */
const VXPERF = (() => {
  const BUILD = typeof VX_BUILD !== "undefined" ? VX_BUILD : { commit: "dev", built: "" };
  const LAST_KEY = "voxstrike.timedemo.last";

  // ------------------------------------------------------------ setting (teach the store our key)
  const DEF = { perfOverlay: false };
  Object.assign(ru.debug, DEF);
  try {
    const raw = JSON.parse(localStorage.getItem(np) || "null");
    const v = (raw && raw.debug) || {};
    for (const k of Object.keys(DEF)) ue.data.debug[k] = typeof v[k] === typeof DEF[k] ? v[k] : DEF[k];
  } catch { for (const k of Object.keys(DEF)) if (ue.data.debug[k] === undefined) ue.data.debug[k] = DEF[k]; }
  ZS.debug.unshift(["perfOverlay", "Performance overlay", "toggle", { desc: "Frame time, game code, render and simulation time, draw calls, triangles, particles and memory, with a graph of the last 120 frames." }]);
  const on = () => !!ue.get("debug").perfOverlay;

  // ------------------------------------------------------------ recent errors (for the debug report)
  const errors = [];
  const fmt = (x) => { try { return x instanceof Error ? (x.stack || x.message) : typeof x === "object" ? JSON.stringify(x) : String(x); } catch { return String(x); } };
  const pushErr = (msg) => { errors.push(`${new Date().toISOString().slice(11, 19)} ${String(msg).slice(0, 400)}`); if (errors.length > 30) errors.shift(); };
  const ce = console.error.bind(console);
  console.error = (...a) => { try { pushErr(a.map(fmt).join(" ")); } catch {} ce(...a); };
  window.addEventListener("error", (e) => pushErr("error: " + (e.message || fmt(e.error)) + (e.filename ? ` @ ${e.filename.split("/").pop()}:${e.lineno}` : "")));
  window.addEventListener("unhandledrejection", (e) => pushErr("unhandled promise: " + fmt(e.reason)));
  if (window.__defuseError) pushErr("add-on start: " + window.__defuseError);

  // ------------------------------------------------------------ timing hooks
  let simAcc = 0, renderAcc = 0, lastStart = 0, game = null;
  const roomStep = PI.prototype.step;                 // host simulation tick (bots, physics, rules)
  PI.prototype.step = function (...a) {
    const t0 = performance.now();
    try { return roomStep.apply(this, a); } finally { simAcc += performance.now() - t0; }
  };
  const renderWorld = EI.prototype.renderWorld;
  EI.prototype.renderWorld = function (e) {
    const t0 = performance.now();
    try { return renderWorld.call(this, e); } finally { renderAcc += performance.now() - t0; }
  };
  const ring = [], listeners = new Set();
  const frame = EI.prototype.frame;
  EI.prototype.frame = function (e) {
    game = this;
    const t0 = performance.now();
    const frameMs = lastStart ? t0 - lastStart : 0;
    lastStart = t0;
    const r = this.renderer, info = r && r.info;
    if (info) { info.autoReset = false; info.reset(); }          // count every render pass of the frame
    renderAcc = 0;
    try { return frame.call(this, e); } finally {
      const t1 = performance.now();
      const row = {
        t: t1 / 1000, frame: frameMs, cpu: t1 - t0, render: renderAcc, sim: simAcc,
        calls: info ? info.render.calls : 0, tris: info ? info.render.triangles : 0,
        particles: window.VXP && VXP.counts ? VXP.counts.particles : 0,
        heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0,
      };
      simAcc = 0;
      ring.push(row); if (ring.length > 120) ring.shift();
      for (const fn of listeners) { try { fn(row, this); } catch (err) { console.error("[perf] listener", err); listeners.delete(fn); } }
      if (on()) draw(this); else if (box) box.style.display = "none";
    }
  };

  // ------------------------------------------------------------ overlay
  let box = null, txt = null, cv = null, lastText = 0;
  function ensure() {
    if (box) return;
    box = document.createElement("div");
    box.id = "vx-perf";
    box.style.cssText = "position:fixed;top:56px;right:10px;z-index:60;pointer-events:none;background:#0b0f14d0;color:#d8e0e8;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;padding:6px 8px;border-radius:4px;border:1px solid #ffffff1f;white-space:pre;min-width:232px";
    txt = document.createElement("div");
    cv = document.createElement("canvas");
    cv.width = 240; cv.height = 60;
    cv.style.cssText = "display:block;margin-top:4px;width:240px;height:60px";
    box.append(txt, cv);
    document.body.appendChild(box);
  }
  const avg = (k, n = 30) => { const a = ring.slice(-n); return a.length ? a.reduce((s, r) => s + r[k], 0) / a.length : 0; };
  const mx = (k, n = 30) => ring.slice(-n).reduce((m, r) => Math.max(m, r[k]), 0);
  function draw(g) {
    ensure();
    box.style.display = "";
    const now = performance.now();
    if (now - lastText > 250) {
      lastText = now;
      const f = avg("frame"), size = new Sb.Vector2();
      try { g.renderer.getDrawingBufferSize(size); } catch {}
      const last = ring[ring.length - 1] || {};
      txt.textContent =
        `${f ? (1000 / f).toFixed(0) : "-"} fps   frame ${f.toFixed(1)} ms (worst ${mx("frame").toFixed(1)})\n` +
        `game code ${avg("cpu").toFixed(1)} ms   render ${avg("render").toFixed(1)} ms\n` +
        `simulation ${avg("sim").toFixed(1)} ms per frame\n` +
        `draw calls ${last.calls ?? 0}   triangles ${((last.tris ?? 0) / 1000).toFixed(0)}k\n` +
        `particles ${last.particles ?? 0}   memory ${last.heap ? last.heap.toFixed(0) + " MB" : "n/a"}\n` +
        `render size ${size.x}x${size.y} (scale ${Number(ue.get("video").resolutionScale || 1).toFixed(2)})`;
    }
    const c = cv.getContext("2d"), W = cv.width, H = cv.height, top = 50;      // graph: 0..50 ms
    c.clearRect(0, 0, W, H);
    const y = (ms) => H - Math.min(ms, top) / top * H;
    c.strokeStyle = "#ffffff30"; c.beginPath();
    for (const ms of [16.7, 33.3]) { c.moveTo(0, y(ms)); c.lineTo(W, y(ms)); }
    c.stroke();
    const bw = W / 120;
    ring.forEach((r, i) => {
      c.fillStyle = r.frame > 22 ? (r.frame > 40 ? "#ff5a4d" : "#ffb24d") : "#7be08a";
      const h = H - y(r.frame);
      c.fillRect(i * bw, H - h, Math.max(1, bw - 0.5), h);
    });
  }

  // ------------------------------------------------------------ debug report
  function gpu(r) {
    try {
      const gl = r.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        webgl2: !!(r.capabilities && r.capabilities.isWebGL2), maxTexture: r.capabilities && r.capabilities.maxTextureSize,
      };
    } catch (e) { return { renderer: "unknown (" + e.message + ")" }; }
  }
  function lastTimedemo() { try { return JSON.parse(localStorage.getItem(LAST_KEY) || "null"); } catch { return null; } }
  function report() {
    const g = window.__voxstrike, r = g && g.renderer, gi = r ? gpu(r) : {};
    const size = new Sb.Vector2();
    try { r && r.getDrawingBufferSize(size); } catch {}
    const room = g && g.session && g.session.lan && g.session.lan.host && g.session.lan.host.core && g.session.lan.host.core.match;
    const td = lastTimedemo(), nav = window.__vxNavReport;
    const L = [
      "VoxStrike debug report",
      `Build: ${BUILD.commit}${BUILD.built ? " (" + BUILD.built + ")" : ""}`,
      `Time: ${new Date().toISOString()}`,
      `Browser: ${navigator.userAgent}`,
      `Screen: ${screen.width}x${screen.height} at ${window.devicePixelRatio}x · window ${window.innerWidth}x${window.innerHeight} · render ${size.x}x${size.y}`,
      `CPU threads: ${navigator.hardwareConcurrency || "?"} · device memory: ${navigator.deviceMemory ? navigator.deviceMemory + " GB" : "?"}`,
      `GPU: ${gi.renderer || "?"} · ${gi.vendor || "?"} · WebGL2 ${gi.webgl2 ? "yes" : "no"} · max texture ${gi.maxTexture || "?"}`,
      `Game: ${g ? g.state : "not started"}${room ? ` · ${room.rules && room.rules.mode} · ${room.bots.length} bots · round ${room.dm ? room.dm.round + 1 : "-"}` : ""}`,
      `Recent frames: ${ring.length ? `${(1000 / avg("frame", 120)).toFixed(0)} fps avg, worst ${mx("frame", 120).toFixed(1)} ms` : "none"}`,
      `Video settings: ${JSON.stringify(ue.get("video"))}`,
      `Debug settings: ${JSON.stringify(ue.get("debug"))}`,
      "",
      td ? "Last timedemo (" + (td.when || "").slice(0, 16).replace("T", " ") + "):\n" + td.text : "Last timedemo: never run on this computer",
      "",
      nav ? `Nav check: ${nav.passed}/${nav.edges} edges OK, ${nav.failed} failed ${JSON.stringify(nav.byWhy)}` : "",
      `Recent errors (${errors.length}):`,
      ...(errors.length ? errors : ["none"]),
    ];
    return L.filter((x, i) => x !== "" || L[i - 1] !== "").join("\n");
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch { return false; }
  }
  function download(name, text, type = "text/csv") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ------------------------------------------------------------ Settings > DEBUG buttons
  const renderSchema = eI.prototype.renderSchema;
  eI.prototype.renderSchema = function (sec, el) {
    const out = renderSchema.call(this, sec, el);
    if (sec !== "debug") return out;
    const ui = this;
    const group = document.createElement("div");
    group.className = "s-group"; group.textContent = "PERFORMANCE AND REPORTS";
    el.appendChild(group);
    const row = (label, desc, buttons) => {
      const o = document.createElement("div"); o.className = "s-row";
      const l = document.createElement("label"); l.innerHTML = label + (desc ? `<span class="desc">${desc}</span>` : "");
      const c = document.createElement("div"); c.className = "s-ctrl"; c.style.gap = "6px";
      for (const [text, fn] of buttons) {
        const b = document.createElement("button"); b.className = "keybtn"; b.textContent = text;
        b.onclick = (ev) => { ev.stopPropagation(); try { ye.uiClick(); } catch {} fn(b); };
        c.appendChild(b);
      }
      o.append(l, c); el.appendChild(o);
    };
    const td = lastTimedemo();
    row("Timedemo", "A 5 v 5 bot round on Mirage with a fixed camera path, a smoke, a molotov and a C4 blast, about 1 to 2 minutes. Prints average fps, 1% lows and the worst frame. Start it from the main menu and don't touch the mouse or keyboard while it runs." +
      (td ? `<br>Last run: ${td.summary.avgFps} fps average, ${td.summary.low1Fps} fps 1% low, worst frame ${td.summary.worstMs} ms` : ""),
      [["RUN", () => {
        const g = window.__voxstrike;
        if (!g || g.state !== "menu") return ui.flash("Leave the match first: the timedemo starts from the main menu.", true);
        if (!window.VXTD) return ui.flash("The timedemo did not load. Copy the debug report and send it.", true);
        ui.close(); VXTD.start();
      }]].concat(td ? [["COPY RESULTS", async () => ui.flash((await copy(td.text)) ? "Timedemo results copied. Paste them into a message." : "Could not copy. Try again.", false)],
        ["CSV", () => { const csv = (() => { try { return localStorage.getItem(LAST_KEY + ".csv"); } catch { return null; } })(); csv ? download(`voxstrike-timedemo-${(td.when || "").slice(0, 10)}.csv`, csv) : ui.flash("The frame-by-frame file was too big to keep; run the timedemo again to download it.", true); }]] : []));
    row("Debug report", "Copies version, browser, GPU, settings, the last timedemo and recent errors. Paste it into a message when something goes wrong.",
      [["COPY", async () => ui.flash((await copy(report())) ? "Debug report copied. Paste it into a message." : "Could not copy. Try again.", false)]]);
    return out;
  };

  const api = { ring, listeners, report, copy, download, gpu, errors, lastTimedemo, LAST_KEY, BUILD };
  window.VXPERF = api;
  return api;
})();
