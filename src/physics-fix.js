/* VoxStrike: movement safety net (clipping through the map).
 *
 * Root cause. The world is a real BSP (Source clip hull 1 standing / hull 3 crouched) plus breakable
 * models (mid boards, B door) that stop being solid once broken. When a step STARTS inside solid -
 * a board restored while someone stands in its doorway, a client whose board state lags the host's,
 * a hole in the map - the original movement runs an "unstuck" search: up to 0.46 m up, then rings up
 * to 0.6 m sideways, then up to 1.5 m up. That search can pick the far side of a thin wall or the top
 * of a ceiling (a fuzz test reproduced 1.83 m vertical pops). Falling out of the map then set y = 2 at
 * the same x/z, which lands inside or under the map.
 *
 * Fix (deterministic, so client prediction and the host keep agreeing):
 *   - every step remembers the last position that was in free space;
 *   - a step that starts inside solid goes back to that position (if it is still free and close),
 *     or crouches if only the standing hull is blocked; only then the original search runs;
 *   - a step that starts free but ends inside solid is undone;
 *   - falling out of the map returns you to the last spot you stood on.
 */
const VXPHYS = (() => {
  const U = nn;                                   // metres per Hammer unit
  const step = n0.prototype.step;
  const stats = { steps: 0, startStuck: 0, backToFree: 0, crouchFree: 0, undoSolid: 0, rescued: 0, enabled: true, seen: [] };

  function solid(w, p, ducked) {
    if (w.hullCollision) return !!w.solidAt(p[0], p[1] + (ducked ? 18 : 36) * U, p[2], !!ducked);
    return !!di(w, p, yt.halfWidth, ducked ? yt.duckHeight : yt.standHeight);
  }

  n0.prototype.step = function (world, buttons, yaw, pitch, maxSpeed, dt) {
    if (!stats.enabled) return step.call(this, world, buttons, yaw, pitch, maxSpeed, dt);
    stats.steps++;
    // 1. starting inside solid: prefer the last free spot over the blind unstuck search
    if (solid(world, this.pos, this.ducked)) {
      stats.startStuck++;
      const f = this.vxFree;
      if (f && Math.hypot(f[0] - this.pos[0], f[1] - this.pos[1], f[2] - this.pos[2]) < 2.5 && !solid(world, f, this.vxFreeDuck)) {
        this.pos = [f[0], f[1], f[2]]; this.ducked = !!this.vxFreeDuck; this.duckAmount = this.ducked ? 1 : 0;
        this.vel[0] = 0; this.vel[2] = 0; if (this.vel[1] > 0) this.vel[1] = 0;
        stats.backToFree++;
      } else if (!this.ducked && !solid(world, this.pos, true)) {
        this.ducked = true; stats.crouchFree++;
      }
    }
    const p0 = [this.pos[0], this.pos[1], this.pos[2]];
    const v0 = [this.vel[0], this.vel[1], this.vel[2]];
    const g0 = this.onGround, d0 = this.ducked, dk0 = this.duckAmount, tk0 = this.tucked;
    const freeStart = !solid(world, p0, d0);
    const out = step.call(this, world, buttons, yaw, pitch, maxSpeed, dt);
    // 2. a step from free space must not end inside solid
    if (freeStart && solid(world, this.pos, this.ducked)) {
      if (stats.seen.length < 100) stats.seen.push([p0.map((x) => +x.toFixed(2)), this.pos.map((x) => +x.toFixed(2)), d0, this.ducked, buttons]);
      this.pos = p0; this.vel = [0, Math.min(0, v0[1]), 0];
      this.onGround = g0; this.ducked = d0; this.duckAmount = dk0; this.tucked = tk0;
      stats.undoSolid++;
    }
    const free = !solid(world, this.pos, this.ducked);
    if (free) {
      this.vxFree = this.vxFree || [0, 0, 0];
      this.vxFree[0] = this.pos[0]; this.vxFree[1] = this.pos[1]; this.vxFree[2] = this.pos[2];
      this.vxFreeDuck = this.ducked;
      if (this.onGround) { this.vxSafe = [this.pos[0], this.pos[1], this.pos[2]]; this.vxSafeDuck = this.ducked; }
    }
    // 3. fell out of the map (the original fallback set y = 2 at the same x/z): back to safety
    const b = world.bounds || (window.__voxstrike && window.__voxstrike.mapDef && window.__voxstrike.mapDef.bounds);
    const floor = (b && b.min ? b.min[1] : -20) - 4;
    if ((this.pos[1] < floor || (this.pos[1] === 2 && p0[1] < -19)) && this.vxSafe) {
      this.pos = [...this.vxSafe]; this.vel = [0, 0, 0]; this.onGround = true; this.ducked = !!this.vxSafeDuck;
      stats.rescued++;
    }
    return out;
  };
  // a teleport (spawn, round start, test) must not inherit the previous life's "last free" spot
  const place = n0.prototype.place;
  n0.prototype.place = function (...a) { const r = place.apply(this, a); this.vxFree = null; this.vxSafe = null; return r; };

  // Breakable boards/doors: clients used to re-run each bullet ray on their own map to decide what
  // broke, which can disagree with the host -> a board solid on one side and open on the other -> the
  // player is predicted into it and snapped through.  The host now sends the exact broken set whenever it
  // changes, and clients apply it as-is.
  const roomStep = PI.prototype.step;
  PI.prototype.step = function (...a) {
    const r = roomStep.apply(this, a);
    const w = this.world;
    if (w && w.models) {
      let sig = "";
      for (const m of w.models) sig += m.broken ? "1" : "0";
      if (sig !== this._vxBrk) {
        const first = this._vxBrk === undefined;
        this._vxBrk = sig;
        if (!first) this.io.broadcast({ t: "brk", b: w.models.map((m, i) => (m.broken ? i : -1)).filter((i) => i >= 0) });
      }
    }
    return r;
  };
  const listen = nI.prototype.listen;
  nI.prototype.listen = function (h) {
    h.brk = (m) => {
      const g = window.__voxstrike, w = g && g.map && g.map.world;
      if (!w || !w.models || !Array.isArray(m.b)) return;
      const set = new Set(m.b);
      w.models.forEach((mod, i) => { const want = set.has(i); if (mod.breakable >= 0 && mod.broken !== want) w._setBroken(mod, want); });
    };
    return listen.call(this, h);
  };

  window.__vxPhys = { stats, solid, n0, dn, yt, U };
  return { stats, solid };
})();
