/* VoxStrike Defuse: models, first-person animation and sound.
 * Everything is built from the supplied C4 / defuse-kit / grenade GLBs plus
 * procedural hands and Web Audio (the sound pack has no bomb sounds).
 * Reached from client.js through VXF.
 */
const VXF = (() => {
  const T = Sb;                                    // three.js namespace used by the bundle
  const PLANT_CODE = [7, 3, 5, 5, 6, 0, 8];        // keys pressed, in order, while planting
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  let game = null, S = null;

  // ---------------------------------------------------------------- audio
  let AC = null, master = null;
  function ac() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination); } catch { return null; }
    }
    if (AC.state === "suspended") AC.resume().catch(() => {});
    return AC;
  }
  function tone(freq, dur = 0.08, vol = 0.2, type = "sine", { slide = 0, delay = 0, to = null } = {}) {
    const c = ac(); if (!c) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(to || master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur = 0.4, vol = 0.3, { lp = 1200, delay = 0, hp = 0 } = {}) {
    const c = ac(); if (!c) return;
    const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f); let last = f;
    if (hp) { const h = c.createBiquadFilter(); h.type = "highpass"; h.frequency.value = hp; f.connect(h); last = h; }
    last.connect(g); g.connect(master);
    s.start(c.currentTime + delay);
  }
  const keyClick = (i = 0) => { tone(1900 + (i % 4) * 90, 0.045, 0.16, "square"); tone(950, 0.03, 0.08, "sine", { delay: 0.004 }); };
  function beep(kind) {
    switch (kind) {
      case "live": tone(880, 0.1, 0.12, "sine"); tone(1320, 0.14, 0.1, "sine", { delay: 0.1 }); break;
      case "deny": tone(220, 0.12, 0.12, "square"); break;
      case "bomb": tone(1180, 0.1, 0.22, "square"); tone(2360, 0.04, 0.05, "sine"); break;
      case "bombfinal": tone(1180, 0.5, 0.22, "square"); break;
      case "armed": tone(1400, 0.07, 0.2, "square"); tone(1400, 0.07, 0.2, "square", { delay: 0.12 }); tone(1900, 0.2, 0.2, "square", { delay: 0.24 }); break;
      case "def": tone(1000, 0.06, 0.14, "square"); break;
      case "defdone": tone(660, 0.1, 0.2, "square"); tone(990, 0.1, 0.2, "square", { delay: 0.1 }); tone(1320, 0.3, 0.2, "square", { delay: 0.2 }); break;
      case "pickup": tone(660, 0.06, 0.12); tone(990, 0.08, 0.12, "sine", { delay: 0.06 }); break;
      default: break;
    }
  }
  function boomSound(big) {
    noise(big ? 2.4 : 1.2, big ? 0.9 : 0.6, { lp: big ? 700 : 1400 });
    tone(big ? 60 : 90, big ? 1.4 : 0.7, big ? 0.7 : 0.5, "sine", { slide: -35 });
    if (big) noise(0.9, 0.35, { lp: 3500, delay: 0.05 });
  }

  // --------------------------------------------------------------- models
  const cache = new Map();
  async function loadGLB(name) {
    const g = await Ke.gltf.loadAsync(En(`/assets/models/${name}.glb`));
    g.scene.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    return g;
  }
  function boundsOf(obj) { const b = new T.Box3().setFromObject(obj); return { b, size: b.getSize(new T.Vector3()), centre: b.getCenter(new T.Vector3()) }; }
  /* Wrap an object so its longest side is `len` metres and its bounding-box centre sits at the origin. */
  function normalised(obj, len, axis = null) {
    const { size, centre } = boundsOf(obj);
    const s = len / (axis ? size[axis] : Math.max(size.x, size.y, size.z));
    const inner = new T.Group(); inner.add(obj); obj.position.sub(centre);
    const outer = new T.Group(); outer.add(inner); inner.scale.setScalar(s);
    outer.userData.k = s; outer.userData.size = size.clone().multiplyScalar(s);
    return outer;
  }
  const loadOnce = (key, fn) => { if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); console.warn("[defuse] model", key, e.message); return null; })); return cache.get(key); };

  // ---------------------------------------------------------------- hands
  // The game's own first-person arms (assets/viewmodels/arms) posed by a real weapon
  // animation set; the weapon meshes are hidden and the C4 / kit ride on its weapon bone.
  // off = metres along camera axes (x right, y up, z back) from the weapon bone, rot = camera-space
  // Euler of the held object; both converted into the bone frame (tunable: window.__vxf.RIG).
  const RIG = {
    pose: "glock-19",
    nadePose: "classic-knife",
    nade: { off: [0, 0, 0], rot: [0, 0, 0], scale: 1.0 },
    c4: { off: [-0.03, 0, 0.05], rot: [0.95, -0.2, 0.03] },
    kit: { off: [-0.05, 0.035, 0.1], rot: [0.6, 0.2, 0.1] },
    root: [-0.06, -0.01, 0.05],
  };
  async function buildRig(pose = RIG.pose) {
    const cfg = Ke.weaponConfig(pose);
    const r = await c0(cfg);
    for (const m of r.gunMeshes) m.visible = false;
    const wb = r.root.getObjectByName("w_weapon");
    const bone = (n) => r.root.getObjectByName(n);
    const idx = ["finger_index_0_R", "finger_index_1_R", "finger_index_2_R"].map(bone);
    const thumb = ["finger_thumb_0_R", "finger_thumb_1_R"].map(bone);
    r.mount.updateMatrixWorld(true);
    // The game's arm skeleton is FLAT: every bone is a direct child of cs_space and the animation poses
    // each one in model space, so IK has to move whole groups (upper arm, forearm, hand + fingers).
    const all = []; r.root.traverse((o) => { if (o.isBone) all.push(o); });
    const group = (re) => all.filter((o) => re.test(o.name));
    const arm = (sd) => ({
      upper: group(new RegExp(`^arm_upper_${sd}(_TWIST1?)?$`)), lower: group(new RegExp(`^arm_lower_${sd}(_TWIST1?)?$`)),
      hand: group(new RegExp(`^(hand_${sd}|finger_.*_${sd})$`)),
      S: bone(`arm_upper_${sd}`), E: bone(`arm_lower_${sd}`), W: bone(`hand_${sd}`), tip: bone(`finger_index_2_${sd}`) || bone(`hand_${sd}`),
    });
    return { r, wb, idx, thumb, handR: bone("hand_R"), handL: bone("hand_L"), cs: r.root.getObjectByName("cs_space"), R: arm("R"), L: arm("L") };
  }
  // keep a child of a (scaled) bone at true metre scale
  function unscaledHolder(parent) {
    const h = new T.Group();
    parent.updateWorldMatrix(true, false);
    const ws = parent.getWorldScale(new T.Vector3());
    h.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
    const inner = new T.Group(); h.add(inner);
    parent.add(h);
    return inner;
  }

  // ---------------------------------------------------------------- arm IK (flat skeleton)
  const _q = new T.Quaternion(), _v1 = new T.Vector3(), _v2 = new T.Vector3(), _v3 = new T.Vector3(), _n = new T.Vector3();
  function rotateGroup(bones, pivot, q) {
    for (const b of bones) { b.position.sub(pivot).applyQuaternion(q).add(pivot); b.quaternion.premultiply(q); }
  }
  /* Two-bone IK in cs_space for one arm: moves the wrist to `wT` (cs_space), bending the elbow in its
   * current plane.  Upper arm, forearm and hand groups are rotated rigidly about shoulder and elbow. */
  function solveArm(a, wT) {
    if (!a.S || !a.E || !a.W) return;
    const S = a.S.position.clone();
    const up = [...a.upper, ...a.lower, ...a.hand], low = [...a.lower, ...a.hand];
    const l1 = a.E.position.distanceTo(S), l2 = a.W.position.distanceTo(a.E.position);
    // 1. swing the whole arm so the wrist points at the target
    _v1.copy(a.W.position).sub(S).normalize(); _v2.copy(wT).sub(S);
    const d = Math.min(Math.max(_v2.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
    _v2.normalize();
    _q.setFromUnitVectors(_v1, _v2); rotateGroup(up, S, _q);
    // 2. place the elbow so that shoulder-elbow-wrist spans distance d
    const E0 = a.E.position.clone();
    _n.copy(E0).sub(S).cross(_v2);
    if (_n.lengthSq() < 1e-8) _n.set(0, 0, 1);
    _n.normalize();
    const alpha = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    _v3.copy(_v2).applyAxisAngle(_n, -alpha);          // keeps the elbow on its current side
    const Estar = S.clone().addScaledVector(_v3, l1);
    _v1.copy(E0).sub(S).normalize(); _v3.copy(Estar).sub(S).normalize();
    _q.setFromUnitVectors(_v1, _v3); rotateGroup(up, S, _q);
    // 3. bend the forearm onto the target
    const target = S.clone().addScaledVector(_v2, d);
    _v1.copy(a.W.position).sub(Estar).normalize(); _v3.copy(target).sub(Estar).normalize();
    _q.setFromUnitVectors(_v1, _v3); rotateGroup(low, Estar, _q);
  }
  /* Put a point of the hand (`eff`: the index fingertip or the wrist) on a WORLD position. */
  function reach(rig, a, eff, worldTarget, weight = 1) {
    if (!rig.cs || !a.W) return;
    rig.r.mount.updateMatrixWorld(true);
    const tl = rig.cs.worldToLocal(worldTarget.clone());
    for (let it = 0; it < 2; it++) {
      const off = a.W.position.clone().sub(eff.position);           // wrist relative to the effector
      const want = tl.clone().add(off);
      if (weight < 1) want.lerp(a.W.position, 1 - weight);
      solveArm(a, want);
    }
  }

  // ---------------------------------------------------------- viewmodels
  const vm = { root: null, c4: null, kit: null, hands: null, built: false, building: false, team: null, show: 0, kitShow: 0, lastIdx: -1, placing: 0, wasPlanting: false, nade: null, nadeShow: 0, pressT: 0 };
  const POSE = {
    c4: { pos: [0.03, -0.07, -0.33], rot: [0.95, -0.2, 0.03], len: 0.16 },
    kit: { pos: [0.04, -0.06, -0.30], rot: [0.35, 0.5, 0.0], len: 0.14 },
  };

  async function buildVm(g) {
    if (vm.building || vm.built) return;
    vm.building = true;
    vm.root = new T.Group(); vm.root.name = "defuse-vm"; vm.root.visible = false;
    g.vmCamera.add(vm.root);
    const [c4, kit, rig] = await Promise.all([loadGLB("c4"), loadGLB("defuse_kit"), buildRig()].map((p) => p.catch((e) => { console.warn("[defuse] vm model", e.message); return null; })));
    if (rig) { vm.root.add(rig.r.mount); rig.r.mount.position.fromArray(RIG.root); vm.rig = rig; }
    const parent = rig && rig.wb ? rig.wb : vm.root;
    if (c4) {
      const holder = new T.Group(), mount = normalised(c4.scene, POSE.c4.len);
      vm.root.add(holder);
      holder.add(mount);
      const mixer = new T.AnimationMixer(c4.scene);
      const act = {};
      for (const clip of c4.animations) { const a = mixer.clipAction(clip); a.setLoop(T.LoopOnce, 1); a.clampWhenFinished = false; act[clip.name] = a; }
      const keyNode = (dgt) => c4.scene.getObjectByName(String(dgt));
      vm.c4 = { holder, mount, mixer, act, scene: c4.scene, size: mount.userData.size, keyNode };
    }
    if (kit) {
      const holder = unscaledHolder(parent), mount = normalised(kit.scene, POSE.kit.len);
      holder.add(mount);
      const bonesA = [], bonesB = [];
      kit.scene.traverse((o) => { if (o.isBone && /^cable_a\d+/.test(o.name)) bonesA.push(o); if (o.isBone && /^cable_b\d+/.test(o.name)) bonesB.push(o); });
      bonesA.sort((a, b) => a.name.localeCompare(b.name)); bonesB.sort((a, b) => a.name.localeCompare(b.name));
      vm.kit = { holder, mount, bonesA, bonesB, rest: [...bonesA, ...bonesB].map((b) => b.quaternion.clone()) };
    }
    vm.built = true; vm.building = false;
  }
  // CS weapon bone axes seen from the view camera: x forward, y left, z up
  const B2C = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0, 0, -1), new T.Vector3(-1, 0, 0), new T.Vector3(0, 1, 0)));
  const C2B = B2C.clone().invert();
  const applyHolder = (h, p) => {
    h.position.fromArray(p.off).applyQuaternion(C2B);
    h.quaternion.copy(C2B).multiply(new T.Quaternion().setFromEuler(new T.Euler(p.rot[0], p.rot[1], p.rot[2])));
  };

  const equipC4 = (on) => { if (on) beep("pickup"); };
  const hideVm = () => { if (vm.root) vm.root.visible = false; };

  let planting = null, defuseInfo = null;
  const plantStart = () => { planting = { t0: performance.now() }; };
  const defuseStart = (need) => { defuseInfo = { need, t0: performance.now() }; beep("def"); };
  const defuseStop = (done) => { defuseInfo = null; if (done) beep("defdone"); };
  const defusing = () => !!(defuseInfo && vm.kitShow > 0.05) || !!(game && S && S.snap && S.snap.defuse && S.snap.defuse.id === (game.session.net && game.session.net.id));

  const tmpQ = new T.Quaternion();
  const nadeVm = () => !!(nades.vmActive && nades.vmActive());
  function frameVm(dt, snap, me) {
    const g = game;
    if (!vm.built) { buildVm(g); return; }
    vm.root.visible = true;
    const t = performance.now() / 1000;
    const myPlant = snap && snap.plant && snap.plant.id === me;
    const myDef = snap && snap.defuse && snap.defuse.id === me;
    const wantC4 = (S.c4Out || myPlant || (vm.placeAt && performance.now() - vm.placeAt < 420)) && g.player.alive && !!vm.c4;
    const wantKit = myDef && g.player.alive;
    vm.show = lerp(vm.show, wantC4 ? 1 : 0, 1 - Math.exp(-dt * 11));
    vm.kitShow = lerp(vm.kitShow, wantKit ? 1 : 0, 1 - Math.exp(-dt * 11));
    const c4v = vm.show > 0.02, kitv = vm.kitShow > 0.02 && !c4v;
    if (vm.c4) vm.c4.holder.visible = c4v;
    if (vm.kit) vm.kit.holder.visible = kitv && !!S.me.kit;
    const showArms = c4v || kitv;
    const rig = vm.rig;
    if (rig) rig.r.mount.visible = showArms;
    if (!showArms) { vm.lastIdx = -1; vm.armsOn = false; return; }
    if (rig && !vm.armsOn) { vm.armsOn = true; rig.r.animator.play(rig.r.animator.has("draw") ? "draw" : "idle", { fade: 0, loop: false }); }
    const k = ease(Math.max(vm.show, vm.kitShow));
    vm.root.position.set(0, -(1 - k) * 0.3, 0);
    if (rig) { rig.r.mount.position.fromArray(RIG.root); rig.r.animator.update(dt); }
    let press = 0;

    if (c4v) {
      // The bomb is held in front of you (camera space); both of the game's arms reach for it with IK:
      // the left hand carries it from below, the right index finger types the code key by key.
      const h = vm.c4.holder, sz = vm.c4.size;
      h.position.fromArray(POSE.c4.pos); h.rotation.set(POSE.c4.rot[0], POSE.c4.rot[1], POSE.c4.rot[2]);
      const plantT = myPlant ? snap.plant.progress + (performance.now() - S.at) / 1000 : null;
      const need = myPlant ? snap.plant.need : 3.2;
      const slot = need / PLANT_CODE.length;
      const idx = plantT == null ? -1 : Math.min(PLANT_CODE.length - 1, Math.floor(plantT / slot));
      const u = plantT == null ? 0 : clamp((plantT - idx * slot) / slot);
      if (idx !== vm.lastIdx) {
        if (idx >= 0) vm.keyFrom = vm.keyAt ? vm.keyAt.clone() : null;
        vm.pressed = false;
        vm.lastIdx = idx;
      }
      // a key goes down when the finger arrives (40 % into its slot), with its click
      if (idx >= 0 && !vm.pressed && u >= 0.4) {
        vm.pressed = true;
        const a = vm.c4.act[String(PLANT_CODE[idx])];
        if (a) { a.reset(); a.timeScale = 0.30 / Math.min(0.3, slot * 0.6); a.play(); }
        keyClick(idx);
      }
      // placing: after the plant the bomb goes down to the floor in front of you
      const placing = vm.placeAt ? clamp((performance.now() - vm.placeAt) / 420) : 0;
      if (placing > 0) {
        const e = placing * placing * (3 - 2 * placing);
        h.position.y -= 0.26 * e; h.position.z -= 0.12 * e; h.rotation.x += 0.5 * e;
      }
      press = idx >= 0 ? Math.sin(clamp((u - 0.25) / 0.4) * Math.PI) : 0;
      vm.root.position.y -= press * 0.004;
      vm.root.rotation.x = -press * 0.012;
      vm.c4.mixer.update(dt);
      if (rig && rig.cs) {
        vm.root.updateMatrixWorld(true);
        const camPos = game.vmCamera.getWorldPosition(new T.Vector3());
        const up = new T.Vector3(0, 1, 0).applyQuaternion(vm.c4.mount.getWorldQuaternion(new T.Quaternion()));
        // left hand: under the left half of the bomb
        const holdL = vm.c4.mount.localToWorld(new T.Vector3(-sz.x * 0.28, -sz.y * 0.62, sz.z * 0.18));
        reach(rig, rig.L, rig.L.W, holdL);
        // right hand: resting on the right edge, or a fingertip on the current key
        let target;
        if (idx >= 0 && vm.c4.keyNode(PLANT_CODE[idx])) {
          const key = vm.c4.keyNode(PLANT_CODE[idx]).getWorldPosition(new T.Vector3());
          const toCam = camPos.clone().sub(key).normalize();
          const nrm = up.clone().lerp(toCam, 0.35).normalize();
          const hover = key.clone().addScaledVector(nrm, 0.022);
          const down = key.clone().addScaledVector(nrm, 0.002);
          const from = vm.keyFrom || hover;
          const tr = clamp(u / 0.35), arc = Math.sin(tr * Math.PI) * 0.012;
          if (u < 0.35) target = from.clone().lerp(hover, tr * tr * (3 - 2 * tr)).addScaledVector(nrm, arc);
          else target = hover.clone().lerp(down, press);
          vm.keyAt = hover;
          reach(rig, rig.R, rig.R.tip, target);
        } else {
          target = vm.c4.mount.localToWorld(new T.Vector3(sz.x * 0.42, -sz.y * 0.3, sz.z * 0.05));
          reach(rig, rig.R, rig.R.W, target);
          vm.keyAt = null; vm.keyFrom = null;
        }
      }
    } else vm.root.rotation.x = 0;
    if (kitv) {
      const prog = myDef ? clamp((snap.defuse.progress + (performance.now() - S.at) / 1000) / snap.defuse.need) : 0;
      const jitter = myDef ? Math.sin(t * 17) * 0.003 + Math.sin(t * 29) * 0.0015 : 0;
      const snip = prog > 0.94 ? Math.sin((prog - 0.94) / 0.06 * Math.PI * 3) * 0.012 : 0;
      vm.root.position.x = jitter; vm.root.position.y += snip;
      if (vm.kit && S.me.kit) {
        applyHolder(vm.kit.holder, RIG.kit);
        const bones = [...vm.kit.bonesA, ...vm.kit.bonesB];
        bones.forEach((b, i) => {
          const seg = i % 10, lim = seg / 10;
          b.quaternion.copy(vm.kit.rest[i]);
          tmpQ.setFromEuler(new T.Euler(0.14 + Math.sin(t * 2.4 + seg * 0.55 + i * 0.1) * 0.05, 0, Math.sin(t * 3 + seg * 0.6) * 0.05 * (0.4 + lim)));
          b.quaternion.multiply(tmpQ);
        });
      } else {
        vm.root.position.x += Math.sin(t * 7) * 0.006;       // no kit: working the wires by hand
      }
    }
  }

  // ------------------------------------------------------------ world bomb
  const world = { bomb: null, loading: null, led: null, nextBeep: 0, state: "none", pos: null, timeScaleBase: 1, seeded: 0 };
  async function ensureWorldBomb() {
    if (world.bomb || world.loading) return world.loading;
    world.loading = (async () => {
      const g = await loadGLB("c4");
      const mount = normalised(g.scene, 0.3);
      const root = new T.Group(); root.add(mount); root.visible = false;
      game.scene.add(root);
      const mixer = new T.AnimationMixer(g.scene);
      const blink = g.animations.find((a) => a.name === "blink");
      const act = blink ? mixer.clipAction(blink) : null;
      if (act) { act.setLoop(T.LoopRepeat, Infinity); act.play(); }
      const glow = new T.Sprite(new T.SpriteMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
      glow.scale.setScalar(0.45); root.add(glow);
      world.bomb = { root, mixer, act, glow, size: mount.userData.size, scene: g.scene, mount };
    })().catch((e) => console.warn("[defuse] world bomb", e.message));
    return world.loading;
  }
  function placeWorldBomb(pos, planted) {
    ensureWorldBomb().then(() => {
      const b = world.bomb; if (!b) return;
      b.root.visible = true;
      b.root.position.set(pos[0], pos[1] + b.size.y * 0.5 + 0.01, pos[2]);
      b.root.rotation.set(0, ((pos[0] * 7.3 + pos[2] * 3.1) % 6.28), 0);
      world.planted = planted;
      if (b.act) b.act.paused = !planted;
    });
  }
  const planted = (pos, mine) => { world.state = "planted"; world.pos = pos; placeWorldBomb(pos, true); beep("armed"); world.nextBeep = performance.now() + 900; if (mine) { planting = null; vm.placeAt = performance.now(); } };
  const dropped = (pos) => { world.state = "dropped"; world.pos = pos; placeWorldBomb(pos, false); };
  const pickedUp = () => { world.state = "carried"; if (world.bomb) world.bomb.root.visible = false; };

  function frameWorldBomb(dt, snap) {
    const b = world.bomb;
    if (b) {
      if (snap && snap.bomb.state === "planted" && snap.bomb.pos) {
        if (!b.root.visible) placeWorldBomb(snap.bomb.pos, true);
        const left = Math.max(0, snap.t - (performance.now() - S.at) / 1000);
        const interval = left >= 10 ? 0.45 + 0.55 * (left - 10) / 30 : 0.10 + 0.35 * (left / 10);
        b.mixer.timeScale = clamp(1 / interval, 1, 9);
        b.mixer.update(dt);
        const now = performance.now();
        if (now >= world.nextBeep) {
          world.nextBeep = now + interval * 1000;
          const d = Math.hypot(game.camera.position.x - snap.bomb.pos[0], game.camera.position.z - snap.bomb.pos[2]);
          const vol = clamp(1.2 - d / 55, 0.08, 1);
          const c = ac();
          if (c && master) { const sv = master.gain.value; master.gain.value = 0.55 * vol; beep(left < 1.2 ? "bombfinal" : "bomb"); setTimeout(() => (master.gain.value = sv), 150); }
          b.glow.material.opacity = 1;
        }
        b.glow.material.opacity = Math.max(0, b.glow.material.opacity - dt * 6);
        const led = b.mount.userData.led;
        b.glow.position.set(led ? led.x : 0.0, b.size.y * 0.55, led ? led.z : -b.size.z * 0.25);
      } else if (snap && snap.bomb.state === "dropped" && snap.bomb.pos) {
        if (!b.root.visible) placeWorldBomb(snap.bomb.pos, false);
        b.glow.material.opacity = 0;
      } else if (b.root.visible && snap && ["carried", "none", "defused"].includes(snap.bomb.state)) {
        if (snap.bomb.state !== "defused") b.root.visible = false;
        b.glow.material.opacity = 0;
      }
    }
  }

  // ----------------------------------------------------------- misc hooks
  function roundEnd(reason) {
    defuseInfo = null; planting = null;
    if (reason === "bomb") {
      boomSound(true);
      const bp = (S && S.snap && S.snap.bomb && S.snap.bomb.pos) || world.pos;
      if (game && bp) VXP.c4Blast(game, bp);
      if (world.bomb) world.bomb.root.visible = false;
      world.state = "exploded";
    }
    if (reason === "defuse") beep("defdone");
  }
  function reset() {
    planting = null; defuseInfo = null; vm.lastIdx = -1; vm.show = vm.kitShow = 0;
    if (world.bomb) world.bomb.root.visible = false;
    world.state = "none";
    nades.reset?.();
  }
  function sync(st) { S = st; }
  const nades = {};
  const flashed = (m) => nades.flashed?.(m);
  const cycleNade = (st) => nades.cycle?.(st);
  const hideNade = () => nades.hide?.();

  function frame(dt, st, g) {
    game = g; S = st;
    const snap = st.snap;
    const me = g.session.net && g.session.net.id;
    frameVm(dt, snap, me);
    frameWorldBomb(dt, snap);
    nades.frame?.(dt, snap, g);
  }

  const api = {
    frame, reset, sync, beep, plantStart, planted, dropped, pickedUp, defuseStart, defuseStop, defusing, roundEnd,
    equipC4, cycleNade, hideNade, hideVm, flashed, nades, nadeNew: (m) => nades.nadeNew?.(m), nadeBoom: (m) => nades.nadeBoom?.(m),
    _internals: { RIG, vm, world, T, tone, noise, boomSound, loadGLB, normalised, loadOnce, unscaledHolder, buildRig, applyHolder, POSE, nades, ac, get S() { return S; }, get game() { return game; }, keyClick },
  };
  window.__vxf = api._internals;
  return api;
})();
