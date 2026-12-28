(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("road"), ctx = canvas.getContext("2d");

  // One stage per resume section, in data.js order.
  const STAGES = [
    { place: "Zoji La", alt: 3528, sky: ["#3f79b8", "#cfe6f5"], mountain: ["#8fa6bd", "#5c6f86"], ground: ["#dfe8ee", "#d2dde6"], animal: "yak", snow: true },
    { place: "Khardung La", alt: 5359, sky: ["#14306b", "#8fc0ee"], mountain: ["#7d7690", "#4b4560"], ground: ["#b39c7e", "#a89173"], animal: "yak", snow: true },
    { place: "Nubra Valley", alt: 3048, sky: ["#5b8fc7", "#f6dfae"], mountain: ["#b08763", "#7d5a43"], ground: ["#e0bd80", "#d6b173"], animal: "camel" },
    { place: "Pangong Lake", alt: 4225, sky: ["#2b2a63", "#f39a63"], mountain: ["#8a5a6b", "#56394f"], ground: ["#a98a72", "#9d7f69"], animal: "yak", lake: true }
  ];

  const SEG = 200, DRAW = 110, ROAD = 1100, CAM_H = 1000, DEPTH = 0.84, PZ = 1000;
  const MAX = 5200, BOOST = 7600, GAP = 10000;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const total = ROUNDS.reduce((n, r) => n + r.items.length, 0);

  const state = {
    stage: 0, pos: 0, speed: 0, x: 0, lean: 0, score: 0, streak: 0, hurt: 0,
    riding: false, sound: true, items: [], obstacles: [], nextObstacle: 0, unlocked: new Set()
  };
  const keys = new Set(), touches = new Map();
  let W = 0, H = 0, last = 0, audio = null, engine = null, toastTimer = 0;
  if (location.hostname === "localhost") window.ride = state; // testing hook

  /* ---------- helpers ---------- */
  function el(tag, props = {}, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }
  const extLink = (href, label, cls = "") => el("a", { href, textContent: label, className: cls, target: "_blank", rel: "noopener" });

  function card(item) {
    const node = el("div", { className: "card" }, el("h3", { textContent: item.title }), el("p", { textContent: item.text }));
    const url = item.cert ? PROFILE.certificateUrl : item.link ? PROFILE.projectLinks[item.link] : "";
    if (url) node.append(extLink(url, item.cert ? "View credential" : "View project"));
    return node;
  }

  function contacts() {
    const list = [
      el("a", { href: "mailto:" + PROFILE.email, textContent: PROFILE.email, className: "btn" }),
      el("a", { href: "tel:" + PROFILE.phone.replace(/\s/g, ""), textContent: PROFILE.phone, className: "btn" }),
      extLink(PROFILE.linkedin, "LinkedIn", "btn")
    ];
    if (PROFILE.github) list.push(extLink(PROFILE.github, "GitHub", "btn"));
    list.push(el("a", { href: PROFILE.resumeFile, download: PROFILE.resumeFile, textContent: "Download resume", className: "btn accent" }));
    return list;
  }

  /* ---------- sound ---------- */
  function startAudio() {
    if (audio) return void audio.resume();
    audio = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    osc.type = "sawtooth";
    filter.type = "lowpass"; filter.frequency.value = 320;
    gain.gain.value = 0;
    osc.connect(filter).connect(gain).connect(audio.destination);
    osc.start();
    engine = { osc, gain };
  }

  function engineSound() {
    if (!engine) return;
    const on = state.sound && state.riding;
    engine.gain.gain.setTargetAtTime(on ? 0.07 : 0, audio.currentTime, 0.08);
    engine.osc.frequency.setTargetAtTime(45 + state.speed / BOOST * 110, audio.currentTime, 0.08);
  }

  function chime(freq, dur, type = "sine") {
    if (!state.sound || !audio) return;
    const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(type === "sine" ? freq * 1.6 : freq / 3, t + dur);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  /* ---------- world ---------- */
  // Gentle start, then bends that alternate left and right.
  const curveAt = d => Math.min(1, d / 15000) * (Math.sin(d / 9000) * 2.4 + Math.sin(d / 3700) * 1.1);
  const random = (a, b) => a + Math.random() * (b - a);
  const pick = list => list[Math.floor(Math.random() * list.length)];

  function spawnObstacles() {
    while (state.nextObstacle < state.pos + 26000) {
      const d = state.nextObstacle;
      state.nextObstacle += random(3200, 6000);
      if (state.items.some(i => Math.abs(i.d - d) < 2200)) continue;
      const kind = pick(["rock", "truck", STAGES[state.stage].animal]);
      state.obstacles.push({ kind, d, x: pick([-0.6, 0, 0.6]), hit: false });
    }
    state.obstacles = state.obstacles.filter(o => o.d > state.pos);
  }

  function startStage(i) {
    Object.assign(state, { stage: i, pos: 0, speed: 0, x: 0, lean: 0, hurt: 0, streak: 0, riding: true, obstacles: [], nextObstacle: 15000 });
    state.items = ROUNDS[i].items.map((item, k) => ({ item, d: 9000 + k * GAP, x: [0, -0.55, 0.55][k % 3] }));
    keys.clear(); touches.clear();
    $("start").hidden = $("debrief").hidden = $("paused").hidden = true;
    $("hud").hidden = false;
    hud();
    toast(`Stage ${i + 1}: ${STAGES[i].place}`, `Ride through the milestones to collect ${ROUNDS[i].subtitle.toLowerCase()}.`);
  }

  function update(dt) {
    const steer = (keys.has("arrowright") || keys.has("d") || [...touches.values()].includes(1) ? 1 : 0)
      - (keys.has("arrowleft") || keys.has("a") || [...touches.values()].includes(-1) ? 1 : 0);
    const braking = keys.has("arrowdown") || keys.has("s");
    const boosting = keys.has("arrowup") || keys.has("w") || keys.has("shift");
    const offRoad = Math.abs(state.x) > 1.05;
    const target = braking ? 1400 : offRoad ? 2200 : boosting ? BOOST : MAX;
    state.speed += (target - state.speed) * Math.min(1, dt * (state.speed > target ? 2.5 : 0.9));

    const pace = state.speed / MAX;
    state.x += steer * 1.9 * dt * Math.min(1, pace + 0.3);
    state.x -= curveAt(state.pos + PZ) * pace * pace * 0.17 * dt; // bends push you outwards
    state.x = Math.max(-1.5, Math.min(1.5, state.x));
    state.lean += (steer * 0.3 - state.lean) * Math.min(1, dt * 8);
    state.hurt = Math.max(0, state.hurt - dt);

    const before = state.pos;
    state.pos += state.speed * dt;
    for (const o of state.obstacles) if (o.kind === "truck") o.d += 1500 * dt;
    const crossed = o => o.d - before > PZ && o.d - state.pos <= PZ;

    for (const o of state.obstacles) {
      if (!o.hit && !state.hurt && crossed(o) && Math.abs(o.x - state.x) < (o.kind === "truck" ? 0.42 : 0.3)) {
        o.hit = true;
        state.speed *= 0.3; state.hurt = 1.4; state.streak = 0;
        chime(160, 0.3, "square");
        toast("Careful, julley!", `You clipped a ${o.kind}. Streak reset.`);
      }
    }

    for (const it of [...state.items]) {
      if (!crossed(it)) continue;
      if (Math.abs(it.x - state.x) < 0.42) {
        state.items.splice(state.items.indexOf(it), 1);
        state.unlocked.add(it.item);
        state.score += 100 + 25 * state.streak++;
        chime(660, 0.18);
        toast("Collected · " + it.item.title, it.item.text);
      } else {
        // Missed: it comes round again further up the road.
        it.d = Math.max(...state.items.map(i => i.d), state.pos) + GAP;
        toast("Missed " + it.item.tag, "No worries, it shows up again ahead.");
      }
    }
    spawnObstacles();
    hud();
    if (!state.items.length) endStage();
  }

  /* ---------- drawing ---------- */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function poly(color, ...pts) {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }
  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  function oval(color, x, y, rx, ry) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function label(text, x, y, size, color, maxW) {
    ctx.fillStyle = color;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 ${size}px Bahnschrift, "Arial Narrow", sans-serif`;
    ctx.fillText(text, x, y, maxW);
  }

  function backdrop(stage, horizon) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, stage.sky[0]); sky.addColorStop(1, stage.sky[1]);
    rect(sky, 0, 0, W, horizon + 1);
    oval("#fff4cf", W * 0.78, horizon * 0.45, 26, 26);

    // Two mountain ranges that slide as the road bends.
    stage.mountain.forEach((color, layer) => {
      const step = 170 - layer * 40, height = horizon * (0.62 - layer * 0.26);
      const shift = -(state.pos * (layer + 1) * 0.006 + state.x * 20 * (layer + 1));
      for (let i = Math.floor(-shift / step) - 1; i * step + shift < W + step; i++) {
        const x = i * step + shift, h = height * (0.65 + 0.35 * Math.abs(Math.sin(i * 12.9 + layer * 4)));
        poly(color, [x - step, horizon], [x, horizon - h], [x + step, horizon]);
        if (!layer) poly("#f4f8fc", [x - step * 0.3, horizon - h * 0.7], [x, horizon - h], [x + step * 0.3, horizon - h * 0.7],
          [x + step * 0.1, horizon - h * 0.76], [x - step * 0.06, horizon - h * 0.66]);
      }
    });
  }

  function render(time) {
    const stage = STAGES[state.stage];
    const horizon = H * 0.42;
    backdrop(stage, horizon);
    rect(stage.ground[0], 0, horizon, W, H - horizon);

    // Project each road slice; bends accumulate into a sideways offset.
    const frac = (state.pos % SEG) / SEG;
    const slices = [];
    let off = 0, drift = -curveAt(state.pos) * 0.7 * frac;
    for (let n = 0; n <= DRAW; n++) {
      const z = Math.max(60, n * SEG - frac * SEG);
      slices.push({ z, off });
      drift += curveAt(state.pos + n * SEG) * 0.7;
      off += drift;
    }
    const project = (z, off, x) => {
      const s = DEPTH / z;
      return { x: W / 2 + s * (off + (x - state.x) * ROAD) * W / 2, y: horizon + s * CAM_H * H / 2, w: s * ROAD * W / 2 };
    };

    const things = [...state.items, ...state.obstacles]
      .map(o => ({ o, z: o.d - state.pos }))
      .filter(t => t.z > 250 && t.z < (DRAW - 1) * SEG);

    for (let n = DRAW - 1; n >= 0; n--) {
      const a = slices[n], b = slices[n + 1];
      const p = project(a.z, a.off, 0), q = project(b.z, b.off, 0);
      const index = Math.floor(state.pos / SEG) + n, odd = Math.floor(index / 3) % 2;
      const band = (color, l, r) => poly(color, [p.x + p.w * l, p.y], [p.x + p.w * r, p.y], [q.x + q.w * r, q.y], [q.x + q.w * l, q.y]);

      rect(stage.ground[odd], 0, q.y, W, p.y - q.y + 1);
      if (stage.lake) poly(odd ? "#1f9fb8" : "#23aac2", [p.x + p.w * 1.9, p.y], [W + 4000, p.y], [W + 4000, q.y], [q.x + q.w * 1.9, q.y]);
      band(stage.snow ? "#f4f8fc" : "#c9b08a", -1.25, 1.25);
      band(odd ? "#45464d" : "#4b4c54", -1, 1);
      band("#f1f1f1", -0.96, -0.92);
      band("#f1f1f1", 0.92, 0.96);
      if (!odd) band("#ffcc33", -0.02, 0.02);

      // Roadside: prayer flags and white chortens.
      if (index % 14 === 0) flags(project(a.z, a.off, index % 28 ? 1.7 : -1.7), W);
      if (index % 47 === 0) chorten(project(a.z, a.off, index % 94 ? -2.3 : 1.6));

      for (const t of things) {
        if (t.z < a.z || t.z >= b.z) continue;
        const f = (t.z - a.z) / (b.z - a.z);
        const at = project(t.z, a.off + (b.off - a.off) * f, t.o.x);
        t.o.item ? milestone(at, t.o.item.tag, time) : obstacle(at, t.o.kind);
      }
    }
    bike(time);
  }

  function flags(at) {
    const h = at.w * 0.9;
    if (h < 6) return;
    rect("#5b4636", at.x - h * 0.02, at.y - h, h * 0.04, h);
    ["#2b6cd4", "#f5f5f5", "#d63a3a", "#2e9e5b", "#f2c230"].forEach((c, i) => {
      const x = at.x + h * 0.03 + i * h * 0.13, y = at.y - h + i * h * 0.05;
      rect(c, x, y, h * 0.11, h * 0.13);
    });
  }

  function chorten(at) {
    const u = at.w * 0.5;
    if (u < 4) return;
    rect("#eee8dc", at.x - u / 2, at.y - u * 0.35, u, u * 0.35);
    rect("#e2dccd", at.x - u * 0.35, at.y - u * 0.55, u * 0.7, u * 0.2);
    oval("#f7f3ea", at.x, at.y - u * 0.75, u * 0.28, u * 0.24);
    poly("#e0a92e", [at.x - u * 0.09, at.y - u * 0.95], [at.x, at.y - u * 1.4], [at.x + u * 0.09, at.y - u * 0.95]);
  }

  // Yellow-capped road milestone carrying one resume entry.
  function milestone(at, tag, time) {
    const u = at.w * 0.42, lift = calm ? 0 : Math.sin(time / 200) * u * 0.06;
    if (u < 2) return;
    ctx.globalAlpha = 0.35;
    oval("#ffe27a", at.x, at.y - u * 0.6, u * 0.85, u * 0.85);
    ctx.globalAlpha = 1;
    const y = at.y - u * 0.2 + lift;
    rect("#fbfbfb", at.x - u * 0.5, y - u * 0.7, u, u * 0.7);
    ctx.fillStyle = "#ffc41f";
    ctx.beginPath();
    ctx.arc(at.x, y - u * 0.7, u * 0.5, Math.PI, 0);
    ctx.fill();
    if (u > 14) label(tag, at.x, y - u * 0.35, u * 0.26, "#14182a", u * 0.92);
  }

  function obstacle(at, kind) {
    const u = at.w * 0.4, x = at.x, y = at.y;
    if (u < 2) return;
    oval("rgba(0,0,0,.3)", x, y, u * 0.7, u * 0.12);
    if (kind === "rock") {
      poly("#6f6a66", [x - u * 0.55, y], [x - u * 0.4, y - u * 0.4], [x - u * 0.05, y - u * 0.62], [x + u * 0.35, y - u * 0.45], [x + u * 0.55, y]);
      poly("#8c8681", [x - u * 0.4, y - u * 0.4], [x - u * 0.05, y - u * 0.62], [x + u * 0.05, y - u * 0.2]);
    } else if (kind === "truck") {
      rect("#111", x - u * 0.8, y - u * 0.25, u * 0.3, u * 0.25);
      rect("#111", x + u * 0.5, y - u * 0.25, u * 0.3, u * 0.25);
      rect("#d2572b", x - u * 0.85, y - u * 1.45, u * 1.7, u * 1.25);
      rect("#f2c230", x - u * 0.85, y - u * 1.45, u * 1.7, u * 0.22);
      rect("#1f7a6b", x - u * 0.7, y - u * 0.65, u * 1.4, u * 0.3);
      if (u > 16) label("HORN PLEASE", x, y - u * 0.95, u * 0.22, "#fff", u * 1.5);
    } else {
      const camel = kind === "camel", body = camel ? "#a8743f" : "#33251f";
      for (const dx of [-0.42, -0.2, 0.2, 0.42]) rect(body, x + u * dx - u * 0.05, y - u * 0.5, u * 0.1, u * 0.5);
      oval(body, x, y - u * 0.62, u * 0.6, u * 0.32);
      if (camel) { oval(body, x - u * 0.22, y - u * 0.9, u * 0.17, u * 0.22); oval(body, x + u * 0.18, y - u * 0.9, u * 0.17, u * 0.22); }
      oval(body, x + u * 0.6, y - u * (camel ? 1.1 : 0.75), u * 0.2, u * 0.2);
      if (camel) rect(body, x + u * 0.45, y - u * 1.1, u * 0.16, u * 0.5);
      else poly("#e8dcc0", [x + u * 0.5, y - u * 0.9], [x + u * 0.38, y - u * 1.14], [x + u * 0.62, y - u * 0.93]);
    }
  }

  // Rider and loaded touring bike seen from behind.
  function bike(time) {
    const u = Math.max(0.7, Math.min(1.35, Math.min(W, H) / 650));
    const shake = !calm && (state.hurt > 1 || Math.abs(state.x) > 1.05) ? Math.sin(time / 25) * 5 : 0;
    ctx.save();
    ctx.translate(W / 2 + shake, H * 0.93);
    ctx.scale(u, u);
    oval("rgba(0,0,0,.35)", 0, 4, 62, 11);
    ctx.rotate(state.lean);
    if (state.hurt && Math.floor(time / 100) % 2) ctx.globalAlpha = 0.45;
    rect("#101014", -15, -52, 30, 56);                 // rear wheel
    rect("#2a2b31", -50, -34, 14, 30);                 // exhaust
    rect("#5a3f2a", -48, -88, 30, 40);                 // saddlebags
    rect("#5a3f2a", 18, -88, 30, 40);
    rect("#c0392b", 44, -86, 15, 30);                  // jerrycan
    rect("#1c1d22", -22, -80, 44, 30);                 // tail
    rect("#ff3b30", -10, -68, 20, 8);                  // tail light
    rect("#f4f4f4", -15, -58, 30, 11);                 // number plate
    label("JC 2024", 0, -52, 9, "#111", 28);
    rect("#2b3550", -26, -108, 17, 38);                // legs
    rect("#2b3550", 9, -108, 17, 38);
    poly("#e8781f", [-27, -102], [-34, -165], [-18, -180], [18, -180], [34, -165], [27, -102]); // jacket
    rect("#fff3", -30, -148, 60, 5);
    poly("#e8781f", [-30, -172], [-52, -140], [-42, -130], [-24, -152]);
    poly("#e8781f", [30, -172], [52, -140], [42, -130], [24, -152]);
    rect("#111", -62, -140, 24, 9);                    // gloves on bars
    rect("#111", 38, -140, 24, 9);
    oval("#f2f2f2", 0, -198, 22, 21);                  // helmet
    rect("#e8781f", -4, -219, 8, 36);
    ctx.restore();
  }

  /* ---------- flow ---------- */
  function hud() {
    $("hudStage").textContent = `${state.stage + 1}/${STAGES.length} ${STAGES[state.stage].place}`;
    $("hudSpeed").textContent = `${Math.round(state.speed / 65)} km/h`;
    $("hudAlt").textContent = `${STAGES[state.stage].alt.toLocaleString()} m`;
    $("hudScore").textContent = state.score;
    $("hudUnlocked").textContent = `${state.unlocked.size}/${total}`;
  }

  function toast(title, text) {
    clearTimeout(toastTimer);
    $("feed").style.top = ($("hud").offsetHeight + 12) + "px";
    $("feed").replaceChildren(el("div", { className: "toast" }, el("h3", { textContent: title }), el("p", { textContent: text })));
    toastTimer = setTimeout(() => $("feed").replaceChildren(), 4500);
  }

  function endStage() {
    state.riding = false;
    const i = state.stage, round = ROUNDS[i], final = i === ROUNDS.length - 1;
    clearTimeout(toastTimer);
    $("feed").replaceChildren();
    $("debrief").hidden = false;
    $("debriefKicker").textContent = final ? `Journey complete · score ${state.score}` : `${STAGES[i].place} crossed`;
    $("debriefTitle").textContent = final ? "You reached Pangong. Hire this rider?" : round.subtitle;
    $("debriefCards").replaceChildren(...round.items.map(card));
    const next = el("button", {
      className: "btn big accent",
      textContent: final ? "Ride again" : `Ride to ${STAGES[i + 1].place}`,
      onclick: () => {
        if (final) { state.score = 0; state.unlocked.clear(); }
        startStage(final ? 0 : i + 1);
      }
    });
    $("debriefActions").replaceChildren(next, ...(final ? contacts() : []));
    $("debrief").scrollTop = 0;
    next.focus({ preventScroll: true });
  }

  function setPaused(paused) {
    if ($("hud").hidden || !$("debrief").hidden) return;
    state.riding = !paused;
    $("paused").hidden = !paused;
    keys.clear(); touches.clear();
    if (paused) $("resumeBtn").focus();
  }

  let rideAfterClose = false, opener = null;
  function openDossier(e) {
    opener = e.currentTarget;
    rideAfterClose = state.riding;
    state.riding = false;
    $("dossier").hidden = false;
    $("closeDossier").focus();
  }
  function closeDossier() {
    $("dossier").hidden = true;
    state.riding = rideAfterClose;
    keys.clear(); touches.clear();
    opener?.blur();
  }

  function frame(time) {
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    if (state.riding) update(dt);
    engineSound();
    render(time);
    requestAnimationFrame(frame);
  }

  $("summary").textContent = PROFILE.summary;
  document.querySelector("[data-contacts]").append(...contacts());
  for (const r of ROUNDS) {
    $("dossierBody").append(el("h2", { textContent: r.subtitle }), el("div", { className: "cards" }, ...r.items.map(card)));
  }

  /* ---------- input ---------- */
  addEventListener("keydown", e => {
    const key = e.key.toLowerCase();
    if (key === "escape") {
      if (!$("dossier").hidden) closeDossier();
      else setPaused($("paused").hidden);
      return;
    }
    if (!state.riding) return;
    if (key.startsWith("arrow")) e.preventDefault();
    keys.add(key);
  });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => { keys.clear(); touches.clear(); });
  const side = e => e.clientX < W / 2 ? -1 : 1;
  canvas.addEventListener("pointerdown", e => touches.set(e.pointerId, side(e)));
  canvas.addEventListener("pointermove", e => { if (touches.has(e.pointerId)) touches.set(e.pointerId, side(e)); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) canvas.addEventListener(type, e => touches.delete(e.pointerId));
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.riding) setPaused(true); });

  document.querySelectorAll("[data-open-dossier]").forEach(b => b.addEventListener("click", openDossier));
  $("closeDossier").addEventListener("click", closeDossier);
  $("playBtn").addEventListener("click", e => { e.currentTarget.blur(); startAudio(); startStage(0); });
  $("pauseBtn").addEventListener("click", e => { e.currentTarget.blur(); setPaused(true); });
  $("resumeBtn").addEventListener("click", () => setPaused(false));
  $("soundBtn").addEventListener("click", e => {
    e.currentTarget.blur();
    state.sound = !state.sound;
    $("soundBtn").textContent = "Sound: " + (state.sound ? "on" : "off");
  });
  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);
})();
