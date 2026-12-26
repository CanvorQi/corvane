// 2D overlay: bitmap font, gauges, radar and menus. Drawn at the same low resolution as the 3D view.
import { nearestNode } from './city.js';
import { KMH } from './sim.js';

// 5x7 glyphs, one base-32 digit per row
const GLYPHS = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf',
  H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh',
  O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe',
  V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hhha444', Z: 'v1248gv',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe',
  7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  '.': '00000cc', ',': '0000c48', '!': '4444404', '?': 'eh12404', ':': '0cc0cc0', '-': '000v000',
  '+': '044v440', '/': '01248g0', "'": 'c480000', '%': 'op248j3', '(': '2488842', ')': '8422248',
  '>': '8421248', '<': '248g842', '$': '4fke5u4',
};
const ROWS = Object.fromEntries(Object.entries(GLYPHS).map(([k, v]) => [k, [...v].map(c => parseInt(c, 32))]));

export const YELLOW = '#f8c830', WHITE = '#f0ece0', RED = '#e83020', DIM = '#b8b0a0', BLUE = '#50a0f8';

const STAR = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.'];
// Top view of the car: F front, B rear, L and R sides, G glass, C roof, K tyres
const BODY = [
  '..FFFFFFFF..', '.FFFFFFFFFF.', 'KFFFFFFFFFFK', 'KFFFFFFFFFFK', 'KFFFFFFFFFFK', '.FFFFFFFFFF.', '.LFFFFFFFFR.',
  '.LLGGGGGGRR.', '.LLGGGGGGRR.', '.LLCCCCCCRR.', '.LLCCCCCCRR.', '.LLCCCCCCRR.', '.LLCCCCCCRR.', '.LLCCCCCCRR.', '.LLGGGGGGRR.',
  '.LBBBBBBBBR.', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', 'KBBBBBBBBBBK', '.BBBBBBBBBB.', '..BBBBBBBB..',
];
const HEAT = ['#e8e0cc', '#f8c830', '#f08028', '#e83020', '#701818'];

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = null;
    this.hits = [];
    this.mph = false;
  }

  text(str, x, y, color = WHITE, scale = 1, align = 0, shadow = '#000') {
    const c = this.ctx;
    str = String(str).toUpperCase();
    x = Math.round(x - align * (str.length * 6 - 1) * scale); y = Math.round(y);
    for (const [d, col] of [[scale, shadow], [0, color]]) {
      if (!col) continue;
      c.fillStyle = col;
      for (let i = 0; i < str.length; i++) {
        const g = ROWS[str[i]];
        if (!g) continue;
        for (let r = 0; r < 7; r++) {
          for (let b = 0; b < 5; b++) {
            if (g[r] >> (4 - b) & 1) c.fillRect(x + (i * 6 + b) * scale + d, y + r * scale + d, scale, scale);
          }
        }
      }
    }
  }

  // Centred text, wrapped on words to fit the screen
  wrapped(str, y, color, max = this.canvas.width - 16) {
    let line = '';
    for (const word of [...str.split(' '), null]) {
      if (word === null || (line && (line + ' ' + word).length * 6 > max)) {
        this.text(line, this.canvas.width / 2, y, color, 1, 0.5);
        y += 11; line = word;
      } else line = line ? line + ' ' + word : word;
    }
    return y;
  }

  bar(x, y, w, label, value, color) {
    const c = this.ctx;
    x = Math.round(x);
    if (label) { this.text(label, x, y); y += 9; }
    c.fillStyle = '#000'; c.fillRect(x, y, w, 7);
    c.fillStyle = '#383430'; c.fillRect(x + 1, y + 1, w - 2, 5);
    c.fillStyle = color; c.fillRect(x + 1, y + 1, Math.round((w - 2) * Math.max(0, Math.min(100, value)) / 100), 5);
  }

  // ---------- Radar ----------

  buildMap(city) {
    this.city = city;
    this.mapX = city.ground.x0; this.mapZ = city.ground.z0;
    this.map = this.plan(4);
  }

  // Street plan at s metres per pixel
  plan(s) {
    const { city } = this, { x0, z0, w, h } = city.ground, m = document.createElement('canvas');
    m.width = Math.ceil(w / s); m.height = Math.ceil(h / s);
    const c = m.getContext('2d');
    const poly = (pts, col) => {
      c.fillStyle = col;
      c.beginPath();
      for (const p of pts) c.lineTo((p[0] - x0) / s, (p[1] - z0) / s);
      c.fill();
    };
    const xy = n => [n.x, n.z];
    c.fillStyle = '#282420'; c.fillRect(0, 0, m.width, m.height);
    for (const r of city.rim) poly([xy(r.a), xy(r.b), r.kerb[1], r.kerb[0]], '#98948a');
    for (const b of city.blocks) poly(b.corners.map(xy), '#98948a');
    for (const b of city.blocks) {
      const col = { river: '#2c6478', park: '#3c6030', villas: '#4c5c38', tower: '#3c6030', square: '#78706a', cathedral: '#78706a' }[b.type] || '#302a28';
      poly(b.kerb, col);
    }
    for (const q of city.solids) if (q.code === 2 && q.pts.length === 4) poly(q.pts, '#302a28');
    for (const e of city.bridges) {
      const o = e.a.out[e.d], at = (t, k) => [e.a.x + o.ux * t - o.uz * k, e.a.z + o.uz * t + o.ux * k];
      poly([at(0, -9), at(o.len, -9), at(o.len, 9), at(0, 9)], '#98948a');
    }
    return m;
  }

  // Shortest way along the streets, as a list of points
  route(a, b) {
    const { city } = this, goal = nearestNode(city, b.x, b.z), cost = city.dist[goal.id];
    let n = nearestNode(city, a.x, a.z);
    const pts = [[a.x, a.z], [n.x, n.z]];
    while (n !== goal && pts.length < 60) {
      let best = null;
      for (const o of n.out) if (o && o.e.link && (!best || o.len + cost[o.to.id] < best.len + cost[best.to.id])) best = o;
      n = best.to;
      pts.push([n.x, n.z]);
    }
    // Do not double back when a or b lies between the last two junctions
    const between = (p, q, r) => (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < 0;
    if (pts.length > 2 && between(pts[0], pts[1], pts[2])) pts.splice(1, 1);
    const end = [b.x, b.z], k = pts.length;
    if (k > 2 && between(pts[k - 2], pts[k - 1], end)) pts.pop();
    pts.push(end);
    return pts;
  }

  // Full-screen city map; the game is paused behind it
  cityMap(sim, objective, touch) {
    const { width: W, height: H } = this.canvas, c = this.ctx, { w, h } = this.city.ground, p = sim.player;
    const s = Math.max(w / (W - 8), h / (H - 34));
    if (this.fullScale !== s) { this.full = this.plan(s); this.fullScale = s; }
    const m = this.full, ox = Math.round((W - m.width) / 2), oy = Math.round((H - 34 - m.height) / 2) + 17;
    const at = (x, z) => [Math.round(ox + (x - this.mapX) / s), Math.round(oy + (z - this.mapZ) / s)];
    c.fillStyle = '#181420'; c.fillRect(0, 0, W, H);
    c.drawImage(m, ox, oy);
    this.text('CITY MAP', 6, 5, YELLOW);
    this.text(touch ? 'TAP TO CLOSE' : 'M TO CLOSE', W - 6, 5, DIM, 1, 1);

    const mark = (x, z, r, col) => {
      const [u, v] = at(x, z);
      c.fillStyle = '#000'; c.fillRect(u - r - 1, v - r - 1, r * 2 + 3, r * 2 + 3);
      c.fillStyle = col; c.fillRect(u - r, v - r, r * 2 + 1, r * 2 + 1);
    };
    // Landmarks go first so the route and markers stay on top
    for (const b of this.city.blocks) {
      const name = { cathedral: 'CATHEDRAL', tower: 'IRON TOWER' }[b.type];
      if (name) { const [u, v] = at(b.x, b.z); this.text(name, u, v + 6, DIM, 1, 0.5); }
    }
    const blink = performance.now() % 700 < 450;
    if (objective) {
      const pts = this.route(p, objective).map(q => at(...q));
      let step = Math.floor(performance.now() / 90) % 6;
      for (let k = 1; k < pts.length; k++) {
        const [a, b] = [pts[k - 1], pts[k]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
        for (let i = 0; i < n; i++, step++) {
          if ((step % 6 + 6) % 6 > 3) continue;
          c.fillStyle = objective.car ? RED : YELLOW;
          c.fillRect(Math.round(a[0] + (b[0] - a[0]) * i / n) - 1, Math.round(a[1] + (b[1] - a[1]) * i / n) - 1, 2, 2);
        }
      }
    }
    for (const q of sim.cars) if (q.kind === 'police' && q.mode !== 'wreck') mark(q.x, q.z, 1, q.mode === 'chase' ? RED : BLUE);
    if (objective && blink) mark(objective.x, objective.z, 2, objective.car ? RED : YELLOW);
    // You are here: a white arrowhead on a dark outline
    const [u, v] = at(p.x, p.z), sin = Math.sin(p.h), cos = -Math.cos(p.h);
    for (const [col, g] of [['#000', 2], ['#fff', 0]]) {
      c.fillStyle = col;
      c.beginPath();
      for (const [f, r] of [[6 + g, 0], [-4 - g, 4 + g], [-2, 0], [-4 - g, -4 - g]]) c.lineTo(u + sin * f - cos * r, v + cos * f + sin * r);
      c.fill();
    }
    const legend = [['YOU', '#fff'], ['POLICE', BLUE], ...(objective ? [['TARGET', objective.car ? RED : YELLOW]] : [])];
    let x = Math.round(W / 2 - legend.reduce((n, [t]) => n + t.length * 6 + 20, -12) / 2);
    for (const [label, col] of legend) {
      c.fillStyle = col; c.fillRect(x, H - 11, 5, 5);
      this.text(label, x + 9, H - 12);
      x += label.length * 6 + 20;
    }
  }

  radar(sim, objective, cx, cy, r) {
    const c = this.ctx, p = sim.player, cos = Math.cos(-p.h), sin = Math.sin(-p.h);
    c.fillStyle = '#000'; c.fillRect(cx - r - 1, cy - r - 1, r * 2 + 2, r * 2 + 2);
    c.save();
    c.beginPath(); c.rect(cx - r, cy - r, r * 2, r * 2); c.clip();
    c.imageSmoothingEnabled = false;
    c.translate(cx, cy); c.rotate(-p.h);
    c.drawImage(this.map, -(p.x - this.mapX) / 4, -(p.z - this.mapZ) / 4);
    c.restore();
    const dot = (x, z, col, s, edge) => {
      const dx = (x - p.x) / 4, dz = (z - p.z) / 4;
      let u = dx * cos - dz * sin, v = dx * sin + dz * cos;
      const m = Math.max(Math.abs(u), Math.abs(v)) / (r - 2);
      if (m > 1) { if (!edge) return; u /= m; v /= m; }
      c.fillStyle = col;
      c.fillRect(Math.round(cx + u - s / 2), Math.round(cy + v - s / 2), s, s);
    };
    const blink = sim.time % 0.4 < 0.2;
    for (const q of sim.cars) {
      if (q.kind === 'police' && q.mode !== 'wreck') dot(q.x, q.z, q.mode === 'chase' && blink ? RED : BLUE, 3, q.mode === 'chase');
    }
    if (objective) dot(objective.x, objective.z, objective.car ? RED : YELLOW, 5, true);
    c.fillStyle = WHITE;
    c.fillRect(cx - 1, cy - 3, 2, 6); c.fillRect(cx - 2, cy, 4, 2);
  }

  arrow(sim, o, x, y) {
    const p = sim.player, c = this.ctx;
    const a = Math.atan2(o.x - p.x, -(o.z - p.z)) - p.h, s = Math.sin(a), k = -Math.cos(a);
    const at = (f, r) => [Math.round(x + s * f - k * r), Math.round(y + k * f + s * r)];
    for (const [col, g] of [['#000', 1.5], [o.car ? RED : YELLOW, 0]]) {
      c.fillStyle = col;
      c.beginPath();
      for (const [f, r] of [[9 + g, 0], [-6 - g, 6 + g], [-3, 0], [-6 - g, -6 - g]]) c.lineTo(...at(f, r));
      c.fill();
    }
  }

  // ---------- Driving ----------

  // The car from above; each panel heats up from cream to burnt red as it takes hits
  condition(sim, x, y) {
    const c = this.ctx, d = sim.dents;
    const heat = v => HEAT[Math.min(4, Math.ceil(v / 22))];
    const dying = sim.damage > 75 && sim.time % 0.5 < 0.25;
    const col = { F: heat(d.front), B: heat(d.rear), L: heat(d.left), R: heat(d.right), C: dying ? RED : heat(sim.damage * 0.88), G: '#303c4c', K: '#100c14' };
    c.fillStyle = 'rgba(8,6,12,.6)'; c.fillRect(x - 3, y - 3, 30, BODY.length * 2 + 6);
    BODY.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (col[row[i]]) { c.fillStyle = col[row[i]]; c.fillRect(x + i * 2, y + j * 2, 2, 2); } });
  }

  // Five stars, each worth 20 points of heat and filling from left to right
  wanted(sim, x, y) {
    const c = this.ctx, hunted = sim.chase && sim.seen, hiding = sim.chase && !sim.seen;
    const flash = sim.time % 0.5 < 0.25;
    const lit = hunted ? (flash ? RED : BLUE) : hiding ? (flash ? DIM : '#686058') : YELLOW;
    for (let k = 0; k < 5; k++) {
      const fill = Math.max(0, Math.min(1, sim.felony / 20 - k)) * 9;
      const ox = x + k * 11;
      for (const [d, pass] of [[1, 0], [0, 1]]) {
        STAR.forEach((row, j) => {
          for (let i = 0; i < 9; i++) {
            if (row[i] !== '#') continue;
            c.fillStyle = !pass ? '#000' : i < fill ? lit : '#484050';
            c.fillRect(ox + i + d, y + j + d, 1, 1);
          }
        });
      }
    }
    if (hiding) this.text(sim.unseen > 5 ? 'COOLING' : 'HIDDEN', x, y + 13, sim.unseen > 5 ? YELLOW : DIM);
    else if (hunted) this.text('SPOTTED', x, y + 13, lit);
  }

  drive(sim, career, notices, free) {
    const { width: W, height: H } = this.canvas, p = sim.player, portrait = H > W;
    this.condition(sim, 7, 7);
    this.wanted(sim, 39, 6);
    this.text('$' + career.money, W - 6, 6, YELLOW, 1, 1);
    if (career.timer !== null && !free) {
      const t = Math.ceil(career.timer);
      this.text(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2, 6, t < 10 ? RED : WHITE, 2, 0.5);
    }
    const o = free ? null : career.objective, r = W < 300 ? 26 : 31;
    // Portrait keeps the radar up top, clear of the touch buttons
    const rx = W - r - 7, ry = portrait ? 22 + r : H - r - 7;
    this.radar(sim, o, rx, ry, r);
    this.radarBox = { x0: rx - r, x1: rx + r, y0: ry - r, y1: ry + r };
    const sy = portrait ? 58 : H - 21, speed = String(Math.round(p.speed * (this.mph ? 2.237 : KMH)));
    this.text(speed, 6, sy, WHITE, 2);
    this.text(this.mph ? 'MPH' : 'KM/H', 8 + speed.length * 12, sy + 7, DIM);

    if (!free) {
      let y = 28;
      if (o) {
        this.arrow(sim, o, W / 2, 36);
        this.text(Math.round(Math.hypot(o.x - p.x, o.z - p.z)) + 'M', W / 2, 48, WHITE, 1, 0.5);
        y = 60;
      }
      y = this.wrapped(career.note || career.hint, y, career.note ? RED : WHITE, portrait ? 114 : W - 200);
      if (career.meter) this.bar(W / 2 - 40, y + 2, 80, career.meter.label, career.meter.value, RED);
    }
    notices.forEach((n, i) => this.text(n.text, W / 2, H * 0.42 + i * 10, n.color || YELLOW, 1, 0.5));
    if (sim.bust > 0.5) this.text('BUSTED IN ' + Math.ceil(3 - sim.bust), W / 2, H * 0.36, RED, 1, 0.5);
  }

  // ---------- Menus ----------

  shade(a) {
    this.ctx.fillStyle = `rgba(8,6,12,${a})`;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // Movie-poster title: stacked colour stripes behind big letters
  title(items, selected, money, touch, version) {
    const { width: W, height: H } = this.canvas, c = this.ctx;
    const s = W >= 300 ? 6 : 5, y = Math.round(H * 0.11);
    ['#7c1c24', '#c04028', '#e88030', '#f8c830'].forEach((col, i) => { c.fillStyle = col; c.fillRect(0, y + 14 + i * 7, W, 5); });
    this.text('CORVANE', W / 2, y, WHITE, s, 0.5);
    this.text('WHEELMAN FOR HIRE', W / 2, y + 7 * s + 10, YELLOW, 1, 0.5);
    this.menu(items, selected, Math.min(H * 0.45, H - items.length * 17 - 18));
    this.text(touch ? 'TAP' : 'ARROWS + ENTER', 6, H - 11, DIM);
    this.text('V' + version, W - 6, H - 11, DIM, 1, 1);
    if (money) this.text('$' + money, W - 6, 6, YELLOW, 1, 1);
  }

  menu(items, selected, y, step = 17) {
    const W = this.canvas.width, w = 164, x = Math.round(W / 2 - w / 2);
    this.hits = items.map((item, i) => {
      const yy = Math.round(y + i * step), on = i === selected;
      this.ctx.fillStyle = on ? '#c04028' : 'rgba(16,12,20,.72)';
      this.ctx.fillRect(x, yy - 4, w, 15);
      const col = on ? WHITE : DIM;
      if (item.value) {
        this.text(item.label, x + 6, yy, col);
        this.text(`< ${item.value()} >`, x + w - 5, yy, on ? YELLOW : DIM, 1, 1);
      } else this.text(item.label, W / 2, yy, col, 1, 0.5);
      return { x0: x, x1: x + w, y0: yy - 5, y1: yy + step - 5 };
    });
  }

  panel({ title, color, lines, at = 0.6 }, items, selected) {
    const { width: W, height: H } = this.canvas;
    this.shade(0.62);
    let y = H * (items.length > 5 ? 0.06 : 0.18);
    this.text(title, W / 2, y, color, title.length * 12 < W ? 2 : 1, 0.5);
    y += 24;
    for (const l of lines) y = this.wrapped(l, y, WHITE) + 3;
    const room = H - 6 - items.length * 17;
    this.menu(items, selected, Math.min(Math.max(y + 8, H * at), Math.max(y + 4, room)));
  }

  garage(spec, career, model, price, items, selected) {
    const { width: W, height: H } = this.canvas, c = this.ctx, portrait = H > W;
    c.fillStyle = 'rgba(8,6,12,.7)'; c.fillRect(0, 0, W, 30);
    this.text(spec.name, 8, 5, WHITE, 2);
    this.text(spec.brand + ' - ' + spec.type, 8, 21, YELLOW);
    this.text('$' + career.money, W - 8, 5, YELLOW, 1, 1);
    const tag = model === career.car ? 'IN USE' : career.owned.includes(model) ? 'OWNED' : '$' + price;
    this.text(tag, W - 8, 18, career.owned.includes(model) || career.money >= price ? WHITE : RED, 1, 1);
    const stats = [['SPEED', (spec.max - 34) / 25], ['POWER', (spec.power - 8) / 13], ['GRIP', (spec.grip * spec.turn - 0.6) / 1.05], ['ARMOUR', (1.55 - spec.armor) / 1.15]];
    c.fillStyle = 'rgba(8,6,12,.6)'; c.fillRect(6, 36, 78, stats.length * 19 + 4);
    stats.forEach(([label, v], i) => this.bar(10, 40 + i * 19, 70, label, 8 + v * 92, YELLOW));
    this.menu(items, selected, H - items.length * 16 - (portrait ? 30 : 4), 16);
  }

  clear() { this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
}
