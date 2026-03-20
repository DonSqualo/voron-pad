// VORON PAD — Ghost in the Shell / Mittens x-ray aesthetic
// Gamepad-driven Klipper/Moonraker controller

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ─── Work envelope (mm) ────────────────────────────────────────

const ENV = { x: 210, y: 90, z: 70 };

// ─── Renderer (Mittens-style: Z-up, black, additive) ──────────

const canvas = document.getElementById('main-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x000a04, 1);

const scene = new THREE.Scene();

// Faint fog for depth
scene.fog = new THREE.FogExp2(0x000a04, 0.002);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
camera.up.set(0, 0, 1);
camera.position.set(-220, -300, 220);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(ENV.x / 2, ENV.y / 2, 70);
controls.update();

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ─── Mittens X-ray shader material ────────────────────────────

function createXrayMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      fresnelPower: { value: 2.0 },
      baseColor: { value: color },
    },
    vertexShader: `
      varying vec3 vViewPosition;
      varying vec3 vWorldPosition;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = -mvPosition.xyz;
        vWorldPosition = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float fresnelPower;
      uniform vec3 baseColor;
      varying vec3 vViewPosition;
      varying vec3 vWorldPosition;
      void main() {
        vec3 viewDir = normalize(vViewPosition);
        vec3 dx = dFdx(vWorldPosition);
        vec3 dy = dFdy(vWorldPosition);
        vec3 normal = normalize(cross(dy, dx));
        if (dot(normal, viewDir) < 0.0) normal = -normal;
        float fresnel = pow(1.0 - abs(dot(viewDir, normal)), fresnelPower);
        float opacity = 0.02 + fresnel * 0.4;
        gl_FragColor = vec4(baseColor, opacity);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ─── Build envelope + gantry ───────────────────────────────────
//
// Machine geometry:
//   Tank (work volume): 210 x 90 x 70 mm  (Z=0 at bottom, Z=70 at top)
//   X rail: single axis at Z=140, Y=0, spanning X=0..210
//   X sled: moves along X rail
//   Z tower: hangs from sled, travels Z=70..140 (top of tank to rail)
//   L-piece: vertical arm 70mm from Z carriage down to probe Z,
//            horizontal arm 90mm from Y=0 out to probe Y
//   Probe: at tip of Y arm, inside the tank
//
// For probe at (px, py, pz):
//   X sled at (px, 0, 140)
//   Z carriage bottom at (px, 0, pz+70)
//   L bend at (px, 0, pz)
//   Probe at (px, py, pz)

const RAIL_Z = 140; // X rail height
const L_VERT = 70;  // L-piece vertical arm length

// Dynamic gantry lines
let lineZTower: THREE.Line;    // sled down to Z carriage
let lineLVert: THREE.Line;     // L vertical arm
let lineLHoriz: THREE.Line;    // L horizontal arm (Y)

const gantryMat = new THREE.LineBasicMaterial({ color: 0x556677, transparent: true, opacity: 0.7 });
const gantryMatBright = new THREE.LineBasicMaterial({ color: 0x7799aa, transparent: true, opacity: 0.9 });
const gantryMatL = new THREE.LineBasicMaterial({ color: 0x6688aa, transparent: true, opacity: 0.8 });

function makeGantryLine(mat: THREE.LineBasicMaterial): THREE.Line {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const l = new THREE.Line(g, mat);
  scene.add(l);
  return l;
}

function setLine(line: THREE.Line, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) {
  const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setXYZ(0, x1, y1, z1);
  pos.setXYZ(1, x2, y2, z2);
  pos.needsUpdate = true;
}

// X-ray sled block (moves along X rail)
const sledGroup = new THREE.Group();
scene.add(sledGroup);

// X-ray Z carriage block (moves up/down on Z tower)
const zCarriageGroup = new THREE.Group();
scene.add(zCarriageGroup);

// X-ray probe head
const probeGroup = new THREE.Group();
scene.add(probeGroup);

function buildScene() {
  const { x, y, z } = ENV;
  const cx = x / 2, cy = y / 2, cz = z / 2;

  // --- Tank wireframe (neutral) ---
  const boxGeo = new THREE.BoxGeometry(x, y, z);
  const edgeGeo = new THREE.EdgesGeometry(boxGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x333333, transparent: true, opacity: 0.4 });
  const edges = new THREE.LineSegments(edgeGeo, edgeMat);
  edges.position.set(cx, cy, cz);
  scene.add(edges);

  // Tank label
  addTextSprite('TANK', cx, cy, -8, 0x333333, 10);

  // Floor grid
  const gridMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.4 });
  const gridMaj = new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.5 });
  for (let gy = 0; gy <= y; gy += 5) {
    const pts = [new THREE.Vector3(0, gy, 0), new THREE.Vector3(x, gy, 0)];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gy % 10 === 0 ? gridMaj : gridMat));
  }
  for (let gx = 0; gx <= x; gx += 5) {
    const pts = [new THREE.Vector3(gx, 0, 0), new THREE.Vector3(gx, y, 0)];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gx % 10 === 0 ? gridMaj : gridMat));
  }

  // Axis lines
  const axLen = 25;
  ([[1, 0, 0, 0xff3333], [0, 1, 0, 0x33ff33], [0, 0, 1, 0x3399ff]] as [number, number, number, number][]).forEach(([dx, dy, dz, c]) => {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx * axLen, dy * axLen, dz * axLen),
    ]);
    scene.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.7 })));
  });

  // Tick marks
  const tc = 0x444444;
  for (let tx = 0; tx <= x; tx += 10) {
    if (tx % 50 === 0 || tx === x) addTextSprite(`${tx}`, tx, -6, 0, tc, 9);
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(tx, 0, 0), new THREE.Vector3(tx, 0, tx % 50 === 0 ? -3 : -1.5),
    ]), new THREE.LineBasicMaterial({ color: tc })));
  }
  for (let ty = 0; ty <= y; ty += 10) {
    if (ty % 50 === 0 || ty === y) addTextSprite(`${ty}`, -6, ty, 0, tc, 9);
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, ty, 0), new THREE.Vector3(0, ty, ty % 50 === 0 ? -3 : -1.5),
    ]), new THREE.LineBasicMaterial({ color: tc })));
  }
  for (let tz = 0; tz <= z; tz += 10) {
    if (tz % 50 === 0 || tz === z) addTextSprite(`${tz}`, -6, -6, tz, tc, 9);
  }

  // Axis labels
  addTextSprite('X mm', cx, -14, 0, 0xff3333, 11);
  addTextSprite('Y mm', -14, cy, 0, 0x33ff33, 11);
  addTextSprite('Z mm', -14, 0, cz, 0x3399ff, 11);

  // Dimension labels
  addTextSprite(`${x}mm`, cx, y + 8, 0, 0x555555, 11);
  addTextSprite(`${y}mm`, x + 8, cy, 0, 0x555555, 11);
  addTextSprite(`${z}mm`, x + 8, 0, cz, 0x555555, 11);

  addTextSprite('[0,0,0]', 0, 0, -8, 0x333333, 8);
  addTextSprite(`[${x},${y},${z}]`, x, y, z + 6, 0x333333, 8);

  // --- Static gantry: X rail at Z=140, Y=0 ---
  const railMat = new THREE.LineBasicMaterial({ color: 0x556677, transparent: true, opacity: 0.6 });
  // X rail (thick-ish: draw two parallel lines for visual width)
  const railOffsets = [-1.5, 1.5];
  railOffsets.forEach(dy => {
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, dy, RAIL_Z), new THREE.Vector3(x, dy, RAIL_Z),
    ]), railMat));
  });

  // Support posts: two at each end of X rail down to tank top
  const postMat = new THREE.LineBasicMaterial({ color: 0x334455, transparent: true, opacity: 0.35 });
  [[0, 0], [x, 0]].forEach(([px, py]) => {
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(px, py, z), new THREE.Vector3(px, py, RAIL_Z),
    ]), postMat));
  });

  // Rail labels
  addTextSprite('X RAIL', cx, 0, RAIL_Z + 5, 0x445566, 9);

  // --- Dynamic gantry parts ---
  lineZTower = makeGantryLine(gantryMatBright);
  lineLVert = makeGantryLine(gantryMatL);
  lineLHoriz = makeGantryLine(gantryMatL);

  // X-ray sled block on rail
  const sledGeo = new THREE.BoxGeometry(12, 8, 6);
  sledGroup.add(new THREE.Mesh(sledGeo, createXrayMaterial(new THREE.Color(0x4488aa))));

  // X-ray Z carriage block
  const zCarGeo = new THREE.BoxGeometry(8, 6, 10);
  zCarriageGroup.add(new THREE.Mesh(zCarGeo, createXrayMaterial(new THREE.Color(0x5599bb))));

  // X-ray L-piece joint block (at the bend)
  const lJointGeo = new THREE.BoxGeometry(6, 6, 6);
  probeGroup.add(new THREE.Mesh(lJointGeo, createXrayMaterial(new THREE.Color(0x5599bb))));

  // Probe head (small cylinder at tip)
  const probeGeo = new THREE.CylinderGeometry(2, 1, 8, 8);
  probeGeo.rotateX(Math.PI / 2);
  const probeMesh = new THREE.Mesh(probeGeo, createXrayMaterial(new THREE.Color(0x66bbdd)));
  probeMesh.name = 'probe-tip';
  scene.add(probeMesh);
}

function updateGantry(px: number, py: number, pz: number) {
  // X sled at (px, 0, RAIL_Z)
  sledGroup.position.set(px, 0, RAIL_Z);

  // Z tower: from sled (px, 0, RAIL_Z) down to Z carriage (px, 0, pz + L_VERT)
  const zCarZ = pz + L_VERT;
  setLine(lineZTower, px, 0, RAIL_Z, px, 0, zCarZ);

  // Z carriage block at (px, 0, zCarZ)
  zCarriageGroup.position.set(px, 0, zCarZ);

  // L vertical arm: from Z carriage (px, 0, zCarZ) down to bend (px, 0, pz)
  setLine(lineLVert, px, 0, zCarZ, px, 0, pz);

  // L horizontal arm: from bend (px, 0, pz) out to probe (px, py, pz)
  setLine(lineLHoriz, px, 0, pz, px, py, pz);

  // L joint block at the bend
  probeGroup.position.set(px, 0, pz);

  // Probe head at tip
  const probeTip = scene.getObjectByName('probe-tip') as THREE.Mesh;
  if (probeTip) probeTip.position.set(px, py, pz);
}

function addTextSprite(text: string, x: number, y: number, z: number, color: number, fontSize: number = 12) {
  const cnv = document.createElement('canvas');
  const scale = 2;
  cnv.width = text.length * fontSize * scale;
  cnv.height = fontSize * 2.5 * scale;
  const ctx = cnv.getContext('2d')!;
  ctx.font = `${fontSize * scale}px "Share Tech Mono", "Courier New", monospace`;
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cnv.width / 2, cnv.height / 2);

  const tex = new THREE.CanvasTexture(cnv);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(x, y, z);
  const aspect = cnv.width / cnv.height;
  const spriteH = fontSize * 0.5;
  sprite.scale.set(spriteH * aspect, spriteH, 1);
  scene.add(sprite);
}

// ─── Tool position marker ──────────────────────────────────────

const toolGroup = new THREE.Group();
scene.add(toolGroup);

// Core sphere (bright glow)
const toolSphere = new THREE.Mesh(
  new THREE.SphereGeometry(2, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.95 })
);
toolGroup.add(toolSphere);

// Outer glow sphere
const toolGlow = new THREE.Mesh(
  new THREE.SphereGeometry(4, 16, 16),
  new THREE.MeshBasicMaterial({
    color: 0x00ff88, transparent: true, opacity: 0.15,
    blending: THREE.AdditiveBlending, depthWrite: false,
  })
);
toolGroup.add(toolGlow);

// Crosshair rings (GITS-style reticle)
function makeReticleRing(radius: number, opacity: number): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const m = new THREE.LineBasicMaterial({
    color: 0x00ff88, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  return new THREE.Line(g, m);
}

const reticle1 = makeReticleRing(5, 0.4);
const reticle2 = makeReticleRing(8, 0.15);
toolGroup.add(reticle1);
toolGroup.add(reticle2);

// Crosshair lines
const crossMat = new THREE.LineBasicMaterial({
  color: 0x00ff88, transparent: true, opacity: 0.25,
  blending: THREE.AdditiveBlending, depthWrite: false,
});
[-1, 1].forEach(dir => {
  const h = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(dir * 5, 0, 0), new THREE.Vector3(dir * 12, 0, 0)
  ]);
  toolGroup.add(new THREE.Line(h, crossMat));
  const v = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, dir * 5, 0), new THREE.Vector3(0, dir * 12, 0)
  ]);
  toolGroup.add(new THREE.Line(v, crossMat));
});

// Projection lines (dashed, down to each plane)
const dashMat = new THREE.LineDashedMaterial({
  color: 0x00ff88, dashSize: 2, gapSize: 2,
  transparent: true, opacity: 0.2,
});

function makeProjLine(): THREE.Line {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const l = new THREE.Line(g, dashMat);
  l.computeLineDistances();
  scene.add(l);
  return l;
}

const projZ = makeProjLine();
const projX = makeProjLine();
const projY = makeProjLine();

// Shadow cross on floor
const shadowCross = new THREE.Group();
const sCrossMat = new THREE.LineBasicMaterial({
  color: 0x00ff88, transparent: true, opacity: 0.15,
  blending: THREE.AdditiveBlending, depthWrite: false,
});
[-1, 1].forEach(d => {
  const lx = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(d * 3, 0, 0.1), new THREE.Vector3(d * 8, 0, 0.1),
  ]);
  shadowCross.add(new THREE.Line(lx, sCrossMat));
  const ly = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, d * 3, 0.1), new THREE.Vector3(0, d * 8, 0.1),
  ]);
  shadowCross.add(new THREE.Line(ly, sCrossMat));
});
scene.add(shadowCross);

// Trail
const TRAIL_MAX = 300;
const trailPositions = new Float32Array(TRAIL_MAX * 3);
let trailLen = 0;
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
trailGeo.setDrawRange(0, 0);
const trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
  color: 0x00ff88, transparent: true, opacity: 0.12,
  blending: THREE.AdditiveBlending, depthWrite: false,
}));
scene.add(trailLine);
let lastTrailPos = new THREE.Vector3(-999, -999, -999);

function updateToolViz(px: number, py: number, pz: number) {
  toolGroup.position.set(px, py, pz);

  // Reticles face camera
  reticle1.lookAt(camera.position);
  reticle2.lookAt(camera.position);

  // Pulse
  const t = performance.now() * 0.003;
  const pulse = 0.5 + 0.5 * Math.sin(t);
  (toolGlow.material as THREE.MeshBasicMaterial).opacity = 0.1 + pulse * 0.15;
  toolGlow.scale.setScalar(1 + pulse * 0.4);
  reticle2.rotation.z = t * 0.3;

  // Projections
  updateProjLine(projZ, px, py, pz, px, py, 0);
  updateProjLine(projX, px, py, pz, 0, py, pz);
  updateProjLine(projY, px, py, pz, px, 0, pz);

  // Shadow
  shadowCross.position.set(px, py, 0);

  // Gantry
  updateGantry(px, py, pz);

  // Trail
  const cur = new THREE.Vector3(px, py, pz);
  if (cur.distanceTo(lastTrailPos) > 0.3) {
    if (trailLen >= TRAIL_MAX) {
      trailPositions.copyWithin(0, 3);
      trailLen = TRAIL_MAX - 1;
    }
    const i = trailLen * 3;
    trailPositions[i] = px;
    trailPositions[i + 1] = py;
    trailPositions[i + 2] = pz;
    trailLen++;
    trailGeo.setDrawRange(0, trailLen);
    (trailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    lastTrailPos.copy(cur);
  }
}

function updateProjLine(line: THREE.Line, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) {
  const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setXYZ(0, x1, y1, z1);
  pos.setXYZ(1, x2, y2, z2);
  pos.needsUpdate = true;
  line.computeLineDistances();
}

buildScene();

// ─── Moonraker API ─────────────────────────────────────────────

const MOONRAKER_WS = `ws://${location.host}/moonraker/websocket`;
const MOONRAKER_HTTP = `/moonraker`;

const state = {
  connected: false,
  position: [0, 0, 0] as [number, number, number],
  hotend_temp: 0, hotend_target: 0,
  bed_temp: 0, bed_target: 0,
  print_state: 'standby',
  homed: false,
};

let ws: WebSocket | null = null;
let rpcId = 0;
const pendingRpc = new Map<number, (result: any) => void>();

function connectMoonraker() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  log('info', 'LINK: connecting to Moonraker...');
  ws = new WebSocket(MOONRAKER_WS);

  ws.onopen = () => {
    state.connected = true;
    log('info', 'LINK: online');
    updateConnectionUI();
    const objs = {
      objects: {
        toolhead: ['position', 'homed_axes'],
        extruder: ['temperature', 'target'],
        heater_bed: ['temperature', 'target'],
        print_stats: ['state'],
      },
    };
    rpcCall('printer.objects.subscribe', objs);
    rpcCall('printer.objects.query', objs).then(r => { if (r?.status) applyStatus(r.status); });
  };

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined && pendingRpc.has(msg.id)) {
        pendingRpc.get(msg.id)!(msg.result);
        pendingRpc.delete(msg.id);
        return;
      }
      if (msg.method === 'notify_status_update' && msg.params?.[0]) applyStatus(msg.params[0]);
    } catch (_) {}
  };

  ws.onclose = () => {
    state.connected = false;
    updateConnectionUI();
    log('err', 'LINK: lost, retry 2s');
    setTimeout(connectMoonraker, 2000);
  };
  ws.onerror = () => {};
}

function rpcCall(method: string, params: any = {}): Promise<any> {
  return new Promise(resolve => {
    if (!ws || ws.readyState !== WebSocket.OPEN) { resolve(null); return; }
    const id = ++rpcId;
    pendingRpc.set(id, resolve);
    ws.send(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
  });
}

function applyStatus(s: any) {
  if (s.toolhead?.position) state.position = [s.toolhead.position[0], s.toolhead.position[1], s.toolhead.position[2]];
  if (s.toolhead?.homed_axes !== undefined) state.homed = s.toolhead.homed_axes === 'xyz';
  if (s.extruder?.temperature !== undefined) state.hotend_temp = s.extruder.temperature;
  if (s.extruder?.target !== undefined) state.hotend_target = s.extruder.target;
  if (s.heater_bed?.temperature !== undefined) state.bed_temp = s.heater_bed.temperature;
  if (s.heater_bed?.target !== undefined) state.bed_target = s.heater_bed.target;
  if (s.print_stats?.state !== undefined) state.print_state = s.print_stats.state;
}

// ─── Gcode ─────────────────────────────────────────────────────

async function sendGcode(cmd: string) {
  log('cmd', `> ${cmd}`);
  try {
    const r = await fetch(`${MOONRAKER_HTTP}/printer/gcode/script?script=${encodeURIComponent(cmd)}`, { method: 'POST' });
    if (!r.ok) log('err', `GCODE ERR: ${r.status}`);
  } catch (e: any) { log('err', `GCODE FAIL: ${e.message}`); }
}

async function emergencyStop() {
  log('err', '>>> EMERGENCY STOP <<<');
  try { await fetch(`${MOONRAKER_HTTP}/printer/emergency_stop`, { method: 'POST' }); }
  catch (e: any) { log('err', `ESTOP FAIL: ${e.message}`); }
}

(window as any).voronPad = { sendGcode, emergencyStop };

// ─── Gamepad ───────────────────────────────────────────────────

const DEADZONE = 0.12;
const BASE_JOG_SPEED = 20; // mm/s
const BASE_JOG_STEP = 0.5; // mm
const Z_SCALE = 0.3;
const EXTRUDE_STEP = 1; // mm

const gp = {
  connected: false, name: '',
  lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0,
  buttons: [] as boolean[],
  prevButtons: [] as boolean[],
};

let bHoldStart = 0;
const ESTOP_HOLD_MS = 1500;

function dz(v: number): number {
  if (Math.abs(v) < DEADZONE) return 0;
  const s = v > 0 ? 1 : -1;
  return s * ((Math.abs(v) - DEADZONE) / (1 - DEADZONE));
}

function pollGamepad() {
  let pad: Gamepad | null = null;
  for (const g of navigator.getGamepads()) { if (g?.connected) { pad = g; break; } }
  if (!pad) { if (gp.connected) { gp.connected = false; gp.name = ''; log('info', 'INPUT: disconnected'); } return; }
  if (!gp.connected) { gp.connected = true; gp.name = pad.id; log('info', `INPUT: ${pad.id}`); }
  gp.prevButtons = [...gp.buttons];
  gp.lx = dz(pad.axes[0] ?? 0); gp.ly = dz(pad.axes[1] ?? 0);
  gp.rx = dz(pad.axes[2] ?? 0); gp.ry = dz(pad.axes[3] ?? 0);
  gp.lt = pad.buttons[6]?.value ?? 0; gp.rt = pad.buttons[7]?.value ?? 0;
  gp.buttons = pad.buttons.map(b => b.pressed);
}

function bp(i: number): boolean { return gp.buttons[i] && !gp.prevButtons[i]; }

// ─── Jog throttle ──────────────────────────────────────────────

let lastJogTime = 0;
const JOG_MS = 100;
let pJog: { x: number; y: number; z: number } | null = null;

function qJog(dx: number, dy: number, dz: number) {
  if (pJog) { pJog.x += dx; pJog.y += dy; pJog.z += dz; } else { pJog = { x: dx, y: dy, z: dz }; }
}

function flushJog(now: number) {
  if (!pJog || now - lastJogTime < JOG_MS) return;
  const { x, y, z } = pJog; pJog = null; lastJogTime = now;
  if (Math.abs(x) < 0.001 && Math.abs(y) < 0.001 && Math.abs(z) < 0.001) return;
  const spd = jogSpeed() * BASE_JOG_SPEED * 60;
  const p: string[] = [];
  if (Math.abs(x) > 0.001) p.push(`X${x.toFixed(3)}`);
  if (Math.abs(y) > 0.001) p.push(`Y${y.toFixed(3)}`);
  if (Math.abs(z) > 0.001) p.push(`Z${z.toFixed(3)}`);
  if (p.length) { sendGcode('G91'); sendGcode(`G1 ${p.join(' ')} F${spd.toFixed(0)}`); sendGcode('G90'); }
}

function jogSpeed(): number {
  return (1 - gp.lt * 0.9) * (1 + gp.rt * 9);
}

// ─── Input ─────────────────────────────────────────────────────

let lastBumper = 0;

function processInput(now: number) {
  pollGamepad();
  if (!gp.connected) return;
  const s = jogSpeed(), dt = 1 / 60;

  if (gp.lx || gp.ly) qJog(gp.lx * BASE_JOG_STEP * s * dt * 60, -gp.ly * BASE_JOG_STEP * s * dt * 60, 0);
  if (gp.ry) qJog(0, 0, -gp.ry * BASE_JOG_STEP * Z_SCALE * s * dt * 60);

  if (bp(12)) sendGcode('G28 Y');
  if (bp(13)) sendGcode('G28 Z');
  if (bp(14)) sendGcode('G28 X');
  if (bp(15)) sendGcode('G28 X Y Z');
  if (bp(0)) sendGcode('G28');

  if (gp.buttons[1]) {
    if (!bHoldStart) bHoldStart = now;
    if (now - bHoldStart > ESTOP_HOLD_MS) { emergencyStop(); bHoldStart = 0; }
  } else bHoldStart = 0;

  if (bp(2)) sendGcode(state.print_state === 'paused' ? 'RESUME' : 'PAUSE');
  if (bp(3) && (state.print_state === 'printing' || state.print_state === 'paused')) sendGcode('CANCEL_PRINT');

  if (now - lastBumper > 300) {
    if (gp.buttons[4]) { sendGcode('M83'); sendGcode(`G1 E-${EXTRUDE_STEP} F300`); lastBumper = now; }
    if (gp.buttons[5]) { sendGcode('M83'); sendGcode(`G1 E${EXTRUDE_STEP} F300`); lastBumper = now; }
  }

  if (bp(9)) sendGcode('QUAD_GANTRY_LEVEL');
  flushJog(now);
}

// ─── HUD ───────────────────────────────────────────────────────

const el = {
  conn: document.getElementById('conn-status')!,
  gpad: document.getElementById('gamepad-status')!,
  pstate: document.getElementById('printer-state')!,
  px: document.getElementById('pos-x')!, py: document.getElementById('pos-y')!, pz: document.getElementById('pos-z')!,
  th: document.getElementById('temp-hotend')!, tht: document.getElementById('target-hotend')!,
  tb: document.getElementById('temp-bed')!, tbt: document.getElementById('target-bed')!,
  spd: document.getElementById('jog-speed')!,
  dl: document.getElementById('dot-left')! as HTMLDivElement,
  dr: document.getElementById('dot-right')! as HTMLDivElement,
  logW: document.getElementById('log-window')!,
  estop: document.getElementById('btn-estop')! as HTMLButtonElement,
};

function updateConnectionUI() {
  el.conn.textContent = state.connected ? 'LINK: ONLINE' : 'LINK: OFFLINE';
  el.conn.className = state.connected ? 'connected' : 'disconnected';
}

function updateUI() {
  el.px.textContent = state.position[0].toFixed(3).padStart(9);
  el.py.textContent = state.position[1].toFixed(3).padStart(9);
  el.pz.textContent = state.position[2].toFixed(3).padStart(9);

  el.th.textContent = state.hotend_temp.toFixed(1);
  el.tht.textContent = ` / ${state.hotend_target.toFixed(0)}`;
  el.tb.textContent = state.bed_temp.toFixed(1);
  el.tbt.textContent = ` / ${state.bed_target.toFixed(0)}`;

  el.pstate.textContent = `STATUS: ${state.print_state.toUpperCase()}`;

  el.gpad.textContent = gp.connected ? `INPUT: ${gp.name.substring(0, 24)}` : 'INPUT: ---';
  el.gpad.className = gp.connected ? 'gamepad-active' : '';

  el.spd.textContent = `${jogSpeed().toFixed(1)}x`;

  const r = 22;
  el.dl.style.transform = `translate(calc(-50% + ${gp.lx * r}px), calc(-50% + ${gp.ly * r}px))`;
  el.dr.style.transform = `translate(calc(-50% + ${gp.rx * r}px), calc(-50% + ${gp.ry * r}px))`;

  if (bHoldStart && gp.buttons[1]) {
    const p = Math.min(1, (performance.now() - bHoldStart) / ESTOP_HOLD_MS);
    el.estop.style.background = `linear-gradient(90deg, rgba(255,0,0,0.5) ${p * 100}%, transparent ${p * 100}%)`;
  } else el.estop.style.background = '';
}

// ─── Log ───────────────────────────────────────────────────────

function log(type: 'cmd' | 'err' | 'info', msg: string) {
  const d = document.createElement('div');
  d.className = `log-line ${type}`;
  d.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  el.logW.appendChild(d);
  while (el.logW.children.length > 25) el.logW.removeChild(el.logW.firstChild!);
  el.logW.scrollTop = el.logW.scrollHeight;
}

// ─── Render ────────────────────────────────────────────────────

function loop() {
  const now = performance.now();
  processInput(now);
  updateUI();
  updateToolViz(state.position[0], state.position[1], state.position[2]);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

// ─── Init ──────────────────────────────────────────────────────

connectMoonraker();
requestAnimationFrame(loop);
log('info', '// VORON//PAD initialized');
log('info', `// envelope: ${ENV.x}mm x ${ENV.y}mm x ${ENV.z}mm`);
log('info', '// awaiting link + input...');
