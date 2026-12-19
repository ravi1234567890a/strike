# VoxStrike

A Counter-Strike style browser FPS on Mirage: one HTML file plus an `assets` folder, runs in Chrome (Chromebook included), no install, no server.

**To play:** open `voxstrike-lan/voxstrike-lan.html` in Chrome, press CHOOSE FOLDER and pick the `voxstrike-lan` folder, then PLAY → PLAY VS BOTS. Full player instructions are in [`voxstrike-lan/README.txt`](voxstrike-lan/README.txt).

## Layout

| Path | What it is |
| --- | --- |
| `voxstrike-lan/` | The playable game (build output HTML + assets). Zip this folder to share it. |
| `base/voxstrike-lan.html` | The game before the Defuse add-on (original game + LAN room codes). The build starts from this. |
| `src/rules/defuse-rules.mjs` | Defuse rules engine (timers, economy, rounds, halves). `node --test src/rules/defuse-rules.test.mjs` |
| `src/host.js` | Host side: rounds, buying, planting / defusing, damage, bomb, respawn rules. |
| `src/bots.js` | Bot objectives: carry / plant / hold / retake / defuse. |
| `src/client-fx.js` | C4 and defuse-kit viewmodels on the game's own arms, world bomb, sounds. |
| `src/grenades-host.js`, `src/grenades-client.js` | Grenade physics, effects, damage, throw animation. |
| `src/client.js` | HUD, input locks while planting / defusing, buy menu, room mode picker. |
| `src/menu.js` | Main menu: offline single player, mode picker, team size. |
| `src/gfx.js` | Graphics: Low/Medium/High/Ultra presets, FXAA / MSAA, anisotropic filtering, post pipeline (SSAO, bloom, grade, sharpen), dynamic sun shadows, bicubic lightmaps, adaptive resolution, performance overlay. |
| `src/bot-tactics.js` | Team plans, bot roles, team buys, grenade use. |
| `src/physics-fix.js` | Fixed-step movement safety net (the clipping fix). |
| `src/cs-data.js` | Counter-Strike 2 price/number patches. |
| `src/lobby.js` | HOST GAME / FIND GAMES server browser (PeerJS slots keyed by a hash of the public IP) with latency. |
| `src/spectate.js` | Death cam, teammate spectating, chase camera. |
| `src/skins-data.js`, `src/skins.js` | 722 skins (names/rarities/float ranges from ByMykel/CSGO-API), wear picker, network sync. |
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

## Tests

`node --test src/rules/defuse-rules.test.mjs` (rules engine, 29 tests) and the headless-Chromium scenarios in `tools/test/` (`t_plant`, `t_defuse`, `t_buy`, `t_nades`, `t_modes`, `t_fx`, `t_retake`, `t_match`, `t_tactics`, `t_physics`, `t_lobby`, `t_skins`, `t_spec`, `t_kneel`, `t_gfx`, `t_adapt`). They run on a software renderer, so frame times from `t_gfx` are only useful for comparing presets with each other, not as real hardware numbers.

See [CHANGELOG.md](CHANGELOG.md) and [CREDITS.md](CREDITS.md). This repository is private and for personal use: the game art appears to come from Counter-Strike and other games and must not be published.

## Phase 0 tools (measure first)

- **Timedemo:** main menu > Settings > DEBUG > Timedemo > RUN. About a minute, hands off; results show average fps, 1 % low fps (fps over the slowest 1 % of frames), worst frame, game-code / render / simulation time, draw calls, triangles, particles and memory, plus COPY RESULTS and DOWNLOAD CSV. The last result is kept and goes into the debug report. Random numbers are seeded and nobody takes damage during the run, so runs are comparable.
- **Performance overlay:** Settings > DEBUG > Performance overlay (no function key needed).
- **Debug report:** Settings > DEBUG > Debug report > COPY.
- **Nav check:** `node tools/navcheck/run.mjs` (about 5 s, no browser) writes `docs/nav-report.md`; in a running match `VXNAV.run()` in the console does the same on the live map.
- **Fidelity table:** `docs/FIDELITY.md`.
