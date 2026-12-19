/* VoxStrike: one-click hosting and a server browser (no codes to share).
 *
 * How it works (browser-only, no game server):
 *   - Every player on the same Wi-Fi / network shares one public IP address. The game learns it the same
 *     way WebRTC already does (a STUN request to stun.l.google.com) and turns it into a short hash: the
 *     "network id". The IP itself is never sent anywhere; only the hash is used as a name.
 *   - HOST GAME -> START SERVER: the host's room (5-letter id, as before) also claims a numbered lobby
 *     slot "vxl-<network id>-<0..7>" on the PeerJS signalling service the game already uses.
 *   - FIND GAMES: a player's browser asks every slot of its own network id for game info (server name,
 *     map, mode, players, round) and measures the reply time. Only games on the same network appear.
 *   - JOIN uses the room id from that info behind the scenes, then the normal direct WebRTC connection.
 * The 5-letter code and the offline manual codes stay available as a fallback.
 */
const VXL = (() => {
  const SLOTS = 8;
  const $ = (id) => document.getElementById(id);
  const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ------------------------------------------------------------- network id (hash of the public IP)
  let netPromise = null;
  function netId() {
    if (window.__vxNet) return Promise.resolve(window.__vxNet);           // tests
    if (netPromise) return netPromise;
    netPromise = new Promise((resolve) => {
      let done = false, pc;
      const finish = async (ip) => {
        if (done) return; done = true;
        try { pc && pc.close(); } catch {}
        if (!ip) { netPromise = null; resolve(null); return; }
        const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("voxstrike-net:" + ip));
        const b = new Uint8Array(buf), A = "abcdefghijkmnpqrstuvwxyz23456789";
        resolve(Array.from(b.slice(0, 8), (x) => A[x % 32]).join(""));
      };
      try {
        pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc.createDataChannel("vx-net");
        const ips = [];
        pc.onicecandidate = (e) => {
          if (!e.candidate) { finish(ips.find((x) => x.includes(".")) || ips[0]); return; }
          const c = e.candidate.candidate || "";
          const m = c.match(/ ([0-9a-fA-F.:]+) \d+ typ srflx/);
          if (m && !ips.includes(m[1])) { ips.push(m[1]); if (m[1].includes(".")) finish(m[1]); }
        };
        pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => finish(null));
        setTimeout(() => finish(ips.find((x) => x.includes(".")) || ips[0]), 4000);
      } catch { finish(null); }
    });
    return netPromise;
  }

  // ------------------------------------------------------------- host: advertise the room
  function roomInfo(pIhost, code) {
    const g = window.__voxstrike;
    const r = pIhost && pIhost.core && pIhost.core.match;
    const m = r && r.dm;
    const name = (ue.get("match").name || "Player").slice(0, 16);
    const map = (r && r.mapName) || (g && g.mapDef && g.mapDef.name) || "Mirage";
    const mode = r ? (r.rules.mode === "dm" ? "Team Deathmatch" : `Defuse ${r.rules.teamSize || 5}v${r.rules.teamSize || 5}`) : (Tl.mode === "dm" ? "Team Deathmatch" : "Defuse");
    const players = r ? r.humans.size : 1;
    let status = "Waiting for players";
    if (pIhost && pIhost.live) status = m ? (m.phase === "matchover" ? "Match over" : `In match \u00b7 round ${m.round} \u00b7 ${m.score.T}:${m.score.CT}`) : "In match";
    return { vx: "info", v: 1, name: `${name}'s game`, map, mode, players, max: ha, status, code, full: pIhost && pIhost.guestCount >= ha - 1 };
  }
  class Advert {
    constructor(pIhost, code) { this.host = pIhost; this.code = code; this.link = null; this.closed = false; this.slot = -1; }
    async start() {
      const net = await netId();
      if (!net || this.closed) return false;
      for (let s = 0; s < SLOTS && !this.link && !this.closed; s++) {
        const link = new VXR.Link(`vxl-${net}-${s}`);
        try { await link.open(); this.link = link; this.slot = s; }
        catch (e) { if (e.message !== "ID-TAKEN") return false; }
      }
      if (!this.link) return false;
      if (this.closed) { this.link.close(); return false; }
      this.link.onmessage = (m) => {
        const p = m.payload || {};
        if (m.type === "OFFER" && p.vx === "info?" && m.src) this.link.send(m.src, "ANSWER", { ...roomInfo(this.host, this.code), t: p.t });
      };
      this.link.onclose = () => { if (!this.closed) setTimeout(() => { if (!this.closed) { this.link = null; this.start(); } }, 3000); };
      return true;
    }
    stop() { this.closed = true; if (this.link) this.link.close(); this.link = null; }
  }

  // ------------------------------------------------------------- guest: scan for rooms
  let scanLink = null, scanNet = null;
  async function scan(wait = 1600) {
    const net = await netId();
    if (!net) throw new Error("NO-NET");
    if (!scanLink || scanLink.closed || !scanLink.ws || scanLink.ws.readyState !== 1 || scanNet !== net) {
      try { scanLink && scanLink.close(); } catch {}
      scanLink = new VXR.Link("vxj-" + VXR.rnd(10));
      await scanLink.open();
      scanNet = net;
    }
    const found = new Map(), t0 = performance.now();
    scanLink.onmessage = (m) => {
      const p = m.payload || {};
      if (m.type === "ANSWER" && p.vx === "info" && p.code) found.set(p.code, { ...p, ping: Math.round(performance.now() - (p.t || t0)) });
    };
    for (let s = 0; s < SLOTS; s++) scanLink.send(`vxl-${net}-${s}`, "OFFER", { vx: "info?", t: performance.now() });
    await new Promise((r) => setTimeout(r, wait));
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  function stopScan() { try { scanLink && scanLink.close(); } catch {} scanLink = null; }

  // ------------------------------------------------------------- hook into the existing LAN flow
  const startRelay = mI.prototype.startRelay;
  mI.prototype.startRelay = async function () {
    const r = await startRelay.call(this);
    const h = this.host;
    if (h && h.relay && h.relay.code && !h.vxAdvert) {
      h.vxAdvert = new Advert(h, h.relay.code);
      h.vxAdvert.start().then((ok) => {
        if (this.host !== h) return;
        const el = $("vx-host-note");
        if (el) el.innerHTML = ok
          ? '<b class="ok">SERVER RUNNING</b> Everyone on this Wi-Fi now sees your game under <b>FIND GAMES</b>. No code needed.'
          : '<b class="warn">COULD NOT ADVERTISE</b> Your network could not be identified. Friends can still join with the code below.';
      });
    }
    return r;
  };
  const relayStop = VXR.Host.prototype.stop;
  VXR.Host.prototype.stop = function () { const h = this.host; if (h && h.vxAdvert) { h.vxAdvert.stop(); h.vxAdvert = null; } return relayStop.call(this); };
  const hostStop = pI.prototype.stop;
  pI.prototype.stop = function () { if (this.vxAdvert) { this.vxAdvert.stop(); this.vxAdvert = null; } return hostStop.call(this); };

  // host screen wording: a server that is running, the code is only a backup
  const openHost = mI.prototype.openHost;
  mI.prototype.openHost = async function () {
    const r = openHost.apply(this, arguments);
    $("lan-title").textContent = "HOST GAME";
    $("lan-help").textContent = "Starting your server. Players on the same Wi-Fi will see it in their server list.";
    decorateHost();
    return r;
  };
  function decorateHost() {
    const view = $("lan-room-host");
    if (!view || $("vx-host-note")) return;
    const note = document.createElement("div");
    note.id = "vx-host-note"; note.className = "vx-host-note";
    note.innerHTML = '<b>STARTING SERVER\u2026</b>';
    view.parentElement.insertBefore(note, view);
    view.classList.add("vx-backup-code");
    const steps = view.querySelectorAll(".lan-step");
    if (steps[0]) steps[0].innerHTML = "Backup: friends can also type this code under <b>JOIN WITH CODE</b>";
    if (steps[1]) steps[1].remove();
  }
  const renderPeers = mI.prototype.renderPeers;
  mI.prototype.renderPeers = function () {
    renderPeers.call(this);
    const h = this.host; if (!h) return;
    const r = h.core && h.core.match;
    const names = r ? [...r.humans.values()].map((p) => esc(p.name)) : [];
    const n = h.peers.filter((p) => p.state === "connected").length;
    $("lan-peers").innerHTML = `<div class="vx-wait">${h.live ? "IN MATCH" : "WAITING FOR PLAYERS"} \u00b7 ${1 + n}/${ha}</div>`
      + (names.length ? `<div class="vx-names">${names.join(" \u00b7 ")}</div>` : (n ? `<div class="vx-names">${n} player${n > 1 ? "s" : ""} connected. Start the match to bring them in.</div>` : ""));
  };

  // ------------------------------------------------------------- server browser UI
  const css = `
#vxmp{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;background:#05070acc}
#vxmp.hidden{display:none}
#vxmp .box{width:min(860px,94vw);max-height:88vh;display:flex;flex-direction:column;background:#0d1015f2;border:1px solid #ffffff1c;padding:22px 26px;gap:12px}
#vxmp h2{margin:0;font-size:22px;letter-spacing:.24em;font-weight:800}
#vxmp .sub{font-size:12.5px;color:#9aa3ad;letter-spacing:.04em}
#vxmp table{width:100%;border-collapse:collapse;font-size:13.5px}
#vxmp th{font-size:11px;letter-spacing:.16em;color:#8a929b;text-align:left;padding:6px 8px;border-bottom:1px solid #ffffff14;font-weight:600}
#vxmp td{padding:9px 8px;border-bottom:1px solid #ffffff0d}
#vxmp tr.srv:hover td{background:#ffffff08}
#vxmp td.ping{font-variant-numeric:tabular-nums;color:#a6e86c}
#vxmp td.st{color:#c9ced6;font-size:12.5px}
#vxmp .list{overflow:auto;min-height:160px}
#vxmp .empty{padding:34px 8px;text-align:center;color:#8a929b;font-size:13.5px;line-height:1.6}
#vxmp .row{display:flex;gap:10px;justify-content:flex-end;align-items:center}
#vxmp .row .grow{flex:1;font-size:12px;color:#8a929b}
#vxmp button{font:inherit;letter-spacing:.14em;font-size:12.5px;padding:9px 16px;border:1px solid #ffffff22;background:#1b2029;color:#e8ecf1;cursor:pointer}
#vxmp button:hover{background:#252b36}
#vxmp button.join{background:#d8a03a;color:#16120a;border-color:#d8a03a;font-weight:700;padding:7px 18px}
#vxmp button.join:disabled{background:#3a3f48;color:#8a929b;border-color:#3a3f48;cursor:default}
#vxmp .dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#58d06a;margin-right:8px;vertical-align:1px}
.vx-host-note{font-size:13px;line-height:1.55;padding:10px 12px;margin:6px 0 10px;background:#ffffff08;border:1px solid #ffffff14;text-align:left}
.vx-host-note b{letter-spacing:.14em;margin-right:6px}
.vx-host-note b.ok{color:#7be08a}.vx-host-note b.warn{color:#ffb24d}
.vx-backup-code .lan-room-code{font-size:26px!important;opacity:.75}
.vx-wait{font-size:14px;letter-spacing:.2em;font-weight:700;margin-top:8px}
.vx-names{font-size:12.5px;color:#c9ced6;margin-top:4px}
`;
  let built = false, timer = 0, open = false;
  function build() {
    if (built) return; built = true;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "vxmp"; d.className = "hidden";
    d.innerHTML = `<div class="box">
      <h2>FIND GAMES</h2>
      <div class="sub" id="vxmp-sub">Games hosted on your Wi-Fi show up here automatically.</div>
      <div class="list"><table><thead><tr><th>SERVER</th><th>MAP</th><th>MODE</th><th>PLAYERS</th><th>STATUS</th><th>PING</th><th></th></tr></thead><tbody id="vxmp-body"></tbody></table><div class="empty" id="vxmp-empty">Searching your network\u2026</div></div>
      <div class="row"><span class="grow" id="vxmp-status"></span><button id="vxmp-code">JOIN WITH CODE</button><button id="vxmp-refresh">REFRESH</button><button id="vxmp-close">CLOSE</button></div>
    </div>`;
    document.body.appendChild(d);
    $("vxmp-close").onclick = () => close();
    $("vxmp-refresh").onclick = () => refresh(true);
    $("vxmp-code").onclick = () => { close(); window.__voxstrike.lanUI.openJoin(); };
    d.addEventListener("click", (e) => { if (e.target === d) close(); });
    window.addEventListener("keydown", (e) => { if (open && e.code === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); close(); } }, true);
  }
  let scanning = false, lastList = [];
  async function refresh(manual) {
    if (scanning) return; scanning = true;
    if (manual) $("vxmp-status").textContent = "Searching\u2026";
    try {
      const list = await scan();
      if (!open) return;
      lastList = list;
      render(list);
      $("vxmp-status").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    } catch (e) {
      if (!open) return;
      render([]);
      $("vxmp-empty").innerHTML = e.message === "NO-NET"
        ? "Could not identify your network (no internet, or the network blocks it).<br>Use <b>JOIN WITH CODE</b> and ask the host for their code."
        : "Could not reach the game list service. Is the internet on?<br>You can still <b>JOIN WITH CODE</b>.";
      $("vxmp-status").textContent = "";
    } finally { scanning = false; }
  }
  let lastKey = "";
  function render(list) {
    const body = $("vxmp-body");
    // only rebuild when something changed (a rebuild under the mouse eats the click)
    const key = JSON.stringify(list.map((s) => [s.code, s.name, s.map, s.mode, s.players, s.status, s.full]));
    if (key === lastKey && body.children.length === list.length) {
      list.forEach((s, i) => { const c = body.children[i] && body.children[i].querySelector("td.ping"); if (c) c.textContent = s.ping + " ms"; });
      return;
    }
    lastKey = key;
    body.innerHTML = list.map((s, i) => `<tr class="srv"><td><span class="dot"></span>${esc(s.name)}</td><td>${esc(s.map)}</td><td>${esc(s.mode)}</td><td>${s.players}/${s.max}</td><td class="st">${esc(s.status)}</td><td class="ping">${s.ping} ms</td><td><button class="join" data-i="${i}" ${s.full ? "disabled" : ""}>${s.full ? "FULL" : "JOIN"}</button></td></tr>`).join("");
    $("vxmp-empty").style.display = list.length ? "none" : "";
    if (!list.length) $("vxmp-empty").innerHTML = "No games on your network yet.<br>When a friend presses <b>HOST GAME</b>, it appears here within a few seconds.";
    for (const b of body.querySelectorAll("button.join")) b.onclick = () => join(lastList[+b.dataset.i]);
  }
  async function join(s) {
    if (!s) return;
    const lan = window.__voxstrike.lanUI;
    close();
    lan.openJoin();
    $("lan-title").textContent = "JOINING " + String(s.name).toUpperCase();
    $("lan-help").textContent = `${s.map} \u00b7 ${s.mode}`;
    $("lan-room-input").value = s.code;
    waitName = String(s.name || "");
    await lan.joinRoom();
  }
  // A guest who has connected waits on the loading screen until the host presses START MATCH.
  // Say so instead of leaving "Joining the room…" up with no explanation.
  let waitName = "";
  setInterval(() => {
    const g = window.__voxstrike;
    if (!g || g.state !== "loading" || !g.session || !g.session.lan || !g.session.lan.guest) return;
    const t = $("loading-text");
    if (t && t.textContent === "Joining the room\u2026") t.textContent = `Connected${waitName ? " to " + waitName : ""}. Waiting for the host to start the match\u2026`;
  }, 400);
  function show() {
    const g = window.__voxstrike;
    if (!g || g.state !== "menu") return;
    build(); open = true; lastKey = "";
    $("vxmp").classList.remove("hidden");
    $("vxmp-body").innerHTML = ""; $("vxmp-empty").style.display = ""; $("vxmp-empty").textContent = "Searching your network\u2026";
    refresh(true);
    clearInterval(timer); timer = setInterval(() => refresh(false), 3500);
  }
  function close() { open = false; clearInterval(timer); stopScan(); if (built) $("vxmp").classList.add("hidden"); }

  return { netId, scan, show, close, roomInfo, Advert };
})();
window.VXL = VXL;
window.VXR = VXR;      // tests point the signalling service at a local server
