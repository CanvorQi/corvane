// Everything is synthesised: engine, tyres, sirens, crashes and a small funk loop.

const midi = n => 440 * 2 ** ((n - 69) / 12);
// 32 sixteenths, original two-bar riff in E minor (0 = rest)
const BASS = [28, 0, 0, 28, 0, 0, 40, 0, 38, 0, 35, 0, 0, 33, 34, 35, 28, 0, 0, 28, 0, 31, 0, 0, 33, 0, 0, 34, 35, 0, 38, 0];
const STABS = { 4: [59, 62, 66], 7: [59, 62, 66], 20: [57, 61, 64], 26: [59, 62, 66] };

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.levels = [0.6, 0.8]; }

  // Browsers only allow sound after a user gesture
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = this.gain(0);          // everything
    this.master = this.gain(1);       // effects
    this.music = this.gain(1);
    this.master.connect(this.out);
    this.music.connect(this.out);
    this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
    this.setVolumes(...this.levels);
    this.setMuted(this.muted);

    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    this.engine = this.gain(0);
    const low = this.filter('lowpass', 500);
    this.engineLow = low;
    low.connect(this.engine).connect(this.master);
    this.oscs = [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.01]].map(([type, k]) => {
      const o = c.createOscillator();
      o.type = type; o.connect(low); o.start();
      return { o, k };
    });
    this.skid = this.loop('bandpass', 1500, 4);
    this.wind = this.loop('lowpass', 420, 0.5);
    this.siren = this.gain(0);
    this.sirenOsc = c.createOscillator();
    this.sirenOsc.type = 'square';
    this.sirenOsc.connect(this.filter('bandpass', 1000)).connect(this.siren).connect(this.master);
    this.sirenOsc.start();
    this.step = 0; this.next = c.currentTime + 0.1;
  }

  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  filter(type, f, q = 1) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  loop(type, f, q) {
    const s = this.ctx.createBufferSource(), g = this.gain(0);
    s.buffer = this.noiseBuf; s.loop = true;
    s.connect(this.filter(type, f, q)).connect(g).connect(this.master);
    s.start();
    return g;
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.value = m ? 0 : 0.6;
  }

  setVolumes(music, effects) {
    this.levels = [music, effects];
    if (!this.ctx) return;
    this.music.gain.value = music * 0.85;
    this.master.gain.value = effects * 1.1;
  }

  // Called every frame with the live state; pass null to idle everything
  update(sim, playing, racing) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, to = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k);
    if (sim) {
      const p = sim.player, v = Math.abs(p.forward), gears = [0, 11, 20, 31, 60];
      let g = 0;
      while (v > gears[g + 1]) g++;
      const rev = 0.25 + 0.75 * (v - gears[g] * 0.55) / (gears[g + 1] - gears[g] * 0.55);
      const f = 34 + rev * 78;
      for (const { o, k } of this.oscs) to(o.frequency, f * k);
      to(this.engineLow.frequency, 260 + rev * 700 + (p.throttle > 0 ? 500 : 0));
      to(this.engine.gain, 0.11 + (p.throttle > 0 ? 0.07 : 0));
      to(this.skid.gain, p.slide > 3.5 ? Math.min(0.3, (p.slide - 3.5) * 0.05) : 0);
      to(this.wind.gain, Math.min(0.12, v * 0.0026));
      let near = Infinity;
      for (const q of sim.cars) if (q.kind === 'police' && q.mode === 'chase') near = Math.min(near, Math.hypot(q.x - p.x, q.z - p.z));
      to(this.siren.gain, sim.chase && near < 200 ? 0.13 * (1 - near / 200) ** 1.5 : 0);
      to(this.sirenOsc.frequency, 780 + Math.sin(t * (near < 30 ? 14 : 3.2)) * 260, 0.02);
    } else for (const n of [this.engine, this.skid, this.wind, this.siren]) to(n.gain, 0);
    if (playing) this.sequence(racing);
  }

  sequence(fast) {
    const c = this.ctx, len = 60 / (fast ? 126 : 104) / 4;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.02; // tab was asleep
    while (this.next < c.currentTime + 0.12) {
      const s = this.step++ % 32, t = this.next;
      this.next += len;
      if (!this.levels[0]) continue;
      if (BASS[s]) this.note('sawtooth', midi(BASS[s] + 12), t, len * 1.6, 0.3, 420);
      if (STABS[s]) for (const n of STABS[s]) this.note('square', midi(n), t, 0.09, 0.045, 1800);
      if (s % 8 === 0 || s === 10 || s === 27) this.kick(t);
      if (s % 8 === 4) this.burst(t, 0.14, 0.2, 'highpass', 1400, this.music);
      if (s % 2 === 0 || fast) this.burst(t, 0.03, s % 4 === 2 ? 0.12 : 0.06, 'highpass', 7000, this.music);
    }
  }

  note(type, f, t, len, vol, cut) {
    const o = this.ctx.createOscillator(), g = this.gain(0);
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(this.filter('lowpass', cut, 5)).connect(g).connect(this.music);
    o.start(t); o.stop(t + len);
  }

  kick(t) {
    const o = this.ctx.createOscillator(), g = this.gain(0);
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.music);
    o.start(t); o.stop(t + 0.17);
  }

  burst(t, len, vol, type, f, out = this.master) {
    const s = this.ctx.createBufferSource(), g = this.gain(0);
    s.buffer = this.noiseBuf;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(this.filter(type, f)).connect(g).connect(out);
    s.start(t, Math.random() * 0.5, len);
  }

  beep(freqs, len = 0.08, vol = 0.12, type = 'square') {
    if (!this.ctx) return;
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.gain(0), t = this.ctx.currentTime + i * len;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + len * 1.5);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + len * 1.5);
    });
  }

  crash(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = Math.min(1, v / 20);
    this.burst(t, 0.12 + k * 0.4, 0.25 + k * 0.5, 'lowpass', 900 + k * 1600);
    if (v > 8) this.burst(t + 0.04, 0.35, 0.18 * k, 'highpass', 4200);
  }
  // A car tearing past, tyres and all
  pass() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.gain(0);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(190, t + 0.6);
    o.frequency.linearRampToValueAtTime(85, t + 1.3);
    g.gain.setValueAtTime(0.02, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.65);
    g.gain.linearRampToValueAtTime(0.001, t + 1.35);
    o.connect(this.filter('lowpass', 1100)).connect(g).connect(this.master);
    o.start(t); o.stop(t + 1.4);
    this.burst(t + 0.25, 0.9, 0.3, 'bandpass', 1700);
  }
  thud() { if (this.ctx) this.burst(this.ctx.currentTime, 0.12, 0.25, 'lowpass', 700); }
  horn() { this.beep([392], 0.35, 0.07, 'sawtooth'); this.beep([494], 0.35, 0.07, 'sawtooth'); }
}
