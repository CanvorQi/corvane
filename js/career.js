// Mission flow: a dozen jobs of eight kinds, repeating with rising stakes.
import { routeLength } from './city.js';
import { GARAGE } from './cars.js';
import { Car, KMH } from './sim.js';

const JOBS = [
  { type: 'courier', name: 'THE PACKAGE', brief: 'PICK UP THE PACKAGE. DELIVER IT ON TIME.', tod: 0 },
  { type: 'getaway', name: 'BANK JOB', brief: 'GRAB THE CREW. LOSE THE COPS. GET TO THE SAFE HOUSE.', tod: 0 },
  { type: 'scare', name: 'THE TEST RIDE', brief: 'SCARE YOUR PASSENGER: DRIFTS, SPEED, NEAR MISSES.', tod: 1 },
  { type: 'takedown', name: 'THE INFORMANT', brief: 'RAM THE RED CAR UNTIL IT STOPS.', tod: 1 },
  { type: 'race', name: 'RIVER RUN', brief: 'HIT EVERY CHECKPOINT BEFORE THE CLOCK DIES.', tod: 0, gates: 7 },
  { type: 'tail', name: 'THE SHADOW', brief: 'FOLLOW THE RED CAR. NOT TOO CLOSE, NOT TOO FAR.', tod: 2 },
  { type: 'steal', name: 'SPECIAL ORDER', brief: 'STEAL THE SUPERCAR. BRING IT BACK WITHOUT A SCRATCH.', tod: 0 },
  { type: 'courier', name: 'NIGHT COURIER', brief: 'THREE DROPS, ONE CLOCK. KEEP MOVING.', tod: 2, stops: 3 },
  { type: 'survive', name: 'THE BAIT', brief: 'KEEP EVERY COP IN TOWN BUSY. DO NOT GET CAUGHT.', tod: 1 },
  { type: 'getaway', name: 'JEWEL HEIST', brief: 'THE WHOLE CITY WANTS YOU. DISAPPEAR.', tod: 2, heat: 65 },
  { type: 'race', name: 'MIDNIGHT GRAND PRIX', brief: 'TEN CHECKPOINTS. NO EXCUSES.', tod: 2, gates: 10 },
  { type: 'takedown', name: 'OLD SCORES', brief: 'WRECK HIS CAR BEFORE HE SKIPS TOWN.', tod: 1 },
];
export const JOB_COUNT = JOBS.length;
export const STEAL_LIMIT = 40;

const count = v => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export class Career {
  constructor(sim, save) {
    save = save && typeof save === 'object' ? save : {};
    this.sim = sim;
    this.index = count(save.index);
    this.money = count(save.money);
    this.owned = GARAGE.filter((c, k) => k === 0 || (Array.isArray(save.owned) && save.owned.includes(c)));
    this.car = this.owned.includes(save.car) ? save.car : GARAGE[0];
    this.paint = count(save.paint) % 8;
    this.status = 'idle'; // idle | active | done | failed
    this.equip();
  }

  get job() { return JOBS[this.index % JOBS.length]; }
  get round() { return Math.floor(this.index / JOBS.length); }

  equip() {
    this.sim.player.setModel(this.car);
    this.sim.player.color = this.paint;
  }

  // A kerbside spot in the middle of a street, within a distance band
  spot(min, max) {
    const { city, player, rng } = this.sim, from = this.objective || player;
    let best = null, miss = Infinity;
    for (let k = 0; k < 90; k++) {
      const n = city.nodes[Math.floor(rng() * city.nodes.length)], o = n.out[Math.floor(rng() * 4)];
      if (!o || !o.e.link || o.e.kind === 'bridge') continue;
      const side = o.e.w - 2.4, t = o.len / 2;
      const x = n.x + o.ux * t - o.uz * side, z = n.z + o.uz * t + o.ux * side;
      const dist = Math.hypot(x - from.x, z - from.z), off = dist < min ? min - dist : dist > max ? dist - max : 0;
      if (off < miss) { miss = off; best = { x, z, h: o.h }; }
      if (off === 0) break;
    }
    return best;
  }

  start() {
    const { sim, job } = this, p = sim.player;
    Object.assign(this, { status: 'active', stage: 0, wait: 0, reason: '', note: '', timer: null, objective: null, meter: null, lost: 0 });
    this.equip();
    sim.cars = sim.cars.filter(c => c.kind !== 'target' && c.kind !== 'parked');
    sim.target = null;
    this.origin = { x: p.x, z: p.z, h: p.h };
    const slack = sim.difficulty.time;
    switch (job.type) {
      case 'takedown':
        sim.spawnTarget(true, this.round % 2 ? 'baron' : 'vespera');
        this.timer = (115 - Math.min(30, this.round * 8)) * slack;
        this.hint = 'STOP THE RED CAR';
        break;
      case 'tail':
        sim.spawnTarget(false, 'baron');
        this.timer = 60 + Math.min(40, this.round * 10);
        this.meter = { label: 'SUSPICION', value: 0 };
        this.hint = 'KEEP YOUR DISTANCE';
        break;
      case 'scare':
        this.timer = 85 * slack;
        this.meter = { label: 'FEAR', value: 0 };
        this.hint = 'SCARE THE PASSENGER';
        break;
      case 'survive':
        this.timer = 60 + Math.min(60, this.round * 15);
        this.hint = 'STAY AHEAD OF THEM';
        sim.felony = 80;
        break;
      case 'race':
        this.timer = 6;
        this.leg(130, 240, 7);
        this.hint = `CHECKPOINT 1/${job.gates}`;
        break;
      case 'steal': {
        this.objective = this.spot(120, 260);
        const c = new Car('parked', 'strale', 7);
        Object.assign(c, { mode: 'loose', x: this.objective.x, z: this.objective.z, h: this.objective.h, y: 0 });
        sim.cars.push(c);
        this.parked = c;
        this.hint = 'FIND THE SUPERCAR';
        break;
      }
      default:
        this.objective = this.spot(120, 230);
        this.hint = job.type === 'courier' ? 'GET THE PACKAGE' : 'GO TO THE PICKUP';
    }
  }

  fail(reason) { this.status = 'failed'; this.reason = reason; }

  finish() {
    this.reward = 600 + this.index * 120 + Math.round((this.timer || 0) * 5) + Math.round((100 - this.sim.damage) * 3);
    this.money += this.reward;
    this.index++;
    this.status = 'done';
  }

  // Next destination; the clock grows with the driving distance
  leg(min, max, grace) {
    const from = this.objective || this.sim.player;
    this.objective = this.spot(min, max);
    const pace = Math.min(21, 15 + this.round * 1.5);
    this.timer = (this.timer || 0) + (routeLength(this.sim.city, from, this.objective) / pace + grace) * this.sim.difficulty.time;
  }

  // Style events feed the passenger's fear
  event(e) {
    if (this.status !== 'active' || this.job.type !== 'scare') return;
    if (e.t === 'nearmiss') this.meter.value += 9;
    if (e.t === 'prop') this.meter.value += 1.5;
  }

  update(dt) {
    if (this.status !== 'active') return;
    const { sim, job } = this, p = sim.player;
    if (sim.damage >= 100) return this.fail('CAR WRECKED');
    if (sim.busted) return this.fail('BUSTED');
    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0;
        return job.type === 'tail' || job.type === 'survive' ? this.finish() : this.fail('OUT OF TIME');
      }
    }
    this.note = '';
    return this[job.type](dt, p);
  }

  takedown() {
    const t = this.sim.target;
    this.objective = { x: t.x, z: t.z, car: true };
    this.meter = { label: 'TARGET', value: Math.max(0, t.hp) };
    if (t.mode === 'wreck') this.finish();
  }

  tail(dt, p) {
    const t = this.sim.target, d = Math.hypot(t.x - p.x, t.z - p.z);
    this.objective = { x: t.x, z: t.z, car: true };
    if (t.mode !== 'lane') return this.fail('COVER BLOWN');
    this.meter.value = Math.max(0, this.meter.value + (d < 13 ? 26 : d < 21 ? 9 : -7) * dt);
    if (d < 21) this.note = 'TOO CLOSE';
    if (this.meter.value >= 100) return this.fail('COVER BLOWN');
    this.lost = d > 125 ? this.lost + dt : 0;
    if (this.lost > 0) this.note = 'YOU ARE LOSING HIM';
    if (this.lost > 8) this.fail('YOU LOST HIM');
  }

  scare(dt, p) {
    const fear = (p.slide > 4 && p.speed > 7 ? 11 : 0) + (p.speed * KMH > 115 ? 5 : 0);
    this.meter.value = Math.max(0, this.meter.value + (fear || -1.2) * dt);
    if (this.meter.value >= 100) this.finish();
  }

  survive() { this.sim.felony = Math.max(this.sim.felony, 60); }

  race(dt, p) {
    if (Math.hypot(p.x - this.objective.x, p.z - this.objective.z) > 10) return;
    this.stage++;
    if (this.stage === this.job.gates) return this.finish();
    this.leg(130, 260, 1.5);
    this.hint = `CHECKPOINT ${this.stage + 1}/${this.job.gates}`;
    this.sim.emit('gate');
  }

  // True once the car has been parked on the objective for a moment
  arrived(dt, p, hold) {
    if (Math.hypot(p.x - this.objective.x, p.z - this.objective.z) > 7) { this.wait = 0; return false; }
    if (p.speed > 4) { this.note = 'STOP HERE'; return false; }
    this.wait += dt;
    if (this.wait < hold) { this.note = 'WAIT'; return false; }
    this.wait = 0;
    return true;
  }

  courier(dt, p) {
    if (!this.arrived(dt, p, 0.4)) return;
    const stops = this.job.stops || 1;
    if (this.stage === stops) return this.finish();
    this.stage++;
    this.leg(230, 430, 12);
    this.hint = stops > 1 ? `DROP ${this.stage}/${stops}` : 'DELIVER THE PACKAGE';
    this.sim.emit('pickup');
  }

  getaway(dt, p) {
    const { sim } = this;
    if (this.stage && sim.chase) {
      if (Math.hypot(p.x - this.objective.x, p.z - this.objective.z) < 12) this.note = 'LOSE THE COPS FIRST';
      return;
    }
    if (!this.arrived(dt, p, this.stage ? 0.4 : 1.5)) return;
    if (this.stage) return this.finish();
    this.stage = 1;
    this.objective = this.spot(330, 560);
    this.hint = 'LOSE THE COPS, REACH THE SAFE HOUSE';
    sim.felony = Math.min(100, (this.job.heat || 55) + this.round * 10);
    sim.emit('alarm');
  }

  steal(dt, p) {
    const { sim } = this;
    if (this.stage) {
      this.meter = { label: 'CONDITION', value: Math.max(0, 100 - sim.damage / STEAL_LIMIT * 100) };
      if (sim.damage >= STEAL_LIMIT) return this.fail('TOO MANY SCRATCHES');
      if (this.arrived(dt, p, 0.4)) this.finish();
      return;
    }
    const c = this.parked;
    this.objective.x = c.x; this.objective.z = c.z;
    if (!this.arrived(dt, p, 0.8)) return;
    // Swap seats: your own car stays behind
    const mine = { model: p.model, color: p.color, x: p.x, z: p.z, h: p.h };
    Object.assign(p, { x: c.x, z: c.z, h: c.h, vx: 0, vz: 0, yaw: 0, color: c.color });
    p.setModel(c.model);
    Object.assign(c, { x: mine.x, z: mine.z, h: mine.h, vx: 0, vz: 0, color: mine.color });
    c.setModel(mine.model);
    sim.repair(100);
    sim.felony = Math.max(sim.felony, 20);
    this.stage = 1;
    this.objective = this.spot(330, 520);
    this.hint = 'DELIVER IT IN ONE PIECE';
    sim.emit('stolen');
  }

  // Put the player back where the job began, with a repaired car
  retry() {
    const { x, z, h } = this.origin;
    this.equip();
    this.sim.reset(x, z, h);
    this.start();
  }

  next() {
    this.sim.repair(60);
    this.start();
  }

  buy(model, price) {
    if (this.owned.includes(model) || this.money < price) return false;
    this.money -= price;
    this.owned.push(model);
    return true;
  }

  data() { return { index: this.index, money: this.money, owned: this.owned, car: this.car, paint: this.paint }; }
}
