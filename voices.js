// Atlas v0 — Voices page. The same public-imagination items (NASA press, Wikipedia, statements, fiction, English
// history) re-arrange between four states; state 3 follows one documented line, the Europa plume, through time. Data: data/voices.json (scripts/build_atlas_voices.py, from the H2 run
// in output/h2_content_v0). One clock: every movement is computed per frame in loop().
(() => {
  "use strict";
  const stage = document.getElementById("stage"), cvs = document.getElementById("dots"), ctx = cvs.getContext("2d");
  const hover = document.getElementById("hover"), note = document.getElementById("vnote"), echo = document.getElementById("echo");
  const overlay = document.getElementById("overlay"), ov = document.getElementById("ov"), panel = document.getElementById("panel");
  const STATES = ["said", "about", "plume", "echo"];
  const VNAME = ["NASA press", "Wikipedia", "statements", "fiction", "history"];
  const VSUB = ["captions of NASA images", "Europa article, 10 revisions", "coded claims, all periods",
                "Wikipedia passages on each work", "English passages"];
  const LANG = { en: "English", de: "German", fr: "French", it: "Italian", la: "Latin", ja: "Japanese", zh: "Chinese" };
  const DUR = 1500, STAG = 1000;   // slow, step-wise: tiles leave in reading order of where they arrive

  let D, M, T = [], PAP = [], LAB = [];
  let state = "said", sel = null;
  let W = innerWidth, H = innerHeight, F = { x: 0, y: 0, w: 1, h: 1 }, L = {};
  const cam = { x: 0, y: 0, z: 1 }, goal = { x: 0, y: 0, z: 1 };
  let anim = null, camAnim = null, dirty = true, selTag = null;
  let chap = 0, CT = [], litP = new Map();   // plume: active chapter, its name tags, its lit papers
  const storyEl = document.getElementById("plume");
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const cl = v => Math.max(0, Math.min(1, v));
  const green = s => cl((s - .08) / (.55 - .08)) * .92;   // cosine .08 -> no green, .55 -> full
  const pct = v => Math.round(v * 100) + "%";

  fetch("data/voices.json", { cache: "no-cache" }).then(r => r.json()).then(init);

  function init(data) {
    D = data; M = D.meta;
    W = innerWidth || 1024; H = innerHeight || 768;
    if (W < 600) { panel.classList.add("folded"); document.getElementById("fold").textContent = "+"; }
    D.items.forEach((r, i) => {
      const e = document.createElement("div");
      e.className = "vt v" + r.v + (r.pl ? " pl" : ""); e.dataset.i = i;   // pl: mentions plumes or water vapour
      if (r.img) {
        const img = new Image(); img.alt = ""; img.decoding = "async"; img.draggable = false;
        let tries = 0;
        img.onerror = () => { if (tries++ < 4) setTimeout(() => (img.src = r.img + "?r=" + tries), 300 * tries); };
        img.src = r.img; e.appendChild(img);
      } else {
        const t = document.createElement("div"); t.className = "tx"; t.textContent = r.ex.slice(0, 420); e.appendChild(t);
      }
      stage.appendChild(e);
      T.push({ r, e, cur: null, from: null, to: null, delay: 0, vis: null, g: -1 });
    });
    D.papers.forEach(p => PAP.push({ p, cur: null, from: null, to: null }));
    selTag = document.createElement("div"); selTag.className = "vlab lbl seltag"; selTag.style.opacity = 0; stage.appendChild(selTag);
    buildStory();
    computeAll();
    const want = (location.hash || "").slice(1);
    setState(STATES.includes(want) ? want : "said", true);
    bind();
    requestAnimationFrame(loop);
  }

  function frame() {
    const m = Math.round(Math.max(16, Math.min(W, H) * 0.05));
    const top = W < 700 ? 66 : W < 1600 ? 54 : 42;   // room for the grey note (up to three lines)
    F = { x: m, y: m + top, w: W - 2 * m, h: H - 2 * m - top };
    note.style.transform = `translate(${m}px, ${m - 4}px)`;
    note.style.maxWidth = Math.min(W - 2 * m, 760) + "px";
  }

  // ---------------------------------------------------------------- layouts
  function computeAll() {
    frame();
    LAB.forEach(l => l.e.remove()); LAB = [];
    L.said = saidLayout();
    L.about = aboutLayout();
    L.echo = L.about;
    L.plume = plumeLayout();
  }
  const storyW = () => (W >= 900 ? Math.round(Math.min(400, Math.max(300, W * .27))) : 0);

  function label(cls, text, x, y, st, html) {
    const e = document.createElement("div"); e.className = cls;
    if (html) e.innerHTML = text; else e.textContent = text;
    stage.appendChild(e); LAB.push({ e, x, y, st }); return e;
  }

  // 1 · how it is said: positions from the raw-space projection, each tile in the free grid cell nearest its point
  function saidLayout() {
    const N = T.length, s = Math.max(4, Math.floor(Math.sqrt(F.w * F.h * 0.28 / N)));
    const cols = Math.floor(F.w / s), rows = Math.floor(F.h / s);
    const ox = F.x + (F.w - cols * s) / 2, oy = F.y + (F.h - rows * s) / 2;
    const used = new Uint8Array(cols * rows), pos = new Map();
    const med = [0, 1, 2, 3, 4].map(v => medXY(T.filter(t => t.r.v === v).map(t => t.r.xy)));
    const order = T.map((t, i) => i).sort((a, b) => dist(T[a].r.xy, med[T[a].r.v]) - dist(T[b].r.xy, med[T[b].r.v]));
    for (const i of order) {
      const x = cl(T[i].r.xy[0]), y = cl(T[i].r.xy[1]), c0 = Math.round(x * (cols - 1)), r0 = Math.round(y * (rows - 1));
      let best = null;
      for (let rad = 0; rad < Math.max(cols, rows) && !best; rad++) {
        for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
          const c = c0 + dc, r = r0 + dr;
          if (c < 0 || r < 0 || c >= cols || r >= rows || used[r * cols + c]) continue;
          const d = dc * dc + dr * dr;
          if (!best || d < best.d) best = { c, r, d };
        }
      }
      used[best.r * cols + best.c] = 1;
      pos.set(i, [ox + (best.c + .5) * s, oy + (best.r + .5) * s, s - (s > 6 ? 1 : 0)]);
    }
    const out = p => p.xy[0] < 0 || p.xy[0] > 1 || p.xy[1] < 0 || p.xy[1] > 1;   // the few outlying papers: not drawn
    const dots = D.papers.map(p => [ox + cl(p.xy[0]) * cols * s, oy + cl(p.xy[1]) * rows * s, out(p) ? .01 : 1.3]);
    // names: above each voice's cluster
    for (let v = 0; v < 5; v++) {
      const ps = T.map((t, i) => [t, pos.get(i)]).filter(([t]) => t.r.v === v).map(([, p]) => p);
      const xs = ps.map(p => p[0]).sort((a, b) => a - b), ys = ps.map(p => p[1]).sort((a, b) => a - b);
      const x = xs[Math.floor(xs.length / 2)], y = ys[Math.floor(ys.length * .04)] - s / 2 - 16;
      label("vlab lbl", `${VNAME[v]} · ${M.counts[["press", "wikipedia", "statement", "fiction", "history"][v]]}`, x, y, "said");
    }
    const pm = medXY(D.papers.map(p => p.xy));
    label("vlab lbl", `science · ${M.n_papers.toLocaleString("en")} papers`, ox + pm[0] * cols * s, oy + pm[1] * rows * s, "said");
    return { pos, dots, s };
  }

  // 2 · what it is about: 12 science topics (columns) x 5 voices (rows); the papers' topic band on top
  function aboutLayout() {
    const K = M.topics.length, LW = Math.min(150, Math.max(92, F.w * .11)), cw = (F.w - LW) / K;   // names on the right: the panel floats bottom-left
    const LX = F.x + F.w - LW + 10, RMIN = 46;   // a row is at least tall enough for its name and note
    const HH = 52, PB = Math.max(60, F.h * .17), RG = 14;
    const cells = [...Array(5)].map(() => [...Array(K)].map(() => []));
    T.forEach((t, i) => cells[t.r.v][t.r.t].push(i));
    cells.forEach(row => row.forEach(c => c.sort((a, b) => T[b].r.s - T[a].r.s)));
    const maxc = cells.map(row => Math.max(1, ...row.map(c => c.length)));
    let s = 30, cpr = 1, rowsN = [];
    for (; s >= 2; s -= .25) {
      cpr = Math.floor((cw - 6) / s); if (cpr < 1) continue;
      rowsN = maxc.map(n => Math.ceil(n / cpr));
      const total = HH + PB + 10 + rowsN.reduce((a, r) => a + Math.max(RMIN, r * s) + RG, 0);
      if (total <= F.h) break;
    }
    const pos = new Map(), gx = s > 6 ? 1 : 0;
    let y = F.y + HH + PB + 10;
    const rowY = [];
    for (let v = 0; v < 5; v++) {
      rowY.push(y);
      for (let k = 0; k < K; k++) {
        const x0 = F.x + k * cw + 3;
        cells[v][k].forEach((i, j) => pos.set(i, [x0 + (j % cpr + .5) * s, y + RG + (Math.floor(j / cpr) + .5) * s, s - gx]));
        const sh = M.share[M.voices[v]][k], fl = M.flag[M.voices[v]][k];
        if (cells[v][k].length) label("vnum" + (fl === "OVER" ? " lbl" : ""), pct(sh), x0, y + 1, "about");
      }
      const key = M.voices[v];
      label("vlab lbl", VNAME[v], LX, y + RG, "about");
      label("vsub", `${M.counts[key]} · ${VSUB[v]}<br>median closeness ${M.median_strength[key].toFixed(2)}`, LX, y + RG + 17, "about", true).style.width = (LW - 12) + "px";
      y += RG + Math.max(RMIN, rowsN[v] * s);
    }
    // papers: dots in each topic column, most central first
    const dots = D.papers.map(() => [F.x + F.w / 2, F.y, .01]), byT = [...Array(K)].map(() => []);
    D.papers.forEach((p, j) => { if (p.t >= 0) byT[p.t].push(j); });   // story-only papers (t = -1) are not in a topic
    const py0 = F.y + HH;
    byT.forEach((js, k) => {
      js.sort((a, b) => D.papers[b].s - D.papers[a].s);
      const x0 = F.x + k * cw + 3, avail = cw - 6;
      let d = 8; for (; d > .6; d -= .1) { const c = Math.floor(avail / d); if (c && Math.ceil(js.length / c) * d <= PB - 4) break; }
      const c = Math.max(1, Math.floor(avail / d));
      js.forEach((j, n) => (dots[j] = [x0 + (n % c + .5) * d, py0 + (Math.floor(n / c) + .5) * d, Math.max(.6, d * .32)]));
      const w = M.topics[k].words.split(" ");
      label("vlab lbl", w[0], x0, F.y, "about").style.maxWidth = (cw - 6) + "px";
      label("vsub", `${w.slice(1, 3).join(" ")}<br>${M.topics[k].n} · ${pct(M.topics[k].share)}`, x0, F.y + 17, "about", true).style.width = (cw - 6) + "px";
    });
    label("vlab lbl", "science", LX, py0, "about");
    label("vsub", `${M.n_papers.toLocaleString("en")} papers in 12 topics<br>median closeness ${M.median_strength_papers.toFixed(2)}`, LX, py0 + 17, "about", true).style.width = (LW - 12) + "px";
    return { pos, dots, s, rowY };
  }

  // 3 · the plume: the same items in time lanes (one lane per voice, papers as a histogram on top)
  function plumeLayout() {
    const PANEL = W >= 700 ? 176 : 0;   // the floating panel sits bottom-left: the time axis starts to its right
    const SW = storyW(), X0 = F.x + PANEL, WW = F.w - PANEL - SW - (SW ? 24 : 0);
    const NB = 68, bin = y => (y == null || isNaN(y) ? 0 : y < 1975 ? 1 + Math.min(14, Math.max(0, Math.floor((y - 1600) / 25))) : 16 + Math.min(51, y - 1975));
    const cw = WW / (NB + 1.2), xcol = b => X0 + (b + (b >= 1 ? .6 : 0) + (b >= 16 ? .6 : 0)) * cw;
    const LR = 18, AX = 18, PB = Math.max(70, F.h * .24);
    const lanes = [0, 1, 2, 3, 4];
    const cells = lanes.map(() => [...Array(NB)].map(() => []));
    T.forEach((t, i) => cells[t.r.v][bin(t.r.yr)].push(i));
    cells.forEach(row => row.forEach(c => c.sort((a, b) => (T[b].r.pl - T[a].r.pl) || (T[a].r.yr || 0) - (T[b].r.yr || 0))));
    const maxc = cells.map(row => Math.max(1, ...row.map(c => c.length)));
    // each lane gets a share of the height and its own tile size (the 2024 press column — the Clipper launch — is
    // 276 images; one size for all lanes would make every other lane unreadable). Sizes differ: see the hover.
    const A = F.h - LR - PB - lanes.length * LR - AX - 10, WT = [.36, .14, .16, .12, .22];
    const ss = [], cs = [], hs = [];
    lanes.forEach(v => {
      let s = Math.min(16, cw - 1), c = 1;
      for (; s > 1; s -= .1) { c = Math.max(1, Math.floor((cw - 1) / s)); if (Math.ceil(maxc[v] / c) * s <= A * WT[v]) break; }
      ss.push(s); cs.push(c); hs.push(Math.ceil(maxc[v] / c) * s);
    });
    const s = Math.min(...ss), pos = new Map();
    let y = F.y + LR + PB;
    lanes.forEach(v => {
      y += LR;
      const bottom = y + hs[v], sv = ss[v], c = cs[v], gx = sv > 5 ? 1 : 0;
      cells[v].forEach((js, b) => js.forEach((i, j) => pos.set(i, [xcol(b) + (j % c + .5) * sv, bottom - (Math.floor(j / c) + .5) * sv, sv - gx])));
      label("vlab lbl", `${VNAME[v]}`, X0, y - LR + 2, "plume");
      y = bottom + 4;
    });
    // papers: a histogram per column, papers on plumes at the bottom of each bar
    const pb = [...Array(NB)].map(() => []);
    D.papers.forEach((p, j) => pb[bin(parseInt(p.y))].push(j));
    pb.forEach(js => js.sort((a, b) => (D.papers[b].pl - D.papers[a].pl)));
    const mp = Math.max(...pb.map(js => js.length));
    let d = 6; for (; d > .5; d -= .05) { const cc = Math.floor((cw - 1) / d); if (cc && Math.ceil(mp / cc) * d <= PB - 4) break; }
    const cc = Math.max(1, Math.floor((cw - 1) / d)), pbot = F.y + LR + PB;
    const dots = new Array(D.papers.length);
    pb.forEach((js, b) => js.forEach((j, n) => (dots[j] = [xcol(b) + (n % cc + .5) * d, pbot - (Math.floor(n / cc) + .5) * d, Math.max(.5, d * .36)])));
    label("vlab lbl", "science papers", X0, F.y + 2, "plume");
    label("vsub", "dark = mentions plumes or water vapour", X0 + 118, F.y + 4, "plume").style.whiteSpace = "nowrap";
    const ty = y + 4;
    label("vsub", "n.d.", xcol(0), ty, "plume");
    [1600, 1700, 1800, 1900].forEach(yy => label("vsub", String(yy), xcol(bin(yy)), ty, "plume"));
    [1980, 1990, 2000, 2010, 2020].forEach(yy => label("vsub", String(yy), xcol(bin(yy)), ty, "plume"));
    label("vsub", "25-year bins", xcol(1), ty + 12, "plume");
    label("vsub", "years", xcol(16), ty + 12, "plume");
    return { pos, dots, s, d };
  }

  function medXY(a) {
    const xs = a.map(p => p[0]).sort((x, y) => x - y), ys = a.map(p => p[1]).sort((x, y) => x - y);
    return [xs[xs.length >> 1], ys[ys.length >> 1]];
  }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  // ---------------------------------------------------------------- states
  function setState(name, instant) {
    const prevLayout = L[state];
    state = name;
    history.replaceState(null, "", "#" + name);
    document.querySelectorAll("#states button").forEach(b => b.classList.toggle("on", b.dataset.state === name));
    const Lt = L[name], now = performance.now();
    const rank = new Map([...Lt.pos.entries()].sort((a, b) => (a[1][1] - b[1][1]) || (a[1][0] - b[1][0])).map(([i], n) => [i, n]));
    T.forEach((t, i) => {
      const to = Lt.pos.get(i);
      t.from = t.cur || to; t.to = to;
      t.delay = instant || prevLayout === Lt ? 0 : (rank.get(i) / T.length) * STAG;
      if (instant) t.cur = to;
    });
    PAP.forEach((d, j) => { d.from = d.cur || Lt.dots[j]; d.to = Lt.dots[j]; if (instant) d.cur = d.to; });
    if (!instant && prevLayout !== Lt) anim = { t0: now };
    if (name === "echo" && sel == null) sel = defaultSel();
    T.forEach(t => {
      const g = name === "said" || name === "plume" ? 0 : green(t.r.s);
      if (g !== t.g) { t.e.style.setProperty("--g", g.toFixed(3)); t.g = g; }
    });
    LAB.forEach(l => (l.e.style.opacity = (l.st === name || (l.st === "about" && name === "echo")) ? 1 : 0));
    writeNote();
    applySel();
    storyEl.hidden = name !== "plume";
    stage.classList.toggle("plume", name === "plume");
    applyChapter();
    dirty = true;
  }

  function writeNote() {
    const r = M.readable, n = M.counts;
    const raw = pct(r["T0 raw"]), cen = pct(r["T2 centre per source x language"]);
    note.innerHTML = {
      said: `<b>1 · how it is said</b> — raw text space (${M.space}), seen through the flat projection that keeps the six sources furthest apart. Grey dots: ${M.n_papers.toLocaleString("en")} science papers. From its 10 nearest neighbours a text's source is named correctly ${raw} of the time (chance 17 %): the model first hears who is speaking.`,
      about: `<b>2 · what it is about</b> — each source minus its own average: the conditions change, not the view. Columns are 12 topics found in the papers; every item sits under the nearest one, closest first; green = how close. Percent = share of the voice; black = more than the papers' share. Source still named ${cen} of the time.`,
      plume: `<b>3 · the plume</b> — one documented line through the same items, in time. Lanes: papers (a bar per year; dark = mentions plumes or water vapour), then each public voice. Read the chapters on the right: each lights the items, papers and records it names, with the relation recorded in the evidence graph and one number from the model or the data.`,
      echo: `<b>4 · echo</b> — choose any item: its three nearest papers light up in the science band. Fiction (${n.fiction}) and history attach weakly (median ${M.median_strength.fiction.toFixed(2)} and ${M.median_strength.history.toFixed(2)} against ${M.median_strength_papers.toFixed(2)} for papers): their echoes are leads for reading, not relations.`,
    }[state];
  }

  function defaultSel() {
    const i = T.findIndex(t => /Year We Make Contact/.test(t.r.name));
    return i >= 0 ? i : T.findIndex(t => t.r.v === 3);
  }

  function applySel() {
    const on = state === "echo" && sel != null;
    T.forEach((t, i) => { t.e.classList.toggle("off", on && i !== sel); t.e.classList.toggle("sel", sel === i); });
    if (on) showEcho(sel); else echo.hidden = true;
    selTag.style.opacity = on ? 1 : 0;
    if (on) selTag.textContent = (T[sel].r.name || T[sel].r.id).toUpperCase();
    dirty = true;
  }

  // ---------------------------------------------------------------- the plume story
  function buildStory() {
    const fr = f => `<a class="fr" href="records.html#flyby" title="${esc(f.label + " " + f.time)}"><img src="img/ssi/160/${f.k}.jpg" alt="${esc(f.label)}" loading="lazy"></a>`;
    storyEl.innerHTML = `<p class="note">Europa's plume, 1610–2026. Chapter texts are drafts (Claude); relations come from the
      evidence graph (data/sources/evidence_edges.csv), marked when not yet confirmed.</p>` + D.story.map(c => `
      <section class="chap" data-c="${c.ch}">
        <span class="lbl">${esc(c.label)}</span>
        <h3>${esc(c.title)}</h3>
        ${c.images.length ? `<div class="gal">${c.images.map((g, k) => `<figure class="${k ? "sm" : "lg"}"><img src="${g.src}" alt="${esc(g.what)}" loading="lazy"><figcaption>${esc(g.what)} · ${esc(g.credit)} · ${esc(g.rights)}</figcaption></figure>`).join("")}</div>` : ""}
        <p class="lede">${esc(c.text.replace(/^DRAFT \(Claude\)\. /, ""))}</p>
        ${c.frames.length ? `<div class="frames">${c.frames.map(fr).join("")}</div><span class="note">${c.frames.length} Galileo SSI frames of the E12 flyby, 16 Dec 1997 — open them in Records › flyby</span>` : ""}
        ${c.edges.map(e => `<div class="edge"><span class="note">${esc(e.src)} → ${esc(e.dst)} · ${esc(e.stance)}${e.confirmed ? "" : " · not yet confirmed"}</span>${esc(e.change)}</div>`).join("")}
        ${c.notes.map(n => `<p class="${n.startsWith("Model") ? "mnote" : "dnote"}">${esc(n)}</p>`).join("")}
      </section>`).join("") + `<div style="height:40vh"></div>`;
    storyEl.addEventListener("scroll", onStoryScroll, { passive: true });
    storyEl.querySelectorAll(".chap").forEach(e => (e.onclick = ev => {
      if (ev.target.closest("a")) return;
      setChapter(+e.dataset.c, true);
    }));
  }
  function onStoryScroll() {
    if (state !== "plume") return;
    const secs = [...storyEl.querySelectorAll(".chap")], lim = storyEl.scrollTop + storyEl.clientHeight * .33;
    let c = 0; secs.forEach(e => { if (e.offsetTop <= lim) c = +e.dataset.c; });
    if (c !== chap) setChapter(c, false);
  }
  function setChapter(c, scroll) {
    chap = c;
    if (scroll) {
      const e = storyEl.querySelector(`.chap[data-c="${c}"]`), y0 = storyEl.scrollTop, y1 = e.offsetTop - 8, t0 = performance.now();
      const step = now => { const p = Math.min(1, (now - t0) / 700); storyEl.scrollTop = y0 + (y1 - y0) * ease(p); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
    applyChapter();
  }
  function applyChapter() {
    CT.forEach(x => x.e.remove()); CT = []; litP = new Map();
    const on = state === "plume";
    storyEl.querySelectorAll(".chap").forEach(e => e.classList.toggle("on", on && +e.dataset.c === chap));
    if (!on) { dirty = true; return; }
    const c = D.story.find(x => x.ch === chap), set = new Set(c.items);
    T.forEach((t, i) => {
      t.e.classList.toggle("off", !set.has(i));
      const g = set.has(i) ? .9 : 0;
      if (g !== t.g) { t.e.style.setProperty("--g", g.toFixed(3)); t.g = g; }
    });
    const tag = (text, kind, i) => { const e = document.createElement("div"); e.className = "vlab lbl ctag2"; e.textContent = text.toUpperCase(); stage.appendChild(e); CT.push({ e, kind, i }); };
    if (c.items.length <= 4) c.items.forEach(i => tag(T[i].r.name || T[i].r.id, "item", i));
    else if (c.items.length) tag(`${c.items.length} items lit`, "item", c.items[0]);
    c.papers.forEach(j => { litP.set(j, 1); tag(`${D.papers[j].y} · ${D.papers[j].n}`.slice(0, 64), "paper", j); });
    dirty = true;
  }

  function paperLine(j, c) {
    const p = D.papers[j];
    return `<li><span class="c" style="background:color-mix(in srgb, var(--accent) ${Math.round(green(c) * 100)}%, var(--ground))">${c.toFixed(2)}</span><span>${esc(p.y + " · " + p.n)}<span class="note">${p.t >= 0 ? "topic: " + esc(M.topics[p.t].words) : "not a landmark paper"}</span></span></li>`;
  }

  function showEcho(i) {
    const r = T[i].r;
    echo.innerHTML = `<button class="x" aria-label="Close">×</button>
      <span class="lbl">${esc(VNAME[r.v])}</span>
      <h2 style="font-size:13px;margin:8px 0 0">${esc(r.name || r.id)}</h2>
      <span class="note">${esc([LANG[r.lang] || r.lang, r.date].filter(Boolean).join(" · "))} · topic: ${esc(M.topics[r.t].words)} · closeness ${r.s.toFixed(2)}</span>
      <p class="lede">${esc(r.ex.slice(0, 500))}${r.ex.length > 500 ? "…" : ""}</p>
      <h3>nearest science, sources centred</h3><ol>${r.p.map(([j, c]) => paperLine(j, c)).join("")}</ol>
      <h3>nearest in the raw space</h3><span class="note">${esc(r.raw)}</span>
      <button class="more">details</button>`;
    echo.hidden = false;
    echo.querySelector(".x").onclick = () => { sel = null; applySel(); };
    echo.querySelector(".more").onclick = () => openItem(i);
  }

  // ---------------------------------------------------------------- render loop
  function loop(now) {
    if (anim) {
      let done = true;
      for (const t of T) {
        let p = (now - anim.t0 - t.delay) / DUR; if (p < 1) done = false;
        p = ease(cl(p));
        const a = t.from, b = t.to;
        t.cur = [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, Math.exp(Math.log(a[2]) + (Math.log(b[2]) - Math.log(a[2])) * p)];
      }
      const pd = ease(cl((now - anim.t0) / (DUR + STAG)));
      for (const d of PAP) { const a = d.from, b = d.to; d.cur = [a[0] + (b[0] - a[0]) * pd, a[1] + (b[1] - a[1]) * pd, a[2] + (b[2] - a[2]) * pd]; }
      if (done && pd >= 1) anim = null;
      dirty = true;
    }
    if (camAnim) {
      const p = Math.min(1, (now - camAnim.t0) / camAnim.dur), e = ease(p), A = camAnim.from, B = camAnim.to;
      cam.z = Math.exp(Math.log(A.z) + (Math.log(B.z) - Math.log(A.z)) * e);
      cam.x = A.x + (B.x - A.x) * e; cam.y = A.y + (B.y - A.y) * e; Object.assign(goal, cam);
      if (p >= 1) camAnim = null; dirty = true;
    } else {
      clampCam(goal);
      const k = .22, dz = Math.log(goal.z / cam.z);
      if (Math.abs(dz) > 1e-4 || Math.abs(goal.x - cam.x) * cam.z > .2 || Math.abs(goal.y - cam.y) * cam.z > .2) {
        cam.z *= Math.exp(dz * k); cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; dirty = true;
      }
    }
    if (dirty) { render(); dirty = false; }
    requestAnimationFrame(loop);
  }
  const sx = x => (x - cam.x) * cam.z + W / 2, sy = y => (y - cam.y) * cam.z + H / 2;

  function render() {
    for (const t of T) {
      const [x, y, s] = t.cur, size = Math.max(1, s * cam.z), px = sx(x) - size / 2, py = sy(y) - size / 2;
      const vis = px > -size && px < W && py > -size && py < H;
      if (vis !== t.vis) { t.e.style.display = vis ? "" : "none"; t.vis = vis; }
      if (vis) t.e.style.transform = `translate(${px}px, ${py}px) scale(${size / 100})`;
    }
    for (const l of LAB) l.e.style.transform = `translate(${sx(l.x)}px, ${sy(l.y)}px)`;
    // chapter name tags: beside their item or paper, flipped left before the story column, nudged apart
    const lim = W - (state === "plume" ? storyW() + 36 : 12), placed = [];
    for (const x of CT) {
      const P = x.kind === "item" ? T[x.i].cur : PAP[x.i].cur, h = Math.max(3, P[2] * cam.z * (x.kind === "paper" ? 2.4 : .5));
      const w = x.w || (x.w = x.e.offsetWidth);
      let px = sx(P[0]) + h + 5; if (px + w > lim) px = sx(P[0]) - h - 5 - w;
      let py = sy(P[1]) - 7;
      while (placed.some(q => Math.abs(q[1] - py) < 15 && px < q[0] + q[2] && q[0] < px + w)) py += 16;
      placed.push([px, py, w]);
      x.e.style.transform = `translate(${px}px, ${py}px)`;
    }
    if (sel != null && state === "echo") {   // the chosen item keeps its name beside it
      const [x, y, s] = T[sel].cur, h = s * cam.z / 2;
      selTag.style.transform = `translate(${sx(x) + h + 6}px, ${sy(y) - 7}px)`;
    }
    // papers
    const dpr = devicePixelRatio || 1;
    if (cvs.width !== Math.round(W * dpr) || cvs.height !== Math.round(H * dpr)) {
      cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr); cvs.style.width = W + "px"; cvs.style.height = H + "px";
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const lit = state === "echo" && sel != null ? new Map(T[sel].r.p) : state === "plume" && litP.size ? litP : null;
    const base = lit ? "rgba(17,17,17,.16)" : "rgba(17,17,17,.42)";
    for (const d of PAP) {
      if (d.cur[2] < .05) continue;
      const r = Math.max(.5, d.cur[2] * cam.z), x = sx(d.cur[0]), y = sy(d.cur[1]);
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      ctx.fillStyle = state === "plume" ? (d.p.pl ? "rgba(17,17,17,.78)" : "rgba(17,17,17,.14)") : base;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    if (lit) {
      const acc = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#b8ff2e";
      for (const [j] of lit) {
        const d = PAP[j], x = sx(d.cur[0]), y = sy(d.cur[1]), r = Math.max(4, d.cur[2] * cam.z * 2.4);
        ctx.fillStyle = acc; ctx.strokeStyle = "#111"; ctx.lineWidth = 1;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.strokeRect(x - r, y - r, 2 * r, 2 * r);
      }
    }
  }

  // ---------------------------------------------------------------- input
  function clampCam(c) {
    c.z = Math.max(1, Math.min(30, c.z));
    const hw = W / 2 / c.z, hh = H / 2 / c.z;
    c.x = Math.min(Math.max(c.x, hw), W - hw); c.y = Math.min(Math.max(c.y, hh), H - hh);
    return c;
  }
  const home = () => ({ x: W / 2, y: H / 2, z: 1 });
  function zoomAt(f, px, py) {
    const wx = (px - W / 2) / goal.z + goal.x, wy = (py - H / 2) / goal.z + goal.y;
    goal.z = Math.min(30, Math.max(1, goal.z * f));
    goal.x = wx - (px - W / 2) / goal.z; goal.y = wy - (py - H / 2) / goal.z; clampCam(goal); camAnim = null;
  }

  function bind() {
    Object.assign(cam, home()); Object.assign(goal, home());
    document.querySelectorAll("#states button").forEach(b => (b.onclick = () => setState(b.dataset.state)));
    document.getElementById("fold").onclick = () => {
      const f = panel.classList.toggle("folded"); document.getElementById("fold").textContent = f ? "+" : "–";
    };
    document.getElementById("zin").onclick = () => zoomAt(1.6, W / 2, H / 2);
    document.getElementById("zout").onclick = () => zoomAt(1 / 1.6, W / 2, H / 2);
    document.getElementById("zfit").onclick = () => (camAnim = { t0: performance.now(), dur: 600, from: { ...cam }, to: home() });
    stage.addEventListener("wheel", e => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * .01), e.clientX, e.clientY);
      else { goal.x += e.deltaX / goal.z; goal.y += e.deltaY / goal.z; clampCam(goal); camAnim = null; }
    }, { passive: false });
    let drag = null;
    stage.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, moved: 0, target: e.target }; camAnim = null; });
    addEventListener("pointermove", e => {
      if (!drag) { showHover(e); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.moved > 4) { goal.x -= dx / goal.z; goal.y -= dy / goal.z; clampCam(goal); stage.classList.add("drag"); hover.hidden = true; }
    });
    addEventListener("pointerup", () => {
      if (drag && drag.moved <= 4) {
        const t = drag.target.closest && drag.target.closest(".vt");
        if (t) {
          const i = +t.dataset.i;
          if (state === "echo") { sel = i; applySel(); } else openItem(i);
        }
      }
      drag = null; stage.classList.remove("drag");
    });
    overlay.addEventListener("click", e => { if (e.target === overlay || e.target.closest(".x")) closeOv(); });
    addEventListener("keydown", e => {
      if (e.key === "Escape") { if (!overlay.hidden) closeOv(); else if (sel != null && state === "echo") { sel = null; applySel(); } }
      const n = { "1": "said", "2": "about", "3": "plume", "4": "echo" }[e.key]; if (n && overlay.hidden) setState(n);
    });
    let rt = null;
    addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { W = innerWidth; H = innerHeight; computeAll(); Object.assign(cam, home()); Object.assign(goal, home()); setState(state, true); }, 150);
    });
  }

  function showHover(e) {
    const t = e.target.closest && e.target.closest(".vt");
    if (!t || (t.classList.contains("off") && state !== "plume")) { hover.hidden = true; return; }
    const r = T[+t.dataset.i].r;
    let s = `${r.name || r.id} · ${VNAME[r.v]}`;
    if (state === "plume") s += ` · ${r.yr || "n.d."}`;
    if (state !== "said") s += ` · ${M.topics[r.t].words.split(" ").slice(0, 2).join(" ")} ${r.s.toFixed(2)}`;
    hover.textContent = s.toUpperCase(); hover.hidden = false;
    const w = hover.offsetWidth, x = e.clientX + 12 + w > W ? e.clientX - w - 8 : e.clientX + 12;
    hover.style.transform = `translate(${x}px, ${e.clientY + 14}px)`;
  }

  function openItem(i) {
    const r = T[i].r;
    const left = r.img ? `<div class="pic"><img src="${r.img}" alt="" style="filter:grayscale(1)"></div>` : `<div class="tx">${esc(r.ex)}</div>`;
    ov.innerHTML = `${left}<div><button class="x" aria-label="Close">×</button>
      <span class="lbl">${esc(VNAME[r.v])}</span>
      <h2 style="margin-top:8px">${esc(r.name || r.id)}</h2>
      <span class="note">${esc([LANG[r.lang] || r.lang, r.date, r.id].filter(Boolean).join(" · "))}</span>
      ${r.img ? `<p class="lede">${esc(r.ex)}</p>` : ""}
      <h3>nearest science topic</h3><span>${esc(M.topics[r.t].words)}</span>
      <span class="note">closeness ${r.s.toFixed(2)} · margin to the next topic ${r.m.toFixed(2)}</span>
      <h3>nearest papers, sources centred</h3><ol>${r.p.map(([j, c]) => `<li>${esc(D.papers[j].y + " · " + D.papers[j].n)} <span class="mute">${c.toFixed(2)}</span></li>`).join("")}</ol>
      <h3>nearest paper, raw space</h3><span class="note">${esc(r.raw)}</span>
      <h3>source</h3><span class="note">Text as embedded (Qwen3-Embedding-0.6B, first 512 tokens). ${r.v === 3 ? "Fiction covers are non-free: local viewing only." : r.v === 0 ? "NASA image, public domain." : ""}</span>
      <button class="echobtn">show its echo</button></div>`;
    overlay.hidden = false;
    ov.querySelector(".echobtn").onclick = () => { closeOv(); sel = i; setState("echo"); };
  }
  function closeOv() { overlay.hidden = true; }
  function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
})();
