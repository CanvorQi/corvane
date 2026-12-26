// All textures are generated in code: 32x32 tiles, row 0 at the bottom.
import { makeRng } from './city.js';

export const TILE = 32;
export const T = Object.fromEntries([
  'WHITE', 'GLOW', 'ASPHALT', 'ROAD', 'ZEBRA', 'WALK', 'COBBLE', 'GRASS', 'WATER', 'LEAF',
  'SHUTTER', 'STONE', 'TIMBER', 'BRICK', 'SHOP', 'CAFE', 'ARCADE', 'SLATE', 'SHINGLE', 'HOUSE',
  'GOTHIC', 'ROSE', 'WALLS', 'LATTICE', 'CRATE', 'AWNING',
  'GLASS', 'GRILLE', 'PLATE',
].map((name, k) => [name, k]));

const GLOW = 0, LIT = 128, MATTE = 255;

export function makeTextures() {
  const rng = makeRng(42);
  const out = new Uint8Array(Object.keys(T).length * TILE * TILE * 4);
  const put = (tile, fn) => {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const [r, g, b, a = MATTE] = fn(x, y);
        const o = (tile * TILE * TILE + y * TILE + x) * 4;
        out[o] = Math.max(0, Math.min(255, r)); out[o + 1] = Math.max(0, Math.min(255, g));
        out[o + 2] = Math.max(0, Math.min(255, b)); out[o + 3] = a;
      }
    }
  };
  const grey = (v, n = 0) => { const k = v + (rng() - 0.5) * n; return [k, k, k]; };
  const asphalt = () => { const k = 78 + (rng() - 0.5) * 14; return [k, k, k + 4]; };

  // ---------- Ground ----------
  put(T.WHITE, () => [255, 255, 255]);
  put(T.GLOW, () => [255, 255, 255, GLOW]);
  put(T.ASPHALT, asphalt);
  // One tile spans the full width of an avenue
  put(T.ROAD, (x, y) => {
    if ((x === 15 || x === 16) && y < 18) return [206, 204, 196];
    if (x === 1 || x === 30) return [170, 168, 162];
    if (x % 8 === 4) { const k = 68 + rng() * 8; return [k, k, k + 3]; }
    return asphalt();
  });
  put(T.ZEBRA, (x, y) => (x % 4 < 2 && y > 5 && y < 27 ? grey(196, 18) : asphalt()));
  put(T.WALK, (x, y) => (x % 8 === 0 || y % 8 === 0 ? grey(126, 6) : grey(156, 16)));
  put(T.COBBLE, (x, y) => {
    const row = Math.floor(y / 4), bx = (x + (row % 2) * 2) % 4;
    if (y % 4 === 0 || bx === 0) return [74, 70, 68];
    const k = ((row * 7 + Math.floor((x + (row % 2) * 2) / 4) * 13) % 5) * 7 + rng() * 6;
    return [112 + k, 105 + k, 98 + k];
  });
  put(T.GRASS, () => { const k = rng() * 26; return [70 + k, 108 + k, 46 + k * 0.5]; });
  put(T.WATER, (x, y) => {
    const w = Math.sin(x * 0.4 + Math.sin(y * 0.8) * 2) + Math.sin(y * 0.6);
    return w > 1.35 ? [126, 164, 166] : [44 + w * 7, 88 + w * 9, 104 + w * 9];
  });
  put(T.LEAF, () => { const k = rng() * 70; return [44 + k * 0.7, 82 + k, 32 + k * 0.4]; });

  // ---------- Facades: 8 m square, two floors. Some windows light up at night. ----------
  const lamps = () => { const on = Array.from({ length: 16 }, () => rng() < 0.42); return (x, y) => on[(x >> 3) + 4 * (y >> 4)]; };
  const pane = (x, y, on) => { const k = (x + y) % 6 === 0 ? 30 : 0; return [66 + k, 84 + k, 100 + k, on ? LIT : MATTE]; };

  // Rendered walls with wooden shutters, one window per 4 m
  let lit = lamps();
  put(T.SHUTTER, (x, y) => {
    const wx = x % 16, wy = y % 16;
    if (wy >= 3 && wy < 13) {
      if (wx >= 6 && wx < 10) return wx === 8 && wy !== 12 || wy === 8 ? [226, 222, 212] : pane(x, y, lit(x, y));
      if ((wx >= 3 && wx < 6) || (wx >= 10 && wx < 13)) return wy % 2 ? [74, 104, 92] : [58, 86, 78];
    }
    if (wy === 2 && wx > 4 && wx < 11) return [206, 200, 188];
    if (wy === 1 && wx > 4 && wx < 11 && rng() < 0.6) return [186, 62, 66]; // geraniums
    return grey(228, 14);
  });
  // Grand boulevard stone: tall windows, iron balconies, string courses
  lit = lamps();
  put(T.STONE, (x, y) => {
    const wx = x % 8, wy = y % 16;
    if (wy === 0) return grey(188, 6);
    if (wy === 15) return grey(236, 6);
    if (wx >= 2 && wx < 6 && wy >= 2 && wy < 13) {
      if (wy < 5) return (x + y) % 2 ? [40, 40, 44] : [96, 104, 110];
      return wx === 4 || wy === 12 ? grey(232) : pane(x, y, lit(x, y));
    }
    if (wy === 13 && wx > 0 && wx < 7) return grey(240);
    if (wx === 0) return grey(196, 8);
    return grey(218, 10);
  });
  // Half-timbered old town
  lit = lamps();
  put(T.TIMBER, (x, y) => {
    const wx = x % 16, wy = y % 16, beam = [92, 58, 38];
    if (wy < 2 || wx < 2) return beam;
    if (wx >= 6 && wx < 12 && wy >= 5 && wy < 12) return wx === 6 || wx === 11 || wy === 5 || wy === 11 || wx === 8 ? beam : pane(x, y, lit(x, y));
    if (Math.abs(wx - 2 - (wy - 2) * 0.35) < 0.9 || Math.abs(15 - wx - (wy - 2) * 0.35) < 0.9) return beam;
    return grey(232, 14);
  });
  // Canal-house brick with white window frames
  lit = lamps();
  put(T.BRICK, (x, y) => {
    const wx = x % 8, wy = y % 16;
    if (wx >= 1 && wx < 7 && wy >= 3 && wy < 13) {
      if (wx === 1 || wx === 6 || wy === 3 || wy === 12 || wy === 8) return [236, 232, 222];
      return pane(x, y, lit(x, y));
    }
    return y % 3 === 0 || (x + (Math.floor(y / 3) % 2) * 2) % 4 === 0 ? grey(176, 10) : grey(206, 30);
  });

  // ---------- Ground floors ----------
  put(T.SHOP, (x, y) => {
    if (y > 28) return grey(200, 6);
    if (y > 23) return [38, 66, 62]; // painted fascia
    if (x % 16 < 2 || y < 4) return [30, 54, 52];
    if (x > 19 && x < 28 && y < 21) return x === 26 && y === 11 ? [230, 200, 90] : x === 20 || x === 27 ? [30, 54, 52] : [104, 118, 112, LIT];
    return (x + y) % 9 === 0 ? [150, 164, 160, LIT] : [104, 122, 122, LIT];
  });
  put(T.CAFE, (x, y) => {
    if (y > 27) return grey(206, 6);
    if (y > 18) return x % 8 < 4 ? [178, 44, 48] : [236, 228, 212];
    if (y === 18) return x % 8 < 4 ? [120, 28, 34] : [180, 172, 158];
    if (x % 8 < 1 || y < 5) return [92, 58, 38];
    return (x * 3 + y) % 11 === 0 ? [170, 140, 90, LIT] : [122, 102, 74, LIT];
  });
  put(T.ARCADE, (x, y) => {
    const wx = x % 16 - 7.5, r = Math.hypot(wx, Math.max(0, y - 15));
    if (r < 5.2) return y < 14 && Math.abs(wx) > 1.2 && Math.abs(wx) < 4 ? [70, 66, 66, LIT] : [48, 46, 50];
    if (r < 6.6) return grey(238, 6);
    if (y > 28) return grey(238);
    return y % 6 === 0 ? grey(178) : grey(214, 8);
  });

  // ---------- Roofs ----------
  // Mansard slate with a dormer window every 4 m
  put(T.SLATE, (x, y) => {
    const wx = x % 16;
    if (wx > 4 && wx < 11 && y > 5 && y < 22) return wx === 5 || wx === 10 || y > 19 || y < 7 ? [214, 208, 194] : [80, 94, 108, LIT];
    return y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 2) % 4 === 0 ? grey(72, 6) : [92 + rng() * 12, 98 + rng() * 12, 112 + rng() * 12];
  });
  put(T.SHINGLE, (x, y) => (y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 2) % 4 === 0 ? grey(140, 10) : grey(204, 34)));
  put(T.HOUSE, (x, y) => {
    if (x > 13 && x < 20 && y < 17) return x === 18 && y === 8 ? [230, 200, 90] : [64, 88, 82];
    const w = (x > 3 && x < 10) || (x > 22 && x < 29);
    if (w && y > 8 && y < 19) return x % 7 === 5 || y === 13 ? grey(236) : [84, 104, 122, LIT];
    if (y > 8 && y < 19 && ((x > 1 && x < 12) || (x > 20 && x < 31))) return [70, 100, 88];
    return grey(228, 10);
  });

  // ---------- Landmarks and props ----------
  put(T.WALLS, (x, y) => (y % 8 === 0 || (x + (y >> 3) % 2 * 4) % 8 === 0 ? grey(158, 8) : grey(206, 20)));
  put(T.GOTHIC, (x, y) => {
    const wx = Math.abs(x % 16 - 7.5), top = 26 - wx * 1.6;
    if (wx < 4 && y > 4 && y < top) return wx < 0.6 || y % 8 === 4 ? grey(120) : [[86, 60, 120, LIT], [60, 90, 130, LIT], [130, 60, 60, LIT]][(x + (y >> 2)) % 3];
    if (wx < 5 && y > 3 && y < top + 2) return grey(232, 6);
    return y % 8 === 0 ? grey(170, 6) : grey(204, 16);
  });
  put(T.ROSE, (x, y) => {
    const dx = x - 15.5, dy = y - 15.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (r > 13) return grey(204, 16);
    if (r > 11.5 || r < 2.5 || Math.abs(Math.sin(a * 6)) < 0.22) return grey(228);
    return [r > 7 ? 60 : 150, 66, r > 7 ? 140 : 80, LIT];
  });
  put(T.LATTICE, (x, y) => ((x + y) % 16 < 3 || (x - y + 32) % 16 < 3 || y % 16 < 2 || x < 2 || x > 29 ? grey(210, 16) : grey(74, 10)));
  put(T.CRATE, (x, y) => (x < 2 || y < 2 || x > 29 || y > 29 ? [120, 84, 48] : y > 13 && y < 18 ? [214, 188, 140] : [176 + rng() * 14, 134 + rng() * 12, 84]));
  put(T.AWNING, x => (x % 8 < 4 ? [255, 255, 255] : [226, 90, 60]));

  // ---------- Cars ----------
  // Sky reflected in a slanted band
  put(T.GLASS, (x, y) => {
    const d = (x + y * 0.8) % 40, k = y * 0.7;
    return d > 17 && d < 23 || d > 25 && d < 27 ? [92 + k, 112 + k, 128 + k] : [26 + k, 32 + k, 42 + k];
  });
  put(T.GRILLE, (x, y) => (y % 6 < 2 ? [150, 150, 152] : [24, 24, 28]));
  // Blue strip and dark characters, readable as nothing in particular
  put(T.PLATE, (x, y) => {
    if (x < 4) return [40, 70, 170];
    return y > 6 && y < 25 && x > 6 && x < 30 && x % 5 !== 1 && (x * 3 + (y >> 2) * 5) % 7 < 5 ? [40, 40, 44] : [236, 234, 224];
  });
  return out;
}
