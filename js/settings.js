// Player preferences, kept separately from the career save.
import { DIFFICULTY } from './sim.js';

const KEY = 'corvane.settings';
const DEFAULTS = { music: 6, effects: 8, difficulty: 1, pixels: 1, shake: true, mph: false };
export const PIXELS = [{ name: 'CHUNKY', rows: 180 }, { name: 'CLASSIC', rows: 240 }, { name: 'FINE', rows: 400 }];

export function loadSettings() {
  const s = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k]) s[k] = saved[k];
  } catch { /* unreadable settings: use the defaults */ }
  const int = (v, max) => Math.max(0, Math.min(max, Math.round(v) || 0));
  s.music = int(s.music, 10); s.effects = int(s.effects, 10);
  s.difficulty = int(s.difficulty, DIFFICULTY.length - 1); s.pixels = int(s.pixels, PIXELS.length - 1);
  return s;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage may be blocked */ }
}

// Menu rows; adj(+1 / -1) changes the value and applied() pushes it into the game
export function settingsItems(s, applied) {
  const change = fn => dir => { fn(dir); saveSettings(s); applied(); };
  const range = (key, max) => change(d => { s[key] = (s[key] + d + max + 1) % (max + 1); });
  const flip = key => change(() => { s[key] = !s[key]; });
  const items = [
    { label: 'MUSIC', value: () => s.music || 'OFF', adj: range('music', 10) },
    { label: 'EFFECTS', value: () => s.effects || 'OFF', adj: range('effects', 10) },
    { label: 'DIFFICULTY', value: () => DIFFICULTY[s.difficulty].name, adj: range('difficulty', DIFFICULTY.length - 1) },
    { label: 'PIXELS', value: () => PIXELS[s.pixels].name, adj: range('pixels', PIXELS.length - 1) },
    { label: 'CAMERA SHAKE', value: () => (s.shake ? 'ON' : 'OFF'), adj: flip('shake') },
    { label: 'SPEED UNIT', value: () => (s.mph ? 'MPH' : 'KM/H'), adj: flip('mph') },
  ];
  if (document.fullscreenEnabled) {
    items.push({
      label: 'FULL SCREEN', value: () => (document.fullscreenElement ? 'ON' : 'OFF'),
      adj: () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); },
    });
  }
  return items;
}
