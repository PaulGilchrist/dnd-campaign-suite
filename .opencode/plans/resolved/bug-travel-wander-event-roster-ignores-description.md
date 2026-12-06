# Bug: Wander encounters — static event prose contradicts the party-matched roster (e.g. "a lone hill giant" event spawns 4x cockatrice)

## Summary

Per-owner requirement (2026-12-06, refined same day): **wander encounters should keep party-matched monster selection for maximum variation, and the title/description must be DYNAMICALLY GENERATED from the monsters actually chosen** — the prose always tells the truth about the roster. Today the prose is static and the roster is dynamic, so they contradict: every `combat`-type travel event in `TERRAIN_EVENT_TABLES` (`src/services/campaign/randomEventService.js`) authors a fixed title + description naming specific creature(s) — e.g. hills table: **"Hill Giant" — "A lone hill giant lumbers over a ridge, a uprooted tree over one shoulder."** — while `enhanceCombatEvent` (`src/hooks/management/useTravelManagement.js` ~:423-450) replaces `event.encounter` with whatever `generateEncounterSuggestions` proposes from terrain environment + party levels. Owner witnessed live: the hill-giant event's dialog/stage spawned **4x Cockatrice**. The same substitution class was recorded across explore runs: "Wolves on the Hunt" → 4x Androsphinx / 4x Hippopotamus (run BG), 4x Gnoll variants (run archive), 4x Scout Captain/Warrior Veteran/Bandit Captain (run JU) — none of them wolves.

## Steps to reproduce

Start state: in `test-campaign`, GM on localhost (`http://localhost:5173`), an active trip on a hex board containing hills hexes (or plains, for the wolf case).

1. Arm Travel mode, plan a route through a hills hex, `Advance One Hex` until the combat event lands (force determinism by pinning `Math.random` low around ONE press — see Playbook pin discipline; capture the true random ONCE and restore).
2. When the `COMBAT ENCOUNTER` `.event-dialog-overlay` shows the **"Hill Giant"** event (description says "A lone hill giant"), read the `.event-monster-item` roster rows in the dialog.
3. Observe the contradiction: the title/description promise a lone hill giant while the `.event-monster-item` roster rows list whatever `generateEncounterSuggestions` picked (e.g. `Cockatrice ×4`). Press Accept — the spawned `travel-encounter-stage` board / initiative roster and the `event_accept` / `auto_encounter_started` audit rows all carry the mismatched species under the static prose. (The roster itself being different from the flavor species is FINE under the new law — the defect is the prose never updating to describe it.)
4. Difficulty-scale leg: note the chosen monsters' CR vs the party's levels. The roster must scale with party level (law 1) — record whether the generator picks appropriately leveled creatures.

## Expected behavior

Two laws, both owner-stated 2026-12-06:

1. **Difficulty matched to the party (keep, and never regress):** the combat roster is composed by the existing party-level-aware suggestion path — monster CR must scale with the party. A level-20 party must NOT get a pack of CR 1/2 cockatrices; a level-1 party must not get androsphinxes. This already roughly works via `generateEncounterSuggestions` and stays the difficulty authority; do not hardcode fixed rosters that bypass it.
2. **Prose generated from the roster (new):** after the party-matched roster is chosen, the event's **title and description are dynamically derived from the monsters actually selected** — correct species names, correct count/plurality, terrain-flavored but creature-honest. The dialog, the staged battle map, the initiative roster, and the log/chronicle rows then all tell the same true story. A "Hill Giant / a lone hill giant" caption may never be shown over a 4x cockatrice roster; conversely a cockatrice roster generates cockatrice prose.

## Actual behavior

- Title/description are STATIC table prose authored around flavor species; `enhanceCombatEvent` replaces `event.encounter.monsters` with the party-matched suggestion and never touches the prose — the two channels drift on every enhanced combat event.
- Live owner observation: hills "Hill Giant" event ("A lone hill giant…") → dialog/stage showed **4x Cockatrice**. Cross-run witnesses: "Wolves on the Hunt" → 4x Androsphinx / 4x Hippopotamus / 4x Gnoll variants / 4x Scout Captain+Warrior Veteran+Bandit Captain — never wolves.

## Likely location

- `src/hooks/management/useTravelManagement.js` — `enhanceCombatEvent` (called from the advance path ~:638 and the reroll path ~:759).
- `src/services/campaign/randomEventService.js` — `TERRAIN_EVENT_TABLES` combat rows (title/description only, no roster field).
- Consumers that render/spawn the roster (no change expected there once the producer is honest): `EventDialog.jsx` `.event-monster-item` rows, `src/services/encounters/autoEncounterService.js`.
- Existing pins that ENShRINE the swap behavior and must be rewritten with the fix: `useTravelManagement.test.js` (~:656-680 mocks `generateEncounterSuggestions` and pins the suggestion call), `randomEventService.test.js`. Per playbook law, a green suite can mean the buggy face is pinned — judge against the owner requirement, not the old pins.

## Suggested fix

Keep the difficulty engine; make the prose a derived output (data-flow direction per owner ruling 2026-12-06: roster → description, never description → roster):

1. `enhanceCombatEvent` keeps composing the party-matched roster via `generateEncounterSuggestions` (difficulty authority unchanged — verify CR actually scales with party levels; a level-20 party must never be offered CR 1/2 filler, and note what the generator actually does at both ends).
2. After the roster is chosen, GENERATE the event's `title` and `description` from it, at the same seam. Deterministic template composition (no AI calls — the travel seam must stay instant/offline): a small template set keyed by terrain + creature traits available on the bestiary row (size/type — check what `monsters.json` rows actually carry before designing the selector), parameterized by count + correctly pluralized name(s), e.g. roster `[{name:'Cockatrice', qty:4}]` on hills ⇒ "Cockatrice Brood" / "Four cockatrice burst from a rocky crevice…". Single-monster rosters read singular ("A lone hill giant…" only when the roster IS one hill giant).
   - Pluralization: look for an existing count/name formatter in the codebase first (the EventDialog `event-monster-item` rows and loot/XP copy already format counts); only add a tiny helper if none exists, co-located as a pure module so `react-refresh/only-export-components` stays clean (playbook §1).
   - Multi-species rosters (e.g. 4× Scout Captain + 4× Warrior Veteran) need honest copy naming every species or a faithful collective — never naming a species that isn't there.
3. Static table prose becomes the roll's seed only. `TERRAIN_EVENT_TABLES` combat rows may keep their authored text as fallback for the NON-enhanced path (no monsters loaded / no playerLevels) — check what that path actually renders and keep it honest; if the un-enhanced dialog shows no roster rows, generic non-species prose may be the safer canonical face (verify live and record which face shipped). On the enhanced path the generated prose REPLACES the static prose everywhere consumers read it: `.event-dialog` title/description, `travel-lastMessage` `⚡ <title>`, the stored `travel-pendingEvent` bytes (cross-client tabs adopt the same true story via SSE), and the `advance_with_event`/`event_accept`/`event_reroll` log rows' `eventTitle` field.
4. Existing pins that ENShRINE static prose over swapped rosters must move with the fix, not be preserved: `useTravelManagement.test.js` (~:656-680 pins the suggestion call — extend to pin generated title/description == chosen roster), `randomEventService.test.js`. Per playbook law, a green suite can mean the buggy face is pinned — judge against the owner requirement, not the old pins.

## Severity

**Data integrity / honesty of the shared table.** The chronicle, event dialog, spawned battle map, and initiative roster all tell the player one creature while the description says another. Owner requirement 2026-12-06; every wander combat is affected (~2 per terrain table × 7 tables).

## Resolution

**FIXED 2026-12-06.**

**What was actually wrong (vs the guess):** exactly as hypothesized — `enhanceCombatEvent` (`src/hooks/management/useTravelManagement.js`) replaced `event.encounter` with the party-matched `generateEncounterSuggestions` roster but left `title`/`description` as the static `TERRAIN_EVENT_TABLES` seed. Reproduced live before the fix: plains "Wolves on the Hunt" ("A pack of wolves circles the party…") over a dialog roster of `4x Androsphinx`, with `travel-lastMessage` "⚡ Wolves on the Hunt", the stored `travel-pendingEvent` bytes, and the `advance_with_event` row (`eventTitle: "Wolves on the Hunt"`) all carrying the static prose. CR sanity (law 1) confirmed healthy at the party's end: the pinned pick was CR 17 Androsphinx ×4 for an avg-≈18-level roster (Medium, 72000 XP) — the difficulty engine scales; no generator rework needed and none attempted. One guess correction: the accepted-combat spawn lane stages into the single reusable "Travel Encounter Stage" map (`stageEventEncounterMap`), so `buildEncounterMapDisplayName` is NOT on the event path (it only names manual party-marker arenas) — the battleMap label the accept row carries is the stage map's name; the eventTitle propagation below covers every channel that does read the prose.

**Files changed:**
- `src/services/campaign/travelEventProse.js` — NEW pure deterministic prose builder (no AI, no timers, no `Math.random`).
- `src/hooks/management/useTravelManagement.js` — `enhanceCombatEvent` now regenerates `title` + `description` from the chosen roster at the same seam (import of the new module only; the difficulty authority is untouched).
- `src/services/campaign/travelEventProse.test.js` — NEW pins.
- `src/hooks/management/useTravelManagement.combat-event-prose.test.js` — NEW pins (prose propagation through advance result / pendingEvent bytes / lastMessage / accept / reroll + fallback faces).
- `src/components/hex-map/HexMap.travel-event-prose.test.jsx` — NEW pins (advance/accept/reroll/skip log rows carry the generated title).
- `src/hooks/management/useTravelManagement.test.js` — rewrote the `:653` pin that enshrined the silent swap (it now pins roster-derived prose over the "Hill Giant" seed).
- `randomEventService.js` / its test: **unchanged** — the table prose stays the roll's seed and the honest face of the non-enhanced path; those pins never pinned the swap itself.

**Shipped prose design:** `buildCombatEventProse(terrain, roster)` composes title + description purely from the chosen groups (`name`/`qty`/bestiary `type`): single-creature rosters read "A lone <name> …" (singular verb via a `{s}` agreement marker), single-species packs take a type-keyed collective ("Pack of Cockatrices", "Band of Goblins", "Gathering of Hill Giants", "Horde of Skeletons"), multi-species rosters name every species ("Scout Captains and Warrior Veterans"), and >3 species fall back to a faithful "<First> and Other Creatures" collective — never naming a species absent from the roster. Descriptions are terrain-keyed arrival sentences parameterized by a count-word + a last-word pluralizer handling bestiary irregulars (Wolf→Wolves, -us/-x/-sh→-es, "Swarm of Bats"/"Triceratops" left intact). When nothing can be composed (no monsters loaded / no playerLevels / empty suggestions) the event passes through with the seeded table prose and **no** `encounter` field — verified live that that face renders title/description with ZERO roster rows (GM-narration face, prose kept per the bug file's fallback guidance).

**Verification evidence:**
- LIVE before: dialog "Wolves on the Hunt / A pack of wolves…" over roster `4xAndrosphinx`; `travel-lastMessage` `⚡ Wolves on the Hunt`; stored `travel-pendingEvent.title` "Wolves on the Hunt"; `advance_with_event` row `eventTitle: "Wolves on the Hunt"`.
- LIVE after (same rig, same pin discipline): dialog title **"Pack of Androsphinxes"**, description **"Four androsphinxes emerge from the tall grass, cutting off the party's path."**, roster `4xAndrosphinx` — matching; `travel-lastMessage` `⚡ Pack of Androsphinxes`; stored `travel-pendingEvent` bytes carry the generated title/description (visitor tabs adopt the same true story via the shared key's SSE/replay); `advance_with_event` AND `event_accept` rows both `eventTitle: "Pack of Cockatrices"→"Pack of Androsphinxes"` (generated), accept row naming `battleMap: "Travel Encounter Stage"`, exactly one row; staged board census = exactly 4× Androsphinx placed items; Accept staged the same roster the prose names; autoEncounters OFF baseline respected (no initiative writes).
- Non-combat sanity: forced discovery landed "Abandoned Cart" with authored prose byte-identical, zero roster rows; zero console errors all session.
- CR census: CR 17 ×4 for avg-≈18 party (law 1 intact at both ends — the generator keys CR off average level; no off-level filler observed).
- Tests: new/updated files 53/53 green first pass family; touched folders (`src/hooks/management`, `src/services/campaign`, `src/services/encounters`, `src/components/hex-map`) **236 files / 2514 tests, all green (EXIT:0)**; full suite green (see run log); `npm run lint` exit 0 (zero warnings); `no-timers-guard` OK.
- Hygiene: sandbox map `WG Prose Sbx` created via API, ridden, DELETED (baseline 5 maps restored); NO characters created; change-data + log cleared for `test-campaign` via in-app Admin modals and GET-verified `{}`/`[]`; no enforcement/prompt keys left armed.
