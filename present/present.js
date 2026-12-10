// Cascade · presentation sequence. → / space next, ← back, F fullscreen, H frame on/off, #n jumps to shot n.
(async () => {
  const D = await fetch("data/present.json").then(r => r.json());
  const Z = await fetch("../data/zoom.json").then(r => r.json());
  const tile = (k, s = 160) => `../img/ssi/${s}/${k}.jpg`;
  const stage = document.getElementById("stage");
  const idx = document.getElementById("idx");
  const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls;
    if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };

  // timers belong to the current shot and are cleared when it leaves
  let timers = [], raf = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const every = (fn, ms) => timers.push(setInterval(fn, ms));
  const clear = () => { timers.forEach(t => (clearTimeout(t), clearInterval(t))); timers = []; cancelAnimationFrame(raf); };

  // preload the grid tiles once
  D.cells.forEach(([k]) => { if (k) new Image().src = tile(k); });

  // ---------------------------------------------------------------- the sky (shots 1, 2)
  // Sidereus nuncius, 7 January 1610: Jupiter with three small stars, two east, one west
  const STARS = [[-150, 0], [-70, 2], [120, -1]];
  function sky(root, lit) {
    const s = el("div", "sky", root);
    const p = el("div", "planet" + (lit ? " on" : ""), s);
    const dots = STARS.map(([x, y]) => { const d = el("div", "dot" + (lit ? " on" : ""), s);
      d.style.left = x + "px"; d.style.top = y + "px"; return d; });
    return { s, p, dots };
  }

  // ---------------------------------------------------------------- grid layout
  function layout(n, W, H, gap = 2) {
    let best = { c: 1, s: 0 };
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c), s = Math.floor(Math.min((W - gap * (c - 1)) / c, (H - gap * (r - 1)) / r));
      if (s > best.s) best = { c, r, s };
    }
    return best;
  }
  function grid(root) {
    const pad = 22 + 40, W = innerWidth - pad * 2, H = innerHeight - pad * 2 - 24;
    const L = layout(D.cells.length, W, H);
    const g = el("div", "grid", root);
    g.style.gridTemplateColumns = `repeat(${L.c}, ${L.s}px)`;
    g.style.gridAutoRows = L.s + "px";
    g.style.left = (innerWidth - (L.c * L.s + (L.c - 1) * 2)) / 2 + "px";
    g.style.top = pad + 24 + (H - (L.r * L.s + (L.r - 1) * 2)) / 2 + "px";
    const cells = D.cells.map(([k, n, press]) => {
      const c = el("div", "cell", g);
      if (k) { const i = el("img", "", c); i.src = tile(k); i.alt = ""; }
      return { c, k, n, press, got: 0 };
    });
    return cells;
  }
  const fill = (x, part) => {           // part of n pieces returned
    if (!x.k) { x.c.classList.add("void"); return; }
    x.got = part;
    if (part >= x.n) { x.c.classList.remove("p1"); x.c.classList.add("full"); }
    else { x.c.classList.add("p1"); x.c.style.setProperty("--rest", (100 * (1 - part / x.n)).toFixed(0) + "%"); }
  };

  // ---------------------------------------------------------------- shots
  const SHOTS = [
    // 1 · an invitation: the poster thins out to the first record, three points of light
    root => {
      const im = el("img", "poster", root); im.src = "../img/almost/0.png"; im.alt = "";
      const k = sky(root, false);
      later(() => im.classList.add("gone"), 2600);
      later(() => k.p.classList.add("on"), 4200);
      k.dots.forEach((d, i) => later(() => d.classList.add("on"), 4900 + i * 700));
    },
    // 2 · a name: one point is labelled, and becomes a world
    root => {
      const k = sky(root, true), d = k.dots[1];
      const disc = el("img", "disc", root); disc.src = tile(D.disc, 512); disc.alt = "";
      const name = el("span", "tag name", root, "EUROPA");
      const r = d.getBoundingClientRect();
      name.style.left = r.left + 10 + "px"; name.style.top = r.top - 22 + "px";
      later(() => { [k.p, k.dots[0], k.dots[2]].forEach(e => e.classList.add("fade")); }, 1600);
      later(() => { disc.classList.add("on"); d.classList.add("fade");
        const v = innerHeight * .64; name.style.left = innerWidth / 2 - v / 2 + "px"; name.style.top = innerHeight / 2 - v / 2 - 22 + "px"; }, 2200);
    },
    // 3 · what came back: 550 exposures, one after another; split ones arrive in pieces; four never do
    root => {
      const cells = grid(root);
      const m = el("div", "meter", root);
      el("span", "tag", m, "10 BIT/S");
      const cnt = el("span", "count", m, "000");
      const queue = [];                                  // [cell, piece] in arrival order
      cells.forEach((x, i) => { for (let p = 1; p <= Math.max(1, x.n); p++) queue.push([i + (p - 1) * 37, x, p]); });
      queue.sort((a, b) => a[0] - b[0]);
      let q = 0, done = 0;
      every(() => {
        for (let s = 0; s < 2 && q < queue.length; s++, q++) {
          const [, x, p] = queue[q]; fill(x, p);
          if (p === Math.max(1, x.n) && x.k) cnt.textContent = String(++done).padStart(3, "0");
        }
      }, 34);
    },
    // 4 · what was seen: the few that reached the public
    root => {
      const cells = grid(root);
      cells.forEach(x => fill(x, x.n));
      const seen = cells.filter(x => x.press).length;
      const big = el("div", "big", root, `<b>${seen}</b><small>/${cells.length}</small>`);
      later(() => cells.forEach(x => { if (x.press) x.c.classList.add("seen"); else x.c.classList.add("dim"); }), 900);
      later(() => big.classList.add("on"), 2200);
    },
    // 5 · how it is read: one frame, looked at closer and closer, by a model trained on public language
    root => {
      const F = Z.frames.find(f => f.k === "E12_12E0038") || Z.frames[0];
      const lens = el("div", "lens", root);
      const im = el("img", "", lens); im.src = tile(F.k, 512); im.alt = "";
      const box = el("div", "box", lens, "<i></i><i></i><i></i><i></i>");
      const lab = el("span", "tag machine", box);
      const sc = el("div", "scale", root); const bar = el("div", "bar", sc); const km = el("span", "", sc);
      const step = i => {
        const L = F.levels[i], z = L.z, w = z.indexOf(Math.max(...z));
        im.style.transform = `scale(${1 / L.f})`;
        lab.textContent = `${Z.words[w].toUpperCase()} ${z[w] >= 0 ? "+" : ""}${z[w].toFixed(1)}σ`;
        box.classList.remove("jump"); void box.offsetWidth; box.classList.add("jump");
        bar.style.width = Math.max(8, 80 * L.f) + "px"; km.textContent = L.km.toFixed(1) + " KM";
      };
      step(0);
      F.levels.forEach((_, i) => i && later(() => step(i), 1400 + i * 2300));
    },
    // 6 · how it is retold: each retelling a little more certain, each a little faster
    root => {
      const P = [["CONSISTENT WITH", "first strong evidence"], ["TENTATIVE", "suspected plumes"],
                 ["LARGELY QUIESCENT", "confirm water vapor"], ["NOT A LIFE DETECTION MISSION", "discover life under the ice"]];
      const w = el("div", "words", root);
      let t = 500;
      P.forEach(([a, b], i) => {
        const p = el("div", "pair", w), was = el("span", "was", p, a), now = el("span", "now", p, b);
        const gap = [1500, 1150, 850, 600][i];
        later(() => was.classList.add("on"), t);
        later(() => was.classList.add("cut"), t + gap);
        later(() => now.classList.add("on"), t + gap + 260);
        t += gap * 2 + 300;
      });
    },
    // 7 · not yet
    root => {
      root.classList.add("dark"); document.body.classList.add("inv");
      const c = el("canvas", "noise", root), x = c.getContext("2d");
      c.width = Math.ceil(innerWidth / 4); c.height = Math.ceil(innerHeight / 4);
      const img = x.createImageData(c.width, c.height);
      const draw = () => { const a = img.data;
        for (let i = 0; i < a.length; i += 4) { const v = Math.random() < .5 ? 11 : 30 + Math.random() * 50; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
        x.putImageData(img, 0, 0); raf = requestAnimationFrame(draw); };
      draw();
      later(() => c.classList.add("on"), 50);
      const y = el("span", "tag machine year", root, "2030");
      const n = el("div", "notyet", root, "NOT YET");
      later(() => y.classList.add("on"), 2400);
      later(() => n.classList.add("on"), 3600);
    },
  ];

  // ---------------------------------------------------------------- navigation
  let cur = -1;
  function go(i) {
    i = Math.max(0, Math.min(SHOTS.length - 1, i));
    clear(); stage.innerHTML = ""; document.body.classList.remove("inv");
    const root = el("div", "shot", stage);
    cur = i; SHOTS[i](root);
    idx.textContent = String(i + 1).padStart(2, "0") + " / " + String(SHOTS.length).padStart(2, "0");
    history.replaceState(null, "", "#" + (i + 1));
  }
  addEventListener("keydown", e => {
    if (["ArrowRight", " ", "PageDown", "Enter"].includes(e.key)) { e.preventDefault(); go(cur + 1); }
    else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(cur - 1); }
    else if (e.key === "r") go(cur);
    else if (e.key === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    else if (e.key === "h") document.getElementById("hud").classList.toggle("off");
  });
  addEventListener("resize", () => { if (cur === 2 || cur === 3) go(cur); });
  go((parseInt(location.hash.slice(1)) || 1) - 1);
})();
