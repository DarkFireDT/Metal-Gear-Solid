// Guards: eyesight, hearing, radio discipline, patrol / investigate / fight / sweep
import {THREE, V3, Rig, clamp, damp, rnd, pick, turn, wrap, lerp} from './core.js';
import {audio} from './audio.js'; import {hud} from './hud.js'; import {iconSprite, setIcon, lightAt} from './fx.js';
const NAMES = ['Aaltonen', 'Brandt', 'Castellane', 'Dragunov', 'Eide', 'Ferreira', 'Grubb', 'Haldane', 'Ibarra', 'Juhasz', 'Kowalik', 'Lindqvist', 'Moreau', 'Nakata', 'Oyelaran', 'Petrakis', 'Quill', 'Rasmussen', 'Sorokin', 'Teague', 'Uchida', 'Varga']; let nameI = 0;
const COL = 0xa39f8c;
export class Guard {
  constructor(G, def, extra) {
    this.G = G; Object.assign(this, {route: def.route, wait: def.wait ?? 2, leg: 0, state: 'patrol', t: 0, sus: 0, hp: 100, radio: true, tag: true, look: 0, alertT: 0, shotT: 1, stepT: 0, extra, range: 11, stun: 0}); this.name = NAMES[nameI++ % NAMES.length]; this.num = nameI;
    this.x = def.route[0][0]; this.z = def.route[0][1]; this.yaw = def.route[1] ? Math.atan2(def.route[1][0] - this.x, def.route[1][1] - this.z) : 0; this.look = this.yaw; this.home = [...def.route[0]];
    this.rig = new Rig(COL, 0x0a0d0e); this.rig.base.t = Math.random(); this.icon = iconSprite();
    const r = this.radioMesh = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(.055, .13, .035), new THREE.MeshStandardMaterial({color: 0x16181a, roughness: .5})), a = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .13), b.material), l = this.led = new THREE.Mesh(new THREE.SphereGeometry(.013, 8, 6), new THREE.MeshBasicMaterial({color: new THREE.Color(0xff2a14).multiplyScalar(5)})); a.position.set(.015, .12, 0); l.position.set(-.012, .055, .02); r.add(b, a, l);
    G.scene.add(this.rig.root, this.icon, r); this.place();
  }
  remove() { this.gone = true; this.G.scene.remove(this.rig.root, this.icon, this.radioMesh); }
  hide(v) { this.rig.root.visible = !v; this.radioMesh.visible = !v; this.icon.visible = false; }
  get down() { return this.state === 'sleep' || this.state === 'dead'; }
  get hostile() { return ['spot', 'call', 'combat', 'search'].includes(this.state); }
  get aware() { return ['spot', 'call', 'combat'].includes(this.state); }
  place() { this.rig.root.position.set(this.x, 0, this.z); this.rig.root.rotation.y = this.yaw; }
  set(s) { this.state = s; this.t = 0; this.path = null; this.arrived = false; }
  eye() { return V3(this.x + Math.sin(this.look) * .15, 1.62, this.z + Math.cos(this.look) * .15); }
  dist(o) { return Math.hypot(o.x - this.x, o.z - this.z); }
  // 0 = unseen, otherwise how clearly the player is visible
  sees() {
    const G = this.G, p = G.p; if (p.locker || p.dead || !p.begun || this.stun > 0) return 0; const d = this.dist(p); if (p.wall && !p.pop && !p.moving && !this.aware && (this.x - p.x) * p.wall.n.x + (this.z - p.z) * p.wall.n.z < .1) return 0; if (p.box && !p.moving && !(this.aware && this.alertT < 1.5) && !(this.state === 'curious' && d < 1.3)) return 0;
    const ang = Math.abs(wrap(Math.atan2(p.x - this.x, p.z - this.z) - this.look)), hot = G.phase === 'alert' || this.aware;
    this.range = (G.area.indoor ? 12 : 11.5) * lerp(.5, 1, p.light) * (p.crouch ? .78 : 1) * (hot ? 1.6 : G.phase === 'infil' ? 1 : 1.2) * [.8, 1, 1.18][G.diff];
    if (!(d < this.range && ang < (hot ? 1.05 : .58)) && !(p.wall && !p.pop && !p.moving ? d < .9 && ang < 1.1 : d < 1.5 && ang < 1.6)) return 0;
    const e = this.eye(); for (const y of p.crouch || p.box ? [.95, .5] : [1.6, 1.1]) if (G.los(e, V3(p.x, y, p.z))) return clamp(1.15 - d / this.range, .15, 1) * (p.box ? .5 : p.pop ? .65 : p.wall && !p.moving ? .6 : 1); return 0;
  }
  hear(x, z, r, strong) { if (this.down || this.state === 'held' || this.aware || this.grabbed) return; const d = Math.hypot(x - this.x, z - this.z); if (d > r) return; this.investigate(x, z, strong); }
  investigate(x, z, strong) { if (this.state !== 'curious') { audio.at(this.dist(this.G.p), k => audio.huh()); this.bark(pick(strong ? ['What was that?', 'Who is there?'] : ['Hm? What was that noise?', 'Something over there?'])); } this.set('curious'); this.goal = {x, z}; this.pause = .8; this.strong = strong; }
  bark(t) { if (this.dist(this.G.p) < 16) hud.say(`Guard ${this.name}`, t, 2, true); }
  go(x, z, speed, dt) { // follow a path; true on arrival
    if (!this.path || this.px !== x || this.pz !== z || (this.repath -= dt) < 0) { this.path = this.G.area.path(this.x, this.z, x, z) || []; this.px = x; this.pz = z; this.repath = rnd(1.5, 2.5); }
    while (this.path.length && Math.hypot(this.path[0].x - this.x, this.path[0].z - this.z) < .3) this.path.shift(); if (!this.path.length) { this.speed = damp(this.speed || 0, 0, 10, dt); return true; }
    const n = this.path[0], a = Math.atan2(n.x - this.x, n.z - this.z); this.yaw = turn(this.yaw, a, dt * (speed > 2 ? 9 : 5)); const f = Math.max(0, Math.cos(wrap(a - this.yaw))); this.speed = damp(this.speed || 0, speed * f, 8, dt); this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt; this.G.collide(this, .28); return false;
  }
  stop(dt) { this.speed = damp(this.speed || 0, 0, 12, dt); }
  spot() { if (this.aware || this.down) return; this.G.last = {x: this.G.p.x, z: this.G.p.z}; this.set(this.G.phase === 'alert' ? 'combat' : 'spot'); this.alertT = 0; if (this.G.phase !== 'alert') { audio.spotted(); this.G.stats.spots++; this.G.shake = .25; for (const g of this.G.guards) if (g !== this) g.hear(this.x, this.z, 8, true); } }
  hurt(dmg, zone, kind) {
    if (this.state === 'dead') return; const G = this.G;
    if (kind === 'tranq') { const d = zone === 'head' ? .35 : zone === 'chest' ? 4 : 8; this.tranq = Math.min(this.tranq ?? 99, d); if (zone !== 'head' && !this.aware && this.state !== 'held') { this.set('curious'); this.goal = {x: G.p.x + rnd(-5, 5), z: G.p.z + rnd(-5, 5)}; this.pause = 2; this.bark('Ngh... something stung me.'); } return; }
    G.parts.blood(this.rig.pos('Spine2')); this.hp -= dmg; if (this.hp <= 0) { this.ko('dead'); G.stats.kills++; G.marks.blood(this.x - Math.sin(this.yaw) * .9, this.z - Math.cos(this.yaw) * .9, 1.3); return; } this.flinch = .4; this.rig.play('Hit_Chest', {loop: false, restart: true, fade: .06}); if (!this.aware) this.spot();
  }
  ko(state, t = 60) { if (this.down) return; this.wasHeld = this.state === 'held'; this.set(state); this.sleep = t; this.tranq = null; this.sus = 0; this.speed = 0; this.grabbed = false; this.rig.overlay(null); this.rig.pitch = 0; this.rig.play('Death01', {loop: false, fade: .15, speed: 1.3}); audio.at(this.dist(this.G.p), k => setTimeout(() => audio.thud(k), 500)); if (state === 'sleep') this.G.stats.kos++; }
  wake() { this.hide(false); if (this.stashed) { const l = this.stashed; l.body = null; this.x = l.front.x; this.z = l.front.z; this.stashed = null; } this.found = false; this.rig.play('Idle_Loop', {fade: .6}); this.set('curious'); this.goal = {x: this.x, z: this.z}; this.pause = 3; this.bark('What... happened?'); this.woken = true; }
  update(dt) {
    const G = this.G, p = G.p, R = this.rig; this.t += dt; this.alertT += dt; this.shotT -= dt; this.stun = Math.max(0, this.stun - dt); this.flinch = Math.max(0, (this.flinch || 0) - dt);
    if (this.down) { this.icon.visible = false; if (this.state === 'sleep') { if (G.p.drag !== this) this.sleep -= dt; if (!this.stashed) { setIcon(this.icon, 'z'); this.icon.position.copy(R.pos('Hips')).y += .8 + Math.sin(G.time * 2) * .06; this.icon.scale.setScalar(.4); } if (this.sleep <= 0 && G.p.drag !== this) this.wake(); } if (!this.stashed) { this.place(); R.update(dt); this.gear(null); } return; }
    if (this.tranq != null && (this.tranq -= dt) <= 0) { this.ko('sleep', 70); return; }
    if (this.grabbed) { this.icon.visible = false; this.place(); if (this.pinned) { R.play('Idle_Loop', {speed: 1.6, fade: .12}); R.overlay(null); R.update(dt); for (const [s, k] of [['Left', 1], ['Right', -1]]) { R.aim(s + 'Arm', s + 'ForeArm', R.dir(k * .9, -.25, .12)); R.aim(s + 'ForeArm', s + 'Hand', R.dir(k * .1, 1, .3)); } R.holdGun(false); this.gear(null, true); } else { R.play('Hit_Head', {speed: .8}); R.update(dt); this.gear(null); } return; }
    const vis = this.sees(); let combatPose = null;
    if (vis && this.state !== 'held') { // awareness builds with clarity
      if (this.aware) { G.last = {x: p.x, z: p.z}; if (G.phase === 'alert') G.timer = 100; this.alertT = 0; }
      else { this.sus += dt * lerp(.8, 4.5, vis) * [.7, 1, 1.3][G.diff] * (G.phase === 'infil' ? 1 : 1.7); if (this.sus > 1) { if (vis > .42 || G.phase === 'evasion' || (this.state === 'curious' && this.t > 1.5)) this.spot(); else { this.sus = .75; if (this.state !== 'curious') this.investigate(p.x, p.z, false); else this.goal = {x: p.x, z: p.z}; } } }
    } else this.sus = Math.max(0, this.sus - dt * .35);
    let lookGoal = this.yaw;
    switch (this.state) {
      case 'patrol': { const w = this.route[this.leg]; if (this.sus > .3) { this.stop(dt); lookGoal = Math.atan2(p.x - this.x, p.z - this.z); break; }
        if (this.waitT > 0) { this.waitT -= dt; this.stop(dt); lookGoal = this.yaw + Math.sin((this.wait - this.waitT) * 1.6) * .75; if (this.waitT <= 0) this.leg = (this.leg + 1) % this.route.length; } else if (this.go(w[0], w[1], 1.35, dt)) { this.waitT = this.route.length > 1 ? this.wait : 3; }
        this.scan(); break; }
      case 'curious': { if (this.t < this.pause) { this.stop(dt); this.yaw = turn(this.yaw, Math.atan2(this.goal.x - this.x, this.goal.z - this.z), dt * 4); break; }
        if (!this.arrived) { if (this.go(this.goal.x, this.goal.z, this.strong ? 2.2 : 1.55, dt) || this.t > 14) { this.arrived = true; this.t = this.pause + .01; if (this.body) this.checkBody(); } } else { this.stop(dt); lookGoal = this.yaw + Math.sin(this.t * 1.5) * 1.1; if (this.t > this.pause + 4) { this.arrived = false; if (this.woken) { this.woken = false; G.setPhase('caution'); hud.say('Guard ' + this.name, 'Somebody jumped me! Keep your eyes open.', 3, true); } else if (this.strong !== 'quiet') this.bark('Must have been nothing.'); this.set(this.extra === 'squad' ? 'search' : 'patrol'); } } if (this.state === 'curious') this.scan(); break; }
      case 'spot': this.stop(dt); this.yaw = turn(this.yaw, Math.atan2(G.last.x - this.x, G.last.z - this.z), dt * 12); combatPose = 'aim'; if (this.t > .75) { if (this.radio) { this.set('call'); this.bark('Contact! This is patrol ' + this.num + ', intruder on board!'); } else { this.bark('My radio! Over here, intruder!'); G.noise(this.x, this.z, 14, true); this.set('combat'); } } break;
      case 'call': this.stop(dt); this.yaw = turn(this.yaw, Math.atan2(G.last.x - this.x, G.last.z - this.z), dt * 6); if (!this.radio) { this.set('combat'); break; } if (this.t > [2.6, 1.9, 1.3][G.diff]) { G.setPhase('alert'); this.set('combat'); } break;
      case 'combat': { combatPose = 'aim'; const d = this.dist(p); if (vis) { lookGoal = Math.atan2(p.x - this.x, p.z - this.z); if (d > 7.5) { this.go(p.x, p.z, 3.5, dt); } else { this.stop(dt); this.yaw = turn(this.yaw, lookGoal, dt * 7); }
          if (d < 1.25 && this.shotT <= 0) { this.shotT = 1.1; this.flinch = .5; R.play('Punch_Cross', {loop: false, restart: true, fade: .05, speed: 1.4}); setTimeout(() => { if (!this.down && this.dist(p) < 1.6) G.hurtPlayer(9); }, 220); } else if (this.shotT <= 0 && this.alertT < .2 && this.t > .5 && Math.abs(wrap(lookGoal - this.yaw)) < .3) this.fire(d); }
        else if (this.go(G.last.x, G.last.z, 3.6, dt)) { lookGoal = this.yaw + Math.sin(this.t * 2.4) * 1.2; if (G.phase !== 'alert' && this.alertT > 5) this.set('search'); else if (this.alertT > 4) this.wander(dt, 6); } break; }
      case 'search': combatPose = 'ready'; if (G.phase === 'infil' || (G.phase === 'caution' && this.extra !== 'squad')) { this.set(this.extra === 'squad' ? 'leave' : 'patrol'); break; } this.wander(dt, 9); lookGoal = this.yaw + Math.sin(this.t * 1.9) * .6; this.scan(); break;
      case 'leave': if (this.go(this.home[0], this.home[1], 1.7, dt)) { this.remove(); return; } break;
      case 'held': this.stop(dt); { const d = this.dist(p), seen = G.los(this.eye(), V3(p.x, 1.2, p.z)); this.free = d < 7 && seen ? 0 : (this.free || 0) + dt; if (this.free > 5) { this.free = 0; this.bark('He is gone. Sound the alarm!'); G.last = {x: p.x, z: p.z}; this.set('call'); } } break;
    }
    // Look for lockers near the last sighting while sweeping
    this.look = turn(this.look, lookGoal, dt * (this.aware ? 9 : 3.4)); if (Math.abs(wrap(this.look - this.yaw)) > 1.25) this.look = this.yaw + Math.sign(wrap(this.look - this.yaw)) * 1.25;
    // Animation
    if (!this.flinch) { if (this.speed > 2.5) R.play('Jog_Fwd_Loop', {speed: this.speed / 3.3}); else if (this.speed > .12) R.play('Walk_Loop', {speed: clamp(this.speed / 1.25, .5, 1.7)}); else R.play('Idle_Loop'); }
    R.overlay(this.flinch ? null : combatPose === 'aim' ? 'Pistol_Aim_Neutral' : combatPose === 'ready' ? 'Pistol_Idle_Loop' : null, null); this.place(); R.update(dt);
    R.twist(R.b.Neck, V3(0, 1, 0), wrap(this.look - this.yaw) * .55); R.twist(R.b.Head, V3(0, 1, 0), wrap(this.look - this.yaw) * .35);
    if (this.state === 'call') { R.aim('LeftArm', 'LeftForeArm', R.dir(.75, -.35, .55)); R.aim('LeftForeArm', 'LeftHand', R.dir(-.45, .85, .1)); }
    if (this.state === 'held') for (const [s, k] of [['Left', 1], ['Right', -1]]) { R.aim(s + 'Arm', s + 'ForeArm', R.dir(k * .92, .3, .05)); R.aim(s + 'ForeArm', s + 'Hand', R.dir(k * .05, 1, .06)); R.aim(s + 'Hand', s + 'HandMiddle1', R.dir(-k * .15, 1, 0)); }
    this.gear(combatPose === 'aim' && !this.flinch ? V3(Math.sin(this.yaw), clamp((p.crouch ? -.5 : 0) / Math.max(2, this.dist(p)), -.2, .1), Math.cos(this.yaw)).normalize() : null);
    const ic = this.aware ? (this.alertT < 1.1 || this.t < 1.2 ? '!' : null) : this.state === 'curious' || this.sus > .3 ? '?' : null; setIcon(this.icon, ic); if (ic) { this.icon.position.set(this.x, 2.25, this.z); this.icon.scale.setScalar(ic === '!' ? .95 : .4 + .35 * Math.max(this.sus, this.state === 'curious' ? 1 : 0)); }
    if (this.speed > .5 && (this.stepT -= dt * this.speed) < 0) { this.stepT = .78; audio.at(this.dist(p), k => audio.step(k * .8, !G.area.indoor, G.onGrate(this.x, this.z))); }
  }
  gear(aim, bare) { const R = this.rig; R.holdGun(!bare && !this.down && this.state !== 'held' && this.state !== 'call', aim); const h = R.pos('LeftUpLeg'), r = R.dir(1, 0, 0); this.radioMesh.position.copy(h).addScaledVector(r, .13).addScaledVector(R.dir(0, 0, -1), .05); this.radioMesh.position.y += .06; this.radioMesh.rotation.y = this.yaw; this.led.visible = this.radio && this.G.time % 1 < .6; }
  fire(d) { const G = this.G, p = G.p; this.shotT = rnd(.55, 1.15); this.burst = 0; const mz = this.rig.muzzle || this.eye(); audio.at(d, k => audio.shot(.45 + k * .5)); G.muzzle(mz); const run = p.moving && !p.crouch, hit = Math.random() < [.3, .45, .62][G.diff] * (1.15 - d / 22) * (run ? .6 : 1) * (p.rollT > 0 ? .1 : 1) * (p.pop ? .65 : 1) * (p.crouch ? .85 : 1); const tgt = V3(p.x + (hit ? 0 : rnd(-.9, .9)), hit ? (p.crouch ? .7 : 1.2) : rnd(.1, 1.9), p.z + (hit ? 0 : rnd(-.9, .9))); G.tracer(mz, tgt); if (hit) G.hurtPlayer([5, 8, 12][G.diff]); else G.impact(mz, tgt); }
  wander(dt, r) { const G = this.G; if (!this.spotGoal || this.go(this.spotGoal.x, this.spotGoal.z, 2.1, dt)) { this.hold = (this.hold ?? 0) - dt; if (this.spotGoal?.locker && this.hold < 1) { const l = this.spotGoal.locker; l.openT = 1.2; audio.at(this.dist(G.p), k => audio.door()); if (G.p.locker === l) { G.leaveLocker(); this.spot(); } else if (l.body) l.body.wake(); this.spotGoal.locker = null; } if (this.hold <= 0) { this.hold = rnd(1.2, 2.2); const L = G.last || this; const near = G.area.lockers.filter(l => Math.hypot(l.x - L.x, l.z - L.z) < 6.5 && !l.checked); if (near.length && Math.random() < .5) { const l = pick(near); l.checked = true; this.spotGoal = {x: l.front.x, z: l.front.z, locker: l}; } else for (let i = 0; i < 12; i++) { const x = L.x + rnd(-r, r), z = L.z + rnd(-r, r); if (G.area.free(x, z)) { this.spotGoal = {x, z}; break; } } } } }
  scan() { // bodies and wet footprints
    const G = this.G; if ((this.scanT = (this.scanT || 0) - 1) > 0) return; this.scanT = 12; const e = this.eye();
    for (const g of G.guards) { if (!g.down || g.stashed || g.found || g.gone || G.p.drag === g) continue; const d = this.dist(g); if (d > 9 || Math.abs(wrap(Math.atan2(g.x - this.x, g.z - this.z) - this.look)) > .7 || !G.los(e, V3(g.x, .4, g.z))) continue; g.found = true; this.bark('Hey! Man down!'); audio.huh(); this.set('curious'); this.arrived = false; this.goal = {x: g.x, z: g.z}; this.pause = .6; this.strong = true; this.body = g; return; }
    if (this.state === 'patrol' && G.area.indoor) for (const f of G.marks.list) { if (!f || f.t <= 0 || f.id <= (this.seenFoot || 0)) continue; const d = this.dist(f); if (d < 4.5 && Math.abs(wrap(Math.atan2(f.x - this.x, f.z - this.z) - this.look)) < .6 && G.los(e, V3(f.x, .1, f.z))) { const last = G.marks.list.filter(k => k && k.t > 0).sort((a, b) => b.id - a.id)[0]; this.seenFoot = last.id; this.bark('Wet footprints?'); audio.huh(); this.set('curious'); this.arrived = false; this.goal = {x: last.x, z: last.z}; this.pause = 1; this.strong = 'quiet'; return; } }
  }
  checkBody() { const g = this.body, G = this.G; this.body = null; if (!g || !g.down || g.stashed) return; if (g.state === 'dead') { this.bark('He is dead. All patrols, we have an intruder!'); } else { this.bark('Wake up! On your feet!'); g.wake(); } if (G.phase === 'infil') G.setPhase('caution'); }
  // Nearest hit zone along a ray: [distance, zone]
  hit(o, d) { if (this.gone || this.stashed) return null; const R = this.rig, z = (n, r, k, dy = 0) => { const p = R.pos(n); p.y += dy; const t = p.clone().sub(o).dot(d); if (t < 0) return; const m = p.addScaledVector(d, -t).distanceTo(o); if (m < r && (!best || t < best[0] - (k === 'radio' ? -.35 : 0))) best = [t, k]; }; let best = null; z('Head', .17, 'head', .09); z('Spine2', .27, 'chest'); z('Spine', .24, 'chest'); z('Hips', .22, 'leg'); for (const s of ['Left', 'Right']) { z(s + 'Leg', .14, 'leg'); z(s + 'Foot', .13, 'leg'); z(s + 'UpLeg', .14, 'leg'); z(s + 'ForeArm', .1, 'arm'); z(s + 'Hand', .1, 'arm'); } if (this.radio) { const p = this.radioMesh.position.clone(), t = p.clone().sub(o).dot(d); if (t > 0 && p.addScaledVector(d, -t).distanceTo(o) < .1) best = [best ? Math.min(best[0], t) : t, 'radio']; } return best; }
}
