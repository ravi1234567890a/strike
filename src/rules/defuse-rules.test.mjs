import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, DefuseMatch, MIRAGE_SITES, siteAt, KILL_REWARD } from './defuse-rules.mjs';

const A = [14, 7.1, 26];
const B = [-27, 7.5, -33];
const IN = (pos, use = true) => ({ pos, onGround: true, use });

function mk(nT = 2, nCT = 2) {
  const m = new DefuseMatch({ rng: () => 0 });
  for (let i = 0; i < nT; i++) m.addPlayer('t' + i, 'T');
  for (let i = 0; i < nCT; i++) m.addPlayer('c' + i, 'CT');
  m.startRound();
  return m;
}
const run = (m, secs, inputs, step = 0.05) => {
  for (let t = 0; t < secs - 1e-9; t += step) m.update(step, typeof inputs === 'function' ? inputs() : inputs);
};
const goLive = m => run(m, CS.freezeTime + 0.1, {});
function plant(m, site = A) {
  goLive(m);
  run(m, CS.plantTime + 0.1, { t0: IN(site) });
}

test('constants match CS2 competitive', () => {
  assert.equal(CS.roundTime, 115);
  assert.equal(CS.bombTimer, 40);
  assert.equal(CS.defuseTime, 10);
  assert.equal(CS.defuseTimeKit, 5);
  assert.equal(CS.kitPrice, 400);
  assert.equal(CS.freezeTime, 15);
  assert.equal(CS.lossStart, 1);
  assert.equal(CS.otStartMoney, 10000);
  assert.equal(CS.buyTime, 20);
  assert.equal(CS.maxMoney, 16000);
  assert.equal(CS.startMoney, 800);
});

test('sites contain their floors and not the spawns', () => {
  assert.equal(siteAt(A), 'A');
  assert.equal(siteAt(B), 'B');
  assert.equal(siteAt([57, 7.3, -23]), null);   // T spawn
  assert.equal(siteAt([-19, 5.2, 21]), null);   // CT spawn
  assert.ok(MIRAGE_SITES.A && MIRAGE_SITES.B);
});

test('freeze 15s then live; buy window closes 20s after freeze', () => {
  const m = mk();
  assert.equal(m.phase, 'freeze');
  assert.ok(m.buyOpen());
  run(m, 14.9, {});
  assert.equal(m.phase, 'freeze');
  run(m, 0.2, {});
  assert.equal(m.phase, 'live');
  assert.ok(m.buyOpen());
  run(m, 19.5, {});
  assert.ok(m.buyOpen());
  run(m, 1, {});
  assert.ok(!m.buyOpen());
});

test('round clock is 1:55 and CTs win on time ($3250), no plant', () => {
  const m = mk();
  goLive(m);
  run(m, 114, {});
  assert.equal(m.phase, 'live');
  run(m, 2, {});
  assert.equal(m.phase, 'ended');
  assert.equal(m.winner, 'CT');
  assert.equal(m.reason, 'time');
  assert.equal(m.players.get('c0').money, 800 + 3250);
});

test('survivors on T get $0 on a time loss, dead Ts get the loss bonus', () => {
  const m = mk(2, 2);
  goLive(m);
  m.killed('t1', 'c0', 'rifle', [0, 7, 0]);
  run(m, 116, { t0: IN([50, 7, 0], false) });
  assert.equal(m.reason, 'time');
  assert.equal(m.players.get('t0').money, 800);          // alive: nothing
  assert.equal(m.players.get('t1').money, 800 + 1900);   // dead: loss bonus (pistol loss pays $1,900)
});

test('plant takes 3.2s on site, stops round clock, pays planter $300', () => {
  const m = mk();
  goLive(m);
  run(m, 3.0, { t0: IN(A) });
  assert.equal(m.phase, 'live');
  assert.ok(m.plant && m.plant.progress > 2.9);
  run(m, 0.3, { t0: IN(A) });
  assert.equal(m.phase, 'planted');
  assert.equal(m.bomb.site, 'A');
  assert.ok(m.t <= CS.bombTimer && m.t > CS.bombTimer - 0.2);   // helper ticks a little past the plant
  assert.equal(m.players.get('t0').money, 800 + 300);
  assert.equal(m.roundClock(), null);
});

test('plant resets if released, off-site, or airborne', () => {
  const m = mk();
  goLive(m);
  run(m, 2, { t0: IN(A) });
  run(m, 0.05, { t0: IN(A, false) });
  assert.equal(m.plant, null);
  run(m, 3.1, { t0: IN([0, 7, 0]) });          // not on a site
  assert.equal(m.phase, 'live');
  run(m, 3.5, { t0: { pos: A, onGround: false, use: true } });
  assert.equal(m.phase, 'live');
  run(m, 3.3, { t0: IN(A) });
  assert.equal(m.phase, 'planted');
});

test('only the bomb carrier can plant; no plant during freeze', () => {
  const m = mk();
  run(m, 10, { t0: IN(A), t1: IN(A) });
  assert.equal(m.phase, 'freeze');
  goLive(m);
  run(m, 5, { t1: IN(A) });                      // t0 carries (rng 0)
  assert.equal(m.phase, 'live');
});

test('bomb explodes at 40s: T win $3500, CT loss bonus', () => {
  const m = mk();
  plant(m);
  run(m, 39, {});
  assert.equal(m.phase, 'planted');
  run(m, 1.2, {});
  assert.equal(m.winner, 'T');
  assert.equal(m.reason, 'bomb');
  assert.equal(m.players.get('t1').money, 800 + 3500);
  assert.equal(m.players.get('c0').money, 800 + 1900);
});

test('defuse takes 10s without kit', () => {
  const m = mk();
  plant(m);
  run(m, 9.5, { c0: IN(A) });
  assert.equal(m.phase, 'planted');
  run(m, 0.7, { c0: IN(A) });
  assert.equal(m.winner, 'CT');
  assert.equal(m.reason, 'defuse');
  assert.equal(m.players.get('c0').money, 800 + 3500 + 300);
  assert.equal(m.players.get('c1').money, 800 + 3500);
  // Ts planted and lost: loss bonus + $600 each; planter also has $300
  assert.equal(m.players.get('t1').money, 800 + 1900 + 600);
  assert.equal(m.players.get('t0').money, 800 + 300 + 1900 + 600);
});

test('defuse takes 5s with a kit', () => {
  const m = mk();
  m.players.get('c0').money = 1000;
  assert.ok(m.buyKit('c0'));
  assert.equal(m.players.get('c0').money, 600);
  plant(m);
  run(m, 4.8, { c0: IN(A) });
  assert.equal(m.phase, 'planted');
  run(m, 0.4, { c0: IN(A) });
  assert.equal(m.reason, 'defuse');
});

test('releasing use or leaving range resets defuse progress', () => {
  const m = mk();
  plant(m);
  run(m, 8, { c0: IN(A) });
  run(m, 0.05, { c0: IN(A, false) });
  assert.equal(m.defuse, null);
  run(m, 8, { c0: IN(A) });
  assert.equal(m.phase, 'planted');              // 8s again, not 16s
  run(m, 2.2, { c0: IN(A) });
  assert.equal(m.reason, 'defuse');
  const m2 = mk();
  plant(m2);
  run(m2, 15, { c0: IN([A[0] + 3, A[1], A[2]]) });
  assert.equal(m2.defuse, null);
});

test('cannot defuse if the bomb time runs out first', () => {
  const m = mk();
  plant(m);
  run(m, 31, {});
  run(m, 9, { c0: IN(A) });                       // starts with 9s left, needs 10
  assert.equal(m.reason, 'bomb');
});

test('elimination rules', () => {
  const m = mk(1, 1);
  goLive(m);
  m.killed('c0', 't0', 'rifle', [0, 7, 0]);
  m.update(0.05, {});
  assert.equal(m.winner, 'T');
  assert.equal(m.reason, 'eliminated');
  assert.equal(m.players.get('t0').money, 800 + 300 + 3250);

  const n = mk(1, 1);
  goLive(n);
  n.killed('t0', 'c0', 'awp', [0, 7, 0]);
  n.update(0.05, {});
  assert.equal(n.winner, 'CT');
  assert.equal(n.players.get('c0').money, 800 + 100 + 50 + 3250);   // AWP kill + CT team award + win
});

test('all Ts dead after plant: round continues; all CTs dead after plant: T win', () => {
  const m = mk(2, 2);
  plant(m);
  m.killed('t0', 'c0', 'rifle', A);
  m.killed('t1', 'c0', 'rifle', A);
  m.update(0.05, {});
  assert.equal(m.phase, 'planted');
  const n = mk(2, 2);
  plant(n);
  n.killed('c0', 't1', 'rifle', A);
  n.killed('c1', 't1', 'rifle', A);
  n.update(0.05, {});
  assert.equal(n.winner, 'T');
  assert.equal(n.reason, 'eliminated');
});

test('defuser who dies loses progress', () => {
  const m = mk();
  plant(m);
  run(m, 6, { c0: IN(A) });
  m.killed('c0', 't1', 'rifle', A);
  run(m, 0.1, { c0: IN(A) });
  assert.equal(m.defuse, null);
  assert.equal(m.phase, 'planted');
});

test('loss bonus ladder starts at $1,900 (mp_starting_losses 1), caps at $3,400, steps down on a win', () => {
  const m = mk(1, 1);
  const seq = [];
  for (let i = 0; i < 6; i++) {
    seq.push(m.lossPayout('T'));
    m.endRound('CT', 'time');
    m.afterRound();
  }
  assert.deepEqual(seq, [1900, 2400, 2900, 3400, 3400, 3400]);
  m.endRound('T', 'eliminated');
  assert.equal(m.lossIdx.T, 3);
  assert.equal(m.lossPayout('T'), 2900);
});

test('money is capped at $16000', () => {
  const m = mk(1, 1);
  m.players.get('c0').money = 15900;
  goLive(m);
  m.killed('t0', 'c0', 'knife', [0, 7, 0]);
  assert.equal(m.players.get('c0').money, 16000);
});

test('kit: CT only, $400, needs buy window and money, lost on death', () => {
  const m = mk();
  assert.equal(m.buyKit('t0'), false);
  assert.equal(m.buyKit('c0'), true);
  assert.equal(m.buyKit('c0'), false);            // already has one
  m.players.get('c1').money = 399;
  assert.equal(m.buyKit('c1'), false);
  m.killed('c0', 't0', 'rifle', A);
  assert.equal(m.players.get('c0').hasKit, false);
  goLive(m);
  run(m, 21, {});
  m.players.get('c1').money = 5000;
  assert.equal(m.buyKit('c1'), false);            // window closed
});

test('grenade prices, team limits and carry limits', () => {
  const m = mk();
  const t = m.players.get('t0'), c = m.players.get('c0');
  t.money = c.money = 16000;
  assert.equal(m.buyGrenade('t0', 'incendiary'), false);  // CT only
  assert.equal(m.buyGrenade('c0', 'molotov'), false);     // T only
  assert.ok(m.buyGrenade('t0', 'molotov'));
  assert.equal(16000 - t.money, 400);
  assert.equal(m.buyGrenade('t0', 'molotov'), false);     // 1 each
  assert.ok(m.buyGrenade('c0', 'incendiary'));
  assert.equal(16000 - c.money, 500);
  assert.equal(m.buyGrenade('c0', 'incendiary'), false);
  assert.ok(m.buyGrenade('c0', 'flash'));
  assert.ok(m.buyGrenade('c0', 'flash'));
  assert.equal(m.buyGrenade('c0', 'flash'), false);       // max 2 flashes
  assert.ok(m.buyGrenade('c0', 'smoke'));                  // total 4
  assert.equal(m.buyGrenade('c0', 'he'), false);           // 4 total cap
  assert.equal(CS.smokeDuration, 18);
  assert.equal(CS.molotovDuration, 7);
});

test('kill rewards table', () => {
  assert.equal(KILL_REWARD.knife, 1500);
  assert.equal(KILL_REWARD.smg, 600);
  assert.equal(KILL_REWARD.shotgun, 900);
  assert.equal(KILL_REWARD.awp, 100);
  assert.equal(KILL_REWARD.grenade, 300);
  const m = mk();
  goLive(m);
  m.killed('c0', 't0', 'smg', [0, 7, 0]);
  assert.equal(m.players.get('t0').money, 800 + 600);
  m.killed('t1', 't0', 'rifle', [0, 7, 0]);
  assert.equal(m.players.get('t0').money, 800 + 600 - 300);   // team kill
});

test('bomb drops on carrier death and another T can pick it up', () => {
  const m = mk(2, 1);
  goLive(m);
  m.killed('t0', 'c0', 'rifle', [10, 7, 10]);
  assert.equal(m.bomb.state, 'dropped');
  run(m, 0.1, { t1: IN([30, 7, 30], false) });
  assert.equal(m.bomb.state, 'dropped');
  run(m, 0.1, { t1: IN([10.5, 7, 10], false) });
  assert.equal(m.bomb.state, 'carried');
  assert.equal(m.bomb.carrier, 't1');
});

test('halftime after round 12 swaps sides and resets money; first to 13 wins', () => {
  const m = mk(1, 1);
  for (let i = 0; i < 12; i++) {
    m.endRound(i % 2 ? 'T' : 'CT', 'eliminated');
    m.afterRound();
  }
  assert.equal(m.round, 13);                       // round 13 started after the half
  assert.equal(m.players.get('t0').team, 'CT');    // swapped
  assert.equal(m.players.get('t0').money, 800);
  assert.deepEqual(m.score, { T: 6, CT: 6 });
  // One squad wins 13: CT for 12 rounds, then (sides swapped) as T for the 13th.
  const n = mk(1, 1);
  for (let i = 0; i < 12; i++) { n.endRound('CT', 'eliminated'); n.afterRound(); }
  assert.deepEqual(n.score, { T: 12, CT: 0 });     // score travels with the squad
  n.endRound('T', 'eliminated');
  assert.equal(n.score.T, 13);
  n.afterRound();
  assert.equal(n.phase, 'matchover');
});

// ---- roster changes (added with the game integration) ----
import { test as _t } from 'node:test';
import _assert from 'node:assert/strict';
import { DefuseMatch as _DM } from './defuse-rules.mjs';

_t('removePlayer hands the bomb to another living T', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('t1', 'T'); m.addPlayer('t2', 'T'); m.addPlayer('c1', 'CT');
  m.startRound();
  const carrier = m.bomb.carrier;
  m.removePlayer(carrier);
  _assert.equal(m.bomb.state, 'carried');
  _assert.notEqual(m.bomb.carrier, carrier);
  _assert.equal(m.players.has(carrier), false);
});

_t('removePlayer of the only T leaves no bomb', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('t1', 'T'); m.addPlayer('c1', 'CT');
  m.startRound();
  m.removePlayer('t1');
  _assert.equal(m.bomb.state, 'none');
});

_t('setTeam moves a player and clears bomb if the carrier switched', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('t1', 'T'); m.addPlayer('t2', 'T'); m.addPlayer('c1', 'CT');
  m.startRound();
  const c = m.bomb.carrier;
  m.setTeam(c, 'CT');
  _assert.equal(m.players.get(c).team, 'CT');
  _assert.notEqual(m.bomb.carrier, c);
  _assert.equal(m.bomb.state, 'carried');
});

_t('CTs get a $50 team award for every T eliminated', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('t1', 'T'); m.addPlayer('t2', 'T'); m.addPlayer('c1', 'CT'); m.addPlayer('c2', 'CT');
  m.startRound();
  for (let t = 0; t < 16; t += 0.05) m.update(0.05, {});
  m.killed('t1', 'c1', 'rifle', [0, 7, 0]);
  _assert.equal(m.players.get('c1').money, 800 + 300 + 50);
  _assert.equal(m.players.get('c2').money, 800 + 50);
  m.killed('c2', 't2', 'rifle', [0, 7, 0]);       // a CT dying pays the Ts nothing extra
  _assert.equal(m.players.get('t2').money, 800 + 300);
});

_t('first round of each half is a fresh (pistol) round', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('t1', 'T'); m.addPlayer('c1', 'CT');
  m.startRound();
  _assert.equal(m.freshRound, true);
  m.endRound('CT', 'time'); m.afterRound();
  _assert.equal(m.freshRound, false);
  for (let i = 1; i < 12; i++) { m.endRound('CT', 'time'); m.afterRound(); }
  _assert.equal(m.round, 13);
  _assert.equal(m.freshRound, true);
});

_t('12-12 goes to MR3 overtime with $10,000; sides switch after 3; 15-15 starts another', () => {
  const m = new _DM({ rng: () => 0 });
  m.addPlayer('a', 'T'); m.addPlayer('b', 'CT');
  m.startRound();
  const win = (side) => { m.endRound(side, 'eliminated'); m.afterRound(); };
  for (let i = 0; i < 12; i++) win(i < 6 ? 'T' : 'CT');            // first half 6-6
  for (let i = 0; i < 12; i++) win(i < 6 ? 'T' : 'CT');            // second half 6-6 -> 12-12
  _assert.equal(m.phase, 'freeze');
  _assert.equal(m.round, 25);
  _assert.equal(m.ot, 1);
  _assert.equal(m.winTarget(), 16);
  _assert.equal(m.players.get('a').money, 10000);
  const sideA = m.players.get('a').team;
  win('T'); win('T'); win('T');                                    // OT first half
  _assert.notEqual(m.players.get('a').team, sideA);                // switched after 3
  _assert.equal(m.players.get('a').money, 10000);
  _assert.equal(m.freshRound, true);
  win('T'); win('T'); win('T');                                    // 15-15 -> OT 2
  _assert.deepEqual([m.score.T, m.score.CT].sort(), [15, 15]);
  _assert.equal(m.ot, 2);
  _assert.equal(m.winTarget(), 19);
  _assert.notEqual(m.phase, 'matchover');
  const squad = (id) => { m.endRound(m.players.get(id).team, 'eliminated'); m.afterRound(); };
  squad('a'); squad('a'); squad('a');
  _assert.notEqual(m.phase, 'matchover');
  squad('a');                                                      // 19-15 in OT 2
  _assert.equal(m.phase, 'matchover');
});
