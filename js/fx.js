// Rendering helpers: light pool, weather, sea, particles, decals, icons
import {THREE, V3, U, clamp, rnd, smooth, damp} from './core.js';

export class Lights { // a fixed set of real lights follows the nearest lamps
  constructor(scene, shadows, plain) { this.scene = scene; this.slots = []; for (let i = 0; i < shadows + plain; i++) { const l = new THREE.SpotLight(0xffffff, 0, 14, 1.1, .75, 1.7); if (i < shadows) { l.position.set(0, 60, 0); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0006; l.shadow.normalBias = .03; l.shadow.camera.near = .25; l.shadow.radius = 4; } scene.add(l, l.target); this.slots.push({l, lamp: null, sh: i < shadows, k: 0}); }
    this.torch = [0, 1].map(() => { const l = new THREE.SpotLight(0xdfeaff, 0, 11, .36, .6, 1.4); scene.add(l, l.target); return l; }); }
  dispose() { for (const s of this.slots) { this.scene.remove(s.l, s.l.target); s.l.dispose(); } for (const l of this.torch) { this.scene.remove(l, l.target); l.dispose(); } }
  update(dt, lamps, fx, fz, t) {
    const near = lamps.filter(l => l.on).map(l => (l.d = Math.hypot(l.pos.x + l.dir.x * 2 - fx, l.pos.z + l.dir.z * 2 - fz), l)).filter(l => l.d < 19).sort((a, b) => a.d - b.d).slice(0, this.slots.length);
    for (const s of this.slots) if (s.lamp && !near.includes(s.lamp)) s.lamp = null;
    for (const l of near) { if (this.slots.some(s => s.lamp === l)) continue; const free = this.slots.filter(s => !s.lamp); const s = free.find(s => s.sh) || free[0]; if (s) { s.lamp = l; s.k = 0; } }
    const worst = this.slots.filter(s => s.sh && s.lamp).sort((a, b) => b.lamp.d - a.lamp.d)[0], best = this.slots.filter(s => !s.sh && s.lamp).sort((a, b) => a.lamp.d - b.lamp.d)[0]; if (worst && best && best.lamp.d + 3 < worst.lamp.d) { const x = worst.lamp; worst.lamp = best.lamp; best.lamp = x; }
    for (const l of lamps) { l.amp = !l.on ? 0 : l.flicker ? (Math.sin(t * 31) * Math.sin(t * 7.3) > .55 ? .25 : 1) : 1; l.bulb.visible = l.on; l.cone.visible = l.on; }
    for (const s of this.slots) { const l = s.lamp; s.k = Math.min(1, s.k + dt * 4); if (!l) { s.l.intensity = 0; continue; } s.l.position.copy(l.pos); s.l.target.position.copy(l.pos).add(l.dir); s.l.color.set(l.color); s.l.distance = l.range; s.l.angle = l.angle; s.l.intensity = l.int * l.amp * s.k * (1 - smooth(14, 19, l.d)); }
  }
}
// How brightly lit a floor position is, 0..1: drives guard eyesight
export function lightAt(area, x, z) { let s = area.indoor ? .22 : .2; for (const l of area.lamps) { if (!l.on) continue; const dx = x - l.pos.x, dz = z - l.pos.z, dy = .9 - l.pos.y, d = Math.hypot(dx, dy, dz); if (d > l.range) continue; const c = (dx * l.dir.x + dy * l.dir.y + dz * l.dir.z) / d; s += smooth(Math.cos(l.angle), Math.cos(l.angle * .4), c) * (1 - d / l.range) * 1.25 * l.amp; } return clamp(s, 0, 1); }

export class Weather {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g); const n = 5200, p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rainU = {uTime: U.uTime, c: {value: V3()}, br: {value: .2}};
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: this.rainU, vertexShader: 'attribute float e;uniform float uTime;uniform vec3 c;varying float a;void main(){vec3 s=vec3(26.,15.,26.);vec3 p=position*s;p.y-=uTime*17.;p.x-=uTime*2.6;p=mod(p-c+s*.5,s)+c-s*.5;p+=e*vec3(.055,.42,.0);a=(1.-e)*.8+.1;if(p.y<0.)a=0.;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'varying float a;uniform float br;void main(){gl_FragColor=vec4(vec3(.62,.72,.8),a*br);}'})); this.rain.frustumCulled = false; this.g.add(this.rain);
    this.seaU = {uTime: U.uTime, fl: {value: 0}};
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 260, 150, 150).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({uniforms: this.seaU, vertexShader: 'uniform float uTime;varying vec3 w;varying float h;void main(){vec3 p=position;float a=sin(p.x*.16+uTime*.9)+sin(p.z*.13-uTime*.7+p.x*.05);h=a;p.y+=a*.75+sin(p.x*.5+p.z*.4+uTime*1.8)*.22;vec4 q=modelMatrix*vec4(p,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
      fragmentShader: `uniform float uTime,fl;varying vec3 w;varying float h;float r(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(r(i),r(i+vec2(1,0)),f.x),mix(r(i+vec2(0,1)),r(i+vec2(1,1)),f.x),f.y);}float f(vec2 p){return n(p)*.5+n(p*2.1+3.)*.27+n(p*4.3)*.15+n(p*9.1)*.08;}
      void main(){vec2 p=w.xz*.55+vec2(uTime*.35,-uTime*.5);float e=.07;float a=f(p),b=f(p+vec2(e,0)),c=f(p+vec2(0,e));vec3 N=normalize(vec3((a-b)*5.,1.,(a-c)*5.));vec3 V=normalize(cameraPosition-w);float fr=pow(clamp(1.-dot(N,V),0.,1.),4.);vec3 col=mix(vec3(.004,.013,.017),vec3(.05,.075,.09),fr);float sp=pow(max(dot(reflect(-V,N),normalize(vec3(.2,.8,-.4))),0.),70.);col+=sp*vec3(.12,.14,.16);
      float hull=(1.-smoothstep(0.,5.,abs(w.x)-11.6))*step(w.z,8.);float foam=smoothstep(.56,.76,f(w.xz*.7+vec2(0.,uTime*1.4))+h*.05+hull*.2);col+=foam*vec3(.13,.16,.17)*(.45+hull);col*=1.+fl*7.;float d=length(cameraPosition-w);col=mix(col,vec3(.012,.018,.024)*(1.+fl*8.),smoothstep(25.,95.,d));gl_FragColor=vec4(col,1.);}`})); sea.position.y = -6.4; this.g.add(sea);
    this.moon = new THREE.DirectionalLight(0x8fb0d8, 1.3); this.moon.castShadow = true; this.moon.shadow.mapSize.set(2048, 2048); Object.assign(this.moon.shadow.camera, {left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60}); this.moon.shadow.bias = -.0008; this.moon.shadow.normalBias = .05; scene.add(this.moon, this.moon.target);
    this.fl = 0; this.next = 7;
  }
  update(dt, on, cam, px, pz, audio, calm) {
    this.g.visible = on; this.moon.visible = on; if (!on) { this.fl = 0; return; }
    this.rainU.c.value.set(cam.x + (px - cam.x) * .6, Math.min(cam.y, 7), cam.z + (pz - cam.z) * .6); this.next -= dt; if (this.next < 0) { this.next = rnd(9, 22); if (!calm) this.fl = 1; setTimeout(() => audio.thunder(), rnd(600, 1900)); }
    this.fl = Math.max(0, this.fl - dt * 1.7); const f = this.fl > .75 || (this.fl > .3 && this.fl < .55) ? this.fl : this.fl * .25; this.seaU.fl.value = f; this.rainU.br.value = .2 + f * .5; this.moon.intensity = 1.3 + f * 7;
    this.moon.position.set(px - 9, 26, pz + 7); this.moon.target.position.set(px, 0, pz);
  }
}

export class Particles {
  constructor(scene, n = 700) { this.n = n; this.i = 0; this.d = Array.from({length: n}, () => ({l: 0, p: V3(), v: V3(), c: new THREE.Color(), s: 1, m: 1, g: 0, a: 1, gr: 0}));
    const g = this.geo = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['col', 4], ['size', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {h: this.h = {value: 800}}, vertexShader: 'attribute vec4 col;attribute float size;uniform float h;varying vec4 c;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=size*h*projectionMatrix[1][1]*.5/max(.1,-p.z);}', fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=c.a*pow(max(0.,1.-d),1.4);if(a<.003)discard;gl_FragColor=vec4(c.rgb,a);}'})); this.pts.frustumCulled = false; scene.add(this.pts); }
  add(p, v, life, size, color, o = {}) { const e = this.d[this.i = (this.i + 1) % this.n]; e.p.copy(p); e.v.copy(v); e.l = e.m = life; e.s = size; e.c.set(color); if (o.hot) e.c.multiplyScalar(o.hot); e.g = o.g || 0; e.a = o.a ?? 1; e.gr = o.grow || 0; }
  sparks(p, n) { for (let i = 0; i < 12; i++) this.add(p, V3(rnd(-1, 1), rnd(-.4, 1.2), rnd(-1, 1)).addScaledVector(n || V3(0, 1, 0), 1.2).multiplyScalar(rnd(1, 3)), rnd(.15, .45), .035, 0xffb45a, {hot: 5, g: 9}); this.add(p, V3(0, .3, 0), .5, .35, 0x8a8a8a, {a: .35, grow: .6}); }
  blood(p) { for (let i = 0; i < 9; i++) this.add(p, V3(rnd(-1, 1), rnd(0, 1), rnd(-1, 1)), rnd(.2, .5), .06, 0x5a0806, {g: 7}); }
  update(dt) { const P = this.geo.attributes.position, C = this.geo.attributes.col, S = this.geo.attributes.size; this.d.forEach((e, i) => { if (e.l > 0) { e.l -= dt; e.v.y -= e.g * dt; e.p.addScaledVector(e.v, dt); e.s += e.gr * dt; if (e.g && e.p.y < .02) { e.p.y = .02; e.v.set(0, 0, 0); } } const a = e.l > 0 ? e.a * Math.min(1, e.l / e.m * 1.6) : 0; P.setXYZ(i, e.p.x, a ? e.p.y : -99, e.p.z); C.setXYZW(i, e.c.r, e.c.g, e.c.b, a); S.setX(i, e.s); }); P.needsUpdate = C.needsUpdate = S.needsUpdate = true; }
}

const icon = (t, color) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.font = '700 118px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 12; g.strokeStyle = '#000c'; g.strokeText(t, 64, 68); g.fillStyle = color; g.fillText(t, 64, 68); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return x; };
let icons;
export function setIcon(sp, k) { icons ??= {'!': icon('!', '#ff3b22'), '?': icon('?', '#ffd24a'), z: icon('z', '#9fd6ff')}; sp.visible = !!k; if (k && sp.userData.k !== k) { sp.userData.k = k; sp.material.map = icons[k]; sp.material.needsUpdate = true; } }
export const iconSprite = () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({depthTest: false, transparent: true, toneMapped: false})); s.scale.setScalar(.75); s.visible = false; s.renderOrder = 9; return s; };

export class Marks { // wet footprints and blood pools
  constructor(scene) { const c = document.createElement('canvas'); c.width = 32; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 20, 10, 17, 0, 0, 7); g.ellipse(16, 52, 8, 10, 0, 0, 7); g.fill();
    this.n = 90; this.list = []; const mk = (map, col, n, op) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({alphaMap: map, transparent: true, color: col, roughness: .05, metalness: 0, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3}), n); m.frustumCulled = false; m.count = n; m.receiveShadow = true; scene.add(m); for (let i = 0; i < n; i++) m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); return m; };
    this.feet = mk(new THREE.CanvasTexture(c), 0x0b0f12, this.n, .6); const b = document.createElement('canvas'); b.width = b.height = 64; const h = b.getContext('2d'); for (let i = 0; i < 26; i++) { h.fillStyle = '#fff'; h.beginPath(); h.arc(32 + rnd(-13, 13), 32 + rnd(-13, 13), rnd(3, 13), 0, 7); h.fill(); } this.pool = mk(new THREE.CanvasTexture(b), 0x2b0403, 20, .85); this.fi = this.pi = 0; }
  foot(x, z, yaw, side) { const i = this.fi++ % this.n; const m = new THREE.Matrix4().compose(V3(x + Math.cos(yaw) * .1 * side, .016, z - Math.sin(yaw) * .1 * side), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), yaw + Math.PI), V3(.13, 1, .3)); this.feet.setMatrixAt(i, m); this.feet.instanceMatrix.needsUpdate = true; this.list[i] = {x, z, t: 25, id: this.fi}; }
  blood(x, z, s) { this.pool.setMatrixAt(this.pi++ % 20, new THREE.Matrix4().compose(V3(x, .018, z), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), rnd(6)), V3(s, 1, s))); this.pool.instanceMatrix.needsUpdate = true; }
  update(dt) { this.list.forEach((f, i) => { if (f && f.t > 0 && (f.t -= dt) <= 0) { this.feet.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); this.feet.instanceMatrix.needsUpdate = true; } }); }
  clear() { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (const m of [this.feet, this.pool]) { for (let i = 0; i < m.count; i++) m.setMatrixAt(i, z); m.instanceMatrix.needsUpdate = true; } this.list = []; }
}
// Reflections: a tiny lit room (indoors) or a storm sky (outdoors), baked to an environment map
export function envMap(renderer, indoor) { const s = new THREE.Scene(), add = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; s.background = new THREE.Color(indoor ? 0x15191b : 0x141c26);
  if (indoor) { add(0xffe9cc, 9, 1, 5, -2, 5, 0); add(0xffe9cc, 9, 1, 5, 3, 5, -2); add(0xbfd8ff, 3, 6, 2, 0, 1, -8); add(0x30383c, 1, 20, 20, 0, -5, 0); } else { add(0x5f7690, 1.4, 30, 8, 0, 9, -12); add(0xffc27a, 9, 1.2, 1.2, -7, 5, 3); add(0xffc27a, 9, 1.2, 1.2, 7, 6, -3); add(0xe8f1ff, 7, 1.5, 1, -3, 7, -7); }
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture; p.dispose(); return t; }
