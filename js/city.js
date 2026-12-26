// City layout. Streets are a graph whose topology is a grid (so every junction has
// up to four exits) but whose geometry is bent into an old European town: curved
// ring roads, a river with bridges, roundabouts, cobbled side streets and alleys.
// Pure data, no rendering. +x east, +z south, +y up; units are metres.

export const N = 12;                 // blocks per side
const PITCH = 84;
const RIVER = 7;                     // the row of blocks that is water
const AVENUE_COLS = [0, 3, 6, 9, 12], AVENUE_ROWS = [0, 4, 7, 8, 12];
const ROUNDABOUTS = [[3, 4], [9, 4], [6, 2], [6, 10]];
export const ISLAND = 6;             // roundabout island radius
export const RING = 11;              // radius of the lane around it
export const HUMP = 1.8;             // bridge height
export const WATER_Y = -2.6;

// Directions: 0 north, 1 east, 2 south, 3 west
const DI = [0, 1, 0, -1], DJ = [-1, 0, 1, 0];

export const ROAD = 0, WALK = 1, SOLID = 2, WATER = 3, BRIDGE = 4;

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const bilerp = (q, s, t) => lerp(lerp(q[0], q[1], s), lerp(q[3], q[2], s), t);

export function inside(pts, x, z) {
  // Convex polygon, clockwise on the map
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}

export const circle = (x, z, r, n = 10) => Array.from({ length: n }, (_, k) => {
  const a = k / n * Math.PI * 2;
  return [x + Math.cos(a) * r, z + Math.sin(a) * r];
});

// Rectangle from centre, forward unit vector and half sizes
export const rect = (x, z, ux, uz, along, across) =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [x + ux * along * s - uz * across * t, z + uz * along * s + ux * across * t]);

// ---------- Street graph ----------

function makeNodes(rng) {
  const nodes = [];
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, v = j / N * 2 - 1, R = N * PITCH / 2;
      // Halfway between a square and a disc: outer streets become ring roads
      const x = u * (0.5 + 0.5 * Math.sqrt(1 - v * v / 2)), z = v * (0.5 + 0.5 * Math.sqrt(1 - u * u / 2));
      nodes.push({
        id: nodes.length, i, j, out: [null, null, null, null], signals: false,
        round: ROUNDABOUTS.some(([a, b]) => a === i && b === j),
        x: x * R + 15 * Math.sin(v * 3.3 + 1) + 9 * Math.sin(v * 7 + u * 4) + (rng() - 0.5) * 12,
        z: z * R + 15 * Math.sin(u * 3.1 + 2) + 9 * Math.sin(u * 6 - v * 4) + (rng() - 0.5) * 12,
      });
    }
  }
  return nodes;
}

function makeEdges(nodes, rng) {
  const at = (i, j) => nodes[j * (N + 1) + i];
  const edges = [];
  for (const a of nodes) {
    for (const d of [1, 2]) {
      const i = a.i + DI[d], j = a.j + DJ[d];
      if (i > N || j > N) continue;
      const b = at(i, j);
      const main = d === 1 ? AVENUE_ROWS.includes(a.j) : AVENUE_COLS.includes(a.i);
      const crossing = d === 2 && a.j === RIVER;
      const e = { a, b, d, kind: main ? 'avenue' : 'street', w: main ? 8.5 : 6, walk: main ? 4 : 3, link: true };
      if (crossing) Object.assign(e, main ? { kind: 'bridge', walk: 1.5 } : { kind: 'none', w: 0, walk: 0, link: false });
      edges.push(e);
      const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
      a.out[d] = { e, to: b, ux, uz, len, h: Math.atan2(ux, -uz) };
      b.out[d + 2 & 3] = { e, to: a, ux: -ux, uz: -uz, len, h: Math.atan2(-ux, uz) };
    }
  }
  // Close some side streets to cars: they become narrow alleys, still wide enough to escape through
  const degree = n => n.out.filter(o => o && o.e.link).length;
  for (const e of edges) {
    if (e.kind !== 'street' || rng() > 0.4 || e.a.round || e.b.round) continue;
    if (degree(e.a) < 4 || degree(e.b) < 4) continue;
    Object.assign(e, { kind: 'alley', w: 3, walk: 0.8, link: false });
  }
  return edges;
}

// Corner of the area lying clockwise after exit s, pushed off each street by offset(edge)
function corner(n, s, offset) {
  let a = s, b = (s + 1) % 4;
  while (!n.out[a]) a = (a + 3) % 4;
  while (!n.out[b]) b = (b + 1) % 4;
  const p = n.out[a], q = n.out[b], oa = offset(p.e), ob = offset(q.e);
  const x1 = n.x - p.uz * oa, z1 = n.z + p.ux * oa, x2 = n.x + q.uz * ob, z2 = n.z - q.ux * ob;
  const D = p.ux * q.uz - p.uz * q.ux;
  if (Math.abs(D) < 0.25) return [(x1 + x2) / 2, (z1 + z2) / 2];
  const t = ((x2 - x1) * q.uz - (z2 - z1) * q.ux) / D;
  return [x1 + p.ux * t, z1 + p.uz * t];
}

const kerbOffset = e => e.w, wallOffset = e => e.w + e.walk;

// How far block corners are cut back at a junction
function chamfer(n, s) {
  const p = n.out[s], q = n.out[(s + 1) % 4];
  if (!p || !q || p.e.kind === 'none' || q.e.kind === 'none') return 0;
  if (n.round) return p.e.w < 8 || q.e.w < 8 ? 9.5 : 8.5;
  return p.e.kind === 'alley' || q.e.kind === 'alley' ? 1 : 3;
}

// Outline of a block, cut corners included. Sector seen from each corner node:
// top-left sees it to its south-east, and so on.
function outline(corners, offset) {
  const sectors = [1, 2, 3, 0];
  const quad = corners.map((n, k) => corner(n, sectors[k], offset));
  const pts = [];
  quad.forEach((p, k) => {
    const c = chamfer(corners[k], sectors[k]);
    for (const q of [quad[(k + 3) % 4], quad[(k + 1) % 4]]) {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      pts.push(lerp(p, q, Math.min(0.3, c / l)));
    }
  });
  return { quad, pts };
}

function measureJunctions(nodes) {
  for (const n of nodes) {
    n.plate = [];
    const sector = [0, 1, 2, 3].map(s => {
      const c = corner(n, s, kerbOffset), k = chamfer(n, s), p = n.out[s], q = n.out[(s + 1) % 4];
      return k ? [[c[0] + p.ux * k, c[1] + p.uz * k], [c[0] + q.ux * k, c[1] + q.uz * k]] : [c];
    });
    n.out.forEach((o, d) => {
      if (!o || o.e.kind === 'none') return;
      const along = p => (p[0] - n.x) * o.ux + (p[1] - n.z) * o.uz;
      o.cut = 0.3 + Math.max(o.e.kind === 'alley' ? 3 : 6, ...sector[d].map(along), ...sector[(d + 3) % 4].map(along));
    });
    // Junction outline, clockwise from north
    for (let d = 0; d < 4; d++) {
      const o = n.out[d];
      if (o?.cut) for (const s of [-1, 1]) n.plate.push([n.x + o.ux * o.cut - o.uz * o.e.w * s, n.z + o.uz * o.cut + o.ux * o.e.w * s]);
      n.plate.push(...sector[d]);
    }
    const links = n.out.filter(o => o && o.e.link);
    n.signals = !n.round && links.length > 2 && links.filter(o => o.e.w > 8).length > 2;
    n.radius = Math.max(...links.map(o => o.cut));
  }
}

// ---------- Blocks ----------

function makeBlocks(nodes, rng, add) {
  const at = (i, j) => nodes[j * (N + 1) + i];
  const blocks = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const corners = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const kerb = outline(corners, kerbOffset), wall = outline(corners, wallOffset);
      const c = bilerp(wall.quad, 0.5, 0.5);
      const b = { i, j, corners, kerb: kerb.pts, wall: wall.pts, quad: wall.quad, x: c[0], z: c[1], type: '', houses: [], trees: [], seed: Math.floor(rng() * 1e9) };
      blocks.push(b);
      const far = Math.hypot(i - (N - 1) / 2, j - (N - 1) / 2) / (N / 2), roll = rng();
      if (j === RIVER) b.type = 'river';
      else if (i === 5 && j === 5) b.type = 'cathedral';
      else if (i === 9 && j === 9) b.type = 'tower';
      else if (roll < 0.09) b.type = 'park';
      else if (roll < 0.17) b.type = 'square';
      else if (far > 0.95 && roll < 0.75) b.type = 'villas';
      else b.type = 'terrace';
      b.style = j < RIVER ? (far < 0.45 ? 'old' : 'grand') : far < 0.7 ? 'canal' : 'old';

      // Pavement loop for pedestrians, halfway between kerb and wall
      b.ring = b.kerb.map((p, k) => lerp(p, b.wall[k], 0.5));
      b.lengths = b.ring.map((p, k) => { const q = b.ring[(k + 1) % 8]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
      b.around = b.lengths.reduce((s, l) => s + l, 0);

      const [A, B] = [bilerp(b.quad, 0, 0.5), bilerp(b.quad, 1, 0.5)];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      b.ux = (B[0] - A[0]) / L; b.uz = (B[1] - A[1]) / L;
      const spot = (s, t) => bilerp(b.quad, s, t);
      const scatter = (count, fn) => { for (let k = 0; k < count; k++) fn(spot(0.1 + rng() * 0.8, 0.1 + rng() * 0.8)); };
      const clear = p => Math.hypot(p[0] - b.x, p[1] - b.z);

      if (b.type === 'river') add.solid(b.wall, true, WATER);
      else if (b.type === 'terrace') {
        add.solid(b.wall);
        for (let k = 0; k < 8; k++) { // pavement cafes
          if (rng() > 0.28 || b.lengths[k] < 14) continue;
          for (let m = 0; m < 3; m++) {
            const t = 0.3 + m * 0.18, p = lerp(lerp(b.kerb[k], b.kerb[(k + 1) % 8], t), lerp(b.wall[k], b.wall[(k + 1) % 8], t), 0.72);
            add.prop({ kind: 'table', x: p[0], z: p[1], h: rng() * 6, tone: k });
          }
        }
      } else if (b.type === 'cathedral') {
        b.church = { x: b.x, z: b.z, ux: b.ux, uz: b.uz };
        add.solid(rect(b.x, b.z, b.ux, b.uz, 15.5, 7.5));
        scatter(10, p => { if (clear(p) > 19) add.prop({ kind: 'table', x: p[0], z: p[1], h: rng() * 6, tone: 1 }); });
      } else if (b.type === 'tower') {
        for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          add.solid(rect(b.x + (b.ux * s - b.uz * t) * 8, b.z + (b.uz * s + b.ux * t) * 8, b.ux, b.uz, 1.6, 1.6));
        }
        scatter(9, p => { if (clear(p) > 17) add.tree(b, p, 0.9 + rng() * 0.6); });
      } else if (b.type === 'villas') {
        for (const s of [0.2, 0.5, 0.8]) for (const t of [0.2, 0.8]) {
          const p = spot(s, t);
          const h = { x: p[0], z: p[1], ux: b.ux, uz: b.uz, a: 4.6 + rng(), c: 4 + rng(), h: rng() < 0.4 ? 7.5 : 4.5, tint: Math.floor(rng() * 8) };
          b.houses.push(h);
          add.solid(rect(h.x, h.z, h.ux, h.uz, h.a, h.c));
        }
        for (const s of [0.35, 0.65]) add.tree(b, spot(s, 0.5), 0.8 + rng() * 0.4);
      } else if (b.type === 'park') {
        scatter(14, p => add.tree(b, p, 0.9 + rng() * 0.7));
      } else {
        b.fountain = true;
        add.solid(circle(b.x, b.z, 3.4, 8), true);
        scatter(12, p => { if (clear(p) > 7) add.prop({ kind: 'stall', x: p[0], z: p[1], h: Math.atan2(b.ux, -b.uz), tone: 0 }); });
      }
    }
  }
  return blocks;
}

// Buildings beyond the ring road, closing off the map
function makeRim(nodes, rng, add) {
  const at = (i, j) => nodes[j * (N + 1) + i];
  const rim = [];
  for (let k = 0; k < N; k++) {
    // a -> b runs so that the outside is on the right
    for (const [a, b, s] of [[at(k + 1, 0), at(k, 0), 0], [at(k, N), at(k + 1, N), 2], [at(0, k), at(0, k + 1), 3], [at(N, k + 1), at(N, k), 1]]) {
      const line = o => [corner(a, s, e => wallOffset(e) + o), corner(b, s, e => wallOffset(e) + o)];
      const [p, q] = line(0), [u, v] = line(12);
      const kerb = [corner(a, s, kerbOffset), corner(b, s, kerbOffset)];
      const [m, n] = line(20);
      const solid = inside([p, q, n, m], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2) ? [p, q, n, m] : [q, p, m, n];
      add.solid(solid);
      rim.push({ a, b, kerb, front: [p, q], back: [u, v], x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, style: rng() < 0.5 ? 'grand' : 'old', seed: Math.floor(rng() * 1e9) });
    }
  }
  return rim;
}

function furnishStreets(nodes, edges, rng, add) {
  for (const e of edges) {
    if (e.kind === 'none') continue;
    const o = e.a.out[e.d], back = e.b.out[e.d + 2 & 3];
    const from = o.cut + 3, to = o.len - back.cut - 3;
    const place = (t, off) => [e.a.x + o.ux * t - o.uz * off, e.a.z + o.uz * t + o.ux * off];
    if (e.kind === 'alley') {
      for (let k = 0; k < 6; k++) {
        const p = place(from + rng() * (to - from), (rng() - 0.5) * 3.6);
        add.prop({ kind: 'box', x: p[0], z: p[1], h: rng() * 3, tone: 0 });
      }
      continue;
    }
    const n = Math.max(1, Math.round((to - from) / 22));
    for (let k = 0; k <= n; k++) {
      for (const side of [-1, 1]) {
        const p = place(from + (to - from) * k / n, side * (e.w + 0.75));
        add.prop({ kind: 'lamp', x: p[0], z: p[1], h: o.h + (side > 0 ? -Math.PI / 2 : Math.PI / 2), tone: 0 });
        if (e.kind === 'avenue' && k < n) {
          const q = place(from + (to - from) * (k + 0.5) / n, side * (e.w + 1));
          add.tree(null, q, 0.85);
        }
      }
    }
  }
  for (const n of nodes) {
    if (!n.signals) continue;
    for (let d = 0; d < 4; d++) {
      const o = n.out[d + 2 & 3]; // traffic heading d arrives along this exit
      if (!o || !o.e.link) continue;
      const off = -(o.e.w + 0.8);
      add.prop({
        kind: 'signal', node: n, d, h: o.h + Math.PI, tone: 0,
        x: n.x + o.ux * (o.cut + 0.6) - o.uz * off, z: n.z + o.uz * (o.cut + 0.6) + o.ux * off,
      });
    }
  }
}

// ---------- Assembly ----------

const CELL = 24;

export function makeCity(seed = 1978) {
  const rng = makeRng(seed);
  const nodes = makeNodes(rng), edges = makeEdges(nodes, rng);
  measureJunctions(nodes);

  const city = { nodes, edges, solids: [], trees: [], props: [], cells: new Map() };
  const bucket = (x, z) => {
    const k = cellKey(x, z);
    if (!city.cells.has(k)) city.cells.set(k, { solids: [], trees: [], props: [] });
    return city.cells.get(k);
  };
  const add = {
    solid(pts, low = false, code = SOLID) { city.solids.push({ pts, low, code }); },
    tree(b, p, s) { const t = { x: p[0], z: p[1], s, block: b }; city.trees.push(t); if (b) b.trees.push(t); },
    prop(p) { city.props.push(Object.assign(p, { id: city.props.length, ox: p.x, oz: p.z, oh: p.h, y: 0, tilt: 0, down: false })); },
  };
  city.blocks = makeBlocks(nodes, rng, add);
  city.rim = makeRim(nodes, rng, add);
  for (const n of nodes) if (n.round) add.solid(circle(n.x, n.z, ISLAND, 12), true);
  furnishStreets(nodes, edges, rng, add);
  city.bridges = edges.filter(e => e.kind === 'bridge');

  // Spatial buckets: each solid is listed in every cell a car touching it could be in
  for (const s of city.solids) {
    const xs = s.pts.map(p => p[0]), zs = s.pts.map(p => p[1]);
    for (let x = Math.floor((Math.min(...xs) - 6) / CELL); x <= Math.floor((Math.max(...xs) + 6) / CELL); x++) {
      for (let z = Math.floor((Math.min(...zs) - 6) / CELL); z <= Math.floor((Math.max(...zs) + 6) / CELL); z++) {
        bucket(x * CELL + 1, z * CELL + 1).solids.push(s);
      }
    }
  }
  for (const kind of ['trees', 'props']) {
    for (const t of city[kind]) {
      const seen = new Set();
      for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
        const k = cellKey(t.x + dx, t.z + dz);
        if (!seen.has(k)) { seen.add(k); bucket(t.x + dx, t.z + dz)[kind].push(t); }
      }
    }
  }
  paintGround(city);
  city.dist = nodes.map(n => shortest(nodes, n));
  return city;
}

export const cellKey = (x, z) => Math.floor(x / CELL) + 1000 * Math.floor(z / CELL);
const EMPTY = { solids: [], trees: [], props: [] };
export const cellAt = (city, x, z) => city.cells.get(cellKey(x, z)) || EMPTY;

// One byte per square metre: what is the ground here?
function paintGround(city) {
  const xs = city.nodes.map(n => n.x), zs = city.nodes.map(n => n.z), pad = 45;
  const x0 = Math.floor(Math.min(...xs)) - pad, z0 = Math.floor(Math.min(...zs)) - pad;
  const w = Math.ceil(Math.max(...xs)) + pad - x0, h = Math.ceil(Math.max(...zs)) + pad - z0;
  const map = new Uint8Array(w * h).fill(SOLID);
  city.ground = { x0, z0, w, h, map };
  const fill = (pts, code) => {
    const px = pts.map(p => p[0]), pz = pts.map(p => p[1]);
    if (pts.reduce((s, p, k) => { const q = pts[(k + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0) pts = [...pts].reverse();
    for (let z = Math.floor(Math.min(...pz)); z <= Math.max(...pz); z++) {
      for (let x = Math.floor(Math.min(...px)); x <= Math.max(...px); x++) {
        if (inside(pts, x + 0.5, z + 0.5)) map[(z - z0) * w + x - x0] = code;
      }
    }
  };
  const xy = n => [n.x, n.z];
  for (const b of city.blocks) fill(b.corners.map(xy), ROAD);
  for (const r of city.rim) {
    fill([xy(r.a), xy(r.b), r.front[1], r.front[0]], WALK);
    fill([xy(r.a), xy(r.b), r.kerb[1], r.kerb[0]], ROAD);
  }
  for (const b of city.blocks) fill(b.kerb, WALK);
  for (const s of city.solids) fill(s.pts, s.code);
  for (const e of city.bridges) {
    const o = e.a.out[e.d], back = e.b.out[e.d + 2 & 3], L = o.len - back.cut, half = e.w + e.walk;
    const at = (t, k) => [e.a.x + o.ux * t - o.uz * k, e.a.z + o.uz * t + o.ux * k];
    fill([at(o.cut, -half), at(L, -half), at(L, half), at(o.cut, half)], BRIDGE);
  }
}

function shortest(nodes, from) {
  const dist = new Float32Array(nodes.length).fill(Infinity), open = new Set([from]);
  dist[from.id] = 0;
  while (open.size) {
    let n = null;
    for (const o of open) if (!n || dist[o.id] < dist[n.id]) n = o;
    open.delete(n);
    for (const o of n.out) {
      if (!o || !o.e.link || dist[n.id] + o.len >= dist[o.to.id]) continue;
      dist[o.to.id] = dist[n.id] + o.len;
      open.add(o.to);
    }
  }
  return dist;
}

// ---------- Queries ----------

export function groundCode(city, x, z) {
  const g = city.ground, i = Math.floor(x - g.x0), j = Math.floor(z - g.z0);
  return i < 0 || j < 0 || i >= g.w || j >= g.h ? SOLID : g.map[j * g.w + i];
}

export const solidAt = (city, x, z) => groundCode(city, x, z) === SOLID;

export function lineOfSight(city, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
  for (let k = 1; k < n; k++) {
    if (solidAt(city, ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false;
  }
  return true;
}

export const hump = t => HUMP * Math.sin(Math.PI * Math.max(0, Math.min(1, t))) ** 2;

export function groundY(city, x, z) {
  const code = groundCode(city, x, z);
  if (code === WALK) return 0.14;
  if (code !== BRIDGE) return 0;
  let best = 0, miss = 12;
  for (const e of city.bridges) {
    const o = e.a.out[e.d], dx = x - e.a.x, dz = z - e.a.z;
    const side = Math.abs(dx * o.uz - dz * o.ux);
    if (side >= miss) continue;
    miss = side;
    best = hump((dx * o.ux + dz * o.uz - o.cut) / (o.len - o.cut - e.b.out[e.d + 2 & 3].cut));
  }
  return best;
}

export function nearestNode(city, x, z) {
  let best = null, d = Infinity;
  for (const n of city.nodes) {
    const k = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (k < d) { d = k; best = n; }
  }
  return best;
}

// Rough driving distance between two points
export function routeLength(city, a, b) {
  const p = nearestNode(city, a.x, a.z), q = nearestNode(city, b.x, b.z);
  return Math.max(Math.hypot(a.x - b.x, a.z - b.z), city.dist[p.id][q.id]);
}

// Signal state for traffic heading d at a junction: 0 green, 1 yellow, 2 red
export function signal(n, d, time) {
  if (!n.signals) return 0;
  const t = (time + n.i * 3 + n.j * 5 + (d % 2 ? 10 : 0)) % 20;
  return t < 8 ? 0 : t < 10 ? 1 : 2;
}
