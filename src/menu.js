/* VoxStrike Defuse: main-menu integration.
 *  - PLAY VS BOTS: an offline single-player match (a private LAN room that nobody else
 *    can join until you press Invite in the pause menu).  Needs no internet.
 *  - Mode picker (Defuse / Team Deathmatch) that drives the room rules.
 *  - Menu copy that matches the selected mode.
 */
const VXM = (() => {
  const KEY = "voxstrike.mode.v1";
  const getMode = () => { try { return localStorage.getItem(KEY) === "dm" ? "dm" : "defuse"; } catch { return "defuse"; } };
  const setMode = (m) => { try { localStorage.setItem(KEY, m); } catch {} Tl.mode = m; refresh(); };
  Tl.mode = getMode();
  const TKEY = "voxstrike.teamsize.v1";
  const getSize = () => { try { const n = Number(localStorage.getItem(TKEY)); return n >= 1 && n <= 5 ? n : 5; } catch { return 5; } };
  const setSize = (n) => { try { localStorage.setItem(TKEY, String(n)); } catch {} Tl.teamSize = n; refresh(); };
  Tl.teamSize = getSize();

  const $ = (id) => document.getElementById(id);
  const css = `
.vx-mode-seg button{min-width:92px}
[data-modal="play"] .m-modal-box.match{max-height:calc(100vh - 40px);overflow-y:auto}
[data-modal="play"] .match-row{min-height:0}
.m-play.vx-secondary{background:#2a2f38;color:#d9dee5;font-size:15px;letter-spacing:.14em;padding:10px 0;margin-top:6px;border:1px solid #ffffff1f}
.m-play.vx-secondary:hover{background:#353b46}
.vx-offline-note{font-size:12px;color:var(--muted,#9aa3ad);text-align:center;margin:4px 0 0;letter-spacing:.04em}
`;
  let built = false;
  function build() {
    if (built) return;
    const play = $("btn-play"), modeText = $("mode-map");
    if (!play || !modeText) return;
    built = true;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

    // Mode row: segmented control (the original text element stays, hidden, for the menu code).
    modeText.style.display = "none";
    const seg = document.createElement("div");
    seg.className = "seg vx-mode-seg"; seg.id = "vx-mode-seg";
    seg.innerHTML = '<button data-mode="defuse">DEFUSE</button><button data-mode="dm">TEAM DM</button>';
    modeText.parentElement.appendChild(seg);
    for (const b of seg.children) b.onclick = () => { ye.uiClick(); setMode(b.dataset.mode); };

    // Defuse: team size picker (bots fill both sides); the bot slider is for Team DM.
    const botsRow = $("opt-bot-count") && $("opt-bot-count").closest(".match-row");
    if (botsRow) {
      const row = document.createElement("div");
      row.className = "match-row"; row.id = "vx-size-row";
      row.innerHTML = '<span>Teams</span><div class="seg" id="vx-size-seg"><button data-n="5">5 v 5</button><button data-n="3">3 v 3</button><button data-n="2">2 v 2</button><button data-n="1">1 v 1</button></div>';
      botsRow.parentElement.insertBefore(row, botsRow);
      for (const b of row.querySelectorAll("button")) b.onclick = () => { ye.uiClick(); setSize(Number(b.dataset.n)); };
      botsRow.id = botsRow.id || "vx-bots-row";
    }

    // Offline single player is the primary action; the online server room becomes secondary.
    const solo = document.createElement("button");
    solo.className = "m-play"; solo.id = "vx-solo"; solo.textContent = "PLAY VS BOTS";
    solo.onclick = () => { ye.init(); ye.uiClick(); startOffline(); };
    solo.onmouseenter = () => ye.uiHover();
    play.parentElement.insertBefore(solo, play);
    const note = document.createElement("p");
    note.className = "vx-offline-note"; note.textContent = "Offline · no internet needed · friends can join later from the pause menu (Invite)";
    play.parentElement.insertBefore(note, play);
    play.classList.add("vx-secondary");
    // Multiplayer: HOST GAME starts a server your Wi-Fi can see; FIND GAMES lists them (no codes).
    const lanRow = $("lan-host") && $("lan-host").closest(".match-row");
    if (lanRow) {
      lanRow.firstElementChild.textContent = "Multiplayer";
      $("lan-host").textContent = "HOST GAME";
      $("lan-join").textContent = "FIND GAMES";
      $("lan-join").onclick = () => { ye.uiClick(); window.VXL && VXL.show(); };
    }
    const roomRow = $("room-status") && $("room-status").parentElement;
    if (roomRow && roomRow.firstElementChild) roomRow.firstElementChild.textContent = "Online";
    refresh();
  }

  function refresh() {
    if (!built) return;
    const mode = getMode();
    for (const b of $("vx-mode-seg").children) b.classList.toggle("on", b.dataset.mode === mode);
    const sizeRow = $("vx-size-row"), botsRow = $("opt-bot-count") && $("opt-bot-count").closest(".match-row");
    if (sizeRow) { sizeRow.style.display = mode === "defuse" ? "" : "none"; for (const b of sizeRow.querySelectorAll("button")) b.classList.toggle("on", Number(b.dataset.n) === getSize()); }
    if (botsRow) botsRow.style.display = mode === "defuse" ? "none" : "";
    const mb = $("mission-bots");
    if (mb) { const bc = ue.get("match").botCount; mb.textContent = mode === "defuse" ? `${getSize()} V ${getSize()}` : `${bc} BOT${bc === 1 ? "" : "S"}`; }
    const note = document.querySelector('[data-modal="play"] .match-note');
    if (note) note.innerHTML = mode === "defuse"
      ? "Competitive bomb defusal: 1:55 rounds, first to 13, $800 start, buy menu on <kbd>B</kbd>. T: carry the C4 to site A or B, <kbd>5</kbd> then hold fire to plant. CT: hold <kbd>E</kbd> on the bomb to defuse (kit makes it 5 s). <kbd>4</kbd> grenades."
      : "Team deathmatch: instant respawns and $16,000 that never runs out. Spawn with a pistol (T: Glock-19 · CT: USP). Press <kbd>N</kbd> in game to switch sides.";
    const head = document.querySelector(".m-card.mission .m-card-head");
    if (head && head.firstChild) head.firstChild.textContent = (mode === "defuse" ? "DEFUSE " : "DEATHMATCH ");
    const feat = document.querySelector(".m-card.featured .m-card-head small");
    if (feat) feat.textContent = mode === "defuse" ? "BUY MENU" : "FREE IN DM";
    const np = document.querySelector(".np-money");
    if (np) np.textContent = mode === "defuse" ? "$800" : "$16,000";
  }

  let starting = false;
  async function startOffline() {
    const g = window.__voxstrike;
    if (!g || g.state !== "menu" || starting) return;
    starting = true;
    const status = $("menu-status");
    try {
      Tl.mode = getMode();
  const TKEY = "voxstrike.teamsize.v1";
  const getSize = () => { try { const n = Number(localStorage.getItem(TKEY)); return n >= 1 && n <= 5 ? n : 5; } catch { return 5; } };
  const setSize = (n) => { try { localStorage.setItem(TKEY, String(n)); } catch {} Tl.teamSize = n; refresh(); };
  Tl.teamSize = getSize();
      document.querySelector('[data-modal="play"]')?.classList.add("hidden");
      const host = new pI();
      await host.start(g.mapDef.id || "mirage");
      g.lanUI && (g.lanUI.host = host);
      g.session.lan = { host };
      await g.startMatch();
      if (g.state !== "playing") { try { host.stop(); } catch {} g.session.lan = null; }
    } catch (e) {
      console.error("[menu] offline start failed", e);
      if (status) status.textContent = "Could not start the match: " + (e.message || e);
    } finally { starting = false; }
  }

  const bindUI = EI.prototype.bindUI;
  EI.prototype.bindUI = function () { const r = bindUI.call(this); try { build(); } catch (e) { console.warn("[menu]", e); } return r; };
  // the menu rewrites its labels whenever settings change; put ours back
  setInterval(() => { const g = window.__voxstrike; if (g && g.state === "menu") { if (!built) build(); refresh(); } }, 500);

  window.VXM_setMode = (m) => { try { localStorage.setItem(KEY, m); } catch {} };
  window.VXM_setSize = (n) => { try { localStorage.setItem(TKEY, String(n)); } catch {} };
  return { startOffline, getMode, setMode, getSize, setSize };
})();
