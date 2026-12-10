// Presentation order. ↓ / PageDown = next section, ↑ / PageUp = previous. ← → stay with each page.
(() => {
  const SECTIONS = [
    "film.html",              // 1  film
    "records.html#time",      // 2  the archive, in the order taken
    "records.html#flyby",     // 3  by flyby; ↓ once: only the 50 frames NASA published stay lit
    "records.html#scale",     // 4  enlargement: the machine changes its mind as the frame grows (CLIP boxes, 20 frames)
    "records.html#groups",    // 5  the three groups; ↓ a general model reads all 547 (green = living)
    "records.html#read",      // 6  sorted by reading (↓ three close readings, ↓ NASA blue + someone / here / somewhere: the ending)
  ];
  const file = () => location.pathname.split("/").pop() || "index.html";
  const here = () => {
    const f = file(), h = location.hash;
    let i = SECTIONS.indexOf(f + h);
    if (i < 0 && f === "records.html" && !h) i = SECTIONS.indexOf("records.html#time");
    if (i < 0) i = SECTIONS.indexOf(f);
    if (i < 0 && f === "brief.html") return -1;        // the brief: ↓ starts the tour with the film
    if (i < 0) { try { i = +sessionStorage.getItem("tour") } catch (e) { i = 0 } }
    return isNaN(i) ? 0 : i;
  };
  let cur = here();
  const mark = () => { try { sessionStorage.setItem("tour", cur) } catch (e) {} if (tag) tag.textContent = String(cur + 1).padStart(2, "0") + " / " + SECTIONS.length; };
  function go(i) {
    if (i < 0 || i >= SECTIONS.length) return;
    cur = i; mark();
    const [f, h] = SECTIONS[i].split("#");
    if (f === file() && h) location.hash = h;            // same page: the layout animates
    else location.href = SECTIONS[i];
  }
  window.tourNext = () => go(here() + 1);
  addEventListener("keydown", e => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const d = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (window.tourStep && window.tourStep(d)) return;   // a page with its own steps uses them first
    go(here() + d);
  }, true);
  addEventListener("hashchange", () => { cur = here(); mark(); });
  let tag = null;
  addEventListener("DOMContentLoaded", () => {
    tag = document.createElement("span");
    tag.style.cssText = "position:fixed;right:14px;bottom:10px;z-index:9999;font:10px/1 'SF Mono',Menlo,monospace;letter-spacing:.08em;color:#9a9a93;pointer-events:none";
    document.body.appendChild(tag); mark();
  });
})();
