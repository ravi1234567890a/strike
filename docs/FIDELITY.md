# CS fidelity table

Every Defuse rule and number in VoxStrike, next to the current CS2 value and where that value comes from. Phase 2 of the final-version plan works through this list: **Fix** and **Add** rows get changed, **Check** rows get compared item by item, **Estimate** rows stay as they are until a source or an in-game measurement settles them, and anything kept different on purpose moves to **Deviation** with a reason.

Sources, most trusted first: Valve's own patch notes, then wikis built from game files, then guides and community measurements. Each source was opened on 19 Dec 2026. "VoxStrike now" values are read from the code on branch `phase-0-measure` (file and constant in brackets).

Status key: **Matches** · **Fix** (wrong today) · **Add** (missing today) · **Check** (looks right, compare each item) · **Estimate** (no source found yet) · **Your choice** (CS has more than one value).

## Round and match

| Rule | CS2 value | VoxStrike now | Status | Source |
|---|---|---|---|---|
| Freeze time | 15 s in Valve matchmaking; FACEIT uses 20 s | 20 s (`CS.freezeTime`) | Your choice | [Premier page](https://counterstrikewiki.com/Premier_(Game_Mode)), [FACEIT settings](https://support.faceit.com/hc/en-us/articles/17063642043292-Setup-Game-settings-Counter-Strike-2) |
| Round time | 1:55 | 1:55 (`CS.roundTime` 115) | Matches | [Premier page](https://counterstrikewiki.com/Premier_(Game_Mode)) |
| Bomb timer | 40 s | 40 s (`CS.bombTimer`) | Matches | [Premier page](https://counterstrikewiki.com/Premier_(Game_Mode)) |
| Plant time | about 3.2 s (Valve doesn't publish it) | 3.2 s (`CS.plantTime`) | Matches | [GameRiv](https://gameriv.com/how-long-does-it-take-to-plant-and-defuse-c4-in-counter-strike-2/) |
| Defuse time | 10 s, 5 s with a kit | 10 s / 5 s (`CS.defuseTime`, `defuseTimeKit`) | Matches | [Defuse Kit wiki](https://counterstrike.fandom.com/wiki/Defuse_Kit) |
| Match length | 24 rounds (MR12), first to 13 | same (`CS.halfRounds` 12, `winRounds` 13) | Matches | [Liquipedia](https://liquipedia.net/counterstrike/Counter-Strike_2) |
| Overtime | 6 rounds (MR3 halves), first to 4, $10,000 start money. Valve Premier plays one overtime, then a 3-3 draw; FACEIT repeats overtime | none: 12-12 ends the match | Add (Phase 2 asks you: overtime or draw) | [Premier page](https://counterstrikewiki.com/Premier_(Game_Mode)), [Overtime wiki](https://counterstrike.fandom.com/wiki/Overtime), [FACEIT settings](https://support.faceit.com/hc/en-us/articles/17063642043292-Setup-Game-settings-Counter-Strike-2) |
| Round-end delay | not confirmed | 7 s (`CS.roundEndDelay`) | Estimate | none found |
| Bomb countdown on the HUD | real CS hides it | shown | Your choice (Phase 2 question) | plan |

## Money

| Rule | CS2 value | VoxStrike now | Status | Source |
|---|---|---|---|---|
| Start and max money | $800 start, $16,000 max | same (`CS.startMoney`, `maxMoney`) | Matches | [Switchblade guide](https://www.switchbladegaming.com/cs2/economy-guide/) |
| Loss bonus | $1,400, +$500 per loss, max $3,400. Each half starts at one loss, so the first loss pays $1,900. A win lowers the count by one | $1,400 / +$500 / $3,400, but the count **resets to zero on a win** and halves start at zero | Fix | [Valve patch notes, 13 Mar 2019](https://steamdb.info/patchnotes/3643227) |
| Round win | $3,250 by elimination or time; $3,500 when the bomb explodes or is defused | same (`CS.winEliminate`, `winTimeCT`, `winBomb`) | Matches | [ProSettings guide](https://prosettings.net/blog/cs2-economy-guide/) |
| Planting reward | $300 to the planter | $300 (`CS.planterBonus`) | Matches | [ProSettings guide](https://prosettings.net/blog/cs2-economy-guide/) |
| Ts plant, then lose | $600 to each T | $600 (`CS.plantLossBonus`) | Matches | [Valve patch notes, 23 May 2024](https://steamdb.info/patchnotes/14470938) |
| CT team award | $50 to every CT for each T killed, win or lose | none | Add | [Valve patch notes, 15 Jul 2025, via Dot Esports](https://dotesports.com/counter-strike/news/cs2-patch-notes-today-july-15) |
| Defuse reward | not confirmed | $300 (`CS.defuserBonus`) | Estimate | none found |
| Kill rewards | $300 rifles, pistols, MGs, grenades, P90; $600 SMGs and XM1014; $900 other shotguns; $100 AWP and Zeus; $1,500 knife | by class (`KILL_REWARD`); matches the source except **Zeus pays $0** here | Check (Zeus looks like a Fix) | [ProSettings guide](https://prosettings.net/blog/cs2-economy-guide/) |
| Team kill | not checked | −$300 (`CS.teamKillPenalty`) | Check | none yet |
| Ts survive the clock without planting | no loss bonus for the survivors | same (rules engine, `endRound`) | Check | none yet |

## Equipment

| Rule | CS2 value | VoxStrike now | Status | Source |
|---|---|---|---|---|
| Armor and kit | Kevlar $650; Kevlar + helmet $1,000 ($350 upgrade); kit $400 | same (`host.js` `PRICE`, `CS.kitPrice`) | Matches | [Switchblade guide](https://www.switchbladegaming.com/cs2/economy-guide/), [Defuse Kit wiki](https://counterstrike.fandom.com/wiki/Defuse_Kit) |
| Grenade prices | flash $200, HE $300, smoke $300, molotov $400, incendiary $500, decoy $50 | same (`GRENADES`) | Check | [games.gg](https://games.gg/counter-strike-2/guides/counter-strike-2-nades-grenade-prices-smokes-practice-commands/), [Valve patch notes, 23 May 2024](https://steamdb.info/patchnotes/14470938) |
| Grenade carry limits | 4 in total: up to 2 flashes, 1 of each other type | same (`CS.grenadeLimitTotal`, `flashLimit`, `grenadeLimitEach`) | Check | [games.gg](https://games.gg/counter-strike-2/guides/counter-strike-2-nades-grenade-prices-smokes-practice-commands/) |
| Reloading | since 19 Mar 2026 a reload throws away the ammo left in the magazine; several guns' ammo counts changed | not checked (the original game's reload code) | Check | [PC Gamer](https://www.pcgamer.com/games/fps/counter-strike-2-introduces-the-games-biggest-shake-up-in-years-now-when-reloading-you-lose-all-the-mags-remaining-ammo) |
| Weapon stats (damage, armor penetration, range falloff, fire rate, move speed) | per weapon | from the original game's weapon configs (each has a `csEquivalent`) | Check, weapon by weapon in Phase 2 | to research per weapon |

## Grenades and the bomb

| Rule | CS2 value | VoxStrike now | Status | Source |
|---|---|---|---|---|
| Smoke duration and size | CS:GO: 18 s, 144-unit radius (about 3.7 m); no CS2 figure found | 18 s, 3.6 m (`grenades-host.js` `SMOKE`) | Estimate | [Smoke Grenade wiki](https://counterstrike.fandom.com/wiki/Smoke_Grenade) (CS:GO values) |
| Molotov / incendiary | about 7 s of fire, damage ramping up to about 40 per second; Valve shortened the incendiary and shrank its spread in May 2024 and made fire spread faster in July 2025, with no numbers | 7 s, 35 per second, 3 m radius (`FIRE`) | Estimate | [Incendiary Grenade wiki](https://counterstrike.fandom.com/wiki/Incendiary_Grenade), [Valve patch notes, 23 May 2024](https://steamdb.info/patchnotes/14470938) |
| Flash / HE / decoy fuse | not confirmed | 1.6 s (`FUSE`) | Estimate | none found |
| HE damage and radius | not confirmed | 98 damage, 9 m radius, 50 % armor penetration (`dmDetonate`) | Estimate | none found |
| Bomb blast on Mirage | not confirmed | 500 damage at the bomb, Gaussian falloff, nothing past 44 m (`host.js` `dmExplode`) | Estimate | none found |
| Bombsite A/B bounds | from the map's bombsite volumes | hand-measured boxes (`MIRAGE_SITES`) | Check: replace with bounds from the map data if the converted map has them | map data |
| Buy zone and buy time | buy zone = spawn-area volumes; buy time not confirmed | 32 m around your spawn (`BUY_RADIUS`); 20 s after freeze (`CS.buyTime`) | Estimate | none found |
| Defuse reach | not confirmed | 1.6 m (`CS.defuseReach`) | Estimate | none found |

## Deviations kept on purpose

None yet. When Phase 2 decides to keep a value different from CS2 (for example the bomb countdown on the HUD), it moves here with the reason.
