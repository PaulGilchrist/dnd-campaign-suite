# Faerûn world-map reference assets

Vendored cartographic references for the Faerûn world-map authoring pipeline
(`scripts/generate-faerun-world-map.mjs`, plan: `.opencode/plans/faerun-world-map.md`).
Fetched 2026-12-07. These are **reference inputs only** — no artwork is copied
into the app; the generator derives hex data (terrain, POIs, roads, rivers)
from them.

## Files

| File | What it is |
|---|---|
| `markers.json` | Gazetteer: 1,239 point markers (66 cities, 328 towns, 44 roads, 180 water bodies, 91 ruins, 85 mountains, 61 peaks, 60 forts, 137 sites, 63 islands, 55 forests, 22 wetlands, 18 deserts, 11 plains, 10 glaciers, 8 oases). Each marker: `{ id, cat, x, y, name, summary, facts? }` where `x`/`y` are plate pixels in the 8192×5301 image (top-left origin). Source: `https://itemaps.com/media/maps/faerun/markers.json?v=20261124-mapfix` (itemaps.com map page, editor Kevin Henrique, updated 2026-08-31). |
| `sword-coast.webp` | The reference plate at full resolution: 8192×5301 px. This is Mike Schley's official WotC 5e Faerûn/Sword Coast poster map (© 2015 Wizards of the Coast — note the colophon bottom-right), as hosted/curated by itemaps.com (`/media/maps/faerun/sword-coast.webp?v=20260924-11`). Used for terrain classification (pixel sampling at hex centres) and visual QA. ~10 MB. |
| `sword-coast-sm.webp` | The same plate at 1200×777 px (~226 KB) for quick visual checks. |

Coverage of the plate/gazetteer: the civilized world — Icewind Dale and the
Great Glacier in the north, Tethyr / Vilhon Reach in the south, Trackless Sea
and the Moonshae Isles in the west, the Moonsea / Sembia / Vilhon in the east.
It does **not** include Chult, Mulhorand, Calimshan or the Shining Plains.

## Viewing

Open `sword-coast-sm.webp` in a browser or macOS Preview/Quick Look for the
whole plate; open `sword-coast.webp` for full-resolution inspection of
coastlines, mountain ranges and road lines.

## Calibration (plate pixels → miles)

Linear mapping, **0.338 mi per pixel** at 8192×5301 (plate extent ≈
2,769 mi E–W × 1,792 mi N–S). Three independent confirmations agree within
~2%:

1. The plate's own printed scale bar (bottom-left): 500 mi ≈ 1,478 px → 0.338 mi/px.
2. 5e canon Waterdeep↔Baldur's Gate ≈ 540 mi (marker distance 1,578 px → 0.342).
3. 5e canon Waterdeep↔Neverwinter ≈ 330 mi (marker distance 983 px → 0.336).

Further sanity anchors for the generator's sanity report (wiki-sourced):
Leilon↔Neverwinter ≈ 100 mi, Neverwinter↔Port Llast ≈ 35 mi,
Baldur's Gate ≈ 40 mi from the coast, Beregost ≈ 200 mi from the Amn border.

## Licensing note

The plate is official Wizards of the Coast artwork (fan-hosted reference).
Use is limited to personal-reference cartography for this private campaign
tool: derive numeric hex data, never bundle or render the artwork in the app.
