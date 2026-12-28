// 3D view of the ride. game.js owns the rules; this file only draws them.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const HALF = 5.5;            // half road width, metres
const STEP = 4, SLICES = 62; // road and terrain resolution

const THEMES = [
  { sky: [0x2f6db5, 0xcfe4f4], rock: 0x66758a, snowLine: 0.45, ground: 0xe4ebf2, cliff: 0x78716c, shoulder: 0xc9c4bb, sun: 0xfff4e0, animal: "yak" },
  { sky: [0x0f2a66, 0x9cc6ee], rock: 0x6a5c66, snowLine: 0.55, ground: 0xa68a69, cliff: 0x6e5a50, shoulder: 0x8d7c68, sun: 0xffffff, animal: "yak" },
  { sky: [0x4d86c4, 0xf1d9ae], rock: 0x96704f, snowLine: 0.82, ground: 0xd8b276, cliff: 0x96704e, shoulder: 0xbd9a68, sun: 0xffe2b0, animal: "camel" },
  { sky: [0x26245a, 0xf29a66], rock: 0x7d5468, snowLine: 0.66, ground: 0xa5826a, cliff: 0x705350, shoulder: 0x8a715f, sun: 0xffb27a, animal: "yak", lake: true }
];

// Repeatable value noise so the land scrolls instead of shimmering.
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => noise(x, y) * 0.6 + noise(x * 2.3, y * 2.3) * 0.28 + noise(x * 5.1, y * 5.1) * 0.12;

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, n, shades) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = shades[i % shades.length];
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

// Grey speckle used as a bump map so surfaces catch the light.
function noiseMap(size, grains) {
  const t = canvasTexture(size, size, (g, w, h) => {
    g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, grains, ["#404040", "#c0c0c0", "#606060", "#a0a0a0"]);
  });
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const materials = new Map();
function mat(color, rough = 0.85, metal = 0, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  const key = `${color}-${rough}-${metal}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return materials.get(key);
}
function mesh(geometry, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent?.add(m);
  return m;
}
const box = (g, color, w, h, d, x, y, z, rough, metal) => mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough, metal), x, y, z, g);
const ball = (g, color, r, x, y, z, rough, metal) => mesh(new THREE.SphereGeometry(r, 20, 16), mat(color, rough, metal), x, y, z, g);
// A rounded rod between two points: limbs, forks, pipes.
function rod(g, color, a, b, r, rough, metal) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const m = mesh(new THREE.CapsuleGeometry(r, dir.length(), 4, 10), mat(color, rough, metal), 0, 0, 0, g);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

// A tube bent through the given points: frame rails, exhaust, handlebars.
function tube(g, material, points, r) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return mesh(new THREE.TubeGeometry(curve, 32, r, 12), material, 0, 0, 0, g);
}
// A tapered limb with rounded joints.
function limb(g, material, a, b, r1, r2) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
  const m = mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), 18, 1, true), material, 0, 0, 0, g);
  m.position.copy(from).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh(new THREE.SphereGeometry(r1, 16, 12), material, ...a, g);
  mesh(new THREE.SphereGeometry(r2, 16, 12), material, ...b, g);
}
// A box with soft edges, for luggage and padding.
function soft(g, material, w, h, d, x, y, z, r = 0.04) {
  const shape = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
  shape.absarc(a, b, r, 0, Math.PI / 2);
  shape.absarc(-a, b, r, Math.PI / 2, Math.PI);
  shape.absarc(-a, -b, r, Math.PI, Math.PI * 1.5);
  shape.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d - r, bevelThickness: r / 2, bevelSize: r / 3, bevelSegments: 4, curveSegments: 6 });
  geo.center();
  return mesh(geo, material, x, y, z, g);
}

function buildBike() {
  const root = new THREE.Group(), lean = new THREE.Group(), wheels = [];
  root.add(lean);
  const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const gloss = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
  const weave = noiseMap(128, 2600);
  weave.repeat.set(3, 3);
  const cloth = color => std(color, 0.92, 0, { bumpMap: weave, bumpScale: 0.6 });
  const chrome = std(0xdfe2e6, 0.14, 1), alloy = std(0x8d9198, 0.38, 0.95), black = std(0x141416, 0.55, 0.5);
  const rubber = std(0x0c0c0d, 0.95), leather = std(0x1b1512, 0.7, 0, { bumpMap: weave, bumpScale: 0.4 });
  const paint = gloss(0x0f4a35), jacket = cloth(0xc75410), denim = cloth(0x243250), canvas = cloth(0x4d3a24);
  const lamp = (color, glow) => std(color, 0.25, 0, { emissive: color, emissiveIntensity: glow });

  for (const z of [0.78, -0.82]) {
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.375, z);
    const side = (m) => { m.rotation.y = Math.PI / 2; return m; };
    side(mesh(new THREE.TorusGeometry(0.29, 0.085, 20, 56), rubber, 0, 0, 0, wheel));
    const part = new THREE.Object3D();
    const tread = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.014, 0.028), rubber, 36);
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * Math.PI * 2;
      part.position.set(0, Math.cos(a) * 0.372, Math.sin(a) * 0.372);
      part.rotation.set(a, 0, 0);
      part.updateMatrix();
      tread.setMatrixAt(i, part.matrix);
    }
    wheel.add(tread);
    side(mesh(new THREE.TorusGeometry(0.212, 0.018, 12, 48), chrome, 0, 0, 0, wheel));
    const spokes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0045, 0.0045, 1, 5), chrome, 24), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, from = new THREE.Vector3(i % 2 ? 0.045 : -0.045, 0, 0);
      const dir = new THREE.Vector3(0, Math.cos(a) * 0.21, Math.sin(a) * 0.21).sub(from);
      part.position.copy(from).addScaledVector(dir, 0.5);
      part.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      part.scale.set(1, dir.length(), 1);
      part.updateMatrix();
      spokes.setMatrixAt(i, part.matrix);
    }
    wheel.add(spokes);
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.15, 20), alloy, 0, 0, 0, wheel).rotation.z = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 32), alloy, 0.075, 0, 0, wheel).rotation.z = Math.PI / 2; // brake disc
    lean.add(wheel);
    wheels.push(wheel);
    // mudguard hugging the top of the tyre
    const guard = mesh(new THREE.TorusGeometry(0.425, 0.028, 10, 36, Math.PI * 0.62), paint, 0, 0.375, z, lean);
    guard.rotation.order = "YXZ";
    guard.rotation.set(0, Math.PI / 2, Math.PI * 0.19);
    guard.scale.z = 3;
  }

  for (const s of [-1, 1]) {
    tube(lean, chrome, [[s * 0.12, 0.375, -0.82], [s * 0.11, 0.82, -0.62], [s * 0.1, 1.06, -0.52]], 0.032); // forks
    tube(lean, black, [[s * 0.11, 0.9, -0.52], [s * 0.13, 0.72, -0.1], [s * 0.13, 0.76, 0.4], [s * 0.11, 0.86, 0.95]], 0.026); // frame
    tube(lean, black, [[s * 0.09, 0.9, -0.5], [s * 0.1, 0.45, -0.3], [s * 0.11, 0.4, 0.2], [s * 0.12, 0.72, 0.42]], 0.024);
    tube(lean, alloy, [[s * 0.11, 0.42, 0.18], [s * 0.12, 0.375, 0.78]], 0.028);              // swing arm
    tube(lean, chrome, [[s * 0.14, 0.4, 0.74], [s * 0.16, 0.76, 0.52]], 0.022);              // shock
    for (let i = 0; i < 7; i++) {                                                             // spring
      mesh(new THREE.TorusGeometry(0.038, 0.009, 8, 16), black, s * (0.144 + i * 0.0024), 0.46 + i * 0.039, 0.705 - i * 0.026, lean).rotation.x = 1.0;
    }
    tube(lean, chrome, [[0, 1.08, -0.5], [s * 0.18, 1.12, -0.48], [s * 0.3, 1.17, -0.44], [s * 0.42, 1.14, -0.4]], 0.018);
    limb(lean, rubber, [s * 0.34, 1.163, -0.428], [s * 0.45, 1.135, -0.39], 0.028, 0.028);     // grips
    tube(lean, chrome, [[s * 0.25, 1.17, -0.46], [s * 0.36, 1.3, -0.5]], 0.009);
    mesh(new THREE.SphereGeometry(0.065, 20, 14), chrome, s * 0.37, 1.32, -0.51, lean).scale.set(1.2, 0.75, 0.4);
    mesh(new THREE.SphereGeometry(0.035, 12, 10), lamp(0xff9a1a, 0.6), s * 0.19, 0.84, 1.02, lean);  // indicators
    tube(lean, black, [[s * 0.1, 0.84, 0.98], [s * 0.19, 0.84, 1.02]], 0.012);
    soft(lean, canvas, 0.19, 0.31, 0.46, s * 0.29, 0.66, 0.56, 0.05);                          // saddlebags
    soft(lean, leather, 0.21, 0.07, 0.48, s * 0.29, 0.83, 0.56, 0.02);
    for (const dz of [-0.12, 0.14]) soft(lean, black, 0.215, 0.24, 0.035, s * 0.29, 0.72, 0.56 + dz, 0.01);
    tube(lean, black, [[s * 0.2, 0.86, 0.3], [s * 0.41, 0.86, 0.42], [s * 0.41, 0.6, 0.82], [s * 0.14, 0.8, 0.92]], 0.012); // rack
  }

  // engine with cooling fins
  soft(lean, black, 0.28, 0.2, 0.42, 0, 0.46, -0.02, 0.08);
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 32), chrome, s * 0.16, 0.46, 0.05, lean).rotation.z = Math.PI / 2;
  for (let i = 0; i < 8; i++) mesh(new THREE.CylinderGeometry(0.135 - i * 0.004, 0.135 - i * 0.004, 0.014, 28), alloy, 0, 0.58 + i * 0.028, -0.12, lean).scale.z = 1.25;

  // teardrop tank, stepped seat, tail
  const tank = mesh(new THREE.LatheGeometry([[0.001, -0.34], [0.09, -0.31], [0.17, -0.18], [0.2, 0], [0.165, 0.16], [0.09, 0.3], [0.001, 0.34]]
    .map(p => new THREE.Vector2(...p)), 36), paint, 0, 0.93, -0.22, lean);
  tank.rotation.x = Math.PI / 2 - 0.08;
  tank.scale.set(1.08, 1, 0.82);
  mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.03, 24), chrome, 0, 1.095, -0.28, lean);
  soft(lean, leather, 0.27, 0.1, 0.46, 0, 0.9, 0.22, 0.045);
  soft(lean, leather, 0.23, 0.1, 0.3, 0, 0.94, 0.6, 0.045);
  soft(lean, paint, 0.22, 0.11, 0.34, 0, 0.83, 0.76, 0.05);
  soft(lean, chrome, 0.19, 0.09, 0.035, 0, 0.92, 0.95, 0.02);
  soft(lean, lamp(0xff1a10, 1.6), 0.15, 0.055, 0.03, 0, 0.92, 0.975, 0.012);
  const plate = canvasTexture(256, 128, g => {
    g.fillStyle = "#f4f4f4"; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = "#111"; g.lineWidth = 8; g.strokeRect(6, 6, 244, 116);
    g.fillStyle = "#111"; g.textAlign = "center"; g.font = "700 44px Arial";
    g.fillText("LADAKH", 128, 56); g.fillText("JC 2024", 128, 106);
  });
  mesh(new THREE.PlaneGeometry(0.25, 0.125), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 }), 0, 0.77, 1.175, lean);
  soft(lean, gloss(0x9c1f18), 0.1, 0.3, 0.24, 0.45, 0.72, 0.56, 0.03);                        // jerrycan
  tube(lean, chrome, [[-0.1, 0.62, -0.28], [-0.22, 0.3, -0.2], [-0.23, 0.32, 0.35], [-0.25, 0.4, 0.62]], 0.032); // exhaust
  limb(lean, chrome, [-0.25, 0.4, 0.6], [-0.27, 0.47, 1.16], 0.062, 0.075);
  mesh(new THREE.CircleGeometry(0.052, 24), rubber, -0.2715, 0.475, 1.237, lean);
  // headlamp and screen
  mesh(new THREE.SphereGeometry(0.12, 28, 20), black, 0, 0.99, -0.7, lean);
  mesh(new THREE.CircleGeometry(0.095, 28), lamp(0xfff3cc, 0.9), 0, 0.99, -0.825, lean).rotation.y = Math.PI;
  const screen = mesh(new THREE.SphereGeometry(0.22, 24, 16, Math.PI * 1.2, Math.PI * 0.6, Math.PI * 0.18, Math.PI * 0.3),
    new THREE.MeshPhysicalMaterial({ color: 0x9db8c8, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), 0, 1.02, -0.5, lean);
  screen.castShadow = false;

  // rider: hips, tapered torso, jointed limbs, full-face helmet
  mesh(new THREE.SphereGeometry(0.17, 24, 16), denim, 0, 1.02, 0.25, lean).scale.set(1.05, 0.75, 0.95);
  const torso = mesh(new THREE.LatheGeometry([[0.001, 0], [0.14, 0.02], [0.145, 0.14], [0.185, 0.3], [0.21, 0.43], [0.17, 0.52], [0.065, 0.57], [0.001, 0.58]]
    .map(p => new THREE.Vector2(...p)), 32), jacket, 0, 1.0, 0.24, lean);
  torso.rotation.x = -0.45;
  torso.scale.z = 0.72;
  soft(lean, canvas, 0.25, 0.27, 0.13, 0, 1.28, 0.33, 0.06).rotation.x = -0.45;               // backpack
  soft(lean, black, 0.2, 0.09, 0.14, 0, 1.23, 0.36, 0.03).rotation.x = -0.45;
  soft(lean, std(0xdfe6ee, 0.15, 0.9), 0.2, 0.022, 0.015, 0, 1.33, 0.385, 0.005).rotation.x = -0.45;
  for (const s of [-1, 1]) {
    limb(lean, jacket, [s * 0.19, 1.43, 0.04], [s * 0.34, 1.23, -0.11], 0.085, 0.062);
    limb(lean, jacket, [s * 0.34, 1.23, -0.11], [s * 0.37, 1.17, -0.35], 0.062, 0.045);
    mesh(new THREE.SphereGeometry(0.055, 18, 14), leather, s * 0.385, 1.16, -0.41, lean).scale.set(1.15, 0.85, 1.2);
    limb(lean, denim, [s * 0.11, 1.0, 0.24], [s * 0.24, 0.87, -0.17], 0.105, 0.075);
    limb(lean, denim, [s * 0.24, 0.87, -0.17], [s * 0.25, 0.47, -0.05], 0.072, 0.055);
    limb(lean, leather, [s * 0.25, 0.5, -0.05], [s * 0.25, 0.34, -0.03], 0.068, 0.062);       // boots
    soft(lean, leather, 0.11, 0.09, 0.25, s * 0.25, 0.32, -0.09, 0.04);
  }
  limb(lean, black, [0, 1.52, -0.02], [0, 1.62, -0.05], 0.06, 0.055);
  mesh(new THREE.SphereGeometry(0.17, 40, 30), gloss(0xe9e9ec), 0, 1.71, -0.07, lean).scale.set(1, 1, 1.12);
  mesh(new THREE.SphereGeometry(0.174, 32, 20, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.34, Math.PI * 0.27), std(0x0a1622, 0.05, 1), 0, 1.71, -0.07, lean).scale.set(1, 1, 1.12);
  const stripe = mesh(new THREE.TorusGeometry(0.171, 0.012, 8, 40, Math.PI), gloss(0xc75410), 0, 1.71, -0.07, lean);
  stripe.rotation.y = Math.PI / 2;
  stripe.scale.set(1.12, 1, 2.5);

  const flame = mesh(new THREE.ConeGeometry(0.075, 1, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    -0.27, 0.475, 1.7, lean);
  flame.rotation.x = Math.PI / 2;
  flame.castShadow = false;
  return { root, lean, wheels, flames: [flame] };
}

function yak() {
  const g = new THREE.Group(), fur = 0x2b1f19;
  ball(g, fur, 0.75, 0, 1.15, 0, 1).scale.set(1.35, 0.95, 0.9);
  ball(g, fur, 0.45, -0.35, 1.55, 0, 1);
  ball(g, fur, 0.36, 1.05, 1.35, 0, 1);
  ball(g, 0x6b584a, 0.18, 1.36, 1.24, 0, 1);
  for (const s of [-1, 1]) rod(g, 0xded2b8, [1.05, 1.62, s * 0.2], [1.2, 1.98, s * 0.52], 0.055, 0.5);
  for (const x of [-0.6, 0.55]) for (const z of [-0.3, 0.3]) rod(g, fur, [x, 0.9, z], [x, 0.14, z], 0.13, 1);
  rod(g, fur, [-1, 1.3, 0], [-1.25, 0.6, 0], 0.11, 1);
  return g;
}
function camel() {
  const g = new THREE.Group(), coat = 0xa9743f;
  ball(g, coat, 0.6, 0, 1.55, 0, 1).scale.set(1.45, 0.85, 0.75);
  for (const x of [-0.35, 0.35]) ball(g, coat, 0.3, x, 2.05, 0, 1).scale.set(0.9, 1.25, 0.85);
  rod(g, coat, [0.65, 1.65, 0], [1.25, 2.35, 0], 0.16, 1);
  ball(g, coat, 0.22, 1.35, 2.45, 0, 1).scale.set(1.3, 0.85, 0.85);
  for (const x of [-0.55, 0.5]) for (const z of [-0.25, 0.25]) rod(g, coat, [x, 1.3, z], [x, 0.1, z], 0.09, 1);
  return g;
}
const truckArt = canvasTexture(256, 192, g => {
  g.fillStyle = "#b8481f"; g.fillRect(0, 0, 256, 192);
  g.fillStyle = "#e0a91e"; g.fillRect(0, 0, 256, 30);
  g.fillStyle = "#1d6e60"; g.fillRect(16, 108, 224, 46);
  g.fillStyle = "#fff"; g.font = "700 30px Arial"; g.textAlign = "center";
  g.fillText("HORN PLEASE", 128, 80); g.fillText("OK · TATA", 128, 141);
  speckle(g, 256, 192, 900, ["#0003", "#fff2"]);
});
function truck() {
  const g = new THREE.Group();
  const side = mat(0xa5421e), back = new THREE.MeshStandardMaterial({ map: truckArt });
  mesh(new THREE.BoxGeometry(2.3, 1.9, 3.4), [side, side, side, side, back, side], 0, 1.85, 0.4, g);
  box(g, 0x1f5f8b, 2.2, 1.5, 1.3, 0, 1.55, -2);
  box(g, 0x9fc4dc, 1.9, 0.55, 0.05, 0, 1.9, -2.68, 0.1, 0.8);
  box(g, 0x1b1b1d, 2.3, 0.22, 0.2, 0, 0.75, 2.15);
  for (const x of [-1, 1]) {
    mesh(new THREE.BoxGeometry(0.2, 0.14, 0.05), mat(0xff3020, 0.4, 0, { emissive: 0xaa1000 }), x * 0.8, 0.75, 2.27, g);
    for (const z of [-1.9, 1.3]) mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 18), mat(0x111111, 0.95), x * 1.02, 0.5, z, g).rotation.z = Math.PI / 2;
  }
  return g;
}
function lumpyRock(size, color = 0x716a63) {
  const geo = new THREE.IcosahedronGeometry(size, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const s = 0.72 + hash(Math.round(p.getX(i) * 20), Math.round(p.getY(i) * 20 + p.getZ(i) * 7)) * 0.55;
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat(color, 0.98, 0, { flatShading: true }));
}
function rock() {
  const g = new THREE.Group(), m = lumpyRock(0.85);
  m.position.y = 0.45; m.scale.y = 0.75; m.castShadow = true;
  g.add(m);
  return g;
}
const stripes = canvasTexture(128, 128, g => {
  g.fillStyle = "#f2b807"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#161616"; g.lineWidth = 22;
  for (const x of [-64, 0, 64, 128]) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 64, 64); g.lineTo(x + 128, 128); g.stroke(); }
});
function ramp() {
  const g = new THREE.Group();
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(3.2, 0), new THREE.Vector2(3.2, 0.95)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
  geo.translate(-1.6, 0, -1.5);
  mesh(geo, mat(0x6d6f75, 0.7, 0.4), 0, 0, 0, g).rotation.y = Math.PI / 2; // rises away from the rider
  const top = mesh(new THREE.PlaneGeometry(3, 3.34), new THREE.MeshStandardMaterial({ map: stripes }), 0, 0.5, 0, g);
  top.rotation.x = -Math.PI / 2 + Math.atan(0.95 / 3.2);
  return g;
}
function milestone(tag) {
  const g = new THREE.Group();
  box(g, 0xf4f4f0, 1.5, 1.2, 0.45, 0, 1.0, 0, 0.7);
  const cap = mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.45, 28, 1, false, -Math.PI / 2, Math.PI),
    mat(0xffc21a, 0.6, 0, { emissive: 0x7a5200 }), 0, 1.6, 0, g);
  cap.rotation.x = -Math.PI / 2;
  const face = canvasTexture(256, 128, c => {
    c.fillStyle = "#f4f4f0"; c.fillRect(0, 0, 256, 128);
    c.fillStyle = "#10142a"; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = "700 52px Arial"; c.fillText(tag, 128, 66, 236);
  });
  mesh(new THREE.PlaneGeometry(1.42, 0.71), new THREE.MeshBasicMaterial({ map: face }), 0, 1.15, 0.24, g);
  const ring = mesh(new THREE.TorusGeometry(1.35, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.8 }), 0, 1.3, 0, g);
  g.userData.ring = ring;
  return g;
}
function flagPole() {
  const g = new THREE.Group();
  rod(g, 0x5b4636, [0, 0, 0], [0, 4.2, 0], 0.07);
  [0x2b6cd4, 0xf2f2f2, 0xd63a3a, 0x2e9e5b, 0xf2c230].forEach((c, i) => {
    const f = mesh(new THREE.PlaneGeometry(0.55, 0.65), mat(c, 0.9, 0, { side: THREE.DoubleSide }), 0.4 + i * 0.62, 3.85 - i * 0.2, 0, g);
    f.userData.flag = i;
  });
  return g;
}
function chorten() {
  const g = new THREE.Group();
  box(g, 0xebe5d8, 2.4, 0.8, 2.4, 0, 0.4, 0);
  box(g, 0xe2dbca, 1.7, 0.5, 1.7, 0, 1.05, 0);
  ball(g, 0xf6f2e8, 0.75, 0, 1.85, 0);
  mesh(new THREE.ConeGeometry(0.3, 1.3, 12), mat(0xd9a22a, 0.3, 0.8), 0, 3.05, 0, g);
  return g;
}

export function createScene(canvas, curveAt, stripLead) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1500);
  scene.fog = new THREE.Fog(0xcfe4f4, 140, 1150);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 low; varying vec3 p; void main(){ float h = clamp(normalize(p).y * 2.6, 0.0, 1.0); gl_FragColor = vec4(mix(low, top, pow(h, 0.7)), 1.0); \n#include <colorspace_fragment>\n }"
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat));

  const hemi = new THREE.HemisphereLight(0xdcebff, 0x6b5a48, 0.7);
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 22, bottom: -14, far: 90 });
  scene.add(hemi, sun, sun.target);

  // Reflections for paint and chrome come from the same sky.
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  const envGround = new THREE.MeshBasicMaterial({ color: 0x6b5f52 });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), skyMat));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(90, 32), envGround);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -8;
  envScene.add(floor);
  let envTarget = null;

  // Open ground beyond the road strips, out to the foot of the ranges.
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900), new THREE.MeshStandardMaterial({ roughness: 1 }));
  plain.rotation.x = -Math.PI / 2; plain.position.set(0, -9, -520);
  scene.add(plain);

  const puff = canvasTexture(512, 256, (g, w, h) => {
    for (let i = 0; i < 90; i++) {
      const x = w * (0.15 + Math.random() * 0.7), y = h * (0.62 - Math.random() * 0.3 * Math.sin(x / w * Math.PI)), r = 18 + Math.random() * 46;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,0.32)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const cloudMat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Sprite(cloudMat);
    c.position.set(-640 + i * 160 + hash(i, 1) * 90, 170 + hash(i, 2) * 130, -760);
    c.scale.set(190 + hash(i, 3) * 170, 70 + hash(i, 4) * 40, 1);
    scene.add(c);
  }

  /* ribbons: meshes rebuilt each frame so they follow the bends */
  function ribbon(columns, material) {
    const geo = new THREE.BufferGeometry(), cols = columns.length, index = [];
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SLICES * cols * 3), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(SLICES * cols * 2), 2));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(SLICES * cols * 3).fill(1), 3));
    for (let r = 0; r < SLICES - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + cols;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    geo.setIndex(index);
    const m = new THREE.Mesh(geo, material);
    m.frustumCulled = false; m.receiveShadow = true;
    scene.add(m);
    return { geo, columns };
  }

  const asphalt = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = "#3b3c41"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 16000, ["#2c2d31", "#4a4b51", "#57585d", "#323337"]);
    g.fillStyle = "#1f202322"; g.fillRect(w * 0.26, 0, 46, h); g.fillRect(w * 0.66, 0, 46, h); // tyre tracks
    g.fillStyle = "#e9e9e4"; g.fillRect(18, 0, 10, h); g.fillRect(w - 28, 0, 10, h);
    g.fillStyle = "#f2b81e"; g.fillRect(w / 2 - 6, 0, 12, h * 0.55);
  });
  const grit = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#e8e8e8"; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, ["#bdbdbd", "#ffffff", "#d0d0d0", "#a9a9a9"]);
  });
  asphalt.wrapS = asphalt.wrapT = grit.wrapS = grit.wrapT = THREE.RepeatWrapping;

  const relief = noiseMap(256, 7000);
  const surface = (map, bumpScale = 1.4) => new THREE.MeshStandardMaterial({ map, bumpMap: relief, bumpScale, roughness: 0.93, vertexColors: true, side: THREE.DoubleSide });
  const roadMat = surface(asphalt, 0.6);
  roadMat.envMapIntensity = 0.15;
  roadMat.color.set(0xfff1e0);
  const road = ribbon([-HALF, 0, HALF], roadMat);
  const shoulderMat = surface(grit), groundMat = surface(grit);
  const shoulders = [ribbon([-HALF - 2.2, -HALF], shoulderMat), ribbon([HALF, HALF + 2.2], shoulderMat)];
  const land = [
    ribbon([-150, -120, -95, -76, -60, -48, -38, -30, -24, -19, -14, -10.5, -HALF - 2.2], groundMat),
    ribbon([HALF + 2.2, 10.5, 14, 19, 24, 30, 38, 48, 60, 76, 95, 120, 150], groundMat)
  ];
  const water = ribbon([13, 40, 90, 260], new THREE.MeshStandardMaterial({ color: 0x1596ae, roughness: 0.12, metalness: 0.55, side: THREE.DoubleSide }));
  const waterMesh = scene.children[scene.children.length - 1];

  /* distant ranges: real 3D ridges with snow settling on the gentler slopes */
  const ranges = [];
  [[-250, 36, 0], [-370, 88, 1], [-520, 160, 2]].forEach(([z, height, layer]) => {
    const geo = new THREE.PlaneGeometry(2000, 180, 280, 28);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, envMapIntensity: 0.4 }));
    m.position.z = z - 90;
    scene.add(m);
    ranges.push({ m, height, layer });
  });
  // Folded noise gives sharp crests and gullies.
  function ridged(x, y) {
    let sum = 0, amp = 0.55, f = 1;
    for (let i = 0; i < 5; i++) {
      const n = 1 - Math.abs(noise(x * f, y * f) * 2 - 1);
      sum += n * n * amp;
      amp *= 0.5; f *= 2.15;
    }
    return sum;
  }
  function shapeRanges(theme) {
    const rockColor = new THREE.Color(theme.rock), dark = rockColor.clone().multiplyScalar(0.62);
    const snow = new THREE.Color(0xf2f6fc), c = new THREE.Color();
    for (const { m, height, layer } of ranges) {
      const p = m.geometry.attributes.position, col = m.geometry.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), u = (p.getZ(i) + 90) / 180;
        const envelope = Math.sin(Math.min(1, Math.max(0, 1 - Math.abs(u - 0.5) * 2)) * Math.PI / 2);
        const peak = 0.35 + 1.1 * fbm(x / 210 + layer * 5, layer * 3.1);
        p.setY(i, height * envelope * (peak * 0.55 + ridged(x / 95 + layer * 11, p.getZ(i) / 80) * 0.75) - 9);
      }
      p.needsUpdate = true;
      m.geometry.computeVertexNormals();
      const normal = m.geometry.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), flat = normal.getY(i);
        c.copy(dark).lerp(rockColor, noise(x / 17, y / 5 + z / 30));       // strata
        const line = height * theme.snowLine + (fbm(x / 22, z / 22) - 0.5) * height * 0.45;
        const cover = Math.min(1, Math.max(0, (y - line) / (height * 0.12))) * Math.min(1, Math.max(0, (flat - 0.38) * 4));
        c.lerp(snow, cover);
        col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    }
  }

  /* roadside stones */
  const stones = new THREE.InstancedMesh(lumpyRock(0.6).geometry, mat(0x8a8078, 1, 0, { flatShading: true }), 150);
  stones.frustumCulled = false; stones.castShadow = true;
  scene.add(stones);
  const dummy = new THREE.Object3D();

  const flags = Array.from({ length: 6 }, flagPole), chortens = Array.from({ length: 3 }, chorten);
  scene.add(...flags, ...chortens);

  const bike = buildBike();
  scene.add(bike.root);

  const dustMat = new THREE.PointsMaterial({ color: 0xd9cbb4, size: 0.09, transparent: true, opacity: 0.55, depthWrite: false });
  const dustGeo = new THREE.BufferGeometry();
  const dust = Array.from({ length: 90 }, () => ({ x: 0, y: -9, z: 0, life: 0 }));
  dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dust.length * 3), 3));
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  scene.add(dustPoints);

  let theme = THEMES[0];
  const flatColor = new THREE.Color(), cliffColor = new THREE.Color(), groundTint = new THREE.Color();
  const live = new Map();
  let drift = 0;

  // Free the buffers of anything that has left the road.
  function discard(group) {
    scene.remove(group);
    group.traverse(o => {
      o.geometry?.dispose();
      for (const material of [o.material].flat()) {
        const map = material?.map;
        if (map && map !== truckArt && map !== stripes) { map.dispose(); material.dispose(); }
      }
    });
  }

  function stage(i) {
    theme = THEMES[i];
    skyMat.uniforms.top.value.set(theme.sky[0]);
    skyMat.uniforms.low.value.set(theme.sky[1]);
    scene.fog.color.set(theme.sky[1]);
    sun.color.set(theme.sun);
    shoulderMat.color.set(theme.shoulder);
    flatColor.set(theme.ground);
    cliffColor.set(theme.cliff);
    plain.material.color.set(theme.ground).multiplyScalar(0.92);
    envGround.color.set(theme.ground).multiplyScalar(0.6);
    envTarget?.dispose();
    envTarget = pmrem.fromScene(envScene, 0.02);
    scene.environment = envTarget.texture;
    waterMesh.visible = !!theme.lake;
    shapeRanges(theme);
    for (const m of live.values()) discard(m);
    live.clear();
  }

  let ratio = Math.min(devicePixelRatio || 1, 1.25), slow = 0, average = 1 / 60, ridden = 0;
  function adapt(dt) {
    if (!dt || (ridden += dt) < 4) return; // ignore the warm-up
    average += (dt - average) * 0.05;
    slow = average > 1 / 34 ? slow + dt : 0;
    if (slow < 2.5) return;
    slow = 0; average = 1 / 60;
    if (ratio > 0.8) { ratio = Math.max(0.8, ratio - 0.35); renderer.setPixelRatio(ratio); }
  }

  function resize(w, h) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render(s, time, dt, calm) {
    adapt(dt);
    const travelled = s.pos / 100;           // metres
    const base = travelled - (travelled % STEP) - STEP * 3;

    // Sideways position of the road centre, relative to the bike.
    const centres = [0];
    let slope = 0, off = 0;
    for (let k = 1; k <= SLICES + 2; k++) {
      slope += curveAt(s.pos + stripLead + k * STEP * 100) * 0.0017 * STEP;
      off += slope * STEP;
      centres.push(off);
    }
    const centre = dz => {
      if (dz <= 0) return 0;
      const i = Math.min(centres.length - 2, Math.floor(dz / STEP)), f = dz / STEP - i;
      return centres[i] + (centres[i + 1] - centres[i]) * f;
    };

    const fill = (r, height, shade, uScale, vScale) => {
      const p = r.geo.attributes.position, uv = r.geo.attributes.uv, col = r.geo.attributes.color;
      for (let row = 0; row < SLICES; row++) {
        const d = base + row * STEP, dz = d - travelled, mid = centre(dz);
        r.columns.forEach((x, c) => {
          const i = row * r.columns.length + c;
          p.setXYZ(i, mid + x, height(x, d), -dz);
          uv.setXY(i, uScale ? x / uScale : c / (r.columns.length - 1), d / vScale);
          if (shade) { const t = shade(x, d); col.setXYZ(i, t.r, t.g, t.b); }
        });
      }
      p.needsUpdate = uv.needsUpdate = col.needsUpdate = true;
      r.geo.computeVertexNormals();
    };
    const hills = (x, d) => {
      const out = Math.abs(x) - HALF - 2.2;
      if (out <= 0) return -0.03;
      if (theme.lake && x > 0) return -0.03 - Math.min(out * 0.18, 2.4);
      return -0.03 + (fbm(x / 26 + 7, d / 34) - 0.32) * Math.min(out * 0.42, 34) + (noise(x / 5, d / 5) - 0.5) * Math.min(out * 0.12, 1.6);
    };
    fill(road, () => 0, null, 0, 9);
    for (const r of shoulders) fill(r, () => -0.02, null, 3, 3);
    const tint = (x, d) => {
      const here = hills(x, d), steep = (Math.abs(hills(x + 3, d) - here) + Math.abs(hills(x, d + 3) - here)) / 3;
      groundTint.copy(flatColor).lerp(cliffColor, Math.min(1, Math.max(0, (steep - 0.18) * 3 + (fbm(x / 7, d / 9) - 0.6) * 1.6)));
      return groundTint.multiplyScalar(0.8 + fbm(x / 11, d / 15) * 0.42);
    };
    for (const r of land) fill(r, hills, tint, 9, 9);
    fill(water, () => -0.7, null, 20, 20);

    // Stones and roadside landmarks are pinned to fixed distances along the route.
    const first = Math.floor(travelled / 3);
    for (let n = 0; n < stones.count; n++) {
      const k = first + Math.floor(n / 2) - 3, side = n % 2 ? 1 : -1;
      const x = side * (HALF + 2 + hash(k, n % 2) ** 2 * 16), d = k * 3, dz = d - travelled;
      const size = 0.15 + hash(k * 3, side) ** 3 * 1.2;
      dummy.position.set(centre(dz) + x, hills(x, d) + size * 0.15, -dz);
      dummy.rotation.set(hash(k, 4) * 3, hash(k, 5) * 6, 0);
      dummy.scale.setScalar(theme.lake && side > 0 && x > 13 ? 0 : size);
      dummy.updateMatrix();
      stones.setMatrixAt(n, dummy.matrix);
    }
    stones.instanceMatrix.needsUpdate = true;
    const pin = (list, spacing, offset) => list.forEach((o, n) => {
      const k = Math.floor(travelled / spacing) + n, side = theme.lake ? -1 : k % 2 ? 1 : -1;
      const d = k * spacing, dz = d - travelled, x = side * offset;
      o.position.set(centre(dz) + x, hills(x, d), -dz);
      o.scale.x = list === flags && side > 0 ? -1 : 1;
    });
    pin(flags, 34, HALF + 3);
    pin(chortens, 130, HALF + 9);
    for (const f of flags) for (const c of f.children) if (c.userData.flag !== undefined && !calm) c.rotation.y = Math.sin(time / 130 + c.userData.flag + f.position.z) * 0.6;

    // Milestones, traffic, animals and ramps.
    const wanted = new Set([...s.items, ...s.obstacles]);
    for (const [o, m] of live) if (!wanted.has(o)) { discard(m); live.delete(o); }
    for (const o of wanted) {
      const dz = (o.d - s.pos - stripLead) / 100;
      let m = live.get(o);
      if (dz < -7 || dz > 220) { if (m) m.visible = false; continue; }
      if (!m) {
        m = o.item ? milestone(o.item.tag) : ({ truck, rock, ramp, yak, camel })[o.kind]();
        if (o.kind === "yak" || o.kind === "camel") m.rotation.y = o.x > 0 ? Math.PI : 0;
        scene.add(m);
        live.set(o, m);
      }
      m.visible = true;
      m.position.set(centre(dz) + o.x * HALF, 0, -dz);
      if (m.userData.ring) m.userData.ring.rotation.y = time / 350;
    }

    // Bike, flames and dust.
    const x = s.x * HALF, shaking = !calm && (s.hurt > 1 || s.boosting || Math.abs(s.x) > 1.05);
    bike.root.position.set(x, s.air, 0);
    bike.root.rotation.x = s.air > 0 ? Math.max(-0.3, Math.min(0.3, s.lift * 0.025)) : 0;
    bike.lean.rotation.z = -s.lean * 1.5;
    bike.root.visible = !(s.hurt && Math.floor(time / 90) % 2);
    for (const w of bike.wheels) w.rotation.x -= s.speed / 100 * dt / 0.36 * 0.35;
    for (const f of bike.flames) {
      f.visible = s.boosting;
      const len = 0.8 + Math.random() * 0.9;
      f.scale.y = len; f.position.z = 1.24 + len / 2;
    }
    const kicking = s.air === 0 && s.speed > 2500;
    const p = dustGeo.attributes.position;
    dust.forEach((d, i) => {
      d.life -= dt;
      if (d.life <= 0 && kicking && Math.abs(s.x) > 1 && Math.random() < 0.6) Object.assign(d, { x: x + (Math.random() - 0.5) * 0.4, y: 0.15, z: 0.9, life: 0.5 });
      d.z += s.speed / 100 * dt * 0.25; d.y += dt * 0.8; d.x += (Math.random() - 0.5) * dt * 3;
      p.setXYZ(i, d.x, d.life > 0 ? d.y : -9, d.z);
    });
    p.needsUpdate = true;

    drift += curveAt(s.pos) * s.speed * dt * 0.00012;
    for (const { m, layer } of ranges) m.position.x = -Math.sin(drift / 9) * (40 + layer * 25) - x * (0.3 + layer * 0.2);

    // Chase camera.
    const fov = (s.boosting && !calm ? 82 : 62) + (camera.aspect < 0.8 ? 10 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 5 || 1);
    camera.updateProjectionMatrix();
    const jitter = shaking ? 0.04 : 0;
    camera.position.set(x * 0.92 + (Math.random() - 0.5) * jitter, 2.55 + s.air * 0.6 + (Math.random() - 0.5) * jitter, 4.6);
    camera.lookAt(x * 0.75 + centre(36) * 0.4, 1.15 + s.air * 0.45, -11);
    if (!calm) camera.rotateZ(-s.lean * 0.18);
    sun.position.set(x + 14, 24, 10);
    sun.target.position.set(x, 0, -8);
    renderer.render(scene, camera);
  }

  stage(0);
  // Build the shaders up front so the first seconds of the ride don't stutter.
  const warm = [yak(), camel(), truck(), rock(), ramp(), milestone("READY")];
  scene.add(...warm);
  renderer.compile(scene, camera);
  warm.forEach(discard);
  return { stage, resize, render };
}
