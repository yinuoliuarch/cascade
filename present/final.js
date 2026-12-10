// Cascade, final presentation (Dec 2026).  → / space next, ← back, r replay, f fullscreen, h frame, n notes, p pause film
(async () => {
  const { D, Z, R } = window.CASCADE_DATA;          // bundled in final_data.js, so the page opens without a server
  const FILM = "../film.mp4";                   // drop the final export here, next to final.html
  const tile = (k, s = 160) => `../img/ssi/${s}/${k}.jpg`;
  const stage = document.getElementById("stage"), idx = document.getElementById("idx"), notes = document.getElementById("notes");
  const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls;
    if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };

  let timers = [], raf = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const every = (fn, ms) => timers.push(setInterval(fn, ms));
  const clear = () => { timers.forEach(t => (clearTimeout(t), clearInterval(t))); timers = []; cancelAnimationFrame(raf);
    stage.querySelectorAll("video").forEach(v => v.pause()); };
  D.cells.forEach(([k]) => { if (k) new Image().src = tile(k); });

  // ------------------------------------------------------------------ the grid (from present.js)
  function layout(n, W, H, gap = 2) {
    let best = { c: 1, s: 0 };
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), s = Math.floor(Math.min((W - gap * (c - 1)) / c, (H - gap * (r - 1)) / r));
      if (s > best.s) best = { c, r, s };
    }
    return best;
  }
  function grid(root) {
    const pad = 22 + 40, W = innerWidth - pad * 2, H = innerHeight - pad * 2 - 24, L = layout(D.cells.length, W, H);
    const g = el("div", "grid", root);
    g.style.gridTemplateColumns = `repeat(${L.c}, ${L.s}px)`; g.style.gridAutoRows = L.s + "px";
    g.style.left = (innerWidth - (L.c * L.s + (L.c - 1) * 2)) / 2 + "px";
    g.style.top = pad + 24 + (H - (L.r * L.s + (L.r - 1) * 2)) / 2 + "px";
    return D.cells.map(([k, n, press]) => {
      const c = el("div", "cell", g);
      if (k) { const i = el("img", "", c); i.src = tile(k); i.alt = ""; }
      return { c, k, n, press };
    });
  }
  const fill = (x, part) => {
    if (!x.k) { x.c.classList.add("void"); return; }
    if (part >= x.n) { x.c.classList.remove("p1"); x.c.classList.add("full"); }
    else { x.c.classList.add("p1"); x.c.style.setProperty("--rest", (100 * (1 - part / x.n)).toFixed(0) + "%"); }
  };
  function noise(root) {
    const c = el("canvas", "noise", root), x = c.getContext("2d");
    c.width = Math.ceil(innerWidth / 4); c.height = Math.ceil(innerHeight / 4);
    const img = x.createImageData(c.width, c.height);
    const draw = () => { const a = img.data;
      for (let i = 0; i < a.length; i += 4) { const v = Math.random() < .5 ? 11 : 30 + Math.random() * 50; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
      x.putImageData(img, 0, 0); raf = requestAnimationFrame(draw); };
    draw(); later(() => c.classList.add("on"), 50);
  }

  // ------------------------------------------------------------------ slides: [build, speaker note]
  const SLIDES = [
    [root => {                                                   // 1 title
      const im = el("img", "cover", root); im.src = "poster.jpg"; im.alt = "";
      const t = el("div", "title", root,
        `<h1>CASCADE</h1><h2>Anatomy of an Elsewhere</h2><div class="by"><span class="tag">YINUO LIU</span><span class="tag machine">M.S. CDP, COLUMBIA GSAPP</span></div>`);
      later(() => t.classList.add("on"), 200); later(() => im.classList.add("on"), 900);
    }, ""],

    [root => {                                                   // 2 the archive arrives
      const cells = grid(root), m = el("div", "meter", root);
      el("span", "tag", m, "LOW GAIN, 10 BIT/S");
      const cnt = el("span", "count", m, "000");
      const queue = [];
      cells.forEach((x, i) => { for (let p = 1; p <= Math.max(1, x.n); p++) queue.push([i + (p - 1) * 37, x, p]); });
      queue.sort((a, b) => a[0] - b[0]);
      let q = 0, done = 0;
      every(() => {
        for (let s = 0; s < 2 && q < queue.length; s++, q++) {
          const [, x, p] = queue[q]; fill(x, p);
          if (p === Math.max(1, x.n) && x.k) cnt.textContent = String(++done).padStart(3, "0");
        }
      }, 34);
    }, "My project follows NASA's Galileo mission at Europa through its data archive. Galileo's main antenna never fully opened, so everything came home through a small backup antenna, a few bits per second. Of its Europa images, 547 remain readable. Taken more than twenty-five years ago, these frames still underpin much of what we say about Europa, including the possibility that it might support life. This short film follows one of them."],

    [root => {                                                   // 3 film
      root.classList.add("dark"); document.body.classList.add("inv");
      const v = el("video", "", root); v.src = FILM; v.playsInline = true; v.preload = "auto";
      v.addEventListener("ended", () => go(cur + 1));
      v.addEventListener("error", () => el("span", "tag machine missing", root, "FILM.MP4"));
      later(() => v.play().catch(() => {}), 400);
    }, "[film, about 2 min]"],

    [root => {                                                   // 4 question
      const cells = grid(root); root.classList.add("veil"); cells.forEach(x => fill(x, x.n));
      const a = el("div", "ask", root, "How does a world beyond our reach become something we <b>feel we know?</b>");
      later(() => a.classList.add("on"), 500);
    }, "The question driving the project is simple: how does a world beyond our reach become something we feel we know?"],

    [root => {                                                   // 5 readings rest on readings, longing shapes them
      const P = [["CONSISTENT WITH", "first strong evidence"], ["TENTATIVE", "suspected plumes"],
                 ["LARGELY QUIESCENT", "confirm water vapor"], ["NOT A LIFE DETECTION MISSION", "discover life under the ice"]];
      const w = el("div", "words", root); let t = 500;
      P.forEach(([a, b], i) => {
        const p = el("div", "pair", w), was = el("span", "was", p, a), now = el("span", "now", p, b), gap = [1500, 1150, 850, 600][i];
        later(() => was.classList.add("on"), t); later(() => was.classList.add("cut"), t + gap);
        later(() => now.classList.add("on"), t + gap + 260); t += gap * 2 + 300;
      });
    }, "We can't stand on Europa and check what we see. Every reading rests on other readings: remote observations, models, and the ways they support or challenge one another. I argue that longing enters here: the hope that we are not alone, and that there is somewhere else to go. It does not fake the data. It shapes which questions we keep asking of it."],

    [root => {                                                   // 6 cascade
      const d = el("img", "diagram", root); d.src = "diagram.jpg"; d.alt = "";
      const c = el("div", "claim", root), s = el("div", "steps", c);
      const tags = ["SIGNAL", "IMAGE", "PAPER", "HEADLINE"].map(w => el("span", "tag", s, w));
      const l = el("div", "line", c, "Every reading,<br><i>yes or no,</i><br>hands the question back.");
      later(() => d.classList.add("on"), 300);
      tags.forEach((t, i) => later(() => t.classList.add("on"), 1200 + i * 900));
      later(() => tags[3].classList.add("machine"), 1200 + 4 * 900);
      later(() => l.classList.add("on"), 5600);
    }, "I call this movement a cascade. Knowledge of a place no one can visit doesn't circulate back to its source to be checked. It only moves downstream, from signal to image, from image to paper, from paper to headline, multiplying on the way down and falling, almost as if by gravity, toward the hope of life. Scientists, the public, and I are all part of it. But those who produce and circulate interpretations carry particular responsibility for where it leads."],

    [root => {                                                   // 7 atlas: records
      const cells = grid(root); cells.forEach(x => fill(x, x.n));
      const seen = cells.filter(x => x.press).length;
      const big = el("div", "big", root, `<b>${seen}</b><small>/${cells.length}</small>`);
      later(() => cells.forEach(x => x.c.classList.add(x.press ? "seen" : "dim")), 2600);
      later(() => big.classList.add("on"), 3800);
    }, "To trace it, I built an archive called the Atlas. It brings every Galileo frame of Europa into one grid, showing where the mission looked, where transmission failed, and what never fully arrived. [Only these 50 reached the public through NASA's press.]"],

    [root => {                                                   // 8 atlas: fiction, voices
      const w = el("div", "rooms", root);
      const lane = (cls, name, srcs, speed) => {
        const L = el("div", "lane " + cls, w); el("span", "tag", L, name);
        const b = el("div", "belt", L); [...srcs, ...srcs].forEach(s => { const i = el("img", "", b); i.src = s; i.alt = ""; });
        return [b, speed];
      };
      const belts = [lane("fiction", "FICTION", R.fiction, -.35), lane("voices", "VOICES", R.press.slice(0, 120), .5)];
      let x = 0; const t0 = performance.now();
      const step = now => { const t = (now - t0) / 16;
        belts.forEach(([b, v]) => { const half = b.scrollWidth / 2; let o = (t * v) % half; if (o > 0) o -= half; b.style.transform = `translateX(${o}px)`; });
        raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, "Two other collections, Fiction and Voices, follow how these images were retold in papers, news, art, and conspiracy theory."],

    [root => {                                                   // 9 machine reading
      const F = Z.frames.find(f => f.k === "E12_12E0038") || Z.frames[0];
      const lens = el("div", "lens", root), im = el("img", "", lens); im.src = tile(F.k, 512); im.alt = "";
      const box = el("div", "box", lens, "<i></i><i></i><i></i><i></i>"), lab = el("span", "tag machine", box);
      const sc = el("div", "scale", root), bar = el("div", "bar", sc), km = el("span", "", sc);
      const step = i => { const L = F.levels[i], z = L.z, w = z.indexOf(Math.max(...z));
        im.style.transform = `scale(${1 / L.f})`;
        lab.textContent = `${Z.words[w].toUpperCase()} ${z[w] >= 0 ? "+" : ""}${z[w].toFixed(1)}σ`;
        box.classList.remove("jump"); void box.offsetWidth; box.classList.add("jump");
        bar.style.width = Math.max(8, 80 * L.f) + "px"; km.textContent = L.km.toFixed(1) + " KM"; };
      step(0); F.levels.forEach((_, i) => i && later(() => step(i), 1400 + i * 2300));
    }, "The turning point was a machine reading. I gave the frames to CLIP, a general vision-language model rather than one trained for planetary science, and matched them against phrases. It reads Europa as skin, as ground, as nothing it has a word for. That doesn't tell us what Europa is. It made the act of translation visible: how an image becomes attached to language, and how the language we bring shapes what we recognize, in my own reading too."],

    [root => {                                                   // 10 next semester
      root.classList.add("dark"); document.body.classList.add("inv"); noise(root);
      const y = el("span", "tag machine year", root, "SPRING 2027");
      const o = el("div", "own", root, "WHO OWNS<br>THE READING?");
      later(() => y.classList.add("on"), 1600); later(() => o.classList.add("on"), 2600);
    }, "This semester asks how Europa is read. Next semester, I want to ask who owns the reading: who controls the transmission networks and archives, and how private companies are reshaping the conditions under which other worlds become known."],
  ];

  // ------------------------------------------------------------------ navigation
  let cur = -1;
  function go(i) {
    i = Math.max(0, Math.min(SLIDES.length - 1, i));
    clear(); stage.innerHTML = ""; document.body.classList.remove("inv");
    const root = el("div", "shot", stage); cur = i; SLIDES[i][0](root);
    idx.textContent = String(i + 1).padStart(2, "0") + " / " + String(SLIDES.length).padStart(2, "0");
    notes.textContent = SLIDES[i][1] || "—";
    history.replaceState(null, "", "#" + (i + 1));
  }
  addEventListener("keydown", e => {
    if (["ArrowRight", " ", "PageDown", "Enter"].includes(e.key)) { e.preventDefault(); go(cur + 1); }
    else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(cur - 1); }
    else if (e.key === "r") go(cur);
    else if (e.key === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    else if (e.key === "h") document.getElementById("hud").classList.toggle("off");
    else if (e.key === "n") notes.hidden = !notes.hidden;
    else if (e.key === "p") { const v = stage.querySelector("video"); if (v) v.paused ? v.play() : v.pause(); }
  });
  addEventListener("resize", () => { if ([1, 3, 6].includes(cur)) go(cur); });
  go((parseInt(location.hash.slice(1)) || 1) - 1);
})();
