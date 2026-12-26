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

export const wheelX = spec => spec.wide - 0.14;

// Quad lit by its own normal, facing away from the middle of the car
function panel(b, p, tile, c, w = 1, h = 1) {
  const u = p[2].map((v, i) => v - p[0][i]), v = p[3].map((q, i) => q - p[1][i]);
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1, mid = [0, 1, 2].map(i => (p[0][i] + p[1][i] + p[2][i] + p[3][i]) / 4);
  if (n[0] * mid[0] + n[1] * (mid[1] - 0.6) + n[2] * mid[2] < 0) n = n.map(q => -q);
  quad(b, p, tile, c, w, h, 1, 0.82 + (n[0] * 0.13 + n[1] * 0.22 - n[2] * 0.04) / l);
}

const mix = (a, b, t) => a + (b - a) * t;

// Body lofted along the car from a roof-line profile, with real wheel arches, then trimmed with parts
export function carMesh(spec, paint) {
  const b = [], black = [0.08, 0.08, 0.09], rubber = [0.15, 0.15, 0.16], chrome = [0.8, 0.8, 0.82], grey = [0.44, 0.45, 0.47];
  const { half: L, wide: X, belt, roof, axle, look: k, wreck } = spec, [c0, c1, c2, c3] = spec.cabin;
  if (spec.police) paint = [0.94, 0.94, 0.92];
  if (spec.taxi) paint = [0.95, 0.9, 0.74];
  const metal = wreck ? rubber : chrome, dark = paint.map(v => v * 0.72), white = wreck ? paint : [0.94, 0.92, 0.86];
  const cap = k.pale || k.twoTone ? white : k.canvas ? [0.24, 0.2, 0.18] : paint;
  const SILL = 0.26, R = 0.43, CREASE = 0.58, HUB = 0.36;
  const both = fn => { fn(-1); fn(1); };

  // ---------- Body shape ----------
  const line = [...k.nose.map(([d, y]) => [d - L, y]), [c0, belt], [Math.min(c3, L - k.tail[0][0] - 0.01), belt], ...k.tail.map(([d, y]) => [L - d, y])];
  const topY = z => {
    for (let i = 1; i < line.length; i++) if (z <= line[i][0]) return mix(line[i - 1][1], line[i][1], (z - line[i - 1][0]) / (line[i][0] - line[i - 1][0] || 1));
    return line[line.length - 1][1];
  };
  const arch = z => (k.skirt && z > 0 ? Infinity : Math.abs(Math.abs(z) - axle));
  const bottom = z => { const d = arch(z); return d < R ? Math.min(topY(z) - 0.05, Math.max(SILL, HUB + Math.sqrt(R * R - d * d))) : SILL; };
  const widthAt = z => { const d = Math.max(0, 1 - (L - Math.abs(z)) / 0.5); return X * (1 - k.taper * d * d); };
  const levels = z => { const lo = bottom(z), top = topY(z), mid = Math.max(lo, Math.min(CREASE, top - 0.02)); return [lo, mid, mix(mid, top, 0.6), top]; };
  const FACTOR = [0.96, 1, mix(1, k.shoulder, 0.35), k.shoulder];
  const sideX = (z, y) => {
    const top = topY(z), mid = Math.min(CREASE, top - 0.02), hi = mix(mid, top, 0.6), w = widthAt(z);
    if (y <= mid) return w * mix(FACTOR[0], 1, (y - SILL) / (mid - SILL));
    return w * (y <= hi ? mix(1, FACTOR[2], (y - mid) / (hi - mid)) : mix(FACTOR[2], FACTOR[3], (y - hi) / (top - hi)));
  };

  const stops = line.map(p => p[0]).concat(-L + 0.12, -L + 0.3, L - 0.3, L - 0.12);
  for (const s of [-1, 1]) for (const d of [-1, -0.94, -0.75, -0.42, 0, 0.42, 0.75, 0.94, 1]) stops.push(s * axle + d * R);
  const zs = stops.filter(z => Math.abs(z) <= L).sort((p, q) => p - q).filter((z, i, all) => !i || z - all[i - 1] > 0.004);
  const lower = k.twoTone && !wreck ? white : paint;
  for (let i = 1; i < zs.length; i++) {
    const z0 = zs[i - 1], z1 = zs[i], A = levels(z0), B = levels(z1);
    const band = spec.police && z0 > c0 - 0.4 && z1 < c3 + 0.4 ? [0.12, 0.28, 0.66] : null;
    both(s => {
      for (let j = 0; j < 3; j++) {
        const c = j === 1 && band ? band : j === 0 ? lower.map(v => v * 0.92) : j === 1 || !k.twoTone ? (k.twoTone ? lower : paint) : paint;
        panel(b, [[s * sideX(z0, A[j]), A[j], z0], [s * sideX(z1, B[j]), B[j], z1], [s * sideX(z1, B[j + 1]), B[j + 1], z1], [s * sideX(z0, A[j + 1]), A[j + 1], z0]], T.WHITE, c);
      }
      // Slightly crowned hood and deck
      panel(b, [[s * sideX(z0, A[3]), A[3], z0], [s * sideX(z1, B[3]), B[3], z1], [0, B[3] + 0.025, z1], [0, A[3] + 0.025, z0]], T.WHITE, paint);
    });
  }
  for (const z of [-L, L]) {
    const A = levels(z);
    for (let j = 0; j < 3; j++) panel(b, [[-sideX(z, A[j]), A[j], z], [sideX(z, A[j]), A[j], z], [sideX(z, A[j + 1]), A[j + 1], z], [-sideX(z, A[j + 1]), A[j + 1], z]], T.WHITE, lower);
  }
  // Floor and wheel wells
  box(b, -X + 0.3, 0.2, -L + 0.12, X - 0.3, Math.min(0.72, topY(-L + 0.12) - 0.06), L - 0.12, black);

  // ---------- Parts on the sides ----------
  // Strip following the flank between two points, lifted just off the paint
  const flank = (z0, y0, z1, y1, thick, c, lift = 0.014, tile = T.WHITE) => both(s => {
    const x = (z, y) => s * (sideX(z, y) + lift);
    panel(b, [[x(z0, y0), y0, z0], [x(z1, y0), y0, z1], [x(z1, y1), y1, z1], [x(z0, y1), y1, z0]], tile, c);
    if (thick) panel(b, [[x(z0, y1), y1, z0], [x(z1, y1), y1, z1], [s * (sideX(z1, y1) - 0.02), y1, z1], [s * (sideX(z0, y1) - 0.02), y1, z0]], T.WHITE, c);
  });
  for (const s of [-1, 1]) {
    if (k.skirt && s > 0) continue;
    const lip = k.flare ? 0.09 : 0.035, out = k.flare ? 0.05 : 0.012, n = 10;
    for (let i = 0; i < n; i++) {
      const p = [i, i + 1].map(j => { const a = Math.PI * j / n; return [Math.cos(a), Math.sin(a)]; });
      both(t => {
        const at = ([u, v], r, l) => { const z = s * axle + u * r, y = Math.min(HUB + v * r, topY(z) - 0.01); return [t * (sideX(z, y) + l), y, z]; };
        panel(b, [at(p[0], R - 0.01, out), at(p[1], R - 0.01, out), at(p[1], R + lip, k.flare ? 0.02 : out), at(p[0], R + lip, k.flare ? 0.02 : out)], T.WHITE, k.flare ? paint : dark);
      });
    }
  }
  const from = -axle + R + 0.06, to = axle - R - 0.06;
  flank(from, SILL, to, SILL + 0.07, false, k.trim === 'chrome' ? metal : black);
  if (k.trim) flank(from, CREASE - 0.03, to, CREASE + (k.trim === 'chrome' ? 0 : 0.04), true, k.trim === 'chrome' ? metal : black, 0.025);
  if (k.line && !wreck) flank(from, CREASE + 0.05, to, CREASE + 0.075, false, k.line);
  if (k.livery && !wreck) [[0.1, 0.32, 0.66], [0.94, 0.92, 0.86], [0.86, 0.16, 0.12]].forEach((c, i) => flank(from, 0.38 + i * 0.055, to, 0.435 + i * 0.055, false, c));
  if (k.vents) for (let i = 0; i < 4; i++) flank(0.5 + i * 0.1, 0.56, 0.56 + i * 0.1, 0.76, false, black);

  // Door cuts sit under the window pillars, each with a handle
  const along = s => mix(c0, c3, s), cuts = [c0 + 0.14];
  k.win.forEach((w, i) => { if (i + 1 < k.win.length || k.doors === 4) cuts.push(along(i + 1 < k.win.length ? (w[1] + k.win[i + 1][0]) / 2 : w[1] + 0.02)); else if (k.win.length === 1) cuts.push(along(w[1] + 0.03)); });
  if (k.doors) cuts.slice(0, k.doors === 4 ? 3 : 2).forEach((z, i) => {
    const steps = [Math.max(SILL + 0.08, bottom(z) + 0.02), CREASE, mix(CREASE, belt, 0.6), belt - 0.01];
    for (let j = 1; j < 4; j++) if (steps[j] > steps[j - 1]) flank(z - 0.012, steps[j - 1], z + 0.012, steps[j], false, dark.map(v => v * 0.55));
    if (i) flank(z - 0.22, belt - 0.13, z - 0.07, belt - 0.095, true, k.bumper === 'chrome' || k.trim === 'chrome' ? metal : black, 0.035);
  });

  // ---------- Glasshouse ----------
  const w0 = X * k.shoulder - 0.015, w1 = w0 - k.tumble, eave = roof - 0.06, glass = wreck ? [0.3, 0.3, 0.3] : W;
  // Face split into panes: win lists glass as fractions of its length
  const glazed = (at, win, lo, hi, c) => {
    let s = 0;
    const pane = (s0, s1, t0, t1, tile, col) => panel(b, [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)], tile, col);
    for (const [p, q] of [...win, [1, 1]]) {
      if (p > s) pane(s, p, 0, 1, T.WHITE, c);
      if (q > p) { pane(p, q, 0, lo, T.WHITE, c); pane(p, q, lo, hi, T.GLASS, glass); pane(p, q, hi, 1, T.WHITE, c); }
      s = q;
    }
  };
  both(d => glazed((s, t) => [d * mix(w0, w1, t), mix(belt, eave, t), mix(mix(c0, c3, s), mix(c1, c2, s), t)], k.win, 0.05, 0.88, paint));
  const across = (za, zb) => (s, t) => { const w = mix(w0, w1, t); return [mix(-w, w, s), mix(belt, eave, t), mix(za, zb, t)]; };
  glazed(across(c0, c1), [[0.06, 0.94]], 0.04, 0.93, paint);
  glazed(across(c3, c2), k.win.length === 1 && spec.tall ? [[0.1, 0.46], [0.54, 0.9]] : [[0.09, 0.91]], 0.12, 0.88, paint);
  const lid = [[-w1, eave, c1], [w1, eave, c1], [w1, eave, c2], [-w1, eave, c2]], crown = [[-w1 + 0.1, roof, c1 + 0.12], [w1 - 0.1, roof, c1 + 0.12], [w1 - 0.1, roof, c2 - 0.12], [-w1 + 0.1, roof, c2 - 0.12]];
  lid.forEach((p, i) => panel(b, [p, lid[(i + 1) % 4], crown[(i + 1) % 4], crown[i]], T.WHITE, k.canvas ? paint : cap));
  panel(b, crown, T.WHITE, cap);
  both(s => box(b, s * w0 + (s < 0 ? -0.15 : 0.01), belt + 0.03, c0 + 0.3, s * w0 + (s < 0 ? -0.01 : 0.15), belt + 0.15, c0 + 0.38, k.bumper === 'chrome' ? metal : black));

  // ---------- Nose and tail ----------
  // Surface depth of an end at a given height
  const depth = (end, y) => {
    const p = end < 0 ? k.nose : [...k.tail].reverse();
    for (let i = 1; i < p.length; i++) if (y <= p[i][1]) return end * (L - mix(p[i - 1][0], p[i][0], Math.max(0, (y - p[i - 1][1]) / (p[i][1] - p[i - 1][1]))));
    return end * (L - p[p.length - 1][0]);
  };
  const face = (end, x0, y0, x1, y1, lift, tile, c, n = 1) => {
    const [l, r] = end < 0 ? [x1, x0] : [x0, x1], z0 = depth(end, y0) + end * lift, z1 = depth(end, y1) + end * lift;
    quad(b, [[l, y0, z0], [r, y0, z0], [r, y1, z1], [l, y1, z1]], tile, c, n, 1);
  };
  // Lamps on sloping noses stand upright in their own shells
  const disc = (end, x, y, r, lift, tile, c) => {
    const z = depth(end, y - r * 0.5) + end * lift, n = 10, at = a => [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    for (let i = 0; i < n; i++) { const p = at(i / n * 2 * Math.PI), q = at((i + 1) / n * 2 * Math.PI); quad(b, [[x, y, z], p, q, q], tile, c); }
  };
  const beam = wreck ? [0.2, 0.2, 0.2] : [1, 0.95, 0.75], red = wreck ? [0.2, 0.05, 0.04] : [0.75, 0.08, 0.05], amber = wreck ? rubber : [0.95, 0.5, 0.1], lampTile = wreck ? T.WHITE : T.GLOW;
  const nw = widthAt(-L) * 0.97, tw = widthAt(L) * 0.97;
  const high = Math.min(belt, Math.max(...k.nose.map(p => p[1]))) - 0.04, lampY = spec.half > 4 ? 0.8 : k.nose[1][1] < 0.75 ? 0.68 : Math.min(0.72, high - 0.1);

  if (k.grille === 'bar') face(-1, -nw + 0.03, lampY - 0.1, nw - 0.03, lampY + 0.1, 0.012, T.GRILLE, k.rim === 'alloy' || k.rim === 'white' ? [0.35, 0.35, 0.36] : W);
  if (k.grille === 'slot') { face(-1, -nw + 0.03, lampY - 0.1, nw - 0.03, lampY + 0.09, 0.01, T.WHITE, rubber); for (const y of [-0.05, 0.02]) face(-1, -0.4, lampY + y, 0.4, lampY + y + 0.02, 0.018, T.WHITE, grey); }
  if (k.grille === 'framed') { face(-1, -0.42, lampY - 0.12, 0.42, lampY + 0.12, 0.02, T.WHITE, metal); face(-1, -0.39, lampY - 0.095, 0.39, lampY + 0.095, 0.03, T.GRILLE, [0.5, 0.5, 0.5]); face(-1, -0.03, lampY - 0.095, 0.03, lampY + 0.095, 0.04, T.WHITE, metal); }
  if (k.grille === 'upright') {
    const z = -L - 0.05;
    box(b, -0.27, 0.5, z, 0.27, belt - 0.01, z + 0.2, metal);
    quad(b, [[0.22, 0.53, z - 0.012], [-0.22, 0.53, z - 0.012], [-0.22, belt - 0.07, z - 0.012], [0.22, belt - 0.07, z - 0.012]], T.GRILLE, [0.75, 0.75, 0.75], 1, 1.4);
    box(b, -0.045, 0.53, z - 0.03, 0.045, belt - 0.03, z, paint);
  }
  if (k.grille === 'twin') {
    face(-1, -nw + 0.03, lampY - 0.11, nw - 0.03, lampY + 0.11, 0.01, T.WHITE, black);
    both(s => { const x0 = s < 0 ? -0.25 : 0.04; face(-1, x0, lampY - 0.07, x0 + 0.21, lampY + 0.09, 0.022, T.WHITE, metal); face(-1, x0 + 0.025, lampY - 0.05, x0 + 0.185, lampY + 0.07, 0.034, T.GRILLE, [0.4, 0.4, 0.4]); });
  }
  if (k.grille === 'low') face(-1, -0.6, 0.3, 0.6, 0.41, 0.015, T.WHITE, black);
  if (k.grille === 'none') face(-1, -0.14, high - 0.13, 0.14, high - 0.1, 0.03, T.WHITE, metal);

  both(s => {
    const bezel = (x, r) => { disc(-1, x, lampY, r + 0.03, 0.03, T.WHITE, metal); disc(-1, x, lampY, r, 0.045, lampTile, beam); };
    if (spec.half > 4) { face(-1, s * 0.95 - 0.15, 0.72, s * 0.95 + 0.15, 0.9, 0.02, lampTile, beam); return; }
    if (k.lamps === 'round') bezel(s * (nw - 0.17), 0.1);
    if (k.lamps === 'twin') { bezel(s * (nw - 0.14), 0.075); bezel(s * (nw - 0.34), 0.075); }
    if (k.lamps === 'rect') { face(-1, s * (nw - 0.18) - 0.17, lampY - 0.095, s * (nw - 0.18) + 0.17, lampY + 0.095, 0.02, T.WHITE, metal); face(-1, s * (nw - 0.2) - 0.13, lampY - 0.07, s * (nw - 0.2) + 0.13, lampY + 0.07, 0.03, lampTile, beam); face(-1, s * (nw - 0.03) - 0.035, lampY - 0.07, s * (nw - 0.03) + 0.035, lampY + 0.07, 0.032, T.WHITE, amber); }
    if (k.lamps === 'covered') { face(-1, s * (nw - 0.2) - 0.2, 0.5, s * (nw - 0.2) + 0.2, 0.61, 0.012, T.WHITE, metal); disc(-1, s * (nw - 0.12), 0.56, 0.055, 0.04, lampTile, beam); disc(-1, s * (nw - 0.27), 0.56, 0.055, 0.04, lampTile, beam); }
    if (k.lamps === 'slim') { face(-1, s * (nw - 0.24) - 0.2, 0.47, s * (nw - 0.24) + 0.2, 0.55, 0.015, lampTile, beam); }
    if (k.fogs) { disc(-1, s * 0.25, 0.47, 0.1, 0.15, T.WHITE, black); disc(-1, s * 0.25, 0.47, 0.08, 0.165, lampTile, wreck ? beam : [1, 0.85, 0.4]); }
    if (k.dam) { const x = s * (nw - 0.24); face(-1, x - 0.13, 0.3, x + 0.13, 0.38, 0.1, T.WHITE, black); }
  });

  const ry = spec.half > 4 ? 0.95 : Math.min(0.72, k.tail[k.tail.length - 2][1] - 0.1);
  if (k.rear === 'band') face(1, -tw + 0.06, ry - 0.06, tw - 0.06, ry + 0.07, 0.012, T.WHITE, black);
  both(s => {
    const slab = (x, w, y0, y1, c) => face(1, s * x - w / 2, y0, s * x + w / 2, y1, 0.02, c === amber ? T.WHITE : lampTile, c);
    if (k.rear === 'rect') { slab(tw - 0.2, 0.2, ry - 0.07, ry + 0.07, red); slab(tw - 0.06, 0.08, ry - 0.07, ry + 0.07, amber); }
    if (k.rear === 'wide') { slab(tw - 0.27, 0.3, ry - 0.07, ry + 0.07, red); slab(tw - 0.07, 0.1, ry - 0.07, ry + 0.07, amber); }
    if (k.rear === 'tall') { slab(tw - 0.09, 0.13, ry - 0.14, ry + 0.03, red); slab(tw - 0.09, 0.13, ry + 0.03, ry + 0.11, amber); }
    if (k.rear === 'small') { disc(1, s * (tw - 0.14), ry, 0.085, 0.02, T.WHITE, metal); disc(1, s * (tw - 0.14), ry, 0.06, 0.035, lampTile, red); }
    if (k.rear === 'round') for (const x of [0.13, 0.31]) { disc(1, s * (tw - x), ry, 0.085, 0.02, T.WHITE, metal); disc(1, s * (tw - x), ry, 0.065, 0.035, lampTile, red); }
    if (k.rear === 'band') { slab(tw - 0.24, 0.34, ry - 0.045, ry + 0.055, red); }
  });

  // Bumpers wrap round the corners up to the wheel arches
  const steel = { chrome: metal, black: rubber, grey, body: dark, none: dark }[k.bumper];
  if (k.bumper !== 'none') for (const end of [-1, 1]) {
    const w = widthAt(end * L), back = Math.min(0.4, L - axle - R - 0.04), y0 = 0.33, y1 = k.bumper === 'grey' ? 0.54 : 0.49, tip = end * (L + 0.1);
    const outer = [[-X - 0.02, end * (L - back)], [-w + 0.06, tip], [w - 0.06, tip], [X + 0.02, end * (L - back)]], inner = [[-X + 0.05, end * (L - back)], [-w + 0.1, end * (L - 0.02)], [w - 0.1, end * (L - 0.02)], [X - 0.05, end * (L - back)]];
    for (let i = 0; i < 3; i++) {
      const [p, q, u, v] = [outer[i], outer[i + 1], inner[i], inner[i + 1]];
      panel(b, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], T.WHITE, steel);
      panel(b, [[p[0], y1, p[1]], [q[0], y1, q[1]], [v[0], y1, v[1]], [u[0], y1, u[1]]], T.WHITE, steel.map(c => Math.min(1, c * 1.15)));
    }
    if (k.bumper !== 'grey') quad(b, [[-w + 0.1, 0.39, tip + end * 0.012], [w - 0.1, 0.39, tip + end * 0.012], [w - 0.1, 0.43, tip + end * 0.012], [-w + 0.1, 0.43, tip + end * 0.012]], T.WHITE, black);
  }
  if (!wreck) {
    const front = [[0.24, 0.34], [-0.24, 0.34], [-0.24, 0.45], [0.24, 0.45]].map(([x, y]) => [x, y, -L - (k.bumper === 'none' ? 0.02 : 0.125)]);
    quad(b, front, T.PLATE, W);
    if (k.rear === 'band') face(1, -0.24, ry - 0.19, 0.24, ry - 0.08, 0.02, T.PLATE, W); else face(1, -0.24, ry - 0.07, 0.24, ry + 0.05, 0.02, T.PLATE, W);
  }
  for (const x of k.spoiler ? [-0.46, -0.34] : [-0.42]) box(b, x - 0.04, 0.24, L - 0.1, x + 0.04, 0.31, L + 0.14, grey);

  // ---------- Extras ----------
  if (k.stripes && !wreck) both(s => { const x = s * 0.3; for (let i = 1; i < line.length; i++) { const [z0, y0] = line[i - 1], [z1, y1] = line[i]; if ((z1 > c0 + 0.01 && z0 < c3 - 0.1) || y0 < 0.6 || y1 < 0.6) continue; quad(b, [[x - 0.12, y0 + 0.034, z0], [x + 0.12, y0 + 0.034, z0], [x + 0.12, y1 + 0.034, z1], [x - 0.12, y1 + 0.034, z1]], T.WHITE, black); } flat(b, x - 0.12, c1 + 0.12, x + 0.12, c2 - 0.12, roof + 0.012, T.WHITE, black); });
  if (k.canvas) for (let z = c1 + 0.25; z < c2 - 0.15; z += 0.2) box(b, -w1 + 0.1, roof, z, w1 - 0.1, roof + 0.015, z + 0.04, [0.32, 0.27, 0.24]);
  if (k.rack) { both(s => box(b, s * (w1 - 0.08) - 0.02, roof, c1 + 0.3, s * (w1 - 0.08) + 0.02, roof + 0.08, c2 - 0.2, metal)); for (const z of [c1 + 0.6, c2 - 0.6]) box(b, -w1 + 0.08, roof + 0.05, z, w1 - 0.08, roof + 0.08, z + 0.05, metal); }
  if (k.scoop) { const z = mix(-L, c0, 0.5), y = topY(z); box(b, -0.25, y - 0.05, z, 0.25, y + 0.1, z + 0.45, paint); quad(b, [[0.21, y + 0.03, z - 0.01], [-0.21, y + 0.03, z - 0.01], [-0.21, y + 0.08, z - 0.01], [0.21, y + 0.08, z - 0.01]], T.WHITE, black); }
  if (k.spoiler === 'lip') box(b, -X * 0.8, topY(L - 0.12), L - 0.2, X * 0.8, topY(L - 0.12) + 0.07, L - 0.05, paint);
  if (k.spoiler === 'duck') { const z = L - 0.45, y = topY(z); quad(b, [[-0.62, y, z], [0.62, y, z], [0.58, y + 0.14, L - 0.08], [-0.58, y + 0.14, L - 0.08]], T.WHITE, paint); quad(b, [[-0.6, topY(L - 0.12), L - 0.12], [0.6, topY(L - 0.12), L - 0.12], [0.58, y + 0.14, L - 0.08], [-0.58, y + 0.14, L - 0.08]], T.WHITE, dark); }
  if (k.spoiler === 'roof') box(b, -w1 + 0.06, eave - 0.02, c2 - 0.06, w1 - 0.06, eave + 0.05, c2 + 0.26, paint);
  if (k.spoiler === 'wing') { box(b, -X + 0.04, belt + 0.28, L - 0.38, X - 0.04, belt + 0.33, L + 0.04, paint); both(s => box(b, s * 0.62 - 0.04, belt - 0.02, L - 0.3, s * 0.62 + 0.04, belt + 0.28, L - 0.1, black)); }
  if (k.vents) for (let i = 0; i < 4; i++) { const t = 0.2 + i * 0.2, y = mix(belt, eave, 1 - t) + 0.05, z = mix(c2, c3, t); box(b, -w1 + 0.02, y, z - 0.09, w1 - 0.02, y + 0.03, z + 0.09, black); }
  if (spec.taxi) box(b, -0.3, roof, 0.1, 0.3, roof + 0.17, 0.34, [1, 0.82, 0.2], T.GLOW);
  if (spec.police) box(b, -0.6, roof, 0.25, 0.6, roof + 0.08, 0.6, chrome);

  both(s => wheel(b, s * (wheelX(spec) - (k.skirt ? 0.06 : 0)), HUB - 0.02, axle, wreck ? 'steel' : k.rim));
  return b;
}

// Spokes: colour pairs around the hub; hub: colour of the centre cap
export const RIMS = {
  steel: { spokes: [[0.5, 0.5, 0.52], [0.36, 0.36, 0.38]], hub: [0.16, 0.16, 0.17], size: 0.22 },
  cap: { spokes: [[0.82, 0.82, 0.84], [0.72, 0.72, 0.75]], hub: [0.92, 0.92, 0.94], size: 0.2 },
  alloy: { spokes: [[0.74, 0.75, 0.78], [0.12, 0.12, 0.13]], hub: [0.6, 0.6, 0.64], size: 0.25 },
  cross: { spokes: [[0.66, 0.66, 0.68], [0.4, 0.4, 0.42]], hub: [0.85, 0.85, 0.87], size: 0.25 },
  white: { spokes: [[0.95, 0.94, 0.9], [0.3, 0.3, 0.3]], hub: [0.8, 0.2, 0.15], size: 0.25 },
};

export function wheel(b, x, y, z, rim = 'steel') {
  const r = 0.36, w = 0.13, n = 12, { spokes, hub, size } = RIMS[rim];
  for (let k = 0; k < n; k++) {
    const at = (i, d, q) => { const a = i / n * Math.PI * 2; return [x + d, y + Math.sin(a) * q, z + Math.cos(a) * q]; };
    quad(b, [at(k, -w, r), at(k, w, r), at(k + 1, w, r), at(k + 1, -w, r)], T.WHITE, [0.09, 0.09, 0.1]);
    for (const s of [-1, 1]) {
      quad(b, [at(k, s * w, size), at(k, s * w, r), at(k + 1, s * w, r), at(k + 1, s * w, size)], T.WHITE, [0.13, 0.13, 0.14]);
      // The rim is dished towards the hub
      quad(b, [at(k, s * (w - 0.05), 0.07), at(k, s * w, size), at(k + 1, s * w, size), at(k + 1, s * (w - 0.05), 0.07)], T.WHITE, spokes[k % 2]);
      quad(b, [at(k, s * (w - 0.04), 0), at(k, s * (w - 0.04), 0.075), at(k + 1, s * (w - 0.04), 0.075), at(k + 1, s * (w - 0.04), 0)], T.WHITE, hub);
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
