# VoxStrike

A Counter-Strike style browser FPS on Mirage: one HTML file plus an `assets` folder, runs in Chrome (Chromebook included), no install, no server.

**To play:** open `voxstrike-lan/voxstrike-lan.html` in Chrome, press CHOOSE FOLDER and pick the `voxstrike-lan` folder, then PLAY → PLAY VS BOTS. Full player instructions are in [`voxstrike-lan/README.txt`](voxstrike-lan/README.txt).

## Layout

| Path | What it is |
| --- | --- |
| `voxstrike-lan/` | The playable game (build output HTML + assets). Zip this folder to share it. |
| `base/voxstrike-lan.html` | The game before the Defuse add-on (original game + LAN room codes). The build starts from this. |
| `src/rules/defuse-rules.mjs` | Defuse rules engine (timers, economy, rounds, halves). `cd src/rules && node --test` |
| `src/host.js` | Host side: rounds, buying, planting / defusing, damage, bomb, respawn rules. |
| `src/bots.js` | Bot objectives: carry / plant / hold / retake / defuse. |
| `src/client-fx.js` | C4 and defuse-kit viewmodels on the game's own arms, world bomb, sounds. |
| `src/grenades-host.js`, `src/grenades-client.js` | Grenade physics, effects, damage, throw animation. |
| `src/client.js` | HUD, input locks while planting / defusing, buy menu, room mode picker. |
| `src/menu.js` | Main menu: offline single player, mode picker, team size. |
| `src/gfx.js` | Graphics options: FXAA / MSAA, anisotropic filtering, sharpening, bloom, color grading. |
| `src/fx-particles.js` | HE / C4 explosions, smoke volumes, molotov fire (Kenney Particle Pack, CC0). |
| `src/perf.js` | Settings > DEBUG: performance overlay, timedemo and debug-report buttons, frame timing hooks. |
| `src/timedemo.js` | Timedemo benchmark: fixed-seed 5v5 round, camera T spawn > mid > A, smoke + molotov + C4. |
| `src/bench-stats.js` | Frame-time statistics (average fps, 1 % low, worst frame, CSV). |
| `src/nav-check.js` | Nav validator: walks a test bot along every nav edge with the game's own movement code. |
| `docs/FIDELITY.md` | CS fidelity table: every Defuse rule and number against CS2, with sources and status. |
| `docs/nav-report.md` | Nav fix list from the validator (`node tools/navcheck/run.mjs`). |
| `tools/build_defuse.py` | Builds `voxstrike-lan/voxstrike-lan.html` from `base/` + `src/`: `python3 -I tools/build_defuse.py` |
| `tools/check_syntax.py` | `node --check` on the built module. |
| `tools/test/` | Headless Chromium scenario tests (Playwright): plant, defuse, buy, grenades, bots, full match, `t_perf.py` (Phase 0 tools). Node unit tests: `node --test tools/test/*.test.mjs`. |
| `tools/navcheck/` | Headless nav check in Node (no browser): `run.mjs`, plus `phys.mjs`, the base game's collision/movement/nav code extracted by `extract.mjs`. |

The add-on code is appended to the game's module and patches the (minified) game classes by prototype; the original game code is not edited.

## Phase 0 tools (measure first)

- **Timedemo:** main menu > Settings > DEBUG > Timedemo > RUN. About a minute, hands off; results show average fps, 1 % low fps (fps over the slowest 1 % of frames), worst frame, game-code / render / simulation time, draw calls, triangles, particles and memory, plus COPY RESULTS and DOWNLOAD CSV. The last result is kept and goes into the debug report. Random numbers are seeded and nobody takes damage during the run, so runs are comparable.
- **Performance overlay:** Settings > DEBUG > Performance overlay (no function key needed).
- **Debug report:** Settings > DEBUG > Debug report > COPY.
- **Nav check:** `node tools/navcheck/run.mjs` (about 5 s, no browser) writes `docs/nav-report.md`; in a running match `VXNAV.run()` in the console does the same on the live map.
- **Fidelity table:** `docs/FIDELITY.md`.
