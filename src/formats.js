// Real industry file formats.
// GDSII stream (binary layout format used for tape-out), DEF/LEF floorplans,
// Verilog and SPICE netlists for Logic Lab circuits.
import { TYPES } from './types.js';
import { PARTS } from './lab.js';

export const LAYER_MAP = { die: 0, score: 10, pcore: 11, ecore: 12, lpe: 13, gpu: 20, npu: 21, cache: 30, mem: 40, io: 41, media: 50, display: 51, fabric: 60, alu: 70, reg: 71, ctrl: 72, clock: 73, misc: 99, label: 100, meta: 255 };
const LAYER_TO_TYPE = Object.fromEntries(Object.entries(LAYER_MAP).filter(([k]) => TYPES[k]).map(([k, v]) => [v, k]));

// ---- GDSII writer ----------------------------------------------------------
function real8(v) { // GDSII excess-64, base-16 float
  const out = new Uint8Array(8); if (v === 0) return out;
  let sign = 0; if (v < 0) { sign = 0x80; v = -v; }
  let exp = 64; while (v >= 1) { v /= 16; exp++; } while (v < 1 / 16) { v *= 16; exp--; }
  out[0] = sign | exp;
  for (let i = 1; i < 8; i++) { v *= 256; const b = Math.floor(v); out[i] = b; v -= b; }
  return out;
}
function readReal8(b, o) {
  const sign = b[o] & 0x80 ? -1 : 1, exp = (b[o] & 0x7f) - 64; let m = 0;
  for (let i = 7; i >= 1; i--) m = (m + b[o + i]) / 256;
  return sign * m * Math.pow(16, exp);
}
class Writer {
  constructor() { this.parts = []; this.len = 0; }
  rec(type, dt, payload) {
    const n = 4 + payload.length, h = new Uint8Array(4); h[0] = n >> 8; h[1] = n & 255; h[2] = type; h[3] = dt;
    this.parts.push(h, payload); this.len += n;
  }
  none(type) { this.rec(type, 0, new Uint8Array(0)); }
  i2(type, arr) { const p = new Uint8Array(arr.length * 2), d = new DataView(p.buffer); arr.forEach((v, i) => d.setInt16(i * 2, v)); this.rec(type, 2, p); }
  i4(type, arr) { const p = new Uint8Array(arr.length * 4), d = new DataView(p.buffer); arr.forEach((v, i) => d.setInt32(i * 4, Math.round(v))); this.rec(type, 3, p); }
  r8(type, arr) { const p = new Uint8Array(arr.length * 8); arr.forEach((v, i) => p.set(real8(v), i * 8)); this.rec(type, 5, p); }
  str(type, s) { let b = new TextEncoder().encode(s); if (b.length % 2) { const c = new Uint8Array(b.length + 1); c.set(b); b = c; } this.rec(type, 6, b); }
  bytes() { const out = new Uint8Array(this.len); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}
const R = { HEADER: 0x00, BGNLIB: 0x01, LIBNAME: 0x02, UNITS: 0x03, ENDLIB: 0x04, BGNSTR: 0x05, STRNAME: 0x06, ENDSTR: 0x07, BOUNDARY: 0x08, TEXT: 0x0c, LAYER: 0x0d, DATATYPE: 0x0e, XY: 0x10, ENDEL: 0x11, TEXTTYPE: 0x16, STRING: 0x19 };

const safe = s => String(s).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 32) || 'CHIP';
export function toGDS(chip) {
  const w = new Writer(), now = new Date(), dt = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()];
  const NM = 1e6; // 1 mm = 1,000,000 database units of 1 nm
  w.i2(R.HEADER, [600]); w.i2(R.BGNLIB, [...dt, ...dt]); w.str(R.LIBNAME, 'SILICONIA.DB');
  w.r8(R.UNITS, [1e-3, 1e-9]); // user unit = 1 µm, database unit = 1 nm
  w.i2(R.BGNSTR, [...dt, ...dt]); w.str(R.STRNAME, safe(chip.name));
  const box = (layer, x, y, bw, bh) => {
    w.none(R.BOUNDARY); w.i2(R.LAYER, [layer]); w.i2(R.DATATYPE, [0]);
    const x0 = x * NM, y0 = -(y + bh) * NM, x1 = (x + bw) * NM, y1 = -y * NM;
    w.i4(R.XY, [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0]); w.none(R.ENDEL);
  };
  const text = (layer, x, y, s) => { w.none(R.TEXT); w.i2(R.LAYER, [layer]); w.i2(R.TEXTTYPE, [0]); w.i4(R.XY, [x * NM, -y * NM]); w.str(R.STRING, s.slice(0, 500)); w.none(R.ENDEL); };
  chip.dies.forEach(d => { box(LAYER_MAP.die, d.x, d.y, d.w, d.h); text(LAYER_MAP.label, d.x, d.y, 'DIE:' + d.name); });
  chip.blocks.forEach(b => {
    const d = chip.dies[b.die] || chip.dies[0];
    box(LAYER_MAP[b.type] ?? LAYER_MAP.misc, d.x + b.x, d.y + b.y, b.w, b.h);
    text(LAYER_MAP.label, d.x + b.x + b.w / 2, d.y + b.y + b.h / 2, b.name);
  });
  // lossless Siliconia metadata, chunked into text elements on layer 255
  const meta = JSON.stringify(stripRuntime(chip)), CH = 480;
  for (let i = 0, k = 0; i < meta.length; i += CH, k++) text(LAYER_MAP.meta, 0, 0, `SLC${String(k).padStart(4, '0')}:` + meta.slice(i, i + CH));
  w.none(R.ENDSTR); w.none(R.ENDLIB);
  return w.bytes();
}
export function stripRuntime(chip) {
  const c = JSON.parse(JSON.stringify(chip));
  c.blocks.forEach(b => { delete b.short; delete b.burnt; delete b.wornOut; b.health = 1; b.wear = 0; });
  return c;
}

// ---- GDSII reader ------------------------------------------------------------
export function fromGDS(buf) {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 0, dbMeters = 1e-9, cur = null, libName = 'Imported';
  const boundaries = [], texts = [];
  while (o + 4 <= b.length) {
    const len = dv.getUint16(o), type = b[o + 2]; if (len < 4) break;
    const p = o + 4, n = len - 4;
    switch (type) {
      case R.LIBNAME: libName = new TextDecoder().decode(b.subarray(p, p + n)).replace(/\0+$/, ''); break;
      case R.UNITS: dbMeters = readReal8(b, p + 8); break;
      case R.BOUNDARY: cur = { kind: 'b', layer: 0, xy: [] }; break;
      case R.TEXT: cur = { kind: 't', layer: 0, xy: [], s: '' }; break;
      case R.LAYER: if (cur) cur.layer = dv.getInt16(p); break;
      case R.XY: if (cur) for (let i = 0; i < n; i += 4) cur.xy.push(dv.getInt32(p + i)); break;
      case R.STRING: if (cur) cur.s = new TextDecoder().decode(b.subarray(p, p + n)).replace(/\0+$/, ''); break;
      case R.ENDEL: if (cur) (cur.kind === 'b' ? boundaries : texts).push(cur); cur = null; break;
      case R.ENDLIB: o = b.length; continue;
    }
    o += len;
  }
  // our own files carry the full design
  const meta = texts.filter(t => t.layer === LAYER_MAP.meta && t.s.startsWith('SLC')).sort((a, c) => a.s.localeCompare(c.s));
  if (meta.length) { try { return JSON.parse(meta.map(t => t.s.slice(8)).join('')); } catch (e) { /* fall back to geometry */ } }
  // any other GDSII: rebuild dies and blocks from rectangles
  const mm = v => v * dbMeters * 1000;
  const rect = bd => { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (let i = 0; i < bd.xy.length; i += 2) { x0 = Math.min(x0, bd.xy[i]); x1 = Math.max(x1, bd.xy[i]); y0 = Math.min(y0, bd.xy[i + 1]); y1 = Math.max(y1, bd.xy[i + 1]); } return { x: mm(x0), y: -mm(y1), w: mm(x1 - x0), h: mm(y1 - y0), layer: bd.layer }; };
  const rects = boundaries.map(rect).filter(r => r.w > 0 && r.h > 0);
  if (!rects.length) throw new Error('No shapes found in this GDSII file.');
  let dies = rects.filter(r => r.layer === LAYER_MAP.die);
  let blocks = rects.filter(r => r.layer !== LAYER_MAP.die);
  if (!dies.length) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    rects.forEach(r => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
    dies = [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }];
  }
  // too many shapes: keep the largest so the sandbox stays smooth
  if (blocks.length > 600) blocks = blocks.sort((a, c) => c.w * c.h - a.w * a.h).slice(0, 600);
  const minX = Math.min(...dies.map(d => d.x)), minY = Math.min(...dies.map(d => d.y));
  const labels = texts.filter(t => t.layer !== LAYER_MAP.meta).map(t => ({ x: mm(t.xy[0]), y: -mm(t.xy[1]), s: t.s }));
  const dieObjs = dies.map((d, i) => {
    const lab = labels.find(l => l.s.startsWith('DIE:') && Math.abs(l.x - d.x) < 1e-3 && Math.abs(l.y - d.y) < 1e-3);
    return { name: lab ? lab.s.slice(4) : `Die ${i + 1}`, process: 'imported', x: d.x - minX, y: d.y - minY, w: d.w, h: d.h };
  });
  const out = blocks.map((r, i) => {
    let di = dies.findIndex(d => r.x >= d.x - 1e-6 && r.y >= d.y - 1e-6 && r.x + r.w <= d.x + d.w + 1e-6 && r.y + r.h <= d.y + d.h + 1e-6); if (di < 0) di = 0;
    const lab = labels.find(l => !l.s.startsWith('DIE:') && l.x >= r.x && l.x <= r.x + r.w && l.y >= r.y && l.y <= r.y + r.h);
    const type = LAYER_TO_TYPE[r.layer] || 'misc';
    return { id: 'b' + i, name: lab ? lab.s : `Layer ${r.layer} shape ${i + 1}`, type, die: di, x: r.x - dies[di].x, y: r.y - dies[di].y, w: r.w, h: r.h, health: 1, wear: 0, ...(TYPES[type].perf && TYPES[type].load === 'cpu' ? { ghz: 3 } : {}) };
  });
  const area = dieObjs.reduce((a, d) => a + d.w * d.h, 0);
  return { id: 'import', name: libName.replace(/\.DB$/i, '') || 'Imported GDSII', vendor: 'Imported', family: 'GDSII', year: 2026, status: 'custom', node: 'Imported', nodeNm: 5, xtor: 'FinFET', backside: false, metal: 12, transistorsB: null, vNom: 1.0, tdp: Math.max(1, Math.round(area * 0.15)), tjMax: 105, cooler: 'air', specs: `Imported from a GDSII file: ${dieObjs.length} die(s), ${out.length} shapes. Block types come from layer numbers.`, dies: dieObjs, blocks: out };
}

// ---- DEF / LEF ---------------------------------------------------------------
export function toDEF(chip) {
  const U = 1000; // database units per micron
  const dbu = v => Math.round(v * 1000 * U);
  let x1 = 0, y1 = 0; chip.dies.forEach(d => { x1 = Math.max(x1, d.x + d.w); y1 = Math.max(y1, d.y + d.h); });
  const H = y1, L = [];
  L.push('VERSION 5.8 ;', 'DIVIDERCHAR "/" ;', 'BUSBITCHARS "[]" ;', `DESIGN ${safe(chip.name)} ;`, `UNITS DISTANCE MICRONS ${U} ;`, `DIEAREA ( 0 0 ) ( ${dbu(x1)} ${dbu(H)} ) ;`, '');
  L.push(`REGIONS ${chip.dies.length} ;`);
  chip.dies.forEach((d, i) => L.push(`- DIE_${i}_${safe(d.name)} ( ${dbu(d.x)} ${dbu(H - d.y - d.h)} ) ( ${dbu(d.x + d.w)} ${dbu(H - d.y)} ) + TYPE FENCE ;`));
  L.push('END REGIONS', '', `COMPONENTS ${chip.blocks.length} ;`);
  chip.blocks.forEach((b, i) => { const d = chip.dies[b.die] || chip.dies[0]; L.push(`- U${i}_${safe(b.name)} M_${i} + PLACED ( ${dbu(d.x + b.x)} ${dbu(H - d.y - b.y - b.h)} ) N ;`); });
  L.push('END COMPONENTS', '', 'END DESIGN', '');
  return L.join('\n');
}
export function toLEF(chip) {
  const L = ['VERSION 5.8 ;', 'BUSBITCHARS "[]" ;', 'DIVIDERCHAR "/" ;', 'UNITS', '  DATABASE MICRONS 1000 ;', 'END UNITS', ''];
  chip.blocks.forEach((b, i) => {
    const w = (b.w * 1000).toFixed(3), h = (b.h * 1000).toFixed(3);
    L.push(`MACRO M_${i}`, `  CLASS BLOCK ;`, `  ORIGIN 0 0 ;`, `  SIZE ${w} BY ${h} ;`, `  PROPERTY name "${String(b.name).replace(/"/g, "'")}" ;`, `  OBS`, `    LAYER metal1 ;`, `      RECT 0 0 ${w} ${h} ;`, `  END`, `END M_${i}`, '');
  });
  L.push('END LIBRARY', '');
  return L.join('\n');
}

// ---- Logic Lab: Verilog + SPICE ------------------------------------------------
function labNets(lab) {
  const names = new Map(); let n = 0;
  const net = (p, pin) => { const r = lab.base.f(lab.keyOf(p, pin)); if (!names.has(r)) names.set(r, `n${n++}`); return names.get(r); };
  return net;
}
const vname = s => String(s).replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'x';
export function toVerilog(lab) {
  lab.solve();
  const net = labNets(lab), L = [], ins = [], outs = [], body = [];
  const used = new Set(), uniq = s => { let v = vname(s), k = 1; while (used.has(v)) v = vname(s) + '_' + k++; used.add(v); return v; };
  lab.parts.forEach(p => {
    const k = p.kind;
    if (k === 'sw' || k === 'clk') { const v = uniq(p.label); ins.push(v); body.push(`  assign ${net(p, 'o')} = ${v};`); }
    else if (k === 'led') { const v = uniq(p.label); outs.push(v); body.push(`  assign ${v} = ${net(p, 'i')};`); }
    else if (k === 'vdd') body.push(`  assign ${net(p, 'o')} = 1'b1; // VDD`);
    else if (k === 'gnd') body.push(`  assign ${net(p, 'o')} = 1'b0; // GND`);
    else if (k === 'nmos' || k === 'pmos') body.push(`  ${k} ${uniq(p.label)} (${net(p, 'd')}, ${net(p, 's')}, ${net(p, 'g')});`);
    else if (k === 'not') body.push(`  not ${uniq(p.label)} (${net(p, 'o')}, ${net(p, 'a')});`);
    else if (['and', 'or', 'nand', 'nor', 'xor'].includes(k)) body.push(`  ${k} ${uniq(p.label)} (${net(p, 'o')}, ${net(p, 'a')}, ${net(p, 'b')});`);
    else if (k === 'dff') { const q = uniq(p.label + '_q'); body.push(`  reg ${q} = 1'b0;`, `  always @(posedge ${net(p, 'c')}) ${q} <= ${net(p, 'd')};`, `  assign ${net(p, 'q')} = ${q};`); }
  });
  const nets = new Set(); body.join('\n').replace(/\bn\d+\b/g, m => nets.add(m));
  L.push(`// Exported from Siliconia Logic Lab: ${lab.name}`, `module ${vname(lab.name)} (`);
  L.push([...ins.map(i => `  input wire ${i}`), ...outs.map(o => `  output wire ${o}`)].join(',\n'), ');');
  if (nets.size) L.push(`  wire ${[...nets].join(', ')};`);
  L.push(...body, 'endmodule', '');
  return L.join('\n');
}
export function toSPICE(lab) {
  lab.solve();
  const net = labNets(lab), L = [`* Exported from Siliconia Logic Lab: ${lab.name}`, '* Generic 45nm-style models. Replace with your PDK models for real work.', '.model NMOS1 NMOS (LEVEL=1 VTO=0.45 KP=120u)', '.model PMOS1 PMOS (LEVEL=1 VTO=-0.45 KP=60u)', '.param VDDV=1.0', ''];
  const sub = {
    not: ['.subckt INV a y vdd vss', 'MP y a vdd vdd PMOS1 W=2u L=0.1u', 'MN y a vss vss NMOS1 W=1u L=0.1u', '.ends'],
    nand: ['.subckt NAND2 a b y vdd vss', 'MP1 y a vdd vdd PMOS1 W=2u L=0.1u', 'MP2 y b vdd vdd PMOS1 W=2u L=0.1u', 'MN1 y a m vss NMOS1 W=2u L=0.1u', 'MN2 m b vss vss NMOS1 W=2u L=0.1u', '.ends'],
    nor: ['.subckt NOR2 a b y vdd vss', 'MP1 m a vdd vdd PMOS1 W=4u L=0.1u', 'MP2 y b m vdd PMOS1 W=4u L=0.1u', 'MN1 y a vss vss NMOS1 W=1u L=0.1u', 'MN2 y b vss vss NMOS1 W=1u L=0.1u', '.ends'],
    and: ['.subckt AND2 a b y vdd vss', 'X1 a b m vdd vss NAND2', 'X2 m y vdd vss INV', '.ends'],
    or: ['.subckt OR2 a b y vdd vss', 'X1 a b m vdd vss NOR2', 'X2 m y vdd vss INV', '.ends'],
    xor: ['.subckt XOR2 a b y vdd vss', 'X1 a b m vdd vss NAND2', 'X2 a m p vdd vss NAND2', 'X3 b m q vdd vss NAND2', 'X4 p q y vdd vss NAND2', '.ends'],
  };
  const need = new Set();
  lab.parts.forEach(p => { if (p.kind === 'and' || p.kind === 'xor') need.add('nand'); if (p.kind === 'and' || p.kind === 'or') need.add('not'); if (p.kind === 'or') need.add('nor'); if (sub[p.kind]) need.add(p.kind); });
  ['not', 'nand', 'nor', 'and', 'or', 'xor'].forEach(k => need.has(k) && L.push(...sub[k], ''));
  L.push('VDD vdd 0 {VDDV}');
  let i = 0;
  lab.parts.forEach(p => {
    const k = p.kind, c = `* ${p.label}`;
    if (k === 'vdd') L.push(`R${i++} ${net(p, 'o')} vdd 0.001 ${c}`);
    else if (k === 'gnd') L.push(`R${i++} ${net(p, 'o')} 0 0.001 ${c}`);
    else if (k === 'sw') L.push(`V${i++} ${net(p, 'o')} 0 ${p.v ? '{VDDV}' : '0'} ${c}`);
    else if (k === 'clk') L.push(`V${i++} ${net(p, 'o')} 0 PULSE(0 {VDDV} 0 50p 50p 0.5n 1n) ${c}`);
    else if (k === 'led') L.push(`R${i++} ${net(p, 'i')} 0 100k ${c} (output load)`);
    else if (k === 'nmos') L.push(`M${i++} ${net(p, 'd')} ${net(p, 'g')} ${net(p, 's')} 0 NMOS1 W=1u L=0.1u ${c}`);
    else if (k === 'pmos') L.push(`M${i++} ${net(p, 'd')} ${net(p, 'g')} ${net(p, 's')} vdd PMOS1 W=2u L=0.1u ${c}`);
    else if (k === 'not') L.push(`X${i++} ${net(p, 'a')} ${net(p, 'o')} vdd 0 INV ${c}`);
    else if (sub[k]) L.push(`X${i++} ${net(p, 'a')} ${net(p, 'b')} ${net(p, 'o')} vdd 0 ${k.toUpperCase()}2 ${c}`);
    else if (k === 'dff') L.push(`* ${p.label}: D flip-flop has no simple SPICE form here; see the Verilog export.`);
  });
  L.push('', '.tran 10p 5n', '.end', '');
  return L.join('\n');
}
void PARTS;
