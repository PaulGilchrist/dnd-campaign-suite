# Size-aware monster token avatars (owner request 2026-12-31)

## The rule

When a monster (or NPC) token is placed on a map, its avatar is sized from the
creature's D&D size:

| Size       | Cells per edge |
|------------|----------------|
| Tiny       | 0.5            |
| Small      | 1              |
| Medium     | 1              |
| Large      | 2              |
| Huge       | 3              |
| Gargantuan | 4              |

The avatar is larger in ALL THREE dimensions (the 3D surface reflects height
too); the 2D surface reflects width × height only.

## Architecture: render-time derivation (ONE mechanism, every lane)

Size is NOT stamped onto token rows at placement. It is derived at render time
from the bestiary (`public/data/monsters.json` `size` field) by the token's
name, using the SAME name→bestiary association the "View Stats" lane already
uses (Map.jsx `handleViewStats`: strip a trailing " N", case-insensitive
match). Why:

- Covers EVERY placement lane with one rule: encounter deploy, palette NPC
  drops, AI-Dress tokens (server lane needs no change), hex-staging/playtest
  tokens, and every EXISTING saved token (Frostfall et al. render correctly
  with zero migration — production data is never touched).
- Renames keep their size (the resolver re-reads the bestiary each render).
- No second source of truth: monsters.json stays the only size authority.

Unknown size (custom NPC "Bob", the generic palette NPC row, a name the
bestiary doesn't know) → **1 cell**: the app's historical token shape and the
documented UNKNOWN_SIZE_SPAN_CELLS product default — a defined value for a
defined case, not a fabricated fallback.

## New module: `src/services/maps/tokenSize.js` (pure, zero I/O)

- `SIZE_CELL_SPANS` — the ladder above (keys lowercased).
- `UNKNOWN_SIZE_SPAN_CELLS = 1`.
- `TOKEN_DISC_RADIUS = 20` — the shared 1-cell token disc radius (SVG/world
  units): 2D PlacedItems disc, TokenStatusIndicators ring/chip anchor, 3D body.
- `resolveMonsterSize(name, monsters)` — strip trailing " N" (`\s+\d+$`),
  case-insensitive bestiary name match → size string or null.
- `spanFromSizeString(size)` — case-insensitive ("large" == "Large"); parses
  multi-size strings ("Medium or Small" → max span of the listed sizes — both
  are 1, so the answer is 1 either way); unknown → UNKNOWN_SIZE_SPAN_CELLS.
- `tokenSpanCells(item, monsters)` — npc/monster rows resolve; everything else
  and every unknown → 1. Never returns undefined.
- `tokenAnchorOffsetPx(span)` — `(span - 1) * CELL_SIZE / 2`. The avatar's
  footprint box is anchored at the token's anchor cell extending right/down
  (the wide-prop idiom: `x = gridX * CELL_SIZE`), so the disc centre sits at
  `gridCenter + offset`. span 1 → 0 (byte-identical to today). span 0.5 → the
  centre lands in the cell's top-left quadrant half.

## Consumers (each gets a `monsters` prop, default `[]`)

1. **2D `PlacedItems.jsx` renderCreature** — every geometry scales by
   `span = tokenSpanCells(item, monsters)`, `r = TOKEN_DISC_RADIUS * span`,
   centre = gridCenter + anchor offset:
   - disc r → r; clipPath r → r; image 36 → 36×span (centred on r)
   - initial/skull fontSize 16 → 16×span
   - name label y → `cy + Math.max(r * 0.8, 16)` (1-cell → cy+16, byte-identical;
     Tiny → just below the disc; big discs → inside the lower disc). Font stays
     the CSS 14px (chrome, not avatar).
   - armed badge corner → `cx + r*0.7, cy - r*0.7` (1-cell → +14/-14, identical)
   - hidden ring r+4; drag highlight r+4; hit rect side 2r (stacked circle r)
   - span 1 ⇒ EVERY value byte-identical to today (all existing tests stay green).
2. **`TokenStatusLayer.jsx` / `TokenStatusIndicators.jsx`** — rows resolve the
   token's span; ring radius → `TOKEN_CONDITION_RING_RADIUS * span` (1 → 24);
   chip Y → `cy + (CELL_SIZE/2) * span + CHIP_RADIUS` (1 → cy+28); row centre
   gets the same anchor offset as the disc.
3. **3D `map3dScene.js`** — `buildMap` payload gains `monsters`;
   `_makeToken(name, color, stroke, spanCells = 1)` scales body cylinder
   (r 20→20s, h 24→24s, y 12→12s), ring (18/20→×s), footprint frame
   (outer half → CELL×s/2 − inset), monogram (44→44s, y 46→46s), label y
   (76→76s), avatar sprite (44→44s, y 46→46s via `token.userData.spanCells`).
   Group position gains the anchor offset (world units == 2D px). Player lane
   (`updateTokens`) keeps the default span 1 — PCs are out of this request's
   scope. `_buildNpcs` + `_buildLastKnownTokens` resolve spans from `monsters`.
4. **Selection chrome** — `MapSelectionLayers.jsx` + `selectionBounds.js`:
   - `SelectedItemHighlights`: creature rows → w/h = CELL_SIZE × span at the
     anchor cell (matches the avatar box exactly); props keep the wide logic.
   - `getSelectionBounds(..., monsters = [])`: creature rows extend the bounds
     by `ceil(span) - 1` cells right/down (0.5/1 → 0; 2 → 1; 3 → 2; 4 → 3) so
     SelectionOutline + MovePreview hug the avatar box.
5. **`Map.jsx`** — passes `monsters={monstersLoaded}` (already loaded for View
   Stats) to PlacedItems, Map3D, TokenStatusLayer, SelectionOutline,
   MovePreview, SelectedItemHighlights. `Map3D.jsx` forwards it into the
   buildMap payload + dep list (async bestiary arrival re-builds once — the
   npcImages precedent).

## Out of scope (reported, not built)

- Occupancy/collision/movement: deploy still clusters one token per anchor
  cell; Large+ avatars may visually overlap neighbours (avatar size only, per
  the request). Movement/LOS/range read anchor cells — unchanged.
- Player/PC tokens (Players.jsx / 3D updateTokens) stay 1 cell.
- The hex map surface itself renders no creature tokens (hex staging mints
  INDOOR maps that render through these lanes).

## Data anomalies recorded (Data Authority — public/data edits need owner ruling)

Recorded in `.opencode/plans/test-maintain-bugs.md`:
- `gas-spore` carries `size: "large"` (lowercase — every other row is title
  case; book check owed: SRD Gas Spore is Small). Resolver normalises case so
  it renders 2 cells until the data ruling lands.
- 10 templates carry `size: "Medium or Small"` (Bandit, Assassin, Archmage…) —
  both spans are 1 cell, so the multi-size parse is unambiguous in practice.

## Tests

- NEW `src/services/maps/tokenSize.test.js` — ladder, suffix strip, case
  normalisation, multi-size parse, unknown → 1, non-creature → 1, anchor
  offset (span 1 → 0).
- NEW span-geometry tests: PlacedItems (tiny/large disc + hit + name y;
  span-1 byte-identity), TokenStatusLayer (ring/chip scale), map3dScene
  (footprint half-width per span; player token unchanged), selectionBounds
  (extension per span; props untouched).
- Existing suites must pass UNCHANGED (unknown size → 1 cell → identical
  geometry everywhere).

## Verification

- `npm run lint` (zero warnings) + targeted vitest files, then ONE full
  `npm run test:run`.
- Playwright browser verification on **test-campaign** (the only writable
  campaign): build+save an encounter with Tiny/Large/Huge/Gargantuan monsters,
  deploy onto a test-campaign indoor map, verify 2D avatars + chips +
  selection + drag, flip to 3D, screenshot each. Check console for errors.
- Hand the feature to the project's `e2e-explore` command's next run (record
  in its exploration tracking).

## Follow-on triage (Defect Class Charter — decided at filing, 2026-12-31)

Every follow-on this work disclosed, triaged per the standing charter
(default-to-self-adjudication; (B) is a last resort):

1. **`gas-spore` lowercase `size: "large"`** → **(A) Class B — LANDED same
   session.** Initially filed to (B), then the book layer was EXHAUSTED before
   ruling (charter: (B) only when book+data+code+precedents are all exhausted):
   independent sources quoting MM-2014 p.138 (the page the row cites) agree the
   Gas Spore is a **Large** plant (identical AC 5 / HP 1 (1d10-4) stat line);
   the 2024 revision is Large too; the lone "Small" source was AI-spam with
   fabricated stats. The VALUE was correct — only the case was objectively
   wrong → markers-only 1-line fix + JSON-validity + diff evidence, recorded in
   `.opencode/plans/test-maintain-bugs.md` section B. No migration (sizes
   resolve from the live bestiary at render time).
2. **Settlement-map surface left 1-cell** → **(C) close-as-by-design (scope
   exclusion, recorded).** The settlement lane carries its own landed scale
   design (`SettlementTokenLayer` 60%-of-cell discs — "a settlement cell is
   bigger than a creature", `TOKEN_SCALE` in settlementConfig). The request
   targets battle-map placement; applying the battle-map ladder there would
   contradict the settled settlement scale language and would be a
   feature-sized build. If the owner wants settlement tokens sized too, that is
   a new request — nothing is blocked on it.
3. **Occupancy / collision / movement stay anchor-cell** → **(C)
   informational.** The request is explicitly avatar SIZE ("the avatar is
   larger"); deploy clustering, movement, LOS and range all keep the landed
   anchor-cell laws (unchanged). A sized-token OCCUPANCY feature would be a
   feature-sized build — presented in the final report as a candidate, never
   parked as owner work.
4. **Player/PC tokens stay 1 cell** → **(C) informational.** The request says
   "monsters"; the PC lane (Players.jsx / 3D `updateTokens`) keeps the default
   span. Same candidate status as #3 if the owner ever wants PC sizing.
5. **View Stats / Rename rows are npc-type-only** (monster-type tokens —
   encounter deploy, AI-Dress — get no stats/rename row) → **(C)
   close-as-by-design.** Verified in `ItemContextMenu.jsx:62-85` + the :118
   comment: the npc-only shape is documented, deliberate, and PRE-EXISTING
   (the menu-height dead-else reclaim landed on that premise). This feature's
   resolver is menu-independent (it sizes any creature row), so nothing here
   depends on or contradicts the gate. A future QA descent ruling monster
   tokens SHOULD get View Stats would be a new specific filing, not a carried
   defect.
6. **`"Medium or Small"` template rows (Bandit/Assassin/Archmage…)** → **(C)
   book-true, not a defect.** The templates genuinely carry dual sizes; both
   spans are 1 cell, and `spanFromSizeString` parses them deterministically
   (largest listed span). No data action.