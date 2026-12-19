/* VoxStrike Defuse: grenades, client side.  Uses the supplied flash / HE /
 * smoke / molotov / incendiary GLBs; the decoy (no model supplied) is a simple
 * procedural stand-in.  Flight is simulated with the same fixed-step physics as
 * the host, so what you see matches where it lands.
 */
const VXGC = (() => {
  const I = VXF._internals, T = I.T, nades = I.nades;
  const { stepNade } = VXG;
  const HEIGHT = { flash: 0.155, he: 0.105, smoke: 0.16, molotov: 0.22, incendiary: 0.17 };
  const ORDER = ["flash", "he", "smoke", "molotov", "incendiary", "decoy"];
  const FILE = { flash: "flash", he: "he", smoke: "smoke", molotov: "molotov", incendiary: "incendiary" };
  const tpl = {};
  let flying = new Map(), fx = [], vmN = null, throwAnim = null, ring = null;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  function decoyModel() {
    const g = new T.Group();
    const body = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.13, 14), new T.MeshStandardMaterial({ color: 0x4d5a3a, roughness: 0.7 }));
    const cap = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 0.025, 14), new T.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 }));
    cap.position.y = 0.075; g.add(body, cap);
    return g;
  }
  function template(type) {
    if (tpl[type]) return tpl[type];
    tpl[type] = (type === "decoy" ? Promise.resolve(decoyModel()) : I.loadGLB(FILE[type]).then((g) => I.normalised(g.scene, HEIGHT[type], "y"))).catch((e) => { console.warn("[defuse] nade model", type, e.message); return decoyModel(); });
    return tpl[type];
  }
  const cloneOf = (t) => t.clone(true);

  // ----------------------------------------------------------- textures
  // -------------------------------------------------------------- spawning
  nades.nadeNew = async (m) => {
    const game = I.game; if (!game) return;
    const t = await template(m.type);
    const mesh = cloneOf(t); game.scene.add(mesh);
    const n = { pos: [...m.pos], vel: [...m.vel], rest: false, bounces: 0 };
    flying.set(m.id, { n, mesh, acc: 0, spin: [Math.random() * 9 - 4, Math.random() * 9 - 4, Math.random() * 9 - 4], type: m.type });
    mesh.position.set(...n.pos);
    I.tone(420, 0.05, 0.08, "square");
    I.noise(0.18, 0.08, { lp: 2500, hp: 600 });
  };

  const distVol = (p, ref = 40) => { const c = I.game.camera.position; return clamp(1.3 - Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]) / ref, 0.04, 1); };

  nades.nadeBoom = (m) => {
    const game = I.game; if (!game) return;
    const f = flying.get(m.id);
    if (f) { game.scene.remove(f.mesh); flying.delete(m.id); }
    const p = m.p, v = distVol(p);
    switch (m.type) {
      case "he":
        VXP.heBlast(game, p);
        I.boomSound(false);
        break;
      case "flash":
        VXP.flashPop(game, p);
        I.noise(0.25, 0.5 * v, { lp: 9000, hp: 1500 }); I.tone(2400, 0.08, 0.25 * v, "square");
        break;
      case "smoke": VXP.smoke(game, p, VXG.SMOKE.life); I.noise(0.35, 0.25 * v, { lp: 1800, hp: 300 }); I.tone(180, 0.2, 0.1 * v, "sine", { slide: -90 }); break;
      case "molotov": case "incendiary":
        if (m.fizzle) { VXP.fizzle(game, p); I.noise(0.6, 0.3 * v, { lp: 5000, hp: 1500 }); break; }      // landed in smoke
        VXP.fire(game, m.id, p, VXG.FIRE.life); I.noise(0.5, 0.35 * v, { lp: 1200 }); I.tone(240, 0.3, 0.12 * v, "sine", { slide: -120 }); break;
      case "decoy": makeDecoy(p); break;
      default: break;
    }
  };

  function makeDecoy(p) {
    let age = 0, next = 0;
    const v = distVol(p);
    fx.push({ update(dt) {
      age += dt;
      if (age >= next) {
        next = age + 0.12 + Math.random() * 0.5;
        I.noise(0.09, 0.3 * v, { lp: 4200, hp: 300 }); I.tone(150 + Math.random() * 60, 0.07, 0.18 * v, "square", { slide: -70 });
      }
      return age < 9;
    } });
  }

  // ------------------------------------------------------------ the player
  nades.flashed = (m) => {
    const el = document.getElementById("dm-flash"); if (!el) return;
    el.style.transition = "none"; el.style.opacity = "1";
    void el.offsetWidth;
    setTimeout(() => { el.style.transition = `opacity ${Math.max(0.2, m.dur - m.full)}s ease-out`; el.style.opacity = "0"; }, Math.max(0, m.full * 1000));
    // ringing in the ears
    const c = I.ac(); if (c) I.tone(3200, Math.min(4, m.dur), 0.05, "sine");
  };

  const held = (S) => ORDER.filter((k) => (S.me.nades?.[k] ?? 0) > 0);
  nades.cycle = (S) => {
    const list = held(S);
    if (!list.length) { VXC.toast("NO GRENADES"); return; }
    if (!S.nadeOut) { S.nadeOut = true; S.c4Out = false; S.nadeSel = list[0]; }
    else {
      const i = list.indexOf(S.nadeSel);
      if (i < 0 || i === list.length - 1) { S.nadeOut = false; S.nadeSel = null; } else S.nadeSel = list[i + 1];
    }
    vmN && vmN.setType(S.nadeOut ? S.nadeSel : null);
  };

  let rigLoading = false;
  function ensureVm(game) {
    if (vmN || rigLoading || !I.vm.root) return;
    rigLoading = true;
    I.buildRig(I.RIG.nadePose).then((rig) => {
      const mount = rig.r.mount; mount.visible = false; I.vm.root.parent.add(mount);
      const holder = I.unscaledHolder(rig.wb || rig.handR);
      vmN = { rig, mount, holder, type: null, show: 0, mesh: null, armsOn: false,
        async setType(type) {
          if (this.mesh) { holder.remove(this.mesh); this.mesh = null; }
          this.type = type; if (!type) return;
          const t = await template(type); if (this.type !== type) return;
          this.mesh = cloneOf(t); this.mesh.scale.setScalar(I.RIG.nade.scale); holder.add(this.mesh);
        } };
    }).catch((e) => { console.warn("[defuse] grenade arms", e.message); rigLoading = false; });
  }

  nades.frame = (dt, snap, game) => {
    const S = I.S;
    for (const [id, f] of flying) {
      f.acc += dt;
      while (f.acc >= 1 / 60) { f.acc -= 1 / 60; stepNade(game.map.world, f.n, 1 / 60); }
      f.mesh.position.set(f.n.pos[0], f.n.pos[1], f.n.pos[2]);
      if (!f.n.rest) { f.mesh.rotation.x += f.spin[0] * dt; f.mesh.rotation.y += f.spin[1] * dt; f.mesh.rotation.z += f.spin[2] * dt; }
    }
    fx = fx.filter((e) => e.update(dt));
    if (!nades._pre) { nades._pre = true; VXP.preload(); }
    VXP.update(dt);
    // safety: drop anything that never got its boom event
    if (flying.size > 24) { for (const [id, f] of flying) { game.scene.remove(f.mesh); } flying.clear(); }

    ensureVm(game);
    if (!vmN) return;
    const want = S.nadeOut && game.player.alive && !!S.nadeSel;
    vmN.show += ((want ? 1 : 0) - vmN.show) * (1 - Math.exp(-dt * 12));
    const on = vmN.show > 0.03;
    vmN.mount.visible = on;
    if (!on) vmN.armsOn = false;
    if (on) {
      const k = vmN.show * vmN.show * (3 - 2 * vmN.show);
      const anim = vmN.rig.r.animator;
      if (!vmN.armsOn) { vmN.armsOn = true; anim.play(anim.has("draw") ? "draw" : "idle", { fade: 0 }); }
      if (throwAnim) {
        if (!throwAnim.started) { throwAnim.started = true; throwAnim.len = Math.max(0.3, Math.min(0.6, anim.has("fire") ? anim.play("fire", { fade: 0.05, timeScale: 1.2 }) : 0.35)); }
        throwAnim.t += dt;
        if (vmN.mesh && throwAnim.t >= throwAnim.len * 0.45) vmN.mesh.visible = false;      // released
        if (throwAnim.t >= throwAnim.len * 0.45 && !throwAnim.sent) {
          throwAnim.sent = true;
          VXC.game.session.net?.send("nade", { type: throwAnim.type, k: throwAnim.k });
        }
        if (throwAnim.t >= throwAnim.len) { S.nadeOut = false; S.nadeSel = null; throwAnim = null; vmN.setType(null); }
      }
      I.applyHolder(vmN.holder, I.RIG.nade);
      vmN.mount.position.set(0, -(1 - k) * 0.3, 0);
      anim.update(dt);
      // throw on click
      if (!throwAnim && !VXC.busyNow() && Ce.enabled) {
        const k0 = ue.get("keybinds"), a = Ce.pressedCodes.has(k0.fire), b = Ce.pressedCodes.has(k0.altFire);
        const both = (a && Ce.down.has(k0.altFire)) || (b && Ce.down.has(k0.fire));
        if (a || b) { throwAnim = { t: 0, type: S.nadeSel, k: both ? "mid" : a ? "full" : "lob" }; I.tone(300, 0.04, 0.1, "square"); I.noise(0.2, 0.1, { lp: 1800 }); }
      }
    }
  };

  nades.reset = () => {
    const game = I.game;
    for (const [, f] of flying) game && game.scene.remove(f.mesh);
    flying.clear();
    for (const e of fx) if (e.smoke) e.dispose();
    fx = fx.filter((e) => !e.smoke);
    VXP.clear();
    throwAnim = null;
    if (vmN) { vmN.mount.visible = false; vmN.show = 0; }
  };
  nades.fireOut = (m) => {
    VXP.fireOut(m.ids || []);
    const p = m.p; if (p) I.noise(0.8, 0.25 * distVol(p), { lp: 6000, hp: 1800 });      // hiss
  };
  nades.vmActive = () => !!(vmN && vmN.show > 0.03);
  nades.hide = () => { if (vmN) { vmN.setType(null); vmN.show = 0; } throwAnim = null; };

  return { template };
})();
