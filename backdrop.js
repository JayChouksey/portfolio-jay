// Distant landscape, painted once per stage into a canvas: eroded peaks with sunlight,
// cast shadows, snow and haze. Painting it once costs nothing while riding.

export const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y) => noise(x, y) * 0.6 + noise(x * 2.3, y * 2.3) * 0.28 + noise(x * 5.1, y * 5.1) * 0.12;

const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const rgb = hex => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Sharp crests with branching gullies: each octave is weighted by the one before.
function ridged(x, y) {
  let sum = 0, amp = 0.5, f = 1, weight = 1;
  for (let i = 0; i < 6; i++) {
    let n = 1 - Math.abs(noise(x * f + i * 17.3, y * f + i * 9.1) * 2 - 1);
    n *= n * weight;
    weight = clamp(n * 2);
    sum += n * amp;
    amp *= 0.52; f *= 2.1;
  }
  return sum;
}

const W = 3072, H = 448, F = 702;                // canvas size and focal length in pixels
const NX = 1150, NZ = 340, X0 = -3600, Z0 = 520; // height grid
const DX = 7200 / (NX - 1), DZ = 3.2;

export function paintBackdrop(theme) {
  const height = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) {
    const z = Z0 + j * DZ;
    const rise = clamp((z - 620) / 620);
    const amp = 55 + 350 * rise * rise * (3 - 2 * rise);
    for (let i = 0; i < NX; i++) {
      const x = X0 + i * DX;
      const wx = x + (fbm(x / 260, z / 260) - 0.5) * 220, wz = z + (fbm(x / 240 + 31, z / 240) - 0.5) * 220;
      height[j * NX + i] = amp * ridged(wx / 520, wz / 420) * (0.45 + 1.1 * fbm(x / 900 + 3, z / 900));
    }
  }

  const rock = rgb(theme.rock), ground = rgb(theme.ground), haze = rgb(theme.sky[1]), sun = rgb(theme.sun);
  const warm = mix(rock, ground, 0.55), cold = rock.map(v => v * 0.6), snow = [240, 245, 252];
  const skyLight = mix(rgb(theme.sky[0]), [200, 210, 230], 0.55);
  const lx = -0.72, ly = 0.5, lz = -0.48, lineY = theme.snowLine * 260;
  const colour = new Float32Array(NX * NZ * 3);
  for (let j = 0; j < NZ; j++) {
    const z = Z0 + j * DZ;
    let shade = -1e9;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = X0 + i * DX, h = height[k];
      const gx = (height[k + (i < NX - 1 ? 1 : 0)] - height[k - (i > 0 ? 1 : 0)]) / (2 * DX);
      const gz = (height[k + (j < NZ - 1 ? NX : 0)] - height[k - (j > 0 ? NX : 0)]) / (2 * DZ);
      const inv = 1 / Math.hypot(gx, 1, gz), ny = inv;
      shade = Math.max(shade - DX * ly / -lx, h);                 // shadow thrown by peaks to the left
      const lit = shade > h + 6 ? 0.12 : 1;
      const diffuse = Math.max(0, (-gx * lx + ly - gz * lz) * inv) * lit;

      let c = mix(cold, warm, clamp((fbm(x / 130, h / 26 + z / 300) - 0.3) * 2.2)); // rock strata
      const line = lineY + (fbm(x / 70, z / 70) - 0.5) * 190;
      const cover = clamp((h - line) / 45) * clamp((ny - 0.34 + (noise(x / 14, z / 14) - 0.5) * 0.35) * 4);
      c = mix(c, snow, cover);
      const far = clamp((z - Z0) / 1300) * 0.62 + clamp(1 - h / 190) * 0.3;
      for (let n = 0; n < 3; n++) {
        const light = c[n] * (0.5 * skyLight[n] / 235 + 0.95 * diffuse * sun[n] / 255);
        colour[k * 3 + n] = light + (haze[n] - light) * far;
      }
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d"), image = g.createImageData(W, H), out = image.data;
  const prev = [0, 0, 0], next = [0, 0, 0];
  for (let sx = 0; sx < W; sx++) {
    const slope = (sx - W / 2) / F;
    let top = H, first = true;
    for (let j = 0; j < NZ; j++) {
      const z = Z0 + j * DZ, fx = (slope * z - X0) / DX, i = fx | 0, t = fx - i, k = j * NX + i;
      const h = height[k] + (height[k + 1] - height[k]) * t;
      const py = Math.max(0, H - 6 - h * F / z);
      for (let n = 0; n < 3; n++) next[n] = colour[k * 3 + n] + (colour[k * 3 + 3 + n] - colour[k * 3 + n]) * t;
      if (first) { prev[0] = next[0]; prev[1] = next[1]; prev[2] = next[2]; first = false; }
      if (py < top) {
        const from = Math.ceil(top) - 1, to = Math.floor(py);
        for (let y = from; y >= to; y--) {
          const p = (y * W + sx) * 4, s = clamp((top - y) / (top - py));
          const grain = 0.93 + 0.14 * noise(sx * 0.45, y * 0.45);
          for (let n = 0; n < 3; n++) out[p + n] = (prev[n] + (next[n] - prev[n]) * s) * grain;
          out[p + 3] = y === to ? 255 * (1 - (py - to)) : 255; // smooth skyline
        }
        top = py;
      }
      prev[0] = next[0]; prev[1] = next[1]; prev[2] = next[2];
    }
    for (let y = H - 6; y < H; y++) {
      const p = (y * W + sx) * 4;
      out[p] = haze[0]; out[p + 1] = haze[1]; out[p + 2] = haze[2]; out[p + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);

  // Wind-drawn clouds behind the peaks.
  const small = document.createElement("canvas");
  small.width = 768; small.height = 112;
  const sg = small.getContext("2d"), clouds = sg.createImageData(768, 112);
  for (let y = 0; y < 112; y++) for (let x = 0; x < 768; x++) {
    const p = (y * 768 + x) * 4;
    const density = fbm(x / 70 + fbm(x / 30, y / 12), y / 16);
    const band = Math.sin(Math.min(1, y / 70) * Math.PI);
    const tone = mix(haze, [255, 255, 255], 0.7);
    clouds.data[p] = tone[0]; clouds.data[p + 1] = tone[1]; clouds.data[p + 2] = tone[2];
    clouds.data[p + 3] = 225 * clamp((density - 0.52) * 3.2) * band;
  }
  sg.putImageData(clouds, 0, 0);
  g.globalCompositeOperation = "destination-over";
  g.drawImage(small, 0, 0, W, H);
  return canvas;
}
