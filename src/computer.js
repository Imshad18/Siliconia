// Virtual computer: plug the chip into a motherboard, boot SiliOS, run programs.
import { TYPES, CPU_TYPES } from './types.js';
import { PRESETS } from './chips.js';

export function perfScores(chip, fEff = 1, aliveOnly = true) {
  const ipc = 1 + ((chip.year || 2024) - 2020) * 0.07;
  let single = 0, multi = 0, cores = 0, gpu = 0, npu = 0, gpuCores = 0;
  for (const B of chip.blocks) {
    if (aliveOnly && B.health <= 0) continue;
    const t = TYPES[B.type] || TYPES.misc;
    if (CPU_TYPES.includes(B.type)) {
      const s = t.perf * (B.ghz || 1) * fEff * ipc; single = Math.max(single, s); multi += s; cores++;
    } else if (B.type === 'gpu') { gpu += (B.ghz || 1.4) * fEff * ipc; gpuCores++; }
    else if (B.type === 'npu') npu += B.w * B.h * ipc;
  }
  if (cores > 4) multi *= Math.pow(cores / 4, -0.22); // memory and power limits stop perfect scaling
  return { single: Math.round(single * 640), multi: Math.round(multi * 640), gpu: Math.round(gpu * 1300), npu: Math.round(npu * 2.1), cores, gpuCores };
}
let refCache = null;
function references() {
  if (!refCache) refCache = PRESETS.map(f => { const c = f(); return { name: c.name, ...perfScores(c, 1, false), status: c.status }; }).filter(r => r.cores > 0);
  return refCache;
}

export class Computer {
  constructor(root, sim, getChip, notify) {
    this.root = root; this.sim = sim; this.getChip = getChip; this.notify = notify;
    root.innerHTML = `
      <div class="pc-wrap">
        <div class="monitor"><canvas class="screen"></canvas><div class="bezel-led"></div></div>
        <div class="pc-side">
          <div class="board">
            <div class="board-title">Siliconia Z1 motherboard</div>
            <div class="socket"><div class="socket-chip">Empty socket</div></div>
            <div class="ram"><i></i><i></i><i></i><i></i></div>
            <div class="board-leds"><span class="led-pwr"></span>Power <span class="led-hdd"></span>Activity</div>
          </div>
          <div class="pc-buttons">
            <button class="btn primary pc-plug">Plug in chip</button>
            <button class="btn pc-power">Power</button>
            <button class="btn pc-reset">Reset</button>
          </div>
          <div class="pc-quick"></div>
          <input class="pc-input" placeholder="Type a command, then Enter" autocomplete="off" autocapitalize="off" spellcheck="false">
          <div class="dpad"><button data-k="ArrowUp">▲</button><button data-k="ArrowLeft">◀</button><button data-k="ArrowDown">▼</button><button data-k="ArrowRight">▶</button></div>
        </div>
      </div>`;
    this.cv = root.querySelector('.screen'); this.g = this.cv.getContext('2d');
    this.lines = []; this.state = 'unplugged'; this.input = ''; this.prog = null; this.load = null; this.dirty = true;
    root.querySelector('.pc-plug').onclick = () => this.plug();
    root.querySelector('.pc-power').onclick = () => this.power();
    root.querySelector('.pc-reset').onclick = () => { if (this.state !== 'unplugged') this.boot(); };
    const inp = this.inp = root.querySelector('.pc-input');
    inp.addEventListener('keydown', e => {
      if (this.prog && this.prog.key && this.prog.key(e.key)) { e.preventDefault(); return; }
      if (e.key === 'Enter') { const c = inp.value; inp.value = ''; this.input = ''; this.exec(c); }
      else setTimeout(() => { this.input = inp.value; this.dirty = true; });
    });
    root.querySelectorAll('.dpad button').forEach(b => b.onpointerdown = e => { e.preventDefault(); this.prog && this.prog.key && this.prog.key(b.dataset.k); });
    const q = root.querySelector('.pc-quick');
    ['help', 'cpuinfo', 'sensors', 'bench', 'stress 20', 'mandel', 'snake', 'ai', 'top', 'clear'].forEach(c => {
      const b = document.createElement('button'); b.className = 'chip-btn'; b.textContent = c; b.onclick = () => this.exec(c); q.appendChild(b);
    });
    this.render();
  }

  get chip() { return this.getChip(); }
  print(s = '', color) { s.split('\n').forEach(l => this.lines.push({ t: l, c: color })); if (this.lines.length > 400) this.lines.splice(0, this.lines.length - 400); this.dirty = true; }
  plug() {
    this.plugged = this.chip.name; this.root.querySelector('.socket-chip').textContent = this.chip.name;
    this.root.querySelector('.socket').classList.add('full');
    this.notify && this.notify(`${this.chip.name} plugged into the motherboard.`);
    this.boot();
  }
  power() {
    if (this.state === 'unplugged') { this.notify && this.notify('Plug a chip in first.'); return; }
    if (this.state === 'off') { if (!this.sim.on) this.sim.on = true; this.boot(); } else this.off('Shut down.');
  }
  off(msg) { this.state = 'off'; this.prog = null; this.load = null; this.lines = []; this.offMsg = msg; this.dirty = true; }

  boot() {
    const c = this.chip, sim = this.sim;
    this.lines = []; this.prog = null; this.load = null; this.crash = null;
    if (!sim.on) sim.on = true;
    if (sim.vrmBurnt || sim.cracked) { this.state = 'dead'; this.deadMsg = sim.cracked ? 'The chip is cracked. Nothing happens.' : 'Motherboard power stage is burned. No power.'; this.dirty = true; return; }
    this.state = 'boot'; this.bootT = 0;
    const cpu = c.blocks.filter(b => CPU_TYPES.includes(b.type)), alive = cpu.filter(b => b.health > 0);
    const mem = c.blocks.filter(b => b.type === 'mem'), memAlive = mem.filter(b => b.health > 0);
    this.bootLines = [
      ['Siliconia Z1 firmware v2.6', '#9fd3ff'], [''], [`CPU: ${c.name}`], [`Process: ${c.node}, ${c.xtor}${c.backside ? ' + backside power' : ''}`],
      [`Cores found: ${alive.length} of ${cpu.length}${alive.length < cpu.length ? '  (' + (cpu.length - alive.length) + ' dead, disabled)' : ''}`, alive.length < cpu.length ? '#ffb454' : null],
      [`GPU cores: ${c.blocks.filter(b => b.type === 'gpu' && b.health > 0).length}`], [`Memory controllers: ${memAlive.length} of ${mem.length}`],
    ];
    if (!alive.length) { this.bootLines.push([''], ['No working CPU core found.', '#ff6b5a'], ['Beep. Beep. Beep.', '#ff6b5a']); this.bootFail = true; }
    else if (mem.length && !memAlive.length) { this.bootLines.push([''], ['Memory training failed: no memory controller responds.', '#ff6b5a']); this.bootFail = true; }
    else { this.bootLines.push(['Memory test: 32 GB OK'], ['Booting SiliOS...'], ['']); this.bootFail = false; }
  }

  exec(cmd) {
    cmd = cmd.trim(); if (!cmd) return;
    if (this.state !== 'on') { if (this.state === 'crash') this.notify && this.notify('The PC crashed. Press Reset.'); return; }
    if (this.prog) { if (cmd === 'q' || cmd === 'quit' || cmd === 'stop') this.stopProg(); return; }
    this.print('$ ' + cmd, '#7fd7ff');
    const [name, ...args] = cmd.split(/\s+/), c = this.chip, sim = this.sim;
    const fEff = (sim.clock / 100) * sim.throttle;
    switch (name) {
      case 'help': this.print('cpuinfo   chip details\nsensors   temperature, power, voltage\nbench     run a benchmark\nstress N  full load for N seconds\nmandel    draw a fractal (speed depends on your chip)\nsnake     play snake (arrows or the pad)\nai        run a small on-device AI demo\ntop       live core temps\nreboot, shutdown, clear\nType q to stop a running program.'); break;
      case 'cpuinfo': {
        const s = perfScores(c, fEff);
        this.print(`${c.name}\n${c.vendor} · ${c.family} · ${c.year}${c.status === 'rumored' ? ' (rumored specs)' : ''}\nProcess ${c.node}, ${c.xtor} transistors, ${c.metal} metal layers${c.backside ? ', backside power' : ''}\nTransistors: ${c.transistorsB ? c.transistorsB + ' billion' : 'not published'}\nWorking CPU cores: ${s.cores}   GPU cores: ${s.gpuCores}\nVoltage ${sim.V.toFixed(3)} V · clock ${Math.round(sim.clock * sim.throttle)}% of stock · TDP ${c.tdp} W`);
        break;
      }
      case 'sensors': this.print(`Hottest spot ${sim.Tmax.toFixed(1)} °C (limit ${c.tjMax} °C)\nPower ${sim.totalP.toFixed(1)} W · current ${sim.totalI.toFixed(1)} A (supply limit ${sim.iLimit.toFixed(0)} A)\nThrottle ${Math.round(sim.throttle * 100)}% · timing errors ${(sim.errorRate * 100).toFixed(0)}%`); break;
      case 'bench': this.runBench(); break;
      case 'stress': this.runStress(Math.min(600, +args[0] || 20)); break;
      case 'mandel': this.runMandel(); break;
      case 'snake': this.runSnake(); break;
      case 'ai': this.runAI(); break;
      case 'top': this.runTop(); break;
      case 'clear': this.lines = []; break;
      case 'reboot': this.boot(); break;
      case 'shutdown': this.off('Shut down.'); break;
      default: this.print(`Unknown command: ${name}. Type help.`, '#ffb454');
    }
    this.dirty = true;
  }
  stopProg() { if (this.prog && this.prog.end) this.prog.end(); this.prog = null; this.load = null; this.print('Stopped.'); }

  runBench() {
    const sim = this.sim; let t = 0; this.load = { cpu: 1, gpu: 0.2, npu: 0, mem: 0.6, io: 0.1 };
    this.print('Running Siliconia Bench (6 s)...');
    this.prog = { name: 'bench', tick: dt => {
      t += dt; this.progress = t / 6;
      if (t > 3) this.load = { cpu: 0.3, gpu: 1, npu: 0.1, mem: 0.8, io: 0.1 };
      if (t >= 6) {
        const s = perfScores(this.chip, (sim.clock / 100) * sim.throttle);
        this.print(`Single-core  ${s.single}\nMulti-core   ${s.multi}\nGPU          ${s.gpu}`, '#a6ffb4');
        const refs = references().slice().sort((a, b) => b.multi - a.multi);
        this.print('Compared with stock chips (multi-core):');
        const max = Math.max(s.multi, ...refs.map(r => r.multi));
        [...refs.slice(0, 8), { name: '> Your chip', multi: s.multi, me: true }].sort((a, b) => b.multi - a.multi).forEach(r => {
          const bar = '█'.repeat(Math.max(1, Math.round(r.multi / max * 22)));
          this.print(`${r.name.replace('Intel Core Ultra', 'Core Ultra').slice(0, 30).padEnd(30)} ${bar} ${r.multi}`, r.me ? '#ffd27a' : '#9aa');
        });
        this.prog = null; this.load = null; this.progress = null;
      }
    } };
  }
  runStress(sec) {
    let t = 0; this.load = { cpu: 1, gpu: 1, npu: 1, mem: 1, io: 1 }; this.print(`Full load for ${sec} s. Watch the heat in the Chip view. Type q to stop.`);
    this.prog = { name: 'stress', tick: dt => { t += dt; this.progress = t / sec; if (t >= sec) { this.prog = null; this.load = null; this.progress = null; this.print('Stress test done.'); } } };
  }
  runTop() {
    this.prog = { name: 'top', key: () => false, tick: () => { this.dirty = true; }, draw: (g, W, H) => {
      const c = this.chip, sim = this.sim; g.font = '13px "JetBrains Mono", ui-monospace, monospace';
      g.fillStyle = '#7fd7ff'; g.fillText(`top · ${c.name} · ${sim.totalP.toFixed(1)} W · hottest ${sim.Tmax.toFixed(0)} °C   (q to quit)`, 14, 22);
      const cores = c.blocks.map((b, i) => ({ b, i })).filter(o => CPU_TYPES.includes(o.b.type) || o.b.type === 'gpu').slice(0, 40);
      cores.forEach((o, k) => {
        const col = k % 2, row = Math.floor(k / 2), x = 14 + col * (W / 2), y = 46 + row * 17;
        const t = sim.bT[o.i], dead = o.b.health <= 0;
        g.fillStyle = dead ? '#a55' : '#ccc'; g.fillText(o.b.name.slice(0, 18).padEnd(18), x, y);
        const bw = W / 2 - 220; g.fillStyle = '#222'; g.fillRect(x + 160, y - 10, bw, 11);
        g.fillStyle = dead ? '#522' : t > 100 ? '#f55' : t > 80 ? '#fb4' : '#4c8'; g.fillRect(x + 160, y - 10, dead ? bw : bw * Math.min(1, (t - 20) / 100), 11);
        g.fillStyle = '#ddd'; g.fillText(dead ? 'DEAD' : t.toFixed(0) + '°', x + 168 + bw, y);
      });
    } };
    this.load = { cpu: 0.15, gpu: 0.05, npu: 0, mem: 0.1, io: 0.1 };
  }
  runMandel() {
    const s = perfScores(this.chip, (this.sim.clock / 100) * this.sim.throttle);
    const rowsPerSec = Math.max(2, s.multi / 60);
    let row = 0, acc = 0, t = 0; const img = this.g.createImageData(320, 200);
    this.load = { cpu: 1, gpu: 0.05, npu: 0, mem: 0.3, io: 0 };
    this.print(`Rendering fractal at ~${rowsPerSec.toFixed(0)} rows/s...`);
    this.prog = { name: 'mandel', tick: dt => {
      t += dt; acc += dt * rowsPerSec;
      while (acc >= 1 && row < 200) {
        acc -= 1;
        for (let x = 0; x < 320; x++) {
          let cr = -2.2 + x / 320 * 3.1, ci = -1.15 + row / 200 * 2.3, zr = 0, zi = 0, i = 0;
          for (; i < 90 && zr * zr + zi * zi < 4; i++) { const t2 = zr * zr - zi * zi + cr; zi = 2 * zr * zi + ci; zr = t2; }
          const o = (row * 320 + x) * 4, v = i / 90;
          img.data[o] = i === 90 ? 8 : 255 * Math.sqrt(v); img.data[o + 1] = i === 90 ? 8 : 140 * v + 40 * Math.sin(v * 9); img.data[o + 2] = i === 90 ? 14 : 90 + 160 * (1 - v); img.data[o + 3] = 255;
        }
        row++;
      }
      this.progress = row / 200; this.dirty = true;
      if (row >= 200 && !this.prog.done) { this.prog.done = true; this.load = null; this.progress = null; this.print(`Fractal done in ${t.toFixed(1)} s.`); }
    }, draw: (g, W, H) => { this.off2 = this.off2 || document.createElement('canvas'); this.off2.width = 320; this.off2.height = 200; this.off2.getContext('2d').putImageData(img, 0, 0); g.imageSmoothingEnabled = false; const s2 = Math.min(W / 320, (H - 20) / 200); g.drawImage(this.off2, (W - 320 * s2) / 2, 10, 320 * s2, 200 * s2); } };
  }
  runSnake() {
    const N = 24, M = 15; let snake = [[5, 7], [4, 7], [3, 7]], dir = [1, 0], food = [15, 7], acc = 0, score = 0, over = false;
    this.load = { cpu: 0.35, gpu: 0.5, npu: 0, mem: 0.2, io: 0.2 };
    this.inp.focus();
    this.prog = { name: 'snake', key: k => { const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[k]; if (k === 'q') { this.stopProg(); return true; } if (m && (m[0] !== -dir[0] || m[1] !== -dir[1])) dir = m; if (over && k === 'Enter') { snake = [[5, 7], [4, 7], [3, 7]]; dir = [1, 0]; over = false; score = 0; } return !!m; },
      tick: dt => { if (over) return; acc += dt; if (acc < 0.12) return; acc = 0; const h = [(snake[0][0] + dir[0] + N) % N, (snake[0][1] + dir[1] + M) % M];
        if (snake.some(p => p[0] === h[0] && p[1] === h[1])) { over = true; this.dirty = true; return; }
        snake.unshift(h); if (h[0] === food[0] && h[1] === food[1]) { score++; food = [Math.floor(Math.random() * N), Math.floor(Math.random() * M)]; } else snake.pop(); this.dirty = true; },
      draw: (g, W, H) => { const s = Math.min(W / N, (H - 30) / M), ox = (W - N * s) / 2; g.fillStyle = '#0c1410'; g.fillRect(ox, 24, N * s, M * s);
        g.fillStyle = '#ff6b5a'; g.fillRect(ox + food[0] * s + 2, 24 + food[1] * s + 2, s - 4, s - 4);
        snake.forEach((p, i) => { g.fillStyle = i ? '#4fd27a' : '#a6ffb4'; g.fillRect(ox + p[0] * s + 1, 24 + p[1] * s + 1, s - 2, s - 2); });
        g.fillStyle = '#ddd'; g.font = '14px ui-monospace, monospace'; g.fillText(`Score ${score}   ${over ? 'Game over. Enter to restart, q to quit.' : 'q to quit'}`, ox, 16); } };
  }
  runAI() {
    const c = this.chip, s = perfScores(c, (this.sim.clock / 100) * this.sim.throttle);
    const tps = Math.max(0.5, (s.npu * 0.6 + s.gpu * 0.004 + s.multi * 0.0008) / 4);
    const text = 'Silicon is sand, purified and grown into a crystal, sliced into wafers, and printed with patterns of light until billions of tiny switches can think in ones and zeros. Each switch is a transistor. Your chip moves electrons through them billions of times every second.';
    const words = text.split(' '); let i = 0, acc = 0;
    this.load = { cpu: 0.3, gpu: 0.7, npu: 1, mem: 1, io: 0.1 };
    this.print(`Running a small language model on the Neural Engine / NPU and GPU. Speed ~${tps.toFixed(1)} tokens/s (demo text).`, '#c9a6ff');
    this.print('');
    this.prog = { name: 'ai', tick: dt => { acc += dt * tps; while (acc >= 1 && i < words.length) { acc--; const L = this.lines[this.lines.length - 1]; L.t += (L.t ? ' ' : '') + words[i++]; if (L.t.length > 74) this.print(''); this.dirty = true; } if (i >= words.length) { this.prog = null; this.load = null; this.print(''); this.print('Done.'); } } };
  }

  // per frame
  update(dt) {
    const sim = this.sim;
    const powered = sim.on && !sim.vrmBurnt && !sim.cracked;
    const plugged = this.state !== 'unplugged';
    if (plugged && this.state !== 'off' && !powered) { this.off(sim.vrmBurnt ? 'The power stage burned out.' : sim.cracked ? 'The chip cracked.' : 'Power was cut by protection.'); }
    if (this.state === 'boot') {
      this.bootT += dt; const n = Math.floor(this.bootT / 0.22);
      while (this.lines.length < Math.min(n, this.bootLines.length)) { const [t, c] = this.bootLines[this.lines.length]; this.print(t, c); }
      if (n > this.bootLines.length + 2) {
        if (this.bootFail) this.state = 'failed';
        else { this.state = 'on'; this.print('SiliOS 1.0 ready. Type help.', '#a6ffb4'); }
      }
      sim.extraLoad = { cpu: 0.6, gpu: 0.1, npu: 0, mem: 0.5, io: 0.6 };
    } else if (this.state === 'on') {
      if (this.prog && this.prog.tick) this.prog.tick(dt);
      sim.extraLoad = this.load || { cpu: 0.06, gpu: 0.04, npu: 0, mem: 0.06, io: 0.05 };
      // crashes from timing errors
      if (sim.errorRate > 0 && Math.random() < sim.errorRate * dt * 2.5) {
        const bad = this.chip.blocks.map((b, i) => [b, sim.bErr[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0];
        this.state = 'crash'; this.crash = bad ? bad[0].name : 'unknown unit'; this.prog = null; this.load = null; this.dirty = true;
        this.notify && this.notify(`PC crashed: timing error in ${this.crash}.`);
      }
    } else if (this.state === 'crash' || this.state === 'failed') sim.extraLoad = { cpu: 0.02, gpu: 0.02, npu: 0, mem: 0.02, io: 0.02 };
    else if (plugged) sim.extraLoad = null;
    if (this.state !== 'on' && this.state !== 'boot' && plugged && this.state !== 'crash' && this.state !== 'failed') sim.extraLoad = null;
    this.blink = (this.blink || 0) + dt;
    if (this.blink > 0.5) { this.blink = 0; this.cursor = !this.cursor; this.dirty = true; }
    const leds = this.root.querySelector('.board-leds');
    leds.classList.toggle('pwr', plugged && powered && this.state !== 'off'); leds.classList.toggle('act', !!this.prog || this.state === 'boot');
    if (this.dirty && this.visible) this.render();
  }
  detach() { this.sim.extraLoad = null; }

  render() {
    this.dirty = false;
    const cv = this.cv, g = this.g, dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 640, H = cv.clientHeight || 400;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    const mono = (sz) => `${sz}px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace`;
    if (this.state === 'unplugged' || this.state === 'off' || this.state === 'dead') {
      g.fillStyle = '#3a3f48'; g.font = mono(14); g.textAlign = 'center';
      g.fillText(this.state === 'unplugged' ? 'No CPU in socket. Press "Plug in chip".' : this.state === 'dead' ? this.deadMsg : 'No signal. ' + (this.offMsg || ''), W / 2, H / 2);
      g.textAlign = 'left'; return;
    }
    if (this.state === 'crash') {
      g.fillStyle = '#1b2c8f'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.font = mono(15);
      ['', '  SiliOS stopped', '', '  KERNEL PANIC: Machine Check Exception', `  Timing error in ${this.crash}.`, '  A signal did not arrive before the next clock tick.', '', '  Lower the clock, raise the voltage a little, or cool the chip.', '  Press Reset to restart.'].forEach((l, i) => g.fillText(l, 12, 30 + i * 22));
      return;
    }
    if (this.prog && this.prog.draw) { this.prog.draw(g, W, H); return; }
    const fs = W < 480 ? 11 : 13, lh = fs + 5;
    g.font = mono(fs);
    const maxLines = Math.floor((H - 16) / lh) - 1;
    const view = this.lines.slice(-maxLines);
    view.forEach((l, i) => { g.fillStyle = l.c || '#cfd6e0'; g.fillText(l.t, 10, 18 + i * lh); });
    if (this.state === 'on') {
      g.fillStyle = '#7fd7ff'; const y = 18 + view.length * lh;
      g.fillText('$ ' + this.input + (this.cursor ? '▌' : ''), 10, y);
    }
    if (this.progress != null) { g.fillStyle = '#222'; g.fillRect(10, H - 12, W - 20, 5); g.fillStyle = '#4fd27a'; g.fillRect(10, H - 12, (W - 20) * Math.min(1, this.progress), 5); }
  }
}
