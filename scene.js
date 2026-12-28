// 3D view of the ride. game.js owns the rules; this file only draws them.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const HALF = 5.5;            // half road width, metres
const STEP = 4, SLICES = 62; // road and terrain resolution

const THEMES = [
  { sky: [0x2f6db5, 0xcfe4f4], rock: 0x66758a, snowLine: 0.45, ground: 0xdde5ec, shoulder: 0xc9c4bb, sun: 0xfff4e0, animal: "yak" },
  { sky: [0x0f2a66, 0x9cc6ee], rock: 0x6a5c66, snowLine: 0.55, ground: 0xa38b6d, shoulder: 0x8d7c68, sun: 0xffffff, animal: "yak" },
  { sky: [0x4d86c4, 0xf1d9ae], rock: 0x96704f, snowLine: 0.82, ground: 0xd2ab6e, shoulder: 0xbd9a68, sun: 0xffe2b0, animal: "camel" },
  { sky: [0x26245a, 0xf29a66], rock: 0x7d5468, snowLine: 0.66, ground: 0x9c7c68, shoulder: 0x8a715f, sun: 0xffb27a, animal: "yak", lake: true }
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

function buildBike() {
  const root = new THREE.Group(), lean = new THREE.Group(), wheels = [];
  root.add(lean);
  for (const z of [0.78, -0.82]) {
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.36, z);
    mesh(new THREE.TorusGeometry(0.29, 0.085, 12, 30), mat(0x121212, 0.95), 0, 0, 0, wheel).rotation.y = Math.PI / 2;
    for (let i = 0; i < 6; i++) box(wheel, 0x9a9da3, 0.02, 0.46, 0.025, 0, 0, 0, 0.3, 0.9).rotation.x = i * Math.PI / 6;
    lean.add(wheel);
    wheels.push(wheel);
    rod(lean, 0x777b82, [0.12, 0.36, z], [0.1, 0.92, z * 0.62], 0.03, 0.3, 0.9);
    rod(lean, 0x777b82, [-0.12, 0.36, z], [-0.1, 0.92, z * 0.62], 0.03, 0.3, 0.9);
  }
  box(lean, 0x26272b, 0.32, 0.34, 0.6, 0, 0.55, -0.05, 0.4, 0.7);             // engine
  ball(lean, 0x1f4d3a, 0.24, 0, 0.93, -0.28, 0.25, 0.6).scale.set(0.95, 0.8, 1.5); // tank
  box(lean, 0x17171a, 0.3, 0.12, 0.72, 0, 0.9, 0.24);                          // seat
  box(lean, 0x1f4d3a, 0.26, 0.12, 0.3, 0, 0.82, 0.72, 0.3, 0.5);               // tail
  mesh(new THREE.BoxGeometry(0.16, 0.08, 0.04), mat(0xff2a1a, 0.4, 0, { emissive: 0xff1500, emissiveIntensity: 1.4 }), 0, 0.95, 0.89, lean);
  const plate = canvasTexture(128, 64, g => {
    g.fillStyle = "#f2f2f2"; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "#111"; g.font = "700 30px Arial"; g.textAlign = "center"; g.fillText("JC 2024", 64, 43);
  });
  mesh(new THREE.PlaneGeometry(0.28, 0.14), new THREE.MeshBasicMaterial({ map: plate }), 0, 0.82, 1.14, lean);
  for (const side of [-1, 1]) {
    box(lean, 0x5b4129, 0.18, 0.3, 0.46, side * 0.27, 0.66, 0.55, 0.95);       // saddlebags
    box(lean, 0x2e1f12, 0.19, 0.05, 0.47, side * 0.27, 0.76, 0.55);
    rod(lean, 0x2b2b30, [side * 0.12, 0.98, -0.55], [side * 0.4, 1.1, -0.45], 0.025, 0.4, 0.8); // handlebar
    ball(lean, 0x8f9298, 0.05, side * 0.42, 1.24, -0.52, 0.2, 1);              // mirror
  }
  box(lean, 0xb3261e, 0.1, 0.28, 0.24, 0.42, 0.7, 0.55, 0.5);                  // jerrycan
  rod(lean, 0xb9bcc2, [-0.2, 0.42, -0.1], [-0.24, 0.45, 0.95], 0.065, 0.25, 1); // exhaust
  ball(lean, 0xfff3cc, 0.11, 0, 0.98, -0.72);                                  // headlight

  // rider
  rod(lean, 0x23262f, [0, 1.02, 0.22], [0, 1.45, 0], 0.19);                    // torso
  rod(lean, 0xd9661c, [0, 1.2, 0.17], [0, 1.45, 0.04], 0.195);                 // jacket
  box(lean, 0xdfe6ee, 0.36, 0.035, 0.03, 0, 1.34, 0.29, 0.2, 0.8);             // reflective strip
  box(lean, 0x3b2a1b, 0.26, 0.28, 0.14, 0, 1.3, 0.3);                          // backpack
  for (const side of [-1, 1]) {
    rod(lean, 0xd9661c, [side * 0.2, 1.46, 0], [side * 0.34, 1.24, -0.2], 0.075);
    rod(lean, 0x23262f, [side * 0.34, 1.24, -0.2], [side * 0.36, 1.1, -0.46], 0.06);
    ball(lean, 0x101012, 0.065, side * 0.36, 1.1, -0.47);
    rod(lean, 0x2a3348, [side * 0.12, 0.99, 0.25], [side * 0.26, 0.82, -0.18], 0.095);
    rod(lean, 0x2a3348, [side * 0.26, 0.82, -0.18], [side * 0.27, 0.4, -0.02], 0.075);
    box(lean, 0x1a120c, 0.12, 0.12, 0.26, side * 0.27, 0.34, -0.06);
  }
  ball(lean, 0xeeeeee, 0.19, 0, 1.73, -0.06, 0.15, 0.3);                       // helmet
  mesh(new THREE.TorusGeometry(0.188, 0.022, 8, 30), mat(0xd9661c, 0.3), 0, 1.73, -0.06, lean).rotation.y = Math.PI / 2;

  const flames = [-0.24].map(x => {
    const f = mesh(new THREE.ConeGeometry(0.11, 1, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x55ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      x, 0.45, 1.5, lean);
    f.rotation.x = Math.PI / 2;
    f.castShadow = false;
    return f;
  });
  return { root, lean, wheels, flames };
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
  scene.fog = new THREE.Fog(0xcfe4f4, 70, 620);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 low; varying vec3 p; void main(){ float h = clamp(normalize(p).y * 2.6, 0.0, 1.0); gl_FragColor = vec4(mix(low, top, pow(h, 0.7)), 1.0); \n#include <colorspace_fragment>\n }"
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat));

  const hemi = new THREE.HemisphereLight(0xdcebff, 0x6b5a48, 1.3);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 22, bottom: -14, far: 90 });
  scene.add(hemi, sun, sun.target);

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

  const surface = map => new THREE.MeshStandardMaterial({ map, roughness: 0.95, vertexColors: true, side: THREE.DoubleSide });
  const road = ribbon([-HALF, 0, HALF], surface(asphalt));
  const shoulderMat = surface(grit), groundMat = surface(grit);
  const shoulders = [ribbon([-HALF - 2.2, -HALF], shoulderMat), ribbon([HALF, HALF + 2.2], shoulderMat)];
  const land = [
    ribbon([-150, -95, -60, -38, -24, -14, -HALF - 2.2], groundMat),
    ribbon([HALF + 2.2, 14, 24, 38, 60, 95, 150], groundMat)
  ];
  const water = ribbon([13, 40, 90, 260], new THREE.MeshStandardMaterial({ color: 0x1596ae, roughness: 0.12, metalness: 0.55, side: THREE.DoubleSide }));
  const waterMesh = scene.children[scene.children.length - 1];

  /* distant ranges */
  const ranges = [];
  [[-330, 48, 0], [-450, 92, 1], [-600, 145, 2]].forEach(([z, height, layer]) => {
    const geo = new THREE.PlaneGeometry(1800, 1, 220, 12);
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    m.position.z = z;
    scene.add(m);
    ranges.push({ m, height, layer });
  });
  function shapeRanges(theme) {
    const rockColor = new THREE.Color(theme.rock), snow = new THREE.Color(0xf4f7fb), c = new THREE.Color();
    for (const { m, height, layer } of ranges) {
      const p = m.geometry.attributes.position, col = m.geometry.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), row = Math.floor(i / 221), up = 1 - row / 12;
        const ridge = height * (0.25 + 1.25 * fbm(x / 130 + layer * 9, layer * 3));
        const y = ridge * up + (up > 0 ? (fbm(x / 22, row * 1.7 + layer) - 0.5) * height * 0.22 * up : 0);
        p.setY(i, y - 6);
        p.setZ(i, (1 - up) * height * 0.9 + (fbm(x / 35, row + layer * 5) - 0.5) * 40);
        const snowy = y > height * theme.snowLine + (noise(x / 14, row) - 0.5) * height * 0.3;
        c.copy(snowy ? snow : rockColor).offsetHSL(0, 0, (noise(x / 9, row * 3) - 0.5) * 0.09);
        col.setXYZ(i, c.r, c.g, c.b);
      }
      p.needsUpdate = col.needsUpdate = true;
      m.geometry.computeVertexNormals();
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
  const live = new Map();
  let drift = 0;

  function stage(i) {
    theme = THEMES[i];
    skyMat.uniforms.top.value.set(theme.sky[0]);
    skyMat.uniforms.low.value.set(theme.sky[1]);
    scene.fog.color.set(theme.sky[1]);
    sun.color.set(theme.sun);
    shoulderMat.color.set(theme.shoulder);
    groundMat.color.set(theme.ground);
    waterMesh.visible = !!theme.lake;
    shapeRanges(theme);
    for (const m of live.values()) scene.remove(m);
    live.clear();
  }

  function resize(w, h) {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function render(s, time, dt, calm) {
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
          if (shade) { const v = shade(x, d); col.setXYZ(i, v, v, v); }
        });
      }
      p.needsUpdate = uv.needsUpdate = col.needsUpdate = true;
      r.geo.computeVertexNormals();
    };
    const hills = (x, d) => {
      const out = Math.abs(x) - HALF - 2.2;
      if (out <= 0) return -0.03;
      if (theme.lake && x > 0) return -0.03 - Math.min(out * 0.18, 2.4);
      return -0.03 + (fbm(x / 26 + 7, d / 34) - 0.32) * Math.min(out * 0.42, 34);
    };
    fill(road, () => 0, null, 0, 9);
    for (const r of shoulders) fill(r, () => -0.02, null, 3, 3);
    for (const r of land) fill(r, hills, (x, d) => 0.72 + fbm(x / 11, d / 15) * 0.55, 9, 9);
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
    for (const [o, m] of live) if (!wanted.has(o)) { scene.remove(m); live.delete(o); }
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
      f.scale.y = len; f.position.z = 0.95 + len / 2;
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
  return { stage, resize, render };
}
