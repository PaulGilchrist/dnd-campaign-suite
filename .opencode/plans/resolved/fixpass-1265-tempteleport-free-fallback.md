# fixpass #1265 — S142 tempTeleport free-fallback economy [PP120] — VERDICT: CLOSED-AS-CONSUMED (stale queue line; zero code edits)

**Date:** 2026-12-23 · **Executor:** LOCAL subagent (leaf — no sub-subagents, git read-only, scoped vitest only, no campaign data)
**Dispatch:** #1265 — census-first at current bytes; "re-verify; if the execution is already guarded, report the correction — do not invent work."

## Verdict

**S142's defect was already fixed by fixpass#692 (2026-12-18, commit 05341a296) — the PP120 owner ruling (SESSION 25 wave 1, W1(a) "refuse-with-no-slot") landed the exact guard the queue line demands, in the exact idiom it names, with the pin flipped to strongest form.** The S142 queue line is STALE: it describes the pre-#692 state verbatim ("#350 made the log honest; the free execution remains" — true at da585c0a4, 2026-12-16; false at 05341a296, 2026-12-18), and survived the PP-audit conversion because #692 was a NO-LINE item ("the ruling is the record; no backlog line to prune" — bug-fix-handoff-notes.md :1495/:1498). **Zero code edits this pass** (the only file touch was the mutant experiment, restored byte-exact — `git diff` empty, `git status` clean for the lane). Per LANDED REGISTER doctrine: "Do NOT re-adjudicate or re-dispatch a closed line" — S142 should be marked consumed (F1, orchestrator bookkeeping).

## 1. Census [the pool + the fallback face] — at current bytes

**The feature:** Moonlight Step — 2024 Druid, Circle of the Moon, level 10 (`public/data/2024/classes.json:4167-4188`: automation `moonlight_step_teleport` + `resource_pool` with `conversion: spell_slot_to_moonlight_step`, `conversionRate: level_2_plus`). 2024-EXCLUSIVE — `public/data/classes.json` (5e) carries NO Moonlight Step row (grep: flavor text only, :5488 "moonlight and plant growth").

**The pool:** `moonlightStepUses` runtime key — seeded `wisGatedPool` at `trackedResources.js:644` (Circle of the Moon only; max = WIS modifier via `evaluateAutoExpression('WIS modifier')`).

**The lane, face by face (tempTeleportHandler.js):**
| Face | Location | Current-bytes state |
|---|---|---|
| Dispatch gate (uses-paid) | `handle()` :35-90 | uses>0 → plain teleport modal; uses≤0 + slot available → `moonlightStepFallback` modal (:65-78); uses≤0 + no slot → honest "no uses remaining" refusal popup (:79-88) |
| Corrupt-bucket gate | `handle()` :40-64 | #842 NaN-GATE FENCE W lane 5 — loud refusal, zero writes, NO fallback (a corrupt store is not an exhaustion face) |
| Fallback modal producer | `handle()` :68-77 | the ONLY production producer of `modalName: 'moonlightStepFallback'` (grep-verified) |
| Fallback confirm callers | `InlineChoiceModals.jsx:107-125` + `CharSpecialActions.jsx:572-598` (`useStrideMovementHandlers`) | both → `confirmTeleport(action, stats, campaign, false, slotLevel)`; both carry the #546/#568 lane WeakSet double-press latches |
| Slot spend | `consumeSpellSlot` :130-139 | silent no-op when the pool is empty (the machinery that made the free face possible) |
| Uses spend | `applyStepTeleportAdvantage` :315-322 | decrements `moonlightStepUses` when `currentUses > 0` (post-execution, live-store read) |
| **THE GUARD (the S142 fix)** | `confirmTeleport` :397-424 | `moonlight_step_teleport && consumedSlotLevel && !slotConsumed` → `logFeatureRefusal('no_spell_slots')` + refusal popup, ZERO execution — gate sits BEFORE `consumeSpellSlot`. Landed by #692; comment cites the PP120 owner ruling by name |
| Log-honesty machinery (#350/run2#1795) | :141-152 `isSpellSlotAvailable` mirror + :296-301 `slotConsumed`-gated claim | landed da585c0a4 (2026-12-16) — the cast row claims "Expend a level N spell slot" only on ACTUAL consumption |
| Conversion/regain lane (book mechanic) | `resourcePoolHandler.js` `moonlightStepResource` modal + `MoonlightStepResourceModal.jsx` ("Expend a level 2+ spell slot to regain 1 use") | SEPARATE lane — the book's regain mechanic; not the free fallback; #546/#548 hardened its double-press faces |

**Free-execution face verification:** the described face — pool empty at confirm time → fallback-lane teleport executes for free — **does not exist at current bytes**. The only production path that requests a slot spend is the fallback lane, and every entry into it passes `slotLevel`; the :406 guard refuses (popup + refusal row, zero writes, zero execution) whenever the pool cannot pay. The paying face (slot available) spends the slot and claims it in the log. The main lane (uses-paid) spends the use. No face executes a teleport without payment.

## 2. Book verification [cites]

**The feature's spend face — 2024 PHB, Circle of the Moon, level 10, "Moonlight Step"** (verbatim, Roll20 Compendium mirror):

> "You magically transport yourself, reappearing amid a burst of moonlight. As a Bonus Action, you teleport up to 30 feet to an unoccupied space you can see, and you have Advantage on the next attack roll you make before the end of this turn. **You can use this feature a number of times equal to your Wisdom modifier (minimum of once), and you regain all expended uses when you finish a Long Rest. You can also regain uses by expending a level 2+ spell slot for each use you want to restore (no action required).**"

Mirrors consulted (all cite the same economy — uses = WIS mod; Long-Rest regain; level 2+ slot → regain a use):
1. dndbeyond.com post 1755 ("The 2024 Circle of the Moon Druid…") — Bonus Action teleport 30 ft + Advantage; replaces Elemental Wild Shape at level 10.
2. roll20.net Compendium "Circle of the Moon" (verbatim PHB text above).
3. dungeonsanddragonsfan.com "Circle of the Moon Druid (Subclass Deep Dive)" (verbatim, incl. "minimum of once").
4. dnd-wiki.org "Circle of the Moon (5e24)" — "limited number of times between Long Rests, but may gain extra uses by expending a level 2+ spell slot."
5. olddungeonmaster.com "D&D 5.5 PHB Review (Classes, Druid)" — "regain a use by spending a level 2+ spell slot."
6. pocketdm.com.br Circle of the Moon (2024) — "each level 2 or higher spell slot buys a use back."
7. wastedwizardgames.com "D&D 2024 Druid Subclasses" — "burn a level 2+ spell slot to refund one."
8. rpgbot.net + dungeonmister.com 2024 guides — same economy.

**Book law:** every execution spends a use; the ONLY slot-mediated execution path is the regain mechanic (slot → use restored → use spent). There is NO book face for a use-less, slot-less free teleport. The queue line's premise ("the feature spends a use — free execution = fabrication") is book-true. The app's `moonlightStepFallback` modal (slot → teleport directly when the pool is empty) implements the regain economy functionally (slot → one teleport ≡ slot → regain a use → spend it); the PP120 owner ruling ratified that economy WITH the spend requirement — "this lane either pays or refuses."

**In-app data row** (`2024/classes.json:4169`): "As a Bonus Action, teleport up to 30 feet and have Advantage on the next attack roll. Uses equal to Wisdom modifier. Can restore uses by expending level 2+ spell slot." — matches the book economy (see F3 for the "(minimum of once)" floor observation, pre-existing report-only, out of this fence).

## 3. The guard — already landed; idiom reuse verified (not invented)

The landed guard (`tempTeleportHandler.js:397-424`, commit 05341a296 / fixpass#692) reuses the ruling-named idiom EXACTLY, verified at current bytes:

- **warMagicSpellHandler.js:682-683** (the ruling-named confirm-refusal site): `expendSpellSlot(...)` false → `buildConfirmRefusalPopup(..., 'no_spell_slots', ...)` — gate BEFORE the spend, machine reason token, popup, zero further writes.
- **fontOfInspirationHandler.js:75-86** (no-slot refuse BEFORE the :126-127 spend) + **:101-112** (corrupt slot counter → loud `console.error` + refusal popup, ZERO writes) — the pre-spend gate shape.
- **The landed guard's shape:** gate before `consumeSpellSlot` + `logFeatureRefusal(campaignName, { reason: 'no_spell_slots', why })` (the W13=A refusal-row family) + the file's own `automation_info` popup (CLA-366 precedent). No new refusal shape invented — #692's record: "Idiom mirrored: the ruling-named warMagic confirm-refusal site + fontOfInspiration wording-informed — NO invented voice."

Guard semantics verified at current bytes: refusal returns BEFORE any write — no slot spend, no token move, no advantage te, no expiration, no uses decrement (pinned, §4). Loud: the W13=A refusal row is the campaign-log trace; the popup names the defect honestly ("No level N spell slots available to use <feature>.").

## 4. Pins — none flipped/added by me; #692's flips verified strongest-form at current bytes

| Pin class | Location (current bytes) | State |
|---|---|---|
| **Empty-pool falsifier (strongest form)** | `tempTeleportHandler.test.js:563-612` — "moonlight_step with an exhausted level 3 pool refuses: popup + refusal row, zero execution and zero writes" | GREEN. Pins: exact refusal popup · exact W13=A row (`shadow_of_moil_refused` / `no_spell_slots` / "Nothing spent.") · ZERO-execution census (`setRuntimeValue`/`addExpiration`/`applyTeleportTokenMove` never called). This is #692's FLIP of the old free-fallback pin (former :499) — the comment block at :555-562 records the flip with the ruling cite. Nothing deleted-to-pass. |
| Non-empty control — fallback pays | :522-553 "moonlight_step spending a level 3 slot" | GREEN — teleport executes, slot write 3→1, cast row claims "Expend a level 3 spell slot" (run2#1795 fixture-actually-pay comment). |
| Non-empty control — uses spend | :449-468 "moonlight_step decrements uses exactly once" (3→2; null→2; 0→no write) | GREEN — teleport executes + the use spends normally on the main lane. |
| Fallback dispatch faces | :202-224 (fallback modal opens at slot level 2/3) · :179-200 (zero uses + no slots → honest refusal popup, zero writes) · :247-274 (#842 corrupt bucket → refusal, NO fallback) | GREEN. |
| #350 log-honesty faces | run2#1795 machinery live (:141-152 + :296-301); pinned by the paying-face row (:522-553) + the moved:false no-double-row faces (:883-967). #692's record confirms the old zero-slot pin FLIPPED to the refusal form (not deleted): "Pins FLIPPED … the free-fallback pin → strongest refusal form." | GREEN. |
| Idiom controls | `fontOfInspirationHandler.test.js` + `warMagicSpellHandler.test.js` (the no_spell_slots pin at warMagicSpellHandler.test.js:449/:484) | GREEN (ran in the scoped set). |
| Teleport family | `tempTeleportHandler.cla366-transposition.test.js` · `TeleportModal.test.jsx` · `CharActionModals.inline-modals.test.jsx` (fallback-modal contract + #546 double-press latch) · `CharSpecialActions.moonlightStepSlotLatch.test.jsx` (#568 latch) | GREEN (ran in the scoped set). |

## 5. Mutant evidence

Method: temporarily removed the guard's `if` block from `tempTeleportHandler.js` (the ONLY file touch of the pass), ran the lane test, restored byte-exact.

- **Mutant (guard removed):** `tempTeleportHandler.test.js` → **1 failed | 49 passed (50)** — the sole failure is the falsifier pin ("moonlight_step with an exhausted level 3 pool refuses…"). The pin discriminates the guard at current bytes.
- **Restore verified:** `git diff` on the file EMPTY + `git status --porcelain` on `src/services/automation/handlers/class-warlock/` EMPTY — byte-exact restore, zero footprint.
- **Post-restore:** full scoped set GREEN (below).

## 6. RAW vitest numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 (baseline) | tempTeleportHandler.test.js + cla366-transposition + CharActionModals.inline-modals + CharSpecialActions.moonlightStepSlotLatch + TeleportModal.test + fontOfInspirationHandler.test + warMagicSpellHandler.test | 7 | 155 | **0** |
| 2 (MUTANT — guard removed) | tempTeleportHandler.test.js | 1 | 50 | **1** (the falsifier — discriminating) |
| 3 (post-restore) | same 7 files as run 1 | 7 | 155 | **0** |

ESLint: `tempTeleportHandler.js` + `tempTeleportHandler.test.js` → exit 0, zero warnings (`--max-warnings 0`). No full-suite run (orchestrator owns the checkpoint sweep).

## 7. Follow-ons (charter triage)

- **F1 — STALE QUEUE LINE (orchestrator bookkeeping; NOT editable by me — fence):** S142 in `test-maintain-bugs.md:24` should be marked CLOSED-CONSUMED with the #692 cite (fixpass#692 record in bug-fix-handoff-notes.md :1498: "LANDED … Pins FLIPPED … RAW: 1/46/46 handler + 1/8/8 cla366 sibling"; commit 05341a296, 2026-12-18). Provenance of the staleness: #692 was dispatched as a NO-LINE item ("the gated ruling is the record: no backlog row to prune"), and the later PP-audit conversion re-listed PP120 as S142 "[fixpass TBD — queued]" without checking the landing ledger. Recommendation: prune per the LANDED REGISTER doctrine.
- **F2 — main-lane stale-uses face (REPORT-ONLY → owner short-list material, NOT auto-dispatched):** `handle()` gates uses>0 at DISPATCH; `confirmTeleport`'s uses spend (:319 `if (currentUses > 0)`) silently skips if an EXTERNAL write (cross-tab echo / manual `TrackedResourceInput` edit / GM counter adjust) drops uses to 0 between modal-open and confirm → the teleport executes unspent. Mirror image: an external raise mid-dwell on the fallback lane would double-pay (slot + use). This is NOT S142's described face (the fallback lane, guarded by PP120) and was NOT adjudicated by PP120 (the ruling scoped the slot fallback: "the moonlight-step slot fallback REQUIRES a spent pool slot"); it is race-conditional (requires a mid-modal external writer) and the existing pin at :449-468 ('0 uses left' → no write) pins the spend-side no-negative behavior. Flipping it to a refusal = a behavior change not derivable from an existing ruling → charter hard gate 4 → owner material, recorded here.
- **F3 — data-row floor omission (REPORT-ONLY, pre-existing, out of fence):** the 2024 row's "Uses equal to Wisdom modifier" omits the book's "(minimum of once)"; already queued report-only in bug-fix-handoff-notes.md ("Moonlight Step row-vs-code 1-floor divergence"; trackedResources 1-floor lives in the rules lane). Data/rules lane — #1264's fence territory. Not touched.
- **F4 — guard scope re-verified (no action):** #692 scoped the guard to `moonlight_step_teleport` and recorded "the plain-effect slot lane shares the silent-no-op shape but has NO production path." Re-verified at current bytes: the only production producer of a `consumedSlotLevel` is the moonlight fallback lane (`TeleportModal.jsx:231` passes `undefined` for every other effect; `buffHandler.js:71-75` TELEPORT_EFFECTS all route through `handle()` → the teleport modal). The non-moonlight "slot requested but unavailable" face is test-only and carries no direct pin (#692's report-only follow-on: "run2#1795's zero-claim cast-row face stays live+correct"). Scope decision stands; nothing to extend (Class C census: zero identical instances).

## Footprint

**ZERO code/test edits.** The single file touch (tempTeleportHandler.js, mutant experiment) was restored byte-exact — `git diff`/`git status` clean. This plan file is the pass's only output. Fence honored: #1263 (sleep/RoE) and #1264 (spell/monster data) lanes untouched; #1261's maneuver-lane controls untouched; no campaign data touched (test-campaign lockdown intact — zero campaign writes of any kind); git read-only throughout.

## Law compliance

JavaScript/ES modules · no silent fallbacks introduced (the pass REMOVED nothing and ADDED nothing — it verified a landed B5-13-class refusal) · no game-state timers · no backward-compat branches · no test deleted · book governs (verified §2) · the landed idiom reused, never reinvented (§3) · scoped verification only (no full suite) · RAW numbers reported (§6).
