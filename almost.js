// Atlas v0 — Cascade (file almost.html): the atlas storyline. One row of halftone sheets, 1610 → 2023 (+ prologue and coda), laid on
// four levels — record, reading, retelling, wish — so the row falls like a cascade and climbs back whenever someone
// looks again. Moving to a sheet, the dots of the previous one flow into it (a metaphor for what each retelling carries
// forward; not data). Data: data/almost.json + data/almost_dots.json (scripts/build_atlas_almost.py). Texts are drafts
// in data/sources/almost_seen.csv. One clock: camera, dots and fades all run in loop().
(() => {
  "use strict";
  const track = document.getElementById("track"), count = document.getElementById("count"), cvs = document.getElementById("flow");
  const ctx = cvs.getContext("2d");
  const overlay = document.getElementById("overlay"), ov = document.getElementById("ov"), panel = document.getElementById("panel");
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
  const LEVEL = { record: 0, reading: 1, retelling: 2, wish: 3 };
  let D, DOTS = {}, S = [], cur = 0, overview = false, W = innerWidth, H = innerHeight;
  let Hs = 400, Ws = 320, G = 60, DY = 100, total = 0, maxY = 0;
  const cam = { x: 0, y: 0, z: 1 }; let camAnim = null, flow = null;

  Promise.all([fetch("data/almost.json", { cache: "no-cache" }).then(r => r.json()),
               fetch("data/almost_dots.json", { cache: "no-cache" }).then(r => r.json())]).then(([d, dots]) => { DOTS = dots; init(d); });

  function init(d) {
    D = d;
    if (W < 600) { panel.classList.add("folded"); document.getElementById("fold").textContent = "+"; }
    let act = null, n = -1;
    D.steps.forEach((s, i) => {
      const e = document.createElement("div"); e.className = "st " + s.kind; e.dataset.i = i;
      const framing = /^(Prologue|Coda|Between)/.test(s.act || "");
      const head = s.act && s.act !== act ? `<span class="act lbl">${framing ? "" : ROMAN[++n] + " · "}${esc(s.act)}</span>` : "";
      act = s.act || act;
      const m = s.machine, t0 = m && m.top && m.top[0];
      // every picture gets the phrase the model finds most above the usual; the weaker that is, the paler the green
      const g = t0 ? Math.round(Math.max(12, Math.min(100, (t0.z + 1) / 3 * 100))) : 0;
      const tag = t0 ? `<span class="mt" style="background:color-mix(in srgb, var(--accent) ${g}%, var(--ground))">computer sees: ${esc(t0.phrase)}</span>` : "";
      const fr = s.kind === "gap"
        ? `<div class="gapline"><i class="pt"></i>${[1650, 1700, 1750, 1800, 1850, 1900].map(y => `<span class="gy">${y}</span>`).join("")}</div>`
        : `<div class="fr"><img src="${s.src}" alt="${esc((s.text || "").slice(0, 120))}" draggable="false">${tag}</div>`;
      const cap = s.kind === "gap" ? `<p class="why">${esc(s.story)}</p>`
        : `<p class="story">${esc(s.story)}</p><p class="why">${esc(s.why)}</p>
           <div class="ev">${s.old ? `<span class="old">${esc(s.old)}</span>` : ""}<span class="lbl">${esc(s.new)}</span></div>
           <div class="line">${esc(s.line)}</div>`;
      e.innerHTML = `${head}<span class="yr"><span class="lbl">${esc(s.year)}</span>${s.stage ? `<span class="sg">${s.stage}</span>` : ""}</span>${fr}<div class="cap">${cap}</div>`;
      e.onclick = () => (i === cur && !overview ? (s.kind === "gap" ? go(i + 1) : open(i)) : go(i));
      track.appendChild(e); S.push(e);
    });
    D.meta.stages.forEach((g, k) => { const l = document.createElement("span"); l.className = "lvl"; l.textContent = g; l.dataset.k = k; track.appendChild(l); });
    layout();
    const h = parseInt((location.hash || "").slice(1)); go(isNaN(h) ? 0 : Math.max(0, Math.min(S.length - 1, h)), true);
    bind(); requestAnimationFrame(loop);
  }

  function layout() {
    W = innerWidth; H = innerHeight;
    Hs = Math.round(Math.min(H * .42, 460)); Ws = Math.round(Hs * .8); DY = Math.round(Hs * .3);
    G = Math.round(Math.max(40, Ws * .22));
    const CAP = Math.round(Math.min(380, Math.max(260, W * .28)));
    let x = 0;
    D.steps.forEach((s, i) => {
      const w = s.kind === "gap" ? Math.round(Ws * 2.2) : Math.max(Ws, CAP);
      const y = s.kind === "gap" ? 0 : (LEVEL[s.stage] || 0) * DY;
      const e = S[i]; e.style.left = x + "px"; e.style.top = y + "px"; e.style.width = w + "px";
      const fr = e.querySelector(".fr, .gapline"); fr.style.height = Hs + "px"; fr.style.width = (s.kind === "gap" ? w : Ws) + "px";
      const cap = e.querySelector(".cap"); cap.style.top = Hs + 16 + "px"; cap.style.width = w + "px";
      s._x = x; s._y = y; s._w = s.kind === "gap" ? w : Ws; x += w + G;
    });
    total = x - G; maxY = 3 * DY + Hs;
    track.querySelectorAll(".lvl").forEach(l => { l.style.left = "-120px"; l.style.top = (+l.dataset.k * DY + 4) + "px"; });
  }

  function target() {
    if (overview) {
      const z = Math.min(1, (W - 220) / (total + 150), (H - 140) / (maxY + 80));
      return { x: (W - total * z) / 2 + 50, y: (H - maxY * z) / 2 + 10, z };
    }
    const s = D.steps[cur];
    return { x: W / 2 - (s._x + s._w / 2), y: Math.max(84, (H - Hs - 220) / 2 + 40) - s._y, z: 1 };
  }

  function sourceOf(i, from) {   // whose dots flow into sheet i: its 'carry' sheet, else the sheet we come from (or the nearest with dots)
    const s = D.steps[i];
    if (s.carry != null && DOTS[s.carry]) return s.carry;
    const dir = from > i ? 1 : -1;
    for (let k = from; k >= 0 && k < D.steps.length; k += dir) if (DOTS[k] && k !== i) return k;
    return null;
  }

  function go(i, instant) {
    i = Math.max(0, Math.min(D.steps.length - 1, i));
    const from = cur, wasOverview = overview; cur = i; overview = false;
    if (!instant && !wasOverview && i !== from && DOTS[i]) {
      const src = sourceOf(i, from);
      if (src != null) startFlow(src, i);
    }
    move(instant);
  }
  function move(instant) {
    track.classList.toggle("overview", overview);
    S.forEach((e, k) => e.classList.toggle("on", k === cur));
    const s = D.steps[cur];
    count.textContent = overview ? `${D.steps.length} sheets` : `${cur + 1} / ${D.steps.length} · ${s.year}`;
    history.replaceState(null, "", overview ? "#all" : "#" + cur);
    const t = target();
    if (instant) { Object.assign(cam, t); apply(); return; }
    camAnim = { t0: performance.now(), from: { ...cam }, to: t, dur: overview ? 1600 : 1400 };
  }

  // ---- dot flow: the dots of one sheet travel into the next, in world coordinates, drawn through the camera
  function startFlow(a, b) {
    if (flow) S[flow.b].classList.remove("pending");
    const A = DOTS[a], B = DOTS[b], sa = D.steps[a], sb = D.steps[b], k = Ws / D.meta.sheet[0];
    const na = A.length / 3, nb = B.length / 3, P = new Float32Array(nb * 6);
    for (let j = 0; j < nb; j++) {
      const q = Math.min(na - 1, Math.floor(j * na / nb)) * 3;
      P[j * 6] = sa._x + A[q] * k; P[j * 6 + 1] = sa._y + A[q + 1] * k; P[j * 6 + 2] = A[q + 2] * k;
      P[j * 6 + 3] = sb._x + B[j * 3] * k; P[j * 6 + 4] = sb._y + B[j * 3 + 1] * k; P[j * 6 + 5] = B[j * 3 + 2] * k;
    }
    S[b].classList.add("pending");
    flow = { t0: performance.now(), P, n: nb, b, dur: 1700, stag: 700 };
  }
  function drawFlow(now) {
    const f = flow, dpr = devicePixelRatio || 1;
    if (cvs.width !== Math.round(W * dpr) || cvs.height !== Math.round(H * dpr)) {
      cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr); cvs.style.width = W + "px"; cvs.style.height = H + "px";
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!f) return;
    let done = true; ctx.fillStyle = "#111";
    for (let j = 0; j < f.n; j++) {
      let p = (now - f.t0 - (j / f.n) * f.stag) / f.dur; if (p < 1) done = false;
      p = ease(Math.max(0, Math.min(1, p)));
      const o = j * 6, x = f.P[o] + (f.P[o + 3] - f.P[o]) * p, y = f.P[o + 1] + (f.P[o + 4] - f.P[o + 1]) * p;
      const r = (f.P[o + 2] + (f.P[o + 5] - f.P[o + 2]) * p) * cam.z;
      const sx = x * cam.z + cam.x, sy = y * cam.z + cam.y;
      if (r < .3 || sx < -5 || sx > W + 5 || sy < -5 || sy > H + 5) continue;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.2832); ctx.fill();
    }
    if (done) { S[f.b].classList.remove("pending"); flow = null; ctx.clearRect(0, 0, W, H); }
  }

  function apply() { track.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`; }
  function loop(now) {
    if (camAnim) {
      const p = Math.min(1, (now - camAnim.t0) / camAnim.dur), e = ease(p), A = camAnim.from, B = camAnim.to;
      cam.x = A.x + (B.x - A.x) * e; cam.y = A.y + (B.y - A.y) * e; cam.z = Math.exp(Math.log(A.z) + (Math.log(B.z) - Math.log(A.z)) * e);
      apply(); if (p >= 1) camAnim = null;
    }
    drawFlow(now);
    requestAnimationFrame(loop);
  }

  function bind() {
    document.getElementById("prev").onclick = () => go(cur - 1);
    document.getElementById("next").onclick = () => go(cur + 1);
    document.getElementById("all").onclick = () => { overview = !overview; move(); };
    document.getElementById("fold").onclick = () => { const f = panel.classList.toggle("folded"); document.getElementById("fold").textContent = f ? "+" : "–"; };
    addEventListener("keydown", e => {
      if (!overlay.hidden) { if (e.key === "Escape") overlay.hidden = true; return; }
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); go(cur + 1); }
      if (e.key === "ArrowLeft") go(cur - 1);
      if (e.key === "a" || e.key === "0") { overview = !overview; move(); }
      if (e.key === "Enter") open(cur);
    });
    let acc = 0, lock = 0;
    addEventListener("wheel", e => {
      if (!overlay.hidden) return;
      e.preventDefault(); const now = performance.now(); if (now < lock) return;
      acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(acc) > 60) { go(cur + Math.sign(acc)); acc = 0; lock = now + 1100; }
    }, { passive: false });
    overlay.addEventListener("click", e => { if (e.target === overlay || e.target.closest(".x")) overlay.hidden = true; });
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (flow) S[flow.b].classList.remove("pending"); flow = null; layout(); move(true); }, 150); });
  }

  function open(i) {
    const s = D.steps[i], m = s.machine;
    const left = `<div class="pic"><img src="${s.orig || s.src}" alt="">${s.orig ? `<span class="note">the picture as found (the page prints it as dots)</span>` : ""}</div>`;
    ov.innerHTML = `${left}<div><button class="x" aria-label="Close">×</button>
      <span class="lbl">${esc(s.year)}</span> <span class="mute">${esc(s.stage)}</span>
      <h2 style="margin-top:8px">${s.old ? `<span class="mute" style="text-decoration:line-through">${esc(s.old)}</span> → ` : ""}${esc(s.new)}</h2>
      <p class="lede">${esc(s.story)}</p><p class="lede"><b>${esc(s.why)}</b></p>
      <h3>the source says</h3><p class="lede">${esc(s.text)}</p>
      ${s.edges.length ? `<h3>documented relation</h3>` + s.edges.map(e => `<div class="edge"><span class="note">${esc(e.src)} → ${esc(e.dst)} · ${esc(e.stance)}${e.confirmed ? "" : " · not yet confirmed"}</span>${esc(e.change)}</div>`).join("") : ""}
      ${m && m.top ? `<h3>what the computer sees</h3><table>${m.top.map(t => `<tr><td>${esc(t.phrase)}</td><td>${t.voice}</td><td>${t.z >= 0 ? "+" : ""}${t.z.toFixed(2)} σ</td><td>first in ${t.stable} of 5 wordings</td></tr>`).join("")}</table>
        <span class="note">CLIP ViT-B/32 compares the picture with the 20 short phrases of the Records model pages (taken from the
        archive's four voices). σ = how much more than usual, against ${D.meta.pool} images. The page shows the first phrase.</span>` : ""}
      <h3>source</h3><span class="note">${esc(s.credit)}</span>
      ${s.source ? `<a class="url" href="${esc(s.source)}" target="_blank" rel="noopener">${esc(s.source)}</a>` : ""}</div>`;
    overlay.hidden = false;
  }
  function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
})();
