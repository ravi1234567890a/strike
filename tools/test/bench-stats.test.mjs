// node --test tools/test/*.test.mjs   (unit tests for the timedemo statistics and the nav validator)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const load = (f, name) => new Function('window', fs.readFileSync(path.join(ROOT, 'src', f), 'utf8') + `\nreturn ${name};`)(undefined);
const S = load('bench-stats.js', 'VXSTATS');

const rows = (frames, start = 0) => { let t = start; return frames.map((ms) => { t += ms / 1000; return { t, frame: ms, cpu: 3, render: 2, sim: 1, calls: 100, tris: 1000, particles: 5, heap: 50 }; }); };

test('steady 60 fps', () => {
  const s = S.summarize(rows(Array(600).fill(1000 / 60), 1));
  assert.equal(s.avgFps, 60);
  assert.equal(s.low1Fps, 60);
  assert.equal(s.framesOver22, 0);
  assert.equal(s.callsMax, 100);
});

test('1% low is the fps over the slowest 1% of frames', () => {
  // 990 frames at 10 ms and 10 at 50 ms: slowest 1 % = the ten 50 ms frames -> 20 fps
  const s = S.summarize(rows([...Array(990).fill(10), ...Array(10).fill(50)], 1));
  assert.equal(s.low1Fps, 20);
  assert.equal(s.worstMs, 50);
  assert.equal(s.framesOver40, 10);
  assert.ok(Math.abs(s.avgFps - 1000 / 10.4) < 0.1);
});

test('warm-up frames are left out but reported', () => {
  const r = [...rows([200, 16, 16]), ...rows(Array(120).fill(16), 1.3)];
  const s = S.summarize(r, { warmup: 1 });
  assert.equal(s.warmupWorstMs, 200);
  assert.equal(s.worstMs, 16);
});

test('CSV has a header and one line per frame', () => {
  const csv = S.toCSV(rows([16, 17]));
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], S.COLS.join(','));
  assert.equal(lines.length, 3);
});

test('text report names the key numbers', () => {
  const t = S.text(S.summarize(rows(Array(300).fill(20), 1)), { build: 'abc1234', GPU: 'Test GPU' });
  assert.match(t, /Average 50 fps/);
  assert.match(t, /GPU: Test GPU/);
});
