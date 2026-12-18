# Game SFX pack — build 2026-11-12

Every in-game sound effect, extracted from the decrypted Nov-12 build's asset manifest
(SHA-256 verified `865dfbaa…56bcbf`). 234 MP3s, ~10 MB, 0 downloads failed.
Folder layout mirrors the game's own logical asset paths exactly.

**No music.** The only music assets in the build were the four 64-second lobby music loops
(`interface/sounds/lobbyAmbience/1–4.mp3`) and the 2-minute `interface/sounds/nuclearWinter.mp3`
menu track — all excluded.

## Contents

| Folder | What's in it |
|---|---|
| `game/weapons/<Gun>/audio/` | Per-gun sounds: shoot variants, draw/equip, cocking/bolt, mag-in/mag-out, reload, explosion/flyby/wallhit (M32/Crossbow), attack sounds (melee weapons) |
| `game/weapons/share/audio/` | Shared combat sounds: bullet flybys ×5, shell drops, headshot/hit/kill stings, knife punches, out-of-ammo, death, weapon pickup, wound/hurt ×7, scoping, weapon impact |
| `game/audio/footstep/` | Walking/running footsteps ×4 per surface: asphalt, brick, cardboard, concrete, iron, sand, snow, tile, wood (+ generic Floor), plus the footstep source bed |
| `game/audio/` | `death.mp3`, `slide.mp3`, `ladder.mp3`, graffiti sprays |
| `game/scenes/<Map>/ambience.mp3` | In-match map ambience loops (8 maps) |
| `interface/maps/HANGAR/security-alarm.mp3` | Map alarm |
| `interface/sounds/` | Match + UI SFX: heartbeat (low HP), end-game sting, timer bells, entry/exit match stings, click/hover/error/notify, case/banner-opening sounds, success/claim-reward |

`manifest.json` maps every file to its logical in-game path (identical to the saved path).
All 234 files verified: MP3 magic bytes OK, no embedded third-party strings.

## Headshot sound

Headshots you land or take play `cs/headshot_dink.mp3` if that file exists, and a synthesized ping if it doesn't.
No rebuild is needed after adding it; reload the page.
