// Game simulation: car physics, traffic, police, pedestrians. No rendering, no DOM.
import { RING, ISLAND, cellAt, groundY, lineOfSight, nearestNode, signal } from './city.js';
import { CARS, TRAFFIC } from './cars.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const CIVILIANS = 24;
const PATROLS = 3;
export const KMH = 3.6;

export const DIFFICULTY = [
  { name: 'EASY', damage: 0.65, pace: 0.9, cops: 3, time: 1.25 },
  { name: 'NORMAL', damage: 1, pace: 1, cops: 4, time: 1 },
  { name: 'HARD', damage: 1.3, pace: 1.12, cops: 6, time: 0.85 },
];

export class Car {
  constructor(kind, model, color = 0) {
    this.kind = kind;       // 'player' | 'civil' | 'police' | 'target' | 'parked'
    this.color = color;
    this.mode = 'drive';    // 'lane' (on rails) | 'loose' (hit) | 'chase' | 'flee' | 'wreck' | 'drive'
    this.x = this.z = this.h = this.vx = this.vz = this.yaw = 0;
    this.steer = this.y = this.roll = this.pitch = this.vroll = this.vpitch = 0;
    this.slide = 0; this.throttle = 0; this.hp = 100;
    this.stuck = 0; this.reverse = 0; this.timer = 0;
    this.seg = null; this.t = 0; this.wp = null; this.sees = false;
    this.setModel(model);
  }
  setModel(model) {
    this.model = model;
    this.spec = CARS[model];
    this.max = this.spec.max;
    this.power = this.spec.power;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forward() { return this.vx * Math.sin(this.h) - this.vz * Math.cos(this.h); }
}

export class Sim {
  constructor(city, rng = Math.random) {
    this.city = city;
    this.rng = rng;
    this.time = 0;
    this.events = [];
    this.difficulty = DIFFICULTY[1];
    this.player = new Car('player', 'vespera');
    this.home();
  }

  emit(t, data) { this.events.push({ t, ...data }); }

  // Start of every session: an avenue near the centre
  home() {
    const n = this.city.nodes.find(q => q.i === 3 && q.j === 6), o = n.out[0];
    const r = o.e.w / 2, t = o.len * 0.35;
    this.reset(n.x + o.ux * t - o.uz * r, n.z + o.uz * t + o.ux * r, o.h);
  }

  reset(x, z, h) {
    const p = this.player;
    Object.assign(p, {
      x, z, h, vx: 0, vz: 0, yaw: 0, steer: 0, roll: 0, pitch: 0, vroll: 0, vpitch: 0,
      slide: 0, throttle: 0, wp: null, run: null, reverse: 0, stuck: 0, y: groundY(this.city, x, z),
    });
    this.damage = 0;
    this.dents = { front: 0, rear: 0, left: 0, right: 0 };
    this.felony = 0;
    this.chase = false;
    this.seen = false;
    this.unseen = 0;
    this.lastSeen = { x, z };
    this.bust = 0;
    this.busted = false;
    this.junction = null;
    this.crimeCooldown = 0;
    this.senseTimer = 0;
    this.spawnTimer = 0;
    this.target = null;
    this.cars = [p];
    for (let k = 0; k < CIVILIANS; k++) {
      const c = k < PATROLS ? new Car('police', 'police') : new Car('civil', TRAFFIC[k % TRAFFIC.length], 1 + (k * 5 + (k >> 2)) % 6);
      if (this.place(c, 35, 260)) this.cars.push(c);
    }
    this.peds = [];
    for (let k = 0; k < 28; k++) this.peds.push(this.placePed({ color: k % 4 }, 10));
  }

  // ---------- Spawning ----------

  place(c, min, max) {
    const { nodes } = this.city;
    for (let tries = 0; tries < 80; tries++) {
      const n = nodes[Math.floor(this.rng() * nodes.length)], d = Math.floor(this.rng() * 4), o = n.out[d];
      if (!o || !o.e.link || (c.model === 'bus' && o.e.w < 8)) continue;
      const seg = this.straight(n, d);
      const t = this.rng() * seg.len * 0.8, x = seg.pts[0][0] + o.ux * t, z = seg.pts[0][1] + o.uz * t;
      const dist = Math.hypot(x - this.player.x, z - this.player.z);
      if (dist < min || dist > max) continue;
      if (this.cars.some(q => q !== c && Math.hypot(q.x - x, q.z - z) < 14)) continue;
      Object.assign(c, {
        mode: 'lane', seg, t, x, z, h: o.h, v: 9, vx: o.ux * 9, vz: o.uz * 9, y: groundY(this.city, x, z),
        yaw: 0, hp: 100, stuck: 0, reverse: 0, timer: 0, roll: 0, pitch: 0, wp: null, daze: 0,
      });
      return true;
    }
    return false;
  }

  placePed(p, min = 40) {
    const near = this.city.blocks.filter(b => b.type !== 'river' && Math.hypot(b.x - this.player.x, b.z - this.player.z) < 125);
    const all = near.length ? near : this.city.blocks;
    for (let tries = 0; tries < 12; tries++) {
      p.block = all[Math.floor(this.rng() * all.length)];
      Object.assign(p, { s: this.rng() * p.block.around, dir: this.rng() < 0.5 ? 1 : -1, ox: 0, oz: 0, tx: 0, tz: 0, hop: 0, panic: 0 });
      this.walk(p);
      if (Math.hypot(p.x - this.player.x, p.z - this.player.z) > min) break;
    }
    return p;
  }

  walk(p) {
    const { ring, lengths, around } = p.block;
    let s = ((p.s % around) + around) % around, k = 0;
    while (k < 7 && s > lengths[k]) s -= lengths[k++];
    const a = ring[k], b = ring[(k + 1) % 8], u = lengths[k] ? s / lengths[k] : 0;
    p.x = a[0] + (b[0] - a[0]) * u + p.ox;
    p.z = a[1] + (b[1] - a[1]) * u + p.oz;
    p.h = Math.atan2(b[0] - a[0], -(b[1] - a[1])) + (p.dir < 0 ? Math.PI : 0);
  }

  // ---------- Traffic rails: polylines along the lanes ----------

  path(pts, extra) {
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    return { pts, cum, len: cum[cum.length - 1], ...extra };
  }

  straight(n, d) {
    const o = n.out[d], to = o.to, back = to.out[d + 2 & 3], lane = o.e.w / 2;
    const at = t => [n.x + o.ux * t - o.uz * lane, n.z + o.uz * t + o.ux * lane];
    return this.path([at(o.cut + 1), at(o.len - back.cut - 4.8)], { turn: false, d, node: to });
  }

  curve(s, big) {
    const n = s.node;
    let options = [s.d, s.d, (s.d + 1) % 4, (s.d + 3) % 4].filter(q => n.out[q]?.e.link);
    if (big && options.some(q => n.out[q].e.w > 8)) options = options.filter(q => n.out[q].e.w > 8);
    const d2 = options[Math.floor(this.rng() * options.length)];
    const next = this.straight(n, d2);
    const p = s.pts[s.pts.length - 1], q = next.pts[0], pts = [p];
    if (n.round) {
      // Anticlockwise around the island (right-hand traffic)
      const a0 = Math.atan2(p[1] - n.z, p[0] - n.x), a1 = Math.atan2(q[1] - n.z, q[0] - n.x);
      const sweep = ((a0 - a1) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const from = Math.min(0.45, sweep / 2), to = sweep - from, steps = Math.max(1, Math.ceil((to - from) / 0.3));
      for (let k = 0; k <= steps; k++) {
        const a = a0 - from - (to - from) * k / steps;
        pts.push([n.x + Math.cos(a) * RING, n.z + Math.sin(a) * RING]);
      }
      pts.push(q);
    } else {
      const back = n.out[s.d + 2 & 3], u = [-back.ux, -back.uz], v = [n.out[d2].ux, n.out[d2].uz];
      const D = u[0] * v[1] - u[1] * v[0];
      let m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (Math.abs(D) > 0.3) {
        const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / D;
        if (t > 0 && t < 40) m = [p[0] + u[0] * t, p[1] + u[1] * t];
      }
      for (let k = 1; k <= 8; k++) {
        const a = k / 8, w = 1 - a;
        pts.push([w * w * p[0] + 2 * w * a * m[0] + a * a * q[0], w * w * p[1] + 2 * w * a * m[1] + a * a * q[1]]);
      }
    }
    return this.path(pts, { turn: true, d: s.d, straight: d2 === s.d, node: n, next });
  }

  stepLane(c, dt) {
    const s = c.seg;
    const cruise = c.kind === 'target' ? 14 : c.kind === 'police' ? 12 : c.model === 'bus' ? 9 : 11;
    let want = cruise;
    if (!s.turn) {
      const left = s.len - c.t, light = signal(s.node, s.d, this.time);
      if (light === 2 || (light === 1 && left > 12)) want = Math.min(want, Math.sqrt(Math.max(0, 10 * (left - 0.5))));
      else want = Math.min(want, Math.sqrt(64 + 8 * left)); // ease off before any junction
    } else want = s.straight ? cruise - 1 : 7;

    const fx = Math.sin(c.h), fz = -Math.cos(c.h), nose = c.spec.half;
    for (const o of this.cars) {
      if (o === c) continue;
      const dx = o.x - c.x, dz = o.z - c.z, ahead = dx * fx + dz * fz, gap = nose + o.spec.half + 1.2;
      if (ahead < 1 || ahead > gap + c.v) continue;
      if (Math.abs(dx * fz - dz * fx) > 1.9) continue;
      if (c.stuck > 6 && o.mode === 'lane') continue; // break junction gridlock
      if (o === this.player && c.stuck > 1.5 && c.stuck < 1.5 + dt * 1.5) this.emit('horn', { x: c.x, z: c.z });
      want = Math.min(want, Math.max(0, (ahead - gap) * 1.5));
    }
    c.v += clamp(want - c.v, -14 * dt, 5 * dt);
    c.stuck = c.v < 0.5 ? c.stuck + dt : 0;
    c.throttle = want < c.v - 0.2 ? -1 : 0;
    c.t += c.v * dt;
    if (c.t >= s.len) {
      c.t -= s.len;
      c.seg = s.turn ? s.next : this.curve(s, c.model === 'bus');
    }

    const q = c.seg, px = c.x, pz = c.z;
    let k = 0;
    while (k < q.pts.length - 2 && c.t > q.cum[k + 1]) k++;
    const a = q.pts[k], b = q.pts[k + 1], u = (c.t - q.cum[k]) / (q.cum[k + 1] - q.cum[k] || 1);
    c.x = a[0] + (b[0] - a[0]) * u;
    c.z = a[1] + (b[1] - a[1]) * u;
    c.h = wrap(c.h + wrap(Math.atan2(b[0] - a[0], -(b[1] - a[1])) - c.h) * Math.min(1, 9 * dt));
    c.vx = (c.x - px) / dt; c.vz = (c.z - pz) / dt;
    c.y += (groundY(this.city, c.x, c.z) - c.y) * Math.min(1, 14 * dt);
  }

  // ---------- Physics ----------

  drive(c, dt, throttle, steer, handbrake) {
    const sin = Math.sin(c.h), cos = Math.cos(c.h);
    let vf = c.vx * sin - c.vz * cos, vl = c.vx * cos + c.vz * sin;
    const before = vf;
    c.steer += clamp(steer - c.steer, -6 * dt, 6 * dt);
    c.throttle = throttle;

    if (throttle > 0) vf += (vf < 0 ? 24 : c.power * Math.max(0, 1 - vf / c.max)) * throttle * dt;
    else if (throttle < 0) vf += (vf > 0.5 ? 25 : 9 * Math.max(0, 1 + vf / 13)) * throttle * dt;
    else { const drag = Math.abs(vf) < 7 ? 5 : 2.2; vf -= clamp(vf, -drag * dt, drag * dt); }
    if (handbrake) vf -= clamp(vf, -9 * dt, 9 * dt);

    // Tyres: grip fades once the car is already sliding, which gives long drifts
    const sliding = Math.abs(vl);
    const grip = (handbrake ? 1.1 : sliding > 5 ? 2.6 : 7) * c.spec.grip;
    const kept = vl * Math.exp(-grip * dt);
    vf += Math.sign(vf) * Math.abs(vl - kept) * 0.25;
    vl = kept;
    c.slide = sliding;

    const turn = clamp(vf / 7, -1, 1) * (2.5 / (1 + Math.abs(vf) / 24)) * (handbrake ? 1.45 : 1) * c.spec.turn;
    c.yaw += (c.steer * turn - c.yaw) * Math.min(1, (handbrake ? 5 : 8) * dt);
    c.h = wrap(c.h + c.yaw * dt);
    c.vx = vf * sin + vl * cos;
    c.vz = -vf * cos + vl * sin;
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    this.suspension(c, dt, (vf - before) / dt, c.yaw * vf);
  }

  suspension(c, dt, accel, lateral) {
    // Soft springs: the body leans in corners and squats under power
    const roll = clamp(-lateral * 0.006, -0.16, 0.16), pitch = clamp(accel * 0.005, -0.1, 0.08);
    c.vroll += ((roll - c.roll) * 90 - c.vroll * 8) * dt;
    c.vpitch += ((pitch - c.pitch) * 90 - c.vpitch * 8) * dt;
    c.roll += c.vroll * dt;
    c.pitch += c.vpitch * dt;
    c.y += (groundY(this.city, c.x, c.z) - c.y) * Math.min(1, 14 * dt);
  }

  hitWorld(c) {
    const r = c.spec.radius;
    for (const k of c.spec.circles) {
      const fx = Math.sin(c.h), fz = -Math.cos(c.h);
      let px = c.x + fx * k, pz = c.z + fz * k;
      const push = (nx, nz, pen) => {
        c.x += nx * pen; c.z += nz * pen;
        px += nx * pen; pz += nz * pen;
        const vn = c.vx * nx + c.vz * nz;
        if (vn >= 0) return;
        c.vx -= nx * vn * 1.25; c.vz -= nz * vn * 1.25;
        c.yaw += clamp((-nx * fz + nz * fx) * k * -vn * 0.12, -2, 2);
        this.impact(c, -vn, px - nx * r, pz - nz * r);
      };
      const cell = cellAt(this.city, px, pz);
      for (const { pts } of cell.solids) {
        // Signed distance to a convex polygon, clockwise on the map
        let best = Infinity, bx = 0, bz = 0, face = -Infinity, fnx = 0, fnz = 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez);
          if (l < 0.01) continue;
          const nx = ez / l, nz = -ex / l, d = (px - a[0]) * nx + (pz - a[1]) * nz;
          if (d > face) { face = d; fnx = nx; fnz = nz; }
          const t = clamp(((px - a[0]) * ex + (pz - a[1]) * ez) / (l * l), 0, 1);
          const qx = px - a[0] - ex * t, qz = pz - a[1] - ez * t, q = Math.hypot(qx, qz);
          if (q < best) { best = q; bx = qx; bz = qz; }
        }
        if (face >= r) continue;
        if (face <= 0) push(fnx, fnz, r - face);
        else if (best < r && best > 0.001) push(bx / best, bz / best, r - best);
      }
      for (const t of cell.trees) {
        const dx = px - t.x, dz = pz - t.z, d = Math.hypot(dx, dz);
        if (d < r + 0.3 && d > 0.001) push(dx / d, dz / d, r + 0.3 - d);
      }
    }
  }

  // x, z is the point of contact, so the damage shows on the right panel
  hurt(amount, x, z) {
    const p = this.player, hit = amount * p.spec.armor * this.difficulty.damage;
    this.damage = Math.min(100, this.damage + hit);
    const dx = x - p.x, dz = z - p.z, sin = Math.sin(p.h), cos = Math.cos(p.h);
    const along = (dx * sin - dz * cos) / p.spec.half, across = (dx * cos + dz * sin) / p.spec.wide;
    const side = Math.abs(along) > Math.abs(across) * 0.8 ? (along > 0 ? 'front' : 'rear') : across > 0 ? 'right' : 'left';
    this.dents[side] = Math.min(100, this.dents[side] + hit * 2);
  }

  repair(amount) {
    const left = this.damage ? Math.max(0, this.damage - amount) / this.damage : 0;
    this.damage *= left;
    for (const k in this.dents) this.dents[k] *= left;
  }

  impact(c, v, x, z) {
    if (v < 3) return;
    if (Math.hypot(x - this.player.x, z - this.player.z) < 60) this.emit('crash', { v, x, z, own: c === this.player });
    if (c === this.player) this.hurt(Math.max(0, v - 5) * 0.8, x, z);
    else c.hp -= Math.max(0, v - 5) * 2.4;
  }

  hitCars() {
    const cars = this.cars;
    for (let a = 0; a < cars.length; a++) {
      for (let b = a + 1; b < cars.length; b++) {
        const A = cars[a], B = cars[b];
        if (A.mode === 'lane' && B.mode === 'lane') continue;
        const reach = A.spec.half + B.spec.half + 0.5;
        if (Math.abs(A.x - B.x) > reach || Math.abs(A.z - B.z) > reach) continue;
        this.hitPair(A, B);
      }
    }
  }

  hitPair(A, B) {
    const ax = Math.sin(A.h), az = -Math.cos(A.h), bx = Math.sin(B.h), bz = -Math.cos(B.h);
    const reach = A.spec.radius + B.spec.radius, ma = A.spec.mass, mb = B.spec.mass, share = mb / (ma + mb);
    for (const ka of A.spec.circles) {
      for (const kb of B.spec.circles) {
        const x1 = A.x + ax * ka, z1 = A.z + az * ka, x2 = B.x + bx * kb, z2 = B.z + bz * kb;
        const dx = x2 - x1, dz = z2 - z1, d = Math.hypot(dx, dz);
        if (d >= reach || d < 0.001) continue;
        const nx = dx / d, nz = dz / d, pen = reach - d;
        A.x -= nx * pen * share; A.z -= nz * pen * share;
        B.x += nx * pen * (1 - share); B.z += nz * pen * (1 - share);
        for (const c of [A, B]) if (c.mode === 'lane') { c.mode = 'loose'; c.timer = 0; }
        const va = A.vx * nx + A.vz * nz, vb = B.vx * nx + B.vz * nz, rel = va - vb;
        if (rel <= 0) continue;
        const j = rel * 1.3 / (1 / ma + 1 / mb), ja = j / ma, jb = j / mb;
        A.vx -= nx * ja; A.vz -= nz * ja; B.vx += nx * jb; B.vz += nz * jb;
        A.yaw += clamp((nx * az - nz * ax) * ka * ja * 0.12, -2.5, 2.5);
        B.yaw += clamp((-nx * bz + nz * bx) * kb * jb * 0.12, -2.5, 2.5);
        if (rel < 3) continue;
        const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
        const own = A === this.player || B === this.player;
        if (Math.hypot(mx - this.player.x, mz - this.player.z) < 60) this.emit('crash', { v: rel, x: mx, z: mz, own });
        for (const [c, o, weight] of [[A, B, 2 * share], [B, A, 2 * (1 - share)]]) {
          if (c === this.player) {
            // One shunt is many contact frames; only the first one hurts
            if (this.time - (o.lastHit ?? -9) > 0.8) this.hurt(Math.max(0, rel - 5) * (o.kind === 'police' ? 0.25 : 0.4) * weight, mx, mz);
            o.lastHit = this.time;
            if (o.kind === 'police') {
              o.daze = 1.8; // the cop needs a moment to recover from the hit
              // Only blame the player when the player was the one doing the ramming
              const mine = c === A ? va : -vb, theirs = c === A ? -vb : va;
              if (mine > theirs) this.crime(10, 'RAMMED A COP', true);
            } else if (o.kind === 'civil') this.crime(9, 'HIT A CAR');
          } else if (c.kind !== 'police' || o.kind !== 'police') {
            c.hp -= Math.max(0, rel - 3) * (c.kind === 'target' ? 2 : 2.6) * weight;
          }
        }
      }
    }
  }

  hitProps(c) {
    if (c.speed < 1.5) return;
    const fx = Math.sin(c.h), fz = -Math.cos(c.h);
    for (const p of cellAt(this.city, c.x, c.z).props) {
      if (p.down) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      if (Math.abs(dx * fx + dz * fz) > c.spec.half + 0.4 || Math.abs(dx * fz - dz * fx) > c.spec.wide + 0.35) continue;
      const heavy = p.kind === 'lamp' || p.kind === 'signal';
      const k = heavy ? 0.9 : 0.985;
      Object.assign(p, {
        down: true, spin: (this.rng() - 0.5) * 9, vy: 2 + this.rng() * c.speed * 0.18,
        vx: c.vx * 0.9 + (this.rng() - 0.5) * 4, vz: c.vz * 0.9 + (this.rng() - 0.5) * 4,
      });
      c.vx *= k; c.vz *= k;
      if (c === this.player) {
        if (heavy) this.hurt(1.5, p.x, p.z);
        this.emit('prop', { kind: p.kind, x: p.x, z: p.z });
      }
      (this.flying ||= new Set()).add(p);
    }
  }

  stepProps(dt) {
    if (!this.flying) return;
    for (const p of this.flying) {
      const g = groundY(this.city, p.x, p.z);
      p.vy -= 20 * dt;
      p.y += p.vy * dt;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.h += p.spin * dt;
      p.tilt = Math.min(Math.PI / 2, p.tilt + 5 * dt);
      if (p.y < g) { p.y = g; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.6; }
      // Put it back once nobody is around to notice
      if (Math.hypot(p.ox - this.player.x, p.oz - this.player.z) > 200) {
        Object.assign(p, { x: p.ox, z: p.oz, h: p.oh, y: 0, tilt: 0, down: false });
        this.flying.delete(p);
      }
    }
  }

  // Threading past traffic at speed
  nearMisses() {
    const p = this.player;
    if (p.speed < 14) return;
    for (const c of this.cars) {
      if (c === p || c.mode === 'wreck' || this.time - (c.passed ?? -9) < 4 || this.time - (c.lastHit ?? -9) < 2) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < c.spec.radius + 2.6 + (c.spec.half - 2) && Math.hypot(c.vx - p.vx, c.vz - p.vz) > 11) {
        c.passed = this.time;
        this.emit('nearmiss');
      }
    }
  }

  // ---------- Navigation shared by police, targets and the test bot ----------

  steerTo(c, dt, x, z, cruise) {
    if (c.reverse > 0) {
      c.reverse -= dt;
      this.drive(c, dt, -1, c.reverseSteer, false);
      return;
    }
    // Go around roundabout islands, keeping them on the left
    const n = nearestNode(this.city, c.x, c.z);
    if (n.round) {
      const l = Math.hypot(x - c.x, z - c.z) || 1, ux = (x - c.x) / l, uz = (z - c.z) / l;
      const along = (n.x - c.x) * ux + (n.z - c.z) * uz, off = Math.abs((n.x - c.x) * uz - (n.z - c.z) * ux);
      if (along > -2 && along < Math.min(45, l + ISLAND) && off < ISLAND + 2.5) {
        x = n.x - uz * (RING + 0.5); z = n.z + ux * (RING + 0.5);
        cruise = Math.min(cruise, 15);
      }
    }
    const diff = wrap(Math.atan2(x - c.x, -(z - c.z)) - c.h);
    const limit = Math.min(cruise, Math.abs(diff) > 0.9 ? 8 : Math.abs(diff) > 0.45 ? 15 : cruise);
    const v = c.forward;
    this.drive(c, dt, v < limit ? 1 : v > limit + 3 ? -1 : 0, clamp(diff * 2.4, -1, 1), Math.abs(diff) > 1.3 && v > 11);
    c.stuck = c.speed < 1.2 ? c.stuck + dt : 0;
    if (c.stuck > 1.1) {
      c.stuck = 0; c.reverse = 1.2;
      c.reverseSteer = diff > 0 ? -1 : 1;
    }
  }

  // Follow the streets towards a point; go straight at it once visible
  navigate(c, dt, x, z, cruise, visible) {
    if (visible) { c.wp = null; this.steerTo(c, dt, x, z, cruise); return; }
    const goal = nearestNode(this.city, x, z), cost = this.city.dist[goal.id];
    if (!c.wp) c.wp = this.entry(c, cost);
    let d = Math.hypot(c.wp.x - c.x, c.wp.z - c.z);
    if (d < (c.wp.round ? 19 : 10)) {
      let best = null, score = Infinity;
      for (const o of c.wp.out) {
        if (!o || !o.e.link) continue;
        const s = c.wp === goal ? Math.hypot(o.to.x - x, o.to.z - z) : o.len + cost[o.to.id];
        if (s < score) { score = s; best = o.to; }
      }
      c.wp = best;
      d = Math.hypot(c.wp.x - c.x, c.wp.z - c.z);
    }
    this.steerTo(c, dt, c.wp.x, c.wp.z, Math.min(cruise, 13 + d * 0.5));
  }

  // The junction to join the street network at
  entry(c, cost) {
    let best = null, score = Infinity;
    for (const n of this.city.nodes) {
      const d = Math.hypot(n.x - c.x, n.z - c.z);
      if (d > 150) continue;
      let s = d + cost[n.id];
      if (!lineOfSight(this.city, c.x, c.z, n.x, n.z)) s += 500;
      if (s < score) { score = s; best = n; }
    }
    return best || nearestNode(this.city, c.x, c.z);
  }

  // ---------- Target car ----------

  spawnTarget(flee, model) {
    const c = new Car('target', model, 7);
    this.place(c, 45, 110) || this.place(c, 40, 260) || this.place(c, 0, Infinity);
    if (flee) { c.mode = 'flee'; c.max = 33; c.power = 10; }
    this.cars.push(c);
    this.target = c;
    return c;
  }

  stepFlee(c, dt) {
    if (!c.wp) { c.wp = c.seg.node; c.from = null; }
    if (Math.hypot(c.wp.x - c.x, c.wp.z - c.z) < (c.wp.round ? 19 : 11)) {
      let best = null, score = -Infinity;
      for (const o of c.wp.out) {
        if (!o || !o.e.link || o.to === c.from) continue;
        const s = Math.hypot(o.to.x - this.player.x, o.to.z - this.player.z) + this.rng() * 70;
        if (s > score) { score = s; best = o.to; }
      }
      c.from = c.wp; c.wp = best;
    }
    const d = Math.hypot(c.wp.x - c.x, c.wp.z - c.z);
    this.steerTo(c, dt, c.wp.x, c.wp.z, Math.min(31, 13 + d * 0.5));
  }

  // ---------- Police ----------

  crime(amount, text, always) {
    if (this.crimeCooldown > 0 || !(always || this.seen)) return;
    this.felony = Math.min(100, this.felony + amount);
    this.crimeCooldown = 1.2;
    this.emit('crime', { text });
  }

  stepLaw(dt) {
    const p = this.player;
    this.crimeCooldown -= dt;
    this.senseTimer -= dt;
    if (this.senseTimer <= 0) {
      this.senseTimer = 0.2;
      this.seen = false;
      for (const c of this.cars) {
        if (c.kind !== 'police' || c.mode === 'wreck') continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        c.sees = d < (this.chase ? 95 : 65) && lineOfSight(this.city, c.x, c.z, p.x, p.z);
        this.seen ||= c.sees;
      }
    }
    if (this.seen) { this.unseen = 0; this.lastSeen = { x: p.x, z: p.z }; } else {
      this.unseen += dt;
      // A fresh call goes out with the exact address
      if (this.unseen < 0) this.lastSeen = { x: p.x, z: p.z };
    }
    if (this.unseen > 5) this.felony = Math.max(0, this.felony - 7 * dt);
    if (this.seen && this.felony < 60 && p.speed * KMH > 95) this.felony = Math.min(100, this.felony + 5 * dt);

    const n = nearestNode(this.city, p.x, p.z);
    const inside = Math.hypot(p.x - n.x, p.z - n.z) < 8 ? n : null;
    if (inside && inside !== this.junction && n.signals && p.speed > 4) {
      let d = 0, best = -Infinity;
      n.out.forEach((o, k) => {
        const s = o && o.e.link ? -(p.vx * o.ux + p.vz * o.uz) : -Infinity;
        if (s > best) { best = s; d = k + 2 & 3; }
      });
      if (signal(n, d, this.time) === 2) this.crime(8, 'RAN A RED LIGHT');
    }
    this.junction = inside;

    if (!this.chase && this.felony >= 12) { this.chase = true; this.unseen = -8; this.lastSeen = { x: p.x, z: p.z }; this.emit('chase'); }
    if (this.chase && this.felony <= 0) { this.chase = false; this.emit('escaped'); }

    const active = this.cars.filter(c => c.kind === 'police' && c.mode === 'chase');
    if (this.chase) {
      for (const c of this.cars) {
        if (c.kind === 'police' && c.sees && (c.mode === 'lane' || c.mode === 'loose')) this.pursue(c);
      }
      this.spawnTimer -= dt;
      const wanted = Math.min(this.difficulty.cops, 1 + Math.floor(this.felony / 28));
      if (active.length < wanted && this.spawnTimer <= 0 && this.felony > 10) {
        this.spawnTimer = 0.5;
        const spare = this.cars.find(c => c.kind === 'police' && c.mode === 'lane' && !c.sees);
        const c = spare || new Car('police', 'police');
        if (this.place(c, 75, 150)) {
          this.spawnTimer = 5;
          if (!spare) this.cars.push(c);
          this.pursue(c);
        }
      }
    }

    // Boxed in and stopped: busted
    const cop = active.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 7.5);
    this.bust = this.chase && cop && p.speed < 1.8 ? this.bust + dt : Math.max(0, this.bust - 2 * dt);
    if (this.bust > 3) this.busted = true;
  }

  pursue(c) { c.mode = 'chase'; c.wp = null; c.stuck = 0; }

  stepChase(c, dt) {
    const p = this.player, d = Math.hypot(p.x - c.x, p.z - c.z);
    if (!this.chase) {
      // Chase is over: return to patrol somewhere out of sight
      if (d > 90 && !c.sees && this.place(c, 110, 280)) return;
      this.drive(c, dt, 0, 0, true);
      return;
    }
    if (d > 230) { if (this.place(c, 100, 170)) this.pursue(c); return; }
    if (d < 9 && (p.speed < 3 || (p.throttle === 0 && p.speed < 9))) { this.drive(c, dt, 0, 0, true); return; }
    if (c.daze > 0) { c.daze -= dt; this.drive(c, dt, 0, 0, false); return; }
    if (!this.seen) {
      // Nobody has eyes on the player: search around the last known position
      if (Math.hypot(c.x - this.lastSeen.x, c.z - this.lastSeen.z) < 22) {
        const near = this.city.nodes.filter(n => Math.hypot(n.x - c.x, n.z - c.z) < 200);
        const n = near[Math.floor(this.rng() * near.length)];
        this.lastSeen = { x: n.x, z: n.z };
      }
      this.navigate(c, dt, this.lastSeen.x, this.lastSeen.z, 24, false);
      return;
    }
    // Close in hard, but ease off near a slow car so it gets boxed in, not flattened
    const lead = Math.min(1, d / 40) * 0.6;
    const cruise = Math.min((27 + this.felony * 0.1) * this.difficulty.pace, p.speed + 4 + Math.max(0, d - 8) * 0.6);
    this.navigate(c, dt, p.x + p.vx * lead, p.z + p.vz * lead, cruise, c.sees);
  }

  // ---------- Pedestrians ----------

  stepPed(p, dt) {
    const c = this.player, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (d > 135) { this.placePed(p); return; }
    if (d < 5 + c.speed * 0.5 && c.speed > 3 && dx * c.vx + dz * c.vz > -2) {
      if (p.panic <= 0 && d < 14) this.emit('scream', { x: p.x, z: p.z });
      p.panic = 1.5;
      // Leap sideways out of the car's path
      const side = Math.sign(dx * -c.vz + dz * c.vx) || 1;
      p.tx = -c.vz / c.speed * side * 3.2; p.tz = c.vx / c.speed * side * 3.2;
    }
    p.panic -= dt;
    const leap = p.panic > 0, k = Math.min(1, (leap ? 9 : 1.2) * dt);
    p.ox += ((leap ? p.tx : 0) - p.ox) * k;
    p.oz += ((leap ? p.tz : 0) - p.oz) * k;
    p.hop = leap ? Math.abs(Math.sin(p.panic * 9)) * 0.35 : 0;
    p.s += p.dir * (leap ? 4 : 1.3) * dt;
    this.walk(p);
  }

  // ---------- Main step ----------

  step(dt, input) {
    this.time += dt;
    const p = this.player;
    if (input) this.drive(p, dt, input.throttle, input.steer, input.handbrake);
    for (const c of this.cars) {
      if (c === p) continue;
      if (c.hp <= 0 && c.mode !== 'wreck' && c.mode !== 'lane') {
        c.mode = 'wreck'; c.timer = 0;
        if (c.kind === 'police') this.spawnTimer = 9;
        this.emit('wreck', { x: c.x, z: c.z, kind: c.kind });
      }
      if (c.mode === 'lane') this.stepLane(c, dt);
      else if (c.mode === 'chase') this.stepChase(c, dt);
      else if (c.mode === 'flee') this.stepFlee(c, dt);
      else this.drive(c, dt, 0, 0, true);

      const d = Math.hypot(c.x - p.x, c.z - p.z);
      c.timer += dt;
      const lost = d > 290 || (d > 80 && (c.mode === 'loose' || c.mode === 'wreck') && c.timer > 4) || (d > 90 && c.mode === 'lane' && c.stuck > 14);
      if (lost && (c.kind === 'civil' || c.kind === 'police') && c.mode !== 'chase') this.place(c, 110, 270);
    }
    for (const c of this.cars) {
      if (c.mode === 'lane') continue;
      this.hitWorld(c);
      this.hitProps(c);
    }
    this.hitCars();
    this.nearMisses();
    this.stepProps(dt);
    for (const q of this.peds) this.stepPed(q, dt);
    this.stepLaw(dt);
  }
}
