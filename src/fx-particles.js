/* VoxStrike: sprite particle effects for grenades and the C4.
 * Textures: Kenney Particle Pack (CC0) in assets/textures/fx, tinted per effect.
 *   heBlast   fireball + flash + debris + sparks + shockwave + dark smoke + scorch mark
 *   c4Blast   the same, much bigger, with a rising smoke column that lingers
 *   smoke     CS2-like smoke volume (fast bloom, slow churn, holes punched by HE)
 *   fire      molotov / incendiary ground fire that smoke can put out (steam puff)
 *   flashPop  flashbang burst
 * Particle counts follow Settings > VIDEO > Effects quality.
 */
const VXP = (() => {
  const T = Sb;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const hi = () => (window.VXGFX ? VXGFX.quality() : "high") !== "low";
  const N = (n) => Math.max(1, Math.round(hi() ? n : n * 0.5));

  // ------------------------------------------------------------- textures
  const cache = new Map();
  // fetch() goes through the game's asset layer (local folder or web), images then decode off-thread
  function tex(name) {
    if (!cache.has(name)) {
      const t = new T.Texture();
      t.colorSpace = T.SRGBColorSpace;
      fetch(En(`/assets/textures/fx/${name}.png`))
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
        .then((b) => createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none" }))
        .then((img) => { t.image = img; t.flipY = false; t.needsUpdate = true; })
        .catch((e) => { console.warn("[fx] texture", name, e.message); cache.delete(name); });
      cache.set(name, t);
    }
    return cache.get(name);
  }
  const SMOKES = ["smoke_01", "smoke_02", "smoke_04", "smoke_05", "smoke_07", "smoke_08"];
  const preload = () => ["fire_01", "fire_02", "flame_05", "flame_06", "flame_01", "scorch_01", "scorch_02", "scorch_03", "dirt_01", "dirt_03", "circle_05", "light_03", "flare_01", ...SMOKES].forEach(tex);

  // ------------------------------------------------------------- particles
  let scene = null;
  const owned = new Set();
  const own = (o) => { scene.add(o); owned.add(o); };
  const unown = (o) => { if (o.parent) o.parent.remove(o); owned.delete(o); };
  const live = [];                        // { s, ...state, upd(p, dt) -> bool }
  const groups = [];                      // long-lived effects with their own update
  function sprite(name, { add = false, color = 0xffffff, opacity = 1 } = {}) {
    const m = new T.SpriteMaterial({ map: tex(name), color, transparent: true, opacity, depthWrite: false,
      blending: add ? T.AdditiveBlending : T.NormalBlending, fog: true });
    const s = new T.Sprite(m);
    return s;
  }
  function decal(name, pos, size, { color = 0x000000, opacity = 0.6, add = false, life = 20, y = 0.03 } = {}) {
    const m = new T.MeshBasicMaterial({ map: tex(name), color, transparent: true, opacity, depthWrite: false,
      blending: add ? T.AdditiveBlending : T.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 });
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), m);
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = Math.random() * 6.28;
    mesh.position.set(pos[0], pos[1] + y, pos[2]); mesh.scale.set(size, size, 1);
    own(mesh);
    return mesh;
  }
  /* spawn a free particle: v = velocity, g = gravity, grow = [s0, s1, time], fade = [in, hold, out] */
  function emit(name, pos, o = {}) {
    if (!scene) return null;
    const s = sprite(name, o);
    s.position.set(pos[0], pos[1], pos[2]);
    s.material.rotation = o.rot ?? Math.random() * 6.28;
    const p = { s, age: 0, life: o.life ?? 1, v: o.v ? [...o.v] : [0, 0, 0], g: o.g ?? 0, drag: o.drag ?? 0,
      s0: o.s0 ?? 1, s1: o.s1 ?? 1, grow: o.grow ?? (o.life ?? 1), op: o.opacity ?? 1, fin: o.fin ?? 0.02,
      fout: o.fout ?? 0.5, spin: o.spin ?? rnd(-0.6, 0.6), delay: o.delay ?? 0, ease: o.ease ?? 3, stretch: o.stretch ?? 1 };
    s.visible = p.delay <= 0;
    s.scale.setScalar(p.s0);
    own(s);
    live.push(p);
    return p;
  }
  function stepParticle(p, dt) {
    if (p.delay > 0) { p.delay -= dt; if (p.delay > 0) return true; p.s.visible = true; }
    p.age += dt;
    const k = 1 - Math.exp(-p.drag * dt);
    p.v[0] -= p.v[0] * k; p.v[1] -= p.v[1] * k; p.v[2] -= p.v[2] * k;
    p.v[1] -= p.g * dt;
    p.s.position.x += p.v[0] * dt; p.s.position.y += p.v[1] * dt; p.s.position.z += p.v[2] * dt;
    const gt = clamp(p.age / p.grow), e = 1 - Math.pow(1 - gt, p.ease);
    const sc = p.s0 + (p.s1 - p.s0) * e;
    p.s.scale.set(sc, sc * p.stretch, 1);
    p.s.material.rotation += p.spin * dt;
    const a = p.age < p.fin ? p.age / p.fin : p.age > p.life - p.fout ? (p.life - p.age) / p.fout : 1;
    p.s.material.opacity = p.op * clamp(a);
    if (p.age >= p.life) { unown(p.s); p.s.material.dispose(); return false; }
    return true;
  }
  function light(pos, color, intensity, dist, life) {
    if (!scene) return;
    const l = new T.PointLight(color, intensity, dist, 2);
    l.position.set(pos[0], pos[1] + 0.5, pos[2]); own(l);
    let age = 0;
    groups.push({ update(dt) { age += dt; l.intensity = intensity * Math.pow(clamp(1 - age / life), 2); if (age >= life) { unown(l); return false; } return true; } });
  }
  function fadeDecal(mesh, life, op) {
    let age = 0;
    groups.push({ update(dt) { age += dt; mesh.material.opacity = op * clamp((life - age) / 3); if (age >= life) { unown(mesh); mesh.material.dispose(); mesh.geometry.dispose(); return false; } return true; } });
  }
  function shockwave(pos, radius, life) {
    const m = decal("light_03", pos, 0.5, { color: 0xffd9a0, opacity: 0.55, add: true, y: 0.15 });
    let age = 0;
    groups.push({ update(dt) { age += dt; const k = clamp(age / life); const s = 0.5 + radius * 2 * (1 - Math.pow(1 - k, 2)); m.scale.set(s, s, 1); m.material.opacity = 0.55 * (1 - k);
      if (age >= life) { unown(m); m.material.dispose(); m.geometry.dispose(); return false; } return true; } });
  }
  function groundBelow(game, p, max = 4) {
    try { const h = game.map.world.raycast([p[0], p[1] + 0.3, p[2]], [0, -1, 0], max, { bullet: false }); if (h) return [p[0], p[1] + 0.3 - h.t, p[2]]; } catch {}
    return null;
  }

  // ------------------------------------------------------------- effects
  const smokes = [];                      // live smoke clouds (for HE holes / extinguish visuals)
  const fires = new Map();                // id -> fire effect

  function blast(game, p, big) {
    scene = game.scene;
    const K = big ? 3.2 : 1;
    const c = [p[0], p[1] + 0.25 * K, p[2]];
    // flash
    emit("scorch_02", c, { add: true, color: 0xfff2d8, s0: 0.6 * K, s1: 7 * K, grow: 0.12, life: 0.28, fout: 0.2, opacity: 1 });
    emit("circle_05", c, { add: true, color: 0xffc070, s0: 2 * K, s1: 12 * K, grow: 0.2, life: 0.45, fout: 0.35, opacity: 0.8 });
    // fireball
    for (let i = 0; i < N(big ? 22 : 10); i++) {
      const d = [rnd(-1, 1), rnd(0, 1.2), rnd(-1, 1)];
      emit(pick(["fire_01", "fire_02", "scorch_03"]), [c[0] + d[0] * 0.5 * K, c[1] + d[1] * 0.4 * K, c[2] + d[2] * 0.5 * K], {
        add: true, color: pick([0xffb050, 0xff8a2a, 0xffd27a]), s0: 0.8 * K, s1: rnd(2.6, 3.8) * K, grow: rnd(0.25, 0.45),
        life: rnd(0.45, 0.75) * (big ? 1.6 : 1), fout: 0.35, v: [d[0] * 2.5 * K, (1 + d[1] * 2) * K, d[2] * 2.5 * K], drag: 3, delay: big ? rnd(0, 0.25) : rnd(0, 0.05) });
    }
    // smoke that follows the fireball
    for (let i = 0; i < N(big ? 26 : 10); i++) {
      const d = [rnd(-1, 1), rnd(0, 1), rnd(-1, 1)];
      const sh = rnd(0.16, 0.3);
      emit(pick(SMOKES), [c[0] + d[0] * 0.8 * K, c[1] + d[1] * 0.6 * K, c[2] + d[2] * 0.8 * K], {
        color: new T.Color(sh, sh * 0.96, sh * 0.92), s0: 1.2 * K, s1: rnd(3.5, 5.5) * K, grow: rnd(2, 3.5) * (big ? 1.6 : 1),
        life: rnd(3, 4.5) * (big ? 1.8 : 1), fin: 0.25, fout: 1.6, opacity: rnd(0.55, 0.8),
        v: [d[0] * 1.6 * K, (0.6 + d[1]) * (big ? 2.2 : 0.9), d[2] * 1.6 * K], drag: 1.2, delay: rnd(0.08, 0.3) });
    }
    if (big) for (let i = 0; i < N(14); i++) {   // rising column
      const sh = rnd(0.12, 0.24);
      emit(pick(SMOKES), [c[0] + rnd(-1, 1), c[1] + rnd(0, 2), c[2] + rnd(-1, 1)], {
        color: new T.Color(sh, sh, sh), s0: 3, s1: rnd(7, 10), grow: 5, life: rnd(7, 9), fin: 0.6, fout: 3, opacity: 0.7,
        v: [rnd(-0.4, 0.4), rnd(3, 5.5), rnd(-0.4, 0.4)], drag: 0.45, delay: rnd(0.2, 0.8) });
    }
    // debris + sparks
    for (let i = 0; i < N(big ? 22 : 9); i++) {
      const a = Math.random() * 6.28, sp = rnd(5, 11) * (big ? 1.6 : 1);
      emit(pick(["dirt_01", "dirt_03"]), c, { color: 0x3a3229, s0: rnd(0.25, 0.5) * (big ? 1.8 : 1), s1: rnd(0.4, 0.8) * (big ? 1.8 : 1),
        life: rnd(0.7, 1.2), fout: 0.4, v: [Math.cos(a) * sp, rnd(4, 9), Math.sin(a) * sp], g: 18, drag: 0.6, spin: rnd(-6, 6) });
    }
    for (let i = 0; i < N(big ? 40 : 18); i++) {
      const a = Math.random() * 6.28, sp = rnd(8, 18) * (big ? 1.4 : 1);
      emit("flare_01", c, { add: true, color: 0xffc46a, s0: rnd(0.2, 0.4), s1: 0.12, life: rnd(0.35, 0.8), fout: 0.3,
        v: [Math.cos(a) * sp, rnd(2, 10), Math.sin(a) * sp], g: 14, drag: 1.4 });
    }
    shockwave(groundBelow(game, p) || p, big ? 22 : 7, big ? 0.6 : 0.35);
    light(c, 0xffa040, big ? 60 : 28, big ? 60 : 18, big ? 0.9 : 0.35);
    const g = groundBelow(game, p, 3);
    if (g) fadeDecal(decal("scorch_03", g, big ? 9 : 3.2, { color: 0x0b0a09, opacity: 0.75 }), big ? 60 : 25, 0.75);
    // punch holes in smoke (CS2): pushes nearby smoke out for a moment
    for (const sm of smokes) sm.hole(p, big ? 16 : 6);
  }

  function makeSmoke(game, p, LIFE) {
    scene = game.scene;
    const group = new T.Group(); group.position.set(p[0], p[1], p[2]); own(group);
    const R = 3.5, H = 3.3, parts = [];
    const n = N(46);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R, h = Math.pow(Math.random(), 0.8) * H;
      const shade = 0.7 + 0.24 * (h / H) + rnd(-0.04, 0.04);
      const s = sprite(pick(SMOKES), { color: new T.Color(shade, shade, shade * 1.02), opacity: 0 });
      const home = new T.Vector3(Math.cos(a) * rr, 0.4 + h, Math.sin(a) * rr);
      s.position.set(0, 0.3, 0);
      const u = { home, base: rnd(3.4, 5.0) * (hi() ? 1 : 1.3), spin: rnd(-0.08, 0.08), delay: rnd(0, 0.5) * (rr / R), off: new T.Vector3(), ph: Math.random() * 6.28 };
      s.material.rotation = Math.random() * 6.28;
      group.add(s); parts.push({ s, u });
    }
    // canister hiss puff
    for (let i = 0; i < N(6); i++) emit(pick(SMOKES), [p[0], p[1] + 0.2, p[2]], { color: 0xd8d8d8, s0: 0.3, s1: 1.6, grow: 0.6, life: 1.2, fout: 0.6, opacity: 0.8, v: [rnd(-1, 1), rnd(1, 2.5), rnd(-1, 1)], drag: 2 });
    let age = 0;
    const holes = [];
    const fx = {
      p, group,
      hole(hp, strength) {
        const d = Math.hypot(hp[0] - p[0], hp[2] - p[2]);
        if (d > R + 4) return;
        holes.push({ c: new T.Vector3(hp[0] - p[0], hp[1] - p[1], hp[2] - p[2]), t: 0, k: strength });
      },
      dispose() { unown(group); parts.forEach(({ s }) => s.material.dispose()); },
      update(dt) {
        age += dt;
        const fade = age > LIFE - 3 ? clamp((LIFE - age) / 3) : 1;
        for (const h of holes) h.t += dt;
        for (const { s, u } of parts) {
          const g = clamp((age - u.delay) / 1.0), e = 1 - Math.pow(1 - g, 3);
          // HE pushes puffs out, they drift back over ~2 s
          u.off.multiplyScalar(Math.exp(-dt * 1.4));
          for (const h of holes) if (h.t < 0.25) {
            const dir = s.position.clone().sub(h.c); const L = dir.length() || 1;
            if (L < 5.5) u.off.addScaledVector(dir.divideScalar(L), h.k * (1 - L / 5.5) * dt * 4);
          }
          const wob = Math.sin(age * 0.35 + u.ph) * 0.15;
          s.position.set(u.home.x * e + u.off.x + wob, 0.3 + (u.home.y - 0.3) * e + u.off.y, u.home.z * e + u.off.z);
          s.scale.setScalar(u.base * (0.3 + 0.7 * e));
          const thin = clamp(1 - u.off.length() / 3);
          s.material.opacity = 0.96 * e * fade * thin;
          s.material.rotation += u.spin * dt;
        }
        if (age >= LIFE) { this.dispose(); smokes.splice(smokes.indexOf(fx), 1); return false; }
        return true;
      },
    };
    smokes.push(fx); groups.push(fx);
    return fx;
  }

  function makeFire(game, id, p, LIFE) {
    scene = game.scene;
    const base = groundBelow(game, p, 2.5) || p;
    const group = new T.Group(); group.position.set(base[0], base[1], base[2]); own(group);
    const R = 2.8, flames = [], wisps = [];
    for (let i = 0; i < N(24); i++) {
      const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R;
      // solid flame body (reads on bright sunlit floors) + additive glow on top of it
      const body = sprite(pick(["flame_05", "flame_06"]), { color: pick([0xff9a2e, 0xff8420, 0xffb040]) });
      const glow = sprite(pick(["flame_05", "flame_06"]), { add: true, color: 0xffe0a0, opacity: 0.7 });
      for (const s of [body, glow]) {
        s.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
        s.material.rotation = rnd(-0.15, 0.15);
        s.userData = { ph: Math.random() * 6.28, h: rnd(1.1, 2.1) * (1 - 0.3 * rr / R), w: rnd(0.9, 1.5), sp: rnd(7, 12), glow: s === glow };
        group.add(s); flames.push(s);
      }
      glow.userData.h *= 0.7; glow.userData.w *= 0.6; glow.userData.ph = body.userData.ph;
    }
    for (let i = 0; i < N(14); i++) {
      const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R * 0.9;
      const s = sprite(pick(["fire_01", "fire_02"]), { color: 0xff8a26, opacity: 0.85 });
      s.position.set(Math.cos(a) * rr, 0.25, Math.sin(a) * rr);
      s.userData = { ph: Math.random() * 6.28, b: rnd(0.9, 1.5) };
      group.add(s); flames.push(s);
    }
    const scorch = decal("scorch_03", base, R * 2.3, { color: 0x080706, opacity: 0.0 });
    const l = new T.PointLight(0xff7a22, 0, 10, 2); l.position.y = 0.8; group.add(l);
    let age = 0, out = -1, emitT = 0;
    const fx = {
      id, pos: base,
      extinguish() {
        if (out >= 0) return; out = 0;
        for (let i = 0; i < N(10); i++) {
          const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R;
          emit(pick(SMOKES), [base[0] + Math.cos(a) * rr, base[1] + 0.3, base[2] + Math.sin(a) * rr], { color: 0xe8e8e8, s0: 0.6, s1: 2.4, grow: 1.2, life: 2, fout: 1.2, opacity: 0.75, v: [0, rnd(1, 2), 0], drag: 1 });
        }
      },
      update(dt) {
        age += dt; emitT -= dt;
        let k = age > LIFE - 1.2 ? clamp((LIFE - age) / 1.2) : clamp(age / 0.25);
        if (out >= 0) { out += dt; k *= clamp(1 - out / 0.45); }
        for (const s of flames) {
          const u = s.userData;
          if (u.h) {
            const f = 0.75 + 0.2 * Math.sin(age * u.sp + u.ph) + 0.12 * Math.sin(age * u.sp * 2.3 + u.ph * 1.7);
            const hh = u.h * f * k;
            s.scale.set(u.w * (0.8 + 0.2 * f) * k + 0.001, hh + 0.001, 1);
            s.position.y = hh * 0.45;
            s.material.opacity = (u.glow ? 0.7 : 0.92) * k;
          } else {
            const f = 0.85 + 0.15 * Math.sin(age * 6 + u.ph);
            s.scale.setScalar(u.b * 1.3 * f * k + 0.001); s.material.opacity = 0.85 * k; s.material.rotation += dt * 0.5;
          }
        }
        scorch.material.opacity = Math.min(0.7, age * 1.5) * (age > LIFE ? clamp(1 - (age - LIFE) / 6) : 1);
        l.intensity = (6 + Math.sin(age * 17) * 1.5 + Math.sin(age * 31) * 1) * k;
        // embers and dark smoke
        if (k > 0.2 && emitT <= 0) {
          emitT = hi() ? 0.06 : 0.12;
          const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * R;
          const at = [base[0] + Math.cos(a) * rr, base[1] + 0.4, base[2] + Math.sin(a) * rr];
          if (Math.random() < 0.55) emit("flare_01", at, { add: true, color: 0xffa040, s0: 0.12, s1: 0.06, life: rnd(0.6, 1.2), fout: 0.4, v: [rnd(-0.5, 0.5), rnd(1.5, 3), rnd(-0.5, 0.5)], drag: 0.8 });
          else { const sh = rnd(0.1, 0.2); emit(pick(SMOKES), [at[0], at[1] + 0.8, at[2]], { color: new T.Color(sh, sh, sh), s0: 0.6, s1: 2.2, grow: 2, life: 2.2, fin: 0.3, fout: 1.2, opacity: 0.45, v: [rnd(-0.3, 0.3), rnd(1.2, 2.2), rnd(-0.3, 0.3)], drag: 0.6 }); }
        }
        const done = (out >= 0 && out > 0.5) || age >= LIFE;
        if (done) {
          unown(group); flames.forEach((s) => s.material.dispose());
          fadeDecal(scorch, 20, scorch.material.opacity);
          fires.delete(id);
          return false;
        }
        return true;
      },
    };
    fires.set(id, fx); groups.push(fx);
    return fx;
  }

  function fizzle(game, p) {
    scene = game.scene;
    emit("fire_01", [p[0], p[1] + 0.3, p[2]], { add: true, color: 0xff8a2a, s0: 0.5, s1: 1.8, grow: 0.15, life: 0.3, fout: 0.2 });
    for (let i = 0; i < N(8); i++) emit(pick(SMOKES), [p[0] + rnd(-0.4, 0.4), p[1] + 0.3, p[2] + rnd(-0.4, 0.4)], { color: 0xdedede, s0: 0.5, s1: 2, grow: 1, life: 1.8, fout: 1, opacity: 0.7, v: [rnd(-0.6, 0.6), rnd(0.8, 1.8), rnd(-0.6, 0.6)], drag: 1 });
  }

  function flashPop(game, p) {
    scene = game.scene;
    const c = [p[0], p[1] + 0.15, p[2]];
    emit("scorch_01", c, { add: true, color: 0xffffff, s0: 0.5, s1: 5, grow: 0.08, life: 0.3, fout: 0.22 });
    emit("circle_05", c, { add: true, color: 0xf4f6ff, s0: 1, s1: 9, grow: 0.12, life: 0.4, fout: 0.3, opacity: 0.9 });
    for (let i = 0; i < N(14); i++) { const a = Math.random() * 6.28, sp = rnd(5, 12); emit("flare_01", c, { add: true, s0: 0.25, s1: 0.1, life: rnd(0.2, 0.45), fout: 0.2, v: [Math.cos(a) * sp, rnd(-2, 6), Math.sin(a) * sp], g: 10, drag: 2 }); }
    for (let i = 0; i < N(4); i++) emit(pick(SMOKES), c, { color: 0xbdbdbd, s0: 0.4, s1: 1.6, grow: 1.2, life: 1.6, fout: 1, opacity: 0.45, v: [rnd(-0.5, 0.5), rnd(0.4, 1), rnd(-0.5, 0.5)], drag: 1 });
    light(c, 0xeef2ff, 40, 22, 0.25);
  }

  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) if (!stepParticle(live[i], dt)) live.splice(i, 1);
    for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].update(dt)) groups.splice(i, 1);
  }
  function clear() {
    for (const o of owned) { if (o.parent) o.parent.remove(o); o.traverse?.((x) => { if (x.material) x.material.dispose(); }); }
    owned.clear(); live.length = 0; smokes.length = 0; groups.length = 0; fires.clear();
  }

  const api = {
    preload, update, clear, fires,
    heBlast: (g, p) => blast(g, p, false),
    c4Blast: (g, p) => blast(g, p, true),
    smoke: makeSmoke, fire: makeFire, fizzle, flashPop,
    fireOut: (ids) => { for (const id of ids) fires.get(id)?.extinguish(); },
    get counts() { return { particles: live.length, groups: groups.length, smokes: smokes.length, fires: fires.size }; },
  };
  window.VXP = api;
  return api;
})();
