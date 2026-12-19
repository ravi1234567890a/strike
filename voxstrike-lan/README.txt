VoxStrike - runs in Chrome, works on a Chromebook, no install, no server

START
1. Unzip this folder anywhere (Chromebook: Files app, right click the zip, Extract all).
2. Open voxstrike-lan.html in Chrome.
3. Press CHOOSE FOLDER once and pick this same folder (the one that contains "assets"). Chrome remembers it.
4. PLAY -> pick DEFUSE or TEAM DM, your side, team size (Defuse) or bot count (Team DM), difficulty
   -> PLAY VS BOTS. That is single player. It needs no internet.

PLAY WITH FRIENDS (same Wi-Fi, no codes)
   HOST: PLAY -> LAN -> HOST GAME -> START SERVER. Your game now shows up for everyone on your Wi-Fi.
         When the others have joined, press START MATCH.
   JOIN: PLAY -> LAN -> FIND GAMES. Your network's games are listed with players, map, mode, status and ping.
         Press JOIN. (JOIN WITH CODE is still there as a backup: the host's screen shows a 5-letter code.)
   Up to 4 humans; bots fill the rest of both teams.
   How it works: the game needs the internet for a moment so the computers on the same network can find
   each other (a free public relay, 0.peerjs.com, and a Google STUN server are used for that), then the match
   runs directly between your computers. The host's computer runs the match (host-authoritative), so the host
   has no lag and a guest's ping to the host is what you see in the list.
   School or guest Wi-Fi often blocks computers from talking to each other (or hides them from each other):
   try a phone hotspot. If the network blocks it, FIND GAMES says so and JOIN WITH CODE or the manual copy and
   paste codes (works offline) still work.

MODES
   DEFUSE (default): competitive bomb defusal, 5 v 5 (bots fill both teams; 3v3 / 2v2 / 1v1 in the PLAY box
   or in the host's pause menu). TEAM DM: the game's original mode, instant respawns and $16,000 that
   never runs out. The host can switch modes from the pause menu at any time.

DEFUSE RULES (numbers from the current Counter-Strike 2 competitive config, see KNOWN APPROXIMATIONS)
   Freeze time 15 s, buy time 20 s, round 1:55, bomb timer 40 s, plant 3.2 s (planter kneels), defuse 10 s
   (5 s with a kit). MR12: 12-round halves (teams swap, money resets), first to 13 wins; at 12-12 overtime is
   MR3 with $10,000. $800 start, max $16,000.
   Round win $3,250 (time / elimination) or $3,500 (bomb / defuse). Loss bonus $1,400 rising $500 per loss to
   $3,400 (it steps down by one after a win; a lost pistol round pays $1,900). Terrorists who plant and still
   lose get +$600 each. Planter and defuser $300. Counter-Terrorists get $50 for every Terrorist killed.
   Kill rewards: knife $1,500, shotguns $900, SMGs and XM1014 $600, AWP $100, everything else $300.
   Dead players spectate until the next round: first a living teammate (mouse 1 / mouse 2 = next / previous,
   Space = first person / chase camera).

CONTROLS
   WASD move, Space jump, Ctrl crouch, Shift walk, mouse aim, left click fire, R reload, F inspect, G drop,
   1/2/3 weapons, Q last weapon, Tab scoreboard, Y / U chat, Esc pause (room options for the host)
   B          buy menu (in your spawn, during freeze time and the first 20 s of the round)
              press a column number, then an item number, or click
   5          take out the C4 (Terrorist carrying the bomb), then HOLD left click on a bombsite to plant
              G with the C4 out drops it; walk over a dropped bomb to pick it up
   E (hold)   defuse the bomb (Counter-Terrorist, standing next to it)
   4          grenades: press again to cycle; left click = full throw, right click = lob, both = medium
   N          switch sides (in Defuse a switch after freeze time kills you for that round, like CS)
   You cannot move, shoot, reload or switch weapons while planting or defusing, and releasing the key aborts.

GRENADES
   Flashbang $200 (x2), HE $300, Smoke $300, Decoy $50, Molotov $400 (T) / Incendiary $500 (CT); 4 max.
   Like CS: a smoke that lands on a fire puts it out, a molotov thrown into a smoke fizzles,
   an HE blows a short-lived hole in a smoke, flashes blind bots too, bots cannot see through smoke.

BOTS
   Each bot has a role on its team (entry, support, lurker, anchor, rotator ...), buys by team (full buy,
   force, eco, save) and plays the round plan instead of all doing the same thing.

SKINS
   Inventory -> SKINS: 722 weapon and knife finishes with Counter-Strike names, rarities and wear ranges.
   Pick a wear (Factory New ... Battle-Scarred, limited to what the finish allows). Your skins are shown on your
   viewmodel and to other players. The finish artwork is recreated in the game by colour and pattern - it is
   not the real Counter-Strike artwork, so a skin looks like the same family of finish, not identical.

GRAPHICS (Settings -> VIDEO)
   Quality preset: LOW / MEDIUM / HIGH / ULTRA / CUSTOM. A Chromebook or a computer with 4 cores or fewer
   starts on MEDIUM, everything else on HIGH. Under it: anti-aliasing (MSAA 4x / FXAA / both), anisotropic
   filtering (up to 16x), sharpening, bloom, color grading, bicubic lightmap filtering, ambient occlusion,
   dynamic shadows, effects quality, the original resolution scale, FPS cap and motion blur.
   ADAPTIVE RESOLUTION (on by default) lowers the render resolution by itself if the game stays under about
   45 FPS and raises it again when there is room. PERFORMANCE OVERLAY shows FPS, 1% low, frame time, draw calls.
   Still slow? Pick LOW, or Resolution scale 70-85 %.

AUDIO
   The "Announcer voice" setting speaks "Bomb has been planted", "Bomb has been defused", "Terrorists win" and
   "Counter-Terrorists win" with your browser's text-to-speech voice (the sound pack has no announcer lines).

KNOWN APPROXIMATIONS (not verified against the real game)
   Bombsite boxes on this Mirage, bomb beep curve, grenade fuse times / smoke duration / HE radius and falloff /
   flash blind curve / fire damage ramp / decoy duration, bomb blast radius and falloff, tagging, fall damage,
   reload times, buy zone = 32 m around your spawn. Moving, jumping and grenade flight use the Counter-Strike
   numbers (gravity 800, jump 301.99, grenade speeds 675 / 438.75 / 202.5), but it is a different engine, so
   it is close, not identical. Only one map (Mirage) is in this version.

SPEED TEST (TIMEDEMO) AND DEBUG REPORT (Settings -> DEBUG)
   Timedemo: from the main menu open Settings -> DEBUG and press RUN next to Timedemo. A bot round plays
   by itself for about a minute while the camera flies from T spawn through mid to A (smoke, molotov,
   C4 blast). Don't touch the mouse or keyboard until the results appear. Then press COPY RESULTS and
   paste them into a message. DOWNLOAD CSV saves the frame-by-frame numbers to Downloads.
   Plug the Chromebook in first and close other tabs, so the numbers are not from a slowed-down laptop.
   Performance overlay (toggle): live fps, frame time, draw calls, memory and a frame-time graph.
   Debug report: press COPY when something goes wrong and paste it into a message.

KNOWN APPROXIMATIONS (not measured against the real game)
   Bombsite boxes on this Mirage, bomb beep curve, grenade fuse times / smoke size and duration / fire
   damage / HE falloff / flash duration, bomb blast radius, throw speeds, buy zone = 32 m around your spawn.
   The C4 / defuse kit / grenade models are the ones supplied with the project; bomb and grenade sounds are
   synthesized in the browser. Explosion, smoke and fire sprites: Kenney Particle Pack (CC0, kenney.nl),
   see assets/textures/fx/LICENSE-kenney-particle-pack.txt.

Weapon models, sounds and map art in this folder appear to come from Counter-Strike and other games:
fine for playing at home, do not publish or sell it.
