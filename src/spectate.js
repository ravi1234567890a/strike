/* VoxStrike: spectating after death (Defuse), like CS.
 *   - the death cam plays for 2.5 s, then you watch a living teammate from their eyes
 *   - MOUSE1 next player, MOUSE2 previous, SPACE switches first person / chase camera
 *   - only teammates while any are alive (mp_forcecamera 1); after that, anyone still alive
 *   - the spectated player's model is hidden in first person; a bar shows name, health, armour, weapon
 */
const VXSPEC = (() => {
  const T = Sb;
  const css = document.createElement("style");
  css.textContent = `
#vx-spec{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:40;display:none;align-items:center;gap:14px;
  padding:8px 16px;background:linear-gradient(90deg,#0b0f14d9,#141a22e6,#0b0f14d9);border:1px solid #ffffff1f;
  font:700 14px/1.2 "Stratum2","Barlow Semi Condensed",Arial,sans-serif;color:#eef2f5;letter-spacing:.04em;pointer-events:none}
#vx-spec .lbl{font-size:11px;color:#9aa6b2;letter-spacing:.16em}
#vx-spec .nm{font-size:17px}
#vx-spec .nm.T{color:#e8c06a} #vx-spec .nm.CT{color:#8fb8ea}
#vx-spec .st{color:#cfd6dc;font-variant-numeric:tabular-nums}
#vx-spec .keys{font-size:11px;color:#8b96a1;letter-spacing:.06em;font-weight:600}
#vx-spec kbd{font:inherit;border:1px solid #ffffff3a;padding:0 4px;margin-right:3px;color:#dfe6ec}
body.vx-spectating .hb-ammo,body.vx-spectating #hud-slots,body.vx-spectating #pickup-hint{visibility:hidden}`;
  document.head.appendChild(css);
  const bar = document.createElement("div");
  bar.id = "vx-spec";
  bar.innerHTML = `<span class="lbl">SPECTATING</span><span class="nm"></span><span class="st"></span>
    <span class="keys"><kbd>MOUSE1</kbd>next <kbd>MOUSE2</kbd>previous <kbd>SPACE</kbd>camera</span>`;
  document.body.appendChild(bar);
  const $nm = bar.querySelector(".nm"), $st = bar.querySelector(".st");

  const SP = { active: false, diedAt: 0, target: null, chase: false, wasAlive: true, hidden: null, lastSwitch: 0 };
  const EYE = 1.6256, EYE_CROUCH = 1.168;
  const DM = () => window.__vxdm && window.__vxdm.S;

  function candidates(game) {
    const me = game.player, ents = game.bots.entities.filter((e) => e !== me && e.alive && e.seen !== false);
    const mates = ents.filter((e) => e.team === me.team);
    const list = mates.length ? mates : ents;
    return list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }
  function pick(game, step) {
    const list = candidates(game);
    if (!list.length) { SP.target = null; return; }
    let i = list.indexOf(SP.target);
    i = i < 0 ? 0 : (i + step + list.length) % list.length;
    SP.target = list[i];
    SP.lastSwitch = performance.now();
  }
  function update(game) {
    const S = DM();
    const dead = game.state === "playing" && S && S.on && !game.player.alive;
    const now = performance.now();
    if (!dead) {
      if (SP.active) stop(game);
      SP.wasAlive = true;
      return;
    }
    if (SP.wasAlive) { SP.wasAlive = false; SP.diedAt = now; SP.target = null; }
    if (!SP.active && now - SP.diedAt > 2500) { SP.active = true; pick(game, 0); }
    if (!SP.active) return;
    if (Ce.locked && !game.overlay) {
      if (Ce.pressedRaw("fire")) pick(game, 1);
      if (Ce.pressedRaw("altFire")) pick(game, -1);
      if (Ce.pressedRaw("jump")) SP.chase = !SP.chase;
    }
    if (!SP.target || !SP.target.alive) {
      if (!SP.target || now - SP.lastSwitch > 900) pick(game, 1);
    }
    const t = SP.target;
    bar.style.display = t ? "flex" : "none";
    const dov = document.getElementById("death-overlay");
    if (dov) dov.classList.add("hidden");
    if (t) {
      $nm.textContent = t.name; $nm.className = "nm " + t.team;
      const w = t.weapon ? t.weapon.name : "";
      $st.textContent = `\u2665 ${Math.max(0, Math.round(t.health || 0))}   \u25C8 ${Math.round(t.armor || 0)}${w ? "   " + w : ""}`;
    }
  }
  function stop(game) {
    SP.active = false; SP.target = null;
    bar.style.display = "none";
    document.body.classList.remove("vx-spectating");
  }

  const tmp = new T.Vector3(), fwd = new T.Vector3();
  function placeCamera(game) {
    const t = SP.target, cam = game.camera;
    const eye = EYE - (EYE - EYE_CROUCH) * Math.max(0, Math.min(1, t.crouch || 0));
    cam.rotation.set(t.pitch || 0, t.yaw || 0, 0);
    const p = t.pos;
    if (!SP.chase) {
      cam.position.set(p[0], p[1] + eye, p[2]);
      return true;
    }
    cam.rotation.set(Math.max(-0.6, Math.min(0.5, (t.pitch || 0) * 0.5 - 0.12)), t.yaw || 0, 0);
    cam.updateMatrixWorld();
    cam.getWorldDirection(fwd);
    const o = [p[0], p[1] + eye, p[2]];
    let dist = 2.4;
    try {
      const hit = game.map.world.raycast(o, [-fwd.x, -fwd.y, -fwd.z], dist + 0.3);
      if (hit) dist = Math.max(0.4, hit.t - 0.3);
    } catch {}
    cam.position.set(o[0] - fwd.x * dist, o[1] - fwd.y * dist + 0.15, o[2] - fwd.z * dist);
    return false;
  }

  const frame = EI.prototype.frame;
  EI.prototype.frame = function (dt) {
    try { update(this); } catch (e) { console.warn("[spectate]", e); }
    const out = frame.call(this, dt);
    // the bottom HUD shows the watched player's health and armour, like CS
    try {
      const on = SP.active && !!SP.target;
      document.body.classList.toggle("vx-spectating", on);
      if (on) this.hud.setVitals(Math.max(0, SP.target.health || 0), SP.target.armor || 0);
    } catch {}
    return out;
  };
  const render = EI.prototype.renderWorld;
  EI.prototype.renderWorld = function (e) {
    if (!SP.active || !SP.target || this.state !== "playing") return render.call(this, e);
    let hide = null;
    try {
      if (placeCamera(this)) { hide = SP.target.group; }
      if (hide) hide.visible = false;
      return render.call(this, false);
    } finally {
      if (hide) hide.visible = !!SP.target && SP.target.alive;
    }
  };

  const api = { SP, pick, get target() { return SP.target; } };
  window.__vxspec = api;
  return api;
})();
