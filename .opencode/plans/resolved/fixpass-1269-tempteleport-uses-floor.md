# fixpass #1269 — S234 tempTeleport uses-floor census [#1265 F3] — VERDICT: (a) FLOOR MISSING ON A LIVE FACE — bounded code floor LANDED

**Date:** 2026-12-23 · **Executor:** LOCAL subagent (leaf — no sub-subagents, git read-only, scoped vitest only, no campaign data)
**Dispatch:** #1269 — census-first at current bytes; the fixpass#1265 F3 follow-on (the 2024 Moonlight Step row's "Uses equal to Wisdom modifier" omits the book's "(minimum of once)"). Fence: the tempTeleport/moonlightStep lane files + their test file(s) + the Circle of the Moon data row (ONLY if an authoring need is proven). #1264 (spell/monster data) + #1268 (useSimpleSpellHandlers) disjoint — untouched.

## Verdict

**(a) FLOOR MISSING ON A LIVE FACE.** The handler's default leg — `tempTeleportHandler.js:37` (dispatch gate) + `:317` (spend leg), pre-fix bytes — computed the Moonlight Step uses ceiling from the bare `evaluateAutoExpression('WIS modifier', playerStats)`, which resolves to the **RAW** Wisdom modifier (`getAbilityModifier` → `abilities?.find(…)?.bonus ?? 0`; negatives pass straight through — `abilityLookup.js:19-23`). No minimum-of-once floor. That leg is **LIVE** whenever the runtime bucket is absent (a fresh character) or null (the Long-Rest null re-arm): the floored seed (`wisGatedPool`, `trackedResources.js:615-618` = `Math.max(wis?.bonus || 0, 1)`) lives in in-memory `playerStats._trackedResources`, which the handler **never reads** — `getRuntimeValue` reads the runtime store, which only spend/recovery/manual-edit/LR-null ever write. A WIS-modifier ≤ 0 Moon druid therefore hit `currentUses ≤ 0` → the exhaustion face (slot fallback / "no uses remaining" refusal) where the book — and this lane's own seed + sheet max — grant a minimum of 1. **Bounded code fix landed** (the computation is the face; the data row is inert): floored the default-leg expression with the established `_min_1` idiom at both sites. The premise is **NOT stale** (verified at current bytes — the bare expression, the raw-modifier resolution, and the absent/null-bucket reachability are all present now; unlike the S140–S143 warnings).

## 1. Census [the uses face — row vs computation] — at current bytes

**The feature:** Moonlight Step — 2024 Druid, Circle of the Moon, level 10 (`public/data/2024/classes.json:4167-4188`: a `temp_buff` `moonlight_step_teleport` automation + a `resource_pool` automation with `conversion: spell_slot_to_moonlight_step`). 2024-EXCLUSIVE (5e `classes.json` carries no Moonlight Step row).

**Where the count comes from — four faces, only three enforce the floor:**

| Face | Location (pre-fix bytes) | Computes | Floor? |
|---|---|---|---|
| **Data row** | `2024/classes.json:4181` `uses_expression: "WIS modifier"` | — | **INERT** — the handler hardcodes its own expression; `resourcePoolHandler.js` returns a modal and never evaluates `uses_expression`; nothing reads `entry.usesMax`/`entry.uses` for the `temp_buff` `moonlight_step_teleport` effect. The row's description also omits "(minimum of once)" (#1265 F3). |
| **Seed** | `trackedResources.js:644` → `wisGatedPool` `:615-618` | `Math.max(wis?.bonus \|\| 0, 1)` → `_trackedResources.moonlightStepUses` | **ENFORCED** — pinned `trackedResourcesAdditional.test.js:355-368` ("moonlightStepUses: max(WIS,1) … WIS-missing/-negative floor 1", row 'Moon WIS -1 -> floor 1'). Writes the in-memory bucket, **not** the runtime store. |
| **Sheet max** | `CharClassFeatures.jsx:313` | `Math.max(abilityBonus(playerStats, 'Wisdom'), 1)` | **ENFORCED** (display only). |
| **Handler default leg** | `tempTeleportHandler.js:37` (dispatch gate) + `:317` (spend leg) | `evaluateAutoExpression('WIS modifier', playerStats)` = RAW modifier | **MISSING** — the enforcement face. |

**The default leg is live (the crux).** `getRuntimeValue` returns `null` for an absent key (`useRuntimeState.js:150-153`) and for a null-stored key. The runtime store's `moonlightStepUses` is written ONLY by: the spend decrement (`applyStepTeleportAdvantage`), the regain modal (`MoonlightStepResourceModal.jsx:141`), a manual sheet edit (`useTrackedResource.update`), or the Long-Rest null re-arm (`buildLongRestCharData` nulls every owner's `LONG_REST_RESOURCES` key — `moonlightStepUses` is registered at `restRules-constants.js:258` and is a `GATED_TRACKED_KEY` at `trackedResources.js:162`, so the owner reset fires). Therefore:
- **Fresh character** (bucket never written) → absent → `storedUses ?? usesMax` → the bare expression.
- **Every post-Long-Rest character** (bucket nulled) → null → the bare expression.

The floored seed never reaches the handler (different store). Corroborated by the lane's own landed `#842` comment ("an absent key keeps the rules-true usesMax default" — the absent-key default leg is a recognized live face) and by `bardicInspirationState.test.js:232/249-252` ("Fresh bard: no runtime uses key"). For a WIS +3 druid the bare expression coincidentally equals the seed (3); for **WIS modifier ≤ 0** it does not — the bare expression yields ≤ 0 → exhaustion, the book violation.

**Controls read, NOT edited:** the `#692` confirm-time empty-pool refusal (`confirmTeleport`, PP120 "either pays or refuses") and the `#842` NaN-GATE (refuse PRESENT non-finite stored buckets) — both LANDED, both verified green in the scoped set, neither touched.

## 2. Book face [cites]

**2024 PHB, Circle of the Moon, level 10, "Moonlight Step"** (verbatim, #1265 8-mirror verification — Roll20 Compendium + dndbeyond + dnd-wiki + rpgbot et al., all citing the same economy):

> "You magically transport yourself … As a Bonus Action, you teleport up to 30 feet … and you have Advantage on the next attack roll you make before the end of this turn. **You can use this feature a number of times equal to your Wisdom modifier (minimum of once), and you regain all expended uses when you finish a Long Rest. You can also regain uses by expending a level 2+ spell slot for each use you want to restore (no action required).**"

The census surfaces the **same** book face #1265 cited (uses = WIS modifier, minimum of once; Long-Rest regain; level 2+ slot → regain) — **no re-verification needed** (per the dispatch). The book grants a minimum of 1 use regardless of modifier; the handler's default leg denied it for modifier ≤ 0.

## 3. The fix — bounded code floor, idiom reused (not invented)

The computation is the face (the handler hardcodes the expression; the data row is inert), so the fix is a **code floor**, reusing the evaluator's established `_min_1` idiom — the exact mechanism for "ability modifier with a minimum of once":
- **Evaluator rewrite** `automationExpressions.js:466-469`: `expr.match(/^(.+?)_min_(\d+)$/)` → `Math.max(${min}, (${expr}))`. `'WIS modifier_min_1'` → folds WIS → `Math.max(1, (N))` → always a finite number ≥ 1 (no NaN risk; missing-WIS → `getAbilityModifier` 0 → 1, matching the seed).
- **Pinned** `automationExpressions.test.js:961-974` (reresolveAutomationUsesMax "honouring the min-1 floor": `resolve(-2).usesMax` → 1).
- **Data vocabulary**: sibling 2024 rows author `"WIS modifier_min_1"` (`2024/classes.json:2882, 3089, 4403, 4433, 8753, 8760, 8825`).
- **Sibling handler**: `mistyWandererHandler.js:44/:83` defaults to `'WIS modifier_min_1'` (the closest WIS-gated-uses analog).

**Both sites floored together (the coupling).** Dispatch gate `:37`→`:45` and spend leg `:317`→`:328` now both `evaluateAutoExpression('WIS modifier_min_1', playerStats)`. Flooring only the dispatch gate would open the modal for a modifier ≤ 0 druid while the unfloored spend leg skips the decrement (`currentUses ≤ 0` → no write) → the bucket stays absent → the gate re-grants the use forever (free-teleport loop). Both floor → 1 use granted, decremented to 0, then exhaustion. Byte-identical for positive modifiers (`Math.max(1, 3)` = 3).

**No data edit.** The census proved the counting face is the handler's hardcoded expression, not the row (`uses_expression` is inert — §1). The fence permits a data-row edit "ONLY if the census proves an authoring need"; it does not. The row's inert expression + description omission stay queued report-only (#1265 F3, data/rules lane).

**#842 comment left untouched (deliberate).** The landed NaN-gate comment (`:54` post-fix) still names the bare `'WIS modifier'`; the default leg now evaluates `'WIS modifier_min_1'`. The gate's logic (refuse PRESENT non-finite stored buckets) is unaffected and **strengthened** by the floor (the absent-key default is now genuinely rules-true). Left as-is to respect the landed-guard boundary; the new fix comment above the expression documents the current idiom. Recorded as follow-on F2.

## 4. Pins — 3 added (falsifier ×2 + control), none deleted/flipped

New describe block in `tempTeleportHandler.test.js`: **"moonlightStep uses floor — book minimum-of-once (fixpass#1269)"**. The `evaluateAutoExpression` mock mirrors the evaluator's pinned `_min_1` semantics (`'WIS modifier_min_1'` → `Math.max(1, wis)`; bare → raw `wis`), cross-referenced to `automationExpressions.test.js`:

| Pin | Claim | Discriminates |
|---|---|---|
| **Falsifier (dispatch)** | negative-WIS (−1) Moon druid + absent bucket → the uses-paid **teleport modal** opens (the book's 1 use), NOT the "no uses remaining" popup / slot fallback; + `toHaveBeenCalledWith('WIS modifier_min_1', stats)` | fails on the bare expression (raw −1 → exhaustion popup) |
| **Falsifier (spend)** | same character, `confirmTeleport` → `moonlightStepUses` decremented **to 0** (1 consumed), never skipped | fails on the bare expression (raw −1 → `> 0` false → no write → free-teleport loop) |
| **Control (positive)** | WIS +3 + absent bucket → decrement **3→2** (the floor does not clamp) | passes pre- AND post-fix (byte-identical — a true control, not a falsifier) |

**Existing controls verified green (unmodified):** #1265's lane pins — the empty-pool falsifier (`:563-612`), the paying-face controls (`:522-553`), the dispatch faces (`:179-274`), the uses-decrement rows (`:449-468`, incl. "uses never initialised (WIS-modifier max 3)" → 2), the §8.1 log-honesty/token-move faces (`:883-967`) — plus the teleport family (cla366-transposition, TeleportModal, CharActionModals.inline-modals, CharSpecialActions.moonlightStepSlotLatch) and the idiom controls (fontOfInspiration, warMagic) and the floor-evidence files (trackedResourcesAdditional, automationExpressions). Nothing deleted-to-pass.

## 5. Mutant evidence

Method: temporarily reverted BOTH expression strings to the bare `'WIS modifier'` (the defect) via `replaceAll`, ran the lane test, restored byte-exact via `replaceAll`.

- **Mutant (expressions reverted):** `tempTeleportHandler.test.js` → **2 failed | 51 passed (53)** — the sole failures are the two falsifiers (dispatch + spend). The positive control and all 50 pre-existing pins stayed GREEN. The pins discriminate the fix at current bytes, and the fix is surgical (positive modifiers + every existing face byte-identical).
- **Restore verified:** `grep -n "evaluateAutoExpression('WIS modifier"` → both lines (`:45`, `:328`) read `'WIS modifier_min_1'`; `git diff --stat` on the handler → 13 insertions / 2 deletions (11 comment lines + 2 expression lines added; the 2 original bare-expression lines removed) — no mutant residue.
- **Post-restore:** affected file GREEN (53) + full scoped set GREEN (284).

## 6. RAW vitest numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 (baseline, pre-edit) | scoped 9-file set | 9 | 281 | **0** |
| 2 (post-fix) | tempTeleportHandler.test.js | 1 | 53 | **0** |
| 3 (post-fix) | scoped 9-file set | 9 | 284 | **0** |
| 4 (MUTANT — expressions reverted to bare) | tempTeleportHandler.test.js | 1 | 53 | **2** (the two falsifiers — discriminating; control + 50 existing green) |
| 5 (post-restore) | tempTeleportHandler.test.js | 1 | 53 | **0** |
| 6 (post-restore) | scoped 9-file set | 9 | 284 | **0** |

Scoped 9-file set: tempTeleportHandler.test.js · tempTeleportHandler.cla366-transposition.test.js · CharActionModals.inline-modals.test.jsx · CharSpecialActions.moonlightStepSlotLatch.test.jsx · TeleportModal.test.jsx · fontOfInspirationHandler.test.js · warMagicSpellHandler.test.js · trackedResourcesAdditional.test.js · automationExpressions.test.js.

ESLint: `tempTeleportHandler.js` + `tempTeleportHandler.test.js` → exit 0, zero warnings (`--max-warnings 0`). No full-suite run (orchestrator owns the checkpoint sweep).

## 7. Follow-ons (charter triage)

- **F1 — data row inert + description omission (REPORT-ONLY → data/rules lane, NOT auto-dispatched):** `2024/classes.json:4181` `uses_expression: "WIS modifier"` is inert for counting (the handler hardcodes the expression — §1), and the row description omits the book's "(minimum of once)" — #1265 F3's existing report-only item. The census proved NO authoring need (the counting face is code, now floored), so the fence's data-edit condition is unmet and the row is untouched. If the data lane ever makes the handler row-driven, the row should author `"WIS modifier_min_1"` like its siblings. Hard gate 1 (book-silent design call) does NOT apply — the book is explicit; this is purely a lane-boundary hand-off.
- **F2 — #842 comment expression reference (DOCUMENTATION-ONLY, report-only):** the landed NaN-gate comment (`tempTeleportHandler.js:54` post-fix) still names the bare `'WIS modifier'`; the default leg now evaluates `'WIS modifier_min_1'`. Left untouched to respect the landed-guard boundary; the gate's logic is unaffected (strengthened by the floor). A one-word comment refresh is available to the orchestrator if desired.
- **F3 — sibling idiom confirmation (INFORMATIONAL, out of fence):** `mistyWandererHandler.js:44/:83` already defaults to `'WIS modifier_min_1'` — cited as idiom evidence for the fix, not a defect claim. (Its trailing `|| 1` is a separate lane's concern; not adjudicated here.)

## Footprint

**2 files edited**, both inside the fence: `src/services/automation/handlers/class-warlock/tempTeleportHandler.js` (2 expression floors + 2 fix comments) and `tempTeleportHandler.test.js` (1 new describe block, 3 tests). **No data edit** (authoring need unproven — §3). **No campaign data touched** (test-campaign lockdown intact — zero campaign writes of any kind). Git read-only throughout. The other files in `git status` (`tempHpBuffHandler.js`, `triggerSpells.js`, `test-maintain-bugs.md`, `fixpass-1272-*`) are parallel in-flight work from other fixpasses — **not this pass's footprint**.

## Law compliance

JavaScript/ES modules · **no silent fallbacks introduced** (the `_min_1` suffix is a rule-defined floor the evaluator computes, not a `||`-style fabrication; the #842/#692 guards are untouched) · no game-state timers · no backward-compat branches · no test deleted (3 added) · book governs (verified §2) · the landed idiom reused, never reinvented (§3) · scoped verification only (no full suite) · RAW numbers reported (§6) · premise verified at current bytes, not stale (the S140–S143 valve checked).
