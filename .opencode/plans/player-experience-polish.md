# Plan: Player Experience Polish — the non-map surface players actually live on

**Status:** planned · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion (non-map ideas)
**Program:** map/travel enhancement set companion (see `enhancements-program-2026-12.md`) — suggested build order 6 of 6 (or anytime; fully independent)

## Goal

The maps get the spotlight, but players spend the rest of their attention on **their own device**: the initiative card when it's their turn, the save/death/concentration prompts pushed at them, and their character sheet. This plan audits those player-moment surfaces and polishes the weakest ones for clarity, juice, and small-screen ergonomics — keeping the app easy to learn and use.

## Why this surface (what we have vs. what a player wants)

What already exists and is strong: click-to-roll everywhere, condition/exhaustion tracking, death saves with auto-prompts, concentration prompts, nat-20/fumble flourishes, victory banner, TV mode, off-canvas sidebar on small screens, dice tray, shared inventory, log with filters.

What a player *wants* that we should verify and likely strengthen:

1. **Prompt moments are the highest-stakes clicks of the session** — a save vs. death, a concentration check under fire. They should be unmistakable about stakes (DC, ability, consequence) and satisfying to resolve, with big thumb-friendly targets on a phone held under the table.
2. **The sheet is their cockpit** — at a glance on a phone: HP/AC/speed, their turn cue, active conditions, available resources. Scrolling should never lose the vital stats.
3. **Their turn should feel like theirs** — the tracker already has floaters/spotlight; the player's own card could carry a clearer "your move" identity across devices.
4. **Between-session ritual** — re-entering a campaign could open with a one-line "previously…" hook from the Chronicle recap (candidate; owner decides).

## Current state (grounded 2026-12-09)

- `SavePromptModal.jsx` is 1,331 lines; death-save and concentration prompts are queued modal lanes (prompt queuing law).
- Flourish language exists: nat-20/fumble full-screen flourish, victory banner at combat-clear seams, damage/heal floaters on cards, `Your turn!` cue for delegated monsters.
- Sheet is the largest component surface (933 files); sidebar docks off-canvas on small screens; no TypeScript; co-located CSS per component.
- Chronicle (`chronicleService.js`) composes the log as a readable story with session recaps; world keeper writes recaps when AI is on (works with AI off too — recaps can also be manual).

### Current-state refresh (grounded 2026-12-10 — program items 1–5 SHIPPED; this is 6 of 6, the last)

Items 1 (`map-visual-polish`), 4 (`travel-narration`), 2 (`travel-route-choices`),
3 (`travel-events-expansion`) and 5 (`map-campaign-weave`) have all shipped since
this plan was written. What the finished program leaves this plan:

- **The flourish/card-chrome language is now concrete.** The shared motion + card
  palette the plan's "coordinate the motion palette once" line pointed at exists:
  `map-visual-polish`'s palette constants, and two dark theme-agnostic card precedents
  every polished surface should match — the travel challenge modal
  (`TravelChallengeModal.jsx` + `HexMap.css` `.travel-challenge-*`) and the weave POI
  popover / bind modal (`.poi-popover-*`, `.poi-bind-*`). Badge language for the
  conditions/exhaustion legibility pass is the `CreatureBadge` + `QuestStatusPill`
  family (one canon, dark-first faces + light-context overrides).
- **New player-moment surfaces the Phase 0 audit must cover** (this plan predates
  them): the travel CHALLENGE modal (a shared read/act overlay — own-device approach
  rolls, GM adjudication; the highest-stakes-click sibling of the save prompts), the
  travel route card + narration control (travel panel), and the weave surfaces
  (POI popover, quest pins, GM bind chrome). The audit table should list them and
  judge them with the same friction lens; the polish scope stays owner-picked.
- **Phase 3 grounding (no new lane needed):** the Chronicle recap composes
  client-side from the campaign log, and `GET /api/campaigns/:campaign/log` is
  origin-OPEN (writes are origin-gated per type) — the "Previously…" card can read
  recaps through the existing lane. Unlike weave's settlements/quests reads, there
  is no GM-only-read problem to solve with a board lane.
- **Live-verification baseline (refreshed 2026-12-10).** test-campaign rests:
  icewind-dale ACTIVE (party marker on the beach row), theme dark, narration off,
  journeyChoices gate ON, quest "The Lost Artifact" active, poi-showcase journey
  trail empty. Deliberate artifacts from the weave ride (leave them; the audit may
  ride them): the poi-showcase story bindings (Thornhold full bind + Wanderer's Rest
  quest bind) and the enriched Ironhaven row (playerDescription + 1 service + 1
  rumor). TRAP: the store carries a stale `travel-accruedCost` (0.75) — any
  travel-facing surface opens day-exhausted until the Camp seam resets it (the
  documented same-day budget pool, not a bug; weave plan decision #6).
- **Harness notes** for the Phase 0 screenshot pass live in
  `enhancements-program-2026-12.md` → "Live-verification harness notes" (held-key
  pans, inert phone sidebar, visitor context recipe, cwd-relative screenshots, the
  vitest unhandled-leak exit-1 class). Screenshot evidence lives in
  `tests/e2e/screenshots/<plan>-2026-12/` (git-ignored); the weave matrix (01–16)
  is the look/consistency reference for this plan's before/after matrices.

## Design

### Phase 0 — Player-moment audit (owner gate before any polish)

Playwright screenshot pass at **390px phone width + desktop**, capturing each player moment in a realistic state:

1. Own-turn initiative card (vs. others' cards)
2. Save prompt (simple + concentration-under-fire variants)
3. Death-save prompt (successes/failures track state)
4. Character sheet top (stats), actions section, spells section, conditions row
5. Dice roller popup + dice tray
6. Shared inventory + log view (player-scoped)
7. Campaign-enter face (what a player sees first each session)

Deliverable: audit table (surface → verdict → top 3 friction points) + owner picks the polish list. **No speculative redesigns** — the existing style system wins; we sharpen, not replace.

### Phase 1 — Prompt-moment polish (approved items)

- **Stakes line:** every prompt states plainly what is at risk and what success/fail means (DC, ability, consequence clause) in the existing copy voice — no jargon walls.
- **Resolve flourish:** success/failure resolution gets a brief, tasteful confirmation consistent with the nat-20 flourish language (screen-reader-safe, no game state, benign-UI animation category only).
- **Thumb ergonomics:** primary action within the bottom third of the viewport on phones; target sizes ≥ 44px; no hover-only affordances.
- **One-tap defaults where safe** (e.g., auto-roll the save when the prompt is purely mechanical) — only where the no-timers/adjudication laws allow (the prompt still waits for a human; "safe" means fewer taps, never auto-decision).

### Phase 2 — Sheet cockpit pass (approved items)

- Sticky mini-stat bar on phones (AC / HP / speed / conditions count) while scrolling — pure render of existing `PlayerStats`; no new state.
- Conditions/exhaustion badge legibility pass via the existing `CreatureBadge` family (no new badge system).
- "Your turn" identity: the active creature's card carries a consistent player-side cue across tracker and sheet-adjacent surfaces (reuse the delegation cue's visual language).

### Phase 3 — Session ritual (candidate — owner decides)

- **Previously… card:** on campaign enter, if a Chronicle session recap exists, show a dismissible 1–2 sentence hook ("Last time: the party fled the underdark with the signing order…") + Continue. Reads from existing recap bytes; zero new writes; never blocks (dismissible, remembered per campaign client-side as a UI pref only).

### Candidates considered and NOT planned (owner may promote later)

- Dice-tray juice pass (animation consistency)
- Handout art pass (print sheets visual refresh)
- Campaign-selection screen cinematics
- Log-view visual polish (entry-type color language already exists)

## Laws & constraints

- No inline styles, no `!important`, scoped CSS, existing design tokens; dark + light themes.
- **No game state on timers** — flourishes are benign-UI animation; prompts still wait forever (adjudication law).
- No new persisted game state; UI prefs (dismissed-ritual flags) stay client-side per the local-vs-shared law.
- Server-first law untouched (sheet reads `PlayerStats`; prompts ride existing lanes).
- All live verification inside `test-campaign`.

## Verification (Playwright — mandatory, live)

1. Before/after screenshot matrix per polished surface (phone 390px + desktop, both themes) — owner review gate.
2. Prompt flow regression: save prompt → roll → outcome applies + logs exactly as today (the polish must not touch the resolution lanes; diff the log rows before/after).
3. Death-save + concentration lanes re-verified end-to-end after changes (they are safety-critical).
4. Sticky stat bar: scroll the sheet on phone width; values stay live (HP change from another tab updates the bar via SSE).
5. Previously… card (if built): appears with a recap, dismiss persists, absent when no recap exists, never blocks entry.
6. `npm run lint` + `npm run test:run` + no-timers guard clean.

## Discoverability (future `/e2e-explore` runs)

- testids: `prompt-stakes-line`, `prompt-resolve-flourish`, `sheet-mini-statbar`, `your-turn-cue`, `previously-card`.
- Coverage rows on completion + depth seeds: *prompt × reload mid-roll*, *sticky bar × two-tab HP change*, *previously-card × recap edit*, *phone-width × sidebar open interplay*.

## Interactions with other plans

- Independent of the map plans; shares the flourish/animation language with `map-visual-polish.md` (coordinate the motion palette once).
- Phase 3 reads Chronicle recaps (existing lane).

## Open questions

1. Phase 3 (Previously… card) — build now, park, or skip?
2. Phone target: 390px (iPhone-class) sufficient, or also verify 360px Android-class?
3. Should the audit include the GM's screens too, or stay strictly player-side (recommended: player-side; GM screens have their own copilot)?

## Out of scope

- Rules-mechanic changes of any kind.
- New prompt types (existing prompt lanes only).
- Map surfaces (covered by `map-visual-polish.md`).
