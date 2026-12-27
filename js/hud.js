// Heads-up display, radar and menus (plain HTML over the canvas)
import {clamp, wrap} from './core.js';
import {audio} from './audio.js';
export const $ = id => document.getElementById(id);
export const ITEMS = {tranq: ['Tranquilizer', 'Silent. Head shots drop a guard at once.'], pistol: ['Sidearm', 'Loud and lethal.'], mags: ['Empty magazine', 'Throw to distract.'], camera: ['Camera', 'Photograph targets. Scroll to zoom.'], box: ['Cardboard box', 'Stay still when watched.']};
const PHASES = {infil: '', alert: 'Alert', evasion: 'Evasion', caution: 'Caution'};
let toastT = 0, q = [], cur = null, curT = 0;
export const hud = {
  show(v) { $('hud').hidden = !v; },
  screen(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; if (id) { const b = $(id).querySelector('button:not([hidden])'); b?.focus({preventScroll: true}); } },
  toast(t, s = 2.6) { $('toast').textContent = t; $('toast').classList.add('on'); toastT = s; },
  say(who, text, dur = Math.max(2.6, text.length * .058), now = false) { if (now) { q = []; curT = 0; } q.push([who, text, dur]); },
  clearRadio() { q = []; cur = null; $('radio').hidden = true; },
  prompt(t, pad, alt) { $('prompt2').hidden = !t || !alt; if (alt) { $('alt').textContent = {fire: ['Left mouse', 'RT'], aim: ['Right mouse', 'LT']}[alt[0]][+!!pad]; $('altText').textContent = alt[1]; } const e = $('prompt'); e.hidden = !t; if (t) { $('promptKey').textContent = pad ? 'A' : 'E'; $('promptText').textContent = t; } },
  update(dt, G) {
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
    if (cur && (curT -= dt) <= 0) cur = null; if (!cur && q.length) { cur = q.shift(); curT = cur[2]; $('who').textContent = cur[0]; $('line').textContent = cur[1]; audio.radio(); } $('radio').hidden = !cur;
    const p = G.p; $('life').style.width = p.hp + '%'; $('life').classList.toggle('low', p.hp < 35);
    const k = G.inv.cur, n = {tranq: G.inv.tranq, pistol: G.inv.pistol, mags: G.inv.mags}[k]; $('itemName').textContent = ITEMS[k][0]; $('itemN').textContent = n ?? ''; $('rations').textContent = G.inv.ration; $('tags').textContent = G.stats.tags; $('photos').textContent = `${G.photos.size}/3`;
    const ph = $('phase'); ph.className = G.phase; $('phaseName').textContent = PHASES[G.phase]; $('phaseT').textContent = G.phase === 'infil' ? '' : G.timer.toFixed(2).padStart(5, '0'); document.body.dataset.phase = G.phase;
    $('stance').textContent = p.box ? 'Boxed' : p.locker ? 'Hidden' : p.wall ? 'Against wall' : p.crouch ? 'Crouched' : ''; $('lit').textContent = p.light > .6 ? 'In the light' : p.light > .38 ? 'Dim light' : 'In shadow'; $('lit').className = p.light > .6 ? 'hi' : '';
    this.radar(G);
  },
  radar(G) {
    const c = $('radar'), g = c.getContext('2d'), W = c.width, S = W / 26, A = G.area, p = G.p; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#04120ee6'; g.fillRect(0, 0, W, W);
    const jam = G.phase === 'alert' || G.phase === 'evasion';
    if (jam || !(G.nodes.has(A.name) || G.intel > 0)) { for (let i = 0; i < (jam ? 260 : 60); i++) { g.fillStyle = jam ? `rgba(255,70,50,${Math.random() * .5})` : `rgba(90,200,160,${Math.random() * .25})`; g.fillRect(Math.random() * W, Math.random() * W, Math.random() * 40, 2); } $('radarMsg').textContent = jam ? 'Jammed' : 'No signal: find a node'; return; }
    $('radarMsg').textContent = ''; g.translate(W / 2 - p.x * S, W / 2 - p.z * S);
    for (const o of A.cols) { if (o.y0 > 1.5 || o.off) continue; if (o.door) g.fillStyle = '#d6a93a'; else g.fillStyle = o.y1 > 1.35 ? '#2f8f73' : '#1c5344'; g.fillRect(o.x0 * S, o.z0 * S, Math.max(1.5, (o.x1 - o.x0) * S), Math.max(1.5, (o.z1 - o.z0) * S)); }
    const cone = (x, z, yaw, half, r, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x * S, z * S); for (let i = -6; i <= 6; i++) { const a = yaw + half * i / 6; g.lineTo((x + Math.sin(a) * r) * S, (z + Math.cos(a) * r) * S); } g.fill(); }, dot = (x, z, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x * S, z * S, r, 0, 7); g.fill(); };
    for (const e of G.guards) { if (e.gone) continue; if (e.down) { if (!e.stashed) dot(e.x, e.z, 3, '#7d8a86'); continue; } if (e.state !== 'held' && !e.grabbed) cone(e.x, e.z, e.look, .58, e.range || 10, e.state === 'curious' ? '#ffd24a66' : e.hostile ? '#ff4a3066' : '#58b6ff55'); dot(e.x, e.z, 4, e.hostile ? '#ff4a30' : '#ff8b6b'); }
    for (const e of A.cams) if (!e.dead) { cone(e.x, e.z, e.a, .4, 10, '#c58bff55'); dot(e.x, e.z, 3, '#c58bff'); }
    for (const e of A.exits) dot(e.x, e.z, 4, '#6fe3b8'); for (const i of A.items) if (!i.got) dot(i.x, i.z, 2.5, '#e6e08a');
    g.save(); g.translate(p.x * S, p.z * S); g.rotate(-p.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 8); g.lineTo(5, -5); g.lineTo(-5, -5); g.fill(); g.restore();
  },
};
