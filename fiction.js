(() => {
  const stage = document.querySelector("#fiction-stage");
  const sheet = document.querySelector("#fiction-sheet");
  const status = document.querySelector("#fiction-status");
  const hover = document.querySelector("#hover");
  const panel = document.querySelector("#panel");
  const fold = document.querySelector("#fold");
  const count = document.querySelector("#fiction-count");
  const orders = [...document.querySelectorAll("[data-order]")];
  const detail = document.querySelector("#fiction-detail");
  const art = document.querySelector("#fiction-art");
  const scene = document.querySelector("#fiction-evidence");
  const replay = document.querySelector("#fiction-replay");
  let sceneFrame;
  const excerpts = document.querySelector("#fiction-excerpts");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let animationFrame = null;
  let order;

  function setFolded(folded) {
    panel.classList.toggle("folded", folded);
    fold.textContent = folded ? "+" : "−";
    fold.setAttribute("aria-expanded", String(!folded));
    fold.setAttribute("aria-label", folded ? "Expand panel" : "Collapse panel");
  }

  setFolded(true);   // presentation: panel starts folded
  fold.addEventListener("click", () => setFolded(!panel.classList.contains("folded")));

  function closeHover() {
    hover.hidden = true;
  }

  function showHover(tile, label, pointer) {
    hover.textContent = label.toUpperCase();
    hover.hidden = false;
    const bounds = tile.getBoundingClientRect();
    const x = pointer?.clientX ?? bounds.left;
    const y = pointer?.clientY ?? bounds.bottom;
    hover.style.left = Math.max(8, Math.min(x + 8, innerWidth - hover.offsetWidth - 8)) + "px";
    hover.style.top = Math.max(8, Math.min(y + 8, innerHeight - hover.offsetHeight - 8)) + "px";
  }

  const paper = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
  const screenSize = 384;
  const dotPitch = 12;
  const screenAngle = Math.PI / 10;

  function drawHalftone(image) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = screenSize;
    canvas.setAttribute("aria-hidden", "true");
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) return null;

    // Sample the same centered square crop that the image tile shows.
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const cropX = (image.naturalWidth - side) / 2;
    const cropY = (image.naturalHeight - side) / 2;
    context.drawImage(image, cropX, cropY, side, side, 0, 0, screenSize, screenSize);
    let data; try { ({ data } = context.getImageData(0, 0, screenSize, screenSize)); } catch (e) { return null; }   // file:// blocks pixel reads

    // A light paper pass keeps the original composition visible between the dots.
    context.fillStyle = paper;
    context.globalAlpha = 0.34;
    context.fillRect(0, 0, screenSize, screenSize);
    context.globalAlpha = 0.92;

    const center = screenSize / 2;
    const extent = Math.ceil(screenSize / Math.SQRT2 / dotPitch) * dotPitch;
    const cosine = Math.cos(screenAngle);
    const sine = Math.sin(screenAngle);
    context.beginPath();
    for (let row = -extent; row <= extent; row += dotPitch) {
      for (let column = -extent; column <= extent; column += dotPitch) {
        const x = center + column * cosine - row * sine;
        const y = center + column * sine + row * cosine;
        if (x < -dotPitch || y < -dotPitch || x > screenSize + dotPitch || y > screenSize + dotPitch) continue;

        const sampleX = Math.max(0, Math.min(screenSize - 1, Math.floor(x)));
        const sampleY = Math.max(0, Math.min(screenSize - 1, Math.floor(y)));
        const pixel = (sampleY * screenSize + sampleX) * 4;
        const red = data[pixel];
        const green = data[pixel + 1];
        const blue = data[pixel + 2];
        const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
        const radius = dotPitch * Math.sqrt(0.12 + 0.83 * (1 - luminance)) / Math.sqrt(Math.PI);

        context.moveTo(x + radius, y);
        context.arc(x, y, radius, 0, 2 * Math.PI);
      }
    }
    // Keep the colors and fine details of the source inside each ink dot.
    context.clip();
    context.drawImage(image, cropX, cropY, side, side, 0, 0, screenSize, screenSize);
    return canvas;
  }

  function imageFor(item, revision = "color") {
    const image = document.createElement("img");
    image.alt = "";
    image.src = item.artwork.path + "?v=" + revision;
    image.decoding = "async";
    return image;
  }

  function showScene(evidence) {
    scene.replaceChildren();
    if (evidence?.image) {
      const image = document.createElement("img");
      image.alt = evidence.description;
      image.src = evidence.image;
      image.addEventListener("error", () => {
        if (scene.firstElementChild === image) showScene({ ...evidence, image: null });
      }, { once: true });
      scene.append(image);
    } else if (evidence?.excerpt) {
      const quote = document.createElement("blockquote");
      quote.textContent = `“${evidence.excerpt}”`;
      if (evidence.language) quote.lang = evidence.language;
      scene.append(quote);
    } else {
      const lead = document.createElement("div");
      lead.className = "scene-lead";
      const label = document.createElement("span");
      label.className = "lbl";
      label.textContent = evidence?.kind || "Catalogue lead";
      const description = document.createElement("p");
      description.textContent = evidence?.description || "This work is awaiting a source check.";
      lead.append(label, description);
      scene.append(lead);
    }
  }

  function animateScene() {
    cancelAnimationFrame(sceneFrame);
    function display(progress) {
      art.style.left = `${26 * (1 - progress)}%`;
      art.style.width = `${25 + 23 * (1 - progress)}%`;
      scene.style.opacity = String(progress);
      scene.style.transform = `translateX(${18 * (1 - progress)}px)`;
    }
    if (reduceMotion.matches) {
      display(1);
      return;
    }
    display(0);
    const start = performance.now();
    function step(now) {
      const t = Math.max(0, Math.min(1, (now - start - 520) / 820));
      display(t * t * (3 - 2 * t));
      if (t < 1) sceneFrame = requestAnimationFrame(step);
    }
    sceneFrame = requestAnimationFrame(step);
  }

  function openDetails(item) {
    closeHover();
    detail.querySelector("#fiction-title").textContent = item.title;
    const description = detail.querySelector("#fiction-description");
    description.textContent = item.description;
    description.hidden = !item.description;
    const metadata = [item.medium];
    if (item.year) metadata.push(item.yearBasis ? `${item.year} · ${item.yearBasis}` : item.year);
    detail.querySelector("#fiction-meta").textContent = metadata.join(" · ");
    detail.querySelector("#fiction-review").textContent = item.review;
    const source = detail.querySelector("#fiction-source");
    source.href = item.source;

    excerpts.replaceChildren(...item.passages.map(passage => {
      const paragraph = document.createElement("p");
      paragraph.textContent = passage;
      return paragraph;
    }));

    art.replaceChildren();
    art.hidden = !item.artwork;
    detail.querySelector("#ov").classList.toggle("no-artwork", art.hidden);
    if (item.artwork) {
      const image = imageFor(item);
      image.alt = `Artwork for ${item.title}`;
      const caption = document.createElement("figcaption");
      caption.textContent = item.artwork.credit || "Cover or poster · local reference";
      if (item.artwork.source) {
        const link = document.createElement("a");
        link.href = item.artwork.source;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "Image source";
        caption.append(" · ", link);
      }
      art.append(image, caption);
    }
    const evidence = item.scene;
    showScene(evidence);
    detail.querySelector(".fiction-catalogue").open = false;
    detail.querySelector("#fiction-scene-location").textContent = evidence
      ? [evidence.kind, evidence.location, evidence.credit].filter(Boolean).join(" · ") : "";
    detail.querySelector("#fiction-scene-note").textContent = evidence?.image || evidence?.excerpt
      ? evidence.description : evidence?.note || "";
    const sceneLink = detail.querySelector("#fiction-scene-source");
    sceneLink.href = evidence?.source || item.source;
    sceneLink.textContent = evidence?.sourceLabel || "Source ↗";
    detail.showModal();
    detail.scrollTop = 0;
    animateScene();
  }

  replay.addEventListener("click", animateScene);
  detail.addEventListener("close", () => cancelAnimationFrame(sceneFrame));
  detail.querySelector("#fiction-close").addEventListener("click", () => detail.close());
  detail.addEventListener("click", event => {
    if (event.target !== detail) return;
    const bounds = detail.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX >= bounds.right ||
        event.clientY < bounds.top || event.clientY >= bounds.bottom) detail.close();
  });
  stage.addEventListener("scroll", closeHover, { passive: true });

  function createTile(item) {
    const tile = document.createElement("button");
    const label = item.year ? `${item.title} · ${item.year}` : item.title;
    tile.type = "button";
    tile.className = "fiction-tile";
    tile.dataset.work = item.id;
    tile.setAttribute("aria-label", label);
    tile.setAttribute("aria-haspopup", "dialog");

    tile.addEventListener("pointermove", event => {
      if (event.pointerType !== "touch" && animationFrame === null) showHover(tile, label, event);
    });
    tile.addEventListener("pointerleave", closeHover);
    tile.addEventListener("focus", () => {
      if (tile.matches(":focus-visible")) showHover(tile, label);
    });
    tile.addEventListener("blur", closeHover);
    tile.addEventListener("click", () => openDetails(item));
    return { item, tile };
  }

  async function loadTileArtwork({ item, tile }) {
    for (const revision of ["color", "color-retry"]) {
      const image = imageFor(item, revision);
      try {
        await image.decode();
      } catch {
        continue;
      }
      const screen = drawHalftone(image);
      tile.append(screen || image);
      return;
    }
    tile.classList.add("empty");
  }

  async function loadArtwork(works) {
    // Limit simultaneous requests so the local server can serve a cold load.
    const queue = works.filter(({ item }) => item.artwork).values();
    async function worker() {
      for (const work of queue) await loadTileArtwork(work);
    }
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  // Measure each button before and after reordering. One animation clock carries
  // the same button from its old position to its new position.
  function arrange(works, media, nextOrder) {
    if (nextOrder === order) return;
    const animate = order !== undefined && !reduceMotion.matches;
    const previous = animate ? new Map(works.map(({ tile }) => [tile, tile.getBoundingClientRect()])) : null;
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
    sheet.classList.remove("moving");
    closeHover();

    const content = document.createDocumentFragment();
    if (nextOrder === "year") {
      content.append(...works.map(({ tile }) => tile));
    } else {
      for (const medium of media) {
        const group = works.filter(({ item }) => item.medium === medium);
        if (!group.length) continue;
        const heading = document.createElement("h2");
        heading.className = "lbl";
        heading.textContent = medium;
        content.append(heading, ...group.map(({ tile }) => tile));
      }
    }

    order = nextOrder;
    for (const { tile } of works) tile.style.transform = "";
    sheet.replaceChildren(content);
    stage.scrollTop = 0;
    for (const control of orders) {
      const active = control.dataset.order === order;
      control.classList.toggle("on", active);
      control.setAttribute("aria-pressed", String(active));
    }
    if (!animate) return;

    const moves = [...sheet.querySelectorAll(".fiction-tile")].map((tile, index) => {
      const before = previous.get(tile);
      const after = tile.getBoundingClientRect();
      return { tile, x: before.left - after.left, y: before.top - after.top, delay: index * 7 };
    });

    function applyMove(move, progress) {
      const remaining = 1 - progress;
      move.tile.style.transform = remaining
        ? `translate(${move.x * remaining}px, ${move.y * remaining}px)`
        : "";
    }

    sheet.classList.add("moving");
    for (const move of moves) applyMove(move, 0);
    const start = performance.now();
    function step(now) {
      let moving = false;
      for (const move of moves) {
        const progress = Math.max(0, Math.min((now - start - move.delay) / 610, 1));
        applyMove(move, progress * progress * (3 - 2 * progress));
        if (progress < 1) moving = true;
      }
      animationFrame = moving ? requestAnimationFrame(step) : null;
      if (!moving) sheet.classList.remove("moving");
    }
    animationFrame = requestAnimationFrame(step);
  }

  async function load() {
    try {
      const response = await fetch("data/fiction.json");
      if (!response.ok) throw new Error(`Fiction data returned ${response.status}`);
      const { items, media } = await response.json();
      const sceneResponse = await fetch("data/fiction-scenes.json");
      if (!sceneResponse.ok) throw new Error(`Fiction scenes returned ${sceneResponse.status}`);
      const scenes = await sceneResponse.json();
      for (const item of items) item.scene = scenes[item.id];
      const works = items.map(createTile);
      arrange(works, media, "year");
      for (const control of orders) {
        control.addEventListener("click", () => arrange(works, media, control.dataset.order));
      }
      count.textContent = `${works.length} works`;
      status.hidden = works.length > 0;
      status.textContent = works.length ? "" : "No works in the current selection.";
      await loadArtwork(works);
    } catch (error) {
      status.textContent = "The works could not be loaded.";
      console.error(error);
    }
  }

  load();
})();
