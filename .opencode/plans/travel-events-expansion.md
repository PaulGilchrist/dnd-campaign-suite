# Plan: Travel Events Expansion — challenges, puzzles, and non-repeating encounters

**Status:** planned · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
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

## Discoverability (future `/e2e-explore` runs)

- testids: `travel-provoke-event`, `travel-challenge-modal`, `travel-challenge-approach-<n>`, `travel-challenge-tally`, `travel-events-ledger`.
- Coverage rows on completion + depth seeds: *two players race the same approach*, *reload mid-tally*, *ledger-exhausted → re-skin*, *challenge × camp seam*, *visitor roll × GM adjudicate interleave*.

## Interactions with other plans

- **Plan 1** (`travel-route-choices.md`) supplies archetype-biased pools and journey set-piece slots that fire through this machinery.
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
