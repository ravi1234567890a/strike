/* VoxStrike Defuse: grenades, host side.  Projectile physics, fuse timers,
 * flash blinding, HE damage, smoke volumes, fire areas, decoys.
 * Timings and damage numbers are close to CS but NOT verified against the real
 * game (see README "known approximations").
 */
const VXG = (() => {
  const { GRENADES } = VXD;
  const P = PI.prototype;
  const G = 9.81 * 2.07;              // 800 u/s^2 in metres
  const ELASTIC = 0.45, FRICTION = 0.82;
  const SPEED = { full: 18.5, mid: 9.5, lob: 4.2 };   // m/s: left click, both buttons, right click
  const SMOKE = { r: 3.6, life: 18 };
  const FIRE = { r: 3.0, life: 7, dps: 35 };
  const FUSE = { flash: 1.6, he: 1.6, decoy: 1.6, smokeMax: 3.0, fireMax: 2.0 };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);

  /* One fixed physics step.  Shared by host and client so both agree on the flight. */
  function stepNade(world, n, dt) {
    if (n.rest) return false;
    n.vel[1] -= G * dt;
    const sp = len(n.vel) * dt;
    if (sp <= 1e-6) return false;
    const dir = [n.vel[0] * dt / sp, n.vel[1] * dt / sp, n.vel[2] * dt / sp];
    const hit = world.raycast(n.pos, dir, sp + 0.06, { bullet: false });
    if (!hit) { n.pos = [n.pos[0] + n.vel[0] * dt, n.pos[1] + n.vel[1] * dt, n.pos[2] + n.vel[2] * dt]; return false; }
    const nr = hit.normal;
    const adv = Math.max(0, hit.t - 0.06);
    n.pos = [n.pos[0] + dir[0] * adv, n.pos[1] + dir[1] * adv, n.pos[2] + dir[2] * adv];
    const vn = dot(n.vel, nr);
    const vt = [n.vel[0] - vn * nr[0], n.vel[1] - vn * nr[1], n.vel[2] - vn * nr[2]];
    const bounce = -vn * ELASTIC;
    n.vel = [vt[0] * FRICTION + nr[0] * Math.max(0, bounce), vt[1] * FRICTION + nr[1] * Math.max(0, bounce), vt[2] * FRICTION + nr[2] * Math.max(0, bounce)];
    n.bounces = (n.bounces || 0) + 1;
    if (nr[1] > 0.7 && len(n.vel) < 1.3) { n.rest = true; n.vel = [0, 0, 0]; }
    return nr[1] > 0.7;     // landed on a floor
  }

  P.dmNadeSetup = function () { this.nades = this.nades || []; this.smokes = this.smokes || []; this.fires = this.fires || []; this.nadeId = this.nadeId || 1; };
  P.dmStopNades = function () { this.nades = []; this.smokes = []; this.fires = []; };

  P.dmThrow = function (e, t) {
    const m = this.dm;
    if (!m || !e.alive || m.phase === "freeze" || m.phase === "matchover") return;
    const p = m.players.get(e.id), type = String(t.type);
    if (!p || !GRENADES[type] || !(p.grenades[type] > 0)) return;
    this.dmNadeSetup();
    p.grenades[type]--;
    const cmd = e.lastCmd || { yaw: e.yaw, pitch: e.pitch };
    const power = SPEED[t.k] ? t.k : "full";
    // Throw a little above the crosshair like CS (flatter when looking up or down).
    const pitch = cmd.pitch + (-10 * Math.PI / 180) * (1 - Math.abs(cmd.pitch) / (Math.PI / 2)) * -1;
    const d = El(cmd.yaw, pitch);
    const eye = e.ms.eyePos();
    const clear = this.world.raycast(eye, d, 0.5);
    const start = clear ? [eye[0] + d[0] * Math.max(0, clear.t - 0.1), eye[1] + d[1] * Math.max(0, clear.t - 0.1) - 0.1, eye[2] + d[2] * Math.max(0, clear.t - 0.1)]
                        : [eye[0] + d[0] * 0.4, eye[1] + d[1] * 0.4 - 0.12, eye[2] + d[2] * 0.4];
    const sp = SPEED[power];
    const vel = [d[0] * sp + e.ms.vel[0] * 0.5, d[1] * sp + e.ms.vel[1] * 0.3, d[2] * sp + e.ms.vel[2] * 0.5];
    const n = { id: this.nadeId++, type, owner: e.id, team: e.team, pos: start, vel, rest: false, age: 0, bounces: 0, landed: false };
    this.nades.push(n);
    this.io.broadcast({ t: "nadeNew", id: n.id, type, pos: start, vel, by: e.eid, tick: this.tick });
    this.dmSendMe(e);
  };

  P.dmSmoked = function (a, b) {
    for (const s of this.smokes) {
      if (this.time > s.until || this.time < (s.clearUntil || 0)) continue;
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L2 = dot(ab, ab);
      if (L2 < 1e-6) continue;
      let u = ((s.pos[0] - a[0]) * ab[0] + (s.pos[1] - a[1]) * ab[1] + (s.pos[2] - a[2]) * ab[2]) / L2;
      u = Math.max(0, Math.min(1, u));
      const c = [a[0] + ab[0] * u, a[1] + ab[1] * u, a[2] + ab[2] * u];
      if (Math.hypot(c[0] - s.pos[0], c[1] - s.pos[1], c[2] - s.pos[2]) < s.r * 0.85) return true;
    }
    return false;
  };

  P.dmNadeTick = function (dt) {
    if (!this.nades) return;
    const now = this.time;
    for (const n of this.nades) {
      n.age += dt;
      const landed = stepNade(this.world, n, dt);
      if (landed) n.landed = true;
      let boom = false;
      switch (n.type) {
        case "flash": case "he": case "decoy": boom = n.age >= FUSE[n.type]; break;
        case "smoke": boom = (n.rest && n.age > 0.9) || n.age >= FUSE.smokeMax; break;
        case "molotov": case "incendiary": boom = n.landed || n.age >= FUSE.fireMax; break;
        default: boom = true;
      }
      if (boom) { n.dead = true; this.dmDetonate(n); }
    }
    this.nades = this.nades.filter((n) => !n.dead);
    // fire: damage ticks
    for (const f of this.fires) {
      if (now > f.until) continue;
      if (now < f.nextTick) continue;
      f.nextTick = now + 0.25;
      const owner = this.entities.find((x) => x.id === f.owner);
      for (const e of this.entities) {
        if (!e.alive) continue;
        if (Math.hypot(e.pos[0] - f.pos[0], e.pos[2] - f.pos[2]) > f.r || Math.abs(e.pos[1] - f.pos[1]) > 1.6) continue;
        this.applyDamage(e, "chest", FIRE.dps * 0.25, { armorPenetration: 0 }, owner && owner.team !== e.team ? owner : (owner === e ? e : null), { id: f.type, category: "grenade" }, null, {}, null);
      }
    }
    this.fires = this.fires.filter((f) => now <= f.until);
    this.smokes = this.smokes.filter((s) => now <= s.until);
  };

  const inSmoke = (room, p) => room.smokes.some((s) => room.time <= s.until && Math.hypot(p[0] - s.pos[0], p[2] - s.pos[2]) < s.r && p[1] - s.pos[1] < 3.2 && p[1] - s.pos[1] > -1.5);

  P.dmDetonate = function (n) {
    const owner = this.entities.find((e) => e.id === n.owner);
    const pos = [...n.pos];
    if ((n.type === "molotov" || n.type === "incendiary") && inSmoke(this, pos)) {      // CS: fizzles in smoke
      this.io.broadcast({ t: "nadeBoom", id: n.id, type: n.type, p: pos, fizzle: 1 });
      return;
    }
    if (n.type === "he") {                    // CS2: an HE briefly blows a hole in smoke
      for (const s of this.smokes) if (Math.hypot(pos[0] - s.pos[0], pos[2] - s.pos[2]) < s.r + 1.5) s.clearUntil = this.time + 1.2;
    }
    this.io.broadcast({ t: "nadeBoom", id: n.id, type: n.type, p: pos });
    switch (n.type) {
      case "he": {
        const R = 9;
        for (const e of this.entities) {
          if (!e.alive) continue;
          const c = [e.pos[0], e.pos[1] + 1.0, e.pos[2]], d = Math.hypot(c[0] - pos[0], c[1] - pos[1], c[2] - pos[2]);
          if (d > R) continue;
          const up = [pos[0], pos[1] + 0.2, pos[2]], dir = [(c[0] - up[0]) / d, (c[1] - up[1]) / d, (c[2] - up[2]) / d];
          if (d > 0.5 && this.world.raycast(up, dir, d - 0.2)) continue;      // wall in the way
          const dmg = 98 * Math.pow(Math.max(0, 1 - d / R), 1.25);
          if (dmg < 1) continue;
          this.applyDamage(e, "chest", dmg, { armorPenetration: 0.5 }, owner || null, { id: "he", category: "grenade" }, dir, {}, pos);
        }
        break;
      }
      case "flash": {
        for (const e of this.entities) {
          if (!e.alive) continue;
          const eye = e.ms.eyePos(), to = [pos[0] - eye[0], pos[1] - eye[1], pos[2] - eye[2]], d = len(to);
          if (d > 40) continue;
          const dir = [to[0] / d, to[1] / d, to[2] / d];
          if (d > 0.4 && this.world.raycast(eye, dir, d - 0.2)) continue;
          if (this.dmSmoked(eye, pos)) continue;
          const view = El(e.yaw, e.pitch), facing = Math.max(0, Math.min(1, (dot(view, dir) + 0.25) / 1.25));
          const dur = (0.7 + 4.2 * Math.max(0, 1 - d / 38)) * (0.22 + 0.78 * facing);
          if (dur < 0.3) continue;
          if (e.bot) e.blindUntil = this.time + dur;
          else this.io.send(e, { t: "dmflash", dur, full: Math.min(dur, 0.45 + facing * 1.6) });
        }
        break;
      }
      case "smoke": {
        this.smokes.push({ pos, r: SMOKE.r, until: this.time + SMOKE.life, clearUntil: 0 });
        // CS: a smoke that blooms over a fire puts it out
        const out = this.fires.filter((f) => Math.hypot(f.pos[0] - pos[0], f.pos[2] - pos[2]) < SMOKE.r + f.r * 0.6 && Math.abs(f.pos[1] - pos[1]) < 3);
        if (out.length) {
          this.fires = this.fires.filter((f) => !out.includes(f));
          this.io.broadcast({ t: "fireOut", ids: out.map((f) => f.id), p: pos });
        }
        break;
      }
      case "molotov": case "incendiary":
        this.fires.push({ id: n.id, pos, r: FIRE.r, until: this.time + FIRE.life, nextTick: this.time, owner: n.owner, type: n.type }); break;
      default: break;
    }
  };

  // Blind bots cannot see anyone.
  const ft = P.findTarget;
  P.findTarget = function (e, t) {
    if (e.blindUntil && this.time < e.blindUntil) return null;
    return ft.call(this, e, t);
  };

  return { stepNade, SPEED, SMOKE, FIRE, FUSE };
})();
