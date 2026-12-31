# Visual Enhancement Plan — 3D Game-Time First

**Written 2026-12-30. Owner-directed improvement program. DELETE THIS FILE WHEN IMPLEMENTATION IS COMPLETE (owner instruction).**

## Purpose

Make the app more fun, engaging, and visually attractive (AAA-standard) while keeping it
easy to learn and use, prioritizing the surfaces players actually see during play.
Grounded in a live Playwright visual audit of 2026-12-30 (see "Audit evidence" below).

Owner principles (binding for every batch):

1. **2D maps are the creation surface** (clarity + efficiency for the GM). **3D maps are the
   game-time surface** (visual polish for everyone). Polish budget follows that split.
2. **No palette / identity change.** Green stays the functional/state accent. Atmosphere comes
   from lighting, materials, and geometry — never from recoloring the UI chrome.
3. **Maps are the game.** The hex crawl / travel loop is what players jump into; map surfaces
   get the largest share of effort.
4. **Signed-off batches.** Changes land a few at a time. Each batch: implement → live Playwright
   before/after screenshots at the IDENTICAL camera angle and zoom → owner reviews and signs off
   → commit → next batch. **Nothing is committed without sign-off** (also repo git policy).
5. **Rollback-able.** Pre-commit rollback = discard the working-tree edit. Post-commit rollback =
   revert that one commit (with permission). Batches are ordered so reverting one never drags an
   unrelated batch with it; any dependency is called out in the batch entry.
6. **Assets:** Blender-generated textures/props live under `public/models/` (existing: `dice/`,
   `pois/`, `settlements/`; new subfolders `textures/` and `props/` are sanctioned). Fully
   offline, committed with the app. Code-first (lighting/shaders/seams) lands BEFORE asset
   batches; texture synthesis is where procedural canvas noise visibly fails and the kit wins.
7. **Per-batch gates:** `npm run lint` (zero warnings) + `npm run test:run` clean; live Playwright
   verification on the ridden surface; no spontaneous console errors; feature recorded in
   `docs/app-exploration.md` (coverage row or seed) so the next `e2e-explore` run descends it.

## Audit evidence (2026-12-30, live Playwright, test-campaign sandbox)

Reference boards created for before/after comparison (left in the sandbox on purpose):

- `Audit Wilds` — outdoor hex, generated terrain, seed `424243`, grid 24, 5 POIs placed.
- `Audit Keep` — indoor dungeon, generated, seed `777` (441 walls, 66 items, spawn markers).
- `Audit Haven` — settlement board, generated, seed `31337` (roads + 8 buildings + market square).

Screenshots: `.playwright-mcp/audit-*.png` (ephemeral; regenerate with the same seeds).

| Surface | Already good | Breaks the illusion |
|---|---|---|
| Hex 3D (`HexMap3D/hex3dScene.js`) | Extruded low-poly terrain, mountain spikes, forest cones, sky, river ribbons, POI dioramas | Water/coast seams render black notches; horizon band muddy brown; flat monochrome materials; POI models read tiny at play zoom; no sun shadows |
| Indoor 3D (`map/Map3D/Map3D.jsx`) | Extruded textured walls, tiled floors, furniture models, doors, torch lights | Wall texture is noisy canvas blotches (camouflage look); flat ambient light; boundary renders as one giant solid slab |
| Settlement 3D (`settlement-map/Settlement3D/Settlement3D.jsx`) | Real building massing with colored roofs, extruded road ribbons, market square with fountain/stalls/trees | Perfectly flat untextured ground plane; flat sky; no shadows/contact AO; torn seams on road ribbons; plain white-text labels |
| 2D benches | Functional generators, bind menus, road/rivers tools | Flat hard-edged hex fills; token label collisions at play zoom; bare button-list map manager; black-void campaign select; dense spreadsheet sheet |

Facts confirmed during the audit (do not re-derive): roads `#A08060` and rivers `#3A82D2` are
distinct and drawn by their own toolbar tools (Roads A*-connects city/settlement POIs; Rivers
paints); POIs carry the right-click **bind** menu (quests/NPCs/factions/encounters/dungeons/
settlements) — the relationship graph Phase 3 aggregates.

## Phase 1 — 3D game-time upgrade

Code-only batches first (lighting/atmosphere/seams), then the asset kit. Each row = one
signed-off batch. Check the box only after owner sign-off AND commit.

- [x] **P1-01 Hex sky & horizon.** Replace muddy brown horizon band with a clean atmospheric
  gradient; add fog depth so distance reads. Anchor: `HexMap3D/hex3dScene.js`.
  Signed off 2026-12-30 (v3: earthy `GROUND` kept per owner + two-octave soil grain + fade 0.45
  + deeper zenith; v1 haze-void rejected by owner). Committed with this record.
- [x] **P1-02 Sun & shadows, all three surfaces.** Directional sun with shadow casting; contact
  shadows under settlement buildings and indoor furniture (they currently float).
  Signed off 2026-12-30 (pass 2: owner asked softer/lighter shadows → PCFSoftShadowMap +
  ambient 0.38/0.40). Indoor furniture already cast+received; its mood is P1-03.
- [x] **P1-03 Indoor lighting mood.** Torch-vs-ambient contrast so dungeons read torch-lit;
  keep the Torchlight toggle honest. Anchor: `Map3D/Map3D.jsx`.
  Signed off 2026-12-30 (owner note: entry camera too wide for torch detail — future indoor
  before/afters must include a play-zoom shot). First cut too dark, rebalanced pre-review.
- [x] **P1-04 Seam & tear fixes.** Water/coast black notches (hex 3D), river-ribbon tears
  (hex 3D 2D+3D), settlement road-ribbon seams (2D+3D).
  Signed off 2026-12-30. Fixes: cap discs + end extensions (ribbon cracks), water fan snapped
  to the relief corner ring (coast notches), settlement sun retargeted to board centre +
  normalBias 0.15 (owner-caught: building shadows only landed on roads).
  **Follow-up candidates (owner shown the package, handling open):** P1-04b or fold into P1-09 —
  (1) river-into-lake transition black wedge (water-occlusion lift step), (2) ~2px serration +
  few-px sliver at extreme zoom on settlement road bends.
- [x] **P1-05 Label & marker legibility.** Backing plates behind 3D labels; POI zoom-scaling so
  dioramas read at play zoom; party-marker polish.
  Signed off 2026-12-30. Shared `services/maps/labelPlate.js` plate law on all three surfaces.
  POI zoom-scaling DEFERRED to P1-10 by owner-visible scope note (model sizes are a placement
  semantics decision; P1-10 authors the models). Party-marker legibility via shared plate.
- [x] **P1-06 Indoor boundary treatment** (+ **P1-06b** rough-rock refinement, owner ask
  mid-review). Signed off 2026-12-30, committed as ONE commit (6b refines 6's emissive/normal
  values — they revert as a unit). Cavern extrusion takes a `[cap, side]` material pair:
  caps keep the sunlit PolyHaven rock photo; sides keep rock hue with a 0.18 emissive bounce
  floor (vertical faces read rock-in-shadow, not black, under the signed-off dim fill) +
  normalScale 1.5 gravel relief. Iteration history: black plinth (owner: "not rock color") →
  albedo multipliers (ineffective — vertical faces only catch fill) → white emissive bug
  (mat.color is white; photo carries tint) → rock-hue emissive final.
- [x] **P1-07 Token presentation.** Portrait discs with allegiance rings and a designed
  fallback replacing bare cylinders (indoor 3D + settlement 3D tokens).
  Signed off 2026-12-30 (two passes, one commit). Pass 1: billboard portrait sprites replace
  the edge-on flat top-cap disc; monogram fallback faces via shared `tokenMonogram.js` (4 pins);
  art swap removes monogram; body opacity 0.85; labels lifted; `tokenMonogram` census bucket;
  fixtures migrated (census expectation, settlement label counter counts only true labels).
  Pass 2 (owner): cylinder base puck HALVED (indoor 48→24, settlement TOKEN_HEIGHT 0.72→0.36)
  with anchors following; owner delegated "half or lower, your call" → half kept (sprite bottom
  sits exactly on base top; 16 would float the portrait and lose the grounded shadow).
  Settlement live ride NOT captured (sandbox has no party tokens) — shared service unit-tested.
- [x] **P1-08 Wall & floor material kit.** Proper masonry/rock/cavern wall textures + floor tiles
  replacing the canvas-blotch noise. Assets: `public/models/textures/`. Depends: P1-02 (shadows
  make textures read).
  Signed off 2026-12-30. Dependency-free deterministic generator
  (`scripts/generate-stone-textures.mjs`, hand-rolled PNG chunks) writes flagstone + masonry
  triples (diffuse sRGB / normal+roughness linear) to `public/models/textures/`; floor stone-face
  + built-style walls wired to the kit with loud-refusal fallbacks; cavern keeps the PolyHaven
  rock photo. Review-passed fixes: joint network, mid-grey albedo, gentle normals, (1,1) brick
  repeat, softened tone. Known soft spot: up-facing tops mottle under hemi×normal-map (reads as
  weathering; normalScale 0.7→0.4 calms it if ever wanted).
- [x] **P1-09 Hex biome textures + water shader.** Grass/forest/mountain/sand textures and an
  animated water treatment; keep deterministic per-hex variation. Depends: P1-01, P1-04.
  Signed off 2026-12-30. Shipped: tileable detail-grain relief (periodic-noise generator) on
  world-space UVs + rippled scrolling water normals; per-hex tint + terrace law untouched.
  SCOPE NOTE: true per-biome albedo atlases NOT in this batch (universal grain + existing tints
  carry biome identity) — candidate follow-up if ever wanted. Cliff risers split out as P1-09b
  (owner asked where the higher-poly work lived; risers touch pinned relief topology so they get
  their own sign-off window).
- [x] **P1-09c Hex terrain realism (ad-hoc batch, owner-redirected from P1-09b).** Signed
  off 2026-12-30 ("that looks fantastic"). Owner redirect: cliffs were never the want —
  "more real terrain, especially mountains", "less jagged", "more polys = less jagged",
  "less cone shaped". Shipped: one subdivision level per hex fan (24 tris/hex) + SMOOTH
  shading with per-side corner duplication only where hexes step a band (contour steps crease,
  never smear) + downward-biased subdivided midpoints (rock undulates, never rises above the
  chord the patch lanes sit on); 1–2 seeded satellite lobes + wider girth jitter per mountain
  massif (ridges, not cones); **even water**: per-hex fans replaced by ONE flat plane at a
  single water level (owner catch: fans tilted per shoreline hex), P1-04 river-occlusion law
  preserved, dead `_cornerInfo` exposure removed. Winding lesson: centre fan sub-triangles use
  BOTH centre-edge midpoints — the rim midpoint there flipped inner tris (black pinwheels).
- [x] **P1-09b Hex cliff risers (higher-poly terrain).** **REVERTED 2026-12-30 per owner
  ruling ("it look worse") — never committed; working tree restored to the P1-09 commit.**
  Three passes tried: (1) integrated per-side lips in the fan → structural wedge gaps where a
  stepped edge met a smooth edge at a shared corner + shadow acne; (2) overlay escarpment shell
  offset in front of the ramp → watertight but fence-ring look with a base gap; (3) foot sunk
  into the ramp → gap gone, still gamey-contour, not natural rock.
  **DESIGN LESSON (durable):** vertical cliff faces and the praised blended-corner borders are
  INCOMPATIBLE under the current relief topology — vertex-color blending needs shared aggregated
  corners; cliffs need per-side corners; one vertex cannot be both. Any future cliff work must
  be a relief REWORK (per-hex elevation plates with texture-blended borders, abandoning
  vertex-color blending) and deserves its own plan window. The committed smooth diorama +
  P1-09 grain/water stands as the hex terrain's current look.
- [x] **P1-10 Settlement ground + prop kit.** Signed off 2026-12-30 (pass 2: rocks de-diced,
  tree mix + willow, per-instance heights). Grass triple from the committed generator on the
  ground plane (fire-and-apply); seeded instanced prop lanes (spruce/pine/oak/maple/willow/
  two rock shapes/bushes) avoiding building footprints + road centerlines; owner ruling:
  random scatter is enough for now — placement UI deferred. Props procedural (Blender GLB kit
  under `public/models/props/` remains the future upgrade). Encounter-map reuse of this kit =
  P1-11 (feature-sized, own batch).

- [x] **P1-11 Encounter-map visual kit (owner request 2026-12-30, post-/compact).** Signed off —
  see record below. Minted encounter maps (hex travel → Start Encounter; playtest staging) now
  wear the shared kit: NEW shared service `services/maps/propGeometry.js` (species registry +
  geometry factories + scatter hash — settlement3dScene refactored onto it, zero duplication);
  `outdoorEncounterGenerator` BIOME_FEATURES place species (spruce/pine/oak/maple/willow/
  boulderA/boulderB + GLB 'bush') with biome weights + human-readable `name`; Map3D renders
  species procedurally (`_speciesProto`/`_placeSpeciesProp`, census-tagged items, fallback-box
  lane stays reserved for ghosts); grayscale `outdoor_ground` kit tints mint floors via bgFill
  (material color × map — one kit, every biome); 2D = family sprites (itemSprites reads
  PROP_SPECIES; PlacedItems species family lanes, ghost pass skips species). Owner ruling
  self-adjudicated per charter: rich-3D/simple-2D family-sprite face (per-species 2D art =
  future batch). Gates: 3196 tests + lint 0; rides: minted forest arena (54 items, 6 species),
  2D 54/54 family sprites 0 ghosts, Audit Haven regression clean.

## Phase 2 — Creation-bench clarity (2D; clarity over beauty)

- [x] **P2-01** Indoor token label collision handling at play zoom (stack/offset/hide rules).
  Signed off — see record below. NEW pure service `services/maps/labelDeconflict.js`: priority
  (selected/dragging first, stable array order) → stack (up to MAX_LABEL_STACKS=2 downward
  steps) → hide; width is a char-count estimate (no DOM measurement lane). Players.jsx two-pass
  render: token bodies first, then a hoisted `PlayerTokenLabel` pass (its own cosmetics hook —
  per-token reactivity law intact) so labels paint ABOVE all discs (the hoisted-TokenStatusLayer
  occlusion law); hideLabel still suppresses rendering and conservatively reserves its slot
  (documented edge). Collision is GEOMETRIC not zoom-driven (SVG viewBox scales uniformly) —
  the "play zoom" pain was clustered tokens. 8 unit pins + Players suite migrated (label found
  by name, not inside the group). Gates: 38,657/38,657 + lint 0. Ride: reminted forest arena,
  13-token cluster → 10 readable stacked labels, 3 hidden, zero smear.
- [x] **P2-02** Map manager thumbnails (mini canvas render per map row).
  Signed off — see record below. NEW pure painter `services/maps/mapThumbnail.js`
  (one painter per doc type on a recording-safe canvas-2d contract, honest
  refusal on null ctx / unknown type): indoor = bg fill + wall blocks + player
  dots; outdoor = per-hex tinted fills on the board's OWN hex geometry
  (tintedTerrainFill; ROWS RIDE `gridSize` — the HexMap.jsx outdoor-stage law,
  no hexRows field exists on outdoor docs); settlement = ground + road
  centerlines (roadMergeOrder/roadRenderPoints) + roof-tint footprints.
  `MapThumbnail.jsx` row component: LAZY fetch (IntersectionObserver-gated —
  mount-time zero-probe law stays intact; jsdom/no-observer shows the honest
  icon face without fetching), per-slug epoch invalidation bumped by the
  editor's map-data-<campaign>-<slug> SSE through the row's existing
  Subscriber (no new connection, no server cache). 48px square ahead of the
  name lane. 5 painter pins + 2 epoch-lane pins (visible-row fetch + foreign-
  slug silence). Gates: 38,664/38,664 + lint 0. Ride: all 9 test-campaign rows
  render true content (towns, dungeon walls, hex mosaics), 0 failures.
- [x] **P2-03** Hex 2D palette/legend readability (terrain key, coast blending).
  Signed off — see record below. TWO deliverables, both fill-level-only under
  owner law 2026-12-08 (one colour per bordered hex, zero overlap):
  (1) TERRAIN KEY — new `TerrainKeyLegend.jsx` card over the 2D board's
  bottom-left: swatch+name for every TERRAIN_TYPES entry (config palette source,
  never a second copy), collapsible, per-client state (CoordinateLegend
  precedent), 2D-only (the 3D stage swaps the subtree). The toolbar swatches
  only appear while a paint tool is armed and named nothing but a tooltip —
  this is the board's ONE key. (2) COAST BLENDING — three-tier water gradient:
  shore (1 step from land, existing lift) → NEW mid tier (2 steps,
  `midShoreTerrainFill` half-lift) → open; `touchesLandWithin` BFS in
  WaterLayer replaces the old touchesLand (maxSteps 1 reproduces it exactly).
  Rulings self-adjudicated per charter: gradient stays fill-level (no SVG
  gradients/strokes — the tile-geometry law), land side untouched (a beach ring
  would misread biomes), key default-open + collapsible. Pins: 3-tier mirror +
  gradient fixture + channel-ordering in WaterLayer.test; 2 TerrainKeyLegend
  pins. Live proof: DOM bytes == helper bytes for all three tiers on Audit
  Wilds (rgb 90,156,215 / 73,129,182 / 63,116,169). Gates: 38,666/38,666 + lint 0.
- [x] **P2-04** Settlement 2D ground tint/texture hint (subtle; 2D is the authoring surface).
  Signed off — see record below. Owner parity call mid-batch (2026-12-30): "You did 2D
  ground trees and rocks on the dynamic encounter 2D maps" → the settlement 2D board
  joins them. THREE deliverables:
  (1) GROUND TEXTURE HINT — `SettlementGridLayer` ground becomes a hand-authored
  deterministic mottle pattern (dark/light grass patches + dry specks, all inset
  ≥20px from the 8-cell tile edges so the repeat is seam-free) under the unchanged
  grid; low-contrast so the authoring surface keeps clarity priority.
  (2) SHARED SCATTER LAW — NEW `services/maps/settlementPropScatter.js`: the seeded
  grove (occupancy = building footprints + road centerlines, +1 margin; stride-2
  scan; hash-per-cell determinism) lifted OUT of settlement3dScene into a pure
  service; the 3D scene now consumes it (byte-identical lanes) — ONE law, two boards.
  (3) 2D GROVE — NEW `SettlementPropLayer`: the SAME items as family sprites
  (itemSpriteHref tree/boulder/bush — the encounter 2D mapping law), pointer-events
  none + aria-hidden (authoring surface keeps every press), mounted between grid and
  roads so ribbons/footprints stay on top. Live: 41 sprites on Audit Haven, zero
  console errors, grove avoids roads/buildings. Pins: 4 scatter-service + 2 layer.
  Gates: 38,674/38,674 + lint 0.
- [x] **P2-05** Campaign select cards (campaign identity, last-played hook, party summary).
  Signed off — see record below. Owner ruling mid-batch (2026-12-31): names are
  internal detail — the card's party line is **Party level X · N players**
  (rounded mean of finite levels; size-only when no character carries a level;
  "No characters yet" at zero). THREE pieces:
  (1) SERVER FOLD — GET /api/campaigns gains `summaries`: per campaign
  `{ lastPlayed (newest root character-JSON mtime — character saves ARE the play
  signal, no new write lane), characterCount, averageLevel }`; the roster's shape
  law applies read-only (shapeless root JSON skipped, never repaired); one
  campaign's fs outage yields a null summary and never blanks the list.
  (2) CLIENT CARDS — `.campaign-list` becomes an auto-fill card grid; each card
  stacks head (icon + name + type chip) over the meta line (relative
  last-played + party line). Absent summary = absent meta row, never fabricated.
  (3) ACCESSOR — `getCampaignSummaries` (failure → {}, a summary outage must
  never block selecting); 13 existing test mocks migrated mechanically.
  Pins: 4 server fold + 2 client card. Live: real rosters folded (Frostfall
  level 3 · 7 players … test-campaign level 18 · 13 players). Gates:
  38,680/38,680 + lint 0.
- [x] **P2-06** TV mode portrait + HP-bar redesign (replace gray initial circles; keep spotlight).
  Signed off — see record below. THREE pieces, spotlight behavior untouched:
  (1) PORTRAIT — the flat gray initial circle is gone: `AvatarImage` gained an
  optional `ringClass` dressing the FALLBACK disc (image face untouched);
  CreatureCard passes the character's CLASS ring (`classRingClass` — the map
  disc's palette law); the CSS gives the disc a radial-lit face + double ring
  shadow + deep inner shadow. NPC/monster discs (`.npc-avatar`, no class ring)
  wear the same designed face with a neutral stone ring instead of flat red.
  (2) HP BAR — TV track 12→18px rounded; the TV number (`hp-max-val--tv`) at
  display type wearing the bar's OWN state color via the new pure module
  `hpColor.js` (`hpStateColor` — one palette, fill and figure never disagree;
  own module so CreatureHp.test's HpBar mock can't strip it).
  (3) keep-the-spotlight — active-card glow/border untouched (live-proved).
  OWNER LAW 2026-12-31 (mid-sign-off, HP secrecy): monster exact HP is
  GM-only and lives in the tracker ONLY — **never in TV mode**, because a TV
  is the shared table screen. The old localhost exemption in TvHpRow leaked
  monster numbers on the GM's own TV tab; `hideNumbers` is now
  `type !== 'player'` (every non-player row, every tab, summoned included).
  Non-TV lanes unchanged: GM reads/edits monster HP; remote clients see
  bar + badge; remote summoned creatures keep their numbers. Pins migrated
  (CreatureHp tv test + tv-tier census: monster TV = badge-only) and
  LIVE-PROVED: spawned Aarakocra on the TV board shows badge-only while the
  player row keeps its figure.
  Pins: hpStateColor bands, AvatarImage ringClass (3), TV number==fill color
  (2, player rows), monster-TV-negative (2). Gates: 38,685/38,685 + lint 0.
  Ride: TV mode on test-campaign — 12 ringed discs, big green figures,
  spotlight glow intact, monster numbers absent on the shared screen.
- [x] **P2-07** Character sheet hierarchy (collapsible sections; feature prose as cards/tooltips).
  **SKIPPED 2026-12-31 per owner ruling ("I don't like this look … rollback and skip 2-07").**
  Implemented, verified (incl. the owner's print laws: all sections print regardless of fold
  state, print face stays the compact one-line form), then REVERTED uncommitted in full —
  SheetSection shell, section wraps, prose cards, and their CSS/tests all removed via
  `git show HEAD:` restores + file deletes. ONE piece survives as an independent bug fix
  (still uncommitted, owner to decide): the #38 bare-`//` JSX comment in CharReactions
  rendered LITERALLY on the sheet (owner-caught) — fixed to a `{/* … */}` comment with a
  rendering-suite pin. LESSON (durable): the sheet's look is load-bearing for the owner —
  hierarchy experiments on it need a look-sign-off BEFORE gates/prints, and the print
  compactness law ("as compact as possible, as today") is a standing constraint on any
  future sheet-surface change.

## Phase 3 — Story Atlas & continuity (extends what exists; invents nothing new)

- [x] **P3-01** GM Atlas view aggregating the EXISTING bind graph: POI right-click binds,
  encounter↔dungeon/room/quest links, dungeon ledger, session links — one navigable relationship
  view with click-through to editors.
  **Implemented + verified 2026-12-31; owner direction mid-build (2 messages):**
  (1) access path — owner rejected a sidebar nav item ("the sidebar was getting
  crowded"); chose the **GM-hub door**: the Atlas is reached FROM the GM Screen
  (a toolbar button), with a back door to the hub. VIEW_LABELS still names it so
  the sidebar active-indicator reads "Atlas" while open; it is NOT in NAV_ITEMS
  (no toolbelt slot — it is not a sidebar destination). Arena campaigns drop the
  door (App gates the handler, preserving the old arenaHidden intent).
  (2) THREE pieces, every lane keeping its ONE read path:
  • SERVER FOLD — `GET /api/campaigns/:campaign/map-bindings` (new
    `server/routes/campaigns-atlas.js`, GM-gated via isLocalHost BEFORE any fs
    read): the ONLY bind surface with no board lane — the story-binding rows
    INSIDE the map documents (hex `pois` + settlement `buildings`, the same six
    binding keys). Returns only maps carrying ≥1 bound row; presence-strict
    projection; the row-bound test is an EXACT mirror of the client's
    `hasAnyBinding` (truthy law — an empty list is unbound, so the fold set and
    the buildPoiStory-resolvable set are identical by construction). One corrupt
    map doc is logged loudly + skipped (P2-05 precedent), never blanks the graph.
  • CLIENT VIEW — `src/components/atlas/Atlas.jsx`: composes the fold + the SIX
    board lanes via the EXISTING `usePoiStoryData` + resolves the fold rows
    through the EXISTING `buildPoiStory` (the map-popover resolver — dangling ids
    resolve to nothing, the chip is honestly omitted, never a ghost). Sections:
    Places (settlements + stamped maps), Story binds on maps (the fold, per map
    group — POI ids repeat across maps, so groups stay separate), Encounters &
    links (the encounters list-row projection's dungeonId/questIds/roomId),
    Dungeon ledger (rooms as CONTENT chips + linked maps/encounters as doors),
    Sessions (link chips; note ids resolve through the notes lane). Every chip is
    a click-through door to its owning view (view-level — the editors have no
    entity-selection intent lanes; that is the honest v1 door). Fail-soft per leg;
    a failing fold leg shows an honest error face while the lane sections render.
    Liveness: lane frames route through the ONE shared SSE client to
    `usePoiStoryData.handleLaneFrame` (QuestBoard precedent); maps-list /
    sessions-list frames refetch the fold + extras.
  • GM-HUB DOOR — GMScreen gains an optional `onOpenAtlas` handler → toolbar
    button; the Atlas gains a back door to the hub. (Owner: "Like a GM hub.")
  Pins: 5 server fold tests (GM gate before fs, presence-strict projection for
  pois+buildings, empty-list unbound, omit-zero, loud-skip corrupt, drafts ride
  for GM) + 8 Atlas view tests + 2 GM-hub door tests. Gates: lint 0; full suite
  pending at commit. Live: fold returns the real test-campaign binds (POI
  Showcase → Thornhold → Ironhaven/The Lost Artifact/Marta Copperkettle/Iron
  Consortium); GM Screen → Atlas door → view rides.
- [x] **P3-02** Sessions "loose threads" digest: open quests, unseen NPCs, faction drift,
  carried-over hooks; flows into the planner checklist and post-play recap.
  **Implemented + verified 2026-12-31/2027-01-01.** Owner settled the three semantics
  BEFORE building (charter: semantics = owner short-list), rulings 2026-12-31:
  (1) unseen NPC = a NEW `met` flag on the NPC row (GM-toggled checkbox in the
  Roleplay tab); `met !== true` is unseen — a legacy row without the field has
  never been marked, so absence has ONE defined reading (never a dual-shape
  branch); (2) faction drift baseline = `factionSnapshot` ({name: influence})
  stamped onto the session row AT MARK-PLAYED from the current factions lane —
  drift compares vs the MOST RECENT played session carrying a snapshot; a failed
  factions leg stamps nothing (stamping {} would fabricate "zero influence
  everywhere"); (3) carried-over hooks = the PREVIOUS session's leftovers — its
  unchecked CUSTOM checklist items (auto items are link-derived prep) + its
  notes.
  - THREE pieces, every lane keeping its ONE read path:
    • PURE SERVICE — `src/services/campaign/sessionDigest.js`:
      `buildLooseThreads({sessions, quests, npcs, factions, planningSessionName})`
      + `buildFactionSnapshot` + the `findPreviousSession`/`findDriftBaseline`
      helpers. Fail-soft per leg: a lane that failed to load arrives as null and
      is reported in `failedLegs` — never read as an empty list (that would
      fabricate "no open quests"). Quest open-ness rides the lane's own
      `normalizeQuestStatus`; drift only compares factions present in BOTH the
      baseline and the current lane (a faction added after the baseline has no
      prior value — honest omission, not a fabricated delta).
    • PLANNER SURFACE — `LooseThreadsSection.jsx` in the session planner
      (between Contingencies and the Checklist, because its one action is
      flowing a thread INTO the checklist): open quests + unseen NPCs each with
      a "Checklist" door riding the planner's EXISTING custom-item lane
      (`Follow up on "X"` / `Introduce "X"`); faction drift rows are
      informational (influence numbers are not tasks) with honest
      no-drift / no-baseline-yet notes; leftovers from the previous session
      with carry-forward doors + read-only notes. Failed legs render an honest
      retry line; an all-tied-up campaign reads "No loose threads".
      Sessions.jsx feeds it from the SAME picker batch (factions added as the
      batch's seventh loader — raw rows ride `digestRaw` in the picker cache;
      PICKER_ENTITIES stays at six per the picker-cache contract, so faction
      freshness rides component-scope remount / picker-entity invalidation).
    • POST-PLAY — Mark-as-Played stamps `factionSnapshot` onto the played row
      (the drift baseline for the next session); SessionPlayedModal carries a
      compact PHRASING-SAFE "Still loose: …" summary line between the recap
      label and the textarea.
  - Refine-lane hygiene: `met` (npcSchema) and `factionSnapshot` (sessionSchema)
    are GM-owned — both stripped in projectNPCForRefine /
    projectSessionForRefine (additionalProperties:false would otherwise kill
    every editor-sourced refine; the avatar-trio / playedAt precedent).
  - Pins: 15 service pins (sessionDigest.test.js) + 6 end-to-end planner pins
  (Sessions.loose-threads.test.jsx: digest faces, checklist flow, snapshot
  stamp, recap summary, failed-leg honesty, empty state) + 2 NPCRoleplayForm
  pins (met checkbox contract, legacy-row-unchecked). Gates: lint 0;
  38,727/38,727. Live ride (test-campaign): planner digest shows the real
  binds; quest→checklist door works; Mark-as-Played stamps
  `{'The Iron Consortium': 3}`; influence bumped to 4 via the API lane shows
  the 3→4 drift row after remount; met-toggle removes Marta from unseen;
  recap prompt shows "Still loose: 1 open quest · 2 unseen NPCs". Sandbox
  artifacts restored to HEAD (sessions/npcs/factions/log clean).
- [x] **P3-03** Chronicle name cross-links (entity names become navigation).
  **Implemented + verified 2027-01-01, extended twice by owner challenge.**
  v1 linked the STRUCTURED seams; the owner asked "won't the chronicle usually
  hold many more things?" — correct: a real Chronicle is PROSE-heavy, so the
  batch grew prose name-linking, then "most anything can be in the chronicle
  like a quest, npc, settlement, dungeon, faction, etc." added the DUNGEONS
  lane, and "if a player is looking at the chronicle… GM only" ratified the
  GM gating the design already had.
  • STRUCTURED doors — encounter beats (`encounterName` → Encounter Builder),
    session section headers (→ Sessions planner; "Campaign-span" stays plain),
    recap subjects (→ Sessions planner).
  • PROSE doors — `services/ui/chronicleEntityLinks.js`: the lane names of
    every named story lane with a destination view (quests, npcs, factions,
    settlements, dungeons, encounters, maps, sessions) are matched in the
    narrative markdown and wrapped in fragment links the view intercepts on
    click. HONEST-MATCH LAW: exact, case-sensitive, word-boundary mentions; a
    name owned by TWO lanes links NOTHING (plain ink beats a coin-flip door);
    code spans and existing links/images are protected bytes; longest name
    wins at a position (single-pass alternation — a shorter name can never
    match inside an earlier replacement); a failed lane leg contributes no
    names; every occurrence links. The export/paper face is UNTOUCHED (the
    transform is view-side markdown only; printed names stay plain ink via
    the Chronicle.css print rule). Fragment separator is '/' — '|' gets
    percent-encoded by the URL serializer (%7C) and broke prefix matching
    on getAttribute('href'); '/' survives verbatim.
  • GM GATING by the handler (owner-ratified): every destination view and
    nearly every lane GET is GM-only, so App passes `onNavigate` only on
    localhost; a player client loads NO lanes (no 403 console noise), renders
    NO links, and sees the Chronicle exactly as before P3-03. NameLink and the
    prose transform both degrade to plain text without a handler — never a
    dead door.
  VIEW-LEVEL doors throughout (the Atlas v1 door law — the editors have no
  entity-selection intent lanes). Monsters / loot items / travel events have
  no destination view and stay plain; notes (id-keyed, derived label),
  characters (per-selected-character surface), and inventory items (loot-scale
  nouns) are deliberate exclusions with reasons in the module header.
  Pins: 12 unit (chronicleEntityLinks.test.js — map/ambiguity/failed-leg,
  boundaries/case/code-spans/protected links/longest-wins/regex-escaping,
  href parse) + 7 cross-link faces (Chronicle.cross-links.test.jsx — structured
  doors, monsters plain, no-handler degradation, prose door + click, ambiguity
  plain-ink, player-face zero-fetches-zero-links); the owned Chronicle.test.jsx
  text pins survive untouched (names stay text). Gates: lint 0;
  38,746/38,746. Live (test-campaign, GM): a narrative mention of Marta
  Copperkettle / The Lost Artifact / Undermountain renders three doors; the
  dungeon door lands on the Dungeons view. Live (LAN-IP player face):
  0 prose links, 0 door buttons, zero entity-lane fetches.

## Owner-directed sidebar slimming (2026-12-31)

**STANDING LAW (owner, 2026-12-31, verbatim: "never allow hiding the admin
button from the GM").** The toolbelt controls `hiddenViews`, and Admin
(`campaignRepair`) is one of its checkboxes. Because the toolbelt opener is
being moved INTO Admin (below), Admin must stay permanently present — otherwise
a GM who hides Admin could lock themselves out of the toolbelt (the exact
dead-end the current code's "opener is never hideable" comment guards against).
The law extends that guarantee from the opener to Admin itself: Admin is
removed from the toolbelt's hideable set and always renders.

- [x] **P3-04** Toolbelt → Admin (owner idea; owner ruling 2026-12-31: "do it
   now, after P3-01"). **Implemented + verified 2026-12-31.** The sidebar
   toolbelt opener moved OUT of the sidebar footer and INTO Admin's Appearance
   section as a "Sidebar Views…" button; the footer is now the single permanent
   GM settings door (Admin only). Admin is NON-hideable (standing law above):
   `campaignRepair` is removed from `TOOLBELT_VIEWS` (no checkbox;
   `normalizeHiddenViews` drops any legacy value), the footer no longer
   consults `hiddenViews`, and the dialog renders no Admin checkbox. The
   ToolbeltSettings dialog content is unchanged (checkboxes + presets + journey
   choices); the journey-choices hook now mounts ONLY while the dialog is open
   (`ToolbeltDialogHost`), so a closed toolbelt never pays for the meta fetch.
   Wiring: App → OverlayViews → CampaignAdmin gains `onSaveHiddenViews`;
   Sidebar drops it. Pins: sidebarNav (Admin absent from hideable set),
   ToolbeltSettings (no Admin checkbox), Sidebar.toolbelt (footer = Admin only,
   never hidden), CampaignAdmin.toolbelt (door opens the dialog seeded; closed
   = no lane). Live: footer `["Admin"]`, door opens the dialog, no Admin
   checkbox. Gates: lint 0; 38,704/38,704.

## Phase 4 — Findability

- [x] **P4-01** Ctrl+K command palette: characters, NPCs, quests, spells, monsters, maps,
  sessions, log jump.
  **Implemented + verified 2027-01-01.** Owner settled the design BEFORE building
  (charter: semantics = owner short-list), rulings 2027-01-01: (1) IN-APP reference
  cards — dnd-tools was FORMATTING INSPIRATION only (its /spells?index= and
  /monsters/search?index= deep links were verified working and our index values match
  exactly, but the owner keeps lookups in-app; the owner later clarified the mention
  was "if you wanted any formatting ideas"); (2) OWNER LAW — monster reference cards
  are GM-ONLY (a player looking up monster details mid-combat would read the
  monster's strengths/weaknesses), spell cards ride for EVERYONE (players need
  spells to choose attacks); (3) OWNER LAW — the monster card chains INTO the spell
  card: clicking an <em> spell name on the paper card opens the SpellCard on top
  (a stack — Escape peels back); (4) the character-sheet click-a-spell lane adopts
  the same SpellCard next (FOLLOW-ON batch — the casting popup is the riskiest
  surface in the app, ~30 pinned files, and gets its own revertible commit).
  - PURE SERVICE — `src/services/ui/commandPalette.js`: source building
    (views from the canonical NAV_ITEMS registry with the sidebar's own
    visibility law — localhostOnly + arenaHidden; characters; entity lanes via
    the P3-03 ENTITY_LINK_VIEWS map + loadEntityLaneRows narrowed by client;
    monsters GM-only; spells everyone) + search (prefix > substring > sublabel,
    alphabetical ties; group cap 8 + total cap 64 with an honest "keep typing"
    note; the empty-query digest is the UNCAPPED go-to set — views +
    characters, never a roster slice) + loadPaletteData (fail-soft per leg;
    the player client fires ONLY the maps GET — never the GM-only 403s;
    monsters load ONLY for a GM, enforced at the fetch boundary). The spell
    roster is ONE canonical ruleset (the active character's `rules`, default
    '5e' — the 320 overlapping 5e/2024 indices carry different text; merging
    would be a dual-shape reading).
  - COMPONENT — `src/components/command-palette/CommandPalette.jsx`:
    SELF-CONTAINED (owns its open state + the global Ctrl/Cmd+K keybind) so App
    mounts it once with existing props and gains ZERO new statements in its
    component body (App is AT the max-statements ceiling). Activation lanes:
    view/entity → setActiveView (the Atlas-door precedent; view-level doors,
    P4-02 extends into editors); character → handleCharacterClick (select +
    sheet); monster/spell → the reference-card overlay. Keyboard: arrows +
    Enter + Esc, input focused on open / focus restored on close (the app
    modal law), aria listbox/option + activedescendant, hover-to-select.
    Reference cards: monsters reuse the EXISTING read-only MonsterStatCard
    inside the HandoutPreview portal chrome (the paper sheet wrapper owns the
    light-face tokens — the card renders exactly as it prints, UNTOUCHED);
    spells get the NEW shared `common/SpellCard.jsx` (dnd-tools-inspired:
    name + Cantrip/Nth-level badge + school + concentration/ritual chips;
    casting time / range / components (+material) / duration; the description
    through the ONE HTML sink — sanitizeHtml, the SpellDetailPopup idiom;
    higher-level paragraphs; classes footer; honest em-dashes). The monster →
    spell chain is the P3-03 delegation pattern over the rendered prose: an
    <em> whose trimmed text matches a loaded spell name (case-insensitive) is
    a door; any other emphasis stays plain ink — never a dead door.
  - Pins: 20 service + 11 SpellCard + 13 component = 44. Gates: lint 0;
    38,790/38,790. Live (GM): Ctrl+K digest (Views + Characters), "Lost
    Artifact" → Enter → Quests; Archmage paper card (REAL row — its real
    <em> spell list rendered through the markdown sink); <em>Lightning
    Bolt</em> → SpellCard "3rd-level / Evocation / Sorcerer, Wizard"; Escape
    peels back to the monster, Escape again closes. Live (LAN-IP player):
    digest has NO GM views, "Goblin" → honest no-matches, "Fireball" → spell
    hits open the SpellCard; the palette's player load is maps + spells only.
  - NOT in v1 (recorded): hiddenViews (toolbelt) is IGNORED by the palette —
    it is a findability tool and hidden views still work; the <em> chain is
    mouse-only (keyboard users search the spell directly); arena campaigns
    drop arenaHidden views exactly like the sidebar.
  - DISCOVERABILITY (owner challenge "How will user know that ctrl+k exists?"
    → owner ruling 2027-01-01: guide + Help + select-screen, NO in-campaign
    chrome — the sidebar-slimming law holds): (1) docs/users-guide.md §19
    "Keyboard shortcuts / Everywhere" gains the Ctrl/⌘+K bullet (the Help
    drawer imports the guide raw, so it is searchable from the "?" button —
    drift-guarded by a pin); (2) HelpDrawer carries a STANDING hint box at
    the top ("Press Ctrl+K (or ⌘K) anytime to search and jump…"); (3) the
    campaign-SELECT screen carries the orientation line under its heading —
    the door is the orientation moment. 3 pins (HelpDrawer hint + guide
    drift guard + select-screen hint); live-proved all three faces.
  **P4-01b — spell-card merge (owner delegation 2027-01-01).** The owner flagged the
  character sheet's cast popup as "kind of a spell card itself" and delegated the
  keep-or-merge call. DECISION: MERGE — the popup embeds the shared `SpellCard` as
  its reference body (name/badges/meta/description/higher-levels/classes render
  ONCE, app-wide) and keeps its cast section (slots-remaining row, upcast selector,
  pact notice, metamagic, cast button) beside it: casting is what a reference card
  must never carry. Display-only `overrides` prop carries the popup's character-state
  quirks (CLA-322 Bonus Action, CLA-252 spectral school) — never the row. The card
  gained the two reference rows the casting surface was missing (casting ability,
  area) and the casting popup gained materials + higher-levels info casters need.
  Dead code deleted (SpellMeta, spellDescriptionHtml, .spell-detail-meta CSS).
  Pins: 3 new SpellCard merge pins + 11 popup pins re-pointed at the card markup
  (rendering/spellBreaker/ritualCast); 38,796/38,796 + lint 0 at the merge gate.

  **P4-01c — combat-card spell review door (owner 2027-01-01).** The GM asked whether
  a spell can be REVIEWED before casting while the MonsterCardModal is open; after
  the cost measurement (~100 chip-cast press sites) the owner chose the HYBRID card
  hub: a book icon at the end of each spell chip is the one click that opens the
  shared spell card (ReferenceCardOverlay, extracted from the palette into
  common/ — host-neutral classes) with a host-composed footer: **Cast Spell** (rides
  the chip's OWN cast closure — the legendary delegate included — disabled under the
  gate that keeps the chip unclickable) + **Close**. The chip body keeps casting
  directly (fast path + every existing pin byte-intact). findMonsterSpell moved to
  MonsterCardHelpers (ONE lookup for cast lane + review door); a name resolving in
  neither roster logs loudly and opens nothing. Gates: lint 0; 38,804/38,804;
  no-timers guard OK. Live: spawned an Archmage via Quick Monster Spawn (TV mode
  exited first — the GM toolbar hides there), 14 chips / 14 doors, door → card with
  Cast Spell/Close footer, Close pops with the modal underneath alive; QA spawns
  removed (HP-guard confirm accepted), board restored to the 14 PCs.

- [x] **P4-02** Cross-link names wherever they appear (log rows, tracker, sheets) into the
  palette/editors.

  **Implemented + verified 2027-01-01.** Owner ruling: OWNING-VIEW doors (the
  proven P3-03 law — one engine shared with Chronicle, GM-gated by handler).
  - LOG ROWS (the batch's substance): the row wrapper (LogEntryRenderer) is the
    ONE chokepoint — prose entries (narrative + recap) run the SAME honest-match
    transform (chronicleEntityLinks: exact, case-sensitive, word-boundary,
    one-lane-only; code spans/links protected) BEFORE the markdown sink, and the
    wrapper intercepts fragment-link clicks (the Chronicle ProseBeat delegation
    pattern). STRUCTURED fields door straight (no prose matching): encounter
    rows' names → Encounter Builder; narrative/recap session stamps + recap
    subjects → Sessions planner. One door idiom (`.log-entity-door`, the
    dashed-underline chip) for prose links and structured doors alike.
  - GM GATING by the handler (App passes onNavigate only on localhost): a
    player client fetches NO lanes (unit-pinned), renders NO links and NO doors,
    and sees plain ink — never dead doors (the Chronicle P3-03 law).
  - TRACKER / SHEETS (surveyed, honestly recorded): the tracker's name surfaces
    ALREADY door — creature-card avatars open the monster card modal (GM) or the
    PC sheet; the TV next-up rail is display-only by design (the TV lane carries
    no presses). The character sheet renders no unlinked entity-name prose
    (ally badges open the ally modal; the roster opens sheets). Nothing to add;
    recorded rather than fabricated.
  - Pins: 6 (Log.entity-links.test.jsx — prose door + click, session stamp door,
    encounter structured door, recap subject door, player zero-fetch-zero-link,
    ambiguous-name plain ink). Gates: lint 0; 38,810/38,810; no-timers guard OK.
  - Live (GM): the sandbox narrative row renders three doors (Marta Copperkettle /
    The Lost Artifact / Undermountain); the quest door lands on the Quests view;
    four encounter rows door to the builder. Live (LAN-IP player): 0 links, 0
    doors, plain prose.

  **P4-02b — human-readable log text (owner law 2027-01-01, same cycle).**
  "Logs should not show things like party_joined_initiative… Just separate
  english words. It is meant to be read by a human and not meant to look like
  code." Audited EVERY rendered log surface for code identifiers:
  - THE LEAK: the automation row's title fell back to the raw `automationType`
    key (`entry.name || entry.automationType`) — now humanized through the
    shared label formatter ('party_joined_initiative' → 'Party Joined
    Initiative'); an authored name still wins verbatim.
  - THE ROLL MODE BADGE: `(entry.mode).toUpperCase()` glued camel/snake mode
    values into identifiers ('bewitchingMagic' → 'BEWITCHINGMAGIC'). The badge
    CSS already uppercases visually, so the JS now renders the humanized label
    ('Bewitching Magic'); the hardcoded DISADVANTAGE/ADVANTAGE literals became
    title-case words for one idiom (TvRollPanel + LogRoll pins updated).
  - THE HUMANIZER ITSELF: `formatEntryTypeLabel` now splits camelCase/PascalCase
    humps BEFORE the separator split (owner law is casing-comprehensive), so
    'partyJoinedInitiative' reads 'Party Joined Initiative'; initialism
    correction (GM/AI) still applies. Single-word D&D ability abbreviations
    (STR save, WISDOM save) and player-authored names (FeyRanger) are words /
    names, not identifiers — left verbatim by design.
  - Verified clean surfaces: type labels + filter facets (already humanized),
    generic fallback rows, condition/encounter/loot/spell/travel rows (values
    are human text or single words), AI audit lines, music rows.
  - Pins: 5 humanizer pins (camel/Pascal/initialism-after-split) + 4
    AutomationEntry title-law pins; existing LogRoll/TvRoll badge pins moved to
    the title-case idiom. Gates: lint 0; 38,815/38,815; no-timers guard OK.
  - Live (GM log): automation titles read 'Party Joined Initiative' /
    'Manual Encounter Map Minted'; a per-label scan of every rendered log
    element finds ZERO snake_case and zero camelCase identifiers (the only
    camel-shaped text left is the player-named character 'FeyRanger').

  **P4-02c — the raw-JSON log row (owner report 2027-01-01, same law).**
  The owner reported a log row rendering as `{"type":"session-played",…}`.
  Two defects, one family:
  - THE ACCESSOR GAP: `getEntryText` read message/description/noteText/summary
    but NOT `text` — while two producer families carry their human line in
    `text`: the session-played milestone rows (Sessions.jsx / chronicleService
    documents `text` as THE field) and the info-lane attack-block rows
    (attackBlockers.js). The old documented precedence deliberately kept `text`
    out ("the info-lane text field stays out of the chain") — that prior
    decision is what painted the blob; the owner's log law supersedes it. The
    chain now ends `… summary → text` (every canonical field still wins).
  - THE JSON-EXCERPT FALLBACK: LogGenericEntry's `?? JSON.stringify(entry)`
    fallback dumped a raw code blob onto the human face whenever the accessor
    returned null — a direct violation of the law. Replaced with the honest
    human sentence "No readable description stored for this entry." The row
    itself stays visible (header + type label + this line), so nothing stored
    is invisible; the JSON dump is gone app-wide.
  - Pins migrated with the fix (no-legacy policy): the LogGeneric JSON-excerpt
    pin became the honest-sentence pin + a session-played `text` resolution
    pin; log-utils gained the trailing-slot precedence pin (both text-carrying
    families + canonical-fields-still-win). 2 new pins; 38,848/38,848 + lint 0.
  - Live (GM log): the reported row now reads "Session Played / 07:15:21 AM /
    Session "QA Loose Threads" marked as played"; a scan of every rendered log
    row finds ZERO `{"` blobs.

## Phase 5 — Learnability

- [x] **P5-01** In-context rules-as-written "why" lines on rolls/saves with citation → in-app

  **Implemented + verified 2027-01-01.** Owner scope ruling: ATTACKS + SAVES in
  v1; destination IN-APP (the Phase-4 reference-card law — dnd-tools has no
  per-rule deep links to cite into). Design: QUIET cited ink under the number
  it explains — no click affordance (the learnability point is that the rule is
  VISIBLE where the roll lands, not hidden).
  - `src/services/rules/rollWhy.js` — the pure registry + builder: one plain-
    English rules-as-written line per mechanic that ACTUALLY fired on this roll
    (base mechanic always; advantage/disadvantage and critical conditionally;
    the crit line is attack-surface-only), each with a book citation (section
    title only — never a page number, never an invented chapter). Unknown
    surface = loud console refusal + zero lines (never fabricate).
  - `RollWhyNotes` (common/) — the shared quiet display: muted small ink,
    book-open icon, italic citation; renders NOTHING for an absent/unknown
    surface. Scoped CSS.
  - Doors (three, one chokepoint per surface family):
    · ATTACK — `DiceRollResult`'s `AttackWhyNotes` sibling, gated to the d20
      attack-roll face (type 'd20' + rollType 'attack' — the staged DAMAGE
      face inherits rollType 'attack' but is type 'damage' and is out of v1
      scope; the isD20 half of the gate excludes it, pinned). Facts are the
      DISPLAYED truth: state.mode (the mode-selected face the total reads) and
      the crit flag CritNotices itself uses (a converted natural 20 IS a crit
      display). Covers every attack host (sheet popup, GM monster card).
    · SAVE — `SavePromptModal`'s result panel, carrying the RESULT's own mode.
    · CONCENTRATION SAVE — `ConcentrationPromptModal`'s result panel (Class C:
      the identical adjudicated shape extends to the identical instance).
      Death saves are NOT in the family (no ability modifier — the registry's
      saving-throw line would be false for them).
  - Pins: 11 builder + 5 component + 7 attack-door + 4 save-door + 4
    concentration-door (31). Gates: lint 0; 38,846/38,846; no-timers guard OK.
  - Live (GM): AasimarTest's Shortsword attack popup shows the base rule under
    "✓ HIT (23 vs AC 15)"; toggling Advantage adds the two-dice line with its
    citation (screenshots p501-attack-why.png / p501-attack-advantage.png).
    QA Goblin spawn removed (HP-guard confirm accepted), board restored to the
    14 PCs. Save/concentration doors verified by their harness pins (the same
    RollWhyNotes component live-proved on the attack surface).

- [x] **P5-02** Player "on your turn" guide (actions/bonus/reactions summary).

  **Implemented + verified 2027-01-01 — owner REVISED the placement mid-batch.**
  First build put a quiet expandable guide at the top of the sheet; the owner
  rejected it ("most players already know the basics … makes them scroll more
  to see the more important parts") and chose the subtle shape: click a sheet
  section heading (Actions / Bonus Actions / Reactions) and a popup explains
  that section AND how the three relate. The top-of-sheet draft was deleted
  uncommitted (five untracked draft files, owner-superseded before sign-off).
  - `src/services/rules/turnSections.js` — pure registry keyed by section:
    each section carries a what-it-is line AND a "How it relates" line (the
    owner's ask), each cited to a book section title verified to exist in BOTH
    rulesets ("Your Turn", "Bonus Actions", "Reactions") — never a page number.
  - `SectionGuide` (char-sheet/) — the sheet's own `.sectionHeader` markup,
    now clickable (heading OR a quiet question-mark cue button = the keyboard
    path), opening the shared Popup with the section's notes. The Popup
    carries the modal-family dismissal law (Escape / backdrop / ×) for free.
    Local open state only — display UI.
  - Mounted by swapping the three heading divs (CharActions / CharBonusActions
    / CharReactions) — the stats stay above the fold; the guide lives behind
    the heading the player is already looking at.
  - Pins: 4 registry (three sections, what-it-is + relation lines, both-books
    citation set, human-English law) + 5 component (heading bytes + cue
    button, popup opens from heading AND cue, citations, Escape dismissal).
    Gates: lint 0; 38,857/38,857; no-timers guard OK.
  - Live (sheet): the old top-of-sheet guide is gone (stats first); the
    Actions cue opens "Actions — how this section fits your turn" with the two
    cited lines; Escape closes (screenshot p502b-section-popup.png).

- [x] **P5-03** Empty-state upgrades (Sessions, Quests, Maps, campaign select).

  **Implemented + verified 2027-01-01 — surveyed first, upgraded only the
  weak faces (the P4-02 honest-survey precedent).**
  - SURVEY: Sessions + Quests ALREADY carry the compliant face (shared
    `.ct-empty-state` tier, icon, warm sentence naming the visible toolbar
    button — "No sessions yet. Click 'New Session'…") — recorded, nothing
    fabricated. The two weak faces were upgraded:
  - CAMPAIGN SELECT: the old copy told people to "create folders under
    ./public/campaigns" — dev-speak that is not an action anyone can take from
    the screen. Replaced with face-honest guidance: the GM face points at the
    create row above it ("Use the buttons above to create your first one — the
    seeded presets sit beside 'New Campaign'"); the visitor face names a
    joinable path ("nothing to join here — ask your GM … or wait for a link").
    `CampaignListArea` now takes `isLocalhost`; tier-matched scoped column CSS
    (icon over copy — the view root is not a `.ct-container`, so the global
    empty tier cannot reach it).
  - MAPS: the vague "Create one to get started" div upgraded to the same
    tier-matched column with icon + copy naming the create form that sits
    directly above it by its field label ("Use the 'New map name' field above").
  - Pins migrated with the change (no-legacy): the campaign-select empty pins
    (GM face + the error-lane negative) moved to the new copy, plus a NEW
    visitor-face pin (joinable path, no create door); the three Maps empty
    pins moved to the new copy. 1 new pin + 2 migrated faces; gates: lint 0;
    38,858/38,858; no-timers guard OK.
  - Live: HONEST NOTE — both upgraded faces are unreachable without destructive
    operations (zero campaigns = a fresh server; zero maps = deleting the whole
    sandbox map library), so they are verified by their component pins (both
    faces, both `isLocalhost` variants) rather than a live ride.
      No game timers; adjudication prompts wait indefinitely; single GM machine
      (no multi-tab GM-edit races to fix). Log text law (P4-02b): human English,
      no code identifiers, any casing. The plan file is the durable record —
      DELETE only when ALL batches complete (then confirm e2e rows landed).


## Out of scope

- Palette/identity overhaul (owner ruling: no palette change).
- Redesigning modals/sheets beyond hierarchy clarity.
- AI, enforcement, or rules-engine behavior changes.
- Production campaigns (`Frostfall`, `Testing G*`) — sandbox (`test-campaign`) only for rigs.

## Completion

When all batches are signed off, committed, and verified: delete this file from `.opencode/plans/`
(owner instruction), and confirm the e2e-explore coverage rows landed in `docs/app-exploration.md`.
