# Changelog

## Final release
- **Bots (stuck, throwing):** the 108 nav edges and 4 floating nodes the nav validator found are removed from the bot graph at match start; bots react to a stall after 1.5 s and, on a second stall at the same spot, step onto the next node. Stalled-bot samples in a 8-round bots-only run dropped from 347 to 12. Bots now check the predicted landing spot before throwing, walk until it is in range, try bounce shots, and keep the grenade if it never works (before, they threw once from wherever they stood).
- **Equip animation:** the gun plays its draw animation and sound when it comes back after a grenade, the C4 or a throw.
- **Announcer:** drops in recorded clips from `assets/audio/announcer/` (`bomb_planted.mp3`, `bomb_defused.mp3`, `terrorists_win.mp3`, `counter_terrorists_win.mp3`) when present; otherwise the browser voice, now preferring natural/network voices at normal pitch.
- **Phase 0 measurement tools (merged from a parallel branch):** Settings > DEBUG performance overlay, timedemo, debug report, nav check, `docs/FIDELITY.md`. The nav check reports 108 of 4,616 bot nav edges that fail with the game's own movement code (`docs/nav-report.md`); they are not fixed yet.
- **Rules (CS2 competitive numbers):** freeze 15 s, buy 20 s, round 1:55, C4 40 s, plant 3.2 s with the planter kneeling, defuse 10 s / 5 s with kit; MR12 with MR3 overtime and $10,000; loss-bonus ladder that steps down after a win (lost pistol round pays $1,900); $600 plant-but-lose award; $50 CT award per T killed; CS2 kill rewards; FAMAS $1,950, MP7 $1,400.
- **Dropping the bomb:** G with the C4 out; walk over it to pick it up. Radar shows the dropped / carried / planted bomb to Terrorists.
- **Spectating:** death cam, then a living teammate (mouse 1/2 to cycle, Space for first person / chase).
- **Server browser:** HOST GAME -> START SERVER; FIND GAMES lists games on the same network with players, map, mode, status and ping; JOIN with no codes. Code join kept as a backup.
- **Skins:** 722 weapon and knife finishes with names, rarities and wear ranges; wear picker; synced to other players.
- **Graphics:** Low/Medium/High/Ultra presets, bicubic lightmaps, ambient occlusion, dynamic player/prop shadows, bloom, grade, FXAA/MSAA, 16x anisotropic, performance overlay, adaptive resolution. Chromebooks and low-core machines start on Medium.
- **Bots:** team plans, roles, team buys, real grenade use.
- **Clipping:** fixed-step movement with a safety net; fuzz-tested with 480,000 steps and zero pops.
- **Audio:** browser text-to-speech announcer lines (toggle in settings).

## Earlier
- Defuse mode with bombsites, kit and grenades; LAN play; CS-style UI; C4 / kit / grenade models; 5v5; Team DM kept.
