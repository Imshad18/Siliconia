import { PRESETS, PRESET_NAMES, loadPreset } from './chips.js';
import { TYPES, CPU_TYPES, WORKLOADS, COOLING } from './types.js';
import { Sim, TIME_SCALES } from './physics.js';
import { ChipView } from './scene.js';
import { InsideView, densityMTr } from './micro.js';
import { Lab, LAB_PRESETS, PARTS } from './lab.js';
import { Computer, perfScores } from './computer.js';
import { toGDS, fromGDS, toDEF, toLEF, toVerilog, toSPICE, stripRuntime } from './formats.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } } };

const sim = new Sim();
const view = new ChipView($('#stage'));
let chip = null, selected = -1, tool = 'select', undo = [], inside = null, lab = null, pc = null, activeView = 'chipView';
let library = store.get('siliconia.library', []);

// ---------- toasts + log ----------
function toast(msg, kind = 'info') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'fire' ? 4200 : 2800);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
}
sim.onEvent = e => {
  const d = document.createElement('div'); d.className = e.kind; d.textContent = e.msg; $('#log').prepend(d);
  while ($('#log').children.length > 60) $('#log').lastChild.remove();
  if (e.kind === 'fire' || e.kind === 'warn') toast(e.msg, e.kind);
  if (e.block >= 0) listDirty = true;
};

// ---------- chip selector ----------
function fillChipSelect() {
  const groups = { Apple: [], Intel: [], Siliconia: [], Me: [] };
  PRESET_NAMES.forEach((p, i) => (groups[p.vendor] || groups.Siliconia).push(`<option value="p${i}">${esc(p.name)}</option>`));
  const mine = library.map((c, i) => `<option value="l${i}">${esc(c.name)}</option>`);
  $('#chipSelect').innerHTML = `<optgroup label="Apple">${groups.Apple.join('')}</optgroup><optgroup label="Intel">${groups.Intel.join('')}</optgroup><optgroup label="Start from">${groups.Siliconia.join('')}${groups.Me.join('')}</optgroup>${mine.length ? `<optgroup label="My saved chips">${mine.join('')}</optgroup>` : ''}`;
}
$('#chipSelect').onchange = e => {
  const v = e.target.value;
  if (v[0] === 'p') setChip(loadPreset(+v.slice(1)));
  else setChip(JSON.parse(JSON.stringify(library[+v.slice(1)])));
};

function normalize(c) {
  c.blocks.forEach((b, i) => { b.id = b.id || 'b' + i; if (b.health == null) b.health = 1; if (b.wear == null) b.wear = 0; if (!TYPES[b.type]) b.type = 'misc'; if (b.die == null || !c.dies[b.die]) b.die = 0; });
  c.metal = c.metal || 12; c.vNom = c.vNom || 1; c.tdp = c.tdp || 10; c.tjMax = c.tjMax || 105; c.cooler = COOLING[c.cooler] ? c.cooler : 'laptop';
  return c;
}
function setChip(c, keep = false) {
  chip = normalize(c); selected = -1; undo = keep ? undo : [];
  sim.load(chip, keep); view.build(chip, sim); view.select(-1);
  syncPowerInputs(); renderDesign(); listDirty = true;
  if (inside && activeView === 'insideView') openInside();
  if (pc && pc.plugged && pc.plugged !== chip.name) { pc.state = 'unplugged'; pc.plugged = null; pc.root.querySelector('.socket-chip').textContent = 'Empty socket'; pc.root.querySelector('.socket').classList.remove('full'); pc.dirty = true; sim.extraLoad = null; }
  store.set('siliconia.current', stripRuntime(chip));
}
function pushUndo() { undo.push(JSON.stringify(chip)); if (undo.length > 60) undo.shift(); }
function doUndo() {
  if (!undo.length) { toast('Nothing to undo.'); return; }
  const c = JSON.parse(undo.pop()); const sel = selected; chip = normalize(c);
  sim.chip = chip; sim.rebuild(); view.build(chip, sim); selected = Math.min(sel, chip.blocks.length - 1); view.select(selected); renderDesign(); listDirty = true;
}
let repaintT = 0;
function scheduleRepaint() { clearTimeout(repaintT); repaintT = setTimeout(() => view.repaint(), 120); }
function changed(structural = false) {
  if (structural) { sim.rebuild(); view.build(chip, sim); } else { sim.rebuild(); view.layoutBlocks(); scheduleRepaint(); }
  view.select(selected); listDirty = true; store.set('siliconia.current', stripRuntime(chip));
}

// ---------- design panel ----------
const field = (label, key, val, type = 'text', extra = '') => `<label class="f">${label}<input data-k="${key}" type="${type}" value="${esc(val ?? '')}" ${extra}></label>`;
function renderDesign() {
  const c = chip;
  $('#chipCard').innerHTML = `
    <div class="row"><h3 style="flex:1">Chip</h3>${c.status === 'rumored' ? '<span class="status">Rumored specs</span>' : ''}</div>
    ${field('Name', 'name', c.name)}
    <div class="row">${field('Maker', 'vendor', c.vendor)}${field('Year', 'year', c.year, 'number')}</div>
    <div class="row">${field('Process', 'node', c.node)}${field('Node (nm)', 'nodeNm', c.nodeNm, 'number', 'step="1" min="1"')}</div>
    <div class="row"><label class="f">Transistor<select data-k="xtor">${['Planar', 'FinFET', 'GAA'].map(x => `<option ${x === c.xtor ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${field('Metal layers', 'metal', c.metal, 'number', 'min="2" max="20"')}</div>
    <div class="row">${field('Nominal volts', 'vNom', c.vNom, 'number', 'step="0.01" min="0.3" max="3.5"')}${field('TDP (W)', 'tdp', c.tdp, 'number', 'step="1" min="0.01"')}</div>
    <div class="row">${field('Max temp (°C)', 'tjMax', c.tjMax, 'number')}${field('Transistors (bn)', 'transistorsB', c.transistorsB ?? '', 'number', 'step="0.1"')}</div>
    <label class="switch">Backside power delivery<input type="checkbox" data-k="backside" ${c.backside ? 'checked' : ''}></label>
    <p class="note" style="margin:0">${esc(c.specs || '')}</p>
    <h3>Dies</h3>
    ${c.dies.map((d, i) => `<div class="row"><label class="f" style="flex:2">Die ${i + 1}<input data-die="${i}" data-dk="name" value="${esc(d.name)}"></label><label class="f">W mm<input data-die="${i}" data-dk="w" type="number" step="0.1" value="${+d.w.toFixed(2)}"></label><label class="f">H mm<input data-die="${i}" data-dk="h" type="number" step="0.1" value="${+d.h.toFixed(2)}"></label></div>`).join('')}
    <div class="row"><button class="btn" id="addDie">Add die</button>${c.dies.length > 1 ? '<button class="btn danger" id="delDie">Remove last die</button>' : ''}</div>`;
  $$('#chipCard [data-k]').forEach(inp => inp.onchange = () => {
    pushUndo(); const k = inp.dataset.k;
    let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? (inp.value === '' ? null : +inp.value) : inp.value;
    chip[k] = v;
    if (k === 'tdp' || k === 'vNom') { sim.rebuild(true); if (k === 'vNom') { sim.V = chip.vNom; syncPowerInputs(); } }
    if (k === 'backside' || k === 'metal' || k === 'name') view.build(chip, sim);
    store.set('siliconia.current', stripRuntime(chip));
  });
  $$('#chipCard [data-die]').forEach(inp => inp.onchange = () => {
    pushUndo(); const d = chip.dies[+inp.dataset.die], k = inp.dataset.dk;
    d[k] = k === 'name' ? inp.value : Math.max(0.2, +inp.value || 1);
    chip.blocks.forEach(b => { if (chip.dies[b.die] === d) { b.w = Math.min(b.w, d.w); b.h = Math.min(b.h, d.h); b.x = Math.min(Math.max(0, b.x), d.w - b.w); b.y = Math.min(Math.max(0, b.y), d.h - b.h); } });
    packDies(); changed(true);
  });
  $('#addDie').onclick = () => { pushUndo(); const last = chip.dies[chip.dies.length - 1]; chip.dies.push({ name: `Die ${chip.dies.length + 1}`, process: chip.node, x: last.x + last.w + 0.5, y: last.y, w: 6, h: 6 }); changed(true); renderDesign(); };
  const dd = $('#delDie'); if (dd) dd.onclick = () => { pushUndo(); const k = chip.dies.length - 1; chip.blocks = chip.blocks.filter(b => b.die !== k); chip.dies.pop(); selected = -1; changed(true); renderDesign(); };
  $('#addType').innerHTML = Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
  renderBlockCard();
}
function packDies() { // keep dies from overlapping after resizes: lay them out left to right, wrapping
  const d = chip.dies; if (d.length < 2) return;
  for (let i = 1; i < d.length; i++) { const p = d[i - 1]; if (d[i].x < p.x + p.w + 0.3 && d[i].y < p.y + p.h && d[i].y + d[i].h > p.y) d[i].x = p.x + p.w + 0.4; }
}
let listDirty = true;
function renderBlockList() {
  listDirty = false;
  const q = $('#blockSearch').value.trim().toLowerCase();
  const items = chip.blocks.map((b, i) => ({ b, i })).filter(o => !q || o.b.name.toLowerCase().includes(q) || (TYPES[o.b.type] || {}).label?.toLowerCase().includes(q));
  $('#blockList').innerHTML = items.slice(0, 400).map(({ b, i }) => `<button data-i="${i}" class="${i === selected ? 'on' : ''} ${b.health <= 0 ? 'dead' : ''}"><i style="background:${(TYPES[b.type] || TYPES.misc).color}"></i>${esc(b.name)}${b.health <= 0 ? ' · dead' : b.short ? ' · SHORT' : ''}</button>`).join('') || '<p class="note">No blocks match.</p>';
}
$('#blockSearch').oninput = () => renderBlockList();
$('#blockList').onclick = e => { const b = e.target.closest('button[data-i]'); if (b) { selectBlock(+b.dataset.i); view.focusBlock(selected); } };
$('#addBlock').onclick = () => {
  pushUndo(); const type = $('#addType').value, d = chip.dies[selected >= 0 ? chip.blocks[selected].die : 0] || chip.dies[0];
  const n = chip.blocks.filter(b => b.type === type).length + 1, w = Math.max(0.3, d.w / 6), h = Math.max(0.3, d.h / 6);
  const b = { id: 'b' + Date.now(), name: `${TYPES[type].label} ${n}`, type, die: chip.dies.indexOf(d), x: (d.w - w) / 2, y: (d.h - h) / 2, w, h, health: 1, wear: 0 };
  if (CPU_TYPES.includes(type)) b.ghz = 3; if (type === 'gpu') b.ghz = 1.5;
  chip.blocks.push(b); selected = chip.blocks.length - 1; changed(true); renderBlockCard(); toast(`Added ${b.name}. Drag it with the Move tool.`, 'ok');
};
function selectBlock(i) { selected = i; view.select(i); renderBlockCard(); listDirty = true; if (activeView === 'insideView' && i >= 0) openInside(); }
function renderBlockCard() {
  const el = $('#blockCard');
  if (selected < 0 || !chip.blocks[selected]) { el.innerHTML = '<h3>Selected block</h3><p class="note" style="margin:0">Tap a block on the chip to edit it. Every block can be renamed, moved, resized, opened up or broken.</p>'; return; }
  const b = chip.blocks[selected], t = TYPES[b.type] || TYPES.misc, area = b.w * b.h;
  const mtr = densityMTr(chip, b) * area;
  el.innerHTML = `<h3>Selected block</h3>
    ${field('Name', 'name', b.name)}
    <div class="row"><label class="f">Type<select data-k="type">${Object.entries(TYPES).map(([k, tt]) => `<option value="${k}" ${k === b.type ? 'selected' : ''}>${tt.label}</option>`).join('')}</select></label>
    <label class="f">Die<select data-k="die">${chip.dies.map((d, i) => `<option value="${i}" ${i === b.die ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label></div>
    <div class="row">${field('X mm', 'x', +b.x.toFixed(3), 'number', 'step="0.05"')}${field('Y mm', 'y', +b.y.toFixed(3), 'number', 'step="0.05"')}</div>
    <div class="row">${field('Width mm', 'w', +b.w.toFixed(3), 'number', 'step="0.05" min="0.02"')}${field('Height mm', 'h', +b.h.toFixed(3), 'number', 'step="0.05" min="0.02"')}</div>
    ${b.ghz != null || CPU_TYPES.includes(b.type) || b.type === 'gpu' ? field('Clock (GHz)', 'ghz', b.ghz ?? 3, 'number', 'step="0.05" min="0.01"') : ''}
    <p class="note" style="margin:0">${t.label} · ${area.toFixed(2)} mm² · about ${mtr >= 1000 ? (mtr / 1000).toFixed(2) + ' billion' : mtr >= 1 ? mtr.toFixed(0) + ' million' : Math.round(mtr * 1e6).toLocaleString()} transistors · health ${Math.round(b.health * 100)}%${b.wear > 0.001 ? ` · wear ${Math.round(b.wear * 100)}%` : ''}</p>
    <div class="row"><button class="btn" id="bInside">Look inside</button><button class="btn" id="bDup">Duplicate</button></div>
    <div class="row"><button class="btn danger" id="bShort">Short it</button><button class="btn danger" id="bDel">Delete</button></div>`;
  $$('#blockCard [data-k]').forEach(inp => inp.onchange = () => {
    pushUndo(); const k = inp.dataset.k, d = chip.dies[b.die];
    if (k === 'name') b.name = inp.value || b.name;
    else if (k === 'type') { b.type = inp.value; if ((CPU_TYPES.includes(b.type) || b.type === 'gpu') && b.ghz == null) b.ghz = 2; }
    else if (k === 'die') { b.die = +inp.value; const nd = chip.dies[b.die]; b.w = Math.min(b.w, nd.w); b.h = Math.min(b.h, nd.h); b.x = Math.min(b.x, nd.w - b.w); b.y = Math.min(b.y, nd.h - b.h); }
    else if (k === 'ghz') b.ghz = Math.max(0.01, +inp.value || 1);
    else { const v = Math.max(k === 'w' || k === 'h' ? 0.02 : 0, +inp.value || 0); b[k] = v; b.w = Math.min(b.w, d.w); b.h = Math.min(b.h, d.h); b.x = Math.min(b.x, d.w - b.w); b.y = Math.min(b.y, d.h - b.h); }
    changed(k === 'type' || k === 'die'); renderBlockCard();
  });
  $('#bInside').onclick = () => switchView('insideView');
  $('#bDup').onclick = () => { pushUndo(); const d = chip.dies[b.die]; const nb = { ...b, id: 'b' + Date.now(), name: b.name + ' copy', x: Math.min(b.x + b.w * 0.3, d.w - b.w), y: Math.min(b.y + b.h * 0.3, d.h - b.h), health: 1, wear: 0, short: false, burnt: false }; chip.blocks.push(nb); selected = chip.blocks.length - 1; changed(true); renderBlockCard(); };
  $('#bShort').onclick = () => sim.shortBlock(selected);
  $('#bDel').onclick = deleteSelected;
}
function deleteSelected() { if (selected < 0) return; pushUndo(); const n = chip.blocks[selected].name; chip.blocks.splice(selected, 1); selected = -1; changed(true); renderBlockCard(); toast(`Deleted ${n}.`); }

// ---------- power panel ----------
$('#coolIn').innerHTML = Object.entries(COOLING).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
$('#loadIn').innerHTML = Object.entries(WORKLOADS).map(([k, w]) => `<option value="${k}">${w.label}</option>`).join('');
$('#timeIn').innerHTML = TIME_SCALES.map((t, i) => `<option value="${i}">${t.label}</option>`).join('');
function syncPowerInputs() {
  $('#vIn').value = sim.V; $('#fIn').value = sim.clock; $('#coolIn').value = sim.coolerKey; $('#loadIn').value = sim.workload; $('#protIn').checked = sim.protect;
  $('#timeIn').value = TIME_SCALES.findIndex(t => t.s === sim.timeScale);
  updateSliderText();
}
function topGhz() { let g = 0; chip.blocks.forEach(b => { if (CPU_TYPES.includes(b.type) && b.ghz) g = Math.max(g, b.ghz); }); return g; }
function updateSliderText() {
  const v = sim.V, vn = chip.vNom, pct = (v / vn - 1) * 100;
  $('#vOut').textContent = `${v.toFixed(3)} V (${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%)`;
  $('#vOut').style.color = v > vn * 1.45 + 0.15 ? 'var(--red)' : v > vn * 1.15 ? '#ffcf7a' : '';
  const g = topGhz();
  $('#fOut').textContent = `${sim.clock}%${g ? ` · ${(g * sim.clock / 100).toFixed(2)} GHz` : ''}`;
}
$('#vIn').oninput = e => { sim.V = +e.target.value; updateSliderText(); };
$('#fIn').oninput = e => { sim.clock = +e.target.value; updateSliderText(); };
$('#coolIn').onchange = e => { sim.coolerKey = e.target.value; };
$('#loadIn').onchange = e => { sim.workload = e.target.value; if (pc && pc.state === 'on') toast('The virtual computer is running, so its programs set the load.'); };
$('#timeIn').onchange = e => { sim.timeScale = TIME_SCALES[+e.target.value].s; if (sim.timeScale > 1) toast('Time is sped up: wires now wear out from electromigration much faster.'); };
$('#protIn').onchange = e => { sim.protect = e.target.checked; if (!sim.protect) toast('Safety limits off. Nothing stops the chip from burning now.', 'fire'); };
$('#powerBtn').onclick = () => { sim.on = !sim.on; if (sim.on && sim.vrmBurnt) toast('The power stage is burned. Press Repair chip.', 'warn'); };
$('#repairBtn').onclick = () => { sim.repairAll(); view.repaint(); listDirty = true; renderBlockCard(); };

function fmtLife(y) {
  if (!isFinite(y)) return '—'; if (y > 100) return '100+ yr'; if (y >= 1) return y.toFixed(1) + ' yr';
  const d = y * 365.25; if (d >= 1) return d.toFixed(0) + ' days'; const h = d * 24; return h >= 1 ? h.toFixed(0) + ' h' : (h * 60).toFixed(0) + ' min';
}
function updateReadouts() {
  const p = sim.totalP || 0, cores = chip.blocks.filter(b => CPU_TYPES.includes(b.type)), alive = cores.filter(b => b.health > 0).length;
  const powered = sim.on && !sim.vrmBurnt && !sim.cracked;
  $('#readouts').innerHTML = `
    <div><small>Power</small><b>${p < 10 ? p.toFixed(2) : p.toFixed(0)} W</b></div>
    <div><small>Current</small><b>${sim.totalI < 10 ? sim.totalI.toFixed(2) : sim.totalI.toFixed(0)} A</b></div>
    <div><small>Hottest spot</small><b style="color:${sim.Tmax > chip.tjMax ? 'var(--red)' : ''}">${sim.Tmax.toFixed(0)} °C</b></div>
    <div><small>Throttle</small><b>${Math.round(sim.throttle * 100)}%</b></div>
    <div><small>Timing errors</small><b style="color:${sim.errorRate > 0 ? 'var(--red)' : ''}">${(sim.errorRate * 100).toFixed(0)}%</b></div>
    <div><small>Working cores</small><b>${alive}/${cores.length}</b></div>
    <div><small>Lifespan at this setting</small><b>${powered ? fmtLife(sim.lifeYears()) : '—'}</b></div>
    <div><small>Status</small><b style="font-size:13px">${sim.cracked ? 'Cracked' : sim.vrmBurnt ? 'No power (VRM burnt)' : !sim.on ? 'Off' : sim.Tmax > 300 ? 'On fire' : sim.Tmax > chip.tjMax ? 'Too hot' : 'Running'}</b></div>`;
  $('#powerBtn').textContent = sim.on ? 'Power off' : 'Power on';
  const s = perfScores(chip, (sim.clock / 100) * sim.throttle);
  $('#hud').innerHTML = `<span class="pill">${esc(chip.name)}</span><span class="pill ${sim.Tmax > chip.tjMax ? 'hot' : ''}"><b>${sim.Tmax.toFixed(0)}</b> °C</span><span class="pill"><b>${p < 10 ? p.toFixed(1) : p.toFixed(0)}</b> W</span><span class="pill">Score <b>${s.multi}</b></span>${pc && pc.state === 'on' ? '<span class="pill">PC running</span>' : ''}`;
}

// ---------- chip stage interaction ----------
const stageCanvas = view.renderer.domElement;
let down = null, hoverReq = null;
stageCanvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY, b: view.pick(e.clientX, e.clientY), moved: false };
  if (tool === 'move' && down.b >= 0) {
    pushUndo(); view.controls.enabled = false; selectBlock(down.b);
    const p = view.planePoint(e.clientX, e.clientY), B = chip.blocks[down.b], d = chip.dies[B.die];
    if (p) down.off = { x: d.x + B.x - p.x, y: d.y + B.y - p.y };
  }
});
stageCanvas.addEventListener('pointermove', e => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
  if (down && tool === 'move' && down.b >= 0 && down.off) {
    const p = view.planePoint(e.clientX, e.clientY); if (!p) return;
    const B = chip.blocks[down.b], d = chip.dies[B.die];
    B.x = Math.min(Math.max(0, p.x + down.off.x - d.x), d.w - B.w); B.y = Math.min(Math.max(0, p.y + down.off.y - d.y), d.h - B.h);
    view.layoutBlocks(); scheduleRepaint(); return;
  }
  if (e.pointerType === 'mouse' && !hoverReq) hoverReq = requestAnimationFrame(() => {
    hoverReq = null; const b = view.pick(e.clientX, e.clientY); view.hover = b;
    const tip = $('#tip');
    if (b >= 0) { const B = chip.blocks[b], r = $('#stage').getBoundingClientRect(); tip.style.display = 'block'; tip.style.left = (e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px';
      tip.innerHTML = `<b>${esc(B.name)}</b><br>${(TYPES[B.type] || TYPES.misc).label} · ${sim.bT[b].toFixed(0)} °C · ${sim.bP[b] < 1 ? sim.bP[b].toFixed(2) : sim.bP[b].toFixed(1)} W${B.health <= 0 ? ' · dead' : B.short ? ' · SHORT' : ''}`; }
    else tip.style.display = 'none';
  });
});
stageCanvas.addEventListener('pointerup', e => {
  if (!down) return;
  if (tool === 'move' && down.b >= 0 && down.off) { view.controls.enabled = true; if (down.moved) { sim.rebuild(); view.repaint(); renderBlockCard(); store.set('siliconia.current', stripRuntime(chip)); } else undo.pop(); }
  else if (!down.moved) {
    const b = view.pick(e.clientX, e.clientY);
    if (tool === 'short' && b >= 0) sim.shortBlock(b);
    else selectBlock(b);
  }
  down = null;
});
stageCanvas.addEventListener('pointerleave', () => { $('#tip').style.display = 'none'; view.hover = -1; });
stageCanvas.addEventListener('dblclick', e => { const b = view.pick(e.clientX, e.clientY); if (b >= 0) view.focusBlock(b); });
$$('[data-mode]').forEach(b => b.onclick = () => { $$('[data-mode]').forEach(x => x.classList.toggle('on', x === b)); view.mode = b.dataset.mode; $('#legend').style.display = view.mode === 'heat' ? 'block' : 'none'; });
$$('[data-tool]').forEach(b => b.onclick = () => { $$('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); tool = b.dataset.tool; if (tool === 'short') toast('Short tool: tap any block to short it to ground.', 'warn'); if (tool === 'move') toast('Move tool: drag blocks around the die.'); });
let explodeTarget = 0;
$('#layersBtn').onclick = () => { explodeTarget = explodeTarget ? 0 : 1; $('#layersBtn').classList.toggle('on', !!explodeTarget); };
$('#labelsBtn').onclick = () => { view.showLabels = !view.showLabels; $('#labelsBtn').classList.toggle('on', view.showLabels); view.labels.domElement.style.display = view.showLabels ? '' : 'none'; view.updateSelection(); };
$('#fitBtn').onclick = () => view.fit();
$$('[data-open]').forEach(b => b.onclick = () => $('#' + b.dataset.open).classList.add('open'));
$$('[data-close]').forEach(b => b.onclick = () => $('#' + b.dataset.close).classList.remove('open'));

// ---------- tabs ----------
function switchView(v) {
  activeView = v;
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === v));
  if (v === 'insideView') openInside();
  if (v === 'labView') openLab();
  if (v === 'pcView') openPC();
  if (pc) { pc.visible = v === 'pcView'; pc.dirty = true; }
}
$$('.tab').forEach(t => t.onclick = () => switchView(t.dataset.v));

// ---------- inside ----------
function openInside() {
  if (!inside) inside = new InsideView($('#insideStage'));
  let b = selected; if (b < 0) { b = chip.blocks.findIndex(x => x.type === 'score'); if (b < 0) b = 0; selected = b; view.select(b); }
  const info = inside.show(chip, b, sim), B = chip.blocks[b];
  const kindText = { GAA: 'Gate-all-around (nanosheet) transistors: the gate wraps the channel on all four sides, so it leaks less at tiny sizes.', FinFET: 'FinFET transistors: the channel is a thin vertical fin and the gate wraps three sides of it.', Planar: 'Planar transistors: a flat channel with the gate on top, the classic design used until about 2011.' }[info.kind];
  $('#insidePanel').innerHTML = `
    <h3>Inside a block</h3>
    <label class="f">Block<select id="inSel">${chip.blocks.map((x, i) => `<option value="${i}" ${i === b ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <div class="card"><b>${esc(B.name)}</b><span class="note">${(TYPES[B.type] || TYPES.misc).label} on ${esc(chip.node)}</span>
      <span class="note">${kindText}${chip.backside ? ' Power arrives from the back of the wafer (PowerVia), leaving the top for signal wires.' : ''}</span>
      <span class="note">Area ${info.area.toFixed(2)} mm² holds about <b>${info.mtr >= 1000 ? (info.mtr / 1000).toFixed(2) + ' billion' : info.mtr >= 1 ? info.mtr.toFixed(0) + ' million' : Math.round(info.mtr * 1e6).toLocaleString()}</b> transistors. You are looking at 15 of them, scaled up.</span>
      <span class="note">Blue dots are electrons flowing from source to drain while a gate is switched on. Higher voltage pushes them faster. Heat makes the gates glow.</span></div>
    <div class="read" id="inRead"></div>
    <div class="row"><button class="btn danger" id="inShort">Short this block</button><button class="btn" id="inBack">Back to chip</button></div>`;
  $('#inSel').onchange = e => selectBlock(+e.target.value);
  $('#inShort').onclick = () => sim.shortBlock(selected);
  $('#inBack').onclick = () => switchView('chipView');
}
function updateInsideRead() {
  const el = $('#inRead'); if (!el || selected < 0 || !chip.blocks[selected]) return;
  const B = chip.blocks[selected];
  el.innerHTML = `<div><small>Temperature</small><b>${sim.bT[selected].toFixed(0)} °C</b></div><div><small>Power</small><b>${sim.bP[selected] < 1 ? sim.bP[selected].toFixed(3) : sim.bP[selected].toFixed(1)} W</b></div><div><small>Voltage</small><b>${sim.V.toFixed(2)} V</b></div><div><small>State</small><b style="font-size:13px">${B.health <= 0 ? (B.wornOut ? 'Worn out' : 'Burned') : B.short ? 'SHORT CIRCUIT' : sim.bErr[selected] > 0 ? 'Timing errors' : 'OK'}</b></div>`;
}

// ---------- lab ----------
function openLab() {
  if (lab) { renderLabPanel(); return; }
  lab = new Lab($('#labCanvas'), msg => { if (typeof msg === 'string') toast(msg, 'fire'); renderLabPanel(); });
  renderLabPanel();
}
function renderLabPanel() {
  if (!lab) return;
  const L = lab, p = L.sel;
  $('#labName').textContent = L.name;
  $('#labPanel').innerHTML = `
    <h3>Logic Lab</h3>
    <label class="f">Circuit<select id="labPreset">${LAB_PRESETS.map((f, i) => `<option value="${i}" ${f().name === L.name ? 'selected' : ''}>${esc(f().name)}</option>`).join('')}</select></label>
    <p class="note" style="margin:0">${esc(L.note)}</p>
    <div class="palette">${[['select', 'Select / flip'], ['wire', 'Wire'], ['delete', 'Delete']].map(([k, t]) => `<button data-lt="${k}" class="${L.tool === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <h3>Parts (tap one, then tap the board)</h3>
    <div class="palette">${Object.entries(PARTS).map(([k, v]) => `<button data-lp="${k}" class="${L.tool === 'place' && L.place === k ? 'on' : ''}">${v.label.replace(' transistor', '')}</button>`).join('')}</div>
    ${p ? `<div class="card"><h3>Selected part</h3>${field('Name', 'label', p.label)}<span class="note">${PARTS[p.kind].label}${p.burnt ? ' · burned out' : ''}</span></div>` : ''}
    <div class="slider"><div class="top"><span>Clock speed</span><b>${(1 / L.clkPeriod).toFixed(1)} Hz</b></div><input type="range" id="labClk" min="0.2" max="12" step="0.1" value="${(1 / L.clkPeriod).toFixed(1)}"></div>
    <div class="row"><button class="btn" id="labRepair">Repair parts</button><button class="btn" id="labFit">Fit</button></div>
    <h3>Export netlist</h3>
    <div class="row"><button class="btn" id="labV">Verilog (.v)</button><button class="btn" id="labS">SPICE (.sp)</button></div>
    <p class="note" style="margin:0">Wire tool: tap a start point, then an end point. Wires only join at their ends or at pins, so crossing wires stay separate.</p>`;
  $('#labPreset').onchange = e => { L.load(+e.target.value); };
  $$('[data-lt]').forEach(b => b.onclick = () => { L.tool = b.dataset.lt; L.pending = null; renderLabPanel(); });
  $$('[data-lp]').forEach(b => b.onclick = () => { L.tool = 'place'; L.place = b.dataset.lp; renderLabPanel(); });
  const li = $('#labPanel [data-k="label"]'); if (li) li.onchange = () => { p.label = li.value || p.label; };
  $('#labClk').oninput = e => { L.clkPeriod = 1 / +e.target.value; e.target.previousElementSibling.querySelector('b').textContent = (+e.target.value).toFixed(1) + ' Hz'; };
  $('#labRepair').onclick = () => { L.repair(); toast('All parts repaired.', 'ok'); renderLabPanel(); };
  $('#labFit').onclick = () => L.fitView();
  $('#labV').onclick = () => download(fname(L.name) + '.v', toVerilog(L), 'text/plain');
  $('#labS').onclick = () => download(fname(L.name) + '.sp', toSPICE(L), 'text/plain');
}

// ---------- computer ----------
function openPC() { if (!pc) { pc = new Computer($('#pcView'), sim, () => chip, m => toast(m, /crash|burn/i.test(m) ? 'fire' : 'info')); } pc.visible = true; pc.dirty = true; }

// ---------- save / export / import ----------
const fname = s => String(s).replace(/[^A-Za-z0-9 _.-]/g, '').trim().replace(/\s+/g, '_') || 'chip';
function download(name, data, mime) {
  try {
    const blob = data instanceof Uint8Array ? new Blob([data], { type: mime }) : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(`Saved ${name}`, 'ok');
  } catch (e) { toast('This browser blocked the download. Use Copy instead.', 'warn'); }
}
$('#saveBtn').onclick = () => {
  const c = stripRuntime(chip); c.id = c.id && c.id.startsWith('my-') ? c.id : 'my-' + Date.now();
  chip.id = c.id;
  const i = library.findIndex(x => x.id === c.id);
  if (i >= 0) library[i] = c; else library.push(c);
  store.set('siliconia.library', library); fillChipSelect(); $('#chipSelect').value = 'l' + library.findIndex(x => x.id === c.id);
  toast(`Saved "${c.name}" to My saved chips.`, 'ok');
};
$('#undoBtn').onclick = doUndo;
const modalRow = $('#modal .box .row:last-child');
modalRow.innerHTML = `<button class="btn" id="copyJson">Copy JSON</button><button class="btn" id="dlJson">Siliconia .json</button><button class="btn" id="dlGds">GDSII .gds</button><button class="btn" id="dlDef">DEF + LEF</button>`;
modalRow.insertAdjacentHTML('afterend', `<div class="row"><button class="btn primary" id="importJson">Import pasted JSON</button><label class="btn" style="text-align:center">Open .gds / .json file<input type="file" id="fileIn" accept=".gds,.gdsii,.json" hidden></label></div><p class="note" style="margin:0">GDSII is the binary layout format chip factories use. Files saved here open in layout tools like KLayout, and Siliconia can read them back with every name and setting kept. Other GDSII files load as blocks, with each block's type taken from its layer number.</p>`);
$('#shareBtn').onclick = () => { $('#jsonBox').value = JSON.stringify(stripRuntime(chip), null, 1); $('#modal').classList.add('on'); };
$('#modalClose').onclick = () => $('#modal').classList.remove('on');
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').classList.remove('on'); };
$('#copyJson').onclick = async () => { try { await navigator.clipboard.writeText($('#jsonBox').value); toast('Copied.', 'ok'); } catch (e) { $('#jsonBox').select(); toast('Select all and copy by hand.', 'warn'); } };
$('#dlJson').onclick = () => download(fname(chip.name) + '.json', JSON.stringify(stripRuntime(chip), null, 1), 'application/json');
$('#dlGds').onclick = () => download(fname(chip.name) + '.gds', toGDS(chip), 'application/octet-stream');
$('#dlDef').onclick = () => { download(fname(chip.name) + '.def', toDEF(chip), 'text/plain'); setTimeout(() => download(fname(chip.name) + '.lef', toLEF(chip), 'text/plain'), 400); };
function importChip(c, how) {
  if (!c || !Array.isArray(c.blocks) || !Array.isArray(c.dies) || !c.dies.length) throw new Error('That file does not look like a chip.');
  pushUndo(); setChip(c); $('#modal').classList.remove('on'); toast(`Loaded "${c.name}" from ${how}.`, 'ok');
}
$('#importJson').onclick = () => { try { importChip(JSON.parse($('#jsonBox').value), 'JSON'); } catch (e) { toast('Could not read that: ' + e.message, 'warn'); } };
$('#fileIn').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    if (/\.json$/i.test(f.name)) importChip(JSON.parse(await f.text()), f.name);
    else importChip(fromGDS(await f.arrayBuffer()), f.name);
  } catch (err) { toast('Could not open ' + f.name + ': ' + err.message, 'warn'); }
  e.target.value = '';
};

// ---------- keys ----------
addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); doUndo(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && activeView === 'chipView') deleteSelected();
  if (e.key === 'Escape') { $('#modal').classList.remove('on'); selectBlock(-1); }
});

// ---------- main loop ----------
let last = performance.now(), acc = 0, uiT = 0, time = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tick(dt);
  requestAnimationFrame(frame);
}
function tick(dt) {
  time += dt;
  acc += dt; let n = 0;
  while (acc >= 1 / 60 && n < 4) { sim.step(1 / 60); acc -= 1 / 60; n++; }
  if (n === 4) acc = 0;
  if (pc) pc.update(dt);
  if (view.explode !== explodeTarget) { view.setExplode(view.explode + (explodeTarget - view.explode) * Math.min(1, dt * 6)); if (Math.abs(view.explode - explodeTarget) < 0.005) view.setExplode(explodeTarget); }
  if (activeView === 'chipView') { view.update(dt, time); view.render(); }
  else if (activeView === 'insideView' && inside) { inside.update(dt, time); inside.render(); }
  else if (activeView === 'labView' && lab) { lab.step(dt); lab.draw(); }
  else view.update(dt, time); // keep particles/state consistent off-screen
  uiT += dt;
  if (uiT > 0.12) {
    uiT = 0;
    if (activeView === 'chipView') { updateReadouts(); if (listDirty) renderBlockList(); }
    if (activeView === 'insideView') updateInsideRead();
  }
}

// ---------- start ----------
fillChipSelect();
const saved = store.get('siliconia.current', null);
const start = new URLSearchParams(location.search).get('chip');
const si = start ? PRESET_NAMES.findIndex(p => p.id === start) : -1;
if (si >= 0) { setChip(loadPreset(si)); $('#chipSelect').value = 'p' + si; }
else if (saved && saved.blocks) { try { setChip(saved); const pi = PRESET_NAMES.findIndex(p => p.name === saved.name); if (pi >= 0) $('#chipSelect').value = 'p' + pi; } catch (e) { setChip(loadPreset(4)); } }
else { setChip(loadPreset(4)); $('#chipSelect').value = 'p4'; }
const startView = new URLSearchParams(location.search).get('view'); if (startView) switchView(startView);
window.__siliconia = { tick, sim, view, get inside() { return inside; }, get chip() { return chip; }, switchView, selectBlock, get lab() { return lab; }, get pc() { return pc; }, setChip, loadPreset };
if (!new URLSearchParams(location.search).has('record')) requestAnimationFrame(frame);
void PRESETS;
