# fixpass #1249 — S131: targetEffects ladder honest absence (item 21 self-adjudicated — the fabricated final rung retires per B5-13)

**Executor:** LOCAL subagent (leaf), fixpass #1249. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S131 — "targetEffects ladder honest absence [item 21 self-adjudicated]: the fabricated final rung retires per B5-13."
**Predecessor records read at current bytes:** `.opencode/plans/resolved/fixpass-1148-brutal-strike-label.md` (§8.3 = the item-21 census cite) + `.opencode/plans/fixpass-1244-savedc-guard-completion.md` (the B5-13 landed guard idiom: validate-first + loud `console.error` + honest refusal + zero fabricated writes; strongest-form pin flip; mutant-battery discipline).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run.

---

## FENCE (honored — exactly 2 source files edited + this record)

`src/services/combat/steps/attackRollDamageCalc.js` + `src/services/combat/steps/attackRollDamageSteps-bonuses-basic.test.js` — the ladder lane file #1148's record names + its test file. NEVER touched: the in-flight lanes (#1247: saveProcessing.js / SaveAttackAoeModal.jsx / brutalStrikeGrants.js / giantAncestryTraits.js / attackRiderHandler.js / saveAttackHandler.js / conditionEffects.js; #1248: the storeSpellLastAttack caller lanes), `public/data/**` (read-only census only), `public/campaigns/**`, the queue file (orchestrator-owned — S131 can be marked done), every other dirty working-tree file (verified distinct by git-diff at pass end).

---

## 1. #1148 census cite (the item-21 origin, verbatim from the resolved record §8.3)

> **targetEffects label-ladder final rung** — `attackRollDamageSteps-bonuses-basic.test.js:331-342` (t6): the GM damage_bonus ladder (`te.label > te.damageType > attack.damageType`) falls to a fabricated `[same_as_weapon]` rung when all three are absent. Same fabrication class, but the ladder-rung design may be an intentional GM-die contract → **book-silent design call territory: owner short-list** (hard gate 1), not auto.

The 2026-12-22 self-adjudication pass (gated.md @ bd8017f6b) answered it under the owner's standing rule: **RETIRE THE FABRICATION PER B5-13** — the book is silent on the final rung, so the ladder honestly stops at the last book-true rung; inputs beyond it receive honest absence/refusal, never a fabricated value.

## 2. The ladder at CURRENT bytes (verify-first — #1148's cites had drifted)

**Face:** `attackRollDamageCalc.js:248` (pre-edit), inside `buildTargetEffectsStep`'s rider loop:

```js
const dt = te.label || (te.damageType || ctx.attack?.damageType || 'same_as_weapon').toLowerCase();
```

The census pin was `attackRollDamageSteps-bonuses-basic.test.js` t6 (:337-348 at pass start — drifted +6 from #1148's :331-342 cite): seed `{ effect: 'damage_bonus', damageExpression: '1d6' }` + typeless attack ctx → expected `'1d8+3 + 1d6 [same_as_weapon]'` + drain-to-evict.

**Census verdict: the ladder is INTACT — the fabricated final rung was LIVE; the ladder had NOT been reshaped since #1148.** Work proceeds.

**The four rungs, face map (pre-edit):**

| # | Rung | Old output | Status |
|---|---|---|---|
| 1 | `te.label` (truthy) | VERBATIM (outside the lowering parens) | book-true — control |
| 2 | `te.damageType` (truthy) | lowered | book-true — control |
| 3 | `ctx.attack?.damageType` (truthy) | lowered | book-true — control |
| 4 | `'same_as_weapon'` (all three falsy) | lowered token = **fabricated label** | **RETIRE** |

Adjacent corrupt faces the old chain accepted/died on: the DECLARED `same_as_weapon` token on rung 2/3 → emitted `[same_as_weapon]` verbatim (the #1148-6b/#1161-t12 token leak); a truthy non-string `damageType` → `(42).toLowerCase()` TypeError (the #1161-t13 crash face); whitespace-only label/type → emitted verbatim.

**Producer census (#1249, read-only):**
- The ONLY production `effect: 'damage_bonus'` te-row producer is the option-modal builder `automationInfoBuilder/attack.js:98-104` (`mapAutomationEffectOption`) — stamps `name` (never `label`), `damageExpression: effect.dice || '1d6'`, **`damageType: effect.damageType || ''`** (the builder's absence idiom; never the token, never `label`).
- Disk `same_as_weapon` census (5 files, 7 rows: classes.json:467/:9258, 2024/classes.json:402/:559/:722/:889/:9043, 2024/feats.json:1423): ALL are `automation`-block rows (Frenzy / Sneak Attack / Brutal Strike / Heavy Weapon Mastery — `type: 'damage_bonus'`/`'attack_rider'` automation) riding the attackRollBonuses/executeAttackRider lanes (#1148/#1154/#1161 territory) — ZERO are option-modal `effects`/`options` rows, so **no disk row can ever stamp the token (or anything) as `te.damageType` on this bucket**. The declared-token face on this lane is hand-built/corrupt-only (same closure #1161 recorded).
- The GM manual-add UI (`EffectAdder` / `targetEffectDefinitions.js`) has NO `damage_bonus` entry — GM manual damage_bonus rows come only through the option-modal lane above.
- Pipeline attack rows are equipment-derived (#1161 census — "#1123 typeless-zero; buildNormalizedAttack ← autoDamage ← equipment.json"), so the healthy face resolves via rung 3; every refusal face is corrupt-only/hand-built.

## 3. The retirement (landed)

**Resolver — the #1161 idiom composed over this lane's three rungs** (`attackRollDamageCalc.js`, file-private, above `buildTargetEffectsStep`; full fixpass/producer-census comment block at :222-243):

```js
function targetEffectRiderLabel(te, ctx) {
  if (typeof te.label === 'string' && te.label.trim() !== '') return te.label;
  for (const authored of [te.damageType, ctx.attack?.damageType]) {
    if (typeof authored === 'string' && authored.trim() !== '' && authored !== 'same_as_weapon') {
      return authored.toLowerCase();
    }
  }
  return null;
}
```

- Rung 1 verbatim (the old chain's rung 1 sat OUTSIDE the lowering parens — byte-identical); rungs 2/3 lowered (the old chain's `.toLowerCase()` preserved). **The three book-true rungs are byte-identical to the old chain** (t5 pins all three — unchanged).
- `null` = unresolvable: absent / empty / whitespace-only / declared-token / non-string on every leg. A token is a DECLARATION, never a default; the ladder honestly stops at rung 3.

**Caller — validate-first + loud refusal + rider survives** (the loop at :276-295):
- The gate runs **BEFORE the roll** (#1148's ordering: "zero contribution, zero writes — no dice"): `dt === null` → loud `console.error` + `continue` — zero formula bytes, zero total/rolls mutation, **zero dice**.
- **The refused rider is NOT consumed:** `refused` Set + `remaining = stored.filter(te => te.effect !== 'damage_bonus' || refused.has(te))` — the bucket POST carries the rider forward for the next attack. This is the #1148/#1161 "resource never spent on a corrupt face" law composed onto this lane's bucket drain (the GM-placed die is never silently destroyed on a corrupt face — the old face either fabricated a label OR drain-evicted the rider; now neither).
- Refusal message (family shape, names the gate's faces): `[attackRollDamageCalc] targetEffects damage_bonus rider cannot fold — no resolvable label (label absent/empty; damageType absent/empty/same_as_weapon on the effect AND the attack row): zero contribution, rider stays in the bucket`.
- The B2-1 fleet-rider-crit comment + crit logic (`wasCrit`/`rollExpressionDoubled`/`markCritDoubledGroups`) untouched; the expressionless drop leg (t5) and the null-roll skip-but-consume leg (t5) untouched (label resolves → not refused → existing `if (r)` skip path).

**Retired:** the `|| 'same_as_weapon'` tail (residue-grep: the tail survives in src ONLY as comment cites — "retired … tail FABRICATED" — zero live code faces lane-wide or repo-wide).

## 4. Pins flipped/added (strongest form — never delete-a-test-to-pass)

| # | File | Action |
|---|---|---|
| 1 | bonuses-basic t6 | **FLIPPED** — the fabrication-blessing pin (`'1d8+3 + 1d6 [same_as_weapon]'` + drain-to-evict) → the refusal falsifier: formula byte-identical (`1d8+3`), `rollExpression` NOT called (validate-first — zero dice), `console.error` ×1 containing `same_as_weapon`, `setRuntimeValue` POST carries the rider forward, `deleteRuntimeKey` NOT called. Decisive against the old fabricated face, a silent return, consuming the rider on refusal, AND rolling the die anyway. |
| 2 | bonuses-basic t6b | **ADDED** — the declared-token face: token on `te.damageType` AND token on the attack row (both cases, loop) → loud refusal ×2, rider survives, no drain. Independently pins the resolver's token leg (the old chain emitted `[same_as_weapon]` verbatim from rung 2/3 — the #1148-6b/#1161-t12 leak retired on this lane). |
| 3 | bonuses-basic t6c | **ADDED** — the builder `''` absence idiom + non-string corrupt `damageType` (42) → loud refusal ×2, no TypeError crash, riders survive (the #1161-t13 faces retired here with the resolver; the `''` fall-through to a TYPED attack row still resolves via rung 3 — pinned by t5's leg-3 rider). |
| 4 | bonuses-basic header test-map | **COMMENT ACCURACY** — count `12→11→10→13→16`, t6 described as the refusal falsifier + t6b/t6c noted (#1249 S131); the drifted `:247`/`:272` line-cites replaced with step names (drift-proof). |
| — | attackRollDamageCalc.js | **GUARD LANDED** — +48/−2 (resolver + comment block, validate-first caller gate, refused-set bucket drain; the fabricated tail retired). |

**Controls kept byte-identical:** t4 (guard table ×3 + both write lanes silent), t5 (the three book-true rungs: `Radiant Hex` verbatim > `cold` lowered > `slashing` lowered + the expressionless drop leg + the null-roll skip-but-consume leg + the exact consumed-clear write), t5b (the crit face), t7-t13 (the superiority lane — untouched). Test count 13 → 16 (net +3: one flip + two adds; zero tests deleted).

## 5. Mutant evidence (all reverted; residue-grep clean)

| Mutant | State | Run | RAW | Reading |
|---|---|---|---|---|
| **M1** | Resolver's final `return null` → `return 'same_as_weapon'` (the fabrication resurrected on every unresolvable face) | bonuses-basic | **3 failed / 13 passed (16)** | **EXACTLY t6 + t6b + t6c redden** — the three falsifier pins are the guard's load-bearing pins; every control (t4/t5/t5b + the superiority lane) stays GREEN — guard-INDEPENDENT by construction (book-true rungs never reach the final return). |
| **M2** | Token-leg admission (the `!== 'same_as_weapon'` check dropped) | bonuses-basic | **1 failed / 15 passed (16)** | **EXACTLY t6b reddens** — the token leg is independently pinned; t6/t6c stay green (their faces carry no token). |

M3 (combined) skipped per no-wasted-work: M1's red set already contains M3's (the token fold under M3 is also a fabrication-return), and M1+M2 fully establish the map — falsifier cluster ↔ guard, controls ↔ guard-independent.

**Residue:** post-mutant restore verified — `grep "same_as_weapon" attackRollDamageCalc.js` shows only the comment cites (:224/:240), the resolver's token check (:247), the refusal message (:286), and the pre-existing #1161 superiority-lane faces (:311/:332/:368); the fabricated tail is gone from code. Repo-wide `\|\| 'same_as_weapon'` grep: 20 hits, ALL comment cites (the #1148 §8.1 follow-on `handleSuperiorityBonuses.js` is already landed+commented) — zero live fabrication tails remain anywhere in src.

## 6. RAW verification numbers (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | bonuses-basic landed (t6 flipped + t6b/t6c added + controls t1-t5/t5b/t7-t13) | 1 | 16 | **0** |
| 2 | Controls — the ladder lane family: attackRollDamageSteps.test.js (golden census: names/subscribe/emit) + attackRollDamageSteps-automationBonuses.test.js (the brutal lane's `targetEffects: []` seed — the nearest neighbor) | 2 | 58 | **0** |
| M1 | MUTANT — fabrication resurrected | 1 | 16 | **3** (exactly t6/t6b/t6c, as designed) |
| M2 | MUTANT — token-leg admitted | 1 | 16 | **1** (exactly t6b, as designed) |
| F | FINAL restored consolidated re-run (post-mutant-restore): bonuses-basic + census + automationBonuses | 3 | 74 | **0** |

- **Lint:** `npx eslint src/services/combat/steps/attackRollDamageCalc.js src/services/combat/steps/attackRollDamageSteps-bonuses-basic.test.js --max-warnings 0` → CLEAN (exit 0).
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged; the pass adds no timers).
- **Dependency map:** bonuses-basic is the ONLY test file seeding non-empty `damage_bonus` te buckets (grep-verified); the step-composition census (attackRollDamageSteps.test.js) is name/subscribe/emit-only; conditionEffectsCompute.test.js:325's `damage_bonus` row is the conditionEffects compute lane (different module, #1247's fence — untouched, not a dependency).

## 7. Git state (for the orchestrator's checkpoint)

HEAD `9c3e252b6`. Both fence files CLEAN at pass start; this pass's hunks are the only edits to them (+48/−2 calc, +85/−10 test). The working tree carries other in-flight passes' changes (#1247/#1248 lanes + the data-authoring dirty files) — untouched; my 2 files are git-diff-verified distinct.

## 8. Follow-ons (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[Queue note — orchestrator action] S131 COMPLETE** — the fabricated final rung is retired; `test-maintain-bugs.md` S131 can be marked done (the queue file is outside this fence).
2. **[Observation — no dispatch recommended] two corrupt-only behavior shifts, both family-idiom-consistent and documented in the landed comment block:** (a) whitespace-only `label`/`damageType` faces now fall through to the next leg / refuse instead of emitting the whitespace verbatim (the #1161 trim-empty idiom — zero production producers can author them: the option-modal builder stamps `''` or a feature-data type); (b) a rider that is BOTH unparseable-expression AND label-unresolvable now refuses loud + survives instead of being silently drain-consumed (the old face destroyed the GM's die with zero signal — the fail-open silent-loss shape B5-13 forbids). Both faces are corrupt-only/hand-built per the §2 producer census; no healthy-disk row reaches either.
3. **[Closed — verified this pass] the #1148 §8.1 follow-on (`handleSuperiorityBonuses.js:20`)** is ALREADY LANDED (its :17 comment reads "The retired `|| 'same_as_weapon'` tail FABRICATED…"; its test :90 pins the refusal) — no action.
4. **[No new fabrication tails] repo-wide residue-grep:** zero live `|| 'same_as_weapon'` code faces remain in src (all 20 hits are comment cites) — the Class-A `same_as_weapon` family is closed lane-wide; S131 was the last member.

## 9. Rulings NOT re-adjudicated

- Item 21's self-adjudication (2026-12-22, under the owner's standing rule): retire the fabrication, the ladder stops at the last book-true rung, inputs beyond receive honest absence/refusal — executed as ruled.
- The B5-13 guard idiom (#1244/#1242 banked shape): validate-first + loud `console.error` + honest refusal + zero fabricated writes — reused.
- #1161's resolver semantics (token = declaration never default; trim-empty = absent; non-string = refuse, not crash) — composed, not re-ruled.
- #1148's validate-first-before-roll ordering + the latch/uses-untouched doctrine (resource never spent on a corrupt face) — reused.
- The three book-true rungs' semantics (label verbatim; types lowered; the attack-row borrow leg) — byte-identical, pinned unchanged by t5.

## SUMMARY OF OUTCOMES

- **Census verdict:** the ladder was INTACT at current bytes — the fabricated final rung (`|| 'same_as_weapon'`, `attackRollDamageCalc.js:248` pre-edit) was LIVE; the census pin (bonuses-basic t6) had drifted +6 lines but was otherwise unchanged; no reshaping since #1148. Work proceeded.
- **Retirement LANDED:** the fabricated final rung dies; the #1161 resolver idiom composed over the lane's three book-true rungs refuses every beyond-rung face (absent/empty/whitespace/declared-token/non-string) with validate-first ordering (zero dice), loud `console.error`, zero formula bytes, and the rider NEVER consumed on a corrupt face (stays in the bucket for the next attack). The three book-true rungs are byte-identical (t5 controls unchanged). Residue-grep: zero live fabrication tails lane-wide or repo-wide.
- **Pins:** t6 FLIPPED strongest-form (falsifier — decisive against the fabricated face, silent return, rider consumption, and the rolled-die-anyway face); t6b/t6c ADDED (the declared-token leg + the `''`/non-string crash faces, each independently load-bearing per the mutant battery). Zero tests deleted.
- **RAW: 5 scoped runs (16/16 landed · 58/58 controls · M1 3-failed-exactly-the-falsifiers · M2 1-failed-exactly-t6b · 74/74 final consolidated) — 0 failed on every landed/final run · lint clean (2 files, --max-warnings 0) · no-timers OK · 2 in-fence files changed (+48/−2, +85/−10) · the S131 ladder fabrication is retired; the Class-A `same_as_weapon` family is closed repo-wide.**
