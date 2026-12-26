// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCity, makeRng, inside, signal } from '../js/city.js';
import { Sim } from '../js/sim.js';

const DT = 1 / 60;
const idle = { throttle: 0, steer: 0, handbrake: false };
const city = makeCity();

test('street graph is sound: connected, no dead ends, room for lanes', () => {
  for (const n of city.nodes) {
    assert.ok(n.out.filter(o => o && o.e.link).length >= 2, `dead end at ${n.i},${n.j}`);
    assert.ok(city.dist[0][n.id] < Infinity, `${n.i},${n.j} is cut off`);
    n.out.forEach((o, d) => {
      if (!o || !o.e.link) return;
      const lane = o.len - o.cut - o.to.out[d + 2 & 3].cut;
      assert.ok(lane > 14, `street ${n.i},${n.j}/${d} is only ${lane.toFixed(1)} m between junctions`);
    });
  }
});

test('nothing solid stands in a traffic lane', () => {
  const s = new Sim(city, makeRng(1));
  for (const n of city.nodes) {
    for (let d = 0; d < 4; d++) {
      if (!n.out[d]?.e.link) continue;
      const line = s.straight(n, d), turns = Array.from({ length: 6 }, () => s.curve(line));
      for (const { pts } of [line, ...turns]) {
        for (let k = 1; k < pts.length; k++) {
          for (let t = 0; t <= 1; t += 0.1) {
            const x = pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, z = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t;
            assert.ok(!city.solids.some(q => inside(q.pts, x, z)), `lane blocked near junction ${n.i},${n.j}/${d}`);
          }
        }
      }
    }
  }
});

test('crossing signals are never green together', () => {
  const n = city.nodes.find(q => q.signals);
  for (let t = 0; t < 40; t += 0.1) assert.ok(signal(n, 0, t) === 2 || signal(n, 1, t) === 2);
});

test('car accelerates, tops out and stops', () => {
  const s = new Sim(city, makeRng(1));
  s.cars = [s.player];
  s.hitWorld = () => {}; // open field
  for (let k = 0; k < 60 * 8; k++) s.step(DT, { throttle: 1, steer: 0, handbrake: false });
  assert.ok(s.player.speed > 30 && s.player.speed < 48, `speed ${s.player.speed}`);
  for (let k = 0; k < 60 * 3; k++) s.step(DT, { throttle: s.player.forward > 1 ? -1 : 0, steer: 0, handbrake: false });
  assert.ok(s.player.speed < 2);
});

test('nothing escapes the city or ends up inside buildings', () => {
  const rng = makeRng(7), s = new Sim(city, rng);
  let input = idle;
  for (let k = 0; k < 60 * 180; k++) {
    if (k % 45 === 0) input = { throttle: rng() < 0.8 ? 1 : -1, steer: rng() * 2 - 1, handbrake: rng() < 0.2 };
    if (k % 3600 === 0) s.player.setModel(['strale', 'bastion', 'piccolo'][k / 3600]);
    s.step(DT, input);
    for (const c of s.cars) {
      assert.ok(Number.isFinite(c.x + c.z + c.h + c.vx + c.vz), `NaN in ${c.kind}/${c.mode}`);
      if (k % 6 === 0) assert.ok(!city.solids.some(q => inside(q.pts, c.x, c.z)), `${c.kind}/${c.model}/${c.mode} inside something solid`);
    }
  }
});

test('traffic keeps flowing', () => {
  const s = new Sim(city, makeRng(3));
  s.cars = s.cars.filter(c => c !== s.player); // nobody parked in a lane
  for (let k = 0; k < 60 * 120; k++) s.step(DT, null);
  const jammed = s.cars.filter(c => c.mode === 'lane' && c.stuck > 15).length;
  assert.ok(jammed < 4, `${jammed} jammed`);
});

test('police chase, and give up once the player is gone', () => {
  const s = new Sim(city, makeRng(5));
  s.felony = 60;
  for (let k = 0; k < 60 * 30 && !s.busted; k++) s.step(DT, idle);
  assert.ok(s.chase);
  assert.ok(s.busted, 'parked player should be busted');
  s.cars = s.cars.filter(c => c.kind !== 'police');
  s.felony = 20; s.spawnTimer = 999;
  for (let k = 0; k < 60 * 20; k++) s.step(DT, idle);
  assert.ok(!s.chase);
});

test('damage lands on the panel that was hit, and repairs fade it', () => {
  const s = new Sim(city, makeRng(1)), p = s.player;
  p.h = Math.PI / 2; // facing east
  s.hurt(10, p.x + 2.4, p.z);
  assert.ok(s.dents.front > 0 && !s.dents.rear && !s.dents.left && !s.dents.right);
  s.hurt(10, p.x, p.z + 1);
  assert.ok(s.dents.right > 0 && !s.dents.left);
  s.repair(100);
  assert.equal(s.damage + s.dents.front + s.dents.right, 0);
});