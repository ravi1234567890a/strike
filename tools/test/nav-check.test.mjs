// node --test tools/test/*.test.mjs   Nav validator: logic on a toy world, then the real Mirage map.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { $g, e0, yt, lI } from '../navcheck/phys.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'src', 'nav-check.js'), 'utf8');
const NAV = (step) => new Function('e0', 'yt', 'window', src + '\nreturn VXNAV;')(step, yt, undefined);

// Toy movement: flat floor at y=0, a wall at x=5 (blocks anything crossing it).
function toyStep(world, pos, vel, dt) {
  const nx = pos[0] + vel[0] * dt;
  if ((pos[0] < 5) === (nx < 5)) pos[0] = nx; else vel[0] = 0;
  pos[2] += vel[2] * dt;
  pos[1] = Math.max(0, pos[1] + vel[1] * dt);
  const onGround = pos[1] <= 0;
  if (onGround) vel[1] = 0;
  return { onGround };
}
const graph = (pts, links) => ({ nodes: pts.map((p, i) => ({ i, p, edges: [] })), add(a, b) { const d = Math.hypot(pts[a][0] - pts[b][0], pts[a][2] - pts[b][2]); this.nodes[a].edges.push({ to: b, cost: d }); this.nodes[b].edges.push({ to: a, cost: d }); } });

test('open edges pass, walled edges fail both ways', () => {
  const g = graph([[0, 0, 0], [4, 0, 0], [8, 0, 0]]);
  g.add(0, 1); g.add(1, 2);
  const rep = NAV(toyStep).validate({}, g, { e0: toyStep, yt });
  assert.equal(rep.edges, 4);
  assert.equal(rep.failed, 2);
  assert.ok(rep.fails.every((f) => f.why === 'blocked' && f.bothWays));
  assert.equal(rep.bothWays, 1);
});

test('real Mirage map: the graph connects spawns and sites, and the known mid climb shows up', () => {
  const MAP = path.join(ROOT, 'voxstrike-lan', 'assets', 'maps', 'mirage');
  const b = fs.readFileSync(path.join(MAP, 'collision.bin'));
  const world = new $g(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const meta = JSON.parse(fs.readFileSync(path.join(MAP, 'map.json'), 'utf8'));
  const nd = JSON.parse(fs.readFileSync(path.join(MAP, 'nav.json'), 'utf8'));
  const warn = console.warn; console.warn = () => {};
  const nav = new lI(nd.nodes, world, 16, nd.links);
  console.warn = warn;
  const rep = NAV(e0).validate(world, nav, { e0, yt }, { spots: { T: meta.spawns.T[0].pos, CT: meta.spawns.CT[0].pos, A: [14, 7.75, 26.5], B: [-27, 7.75, -34] } });
  assert.ok(rep.passed / rep.edges > 0.9, `only ${rep.passed}/${rep.edges} edges passed: movement code not working?`);
  for (const k of ['CT', 'A', 'B']) assert.equal(rep.reachable.T[k], true, `T spawn cannot reach ${k}`);
  // the plan's known rough edge: a 2.5 m climb near mid that bots get stuck on
  assert.ok(rep.fails.some((f) => f.rise > 2 && f.why === 'blocked'), 'expected at least one tall climb to fail');
});
