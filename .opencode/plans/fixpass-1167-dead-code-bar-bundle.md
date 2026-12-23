# fixpass #1167 — S97 + S99: the bundled Class E dead-code bar dispatch (two census-first faces, each with its own 100%-sure trace)

**Date:** 2026-12-22 · **Lane:** LOCAL · **LEAF EXECUTOR:** no subagents, no re-adjudication, git read-only, scoped vitest only, campaign data untouched.

**Queue lines:** `.opencode/plans/test-maintain-bugs.md:108` (S97 — face C `_selectedOption` lane, NO production writer, #1159's census) + `:110` (S99 — attackRollDamageCalc.js consume's unread boolean return, pre-existing, #1161's record).

**Reference packages:** #1159 (`.opencode/plans/fixpass-1159-cleave-option-token-family.md` — S97's origin: face C's `_selectedOption` census, §8 follow-on) + #1161 (`.opencode/plans/fixpass-1161-attackRollDamageCalc-token-face.md` — S99's origin: consume's unread boolean, §9 follow-on) + the deletion precedents #1149 (the 1,613-line spell-lane DELETE at the 100% bar) + #1160/S96 (the born-dead corrosion field — `git log --all -S` empty).

---

## 1. Verify-first re-derivation at CURRENT bytes

Both faces live in files that carry OTHER lanes' landed-uncommitted edits (the dispatch's NOTE): `attackRollPostDamage.js` + `attackRollDamageSteps-featureDamage.test.js` carry #1159's S87 edits; `attackRollDamageCalc.js` carries #1161's S93 edits. Read at current bytes, NOT attributed, NOT reverted — their healthy lanes are byte-identity controls throughout. `git status --porcelain` at read time confirmed all three `M` (pre-existing foreign owners).

| Cite (dispatch/queue) | Current bytes (pre-edit) | Status |
|---|---|---|
| S97 — face C `_selectedOption` lane | `attackRollPostDamage.js:174-246` `resolveUnarmedRiderOption(ctx, rider, ps, damage)` — `optKey = _${rider.name}_selectedOption` read (:176) + `if (stored) {...}` damage_bonus branch (:177-230) + the modal-pause branch (:231-244) | CONFIRMED — the stored branch is the dead lane; the modal branch is live |
| S97 — the lane's #1159 resolver | `unarmedOptionDamageLabel(opt, rider, attack)` (:163-172) + the #1159 census preamble (:144-162) — called ONLY at :212 (inside the stored branch) | CONFIRMED — orphaned once the stored branch goes |
| S97 — the imports the stored branch alone uses | `markCritDoubledGroups` (:2, used :220 only) · `resolveDiceExpression` (:3, used :217 only) | CONFIRMED orphaned (`rollExpression`/`rollExpressionDoubled` STAY — used :384/:432/:661/:1032) |
| S97 — the caller | `attackRollPostDamage.js:297` `await resolveUnarmedRiderOption(ctx, rider, ps, damage)` | CONFIRMED |
| S99 — consume's boolean return | `attackRollDamageCalc.js:301-325` `consume` closure — `return false` (:314 label-null), `return true` (:322 fold), `return false` (:324 unarmed) | CONFIRMED — the return shape is pre-existing (#1161 §9: "the old code had the same shape") |
| S99 — the four call sites | `:327 consume('feintingAttackDieValue', defaultDmg)` · `:330 consume('pendingRiposteDieValue', ...)` · `:331 consume('attackRiderDieValue', ...)` · `:334 if (isMelee) consume('lungingAttackDieValue', ...)` — ALL discard the return | CONFIRMED — zero assignments, zero conditionals |

---

## 2. [S97] face C `_selectedOption` lane — 100%-sure bar trace → **DEAD (BORN DEAD) → DELETE**

### Producers — who could EVER write `_selectedOption`? → ZERO, repo-wide
- **Whole-repo census** (`grep -rn '_selectedOption'` across src/ + server/ + public/, excluding node_modules/dist/plans): the ONLY occurrences in the entire repo are (a) `attackRollPostDamage.js:175` — the step's own key construction + read/clear, and (b) `attackRollDamageSteps-featureDamage.test.js` — test seeds + assertions. **ZERO production writers anywhere.** Every other `selectedOption*` hit repo-wide is the UNRELATED `selectedOptionName` function-parameter family (openHandTechniqueHandler / revelationInFleshHandler / metamagicRules / OpenHandTechniqueModal) — a different concept, not this runtime key.
- **The live flow never writes it:** face D `handleEnhancedUnarmedChoice` (`useModalHandlers.js:269-339`) applies the chosen option directly via `proceedWithDamage` and stamps the `_usedRound` once-per-turn latch (`:330`) — it NEVER writes `_selectedOption`. Face E (`buildDamageTypeChoicePayload`, useAttackDamageResolution.js) is a modal onChoose handler (receives the selection as a parameter; the census confirms it never touches the `_selectedOption` store key).

### Consumers — who reads it? → only the lane's own read
- The sole reader is `attackRollPostDamage.js:176` (`getRuntimeValue(ps.name, optKey, ...)`) inside the stored branch. The #389 anti-wedge contract ("the selection token is still consumed — no re-prompt loop on a corrupt row") is the stored branch's OWN internal contract — it governs how the branch consumes the key it just read; it is not an external consumer. With no producer, the contract is vacuous (nothing can ever store a selection to wedge).

### Git-history trace — born-dead vs died-of-producers → **BORN DEAD**
- `git log --all -S '_selectedOption' -- src/` → 14 commits. Every PRODUCTION commit is the read/clear only:
  - **cd26759cd (2026-06-15, BIRTH)** — the lane is introduced inside useCharActionModals with `getRuntimeValue(..._selectedOption)` + `setRuntimeValue(..._selectedOption, null, ...)` ONLY. No writer in the birth diff.
  - 9fc4c5693 / ac0eb18ce / 33a8ba4f9 / 86da9860f — file splits / pipeline phase-1 / optKey extraction: the SAME read+clear moves verbatim, never a writer.
  - 1217f0a77 / c69198481 / bb75bd757 / b383c4ce2 / 7f8011895 / ccc76a205 / ddc9715c9 / 9634f0ce7 / c824361fc — TEST-side seeds/mocks/assertions only.
- **No revision ever contained a non-null write to `_selectedOption`.** The stored-selection model ("remember the choice, re-apply on later hits") was authored as a reader with no writer and was never wired; the live flow uses the modal + `_usedRound` latch model instead. **BORN DEAD** (not died-of-producers).

### Bar verdict → PASS (DELETE)
Zero producers at every leg + zero external consumers + born-dead git trace. The stored branch can NEVER fire in production (`stored` is always undefined). Per the dispatch: dead at the bar → DELETE + honest pin handling.

### Coverage-safety proof (why deletion loses NOTHING)
Every adjudicated contract the stored-branch tests pinned is carried by the LIVE modal lane (face D) — verified present at current bytes in `useModalHandlers-damage.test.js`:
- W6(a) replacement → `:447` it.each "REPLACES the normal damage" + `:663`/`:680`.
- #389 CLA-016 token-resolve → `:663-684` (disk-row '1d6 + STR modifier').
- #385 sign fold → `:699-710` (negative STR).
- Owner ruling 2026-12-19 [10] crit-doubles → `:731-758`.
- #389 expression-refusal (loud) → `:773-786` (garbage token).
- #1159 validate-first label gate → `:447`/`:492`/`:533`/`:562`/`:594`.
All green in Run D1 (2 files / 57 tests / 0). The step-side surviving rider coverage is the #391 modal-pause pin (rider-carry), kept.

### The deletion (attackRollPostDamage.js)
- Removed the `markCritDoubledGroups` (:2) + `resolveDiceExpression` (:3) imports (orphaned — the stored branch's sole users).
- Removed the #1159 census preamble + the face-C `unarmedOptionDamageLabel` resolver (orphaned — the stored branch's sole caller). The resolver's LIVE twins in useModalHandlers.js (face D) + useAttackDamageResolution.js (face E) are UNTOUCHED (#1159's "the S87 token guard stands either way" — the guard stands via faces D/E).
- Removed the `optKey` read + the entire `if (stored) {...}` branch; `resolveUnarmedRiderOption` simplified to `(rider)` (the modal-pause branch only — the surviving face-C path). The caller updated to `resolveUnarmedRiderOption(rider)`. ESLint `no-unused-vars` (`argsIgnorePattern: '^_'`) forced the signature shrink (the unused `ctx`/`ps`/`damage` would error).
- A Class E deletion-record comment (the census + git trace + coverage-safety) replaces the resolver's preamble.

---

## 3. [S99] consume's unread boolean return — 100%-sure bar trace → **DEAD (BORN DEAD) → REMOVE return**

### Callers — does ANY caller read the return? → NO
- `consume` is a LOCAL closure inside `buildSuperiorityDieBonusesStep`'s handler (not exported) — its only callers are the four sites in the same handler (:327/:330/:331/:334). All four discard the return (zero `= consume(`, zero `if (consume(`).

### Git-history trace → **BORN DEAD (never read)**
- `git log --all -S '= consume(' -- src/` → **EMPTY** (no revision ever assigned the return).
- `git log --all -S 'if (consume(' -- src/` → **EMPTY** (no revision ever conditioned on it).
- The oldest revision's call sites (4bead0fdb, pre-split) are all bare discards. The boolean shape was born unread (#1161 §9: pre-existing, "the old code had the same shape").

### Bar verdict → PASS (REMOVE)
Unread at every leg + never-read git trace. Per the dispatch: "remove the return [or wire an honest consumer ONLY if a real consumer exists — prefer removal]." No real consumer exists → **removal** (no consumer wired).

### The removal (attackRollDamageCalc.js)
- `return false` (label-null refusal) → bare `return`; `return true` (fold) → removed (block ends); trailing `return false` (unarmed) → removed (function ends). The control flow is BYTE-IDENTICAL (an unarmed sticky falls through, a null label refuses loud + returns, an armed labeled sticky folds + clears) — only the unread return value is gone. The #1161 label-gate comment is preserved; an S99 deletion-record comment (the git trace) is added. `consume` is now a pure side-effect closure.

---

## 4. Pin accounting — old→new evidence (playbook lens (c): committed-pin diff)

**DELETED-WITH-EVIDENCE (the dead lane's pins — #1149/#1160 precedent: handled honestly, never silently):**
`attackRollDamageSteps-featureDamage.test.js` — 8 stored-branch tests DELETED with the lane (each seeded `_selectedOption` and asserted the stored branch):
1. "REPLACES the base damage with the stored Chosen Rider damage_bonus exactly and clears the selection token" (W6(a)).
2. "token-resolves the disk-row Unarmed Fighting rider (1d6 + STR modifier, STR +3) and rolls it" (#389 CLA-016).
3. "resolves a NEGATIVE-STR disk-row rider sign-aware (#385 fold rides the resolver)" (#385).
4. "CRIT-DOUBLES the rider die on a critical hit" (owner ruling [10]).
5. "non-crit rider face never touches the doubled roller" (dispatcher gate).
6. "refuses LOUDLY (console.error) on an unresolvable rider expression" (#389 expression-refusal — #1159's brokenRider fixture lived here).
7. "refuses a typeless option label LOUDLY — no borrow-on-absent" (#1159 S87).
8. "resolves a DECLARED same_as_weapon option through the rider name leg" (#1159 S87).
Plus the orphaned `UNARMED_FIGHTING_RIDER` fixture (its #389 regression tests were the deletions above) + the now-unasserted `rollExpressionDoubled` test-side import destructure. A deletion-record comment replaces the #389/#1159 section header. **Every deleted contract is re-pinned by the live modal lane (§2 coverage-safety) — zero coverage lost.**

**INCIDENTAL-SEED CLEANUP (the latch tests — live, kept):** the two round-latch tests (`:398` "skips a oncePerTurn passive already used this round" + `:455` "corrupt unarmed rider latch fails closed") seeded `_selectedOption` incidentally (the latch gate fires before the stored branch). The dead-key seeds + the `:470` "never cleared" assertion + the stale "selection token survives" title clause + the "no selection consume" comment clause removed; the core latch-gate assertions (no roll, no write, no refusal row, latch never repaired, loud err) UNCHANGED.

**STRICT-STORE + COMMENT HONESTY:** `_Chosen_Rider_selectedOption` / `_Unarmed_Fighting_selectedOption` removed from READ_KEYS + WRITE_KEYS (the strict store throws on unlisted traffic — safe once the code stops reading/writing them); the strict-store Reads/Writes comment, the CANON header comment, and the diceRoller-mock comment updated to drop the now-false "pinned by ... replacement tests" / "rolls only the rider '1d6' bonus" clauses (the `rollExpressionDoubled` MOCK stays — `attackRollPostDamage.js` still imports it, a module binding like the tripwires).

**BYTE-IDENTITY CONTROLS — all green UNCHANGED:**
- **#1159's landed pins:** useCharActionsCleave.test.js (D1) · attackRollDamageSteps-cleaveMastery.test.js (A) · featureDamage's EA-face describe + damage-type-modifier pins (A) · useModalHandlers-damage.test.js — face D (D1) · useAttackDamageResolution.standalonePauseSubclasses + maneuvers — face E/F (D2). The face-C stored-branch pins #1159 added were dead-lane pins (deleted with the lane); #1159's guard work stands via faces D/E (untouched).
- **#1161's landed pins:** attackRollDamageSteps-bonuses-basic.test.js t7-t13 (run 1 + A) · face-F family useAttackDamageResolution.maneuvers + refusalDieFold (D2) · handleSuperiorityBonuses consumer-2 (C).
- **#1149 live-twin lanes:** attackRollDamageCalc-radiantSoul + attackRollDamageSteps-damageRolling (EA) in A.
- The surviving step-side rider pin: featureDamage's #391 modal-pause "CARRYING the rider row" (title updated to note the sole-path status; body byte-identical).

**Deleted-to-pass: ZERO.** No pin was flipped to bless a new behavior — the dead-lane pins were deleted WITH the lane + an evidence record; the healthy-lane pins ran UNCHANGED green.

---

## 5. RAW verification numbers (every run — scoped only; the full suite was NOT run per the fence; the orchestrator owns the checkpoint sweep — baseline sweep #154 GREEN 4083/40,518/0)

| # | Run | Scope | Files | Tests | Failed |
|---|-----|-------|-------|-------|--------|
| 1 | DIRECT (pre-broad): the two edited test homes | featureDamage + bonuses-basic | 2 | 32 | 0 |
| 2 | attackRoll family (steps/attackRoll* — S97 + S99 + #1159 cleave/featureDamage controls + #1149 twins) | steps/attackRoll* | 24 | 290 | 0 |
| 3 | Canary | earlyReturns-generic.test.js | 1 | 5 | 0 |
| 4 | S99 consumer lane | handleSuperiorityBonuses + useLoggedDiceRollDamage.* | 16 | 94 | 0 |
| 5 | #1159 controls: modal-lane (face D) + cleave | useModalHandlers-damage + useCharActionsCleave | 2 | 57 | 0 |
| 6 | #1159 lens-(b) hook family (face E/F + pipeline consumers) | useAttackDamageResolution* | 30 | 202 | 0 |

Run 1's two files are a subset of run 2. Exact-prior-count matches: run 3 = #1159/#1161's canary 1/5; run 6 = #1159's lens-(b) 30/202 EXACT; run 4's useLoggedDiceRollDamage core = #1154/#1161's consumer lane (15/85) + handleSuperiorityBonuses (1/9). Test-count delta: featureDamage −8 (the 8 stored-branch tests); bonuses-basic UNCHANGED (14 — S99 removed an unread return, no observable behavior change, no pin touched).

**Lint:** `npm run lint` (full, --max-warnings 0) — first run: **3 errors, ALL FOREIGN** — `faithfulHoundHandler.js:159/:187/:216 'logFeatureRefusal' is not defined` (a #1163 in-flight W13=A transient: #1163's plan deletes the `logFeatureRefusal` import in the 7 sole-consumer files; the file was mid-edit `M`). NOT mine, NOT fixed (foreign). Scoped `npx eslint` on my 3 files → CLEAN. Re-ran full lint after the #1163 lane settled → **CLEAN (zero errors, zero warnings)** — the foreign transient self-resolved between runs, as expected for an in-flight lane.

**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` — OK (53 timer sites, all benign UI categories; this pass added ZERO timers — deletions only).

---

## 6. Files changed (exactly three — proven: my `#1167` markers appear in ONLY these; all fence files clean of them)

- `src/services/combat/steps/attackRollPostDamage.js` — S97: removed the born-dead `_selectedOption` stored branch + the orphaned face-C `unarmedOptionDamageLabel` resolver + the `markCritDoubledGroups`/`resolveDiceExpression` imports; `resolveUnarmedRiderOption` simplified to `(rider)` (modal-pause branch only); caller updated; Class E deletion-record comment. (#1159's EA/cleave faces in this file untouched.)
- `src/services/combat/steps/attackRollDamageSteps-featureDamage.test.js` — S97: 8 stored-branch tests + the orphaned `UNARMED_FIGHTING_RIDER` fixture + the unasserted `rollExpressionDoubled` import destructure deleted; latch-test incidental seeds + strict-store keys + stale comment clauses cleaned; deletion-record comment. (#1159's EA/brokenRider-migration-era pins for the LIVE lanes untouched.)
- `src/services/combat/steps/attackRollDamageCalc.js` — S99: consume's unread boolean return removed (control flow byte-identical); S99 deletion-record comment. (#1161's `superiorityDieLabel` resolver + the per-source label gate + the EA/Radiant-Soul latches + the :247 ladder + the commanderStrike block all byte-untouched.)

**NOTE on the diff stat:** `git diff --stat` against HEAD reads cumulative for these three files (+256/−202) because they carry #1159's (attackRollPostDamage.js, featureDamage.test.js) + #1161's (attackRollDamageCalc.js) landed-uncommitted edits — NOT solely mine. My footprint is the deletions + comment additions above; the byte-identity controls (runs 2/5/6) prove #1159's/#1161's healthy lanes are preserved.

**Zero fences crossed:** #1163's W13=A set · #1166's set (beguiling/monsterSpellReflection/spellThief/executeActionManeuvers/openHandTechnique) · executeAttackRider.js / executeManeuver.js (#1150/#1164/#1165) · attackRollBonuses.js / attackRiderHandler.js / reactionDamageHandler.js / handleSuperiorityBonuses.js / prismaticSprayHandler.js / MonsterCardHelpers.js · the combat/steps/ deletions (#1149) · 2024/classes.json + docs/automations-manifest.json (#1144) · spells.json + 2024/spells.json (#1145) · spellCalc.js · public/campaigns/** — ALL UNTOUCHED (git-diff-verified: clean of my #1167 markers). Zero data edits. useModalHandlers.js / useAttackDamageResolution.js (#1159's face D/E — READ-ONLY references; their `unarmedOptionDamageLabel` twins untouched).

---

## 7. Rulings NOT re-adjudicated

- #1148's 6a/6b rulings + the validate-first ordering — untouched (they govern faces D/E, which stand).
- #1159's S87 token guard — "stands either way" (the dispatch's own words): the guard lives on via faces D/E (useModalHandlers.js + useAttackDamageResolution.js, untouched); only the dead face-C copy moved with the lane.
- #389's corrupt-row selection-consume (anti-wedge) contract — vacuous once the producer-less stored branch is gone (nothing can store a selection to wedge); the live modal lane has no stored-selection wedge (it applies + latches). The contract is not violated — it is moot.
- W6(a) replacement + owner ruling 2026-12-19 [10] crit-doubles + #385 sign fold — all re-pinned by the live modal lane (§2); the ruling governs the rider die's composition, which face D still implements verbatim.
- #391's rider-carry pause contract — the surviving step-side face; its pin kept (title updated only).
- #1161's S93 label guard (superiorityDieLabel + per-source refusal) — byte-untouched; S99 removed only the unread boolean the guard's `consume` returned.
- The Class E 100%-sure-bar discipline (#1149/#1160 precedent) — applied to both faces (producers/consumers/git-history → verdict → delete/remove with evidence).

---

## 8. Follow-ons triaged per the Defect Class Charter (at filing time)

| Discovery | Triage |
|---|---|
| `faithfulHoundHandler.js:159/:187/:216 'logFeatureRefusal' is not defined` — the full-lint first-run's only errors. A #1163 in-flight W13=A transient (its plan deletes the `logFeatureRefusal` import in the 7 sole-consumer files; the file was mid-edit). Self-resolved by the time the lane settled (re-run CLEAN). Foreign — not mine, not fixed. | **Informational — no dispatch (foreign in-flight transient, self-resolved).** |
| S97 deletion completeness — the born-dead lane is fully removed (stored branch + resolver + 2 imports + 8 tests + orphaned fixture + strict-store keys); no orphaned imports/registrations remain (grep-verified: deleted symbols are comment-only). The dead `unarmedOptionDamageLabel` face-C copy is gone; the LIVE face D/E twins stand. | **Record — closed by this pass (no follow-on).** |
| S99 removal completeness — consume's boolean is gone; all four call sites already discarded it; no consumer wired (none exists). The #1161 label guard + per-source refusal are byte-intact. | **Record — closed by this pass (no follow-on).** |
| The `rollExpressionDoubled` diceRoller MOCK in featureDamage.test.js is retained (not asserted) because `attackRollPostDamage.js` still imports it — a module binding across the step chain, same reason as the tripwire exports. Not dead (an object property serving the module interface); the stale "crit-test" comment clause was corrected. | **Informational — no dispatch.** |
| **ZERO** Class A / B / C / D / E follow-ons surfaced. **ZERO** owner short-list items (both faces were clean Class E deletes at the bar — nothing required owner input; no book-silent design call, no semantics question, no shared-lane change). | — |

---

## 9. Bottom line

- **Faces landed: 2/2.** [S97] the born-dead `_selectedOption` stored-selection lane (face C) DELETED at the 100%-sure bar — zero production writers repo-wide in ANY revision (birth cd26759cd authored the read/clear only), sole consumer the lane's own read, the live flow routes through the modal lane (face D) which never writes the key; every adjudicated contract re-pinned by the live modal lane (zero coverage lost); the orphaned face-C resolver + 2 imports + 8 dead-lane tests + orphaned fixture removed with an evidence record. [S99] consume's unread boolean return REMOVED — `git log -S '= consume('` + `-S 'if (consume('` both EMPTY (born unread), all four call sites discard it, no consumer wired (prefer removal); control flow byte-identical.
- **Pins: 8 dead-lane tests deleted WITH the lane + evidence record (zero deleted-to-pass, zero flipped-to-bless); healthy-lane byte-identity controls all green UNCHANGED** (#1159 modal/cleave/EA/face-E · #1161 bonuses-basic t7-t13/face-F/handleSuperiorityBonuses · #1149 EA/Radiant-Soul twins).
- **RAW: 6 scoped runs — 0 failed** (run 2's 24/290 is the family; run 6 = #1159's exact 30/202; canary 1/5 exact). Lint CLEAN (the first-run's 3 errors were a #1163 foreign in-flight transient, self-resolved; my 3 files scoped-clean). No-timers OK. No fences crossed. Campaign data untouched. Zero data edits. Git read-only. Full suite left to the orchestrator's checkpoint sweep (stacking on sweep #154's green baseline 4083/40,518/0).