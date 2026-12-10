// "Inside" view: a close-up of the transistors in one block, with electrons flowing.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { TYPES } from './types.js';
import { heatColor, studioEnv, bgTexture } from './scene.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export function densityMTr(chip, block) {
  const nm = chip.nodeNm || 5;
  const d = nm >= 100 ? 0.012 * (180 / nm) ** 2 : nm >= 7 ? 90 : nm >= 5 ? 138 : nm >= 3 ? 197 : 240;
  const t = (TYPES[block.type] || TYPES.misc).cell;
  return d * (t === 'sram' ? 1.25 : t === 'phy' ? 0.35 : 1);
}

const _m = new THREE.Matrix4(), _c = new THREE.Color();

export class InsideView {
  constructor(container) {
    this.el = container;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75)); r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(r.domElement);
    this.labels = new CSS2DRenderer(); this.labels.domElement.className = 'labels'; container.appendChild(this.labels.domElement);
    this.scene = new THREE.Scene(); this.scene.background = bgTexture(); this.scene.environment = studioEnv(r); this.scene.environmentIntensity = 1.2;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, r.domElement); this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xe8eeff, 0x201810, 1.2));
    const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(20, 40, 25); this.scene.add(d);
    const d2 = new THREE.DirectionalLight(0x99bbff, 0.8); d2.position.set(-25, 10, -20); this.scene.add(d2);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.composer = new EffectComposer(r); this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), 0.45, 0.45, 0.92)); this.composer.addPass(new OutputPass());
    this.resize(); new ResizeObserver(() => this.resize()).observe(container);
  }
  resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.renderer.setSize(w, h); if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); } this.labels.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  show(chip, bi, sim) {
    this.chip = chip; this.bi = bi; this.sim = sim;
    this.root.traverse(o => { o.geometry && o.geometry.dispose(); });
    this.root.clear(); this.labels.domElement.innerHTML = '';
    const B = chip.blocks[bi], kind = chip.xtor || 'FinFET';
    const cols = 5, rows = 3, pitchX = 6, pitchZ = 7.5;
    this.tr = [];
    const mats = this.mats = {
      sub: new THREE.MeshPhysicalMaterial({ color: 0x2a2632, roughness: 0.35, metalness: 0.3, clearcoat: 0.5 }),
      oxide: new THREE.MeshStandardMaterial({ color: 0x9fb4c8, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.35 }),
      chan: new THREE.MeshStandardMaterial({ color: 0xc9a0d8, roughness: 0.35, metalness: 0.3, transparent: true, opacity: 0.7 }),
      gate: new THREE.MeshStandardMaterial({ color: 0x9fb3d1, roughness: 0.25, metalness: 0.7, emissive: 0x000000 }),
      sdN: new THREE.MeshStandardMaterial({ color: 0x4fae6a, roughness: 0.5, metalness: 0.2 }),
      sdP: new THREE.MeshStandardMaterial({ color: 0xc8604a, roughness: 0.5, metalness: 0.2 }),
      cu: new THREE.MeshStandardMaterial({ color: 0xe8935a, roughness: 0.28, metalness: 0.85 }),
      cuBack: new THREE.MeshStandardMaterial({ color: 0xe0a060, roughness: 0.25, metalness: 0.95 }),
    };
    const W = cols * pitchX + 4, D = rows * pitchZ + 4;
    const sub = new THREE.Mesh(new THREE.BoxGeometry(W, 3, D), mats.sub); sub.position.y = -1.5; this.root.add(sub);
    const n = cols * rows;
    const inst = (geo, mat, count) => { const m = new THREE.InstancedMesh(geo, mat, count); this.root.add(m); return m; };
    const sheets = kind === 'GAA' ? 3 : 1;
    const chanGeo = kind === 'GAA' ? new THREE.BoxGeometry(4.2, 0.28, 1.4) : kind === 'FinFET' ? new THREE.BoxGeometry(4.2, 1.8, 0.45) : new THREE.BoxGeometry(4.2, 0.12, 2.4);
    const chanMesh = inst(chanGeo, mats.chan, n * sheets * (kind === 'FinFET' ? 2 : 1));
    const gateGeo = kind === 'Planar' ? new THREE.BoxGeometry(0.9, 0.9, 2.8) : new THREE.BoxGeometry(0.75, kind === 'GAA' ? 2.6 : 2.4, 2.6);
    this.gateMesh = inst(gateGeo, mats.gate.clone(), n);
    const sdGeo = new THREE.BoxGeometry(1.2, kind === 'Planar' ? 0.4 : 2.0, kind === 'Planar' ? 2.4 : 2.0);
    const sdN = inst(sdGeo, mats.sdN, 2 * n), sdP = inst(sdGeo, mats.sdP, 2 * n);
    _m.makeTranslation(0, -50, 0); for (let i = 0; i < 2 * n; i++) { sdN.setMatrixAt(i, _m); sdP.setMatrixAt(i, _m); }
    const contact = inst(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 10), mats.cu, n * 3);
    let ci = 0, k = 0, si = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = -W / 2 + 2 + pitchX * (c + 0.5), z = -D / 2 + 2 + pitchZ * (r + 0.5);
      const isP = r % 2 === 1;
      this.tr.push({ x, z, isP, phase: Math.random() * 6.28 });
      for (let s = 0; s < sheets; s++) {
        if (kind === 'GAA') { _m.makeTranslation(x, 0.35 + s * 0.6, z); chanMesh.setMatrixAt(si++, _m); }
        else if (kind === 'FinFET') { _m.makeTranslation(x, 0.9, z - 0.55); chanMesh.setMatrixAt(si++, _m); _m.makeTranslation(x, 0.9, z + 0.55); chanMesh.setMatrixAt(si++, _m); }
        else { _m.makeTranslation(x, 0.06, z); chanMesh.setMatrixAt(si++, _m); }
      }
      _m.makeTranslation(x, kind === 'Planar' ? 0.6 : 1.1, z); this.gateMesh.setMatrixAt(k, _m);
      const sdy = kind === 'Planar' ? 0.05 : 1.0;
      _m.makeTranslation(x - 2.4, sdy, z); (isP ? sdP : sdN).setMatrixAt(2 * k, _m);
      _m.makeTranslation(x + 2.4, sdy, z); (isP ? sdP : sdN).setMatrixAt(2 * k + 1, _m);
      [x - 2.4, x, x + 2.4].forEach((cx, j) => { _m.makeTranslation(cx, (kind === 'Planar' ? 1.1 : 2.4) + (j === 1 ? 0.3 : 0), z + (j === 1 ? 1.0 : 0)); contact.setMatrixAt(ci++, _m); });
      k++;
    }
    // metal 0 and metal 1 lines
    const m0y = kind === 'Planar' ? 2.3 : 3.6;
    for (let r = 0; r < rows; r++) {
      const z = -D / 2 + 2 + pitchZ * (r + 0.5);
      [-0.0, 1.0].forEach(off => { const l = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 0.35, 0.45), mats.cu); l.position.set(0, m0y, z + off); this.root.add(l); });
    }
    for (let c = 0; c < cols; c++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, D - 2), mats.cu); l.position.set(-W / 2 + 2 + pitchX * (c + 0.5) + 2.4, m0y + 1.6, 0); this.root.add(l); }
    // backside power (PowerVia)
    if (chip.backside) {
      for (let r = 0; r < rows; r++) { const z = -D / 2 + 2 + pitchZ * (r + 0.5); const l = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 0.9, 1.4), mats.cuBack); l.position.set(0, -4, z); this.root.add(l); }
      this.tr.forEach(t => { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4, 8), mats.cuBack); v.position.set(t.x - 2.4, -2, t.z); this.root.add(v); });
      sub.material = mats.sub.clone(); sub.material.transparent = true; sub.material.opacity = 0.55;
    }
    // electrons
    const EN = n * 14;
    this.ePos = new Float32Array(EN * 3); this.eT = new Float32Array(EN); this.eOwner = new Int32Array(EN);
    for (let i = 0; i < EN; i++) { this.eOwner[i] = i % n; this.eT[i] = Math.random(); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(this.ePos, 3).setUsage(THREE.DynamicDrawUsage));
    this.eMat = new THREE.PointsMaterial({ color: 0x7fe8ff, size: 0.5, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false });
    this.electrons = new THREE.Points(eg, this.eMat); this.electrons.frustumCulled = false; this.root.add(this.electrons);
    // labels
    const t0 = this.tr[0], lab = (txt, x, y, z) => { const d = document.createElement('div'); d.className = 'part-label'; d.textContent = txt; const o = new CSS2DObject(d); o.position.set(x, y, z); this.root.add(o); };
    lab('Gate', t0.x, 3.0, t0.z - 1.4); lab('Source', t0.x - 2.4, -0.2, t0.z - 1.6); lab('Drain', t0.x + 2.4, -0.2, t0.z - 1.6);
    lab(kind === 'GAA' ? 'Nanosheet channels' : kind === 'FinFET' ? 'Fins (channel)' : 'Channel', t0.x, 0.2, t0.z + 2.0);
    lab('Metal 0 wires', -W / 2 + 4, m0y + 0.6, t0.z); lab('Contacts', t0.x - 2.4, 3.4, t0.z);
    if (chip.backside) lab('Backside power (PowerVia)', 0, -5.2, t0.z);
    this.kind = kind; this.W = W; this.D = D;
    this.camera.position.set(W * 0.7, W * 0.75, D * 1.45); this.controls.target.set(0, 0.5, 0); this.controls.update();
    const area = B.w * B.h, mtr = densityMTr(chip, B) * area;
    return { kind, area, mtr };
  }

  update(dt, time) {
    if (!this.tr) return;
    const sim = this.sim, B = this.chip.blocks[this.bi], powered = sim.on && !sim.vrmBurnt && !sim.cracked;
    const dead = B.health <= 0, short = B.short && powered;
    const V = powered ? sim.V : 0, vt = sim.vth();
    const speed = Math.max(0, V - vt) * 2.2 * (sim.clock / 100) * sim.throttle;
    const T = sim.bT[this.bi];
    // gates switching
    const gm = this.gateMesh.material;
    if (dead) { gm.color.setHex(0x1a1512); gm.emissive.setHex(0); Object.values(this.mats).forEach(m => m.color && m.color.lerp(_c.setHex(0x120e0c), 0.04)); }
    else { heatColor(T, _c); gm.emissive.copy(_c).multiplyScalar(Math.max(0, (T - 80) / 250)); }
    if (short) gm.emissive.setRGB(0.6 + 0.4 * Math.sin(time * 50), 0.8, 1);
    const on = this.tr.map(t => powered && !dead && Math.sin(time * (1.2 + speed * 2) + t.phase) > (t.isP ? 0.2 : -0.2));
    // electrons: flow source->drain only where the gate is on
    const P = this.ePos;
    for (let i = 0; i < this.eT.length; i++) {
      const t = this.tr[this.eOwner[i]], o = i * 3;
      if (!on[this.eOwner[i]] && !short) { P[o + 1] = -100; continue; }
      this.eT[i] += dt * (short ? 3 : speed * 0.9 + 0.05) * (0.7 + (i % 5) * 0.12);
      if (this.eT[i] > 1) this.eT[i] -= 1;
      const u = this.eT[i], lane = (i % 3);
      P[o] = t.x - 2.4 + 4.8 * u + (short ? (Math.random() - 0.5) * 0.8 : 0);
      P[o + 1] = (this.kind === 'GAA' ? 0.35 + lane * 0.6 : this.kind === 'FinFET' ? 0.4 + lane * 0.5 : 0.12) + (short ? Math.random() * 2 : 0);
      P[o + 2] = t.z + (this.kind === 'FinFET' ? (lane % 2 ? 0.55 : -0.55) : (lane - 1) * 0.4);
    }
    this.electrons.geometry.attributes.position.needsUpdate = true;
    this.eMat.color.setHex(short ? 0xffffff : T > 150 ? 0xffb070 : 0x7fe8ff);
  }
  render() { this.controls.update(); this.composer.render(); this.labels.render(this.scene, this.camera); }
}
