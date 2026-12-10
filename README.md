<p align="center"><img src="assets/icon-256.png" width="96" alt="Siliconia icon"></p>

<h1 align="center">Siliconia</h1>
<p align="center"><b>Build any chip, down to the transistor. Then push electricity through it.</b></p>
<p align="center">A 3D chip sandbox: open real Apple and Intel processors, edit every block, look inside at the transistors, overvolt them until they smoke, and plug your chip into a virtual computer.</p>

<p align="center">
  <a href="https://github.com/Imshad18/Siliconia/releases/latest"><b>Download for Windows</b></a> ·
  <a href="https://imshad18.github.io/Siliconia/"><b>Install from your browser</b></a> ·
  <a href="docs/promo.mp4"><b>Watch the promo video</b></a>
</p>

<p align="center"><a href="docs/promo.mp4"><img src="docs/promo.gif" width="760" alt="Siliconia promo"></a></p>

---

## What you can do

| | |
|---|---|
| **Open real chips** | Apple M1, M2, M3, M4, M5, M5 Pro, M5 Max, M5 Ultra and M6. Intel Lunar Lake, Arrow Lake, Panther Lake (18A) and the rumored Nova Lake. Plus a tiny 8-bit teaching CPU and a blank die. |
| **Edit everything** | Every core, cache, GPU core, neural engine, memory controller and I/O block is named and editable: rename it, move it, resize it, change its clock, duplicate it, delete it. Add dies, change the process node, transistor type, metal layers and voltage. Undo is always there. |
| **See real silicon** | Each die is drawn the way a real die shot looks: dense logic rows inside cores with their own L1 caches, regular SRAM banks, repeated GPU shader clusters and coarse analog PHY stripes. It's lit like a product render, with studio reflections and an iridescent sheen. |
| **Look inside** | Zoom into any block to see its transistors: planar, FinFET or gate-all-around nanosheets, with contacts, metal wires and backside power (PowerVia). Electrons flow from source to drain while each gate switches. |
| **Push electricity** | Set the voltage, clock, cooling and workload. Power, current, heat spread, throttling and timing errors are all simulated live. |
| **Break it for real** | Overvolt it and gate oxide breaks down into short circuits. Overheat it and blocks smoke, catch fire and burn out, leaving scorch marks drawn into the silicon. Overload the supply and the motherboard's voltage regulators burn. Speed up time and wires wear out from electromigration. Push the thermal shock far enough and the die cracks. |
| **Logic Lab** | Build circuits from NMOS and PMOS transistors and gates: inverters, NAND, full adders, latches, counters. Short power to ground and watch the transistors burn. |
| **Virtual computer** | Plug your chip into a motherboard and boot SiliOS. Run a benchmark, a fractal render, snake, an AI demo or a stress test. Dead cores get disabled at boot, and timing errors crash the PC with a kernel panic. |
| **Real file formats** | Save and open chips as **GDSII (.gds)**, the layout format chip factories use. Export **DEF + LEF** floorplans, and export Logic Lab circuits as **Verilog** and **SPICE** netlists. |

## Screenshots

<table>
<tr><td><img src="docs/screenshots/01-apple-m5.png" alt="Apple M5"></td><td><img src="docs/screenshots/02-m5-ultra.png" alt="Apple M5 Ultra quad-die"></td></tr>
<tr><td align="center">Apple M5 with LPDDR memory on the package</td><td align="center">Apple M5 Ultra: four dies joined by UltraFusion</td></tr>
<tr><td><img src="docs/screenshots/03-panther-lake-layers.png" alt="Panther Lake metal layers"></td><td><img src="docs/screenshots/04-arrow-lake-heat.png" alt="Arrow Lake heat map"></td></tr>
<tr><td align="center">Intel Panther Lake on 18A, metal stack lifted</td><td align="center">Arrow Lake rendering in 3D: live heat map</td></tr>
<tr><td><img src="docs/screenshots/05-burning.png" alt="Chip burning"></td><td><img src="docs/screenshots/06-inside-transistors.png" alt="Inside transistors"></td></tr>
<tr><td align="center">+40% voltage with safety limits off</td><td align="center">Inside a P-core: gate-all-around transistors and PowerVia</td></tr>
<tr><td><img src="docs/screenshots/07-logic-lab.png" alt="Logic Lab"></td><td><img src="docs/screenshots/08-virtual-computer.png" alt="Virtual computer"></td></tr>
<tr><td align="center">Logic Lab: a full adder from gates</td><td align="center">Virtual computer: benchmark against stock chips</td></tr>
<tr><td><img src="docs/screenshots/09-map-editing.png" alt="Map mode editing"></td><td align="center"><img src="docs/screenshots/10-mobile.png" width="230" alt="Mobile"></td></tr>
<tr><td align="center">Map mode for editing blocks</td><td align="center">Works on phones too</td></tr>
</table>

## Get it

**Recommended: install it as an app from your browser (Windows, Mac, Android, iPhone).**
Open [imshad18.github.io/Siliconia](https://imshad18.github.io/Siliconia/) in Chrome or Edge and click **Install app** (or the install icon in the address bar). Siliconia then opens in its own window from the Start menu or home screen and keeps working offline. On iPhone, use Share, then Add to Home Screen. Because nothing is downloaded and run as an .exe, Windows Smart App Control doesn't block it.

**Windows installer:** download `Siliconia-Setup.exe` or `Siliconia-Portable.zip` from [Releases](https://github.com/Imshad18/Siliconia/releases/latest). The app is not code-signed yet, so:
- If you see "Windows protected your PC", click **More info**, then **Run anyway**.
- If **Smart App Control** is on (Windows 11), it blocks unsigned apps with no override. Use the browser install above instead.

**From source:**
```bash
npm install
npm run build      # bundles src/ into dist/siliconia.js
npm start          # desktop app (Electron), or open index.html in a browser
```

## Controls

| Action | Mouse | Touch |
|---|---|---|
| Orbit / pan / zoom | Left drag / right drag / wheel | One finger / two fingers / pinch |
| Select a block | Click | Tap |
| Focus a block | Double-click | Pick it in the Blocks list |
| Move a block | **Move** tool, then drag | Same |
| Short a block | **Short** tool, then click | Same |
| Undo / delete | Ctrl+Z / Delete | Undo button |

## How the simulation works

- **Power:** dynamic power scales with activity × V² × f, leakage grows exponentially with voltage and temperature, and each chip is calibrated so a full load at stock settings lands on its real TDP.
- **Heat:** a 2D heat grid across the package with lateral spreading through the silicon and a cooler that pulls heat away. Coolers range from a bare die to liquid nitrogen.
- **Timing:** the maximum clock follows the alpha-power law (more voltage gives faster transistors, more heat gives slower ones). Running above it causes timing errors, and the virtual PC crashes.
- **Damage:**
  - Gate oxide breakdown above roughly 1.45× nominal voltage turns blocks into dead shorts.
  - Above about 200 °C blocks lose health, smoke, burn and die.
  - Supply over-current trips the power supply, or burns the voltage regulators if safety limits are off.
  - Electromigration wear follows Black's equation, so you can watch a chip age years in seconds.

## File formats

| Format | Read | Write | Notes |
|---|---|---|---|
| GDSII `.gds` | ✅ | ✅ | Binary stream format, 1 nm database unit. Each block type sits on its own layer (die = 0, cores 10–13, GPU 20, NPU 21, cache 30, memory 40, I/O 41, and so on). Names go on layer 100 as text. Siliconia files keep every setting on layer 255, so they reopen exactly. Opens in KLayout. |
| DEF + LEF | | ✅ | The floorplan as placed components plus macro sizes, for place-and-route tools. |
| Verilog `.v` | | ✅ | Logic Lab circuits as a structural netlist, using `nmos`/`pmos` switch primitives and gate primitives. |
| SPICE `.sp` | | ✅ | Logic Lab circuits at transistor level, with generic models you can swap for your PDK. |
| Siliconia `.json` | ✅ | ✅ | Lossless project file. |

## Notes on accuracy

- Chip specs (core counts, GPU cores, process, launch dates) come from public announcements. **The floorplans are reconstructions** based on die shots and vendor diagrams, not the vendors' real layouts, which are secret. Intel Nova Lake is marked **rumored** and is based on leaks.
- The GDSII and DEF files are genuine formats, but they hold a block-level floorplan. A real tape-out also needs the full transistor-level layout drawn against a foundry's process design kit.
- Power, heat and damage are simplified physical models tuned to behave like real chips. They are not a sign-off simulator.

## Tech

Three.js (WebGL) for 3D, with physically based materials, a studio environment map and bloom. A canvas-painted die-shot texture is generated for every die. The simulation is vanilla JavaScript, fast enough to run 60 times a second on a phone. Everything is bundled with esbuild, and the desktop app is Electron.

## License

MIT
