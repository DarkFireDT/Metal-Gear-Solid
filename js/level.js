// Ship areas: geometry, props, lamps, colliders, navigation, patrol routes
import {THREE, V3, M, A, boxGeo, worldUV, mergeGeometries, clamp, rnd} from './core.js';

class Builder {
  constructor(name, bounds, o) {
    Object.assign(this, {name, bounds, lamps: [], cols: [], doors: [], exits: [], guards: [], cams: [], lockers: [], items: [], pipes: [], grates: [], photos: [], spawns: [], geo: {}, geoFP: {}, propSets: {}}, o);
    this.group = new THREE.Group(); this.fp = new THREE.Group(); this.caps = new THREE.Group(); this.group.add(this.fp, this.caps);
  }
  add(mat, g, fp) { ((fp ? this.geoFP : this.geo)[mat] ??= []).push(g.index ? g.toNonIndexed() : g); }
  col(x0, z0, x1, z1, y1, y0 = 0) { const c = {x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y0, y1}; this.cols.push(c); return c; }
  box(mat, x0, z0, x1, z1, y1, y0 = 0, solid = true) { [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)]; [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)]; this.add(mat, boxGeo(x0, y0, z0, x1, y1, z1, M[mat].userData.tile)); if (solid) return this.col(x0, z0, x1, z1, y1, y0); }
  floor(mat, x0, z0, x1, z1, y = 0) { this.add(mat, worldUV(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), M[mat].userData.tile)); }
  ceiling(mat, x0, z0, x1, z1, y) { this.add(mat, worldUV(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), M[mat].userData.tile), true); }
  // Interior bulkhead along x or z, with door gaps [centre,width]
  wall(mat, x0, z0, x1, z1, gaps = [], h = this.wallH, th = .12) {
    const horiz = z0 === z1, a0 = Math.min(horiz ? x0 : z0, horiz ? x1 : z1), a1 = Math.max(horiz ? x0 : z0, horiz ? x1 : z1), c = horiz ? z0 : x0;
    const seg = (s, e, y0, y1, solid) => { if (e - s < .02) return; const r = horiz ? [s, c - th, e, c + th] : [c - th, s, c + th, e]; this.box(mat, r[0], r[1], r[2], r[3], y1, y0, solid); if (y0 === 0) this.caps.add(this.capMesh(r)); if (y0 === 0 && solid) { const q = .03; this.add('dark', boxGeo(r[0] - (horiz ? 0 : q), 0, r[1] - (horiz ? q : 0), r[2] + (horiz ? 0 : q), .14, r[3] + (horiz ? q : 0), 2)); } };
    let p = a0 - (horiz ? 0 : 0); for (const [g, w] of gaps.slice().sort((u, v) => u[0] - v[0])) { seg(p, g - w / 2, 0, h, true); seg(g - w / 2, g + w / 2, 2.15, h, true); p = g + w / 2;
      for (const s of [-1, 1]) { const e = g + s * (w / 2 + .03), t = th + .05, r = horiz ? [e - .05, c - t, e + .05, c + t] : [c - t, e - .05, c + t, e + .05]; this.add('yellow', boxGeo(r[0], 0, r[1], r[2], Math.min(2.15, this.cutY ?? 9), r[3], 2)); } }
    seg(p, a1, 0, h, true);
  }
  capMesh(r) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r[2] - r[0], r[3] - r[1]).rotateX(-Math.PI / 2), M.cap); m.position.set((r[0] + r[2]) / 2, this.cutY - .004, (r[1] + r[3]) / 2); return m; }
  prop(n, x, z, rot = 0, s = 1, o = {}) {
    const size = A.models[n].userData.size, q = Math.abs(Math.cos(rot)) > .7, w = (q ? size.x : size.z) * s / 2, d = (q ? size.z : size.x) * s / 2, y = o.y || 0;
    (this.propSets[n + (o.fp ? '|fp' : '')] ??= []).push(new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0)), V3(s, s, s)));
    if (!o.ghost) return this.col(x - w * .94, z - d * .94, x + w * .94, z + d * .94, y + size.y * s, y);
  }
  lamp(x, y, z, o = {}) {
    const l = {pos: V3(x, y, z), dir: V3(...(o.dir || [0, -1, 0])).normalize(), color: o.color ?? 0xffe2b8, int: o.int ?? 60, range: o.range ?? 13, angle: o.angle ?? 1.1, on: true, hp: 1, flicker: o.flicker, amp: 1};
    const model = o.model === undefined ? 'hanging_industrial_lamp' : o.model;
    const bulb = l.bulb = new THREE.Mesh(new THREE.SphereGeometry(o.bulb ?? .09, 12, 8), new THREE.MeshBasicMaterial({color: new THREE.Color(l.color).multiplyScalar(6)})); bulb.position.copy(l.pos);
    const cone = l.cone = new THREE.Mesh(new THREE.CylinderGeometry(.12, Math.tan(Math.min(l.angle, .85)) * y * .8, y, 24, 1, true).translate(0, -y / 2, 0), new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: {c: {value: new THREE.Color(l.color)}, k: {value: o.haze ?? .05}}, vertexShader: 'varying vec2 vU;varying vec3 vN,vV;void main(){vU=uv;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-p.xyz;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform vec3 c;uniform float k;varying vec2 vU;varying vec3 vN,vV;void main(){float f=abs(dot(vN,vV))/max(length(vN)*length(vV),1e-5);gl_FragColor=vec4(c*k*pow(clamp(vU.y,0.,1.),2.2)*f*f*1.6,1.);}'}));
    cone.position.copy(l.pos); cone.quaternion.setFromUnitVectors(V3(0, -1, 0), l.dir); (y > 1.9 && this.indoor ? this.fp : this.group).add(bulb); this.group.add(cone);
    if (model) this.prop(model, x + (o.off?.[0] || 0), z + (o.off?.[1] || 0), o.rot || 0, o.scale || .6, {y: y - (o.drop ?? .02), ghost: true, fp: this.indoor});
    this.lamps.push(l); return l;
  }
  door(x, z, axis, w = 1.3) { // sliding door leaf; opens when someone is near
    const g = new THREE.Mesh(worldUV(new THREE.BoxGeometry(axis === 'x' ? w : .09, 2.1, axis === 'x' ? .09 : w), 2.4), M.locker); g.position.set(x, 1.05, z); g.castShadow = g.receiveShadow = true; this.group.add(g);
    const c = axis === 'x' ? this.col(x - w / 2, z - .06, x + w / 2, z + .06, 2.15) : this.col(x - .06, z - w / 2, x + .06, z + w / 2, 2.15); c.door = true; this.doors.push({x, z, axis, w, mesh: g, col: c, open: 0});
  }
  locker(x, z, rot) { // hiding place; rot faces the opening
    const g = new THREE.Group(), m = (w, h, d, px, py, pz, mat = M.locker) => { const e = new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), 2.4), mat); e.position.set(px, py, pz); e.castShadow = e.receiveShadow = true; g.add(e); return e; };
    m(.8, 1.95, .04, 0, .98, -.33); m(.04, 1.95, .7, -.4, .98, 0); m(.04, 1.95, .7, .4, .98, 0); m(.84, .04, .7, 0, 1.96, 0);
    const hinge = new THREE.Group(); hinge.position.set(-.4, 0, .35); g.add(hinge); const d = m(.8, 1.92, .035, .4, .98, 0); hinge.add(d);
    for (let i = 0; i < 5; i++) { const s = m(.5, .015, .02, .4, 1.5 + i * .06, .02, M.rubber); hinge.add(s); } const k = m(.04, .16, .04, .7, 1, .03, M.chrome); hinge.add(k);
    g.position.set(x, 0, z); g.rotation.y = rot; this.group.add(g); const q = Math.abs(Math.cos(rot)) > .7; this.col(x - (q ? .42 : .36), z - (q ? .36 : .42), x + (q ? .42 : .36), z + (q ? .36 : .42), 1.97);
    this.lockers.push({x, z, rot, hinge, open: 0, body: null, front: V3(x + Math.sin(rot) * .85, 0, z + Math.cos(rot) * .85)});
  }
  node(x, z, rot) {
    const g = new THREE.Group(), box = new THREE.Mesh(worldUV(new THREE.BoxGeometry(.6, 1.05, .4), 2.4), M.armorDark), scr = new THREE.Mesh(new THREE.PlaneGeometry(.46, .3), M.screen); box.position.y = .52; scr.position.set(0, 1.12, .06); scr.rotation.x = -.75; g.add(box, scr);
    const l = new THREE.PointLight(0x3fe0a8, 1.2, 3); l.position.set(0, 1.4, .3); g.add(l); g.position.set(x, 0, z); g.rotation.y = rot; g.traverse(o => { o.castShadow = o.receiveShadow = true; }); l.castShadow = false; this.group.add(g); this.col(x - .32, z - .32, x + .32, z + .32, 1.15); this.nodePos = V3(x + Math.sin(rot) * .75, 0, z + Math.cos(rot) * .75);
  }
  pipe(x0, z0, x1, z1, y, red, pops = []) {
    const len = Math.hypot(x1 - x0, z1 - z0), g = new THREE.CylinderGeometry(.075, .075, len, 12).rotateZ(Math.PI / 2).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2); this.add(red ? 'pipeRed' : 'chrome', g);
    for (const [t, nx, nz] of pops) { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; this.add('yellow', new THREE.CylinderGeometry(.1, .1, .5, 12).rotateZ(Math.PI / 2).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate(x, y, z)); this.pipes.push({pos: V3(x, y, z), n: V3(nx, 0, nz), r: .3, t: 0, kind: 'steam'}); }
  }
  extinguisher(x, z, rot) { this.prop('korean_fire_extinguisher_01', x, z, rot, .9, {ghost: true}); this.pipes.push({pos: V3(x, .35, z), n: V3(0, .3, 0), r: .28, t: 0, kind: 'gas', once: true}); }
  container(mat, x, z, along, y = 0) { const L = 6.06, W = 2.44, H = 2.59, w = along === 'x' ? L : W, d = along === 'x' ? W : L; const c = this.box(mat, x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + H - .08, y + .08);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.add('dark', boxGeo(x + sx * w / 2 - .07, y, z + sz * d / 2 - .07, x + sx * w / 2 + .07, y + H, z + sz * d / 2 + .07, 2));
    for (const s of [-1, 1]) for (const yy of [y, y + H - .14]) { this.add('dark', boxGeo(x - w / 2, yy, z + s * d / 2 - .06, x + w / 2, yy + .14, z + s * d / 2 + .06, 2)); this.add('dark', boxGeo(x + s * w / 2 - .06, yy, z - d / 2, x + s * w / 2 + .06, yy + .14, z + d / 2, 2)); } c.y0 = y; return c; }
  item(kind, x, z) { this.items.push({kind, x, z}); }
  finish() {
    for (const [set, parent] of [[this.geo, this.group], [this.geoFP, this.fp]]) for (const k in set) { const m = new THREE.Mesh(mergeGeometries(set[k]), M[k]); m.castShadow = parent !== this.fp; m.receiveShadow = true; parent.add(m); }
    for (const key in this.propSets) { const [n, fp] = key.split('|'), mats = this.propSets[key]; const src = A.models[n]; src.updateMatrixWorld(true);
      src.traverse(o => { if (!o.isMesh) return; const im = new THREE.InstancedMesh(o.geometry, o.material, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(o.matrixWorld))); im.castShadow = !fp; im.receiveShadow = true; (fp ? this.fp : this.group).add(im); }); }
    this.geo = this.geoFP = this.propSets = null; this.buildNav(); return this;
  }
  buildNav() {
    const [x0, z0, x1, z1] = this.bounds, C = this.navC = .4, w = this.navW = Math.ceil((x1 - x0) / C), h = this.navH = Math.ceil((z1 - z0) / C), g = this.nav = new Uint8Array(w * h), R = .36;
    for (const c of this.cols) if (!c.door && c.y0 < 1.7) { for (let j = Math.max(0, Math.floor((c.z0 - R - z0) / C)); j < Math.min(h, (c.z1 + R - z0) / C); j++) for (let i = Math.max(0, Math.floor((c.x0 - R - x0) / C)); i < Math.min(w, (c.x1 + R - x0) / C); i++) { const px = x0 + (i + .5) * C, pz = z0 + (j + .5) * C; if (px > c.x0 - R && px < c.x1 + R && pz > c.z0 - R && pz < c.z1 + R) g[j * w + i] = 1; } }
  }
  cell(x, z) { const i = clamp(Math.floor((x - this.bounds[0]) / this.navC), 0, this.navW - 1), j = clamp(Math.floor((z - this.bounds[1]) / this.navC), 0, this.navH - 1); return j * this.navW + i; }
  free(x, z) { return !this.nav[this.cell(x, z)]; }
  center(c) { return {x: this.bounds[0] + (c % this.navW + .5) * this.navC, z: this.bounds[1] + ((c / this.navW | 0) + .5) * this.navC}; }
  nearFree(c) { if (!this.nav[c]) return c; const W = this.navW, i = c % W, j = c / W | 0; for (let r = 1; r < 9; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < W && y < this.navH && !this.nav[y * W + x]) return y * W + x; } return c; }
  clear(a, b) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .2); for (let i = 1; i < n; i++) if (!this.free(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; }
  path(ax, az, bx, bz) { // A* with line-of-walk smoothing
    const W = this.navW, N = W * this.navH, s = this.nearFree(this.cell(ax, az)), e = this.nearFree(this.cell(bx, bz)); if (s === e) return [{x: bx, z: bz}];
    const G = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), heap = [], ex = e % W, ey = e / W | 0, H = c => { const dx = Math.abs(c % W - ex), dy = Math.abs((c / W | 0) - ey); return dx + dy - .586 * Math.min(dx, dy); };
    const push = (c, f) => { let i = heap.push([f, c]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let a = 2 * i + 1; if (a >= heap.length) break; if (a + 1 < heap.length && heap[a + 1][0] < heap[a][0]) a++; if (heap[i][0] <= heap[a][0]) break; [heap[a], heap[i]] = [heap[i], heap[a]]; i = a; } } return r[1]; };
    G[s] = 0; push(s, H(s)); const shut = new Uint8Array(N); let found = false;
    while (heap.length) { const c = pop(); if (c === e) { found = true; break; } if (shut[c]) continue; shut[c] = 1; const cx = c % W, cy = c / W | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= this.navH) continue; const n = ny * W + nx; if (this.nav[n] || (dx && dy && (this.nav[cy * W + nx] || this.nav[ny * W + cx]))) continue; const g = G[c] + (dx && dy ? 1.414 : 1); if (g < G[n]) { G[n] = g; from[n] = c; push(n, g + H(n)); } } }
    if (!found) return null; const pts = []; for (let c = e; c !== -1; c = from[c]) pts.push(this.center(c)); pts.reverse(); const out = []; let i = 0; while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !this.clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; } return out;
  }
  // Segment against boxes: fraction of the first hit, or 1
  ray(a, b, skip) { let best = 1; const d = [b.x - a.x, b.y - a.y, b.z - a.z]; this.hitN = null;
    for (const c of this.cols) { if (c.off || c === skip) continue; let t0 = 0, t1 = best, ax = -1; const lo = [c.x0, c.y0, c.z0], hi = [c.x1, c.y1, c.z1], o = [a.x, a.y, a.z]; let ok = true;
      for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) { ok = false; break; } continue; } let u = (lo[k] - o[k]) / d[k], v = (hi[k] - o[k]) / d[k]; if (u > v) [u, v] = [v, u]; if (u > t0) { t0 = u; ax = k; } if (v < t1) t1 = v; if (t0 > t1) { ok = false; break; } }
      if (ok && t0 < best && ax >= 0) { best = t0; this.hitN = V3(ax === 0 ? -Math.sign(d[0]) : 0, ax === 1 ? -Math.sign(d[1]) : 0, ax === 2 ? -Math.sign(d[2]) : 0); } }
    return best; }
}

function deck() {
  const b = new Builder('deck', [-12, -40, 12, 1], {title: 'Aft deck', indoor: false, wallH: 8, cutY: 99});
  b.floor('deck', -11.5, -39, 11.5, .5);
  // Hull edge, bulwark and rails
  for (const s of [-1, 1]) { b.box('hullOut', s * 11.3, -39, s * 11.6, .5, .5, -7); b.cols.push({x0: s < 0 ? -12 : 11.25, x1: s < 0 ? -11.25 : 12, z0: -40, z1: 1, y0: 0, y1: 1.1}); }
  b.box('hullOut', -11.6, .3, 11.6, .6, .5, -7); b.col(-12, .3, 12, 1, 1.1); b.col(-12, -40, 12, -38.8, 3);
  const rail = (x0, z0, x1, z1) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.5); for (let i = 0; i <= n; i++) b.add('white', new THREE.CylinderGeometry(.028, .028, .65, 8).translate(x0 + (x1 - x0) * i / n, .8, z0 + (z1 - z0) * i / n)); for (const y of [.75, 1.1]) b.add('white', new THREE.CylinderGeometry(.026, .026, Math.hypot(x1 - x0, z1 - z0), 8).rotateX(Math.PI / 2).rotateY(Math.atan2(x1 - x0, z1 - z0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2)); };
  rail(-11.45, .45, 11.45, .45); rail(-11.45, .45, -11.45, -38.5); rail(11.45, .45, 11.45, -38.5);
  // Cargo
  b.container('ctRed', -5.2, -7, 'x'); b.container('ctBlue', -5.2, -7, 'x', 2.6); b.container('ctGrey', 6, -7.6, 'x'); b.container('ctRust', -3, -15.6, 'z'); b.container('ctBlue', 3.6, -16, 'z'); b.container('ctRed', 3.6, -16, 'z', 2.6);
  b.box('white', 6.3, -14.2, 9.4, -10.8, .85); b.box('dark', 6.15, -14.35, 9.55, -10.65, .98, .8);
  b.prop('wooden_military_crate', -8.8, -13.3, 0, 1.15); b.prop('wooden_military_crate', -8.8, -13.3, .06, 1.1, {y: .48, ghost: true}); b.prop('old_military_crate', -7.1, -14, 1.57, 1.1); b.prop('barrel_03', -10.6, -17, 0); b.prop('barrel_03', -9.9, -17.2, 1); b.prop('Barrel_01', -10.4, -16.3, 2);
  b.prop('wooden_crate_02', 8.2, -18.2, 1.57, 1.2); b.prop('wooden_crate_02', 9.7, -18.1, 1.5, 1.2); b.prop('barrel_03', 10.4, -4.2, 0); b.prop('barrel_03', 10.4, -4.9, 2); b.prop('covered_car', -8.7, -20.6, 1.57, 1); b.prop('old_military_compressor', 8.6, -22.4, 1.57, 1);
  // Winch and mooring gear
  b.box('dark', -1.1, -3.1, 1.1, -2.1, .3); b.add('steel', worldUV(new THREE.CylinderGeometry(.42, .42, 1.5, 24).rotateZ(Math.PI / 2).translate(0, .75, -2.6), 1.5)); for (const s of [-1, 1]) b.add('yellow', new THREE.CylinderGeometry(.62, .62, .08, 28).rotateZ(Math.PI / 2).translate(s * .8, .75, -2.6)); b.col(-1, -3.1, 1, -2.1, 1.35);
  for (const [x, z] of [[-9.8, -1], [9.8, -1], [-10.4, -10], [10.4, -20]]) for (const o of [-.3, .3]) { b.add('dark', new THREE.CylinderGeometry(.14, .16, .6, 16).translate(x + o, .3, z)); b.add('dark', new THREE.CylinderGeometry(.2, .2, .07, 16).translate(x + o, .62, z)); }
  // Superstructure
  b.box('white', -8, -39, 8, -26, 7); b.box('white', -6.4, -39, 6.4, -28, 11.5, 7); for (let i = 0; i < 7; i++) { b.add('glow', new THREE.PlaneGeometry(1.1, .8).translate(-5.4 + i * 1.8, 9.6, -27.98)); }
  for (const x of [-5.6, 5.6]) for (const y of [4.8]) b.add('glow', new THREE.CircleGeometry(.24, 20).translate(x, y, -25.98));
  b.box('dark', -1.0, -26.06, 1.0, -25.9, 2.4); b.add('locker', boxGeo(-.75, .1, -25.95, .75, 2.15, -25.82, 2.4)); b.add('chrome', new THREE.TorusGeometry(.2, .025, 8, 24).translate(0, 1.15, -25.76)); b.box('white', -1.7, -26, 1.7, -24.9, 2.75, 2.65, false);
  b.add('pipeRed', boxGeo(-8.01, 6.4, -39, 8.01, 6.75, -25.98, 2));
  b.prop('lifebuoy', -2.4, -25.88, 0, 1, {y: 1, ghost: true}); b.prop('lifebuoy', 4.6, -25.88, 0, 1, {y: 1, ghost: true}); b.prop('power_box_01', 3.2, -25.93, 0, 1.2, {y: 1, ghost: true}); b.prop('utility_box_01', 6.9, -25.7, 0, 1); b.prop('life_jacket', 2.2, -25.9, 0, .7, {y: .9, ghost: true});
  b.pipe(-8.12, -26, -8.12, -38.6, 1.5, false); b.pipe(-8.14, -26, -8.14, -38.6, 1.1, true, [[.35, -1, 0]]); b.pipe(8.13, -26, 8.13, -38.6, 1.4, true, [[.45, 1, 0]]);
  b.extinguisher(1.7, -25.7, 0); b.prop('propane_tank', -10.7, -30, 0); b.prop('propane_tank', -10.7, -30.5, 1); b.prop('worn_metal_rack', -10.75, -33, 1.57, 1); b.prop('plastic_crate_02', 10.6, -29, 0, 1.2); b.prop('ammo_box', 10.7, -28.2, .3, 1, {ghost: true});
  // Lift housing from the hold
  b.box('yellow', 9.1, -38.8, 11.2, -37.4, 2.5); b.add('dark', boxGeo(9.35, .05, -37.45, 10.95, 2.2, -37.34, 2));
  b.node(-5.2, -25.55, 0);
  // Lighting: warm floods against cold night
  const post = (x, z, dx, dz) => { b.add('dark', new THREE.CylinderGeometry(.06, .08, 4.6, 10).translate(x, 2.3, z)); b.col(x - .09, z - .09, x + .09, z + .09, 4.6); b.lamp(x + dx * .4, 4.5, z + dz * .4, {model: null, dir: [dx * .5, -1, dz * .5], int: 110, range: 17, color: 0xffcf94, haze: .05, bulb: .13, angle: .95}); b.add('dark', boxGeo(x - .25, 4.55, z - .25, x + .25 + dx * .4, 4.68, z + .25, 1)); };
  post(-9.9, -3.2, 1, 0); post(9.9, -9.4, -1, 0); post(-10.3, -18.8, 1, 0); post(10.3, -24.6, -1, -.2);
  b.lamp(0, 2.55, -25.3, {model: null, int: 45, color: 0xffb066, haze: .07}); b.lamp(-7.5, 5.6, -25.7, {model: null, dir: [.4, -1, .6], int: 85, range: 16, color: 0xe8f1ff, haze: .04, bulb: .12}); b.lamp(-9.3, 3.2, -32, {model: null, int: 40, color: 0xffb066}); b.lamp(9.4, 3.2, -34, {model: null, int: 40, color: 0xff6a4a});
  b.guards.push({route: [[1, -10], [-7.4, -10.4], [1, -10], [6, -4.6]], wait: 1.6}, {route: [[0, -21], [9.9, -20.6], [10.1, -9.6], [5.6, -9.9], [.2, -12]], wait: 1.8}, {route: [[-6.4, -23.6], [6, -23.8]], wait: 4}, {route: [[-9.5, -36], [-9.5, -24]], wait: 5});
  b.spawns.push([0, -24.6], [-9.5, -37], [9.8, -36.4]);
  b.item('ration', -9.6, -37.8); b.item('tranq', 10.6, -2.2); b.item('mags', -7.1, -11.6); b.item('pistol', 9.8, -30);
  b.exits.push({x: 0, z: -25.3, r: .9, to: 'crew', at: [0, -1.2, Math.PI], label: 'Enter superstructure'}, {x: -8.2, z: -.6, r: 1.3, to: 'EXTRACT', label: 'Signal extraction boat'});
  // Extraction line over the stern
  b.add('yellow', new THREE.TorusGeometry(.09, .025, 8, 20).translate(-8.2, 1.2, .4)); b.add('rubber', new THREE.CylinderGeometry(.02, .02, 7, 6).translate(-8.2, -2.4, .7));
  b.start = [-8.2, -1.4, Math.PI]; return b.finish();
}

function crew() {
  const b = new Builder('crew', [-14.5, -27, 14.5, .5], {title: 'Crew deck', indoor: true, wallH: 2.75, cutY: 1.95});
  b.floor('floor', -14, -26, 14, 0); b.ceiling('wallGreen', -14, -26, 14, 0, 2.75);
  const w = (...a) => b.wall('wall', ...a), g = (...a) => b.wall('wallGreen', ...a);
  g(-14, 0, 14, 0, [[0, 1.5]]); g(-14, -26, 14, -26, [[0, 1.5]]); g(-14, 0, -14, -26); g(14, 0, 14, -26);
  w(-2, 0, -2, -4); w(2, 0, 2, -4); w(-14, -4, 14, -4, [[-8, 1.4], [0, 1.6], [8, 1.4]]);
  w(-10.5, -7, 10.5, -7, [[-3, 1.4]]); w(-10.5, -16, 10.5, -16, [[3, 1.4]]); w(-10.5, -7, -10.5, -16, [[-13, 1.4]]); w(10.5, -7, 10.5, -16, [[-10, 1.4]]); w(-6, -7, -6, -16); w(6, -7, 6, -16);
  w(-14, -20, 14, -20, [[-9, 1.4], [0, 1.6], [9, 1.4]]); w(-4, -20, -4, -26); w(4, -20, 4, -26);
  b.door(-8, -4, 'x', 1.4); b.door(8, -4, 'x', 1.4); b.door(-3, -7, 'x', 1.4); b.door(3, -16, 'x', 1.4); b.door(-10.5, -13, 'z', 1.4); b.door(10.5, -10, 'z', 1.4); b.door(-9, -20, 'x', 1.4); b.door(9, -20, 'x', 1.4); b.door(0, -20, 'x', 1.6);
  // Closed hatches behind the exits
  for (const z of [-.05, -25.95]) { b.box('locker', -.75, z - .06, .75, z + .06, 2.15); b.add('chrome', new THREE.TorusGeometry(.18, .022, 8, 24).translate(0, 1.1, z + (z < -9 ? .1 : -.1))); }
  // Locker room
  for (const x of [-13.3, -12.4, -11.5, -10.6]) b.locker(x, -.5, Math.PI); b.locker(-3, -.5, Math.PI); b.box('steel', -12.4, -2.7, -10, -2.25, .46, .38, false); b.box('dark', -12.2, -2.65, -12, -2.3, .4, 0, false); b.box('dark', -10.4, -2.65, -10.2, -2.3, .4, 0, false); b.col(-12.4, -2.7, -10, -2.25, .46); b.prop('metal_tool_chest', -5.6, -.6, 0, 1.1); b.item('ration', -13.2, -3.2);
  // Stores
  b.prop('steel_frame_shelves_03', 4.2, -.7, 0, .9); b.prop('steel_frame_shelves_03', 12, -.7, 0, .9); b.prop('wooden_crate_02', 13.1, -3, 0, 1); b.prop('cardboard_box_01', 5.8, -.5, .3, 1.1); b.prop('plastic_crate_02', 3, -3.2, 1.57, 1.1); b.prop('hand_truck', 7, -.6, 0, .9); b.item('box', 10, -1.6); b.item('mags', 3.2, -1.9);
  // Mess
  for (const [x, z] of [[-2.6, -10.2], [2.6, -10.2], [-2.6, -13.2], [2.6, -13.2]]) { b.box('steel', x - 1.1, z - .4, x + 1.1, z + .4, .78, .72, false); b.box('dark', x - .08, z - .3, x + .08, z + .3, .72, 0, false); b.col(x - 1.1, z - .4, x + 1.1, z + .4, .78, 0); for (const s of [-1, 1]) b.box('dark', x - 1, z + s * .75 - .15, x + 1, z + s * .75 + .15, .45, .38, false); }
  b.box('steel', -5.8, -15.8, -1, -15.1, .92); b.box('steel', 4.7, -9.6, 5.8, -7.2, .92); b.extinguisher(-5.6, -7.4, 0); b.item('ration', 5.3, -15.3);
  // Control room and radio room
  b.prop('metal_office_desk', -8.3, -7.7, 0, .95); b.prop('classic_laptop', -8.7, -7.75, 0, .8, {y: .76, ghost: true}); b.prop('utility_box_01', -6.5, -9.8, 0, 1.2); b.prop('utility_box_01', -6.5, -11, 0, 1.2); b.prop('metal_office_desk', -8, -15.2, Math.PI, .95); b.prop('vintage_radio_transceiver', -7.4, -15.3, Math.PI, .9, {y: .76, ghost: true}); b.item('tranq', -9.9, -8.6);
  b.prop('metal_office_desk', 8.1, -7.7, 0, .95); b.prop('vintage_radio_transceiver', 7.6, -7.7, 0, .9, {y: .76, ghost: true}); b.prop('classic_laptop', 8.7, -7.7, .2, .8, {y: .76, ghost: true}); b.prop('worn_metal_rack', 6.6, -12.6, 1.57, .9); b.prop('worn_metal_rack', 6.6, -13.8, 1.57, .9); b.locker(9.9, -15.5, 0); b.node(7.2, -10.4, Math.PI / 2);
  // Generator room, armory, stair lobby
  b.prop('portable_generator', -12, -24.6, 0, 1.6); b.prop('old_military_compressor', -6.4, -24.6, 1.57, 1); b.prop('barrel_03', -13.4, -21, 0); b.prop('barrel_03', -13.4, -21.8, 1); b.prop('industrial_storage_cart', -9.2, -25, 0, .9); b.locker(-4.6, -21.4, -Math.PI / 2);
  b.prop('old_military_crate', 12.8, -21.2, 1.57, 1.1); b.prop('wooden_military_crate', 12.6, -23.4, 1.57, 1); b.prop('steel_frame_shelves_03', 7, -25.3, 0, .9); b.prop('ammo_box', 11, -25.3, .2, 1.2, {ghost: true}); b.prop('ammo_box', 11.5, -25.4, .8, 1.2, {ghost: true}); b.locker(4.6, -21.6, Math.PI / 2); b.item('pistol', 10.6, -24.5); b.item('tranq', 12, -25.2);
  // Pipes along the corridors
  b.pipe(-14, -4.2, 14, -4.2, 2.5, false); b.pipe(-13.85, -7, -13.85, -20, 1.2, true, [[.3, 1, 0], [.75, 1, 0]]); b.pipe(13.85, -7, 13.85, -20, 1.2, true, [[.45, -1, 0]]); b.pipe(-10.4, -16.16, 1.8, -16.16, 1.3, true, [[.35, 0, -1]]); b.pipe(-13.88, -7, -13.88, -20, 1.5, false); b.pipe(13.88, -7, 13.88, -20, 1.5, false);
  b.extinguisher(13.6, -4.4, 0); b.extinguisher(-3.6, -19.7, 0);
  const L = (x, z, o) => b.lamp(x, 2.45, z, {int: 34, range: 10, drop: .1, scale: .5, haze: .035, angle: 1.2, color: 0xffe9cc, ...o});
  L(0, -2); L(-10, -2, {color: 0xdfeaff}); L(-5, -2, {flicker: 1}); L(6, -2, {color: 0xffd9a0}); L(11, -2, {int: 14}); L(-8, -5.5); L(0, -5.5); L(8, -5.5); L(-12.3, -9); L(-12.3, -15); L(12.3, -9); L(12.3, -15, {flicker: 1}); L(-2.4, -11.5, {int: 32}); L(2.6, -11.5, {int: 32}); L(-8.3, -11.5, {color: 0x9fd6ff, int: 20}); L(8.3, -11.5, {color: 0x9fffd0, int: 16}); L(-8, -18); L(0, -18, {int: 34}); L(8, -18); L(-9, -23, {color: 0xffb066}); L(9, -23, {color: 0xff7a5a, int: 22}); L(0, -23, {color: 0xdfeaff});
  b.grates.push([-14, -20, -10.5, -16]); b.floor('grate', -13.9, -19.9, -10.6, -16.1, .012);
  b.cams.push({x: 3.6, y: 2.35, z: -16.35, yaw: Math.PI, sweep: .8});
  b.guards.push({route: [[-12.3, -5.5], [12.3, -5.5], [12.3, -18], [-12.3, -18]], wait: 2}, {route: [[3.9, -11.7], [0, -14.4], [-4.6, -11.7], [0, -8.4]], wait: 4}, {route: [[9, -18], [-6.5, -18]], wait: 3}, {route: [[-9, -22], [-9, -18], [-12.3, -12], [-9.4, -12.6]], wait: 3.5});
  b.spawns.push([0, -1.2], [0, -24.8], [9, -23]);
  b.exits.push({x: 0, z: -.8, r: .8, to: 'deck', at: [0, -24.4, 0], label: 'Return to deck'}, {x: 0, z: -25.2, r: .8, to: 'hold', at: [-12.5, -1.6, Math.PI], label: 'Descend to cargo hold'});
  b.start = [0, -1.6, Math.PI]; return b.finish();
}

// Original war machine: a six-legged amphibious railgun crawler
function thresher(b, cx, cz) {
  const B = (m, x0, y0, z0, x1, y1, z1) => b.add(m, boxGeo(cx + x0, y0, cz + z0, cx + x1, y1, cz + z1, 2.4)), sym = f => { f(1); f(-1); };
  const hull = new THREE.Shape([[-2.1, 2.2], [-2.7, 3], [-2.4, 4.1], [-1.3, 4.7], [1.3, 4.7], [2.4, 4.1], [2.7, 3], [2.1, 2.2]].map(p => new THREE.Vector2(...p)));
  b.add('armor', worldUV(new THREE.ExtrudeGeometry(hull, {depth: 8.6, bevelSize: .22, bevelThickness: .5, bevelSegments: 2}).translate(cx, 0, cz - 4.2), 2.4));
  const prow = new THREE.CylinderGeometry(.75, 2.6, 2.6, 6).rotateY(Math.PI / 6).rotateX(Math.PI / 2).scale(1, .5, 1).translate(cx, 3.3, cz + 6); b.add('armorDark', worldUV(prow, 2.4));
  B('armorDark', -1.4, 4.7, -3.4, 1.4, 5.5, 1.6); B('armor', -1, 5.5, -2.6, 1, 6, .8);
  // Plating, hatches, vents and hydraulic lines
  for (let i = 0; i < 5; i++) sym(s => { const z = -3.6 + i * 1.7; B(i % 2 ? 'armorDark' : 'steel', s * 1.9 - .5, 4.32, z, s * 1.9 + .5, 4.52, z + 1.45); B('dark', s * 2.68 - .1, 2.72, z + .1, s * 2.68 + .1, 3.02, z + 1.3); for (let k = 0; k < 4; k++) B('rubber', s * 1.9 - .36, 4.52, z + .2 + k * .3, s * 1.9 + .36, 4.55, z + .32 + k * .3); });
  sym(s => { for (const y of [2.35, 2.6]) b.add(y > 2.5 ? 'pipeRed' : 'chrome', new THREE.CylinderGeometry(.06, .06, 8.4, 10).rotateX(Math.PI / 2).translate(cx + s * 2.32, y, cz)); B('yellow', s * 1.44 - .05, 4.75, -3.2, s * 1.44 + .05, 5.3, 1.4); b.add('steel', new THREE.CylinderGeometry(.22, .22, 1.1, 14).translate(cx + s * .8, 6.4, cz - 1.9)); b.add('dark', new THREE.CylinderGeometry(.03, .03, 1.6, 6).translate(cx + s * .5, 6.7, cz - 2.3)); });
  // Railgun
  sym(s => B('dark', s * .32 - .12, 5.7, -2, s * .32 + .12, 6.05, 8.6)); for (let i = 0; i < 9; i++) B(i % 2 ? 'steel' : 'armorDark', -.55, 5.55, .9 + i * .85, .55, 6.2, 1.15 + i * .85); B('glowRed', -.06, 5.82, 8.3, .06, 5.94, 8.62);
  // Reactor housing at the rear
  b.add('dark', worldUV(new THREE.CylinderGeometry(1.25, 1.45, 1.7, 24).rotateX(Math.PI / 2).translate(cx, 3.4, cz - 5.4), 2)); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; b.add('steel', new THREE.CylinderGeometry(.09, .09, 1.9, 8).rotateX(Math.PI / 2).translate(cx + Math.cos(a) * 1.42, 3.4 + Math.sin(a) * 1.42, cz - 5.4)); } b.add('glowRed', new THREE.TorusGeometry(.62, .05, 8, 36).translate(cx, 3.4, cz - 6.27)); b.add('steel', new THREE.TorusGeometry(.95, .09, 8, 36).translate(cx, 3.4, cz - 6.25));
  // Sensor head
  sym(s => { b.add('glowRed', new THREE.SphereGeometry(.1, 12, 8).translate(cx + s * .55, 3.65, cz + 6.95)); B('armorDark', s * .55 - .24, 3.42, 6.3, s * .55 + .24, 3.95, 6.88); });
  // Six legs
  const limb = (m, a, c, r0, r1) => { const d = c.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, d.length(), 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())).translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2); b.add(m, worldUV(g, 2)); };
  for (const z of [-3, .4, 3.8]) sym(s => { const h = V3(cx + s * 2.5, 3.2, cz + z), k = V3(cx + s * 4.1, 4.5, cz + z * 1.12), f = V3(cx + s * 4.9, .3, cz + z * 1.25); limb('armor', h, k, .42, .34); limb('armorDark', k, f, .34, .2); limb('chrome', h.clone().add(V3(0, -.5, 0)), k.clone().add(V3(0, -.55, 0)), .08, .08); b.add('steel', new THREE.SphereGeometry(.42, 16, 12).translate(k.x, k.y, k.z)); b.add('dark', new THREE.CylinderGeometry(.35, .62, .3, 8).translate(f.x, .15, f.z)); b.col(f.x - .5, f.z - .5, f.x + .5, f.z + .5, 2.2); });
  b.col(cx - 2.6, cz - 6, cx + 2.6, cz + 7, 5.5, 2.1);
  // Hull markings
  sym(s => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#d9d6c8'; g.font = '700 86px "Barlow Condensed",sans-serif'; g.fillText('THR-06', 10, 92); g.fillStyle = '#c0341d'; g.fillRect(290, 30, 200, 14); g.font = '600 34px "Barlow Condensed",sans-serif'; g.fillText('LIVE CAPACITOR', 290, 90); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .85), new THREE.MeshStandardMaterial({map: t, transparent: true, roughness: .7, polygonOffset: true, polygonOffsetFactor: -2})); m.position.set(cx + s * 2.84, 3.56, cz); m.rotation.set(0, s * Math.PI / 2, 0); m.rotateX(-.27); b.group.add(m); });
  b.photos.push({id: 'gun', name: 'Railgun muzzle', pos: V3(cx, 5.8, cz + 8.5), n: V3(0, 0, 1)}, {id: 'reactor', name: 'Reactor housing', pos: V3(cx, 3.4, cz - 6.2), n: V3(0, 0, -1)}, {id: 'mark', name: 'Hull markings', pos: V3(cx - 2.8, 3.55, cz), n: V3(-1, 0, 0), alt: {pos: V3(cx + 2.8, 3.55, cz), n: V3(1, 0, 0)}});
}

function hold() {
  const b = new Builder('hold', [-15.5, -35, 15.5, .5], {title: 'Cargo hold', indoor: true, wallH: 8.5, cutY: 2.6});
  b.floor('floorGreen', -15, -34, 15, 0); b.ceiling('wallHold', -15, -34, 15, 0, 8.5); const w = (...a) => b.wall('wallHold', ...a); w(-15, 0, 15, 0); w(-15, -34, 15, -34); w(-15, 0, -15, -34); w(15, 0, 15, -34);
  for (let z = -3; z > -34; z -= 5) for (const s of [-1, 1]) { b.add('wallHold', boxGeo(s * 14.6 - .22, 0, z - .15, s * 14.6 + .22, 8.5, z + .15, 2.6)); b.col(s * 14.6 - .22, z - .15, s * 14.6 + .22, z + .15, 8.5); b.add('wallHold', boxGeo(-15, 8, z - .15, 15, 8.5, z + .15, 2.6), true); }
  thresher(b, 0, -17);
  // Hazard line and gantry
  for (const [x0, z0, x1, z1] of [[-7.4, -26, -7.2, -7], [7.2, -26, 7.4, -7], [-7.4, -26.1, 7.4, -25.9], [-7.4, -7.1, 7.4, -6.9]]) b.floor('yellow', x0, z0, x1, z1, .012);
  b.floor('grate', -7.1, -25.8, 7.1, -7.2, .008); b.grates.push([-7.1, -25.8, 7.1, -7.2]);
  b.container('ctRust', -10.8, -6.4, 'x'); b.container('ctGrey', 10.6, -5, 'x'); b.container('ctBlue', 11.9, -12.6, 'z'); b.container('ctRed', -12.2, -14.6, 'z'); b.container('ctGrey', -10.9, -29.6, 'x'); b.container('ctBlue', 5, -31.2, 'x');
  b.prop('wooden_military_crate', -9, -10, 0, 1.2); b.prop('old_military_crate', -8.8, -20.2, 1.57, 1.1); b.prop('wooden_crate_02', 9, -18.8, 0, 1.2); b.prop('wooden_crate_02', 9, -20.4, 0, 1.2); b.prop('industrial_storage_cart', 8.9, -9.2, 1.57, 1); b.prop('portable_generator', -9, -23.8, 1.57, 1.5); b.prop('barrel_03', 13.9, -18.6, 0); b.prop('barrel_03', 13.9, -19.3, 1); b.prop('Barrel_01', 13.2, -19, 1); b.prop('metal_tool_chest', -5.9, -8, 0, 1.2); b.prop('hand_truck', 13.8, -24, -1.57, 1); b.prop('metal_office_desk', 0, -2, 0, 1); b.prop('classic_laptop', .3, -2, .1, .8, {y: .79, ghost: true}); b.prop('steel_frame_shelves_03', 4, -.8, 0, 1); b.prop('worn_metal_rack', -5.6, -.7, 0, 1); b.prop('covered_car', -12.6, -21.6, 0, 1); b.prop('propane_tank', 5.8, -27.4, 0);
  b.locker(-7.4, -.5, Math.PI); b.locker(14.5, -21.6, -Math.PI / 2); b.locker(-3, -33.5, 0); b.node(-14.5, -10.4, Math.PI / 2);
  b.pipe(-14.7, -.35, -8, -.35, 1.5, true, [[.4, 0, -1]]); b.pipe(14.75, -20, 14.75, -34, 1.4, true, [[.6, -1, 0]]); b.extinguisher(-8.2, -33.6, 0); b.extinguisher(6, -.5, 0);
  // Stair housing and lift
  b.add('yellow', boxGeo(-13.7, 0, -.2, -11.3, 2.5, -.1, 2)); b.add('dark', boxGeo(-13.2, .05, -.24, -11.8, 2.1, -.19, 2)); b.add('yellow', boxGeo(10.9, 0, -33.9, 13.3, 2.5, -33.8, 2)); b.add('dark', boxGeo(11.3, .05, -33.82, 12.9, 2.1, -33.74, 2));
  const L = (x, z, o) => b.lamp(x, 7.4, z, {int: 190, range: 17, scale: 1, haze: .03, angle: .8, color: 0xe6f0ff, bulb: .16, ...o}); L(-8, -4, {int: 120}); L(4, -4, {color: 0xffcf94, int: 130}); L(-3.6, -11); L(4.4, -14, {color: 0xfff1da}); L(-4, -22, {color: 0xfff1da}); L(3.6, -25); L(-12, -17, {int: 60}); L(12, -21, {int: 70, color: 0xffcf94}); L(-9, -31, {int: 100}); L(12, -31, {color: 0xff7a5a, int: 110}); L(12.4, -8.6, {int: 60});
  b.cams.push({x: -7, y: 3.6, z: -.5, yaw: Math.PI, sweep: .9}, {x: 14.4, y: 3.4, z: -27, yaw: -Math.PI / 2, sweep: .8});
  b.guards.push({route: [[-6.2, -5], [6, -8], [6.3, -4], [0, -4.2]], wait: 2.5}, {route: [[8.2, -11], [8.2, -26.8], [12.8, -27], [12.6, -17]], wait: 2.5}, {route: [[-8.2, -26.8], [-8.2, -12], [-13.6, -10], [-10, -18]], wait: 3}, {route: [[0, -27.2], [-6, -27.4], [6.4, -28.4]], wait: 3.5}, {route: [[9, -32], [13.4, -29.6]], wait: 5});
  b.spawns.push([-12.5, -1.4], [12.1, -32.4], [12.1, -32.6]); b.item('ration', -13.8, -27.8); b.item('tranq', 7.8, -1); b.item('mags', 14, -15.6); b.item('pistol', -14, -32.4); b.item('ration', 13.9, -2.4);
  b.exits.push({x: -12.5, z: -.8, r: .9, to: 'crew', at: [0, -24.4, 0], label: 'Return to crew deck'}, {x: 12.1, z: -33.2, r: 1, to: 'deck', at: [10.1, -36.4, 0], label: 'Take the lift to the deck', needPhotos: true});
  b.start = [-12.5, -1.6, Math.PI]; return b.finish();
}
export const AREAS = {deck, crew, hold};
