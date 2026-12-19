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
| `tools/build_defuse.py` | Builds `voxstrike-lan/voxstrike-lan.html` from `base/` + `src/`: `python3 -I tools/build_defuse.py` |
| `tools/check_syntax.py` | `node --check` on the built module. |
| `tools/test/` | Headless Chromium scenario tests (Playwright): plant, defuse, buy, grenades, bots, full match. |

The add-on code is appended to the game's module and patches the (minified) game classes by prototype; the original game code is not edited.
