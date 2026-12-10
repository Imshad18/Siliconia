// Procedural die-shot textures: what a real chip looks like under a microscope.
// Built from small pattern tiles so a whole die paints in a few milliseconds.
import { TYPES } from './types.js';

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const tiles = {};

function tile(kind) {
  if (tiles[kind]) return tiles[kind];
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  seed = kind.length * 7919 + 13;
  if (kind === 'logic') {
    g.fillStyle = '#2a2433'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 4) {
      for (let x = 0; x < S;) {
        const w = 1 + Math.floor(rnd() * 6), l = 18 + rnd() * 34, h = 250 + rnd() * 60;
        g.fillStyle = `hsl(${h},${18 + rnd() * 22}%,${l}%)`; g.fillRect(x, y, w, 3); x += w;
      }
      g.fillStyle = 'rgba(200,190,220,0.18)'; g.fillRect(0, y + 3, S, 1);
    }
    g.fillStyle = 'rgba(230,200,150,0.22)'; for (let x = 0; x < S; x += 32) g.fillRect(x, 0, 2, S);
  } else if (kind === 'sram') {
    g.fillStyle = '#1d2a33'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 3) { g.fillStyle = (x + y) % 6 ? '#3e5866' : '#4f7080'; g.fillRect(x, y, 2, 1); }
    g.fillStyle = 'rgba(150,200,220,0.35)'; g.fillRect(0, 62, S, 4);
    g.fillStyle = 'rgba(20,30,40,0.6)'; g.fillRect(62, 0, 4, S);
  } else if (kind === 'gpu') {
    g.fillStyle = '#20302c'; g.fillRect(0, 0, S, S);
    for (let by = 0; by < S; by += 32) for (let bx = 0; bx < S; bx += 32) {
      for (let y = by + 2; y < by + 30; y += 3) for (let x = bx + 2; x < bx + 30;) { const w = 1 + Math.floor(rnd() * 4); g.fillStyle = `hsl(${165 + rnd() * 30},${20 + rnd() * 20}%,${22 + rnd() * 26}%)`; g.fillRect(x, y, w, 2); x += w; }
      g.fillStyle = 'rgba(120,200,190,0.25)'; g.fillRect(bx, by, 32, 1); g.fillRect(bx, by, 1, 32);
    }
  } else if (kind === 'npu') {
    g.fillStyle = '#2b2238'; g.fillRect(0, 0, S, S);
    for (let by = 0; by < S; by += 16) for (let bx = 0; bx < S; bx += 16) {
      g.fillStyle = `hsl(${270 + rnd() * 25},28%,${28 + rnd() * 12}%)`; g.fillRect(bx + 1, by + 1, 14, 14);
      g.fillStyle = 'rgba(255,255,255,0.08)'; for (let k = 0; k < 6; k++) g.fillRect(bx + 2 + k * 2, by + 2, 1, 12);
    }
  } else if (kind === 'phy') {
    g.fillStyle = '#2c2a24'; g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 8) { g.fillStyle = `hsl(${30 + rnd() * 15},${35 + rnd() * 20}%,${28 + rnd() * 18}%)`; g.fillRect(x + 1, 0, 6, S); }
    for (let y = 0; y < S; y += 21) { g.fillStyle = 'rgba(20,18,14,0.55)'; g.fillRect(0, y, S, 3); }
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(220,170,110,${0.15 + rnd() * 0.2})`; g.fillRect(rnd() * S, rnd() * S, 4 + rnd() * 10, 4 + rnd() * 10); }
  } else { // analog / misc
    g.fillStyle = '#292629'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) { g.fillStyle = `hsl(${rnd() * 360},${12 + rnd() * 15}%,${20 + rnd() * 25}%)`; g.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 18, 3 + rnd() * 14); }
  }
  const pat = { cv };
  return (tiles[kind] = pat);
}

const HUE = { score: '#ff9a5c', pcore: '#ffc463', ecore: '#d8e070', lpe: '#b4e08a', gpu: '#5fd0e0', npu: '#b38cff', cache: '#7fb6d6', mem: '#9fd08f', io: '#c8c8d0', media: '#ff8fb8', display: '#e09ad8', fabric: '#d6b08a', alu: '#ff9a5c', reg: '#ffc463', ctrl: '#d8e070', clock: '#7ff0c8', misc: '#b0a898' };

// Paint one die. Returns a canvas. pxPerMm decides detail level.
export function paintDie(chip, dieIndex, maxPx = 2048) {
  const d = chip.dies[dieIndex];
  const pxPerMm = Math.min(maxPx / d.w, maxPx / d.h);
  const W = Math.max(64, Math.round(d.w * pxPerMm)), H = Math.max(64, Math.round(d.h * pxPerMm));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  seed = 1000 + dieIndex * 31 + chip.blocks.length;
  // base silicon: dark with faint fill cells
  g.fillStyle = '#17151b'; g.fillRect(0, 0, W, H);
  const fill = g.createPattern(tile('misc').cv, 'repeat'); g.globalAlpha = 0.35; g.fillStyle = fill; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  const scale = Math.max(0.35, Math.min(1.4, pxPerMm / 160)) * (chip.nodeNm >= 100 ? 2.4 : 1);
  const pattern = kind => { const p = g.createPattern(tile(kind).cv, 'repeat'); p.setTransform(new DOMMatrix().scale(scale)); return p; };
  const blocks = chip.blocks.map((b, i) => ({ b, i })).filter(o => o.b.die === dieIndex);
  for (const { b } of blocks) {
    const x = b.x * pxPerMm, y = b.y * pxPerMm, w = b.w * pxPerMm, h = b.h * pxPerMm;
    if (w < 1 || h < 1) continue;
    const cell = (TYPES[b.type] || TYPES.misc).cell;
    const main = b.type === 'gpu' ? 'gpu' : b.type === 'npu' ? 'npu' : cell === 'sram' ? 'sram' : cell === 'phy' ? 'phy' : b.type === 'misc' || b.type === 'clock' ? 'misc' : 'logic';
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = pattern(main); g.fillRect(x, y, w, h);
    // internal structure: cores get L1 caches, register files and execution clusters
    if (main === 'logic' && w > 18 && h > 18) {
      g.fillStyle = pattern('sram');
      g.fillRect(x + w * 0.05, y + h * 0.06, w * 0.32, h * 0.22);   // L1 instruction cache
      g.fillRect(x + w * 0.63, y + h * 0.06, w * 0.32, h * 0.22);   // L1 data cache
      g.fillRect(x + w * 0.4, y + h * 0.62, w * 0.2, h * 0.3);      // register file
      g.strokeStyle = 'rgba(255,230,200,0.25)'; g.lineWidth = Math.max(1, w * 0.006);
      g.strokeRect(x + w * 0.05, y + h * 0.06, w * 0.32, h * 0.22); g.strokeRect(x + w * 0.63, y + h * 0.06, w * 0.32, h * 0.22);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + w * 0.05, y + h * 0.34, w * 0.9, Math.max(1, h * 0.012));
    }
    if (main === 'sram' && w > 24 && h > 24) { // banks with spines
      const bx = Math.max(2, Math.round(w / Math.max(40, 60 * scale))), by = Math.max(2, Math.round(h / Math.max(40, 60 * scale)));
      g.fillStyle = 'rgba(180,220,240,0.22)';
      for (let i = 1; i < bx; i++) g.fillRect(x + w * i / bx - 1, y, 2, h);
      g.fillStyle = 'rgba(10,15,20,0.45)';
      for (let j = 1; j < by; j++) g.fillRect(x, y + h * j / by - 1.5, w, 3);
    }
    // gentle colour identity, like Apple's tinted die renders
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.38; g.fillStyle = HUE[b.type] || HUE.misc; g.fillRect(x, y, w, h);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // power straps
    g.fillStyle = 'rgba(235,215,180,0.10)'; const step = Math.max(6, 22 * scale);
    for (let yy = y + step / 2; yy < y + h; yy += step) g.fillRect(x, yy, w, Math.max(1, scale));
    g.restore();
    // routing channel around each block
    g.strokeStyle = 'rgba(8,7,10,0.9)'; g.lineWidth = Math.max(1.5, pxPerMm * 0.03); g.strokeRect(x, y, w, h);
    g.strokeStyle = 'rgba(210,190,160,0.18)'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  }
  // seal ring and edge
  const ring = Math.max(2, pxPerMm * 0.05);
  g.strokeStyle = 'rgba(200,185,160,0.55)'; g.lineWidth = ring; g.strokeRect(ring, ring, W - ring * 2, H - ring * 2);
  g.strokeStyle = 'rgba(120,110,100,0.5)'; g.lineWidth = 1; g.strokeRect(ring * 2.6, ring * 2.6, W - ring * 5.2, H - ring * 5.2);
  // fine vignette so the die reads as polished
  const gr = g.createRadialGradient(W * 0.35, H * 0.3, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
  gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return { cv, pxPerMm };
}

// Burn marks drawn straight into the silicon
export function scorch(canvasInfo, b, intensity = 1) {
  const { cv, pxPerMm } = canvasInfo, g = cv.getContext('2d');
  const x = b.x * pxPerMm, y = b.y * pxPerMm, w = b.w * pxPerMm, h = b.h * pxPerMm, cx = x + w / 2, cy = y + h / 2;
  const r = Math.max(w, h) * 0.75;
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  gr.addColorStop(0, `rgba(5,3,2,${0.95 * intensity})`); gr.addColorStop(0.45, `rgba(30,14,6,${0.8 * intensity})`); gr.addColorStop(0.8, `rgba(90,45,15,${0.35 * intensity})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, r, r * 0.85, 0, 0, Math.PI * 2); g.fill();
  // cracks
  g.strokeStyle = `rgba(0,0,0,${0.9 * intensity})`; g.lineWidth = Math.max(1, pxPerMm * 0.02);
  seed = Math.floor(cx * 13 + cy * 7);
  for (let k = 0; k < 5; k++) {
    let px = cx, py = cy, a = rnd() * 6.28; g.beginPath(); g.moveTo(px, py);
    for (let s = 0; s < 6; s++) { a += (rnd() - 0.5) * 1.1; px += Math.cos(a) * r * 0.22; py += Math.sin(a) * r * 0.22; g.lineTo(px, py); }
    g.stroke();
  }
  // molten metal beads
  g.fillStyle = `rgba(200,140,70,${0.6 * intensity})`;
  for (let k = 0; k < 14; k++) { const a = rnd() * 6.28, d = rnd() * r * 0.6; g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, Math.max(0.8, pxPerMm * 0.012) * (1 + rnd()), 0, 7); g.fill(); }
}

// Label texture for memory packages etc.
export function labelTexture(lines, w = 512, h = 256, bg = '#0c0c0e') {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,255,255,0.04)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(200,200,205,0.55)'; g.textAlign = 'center';
  lines.forEach((l, i) => { g.font = `${i ? 400 : 600} ${i ? h * 0.1 : h * 0.16}px Inter, Helvetica, Arial, sans-serif`; g.fillText(l, w / 2, h * (0.42 + i * 0.2)); });
  g.beginPath(); g.arc(w * 0.08, h * 0.15, h * 0.035, 0, 7); g.fill();
  return cv;
}
