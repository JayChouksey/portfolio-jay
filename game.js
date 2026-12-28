(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("road");

  // One stage per resume section, in data.js order. Scenery lives in scene.js.
  const STAGES = [
    { place: "Zoji La", alt: 3528, animal: "yak" },
    { place: "Khardung La", alt: 5359, animal: "yak" },
    { place: "Nubra Valley", alt: 3048, animal: "camel" },
    { place: "Pangong Lake", alt: 4225, animal: "yak" }
  ];

  const PZ = 1000; // the bike sits this far ahead of pos
  const MAX = 5200, NITRO = 9000, GAP = 11000, GRAVITY = 24;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const total = ROUNDS.reduce((n, r) => n + r.items.length, 0);

  const state = {
    stage: 0, pos: 0, speed: 0, air: 0, lift: 0, nitro: 60, boosting: false, x: 0, lean: 0, score: 0, streak: 0, hurt: 0,
    riding: false, sound: true, items: [], obstacles: [], nextObstacle: 0, unlocked: new Set()
  };
  const keys = new Set(), touches = new Map();
  let view = null, last = 0, audio = null, engine = null, toastTimer = 0;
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
    engine.osc.frequency.setTargetAtTime(45 + state.speed / NITRO * 150, audio.currentTime, 0.08);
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
    while (state.nextObstacle < state.pos + 24000) {
      const d = state.nextObstacle;
      state.nextObstacle += random(2800, 4800);
      if (state.items.some(i => Math.abs(i.d - d) < 1900)) continue;
      const kind = pick(["rock", "truck", STAGES[state.stage].animal, "ramp", "ramp"]);
      state.obstacles.push({ kind, d, x: pick([-0.6, 0, 0.6]), hit: false });
    }
    state.obstacles = state.obstacles.filter(o => o.d > state.pos && !o.hit);
  }

  function startStage(i) {
    Object.assign(state, { stage: i, pos: 0, speed: 0, x: 0, lean: 0, air: 0, lift: 0, nitro: 60, boosting: false,
      hurt: 0, streak: 0, riding: true, obstacles: [], nextObstacle: 6000 });
    state.items = ROUNDS[i].items.map((item, k) => ({ item, d: 9000 + k * GAP, x: [0, -0.55, 0.55][k % 3] }));
    keys.clear(); touches.clear();
    view.stage(i);
    $("start").hidden = $("debrief").hidden = $("paused").hidden = true;
    $("hud").hidden = $("pads").hidden = false;
    hud();
    toast(`Stage ${i + 1}: ${STAGES[i].place}`, `Collect ${ROUNDS[i].subtitle.toLowerCase()}. Hit the striped ramps, and hold nitro to fly.`);
  }

  function jump(power) {
    if (!state.riding || state.air > 0) return;
    state.lift = power;
    state.air = 0.01;
    chime(300, 0.25, "triangle");
  }

  const addNitro = n => { state.nitro = Math.min(100, state.nitro + n); };

  function update(dt) {
    const held = v => [...touches.values()].includes(v);
    const steer = (keys.has("arrowright") || keys.has("d") || held(1) ? 1 : 0)
      - (keys.has("arrowleft") || keys.has("a") || held(-1) ? 1 : 0);
    const braking = keys.has("arrowdown") || keys.has("s");
    const wantNitro = keys.has("arrowup") || keys.has("w") || keys.has("shift") || keys.has("n") || held("nitro");
    state.boosting = wantNitro && !braking && state.nitro > (state.boosting ? 0 : 8);
    state.nitro = Math.max(0, Math.min(100, state.nitro + (state.boosting ? -30 : 5) * dt));

    const offRoad = state.air === 0 && Math.abs(state.x) > 1.05;
    const target = state.boosting ? NITRO : braking ? 1400 : offRoad ? 2200 : MAX;
    state.speed += (target - state.speed) * Math.min(1, dt * (state.boosting ? 2.2 : state.speed > target ? 1.8 : 0.9));

    const pace = state.speed / MAX;
    state.x += steer * 1.7 * dt * Math.min(1, pace + 0.3) * (state.air > 0 ? 0.6 : 1);
    if (state.air === 0) state.x -= curveAt(state.pos + PZ) * pace * pace * 0.12 * dt; // bends push you outwards
    state.x = Math.max(-1.45, Math.min(1.45, state.x));
    state.lean += (steer * 0.3 - state.lean) * Math.min(1, dt * 8);
    state.hurt = Math.max(0, state.hurt - dt);

    if (state.air > 0) {
      state.lift -= GRAVITY * dt;
      state.air += state.lift * dt;
      if (state.air <= 0) {
        state.air = 0;
        chime(110, 0.2, "square");
        if (state.lift < -10) { state.score += 50; addNitro(15); toast("Big air!", "+50 and more nitro."); }
        state.lift = 0;
      }
    }

    const before = state.pos;
    state.pos += state.speed * dt;
    for (const o of state.obstacles) if (o.kind === "truck") o.d += 900 * dt;
    const crossed = o => o.d - before > PZ && o.d - state.pos <= PZ;

    for (const o of state.obstacles) {
      if (!crossed(o)) continue;
      const gap = Math.abs(o.x - state.x);
      if (o.kind === "ramp") {
        if (gap < 0.45 && state.air === 0) jump(8 + state.speed / 1500);
        continue;
      }
      const wide = o.kind === "truck" ? 0.42 : 0.3;
      const cleared = state.air > (o.kind === "truck" ? 3 : o.kind === "rock" ? 0.8 : 1.6);
      if (!o.hit && !state.hurt && !cleared && gap < wide) {
        o.hit = true;
        state.speed *= 0.3; state.hurt = 1.4; state.streak = 0; state.boosting = false;
        chime(160, 0.3, "square");
        toast("Careful, julley!", `You clipped a ${o.kind}. Streak reset.`);
      } else if (cleared && gap < wide) {
        state.score += 75; addNitro(20);
        toast("Cleared it!", `Jumped over a ${o.kind}. +75`);
      } else if (gap < wide + 0.2 && state.air === 0) {
        state.score += 20; addNitro(8);
        chime(880, 0.08);
      }
    }

    for (const it of [...state.items]) {
      if (!crossed(it)) continue;
      if (Math.abs(it.x - state.x) < 0.42) {
        state.items.splice(state.items.indexOf(it), 1);
        state.unlocked.add(it.item);
        state.score += 100 + 25 * state.streak++;
        addNitro(25);
        chime(660, 0.18);
        toast("Collected \u00b7 " + it.item.title, it.item.text);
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

  /* ---------- flow ---------- */
  // Only touch the page when a value changes; rewriting it every frame causes stutter.
  const shown = {};
  function show(id, value) {
    if (shown[id] !== value) $(id).textContent = shown[id] = value;
  }
  function hud() {
    show("hudStage", `${state.stage + 1}/${STAGES.length} ${STAGES[state.stage].place}`);
    show("hudSpeed", `${Math.round(state.speed / 45)} km/h`);
    show("hudAlt", `${STAGES[state.stage].alt.toLocaleString()} m`);
    show("hudScore", String(state.score));
    show("hudUnlocked", `${state.unlocked.size}/${total}`);
    const fuel = Math.round(state.nitro) + "%";
    if (shown.nitro !== fuel) $("nitroFill").style.width = shown.nitro = fuel;
    $("speedLines").classList.toggle("on", state.boosting);
  }

  function toast(title, text) {
    clearTimeout(toastTimer);
    $("feed").style.top = ($("hud").offsetHeight + 12) + "px";
    $("feed").replaceChildren(el("div", { className: "toast" }, el("h3", { textContent: title }), el("p", { textContent: text })));
    toastTimer = setTimeout(() => $("feed").replaceChildren(), 4500);
  }

  function endStage() {
    state.riding = state.boosting = false;
    $("pads").hidden = true;
    $("speedLines").classList.remove("on");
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
    // Paint the next landscape while the visitor reads this card.
    if (!final) setTimeout(() => view.prepare(i + 1), 150);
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
    const dt = Math.max(0, Math.min(0.05, (time - last) / 1000 || 0));
    last = time;
    if (state.riding) update(dt);
    engineSound();
    view?.render(state, time, state.riding ? dt : 0, calm);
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
    if (key === " ") { e.preventDefault(); jump(8.5); return; }
    keys.add(key);
  });
  addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
  addEventListener("blur", () => { keys.clear(); touches.clear(); });
  const side = e => e.clientX < innerWidth / 2 ? -1 : 1;
  canvas.addEventListener("pointerdown", e => touches.set(e.pointerId, side(e)));
  canvas.addEventListener("pointermove", e => { if (touches.has(e.pointerId)) touches.set(e.pointerId, side(e)); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) canvas.addEventListener(type, e => touches.delete(e.pointerId));
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.riding) setPaused(true); });

  $("jumpPad").addEventListener("pointerdown", e => { e.preventDefault(); jump(8.5); });
  $("nitroPad").addEventListener("pointerdown", e => { e.preventDefault(); touches.set(e.pointerId, "nitro"); });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) $("nitroPad").addEventListener(type, e => touches.delete(e.pointerId));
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
  addEventListener("resize", () => view?.resize(innerWidth, innerHeight));
  requestAnimationFrame(frame);

  // The 3D library loads from a CDN; the resume view works even if it can't.
  import("./scene.js").then(({ createScene }) => {
    view = createScene(canvas, curveAt, PZ);
    view.resize(innerWidth, innerHeight);
    $("playBtn").disabled = false;
    $("playBtn").textContent = "Start ride";
  }).catch(error => {
    console.error(error);
    $("playBtn").textContent = "3D unavailable";
  });
})();
