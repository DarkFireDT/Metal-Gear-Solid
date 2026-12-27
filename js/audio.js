// All sound is synthesised, so there is nothing to download
import {clamp, rnd} from './core.js';
let C, master, noiseBuf, rainG, humG, musG, sfxG, next = 0, beat = 0, mode = 'infil';
export const audio = {vol: .8,
  init() { if (C) { C.resume(); return; } try { C = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    master = C.createGain(); master.gain.value = this.vol; const comp = C.createDynamicsCompressor(); master.connect(comp); comp.connect(C.destination);
    noiseBuf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (f, q, type, g) => { const s = C.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = C.createGain(); v.gain.value = g; s.connect(b); b.connect(v); v.connect(master); s.start(0, Math.random()); return v; };
    rainG = loop(2600, .4, 'bandpass', 0); this.wind = loop(260, .6, 'bandpass', 0); humG = loop(90, 3, 'lowpass', 0);
    musG = C.createGain(); musG.gain.value = .5; musG.connect(master); sfxG = C.createGain(); sfxG.connect(master); next = C.currentTime + .1; },
  setVol(v) { this.vol = v; if (C) master.gain.value = v; },
  area(indoor) { if (!C) return; const t = C.currentTime; rainG.gain.setTargetAtTime(indoor ? .012 : .12, t, .5); this.wind.gain.setTargetAtTime(indoor ? .03 : .2, t, .5); humG.gain.setTargetAtTime(indoor ? .5 : .15, t, .5); },
  noise(dur, f, q, g, type = 'bandpass', f2) { if (!C) return; const t = C.currentTime, s = C.createBufferSource(); s.buffer = noiseBuf; const b = C.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur); b.Q.value = q; const v = C.createGain(); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(b); b.connect(v); v.connect(sfxG); s.start(t, Math.random()); s.stop(t + dur); },
  tone(f, dur, g, type = 'sine', f2, at = 0, out) { if (!C) return; const t = C.currentTime + at, o = C.createOscillator(), v = C.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + .008); v.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(v); v.connect(out || sfxG); o.start(t); o.stop(t + dur + .02); },
  // Volume falls off with distance from the player
  at(d, fn) { const k = clamp(1 - d / 22, 0, 1); if (k > .03) fn(k * k); },
  step(k, wet, metal) { this.noise(.09, metal ? 1500 : 420, metal ? 4 : 1, .28 * k, 'bandpass', metal ? 700 : 160); if (wet) this.noise(.12, 3200, 1, .06 * k); if (metal) this.tone(rnd(180, 230), .14, .05 * k, 'triangle'); },
  tranq() { this.noise(.07, 2400, 2, .4); this.tone(900, .05, .08, 'square', 300); }, slide() { this.noise(.04, 3800, 6, .18); setTimeout(() => this.noise(.04, 2800, 6, .2), 90); },
  shot(k = 1) { this.noise(.35, 1800, .3, 1.1 * k, 'lowpass', 180); this.tone(150, .16, .7 * k, 'triangle', 45); },
  ping(k = 1) { this.tone(rnd(1800, 2700), .22, .1 * k, 'triangle', 900); this.noise(.05, 5000, 3, .2 * k); }, knock() { for (const t of [0, .16]) { this.tone(210, .12, .5, 'triangle', 120, t); this.tone(640, .06, .15, 'square', 400, t); } },
  clink() { this.tone(2400, .1, .16, 'triangle', 1700); this.tone(1700, .12, .12, 'triangle', 1200, .12); }, thud(k = 1) { this.tone(90, .18, .6 * k, 'sine', 40); this.noise(.12, 300, 1, .35 * k); }, steam() { this.noise(1.8, 5200, .6, .4, 'bandpass', 2600); },
  spotted() { for (const [f, g] of [[587, .22], [622, .2], [1175, .16], [1245, .13]]) this.tone(f, .85, g, 'sawtooth', f * .985); this.noise(.12, 3000, .6, .5); }, huh() { this.tone(330, .16, .13, 'triangle', 415); this.tone(440, .22, .11, 'triangle', 392, .15); },
  radio() { this.noise(.1, 2200, 3, .16); this.tone(1250, .06, .07, 'square', 0, .03); }, ui() { this.tone(720, .05, .07, 'square'); }, shutter() { this.noise(.05, 4200, 2, .4); setTimeout(() => this.noise(.06, 2500, 2, .35), 70); }, pickup() { this.tone(660, .09, .1, 'triangle'); this.tone(990, .14, .1, 'triangle', 0, .08); }, hurt() { this.noise(.14, 700, 1, .4); this.tone(130, .2, .3, 'sawtooth', 70); }, door() { this.noise(.35, 700, 1, .16, 'bandpass', 300); }, thunder() { this.noise(3.5, 240, .4, .9, 'lowpass', 40); }, win() { [392, 466, 587, 784].forEach((f, i) => this.tone(f, 1.4, .13, 'triangle', 0, i * .22)); }, dead() { this.tone(220, 2.2, .3, 'sawtooth', 55); },
  mode(m) { mode = m; },
  music() { if (!C || C.state !== 'running') return; const T = {alert: 60 / 148 / 2, evasion: 60 / 122 / 2, caution: 60 / 104 / 2, infil: 60 / 76 / 2}[mode]; if (next < C.currentTime - 1) next = C.currentTime;
    while (next < C.currentTime + .15) { const at = next - C.currentTime, i = beat % 16, bar = (beat / 16 | 0) % 4, root = [55, 55, 65.4, 49][bar], b = (f, d, g, ty) => this.tone(f, d, g, ty, 0, at, musG), h = (g, f, d = .05) => setTimeout(() => this.noise(d, f, 1, g), at * 1000);
      if (mode === 'alert') { b(root * [1, 1, 2, 1, 1.5, 1, 2, 1.2][i % 8], T * .9, .34, 'sawtooth'); if (i % 4 === 0) b(50, .16, .8, 'sine'); if (i % 8 === 4) h(.35, 1500, .14); h(.09, 8000); if (i % 8 === 0) b(root * 8 * [1, 1.189][bar % 2], .5, .07, 'square'); }
      else if (mode === 'evasion') { if ([0, 3, 6, 10, 12].includes(i)) b(root * 2, T * 1.4, .24, 'sawtooth'); if (i % 8 === 0) b(48, .2, .6, 'sine'); if (i % 2) h(.05, 7000); }
      else if (mode === 'caution') { if (i % 4 === 0) b(root * 2, .3, .16, 'triangle'); if (i === 10) b(root * 2.38, .3, .12, 'triangle'); if (i % 4 === 2) h(.04, 6000); }
      else { if (i === 0) { for (const m of [1, 1.5, 2.38]) b(root * m, T * 15, .085, 'triangle'); } if (bar === 3 && i === 8) b(root * 6, 1.2, .035, 'sine'); }
      next += T; beat++; } },
};
