// Electrical + thermal model. Runs on a coarse heat grid so it stays fast.
import { TYPES, COOLING, WORKLOADS } from './types.js';

const KB = 8.617e-5, EA = 0.9, TREF = 358, MTTF = 10 * 3.156e7; // electromigration (Black's equation)
export const TIME_SCALES = [
  { label: 'Real time', s: 1 }, { label: '1 hour / sec', s: 3600 }, { label: '1 day / sec', s: 86400 },
  { label: '1 month / sec', s: 2.63e6 }, { label: '1 year / sec', s: 3.156e7 },
];

export class Sim {
  constructor() {
    this.V = 1; this.clock = 100; this.coolerKey = 'laptop'; this.workload = 'idle'; this.extraLoad = null;
    this.protect = true; this.timeScale = 1; this.on = true; this.events = []; this.t = 0;
  }
  log(msg, kind = 'info', block = -1) { this.events.push({ t: this.t, msg, kind, block }); if (this.events.length > 200) this.events.shift(); this.onEvent && this.onEvent({ msg, kind, block }); }

  load(chip, keepSettings = false) {
    this.chip = chip;
    if (!keepSettings) { this.V = chip.vNom; this.clock = 100; this.coolerKey = chip.cooler || 'laptop'; this.on = true; this.vrmBurnt = false; this.cracked = false; }
    this.rebuild(true);
  }

  // Rebuild grid + calibration. Call after blocks move or are added.
  rebuild(calibrate = false) {
    const c = this.chip, d = c.dies;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const di of d) { x0 = Math.min(x0, di.x); y0 = Math.min(y0, di.y); x1 = Math.max(x1, di.x + di.w); y1 = Math.max(y1, di.y + di.h); }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.08;
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const N = 56, s = Math.max(x1 - x0, y1 - y0) / N;
    const nx = Math.ceil((x1 - x0) / s), ny = Math.ceil((y1 - y0) / s);
    Object.assign(this, { gx0: x0, gy0: y0, gs: s, nx, ny });
    const n = nx * ny;
    const old = this.T && this.T.length === n ? this.T : null;
    this.T = old || new Float32Array(n).fill(COOLING[this.coolerKey].amb);
    this.Pc = new Float32Array(n); this.cellBlock = new Int32Array(n).fill(-1); this.onDie = new Uint8Array(n);
    this.blockCells = c.blocks.map(() => []);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const px = x0 + (i + 0.5) * s, py = y0 + (j + 0.5) * s, k = j * nx + i;
      for (let q = 0; q < d.length; q++) {
        const di = d[q];
        if (px >= di.x && px < di.x + di.w && py >= di.y && py < di.y + di.h) {
          this.onDie[k] = 1;
          for (let b = c.blocks.length - 1; b >= 0; b--) {
            const B = c.blocks[b]; if (B.die !== q) continue;
            const bx = di.x + B.x, by = di.y + B.y;
            if (px >= bx && px < bx + B.w && py >= by && py < by + B.h) { this.cellBlock[k] = b; break; }
          }
        }
      }
    }
    this.cellBlock.forEach((b, k) => { if (b >= 0) this.blockCells[b].push(k); });
    // blocks smaller than a cell still need a home: nearest cell
    c.blocks.forEach((B, b) => {
      if (!this.blockCells[b].length) {
        const di = d[B.die] || d[0];
        const i = Math.min(nx - 1, Math.max(0, Math.floor((di.x + B.x + B.w / 2 - x0) / s)));
        const j = Math.min(ny - 1, Math.max(0, Math.floor((di.y + B.y + B.h / 2 - y0) / s)));
        this.blockCells[b].push(j * nx + i);
      }
    });
    this.nDie = Math.max(1, this.onDie.reduce((a, v) => a + v, 0));
    this.bT = new Float32Array(c.blocks.length).fill(COOLING[this.coolerKey].amb);
    this.bP = new Float32Array(c.blocks.length);
    this.bErr = new Float32Array(c.blocks.length);
    this.flags = c.blocks.map(() => ({ smoke: false, fire: false, warned: 0 }));
    if (calibrate || !c.pScale) {
      // scale so full stress at nominal V/f lands on the chip's TDP
      let raw = 0;
      for (const B of c.blocks) { const t = TYPES[B.type] || TYPES.misc; raw += t.dyn * B.w * B.h * (1 + t.leak); }
      c.pScale = raw > 0 ? c.tdp / raw : 1;
    }
    this.throttle = 1;
  }

  get cooler() { return COOLING[this.coolerKey]; }
  loads() { return this.extraLoad || WORKLOADS[this.workload]; }

  vth() { return this.chip.xtor === 'Planar' ? 0.42 : 0.3; }
  fmaxRatio(V, T) {
    const vt = this.vth(), a = 1.3, Vn = this.chip.vNom;
    if (V <= vt + 0.02) return 0;
    const r = (Math.pow(V - vt, a) / V) / (Math.pow(Vn - vt, a) / Vn);
    return r * (1 - 0.0012 * (T - 70)) * 1.06;
  }

  step(realDt) {
    const c = this.chip; if (!c) return;
    realDt = Math.min(realDt, 0.05);
    this.t += realDt;
    const cool = this.cooler, amb = cool.amb, n = this.T.length;
    const powered = this.on && !this.vrmBurnt && !this.cracked;
    const V = powered ? this.V : 0, Vn = c.vNom;
    const L = this.loads();
    const fR = (this.clock / 100) * this.throttle;
    const vr = V / Vn;
    let total = 0;
    const gCell = cool.g / this.nDie;
    const Ccell = cool.g * 5 / this.nDie;   // heat capacity per cell (J/K)
    const kLat = Ccell * 22;                                  // lateral spreading
    this.Pc.fill(0);
    const iLimit = c.vrmA || (c.tdp * 1.7 / Vn);
    let nShort = 0, normalP = 0;
    for (let b = 0; b < c.blocks.length; b++) {
      const B = c.blocks[b], ty = TYPES[B.type] || TYPES.misc, area = B.w * B.h;
      let P = 0;
      if (powered && B.short) nShort++;
      else if (powered && B.health > 0) {
        const act = ty.load === 'always' ? 1 : Math.max(0.03, L[ty.load] ?? 0.05);
        const pd = ty.dyn * area * c.pScale;
        P = pd * act * vr * vr * fR + pd * ty.leak * vr * Math.exp(4 * (V - Vn)) * Math.exp((Math.min(this.bT[b], 220) - 60) / 55);
      }
      this.bP[b] = P; normalP += P;
    }
    // a dead short pulls as much current as the supply can give, shared between shorts
    if (nShort) {
      const supplyMax = iLimit * (this.protect ? 1.05 : 1.6);
      const spare = Math.max(iLimit * 0.15, supplyMax - normalP / Math.max(V, 0.01));
      const each = Math.min(V / 0.006, spare / nShort) * V;
      for (let b = 0; b < c.blocks.length; b++) if (c.blocks[b].short) this.bP[b] = each;
    }
    for (let b = 0; b < c.blocks.length; b++) {
      const P = this.bP[b]; total += P;
      const cells = this.blockCells[b], per = P / cells.length;
      for (const k of cells) this.Pc[k] += per;
    }
    this.totalP = total; this.totalI = V > 0 ? total / V : 0; this.iLimit = iLimit;

    // power delivery
    if (powered && this.totalI > iLimit) {
      if (this.protect) { this.on = false; this.log(`Power supply tripped: ${this.totalI.toFixed(0)} A drawn, limit ${iLimit.toFixed(0)} A. Over-current protection cut the power.`, 'warn'); }
      else {
        this.vrmStress = (this.vrmStress || 0) + realDt * (this.totalI / iLimit - 1);
        if (this.vrmStress > 8 && !this.vrmBurnt) { this.vrmBurnt = true; this.log('The voltage regulators on the motherboard burned out. The chip has no power now.', 'fire'); }
      }
    } else this.vrmStress = Math.max(0, (this.vrmStress || 0) - realDt * 0.2);

    // heat: explicit diffusion with substeps for stability
    const T = this.T, nx = this.nx, ny = this.ny;
    const sub = Math.max(1, Math.ceil(realDt / (Ccell / (4 * kLat + gCell) * 0.45)));
    const dt = realDt / sub;
    if (!this.T2 || this.T2.length !== n) this.T2 = new Float32Array(n);
    const T2 = this.T2;
    for (let s = 0; s < sub; s++) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, t = T[k];
        const g = this.onDie[k] ? gCell : gCell * 0.15;
        let lat = 0;
        if (i > 0) lat += T[k - 1] - t; if (i < nx - 1) lat += T[k + 1] - t;
        if (j > 0) lat += T[k - nx] - t; if (j < ny - 1) lat += T[k + nx] - t;
        T2[k] = t + dt / Ccell * (this.Pc[k] - g * (t - amb) + kLat * lat);
      }
      T.set(T2);
    }
    let tmax = -999;
    for (let k = 0; k < n; k++) if (this.onDie[k] && T[k] > tmax) tmax = T[k];
    this.Tmax = tmax;

    // block temps, timing, damage
    let errs = 0;
    const vbd = c.vNom * 1.45 + 0.15;
    for (let b = 0; b < c.blocks.length; b++) {
      const B = c.blocks[b], cells = this.blockCells[b], F = this.flags[b];
      let s2 = 0; for (const k of cells) s2 += T[k];
      const bt = s2 / cells.length; this.bT[b] = bt;
      // timing
      this.bErr[b] = 0;
      if (powered && B.health > 0 && !B.short) {
        const need = fR, have = this.fmaxRatio(V, bt);
        if (have < need) { this.bErr[b] = Math.min(1, (need - have) / need * 4 + 0.05); errs = Math.max(errs, this.bErr[b]); }
      }
      if (B.health <= 0) continue;
      // oxide breakdown
      if (powered && V > vbd && !B.short) {
        const p = 0.12 * Math.exp((V - vbd) / 0.05) * Math.sqrt(B.w * B.h) / 3 * realDt;
        if (Math.random() < p) { B.short = true; this.log(`Gate oxide broke down in ${B.name} at ${V.toFixed(2)} V. Short circuit!`, 'fire', b); }
      }
      // heat damage
      if (bt > 200) {
        B.health -= realDt * (bt - 200) / 160;
        if (!F.smoke && bt > 220) { F.smoke = true; this.log(`${B.name} is smoking (${bt.toFixed(0)} °C).`, 'warn', b); }
        if (!F.fire && bt > 300) { F.fire = true; this.log(`${B.name} caught fire (${bt.toFixed(0)} °C).`, 'fire', b); }
        if (B.health <= 0) { B.health = 0; B.burnt = true; if (B.short) B.short = false; this.log(`${B.name} burned out. It is dead now.`, 'fire', b); }
      } else if (bt < 160) { F.smoke = false; F.fire = false; }
      // electromigration wear
      if (powered && this.timeScale > 1 && !B.short) {
        const ty = TYPES[B.type] || TYPES.misc;
        const act = ty.load === 'always' ? 1 : Math.max(0.03, L[ty.load] ?? 0.05);
        const j = vr * fR * Math.max(0.15, act);
        const accel = j * j * Math.exp(EA / KB * (1 / TREF - 1 / (bt + 273.15)));
        B.wear += realDt * this.timeScale * accel / MTTF;
        if (B.wear >= 1) { B.health = 0; B.wornOut = true; this.log(`Electromigration broke a wire inside ${B.name}. It stopped working.`, 'warn', b); }
      }
    }
    this.errorRate = errs;
    if (tmax > 900 && !this.cracked) { this.cracked = true; c.blocks.forEach(B => { B.health = 0; B.burnt = true; B.short = false; }); this.log('The die cracked from thermal shock. The whole chip is destroyed.', 'fire'); }

    // protection: throttle + shutdown
    if (this.protect && powered) {
      if (tmax > c.tjMax) this.throttle = Math.max(0.25, this.throttle - realDt * 2.5);
      else if (tmax < c.tjMax - 4) this.throttle = Math.min(1, this.throttle + realDt * 0.25);
      if (tmax > c.tjMax + 25) { this.on = false; this.log(`Emergency thermal shutdown at ${tmax.toFixed(0)} °C.`, 'warn'); }
    } else if (!this.protect) this.throttle = 1;
  }

  // lifetime estimate for the busiest core at current settings (years)
  lifeYears() {
    const c = this.chip; let worst = Infinity;
    const L = this.loads(), fR = (this.clock / 100) * this.throttle, vr = this.V / c.vNom;
    c.blocks.forEach((B, b) => {
      if (B.health <= 0 || B.ghz == null) return;
      const ty = TYPES[B.type] || TYPES.misc, act = Math.max(0.15, L[ty.load] ?? 0.05);
      const j = vr * fR * act, accel = j * j * Math.exp(EA / KB * (1 / TREF - 1 / (this.bT[b] + 273.15)));
      worst = Math.min(worst, (1 - B.wear) * 10 / Math.max(accel, 1e-9));
    });
    return worst;
  }

  shortBlock(b) { const B = this.chip.blocks[b]; if (B && B.health > 0) { B.short = true; this.log(`You shorted ${B.name} to ground.`, 'fire', b); } }
  repairAll() {
    this.chip.blocks.forEach(B => { B.health = 1; B.wear = 0; B.short = false; B.burnt = false; B.wornOut = false; });
    this.vrmBurnt = false; this.cracked = false; this.vrmStress = 0; this.T.fill(this.cooler.amb); this.on = true;
    this.flags = this.chip.blocks.map(() => ({ smoke: false, fire: false, warned: 0 }));
    this.log('Fresh chip: all damage repaired.', 'ok');
  }
}
