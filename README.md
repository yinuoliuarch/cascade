# Atlas v0 — working archive of the *Cascade* dataset

Status 2026-11-11: **Records** (Galileo SSI), **Fiction** (local culture archive) and **Voices** (text model, H2).

## Brief
`index.html` (the home page): Yinuo's project brief (her text, verbatim), centred; first link in every panel. The
Records page is `records.html` (it was index.html until 2026-11-11).

## Open
```
python3 -m http.server 8771 --bind 127.0.0.1 --directory output/atlas_v0
```
then http://localhost:8771 (the page fetches `data/records.json`, so it needs a server, not file://).
Local viewing only. Do not publish once fiction covers are added (non-free).

## Rebuild
```
PY=_archive/2026-11-03/experiments/embedding_test/.venv/bin/python
$PY scripts/build_ssi_squares.py     # square tiles + manifest + region names  (data/processed/ssi_europa/square/)
$PY scripts/build_atlas.py           # records.json, copies tiles into img/
```

## Records — one fixed page
The panel floats over the page: folding or unfolding it never changes any layout (2026-11-10).

All tiles sit on one page: the whole window minus a ~5 % margin, no frame, no caption; the panel floats over it.
Square cells with equal 1 px gaps across and down. To fill the page: time picks its column count; similarity picks
the best of 13 precomputed grid shapes (14×40 … 43×13); flyby and regions flow into 1–3 columns of groups; the map
keeps its 2:1 shape. Every classification arranges the
same tiles on that page; switching animates them, in the reading order of the destination, so groups assemble
one after another. Zoom in is allowed; the view never leaves the page, and zooming out returns to the whole page.
Arrangements: time · flyby (one labelled row block per flyby) · similarity · map · regions (one block per type,
names separated by a gap; names appear on the tiles when zoomed in) · mosaic (#mosaic only).

### Panel: three kinds of reading
- **record** — how the records were made: time, flyby.
- **place** — how a record becomes a named place: map, regions.
- **model** — how a model reads the images: similarity.
Switching between a record/place order and the model order is switching between documentary and model relations.

### Follow
Pick one group and it stays lit (the rest fades) through every arrangement, so you can watch it hold together or
scatter. Ways in: click a flyby label (flyby view), a type or feature name (regions view, names show when zoomed),
or in a frame's details: "this frame", "<flyby> flyby", "<feature>" (= frames centred on it or with it in frame).
The panel shows "follow · name · count"; × or Esc clears it. Small groups (≤ 12) get a thin outline.
`type` (one line, opens on click) still filters by feature type.

### Story (place → story)
Europa's story in six chapters, from `data/sources/europa_story.csv` (edit it and rerun `build_atlas.py`):
`chapter, title, text, places, route`. Chapter texts are authored for the atlas; place notes quote the IAU
Gazetteer. A column on the right (bottom on phones) scrolls through the chapters; the map beside it lights the
frames that show the chapter's places (same follow mechanism), names them, and draws a dashed line only for a
journey listed in `route`. Only places with at least one frame are shown (the CSV keeps all 55); a route keeps only
its stops with frames (now: III Tyre → Thera → Thrace; IV Delphi → Phocis). Click a place to light only its frames;
click a chapter title to jump to it. The top of the column is always chapter I.

### Similarity + words: the machine's vocabulary (model → similarity)
- ALL: the similarity grid (images by visual likeness) with every word's black label on the peak of its region;
  a word whose frames are scattered (RMS spread > 2.2 × a compact patch) is faint. Click a label to choose it.
- One word: the frames slide into rank order, left = least like the word, right = most like it; the 10 most
  alike are shown larger at the right end (ranks 1–5 in the right column). Colour strength = proximity: a layer
  of the accent colour (`--accent`, acid green #b8ff2e) in 'color' blend over each frame, its opacity from the
  frame's z-score for the word (none at or below average, full from about +2.5σ).
- Strip below: the word (label) and group, its description (the `note` column of clip_vocab.csv — drafts, to be
  rewritten), a key from grey to green, stability (ρ) and how many frames are above +1σ, and ALL ← → PLAY.
Accent colour (2026-11-10): acid green #b8ff2e, the one colour the machine adds, belonging to nothing in the images
(rust was tried first). Change it in one place: `--accent` in atlas.css, or try one with `records.html?accent=RRGGBB`.
After editing CSS/JS, bump `?v=` in the page's .html so browsers do not keep an old copy.

Vocabulary (data/sources/clip_vocab.csv, 2026-11-10): drawn from the archive itself, 4 sources × 5 phrases, each
"adjective + noun" naming something one could picture, picked among each source's most distinctive two-word
phrases (log-odds against the other sources): history (fixed star, luminous points, faint stars, great globe,
straight line) · science (ice shell, ice grains, liquid water, hydrated salts, subsurface ocean) · press (global
ocean, ice crust, rugged terrain, varied landscape, habitable world) · imagination (reddish star, another world,
native creatures, alien monolith, research station). The `note` column is each word's description on the page.

Surface correction: near-black pixels (space, unlit side, data gaps) drove most words (corr. −0.5…−0.7 for terrain
and life words, +0.5 for record words). Scores are therefore measured against the 400 surface frames (square tile
under 10 % near-black, not whole disc) and only these are ranked; the 147 frames with sky or gaps sit in their
own block at the far left ("with sky or gaps · not ranked"), coloured on the same scale.

### Labels
One label language: names are black labels (white monospace capitals): hover, map places, flyby/region
heads, story places, word labels, copy tags. Notes and axes stay small grey text.

### Words: contact sheet (model → words)
One row per word (grouped by source: history, science, press, imagination), its black label at left, then the
word's OWN 10 surface frames: those it reads more strongly than the other words do (z for the word minus the
mean z of all 20 words), dealt out in rounds (snake order) so that no frame stands in two rows; 200 different
frames. Most distinctive next to the label; hover gives "+Xσ over the other words".
Patterns (2026-11-10, 10 frames per word — small numbers):
- One clear axis is distance/detail: 'reddish star' takes far, smooth views (median 1.5 km/px, 5 of 10 from G1,
  Galileo's first Europa images); 'fixed star' and 'faint stars' ~0.5 km/px; science material words take the
  closest, most detailed frames ('ice shell' 36 m/px, 'hydrated salts' 47, 'ice grains' 63; 'ice crust' 64).
- Most other words sit around 200–250 m/px and are hard to tell apart by eye.
- Worth checking: 'subsurface ocean' takes darker frames incl. Conamara Chaos and Callanish (features cited as
  ocean evidence); 'rugged terrain', 'habitable world' and 'another world' lean to E6 / Dyfed Regio (the Conamara
  area); 'alien monolith' to E12 close-ups and Castalia Macula.

### Documentary vs model (on the words sheet)
Frames used in NASA press images (documentary relation "processes", 50 frames, 34 of them surface frames) carry a
rust "NASA" tag wherever they stand; each row ends with "n/10 published"; a last row, NASA PRESS, shows the 10
published surface frames used in the most press images. Result (2026-11-10): no word predicts NASA's choice — AUC
0.31–0.51 over the 400 surface frames (0.5 = chance; press words: rugged terrain 0.51, habitable world 0.48);
19 of the 200 own-frames were published, about what chance gives (8.5 %). The machine's readings and the
mission's public selection do not coincide.

### Scale (model → scale)
`data/zoom.json`, built by `scripts/build_clip_zoom.py` (frames in `data/sources/zoom_frames.csv`, editable).
One frame at a time, zoomed into its centre in 7 steps (each halves the area, down to 1/8 of the square), every
step re-read against the 20 words on the atlas scale. The image zooms continuously; the word column fills each
word with the accent in proportion to its strength (the strongest in black); a recognition box keeps drifting
over the area the next step enlarges, its rust tag naming the current strongest reading; under the image: km
across, native pixels, step. Zooming adds no ground detail: at 1/8 a crop holds 1/8 of the native pixels.
First run (2026-11-10): Conamara 12E0039 alien monolith → rugged terrain ×5 → research station; the distant
25E0021 fixed star → straight line → … → global ocean. Click the image for the frame's details.

### The three model tests (one argument) — panel: model · 1 distance · 2 enlargement · 3 circulation
Claim: the less clearly Europa is seen — too far away, or enlarged past what the camera recorded — the more the
machine reads it in the language of the oldest sightings and of imagination; the clearer it is, the more in the
language of science; and what reaches the public follows neither.
Vocabulary: 4 voices × 5 phrases from the archive (history, science, press, imagination). Scores: z per word
relative to the 400 surface frames; a voice = the mean of its 5 words.
1 DISTANCE (#similarity): for the chosen voice (or word), surface frames re-sort by strength, weakest left to
  strongest right, green deepening to the right; frames with sky or gaps in a block at the far left; end labels
  under the grid; the strip's green key and its ρ line carry the distance result. Result over 400 frames
  (Spearman with log ground scale): history +0.33, imagination +0.15, press +0.01, science −0.26.
2 ENLARGEMENT (#scale): 20 surface frames spread over all scales, each enlarged to 1/8 in 7 steps, re-read at
  every step; four voice meters + the 20 words; next to the title, an interpretation of this frame's enlargement,
  written from its own sequence of readings (interpretZoom in atlas.js). Result: at full enlargement imagination's words win in 11 of 20
  frames (4 at the start), science's in 1 (6 at the start); the strongest reading changes 3.4 times per frame.
3 CIRCULATION (#words): one row per voice (history, imagination, press, science): at the left the 5 surface
  frames the voice reads most, at the right (after a gap) the 5 it reads least; under each tag the source of its
  words and the median ground scale of both halves. A last row, NASA PRESS: the 10 most-used frames NASA actually
  published. Published frames carry a green NASA tag. (Grid of each voice's "own" frames and a ground-scale
  lane view were tried first: press, imagination and science own-frames were 70–90 % line-heavy terrain and
  looked alike; the least/most contrast shows each voice's choice.)
  Reading (2026-11-10): history most = smooth, bright, distant views and limbs (1.4 km/px), least = lined close-ups;
  science most = sharp ridges and bands, least = smooth plains; imagination most = broken, mottled chaos and dark
  spots, least = regular ridges; press most = rough, hummocky ground. NASA's published frames hold all of these
  kinds (median 75 m/px); its row uses the same columns. Of the 40 voice images, 2 were published by NASA, both
  in the "least" halves (chance would give ~3). No voice predicts NASA's choice (AUC 0.34–0.41).
  The retired clue-board card never shows.
Limits: one model (CLIP ViT-B/32); 8 of 20 phrases keep their order across phrasings; correlations are moderate;
the enlargement test has 20 frames.

### Coordinate grid
Every 30° of longitude and latitude (equator and 180° slightly darker), labels every 30° when there is room.

### Contour layer (map page)
`img/map/contours.svg`, built by `scripts/build_map_contours.py` from the base image of the USGS Europa
nomenclature map (`data/raw/nomenclature/europa_15m_100ppi.pdf`, USGS/IAU, public domain). The three base images
in the PDF (Mercator band ±57°, two polar caps) are stitched into one longitude × latitude map, smoothed (σ 1.5°)
and traced at 9 brightness levels (every third darker). **These are equal-brightness (albedo) lines, not
elevation.** No lines beyond ±84° (the caps are blank at the pole). Shown under the tiles on map and mosaic only;
on the map page the tiles sit in grid cells near their place, the contours are at true position.

## Records (details)
547 square tiles, one per usable SSI exposure (551 exposures; 4 have no valid pixels). Four arrangements, switched
in the panel (or keys 1–4); tiles glide between them.
- **time** — image time, G1 → I33, wrapped to the window width.
- **similarity** — CLIP ViT-B/32 image vectors → t-SNE → snapped to a 30 × 19 grid. Close cells = alike *to the model*,
  which groups by recording conditions (flyby, light, compression) more than by terrain.
- **map** — equal tiles on a 48 × 24 cylindrical grid (east longitude × latitude); each tile in the free cell nearest
  its frame centre, so dense spots spread out. 69 whole-disc frames in rows below, in similarity order.
- **regions** — grouped by feature type → feature name (IAU), similar images next to each other (1D t-SNE order).
- **type filter** (panel) — chaos, crater, ringed feature, macula, mensa, regio, near a feature, whole disc, unnamed:
  other tiles fade; in *regions* the view jumps to that group; on the map the type's names appear.
- **mosaic** (only via `#mosaic`, not in the panel) — each tile at its real ground width, rotated north-up (index NORTH_AZIMUTH), placed at its centre on a
  simple cylindrical map (x = east longitude, y = latitude). Small frames drawn over large; mostly-black frames at the
  bottom. 69 whole-disc frames sit in rows under the map. Names: IAU features that some tile falls in or near.

Navigation: scroll / two-finger drag = pan; pinch or ctrl + scroll = zoom; drag; `+` `−` `0` keys; `fit`.
Tiles switch to 512 px when large on screen. Hover = image id · region. Click = details; Esc or click outside closes.

## Details panel (click a tile)
Image left, text right (stacked on phones). A one-line summary built only from the data, then:
**Place** — region with its IAU descriptor meaning and how it was matched; "also in frame" = named area features
(crater, chaos, macula, mensa, cavus, ringed feature) whose circle reaches the frame; centre lat/lon.
**Camera** — time, filter in plain words (CLEAR = no colour filter; IR-xxxx = near-infrared around xxx.x nm),
ground scale. **Linked to** — flyby, other files of the same exposure, press images that use it. **Source** — PDS file.

Names check (2026-11-10): the 129 names printed on `europa_15m_100ppi.pdf` are exactly the 129 in the IAU table
(only spelling difference: map "Beenalaught Fossa", table "Beenalaght Fossa"). 49 of them are lineae, 6 fossae,
5 flexus — line features with no outline in the centre-point table.
Line features (2026-11-10): `EUROPA_nomenclature_geometries_internal.zip` was downloaded, but 43 of its 48 linea
"outlines" are only bounding boxes. Matched now: 11 with a real outline + 17 whose box is thin enough to use as a
line ("position approximate" in the details). 207 of 478 non-disc frames have one in frame. Not matched (box too
wide to know the line): Cadmus, Sparti, Asterius, Rhadamanthys, Sarpedon, Harmonia, Hyperenor, and others.

## Known gaps
- Map footprints are approximate: no projection, no cos(latitude) correction, no terrain; frames that include the limb
  or sky are placed as if all surface. Tiles never drawn smaller than 2 px.
- Region names: Regio circles overlap (candidates listed in the details); lineae are only ever "near".
- 24 tiles are flagged mostly black (< 50 % non-zero in the square); shown, not hidden (open decision).
- "linked to" shows ids; only SSI exposures are clickable until other pages exist.
- Weight: 160 px tiles 5.5 MB + data 0.4 MB on first load; 512 px masters (45 MB) load only when zoomed in.

## Fiction

Open `fiction.html` from the Atlas panel. The same tiles rearrange by catalogue year or
medium. Thumbnails apply a luminance-based halftone screen to the color artwork.
Click a tile for the full artwork in color, catalogue description, extracted text and
source revision. Years follow the source table and may describe different releases or
editions. Only works with local artwork appear. Covers, key art, episode stills and
scans are for local reference. Serve the Atlas on loopback.

The builder joins `data/processed/culture/fiction_works.csv` to
`data/sources/fiction_decisions.csv`. A manual decision takes precedence over the
provisional suggestion. Effective `yes` rows with local images appear (36 at this build).
Curated image files, source URLs and credits are recorded in
`data/sources/fiction_artwork.csv`. `Destiny 2 post-release content` is an overview
and is omitted from the view because it has no corresponding artwork. The display groups are derived from the catalogue descriptions and
titles. Excerpts are from Wikipedia articles describing the works and link to the
archived article revision. The view does not use model rankings.

Rebuild from the Thesis root with the existing Pillow environment:

```bash
_archive/2026-11-03/experiments/embedding_test/.venv/bin/python -B scripts/build_atlas_fiction.py
```

### Europa in the works

Open any Fiction tile to reveal its selected scene while the cover remains alongside.
Replay runs the transition again. With reduced motion enabled, the view opens on the
settled composition.

`data/sources/fiction_scenes.csv` records one selection per work, including the source,
locator, credit and a short Atlas description. Images reproduce identified scenes,
gameplay or explicitly credited developer and publisher previews. Excerpts retain
the wording of the cited text or transcript. Linked footage is opened from its source.
Scene leads record where to look for evidence when an original frame or excerpt has
not been verified. All visual assets are for local reference.

Rebuild the scene data and images from the Thesis root:

```bash
_archive/2026-11-03/experiments/embedding_test/.venv/bin/python -B scripts/build_fiction_scenes.py
```


## Voices

`voices.html` (+ `voices.js`, `voices.css`; data `data/voices.json`, press tiles `img/press/160/`, `img/history/`).
Five public voices — NASA press captions (543, shown as their images), Wikipedia sections (141), statements (72),
fiction (37, covers, non-free), English history passages (114, shown as their own text; other languages left out) —
and 4,346 science papers (grey dots), in Qwen3-Embedding-0.6B space. Four states, one clock (keys 1–4):

1. **how it is said** — raw space; tiles in the free grid cell nearest their point on the 2-D LDA projection that
   separates the six sources best. Sources are named from 10 neighbours 78 % of the time (chance 17 %).
2. **what it is about** — each source minus its own mean. Columns = 12 topics found in the papers (dots, most central
   first); rows = voices; each item under its nearest topic, closest first. Green = cosine to the topic centre.
   Percent = share of the voice; black label = above the papers' share (bootstrap).
3. **the plume** — the same items in time lanes (papers as a bar per year, dark = mention plumes or water vapour;
   25-year bins before 1975; n.d. = undated). A chapter column (`data/sources/plume_story.csv`, drafts) follows the
   plume from 1610 to 2026: scrolling lights each chapter's items and papers (black name tags), shows the documented
   relations from `data/sources/evidence_edges.csv` (unconfirmed ones marked) and one model note (green) or data note.
   Chapters 1 and 5 show the 72 E12 SSI frames, linked to Records › flyby. The prologue (1610) shows the Galileo /
   Marius images (`img/history/`, from `data/raw/culture/history/images/` — Linda Hall, Houghton, Wellcome; rights and
   credit in `images_sources.csv`, shown under each image); the statements about them carry these images as tiles.
4. **echo** — choose an item: its 3 nearest papers light up in the science band; card with text and titles.

Numbers and method: `output/h2_content_v0/findings.md`. Rebuild from the Thesis root:

```bash
PY=_archive/2026-11-03/experiments/embedding_test/.venv/bin/python
HF_HUB_OFFLINE=1 $PY scripts/embed_culture.py B     # only if texts changed (~7 min)
$PY scripts/h2_content.py                           # output/h2_content_v0
$PY scripts/build_atlas_voices.py                   # data/voices.json (+ story) + press tiles
```

## Cascade (the storyline, `almost.html`)

`almost.html` (+ `almost.js`, `almost.css`; data `data/almost.json`, `data/almost_dots.json`; sheets `img/almost/<n>.png`,
pictures as found `img/almost/orig/`). The atlas told as one story for any reader: a prologue (the NASA/JPL travel poster),
five acts — I A few points of light (1610–1614), Between looks (1614–1973: a gap, a 1931 pulp novel, Pioneer 10's
first spacecraft image of Europa, 1973; `data/raw/culture/pioneer/`), II A world of
ice (1979–1997), III Something rising (2013–2016), IV Looking back (2018–2019), V Wanting to go (2022–2023) — and a coda
(Clarke 1982; this page as one more retelling, made of all the previous sheets).

* One format: every picture cropped to 4:5 (`crop` column) and printed as a halftone — ink dots on the atlas ground.
* The cascade: each sheet sits on one of four levels — record, reading, retelling, wish (`stage` column) — so the row
  falls and climbs back whenever someone looks again. Moving between sheets, the dots of one flow into the next (the
  2018 re-reading takes its dots from the 1997 frame, `carry`). The dot flow is a metaphor, stated on the page.
* Each sheet: plain story, why it matters (bold, the thesis argument), one quoted word (struck = replaced in a later
  retelling; relations from `evidence_edges.csv`), source line. All texts are drafts in `data/sources/almost_seen.csv`.
* Green tag on every picture = the phrase (of the 20 from the Records model pages) that CLIP finds most above the usual
  for it; paler green = weaker. Repeats are real readings (both clean-room photos read as 'research station'). Arrow keys / wheel / click move one
  sheet; `a` or "all" shows the whole cascade; click the centred sheet for the picture as found and its source.

```bash
HF_HUB_OFFLINE=1 _archive/2026-11-03/experiments/embedding_test/.venv/bin/python scripts/build_atlas_almost.py
```

## Story: the myth behind the text

Records › story shows one image of Europa's myth per chapter behind the column, sliding up into place as its chapter
becomes current (greyscale, faint, multiplied). Sources and licences: `data/raw/culture/myth/myth_sources.csv`
(Sidon coin, PD; Goltzius workshop 1615, PD; Rijksmuseum Ovid prints, CC0; Berlin Painter vase photo by ArchaiOptix,
CC BY-SA 4.0 — attribution and share-alike if ever published). Each chapter ends with a grey credit line.

```bash
_archive/2026-11-03/experiments/embedding_test/.venv/bin/python scripts/build_atlas_myth.py
```
