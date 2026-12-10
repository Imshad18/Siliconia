// Block types: how each kind of silicon looks and behaves.
// dyn = dynamic power density at nominal V/f and full activity (W/mm², before chip calibration)
// leak = leakage share, perf = relative compute weight per GHz, load = which workload drives it
export const TYPES = {
  score:   { label: 'Super / P-core',      color: '#e0884a', dyn: 1.6,  leak: 0.16, perf: 1.0,  load: 'cpu',  cell: 'logic' },
  pcore:   { label: 'Performance core',    color: '#d9a441', dyn: 1.2,  leak: 0.15, perf: 0.72, load: 'cpu',  cell: 'logic' },
  ecore:   { label: 'Efficiency core',     color: '#c9c25a', dyn: 0.8,  leak: 0.12, perf: 0.48, load: 'cpu',  cell: 'logic' },
  lpe:     { label: 'Low-power E-core',    color: '#a6b85c', dyn: 0.5,  leak: 0.10, perf: 0.32, load: 'cpu',  cell: 'logic' },
  gpu:     { label: 'GPU core',            color: '#5aa6c9', dyn: 0.95, leak: 0.12, perf: 1.0,  load: 'gpu',  cell: 'logic' },
  npu:     { label: 'Neural engine / NPU', color: '#9a7ad6', dyn: 0.8,  leak: 0.10, perf: 1.0,  load: 'npu',  cell: 'logic' },
  cache:   { label: 'Cache (SRAM)',        color: '#6c8a9e', dyn: 0.15, leak: 0.35, perf: 0,    load: 'mem',  cell: 'sram' },
  mem:     { label: 'Memory controller',   color: '#7f9a72', dyn: 0.35, leak: 0.12, perf: 0,    load: 'mem',  cell: 'phy' },
  io:      { label: 'I/O (USB, PCIe, TB)', color: '#8b8f96', dyn: 0.25, leak: 0.10, perf: 0,    load: 'io',   cell: 'phy' },
  media:   { label: 'Media engine',        color: '#c86f8f', dyn: 0.3,  leak: 0.10, perf: 0,    load: 'gpu',  cell: 'logic' },
  display: { label: 'Display engine',      color: '#b97ab0', dyn: 0.2,  leak: 0.10, perf: 0,    load: 'io',   cell: 'logic' },
  fabric:  { label: 'Fabric / interconnect',color:'#a08770', dyn: 0.3,  leak: 0.12, perf: 0,    load: 'mem',  cell: 'logic' },
  alu:     { label: 'ALU',                 color: '#e0884a', dyn: 0.6,  leak: 0.12, perf: 0.05, load: 'cpu',  cell: 'logic' },
  reg:     { label: 'Register file',       color: '#d9a441', dyn: 0.4,  leak: 0.2,  perf: 0,    load: 'cpu',  cell: 'sram' },
  ctrl:    { label: 'Control unit',        color: '#c9c25a', dyn: 0.4,  leak: 0.12, perf: 0,    load: 'cpu',  cell: 'logic' },
  clock:   { label: 'Clock / PLL',         color: '#5ac9a8', dyn: 0.5,  leak: 0.1,  perf: 0,    load: 'always', cell: 'logic' },
  misc:    { label: 'Other logic',         color: '#8a8073', dyn: 0.2,  leak: 0.1,  perf: 0,    load: 'io',   cell: 'logic' },
};
export const CPU_TYPES = ['score', 'pcore', 'ecore', 'lpe', 'alu'];
export const typeOf = b => TYPES[b.type] || TYPES.misc;

export const WORKLOADS = {
  idle:    { label: 'Idle',          cpu: 0.04, gpu: 0.02, npu: 0,    mem: 0.05, io: 0.05 },
  browse:  { label: 'Browsing',      cpu: 0.22, gpu: 0.12, npu: 0.02, mem: 0.2,  io: 0.2 },
  game:    { label: 'Gaming',        cpu: 0.55, gpu: 0.95, npu: 0.05, mem: 0.7,  io: 0.4 },
  render:  { label: '3D render',     cpu: 1.0,  gpu: 0.35, npu: 0,    mem: 0.8,  io: 0.1 },
  ai:      { label: 'AI model',      cpu: 0.3,  gpu: 0.8,  npu: 1.0,  mem: 1.0,  io: 0.1 },
  stress:  { label: 'Full stress',   cpu: 1.0,  gpu: 1.0,  npu: 1.0,  mem: 1.0,  io: 1.0 },
};

export const COOLING = {
  none:   { label: 'No cooler (bare die)', g: 0.08, amb: 25 },
  passive:{ label: 'Passive (fanless laptop)', g: 0.35, amb: 25 },
  laptop: { label: 'Laptop fan', g: 0.75, amb: 25 },
  prolap: { label: 'Pro laptop (vapor chamber)', g: 1.5, amb: 25 },
  air:    { label: 'Tower air cooler', g: 3.2, amb: 25 },
  liquid: { label: '360 mm liquid', g: 4.6, amb: 25 },
  ln2:    { label: 'Liquid nitrogen', g: 8, amb: -180 },
};
