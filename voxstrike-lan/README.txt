VoxStrike (single html, runs in Chrome, works on a Chromebook)

START
1. Unzip this folder anywhere (Chromebook: Files app, right click the zip, Extract all).
2. Open voxstrike-lan.html in Chrome.
3. Press CHOOSE FOLDER once and pick this same folder (the one that contains "assets"). Chrome remembers it.
4. PLAY -> pick DEFUSE or TEAM DM, your side, team size (Defuse) or bot count (Team DM), difficulty
   -> PLAY VS BOTS. That is single player. It needs no internet.

PLAY WITH FRIENDS (same Wi-Fi)
   HOST: PLAY -> LAN -> HOST. You get a 5-letter ROOM CODE. Tell your friends, then press START.
   JOIN: PLAY -> LAN -> JOIN, type the room code, press JOIN.
   Up to 3 friends. They can also join a running match: pause menu -> INVITE A LAN PLAYER.
   The room code step needs internet for a moment (a public relay, 0.peerjs.com, passes the connection
   info; a Google STUN server helps the computers find each other). The game itself runs directly between
   your computers. No internet? Click "No internet? Use manual codes" (copy and paste, works offline).
   School or guest Wi-Fi often blocks computers from talking to each other: try a phone hotspot.

MODES
   DEFUSE (default): competitive bomb defusal, 5 v 5 (bots fill both teams; 3v3 / 2v2 / 1v1 in the PLAY box
   or in the host's pause menu). TEAM DM: the game's original mode, instant respawns and $16,000 that
   never runs out. The host can switch modes from the pause menu at any time.

DEFUSE RULES
   Freeze time 20 s, round 1:55, bomb timer 40 s, plant 3.2 s, defuse 10 s (5 s with a kit),
   12-round halves (teams swap, money resets), first to 13 wins. $800 start, max $16,000.
   Round win $3,250 (time / elimination) or $3,500 (bomb / defuse), loss bonus $1,400 rising $500 per loss
   to $3,400, plant/defuse $300, kill rewards by weapon (knife $1,500, SMG $600, shotgun $900, AWP $100 ...).
   Dead players watch until the next round.

CONTROLS
   WASD move, Space jump, Ctrl crouch, Shift walk, mouse aim, left click fire, R reload, F inspect, G drop,
   1/2/3 weapons, Q last weapon, Tab scoreboard, Y / U chat, Esc pause (room options for the host)
   B          buy menu (in your spawn, during freeze time and the first 20 s of the round)
              press a column number, then an item number, or click
   5          take out the C4 (Terrorist carrying the bomb), then HOLD left click on a bombsite to plant
   E (hold)   defuse the bomb (Counter-Terrorist, standing next to it)
   4          grenades: press again to cycle; left click = full throw, right click = lob, both = medium
   N          switch sides (in Defuse a switch after freeze time kills you for that round, like CS)
   You cannot move, shoot, reload or switch weapons while planting or defusing, and releasing the key aborts.

GRENADES
   Flashbang $200 (x2), HE $300, Smoke $300, Decoy $50, Molotov $400 (T) / Incendiary $500 (CT); 4 max.
   Like CS: a smoke that lands on a fire puts it out, a molotov thrown into a smoke fizzles,
   an HE blows a short-lived hole in a smoke, flashes blind bots too, bots cannot see through smoke.

GRAPHICS (Settings -> VIDEO)
   Anti-aliasing (MSAA 4x / FXAA / both), anisotropic filtering (up to 16x), sharpening, bloom,
   color grading, effects quality, plus the original resolution scale, shadows, FPS cap and motion blur.
   On a slow Chromebook: Resolution scale 70-85 %, Shadows Off, Anti-aliasing FXAA, Effects quality Low.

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
   see assets/textures/fx/LICENSE-kenney-particle-pack.txt. The plant / defuse / throw arms are the game's own arms using the pistol and
   knife animation sets.

Weapon models, sounds and map art in this folder appear to come from Counter-Strike and other games:
fine for playing at home, do not publish or sell it.
