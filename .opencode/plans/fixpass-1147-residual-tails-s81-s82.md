# fixpass #1147 — Residual-Tail Completion: S81 + S82 (LANDED)

**Scope:** bundled LOCAL dispatch — the #1141/#1142-class leftover tails.
**Charter classes:** S81-F1 Class A (no-fallback guard) · S81-F5 Class E (dead-code delete) · S82 Class C (family extension of #1142 face [a]'s adjudicated shape).
**Fences honored:** only the four MAY-TOUCH handler/builder files + co-located tests touched. #1144's set (classes.json WOtE rows, strideOfTheElements*/destructiveStride*, manifest), #1145's set (spells.json ×2 + spell-damage engine), spellCalc.js, monsters.json/2024-feats.json/spellGates.js/races.json, `public/campaigns/**` — ALL UNTOUCHED.

---

## S81-F1 — `auto.duration || 'until_start_of_next_turn'` (reactionDebuffHandler.js)

### Census (re-derived at current bytes)
- Tail located: `reactionDebuffHandler.js:690` (pre-edit) — `const duration = auto.duration || 'until_start_of_next_turn';` feeding the protection te stamp in `handleAttacksVsAlly`. This is the THIRD tail on the Protection face (#1141's census; the ruling named only the two entangled RANGE fallbacks).
- Producer census — ALL THREE healthy producers AUTHOR `duration: 'until_start_of_next_turn'`:
  1. 5e Protection fighting-style synth — `rules-fightingStyles.js:53`
  2. 2024 Protection fighting-style synth — `rules-fightingStyles.js:89`
  3. 2024 Protection feat row — `public/data/2024/feats.json:2369` ("duration": "until_start_of_next_turn")
- **Verdict: corrupt-only** → guard per the landed idiom. No entanglement (the te stamp is the sole consumer of the value in this lane; the builder's `reaction_debuff` entry emits NO duration field at all — reaction.js:170-184, so there is no builder-side twin).

### Decision — GUARD (Class A)
- New `resolveAttacksVsAllyDuration(auto)` resolver beside `resolveAttacksVsAllyRangeFeet` (shape mirrors `resolveWardingFlareRange` #1122 — absence-only guard; authored token rides verbatim; a book-true authored default is still a fabrication per the #1092 S16 lineage).
- Guard placed with the range guard — **validate-first, BEFORE the gate** — so the gate's refusal rows stay purely range faces. Loud `console.error` + W13=A refusal row (machine token **`duration_missing`** — the `range_missing` twin, same face semantics) + honest popup ("…carries no usable duration. Nothing was spent.") + ZERO writes (te/spend never run).
- Tail deleted; the te stamp now consumes only the validated authored face.

### Pin handling
- `attacksVsAlly.test.js` fixture: `BASE_AUTOMATION` now **authors** `duration: 'until_start_of_next_turn'` (matching every real producer — the fixture was riding the fabrication tail; no-legacy law: fixtures migrate with the change).
- NEW strongest-form pins (+3, `corrupt duration face` describe): no duration / blank / non-string → popup full-shape + `duration_missing` refusal row + `console.error` ×1 + zero-commit census (te, spend, dice, heal) + validate-first channel census (findLastAttack ×1, no position/range channels).
- Controls: the #1141 landed pins (attacksVsAlly family: gate refusals, corrupt-range face, upsert census, success leg) all pass **byte-identical** — the healthy lanes' authored duration equals the old fabricated default, so every expected te array is unchanged. The custom-duration leg (`1_round`) still rides.

---

## S81-F5 — builder `'protection'`-type entry (automationInfoBuilder/reaction.js)

### 100%-sure-bar verify-trace (all producers, all consumers, git history)
**Producers (anything that can reach `DISPATCH['protection']` — the lookup key is `feature.automation.type`, automationInfoBuilder.js:48-53):**
1. Disk rows: `grep '"type": "protection"' public/data/` → **ZERO hits**. `git log --all -S '"type": "protection"' -- public/data` → **ZERO commits** — no row in history ever carried it.
2. Synth producers: `rules-fightingStyles.js:42/:77` carry the FEATURE-level `type: 'protection'` but their `automation.type` is **`reaction_debuff`** — never the builder key. Same for the 2024 Protection feat row (`2024/feats.json:2365` — `reaction_debuff`).
3. Handler registry: `automation/index.js` has **no `protection` handler key** (only `reaction_debuff: handleReactionDebuff` at :348) — the press lane could never execute the type anyway.
4. Historical owner: a standalone `protectionHandler.js` existed at birth and was **deleted in 055ed57a7** ("Interception - Fighting Style"); the builder entry was orphaned there.
5. Test-only producers: `protection.test.js` (#954) + `reaction.test.js` census — hand-built fixtures.

**Consumers (of the emitted `info.type === 'protection'`):** `routeAutomation` → `ROUTES['protection']` (automationRouter.js:225, reactions bucket). With no producer, the route can never fire. No other consumer of `reactionHandlers.protection` exists (grep-verified; facade `automationInfoBuilder.test.js` has zero protection references).

**Git history:** entry added 4856a6004 ("Add fighting styles", 2026-06-28) alongside the synths — born dead (the synths it was meant to serve route `reaction_debuff`).

**Verdict: production-dead since birth → DELETE (Class E).** The honest Protection lane is `reaction_debuff` → `reactionDebuffHandler` (effect `disadvantage_on_attacks_vs_ally`), fully guarded by #1141/#1147.

### Decision — DELETE + honest pin handling
- `reaction.js`: entry deleted with an inline deletion record (the steps/index.js:43-52 buildGenericSteps precedent), naming the census, the git cites, and the residual router note.
- `protection.test.js` (#954): protection slice pins DELETED WITH the handler (old→new map in the header records why — "deleted here, not migrated: there is no builder left to pin"); the **shield slice is byte-untouched** (exact envelope, non-vacuous casting_time override, '' falsy leg).
- `reaction.test.js`: `ENVELOPE_OWNED_ELSEWHERE` → `['shield']` (the census guard `Object.keys(reactionHandlers)` now proves the deletion — any re-add fails the matrix); header updated.
- Zero deleted-to-pass: every removed pin pinned a deleted function; the surviving lanes ran green unchanged.

---

## S82 — portentHandler:249 + autoRerollHandler:29/:40 — the `|| 'unknown'` engine-face twins (Class C)

### Evidence package applied (from #1142 face [a], outcome-faithful #661 shape)
- **Apply:** bare `[damageType]` single-entry array — the engine's `classifyDamageTypeDetails` skips absent entries (`applyDamage.js:66 if (!dt) continue`) → no resistance/immunity match → FULL damage, mechanically identical to the fabricated 'unknown' (nothing in the 13-type vocabulary carries 'unknown').
- **HARD CONSTRAINT honored:** NEVER pass `[]` into `applyDamageToTarget` — the engine THROWS on empty damageTypes (`computeDamageAfterResistancesWithDetails`, `applyDamage.js:82`). The filter(Boolean)→[] form is NOT passable through this seam.
- **Record restoration:** the engine stamps the campaign lastAttack VERBATIM (`stampLastAttack` applyDamage.js:1554 → `buildLastAttackUpdate` :218 `damageTypes` as-is) — the bare `[undefined]`/`[null]` would persist as `[null]`, a shape #658 forbids ("honest, never [null]") that crashes the Thought Shield reader (`reactionDamageHandler.js:1309`). Typeless-only: read-back + `{ ...record, damageTypes: [] }` overwrite (the #661 AOE-summary shape; the reactionBonusHandler `restoreTypelessReversalStamp` twin). Typed faces: zero extra calls — byte-identical.

### portentHandler.js
- :249 `[context?.damageType || 'unknown']` → bare `[context?.damageType]` (the portent carry stamps `damageType: lastAttack?.damageType || null` at :71 — the typeless face is `[null]`, engine-skipped).
- New file-local `restoreTypelessPortentStamp(campaignName, targetName)` (the reactionBonusHandler helper shape, including the loud read-back-missing console.error); called only when `!context?.damageType` and the apply succeeded.
- No 'unknown' pin existed in portentHandler.test.js (#1142 grep-verified; re-verified) → no flip; NEW pins added:
  - Healthy control (typed 'Slashing'): apply called with `['Slashing']` byte-identically + ZERO restoration calls.
  - Typeless: apply called with `[null]` (not `['unknown']`) + `setRuntimeValue('campaign','lastAttack', objectContaining({damageTypes: []}))` + the "Damage rolled: 8." claim UNCHANGED (outcome-faithful) + zero console.error.

### autoRerollHandler.js
- :29 `[attackEvent.damageType || 'unknown']` → bare `[attackEvent.damageType]` + `restoreTypelessRerollStamp` typeless-only leg (same helper shape).
- :40 damage-log row `damageType: attackEvent.damageType || 'unknown'` → `|| null` — the fleet's single-type-field honest-null idiom (damageRollback.js:193 / savePrompt.js:76 / the engine's own `primaryDamageType: damageTypes[0] || null`, applyDamage.js:214). Class D: same row class → same honest stamp; no fabricated type word in the claim.
- Fence-check honored: the #1023-era bardic dual-key (`resolveBardicInspirationDie`, handle() :716) is untouched — the edit is confined to `applyMissTurnedHitDamage` (the single shared seam used by both handleAttackRoll and rerollAttackLeg).
- **Pin flip (the damagePaths pin, strongest-form):** `autoRerollHandler.damagePaths.test.js` "floors a missing damageType at 'unknown'" → **"rides a missing damageType as honest absence (#1147)"**: apply arg `['unknown']` → `[undefined]`; log row `damageType: 'unknown'` → `null`; NEW restoration pin (`damageTypes: []` overwrite keyed to the campaign lastAttack record). Healthy-lane byte-identity control ADDED to the first typed test: `setRuntimeValue` NOT called with a `damageTypes: []` restoration. The radiant/typed lanes pass byte-identical.

---

## Verification — RAW numbers (every run)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | reactionDebuffHandler.attacksVsAlly.test.js (first pass) | 1 | 15 | 0 |
| 2 | reaction.test.js + protection.test.js + interception.test.js | 3 | 23 | 0 |
| 3 | autoReroll 5-file family + portentHandler.test.js (mid-pass; 2 portent pins used expect.anything() vs null cs — fixed in-lane) | 6 | 125 | 2 |
| 4 | portentHandler.test.js (re-run after fix) | 1 | 34 | 0 |
| 5 | **reactions/ whole dir** (family incl. #1141 attacksVsAlly pins as controls + woundingFlare/cuttingWords/branches/uses/earlyExits/defaultPath/disadvantage) | 27 | 521 | 0 |
| 6 | **automationInfoBuilder/ whole dir + facade automationInfoBuilder.test.js** | 30 | 364 | 0 |
| 7 | **autoReroll family** (damagePaths + main + attackRoll + miscPaths + soul-blades) | 5 | 91 | 0 |
| 8 | **earlyReturns-generic.test.js canary** | 1 | 5 | 0 |

- `npx eslint` on all 9 touched files: **clean (exit 0)**.
- `npm run lint` (full): **clean** — zero warnings, zero errors. No foreign transient errors surfaced in this run (the #1144-era 'STRIDE is not defined' class did not reproduce).
- `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign** (no timers added).
- Full suite NOT run (orchestrator checkpoint sweep owns it).

## Pin flips summary (old → new evidence)
1. `autoRerollHandler.damagePaths.test.js` — "floors a missing damageType at 'unknown'" → "rides a missing damageType as honest absence (#1147)". Old evidence blessed a fabricated type word into BOTH the apply arg and the log claim; new: bare `[undefined]` apply + `null` log claim + `[]` record restoration — outcome-faithful (full damage, unchanged claim text), fabrication retired.
2. `attacksVsAlly.test.js` BASE_AUTOMATION — fixture no longer rides the duration fabrication tail (authors the token like every real producer); corrupt-only face now pinned with 3 refusal cases.
3. `protection.test.js` — protection-slice pins deleted WITH their handler (nothing left to pin); shield slice byte-identical.
Zero pins deleted-to-pass; every healthy-lane control ran green byte-identical.

## Follow-ons (triaged at filing)
- **F1 (Class E family extension — auto-dispatch material, OUT of this fence):** `automationRouter.js:225` still lists `'protection'` in the reactions-bucket ROUTES — now inert metadata for a type no builder emits (the delete removed the only producer). One-line removal + the #767-style honest-gaps comment. automationRouter.js was NOT in the #1147 MAY-TOUCH fence → filed, not touched.
- **F2 (informational — no action):** `portentHandler.js:40` `eventData.targetName || 'unknown'` is the display-label face for a MISSING TARGET NAME ("Attack vs unknown") — a different family (name display, not damage type), not cited by S82, left as-is. Same for the portent `handle()` guard faces.
- **F3 (informational):** `rules-playerStats-fightingStyles-feats.test.js:232/:274` fixture rows carry the feature-level `type: 'protection'` + `automation.type: 'reaction_debuff'` — consistent with the trace (the builder key was never theirs); no migration needed.
- No owner short-list items: no hard gate hit (no pinned-intentional contract, no semantics question, no book-silent call, no campaign data).
