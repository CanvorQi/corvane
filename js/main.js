import { groundY, makeCity, signal, solidAt } from './city.js';
import { CARS, GARAGE, PAINT } from './cars.js';
import { DIFFICULTY, Sim } from './sim.js';
import { Career } from './career.js';
import { Renderer, IDENTITY, camera, mul, perspective, pose } from './gl.js';
import { T } from './textures.js';
import { RIMS, buildCity, carMesh, pedMesh, propMeshes, quad, wheel, wheelX } from './models.js';
import { BLUE, Hud, RED, YELLOW } from './hud.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Intro } from './intro.js';
import { PIXELS, loadSettings, saveSettings, settingsItems } from './settings.js';

const VERSION = '0.1';
const SAVE_KEY = 'corvane.save';
const FOV = 62 * Math.PI / 180;
const ENV = [
  { fog: [0.76, 0.8, 0.82], top: [0.28, 0.5, 0.8], light: [1, 1, 0.97], night: 0, far: 340 },
  { fog: [0.95, 0.62, 0.4], top: [0.36, 0.24, 0.48], light: [1, 0.8, 0.64], night: 0.4, far: 320 },
  { fog: [0.1, 0.1, 0.2], top: [0.02, 0.02, 0.07], light: [0.38, 0.39, 0.56], night: 1, far: 270 },
];

const view = document.getElementById('view'), overlay = document.getElementById('hud');
const settings = loadSettings();
const hud = new Hud(overlay), audio = new Audio();
const city = makeCity();
const sim = new Sim(city);
let career = new Career(sim, loadSave());

let r, cityMesh, cityChunks, wheelMeshes, props, peds;
const carMeshes = new Map();
let state = 'gate', selected = 0, items = [], free = false, panel = null, intro = null, shown = GARAGE[0], paused = false;
let env = structuredClone(ENV[1]), tod = 1;
const cam = { h: 0, x: 0, y: 0, z: 0, pitch: 0, shake: 0, hood: false, back: false, swing: 0 };
let clock = 0, notices = [], sparks = [], smoke = [], skids = [], lastRear = null;

function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
}
function store() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(career.data())); } catch { /* storage may be blocked */ }
}

function applySettings() {
  audio.setVolumes(settings.music / 10, settings.effects / 10);
  sim.difficulty = DIFFICULTY[settings.difficulty];
  hud.mph = settings.mph;
  resize();
}

// ---------- Flow. Menu items: { label, act } or { label, value, adj } ----------

function show(next, list = [], info = null, pick = 0) {
  state = next; items = list; selected = pick; panel = info;
  document.body.classList.toggle('driving', next === 'play');
  input.release();
}

function title() {
  career = new Career(sim, loadSave());
  sim.home();
  tod = 1;
  show('title', [
    { label: career.index ? 'CONTINUE' : 'START', act: () => begin(false) },
    { label: 'FREE RIDE', act: () => begin(true) },
    { label: 'GARAGE', act: garage },
    { label: 'SETTINGS', act: () => { paused = false; openSettings(title); } },
    ...(career.index || career.money || career.owned.length > 1 ? [{ label: 'NEW GAME', act: confirmNew }] : []),
  ]);
}

function confirmNew() {
  show('confirm', [
    { label: 'NO, GO BACK', act: title },
    { label: 'YES, ERASE IT', act: () => { career = new Career(sim); store(); begin(false); } },
  ], { title: 'START OVER?', color: RED, lines: ['YOUR JOBS, MONEY AND CARS WILL BE LOST.'] });
}

function openSettings(back) {
  show('settings', [...settingsItems(settings, applySettings), { label: 'BACK', act: back }], { title: 'SETTINGS', color: YELLOW, lines: [], at: 0.2 });
}

function garage() {
  shown = career.car;
  sim.home();
  tod = 0;
  const wear = () => { sim.player.setModel(shown); sim.player.color = career.paint; };
  const flip = d => { shown = GARAGE[(GARAGE.indexOf(shown) + d + GARAGE.length) % GARAGE.length]; wear(); };
  show('garage', [
    { label: 'CAR', value: () => `${GARAGE.indexOf(shown) + 1}/${GARAGE.length}`, adj: flip },
    { label: 'PAINT', value: () => `${career.paint + 1}/${PAINT.length}`, adj: d => { career.paint = (career.paint + d + PAINT.length) % PAINT.length; wear(); store(); } },
    {
      get label() { return career.owned.includes(shown) ? (career.car === shown ? 'YOUR CAR' : 'USE THIS CAR') : 'BUY FOR $' + CARS[shown].price; },
      act() {
        if (!career.owned.includes(shown)) {
          if (!career.buy(shown, CARS[shown].price)) { audio.beep([196, 147], 0.12); return; }
          audio.beep([523, 659, 784], 0.09);
        }
        career.car = shown;
        store();
      },
    },
    { label: 'BACK', act: () => { career.equip(); title(); } },
  ]);
}

function begin(freeRide) {
  free = freeRide;
  sim.home();
  career.equip();
  cam.follow = sim.player.h;
  clearFx();
  if (free) { tod = Math.floor(Math.random() * 3); show('play'); } else { career.start(); brief(); }
}

function clearFx() { notices = []; sparks = []; smoke = []; skids = []; lastRear = null; }

function brief() {
  tod = career.job.tod;
  show('brief', [{ label: 'DRIVE', act: () => show('play') }], { title: career.job.name, color: YELLOW, lines: ['JOB ' + (career.index + 1), career.job.brief] });
}

function retry() {
  clearFx();
  if (free) { begin(true); return; }
  career.retry();
  cam.follow = sim.player.h;
  show('play');
}

function result() {
  const quit = { label: 'QUIT', act: title };
  if (career.status === 'done') {
    store();
    audio.beep([523, 659, 784, 1047], 0.11);
    show('result', [{ label: 'NEXT JOB', act: () => { career.next(); brief(); } }, quit],
      { title: 'JOB DONE', color: YELLOW, lines: ['PAID $' + career.reward, 'TOTAL $' + career.money] });
  } else {
    audio.beep([330, 262, 196], 0.16);
    show('result', [{ label: 'RETRY', act: retry }, quit], { title: career.reason, color: RED, lines: [career.job.name + ' FAILED'] });
  }
}

function pause() {
  if (state === 'play') pauseMenu();
  else if (state === 'pause') show('play');
}
function pauseMenu() {
  show('pause', [
    { label: 'RESUME', act: () => show('play') },
    { label: 'SETTINGS', act: () => { paused = true; openSettings(pauseMenu); } },
    { label: 'QUIT', act: title },
  ], { title: 'PAUSED', color: YELLOW, lines: input.touch ? ['TAP THE RADAR FOR THE CITY MAP.'] : ['WASD OR ARROWS TO DRIVE. SPACE: HANDBRAKE.', 'M MAP. C CAMERA. V LOOK BACK. B MUSIC. N MUTE.'] });
}

function toggleMap() {
  audio.beep([state === 'map' ? 440 : 587], 0.05);
  show(state === 'map' ? 'play' : 'map');
}

function adjust(dir) {
  const item = items[selected];
  if (!item?.adj) return;
  item.adj(dir);
  audio.beep([dir > 0 ? 520 : 440], 0.05);
}
function choose() {
  const item = items[selected];
  if (!item) return;
  if (item.adj) { adjust(1); return; }
  audio.beep([660]);
  item.act();
}

// The first key or click unlocks sound, then the studio ident plays; the next one skips it
function wake() {
  audio.unlock();
  if (state === 'gate') { intro = new Intro(audio); state = 'intro'; return true; }
  if (state === 'intro' && intro.t > 0.4) { title(); return true; }
  return state === 'intro';
}

const input = new Input({
  gesture: () => audio.unlock(),
  key(code) {
    if (wake()) return;
    if (code === 'KeyN') audio.setMuted(!audio.muted);
    else if (code === 'KeyM' && (state === 'play' || state === 'map')) toggleMap();
    else if (state === 'map') { if (['Escape', 'KeyP', 'Enter', 'Space'].includes(code)) toggleMap(); }
    else if (code === 'KeyB') {
      settings.music = settings.music ? 0 : 6;
      saveSettings(settings); applySettings();
    } else if (code === 'KeyC' && state === 'play') cam.hood = !cam.hood;
    else if (code === 'Escape' || code === 'KeyP') {
      if (state === 'play' || state === 'pause') pause();
      else if (['settings', 'garage'].includes(state)) items[items.length - 1].act();
    } else if (items.length) {
      const move = d => { selected = (selected + d + items.length) % items.length; audio.beep([440], 0.04); };
      if (code === 'ArrowUp' || code === 'KeyW') move(-1);
      if (code === 'ArrowDown' || code === 'KeyS') move(1);
      if (code === 'ArrowLeft' || code === 'KeyA') adjust(-1);
      if (code === 'ArrowRight' || code === 'KeyD') adjust(1);
      if (code === 'Enter' || code === 'Space') choose();
    }
  },
});

overlay.addEventListener('click', e => {
  if (wake()) return;
  if (state === 'map') { toggleMap(); return; }
  const box = overlay.getBoundingClientRect();
  const x = (e.clientX - box.left) / box.width * overlay.width, y = (e.clientY - box.top) / box.height * overlay.height;
  if (state === 'play') {
    const b = hud.radarBox;
    if (b && x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1) toggleMap();
    return;
  }
  const hit = hud.hits.findIndex(h => x >= h.x0 && x < h.x1 && y >= h.y0 && y < h.y1);
  if (hit < 0) return;
  selected = hit;
  if (items[hit].adj) adjust(x > (hud.hits[hit].x0 + hud.hits[hit].x1) / 2 + 30 ? 1 : -1); else choose();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });

function notice(text, color) {
  notices.unshift({ text, color, t: 2.2 });
  notices.length = Math.min(notices.length, 3);
}

// ---------- Effects ----------

function handleEvents() {
  for (const e of sim.events) {
    if (state !== 'play') continue;
    if (!free) career.event(e);
    switch (e.t) {
      case 'crash':
        audio.crash(e.v);
        if (e.own && settings.shake) cam.shake = Math.min(0.5, cam.shake + e.v * 0.02);
        for (let k = 0; k < Math.min(14, e.v); k++) {
          sparks.push({ x: e.x, y: 0.7, z: e.z, vx: (Math.random() - 0.5) * 12, vy: Math.random() * 6, vz: (Math.random() - 0.5) * 12, t: 0.3 + Math.random() * 0.4 });
        }
        break;
      case 'prop': audio.thud(); break;
      case 'crime': notice(e.text, RED); break;
      case 'chase': notice('POLICE ON YOUR TAIL', BLUE); break;
      case 'escaped': notice('YOU LOST THEM'); audio.beep([523, 784]); break;
      case 'alarm': notice('CREW IS IN - GO GO GO'); audio.beep([880, 660, 880, 660], 0.1); break;
      case 'pickup': notice('GOT IT - CLOCK IS RUNNING'); audio.beep([523, 659]); break;
      case 'gate': audio.beep([784, 988], 0.07); break;
      case 'stolen': notice('SHE IS YOURS - BE GENTLE'); audio.beep([392, 523, 659], 0.1); break;
      case 'nearmiss': notice('NEAR MISS'); audio.beep([988], 0.05, 0.07); break;
      case 'wreck': if (e.kind === 'police') notice('COP CAR WRECKED'); break;
      case 'horn': audio.horn(); break;
    }
  }
  sim.events.length = 0;
}

const near = (o, d) => Math.abs(o.x - cam.x) < d && Math.abs(o.z - cam.z) < d;

function effects(dt) {
  const p = sim.player, fx = Math.sin(p.h), fz = -Math.cos(p.h), { axle, wide, half } = p.spec;
  const puff = (x, z, grey, size) => smoke.push({ x, y: p.y + 0.4, z, t: 0, life: 0.7 + Math.random() * 0.5, grey, size });

  const burning = p.slide > 3.5 || (p.throttle > 0 && p.speed < 6 && p.forward > 0.5);
  const rear = [-1, 1].map(s => [p.x - fx * axle - fz * s * (wide - 0.1), p.z - fz * axle + fx * s * (wide - 0.1)]);
  if (burning && lastRear) {
    rear.forEach(([x, z], i) => {
      const [u, v] = lastRear[i];
      if (Math.hypot(x - u, z - v) < 3) skids.push([u, v, x, z, groundY(city, u, v) + 0.03, groundY(city, x, z) + 0.03]);
      if (Math.random() < dt * 25) puff(x, z, 0.8, 0.32);
    });
    if (skids.length > 500) skids.splice(0, skids.length - 500);
  }
  lastRear = rear;
  if (sim.damage > 55 && Math.random() < dt * (sim.damage - 50) * 0.5) puff(p.x + fx * half * 0.7, p.z + fz * half * 0.7, sim.damage > 80 ? 0.2 : 0.55, 0.4);
  for (const c of sim.cars) {
    if ((c.mode === 'wreck' || (c.kind === 'target' && c.hp < 60)) && Math.random() < dt * 9 && near(c, 90)) puff(c.x + Math.sin(c.h) * 1.6, c.z - Math.cos(c.h) * 1.6, 0.25, 0.6);
  }
  for (const s of sparks) { s.t -= dt; s.vy -= 16 * dt; s.x += s.vx * dt; s.y = Math.max(0.05, s.y + s.vy * dt); s.z += s.vz * dt; }
  sparks = sparks.filter(s => s.t > 0);
  for (const s of smoke) { s.t += dt; s.y += dt * 1.6; }
  smoke = smoke.filter(s => s.t < s.life);
  for (const n of notices) n.t -= dt;
  notices = notices.filter(n => n.t > 0);
}

// ---------- Camera ----------

// Clear distance from the player towards heading h, up to want
function clearance(h, want) {
  const p = sim.player, fx = Math.sin(h), fz = -Math.cos(h);
  let d = 1;
  while (d < want && !solidAt(city, p.x + fx * (d + 0.6), p.z + fz * (d + 0.6))) d += 0.3;
  return d;
}

function moveCamera(dt) {
  const p = sim.player;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  if (state === 'garage') {
    const a = clock * 0.5, d = 4 + p.spec.half * 0.65;
    // Look slightly past the car so it sits beside the stats
    Object.assign(cam, { x: p.x - Math.sin(a) * d, z: p.z + Math.cos(a) * d, y: 1.8 + p.spec.roof * 0.3, h: a - (view.width > view.height ? 0.16 : 0), pitch: -0.37 });
    return;
  }
  if (state === 'title' || state === 'gate' || state === 'intro' || state === 'confirm' || (state === 'settings' && !paused)) {
    // Slow orbit over the rooftops, looking in at the river and the cathedral
    const a = clock * 0.05, d = 215;
    Object.assign(cam, { x: Math.sin(a) * d, y: 44, z: 40 + Math.cos(a) * d, h: -a - 0.35, pitch: -0.15 });
    return;
  }
  // Drift: look partly along the direction of travel rather than the nose
  const travel = p.forward > 4 ? wrap(Math.atan2(p.vx, -p.vz) - p.h) * 0.45 : 0;
  cam.follow = wrap((cam.follow ?? p.h) + wrap(p.h + travel - (cam.follow ?? p.h)) * Math.min(1, 6 * dt));
  if (cam.hood) cam.follow = p.h;
  // Reversing: swing round to the nose and look back over the car, unless a wall ahead leaves no room
  if (p.throttle < 0 && p.forward < -1) cam.back ||= clearance(p.h, p.spec.half + 2) >= p.spec.half + 2;
  else if (p.throttle > 0 || p.forward > -0.3) cam.back = false;
  const swing = cam.back ? Math.PI : 0;
  cam.swing = cam.hood ? swing : cam.swing + (swing - cam.swing) * Math.min(1, 8 * dt);
  cam.h = cam.follow + cam.swing + (input.held('KeyV') ? Math.PI : 0);
  const fx = Math.sin(cam.h), fz = -Math.cos(cam.h);
  cam.shake = Math.max(0, cam.shake - dt * 1.2);
  const jolt = () => (Math.random() - 0.5) * cam.shake;
  if (cam.hood) {
    Object.assign(cam, { x: p.x + fx * 0.3, z: p.z + fz * 0.3, y: p.y + p.spec.roof + 0.17 + jolt(), pitch: -0.05 + p.pitch });
    return;
  }
  // Pull in when a wall is in the way
  const want = 4.2 + p.spec.half + p.speed * 0.035, d = clearance(cam.h + Math.PI, want);
  cam.dist = Math.min(d, (cam.dist ?? want) + 6 * dt);
  Object.assign(cam, { x: p.x - fx * cam.dist + jolt(), z: p.z - fz * cam.dist + jolt(), y: p.y + 1.6 + p.spec.roof * 0.95 + jolt(), pitch: -0.17 });
}

// ---------- Rendering ----------

function carMeshFor(c) {
  const key = c.mode === 'wreck' ? c.model + '/wreck' : c.model + '/' + c.color;
  if (!carMeshes.has(key)) {
    const spec = c.mode === 'wreck' ? { ...c.spec, police: false, taxi: false, wreck: true } : c.spec;
    carMeshes.set(key, r.mesh(carMesh(spec, c.mode === 'wreck' ? [0.16, 0.14, 0.13] : PAINT[c.color])));
  }
  return carMeshes.get(key);
}

function render() {
  const w = view.width, h = view.height, p = sim.player;
  const fov = h > w ? FOV * 1.25 : FOV, aerial = cam.y > 20;
  const far = aerial ? env.far * 1.5 : env.far;
  const vp = mul(perspective(fov, w / h, 0.4, far * 1.05), camera(cam.x, cam.y, cam.z, cam.h, cam.pitch));
  const fx = Math.sin(cam.h), fz = -Math.cos(cam.h);
  const horizon = 0.5 - Math.tan(cam.pitch) / Math.tan(fov / 2) / 2;
  const nose = p.spec.half - 0.2;
  const lamp = aerial || state === 'garage' ? [-9999, -9999, 0, 1] : [p.x + Math.sin(p.h) * nose, p.z - Math.cos(p.h) * nose, Math.sin(p.h), -Math.cos(p.h)];
  r.begin(vp, [cam.x, cam.y, cam.z], { ...env, far }, lamp, horizon, cam.h / fov);

  let first = true;
  for (const c of cityChunks) {
    const dx = c.x - cam.x, dz = c.z - cam.z;
    if (dx * dx + dz * dz > (far + 50) ** 2 || dx * fx + dz * fz < -60) continue;
    r.draw(cityMesh, first ? IDENTITY : null, c.first, c.count);
    first = false;
  }

  const inView = o => {
    const dx = o.x - cam.x, dz = o.z - cam.z, reach = aerial ? 420 : 190;
    return dx * fx + dz * fz > -6 && dx * dx + dz * dz < reach * reach;
  };
  const fxBuf = [], right = [Math.cos(cam.h), Math.sin(cam.h)];
  const sprite = (x, y, z, s, c, a = 1, tile = T.GLOW) => quad(fxBuf, [
    [x - right[0] * s, y - s, z - right[1] * s], [x + right[0] * s, y - s, z + right[1] * s],
    [x + right[0] * s, y + s, z + right[1] * s], [x - right[0] * s, y + s, z - right[1] * s]], tile, c, 1, 1, a);

  for (const [x0, z0, x1, z1, y0, y1] of skids) {
    if (!near({ x: x0, z: z0 }, 80)) continue;
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (z1 - z0) / l * 0.12, nz = -(x1 - x0) / l * 0.12;
    quad(fxBuf, [[x0 - nx, y0, z0 - nz], [x0 + nx, y0, z0 + nz], [x1 + nx, y1, z1 + nz], [x1 - nx, y1, z1 - nz]], T.WHITE, [0.06, 0.06, 0.07], 1, 1, 0.75);
  }

  for (const q of props) {
    for (const o of q.list) {
      if (!near(o, q.reach) || !inView(o)) continue;
      r.draw(q.mesh, pose(o.x, o.down ? o.y : o.base, o.z, o.h, -o.tilt));
      if (o.kind === 'signal' && !o.down) {
        const s = signal(o.node, o.d, sim.time), bx = o.x - Math.sin(o.h) * 0.27, bz = o.z + Math.cos(o.h) * 0.27;
        sprite(bx, o.base + 3.65 - [0.8, 0.4, 0][s], bz, 0.17, [[0.1, 1, 0.35], [1, 0.8, 0.1], [1, 0.12, 0.08]][s]);
      }
    }
  }

  const drawCar = c => {
    const { x, z, h: a, spec } = c, f = [Math.sin(a), -Math.cos(a)], s = [Math.cos(a), Math.sin(a)], L = spec.half, X = spec.wide;
    // Follow the slope of a bridge
    const ahead = groundY(city, x + f[0] * 1.5, z + f[1] * 1.5), behind = groundY(city, x - f[0] * 1.5, z - f[1] * 1.5);
    const slope = Math.abs(ahead - behind) > 0.2 || c.y > 0.3 ? Math.atan2(ahead - behind, 3) : 0;
    r.draw(carMeshFor(c), pose(x, c.y, z, a, c.pitch + slope, c.roll));
    for (const k of [-wheelX(spec), wheelX(spec)]) r.draw(wheelMeshes[c.mode === 'wreck' ? 'steel' : spec.look.rim], pose(x + s[0] * k + f[0] * spec.axle, c.y + 0.34 + slope * spec.axle, z + s[1] * k + f[1] * spec.axle, a + c.steer * 0.45));
    const at = (u, v) => [x + s[0] * u + f[0] * v, c.y + 0.05 + slope * v, z + s[1] * u + f[1] * v];
    quad(fxBuf, [at(-X - 0.1, -L - 0.2), at(X + 0.1, -L - 0.2), at(X + 0.1, L + 0.2), at(-X - 0.1, L + 0.2)], T.WHITE, [0.02, 0.02, 0.03], 1, 1, 0.55);
    if (c.throttle < 0 && c.forward > 0.5) for (const k of [-X + 0.25, X - 0.25]) sprite(x + s[0] * k - f[0] * (L + 0.1), c.y + 0.66, z + s[1] * k - f[1] * (L + 0.1), 0.16, [1, 0.15, 0.08]);
    if (c.kind === 'police' && c.mode === 'chase') {
      const on = Math.floor(sim.time * 8) % 2;
      for (const k of [-0.35, 0.35]) {
        const lit = (k > 0) === !!on;
        sprite(x + s[0] * k - f[0] * 0.4, c.y + spec.roof + 0.2, z + s[1] * k - f[1] * 0.4, lit ? 0.24 : 0.13, lit ? [0.2, 0.45, 1] : [0.08, 0.14, 0.36]);
      }
    }
    if (c.kind === 'target' && c.mode !== 'wreck') sprite(x, c.y + spec.roof + 1.8 + Math.sin(sim.time * 5) * 0.25, z, 0.35, [1, 0.15, 0.1]);
  };
  for (const c of sim.cars) {
    if (c === p && (cam.hood && state !== 'garage' || aerial)) continue;
    if (inView(c)) drawCar(c);
  }
  for (const q of sim.peds) {
    if (near(q, 90) && inView(q)) r.draw(peds[q.color], pose(q.x, 0.14 + q.hop + Math.abs(Math.sin(q.s * 4)) * 0.05, q.z, q.h, 0, Math.sin(q.s * 4) * 0.05));
  }

  for (const s of sparks) sprite(s.x, s.y, s.z, 0.05, [1, 0.8, 0.3]);
  for (const s of smoke) {
    const k = s.t / s.life;
    sprite(s.x, s.y, s.z, s.size * (0.6 + k * 1.8), [s.grey, s.grey, s.grey], 0.6 * (1 - k), T.WHITE);
  }

  // Objective: a dithered ring of light
  const o = !aerial && state !== 'garage' && !free && career.objective;
  if (o && !o.car) {
    const ring = (rad, y1, a) => {
      for (let k = 0; k < 10; k++) {
        const u = k / 10 * Math.PI * 2 + clock, v = u + Math.PI / 5;
        const A = [o.x + Math.cos(u) * rad, o.z + Math.sin(u) * rad], B = [o.x + Math.cos(v) * rad, o.z + Math.sin(v) * rad];
        quad(fxBuf, [[A[0], 0.1, A[1]], [B[0], 0.1, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]], T.GLOW, k % 2 ? [1, 0.78, 0.15] : [1, 0.5, 0.1], 1, 1, a);
      }
    };
    ring(career.job.type === 'race' ? 9 : 6, 1.6, 0.5);
    ring(0.7, 40, 0.35);
  }
  r.drawDynamic(fxBuf);
}

function drawHud(dt) {
  if (state === 'gate') {
    hud.clear(); hud.shade(1);
    if (clock % 1 < 0.6) hud.text(input.touch ? 'TAP TO START' : 'PRESS ANY KEY', overlay.width / 2, overlay.height / 2 - 4, '#f0ece0', 1, 0.5);
    return;
  }
  if (state === 'intro') { if (intro.draw(hud, dt)) title(); return; }
  hud.clear();
  if (state === 'title') hud.title(items, selected, career.money, input.touch, VERSION);
  else if (state === 'garage') hud.garage(CARS[shown], career, shown, CARS[shown].price, items, selected);
  else if (state === 'map') hud.cityMap(sim, free ? null : career.objective, input.touch);
  else if (panel) hud.panel(panel, items, selected);
  else hud.drive(sim, career, notices, free);
}

// ---------- Loop ----------

function resize() {
  const W = innerWidth, H = innerHeight, a = W / H, rows = PIXELS[settings.pixels].rows;
  const fit = (short, long) => (a >= 1 ? [Math.min(long, Math.round(short * a)), short] : [short, Math.min(long, Math.round(short / a))]);
  [view.width, view.height] = fit(rows, rows * 2.4);
  // Text always lives on the classic grid, whatever the 3D resolution
  [overlay.width, overlay.height] = fit(240, 576);
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000 || 0.016));
  last = now;
  clock += dt;
  input.poll();

  if (state === 'play' || state === 'title') {
    // Substeps keep the physics stable at any refresh rate
    const n = Math.ceil(dt * 60 - 0.01), controls = state === 'play' ? input.drive() : { throttle: 0, steer: 0, handbrake: true };
    for (let k = 0; k < n; k++) {
      sim.step(dt / n, controls);
      if (state === 'play' && !free) career.update(dt / n);
    }
  }
  handleEvents();
  if (state === 'play') {
    effects(dt);
    if (!free && career.status !== 'active') result();
    else if (free && (sim.damage >= 100 || sim.busted)) {
      show('result', [{ label: 'RETRY', act: retry }, { label: 'QUIT', act: title }], { title: sim.busted ? 'BUSTED' : 'CAR WRECKED', color: RED, lines: ['FREE RIDE OVER'] });
    }
  }
  const to = ENV[tod], k = Math.min(1, dt * 2);
  for (const key of ['fog', 'top', 'light']) env[key] = env[key].map((v, i) => v + (to[key][i] - v) * k);
  env.night += (to.night - env.night) * k;
  env.far += (to.far - env.far) * k;

  moveCamera(dt);
  if (state !== 'gate' && state !== 'intro') render();
  drawHud(dt);
  audio.update(state === 'play' ? sim : null, state !== 'gate' && state !== 'intro', state === 'play' && sim.chase);
}

function boot() {
  r = new Renderer(view);
  const built = buildCity(city);
  cityMesh = r.mesh(built.data);
  cityChunks = built.chunks;
  wheelMeshes = Object.fromEntries(Object.keys(RIMS).map(k => [k, r.mesh(wheel([], 0, 0, 0, k))]));
  for (const q of city.props) q.base = groundY(city, q.ox, q.oz);
  props = Object.entries(propMeshes()).map(([kind, data]) => ({ mesh: r.mesh(data), reach: kind === 'signal' || kind === 'lamp' ? 140 : 90, list: city.props.filter(q => q.kind === kind) }));
  peds = [0, 1, 2, 3].map(k => r.mesh(pedMesh(k)));
  hud.buildMap(city);
  applySettings();
  addEventListener('resize', resize);
  requestAnimationFrame(frame);
  if (location.hash === '#debug') window.corvane = { sim, city, cam, get career() { return career; }, get state() { return state; }, get items() { return items.map(i => i.label); }, title, begin, garage, chunks: cityChunks, verts: cityMesh.count, setTime: t => { tod = t; } };
}

try { boot(); } catch (e) {
  console.error(e);
  document.getElementById('error').hidden = false;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Service worker:', e));
