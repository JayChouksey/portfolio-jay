(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("arena"), ctx = canvas.getContext("2d");
  const MAG = 12;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = { round: 0, score: 0, ammo: MAG, reloading: false, playing: false, sound: true, targets: [], sparks: [], unlocked: new Set() };
  const total = ROUNDS.reduce((n, r) => n + r.items.length, 0);
  let W = 0, H = 0, aim = null, audio = null, toastTimer = 0, reloadTimer = 0;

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
  function beep(freq, dur, type = "square", vol = 0.05) {
    if (!state.sound) return;
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq / 3, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  /* ---------- arena ---------- */
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
  }

  // Targets sit in a grid so they never overlap, then drift inside their own cell.
  function layout() {
    const n = state.targets.length;
    if (!n) return;
    const top = ($("hud").offsetHeight || 0) + 12, bottom = 130;
    const areaH = Math.max(H - top - bottom, 200);
    const cols = Math.min(n, Math.max(2, Math.round(Math.sqrt(n * W / areaH))));
    const rows = Math.ceil(n / cols);
    const cw = W / cols, ch = areaH / rows;
    const radius = Math.max(24, Math.min(52, cw * 0.36, ch * 0.4));
    state.targets.forEach((t, i) => {
      t.hx = cw * (i % cols + 0.5);
      t.hy = top + ch * (Math.floor(i / cols) + 0.5);
      t.r = radius;
      t.ax = calm ? 0 : Math.max(0, cw / 2 - radius - 4);
      t.ay = calm ? 0 : Math.max(0, ch / 2 - radius - 4);
    });
  }

  function place(t, time) {
    t.x = t.hx + Math.sin(time / 1400 + t.phase) * t.ax * 0.8;
    t.y = t.hy + Math.cos(time / 1100 + t.phase) * t.ay * 0.8;
  }

  function draw(time) {
    ctx.clearRect(0, 0, W, H);
    // perspective floor
    const horizon = H * 0.45;
    ctx.strokeStyle = "#1d2748"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -12; i <= 12; i++) { ctx.moveTo(W / 2, horizon); ctx.lineTo(W / 2 + i * W / 8, H); }
    for (let i = 1; i < 10; i++) { const y = horizon + (H - horizon) * (i / 10) ** 2; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    for (const t of state.targets) {
      place(t, time);
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.fillStyle = "#141b33"; ctx.strokeStyle = "#ffb000"; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i;
        ctx.lineTo(Math.cos(a) * t.r, Math.sin(a) * t.r);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#eef2ff";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      let size = t.r * 0.42;
      ctx.font = `700 ${size}px Bahnschrift, "Arial Narrow", sans-serif`;
      const width = ctx.measureText(t.item.tag).width;
      if (width > t.r * 1.6) ctx.font = `700 ${size * t.r * 1.6 / width}px Bahnschrift, "Arial Narrow", sans-serif`;
      ctx.fillText(t.item.tag, 0, 0);
      ctx.restore();
    }

    state.sparks = state.sparks.filter(s => s.life > 0);
    for (const s of state.sparks) {
      s.x += s.vx; s.y += s.vy; s.life -= 0.03;
      ctx.globalAlpha = Math.max(s.life, 0);
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - 2, s.y - 2, 5, 5);
    }
    ctx.globalAlpha = 1;

    if (aim && state.playing) {
      ctx.strokeStyle = "#2ee6c5"; ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(aim.x + dx * 5, aim.y + dy * 5); ctx.lineTo(aim.x + dx * 14, aim.y + dy * 14);
      }
      ctx.stroke();
    }
    requestAnimationFrame(draw);
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 5;
      state.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
    }
  }

  /* ---------- game flow ---------- */
  function hud() {
    $("hudRound").textContent = `${state.round + 1}/${ROUNDS.length} ${ROUNDS[state.round].title}`;
    $("hudScore").textContent = state.score;
    $("hudUnlocked").textContent = `${state.unlocked.size}/${total}`;
    $("hudAmmo").textContent = state.reloading ? "Reloading" : `${state.ammo}/${MAG}`;
  }

  function toast(title, text) {
    clearTimeout(toastTimer);
    $("feed").replaceChildren(el("div", { className: "toast" }, el("h3", { textContent: title }), el("p", { textContent: text })));
    toastTimer = setTimeout(() => $("feed").replaceChildren(), 6000);
  }

  function startRound(i) {
    state.round = i;
    clearTimeout(reloadTimer);
    state.ammo = MAG; state.reloading = false; state.playing = true;
    $("start").hidden = $("debrief").hidden = true;
    $("hud").hidden = false;
    state.targets = ROUNDS[i].items.map((item, k) => ({ item, phase: k * 1.7 }));
    hud(); layout();
    toast(`Round ${i + 1}: ${ROUNDS[i].subtitle}`, "Take down every target.");
  }

  function reload() {
    if (!state.playing || state.reloading || state.ammo === MAG) return;
    state.reloading = true;
    beep(200, 0.15, "triangle");
    hud();
    reloadTimer = setTimeout(() => { state.ammo = MAG; state.reloading = false; beep(500, 0.08, "triangle"); hud(); }, 800);
  }

  function shoot(x, y) {
    if (!state.playing || state.reloading) return;
    state.ammo--;
    beep(420, 0.09);
    const i = state.targets.findIndex(t => Math.hypot(t.x - x, t.y - y) <= t.r * 1.1);
    if (i >= 0) {
      const [t] = state.targets.splice(i, 1);
      state.unlocked.add(t.item);
      state.score += 100;
      burst(t.x, t.y, "#ffb000", 28);
      setTimeout(() => beep(900, 0.12, "sine", 0.1), 60);
      toast("Unlocked · " + t.item.title, t.item.text);
      if (!state.targets.length) endRound();
    } else {
      burst(x, y, "#9aa6cc", 6);
    }
    if (state.ammo <= 0) reload();
    hud();
  }

  function endRound() {
    state.playing = false;
    const round = ROUNDS[state.round], last = state.round === ROUNDS.length - 1;
    setTimeout(() => {
      $("feed").replaceChildren();
      $("debrief").hidden = false;
      $("debriefKicker").textContent = last ? `Victory · score ${state.score}` : `Round ${state.round + 1} cleared`;
      $("debriefTitle").textContent = last ? "Recruit this operative" : round.subtitle;
      $("debriefCards").replaceChildren(...round.items.map(card));
      const next = el("button", {
        className: "btn big accent",
        textContent: last ? "Play again" : `Next: ${ROUNDS[state.round + 1].title}`,
        onclick: () => {
          if (last) { state.score = 0; state.unlocked.clear(); }
          startRound(last ? 0 : state.round + 1);
        }
      });
      $("debriefActions").replaceChildren(next, ...(last ? contacts() : []));
      $("debrief").scrollTop = 0;
      next.focus({ preventScroll: true });
    }, 600);
  }

  /* ---------- resume view ---------- */
  let resumePlaying = false, opener = null;
  function openDossier(e) {
    opener = e.currentTarget;
    resumePlaying = state.playing;
    state.playing = false;
    $("dossier").hidden = false;
    $("closeDossier").focus();
  }
  function closeDossier() {
    $("dossier").hidden = true;
    state.playing = resumePlaying;
    opener?.focus();
  }

  $("summary").textContent = PROFILE.summary;
  document.querySelector("[data-contacts]").append(...contacts());
  for (const r of ROUNDS) {
    $("dossierBody").append(el("h2", { textContent: r.subtitle }), el("div", { className: "cards" }, ...r.items.map(card)));
  }

  /* ---------- input ---------- */
  canvas.addEventListener("pointerdown", e => { aim = { x: e.clientX, y: e.clientY }; shoot(e.clientX, e.clientY); });
  canvas.addEventListener("pointermove", e => { aim = { x: e.clientX, y: e.clientY }; });
  addEventListener("keydown", e => {
    if (e.key.toLowerCase() === "r") reload();
    if (e.key === "Escape" && !$("dossier").hidden) closeDossier();
  });
  document.querySelectorAll("[data-open-dossier]").forEach(b => b.addEventListener("click", openDossier));
  $("closeDossier").addEventListener("click", closeDossier);
  $("playBtn").addEventListener("click", () => startRound(0));
  $("reloadBtn").addEventListener("click", reload);
  $("soundBtn").addEventListener("click", () => {
    state.sound = !state.sound;
    $("soundBtn").textContent = "Sound: " + (state.sound ? "on" : "off");
  });
  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(draw);
})();
