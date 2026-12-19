/* VoxStrike: frame-time statistics for the timedemo and the performance overlay (Phase 0).
 * Pure functions with no game dependencies, so they are unit-tested in Node
 * (tools/test/bench-stats.test.mjs).
 *
 * A sample row is one rendered frame:
 *   { t: seconds since start, frame: ms since previous frame, cpu: ms spent in the game's frame(),
 *     render: ms in renderWorld, sim: ms of host simulation since previous frame,
 *     calls: draw calls, tris: triangles, particles: live effect particles, heap: MB (Chrome only) }
 */
const VXSTATS = (() => {
  const COLS = ["t", "frame", "cpu", "render", "sim", "calls", "tris", "particles", "heap"];
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  const max = (a) => a.reduce((m, x) => (x > m ? x : m), 0);
  function pct(sorted, p) {                     // nearest-rank percentile of an ascending array
    if (!sorted.length) return 0;
    const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[i];
  }
  const r1 = (x) => Math.round(x * 10) / 10;

  /* warmup: seconds at the start left out of the numbers (first-use shader compiles); their worst
   * frame is still reported as warmupWorstMs. */
  function summarize(rows, { warmup = 1 } = {}) {
    const use = rows.filter((r) => r.t >= warmup && r.frame > 0);
    const warm = rows.filter((r) => r.t < warmup && r.frame > 0);
    const ft = use.map((r) => r.frame);
    const asc = [...ft].sort((a, b) => a - b);
    const desc = [...asc].reverse();
    const worst1 = desc.slice(0, Math.max(1, Math.ceil(desc.length * 0.01)));
    const seconds = ft.reduce((s, x) => s + x, 0) / 1000;
    const col = (k) => use.map((r) => r[k]).filter((x) => typeof x === "number" && isFinite(x));
    return {
      frames: use.length,
      seconds: r1(seconds),
      avgFps: seconds > 0 ? r1(use.length / seconds) : 0,
      low1Fps: worst1.length && mean(worst1) > 0 ? r1(1000 / mean(worst1)) : 0,    // fps over the slowest 1 % of frames
      worstMs: r1(max(ft)),
      p50Ms: r1(pct(asc, 50)), p95Ms: r1(pct(asc, 95)), p99Ms: r1(pct(asc, 99)),
      framesOver22: ft.filter((x) => x > 22).length,                          // slower than 45 fps
      framesOver40: ft.filter((x) => x > 40).length,                          // the plan's "no frame over 40 ms"
      cpuAvg: r1(mean(col("cpu"))), cpuMax: r1(max(col("cpu"))),
      renderAvg: r1(mean(col("render"))), renderMax: r1(max(col("render"))),
      simAvg: r1(mean(col("sim"))), simMax: r1(max(col("sim"))),
      callsAvg: Math.round(mean(col("calls"))), callsMax: max(col("calls")),
      trisAvg: Math.round(mean(col("tris"))), trisMax: max(col("tris")),
      particlesMax: max(col("particles")),
      heapMaxMB: r1(max(col("heap"))),
      warmupWorstMs: r1(max(warm.map((r) => r.frame))),
    };
  }

  function toCSV(rows) {
    const out = [COLS.join(",")];
    for (const r of rows) out.push(COLS.map((k) => (typeof r[k] === "number" ? (Number.isInteger(r[k]) ? r[k] : r[k].toFixed(2)) : "")).join(","));
    return out.join("\n") + "\n";
  }

  /* Plain text for pasting into a message. info: { build, gpu, screen, preset, ... } */
  function text(s, info = {}) {
    const lines = [
      "VoxStrike timedemo" + (info.build ? ` (${info.build})` : ""),
      `Average ${s.avgFps} fps · 1% low ${s.low1Fps} fps · worst frame ${s.worstMs} ms`,
      `Frames ${s.frames} in ${s.seconds} s · median ${s.p50Ms} ms · 95% ${s.p95Ms} ms · 99% ${s.p99Ms} ms`,
      `Frames slower than 45 fps: ${s.framesOver22} · over 40 ms: ${s.framesOver40}`,
      `Game code ${s.cpuAvg} ms avg (max ${s.cpuMax}) · render ${s.renderAvg} ms · simulation ${s.simAvg} ms (max ${s.simMax})`,
      `Draw calls ${s.callsAvg} avg (max ${s.callsMax}) · triangles ${s.trisAvg} avg (max ${s.trisMax}) · particles max ${s.particlesMax}`,
      `Memory max ${s.heapMaxMB || "n/a"} MB · first-second worst frame ${s.warmupWorstMs} ms`,
    ];
    for (const [k, v] of Object.entries(info)) if (k !== "build" && v != null && v !== "") lines.push(`${k}: ${v}`);
    return lines.join("\n");
  }

  return { summarize, toCSV, text, pct, COLS };
})();
if (typeof window !== "undefined") window.VXSTATS = VXSTATS;
