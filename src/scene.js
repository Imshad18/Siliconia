// 3D die view: package, dies, blocks, metal stack, heat map, glow and fire/smoke/sparks.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
export function envMap(renderer) { const pm = new THREE.PMREMGenerator(renderer); const t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); return t; }
import { TYPES } from './types.js';

export function heatColor(t, out = new THREE.Color()) {
  const stops = [[20, 0x16306e], [45, 0x1f7fbf], [65, 0x35c4b0], [85, 0xe8d24a], [100, 0xf08a2c], [130, 0xe0302a], [250, 0xffe0c0], [500, 0xffffff]];
  if (t <= stops[0][0]) return out.setHex(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const a = stops[i - 1], b = stops[i], f = (t - a[0]) / (b[0] - a[0]);
    return out.setHex(a[1]).lerp(_c.setHex(b[1]), f);
  }
  return out.setHex(0xffffff);
}
export function glowColor(t, out = new THREE.Color()) { // blackbody-ish: dull red -> orange -> yellow -> white
  const stops = [[90, 0x000000], [160, 0x5a0800], [260, 0xc22a00], [380, 0xff6a10], [600, 0xffb040], [1000, 0xfff2d0]];
  if (t <= stops[0][0]) return out.setHex(0);
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const a = stops[i - 1], b = stops[i], f = (t - a[0]) / (b[0] - a[0]); return out.setHex(a[1]).lerp(_c3.setHex(b[1]), f); }
  return out.setHex(0xfff2d0);
}
const _c3 = new THREE.Color();
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

export class ChipView {
  constructor(container) {
    this.el = container;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);
    this.labels = new CSS2DRenderer(); this.labels.domElement.className = 'labels';
    container.appendChild(this.labels.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x101014);
    this.scene.environment = envMap(r); this.scene.environmentIntensity = 0.35;
    this.scene.fog = new THREE.Fog(0x101014, 120, 400);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 2000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, maxPolarAngle: Math.PI * 0.49, screenSpacePanning: true });
    this.scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2018, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1dd, 2.2); sun.position.set(30, 60, 25); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x88aaff, 0.6); rim.position.set(-40, 20, -30); this.scene.add(rim);
    // ground grid
    const grid = new THREE.GridHelper(400, 80, 0x2a2a33, 0x1a1a20); grid.position.y = -1.6; this.scene.add(grid);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.mode = 'blocks'; this.explode = 0; this.showLabels = true; this.selected = -1; this.hover = -1;
    this.particles = new FX(this.scene);
    this.resize(); new ResizeObserver(() => this.resize()).observe(container);
  }
  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h); this.labels.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  build(chip, sim) {
    this.chip = chip; this.sim = sim;
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); });
    this.root.clear();
    // remove old css labels
    this.labels.domElement.innerHTML = '';
    const d = chip.dies;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const di of d) { x0 = Math.min(x0, di.x); y0 = Math.min(y0, di.y); x1 = Math.max(x1, di.x + di.w); y1 = Math.max(y1, di.y + di.h); }
    this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    const span = Math.max(x1 - x0, y1 - y0); this.span = span;
    const m = span * 0.22, pw = x1 - x0 + m * 2, ph = y1 - y0 + m * 2;
    // package substrate
    const sub = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.0, ph), new THREE.MeshStandardMaterial({ color: 0x1d3b2c, roughness: 0.7, metalness: 0.1 }));
    sub.position.y = -0.5; this.root.add(sub);
    // gold pads along the edge
    const pads = [], step = span / 22;
    for (let x = -pw / 2 + step; x < pw / 2 - step / 2; x += step) { pads.push([x, -ph / 2 + step * 0.6]); pads.push([x, ph / 2 - step * 0.6]); }
    for (let z = -ph / 2 + step * 1.6; z < ph / 2 - step * 1.4; z += step) { pads.push([-pw / 2 + step * 0.6, z]); pads.push([pw / 2 - step * 0.6, z]); }
    const padMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(step * 0.5, 0.08, step * 0.5), new THREE.MeshStandardMaterial({ color: 0xd8a84a, metalness: 0.9, roughness: 0.3 }), pads.length);
    pads.forEach((p, i) => { _m.makeTranslation(p[0], 0.04, p[1]); padMesh.setMatrixAt(i, _m); });
    this.root.add(padMesh);
    // dies
    this.dieTop = 0.62;
    const dieMat = new THREE.MeshStandardMaterial({ color: 0x24222c, roughness: 0.28, metalness: 0.55 });
    d.forEach(di => {
      const die = new THREE.Mesh(new THREE.BoxGeometry(di.w, 0.6, di.h), dieMat);
      die.position.set(di.x + di.w / 2 - this.cx, 0.31, di.y + di.h / 2 - this.cy); this.root.add(die);
      const lab = this.makeLabel(di.name + (di.process ? ' · ' + di.process : ''), 'die-label');
      lab.position.set(di.x + di.w / 2 - this.cx, 0.7, di.y - this.cy - span * 0.03); this.root.add(lab);
    });
    // blocks
    const n = chip.blocks.length;
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    this.blockMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.3, map: cellTexture() }), Math.max(1, n));
    this.blockMesh.count = n;
    const gGeo = new THREE.PlaneGeometry(1, 1); gGeo.rotateX(-Math.PI / 2);
    this.glow = new THREE.InstancedMesh(gGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), Math.max(1, n));
    this.glow.count = n;
    for (let i = 0; i < n; i++) { this.blockMesh.setColorAt(i, _c.set(0xffffff)); this.glow.setColorAt(i, _c.set(0)); }
    this.root.add(this.blockMesh, this.glow);
    this.layoutBlocks();
    // heat map overlay
    this.heatData = new Uint8Array(sim.nx * sim.ny * 4);
    this.heatTex = new THREE.DataTexture(this.heatData, sim.nx, sim.ny, THREE.RGBAFormat);
    this.heatTex.magFilter = THREE.LinearFilter; this.heatTex.minFilter = THREE.LinearFilter; this.heatTex.colorSpace = THREE.SRGBColorSpace;
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(sim.nx * sim.gs, sim.ny * sim.gs), new THREE.MeshBasicMaterial({ map: this.heatTex, transparent: true, depthWrite: false, toneMapped: false }));
    hp.rotation.x = -Math.PI / 2;
    hp.position.set(sim.gx0 + sim.nx * sim.gs / 2 - this.cx, this.dieTop + 0.4, sim.gy0 + sim.ny * sim.gs / 2 - this.cy);
    this.heatPlane = hp; this.root.add(hp);
    // metal stack + backside power
    this.stack = new THREE.Group(); this.root.add(this.stack);
    const layers = Math.min(chip.metal || 12, 16);
    for (let L = 0; L < layers; L++) {
      const tex = metalTexture(L, layers);
      d.forEach(di => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(di.w, di.h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
        p.rotation.x = -Math.PI / 2; p.userData.L = L;
        p.position.set(di.x + di.w / 2 - this.cx, 0, di.y + di.h / 2 - this.cy);
        this.stack.add(p);
      });
    }
    if (chip.backside) d.forEach(di => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(di.w, di.h), new THREE.MeshBasicMaterial({ map: metalTexture(99, 1), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      p.rotation.x = -Math.PI / 2; p.userData.L = -1; p.position.set(di.x + di.w / 2 - this.cx, 0, di.y + di.h / 2 - this.cy); this.stack.add(p);
    });
    // selection box
    this.selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.selBox.visible = false; this.root.add(this.selBox);
    this.selLabel = this.makeLabel('', 'block-label'); this.root.add(this.selLabel); this.selLabel.visible = false;
    this.particles.setScale(span / 13);
    this.applyExplode();
    this.fit();
  }

  makeLabel(text, cls) { const div = document.createElement('div'); div.className = cls; div.textContent = text; return new CSS2DObject(div); }

  blockWorld(b) {
    const B = this.chip.blocks[b], di = this.chip.dies[B.die] || this.chip.dies[0];
    return { x: di.x + B.x + B.w / 2 - this.cx, z: di.y + B.y + B.h / 2 - this.cy, w: B.w, h: B.h };
  }
  blockHeight(B) { return ((B.type === 'cache' || B.type === 'mem' || B.type === 'io') ? 0.06 : 0.11) * Math.max(1, this.span / 15); }
  layoutBlocks() {
    const c = this.chip;
    c.blocks.forEach((B, i) => {
      const p = this.blockWorld(i), h = this.blockHeight(B);
      _m.compose(_v.set(p.x, this.dieTop, p.z), _q.identity(), _s.set(Math.max(0.01, p.w), h, Math.max(0.01, p.h)));
      this.blockMesh.setMatrixAt(i, _m);
      _m.compose(_v.set(p.x, this.dieTop + h + 0.01, p.z), _q.identity(), _s.set(p.w * 1.08, 1, p.h * 1.08));
      this.glow.setMatrixAt(i, _m);
    });
    this.blockMesh.instanceMatrix.needsUpdate = true; this.glow.instanceMatrix.needsUpdate = true;
    this.blockMesh.computeBoundingSphere(); this.blockMesh.computeBoundingBox && this.blockMesh.computeBoundingBox();
    this.updateSelection();
  }

  fit() {
    const s = this.span * 1.3, fov = this.camera.fov * Math.PI / 180;
    const dist = (s / 2) / Math.tan(fov / 2) / Math.pow(Math.min(1, this.camera.aspect), 0.75) * 1.1;
    this.camera.position.set(dist * 0.32, dist * 0.78, dist * 0.6);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = this.span * 0.06; this.controls.maxDistance = this.span * 6;
    this.controls.update();
  }
  focusBlock(b) {
    const p = this.blockWorld(b), r = Math.max(p.w, p.h);
    this.flyTo(new THREE.Vector3(p.x, this.dieTop, p.z), Math.max(r * 2.6, this.span * 0.12));
  }
  flyTo(target, dist) {
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.fly = { t: 0, fromT: this.controls.target.clone(), toT: target, fromP: this.camera.position.clone(), toP: target.clone().add(dir.multiplyScalar(dist)) };
  }

  setExplode(v) { this.explode = v; this.applyExplode(); }
  applyExplode() {
    if (!this.stack) return;
    const e = this.explode, gap = this.span * 0.018 * e;
    this.stack.visible = e > 0.02;
    this.stack.children.forEach(p => {
      const L = p.userData.L;
      p.position.y = L < 0 ? -1.2 - gap * 6 : this.dieTop + 0.3 + (L + 1) * gap;
      p.material.opacity = L < 0 ? 0.9 : 0.25 + 0.6 * (1 - L / 16);
    });
  }

  select(b) { this.selected = b; this.updateSelection(); }
  updateSelection() {
    if (!this.selBox) return;
    const b = this.selected;
    if (b < 0 || !this.chip.blocks[b]) { this.selBox.visible = false; this.selLabel.visible = false; return; }
    const p = this.blockWorld(b), h = this.blockHeight(this.chip.blocks[b]);
    this.selBox.position.set(p.x, this.dieTop, p.z); this.selBox.scale.set(p.w + 0.04, h + 0.04, p.h + 0.04); this.selBox.visible = true;
    this.selLabel.element.textContent = this.chip.blocks[b].name;
    this.selLabel.position.set(p.x, this.dieTop + 0.5, p.z); this.selLabel.visible = this.showLabels;
  }

  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const hit = ray.intersectObject(this.blockMesh, false)[0];
    return hit ? hit.instanceId : -1;
  }
  planePoint(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.dieTop), p) ? { x: p.x + this.cx, y: p.z + this.cy } : null;
  }

  // per-frame colour update from the simulation
  update(dt, time) {
    const c = this.chip, sim = this.sim; if (!c || !this.blockMesh) return;
    const mode = this.mode;
    let maxP = 1e-6;
    if (mode === 'power') c.blocks.forEach((B, i) => { maxP = Math.max(maxP, sim.bP[i] / (B.w * B.h)); });
    for (let i = 0; i < c.blocks.length; i++) {
      const B = c.blocks[i], t = sim.bT[i];
      if (B.health <= 0) _c.setRGB(0.05, 0.04, 0.035);
      else if (mode === 'heat') heatColor(t, _c);
      else if (mode === 'power') heatColor(20 + 110 * Math.sqrt(sim.bP[i] / (B.w * B.h) / maxP), _c);
      else if (mode === 'damage') _c.setRGB(1 - B.health, B.health * 0.8, Math.max(0, 0.3 - B.wear * 0.3)).lerp(_c2.set(0xff00ff), Math.min(1, B.wear));
      else _c.set((TYPES[B.type] || TYPES.misc).color);
      if (B.short) _c.lerp(_c2.setRGB(0.7, 0.85, 1), 0.5 + 0.5 * Math.sin(time * 40 + i));
      if (sim.bErr[i] > 0 && Math.sin(time * 12) > 0) _c.lerp(_c2.set(0xff2bd6), 0.45);
      if (i === this.hover && mode !== 'heat') _c.offsetHSL(0, 0, 0.12);
      this.blockMesh.setColorAt(i, _c);
      // hot glow (incandescence starts ~90 °C, strong past 200)
      glowColor(t, _c).multiplyScalar(0.9 + 0.1 * Math.sin(time * 7 + i * 1.7));
      this.glow.setColorAt(i, _c);
      // particles
      const F = sim.flags[i];
      if (F) {
        const p = this.blockWorld(i), top = this.dieTop + this.blockHeight(B);
        if (B.short && sim.on && !sim.vrmBurnt) this.particles.emit('spark', p, top, dt * 90);
        if (t > 300 && B.health > 0) this.particles.emit('fire', p, top, dt * 70 * Math.min(2, (t - 300) / 150 + 0.5));
        if (t > 200 || (B.burnt && t > 90)) this.particles.emit('smoke', p, top, dt * 18 * Math.min(2.5, (t - 80) / 120));
      }
    }
    this.blockMesh.instanceColor.needsUpdate = true; this.glow.instanceColor.needsUpdate = true;
    // heat overlay
    const showHeat = mode === 'heat';
    this.heatPlane.visible = showHeat;
    if (showHeat) {
      const D = this.heatData, T = sim.T;
      for (let k = 0; k < T.length; k++) {
        heatColor(T[k], _c); const o = k * 4;
        D[o] = _c.r * 255; D[o + 1] = _c.g * 255; D[o + 2] = _c.b * 255; D[o + 3] = sim.onDie[k] ? 150 : Math.min(120, Math.max(0, (T[k] - 35) * 3));
      }
      this.heatTex.needsUpdate = true;
    }
    if (this.fly) {
      this.fly.t = Math.min(1, this.fly.t + dt * 2.2); const e = 1 - Math.pow(1 - this.fly.t, 3);
      this.controls.target.lerpVectors(this.fly.fromT, this.fly.toT, e); this.camera.position.lerpVectors(this.fly.fromP, this.fly.toP, e);
      if (this.fly.t >= 1) this.fly = null;
    }
    this.particles.update(dt);
  }
  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
const _c2 = new THREE.Color();

let cellTex = null;
function cellTexture() { // fine standard-cell rows so blocks read as silicon, not plastic
  if (cellTex) return cellTex;
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let y = 0; y < S; y += 8) {
    g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, y, S, 1);
    for (let x = 0; x < S;) { const w = 3 + rnd() * 14; g.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.07})`; g.fillRect(x, y + 1, w - 1, 7); x += w; }
  }
  g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 300; i++) g.fillRect(rnd() * S, rnd() * S, 1, 1);
  cellTex = new THREE.CanvasTexture(cv); cellTex.colorSpace = THREE.SRGBColorSpace; cellTex.anisotropy = 8; cellTex.wrapS = cellTex.wrapT = THREE.RepeatWrapping;
  return cellTex;
}
const texCache = {};
function metalTexture(L, total) {
  if (texCache[L]) return texCache[L];
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, S, S);
  if (L === 99) { // backside power: wide rails
    g.fillStyle = 'rgba(230,150,80,0.9)';
    for (let x = 6; x < S; x += 32) g.fillRect(x, 0, 14, S);
    g.fillStyle = 'rgba(255,220,160,0.9)';
    for (let x = 6; x < S; x += 32) for (let y = 10; y < S; y += 24) g.fillRect(x + 3, y, 8, 8);
  } else {
    const frac = L / Math.max(1, total - 1);
    const pitch = 4 + frac * 26, width = Math.max(1.2, pitch * 0.42);
    const copper = `rgba(${200 + frac * 40},${120 + frac * 40},${60 + frac * 20},0.95)`;
    g.fillStyle = copper;
    let seed = L * 9301 + 49297; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let p = 0; p < S; p += pitch) {
      let a = 0;
      while (a < S) {
        const len = 10 + rnd() * 90, gap = rnd() * 18;
        if (L % 2) g.fillRect(p, a, width, len); else g.fillRect(a, p, len, width);
        a += len + gap;
      }
    }
    g.fillStyle = 'rgba(255,235,200,0.9)';
    for (let i = 0; i < 60; i++) { const x = rnd() * S, y = rnd() * S; g.fillRect(x, y, width, width); }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(3, 3); t.anisotropy = 4;
  return (texCache[L] = t);
}

// pooled particles: sparks, fire, smoke
class FX {
  constructor(scene) { this.a = new Particles(scene, THREE.AdditiveBlending); this.s = new Particles(scene, THREE.NormalBlending); }
  emit(kind, p, top, n) { (kind === 'smoke' ? this.s : this.a).emit(kind, p, top, n); }
  update(dt) { this.a.update(dt); this.s.update(dt); }
  setScale(k) { this.a.k = this.s.k = k; }
}
class Particles {
  constructor(scene, blending) {
    const N = this.N = 1600;
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = new Float32Array(N); this.alpha = new Float32Array(N);
    this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.kind = new Uint8Array(N);
    this.next = 0; this.k = 1; this.acc = { spark: 0, fire: 0, smoke: 0 };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    const vs = `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
      void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(300.0/-mv.z); gl_Position=projectionMatrix*mv; }`;
    const fs = `varying vec3 vC; varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); if(r>0.5) discard; gl_FragColor=vec4(vC, vA*smoothstep(0.5,0.0,r)); }`;
    this.add = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending }));
    this.add.frustumCulled = false; scene.add(this.add);
  }
  emit(kind, p, top, count) {
    this.acc[kind] += count;
    while (this.acc[kind] >= 1) {
      this.acc[kind] -= 1;
      const i = this.next; this.next = (this.next + 1) % this.N;
      const o = i * 3;
      this.pos[o] = p.x + (Math.random() - 0.5) * p.w; this.pos[o + 1] = top + 0.05; this.pos[o + 2] = p.z + (Math.random() - 0.5) * p.h;
      const k = kind === 'spark' ? 0 : kind === 'fire' ? 1 : 2; this.kind[i] = k;
      if (k === 0) { const a = Math.random() * 6.28, s = 2 + Math.random() * 6; this.vel[o] = Math.cos(a) * s; this.vel[o + 1] = 3 + Math.random() * 6; this.vel[o + 2] = Math.sin(a) * s; this.max[i] = 0.3 + Math.random() * 0.5; }
      else if (k === 1) { this.vel[o] = (Math.random() - 0.5) * 0.6; this.vel[o + 1] = 1.5 + Math.random() * 1.5; this.vel[o + 2] = (Math.random() - 0.5) * 0.6; this.max[i] = 0.5 + Math.random() * 0.6; }
      else { this.vel[o] = (Math.random() - 0.5) * 0.5; this.vel[o + 1] = 0.8 + Math.random() * 0.8; this.vel[o + 2] = (Math.random() - 0.5) * 0.5; this.max[i] = 2.5 + Math.random() * 2; }
      this.life[i] = this.max[i];
    }
  }
  update(dt) {
    const N = this.N;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const o = i * 3, f = Math.max(0, this.life[i] / this.max[i]), k = this.kind[i];
      if (k === 0) this.vel[o + 1] -= 14 * dt;
      const K2 = this.k * dt; this.pos[o] += this.vel[o] * K2; this.pos[o + 1] += this.vel[o + 1] * K2; this.pos[o + 2] += this.vel[o + 2] * K2;
      if (k === 0 && this.pos[o + 1] < 0.6) { this.pos[o + 1] = 0.6; this.vel[o + 1] *= -0.35; }
      const K = this.k;
      if (k === 0) { this.col[o] = 1; this.col[o + 1] = 0.85; this.col[o + 2] = 0.55 + 0.45 * f; this.size[i] = 0.16 * K; this.alpha[i] = f; }
      else if (k === 1) { this.col[o] = 1; this.col[o + 1] = 0.2 + 0.65 * f * f; this.col[o + 2] = 0.04 + 0.25 * f * f * f; this.size[i] = (0.7 + (1 - f) * 1.3) * K; this.alpha[i] = Math.min(1, f * 1.6) * 0.75; }
      else { const g = 0.09 + 0.08 * f; this.col[o] = g; this.col[o + 1] = g; this.col[o + 2] = g * 1.05; this.size[i] = (1.0 + (1 - f) * 5) * K; this.alpha[i] = Math.min(1, (1 - f) * 6) * f * 0.7; }
    }
    const a = this.geo.attributes; a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
  }
}
