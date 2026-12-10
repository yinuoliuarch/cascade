// Atlas v0 — Records page. One fixed page (an archival frame) holds every tile. Each classification arranges the
// same tiles inside that frame; switching animates them from one order to the other. Zoom is allowed, but the
// view never leaves the page.
(() => {
  "use strict";
  const stage = document.getElementById("stage");
  const hover = document.getElementById("hover");
  const overlay = document.getElementById("overlay");
  const ov = document.getElementById("ov");
  const panel = document.getElementById("panel");
  const LAYOUTS = ["time", "flyby", "similarity", "words", "scale", "map", "regions", "story", "mosaic", "press", "groups", "read"];
  const MAPISH = n => n === "map" || n === "mosaic" || n === "story";
  const STORY_W = 340;   // width of the story column (wide screens)   // mosaic: true-scale, #mosaic only

  let D, T = [], feats = [], ticks = [], secs = [], discLab, contour, grat, spath, splaces = [], chapter = -1;
  let WD = null, wordIdx = 0, playTimer = null;   // machine reading (data/words.json)
  let layout = "time", cat = "all", follow = null;   // follow: {label, set of tiles}
  let W = innerWidth, H = innerHeight;
  let F = { x: 0, y: 0, w: 1, h: 1 };            // the page frame, in screen px at zoom 1
  let L = {};                                    // computed layouts: name -> {pos: Map, rank: Map, labels, extra}
  const cam = { x: 0, y: 0, z: 1 }, goal = { x: 0, y: 0, z: 1 };
  let anim = null, camAnim = null, dirty = true;

  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  Promise.all([
    fetch("data/records.json", { cache: "no-cache" }).then(r => r.json()),
    fetch("data/words.json", { cache: "no-cache" }).then(r => r.json()).catch(() => null),
    fetch("data/zoom.json", { cache: "no-cache" }).then(r => r.json()).catch(() => null),
    fetch("data/myth.json", { cache: "no-cache" }).then(r => r.json()).catch(() => null),
  ]).then(([rec, words, zoom, myth]) => { WD = words; ZD = zoom; MYTH = myth || {}; init(rec); });
  let MYTH = {}, mythBg = null;   // images of the myth behind the story column (scripts/build_atlas_myth.py)

  function init(data) {
    D = data;
    // try an accent colour without editing the CSS: records.html?accent=1f3bff
    const ac = new URLSearchParams(location.search).get("accent");
    if (ac && /^[0-9a-f]{6}$/i.test(ac)) document.documentElement.style.setProperty("--accent", "#" + ac);
    W = innerWidth || 1024; H = innerHeight || 768;
    if (W < 600) { panel.classList.add("folded"); document.getElementById("fold").textContent = "+"; }

    // contour layer: equal-brightness lines traced from the USGS nomenclature map (scripts/build_map_contours.py)
    contour = new Image(); contour.className = "contours"; contour.alt = ""; contour.draggable = false;
    contour.src = "img/map/contours.svg"; contour.style.opacity = 0; stage.prepend(contour);
    // coordinate grid: every 30 deg, equator and 180 deg meridian a little darker
    const NS = "http://www.w3.org/2000/svg";
    grat = document.createElementNS(NS, "svg"); grat.setAttribute("class", "grat");
    grat.setAttribute("viewBox", "0 0 360 180"); grat.setAttribute("preserveAspectRatio", "none");
    let g = "";
    for (let lon = 0; lon <= 360; lon += 30) g += `<line class="${lon === 180 ? "g0" : "g"}" x1="${lon}" y1="0" x2="${lon}" y2="180"/>`;
    for (let lat = 90; lat >= -90; lat -= 30) g += `<line class="${lat === 0 ? "g0" : "g"}" x1="0" y1="${90 - lat}" x2="360" y2="${90 - lat}"/>`;
    grat.innerHTML = g; grat.style.opacity = 0; contour.after(grat);
    spath = document.createElementNS(NS, "svg"); spath.setAttribute("class", "spath");
    spath.setAttribute("viewBox", "0 0 360 180"); spath.setAttribute("preserveAspectRatio", "none");
    stage.appendChild(spath);
    buildStory();
    buildWords();
    buildHeat();
    discLab = el("div", "tick", "whole disc"); discLab.style.opacity = 0;
    for (let lon = 0; lon <= 360; lon += 30) ticks.push({ e: el("div", "tick", lon + "°" + (lon % 90 ? "" : " E")), lon, lat: -90 });
    for (let lat = 60; lat >= -60; lat -= 30) ticks.push({ e: el("div", "tick", (lat > 0 ? "+" : "") + lat + "°"), lon: 0, lat, left: true });
    ticks.forEach(k => (k.e.style.opacity = 0));
    for (const f of D.features) {
      const e = el("div", "lab" + (f.type === "Regio" ? " regio" : ""), f.name);
      e.style.opacity = 0; e.style.display = "none";   // shown by render() on the map pages only
      feats.push({ ...f, e });
    }

    const box = document.getElementById("types");
    const mk = (key, text) => {
      const b = document.createElement("button"); b.dataset.cat = key; b.textContent = text;
      b.onclick = () => setCat(key); box.appendChild(b);
    };
    mk("all", "all");
    D.cats.forEach(c => mk(c.key, c.label));

    D.items.forEach(r => {
      const img = new Image();
      img.alt = r.label; img.decoding = "async"; img.draggable = false;
      let tries = 0;   // a local server can drop a request when hundreds arrive at once: try again
      img.onerror = () => { if (tries++ < 4) setTimeout(() => (img.src = img.src.split("?")[0] + "?r=" + tries), 300 * tries); };
      img.src = `img/ssi/160/${r.k}.jpg`;
      img.dataset.i = T.length;
      stage.appendChild(img);
      T.push({ r, img, hi: false, cur: null, vis: null, from: null, to: null, delay: 0 });
    });
    const bySize = T.filter(t => t.r.m).sort((a, b) => (b.r.dark - a.r.dark) || (b.r.m[2] - a.r.m[2]));
    bySize.forEach((t, i) => (t.mapZ = i + 1));

    buildSheet();   // needs the tiles (T)
    buildZoom();
    buildRead();
    computeAll();
    const want = (location.hash || "").slice(1);
    setCat("all", true);
    if (want === "read") { setLayout("time", true); setTimeout(() => setLayout("read"), 600); }
    else setLayout(LAYOUTS.includes(want) ? want : "time", true);
    bind();
    requestAnimationFrame(loop);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text;
    stage.appendChild(e); return e;
  }

  // ---------------------------------------------------------------- the page frame and the layouts inside it
  function computeFrame() {   // the whole window is the page; the panel floats over it
    const m = Math.round(Math.max(16, Math.min(W, H) * 0.05));   // breathing room around the page (~5 %)
    F = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  }

  // place native layout units on the page: one scale both ways (square cells, so the 1 px gaps are equal
  // across and down), as large as fits, centred. Free-width grids pick their column count to fill the page.
  function fit(items, wU, hU) {
    const s = Math.min(F.w / wU, F.h / hU), kx = s, ky = s;
    const ox = F.x + (F.w - wU * s) / 2, oy = F.y + (F.h - hU * s) / 2;
    const P = u => [ox + u[0] * kx, oy + u[1] * ky, u[2] * s, u[3] || 0];
    const pos = new Map(items.map(([t, u]) => [t, P(u)]));
    return { pos, s, kx, ky, ox, oy };
  }
  function ranked(pos) {   // reading order of the destination: groups assemble one after another
    const order = [...pos.entries()].sort((a, b) => (a[1][1] - b[1][1]) || (a[1][0] - b[1][0]));
    return new Map(order.map(([t], i) => [t, i]));
  }
  // grid with the column count that gives the biggest tiles; width may include a label column
  function bestCols(n, rowsFor, extraW = () => 0) {
    let best = null;
    for (let c = 4; c <= Math.max(8, n) && c <= 120; c++) {
      const w = c + extraW(c), h = rowsFor(c), s = Math.min(F.w / w, F.h / h);
      if (!best || s > best.s) best = { c, s, h, w };
    }
    return best;
  }
  // sections: [{head, subs: [{label, items: [t...]}]}], laid out in k columns of groups (k = 1..3, whichever
  // gives the biggest tiles), groups kept in order, top to bottom then left to right.
  //  o.left > 0 : heads sit in a left column o.left cells wide (flyby rows), else a head row above (o.lh cells).
  //  subs flow on in one stream, a one-cell gap between them; each sub's name is kept as a run label.
  function placeGroup(g, c, o) {
    const items = [], runs = [], x0 = o.left || 0;
    const y = o.left ? 0 : o.lh;
    let k = 0;
    g.subs.forEach((sub, si) => {
      if (si && k % c) k++;                                    // a gap cell between names on the same row
      if (k % c === c - 1 && sub.items.length > 1) k++;        // don't start a name on the last cell
      if (sub.label) runs.push({ text: sub.label, x: x0 + k % c, y: y + Math.floor(k / c), cat: g.cat });
      sub.items.forEach(t => { items.push([t, [x0 + k % c + .5, y + Math.floor(k / c) + .5, 1, 0]]); k++; });
    });
    return { items, runs, h: y + Math.max(1, Math.ceil(k / c)) };
  }
  const GAP_Y = .3, GAP_X = 1;
  function sectionUnits(groups, c, o, kcols) {
    const placed = groups.map(g => placeGroup(g, c, o));
    const total = placed.reduce((a, p) => a + p.h, 0) + GAP_Y * (groups.length - 1);
    const cw = (o.left || 0) + c;
    const items = [], labels = [], runs = [], bounds = {};
    let col = 0, y = 0, h = 0;
    placed.forEach((p, i) => {
      if (y > 0 && col < kcols - 1 && y + p.h / 2 > total / kcols) { col++; y = 0; }
      if (y > 0) y += GAP_Y;
      const x = col * (cw + GAP_X);
      labels.push({ text: groups[i].head, x, y, head: true, cat: groups[i].cat, key: groups[i].key });
      p.items.forEach(([t, u]) => items.push([t, [u[0] + x, u[1] + y, 1, 0]]));
      p.runs.forEach(r => runs.push({ ...r, x: r.x + x, y: r.y + y }));
      if (groups[i].cat) bounds[groups[i].cat] = [x, y, cw, p.h];
      y += p.h; h = Math.max(h, y);
    });
    return { items, labels, runs, bounds, h, w: kcols * cw + (kcols - 1) * GAP_X };
  }
  function sectionLayout(groups, left) {
    // label space must hold ~15 px of text (head row) or ~`left` px (left column), whatever the tile size
    const o = { lh: .6, left: left ? 3 : 0 };
    let best;
    for (let pass = 0; pass < 3; pass++) {
      best = null;
      for (let kc = 1; kc <= 3; kc++)
        for (let c = 4; c <= 120; c++) {
          const u = sectionUnits(groups, c, o, kc), s = Math.min(F.w / u.w, F.h / u.h);
          if (!best || s > best.s) best = { c, kc, s };
        }
      if (left) o.left = Math.max(2, Math.ceil(left / best.s)); else o.lh = Math.max(.6, 16 / best.s);
    }
    const u = sectionUnits(groups, best.c, o, best.kc);
    const f = fit(u.items, u.w, u.h);
    const bounds = {};
    for (const [k, [x, y, w, h]] of Object.entries(u.bounds)) bounds[k] = [f.ox + x * f.kx, f.oy + y * f.ky, w * f.kx, h * f.ky];
    const P = l => ({ ...l, px: f.ox + l.x * f.kx, py: f.oy + l.y * f.ky });
    return { pos: f.pos, labels: u.labels.map(P).concat(u.runs.map(r => ({ ...P(r), run: true }))), bounds, s: f.s };
  }

  function computeAll() {
    computeFrame();
    const n = T.length;
    // time
    {
      const b = bestCols(n, c => Math.ceil(n / c));
      const items = T.map(t => [t, [t.r.t % b.c + .5, Math.floor(t.r.t / b.c) + .5, 1, 0]]);
      L.time = fit(items, b.c, b.h);
    }
    // similarity: of the builder's t-SNE grids (one per page shape), take the one with the biggest tiles
    {
      let k = 0, best = 0;
      const hh = F.h - (WD ? infoH() : 0);
      D.sim_grids.forEach(([C, R], i) => { const s = Math.min(F.w / C, hh / R); if (s > best) { best = s; k = i; } });
      const [C, R] = D.sim_grids[k];
      const keepF = F; if (WD) F = { ...F, h: F.h - infoH() };   // leave room for the description strip
      L.simgrid = fit(T.map(t => [t, [t.r.s[k][0] + .5, t.r.s[k][1] + .5, 1, 0]]), C, R);
      F = keepF;
      L.simgrid.grid = { k, C, R };
      L.similarity = L.simgrid;   // replaced by a word's rank order when a word is chosen (setHeat)
    }
    L.map = mapLayout();
    {   // story: the same map, in the part of the page beside the story column
      const keep = F, m = F.x, narrow = W < 600;
      F = narrow ? { x: m, y: m, w: W - 2 * m, h: H * .55 - 2 * m } : { x: m, y: m, w: W - 2 * m - STORY_W, h: H - 2 * m };
      L.story = mapLayout(); F = keep;
    }
    function mapLayout() {   // map grid + whole-disc rows underneath (similarity order)
      const [GC, GR] = D.map_grid;
      const discs = T.filter(t => !t.r.g).sort((a, b) => a.r.o - b.r.o);
      const dRows = Math.ceil(discs.length / GC);
      const items = T.filter(t => t.r.g).map(t => [t, [t.r.g[0] + .5, t.r.g[1] + .5, 1, 0]]);
      discs.forEach((t, j) => items.push([t, [j % GC + .5, GR + 2.2 + Math.floor(j / GC) + .5, 1, 0]]));
      const f = fit(items, GC, GR + 2.2 + dRows);
      f.geo = { X: lon => f.ox + lon / 360 * GC * f.kx, Y: lat => f.oy + (90 - lat) / 180 * GR * f.ky,
                w: GC * f.kx, h: GR * f.ky, discY: f.oy + (GR + 2.2) * f.ky };
      return f;
    }
    // flyby: one section per flyby, in time order
    {
      const by = new Map();
      T.slice().sort((a, b) => a.r.t - b.r.t).forEach(t => {
        const k = t.r.meta.flyby; if (!by.has(k)) by.set(k, []); by.get(k).push(t);
      });
      const groups = [...by.entries()].map(([k, ts]) => ({
        head: `${k} ${ts[0].r.meta.time.slice(0, 10)} (${ts.length})`, key: k, subs: [{ items: ts }] }));
      L.flyby = sectionLayout(groups, 118);
    }
    // regions: type -> name -> similarity
    {
      const groups = [];
      D.cats.forEach(c => {
        const ts = T.filter(t => t.r.c === c.key);
        const names = [...new Set(ts.map(t => t.r.name || ""))].sort((a, b) => a.localeCompare(b));
        groups.push({ head: c.label, cat: c.key, subs: names.map(nm => ({
          label: nm && c.key !== "whole disc" ? nm : "",
          items: ts.filter(t => (t.r.name || "") === nm).sort((a, b) => a.r.o - b.r.o) })) });
      });
      L.regions = sectionLayout(groups);
    }
    // mosaic: true scale in km
    {
      const [MW, MH] = D.map_km;
      const unit = MW / 30, ds = unit * .8, step = ds * 1.06, per = Math.floor(MW / step);
      const off = T.filter(t => !t.r.m).sort((a, b) => a.r.o - b.r.o);
      const items = T.filter(t => t.r.m).map(t => [t, [t.r.m[0], t.r.m[1] + MH / 2, t.r.m[2], t.r.m[3]]]);
      off.forEach((t, j) => items.push([t, [ds / 2 + (j % per) * step, MH + unit * .9 + Math.floor(j / per) * step, ds, 0]]));
      const rows = Math.ceil(off.length / per);
      const f = fit(items, MW, MH + unit * .9 + rows * step);
      f.geo = { X: lon => f.ox + lon / 360 * MW * f.s, Y: lat => f.oy + (90 - lat) / 180 * MH * f.s,
                w: MW * f.s, h: MH * f.s, discY: f.oy + (MH + unit * .9) * f.s };
      L.mosaic = f;
    }
    L.scale = fit(T.map(t => [t, [t.r.t % 30 + .5, Math.floor(t.r.t / 30) + .5, 1, 0]]), 30, Math.ceil(T.length / 30));
    L.words = fit(T.map(t => [t, [t.r.t % 30 + .5, Math.floor(t.r.t / 30) + .5, 1, 0]]), 30, Math.ceil(T.length / 30));   // hidden on the sheet page
    L.read = readLayout();
    L.press = { pos: new Map(L.time.pos), s: L.time.s };
    L.groups = groupsLayout();
    for (const k of LAYOUTS) L[k].rank = ranked(L[k].pos);
    if (heatLabs.length) layoutHeat();
    layoutSheet();

    // section labels (flyby + regions share one pool)
    secs.forEach(s => s.e.remove()); secs = [];
    for (const k of ["flyby", "regions", "groups"])
      for (const l of L[k].labels) {
        const s = { ...l, layout: k, e: el("div", "sec" + (l.head ? " head" : "") + (l.run ? " run" : "") + (k === "groups" && /^nasa/.test(l.key || "") ? " nasa" : ""), l.text) };
        s.e.style.opacity = 0; s.e.style.display = "none";   // shown by render() in its own layout only
        s.e.title = "follow this group through every arrangement";
        s.e.dataset.sec = secs.length; secs.push(s);
      }
  }

  // ---------------------------------------------------------------- switching
  function setLayout(name, instant, keepLocks) {
    const prevLayout = layout;
    layout = name;
    history.replaceState(null, "", "#" + name);
    document.querySelectorAll("#layouts button").forEach(b => b.classList.toggle("on", b.dataset.layout === name));
    const n = T.length, Lx = L[name];
    T.forEach(t => {
      const to = Lx.pos.get(t);
      t.from = t.cur ? t.cur.slice() : to.slice();
      t.to = to.slice();
      t.delay = instant ? 0 : (Lx.rank.get(t) / n) * 700;   // destination order: groups assemble in turn
      t.img.style.zIndex = name === "mosaic" ? (t.mapZ || 0) : 0;
    });
    const c = catView() || home();
    if (instant) {
      T.forEach(t => (t.cur = t.to.slice()));
      Object.assign(cam, c); Object.assign(goal, c); anim = null; camAnim = null;
    } else {
      anim = { t0: performance.now(), dur: 1000 };
      camAnim = { t0: performance.now(), dur: 900, from: { ...cam }, to: c };
    }
    const mapish = MAPISH(name);
    document.getElementById("story").hidden = name !== "story";
    if (mythBg) mythBg.hidden = name !== "story";
    if (name !== "words") { stopPlay(); clearBoard(); }
    if (name !== "similarity") stopHeatPlay();
    if (heatLabs.length && name === "similarity" && !instant) {} // labels/strip follow in render
    if (heatLabs.length) setTimeout(() => setHeat(heatK, true), 0);
    stage.classList.toggle("readmode", name === "read");
    if (RT) {
      T.forEach(t => {
        t.img.classList.toggle("gone", (name === "read" || name === "groups") && !t.rd);
        t.img.classList.toggle("pdim", name === "press" && !(t.rd && t.rd.g !== "rest"));
      });
      setRead(name === "read" ? 1 : name === "groups" ? (prevLayout === "read" ? 1 : 0) : -1, true);
      fstep = 0;   // flyby: ↓ once dims every frame NASA's press never used
    }
    stage.classList.toggle("sheetmode", name === "words");   // the words page shows the contact sheet
    stage.classList.toggle("zoommode", name === "scale");     // the scale page shows one frame
    document.getElementById("zoomview").hidden = name !== "scale";
    if (name === "scale" && ZD && !zRAF) zRAF = requestAnimationFrame(zoomTick);
    if (name === "story") { chapter = -1; onStoryScroll(); }
    else { if (follow && follow.story) clearFollow(); setStoryPlaces(null); }
    feats.forEach(f => (f.e.style.opacity = mapish ? 1 : 0));
    ticks.forEach(k => (k.e.style.opacity = mapish ? 1 : 0));
    discLab.style.opacity = mapish ? 1 : 0;
    contour.style.opacity = mapish ? .75 : 0;
    grat.style.opacity = mapish ? 1 : 0;
    secs.forEach(s => { s.e.style.opacity = s.layout === name ? 1 : 0; if (s.layout !== name) s.e.style.display = "none"; });
    applyFade();
    dirty = true;
  }
  const home = () => ({ x: W / 2, y: H / 2, z: 1 });
  function catView() {   // in 'regions', a chosen type zooms to its section
    if (layout !== "regions" || cat === "all") return null;
    const b = L.regions.bounds[cat]; if (!b) return null;
    const z = Math.max(1, Math.min(F.w / b[2], F.h / b[3], 6));
    return clampCam({ x: b[0] + b[2] / 2, y: b[1] + Math.min(b[3], F.h / z) / 2, z });
  }

  function setCat(key, quiet) {
    cat = key;
    document.querySelectorAll("#types button").forEach(b => b.classList.toggle("on", b.dataset.cat === key));
    const c = D.cats.find(x => x.key === key);
    document.getElementById("typecur").textContent = c ? c.label : "all";
    applyDim();
    if (!quiet && layout === "regions") camAnim = { t0: performance.now(), dur: 800, from: { ...cam }, to: catView() || home() };
    dirty = true;
  }

  // ---------------------------------------------------------------- follow: one group stays lit in every layout
  function applyDim() {
    const few = follow && follow.set.size <= 12;
    T.forEach(t => {
      const out = (cat !== "all" && t.r.c !== cat) || (follow && !follow.set.has(t));
      t.img.classList.toggle("off", out);
      t.img.classList.toggle("fol", !!(few && follow.set.has(t)));
    });
    applyFade();
    dirty = true;
  }
  function setFollow(label, pred) {
    const set = new Set(T.filter(pred));
    if (!set.size) return;
    follow = { label, set };
    if (cat !== "all") setCat("all", true);
    document.getElementById("folname").textContent = `${label} · ${set.size}`;
    document.getElementById("follow").hidden = false;
    applyDim();
  }
  function clearFollow() {
    follow = null; document.getElementById("follow").hidden = true; applyDim();
  }
  const followFlyby = k => setFollow(`${k} flyby`, t => t.r.meta.flyby === k);
  const followName = n => setFollow(n, t => t.r.name === n || (t.r.meta.in_view || []).some(([m]) => m === n));
  const followCat = c => setFollow(D.cats.find(x => x.key === c).label, t => t.r.c === c);
  const followFrame = t0 => setFollow(t0.r.label, t => t === t0);
  function followLabel(s) {   // click on a group label
    if (s.layout === "flyby" && s.head) followFlyby(s.key);
    else if (s.run) followName(s.text);
    else if (s.head && s.cat) followCat(s.cat);
  }

  // ---------------------------------------------------------------- machine reading: 'words' as a clue board
  // The archive (time order) stays still in the upper part of the page; the word is a card pinned below it.
  // Strings run one by one from the card to the 12 frames CLIP ranks highest for the word (z-score within the
  // word, see scripts/build_clip_words.py); a bracket closes on each frame as its string arrives. After a pause,
  // copies are lifted out beside the card, still tied by a string to their place in the archive. Changing the
  // word retracts everything first. One clock (the render loop) drives all of it.
  const LOCK_N = 12;
  const TL = { start: 200, step: 190, draw: 560, pause: 700, flyStep: 80, fly: 1400, out: 850, hold: 2200 };
  let board = null;            // { k, t0, out: null | {t0, after}, items: [{i, t, r, copy, tag, lock, l1, l2}] }
  let cardEl = null, boardSvg = null, boardPending = false, playNext = null;
  const rankCache = {};

  function wordsLayout() {
    const n = T.length, keep = F, narrow = W < 600;
    const ah = keep.h * (narrow ? .6 : .64);
    F = { x: keep.x, y: keep.y, w: keep.w, h: ah };
    const bc = bestCols(n, c => Math.ceil(n / c));
    const f = fit(T.map(t => [t, [t.r.t % bc.c + .5, Math.floor(t.r.t / bc.c) + .5, 1, 0]]), bc.c, bc.h);
    F = keep;
    // the board under the archive: 12 slots (2 rows of 6) at left, the card at the right end
    // (the floating panel lives at bottom left)
    const gap = Math.max(16, keep.h * .035), by = keep.y + ah + gap, bh = keep.y + keep.h - by;
    if (narrow) {   // phone: the card across the width, the copies in a full-width band under it
      f.card = { x: keep.x, y: by, w: keep.w };
      const ch = cardEl && cardEl.offsetHeight ? cardEl.offsetHeight : 116;   // the card's own height
      const cy = by + ch + 8, s = Math.min(keep.w / 6, (keep.y + keep.h - cy) / 2);
      f.slots = Array.from({ length: LOCK_N }, (_, r) => [keep.x + (r % 6 + .5) * s, cy + (Math.floor(r / 6) + .5) * s, s]);
      return f;
    }
    const cw = Math.min(250, keep.w * .3);
    f.card = { x: keep.x + keep.w - cw, y: by, w: cw };
    const left = keep.x;   // the panel floats over the page; it never moves the layout
    const sw = f.card.x - gap - left, s = Math.min(sw / 6, bh / 2), sx0 = f.card.x - gap - 6 * s;
    f.slots = Array.from({ length: LOCK_N }, (_, r) => [sx0 + (r % 6 + .5) * s, by + (Math.floor(r / 6) + .5) * s, s]);
    return f;
  }
  function rankOf(k) {   // frame index -> rank among the surface frames (0 = most like); null = sky or gaps
    if (!rankCache[k]) { const a = new Array(T.length).fill(null); WD.words[k].order.forEach((i, r) => (a[i] = r)); rankCache[k] = a; }
    return rankCache[k];
  }
  function applyFade() {   // while a word holds the board, its frames stay lit and the rest of the archive dims
    const sel = layout === "words" && board && !board.out ? new Set(board.items.map(x => x.i)) : null;
    const heat = layout === "similarity" ? selZ() : null;   // distance: colour = the voice's (or word's) z
    T.forEach((t, i) => {
      // tint strength = proximity to the word: a layer of the accent colour in 'color' blend over the frame
      // (keeps the image's light and shadow, takes the accent's hue); its opacity is the strength
      if (!t.tint) { t.tint = el("div", "tint"); t.tint.style.opacity = 0; }
      t.tint.style.opacity = heat && !t.img.classList.contains("off") ? (tint(heat[i]) * .95).toFixed(3) : 0;
      if (heat && !t.img.classList.contains("off")) { t.img.style.opacity = ""; return; }
      if (!sel || t.img.classList.contains("off")) { t.img.style.opacity = ""; return; }
      t.img.style.opacity = sel.has(i) ? "1" : ".35";
    });
  }

  function buildWords() {
    const btn = document.querySelector('[data-layout="words"]');
    if (!WD) { btn.hidden = true; return; }
    cardEl = el("div", "card");
    cardEl.hidden = true;
    let list = "", g = null;
    WD.words.forEach((w, k) => {
      if (w.group !== g) { list += `<span class="cg">${esc(w.group.toUpperCase())}</span>`; g = w.group; }
      list += `<button data-w="${k}">${esc(w.word.toUpperCase())}${w.stable ? "" : "*"}</button>`;
    });
    cardEl.innerHTML = `<div class="ch"><span class="cn"></span><span class="cgrp"></span></div>` +
      `<div class="cw"></div><div class="cm"></div>` +
      `<div class="cc"><button data-d="-1" aria-label="previous word">←</button><button data-d="1" aria-label="next word">→</button>` +
      `<button class="cplay">PLAY</button><button class="clist">ALL WORDS</button></div>` +
      `<div class="cl" hidden>${list}<span class="cfoot">* UNSTABLE: ORDER CHANGES WITH THE PHRASING</span></div>`;
    cardEl.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.w) { stopPlay(); cardEl.querySelector(".cl").hidden = true; setWord(+b.dataset.w); }
      else if (b.dataset.d) { stopPlay(); setWord(wordIdx + +b.dataset.d); }
      else if (b.classList.contains("cplay")) playNext ? stopPlay() : startPlay();
      else if (b.classList.contains("clist")) { const l = cardEl.querySelector(".cl"); l.hidden = !l.hidden; }
    });
    boardSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    boardSvg.setAttribute("class", "board"); stage.appendChild(boardSvg);
    showWord();
  }
  function showWord() {
    const w = WD.words[wordIdx];
    cardEl.querySelector(".cn").textContent = `WORD ${String(wordIdx + 1).padStart(2, "0")}/${WD.words.length}`;
    cardEl.querySelector(".cgrp").textContent = w.group.toUpperCase();
    cardEl.querySelector(".cw").textContent = w.word.toUpperCase();
    cardEl.querySelector(".cm").textContent = `LOCK ${LOCK_N}/${WD.n} · ${w.stable ? "STABLE" : "UNSTABLE"} · ρ ${w.rho.toFixed(2)}`;
    cardEl.classList.toggle("unst", !w.stable);
    cardEl.querySelectorAll("[data-w]").forEach(b => b.classList.toggle("on", +b.dataset.w === wordIdx));
  }

  function clearBoard() {
    if (board) board.items.forEach(x => { x.copy.remove(); x.tag.remove(); x.lock.remove(); });
    board = null; boardPending = false;
    if (boardSvg) boardSvg.innerHTML = "";
    applyFade(); dirty = true;
  }
  function startIn(k) {
    clearBoard();
    if (!WD || layout !== "words") return;
    wordIdx = (k + WD.words.length) % WD.words.length; showWord();
    const w = WD.words[wordIdx], NS = "http://www.w3.org/2000/svg";
    const items = w.order.slice(0, LOCK_N).map((i, r) => {
      const t = T[i], z = (w.topz || [])[r];
      const copy = new Image(); copy.className = "copy"; copy.alt = t.r.label; copy.draggable = false;
      copy.dataset.i = i; copy.src = t.img.src; stage.appendChild(copy);
      const short = `#${String(r + 1).padStart(2, "0")}`, long = short + (z != null ? ` +${z.toFixed(1)}σ` : "");
      const tag = el("div", "ctag", long); tag.dataset.s = short; tag.dataset.l = long;
      const lock = el("div", "lock"); lock.innerHTML = `<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="brr"></i>`;
      const l1 = document.createElementNS(NS, "line"), l2 = document.createElementNS(NS, "line");
      boardSvg.append(l1, l2);
      return { i, t, r, copy, tag, lock, l1, l2 };
    });
    boardSvg.classList.toggle("unst", !w.stable);
    board = { k: wordIdx, t0: performance.now(), out: null, items };
    applyFade(); dirty = true;
  }
  function startOut(after) {
    if (!board || board.out) { if (!board) after(); return; }
    board.out = { t0: performance.now(), after };
    applyFade(); dirty = true;
  }
  function setWord(k) {
    if (!WD) return;
    k = (k + WD.words.length) % WD.words.length;
    if (layout !== "words") { wordIdx = k; showWord(); return; }
    startOut(() => startIn(k));
  }
  function inEnd() { return TL.start + LOCK_N * TL.step + TL.draw + TL.pause + LOCK_N * TL.flyStep + TL.fly; }
  function startPlay() {
    if (layout !== "words") setLayout("words");
    cardEl.querySelector(".cplay").textContent = "PAUSE";
    const tick = () => { setWord(wordIdx + 1); playNext = setTimeout(tick, TL.out + inEnd() + TL.hold); };
    playNext = setTimeout(tick, board ? Math.max(600, inEnd() + TL.hold - (performance.now() - board.t0)) : 300);
  }
  function stopPlay() {
    clearTimeout(playNext); playNext = null;
    if (cardEl) cardEl.querySelector(".cplay").textContent = "PLAY";
  }

  // draw the board for this frame (called from render)
  function renderBoard(now) {
    const on = false;   // the clue board is retired (its code stays for reference)
    if (cardEl) cardEl.hidden = true;
    if (!on) return false;
    const C = L.words.card;
    cardEl.style.transform = `translate(${sx(C.x)}px, ${sy(C.y)}px)`;
    cardEl.style.width = C.w * cam.z + "px";
    if (!board) return false;
    const pin = [sx(C.x + C.w / 2), sy(C.y)];
    const e = now - board.t0, ease3 = p => 1 - Math.pow(1 - p, 3);
    const cl = p => Math.min(1, Math.max(0, p));
    const o = board.out ? ease3(cl((now - board.out.t0) / TL.out)) : 0;   // 0 -> 1 while retracting
    let busy = !board.out ? e < inEnd() : true;
    const flyBase = TL.start + LOCK_N * TL.step + TL.draw + TL.pause;
    for (const x of board.items) {
      const [tx, ty, ts] = x.t.cur, tp = [sx(tx), sy(ty)], tsz = ts * cam.z;
      const d0 = TL.start + x.r * TL.step;
      const draw = ease3(cl((e - d0) / TL.draw)) * (1 - o);
      const br = cl((e - d0 - TL.draw + 80) / 320) * (1 - o);
      const fly = ease3(cl((e - flyBase - x.r * TL.flyStep) / TL.fly)) * (1 - o);
      // string 1: card -> frame (fades as the copy is lifted out)
      const a1 = 1 - fly;
      x.l1.setAttribute("x1", pin[0]); x.l1.setAttribute("y1", pin[1]);
      x.l1.setAttribute("x2", pin[0] + (tp[0] - pin[0]) * draw); x.l1.setAttribute("y2", pin[1] + (tp[1] - pin[1]) * draw);
      x.l1.style.opacity = draw > 0 ? (a1 * .8).toFixed(3) : 0;
      // bracket on the frame in the archive
      x.lock.style.opacity = br.toFixed(3);
      const bs = tsz * (1.45 - .45 * ease3(br)) + 6;
      x.lock.style.width = x.lock.style.height = bs + "px";
      x.lock.style.transform = `translate(${tp[0] - bs / 2}px, ${tp[1] - bs / 2}px)`;
      // the copy travels from the frame to its slot; string 2 ties it to where it came from
      const [qx, qy, qs] = L.words.slots[x.r], qp = [sx(qx), sy(qy)], qsz = qs * cam.z - 2;
      const cx = tp[0] + (qp[0] - tp[0]) * fly, cy = tp[1] + (qp[1] - tp[1]) * fly, cs = tsz + (qsz - tsz) * fly;
      x.copy.style.opacity = fly > .001 ? "1" : "0";
      x.copy.style.width = x.copy.style.height = cs + "px";
      x.copy.style.transform = `translate(${cx - cs / 2}px, ${cy - cs / 2}px)`;
      if (cs * (devicePixelRatio || 1) > 200 && !x.copy.dataset.hi) { x.copy.dataset.hi = 1; x.copy.src = `img/ssi/512/${x.t.r.k}.jpg`; }
      x.l2.setAttribute("x1", tp[0]); x.l2.setAttribute("y1", tp[1]); x.l2.setAttribute("x2", cx); x.l2.setAttribute("y2", cy);
      x.l2.style.opacity = fly > .001 ? (.55 * Math.min(1, fly * 3)).toFixed(3) : 0;
      x.tag.style.opacity = cl((fly - .85) / .15).toFixed(3);
      const want = qsz < 64 ? x.tag.dataset.s : x.tag.dataset.l;   // small copies: rank only
      if (x.tag.textContent !== want) x.tag.textContent = want;
      x.tag.style.transform = `translate(${qp[0] - qsz / 2}px, ${qp[1] - qsz / 2}px)`;   // label in the copy's corner
    }
    if (board.out && o >= 1) { const a = board.out.after; clearBoard(); a(); busy = true; }
    return busy;
  }

  // ---------------------------------------------------------------- similarity + words: the machine's vocabulary
  // ALL: the similarity grid (images by visual likeness) with every word's label at the peak of its region.
  // One word: the frames slide into rank order, left = least like the word, right = most like it; the 10 most
  // alike are shown larger at the right end. Tint strength (one accent colour) = how far above average CLIP
  // reads a frame as the word (z-score within the word). A strip below describes the word.
  const HEAT_LEVEL = 1.0, TOPN = 10;
  let heatK = -1, heatPlayT = null, heatLabs = [], heatGeo = null;

  function heatGrid(w) {   // z of word w on the similarity grid, empty cells 0, lightly smoothed (3 x 3)
    const { k, C, R } = L.simgrid.grid, G = new Float32Array(C * R);
    T.forEach((t, i) => { const [c, r] = t.r.s[k]; G[r * C + c] = WD.z[w][i]; });
    const S = new Float32Array(C * R);
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      let s = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= R || cc >= C) continue;
        const wgt = dr || dc ? 1 : 2; s += G[rr * C + cc] * wgt; n += wgt;
      }
      S[r * C + c] = s / n;
    }
    return { S, C, R };
  }
  function heatCentre(w) {   // peak of the word's region on the similarity grid, and how scattered it is
    const { k, C, R } = L.simgrid.grid;
    let sw = 0, sx_ = 0, sy_ = 0, n = 0;
    T.forEach((t, i) => { const z = WD.z[w][i] - HEAT_LEVEL; if (z > 0) { const [c, r] = t.r.s[k]; sw += z; sx_ += z * (c + .5); sy_ += z * (r + .5); n++; } });
    if (!sw) return null;
    const mx = sx_ / sw, my = sy_ / sw;
    let sv = 0;
    T.forEach((t, i) => { const z = WD.z[w][i] - HEAT_LEVEL; if (z > 0) { const [c, r] = t.r.s[k]; sv += z * ((c + .5 - mx) ** 2 + (r + .5 - my) ** 2); } });
    const g = heatGrid(w); let best = -1e9, px = mx, py = my;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (g.S[r * C + c] > best) { best = g.S[r * C + c]; px = c + .5; py = r + .5; }
    // scatter: RMS spread of the frames above the level vs a compact disc of the same size (~1 = one patch)
    return { x: px, y: py, scatter: Math.sqrt(sv / sw) / (Math.sqrt(n / Math.PI) / Math.SQRT2) };
  }
  // ---- TEST 1 · DISTANCE. The surface frames stand in one fixed order, far (coarse ground scale) at the left to
  // near (fine) at the right; the frames with sky or gaps keep their own block at the far left. A voice (or one
  // of its words) colours each frame by how strongly CLIP reads it so. Switching voices moves the green along
  // the axis: history leans far, science near. 'ALL' returns to the similarity grid with every word's label.
  let heatV = 0;   // selected voice (index into WD.voices), -1 = none
  const voiceZ = {};
  function vz(g) {   // a voice's mean z per frame
    if (!voiceZ[g]) { const ks = WD.voices[g].words; voiceZ[g] = T.map((_, i) => ks.reduce((a, k) => a + WD.z[k][i], 0) / ks.length); }
    return voiceZ[g];
  }
  function selZ() { return !WD ? null : heatK >= 0 ? WD.z[heatK] : heatV >= 0 ? vz(heatV) : null; }
  function infoH() { return W < 600 ? 150 : 112; }
  function distanceLayout(z) {
    // surface frames ordered by the selected voice's strength, weakest at the left, strongest at the right, so
    // the green gathers at the right; under each column a bar shows how far its frames were taken (tall = far).
    // Frames with sky or gaps keep their own block at the far left, unranked.
    const b = infoH(), A = { x: F.x, y: F.y, w: F.w, h: F.h - b - 16 };   // 16: the end labels under the grid
    const surf = WD.words[0].order.slice().sort((p, q) => (z ? z[p] - z[q] : 0));
    const other = WD.words[0].other.slice().sort((p, q) => (z ? z[p] - z[q] : 0));
    const ns = surf.length, no = other.length;
    let best = null;
    for (let RR = 4; RR <= 120; RR++) {
      const cols = Math.ceil(ns / RR) + Math.ceil(no / RR) + 1, s = Math.min(A.h / RR, A.w / cols);
      if (!best || s > best.s) best = { RR, s };
    }
    const { RR, s } = best, oc = Math.ceil(no / RR), sc = Math.ceil(ns / RR), wTot = (oc + 1 + sc) * s;
    const ox0 = A.x + (A.w - wTot) / 2, x0 = ox0 + (oc + 1) * s, y0 = A.y + (A.h - RR * s) / 2;
    const pos = new Map();
    other.forEach((i, q) => pos.set(T[i], [ox0 + (Math.floor(q / RR) + .5) * s, y0 + (q % RR + .5) * s, s, 0]));
    surf.forEach((i, q) => pos.set(T[i], [x0 + (Math.floor(q / RR) + .5) * s, y0 + (q % RR + .5) * s, s, 0]));
    return { pos, s, kx: s, ky: s, ox: ox0, oy: y0,
             axis: { y: y0 + RR * s + 4, x0, x1: x0 + sc * s, ox: ox0, n: no } };
  }
  function tint(z) {   // 0 at or below average .. 1 far above: strength of the accent colour
    return Math.min(1, Math.max(0, (z - .2) / 2.3));
  }

  const VOICE_NOTE = {
    history: "Phrases from the early observation records: how the moons were written down before they were moons.",
    science: "Phrases from the research papers: the ice, its grains and salts, the ocean underneath.",
    press: "Phrases from NASA press captions: the ocean, the crust, a habitable world.",
    imagination: "Phrases from public statements and fiction: another world, its creatures, a station on the ice.",
  };
  const kmPx = m => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m");   // a ground scale
  function buildHeat() {
    if (!WD) return;
    heatLabs = WD.words.map((w, k) => {
      const e = el("div", "lbl heatlab", w.word); e.dataset.heat = k; e.style.opacity = 0;
      return { k, e, cur: null, to: null };
    });
    const info = document.getElementById("wordinfo");
    info.innerHTML =
      `<div class="wi-name"><span class="lbl wi-word"></span><span class="wi-group"></span></div>` +
      `<p class="wi-desc"></p>` +
      `<div class="wi-key"><div class="wi-bar"></div><div class="wi-ends"><span>reads less so</span><span class="wi-more"></span></div>` +
      `<div class="wi-meta"></div></div>` +
      `<div class="wi-ctl"><span class="wi-voices">${WD.voices.map((v, g) => `<button data-v="${g}">${esc(v.group.toUpperCase())}</button>`).join("")}</span>` +
      `<span><button data-h="-1" aria-label="previous word">←</button> <button data-h="1" aria-label="next word">→</button></span>` +
      `<span><button data-h="all">ALL</button> <button data-h="play">PLAY</button></span></div>`;
    info.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.v) { stopHeatPlay(); setVoice(+b.dataset.v); return; }
      const h = b.dataset.h;
      if (h === "play") return heatPlayT ? stopHeatPlay() : startHeatPlay();
      stopHeatPlay();
      if (h === "all") { heatV = -1; setHeat(-1); return; }
      // words within the current voice
      const g = heatV >= 0 ? heatV : heatK >= 0 ? WD.voices.findIndex(v => v.words.includes(heatK)) : 0;
      const ws = WD.voices[g].words, at = heatK >= 0 ? ws.indexOf(heatK) : (h === "1" ? -1 : 0);
      heatV = g; setHeat(ws[(at + +h + ws.length) % ws.length]);
    });
    layoutHeat();
  }
  function setVoice(g) { heatV = g; setHeat(-1, false, true); }
  function layoutHeat() {   // after the grids are (re)computed: overview label positions
    if (!WD || !L.simgrid || !heatLabs.length) return;
    const f = L.simgrid;
    heatGeo = WD.words.map((_, k) => heatCentre(k));
    const boxes = [];
    heatLabs.forEach(h => {
      const g = heatGeo[h.k]; if (!g) { h.ov = null; return; }
      const w = h.e.textContent.length * 6.2 + 12, hh = 15;
      let [x, y] = clampLab(f.ox + g.x * f.s, f.oy + g.y * f.s, w);
      for (let tries = 0; tries < 30; tries++) {
        const hit = boxes.find(b => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < hh);
        if (!hit) break; y = hit.y + (y >= hit.y ? hh : -hh);
      }
      boxes.push({ x, y, w }); h.ov = [x, y];
    });
    setHeat(heatK, true, heatV >= 0);
  }
  function clampLab(x, y, w) {   // keep a label (centred on x, y) inside the similarity grid
    const f = L.simgrid, g = f.grid, x0 = f.ox + w / 2, x1 = f.ox + g.C * f.s - w / 2;
    return [Math.min(Math.max(x, x0), Math.max(x0, x1)), Math.min(Math.max(y, f.oy + 9), f.oy + g.R * f.s - 9)];
  }
  function setHeat(k, quiet, keepVoice) {   // k = word index, or -1 (then the voice if one is set, else ALL)
    if (!WD) return;
    const wasGrid = L.similarity === L.simgrid;
    heatK = k; if (k >= 0 && !keepVoice) heatV = WD.voices.findIndex(v => v.words.includes(k));
    const sel = heatK >= 0 || heatV >= 0;
    if (sel) { L.distance = distanceLayout(selZ()); L.distance.rank = ranked(L.distance.pos); }
    L.similarity = sel ? L.distance : L.simgrid;
    if (L.similarity) L.similarity.rank = L.similarity.rank || ranked(L.similarity.pos);
    if (layout === "similarity" && !quiet) setLayout("similarity");   // frames slide to the new order
    const info = document.getElementById("wordinfo");
    if (info.firstChild) {
      const w = heatK >= 0 ? WD.words[heatK] : null, v = heatV >= 0 ? WD.voices[heatV] : null;
      info.classList.toggle("all", !sel);
      info.querySelector(".wi-word").textContent = w ? w.word : v ? v.group : "all words";
      info.querySelector(".wi-group").textContent = w ? `${w.group} · 1 of 5 words` : v ? `voice · ${v.words.length} words` : `${WD.words.length} words`;
      info.querySelector(".wi-desc").textContent = w ? (w.note || "") : v ? VOICE_NOTE[v.group] || "" :
        "Each label sits where the machine reads its word most strongly, over images placed by visual likeness. Choose a voice.";
      info.querySelector(".wi-more").textContent = sel ? `reads as “${w ? w.word : v.group}”` : "";
      const rho = w ? w.rho_far : v ? v.rho_far : 0;
      info.querySelector(".wi-meta").textContent = sel ? (Math.abs(rho) < .08
        ? `distance makes little difference to this reading (ρ ${rho >= 0 ? "+" : ""}${rho.toFixed(2)})`
        : `${rho > 0 ? "far" : "near"} frames gather where it is strongest (ρ ${rho >= 0 ? "+" : ""}${rho.toFixed(2)}, ${WD.n_surface} surface frames)`) : "";
      info.querySelectorAll("[data-v]").forEach(b => b.classList.toggle("on", +b.dataset.v === heatV && heatK < 0));
    }
    heatLabs.forEach(h => {
      const g = heatGeo && heatGeo[h.k], show = layout === "similarity" && g && !sel;
      h.to = g ? h.ov : null;
      if (!h.cur && h.to) h.cur = h.to.slice();
      h.e.style.opacity = show ? (g.scatter > 2.2 ? .45 : 1) : 0;
      h.e.style.pointerEvents = show ? "auto" : "none";
    });
    applyFade(); dirty = true;
  }
  function startHeatPlay() {   // through the four voices
    document.querySelector('#wordinfo [data-h="play"]').textContent = "PAUSE";
    const tick = () => { heatK = -1; setVoice((heatV + 1) % WD.voices.length); };
    heatPlayT = setInterval(tick, 3800);
  }
  function stopHeatPlay() {
    clearInterval(heatPlayT); heatPlayT = null;
    const b = document.querySelector('#wordinfo [data-h="play"]'); if (b) b.textContent = "PLAY";
  }
  let otherLab = null, farLab = null, nearLab = null, barLab = null, bars = [];
  function renderHeat() {
    const on = layout === "similarity" && WD && L.simgrid;
    document.getElementById("wordinfo").hidden = !on;
    if (!otherLab) { otherLab = el("div", "tick otherlab"); farLab = el("div", "tick otherlab"); nearLab = el("div", "tick otherlab"); barLab = el("div", "tick otherlab"); }
    const ax = on && L.similarity === L.distance && L.distance && L.distance.axis;
    for (const e of [otherLab, farLab, nearLab]) e.style.opacity = ax && !anim ? 1 : 0;
    barLab.style.opacity = 0;
    if (ax) {
      const nm = heatK >= 0 ? WD.words[heatK].word : WD.voices[heatV].group;
      otherLab.textContent = `with sky or gaps · ${ax.n}`;
      farLab.textContent = `← reads least as ${nm}`;
      nearLab.textContent = `reads most as ${nm} →`;
      otherLab.style.transform = `translate(${sx(ax.ox)}px, ${sy(ax.y)}px)`;
      farLab.style.transform = `translate(${sx(ax.x0)}px, ${sy(ax.y)}px)`;
      nearLab.style.transform = `translate(${sx(ax.x1)}px, ${sy(ax.y)}px) translate(-100%, 0)`;
    }
    if (!on) return false;
    let moving = false;
    for (const h of heatLabs) {
      if (!h.to || !h.cur) continue;
      const dx = h.to[0] - h.cur[0], dy = h.to[1] - h.cur[1];
      if (Math.abs(dx) + Math.abs(dy) > .3) { h.cur[0] += dx * .14; h.cur[1] += dy * .14; moving = true; }
      h.e.style.transform = `translate(${sx(h.cur[0])}px, ${sy(h.cur[1])}px) translate(-50%, -50%)`;
    }
    return moving;
  }

  // ---------------------------------------------------------------- words: a contact sheet of every word's own 10
  // One row per word (grouped by source), its label at left, then the word's OWN 10 surface frames: those it
  // reads more strongly than the other words do (z minus the mean z of all words), dealt out in rounds so that
  // no frame stands in two rows (scripts/build_clip_words.py). Most distinctive next to the label.
  const SHEET_N = 10;
  let sheet = null;   // { imgs: [{e, i, k, r, rect}], labs: [{e, x, y}], heads: [{e, x, y}] }
  // TEST 3 · CIRCULATION. Rows from far to near by the ground scale each voice chooses: history, press,
  // imagination, then NASA PRESS (the frames NASA actually published), then science. Each voice row holds its own
  // ten frames (the frames it reads more than the other voices do; none repeats). NASA's published frames carry a
  // green tag wherever they stand. NASA sits between the public voices and science: it publishes images from
  // science's range of closeness, under the public's words.
  function buildSheet() {
    if (!WD || !WD.voices) return;
    sheet = { imgs: [], labs: [], heads: [], notes: [] };
    const NOTE = {
      history: "the first sightings", press: "press captions", imagination: "statements and fiction",
      science: "research papers",
    };
    // each voice: the 5 surface frames it reads least (left) and the 5 it reads most (right)
    const surfAll = WD.words[0].order, medOf = L_ => { const v = L_.map(i => T[i].r.meta.pixel_scale_m).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const rows = WD.voices.map((v, g) => {
      const z = vz(g), srt = surfAll.slice().sort((a, b) => z[a] - z[b]);
      const least = srt.slice(0, 5), most = srt.slice(-5);
      const mostFirst = most.slice().reverse(), leastLast = least.slice().reverse();   // strongest at the far left
      return { label: v.group, frames: [...mostFirst, ...leastLast], d: [...mostFirst, ...leastLast].map(i => z[i]), split: 5,
               med: medOf(most), note: `words from ${NOTE[v.group] || v.group}\nmost like: ${kmPx(medOf(most))}/px\nleast like: ${kmPx(medOf(least))}/px` };
    });
    rows.push({ label: "NASA press", doc: true, frames: WD.nasa.frames.slice(0, SHEET_N), med: WD.nasa.scale_med, split: 5,
      note: `what NASA actually published\n${WD.nasa.n} frames, 10 shown\nmedian ${kmPx(WD.nasa.scale_med)}/px` });
    const ORD = ["history", "imagination", "press", "science", "NASA press"];   // NASA, documentary, last
    rows.sort((a, b) => ORD.indexOf(a.label) - ORD.indexOf(b.label));
    sheet.heads.push({ e: el("div", "tick sheethead", "what each voice reads most · and least") });
    sheet.colHeads = [el("div", "tick colhead", "most like the voice"), el("div", "tick colhead", "least like the voice")];
    sheet.axisTicks = []; sheet.axisBase = null;
    rows.forEach((row, k) => {
      const lab = el("div", "lbl sheetlab" + (row.doc ? " doc" : ""), row.label); sheet.labs.push({ e: lab, k });
      sheet.notes.push({ k, e: el("div", "tick sheetnote", row.note) });
      sheet.medians = sheet.medians || [];
      row.frames.forEach((i, r) => {
        const e = new Image(); e.className = "sheet"; e.alt = T[i].r.label; e.draggable = false;
        e.dataset.i = i; e.src = `img/ssi/160/${T[i].r.k}.jpg`; stage.appendChild(e);
        sheet.imgs.push({ e, i, k, r, d: row.d ? row.d[r] : null, doc: !!row.doc, row: row.label });
      });
    });
    sheet.rows = rows;
    const used = i => T[i].r.links.filter(l => l[0].startsWith("nasa:")).length;
    sheet.pubTags = sheet.imgs.filter(x => !x.doc && used(x.i)).map(x => ({ x, e: el("div", "pubtag", "NASA") }));
    sheet.rowCount = []; sheet.strips = [];
    [...sheet.imgs.map(x => x.e), ...sheet.labs.map(x => x.e), ...sheet.heads.map(x => x.e), ...sheet.pubTags.map(p => p.e),
     ...sheet.notes.map(n => n.e), ...sheet.colHeads].forEach(e => (e.style.display = "none"));
    layoutSheet(); dirty = true;
  }
  function layoutSheet() {   // world positions (screen px at zoom 1): one row of images per voice
    if (!sheet || !F.w || F.w < 2) return;
    const nR = sheet.rows.length, labW = W < 600 ? 110 : 190, headH = .6, gapR = .22;
    const left = F.x;   // the panel floats over the page; it never moves the layout
    const fw = F.x + F.w - left;
    const GAP = .6;   // between the 'least' and the 'most' halves
    const s = Math.min((fw - labW) / (SHEET_N + GAP), F.h / (nR * (1 + gapR) + headH));
    const cw = labW + (SHEET_N + GAP) * s;   // centred on the page when there is room, else right of the panel
    const x0 = F.x + (F.w - cw) / 2, y0 = F.y + (F.h - (nR * (1 + gapR) + headH) * s) / 2;
    const hd = sheet.heads[0]; hd.x = x0; hd.y = y0;
    sheet.colPos = [[x0 + labW, y0 + headH * s - 13], [x0 + labW + (5 + GAP) * s, y0 + headH * s - 13]];
    let y = y0 + headH * s;
    sheet.rows.forEach((row, k) => {
      const lab = sheet.labs[k]; lab.x = x0; lab.y = y + 9;
      const nt = sheet.notes[k]; nt.x = x0; nt.y = y + 22;
      sheet.imgs.filter(x => x.k === k).forEach(x => (x.rect = [x0 + labW + (x.r + .5 + (row.split && x.r >= row.split ? GAP : 0)) * s, y + s / 2, s]));
      y += s * (1 + gapR);
    });
    sheet.labW = labW - 14;
    sheet.s = s;
  }
  function renderSheet() {
    const on = layout === "words" && sheet;
    if (!sheet) return;
    for (const x of sheet.imgs) {
      x.e.style.display = on ? "" : "none"; if (!on || !x.rect) continue;
      let size = x.rect[2] * cam.z; const px = sx(x.rect[0]), py = sy(x.rect[1]);
      if (size > 6) size -= 1;
      x.e.style.width = x.e.style.height = size + "px";
      x.e.style.transform = `translate(${px - size / 2}px, ${py - size / 2}px)`;
      if (!x.hi && size * (devicePixelRatio || 1) > 200) {
        x.hi = true; const pre = new Image(); pre.onload = () => (x.e.src = pre.src); pre.src = `img/ssi/512/${T[x.i].r.k}.jpg`;
      }
    }
    for (const l of sheet.labs) {
      l.e.style.display = on ? "" : "none"; if (!on) continue;
      l.e.style.transform = `translate(${sx(l.x)}px, ${sy(l.y)}px) translate(0, -50%)`;
    }
    for (const h of sheet.heads) {
      h.e.style.display = on ? "" : "none"; if (!on) continue;
      h.e.style.transform = `translate(${sx(h.x)}px, ${sy(h.y)}px)`;
    }
    for (const r of sheet.rowCount || []) {
      r.e.style.display = on && W >= 600 ? "" : "none"; if (!on) continue;
      r.e.style.transform = `translate(${sx(r.x)}px, ${sy(r.y)}px)`;
    }
    for (const m of sheet.medians || []) {
      m.e.style.display = on ? "" : "none"; if (!on) continue;
      m.e.style.height = m.h * cam.z + "px"; m.e.style.transform = `translate(${sx(m.x) - 1}px, ${sy(m.y)}px)`;
    }
    for (const a of sheet.axisTicks || []) {
      a.e.style.display = a.line.style.display = on ? "" : "none"; if (!on) continue;
      a.e.style.transform = `translate(${sx(a.x)}px, ${sy(a.y)}px) translate(-50%, 0)`;
      a.line.style.height = (a.y - a.top - 6) * cam.z + "px"; a.line.style.transform = `translate(${sx(a.x)}px, ${sy(a.top)}px)`;
    }
    if (sheet.axisBase) {
      sheet.axisBase.style.display = on ? "" : "none";
      if (on) { sheet.axisBase.style.width = (sheet.axis.x1 - sheet.axis.x0) * cam.z + "px";
        sheet.axisBase.style.transform = `translate(${sx(sheet.axis.x0)}px, ${sy(sheet.axis.y)}px)`; }
    }
    (sheet.colHeads || []).forEach((e, j) => {
      e.style.display = on ? "" : "none"; if (!on) return;
      const [x, y] = sheet.colPos[j];
      e.style.transform = `translate(${sx(x)}px, ${sy(y)}px)`;
    });
    for (const n of sheet.notes || []) {
      n.e.style.display = on ? "" : "none"; if (!on) continue;
      n.e.style.width = sheet.labW * cam.z + "px";
      n.e.style.transform = `translate(${sx(n.x)}px, ${sy(n.y)}px)`;
    }
    for (const st of sheet.strips || []) {
      st.e.style.display = st.ends.style.display = on && st.rect ? "" : "none"; if (!on || !st.rect) continue;
      const [x, y, w, h] = st.rect;
      st.e.style.transform = `translate(${sx(x)}px, ${sy(y)}px)`; st.e.style.width = w * cam.z + "px"; st.e.style.height = h * cam.z + "px";
      st.ends.style.transform = `translate(${sx(x + w) + 12}px, ${sy(y) - 3}px)`;
    }
    for (const p of sheet.pubTags) {
      p.e.style.display = on ? "" : "none"; if (!on || !p.x.rect) continue;
      const size = p.x.rect[2] * cam.z;
      p.e.style.transform = `translate(${sx(p.x.rect[0]) - size / 2 + 1}px, ${sy(p.x.rect[1]) - size / 2 + 1}px)`;
    }
  }
  function sheetHover(i) {   // outline one frame wherever it stands on the sheet
    if (!sheet) return;
    sheet.imgs.forEach(x => x.e.classList.toggle("same", i != null && x.i === i));
  }

  // ---------------------------------------------------------------- scale: one frame, zoomed in, re-read at every step
  // data/zoom.json (scripts/build_clip_zoom.py): for a few frames, the centred crop at 7 levels (each halves the
  // area) scored against the 20 words on the atlas scale. The image zooms continuously; the word column shows
  // every word's strength in the accent colour (interpolated between levels); a recognition box keeps drifting
  // over the area the next step will enlarge, its tag naming the current strongest reading.
  let ZD = null, zFrame = 0, zU = 0, zFrom = 0, zTo = 0, zT0 = 0, zPlaying = true, zHold = 0, zRAF = null, zEls = null;
  const Z_STEP = 1700, Z_HOLD = 1300, Z_END = 2200;
  function buildZoom() {
    const btn = document.querySelector('[data-layout="scale"]');
    if (!ZD || !ZD.frames.length) { if (btn) btn.hidden = true; return; }
    const v = document.getElementById("zoomview");
    let col = "", g = null;
    ZD.words.forEach((w, k) => {
      if (ZD.groups[k] !== g) { g = ZD.groups[k]; col += `<div class="zg">${esc(g)}</div>`; }
      col += `<div class="zw" data-k="${k}"><span>${esc(w)}</span></div>`;
    });
    v.innerHTML =
      `<div class="zstage"><div class="zbox"><img class="zimg" alt="" draggable="false">` +
      `<div class="zlock"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="brr"></i></div>` +
      `<div class="lbl ztag"></div></div><div class="zcap"></div></div>` +
      `<div class="zside"><div class="zvoices">${[...new Set(ZD.groups)].map(g => `<div class="zv" data-g="${esc(g)}"><span>${esc(g)}</span><i><b></b></i></div>`).join("")}</div>` +
      `<div class="zcol">${col}</div></div>` +
      `<div class="zinfo"><span class="lbl zname"></span><span class="zmeta"></span>` +
      `<span class="zctl"><button data-z="-1">←</button><span class="zn"></span><button data-z="1">→</button>` +
      `<button data-z="play">PAUSE</button></span></div>`;
    zEls = { v, img: v.querySelector(".zimg"), box: v.querySelector(".zbox"), lock: v.querySelector(".zlock"),
             tag: v.querySelector(".ztag"), cap: v.querySelector(".zcap"), words: [...v.querySelectorAll(".zw")],
             name: v.querySelector(".zname"), meta: v.querySelector(".zmeta"), n: v.querySelector(".zn"),
             play: v.querySelector('[data-z="play"]'), voices: [...v.querySelectorAll(".zv")] };
    // the result over all frames: which voice wins the reading at the first and at the last step
    const win = l => { const c = {}; ZD.frames.forEach(f => { const z = f.levels[l].z; let t = 0; z.forEach((v, k) => { if (v > z[t]) t = k; }); c[ZD.groups[t]] = (c[ZD.groups[t]] || 0) + 1; }); return c; };
    const w0 = win(0), w1 = win(ZD.levels.length - 1), n = ZD.frames.length;
    zEls.result = `At full enlargement, imagination's words win the reading in ${w1.imagination || 0} of ${n} frames (${w0.imagination || 0} at the start); science's in ${w1.science || 0} (${w0.science || 0}).`;
    v.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (b && b.dataset.z === "play") { zPlaying = !zPlaying; b.textContent = zPlaying ? "PAUSE" : "PLAY"; if (zPlaying) zNext(); return; }
      if (b && b.dataset.z) { setZoomFrame(zFrame + +b.dataset.z); return; }
      if (e.target.closest(".zbox")) open(ZD.frames[zFrame].i);   // the frame's details
    });
    setZoomFrame(0);
  }
  // an interpretation of this frame's enlargement, written from its own sequence of readings
  const GROUP_SENSE = {
    history: "a point of light again, the way the first observers wrote the moons down",
    science: "matter that can be measured: ice, grains, salt",
    press: "a world presented to the public, an ocean, a crust, a place to reach",
    imagination: "somewhere to be, with creatures or a station in it, rather than a surface to measure",
  };
  function interpretZoom(f) {
    const tops = f.levels.map(lv => { let t = 0; lv.z.forEach((v, k) => { if (v > lv.z[t]) t = k; }); return t; });
    const w = k => `“${ZD.words[k]}”`, g = k => ZD.groups[k];
    const first = tops[0], last = tops[tops.length - 1], changes = tops.slice(1).filter((k, i) => k !== tops[i]).length;
    const n = new Set(tops).size, px = f.levels[f.levels.length - 1].px;
    let s = `Whole, the machine reads this frame as ${w(first)}. `;
    if (first === last && changes <= 1) s += `Enlarged eight times, down to ${px} of the camera's pixels, it holds on to the same reading: here the image is still enough of a surface.`;
    else if (g(first) === g(last)) s += `Enlarged eight times, down to ${px} of the camera's pixels, it changes its mind ${changes} times but stays with the ${g(last)} voice, ending at ${w(last)}.`;
    else s += `Enlarged eight times, down to ${px} of the camera's pixels, it changes its mind ${changes} times and ends at ${w(last)}: no longer ${g(first) === "science" ? "matter" : "the same thing"}, but ${GROUP_SENSE[g(last)]}.`;
    if (n >= 5) s += " Nothing new is recorded on the way; only the reading moves.";
    return s;
  }
  function setZoomFrame(k) {
    zFrame = (k + ZD.frames.length) % ZD.frames.length;
    const f = ZD.frames[zFrame];
    zEls.img.src = `img/ssi/512/${T[f.i].r.k}.jpg`;
    zEls.name.textContent = `${f.label} · ${f.region || f.flyby}`;
    zEls.n.textContent = `${zFrame + 1}/${ZD.frames.length}`;
    zEls.interp = interpretZoom(f);
    zU = 0; zFrom = 0; zTo = 0; zHold = performance.now() + Z_HOLD;
  }
  function zNext() {   // step to the next level, or after the last one, to the next frame
    const L_ = ZD.levels.length - 1;
    if (zU >= L_ - 1e-6) { setZoomFrame(zFrame + 1); return; }
    zFrom = zU; zTo = Math.min(L_, Math.round(zU) + 1); zT0 = performance.now();
  }
  function zoomTick(now) {
    zRAF = null;
    if (layout !== "scale" || !zEls) return;
    const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    if (zTo !== zFrom) {
      const p = Math.min(1, (now - zT0) / Z_STEP); zU = zFrom + (zTo - zFrom) * ease(p);
      if (p >= 1) { zU = zTo; zFrom = zTo; zHold = now + (zU >= ZD.levels.length - 1 ? Z_END : Z_HOLD); }
    } else if (zPlaying && now >= zHold) zNext();
    drawZoom(now);
    zRAF = requestAnimationFrame(zoomTick);
  }
  function drawZoom(now) {
    const f = ZD.frames[zFrame], Lv = f.levels, a = Math.floor(zU), b = Math.min(Lv.length - 1, a + 1), t = zU - a;
    const fz = Math.pow(1 / Math.SQRT2, zU);                       // crop fraction now
    zEls.img.style.transform = `scale(${(1 / fz).toFixed(4)})`;
    // strengths, interpolated between the two levels
    const z = Lv[a].z.map((v, k) => v + (Lv[b].z[k] - v) * t);
    let top = 0; z.forEach((v, k) => { if (v > z[top]) top = k; });
    zEls.words.forEach((e, k) => {
      const s = Math.min(1, Math.max(0, (z[k] - .2) / 2.3));
      e.style.setProperty("--s", s.toFixed(3));
      e.classList.toggle("top", k === top);
    });
    // recognition box: the area the next step enlarges, drifting a little, never still
    const box = zEls.box.clientWidth, side = box / Math.SQRT2, tt = now / 1000;
    const dx = Math.sin(tt * 1.3) * box * .025 + Math.sin(tt * 3.1) * box * .008, dy = Math.cos(tt * 1.1) * box * .022;
    zEls.lock.style.width = zEls.lock.style.height = side + "px";
    zEls.lock.style.transform = `translate(${(box - side) / 2 + dx}px, ${(box - side) / 2 + dy}px)`;
    const km = Lv[a].km + (Lv[b].km - Lv[a].km) * t, px = Math.round(Lv[a].px + (Lv[b].px - Lv[a].px) * t);
    const tagText = `${ZD.words[top].toUpperCase()} ${z[top] >= 0 ? "+" : ""}${z[top].toFixed(1)}σ`;
    if (zEls.tag.textContent !== tagText) zEls.tag.textContent = tagText;
    zEls.tag.style.transform = `translate(${(box - side) / 2 + dx}px, ${(box - side) / 2 + dy - 18}px)`;
    zEls.cap.textContent = `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} km across · ${px} of the camera's pixels · step ${Math.round(zU) + 1}/${Lv.length} · ${f.scale >= 100 ? Math.round(f.scale) : f.scale.toFixed(0)} m per pixel`;
    if (zEls.meta.dataset.f !== String(zFrame)) {
      zEls.meta.dataset.f = zFrame;
      zEls.meta.innerHTML = `${esc(zEls.interp)}<span class="zres">Over all ${ZD.frames.length} frames: ${esc(zEls.result.replace(/^At full enlargement, /, "at full enlargement "))}</span>`;
    }
    // the four voices: mean strength now
    zEls.voices.forEach(e => {
      const ks = ZD.groups.map((g, k) => (g === e.dataset.g ? k : -1)).filter(k => k >= 0);
      const m = ks.reduce((a, k) => a + z[k], 0) / ks.length;
      e.querySelector("b").style.width = (Math.min(1, Math.max(0, (m + 1) / 2.5)) * 100).toFixed(1) + "%";
    });
  }

  // ---------------------------------------------------------------- Europa's story (data/sources/europa_story.csv)
  function buildStory() {
    const box = document.getElementById("story");
    if (!D.story || !D.story.length) { document.querySelector('[data-layout="story"]').hidden = true; return; }
    box.innerHTML = `<p class="kicker">Europa's story · the names on the map</p>` + D.story.map((c, k) => {
      const places = c.places.map((p, j) => `<li data-k="${k}" data-j="${j}" class="${p.frames.length ? "" : "none"}">` +
        `<span class="nm">${esc(p.name)}</span><span class="n">${p.frames.length || "—"}</span>` +
        `<span class="org">${esc(p.origin.replace(/^Greek;\s*/, ""))}</span></li>`).join("");
      const m = MYTH[c.chapter];
      return `<section data-k="${k}"><h2><span class="num">${esc(c.chapter)}</span>${esc(c.title)}</h2>` +
             `<p class="text">${esc(c.text)}</p><ul>${places}</ul>` +
             (m ? `<p class="mcred">Behind: ${esc(m.what)} · ${esc(m.credit)} · ${esc(m.license)}</p>` : "") + `</section>`;
    }).join("") + `<p class="foot">Chapter texts are written for this atlas. Place notes quote the IAU Gazetteer. ` +
      `Numbers count frames showing the place; only places with frames are listed.</p>`;
    box.addEventListener("scroll", onStoryScroll, { passive: true });
    // the myth behind the text: one picture per chapter, sliding up into place as its chapter becomes the current one
    mythBg = document.createElement("div"); mythBg.id = "mythbg"; mythBg.hidden = box.hidden; mythBg.setAttribute("aria-hidden", "true");
    mythBg.innerHTML = D.story.map((c, k) => MYTH[c.chapter] ? `<img data-k="${k}" src="${MYTH[c.chapter].src}" alt="">` : "").join("");
    box.before(mythBg); setMyth(0);
    box.addEventListener("click", e => {
      const h = e.target.closest("h2");
      if (h) {   // a chapter title jumps to that chapter
        const s = h.closest("section"), k = [...box.querySelectorAll("section")].indexOf(s);
        const y0 = box.scrollTop, y1 = k === 0 ? 0 : s.offsetTop - 20, t0 = performance.now();
        const step = now => {   // eased scroll (does not depend on the browser's smooth scrolling)
          const p = Math.min(1, (now - t0) / 600);
          box.scrollTop = y0 + (y1 - y0) * ease(p); onStoryScroll();
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step); return;
      }
      const li = e.target.closest("li"); if (!li) return;
      const p = D.story[+li.dataset.k].places[+li.dataset.j];
      box.querySelectorAll("li.on").forEach(x => x.classList.remove("on")); li.classList.add("on");
      setStoryPlaces(D.story[+li.dataset.k], p.name);
      const ids = new Set(p.frames);
      if (ids.size) { setFollow(p.name, t => ids.has(t.r.id)); follow.story = true; } else if (follow && follow.story) clearFollow();
    });
  }
  function onStoryScroll() {
    if (layout !== "story") return;
    const box = document.getElementById("story"), secs_ = [...box.querySelectorAll("section")];
    // the chapter whose heading has passed a line near the top of the column; the very top is always chapter I
    const line = box.scrollTop + Math.min(140, box.clientHeight * .2);
    let k = 0;
    if (box.scrollTop > 4) secs_.forEach((s, i) => { if (s.offsetTop <= line) k = i; });
    if (k === chapter) return;
    chapter = k;
    setMyth(k);
    secs_.forEach((s, i) => s.classList.toggle("on", i === k));
    box.querySelectorAll("li.on").forEach(x => x.classList.remove("on"));
    const c = D.story[k], ids = new Set(c.places.flatMap(p => p.frames));
    setStoryPlaces(c);
    if (ids.size) { setFollow(`${c.chapter} · ${c.title}`, t => ids.has(t.r.id)); follow.story = true; }
    else if (follow && follow.story) clearFollow();
  }
  function setMyth(k) {   // earlier chapters' pictures slide up and away, later ones wait below
    if (!mythBg) return;
    mythBg.querySelectorAll("img").forEach(im => {
      const j = +im.dataset.k; im.classList.toggle("on", j === k); im.classList.toggle("past", j < k);
    });
  }
  // the chapter's places, joined by a thin line in story order; names on the map
  function setStoryPlaces(c, only) {
    splaces.forEach(p => p.e.remove()); splaces = [];
    if (!c) { spath.innerHTML = ""; return; }
    const pts = (c.route || []).map(([lon, lat]) => `${lon},${(90 - lat).toFixed(2)}`).join(" ");
    spath.innerHTML = (c.route || []).length > 1 ? `<polyline points="${pts}"/>` : "";   // journeys only
    for (const p of c.places) {
      const e = el("div", "splace" + (p.frames.length ? "" : " none") + (only && p.name !== only ? " dim" : ""), p.name);
      e.style.transform = "translate(-9999px, 0)";   // placed on the next frame
      splaces.push({ lon: p.lon, lat: p.lat, e });
    }
    dirty = true;
  }

  // ---------------------------------------------------------------- camera: zoom in, never leave the page
  function clampCam(c) {
    c.z = Math.max(1, Math.min(layout === "mosaic" ? 400 : 30, c.z));
    if (readZoom && layout === "read") return c;   // a close reading may centre a frame at the edge of the page
    const hw = W / 2 / c.z, hh = H / 2 / c.z;
    c.x = Math.min(Math.max(c.x, hw), W - hw);
    c.y = Math.min(Math.max(c.y, hh), H - hh);
    return c;
  }

  // ---------------------------------------------------------------- read: a general model describes the frames
  // output/vlm_read_v0 (Qwen2.5-VL-3B, "Describe this image." / "What might this be?", nothing about space).
  // The 150 frames it read leave the archive and line up from near (left) to far (right) by ground scale.
  // ↓ steps: 1 what it read as living, 2 what it read as a world, 3 which of them NASA published.
  const RD = window.__READ || null;
  const PUB_OP = .8;
  let RT = null, rstep = -1, rEls = null, fstep = 0, readZoom = false;
  const mpx = m => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m") + "/px";
  function readLayout() {
    const pos = new Map(L.time.pos);   // frames not read keep their place (hidden)
    if (!RT) return { pos, s: L.time.s };
    const n = RT.length, bandH = F.h * .58;
    let best = null;
    for (let r = 3; r <= 14; r++) { const c = Math.ceil(n / r), s = Math.min(F.w / c, bandH / r); if (!best || s > best.s) best = { r, c, s }; }
    const { r, c } = best, s = best.s, ox = F.x + (F.w - c * s) / 2, oy = F.y + (F.h - r * s) / 2;
    const at = i => [ox + (Math.floor(i / r) + .5) * s, oy + (i % r + .5) * s, s, 0];
        // the same band re-sorted by what the model said: most alive at the left, most a world at the right
    const rk = d => d.c === "life" ? (d.n >= 2 ? 0 : 1) : d.c === "world" ? (d.w >= 2 ? 4 : 3) : 2;
    const sorted = new Map();
    const order = RT.slice().sort((a, b) => (rk(a.rd) - rk(b.rd)) || (a.rd.s - b.rd.s));
    order.forEach((t, i) => { sorted.set(t, at(i)); pos.set(t, at(i)); });   // the page opens already sorted
    const m0 = order.findIndex(t => rk(t.rd) === 2);   // where the middle (a surface, a landscape) begins
    const midX = ox + Math.ceil(m0 / r) * s;
    const w0 = order.findIndex(t => rk(t.rd) >= 3), worldX = ox + Math.ceil(w0 / r) * s;
    const med = f => { const v = RT.filter(f).map(t => t.rd.s).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const meds = [med(t => rk(t.rd) <= 1), med(t => rk(t.rd) === 2), med(t => rk(t.rd) >= 3)];
    return { pos, s, sorted, midX, worldX, meds, band: { x: ox, y: oy, w: c * s, h: r * s } };
  }
  function groupsLayout() {   // the three groups of the reading test, side by side
    const pos = new Map(L.time.pos);
    if (!RT) return { pos, s: L.time.s, labels: [] };
    const G = [["nasa_reused", "NASA, reused after 2013"], ["nasa_1990s", "NASA, 1990s"], ["rest", "not in NASA press"]];
    const groups = G.map(([g, h]) => { const ts = RT.filter(t => t.rd.g === g); return { head: `${h} (${ts.length})`, key: g, subs: [{ items: ts }] }; });
    const f = sectionLayout(groups);
    for (const [t, p] of f.pos) pos.set(t, p);
    return { pos, s: f.s, labels: f.labels };
  }
  // three close readings, all frames NASA published: someone (G7E0042, 1998), here (17E0068), somewhere (14E0069, re-used after 2013)
  const FOCUS = ["G7_G7E0042", "E17_17E0068", "E14_14E0069"];
  let typeTimer = null;
  function buildRead() {
    if (!RD) return;
    RT = T.filter(t => RD[t.r.k]).sort((a, b) => RD[a.r.k].s - RD[b.r.k].s);
    if (!RT.length) { RT = null; return; }
    RT.forEach(t => (t.rd = RD[t.r.k]));
    const SH = { "tissue or cells": "tissue", "biological sample": "biological", "a leaf": "leaf", "a fossil": "fossil", "an organ": "organ", "a moon or an asteroid": "a moon", "a moon or a planet": "a moon", "a moon or planet": "a moon", "a planet or moon": "a planet", "a celestial body": "a moon" };
    const short = d => SH[d.p] || (d.p && d.p.length <= 12 ? d.p : (d.c === "life" ? "biological" : "a moon"));
    rEls = { items: [], ends: [] };
    let nl = 0, nw = 0;
    RT.forEach((t, i) => {
      const d = t.rd, x = { t, i, d, box: null, tag: null, pub: null };
      if (d.c === "life" || d.c === "world") {
        x.box = el("div", "rbox " + d.c); x.box.style.opacity = 0;   // a tint: how often the model read it so (of 2 prompts)
        x.op = d.c === "life" ? (d.n >= 2 ? .95 : .5) : (d.w >= 2 ? .55 : .3);
      }
      if (d.g !== "rest") { x.pub = el("div", "rpub " + d.g); x.pub.style.opacity = 0; }
      rEls.items.push(x);
    });
    const kmPx_ = m => (m >= 1000 ? (m / 1000).toFixed(0) + " km" : Math.round(m) + " m") + "/px";
    rEls.ends = [
      { e: el("div", "rend tick", kmPx_(RD[RT[0].r.k].s)), side: 0, row: "axis" },
      { e: el("div", "rend tick", kmPx_(RD[RT[RT.length - 1].r.k].s)), side: 1, row: "axis" },
      { e: el("div", "rend rhead", "biological sample, tissue or cells, a leaf, skin"), side: 0, row: "life" },
      { e: el("div", "rend rhead world", "a planet or moon, a moon or an asteroid"), side: 1, row: "world" },
      { e: el("div", "rend rhead mid", "a surface, an aerial view of a landscape"), side: 2, row: "mid" },
      { e: el("div", "rend rhead world rmethod", 'Qwen2.5-VL-3B   "Describe this image."   "What might this be?"'), side: 0, row: "method" },
      { e: el("div", "rend tick zmed", ""), side: 0, row: "zmed", zone: 0 },
      { e: el("div", "rend tick zmed", ""), side: 2, row: "zmed", zone: 1 },
      { e: el("div", "rend tick zmed", ""), side: 3, row: "zmed", zone: 2 },
      { e: el("div", "rend rword lbl", "someone"), side: 0, row: "word" },
      { e: el("div", "rend rword lbl", "here"), side: 2, row: "word" },
      { e: el("div", "rend rword lbl", "somewhere"), side: 1, row: "word" },
    ];
    rEls.ends.forEach(x => (x.e.style.opacity = 0));
    rEls.focuses = FOCUS.map(k => rEls.items.find(x => x.t.r.k === k)).filter(Boolean);
    if (!rEls.focuses.length) rEls.focuses = [rEls.items.find(x => x.d.c === "life")];
    rEls.focus = rEls.focuses[0];
    rEls.lock = el("div", "rlock"); rEls.lock.innerHTML = '<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="brr"></i>';
    rEls.lock.style.opacity = 0;
    rEls.fid = el("div", "rfid lbl", rEls.focus.t.r.k.replace(/^[A-Z0-9]+_/, "")); rEls.fid.style.opacity = 0;
    rEls.say = el("div", "rsay"); rEls.say.style.opacity = 0;
    window.tourStep = d => {
      if (layout === "flyby") {
        const nx = fstep + d; if (nx < 0 || nx > 1) return false;
        fstep = nx; T.forEach(t => t.img.classList.toggle("pdim", fstep === 1 && !(t.rd && t.rd.g !== "rest")));
        rEls.items.forEach(x => { if (x.pub) { x.pub.style.transitionDelay = "0ms"; x.pub.style.opacity = fstep === 1 ? PUB_OP : 0; } }); dirty = true; return true;
      }
      if (layout === "groups") { const nx = rstep + d; if (nx < 0 || nx > 1) return false; setRead(nx); return true; }
      if (layout !== "read") return false;
      const nx = rstep + d;
      if (nx < 1 || nx > 2 + rEls.focuses.length) return false;
      setRead(nx); return true;
    };
  }
  function moveRead(sortedOn) {   // tiles glide between the scale order and the reading order
    const P = sortedOn ? L.read.sorted : L.read.pos, n = RT.length;
    RT.forEach(t => { t.from = t.cur.slice(); t.to = P.get(t).slice(); t.delay = (P.get(t)[0] - L.read.band.x) / L.read.band.w * 600; });
    T.forEach(t => { if (!t.rd) { t.from = t.cur.slice(); t.to = t.cur.slice(); t.delay = 0; } });
    anim = { t0: performance.now(), dur: 1500 };
  }
  // groups page: 0 plain · 1 the model reads (method label, green) · 2 a world (grey)
  // read page (colours on): 0 band by scale · 1 sorted by reading · 2..1+F one frame each · 2+F NASA + someone/here/somewhere
  function setRead(k, quiet) {
    const was = rstep; rstep = k; if (!rEls) return;
    const inG = layout === "groups", inR = layout === "read" && k >= 0;
    const F = rEls.focuses.length, zi = inR && k >= 2 && k < 2 + F ? k - 2 : -1, zoom = zi >= 0;
    const sortedOn = inR && k >= 1;
    if (inR && !quiet && (was >= 1) !== sortedOn) moveRead(sortedOn);
    const look = k < 0 ? -1 : inG ? (k === 0 ? 0 : 1) : (k >= 2 + F ? 4 : 3);   // 1 living, 3 + world, 4 + NASA
    clearInterval(typeTimer); rEls.lock.classList.remove("on");
    if (zoom) {
      rEls.focus = rEls.focuses[zi];
      rEls.fid.textContent = rEls.focus.t.r.k.replace(/^[A-Z0-9]+_/, "") + "   " + mpx(rEls.focus.d.s);
      rEls.say.textContent = "";
      const [cx, cy, s] = rEls.focus.t.cur || L.read.pos.get(rEls.focus.t);
      camAnim = { t0: performance.now(), dur: 1600, from: { ...cam }, to: { x: cx, y: cy - s * .18, z: Math.min(30, H * .5 / s) } };
      void rEls.lock.offsetWidth;
      const me = k;
      setTimeout(() => { if (rstep === me && layout === "read") { rEls.lock.classList.add("on"); typeSay(rEls.focus.d.q); } }, 1700);
    } else if (layout === "read" && was >= 2 && was < 2 + F) camAnim = { t0: performance.now(), dur: 1400, from: { ...cam }, to: home() };
    rEls.lock.style.opacity = zoom ? 1 : 0; rEls.fid.style.opacity = zoom ? 1 : 0; rEls.say.style.opacity = zoom ? 1 : 0;
    readZoom = zoom;
    const n = RT.length;
    rEls.items.forEach(x => {
      const lag = quiet || zoom ? 0 : Math.round(x.i / n * 900);
      const on = !zoom && ((x.d.c === "life" && look >= 1) || (x.d.c === "world" && look >= 3));
      if (x.box) { x.box.style.transitionDelay = (on ? lag : 0) + "ms"; x.box.style.opacity = on ? x.op : 0; }
      if (x.pub) { x.pub.style.transitionDelay = (look >= 4 ? lag : 0) + "ms"; x.pub.style.opacity = look >= 4 ? PUB_OP : 0; }
      x.t.img.classList.toggle("rdim", zoom && x !== rEls.focus);
    });
    const showEnd = { axis: inR && !zoom && !sortedOn, life: inR && !zoom, world: inR && !zoom, mid: sortedOn && !zoom,
      zmed: sortedOn && !zoom, word: look >= 4, method: inG && k >= 1 };
    rEls.ends.forEach(x => (x.e.style.opacity = showEnd[x.row] ? 1 : 0));
    dirty = true;
  }
  function typeSay(q) {
    clearInterval(typeTimer); let n = 0; rEls.say.textContent = "";
    typeTimer = setInterval(() => { n += 1; rEls.say.textContent = q.slice(0, n); dirty = true; if (n >= q.length) clearInterval(typeTimer); }, 28);
  }
  function renderRead() {
    if (!rEls) return;
    if (layout === "flyby") { rEls.items.forEach(x => { if (!x.pub) return; const [cx, cy, s] = x.t.cur, size = Math.max(1, s * cam.z - 1);
      x.pub.style.width = x.pub.style.height = size + "px"; x.pub.style.transform = `translate(${sx(cx) - size / 2}px, ${sy(cy) - size / 2}px)`; }); return; }
    if (rstep < 0 || (layout !== "read" && layout !== "groups")) return;
    rEls.items.forEach(x => {
      const [cx, cy, s] = x.t.cur, size = Math.max(1, s * cam.z - 1), px = sx(cx) - size / 2, py = sy(cy) - size / 2;
      const tr = `translate(${px}px, ${py}px)`;
      if (x.box) { x.box.style.width = x.box.style.height = size + "px"; x.box.style.transform = tr; }
      if (x.tag) x.tag.style.transform = `translate(${px}px, ${py + size + 2}px)`;
      if (x.pub) { x.pub.style.width = x.pub.style.height = size + "px"; x.pub.style.transform = tr; }
    });
    {
      const [cx, cy, s] = rEls.focus.t.cur, size = s * cam.z, px = sx(cx) - size / 2, py = sy(cy) - size / 2;
      rEls.lock.style.width = rEls.lock.style.height = size + "px";
      rEls.lock.style.transform = `translate(${px}px, ${py}px)`;
      rEls.fid.style.transform = `translate(${px}px, ${py - 24}px)`;
      rEls.say.style.width = Math.max(260, size) + "px";
      rEls.say.style.transform = `translate(${px}px, ${py + size + 12}px)`;
    }
    const b = L.read.band; if (!b) return;
    const x0 = sx(b.x), x1 = sx(b.x + b.w), y0 = sy(b.y), y1 = sy(b.y + b.h);
    rEls.ends.forEach(x => {
      const w = x.e.offsetWidth, lifeW = rEls.ends.find(e => e.row === "life").e.offsetWidth;
      if (x.row === "method") { x.e.style.transform = `translate(${sx(F.x + F.w) - w}px, ${sy(F.y)}px)`; return; }
      if (x.row === "zmed") x.e.textContent = "median " + mpx(L.read.meds[x.zone]);
      const X = x.row === "zmed" ? [x0, sx(L.read.midX), sx(L.read.worldX)][x.zone]
        : x.side === 2 ? Math.max(sx(L.read.midX), x0 + lifeW + 14) : x.side ? x1 - w : x0;
      const Y = { axis: y1 + 22, zmed: y1 + 10, method: y0 - 26, life: y0 - 26, world: y0 - 26, mid: y0 - 26, word: y0 - 58 }[x.row];
      x.e.style.transform = `translate(${X}px, ${Y}px)`;
    });
  }

  // ---------------------------------------------------------------- render loop
  function loop(now) {
    if (anim) {
      let done = true;
      for (const t of T) {
        let p = (now - anim.t0 - t.delay) / anim.dur;
        if (p < 1) done = false;
        p = ease(Math.min(1, Math.max(0, p)));
        const a = t.from, b = t.to;
        const dr = ((b[3] - a[3] + 540) % 360) - 180;
        t.cur = [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p,
                 Math.exp(Math.log(a[2]) + (Math.log(b[2]) - Math.log(a[2])) * p), a[3] + dr * p];
      }
      if (done) { anim = null; if (boardPending && layout === "words") { boardPending = false; startIn(wordIdx); } }
      dirty = true;
    }
    if (camAnim) {
      const p = Math.min(1, (now - camAnim.t0) / camAnim.dur), e = ease(p);
      const A = camAnim.from, B = camAnim.to;
      cam.z = Math.exp(Math.log(A.z) + (Math.log(B.z) - Math.log(A.z)) * e);
      cam.x = A.x + (B.x - A.x) * e; cam.y = A.y + (B.y - A.y) * e;
      Object.assign(goal, cam);
      if (p >= 1) camAnim = null;
      dirty = true;
    } else {
      clampCam(goal);
      const k = 0.22, dz = Math.log(goal.z / cam.z);
      if (Math.abs(dz) > 1e-4 || Math.abs(goal.x - cam.x) * cam.z > .2 || Math.abs(goal.y - cam.y) * cam.z > .2) {
        cam.z *= Math.exp(dz * k); cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; dirty = true;
      }
    }
    if (dirty || (board && layout === "words")) { render(now); dirty = false; }
    requestAnimationFrame(loop);
  }

  const sx = x => (x - cam.x) * cam.z + W / 2;
  const sy = y => (y - cam.y) * cam.z + H / 2;

  function render(now = performance.now()) {
    const gap = layout !== "mosaic";
    for (const t of T) {
      const [x, y, s, rot] = t.cur;
      let size = s * cam.z;
      const px = sx(x), py = sy(y), m = size * .75 + 2;
      const vis = px > -m && px < W + m && py > -m && py < H + m;
      if (vis !== t.vis) { t.img.style.display = vis ? "" : "none"; t.vis = vis; }
      if (!vis) continue;
      if (gap && size > 6) size -= 1;          // 1 px gap in the grids
      size = Math.max(size, gap ? 1 : 2);
      t.img.style.width = t.img.style.height = size + "px";
      t.img.style.transform = `translate(${px - size / 2}px, ${py - size / 2}px)` + (rot ? ` rotate(${rot}deg)` : "");
      if (t.tint && t.tint.style.opacity !== "0") {
        t.tint.style.width = t.tint.style.height = size + "px"; t.tint.style.transform = t.img.style.transform;
      }
      if (!t.hi && size * (devicePixelRatio || 1) > 200) {   // sharper image: load aside, swap when ready (no black flash)
        t.hi = true; const pre = new Image(); pre.onload = () => (t.img.src = pre.src); pre.src = `img/ssi/512/${t.r.k}.jpg`;
      }
    }
    if (RT) renderRead();
    if (MAPISH(layout)) {
      const G = L[layout].geo;
      const cx0 = sx(G.X(0)), cy0 = sy(G.Y(90)), cw = (sx(G.X(360)) - cx0) + "px", ch = (sy(G.Y(-90)) - cy0) + "px";
      for (const e of [contour, grat, spath]) {
        e.style.transform = `translate(${cx0}px, ${cy0}px)`; e.style.width = cw; e.style.height = ch;
      }
      for (const p of splaces) p.e.style.transform = `translate(${sx(G.X(p.lon))}px, ${sy(G.Y(p.lat))}px)`;
      const step30 = (sx(G.X(30)) - cx0);
      for (const k of ticks) {
        const x = sx(G.X(k.lon)), y = sy(G.Y(k.lat));
        k.e.style.display = k.left || k.lon % 90 === 0 || step30 > 38 ? "" : "none";
        k.e.style.transform = k.left ? `translate(${x + 3}px, ${y - 6}px)` : `translate(${Math.min(x - 10, W - 40)}px, ${y + 2}px)`;
      }
      discLab.style.transform = `translate(${sx(G.X(0))}px, ${sy(G.discY) - 13}px)`;
      const cell = L[layout].s * cam.z;
      for (const f of feats) {
        let show;
        if (layout === "story") show = false;                            // the story names its own places
        else if (cat !== "all" && cat !== "near") show = f.type === cat;     // a chosen type names its own features
        else if (layout === "map") show = f.type === "Regio" ? cell > 14 : cell > 40;
        else { const rpx = f.r * L.mosaic.s * cam.z; show = f.type === "Regio" ? rpx > 40 && rpx < 2500 : rpx > 6; }
        f.e.style.display = show ? "" : "none";
        if (show) f.e.style.transform = `translate(${sx(G.X(f.lon))}px, ${sy(G.Y(f.lat))}px) translate(-50%, -50%)`;
      }
    }
    renderBoard(now);
    renderSheet();
    if (renderHeat()) dirty = true;
    if (layout === "flyby" || layout === "regions" || layout === "groups") {
      const cell = L[layout].s * cam.z;
      for (const s of secs) {
        if (s.layout !== layout) continue;
        const y = sy(s.py), x = sx(s.px);
        // feature names sit on their run's first tile, only once tiles are big enough to carry them
        const vis = y > -30 && y < H + 10 && (s.head || (s.run && cell > 44 && (cat === "all" || s.cat === cat)));
        s.e.style.display = vis ? "" : "none";
        if (vis) s.e.style.transform = s.run ? `translate(${x + 2}px, ${y + 2}px)` : `translate(${x + 2}px, ${y + 2}px)`;
      }
    }
  }

  // ---------------------------------------------------------------- input
  function zoomAt(f, px, py) {
    const wx = (px - W / 2) / goal.z + goal.x, wy = (py - H / 2) / goal.z + goal.y;
    goal.z = Math.min(layout === "mosaic" ? 400 : 30, Math.max(1, goal.z * f));
    goal.x = wx - (px - W / 2) / goal.z; goal.y = wy - (py - H / 2) / goal.z;
    clampCam(goal);
    camAnim = null;
  }

  function bind() {
    document.querySelectorAll("#layouts button").forEach(b => (b.onclick = () => setLayout(b.dataset.layout)));
    document.getElementById("folx").onclick = clearFollow;
    document.getElementById("typebtn").onclick = () => {
      const box = document.getElementById("types"); box.hidden = !box.hidden;
      document.getElementById("typebtn").setAttribute("aria-expanded", String(!box.hidden));
    };
    document.getElementById("fold").onclick = () => {
      const f = panel.classList.toggle("folded");
      document.getElementById("fold").textContent = f ? "+" : "–";

    };
    document.getElementById("zin").onclick = () => zoomAt(1.6, W / 2, H / 2);
    document.getElementById("zout").onclick = () => zoomAt(1 / 1.6, W / 2, H / 2);
    document.getElementById("zfit").onclick = () => { camAnim = { t0: performance.now(), dur: 600, from: { ...cam }, to: home() }; };

    stage.addEventListener("wheel", e => {
      if (e.target.closest && e.target.closest(".card")) return;   // let the word list scroll
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      else { goal.x += e.deltaX / goal.z; goal.y += e.deltaY / goal.z; clampCam(goal); camAnim = null; }
    }, { passive: false });

    const P = new Map(); let drag = null, pinch = null;
    stage.addEventListener("pointerdown", e => {
      if (e.target.closest && e.target.closest(".card")) return;   // the card has its own buttons
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      camAnim = null;
      if (P.size === 1) drag = { t: performance.now(), moved: 0, vx: 0, vy: 0, lt: performance.now(), target: e.target };
      if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; }
    });
    stage.addEventListener("pointermove", e => {
      if (!P.has(e.pointerId)) { showHover(e); return; }
      const prev = P.get(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && P.size === 2) {
        const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d;
        Object.assign(cam, goal); dirty = true; return;
      }
      if (!drag) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 4 && cam.z > 1.001) { stage.classList.add("drag"); hover.hidden = true; }
      cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam(cam); Object.assign(goal, cam);
      const now = performance.now(), dt = Math.max(1, now - drag.lt);
      drag.vx = dx / dt; drag.vy = dy / dt; drag.lt = now;
      dirty = true;
    });
    const up = e => {
      P.delete(e.pointerId);
      if (P.size < 2) pinch = null;
      if (drag && P.size === 0) {
        stage.classList.remove("drag");
        const tg = drag.target;
        const click = drag.moved <= 4 && performance.now() - drag.t < 500;
        if (click && tg.tagName === "IMG" && !tg.classList.contains("off")) open(+tg.dataset.i);
        else if (click && tg.dataset && tg.dataset.sec) followLabel(secs[+tg.dataset.sec]);
        else if (click && tg.dataset && tg.dataset.heat) { stopHeatPlay(); setHeat(+tg.dataset.heat); }
        else if (performance.now() - drag.lt < 80) { goal.x -= drag.vx * 220 / cam.z; goal.y -= drag.vy * 220 / cam.z; }
        drag = null;
      }
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("pointerleave", () => (hover.hidden = true));

    addEventListener("keydown", e => {
      if (e.key === "Escape") { if (!overlay.hidden) return close(); if (follow) return clearFollow(); }
      if (!overlay.hidden) return;
      const k = { "1": "time", "2": "flyby", "3": "map", "4": "regions", "5": "story", "6": "similarity", "7": "words", "8": "scale" }[e.key];
      if (layout === "words" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { stopPlay(); setWord(wordIdx + (e.key === "ArrowRight" ? 1 : -1)); }
      if (k) setLayout(k);
      if (e.key === "+" || e.key === "=") zoomAt(1.6, W / 2, H / 2);
      if (e.key === "-") zoomAt(1 / 1.6, W / 2, H / 2);
      if (e.key === "0") document.getElementById("zfit").click();
    });
    overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
    addEventListener("hashchange", () => {
      const h = location.hash.slice(1);
      if (h !== layout && LAYOUTS.includes(h)) setLayout(h);
    });
    let rt;
    addEventListener("resize", () => {
      clearTimeout(rt);
      rt = setTimeout(() => { W = innerWidth; H = innerHeight; computeAll(); setLayout(layout, true); }, 120);
    });
  }

  function showHover(e) {
    if (layout === "words") sheetHover(e.target.classList && e.target.classList.contains("sheet") ? +e.target.dataset.i : null);
    if (e.target.tagName !== "IMG" || e.target.classList.contains("off")) { hover.hidden = true; return; }
    const r = T[+e.target.dataset.i].r;
    hover.textContent = r.region ? `${r.label} · ${r.region}` : r.label;
    if (layout === "similarity" && selZ()) { const z = selZ()[+e.target.dataset.i], nm = heatK >= 0 ? WD.words[heatK].word : WD.voices[heatV].group;
      hover.textContent += ` · ${kmPx(T[+e.target.dataset.i].r.meta.pixel_scale_m || 0)}/px · ${nm} ${z >= 0 ? "+" : ""}${z.toFixed(1)}σ`; }
    if (layout === "words" && sheet && e.target.classList.contains("sheet")) {
      const x = sheet.imgs.find(s => s.e === e.target);
      const n = T[x.i].r.links.filter(l => l[0].startsWith("nasa:")).length, sc = kmPx(T[x.i].r.meta.pixel_scale_m || 0);
      hover.textContent += x.doc ? ` · ${sc}/px · used in ${n} NASA press image${n > 1 ? "s" : ""}`
        : ` · ${sc}/px · ${x.row} ${(x.d ?? 0) >= 0 ? "+" : ""}${(x.d ?? 0).toFixed(1)}σ · ${x.r < 5 ? "most" : "least"} like` + (n ? ` · NASA used it` : ""); }
    hover.textContent = hover.textContent.toUpperCase().replace(/Σ/g, "σ");   // labels are capitals, σ stays σ
    hover.hidden = false;
    const w = hover.offsetWidth;
    const x = e.clientX + 12 + w > W ? e.clientX - w - 8 : e.clientX + 12;
    hover.style.transform = `translate(${x}px, ${e.clientY + 14}px)`;
  }
  // ---------------------------------------------------------------- overlay
  // IAU descriptor terms, in short (Gazetteer of Planetary Nomenclature, "Descriptor Terms")
  const TERM = {
    "Regio": "a large area set apart by its brightness or colour",
    "Chaos": "an area of broken, jumbled terrain",
    "Crater": "a circular depression",
    "Macula": "a dark spot, may be irregular",
    "Large ringed feature": "a large feature of concentric rings",
    "Mensa": "a flat-topped rise with cliff-like edges",
    "Cavus": "a hollow: an irregular, steep-sided depression",
    "Linea": "a dark or bright elongated marking",
    "Flexus": "a very low curving ridge with a scalloped pattern",
    "Fossa": "a long, narrow depression",
  };
  function filterText(name) {
    if (!name) return null;
    if (name === "CLEAR") return "CLEAR — no colour filter: the camera's full sensitivity, a grey image";
    if (["VIOLET", "GREEN", "RED"].includes(name))
      return `${name} — ${name.toLowerCase()} colour filter; frames through different filters are combined into colour images`;
    const m = /^IR-(\d{4})$/.exec(name);
    if (m) return `${name} — near-infrared filter, around ${+m[1] / 10} nm (the number in the name)`;
    return name;
  }
  const REL = { part_of: "flyby", same_exposure: "same exposure, other file", processes: "used in",
                reprocessed: "reprocessed copy" };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function when(s) {
    const [d, t] = s.replace("T", " ").split(" "); const [y, mo, da] = d.split("-");
    return { date: `${+da} ${MONTHS[+mo - 1]} ${y}`, time: (t || "").slice(0, 5) };
  }
  const deg = (v, pos, neg) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? pos : neg}`;
  const km = v => v >= 100 ? Math.round(v).toLocaleString("en") : v >= 10 ? v.toFixed(0) : v.toFixed(1);

  const byId = new Map();
  function open(i) {
    if (!byId.size) T.forEach((t, j) => byId.set(t.r.id, j));
    const r = T[i].r, m = r.meta, w = when(m.time);
    const disc = m.region_basis === "whole disc";
    const row = (k, v) => (v == null || v === "" ? "" : `<dt>${k}</dt><dd>${v}</dd>`);
    const ext = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)} ↗</a>`;

    // one sentence, only from the data
    let say = `Galileo camera frame from the ${esc(m.flyby)} flyby, ${w.date}.`;
    if (disc) say += " It shows the whole disc of Europa.";
    else if (m.ground_width_km) {
      say += ` The square shows about ${km(m.ground_width_km)} km of ground`;
      if (m.region) say += m.region_basis === "near" ? `, near ${esc(m.region)}` : `, in ${esc(m.region)}`;
      say += ".";
    }

    // place
    let place = "";
    if (m.region) {
      const how = m.region_basis === "near"
        ? `the frame centre lies ${km(m.region_dist_km || 0)} km outside it`
        : "the frame centre lies inside it";
      let v = `${ext(m.region_link, m.region)}<span class="note">${esc(m.region_type.toLowerCase())}: ${TERM[m.region_type] || ""}</span>` +
              `<span class="note">${how}</span>`;
      const also = (m.regions_all || "").split("; ").filter(n => n && n !== m.region);
      if (also.length) v += `<span class="note">${m.region_type === "Regio" ? "regio outlines overlap here; also inside" : "which lies inside"} ${esc(also.join(", "))}</span>`;
      place += row("region", v);
    } else place += row("region", disc ? "— (whole disc)" : "<span class=\"note\">no named feature at or near the frame centre</span>");
    const others = (m.in_view || []).filter(([n]) => n !== m.region);
    if (others.length)
      place += row("also in frame", others.map(([n, t, l, basis]) => `${ext(l, n)} <span class="mute">${esc(t.toLowerCase())}${basis === "approx" ? " · position approximate" : ""}</span>`).join("<br>"));
    if (m.lat != null) place += row("centre", `${deg(m.lat, "N", "S")}, ${m.lon_w.toFixed(2)}° W <span class="mute">(${m.lon_e.toFixed(2)}° E)</span>`);

    // camera
    let cam_ = row("time", `${w.date}, ${w.time} UTC`);
    cam_ += row("filter", esc(filterText(m.filter)));
    if (m.pixel_scale_m != null) cam_ += row("ground scale", `${m.pixel_scale_m >= 1000 ? (m.pixel_scale_m / 1000).toFixed(1) + " km" : Math.round(m.pixel_scale_m) + " m"} per pixel` +
      (!disc && m.ground_width_km ? ` · square ≈ ${km(m.ground_width_km)} km across` : ""));
    if (r.dark) cam_ += row("data", `only ${(m.nonzero_share * 100).toFixed(1)} % of the square holds data (the rest is empty)`);

    // links
    const groups = {};
    r.links.forEach(([id, rel, inAtlas]) => (groups[rel] = groups[rel] || []).push(
      inAtlas ? `<button data-go="${esc(id)}">${esc(id)}</button>` : `<span>${esc(id.replace(/^flyby:/, ""))}</span>`));
    let links = "";
    for (const k of Object.keys(REL)) if (groups[k]) links += row(REL[k], groups[k].join(", "));
    for (const k of Object.keys(groups)) if (!REL[k]) links += row(esc(k), groups[k].join(", "));

    let src = "";
    if (m.source) src = row("file", `${ext(m.source, "NASA PDS")}<span class="note url">${esc(m.source)}</span>`);
    src += row("names", ext("https://planetarynames.wr.usgs.gov/Page/EUROPA/target", "IAU / USGS Gazetteer"));

    ov.innerHTML =
      `<div class="pic"><img src="img/ssi/512/${r.k}.jpg" alt="${esc(r.label)}" style="background:#000 url(img/ssi/160/${r.k}.jpg) center/cover"></div>` +
      `<div class="txt"><h2>${esc(m.image_id)}</h2><p class="lede">${say}</p>` +
      `<h3>Place</h3><dl>${place}</dl>` +
      `<h3>Camera</h3><dl>${cam_}</dl>` +
      (WD ? `<h3>Machine reading</h3><dl>${row("reads most as", WD.top[i].map(([k, z]) =>
        `${esc(WD.words[k].word)} <span class="mute">+${z.toFixed(1)}σ</span>`).join("<br>"))}` +
        `${row("", `<span class="note">compared with the other frames, among ${WD.words.length} words (CLIP ViT-B/32). A ranking, not a recognition.</span>`)}</dl>` : "") +
      (links ? `<h3>Linked to</h3><dl>${links}</dl>` : "") +
      `<h3>Source</h3><dl>${src}</dl>` +
      `<h3>Follow through the arrangements</h3><p class="follow">` +
        `<button data-f="frame">this frame</button><button data-f="flyby">${esc(m.flyby)} flyby</button>` +
        (m.region ? `<button data-f="name">${esc(m.region)}</button>` : "") + `</p></div>` +
      `<button class="x" aria-label="Close">×</button>`;
    ov.querySelectorAll("[data-go]").forEach(b => (b.onclick = () => open(byId.get(b.dataset.go))));
    ov.querySelector(".x").onclick = close;
    ov.querySelectorAll("[data-f]").forEach(b => (b.onclick = () => {
      const f = b.dataset.f;
      if (f === "frame") followFrame(T[i]); else if (f === "flyby") followFlyby(m.flyby); else followName(m.region);
      close();
    }));
    overlay.hidden = false; hover.hidden = true;
    ov.parentElement.scrollTop = 0;
  }
  function close() { overlay.hidden = true; }
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
})();

