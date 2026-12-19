/* VoxStrike Defuse: bot objectives.  Wraps the existing bot brain (II) so bots
 * plant, escort, retake and defuse instead of wandering.  Fighting is left to
 * the original brain: when a bot has a target it stops and shoots like before.
 */
const VXB = (() => {
  const { siteAt, MIRAGE_SITES } = VXD;
  const B = II.prototype;
  const origUpdate = B.update, origPick = B.pickGoal;

  const centre = (box) => [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  // Nodes of the nav graph that sit inside a bombsite, cached per room.
  function siteNodes(m, name) {
    m._siteNodes = m._siteNodes || {};
    if (!m._siteNodes[name]) {
      const nodes = m.nav.nodes.filter((n) => siteAt(n.p, m.dm.sites) === name);
      m._siteNodes[name] = nodes.length ? nodes : [m.nav.nearest(centre(m.dm.sites[name]), false)];
    }
    return m._siteNodes[name];
  }
  function nodeNear(m, anchor, radius) {
    const near = m.nav.nodes.filter((n) => d2(n.p, anchor) <= radius && Math.abs(n.p[1] - anchor[1]) < 3);
    return (near.length ? near : [m.nav.nearest(anchor, false)])[Math.random() * (near.length || 1) | 0];
  }

  // Where should this bot be heading right now?
  function goalFor(brain) {
    const tg = VXT.goal(brain);
    if (tg) return tg;
    const m = brain.m, dm = m.dm, b = brain.bot;
    const site = brain.dmSite || Object.keys(dm.sites)[0];
    if (dm.bomb.state === "dropped" && b.team === "T") return { p: dm.bomb.pos, hold: false };
    if (dm.phase === "planted") {
      if (b.team === "CT") return { p: dm.bomb.pos, hold: false };
      return { p: nodeNear(m, dm.bomb.pos, 14).p, hold: true };
    }
    const carrying = dm.bomb.state === "carried" && dm.bomb.carrier === b.id;
    if (b.team === "T") {
      const ns = siteNodes(m, site);
      return { p: ns[Math.random() * ns.length | 0].p, hold: carrying };
    }
    return { p: nodeNear(m, centre(dm.sites[site]), 12).p, hold: true };
  }

  B.pickGoal = function () {
    const m = this.m;
    if (!m.dm) return origPick.call(this);
    const nav = m.nav, here = nav.nearest(this.bot.pos);
    const g = goalFor(this);
    const to = nav.nearest(g.p);
    this.path = here.i === to.i ? [to.p] : (nav.path(here.i, to.i) || [to.p]);
    this.pathIdx = 0;
  };

  B.update = function (dt, t) {
    const m = this.m, dm = m.dm;
    if (!dm) return origUpdate.call(this, dt, t);
    const b = this.bot, ms = b.ms;
    // One stuck episode (closed boards, a ledge, a crowd) should be enough to try another route: the
    // original penalty (cost x8) needs several 0.9 s stalls, which loses a retake. Make it x512.
    if (m.nav && !m.nav._vxNavFix) { try { VXNAVFIX.apply(m.nav); } catch (e) { m.nav._vxNavFix = { err: 1 }; console.error("[bots] navfix", e); } }
    if (m.nav && !m.nav._vxPen) {
      const pen = m.nav.penalize.bind(m.nav);
      m.nav.penalize = (a, c) => { pen(a, c); pen(a, c); pen(a, c); };
      m.nav._vxPen = true;
    }
    const standStill = (fn) => {
      const x = ms.pos[0], z = ms.pos[2];
      fn();
      ms.pos[0] = x; ms.pos[2] = z; ms.vel[0] = 0; ms.vel[2] = 0;
      this.stuck = 0; this.stuckNow = false;    // standing still on purpose is not being stuck (no jumping)
    };

    if (m._vxTickT !== m.tick) { m._vxTickT = m.tick; try { VXT.tick(m); } catch (e) { if (!m._vxErr) { m._vxErr = 1; console.error("[bots] tactics", e); } } }

    if (dm.phase === "freeze" || dm.phase === "matchover") {
      this.wantUse = false;
      this.nextFire = Math.max(this.nextFire, t + 0.3);
      this.reactUntil = Math.max(this.reactUntil, t + 0.3);
      return standStill(() => origUpdate.call(this, dt, t));
    }

    // Re-plan whenever the situation changes (plant, drop, pickup, new round).
    const key = [dm.round, dm.phase, dm.bomb.state, dm.bomb.carrier === b.id].join("|");
    if (key !== this.dmKey) { this.dmKey = key; this.pickGoal(); }

    const carrying = dm.bomb.state === "carried" && dm.bomb.carrier === b.id;
    let use = false;
    if (!this.target && ms.onGround) {
      if (dm.phase === "live" && carrying && siteAt(b.pos, dm.sites)) use = true;
      else if (dm.phase === "planted" && b.team === "CT" && dm.bomb.pos && Math.hypot(...[0, 1, 2].map((i) => b.pos[i] - dm.bomb.pos[i])) <= 1.3) use = true;
    }
    // A defuser that is already mid-defuse stays on it unless shot at.
    this.wantUse = use;
    if (use) { this.vxProg = null; return standStill(() => origUpdate.call(this, dt, t)); }

    // No progress for 1.5 s while walking somewhere (a climb it cannot make, closed boards, a jam):
    // block the edges into the node it cannot reach and plan another route. A second stall at the
    // same spot within 8 s means the route itself is bad: step the bot onto its next node.
    if (!this.target && this.path && this.pathIdx < this.path.length) {
      const pr = this.vxProg;
      if (!pr || d2(b.pos, pr.p) > 1.5) this.vxProg = { p: [...b.pos], t };
      else if (t - pr.t > 1.5) {
        const nav = m.nav, next = this.path[this.pathIdx];
        const nn = nav.nodes.find((n) => n.p === next) || nav.nearest(next);
        for (const n of nav.nodes) {
          if (d2(n.p, b.pos) > 6) continue;
          for (const e of n.edges) if (e.to === nn.i) e.cost *= 1000;
        }
        const last = this.vxStall;
        if (last && t - last.t < 8 && d2(b.pos, last.p) < 4 && ms.onGround) {
          // second stall here: place the bot on the nearest node that is on the way (never through a player)
          const here = nav.nearest(b.pos);
          const ahead = this.path.slice(this.pathIdx, this.pathIdx + 6).map((p) => nav.nodes.find((n) => n.p === p)).filter(Boolean)
            .find((n) => n.i !== here.i && d2(n.p, b.pos) > 0.8 && d2(n.p, b.pos) < 6 && Math.abs(n.p[1] - b.pos[1]) < 3);
          if (ahead) { try { ms.place([ahead.p[0], ahead.p[1] + 0.05, ahead.p[2]], ms.yaw); this.pathIdx = this.path.indexOf(ahead.p) + 1; this.vxNudges = (this.vxNudges || 0) + 1; } catch {} }
          this.vxStall = null;
        } else this.vxStall = { p: [...b.pos], t };
        this.pickGoal();
        this.vxProg = { p: [...b.pos], t };
      }
    } else this.vxProg = null;

    // Team tactics: hold an angle at the assigned spot, wait for a flash, or walk quietly.
    const h = VXT.hold(this);
    if (h && !this.target) {
      const face = () => {
        if (!h.watch) return;
        const dx = h.watch[0] - b.pos[0], dz = h.watch[2] - b.pos[2], dist = Math.hypot(dx, dz);
        if (dist < 0.5) return;
        const pitch = Math.atan2(h.watch[1] + 1.2 - (b.pos[1] + 1.6), dist);
        this.turnToward(Math.atan2(-dx, -dz), Math.max(-0.5, Math.min(0.5, pitch)), 260, dt);
      };
      if (h.wait || h.near) { this.vxProg = null; const r = standStill(() => origUpdate.call(this, dt, t)); face(); return r; }
      if (h.walk && b.cfg) {
        const c = b.cfg;
        b.cfg = { ...c, stats: { ...c.stats, speed: (c.stats.speed ?? 6) * 0.55 } };     // walking: quieter, slower
        try { return origUpdate.call(this, dt, t); } finally { b.cfg = c; }
      }
    }
    return origUpdate.call(this, dt, t);
  };

  return { goalFor };
})();
