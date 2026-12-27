// Shared engine pieces: uniforms, materials, asset loading, character rig
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export {THREE, mergeGeometries};

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const turn = (a, b, max) => { const d = wrap(b - a); return a + clamp(d, -max, max); };
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];

// Uniforms every material shares
export const U = {
  uTime: {value: 0}, uPl: {value: V3()}, uSee: {value: 1}, uCutY: {value: 99}, uWet: {value: 0},
};

/* Adds to a standard material:
   - see-through hole between the overhead camera and the player
   - cut-away tops on interior walls (cut)
   - rain puddles and ripples (wet) */
export function patch(mat, {cut = false, wet = 0, rim = 0} = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wpp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wpp=instanceMatrix*wpp;
      #endif
      vWP=(modelMatrix*wpp).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform vec3 uPl; uniform float uSee,uCutY,uTime,uWet;
      float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
      vec2 ripple(vec2 p){vec2 r=vec2(0);for(int k=0;k<2;k++){vec2 q=p*(3.+float(k)*1.7)+float(k)*7.3,c=floor(q);float o=h21(c),t=fract(uTime*(.9+o*.5)+o);vec2 d=fract(q)-.5-(vec2(h21(c+3.1),h21(c+9.7))-.5)*.5;float l=length(d);r+=d/max(l,.01)*sin((l-t*.5)*55.)*(1.-smoothstep(0.,.09,abs(l-t*.5)))*(1.-t);}return r;}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      ${cut ? 'if(vWP.y>uCutY)discard;' : ''}
      if(uSee>.5&&${rim ? 'false' : 'true'}){vec3 ab=uPl-cameraPosition;float t=clamp(dot(vWP-cameraPosition,ab)/dot(ab,ab),0.,.9);float d=length(vWP-cameraPosition-ab*t);
        if(d<1.7&&vWP.y>.9){float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(n>smoothstep(.95,1.7,d)*.98+.02)discard;}}`);
    if (wet) s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float up=smoothstep(.6,.95,(cross(dFdx(vWP),dFdy(vWP)).y/max(length(cross(dFdx(vWP),dFdy(vWP))),1e-9)));
      float pud=smoothstep(.46,.66,vn(vWP.xz*.42)*.7+vn(vWP.xz*1.7)*.3)*up*uWet*${wet.toFixed(2)};
      roughnessFactor=mix(roughnessFactor*mix(1.,.5,uWet),.05,pud);diffuseColor.rgb*=mix(1.,mix(.62,.3,pud),uWet);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-pud;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {vec2 rp=ripple(vWP.xz)*uWet*up;vec3 wn=normalize(vec3(rp.x*.35,1.,rp.y*.35));vec3 vn3=normalize((viewMatrix*vec4(wn,0.)).xyz);normal=normalize(mix(normal,vn3,max(pud*.95,up*uWet*.25)));}`);
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=min(outgoingLight,vec3(3.5)+totalEmissiveRadiance);\n#include <opaque_fragment>');
    if (rim) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{vec3 rv=normalize(vViewPosition);float rf=pow(1.-clamp(dot(normal,rv),0.,1.),2.2);vec3 un=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);outgoingLight+=vec3(.2,.27,.33)*rf*${rim.toFixed(2)}+diffuseColor.rgb*(.12+.3*max(0.,dot(normal,un)))*${rim.toFixed(2)};}
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `p${+cut}${wet}${rim}`;
  return mat;
}

const texLoader = new THREE.TextureLoader();
const tex = (n, srgb) => { const t = texLoader.load(`tex/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const sets = {};
export const M = {};
export const TILE = {deck: 1.6, paint: 2.4, hull: 2.6, cont: 2.6, rust: 2.6, floor: 2.2, plate: 2.4};
function mk(name, set, color, o = {}, p = {}) {
  const s = sets[set] ??= {map: tex(set + '_d', 1), normalMap: tex(set + '_n'), arm: tex(set + '_m')};
  M[name] = patch(new THREE.MeshStandardMaterial({map: s.map, normalMap: s.normalMap, roughnessMap: s.arm, metalnessMap: s.arm, aoMap: s.arm, metalness: .5, roughness: 1, color, ...o}), p);
  M[name].userData.tile = TILE[set];
}
export function makeMaterials() {
  mk('deck', 'deck', 0xa3abb3, {roughness: .9, metalness: .45}, {wet: 1});
  mk('floor', 'floor', 0xc4cbce, {roughness: .55, metalness: .1});
  mk('floorGreen', 'paint', 0x4c6258, {roughness: .45});
  mk('grate', 'deck', 0x9a9a94, {roughness: .8, metalness: .45});
  mk('wall', 'hull', 0xe4e8e0, {roughness: .8, metalness: .12}, {cut: true});
  mk('wallGreen', 'paint', 0x8fa39a, {roughness: .75, metalness: .12}, {cut: true});
  mk('wallHold', 'hull', 0x7f8a90, {roughness: .85, metalness: .12}, {cut: true});
  mk('hullOut', 'hull', 0xaab0b2, {roughness: .8, metalness: .12}, {wet: 1});
  mk('white', 'paint', 0xc8ccc8, {roughness: .75, metalness: .12}, {wet: 1});
  mk('ctRed', 'cont', 0x9c3b2c, {roughness: .9}, {wet: 1}); mk('ctBlue', 'cont', 0x35586f, {roughness: .9}, {wet: 1});
  mk('ctGrey', 'cont', 0x8b8f8c, {roughness: .9}, {wet: 1}); mk('ctRust', 'rust', 0xffffff, {roughness: .9}, {wet: 1});
  mk('steel', 'plate', 0x9aa0a4, {roughness: .8, metalness: .6}, {wet: .6});
  mk('dark', 'plate', 0x3c4246, {roughness: .7, metalness: .5}, {wet: .6});
  mk('armor', 'paint', 0x6d7671, {roughness: .62}); mk('armorDark', 'paint', 0x2e3436, {roughness: .5});
  mk('locker', 'paint', 0x7d8f96, {roughness: .6}); mk('yellow', 'paint', 0xc79a24, {roughness: .7}, {wet: .5});
  const flat = (n, o, p) => M[n] = patch(new THREE.MeshStandardMaterial(o), p);
  flat('cap', {color: 0x0b0d0f, roughness: 1}); flat('rubber', {color: 0x111214, roughness: .8});
  flat('pipeRed', {color: 0x7d2219, roughness: .45, metalness: .3}); flat('chrome', {color: 0xb9bec2, roughness: .25, metalness: 1});
  flat('screen', {color: 0x02100c, emissive: 0x3fe0a8, emissiveIntensity: 1.6}); flat('glowRed', {color: 0x200000, emissive: 0xff2a14, emissiveIntensity: 5});
  flat('glow', {color: 0x201000, emissive: 0xffc27a, emissiveIntensity: 2.2});
  for (const k of ['glow', 'cap', 'rubber', 'pipeRed', 'chrome', 'screen', 'glowRed']) M[k].userData.tile = 1;
}

// Box geometry with UVs in world metres so tiling is consistent everywhere
export function boxGeo(x0, y0, z0, x1, y1, z1, tile = 2) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return worldUV(g, tile);
}
export function worldUV(g, tile) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ny >= nx && ny >= nz) uv.setXY(i, x / tile, -z / tile); else if (nx > nz) uv.setXY(i, z / tile, y / tile); else uv.setXY(i, x / tile, y / tile);
  }
  return g;
}

export const MODELS = ['soldier', 'service_pistol', 'barrel_03', 'Barrel_01', 'old_military_crate', 'wooden_military_crate', 'wooden_crate_02', 'cardboard_box_01', 'metal_tool_chest', 'steel_frame_shelves_03', 'security_camera_01', 'industrial_wall_lamp', 'hanging_industrial_lamp', 'lifebuoy', 'life_jacket', 'portable_generator', 'power_box_01', 'utility_box_01', 'metal_office_desk', 'classic_laptop', 'vintage_radio_transceiver', 'korean_fire_extinguisher_01', 'old_military_compressor', 'plastic_crate_02', 'worn_metal_rack', 'hand_truck', 'covered_car', 'industrial_storage_cart', 'propane_tank', 'ammo_box'];
export const A = {models: {}, clips: {}, bones: []};
const LEGS = /Hips|Leg|Foot|Toe/;

export async function loadAssets(onProgress) {
  makeMaterials();
  const loader = new GLTFLoader();
  // Load embedded textures through <img>, which the hosting page's security rules allow
  loader.register(p => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return {name: 'img'}; });
  let done = 0; const total = MODELS.length + 1, tick = () => onProgress(++done / total);
  // Models ship as base64 packs so they load for every visitor
  const packs = [0, 1, 2, 3].map(async i => { const r = await fetch(`m/pack${i}.json`); if (!r.ok) throw Error(`models ${r.status}`); return r.json(); });
  const get = async n => Uint8Array.from(atob((await packs[MODELS.indexOf(n) % 4])[n]), c => c.charCodeAt(0)).buffer;
  await Promise.all([
    ...MODELS.map(async n => {
      const g = (await loader.parseAsync(await get(n), '')).scene;
      g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (!o.isSkinnedMesh) patch(o.material, {wet: .35}); if (o.material.map) o.material.map.anisotropy = 4; } });
      if (n !== 'soldier') { // recentre: base at y=0, centred in xz
        const b = new THREE.Box3().setFromObject(g), c = b.getCenter(V3()); g.position.x -= c.x; g.position.z -= c.z; g.position.y -= b.min.y;
        const w = new THREE.Group(); w.add(g); w.userData.size = b.getSize(V3()); A.models[n] = w;
      } else A.models[n] = g;
      tick();
    }),
    (async () => {
      const c = await (await fetch('data/clips.json')).json();
      const raw = new Int16Array(Uint8Array.from(atob(c.b64), x => x.charCodeAt(0)).buffer), st = c.bones.length * 4 + 3;
      A.bones = c.bones; for (const k of c.clips) A.clips[k.name] = {dur: k.dur, n: k.n, data: raw.subarray(k.off, k.off + k.n * st)};
      tick();
    })()]);
  A.upper = A.bones.map(n => !LEGS.test(n));
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = V3(), vb = V3();
function quatAt(clip, t, k, out) { // t in 0..1
  const st = A.bones.length * 4 + 3, f = t * (clip.n - 1), i = Math.min(f | 0, clip.n - 2), u = f - i, d = clip.data, a = i * st + 3 + k * 4, b = a + st;
  out.set(lerp(d[a], d[b], u), lerp(d[a + 1], d[b + 1], u), lerp(d[a + 2], d[b + 2], u), lerp(d[a + 3], d[b + 3], u)); return out.normalize();
}
function hipAt(clip, t, out) { const st = A.bones.length * 4 + 3, f = t * (clip.n - 1), i = Math.min(f | 0, clip.n - 2), u = f - i, d = clip.data, a = i * st; return out.set(lerp(d[a], d[a + st], u) / 100, lerp(d[a + 1], d[a + st + 1], u) / 100, lerp(d[a + 2], d[a + st + 2], u) / 100); }

export class Rig {
  constructor(color, visor) {
    this.root = new THREE.Group(); const m = this.model = cloneSkinned(A.models.soldier); m.rotation.y = Math.PI; this.root.add(m);
    this.b = {}; m.traverse(o => { if (o.isBone) this.b[o.name.replace('mixamorig', '')] = o; if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.material = patch(o.material.clone(), {rim: .55}); if (/visor/i.test(o.name)) { o.material.color.set(visor); o.material.roughness = .15; o.material.metalness = .4; } else { o.material.color.set(color); o.material.roughness = .72; o.material.metalness = .1; } } });
    this.list = A.bones.map(n => this.b[n.replace('mixamorig', '')]);
    this.base = {clip: 'Idle_Loop', t: 0, speed: 1, loop: true}; this.prev = null; this.fade = 1; this.over = null; this.overW = 0; this.overT = 0; this.pitch = 0;
    const gun = this.gun = A.models.service_pistol.clone(); this.root.add(gun); gun.visible = false;
  }
  play(clip, {speed = 1, loop = true, fade = .18, restart = false} = {}) {
    if (this.base.clip === clip && !restart) { this.base.speed = speed; return; }
    this.prev = {...this.base}; this.fade = 0; this.fadeT = fade; this.base = {clip, t: speed < 0 ? 1 : 0, speed, loop};
  }
  overlay(clip, t = null) { if (clip) { if (this.over !== clip) { this.over = clip; this.overT = 0; } this.overFix = t; this.overOn = true; } else this.overOn = false; }
  get done() { return !this.base.loop && this.base.t >= 1; }
  adv(l, dt) { l.t += dt * l.speed / A.clips[l.clip].dur; if (l.loop) l.t = ((l.t % 1) + 1) % 1; else l.t = clamp(l.t, 0, 1); }
  update(dt) {
    this.adv(this.base, dt); if (this.prev) { this.adv(this.prev, dt); this.fade += dt / this.fadeT; if (this.fade >= 1) this.prev = null; }
    this.overW = damp(this.overW, this.overOn ? 1 : 0, 14, dt); if (this.over) { this.overT = this.overFix ?? (this.overT + dt / A.clips[this.over].dur) % 1; }
    const c = A.clips[this.base.clip], p = this.prev && A.clips[this.prev.clip], o = this.overW > .01 && this.over && A.clips[this.over];
    hipAt(c, this.base.t, va); if (p) va.lerp(hipAt(p, this.prev.t, vb), 1 - this.fade); this.list[0].position.copy(va);
    for (let k = 0; k < this.list.length; k++) {
      quatAt(c, this.base.t, k, qa); if (p) qa.slerp(quatAt(p, this.prev.t, k, qb), 1 - this.fade);
      if (o && A.upper[k]) qa.slerp(quatAt(o, this.overT, k, qb), this.overW);
      this.list[k].quaternion.copy(qa);
    }
    this.root.updateMatrixWorld(true);
    if (Math.abs(this.pitch) > .01) for (const n of ['Spine1', 'Spine2']) this.twist(this.b[n], vb.set(1, 0, 0).applyQuaternion(this.root.quaternion), -this.pitch / 2);
  }
  twist(bone, axis, ang) { qa.setFromAxisAngle(axis, ang); bone.getWorldQuaternion(qb); bone.parent.getWorldQuaternion(qc); bone.quaternion.copy(qc.invert().multiply(qa).multiply(qb)); bone.updateMatrixWorld(true); }
  // Swing a bone so its child points along dir (world space)
  aim(name, child, dir, w = 1) {
    const b = this.b[name], c = this.b[child]; b.getWorldPosition(va); c.getWorldPosition(vb).sub(va).normalize(); qa.setFromUnitVectors(vb, dir);
    b.getWorldQuaternion(qb); b.parent.getWorldQuaternion(qc); qc.invert().multiply(qa).multiply(qb); b.quaternion.slerp(qc, w); b.updateMatrixWorld(true);
  }
  dir(x, y, z) { return V3(x, y, z).normalize().applyQuaternion(this.root.quaternion); }
  pos(name, out = V3()) { return this.b[name].getWorldPosition(out); }
  // Keep the pistol in the right hand, pointing where the hand points (or along aimDir)
  holdGun(show, aimDir) {
    this.gun.visible = show; if (!show) return;
    const h = this.pos('RightHand'), f = this.pos('RightHandIndex1').add(this.pos('RightHandMiddle1')).multiplyScalar(.5);
    const d = aimDir ? aimDir.clone() : f.clone().sub(h).normalize(); f.addScaledVector(d, .055);
    const m = new THREE.Matrix4(), x = d.clone(), up = V3(0, 1, 0); if (Math.abs(d.y) > .85) up.copy(this.dir(0, 0, 1)); const z = x.clone().cross(up).normalize(), y = z.clone().cross(x);
    m.makeBasis(x, y, z); const q = new THREE.Quaternion().setFromRotationMatrix(m); this.root.getWorldQuaternion(qa); this.gun.quaternion.copy(qa.invert().multiply(q));
    f.addScaledVector(y, -.045); this.gun.position.copy(this.root.worldToLocal(f)); this.muzzle = f.addScaledVector(d, .14).addScaledVector(y, .11);
  }
}
