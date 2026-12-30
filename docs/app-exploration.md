# App Exploration Map

**Generation started 2026-12-29 — FRESHLY FOLDED (fold stamp 2026-12-29, e2e-implement-improvements run, post `254fb3f4f`).** Full prior map (generation 2026-12-09 + the post-fold runs — PEP 2026-12-10, feature records 2026-12-27/28, explore+improve 2026-12-29, 166 lines) archived at `docs/app-exploration-archive-2026-12-29.md` — grep-only reference. **FRESHLY-FOLDED WARNING: per-section details marked carried are NOT live-verified evidence — re-derive faces live; do not trust locators, DOM classes, copy bytes, or rig recipes from the archive without a live control leg.** Fold-gate record: backlog empty at fold, zero not-explored/shallow Coverage rows (all 4 deep, 2026-12-29 rebuild), 2 full explore cycles over the 2026-12-09 generation with fulfilled novelty claims (2026-12-10 PEP first descents; 2026-12-29 DUNGEONS-LANE + MAP-RESIZE first descents + the never-probed two-tab SSE convergence class).

## Priority Targets / Depth Seeds (deepen-first — all carried-unverified until a run-date re-derives them)

**DEEPEN-FIRST — never-explored surfaces (the largest untouched inventory; full coverage/testids/depth-seed blocks live at the archive tail):**
- **POST-FOLD FEATURE TAIL (added 2026-12-27 by git review; NONE explored):** WEATHER-SOUND, WALL-STYLES, ACTION-ECONOMY, MAP-SIDEBAR-LAYOUT, SETTLEMENT-CROWDING fix note, MINOR 2026-12-10 MAP FIXES (zoom limit + POI label screen-floor; river z-index over water), FIX-WAVE MODAL SURFACES (ColorSprayModal, SymbolTriggerModal/SymbolGlyphModal, temp-HP log rows, Hide/hidden lane), CATALOG-PICKER (2026-12-28).
- **DICE-3D (shipped 2026-12-12, NEVER explored — floor-eligible):** the full menu + rig notes + testids + the `tests/e2e/screenshots/dice-3d-2026-12/` matrix are the archive's DICE-3D block; the never-probed probe classes: re-roll while a die rests (pair↔single swap), log-row timing × settle (row only after the badge), asset-error face (route-abort a GLB → chip + Escape + zero log rows), the d100 00+0=100 face, view-switch persistence, phone drawer close, reduced-motion snap, resize re-projection.
- **encounter-map-bindings (live-verified 2026-12-28 by its dev run; the e2e-explore descent never happened):** the full seed list is the archived backlog bullet's `e2e-explore seeds:` block — hex drag hover-preview absence, marker label legibility at fit-zoom, the spent-marker face after a LIVE R7 proximity fire, marker menu × SSE mutation mid-open, repeat-placement re-fire loop, visitor × Reveal convergence, delete/start confirm CANCEL inertness, bind × encounter rename/DELETE dangling honesty, settlement building bind × hidden-building face, visitor × bind-modal refusal, a POI carrying BOTH quest + encounter bindings, indoor deploy × board-full/wall-cells, stamped-vs-unstamped token menu byte-identity, set-delete while combat is LIVE. (The confirm CTA is now unified at "Yes, Start" across the three doors — `d2d9e2ce3`.)
- **hex-crawl travel rework Phases 1 + 1.5–4 (code-complete + smoke-verified 2026-12-27; the e2e-explore descent never happened):** the full seed lists are the two archived backlog bullets — step-into-event/challenge pause+resume, Camp vs forced-march re-bake parity, End Travel + second-tab re-arm parity, route-advisor commit under manual stepping, center-on-party at fit zoom, the budget-exhausted banner, the lost-lane live face (believed marker + GM ghost + drift), placed-encounter live fire (placed_fired row + one-shot consume), the forage challenge modal face, ration banner transitions across camps, the water-context transport row, badge/preview parity at fit zoom, the pressure counter climb.
- **MAP-RESIZE + DUNGEONS-LANE not-ridden legs (first descents landed 2026-12-29; their archive blocks list the open legs):** hex faces (odd-amount refusal, worldAtlas lockout, journey gate, trail prune, seam terrain, settlement face, resize × mounted overlays) + the dungeons legs (two-GM-tab merge, arena-hidden quick-create, encounter links, POI-bind Dungeon section, GenerateDungeonModal).

**THIS-RUN TAIL (warm-up verify targets for the next cycle — the 2026-12-29 improve run's landed faces, unit-pinned + live-witnessed once each):**
- `bc5f698cd` + `d99098a58` improve — travel refusal rows: `event_accept_refused` + `enter_refused` (Class C family) render their own refusal-family labels + authored messages (the `note`→`message` prose path): verify both faces in the Log view on a travel-log pass.
- `dd29eebf1` improve — NarrationControl visible mode label (`shortLabel` + aria-live, both hosts): the tracker face lived once; the travel-panel LIVE face is unit-pin only (arming travel writes shared state) — descend it.
- `382092406` improve — dungeon anchor display-name labels + the dangling-anchor hint (unknown-is-not-dead gate): lived once in a sandbox; re-derive.
- `fd9f2ec49` improve — QMS bare-`Spawn` blank face (no dangling `×`): lived once (Escape zero-write); re-derive.
- `d2d9e2ce3` improve — Start-Encounter confirm CTA unified at "Yes, Start" ×3 hosts: indoor + settlement lived once; the hex host was NOT re-ridden (unchanged host, unit-pinned) — ride it.
- Observation (recorded, not dispatched): `chronicleService.js` `TRAVEL_ACTION_LABELS` chronicles refusal travel rows as "Travelled" (pre-existing, `route_refused` precedent) — a future travel-log pass candidate.
- The 2024 wizard background-pool fix (`ef51a9f33`) + playbook notes (`f9a431b0f`, incl. a SAVE-only gate residual) landed pre-fold; the live wizard pool-validation faces have had no e2e-explore descent this generation — ride them.

**PROMOTED from med Coverage rows (deepen these):**
- Campaign select seam + origin gating — LAN-visitor freshly SELECTING the campaign (landing face, view-census) never ridden live.
- Log view + SSE fan-out — client fan-out timing/tear classes (the server POST/persistence lane is deep): mid-action reload while rows stream; high-volume fan-out burst.
- MonsterCardModal avatar lane — no-target refusal face *(carried)*; delegated-controller × card dwell while GM clears (partial legs lived BN/BF — the specific pair un-ridden).

**SURVIVING SEEDS from the outgoing generation (carried — unverified):**
- Zone-clock UNMARKED-clock round-seam MATURITY leg (30 mounted round-wraps; survival at all three sweep seams lived, count-maturity never mounted).
- AoV RE-CAST popup copy census: does the free commit surface a `Free Cast — no spell slot consumed` line? (behaviorally proven free; line presence unconfirmed run CL).
- Mass-heal over-cap hostile leg: select 7 targets in the 6-cap MCW picker (gate face untested).
- Live unpaid-REFUSAL face (`picker-unpaid-refusal`) on a NON-area `createConfirmHandler` host (Hold Person/Bane family) — wire-drain mid-dwell, probe-gated (store-probe recipe in playbook).
- `Out of range` distance-badge face in `CreatureSelectionModal` (needs range < token distance on a big board).
- Milestone-mode level-up handoff via the actual sheet Level/XP modal (banner door lived via change-data trigger; the milestone UI face never ridden).
- Other ~36 SP-127 `SIMPLE_SPELL_SPECS` picker lanes (only the AoV/HW/MCW/ward families deep).
- `prismatic_spray` flagged-spec; Banishment/Compulsion/Dominate/CrownOfMadness/Imprisonment on `createAutoResolvedSave`; True Polymorph unpaid leg + CLA-252 SPENT-grant + Warlock fallback ladder + Shadow Touched + Archdruid + Wild Companion + Moonlight Step te REMOVAL; Quests planner Show-more clamp *(all long carries)*.

**NEVER-PAIRED surface × probe-class tuples (the floor menu has no live face for any of these):**
- MCW multi-select picker × mid-dwell remote-heal drain race (a second tab heals the dwelled targets to full → vacancy cues flip live; two-tab race class never applied to the multi-select host).
- MCW picker × reload-mid-commit tear (the reload-tear class lived on planner POSTs and single-target heals, never on the multi-target heal ledger).
- 2024 background ASI default seed × draft-residue lane: `_background_abilities_` scratch bytes vs the NEW ranked default (stored-adopt path vs fresh-seed path after `23685cee8`).
- LAN-visitor × multi-client SSE fan-out on the Log view while a campaign select is mid-flight.
- Ability-advice lane × full 2024 QUICK BUILD Save-to-disk byte census (advice/quick-build faces lived; a saved 2024 quick-build's `backgroundIncrease` bytes never disk-censused).
- Split-party AWAY members × encounter-join producers: does the `Party joined initiative (N members)` count include away heroes (owner-intent seed), and are away heroes selectable in the EB join?
- Split Party × Mass-heal picker: an away hero in a heal-picker candidate list (re-anchor vs absence face).
- Fog-of-war `revealed` × mid-action reload on the INDOOR board (the tear class never applied to fog painting).
- Dual-ruleset board (5e + 2024 characters co-present) × Admin clear round trip.

**Blocked / parked context (do not re-ride):**
- `travel-fatigue` homebrew rule (`public/data/homebrew/rules.json`, `8b1fbe7d1`) — parked DATA with zero producers/consumers in src/+server/; nothing to ride until enforcement ships. Not a bug, not a coverage row.
- Roadmap funnel: `.opencode/plans/` open `bug-*.md` was ZERO at fold (re-verified 2026-12-29; the 2026-12-29 wizard-defect filing was fixed pre-fold, `ef51a9f33`).

### Owner-gated carries (do not ride without a ruling)
- Spare-the-Dying MONSTER accept face; AI Refine SUCCESS legs (probe `http://localhost:8000/v1/models` first); advisory round-wrap sweep survival; targetName-only GATE-row stamp (PT#2); Faithful Hound bite; Tasha's subset handlers; Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; TravelPanel "Next hex" label-vs-current-hex semantics at `pathIndex 0`; sub-level-3 2024 Major forcing; join-disclosure `(N members)` count with members AWAY (owner-intent — ride the count face, do not judge correctness without a ruling).

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->