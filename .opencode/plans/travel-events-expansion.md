# Plan: Travel Events Expansion — challenges, puzzles, and non-repeating encounters

**Status:** shipped 2026-12-10 · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 3 of 6

## Goal

Turn wander events from flavor-text popups into **real, varied encounters with mechanics** — puzzles/skill challenges, chases, social encounters, and set-piece hazards — resolved interactively, **never repeated within a campaign**, and complete with AI **off**.

Key design law: **one mechanic, many skins.** Every new event class funnels through a single *skill-challenge* template (approaches → ability checks → success/failure tally → outcome). Chases, puzzles, social stands, and hazards are themed skins of that template, which keeps the codebase small and the content pool easy to grow and re-skin.

## Owner rulings (2026-12-09)

1. Interactive resolution preferred: **players choose approaches and roll checks from their own devices** ("the former if possible") — acknowledged as the harder path; this plan phases it.
2. Uniqueness matters: enough pre-generated content that nothing repeats in a campaign, or dynamic re-skinning that makes repeats feel new.

## Current state (grounded 2026-12-09)

- 6 event types (combat/discovery/hazard/npc/weatherChange/navigation); `TERRAIN_EVENT_TABLES` ≈ 9 static rows per terrain in `src/services/campaign/randomEventService.js`; roll = frequency + terrain + weather mods (`eventChanceBreakdown`).
- `EventDialog.jsx` (130 lines): Accept / Skip / Re-roll (3 per day). Non-combat accepts are **advisory-only** (log rows); combat accept may seed initiative (auto-encounters).
- Travel interrupts ride the shared `travel-pendingEvent` runtime key (one at a time); visitor combat-accept is refused at the handler (`HexMap.visitor-event-accept.test.jsx`).
- Logged-roll lanes exist per character (`useLoggedDiceRoll*`); adjudication prompts wait indefinitely (no-timers law) — a perfect fit for challenges.
- No rations/supplies system exists; travel state expresses time (budget), exhaustion, HP, encounter modifiers.

### Current-state refresh (grounded 2026-12-10 — travel-route-choices SHIPPED, program item 2)

The route-choices plan landed before this one; its seams are the interlocks this plan consumes:

- `travel-route` change-data key (committed shape `{ id, name, archetype, danger, knowledge[],
  journeyChallenge }`; the hexes ARE `travel-path` — identity only in the key). `journeyChallenge`
  is FILLED by the route generator for danger ≥ 4 routes — `{ hex: { col, row } }` (interior
  mid-route hex) or null — so the set-piece slot exists and waits for this plan's producer
  machinery; the archetype-knowledge promise hook ("first journey challenge starts with 1 success")
  is one of the expressible effects in §1 and should honor it where the slot fires.
- Archetype-biased pools: `randomEventService` takes an optional `routeArchetype` — a `routeMod`
  leg in `eventChanceBreakdown` (the TravelPanel Events row attributes it) + `eventWeights` type
  multipliers in `generateRandomEvent`. The committed archetype rides `travel-route.archetype`
  (useTravelManagement synced `travelRoute`); challenge/event pools biased by route read exactly
  those two fields.
- Narration: the `route` stub's seam shipped (the `route_committed` log row speaks through the
  route descriptor). The `challenge` stub (phases `opened`/`resolved` + `title`; server validator +
  prompt facts + client template already exist) is STILL a stub awaiting this plan's seam — wire
  the log row into `travelNarrationStep` the same way; do not reshape the stub.
- Key-lifecycle law for the new keys (`travel-activeChallenge`, `travel-eventsUsed`): trip-scoped
  keys retire PROBE-FIRST on both trip exits (`removeCompletedTripKeys`); the route probe is
  VALUE-aware (a parked null never re-mints a DELETE); a plain plan commit (feature-off face)
  retires identity via DELETE + skipSync park.
- Roll/log honesty patterns: group checks roll through the canonical dice lane (`rollD20`) with one
  roll per hook/attempt; new travel actions need a `TRAVEL_ACTION_CONFIG` entry and author their
  own canonical `message` (LogTravelEntry renders it); travel log rows stay READ-only narration
  seams.
- Testids in place from item 2: `travel-route-picker`, `travel-route-option-<id>`,
  `travel-route-line-<id>`, `travel-route-card`, `travel-knowledge-hook-<ability>`,
  `journey-choices-toggle`.

## Design

### 1. The skill-challenge mechanic (the one mechanic)

Challenge content shape:

```
{ id, title, description, kind: 'puzzle'|'chase'|'social'|'hazard'|'setpiece',
  approaches: [ { label, ability, dc, successText, failureText } ],  // 2–4
  successesNeeded, failuresAllowed,
  onSuccess: { effects }, onPartial: { effects }, onFail: { effects } }
```

- **Resolution flow:** challenge state rides a new shared key `travel-activeChallenge` (same one-interrupt-at-a-time seam as `travel-pendingEvent`). Modal renders on **every device**: title/description, approach buttons (ability + DC visible), live success/failure tally, who rolled what.
- **Who rolls:** any party member may attempt an available approach **from their own device** — their character, their bonus, through the existing logged-roll lane (server-first, SSE-synced tally). Each approach is usable **once per character per challenge** (anti-spam; the approach button shows who already tried).
- **Resolution:** at `successesNeeded` successes or `failuresAllowed` failures (or all approaches exhausted) → outcome effects apply + log row. The GM always has an adjudicate/override affordance. The challenge **waits indefinitely** — no timers, no auto-resolve (adjudication-prompt law).
- **Expressible effects only (no new subsystems):** time loss (budget accrual bump), exhaustion ±, HP via the existing damage/heal lanes, encounter-mod shift for the next N hexes, re-roll grant, and the Plan-1 promise hook ("first journey challenge starts with 1 success").
- **Phase 1 (must-have):** GM-driven — GM opens the challenge, party members roll approaches from their devices, GM confirms outcome. **Phase 2 (stretch):** fully automatic tally resolution. Phase 1 ships first so the mechanic is proven before automation.

### 2. Content pools (AI-off complete)

- New data files: `public/data/travel-challenges.json` (target 8–12 per terrain × kind tags) and an expanded `public/data/travel-events.json` whose rows may reference a challenge id (puzzle/chase/social/setpiece entries join the existing combat/discovery/hazard/npc/weather/navigation types).
- Owner-reviewed authored content; templates written once, themed per terrain.

### 3. Non-repetition law

- Per-campaign ledger: new runtime key `travel-eventsUsed` (array of event/challenge ids). The picker filters used ids out.
- **Re-skin pass:** when the unused pool for a terrain runs thin/empty, a deterministic seeded re-skin (name/detail substitution from the existing name tables) makes the event feel new; ledger records the re-skinned instance.
- Optional AI re-skin (stretch, owner gate): when `aiConfigLive`, the local model may re-flavor prose only — mechanics/DCs fixed; rides the same ephemeral-law pattern as `/ai/narrate` (zero log rows, zero state writes from the AI).

### 4. GM "Provoke Event" affordance

- TravelPanel (localhost-only) gains a **Provoke Event** button: forces one event roll now (bypasses frequency), respecting the dedupe ledger. Serves both GM agency (spotlight a challenge at a dramatic moment) and QA testability (today there is no way to force an event).

### 5. Visitor law

- Visitors may roll their own approach checks (their character lane — already origin-blind). Challenge state writes are shared-runtime-store by design. Combat-accept remains GM-gated exactly as today.

## Data & state

- New runtime keys: `travel-activeChallenge` (object|null), `travel-eventsUsed` (array). Both campaign-scoped change-data; cleared on trip end / camp where the existing trip keys clear.
- New data files: `public/data/travel-challenges.json`, `public/data/travel-events.json`.
- No map-document shape change → no cold migration.

## Authority & laws

- **No game timers** — challenges wait forever; all rolls are event-driven.
- Every roll/outcome logs (dice lane + `travel/event_*` family); SSE syncs the tally to all devices.
- No-legacy: new keys only; existing event types keep their exact behavior (the expansion adds types, it does not rewrite the six).
- All live verification inside `test-campaign` only.

## Verification (Playwright — mandatory, live)

1. `test-campaign`: outdoor map, Frequent events, **Provoke Event** → a challenge-type event renders the challenge modal (not the old accept/skip dialog).
2. Two devices (GM + LAN visitor): each rolls a different approach; tally syncs live; approach-once-per-character gate enforced (second attempt refused with a reason).
3. Drive to success threshold and to failure threshold (two runs): outcome effects apply (budget/exhaustion/HP as authored) + log rows.
4. Ledger: trigger the same terrain pool repeatedly → no id repeats; force pool exhaustion → re-skin leg produces a visibly re-flavored event.
5. Reload mid-challenge → tally + used-approaches state intact (shared key, no local state).
6. Combat events still behave exactly as today (regression): accept seeds initiative under auto-encounters; visitor accept still refused.
7. Screenshot matrix: challenge modal × {dark, light} × phone width; tally legibility.
8. `npm run lint` + `npm run test:run` + no-timers guard clean.

### Live-verification baseline (verified 2026-12-10, test-campaign)

- test-campaign rests clean: travel inactive (all trip keys retired), journeyChoices gate ON, event
  frequency default (normal — the key is absent), theme dark, per-client narration mode off;
  icewind-dale ACTIVE with the party marker at (80,87) (beach row).
- LAN-visitor tabs ride `http://192.168.0.44:5173` in an isolated browser context (the visitor
  origin honestly reports non-localhost; the visitor "Map" nav label is singular by design).
- Headless Chromium ships a NATIVE speechSynthesis — stub narration audio with
  `Object.defineProperty(window, 'speechSynthesis', …)` before any narration ride.
- The travel panel is theme-agnostic DARK chrome: anything rendered inside it needs dark literals
  (NarrationControl.css `.travel-panel` override law). SVG text/strokes on the hex board must
  measure the live CTM for constant on-screen size (TravelRouteCandidatesLayer law — the
  letterboxed viewBox breaks inverse-zoom formulas; jsdom has no getScreenCTM, keep the fallback
  face).
- ESLint 9's complexity rule counts EVERY default parameter value toward the function's complexity;
  TravelPanel and HexMap sit at their ceilings — new props on capped components get no defaults,
  with guards inside hoisted components.
- Express does NOT watch `server/` — restart the nohup dev server after server-side edits; Vite
  hot-reloads `src/`. Screenshot evidence lives in `tests/e2e/screenshots/<plan>-2026-12/`
  (git-ignored); `travel-route-choices-2026-12/` (01–05) is the last matrix.

## Discoverability (future `/e2e-explore` runs)

- testids: `travel-provoke-event`, `travel-challenge-modal`, `travel-challenge-approach-<n>`, `travel-challenge-tally`, `travel-events-ledger`.
- Coverage rows on completion + depth seeds: *two players race the same approach*, *reload mid-tally*, *ledger-exhausted → re-skin*, *challenge × camp seam*, *visitor roll × GM adjudicate interleave*.

## Interactions with other plans

- **Plan 1** (`travel-route-choices.md`) — SHIPPED 2026-12-10: supplies the archetype-biased pools
  (`travel-route.archetype` `eventWeights`/`eventChanceBias`) and the journey set-piece slot
  (`travel-route.journeyChallenge`, filled at danger ≥ 4) that fire through this machinery; its
  `challenge` narration stub awaits this plan's seam.
- **Plan 3** (`travel-narration.md`) narrates event trigger/resolve seams (descriptor kinds stubbed here).
- **Plan 5** (`map-campaign-weave.md`) can anchor set-piece POIs to quests.

## Open questions

1. Rations/supplies system as an outcome currency — yes/no, or keep effects to budget/exhaustion/HP/mods (recommended for now)?
2. AI re-skin stretch phase — build now or after the authored pool proves its size?
3. Phase 2 auto-tally resolution — desired once Phase 1 is proven?

## Out of scope

- Rewriting the six existing event types' behavior.
- New combat mechanics (combat events keep the encounter-map/initiative lane as-is).
- Timed/real-time chase pressure (the chase skin is turn-based by construction).

## Implementation log (shipped 2026-12-10)

### Sources

- `public/data/travel-events.json` — NEW. The wander-event pool: the 73 legacy rows
  moved **byte-identical** out of `randomEventService`'s code table (each gains an `id`)
  plus 32 challenge rows (`type:'challenge'`, `challengeId` ref) joining the six legacy
  types. The JSON data files stay the one canonical content authority (AGENTS.md Data
  Authority). 105 rows, unique ids.
- `public/data/travel-challenges.json` — NEW. 64 authored skill-challenge defs
  (8 per terrain × 8 terrains), kinds puzzle/chase/social/hazard/setpiece; each
  `{ id, title, description, kind, terrains, approaches[2–4]{label,ability,dc,
  successText,failureText}, successesNeeded, failuresAllowed, onSuccess/onPartial/onFail
  {effects} }`. Owner-authored templates themed per terrain; AI-off complete.
- `public/data/travel-route-knowledge.json` — the three promise-hook rows gain the
  machine-readable `effect: 'firstChallengeSuccess'` (the display `effectHint` rides
  above it; the route generator now carries `effect` into the committed route).
- `src/services/campaign/travelEventPool.js` — NEW. The ONE pure picker: terrain
  filter + the committed archetype's `eventWeights` bias (the old generateRandomEvent
  law) + the per-campaign dedupe filter + the seeded re-skin pass + challenge-row
  expansion; plus `pickJourneyChallenge` (set-piece first), `promiseHookGranted`,
  `buildChallengeInstance` (normalizes the optional `onPartial`), `determineChallengeOutcome`,
  `outcomeEffects`, `summarizeEffects`, `readEventModShift`/`eventModShiftValue`,
  `abilityModifierFor` (core ability, then skill), `routeArchetypeOf`, `journeySlotHex`.
- `src/services/campaign/randomEventService.js` — the code table + `generateRandomEvent`
  REMOVED (the pick moved to the pool); `eventChanceBreakdown`/`effectiveEventChance`/
  `shouldTriggerEvent` gain the `modShift` leg (the journey challenge's aftermath shift
  attributes through the SAME breakdown the TravelPanel Events row reads).
- `src/services/ui/dataLoader.js` — `loadTravelEvents` / `loadTravelChallenges` (cached
  promise, fail-loud `[]`; an unreadable pool declines the feature honestly).
- `src/hooks/management/useTravelChallengeLanes.js` — NEW. The challenge subsystem: the
  three keys (`travel-activeChallenge` trip-scoped interrupt, `travel-eventsUsed`
  per-campaign ledger, `travel-eventModShift` trip-scoped shift), the pool warm-up, the
  ONE fire lane (journey slot priority → wander roll), `rollChallengeApproach`
  (once-per-character gate, lane-owned roll math), `resolveChallenge` (expressible
  effects), `provokeEvent`, `consumeEventModShift`.
- `src/hooks/management/useTravelManagement.js` — wires the lanes hook; `advanceOneHex`
  passes `nextHex` to the fire lane + consumes the shift per moved hex; `rerollEvent`
  shares the fire lane (charge spent only on a fire); `forceCamp` holds the pause while a
  challenge is open; both trip exits retire the challenge keys probe-first.
- `src/components/hex-map/TravelChallengeModal.jsx` (+ `HexMap.css`) — NEW. The shared
  modal on EVERY device: kind/title/description, tally pips, approach rows (ability + DC,
  attempt history, roll button), roller identity, GM adjudicate/confirm + override row,
  determined-outcome banner. Dark chrome (the travel panel's theme-agnostic law).
- `src/components/hex-map/hooks/useTravelChallengeControls.js` — NEW. The HexMap wiring +
  the canonical audit rows (`challenge_opened` / `challenge_roll` / `challenge_resolved` /
  `event_provoke`), each authoring its own `message`.
- `src/components/hex-map/HexMap.jsx` — mounts the modal beside the event dialog; the
  advance seam mints `challenge_opened` beside the plain `advance` row; the roll/resolve/
  provoke handlers. `src/components/map/Map.jsx` passes `localCharacterName` (the roller
  identity). `src/components/hex-map/TravelPanel.jsx` gains the GM-only Provoke Event
  button + the journey-ledger row + the modShift attribution.
- `src/components/log/TravelActionConfig.js` — the four new travel actions.
- `src/services/ui/narrationService.js` — `challenge_opened`/`challenge_resolved` speak
  through the pre-built `challenge` stub (phases opened/resolved + title); `challenge_roll`
  / `event_provoke` stay silent (the descriptor table is the contract).
- `server/routes/campaigns-ai-narrate.js` — comment only (the `challenge` validator is
  live, not a stub). `src/services/automation/common/campaignKeys.js` — see decisions #6/#7.

### Decisions and deviations (owner-visible)

1. **Effects stay in the plan's expressible set** (time-loss → accrued budget, exhaustion ±,
   HP via the existing `currentHitPoints` lane, encounter-mod shift, re-roll grant, and the
   route promise hook) — NO rations subsystem (open-question recommendation followed).
2. **Phase 1 is GM-driven**: a threshold (or exhausting every approach × character pair)
   DETERMINES the outcome, but it is APPLIED only by the GM's adjudicate/confirm press
   (the determined button highlights "ready"; the other two stay clickable as overrides).
   Phase 2 auto-tally deferred until Phase 1 proves out.
3. **AI re-skin deferred** (open-question recommendation: after the authored pool proves
   its size). The seeded re-skin pass is fully AI-off.
4. **Re-skin threshold**: the pass engages at `unused ≤ 2` (`RESKIN_THIN_UNUSED`) — the
   plan's "thin/empty". Re-skinned instances carry `<baseId>@r<ledgerSize>` ids (deterministic
   FNV-1a over terrain + base id + ledger size), so the ledger records each re-skin once.
5. **The ledger survives trips and camp.** The plan's Data-&-state line "cleared on trip end /
   camp where the existing trip keys clear" is read as governing the TRIP-scoped keys
   (`travel-activeChallenge`, `travel-eventModShift`); `travel-eventsUsed` is the §3
   PER-CAMPAIGN record and the "nothing repeats within a campaign" goal wins — it is only
   cleared by an Admin change-data wipe.
6. **`travel-route` registered in `CAMPAIGN_KEYS` as a DRIFT FIX.** The route-choices plan
   shipped it unregistered, so its OBJECT echo misrouted to a ghost CHARACTER store (the
   victory-stamp/pendingOAs family) and cross-device route-card sync only landed on reload
   hydration. The events-expansion journeyChallenge slot reads/writes it, so the registration
   is load-bearing. Pinned by `campaignKeys.travel-events.test.js`.
7. **The three NEW keys were caught live, unregistered.** The first live ride logged
   `[replaceRuntimeObject] Bucket echo must be an object, got an array` on every ledger write
   (`travel-eventsUsed` is an array — the char-bucket replace path rejects arrays) and the
   `travel-activeChallenge` OBJECT echo misrouted, so a visitor's modal never rendered. All
   three registered (+ the #6 drift fix); the live two-device ride then passed.
8. **The journeyChallenge slot** fires on ENTERING the slot hex (priority over the wander
   roll), stamps itself spent on the committed route (`journeyChallenge: null` — one fire per
   commit, the knowledge-stamp precedent), and honors the promise hook. Unit-verified
   (lanes + route service); the live ride exercised the wander lane + challenge lifecycle.
9. **The modal's roller** is this device's sidebar-selected character (`localCharacterName`,
   the ownership-tint identity), with an explicit roster pick when it isn't in the roster
   (never a silent roll as someone else).
10. **Camp holds the pause** while a challenge is open (the adjudication waits indefinitely —
    camping refreshes the day, it does not resolve the challenge).
11. **The six legacy types keep their exact behavior** — the expansion ADDS types; combat
    events still ride the encounter-map/initiative lane and the visitor combat-accept refusal
    is unchanged (both unit-pinned).

### Verification (matrix, live — test-campaign only)

1. **Provoke Event → challenge modal** (not the accept/skip dialog): The Razor Shelf,
   The Salvage Law, The Boat on the Coast Road all opened the modal on demand. ✓
2. **Two devices** (GM `localhost` + LAN visitor `192.168.0.44` isolated context): the
   visitor rolled approach 0 and the GM approach 1; the tally + attempt history synced live
   BOTH ways; the once-per-character gate refused a second attempt with its reason
   ("…has already tried this approach."); the visitor saw NO adjudicate row and the
   "The GM will confirm and apply it." waiting line. ✓
3. **Thresholds + effects**: success run (Razor Shelf 2/2 → "Outcome determined: Success",
   resolved no-cost) and failure runs (Salvage Law 2/2 → Failure → "2 hexes of travel lost",
   accruedCost 4→6; Tide Lock override-fail → "1 hex of travel lost · 4 damage each",
   accruedCost 3→4 AND AasimarTest `currentHitPoints` 143→139). ✓
4. **Ledger + re-skin**: 11 pristine unique beach events (no id repeats), then pool
   exhaustion flipped the re-skin leg — `@r11`…`@r20` ledger-size-suffixed instances with
   visibly re-flavored titles ("The Salvage Law — the Weather Turns", "Tide Cut-off — the
   Ground Remembers"). ✓
5. **Reload mid-challenge**: the modal reconstructed from the shared `travel-activeChallenge`
   key (title + tally intact) after a full page reload. ✓
6. **Combat regression**: a combat event rendered its encounter block (roster + difficulty)
   through the new pool; the accept chain + visitor-refusal are unit-pinned
   (`HexMap.visitor-event-accept`, `HexMap.travel-event-prose`,
   `useTravelManagement.combat-event-prose`). ✓
7. **Screenshot matrix**: `tests/e2e/screenshots/travel-events-expansion-2026-12/` —
   01 dark desktop (fresh), 02 dark desktop (determined), 03 light desktop, 04 phone dark,
   05 phone light; tally legible at 390px. ✓
8. `npm run lint` + `npm run test:run` (full suite) + `node .opencode/plans/no-timers-guard.mjs`
   all clean. ✓
- **Audit rows**: `event_provoke` / `challenge_opened` / `challenge_roll` / `challenge_resolved`
  all logged with authored-canonical messages (e.g. "Challenge roll — AasimarTest Dexterity
  DC 14: rolled 12 + 2 = 14, success.").
- **Resting state restored**: travel inactive, trip keys + ledger + frequency retired, theme
  dark, visitor tab closed — test-campaign back to its documented baseline.

