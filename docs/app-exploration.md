# App Exploration Map

**Generation started 2026-12-09 — FRESHLY FOLDED (fold stamp 2026-12-09, e2e-improve run, post `23685cee8`).** Full prior map (generation 2026-12-04, runs BS→CL + four improve/fix runs, 304 lines) archived at `docs/app-exploration-archive-2026-12-09.md` — grep-only reference. **FRESHLY-FOLDED WARNING: per-section details marked carried are NOT live-verified evidence — re-derive faces live; do not trust locators, DOM classes, copy bytes, or rig recipes from the archive without a live control leg.** Fold-gate record: backlog empty at fold, zero not-explored/shallow Coverage rows, 14+ full explore cycles over the 2026-12-04 generation with fulfilled novelty claims.

## Priority Targets / Depth Seeds (deepen-first — all carried-unverified until a run-date re-derives them)

**THIS-RUN TAIL (warm-up verify targets for the next cycle):**
- `280585bf2` improve — MCW picker now passes `liveHp`+`fullHpCue` to `CreatureSelectionModal` (live `Name 50/103 HP (49%)` rows, `At full HP` cue, Dead gate + `partitionDeadLast`, bucket-live `LiveHpPickerRow`): improve-VERIFY the faces live (the subagent rode them once; treat as unverified per fold law). Pair with the MCW over-cap leg below.
- `23685cee8` improve — 2024 background ASI default now seeds **+2 top / +1 second / +0 third** from the shared `abilityAdvice.js` `rankByClassPriority`/`defaultBackgroundAssignments`; advice note reworded to the 3-point rule (unknown class → flat +1/+1/+1): improve-VERIFY a 2024 custom draft live + a 5e draft byte-unchanged.
- **NEW DEFECT, not yet filed as `bug-*.md` (file it next cycle):** `CharacterCreationWizard.jsx:351` destructures `backgroundValidationWarnings` from `useWizardBackgroundAbility`, which never returns it → the LIVE wizard path renders with `[]`: over-assigning the 2024 background pool past 3 points shows NO in-step warning, and the hook's `isValid` is unconsumed, so **Save is not gated on the 3-point pool either** (the max-3 law is unit-pinned only on the standalone face). Verify the live face, then file.

**PROMOTED from med Coverage rows (deepen these):**
- Campaign select seam + origin gating — LAN-visitor freshly SELECTING the campaign (landing face, view-census) never ridden live.
- Log view + SSE fan-out — client fan-out timing/tear classes (the server POST/persistence lane is deep): mid-action reload while rows stream; high-volume fan-out burst.
- MonsterCardModal avatar lane — no-target refusal face *(carried)*; delegated-controller × card dwell while GM clears (partial legs lived BN/BF — the specific pair un-ridden).

**MAP-VISUAL-POLISH completion depth seeds (appended 2026-12-09 — plan closed, steps 1–14):**
- New POI types × road connectability: the eight Phase-3 ids (bridge, cavern, farm, monolith, outpost, portal, ruins, shipwreck) through `isRoadConnectable` + the road tool — pre-Phase-3 only city/settlement were the connectable pair; the new types' refusal/success faces were never ridden.
- 3D phone perf: bounded FPS sample (rAF count over a fixed window) on a 150-row hex board AND a 60×60 indoor board at 390px width — the Phase 2 performance budget was documented, never measured on phone class.
- Theme regression on new textures: light-theme faces over the four floor styles + the sixteen POI sprites + class rings (both themes × both map types).
- Reduced-motion leg: weather particles + hex-3D ribbons/domes under `prefers-reduced-motion` (the no-timers guard pins timers, not motion).
- Testids/locators: new POI types mount `#poi-<type>` symbols (HexMap defs + POIPanel icons); the before/after screenshot matrix lives at `tests/e2e/screenshots/visual-audit-2026-12/` (git-ignored; `01`–`41` audit era, `50`–`81` Phase 1, `90`–`99` Phases 2–3) — re-shoot per the plan's verification matrix if the owner wants a fresh pass.

**TRAVEL-NARRATION completion depth seeds (appended 2026-12-09/10 — plan closed, travel-narration.md):**
- Coverage: spoken travel narration rides the SAME per-client lane as combat narration (NarrationProvider above the view outlet; one global mode shared by the initiative tracker and the travel panel's `NarrationControl scope='travel'`). Travel log rows (HexMap `logTravel`) are READ-only seams; density law = terrain change or every 3rd plain advance (TRAVEL_ADVANCE_EVERY), counts seams never clocks. `route`/`challenge` descriptor kinds are stubs awaiting the route-choices / events-expansion plans.
- `travel-narration-control` / `travel-narration-mode-<mode>` / `narration-ai-off-face` testids on the travel-panel control (combat scope ships none). Screenshot matrix: `tests/e2e/screenshots/travel-narration-2026-12/` (01 dark desktop, 02 dark phone, 03 light desktop, 04 light phone — the travel panel is theme-agnostic dark chrome, so the control carries a `.travel-panel` token override).
- Depth seeds: narration × view-switch mid-line (provider persistence across tracker ⇄ map); AI-on × engine-down fallback ladder (Kokoro 502 ⇒ per-line OS voice speaks the SAME resolved AI line); density law at camp seam (camp restarts the march count; arrival reseeds the bag FRESH); two clients, independent modes (per-client localStorage pref — the LAN-visitor isolated-context tab rode default-off); mode-cycle reseed (switching modes recreates the travel seam closure — the first advance after re-enable speaks a fresh terrain-entry line, the LIVE-FRAMES-ONLY analog); map-deactivate retire (`map-activate` frame with `activeMap: null` cancels pending + reseeds); event-hex cadence (advance_with_event speaks the event and does NOT count toward the every-3rd law).

**TRAVEL-ROUTE-CHOICES completion depth seeds (appended 2026-12-10 — plan closed, travel-route-choices.md):**
- Coverage: journey route choices — the GM's destination click on an outdoor map opens a picker of 2–3 seeded corridors (Direct fewest-hexes / Wary hazard-averse / Alternative penalised-variant, >70%-of-own-hexes dedupe; one survivor auto-commits), each with a seeded name, 1–5 danger stars, a challenge archetype and 1–2 knowledge hooks (GM rolls on behalf, logged `knowledge_check` group check, one roll per hook). The committed route rides the `travel-route` change-data key (identity only — the hexes ARE `travel-path`), renders as a read-only card on every origin, biases the wander-event roll (`routeMod` in the shared `eventChanceBreakdown` + type-weight multipliers), and speaks through the narration lane's pre-built `route` stub at commit (`route_committed` log row). Feature gate: campaign-meta `journeyChoices` (default ON; off = today's single-path commit + stale-identity retire). Visitor destination clicks with the gate ON are a named refusal (`route_refused` row).
- Testids: `travel-route-picker`, `travel-route-option-<id>`, `travel-route-line-<id>`, `travel-route-card`, `travel-knowledge-hook-<ability>`, `journey-choices-toggle` (sidebar toolbelt dialog). Screenshot matrix: `tests/e2e/screenshots/travel-route-choices-2026-12/` (01 dark overview, 02 dark zoom, 03 committed dark, 04 light, 05 phone 390px).
- Depth seeds: *adjacent A/B → single-route dedupe edge* (one survivor auto-commits, no picker — the depth seed the plan named); *knowledge roll × two-tab GM* (the one-roll-per-hook stamp racing itself across tabs); *committed-route SSE to a just-joined visitor* (the read-only card converging on a boot that never saw the picker); *feature-off re-plan over a committed route* (the retire lane: DELETE + skipSync park + value-aware exit probe — a parked null must never re-mint a DELETE); *journeyChallenge slot × danger-4 commit* (the interior mid-hex slot riding change-data for the events-expansion plan); *candidate labels at extreme zoom* (the measured-CTM constant-on-screen law — jsdom fallback face vs live letterboxed scale); *picker open across view switches* (candidates are ephemeral per-client state — switching views drops them, the committed trip does not).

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
- Roadmap funnel: `.opencode/plans/` open `bug-*.md` was ZERO at fold.

### Owner-gated carries (do not ride without a ruling)
- Spare-the-Dying MONSTER accept face; AI Refine SUCCESS legs (probe `http://localhost:8000/v1/models` first); advisory round-wrap sweep survival; targetName-only GATE-row stamp (PT#2); Faithful Hound bite; Tasha's subset handlers; Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; TravelPanel "Next hex" label-vs-current-hex semantics at `pathIndex 0`; sub-level-3 2024 Major forcing; join-disclosure `(N members)` count with members AWAY (owner-intent — ride the count face, do not judge correctness without a ruling).

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->
- 2026-12-10 (travel-route-choices ride): `event_accept_refused` travel rows have no `TRAVEL_ACTION_CONFIG` entry, so the visitor-origin combat-accept refusal renders under the advance config's "Advanced to" label — the row's own `refusal: 'gm-only'` byte never reaches the screen. The route lane's three new actions shipped with entries (`route_committed` / `knowledge_check` / `route_refused`); the pre-existing refusal row is the odd one out. Small copy/config fix when a travel-log pass happens.
