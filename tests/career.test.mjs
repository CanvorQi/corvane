import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCity, makeRng, lineOfSight, nearestNode } from '../js/city.js';
import { Sim } from '../js/sim.js';
import { Career, JOB_COUNT } from '../js/career.js';

const DT = 1 / 60;
const city = makeCity();

// Run for whichever junction is furthest from the police
function flee(s, p) {
  if (!p.run || Math.hypot(p.run.x - p.x, p.run.z - p.z) < (p.run.round ? 19 : 11)) {
    const cops = s.cars.filter(c => c.kind === 'police' && c.mode === 'chase'), n = p.run || nearestNode(city, p.x, p.z);
    const danger = q => Math.max(0, ...cops.map(c => 200 - Math.hypot(c.x - q.x, c.z - q.z))) - (p.vx * (q.x - p.x) + p.vz * (q.z - p.z)) / 72;
    p.run = n.out.filter(o => o && o.e.link).map(o => o.to).sort((a, b) => danger(a) - danger(b))[0];
  }
  const d = Math.hypot(p.run.x - p.x, p.run.z - p.z);
  p.wp = null;
  s.steerTo(p, DT, p.run.x, p.run.z, Math.min(36, 11 + d * 0.4));
}

// A crude driver that ignores traffic; it only has to prove each job can be won
function play(index, seed) {
  const s = new Sim(city, makeRng(seed * 77)), career = new Career(s, { index });
  let los = false;
  career.start();
  const { type } = career.job;
  for (let k = 0; career.status === 'active' && k < 60 * 240; k++) {
    const p = s.player, o = career.objective || s.target || p, d = Math.hypot(o.x - p.x, o.z - p.z);
    if (k % 10 === 0) los = d < 90 && lineOfSight(city, p.x, p.z, o.x, o.z);
    if (type === 'scare') s.drive(p, DT, 1, 1, k % 150 > 100);
    else if (type === 'survive' || (s.chase && type !== 'takedown' && type !== 'race')) flee(s, p);
    else {
      p.run = null;
      const stop = Math.max(3, Math.sqrt(30 * Math.max(0, d - 4)));
      const cruise = type === 'takedown' ? 30 : type === 'race' ? 32 : type === 'tail' ? Math.max(0, Math.min(28, (d - 32) * 0.8)) : Math.min(30, stop);
      s.navigate(p, DT, o.x, o.z, cruise, los);
      if (type === 'tail') { p.reverse = 0; p.stuck = 0; }
    }
    s.step(DT, null);
    for (const e of s.events.splice(0)) career.event(e);
    career.update(DT);
  }
  return career;
}

for (let index = 0; index < JOB_COUNT; index++) {
  test(`job ${index + 1} can be won`, t => {
    const why = {};
    for (let seed = 1; seed <= 25; seed++) {
      const career = play(index, seed);
      if (career.status !== 'done') { why[career.reason || 'stalled'] = (why[career.reason || 'stalled'] || 0) + 1; continue; }
      t.diagnostic(`won on attempt ${seed} ${JSON.stringify(why)}`);
      assert.equal(career.index, index + 1);
      assert.ok(career.money > 0);
      career.next();
      assert.equal(career.status, 'active');
      return;
    }
    assert.fail(`no win: ${JSON.stringify(why)}`);
  });
}

test('damaged save data falls back to a fresh career', () => {
  for (const save of [null, 'junk', { index: 'x', money: null, owned: 'strale', car: 'tank', paint: -3 }]) {
    const career = new Career(new Sim(city, makeRng(1)), save);
    assert.equal(career.index, 0);
    assert.equal(career.money, 0);
    assert.equal(career.car, 'vespera');
  }
});

test('cars cost money, and only once', () => {
  const career = new Career(new Sim(city, makeRng(1)), { money: 1000 });
  assert.ok(!career.buy('strale', 9500));
  assert.ok(career.buy('piccolo', 900));
  assert.ok(!career.buy('piccolo', 0));
  assert.equal(career.money, 100);
  assert.equal(new Career(career.sim, career.data()).owned.length, 2);
});
