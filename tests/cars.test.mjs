import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, GARAGE, PAINT, TRAFFIC } from '../js/cars.js';
import { RIMS, carMesh } from '../js/models.js';
import { STRIDE } from '../js/gl.js';

test('every car builds a sound mesh that matches its collision size', () => {
  for (const [id, spec] of Object.entries(CARS)) {
    assert.ok(spec.brand && RIMS[spec.look.rim], id);
    for (const s of [spec, { ...spec, police: false, taxi: false, wreck: true }]) {
      const m = carMesh(s, PAINT[0]);
      assert.equal(m.length % (STRIDE * 3), 0, id);
      assert.ok(m.every(Number.isFinite), id + ' has a broken vertex');
      for (let k = 0; k < m.length; k += STRIDE) {
        assert.ok(Math.abs(m[k]) < spec.wide + 0.2 && Math.abs(m[k + 2]) < spec.half + 0.2, id + ' sticks out');
        assert.ok(m[k + 1] > -0.05 && m[k + 1] < spec.roof + 0.25, id + ' has a wrong height');
      }
    }
  }
});

test('garage and traffic lists are valid, and prices rise', () => {
  for (const id of [...GARAGE, ...TRAFFIC]) assert.ok(CARS[id], id);
  GARAGE.slice(1).forEach((id, k) => assert.ok(CARS[id].price > CARS[GARAGE[k]].price, id));
});
