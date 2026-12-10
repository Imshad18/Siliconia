// Logic Lab: build circuits from real transistors and gates, then watch them run.
// Switch-level simulation: transistors conduct or not, nets get 0 / 1 / floating / short.

export const PARTS = {
  vdd:  { label: 'Power (VDD)', pins: { o: [0, 0] } },
  gnd:  { label: 'Ground', pins: { o: [0, 0] } },
  sw:   { label: 'Switch', pins: { o: [1, 0] } },
  clk:  { label: 'Clock', pins: { o: [1, 0] } },
  led:  { label: 'LED', pins: { i: [-1, 0] } },
  nmos: { label: 'NMOS transistor', pins: { g: [-1, 0], d: [0, -1], s: [0, 1] } },
  pmos: { label: 'PMOS transistor', pins: { g: [-1, 0], s: [0, -1], d: [0, 1] } },
  not:  { label: 'NOT gate', pins: { a: [-1, 0], o: [1, 0] } },
  and:  { label: 'AND gate', pins: { a: [-1, 0], b: [-1, 1], o: [1, 0] } },
  or:   { label: 'OR gate', pins: { a: [-1, 0], b: [-1, 1], o: [1, 0] } },
  nand: { label: 'NAND gate', pins: { a: [-1, 0], b: [-1, 1], o: [1, 0] } },
  nor:  { label: 'NOR gate', pins: { a: [-1, 0], b: [-1, 1], o: [1, 0] } },
  xor:  { label: 'XOR gate', pins: { a: [-1, 0], b: [-1, 1], o: [1, 0] } },
  dff:  { label: 'D flip-flop', pins: { d: [-1, 0], c: [-1, 1], q: [1, 0] } },
};
const GATE_FN = { not: (a) => 1 - a, and: (a, b) => a & b, or: (a, b) => a | b, nand: (a, b) => 1 - (a & b), nor: (a, b) => 1 - (a | b), xor: (a, b) => a ^ b };

let uid = 1;
const P = (kind, x, y, label, extra = {}) => ({ id: uid++, kind, x, y, label: label || PARTS[kind].label, ...extra });
const Wr = (x1, y1, x2, y2) => ({ a: [x1, y1], b: [x2, y2] });

// ---- presets -------------------------------------------------------------
function inverter() {
  return { name: 'CMOS inverter (NOT)', note: 'Two transistors make a NOT gate. Flip the switch: the PMOS pulls the output up, the NMOS pulls it down.',
    parts: [P('vdd', 6, 2), P('pmos', 6, 4, 'PMOS pull-up'), P('nmos', 6, 8, 'NMOS pull-down'), P('gnd', 6, 10), P('sw', 1, 6, 'Input A'), P('led', 10, 6, 'Output')],
    wires: [Wr(6, 2, 6, 3), Wr(6, 5, 6, 7), Wr(6, 9, 6, 10), Wr(2, 6, 4, 6), Wr(4, 4, 4, 8), Wr(4, 4, 5, 4), Wr(4, 8, 5, 8), Wr(6, 6, 9, 6)] };
}
function nand() {
  return { name: 'CMOS NAND (4 transistors)', note: 'Two PMOS in parallel on top, two NMOS in series below. The output only goes low when both inputs are on.',
    parts: [P('vdd', 6, 1), P('vdd', 10, 1), P('pmos', 6, 3, 'PMOS A'), P('pmos', 10, 3, 'PMOS B'), P('nmos', 8, 8, 'NMOS A'), P('nmos', 8, 11, 'NMOS B'), P('gnd', 8, 13), P('sw', 1, 5, 'Input A'), P('sw', 1, 9, 'Input B'), P('led', 14, 6, 'Output')],
    wires: [Wr(6, 1, 6, 2), Wr(10, 1, 10, 2), Wr(6, 4, 6, 6), Wr(10, 4, 10, 6), Wr(6, 6, 13, 6), Wr(8, 6, 8, 7), Wr(8, 9, 8, 10), Wr(8, 12, 8, 13),
      Wr(2, 5, 4, 5), Wr(4, 3, 4, 8), Wr(4, 3, 5, 3), Wr(4, 8, 7, 8), Wr(2, 9, 3, 9), Wr(3, 9, 3, 11), Wr(3, 11, 7, 11), Wr(3, 9, 3, 0), Wr(3, 0, 9, 0), Wr(9, 0, 9, 3)] };
}
function shortDemo() {
  return { name: 'Short circuit (danger)', note: 'Turn Switch 1 OFF and Switch 2 ON. Both transistors conduct, power runs straight into ground, and they burn out.',
    parts: [P('vdd', 6, 1), P('pmos', 6, 3, 'Top transistor (PMOS)'), P('nmos', 6, 7, 'Bottom transistor (NMOS)'), P('gnd', 6, 9), P('sw', 1, 3, 'Switch 1', { v: 1 }), P('sw', 1, 7, 'Switch 2')],
    wires: [Wr(6, 1, 6, 2), Wr(6, 4, 6, 6), Wr(6, 8, 6, 9), Wr(2, 3, 5, 3), Wr(2, 7, 5, 7)] };
}
// The adder is easier to lay out by hand with exact pin coordinates:
function adder() {
  // pins: XOR1 at (8,2): a(7,2) b(7,3) o(9,2); AND1 at (8,6): a(7,6) b(7,7) o(9,6)
  // XOR2 at (13,3): a(12,3) b(12,4) o(14,3); AND2 at (13,8): a(12,8) b(12,9) o(14,8); OR at (17,7): a(16,7) b(16,8) o(18,7)
  const parts = [P('sw', 1, 2, 'A'), P('sw', 1, 4, 'B'), P('sw', 1, 10, 'Carry in'),
    P('xor', 8, 2, 'XOR 1'), P('and', 8, 6, 'AND 1'), P('xor', 13, 3, 'XOR 2'), P('and', 13, 8, 'AND 2'), P('or', 17, 7, 'OR'),
    P('led', 20, 3, 'Sum'), P('led', 20, 7, 'Carry out')];
  const wires = [
    Wr(2, 2, 7, 2), Wr(5, 2, 5, 6), Wr(5, 6, 7, 6),                 // A -> XOR1.a, AND1.a
    Wr(2, 4, 4, 4), Wr(4, 4, 4, 3), Wr(4, 3, 7, 3), Wr(4, 4, 4, 7), Wr(4, 7, 7, 7), // B -> XOR1.b, AND1.b
    Wr(9, 2, 10, 2), Wr(10, 2, 10, 3), Wr(10, 3, 12, 3), Wr(10, 3, 10, 8), Wr(10, 8, 12, 8), // XOR1.o -> XOR2.a, AND2.a
    Wr(2, 10, 11, 10), Wr(11, 10, 11, 4), Wr(11, 4, 12, 4), Wr(11, 9, 12, 9),          // Cin -> XOR2.b, AND2.b
    Wr(14, 3, 19, 3),                                                 // Sum
    Wr(9, 6, 15, 6), Wr(15, 6, 15, 7), Wr(15, 7, 16, 7), Wr(14, 8, 16, 8), // carries -> OR
    Wr(18, 7, 19, 7),
  ];
  return { name: 'Full adder (1-bit)', note: 'Adds A + B + Carry in. Every ALU is built from chains of these.', parts, wires };
}
function latch() {
  // NOR at (8,2): a(7,2) b(7,3) o(9,2); NOR at (8,7): a(7,7) b(7,8) o(9,7)
  return { name: 'SR latch (1 bit of memory)', note: 'Two NOR gates feeding each other remember one bit. Tap Set, then Reset.',
    parts: [P('sw', 1, 2, 'Reset'), P('sw', 1, 8, 'Set'), P('nor', 8, 2, 'NOR 1'), P('nor', 8, 7, 'NOR 2'), P('led', 13, 2, 'Q (stored bit)')],
    wires: [Wr(2, 2, 7, 2), Wr(2, 8, 7, 8), Wr(9, 2, 12, 2), Wr(10, 2, 10, 5), Wr(10, 5, 6, 5), Wr(6, 5, 6, 7), Wr(6, 7, 7, 7), Wr(9, 7, 11, 7), Wr(11, 7, 11, 4), Wr(11, 4, 5, 4), Wr(5, 4, 5, 3), Wr(5, 3, 7, 3)] };
}
function counter() {
  // 4-bit ripple counter. DFF_i at (x,3): d(x-1,3) c(x-1,4) q(x+1,3). NOT_i at (x,7): a(x-1,7) o(x+1,7). NOT output = next clock.
  const parts = [P('clk', 0, 4, 'Clock')], wires = [Wr(1, 4, 4, 4)];
  for (let i = 0; i < 4; i++) {
    const x = 5 + i * 6;
    parts.push(P('dff', x, 3, `Flip-flop ${i}`), P('not', x, 7, `NOT ${i}`), P('led', x + 2, 1, `Bit ${i}`));
    wires.push(Wr(x + 1, 3, x + 1, 1),                                              // q -> LED
      Wr(x + 1, 3, x + 2, 3), Wr(x + 2, 3, x + 2, 6), Wr(x + 2, 6, x - 1, 6), Wr(x - 1, 6, x - 1, 7), // q -> NOT
      Wr(x + 1, 7, x + 1, 10), Wr(x + 1, 9, x - 3, 9), Wr(x - 3, 9, x - 3, 3), Wr(x - 3, 3, x - 1, 3)); // not q -> d
    if (i < 3) wires.push(Wr(x + 1, 10, x + 4, 10), Wr(x + 4, 10, x + 4, 4), Wr(x + 4, 4, x + 5, 4)); // not q -> next clock
  }
  return { name: '4-bit counter', note: 'Four flip-flops count clock pulses in binary on the LEDs.', parts, wires };
}
export const LAB_PRESETS = [inverter, nand, shortDemo, adder, latch, counter, () => ({ name: 'Empty board', note: 'Pick a part below and tap the board to place it. Use the wire tool to connect pins.', parts: [], wires: [] })];

// ---- simulator -------------------------------------------------------------
class UF { constructor() { this.p = new Map(); } f(x) { let p = this.p.get(x); if (p === undefined) { this.p.set(x, x); return x; } if (p === x) return x; const r = this.f(p); this.p.set(x, r); return r; } u(a, b) { a = this.f(a); b = this.f(b); if (a !== b) this.p.set(a, b); } clone() { const u = new UF(); u.p = new Map(this.p); return u; } }
const key = (x, y) => x * 4096 + y + 2048 * 4096 + 2048;

export class Lab {
  constructor(canvas, ui) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.ui = ui;
    this.cam = { x: 0, y: 0, s: 34 }; this.tool = 'select'; this.place = 'nmos'; this.sel = null; this.t = 0; this.clkT = 0; this.clkPeriod = 0.8;
    this.smoke = [];
    this.load(0); this.bind();
  }
  load(i) {
    const p = LAB_PRESETS[i](); this.name = p.name; this.note = p.note;
    this.parts = p.parts.map(q => ({ ...q, v: q.v || 0, heat: 0, burnt: false, q: 0, lastC: 0 }));
    this.wires = p.wires.flatMap(w => this.orth(w));
    this.sel = null; this.gateOut = null; this.fitView(); this.solve(); this.ui && this.ui();
  }
  orth(w) { // split diagonals into two straight segments
    if (w.a[0] === w.b[0] || w.a[1] === w.b[1]) return [w];
    return [{ a: w.a, b: [w.b[0], w.a[1]] }, { a: [w.b[0], w.a[1]], b: w.b }];
  }
  fitView() {
    const r = this.cv.getBoundingClientRect();
    let x0 = 0, y0 = 0, x1 = 12, y1 = 10;
    this.parts.forEach(p => { x0 = Math.min(x0, p.x - 2); y0 = Math.min(y0, p.y - 2); x1 = Math.max(x1, p.x + 3); y1 = Math.max(y1, p.y + 3); });
    const s = Math.min((r.width || 600) / (x1 - x0), (r.height || 400) / (y1 - y0)) * 0.9;
    this.cam.s = Math.max(14, Math.min(60, s)); this.cam.x = (x0 + x1) / 2; this.cam.y = (y0 + y1) / 2;
  }
  pinPos(p, name) { const o = PARTS[p.kind].pins[name]; return [p.x + o[0], p.y + o[1]]; }

  solve() {
    const base = new UF();
    const onW = (w, x, y) => (w.a[0] === w.b[0] ? x === w.a[0] && y >= Math.min(w.a[1], w.b[1]) && y <= Math.max(w.a[1], w.b[1])
      : y === w.a[1] && x >= Math.min(w.a[0], w.b[0]) && x <= Math.max(w.a[0], w.b[0]));
    const contacts = [];
    for (const w of this.wires) { base.u(key(w.a[0], w.a[1]), key(w.b[0], w.b[1])); contacts.push(w.a, w.b); }
    for (const p of this.parts) for (const n of Object.keys(PARTS[p.kind].pins)) contacts.push(this.pinPos(p, n));
    // a wire end or a pin touching another wire joins it; plain crossings do not
    for (const c of contacts) for (const w of this.wires) if (onW(w, c[0], c[1])) base.u(key(c[0], c[1]), key(w.a[0], w.a[1]));
    const pinKey = (p, n) => { const q = this.pinPos(p, n); return key(q[0], q[1]); };
    let gateOut = new Map(this.gateOut || []), val = new Map(), uf = base;
    const parts = this.parts;
    for (let it = 0; it < 40; it++) {
      uf = base.clone();
      for (const p of parts) {
        if (p.burnt) continue;
        if (p.kind === 'nmos' || p.kind === 'pmos') {
          const g = val.get(base.f(pinKey(p, 'g')));
          const on = p.kind === 'nmos' ? g === 1 : g === 0;
          p.on = on;
          if (on) uf.u(pinKey(p, 's'), pinKey(p, 'd'));
        }
      }
      const drive = new Map(); // net -> {h,l, src:[parts]}
      const add = (k, v, p) => { const r = uf.f(k); let d = drive.get(r); if (!d) drive.set(r, d = { h: 0, l: 0, src: [] }); if (v === 1) d.h++; else d.l++; d.src.push(p); };
      for (const p of parts) {
        if (p.burnt) continue;
        if (p.kind === 'vdd') add(pinKey(p, 'o'), 1, p);
        else if (p.kind === 'gnd') add(pinKey(p, 'o'), 0, p);
        else if (p.kind === 'sw' || p.kind === 'clk') add(pinKey(p, 'o'), p.v, p);
        else if (p.kind === 'dff') add(pinKey(p, 'q'), p.q, p);
        else if (GATE_FN[p.kind] && gateOut.has(p.id)) add(pinKey(p, 'o'), gateOut.get(p.id), p);
      }
      const nv = new Map();
      // map every base net to merged value
      const getv = k => { const r = uf.f(k), d = drive.get(r); if (!d) return null; return d.h && d.l ? 'X' : d.h ? 1 : 0; };
      for (const p of parts) for (const n of Object.keys(PARTS[p.kind].pins)) { const k = pinKey(p, n); nv.set(base.f(k), getv(k)); }
      const ng = new Map();
      for (const p of parts) {
        const f = GATE_FN[p.kind]; if (!f || p.burnt) continue;
        const a = nv.get(base.f(pinKey(p, 'a'))), b = p.kind === 'not' ? 0 : nv.get(base.f(pinKey(p, 'b')));
        ng.set(p.id, (a === 0 || a === 1) && (b === 0 || b === 1) ? f(a, b) : (p.kind === 'and' || p.kind === 'nand') && (a === 0 || b === 0) ? f(0, 0) : 0);
      }
      let same = ng.size === gateOut.size; for (const [k, v] of ng) if (gateOut.get(k) !== v) { same = false; break; }
      for (const [k, v] of nv) if (val.get(k) !== v) { same = false; }
      gateOut = ng; val = nv; this.drive = drive; this.uf = uf;
      if (same && it > 1) break;
    }
    this.val = val; this.base = base; this.gateOut = gateOut;
    // shorts: nets driven both high and low
    this.shortNets = new Set();
    for (const [r, d] of this.drive) if (d.h && d.l) { this.shortNets.add(r); }
    for (const p of parts) {
      p.shorting = false;
      if (p.burnt) continue;
      if (p.kind === 'nmos' || p.kind === 'pmos') { if (p.on && this.shortNets.has(this.uf.f(pinKey(p, 's')))) p.shorting = true; }
      if (GATE_FN[p.kind] && this.shortNets.has(this.uf.f(pinKey(p, 'o')))) p.shorting = true;
      if (p.kind === 'led') p.lit = val.get(base.f(pinKey(p, 'i'))) === 1;
    }
  }
  netVal(x, y) { if (!this.base) return null; return this.val.get(this.base.f(key(x, y))); }

  step(dt) {
    this.t += dt;
    let changed = false;
    this.clkT += dt;
    if (this.clkT > this.clkPeriod / 2) { this.clkT = 0; this.parts.forEach(p => { if (p.kind === 'clk' && !p.burnt) { p.v ^= 1; changed = true; } }); }
    if (changed) this.solve();
    // flip-flops: rising edge
    let ff = false;
    for (const p of this.parts) if (p.kind === 'dff' && !p.burnt) {
      const c = this.val.get(this.base.f(this.keyOf(p, 'c'))) === 1 ? 1 : 0;
      if (c && !p.lastC) { const d = this.val.get(this.base.f(this.keyOf(p, 'd'))); const nq = d === 1 ? 1 : 0; if (nq !== p.q) { p.q = nq; ff = true; } }
      p.lastC = c;
    }
    if (ff) this.solve();
    // heating + burning from shorts
    let burnt = false;
    for (const p of this.parts) {
      if (p.shorting) { p.heat += dt * 0.9; if (Math.random() < dt * 30) this.smoke.push({ x: p.x + (Math.random() - 0.5), y: p.y, vx: (Math.random() - 0.5) * 3, vy: -2 - Math.random() * 3, life: 0.4, spark: true }); }
      else p.heat = Math.max(0, p.heat - dt * 0.3);
      if (p.heat > 0.6 && Math.random() < dt * 6) this.smoke.push({ x: p.x + (Math.random() - 0.5) * 0.6, y: p.y, vx: (Math.random() - 0.5) * 0.4, vy: -0.8 - Math.random(), life: 2 + Math.random() });
      if (!p.burnt && p.heat > 1.6) { p.burnt = true; burnt = true; this.ui && this.ui(`${p.label} burned out from the short circuit.`); }
      if (p.burnt && Math.random() < dt * 1.5) this.smoke.push({ x: p.x, y: p.y, vx: 0, vy: -0.6, life: 2.5 });
    }
    if (burnt) this.solve();
    this.smoke = this.smoke.filter(s => (s.life -= dt) > 0);
    this.smoke.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; if (s.spark) s.vy += 9 * dt; });
  }
  keyOf(p, n) { const q = this.pinPos(p, n); return key(q[0], q[1]); }

  // ---- drawing -----------------------------------------------------------
  w2s(x, y) { const r = this.cv; return [(x - this.cam.x) * this.cam.s + r.width / this.dpr / 2, (y - this.cam.y) * this.cam.s + r.height / this.dpr / 2]; }
  s2w(x, y) { const r = this.cv; return [(x - r.width / this.dpr / 2) / this.cam.s + this.cam.x, (y - r.height / this.dpr / 2) / this.cam.s + this.cam.y]; }
  draw() {
    const cv = this.cv, g = this.g, dpr = this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#121216'; g.fillRect(0, 0, W, H);
    const s = this.cam.s;
    // grid dots
    const [gx0, gy0] = this.s2w(0, 0), [gx1, gy1] = this.s2w(W, H);
    g.fillStyle = '#2b2b33';
    if (s > 12) for (let x = Math.floor(gx0); x <= gx1; x++) for (let y = Math.floor(gy0); y <= gy1; y++) { const [px, py] = this.w2s(x, y); g.fillRect(px - 1, py - 1, 2, 2); }
    // wires
    g.lineCap = 'round';
    for (const w of this.wires) {
      const v = this.netVal(w.a[0], w.a[1]);
      const short = this.uf && this.shortNets.has(this.uf.f(key(w.a[0], w.a[1])));
      g.strokeStyle = short ? (Math.sin(this.t * 30) > 0 ? '#ffffff' : '#ff4a2a') : v === 1 ? '#7dff9a' : v === 0 ? '#3b6dd1' : '#6b6b75';
      g.lineWidth = Math.max(2, s * 0.1);
      const [a, b] = [this.w2s(...w.a), this.w2s(...w.b)];
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    // junction dots
    const cnt = new Map();
    for (const w of this.wires) for (const e of [w.a, w.b]) { const k = key(e[0], e[1]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    for (const w of this.wires) for (const e of [w.a, w.b]) if (cnt.get(key(e[0], e[1])) > 2) { const [x, y] = this.w2s(...e); g.fillStyle = '#ddd'; g.beginPath(); g.arc(x, y, s * 0.12, 0, 7); g.fill(); }
    if (this.pending) { const [x, y] = this.w2s(...this.pending); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, s * 0.25, 0, 7); g.stroke(); }
    // parts
    g.font = `600 ${Math.max(10, s * 0.32)}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.parts) this.drawPart(p);
    // smoke + sparks
    for (const sm of this.smoke) {
      const [x, y] = this.w2s(sm.x, sm.y);
      if (sm.spark) { g.fillStyle = `rgba(255,${200 + Math.random() * 55},120,${sm.life * 2.5})`; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
      else { const r = s * (0.3 + (3 - sm.life) * 0.35); g.fillStyle = `rgba(70,70,75,${Math.min(0.5, sm.life * 0.2)})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    }
  }
  drawPart(p) {
    const g = this.g, s = this.cam.s, [x, y] = this.w2s(p.x, p.y), sel = this.sel === p;
    const heat = Math.min(1, p.heat);
    const body = p.burnt ? '#1a1412' : `rgb(${46 + heat * 200},${46 + heat * 40},${54})`;
    g.lineWidth = 2; g.strokeStyle = sel ? '#ffd27a' : p.burnt ? '#3a2a22' : '#9a9aa6'; g.fillStyle = body;
    // pin stubs
    for (const n of Object.keys(PARTS[p.kind].pins)) {
      const [px, py] = this.w2s(...this.pinPos(p, n));
      g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.stroke();
      g.fillStyle = '#bbb'; g.beginPath(); g.arc(px, py, Math.max(2, s * 0.07), 0, 7); g.fill();
    }
    g.fillStyle = body;
    const box = (w, h, txt, oy = 0) => { g.beginPath(); g.roundRect(x - w * s / 2, y - h * s / 2 + oy * s, w * s, h * s, s * 0.12); g.fill(); g.stroke(); if (txt) { g.fillStyle = p.burnt ? '#6a5a50' : '#eee'; g.fillText(txt, x, y + oy * s); } };
    const k = p.kind;
    if (k === 'vdd') { g.fillStyle = '#e05a4a'; g.beginPath(); g.moveTo(x - s * 0.4, y - s * 0.15); g.lineTo(x + s * 0.4, y - s * 0.15); g.lineTo(x, y - s * 0.6); g.fill(); g.fillStyle = '#eee'; g.fillText('VDD', x, y - s * 0.9); }
    else if (k === 'gnd') { g.strokeStyle = '#8fa8ff'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - s * (0.4 - i * 0.12), y + s * (0.2 + i * 0.15)); g.lineTo(x + s * (0.4 - i * 0.12), y + s * (0.2 + i * 0.15)); g.stroke(); } }
    else if (k === 'sw' || k === 'clk') {
      g.fillStyle = p.v ? '#2f7d48' : '#3a3a44'; box(1.2, 0.9, k === 'clk' ? '⏱' : p.v ? 'ON' : 'OFF');
    }
    else if (k === 'led') { g.fillStyle = p.burnt ? '#1a1412' : p.lit ? '#ffe36a' : '#3a3420'; g.beginPath(); g.arc(x, y, s * 0.42, 0, 7); g.fill(); g.stroke(); if (p.lit && !p.burnt) { g.fillStyle = 'rgba(255,227,106,0.25)'; g.beginPath(); g.arc(x, y, s * 0.9, 0, 7); g.fill(); } }
    else if (k === 'nmos' || k === 'pmos') {
      g.fillStyle = p.burnt ? body : p.on ? (k === 'nmos' ? '#2f6d4a' : '#6d3a2f') : body; box(0.9, 1.4, k === 'nmos' ? 'N' : 'P');
      if (k === 'pmos') { const [gx, gy] = this.w2s(p.x - 0.55, p.y); g.fillStyle = '#121216'; g.beginPath(); g.arc(gx, gy, s * 0.1, 0, 7); g.fill(); g.stroke(); }
    }
    else if (k === 'dff') box(1.4, 2, 'D FF', 0.5);
    else box(1.4, k === 'not' ? 1 : 2, k.toUpperCase(), k === 'not' ? 0 : 0.5);
    // label
    g.fillStyle = p.burnt ? '#b0603a' : '#b8b8c4'; g.font = `500 ${Math.max(9, s * 0.26)}px Inter, system-ui, sans-serif`;
    g.fillText(p.burnt ? p.label + ' (burnt)' : p.label, x, y + s * (k === 'dff' || PARTS[k].pins.b ? 1.85 : 1.05));
    g.font = `600 ${Math.max(10, s * 0.32)}px Inter, system-ui, sans-serif`;
  }

  // ---- input ---------------------------------------------------------------
  bind() {
    const cv = this.cv; let drag = null; const pts = new Map(); let pinch = null;
    const snap = (e) => { const r = cv.getBoundingClientRect(); const [wx, wy] = this.s2w(e.clientX - r.left, e.clientY - r.top); return [Math.round(wx), Math.round(wy), wx, wy]; };
    const partAt = (wx, wy) => this.parts.slice().reverse().find(p => Math.abs(p.x - wx) < 0.75 && wy > p.y - 0.85 && wy < p.y + (PARTS[p.kind].pins.b ? 1.6 : 0.85));
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.cam.s }; drag = null; return; }
      const [gx, gy, wx, wy] = snap(e);
      const p = partAt(wx, wy);
      if (this.tool === 'wire') { if (!this.pending) this.pending = [gx, gy]; else { if (gx !== this.pending[0] || gy !== this.pending[1]) { this.wires.push(...this.orth({ a: this.pending, b: [gx, gy] })); this.solve(); } this.pending = null; } return; }
      if (this.tool === 'delete') {
        if (p) { this.parts = this.parts.filter(q => q !== p); if (this.sel === p) this.sel = null; }
        else { const i = this.wires.findIndex(w => onSeg(w, wx, wy)); if (i >= 0) this.wires.splice(i, 1); }
        this.solve(); this.ui && this.ui(); return;
      }
      if (this.tool === 'place') { const np = { id: uid++, kind: this.place, x: gx, y: gy, label: PARTS[this.place].label, v: 0, heat: 0, burnt: false, q: 0, lastC: 0 }; this.parts.push(np); this.sel = np; this.solve(); this.ui && this.ui(); return; }
      if (p) {
        this.sel = p; this.ui && this.ui();
        if (p.kind === 'sw') { p.v ^= 1; this.solve(); }
        drag = { p, ox: p.x - wx, oy: p.y - wy, moved: false, sx: e.clientX, sy: e.clientY };
      } else { this.sel = null; this.ui && this.ui(); drag = { pan: true, sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y }; }
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; this.cam.s = Math.max(10, Math.min(90, pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); return; }
      if (!drag) return;
      if (drag.pan) { this.cam.x = drag.cx - (e.clientX - drag.sx) / this.cam.s; this.cam.y = drag.cy - (e.clientY - drag.sy) / this.cam.s; }
      else if (drag.p && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
        const [, , wx, wy] = snap(e); const nx = Math.round(wx + drag.ox), ny = Math.round(wy + drag.oy);
        if (nx !== drag.p.x || ny !== drag.p.y) { if (!drag.moved && drag.p.kind === 'sw') { drag.p.v ^= 1; } drag.moved = true; drag.p.x = nx; drag.p.y = ny; this.solve(); }
      }
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; drag = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); this.cam.s = Math.max(10, Math.min(90, this.cam.s * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });
    function onSeg(w, x, y) { const [x1, y1] = w.a, [x2, y2] = w.b; return x >= Math.min(x1, x2) - 0.3 && x <= Math.max(x1, x2) + 0.3 && y >= Math.min(y1, y2) - 0.3 && y <= Math.max(y1, y2) + 0.3; }
  }
  repair() { this.parts.forEach(p => { p.burnt = false; p.heat = 0; }); this.smoke = []; this.solve(); }
}
