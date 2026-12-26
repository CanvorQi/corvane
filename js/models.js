// Geometry: the static city plus small meshes for cars, props and people.
import { HUMP, ISLAND, WATER_Y, bilerp, circle, hump, makeRng, rect } from './city.js';
import { T } from './textures.js';
import { STRIDE } from './gl.js';

const PASTEL = [
  [0.96, 0.84, 0.6], [0.94, 0.72, 0.56], [0.88, 0.58, 0.46], [0.97, 0.92, 0.8],
  [0.72, 0.8, 0.78], [0.94, 0.78, 0.74], [0.8, 0.84, 0.66], [0.98, 0.88, 0.7],
];
const LIMESTONE = [[1, 0.96, 0.86], [0.96, 0.92, 0.84], [1, 0.93, 0.8], [0.93, 0.9, 0.86]];
const CLAY = [[0.72, 0.4, 0.32], [0.58, 0.34, 0.3], [0.8, 0.54, 0.4], [0.5, 0.36, 0.34], [0.66, 0.5, 0.42]];
const TERRACOTTA = [[0.86, 0.46, 0.32], [0.78, 0.4, 0.3], [0.9, 0.54, 0.36]];
const W = [1, 1, 1], SLATE = [0.9, 0.95, 1.05];

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// ---------- Primitives ----------

// Four corners in order; uv spans w x h tiles
export function quad(b, p, tile, c, w = 1, h = 1, a = 1, shade = 1) {
  const uv = [[0, 0], [w, 0], [w, h], [0, h]];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    b.push(p[i][0], p[i][1], p[i][2], uv[i][0], uv[i][1], tile, c[0] * shade, c[1] * shade, c[2] * shade, a);
  }
}

// Convex polygon lying flat, textured in world space at s metres per tile
function fan(b, pts, y, tile, c, s = 8) {
  for (let k = 1; k < pts.length - 1; k++) {
    for (const p of [pts[0], pts[k], pts[k + 1]]) b.push(p[0], y, p[1], p[0] / s, p[1] / s, tile, c[0], c[1], c[2], 1);
  }
}

// Sun from the south-east; p -> q runs clockwise around the building
const sun = (p, q) => { const l = gap(p, q) || 1; return 0.8 + 0.2 * ((q[1] - p[1]) / l * 0.6 - (q[0] - p[0]) / l * 0.8); };

function wall(b, p, q, y0, y1, tile, c, u = 1, v = 1) {
  quad(b, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], tile, c, u, v, 1, sun(p, q));
}

// Upright solid on a clockwise footprint
function prism(b, pts, y0, y1, tile, c, s = 8, topTile = T.WHITE, top = c) {
  pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]; wall(b, p, q, y0, y1, tile, c, gap(p, q) / s, (y1 - y0) / s); });
  fan(b, pts, y1, topTile, top);
}

// Tapers to a scaled copy of the footprint (k = 0 gives a spire)
function taper(b, pts, y0, y1, k, tile, c, u = 1, v = 1) {
  const x = pts.reduce((s, p) => s + p[0], 0) / pts.length, z = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const top = pts.map(p => lerp([x, z], p, k));
  pts.forEach((p, i) => {
    const j = (i + 1) % pts.length, q = pts[j];
    quad(b, [[p[0], y0, p[1]], [q[0], y0, q[1]], [top[j][0], y1, top[j][1]], [top[i][0], y1, top[i][1]]], tile, c, u, v, 1, sun(p, q));
  });
  if (k) fan(b, top, y1, T.WHITE, c);
}

const flat = (b, x0, z0, x1, z1, y, tile, c) => quad(b, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], tile, c);

export function box(b, x0, y0, z0, x1, y1, z1, c, tile = T.WHITE) {
  quad(b, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], tile, c, 1, 1, 1, 0.86);
  quad(b, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], tile, c, 1, 1, 1, 0.74);
  quad(b, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], tile, c, 1, 1, 1, 0.94);
  quad(b, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], tile, c, 1, 1, 1, 0.62);
  flat(b, x0, z0, x1, z1, y1, tile, c);
}

// ---------- Buildings ----------

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

// One town house on footprint p-q (street side) and pi-qi (courtyard side)
function townhouse(b, p, q, qi, pi, style, rng) {
  const w = gap(p, q), shop = 4.5;
  let floors, tile, pitch, c, ground;
  if (style === 'grand') { floors = 3 + (rng() < 0.5 ? 1 : 0); tile = T.STONE; pitch = 2; c = pick(LIMESTONE, rng); ground = rng() < 0.45 ? T.ARCADE : pick([T.SHOP, T.CAFE], rng); }
  else if (style === 'canal') { floors = 2 + Math.floor(rng() * 2); tile = T.BRICK; pitch = 2; c = pick(CLAY, rng); ground = pick([T.SHOP, T.SHOP, T.CAFE], rng); }
  else { floors = 1 + Math.floor(rng() * 3); tile = rng() < 0.35 ? T.TIMBER : T.SHUTTER; pitch = 4; c = tile === T.TIMBER ? pick([[1, 0.96, 0.86], [0.98, 0.88, 0.66], [0.94, 0.8, 0.7]], rng) : pick(PASTEL, rng); ground = pick([T.SHOP, T.CAFE, T.ARCADE], rng); }
  const h = shop + floors * 4, u = Math.max(1, Math.round(w / pitch)) * pitch / 8, v = floors / 2;
  wall(b, p, q, 0, shop, ground, ground === T.ARCADE ? c : W, Math.max(0.5, Math.round(w / 4) / 2), 1);
  wall(b, p, q, shop, h, tile, c, u, v);
  wall(b, qi, pi, 0, h, T.SHUTTER, c, Math.max(0.5, Math.round(gap(pi, qi) / 4) / 2), h / 8);
  wall(b, q, qi, shop, h, T.WALLS, c, 1.4, v);
  wall(b, pi, p, shop, h, T.WALLS, c, 1.4, v);

  const at = (r, y) => [r[0], y, r[1]];
  const mp = lerp(p, pi, 0.5), mq = lerp(q, qi, 0.5);
  if (style === 'grand') {
    // Mansard: steep dormered slope, then a shallow cap
    const y = h + 3.4, a = lerp(p, pi, 0.16), d = lerp(q, qi, 0.16), e = lerp(q, qi, 0.84), f = lerp(p, pi, 0.84);
    quad(b, [at(p, h), at(q, h), at(d, y), at(a, y)], T.SLATE, SLATE, Math.max(0.5, Math.round(w / 4) / 2), 1, 1, sun(p, q));
    quad(b, [at(qi, h), at(pi, h), at(f, y), at(e, y)], T.SLATE, SLATE, 1, 1, 1, sun(q, p));
    quad(b, [at(q, h), at(qi, h), at(e, y), at(d, y)], T.WALLS, c, 1, 0.5, 1, sun(q, qi));
    quad(b, [at(pi, h), at(p, h), at(a, y), at(f, y)], T.WALLS, c, 1, 0.5, 1, sun(pi, p));
    fan(b, [a, d, e, f], y, T.SHINGLE, [0.5, 0.54, 0.6], 4);
  } else if (style === 'canal' && w < 13) {
    // Gable towards the street, stepped like a Dutch canal house
    const m = lerp(p, q, 0.5), mi = lerp(pi, qi, 0.5), top = h + w * 0.42, r = pick(TERRACOTTA, rng), n = 4;
    for (let k = 0; k < n; k++) {
      const s = k / n / 2;
      wall(b, lerp(p, q, s), lerp(p, q, 1 - s), h + (top - h) * k / n, h + (top - h) * (k + 1) / n + 0.35, T.WALLS, c, w * (1 - 2 * s) / 8, 0.2);
    }
    quad(b, [at(qi, h), at(pi, h), at(mi, top), at(mi, top)], T.WALLS, c, 1, 0.5, 1, 0.8);
    quad(b, [at(pi, h), at(p, h), at(m, top), at(mi, top)], T.SHINGLE, r, 2, 1.4, 1, sun(pi, p));
    quad(b, [at(q, h), at(qi, h), at(mi, top), at(m, top)], T.SHINGLE, r, 2, 1.4, 1, sun(q, qi));
  } else {
    const top = h + 3.6, r = pick(TERRACOTTA, rng), n = Math.max(1, w / 5);
    quad(b, [at(p, h), at(q, h), at(mq, top), at(mp, top)], T.SHINGLE, r, n, 1.4, 1, sun(p, q) + 0.08);
    quad(b, [at(qi, h), at(pi, h), at(mp, top), at(mq, top)], T.SHINGLE, r, n, 1.4, 1, sun(q, p) + 0.08);
    quad(b, [at(q, h), at(qi, h), at(mq, top), at(mq, top)], T.WALLS, c, 1, 0.5, 1, sun(q, qi));
    quad(b, [at(pi, h), at(p, h), at(mp, top), at(mp, top)], T.WALLS, c, 1, 0.5, 1, sun(pi, p));
  }
  if (w > 5) { // chimney
    const k = lerp(mp, mq, 0.2 + rng() * 0.6);
    box(b, k[0] - 0.6, h + 1.5, k[1] - 0.45, k[0] + 0.6, h + 5.4, k[1] + 0.45, [0.72, 0.5, 0.42], T.WALLS);
  }
}

function terrace(b, front, back, style, rng) {
  const len = gap(front[0], front[1]);
  if (len < 1) return;
  const n = Math.max(1, Math.round(len / (style === 'grand' ? 14 : style === 'canal' ? 8.5 : 10)));
  for (let k = 0; k < n; k++) {
    const s = k / n, t = (k + 1) / n;
    townhouse(b, lerp(front[0], front[1], s), lerp(front[0], front[1], t), lerp(back[0], back[1], t), lerp(back[0], back[1], s), style, rng);
  }
}

function villa(b, s) {
  const p = rect(s.x, s.z, s.ux, s.uz, s.a, s.c), c = PASTEL[s.tint], r = TERRACOTTA[s.tint % 3];
  p.forEach((q, k) => {
    const e = p[(k + 1) % 4];
    wall(b, q, e, 0, 4.5, T.HOUSE, c, 1, 1);
    if (s.h > 5) wall(b, q, e, 4.5, s.h, T.WALLS, c, 1, 0.4);
  });
  taper(b, rect(s.x, s.z, s.ux, s.uz, s.a + 0.7, s.c + 0.7), s.h - 0.2, s.h + 3.2, 0.25, T.SHINGLE, r, 3, 1.5);
}

function tree(b, t) {
  const s = t.s, r = 1.9 * s, y = 2.5 * s;
  box(b, t.x - 0.2, 0, t.z - 0.2, t.x + 0.2, 3 * s, t.z + 0.2, [0.4, 0.3, 0.22]);
  box(b, t.x - r, y, t.z - r, t.x + r, y + 2 * s, t.z + r, W, T.LEAF);
  box(b, t.x - r * 0.65, y + 2 * s, t.z - r * 0.65, t.x + r * 0.65, y + 3.3 * s, t.z + r * 0.65, [1.12, 1.12, 1.1], T.LEAF);
}

function cathedral(b, { x, z, ux, uz }) {
  const c = [0.98, 0.93, 0.82], at = (a, k) => [x + ux * a - uz * k, z + uz * a + ux * k];
  const nave = [at(-15, -5), at(10, -5), at(10, 5), at(-15, 5)], h = 13, top = 19;
  prism(b, nave, 0, h, T.GOTHIC, c, 8);
  const ridge = [at(-15, 0), at(10, 0)], up = (p, y) => [p[0], y, p[1]];
  quad(b, [up(nave[0], h), up(nave[1], h), up(ridge[1], top), up(ridge[0], top)], T.SLATE, SLATE, 3, 1, 1, sun(nave[0], nave[1]));
  quad(b, [up(nave[2], h), up(nave[3], h), up(ridge[0], top), up(ridge[1], top)], T.SLATE, SLATE, 3, 1, 1, sun(nave[2], nave[3]));
  quad(b, [up(nave[3], h), up(nave[0], h), up(ridge[0], top), up(ridge[0], top)], T.WALLS, c, 1, 1, 1, sun(nave[3], nave[0]));
  prism(b, [at(-6, -7.5), at(0, -7.5), at(0, 7.5), at(-6, 7.5)], 0, 12, T.GOTHIC, c, 8, T.SHINGLE, [0.5, 0.54, 0.6]);
  prism(b, circle(...at(-3, 0), 2.4, 8), 12, 24, T.WALLS, c, 8);
  taper(b, circle(...at(-3, 0), 2.8, 8), 24, 38, 0, T.SHINGLE, [0.42, 0.62, 0.56], 1, 3);
  // West front: rose window between twin towers
  const f = [at(10.2, -2.6), at(10.2, 2.6)];
  wall(b, f[0], f[1], 8, 14.5, T.ROSE, c);
  for (const k of [-4.8, 4.8]) {
    const p = rect(...at(12.6, k), ux, uz, 2.8, 2.6);
    prism(b, p, 0, 26, T.GOTHIC, c, 8);
    taper(b, p, 26, 40, 0, T.SHINGLE, [0.42, 0.62, 0.56], 1, 3);
  }
  prism(b, rect(...at(11.5, 0), ux, uz, 2, 2.4), 0, 6.5, T.ARCADE, c, 6.5);
}

function ironTower(b, { x, z, ux, uz }) {
  const c = [0.62, 0.46, 0.36], at = (a, k) => [x + ux * a - uz * k, z + uz * a + ux * k];
  // Four legs lean in to meet a tapering shaft
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lo = rect(...at(s * 8, t * 8), ux, uz, 1.5, 1.5), hi = rect(...at(s * 3.4, t * 3.4), ux, uz, 1, 1);
    lo.forEach((p, k) => {
      const q = lo[(k + 1) % 4], qh = hi[(k + 1) % 4], ph = hi[k];
      quad(b, [[p[0], 0, p[1]], [q[0], 0, q[1]], [qh[0], 20, qh[1]], [ph[0], 20, ph[1]]], T.LATTICE, c, 0.5, 4, 1, sun(p, q));
    });
  }
  const deck = (r, y) => prism(b, rect(x, z, ux, uz, r, r), y, y + 1.4, T.WALLS, c, 4);
  deck(7.4, 9); deck(5.2, 20);
  taper(b, rect(x, z, ux, uz, 4.2, 4.2), 21.4, 58, 0.24, T.LATTICE, c, 1, 6);
  deck(1.8, 58);
  taper(b, rect(x, z, ux, uz, 0.5, 0.5), 59, 70, 0, T.WHITE, c);
}

function fountain(b, x, z, r = 3.2) {
  const c = [0.94, 0.9, 0.82];
  prism(b, circle(x, z, r, 10), 0, 0.8, T.WALLS, c, 4, T.WALLS);
  fan(b, circle(x, z, r - 0.4, 10), 0.82, T.WATER, W, 6);
  prism(b, circle(x, z, 0.4, 6), 0.8, 2.4, T.WHITE, c);
  prism(b, circle(x, z, 1.3, 8), 2.4, 2.8, T.WHITE, c, 8, T.WATER, W);
  taper(b, circle(x, z, 0.35, 6), 2.8, 4.4, 0, T.WHITE, [0.8, 0.94, 1]);
}

function roundabout(b, n, k) {
  prism(b, circle(n.x, n.z, ISLAND, 12), 0, 0.35, T.WHITE, [0.86, 0.84, 0.8], 8, T.GRASS, W);
  const stone = [0.96, 0.9, 0.78];
  if (k === 0) { // obelisk
    prism(b, rect(n.x, n.z, 1, 0, 1.8, 1.8), 0.3, 2, T.WALLS, stone, 4);
    taper(b, rect(n.x, n.z, 1, 0, 1, 1), 2, 15, 0.6, T.WALLS, stone, 0.25, 2);
    taper(b, rect(n.x, n.z, 1, 0, 0.6, 0.6), 15, 16.4, 0, T.WHITE, [1, 0.8, 0.3]);
  } else if (k === 1) { // triumphal arch
    const o = n.out.find(q => q), at = (a, t) => [n.x + o.ux * a - o.uz * t, n.z + o.uz * a + o.ux * t];
    for (const t of [-3.2, 3.2]) prism(b, rect(...at(0, t), o.ux, o.uz, 2, 1.4), 0.3, 8, T.WALLS, stone, 6);
    prism(b, rect(n.x, n.z, o.ux, o.uz, 2.2, 4.8), 8, 11.5, T.WALLS, stone, 6);
    prism(b, rect(n.x, n.z, o.ux, o.uz, 1.8, 4.2), 11.5, 12.6, T.WHITE, stone);
  } else if (k === 2) fountain(b, n.x, n.z, 4);
  else { // monument on a column
    prism(b, circle(n.x, n.z, 1.6, 8), 0.3, 1.8, T.WALLS, stone, 4);
    prism(b, circle(n.x, n.z, 0.7, 8), 1.8, 11, T.WHITE, stone);
    prism(b, circle(n.x, n.z, 1.1, 8), 11, 11.6, T.WHITE, stone);
    prism(b, rect(n.x, n.z, 1, 0, 0.35, 0.35), 11.6, 13.4, T.WHITE, [0.34, 0.6, 0.52]);
    taper(b, rect(n.x, n.z, 1, 0, 0.9, 0.25), 13, 14.2, 0, T.WHITE, [0.34, 0.6, 0.52]);
  }
}

// ---------- Streets ----------

// Strip along street e between offsets (across) and distances (along)
function strip(b, e, off0, off1, t0, t1, tile, u, v, y0 = 0, y1 = y0) {
  const o = e.a.out[e.d], at = (t, k, y) => [e.a.x + o.ux * t - o.uz * k, y, e.a.z + o.uz * t + o.ux * k];
  quad(b, [at(t0, off0, y0), at(t0, off1, y0), at(t1, off1, y1), at(t1, off0, y1)], tile, W, u, v);
}

function street(b, e) {
  const o = e.a.out[e.d], back = e.b.out[e.d + 2 & 3], from = o.cut, to = o.len - back.cut, Z = 3.4;
  const avenue = e.w > 8, tile = avenue ? T.ROAD : T.COBBLE, u = avenue ? 1 : e.w / 3;
  if (e.kind === 'bridge') { bridge(b, e, from, to); return; }
  if (!avenue) { strip(b, e, -e.w, e.w, from, to, tile, u, (to - from) / 6); return; }
  strip(b, e, -e.w, e.w, from, from + Z, T.ZEBRA, 1, 1);
  strip(b, e, -e.w, e.w, from + Z, to - Z, tile, u, Math.max(1, Math.round((to - from) / 8)));
  strip(b, e, -e.w, e.w, to - Z, to, T.ZEBRA, 1, 1);
}

function bridge(b, e, from, to) {
  const o = e.a.out[e.d], n = 12, out = e.w + e.walk;
  const at = (t, k, y) => [e.a.x + o.ux * t - o.uz * k, y, e.a.z + o.uz * t + o.ux * k];
  const stone = [0.92, 0.86, 0.74];
  for (let k = 0; k < n; k++) {
    const t0 = from + (to - from) * k / n, t1 = from + (to - from) * (k + 1) / n, y0 = hump(k / n), y1 = hump((k + 1) / n);
    strip(b, e, -e.w, e.w, t0, t1, T.ROAD, 1, (t1 - t0) / 8, y0, y1);
    // Three arches: the underside dips to the water at the piers
    const arch = q => WATER_Y + (HUMP + 1.6) * Math.abs(Math.sin(q * Math.PI * 3)) ** 0.6;
    for (const s of [-1, 1]) {
      const inner = s * e.w, outer = s * out;
      quad(b, [at(t0, inner, y0 + 0.14), at(t0, outer, y0 + 0.14), at(t1, outer, y1 + 0.14), at(t1, inner, y1 + 0.14)], T.WALK, W, 0.4, 1.5);
      for (const f of [outer, outer + s * 0.35]) {
        const low = f === outer;
        quad(b, [at(t0, f, low ? y0 : Math.min(y0, arch(k / n))), at(t1, f, low ? y1 : Math.min(y1, arch((k + 1) / n))), at(t1, f, y1 + 1.1), at(t0, f, y0 + 1.1)], T.WALLS, stone, 0.7, low ? 0.2 : 0.5, 1, low ? 0.95 : 0.8);
      }
      quad(b, [at(t0, outer, y0 + 1.1), at(t1, outer, y1 + 1.1), at(t1, outer + s * 0.35, y1 + 1.1), at(t0, outer + s * 0.35, y0 + 1.1)], T.WHITE, stone);
    }
  }
}

function pavement(b, k) {
  for (let s = 0; s < 8; s++) {
    if (k.type === 'river' && (s === 3 || s === 7)) continue; // the bridges bring their own
    const p = k.kerb[s], q = k.kerb[(s + 1) % 8], pi = k.wall[s], qi = k.wall[(s + 1) % 8], len = gap(p, q);
    if (len < 0.05) continue;
    wall(b, p, q, 0, 0.14, T.WHITE, [0.74, 0.72, 0.7]);
    quad(b, [[p[0], 0.14, p[1]], [q[0], 0.14, q[1]], [qi[0], 0.14, qi[1]], [pi[0], 0.14, pi[1]]], T.WALK, W, len / 4, 1);
  }
}

function river(b, k) {
  fan(b, k.corners.map(n => [n.x, n.z]), WATER_Y, T.WATER, W, 16);
  const stone = [0.86, 0.8, 0.7];
  for (const s of [1, 5]) {
    const p = k.wall[s], q = k.wall[(s + 1) % 8], len = gap(p, q), nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
    const pi = [p[0] - nx * 0.4, p[1] - nz * 0.4], qi = [q[0] - nx * 0.4, q[1] - nz * 0.4];
    wall(b, p, q, 0, 1, T.WALLS, stone, len / 6, 0.2);
    wall(b, qi, pi, WATER_Y, 1, T.WALLS, stone, len / 6, 0.5);
    quad(b, [[p[0], 1, p[1]], [q[0], 1, q[1]], [qi[0], 1, qi[1]], [pi[0], 1, pi[1]]], T.WHITE, stone);
  }
}

// One vertex buffer split into chunks, so far-away blocks can be skipped
export function buildCity(city) {
  const b = [], chunks = [];
  const chunk = (x, z, fn, tall = false) => {
    const first = b.length / STRIDE;
    fn();
    chunks.push({ x, z, first, count: b.length / STRIDE - first, tall });
  };

  for (const k of city.blocks) {
    chunk(k.x, k.z, () => {
      pavement(b, k);
      if (k.type === 'river') { river(b, k); return; }
      // Underlay: vertex snapping opens hairline cracks, this keeps the sky out of them
      fan(b, k.corners.map(n => [n.x, n.z]), -0.12, T.COBBLE, W, 6);
      const rng = makeRng(k.seed);
      const lawn = k.type === 'park' || k.type === 'villas' || k.type === 'tower';
      fan(b, k.wall, 0.14, lawn ? T.GRASS : T.COBBLE, lawn ? W : [1.1, 1.04, 0.96], lawn ? 8 : 6);
      if (k.type === 'terrace') {
        const r = k.wall.reduce((s, p) => s + gap(p, [k.x, k.z]), 0) / 8, f = Math.max(0.3, 1 - 11 / (r * 0.8));
        const inner = k.wall.map(p => lerp([k.x, k.z], p, f));
        for (let s = 0; s < 8; s++) terrace(b, [k.wall[s], k.wall[(s + 1) % 8]], [inner[s], inner[(s + 1) % 8]], k.style, rng);
      }
      for (const h of k.houses) villa(b, h);
      for (const t of k.trees) tree(b, t);
      if (k.fountain) fountain(b, k.x, k.z);
      if (k.type === 'park') {
        const p = [0, 1].map(s => [bilerp(k.quad, s, 0.46), bilerp(k.quad, s, 0.54)]);
        quad(b, [p[0][1], p[1][1], p[1][0], p[0][0]].map(q => [q[0], 0.16, q[1]]), T.WALK, [1.1, 1, 0.8], 10, 1);
      }
    });
    if (k.type === 'cathedral') chunk(k.x, k.z, () => cathedral(b, k.church), true);
    if (k.type === 'tower') chunk(k.x, k.z, () => ironTower(b, k), true);
  }

  let islands = 0;
  for (const n of city.nodes) {
    chunk(n.x, n.z, () => {
      const avenue = n.out.some(o => o && o.e.w > 8), c = [n.x, n.z];
      n.plate.forEach((p, k) => fan(b, [c, p, n.plate[(k + 1) % n.plate.length]], 0, avenue ? T.ASPHALT : T.COBBLE, W, 6));
      if (n.round) roundabout(b, n, islands++);
    });
  }
  for (const e of city.edges) {
    if (e.kind !== 'none') chunk((e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2, () => street(b, e));
  }
  // Avenue trees belong to no block; group them with the nearest street
  for (const t of city.trees) if (!t.block) chunk(t.x, t.z, () => tree(b, t));

  for (const r of city.rim) {
    chunk(r.x, r.z, () => {
      const rng = makeRng(r.seed), [p, q] = r.kerb, [u, v] = r.front;
      // Outside is to the right of a -> b, so walk the facade the other way round
      quad(b, [[p[0], 0.14, p[1]], [q[0], 0.14, q[1]], [v[0], 0.14, v[1]], [u[0], 0.14, u[1]]], T.WALK, W, gap(p, q) / 4, 1);
      quad(b, [[r.a.x, -0.12, r.a.z], [r.b.x, -0.12, r.b.z], [v[0], -0.12, v[1]], [u[0], -0.12, u[1]]], T.COBBLE, W, 10, 2);
      wall(b, q, p, 0, 0.14, T.WHITE, [0.74, 0.72, 0.7]);
      terrace(b, r.front, r.back, r.style, rng);
    });
  }
  return { data: b, chunks };
}

// ---------- Cars ----------

// Extruded shape: bottom rectangle to a (smaller) top rectangle
function frustum(b, [x0, z0, x1, z1], y0, [u0, v0, u1, v1], y1, sideC, topC) {
  const s = [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]];
  const t = [[u0, y1, v1], [u1, y1, v1], [u1, y1, v0], [u0, y1, v0]];
  [0.84, 0.94, 0.8, 0.68].forEach((k, i) => quad(b, [s[i], s[(i + 1) % 4], t[(i + 1) % 4], t[i]], T.WHITE, sideC, 1, 1, 1, k));
  quad(b, t, T.WHITE, topC);
}

export function carMesh(spec, paint) {
  const b = [], dark = [0.1, 0.11, 0.14], chrome = [0.7, 0.7, 0.72], black = [0.07, 0.07, 0.08];
  const { half: L, wide: X, belt, roof, cabin: [c0, c1, c2, c3] } = spec;
  if (spec.police) paint = [0.94, 0.94, 0.92];
  if (spec.taxi) paint = [0.95, 0.9, 0.74];
  const doors = spec.police ? [0.12, 0.28, 0.66] : paint, low = doors.map(v => v * 0.8), top = paint.map(v => v * 0.94);

  box(b, -X, 0.32, -L, X, 0.62, L, low);
  if (spec.tall) {
    frustum(b, [-X, -L, X, L], 0.62, [-X, -L + 0.08, X, L - 0.02], belt, paint, paint);
    // Window band under a painted roof; vans only glaze the front
    const band = roof - 0.35, back = spec.half > 4 ? c2 : -0.7;
    frustum(b, [-X + 0.03, c0, X - 0.03, back], belt, [-X + 0.1, c1, X - 0.1, back], band, dark, dark);
    if (back < c2) frustum(b, [-X, back, X, c3], belt, [-X + 0.05, back, X - 0.05, c3], band, paint, paint);
    frustum(b, [-X + 0.08, c1, X - 0.08, c3], band, [-X + 0.16, c1 + 0.1, X - 0.16, c3 - 0.05], roof, paint, top);
    if (L > 4) for (let z = c0 + 1.6; z < c2; z += 1.6) box(b, -X - 0.01, belt, z - 0.1, X + 0.01, band, z + 0.1, paint);
  } else {
    const deck = Math.min(c3 - 0.1, L);
    frustum(b, [-X, -L, X, c0], 0.62, [-X + 0.07, -L + 0.08, X - 0.07, c0], belt, paint, paint);
    frustum(b, [-X, c0, X, deck], 0.62, [-X + 0.05, c0, X - 0.05, deck], belt + 0.02, doors, doors);
    if (deck < L) frustum(b, [-X, deck, X, L], 0.62, [-X + 0.07, deck, X - 0.07, L - 0.06], belt, paint, paint);
    frustum(b, [-X + 0.09, c0 - 0.03, X - 0.09, c3], belt, [-X + 0.27, c1, X - 0.27, c2], roof, dark, top);
  }
  if (spec.stripes) for (const x of [-0.4, 0.4]) box(b, x - 0.13, belt, -L + 0.2, x + 0.13, belt + 0.015, c0, black);
  if (spec.spoiler) { box(b, -X + 0.08, belt + 0.24, L - 0.35, X - 0.08, belt + 0.31, L, top); for (const x of [-0.6, 0.6]) box(b, x - 0.05, belt, L - 0.25, x + 0.05, belt + 0.25, L - 0.12, black); }
  if (spec.taxi) box(b, -0.35, roof, 0.1, 0.35, roof + 0.2, 0.35, [1, 0.82, 0.2], T.GLOW);
  if (spec.police) box(b, -0.6, roof, 0.25, 0.6, roof + 0.08, 0.6, chrome);
  for (const z of [-L - 0.12, L - 0.02]) box(b, -X - 0.03, 0.34, z, X + 0.03, 0.5, z + 0.14, spec.tall ? black : chrome);
  const lx = X - 0.25;
  for (const x of [-lx, lx]) {
    quad(b, [[x + 0.2, 0.56, -L - 0.01], [x - 0.2, 0.56, -L - 0.01], [x - 0.2, 0.76, -L + 0.03], [x + 0.2, 0.76, -L + 0.03]], T.GLOW, [1, 0.95, 0.75]);
    quad(b, [[x - 0.2, 0.56, L + 0.01], [x + 0.2, 0.56, L + 0.01], [x + 0.2, 0.74, L], [x - 0.2, 0.74, L]], T.GLOW, [0.75, 0.08, 0.05]);
  }
  for (const x of [-X + 0.09, X - 0.09]) wheel(b, x, 0.34, spec.axle - 0.05);
  return b;
}

export function wheel(b, x, y, z) {
  const r = 0.36, w = 0.13, n = 8;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, c = (k + 1) / n * Math.PI * 2;
    const p = [y + Math.sin(a) * r, z + Math.cos(a) * r], q = [y + Math.sin(c) * r, z + Math.cos(c) * r];
    quad(b, [[x - w, ...p], [x + w, ...p], [x + w, ...q], [x - w, ...q]], T.WHITE, [0.09, 0.09, 0.1]);
    for (const s of [-w, w]) {
      quad(b, [[x + s, y, z], [x + s, ...p], [x + s, ...q], [x + s, ...q]], T.WHITE, k % 2 ? [0.4, 0.4, 0.42] : [0.16, 0.16, 0.17]);
    }
  }
  return b;
}

// ---------- Props and people ----------

export function propMeshes() {
  const crate = [], table = [], stall = [], lamp = [], signal = [], iron = [0.14, 0.18, 0.18], wood = [0.6, 0.42, 0.28];
  box(crate, -0.55, 0, -0.55, 0.55, 1.1, 0.55, W, T.CRATE);
  box(table, -0.5, 0.7, -0.5, 0.5, 0.78, 0.5, [0.94, 0.92, 0.86]);
  box(table, -0.05, 0, -0.05, 0.05, 2.2, 0.05, wood);
  taper(table, circle(0, 0, 1.4, 8), 2, 2.7, 0, T.WHITE, [0.9, 0.86, 0.76]);
  for (const x of [-0.95, 0.75]) box(table, x, 0, -0.2, x + 0.2, 0.9, 0.2, [0.3, 0.44, 0.4]);
  box(stall, -1.2, 0, -0.5, 1.2, 0.9, 0.5, W, T.CRATE);
  for (const x of [-1.15, 1.05]) box(stall, x, 0.9, -0.5, x + 0.1, 2.1, -0.4, wood);
  quad(stall, [[-1.4, 1.95, 0.9], [1.4, 1.95, 0.9], [1.4, 2.5, -0.6], [-1.4, 2.5, -0.6]], T.AWNING, W, 1.5, 1);
  for (const [x, c] of [[-0.8, [0.9, 0.3, 0.2]], [0, [0.95, 0.75, 0.2]], [0.8, [0.4, 0.65, 0.3]]]) box(stall, x - 0.3, 0.9, -0.3, x + 0.3, 1.1, 0.35, c);
  box(lamp, -0.16, 0, -0.16, 0.16, 0.6, 0.16, iron);
  box(lamp, -0.06, 0.6, -0.06, 0.06, 3.6, 0.06, iron);
  frustum(lamp, [-0.12, -0.12, 0.12, 0.12], 3.6, [-0.22, -0.22, 0.22, 0.22], 4.1, [1, 0.88, 0.58], iron);
  for (let k = lamp.length - STRIDE * 30; k < lamp.length - STRIDE * 6; k += STRIDE) lamp[k + 5] = T.GLOW; // lantern glass
  taper(lamp, rect(0, 0, 1, 0, 0.28, 0.28), 4.1, 4.5, 0, T.WHITE, iron);
  box(signal, -0.07, 0, -0.07, 0.07, 2.6, 0.07, iron);
  box(signal, -0.22, 2.6, -0.18, 0.22, 3.9, 0.18, [0.1, 0.12, 0.12]);
  return { box: crate, table, stall, lamp, signal };
}

const SHIRTS = [[0.8, 0.3, 0.2], [0.9, 0.8, 0.4], [0.3, 0.5, 0.7], [0.85, 0.85, 0.8]];
export function pedMesh(k) {
  const b = [];
  box(b, -0.2, 0, -0.12, 0.2, 0.85, 0.12, [0.2, 0.22, 0.34]);
  box(b, -0.28, 0.85, -0.16, 0.28, 1.45, 0.16, SHIRTS[k]);
  box(b, -0.14, 1.47, -0.14, 0.14, 1.78, 0.14, [0.82, 0.62, 0.48]);
  box(b, -0.15, 1.72, -0.15, 0.15, 1.84, 0.17, [0.16, 0.1, 0.07]);
  return b;
}
