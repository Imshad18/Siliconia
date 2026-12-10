// Chip presets. Specs come from public announcements. Floorplans are approximate
// reconstructions (die shots and vendor diagrams), not the vendors' real layouts.

// ---- layout helpers -------------------------------------------------------
function gridBlocks(out, die, prefix, type, n, x, y, w, h, extra = {}) {
  if (n <= 0) return;
  const aspect = w / h;
  let cols = Math.max(1, Math.round(Math.sqrt(n * aspect)));
  cols = Math.min(cols, n);
  const rows = Math.ceil(n / cols);
  const cw = w / cols, ch = h / rows, pad = Math.min(cw, ch) * 0.07;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    out.push({ name: `${prefix} ${i + 1}`, type, die, x: x + c * cw + pad, y: y + r * ch + pad, w: cw - pad * 2, h: ch - pad * 2, ...extra });
  }
}

// sections stacked top to bottom inside a box, heights by weight
function column(out, die, x, y, w, h, sections) {
  const tot = sections.reduce((a, s) => a + (s.weight || 1), 0);
  let cy = y;
  for (const s of sections) {
    const sh = h * (s.weight || 1) / tot;
    const g = Math.min(w, sh) * 0.03;
    if (s.kind === 'cluster') {
      const cf = s.cacheFrac ?? 0.24;
      gridBlocks(out, die, s.name, s.type, s.n, x, cy, w * (1 - cf), sh, { ghz: s.ghz });
      if (cf > 0) out.push({ name: s.cache, type: 'cache', die, x: x + w * (1 - cf) + g, y: cy + g, w: w * cf - g * 2, h: sh - g * 2 });
    } else if (s.kind === 'grid') {
      gridBlocks(out, die, s.name, s.type, s.n, x, cy, w, sh, s.ghz ? { ghz: s.ghz } : {});
    } else if (s.kind === 'row') {
      const rt = s.items.reduce((a, it) => a + (it.w || 1), 0);
      let cx = x;
      for (const it of s.items) {
        const iw = w * (it.w || 1) / rt;
        if (it.grid) gridBlocks(out, die, it.name, it.type, it.grid, cx + g, cy + g, iw - g * 2, sh - g * 2, it.ghz ? { ghz: it.ghz } : {});
        else out.push({ name: it.name, type: it.type, die, x: cx + g, y: cy + g, w: iw - g * 2, h: sh - g * 2, ...(it.ghz ? { ghz: it.ghz } : {}) });
        cx += iw;
      }
    } else {
      out.push({ name: s.name, type: s.type, die, x: x + g, y: cy + g, w: w - g * 2, h: sh - g * 2, ...(s.ghz ? { ghz: s.ghz } : {}) });
    }
    cy += sh;
  }
}

const memBand = (out, die, w, y, h, labels) =>
  column(out, die, 0, y, w, h, [{ kind: 'row', items: labels }]);

function finish(chip) {
  chip.blocks.forEach((b, i) => { b.id = 'b' + i; b.health = 1; b.wear = 0; });
  chip.version = 1;
  return chip;
}

// ---- Apple ---------------------------------------------------------------
function appleBase(o) {
  const W = o.w, H = o.h, out = [];
  memBand(out, 0, W, 0, H * 0.09, [{ name: 'LPDDR memory PHY A', type: 'mem', w: 4 }, { name: 'Fabric', type: 'fabric', w: 1.5 }, { name: 'LPDDR memory PHY B', type: 'mem', w: 4 }]);
  const secs = [];
  secs.push({ kind: 'cluster', name: 'Super core', type: 'score', n: o.sc[0], ghz: o.sc[1], cache: 'Super-core L2 cache', weight: 1.5 + o.sc[0] * 0.18 });
  if (o.pc) secs.push({ kind: 'cluster', name: 'Performance core', type: 'pcore', n: o.pc[0], ghz: o.pc[1], cache: 'P-core L2 cache', weight: 1 + o.pc[0] * 0.15 });
  secs.push({ kind: 'cluster', name: 'Efficiency core', type: 'ecore', n: o.ec[0], ghz: o.ec[1], cache: 'E-core L2 cache', weight: 0.8 + o.ec[0] * 0.1 });
  secs.push({ kind: 'grid', name: 'Neural Engine', type: 'npu', n: o.npuBlocks || 1, weight: 1.1 });
  column(out, 0, 0, H * 0.09, W * 0.44, H * 0.82, secs);
  column(out, 0, W * 0.46, H * 0.09, W * 0.54, H * 0.82, [
    { kind: 'grid', name: 'GPU core', type: 'gpu', n: o.gpu, ghz: o.gpuGhz || 1.5, weight: 3.4 },
    { name: 'System level cache (SLC)', type: 'cache', weight: 0.9 },
    { kind: 'row', weight: 0.9, items: [{ name: 'Media engine', type: 'media', w: 2 }, { name: 'Display engine', type: 'display', w: 1.4 }, { name: 'Secure Enclave', type: 'misc', w: 1 }] },
  ]);
  memBand(out, 0, W, H * 0.91, H * 0.09, [{ name: 'LPDDR memory PHY C', type: 'mem', w: 3 }, { name: 'Thunderbolt / USB', type: 'io', w: 2 }, { name: 'PCIe / I/O', type: 'io', w: 1.5 }, { name: 'LPDDR memory PHY D', type: 'mem', w: 3 }]);
  return finish({
    id: o.id, name: o.name, vendor: 'Apple', family: 'M-series', year: o.year, status: 'released',
    node: o.node, nodeNm: o.nodeNm, xtor: o.xtor || 'FinFET', backside: false, metal: o.metal || 17,
    transistorsB: o.tB ?? null, vNom: o.vNom || 1.0, tdp: o.tdp, tjMax: 105, cooler: o.cooler || 'laptop',
    specs: o.specs, dies: [{ name: o.name + ' die', process: o.node, x: 0, y: 0, w: W, h: H }], blocks: out,
  });
}

// M5 Pro / Max "Fusion": two dies. Die split is approximate.
function appleFusion(o) {
  const out = [], cw = o.cpuDie[0], ch = o.cpuDie[1], gw = o.gpuDie[0], gh = o.gpuDie[1], gap = 0.35;
  memBand(out, 0, cw, 0, ch * 0.08, [{ name: 'Thunderbolt 5 controllers', type: 'io', w: 3 }, { name: 'PCIe', type: 'io', w: 1 }]);
  column(out, 0, 0, ch * 0.08, cw * 0.58, ch * 0.84, [
    { kind: 'cluster', name: 'Super core', type: 'score', n: o.sc[0], ghz: o.sc[1], cache: 'Super-core L2 cache', weight: 2.2 },
    { kind: 'cluster', name: 'Performance core', type: 'pcore', n: o.pc[0], ghz: o.pc[1], cache: 'P-core L2 cache', weight: 2.6 },
  ]);
  column(out, 0, cw * 0.6, ch * 0.08, cw * 0.4, ch * 0.84, [
    { kind: 'grid', name: 'Neural Engine', type: 'npu', n: 1, weight: 1.6 },
    { name: 'Media engine', type: 'media', weight: 1.2 },
    { name: 'Display engine', type: 'display', weight: 0.7 },
    { name: 'CPU-side cache', type: 'cache', weight: 1 },
    { name: 'Secure Enclave', type: 'misc', weight: 0.4 },
  ]);
  memBand(out, 0, cw, ch * 0.92, ch * 0.08, [{ name: 'Die-to-die link (CPU side)', type: 'fabric', w: 1 }]);
  const gx = cw + gap;
  memBand(out, 1, gw, 0, gh * 0.08, [{ name: 'LPDDR memory PHY A', type: 'mem', w: 1 }, { name: 'LPDDR memory PHY B', type: 'mem', w: 1 }]);
  column(out, 1, 0, gh * 0.08, gw, gh * 0.84, [
    { kind: 'grid', name: 'GPU core', type: 'gpu', n: o.gpu, ghz: 1.6, weight: 4 },
    { name: 'System level cache (SLC)', type: 'cache', weight: 1 },
  ]);
  memBand(out, 1, gw, gh * 0.92, gh * 0.08, [{ name: 'LPDDR memory PHY C', type: 'mem', w: 1 }, { name: 'Die-to-die link (GPU side)', type: 'fabric', w: 0.6 }, { name: 'LPDDR memory PHY D', type: 'mem', w: 1 }]);
  out.forEach(b => { if (b.die === 1) b.x += 0; });
  return finish({
    id: o.id, name: o.name, vendor: 'Apple', family: 'M-series', year: 2026, status: 'released',
    node: 'TSMC N3P (est.)', nodeNm: 3, xtor: 'FinFET', backside: false, metal: 17, transistorsB: null,
    vNom: 1.0, tdp: o.tdp, tjMax: 105, cooler: o.cooler || 'prolap', specs: o.specs,
    dies: [{ name: 'CPU die', process: 'N3P', x: 0, y: 0, w: cw, h: ch }, { name: 'GPU die', process: 'N3P', x: gx, y: 0, w: gw, h: gh }],
    blocks: out,
  });
}

function appleUltra() {
  const max = appleFusion(maxOpts);
  const dies = [], blocks = [];
  const shiftY = max.dies[0].h + 0.5;
  for (let k = 0; k < 2; k++) {
    max.dies.forEach((d, i) => dies.push({ ...d, name: `${d.name} ${k + 1}`, y: d.y + k * shiftY }));
    max.blocks.forEach(b => blocks.push({ ...b, die: b.die + k * 2, name: k ? b.name + ' (B)' : b.name }));
  }
  return finish({
    ...max, id: 'm5ultra', name: 'Apple M5 Ultra', tdp: 210, cooler: 'air', dies, blocks,
    specs: 'Quad-die: two dual-die M5 Max joined by UltraFusion (over 4.4 TB/s between dies). Up to 36-core CPU (12 super + 24 performance), up to 80-core GPU with a Neural Accelerator in each core, 32-core Neural Engine, up to 512 GB unified memory at 1.2 TB/s. Announced Aug 2026.',
  });
}

const maxOpts = {
  id: 'm5max', name: 'Apple M5 Max', sc: [6, 4.6], pc: [12, 3.9], gpu: 40, tdp: 95,
  cpuDie: [12.5, 11], gpuDie: [15, 13],
  specs: '18-core CPU (6 super + 12 performance), up to 40-core GPU with Neural Accelerators, Fusion architecture with two dies. Announced Mar 2026.',
};

// ---- Intel -----------------------------------------------------------------
function intelChip(o) {
  const blocks = [];
  o.tiles.forEach((t, i) => t.build(blocks, i, t.w, t.h));
  return finish({
    id: o.id, name: o.name, vendor: 'Intel', family: o.family, year: o.year, status: o.status || 'released',
    node: o.node, nodeNm: o.nodeNm, xtor: o.xtor, backside: !!o.backside, metal: o.metal || 16,
    transistorsB: null, vNom: o.vNom, tdp: o.tdp, tjMax: o.tjMax || 105, cooler: o.cooler, specs: o.specs,
    dies: o.tiles.map(t => ({ name: t.name, process: t.process, x: t.x, y: t.y, w: t.w, h: t.h })), blocks,
  });
}

const intelCompute = (P, Pghz, Ecl, Eghz, L3, extras = []) => (out, d, w, h) => {
  const ringH = h * 0.12;
  const pRow = { kind: 'row', weight: 3, items: [] };
  for (let i = 0; i < P; i++) pRow.items.push({ name: `P-core ${i + 1}`, type: 'score', w: 1, ghz: Pghz });
  const rows = [pRow, { name: `L3 cache (${L3} MB) + ring`, type: 'cache', weight: 1.6 }];
  if (Ecl) {
    const eRow = { kind: 'row', weight: 2.4, items: [] };
    for (let c = 0; c < Ecl; c++) eRow.items.push({ name: `E-core cluster ${c + 1} core`, type: 'ecore', grid: 4, w: 1.2, ghz: Eghz });
    rows.push(eRow);
  }
  extras.forEach(e => rows.push(e));
  column(out, d, 0, 0, w, h, rows);
  // rename E cores so each name is unique and readable
  let n = 0; out.forEach(b => { if (b.die === d && b.type === 'ecore') b.name = `E-core ${++n}`; });
  void ringH;
};

// ---- Sili-8 (teaching chip) -----------------------------------------------
function sili8() {
  const out = [];
  column(out, 0, 0, 0, 3, 3, [
    { kind: 'row', weight: 1, items: [{ name: 'Program counter', type: 'ctrl', w: 1 }, { name: 'Instruction decoder', type: 'ctrl', w: 1.4 }, { name: 'Clock generator', type: 'clock', w: 0.8 }] },
    { kind: 'row', weight: 1.4, items: [{ name: 'ALU (8-bit)', type: 'alu', w: 1.4, ghz: 0.1 }, { name: 'Register file (8 x 8-bit)', type: 'reg', w: 1.2 }, { name: 'Control unit', type: 'ctrl', w: 1 }] },
    { kind: 'row', weight: 1.1, items: [{ name: 'SRAM 256 bytes', type: 'cache', w: 1.6 }, { name: 'Bus interface', type: 'fabric', w: 1 }, { name: 'I/O pins', type: 'io', w: 0.8 }] },
  ]);
  return finish({
    id: 'sili8', name: 'Sili-8 (teaching CPU)', vendor: 'Siliconia', family: 'Learning', year: 2026, status: 'custom',
    node: '180 nm (classic)', nodeNm: 180, xtor: 'Planar', backside: false, metal: 6, transistorsB: 0.000012,
    vNom: 1.8, tdp: 0.25, tjMax: 125, cooler: 'none',
    specs: 'A tiny 8-bit CPU made for learning. Every part is named and can be opened, moved, resized or broken.',
    dies: [{ name: 'Sili-8 die', process: '180 nm', x: 0, y: 0, w: 3, h: 3 }], blocks: out,
  });
}

function blank() {
  return finish({
    id: 'blank', name: 'My new chip', vendor: 'Me', family: 'Custom', year: 2026, status: 'custom',
    node: 'Custom 5 nm', nodeNm: 5, xtor: 'FinFET', backside: false, metal: 14, transistorsB: null,
    vNom: 1.0, tdp: 6, tjMax: 105, cooler: 'laptop', specs: 'An empty die. Add blocks from the left panel.',
    dies: [{ name: 'Main die', process: 'Custom 5 nm', x: 0, y: 0, w: 10, h: 10 }],
    blocks: [{ name: 'Core 1', type: 'score', die: 0, x: 1, y: 1, w: 2, h: 2, ghz: 3 }, { name: 'L2 cache', type: 'cache', die: 0, x: 3.3, y: 1, w: 2, h: 2 }],
  });
}

// ---- catalogue -----------------------------------------------------------
export const PRESETS = [
  () => appleBase({ id: 'm1', name: 'Apple M1', year: 2020, node: 'TSMC N5', nodeNm: 5, tB: 16, w: 10.9, h: 10.9, sc: [4, 3.2], ec: [4, 2.06], gpu: 8, gpuGhz: 1.28, tdp: 20, vNom: 1.0,
    specs: '8-core CPU (4 performance + 4 efficiency), 8-core GPU, 16-core Neural Engine, 16 billion transistors, 5 nm.' }),
  () => appleBase({ id: 'm2', name: 'Apple M2', year: 2022, node: 'TSMC N5P', nodeNm: 5, tB: 20, w: 11.8, h: 12, sc: [4, 3.49], ec: [4, 2.42], gpu: 10, gpuGhz: 1.4, tdp: 22,
    specs: '8-core CPU (4P + 4E), 10-core GPU, 16-core Neural Engine, 20 billion transistors, second-gen 5 nm.' }),
  () => appleBase({ id: 'm3', name: 'Apple M3', year: 2023, node: 'TSMC N3B', nodeNm: 3, tB: 25, w: 12, h: 12.2, sc: [4, 4.05], ec: [4, 2.75], gpu: 10, gpuGhz: 1.38, tdp: 22,
    specs: '8-core CPU (4P + 4E), 10-core GPU with ray tracing and Dynamic Caching, 25 billion transistors, 3 nm.' }),
  () => appleBase({ id: 'm4', name: 'Apple M4', year: 2024, node: 'TSMC N3E', nodeNm: 3, tB: 28, w: 12.4, h: 13.2, sc: [4, 4.4], ec: [6, 2.9], gpu: 10, gpuGhz: 1.47, tdp: 25,
    specs: '10-core CPU (4P + 6E), 10-core GPU, 38 TOPS Neural Engine, 28 billion transistors, second-gen 3 nm.' }),
  () => appleBase({ id: 'm5', name: 'Apple M5', year: 2025, node: 'TSMC N3P', nodeNm: 3, w: 12.6, h: 13.4, sc: [4, 4.6], ec: [6, 3.0], gpu: 10, gpuGhz: 1.6, tdp: 27,
    specs: '10-core CPU (4 super + 6 efficiency), 10-core GPU with a Neural Accelerator in each core, 16-core Neural Engine, third-gen 3 nm.' }),
  () => appleFusion({ id: 'm5pro', name: 'Apple M5 Pro', sc: [6, 4.6], pc: [12, 3.9], gpu: 20, tdp: 60, cpuDie: [12.5, 11], gpuDie: [10, 11],
    specs: 'Up to 18-core CPU (6 super + 12 performance), up to 20-core GPU, up to 64 GB unified memory at 307 GB/s, two-die Fusion design. Announced Mar 2026.' }),
  () => appleFusion(maxOpts),
  () => appleUltra(),
  () => appleBase({ id: 'm6', name: 'Apple M6', year: 2026, node: 'TSMC N2 (2 nm)', nodeNm: 2, xtor: 'GAA', w: 11.6, h: 12.4, sc: [2, 4.8], pc: [4, 4.0], ec: [6, 3.1], gpu: 12, gpuGhz: 1.65, npuBlocks: 2, tdp: 28,
    specs: "Apple's first 2 nm chip. 12-core CPU (2 super + 4 performance + 6 efficiency), 12-core GPU with Neural Accelerators, dual 16-core Neural Engine, up to 32 GB at 170 GB/s. Announced Aug 2026." }),

  () => intelChip({ id: 'lnl', name: 'Intel Core Ultra 9 288V (Lunar Lake)', family: 'Core Ultra 200V', year: 2024, node: 'TSMC N3B compute', nodeNm: 3, xtor: 'FinFET', vNom: 1.15, tdp: 37, tjMax: 100, cooler: 'prolap',
    specs: '8 cores (4 Lion Cove P + 4 Skymont LP-E), 8 Xe2 GPU cores, NPU 4 (48 TOPS), memory on package. Tiles on a Foveros base die.',
    tiles: [
      { name: 'Compute tile', process: 'TSMC N3B', x: 0, y: 0, w: 13, h: 11, build: (out, d, w, h) => {
        column(out, d, 0, 0, w * 0.5, h, [
          { kind: 'row', weight: 2.4, items: [1, 2, 3, 4].map(i => ({ name: `P-core ${i}`, type: 'score', ghz: 5.1 })) },
          { name: 'L3 cache (12 MB)', type: 'cache', weight: 1.2 },
          { kind: 'cluster', name: 'LP E-core', type: 'lpe', n: 4, ghz: 3.7, cache: 'LP E-core L2 (4 MB)', weight: 1.6 },
          { name: 'Memory side cache (8 MB)', type: 'cache', weight: 0.8 } ]);
        column(out, d, w * 0.52, 0, w * 0.48, h, [
          { kind: 'grid', name: 'Xe2 GPU core', type: 'gpu', n: 8, ghz: 2.05, weight: 2.6 },
          { kind: 'grid', name: 'NPU 4 engine', type: 'npu', n: 6, weight: 1.6 },
          { kind: 'row', weight: 0.9, items: [{ name: 'Media engine', type: 'media' }, { name: 'Display engine', type: 'display' }] },
          { name: 'LPDDR5X controller', type: 'mem', weight: 0.6 } ]);
      } },
      { name: 'Platform controller tile', process: 'TSMC N6', x: 0, y: 11.4, w: 13, h: 3.2, build: (out, d, w, h) =>
        column(out, d, 0, 0, w, h, [{ kind: 'row', items: [{ name: 'Thunderbolt 4', type: 'io' }, { name: 'PCIe', type: 'io' }, { name: 'Wi-Fi 7 / BT', type: 'io' }, { name: 'USB', type: 'io' }, { name: 'Security', type: 'misc' }] }]) },
      { name: 'LPDDR5X memory A', process: 'DRAM', x: 13.5, y: 0, w: 5, h: 7.1, build: (out, d, w, h) => out.push({ name: 'LPDDR5X DRAM A', type: 'mem', die: d, x: 0.2, y: 0.2, w: w - 0.4, h: h - 0.4 }) },
      { name: 'LPDDR5X memory B', process: 'DRAM', x: 13.5, y: 7.5, w: 5, h: 7.1, build: (out, d, w, h) => out.push({ name: 'LPDDR5X DRAM B', type: 'mem', die: d, x: 0.2, y: 0.2, w: w - 0.4, h: h - 0.4 }) },
    ] }),

  () => intelChip({ id: 'arl', name: 'Intel Core Ultra 9 285K (Arrow Lake)', family: 'Core Ultra 200S', year: 2024, node: 'TSMC N3B compute', nodeNm: 3, xtor: 'FinFET', vNom: 1.3, tdp: 250, cooler: 'liquid',
    specs: '24 cores (8 Lion Cove P + 16 Skymont E), 36 MB L3, 4 Xe GPU cores, NPU 3, desktop. Four tiles on a Foveros base.',
    tiles: [
      { name: 'Compute tile', process: 'TSMC N3B', x: 0, y: 0, w: 14.4, h: 8.1, build: intelCompute(8, 5.7, 4, 4.6, 36) },
      { name: 'GPU tile', process: 'TSMC N5', x: 14.8, y: 0, w: 5, h: 4.6, build: (out, d, w, h) => gridBlocks(out, d, 'Xe GPU core', 'gpu', 4, 0, 0, w, h, { ghz: 2.0 }) },
      { name: 'SoC tile', process: 'TSMC N6', x: 0, y: 8.5, w: 12, h: 7.2, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { kind: 'row', items: [{ name: 'NPU 3', type: 'npu', w: 1.3 }, { name: 'Media engine', type: 'media' }, { name: 'Display engine', type: 'display' }] },
        { kind: 'row', items: [{ name: 'DDR5 memory controller', type: 'mem', w: 2 }, { name: 'SoC fabric', type: 'fabric' }] } ]) },
      { name: 'I/O tile', process: 'TSMC N6', x: 12.4, y: 8.5, w: 7.4, h: 7.2, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { name: 'Thunderbolt 4', type: 'io' }, { name: 'PCIe 5.0', type: 'io' }, { name: 'PCIe 4.0', type: 'io' } ]) },
    ] }),

  () => intelChip({ id: 'ptl', name: 'Intel Core Ultra X9 388H (Panther Lake)', family: 'Core Ultra Series 3', year: 2026, node: 'Intel 18A compute', nodeNm: 2, xtor: 'GAA', backside: true, vNom: 1.1, tdp: 80, tjMax: 105, cooler: 'prolap',
    specs: 'First chip on Intel 18A: RibbonFET (gate-all-around) transistors and PowerVia backside power. 16 cores (4 Cougar Cove P + 8 Darkmont E + 4 LP-E), 12 Xe3 GPU cores, NPU 5 (50 TOPS). Launched Jan 2026.',
    tiles: [
      { name: 'Compute tile', process: 'Intel 18A', x: 0, y: 0, w: 12.5, h: 9.6, build: intelCompute(4, 5.1, 2, 3.8, 18, [
        { kind: 'row', weight: 1.6, items: [{ name: 'LP E-core', type: 'lpe', grid: 4, w: 1.5, ghz: 3.3 }, { name: 'NPU 5', type: 'npu', w: 1.3 }, { name: 'IPU (camera)', type: 'media', w: 0.8 }] },
        { name: 'LPDDR5X / DDR5 controller', type: 'mem', weight: 0.7 } ]) },
      { name: 'GPU tile (12 Xe3)', process: 'TSMC N3E', x: 12.9, y: 0, w: 7.6, h: 9.6, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { kind: 'grid', name: 'Xe3 GPU core', type: 'gpu', n: 12, ghz: 2.5, weight: 4 }, { name: 'GPU L2 cache', type: 'cache', weight: 1 } ]) },
      { name: 'Platform controller tile', process: 'TSMC N6', x: 0, y: 10, w: 20.5, h: 3.4, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { kind: 'row', items: [{ name: 'Media engine', type: 'media' }, { name: 'Display engine', type: 'display' }, { name: 'Thunderbolt 4', type: 'io' }, { name: 'PCIe', type: 'io' }, { name: 'Wi-Fi 7 / BT', type: 'io' }, { name: 'USB', type: 'io' }] }]) },
    ] }),

  () => intelChip({ id: 'nvl', name: 'Intel Core Ultra 9 485K (Nova Lake, rumored)', family: 'Core Ultra Series 4', year: 2027, status: 'rumored', node: 'TSMC N2 / Intel 18A (rumored)', nodeNm: 2, xtor: 'GAA', backside: true, vNom: 1.25, tdp: 250, cooler: 'liquid',
    specs: 'Not released yet. Leaks point to 52 cores (16 Coyote Cove P + 32 Arctic Wolf E + 4 LP-E) on two compute tiles, launching around early 2027. Every number here may change.',
    tiles: [
      { name: 'Compute tile 1', process: 'N2 (rumored)', x: 0, y: 0, w: 14, h: 9, build: intelCompute(8, 5.8, 4, 4.8, 36) },
      { name: 'Compute tile 2', process: 'N2 (rumored)', x: 14.4, y: 0, w: 14, h: 9, build: (out, d, w, h) => { const s = out.length; intelCompute(8, 5.8, 4, 4.8, 36)(out, d, w, h); out.slice(s).forEach(b => { b.name = b.name.replace(/(\d+)/, m => +m + (b.type === 'ecore' ? 16 : 8)); }); } },
      { name: 'SoC tile', process: 'N4 (rumored)', x: 0, y: 9.4, w: 18, h: 6, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { kind: 'row', items: [{ name: 'LP E-core', type: 'lpe', grid: 4, w: 1.4, ghz: 3.5 }, { name: 'NPU 6', type: 'npu', w: 1.2 }, { name: 'Media engine', type: 'media' }, { name: 'Display engine', type: 'display' }] },
        { kind: 'row', items: [{ name: 'DDR5 memory controller', type: 'mem', w: 2 }, { name: 'Xe3 GPU core 1', type: 'gpu', ghz: 2.4 }, { name: 'Xe3 GPU core 2', type: 'gpu', ghz: 2.4 }] } ]) },
      { name: 'I/O tile', process: 'N6 (rumored)', x: 18.4, y: 9.4, w: 10, h: 6, build: (out, d, w, h) => column(out, d, 0, 0, w, h, [
        { kind: 'row', items: [{ name: 'Thunderbolt 5', type: 'io' }, { name: 'PCIe 5.0', type: 'io' }] }, { name: 'PCIe 4.0 / USB', type: 'io' } ]) },
    ] }),

  () => sili8(),
  () => blank(),
];

export const loadPreset = i => JSON.parse(JSON.stringify(PRESETS[i]()));
export const PRESET_NAMES = PRESETS.map(f => { const c = f(); return { id: c.id, name: c.name, vendor: c.vendor, status: c.status }; });
