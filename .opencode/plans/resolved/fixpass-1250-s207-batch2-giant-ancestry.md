# fixpass#1250 — S207 BATCH 2 giant-ancestry damage-field twins (the #1247-H2 follow-on) — per-face verdicts + corrupt-only guards

**Queue line:** S207 BATCH 2 (.opencode/plans/test-maintain-bugs.md) — the giantAncestryTraits damage-field twins of #1247's guarded Frost's Chill `|| 10` face: `giantAncestryTraits.js:110/:112 [+ Fire's Burn :67/:69]` — "the unnamed damage-field twins of the guarded :113" (#1247's H2 follow-on verbatim).
**Fixpass:** #1250 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1247-s207-batch1-producer-tails.md` — face 5 [the guarded Frost's Chill :113 — the Class A defect-popup idiom, guard before the uses spend, zero writes] + the per-face census method + the verdict table; the envenom face-6 two-gate precedent (attackRiderHandler.js:779-790, the same damage-family reach).
**The decisive question (batch 1's, applied here):** "does the producer author the value?" — YES → a valueless row is corrupt → guard; NO → keep when the book fixes the value or the tail is a no-op.
**Cite drift check:** the dispatch's cites had NOT drifted — :67/:69 (Fire's Burn) and :110/:112 (Frost's Chill) verified at current bytes by content-read this pass (#1247's own cites had drifted; these did not).

---

## PER-FACE VERDICT TABLE

Method (per the dispatch): locate each tail at current bytes → CENSUS the PRODUCERS (does every live producer author the value?) → the GAME-VALUE reach (rolled damage input? resistance lane? log/copy?) → verdict (CORRUPT-ONLY → guard per the face-5 idiom + the #1247 envenom two-gate shape; LOG/COPY zero-reach or book-fixed → keep-with-evidence).

| # | Face (current bytes, pre-edit) | Tail | Producers (do they author the value?) | Game-value reach | Verdict |
|---|---|---|---|---|---|
| 1 | `giantAncestryTraits.js:110` — Frost's Chill formula | `action.automation.damage \|\| '1d6'` | **YES — the sole live frosts_chill row authors `damage: "1d6"`** (2024/races.json:571 — the book's "1d6 Cold damage", :560/:568). Census: no other author exists — 5e races.json carries NO giant-ancestry rows (grep: zero hits outside 2024); GIANT_OPTIONS (giantAncestryOptions.js:20) is a TEST FIXTURE ONLY (sole import: giantAncestry-stormsThunder.range.test.js:59 — never fed to a handler); the info-builder lane (elemental-handlers.js:24) builds a FLAT display envelope with no nested `.automation` — `executeHandler` requires `action.automation` (index.js:694), so the handler receives the RAW trait row, never the envelope | **GAME VALUE — the worst reach in the family:** the formula IS the rolled damage input (`rollExpression(formula)` → `applyAncestryDamage` → `applyDamageToTarget` — real HP on the target) + the log/popup copy. A corrupt valueless row laundried to a fabricated 1d6 roll that SPENDS a use and deals real damage | **GUARD — CORRUPT-ONLY (Class A; the #1247 envenom gate shape).** Landed: validate-first (non-empty string) inside the shared resolver `resolveAncestryDamageRoll`, loud `[giantAncestry]` console.error + defect-popup refusal, BEFORE the uses spend (zero writes: no spend, no roll, no damage, no te, no clock, no log). Post-edit :152-156 (call) / :74-88 (resolver) |
| 2 | `giantAncestryTraits.js:112` — Frost's Chill type | `action.automation.damageType \|\| 'Cold'` | **YES — the same row authors `damageType: "Cold"`** (2024/races.json:572) | **GAME VALUE** — the type rides `applyDamageToTarget`'s damageTypes lane (resistance/immunity/absorption/ward — giantAncestryUtils.js:75 passes `[damageType]`) + the log/popup copy. A fabricated 'Cold' mis-routes the resistance lane on a corrupt row | **GUARD — CORRUPT-ONLY (Class A).** Same resolver, same gate. Post-edit :152-156 / :74-88 |
| 3 | `giantAncestryTraits.js:67` — Fire's Burn formula | `action.automation.damage \|\| '1d10'` | **YES — the sole live fire_burn row authors `damage: "1d10"`** (2024/races.json:548 — the book's "1d10 Fire damage", :537/:545). Same census as #1 (no other author) | **GAME VALUE** — identical reach to #1 (rolled damage input → real HP + copy) | **GUARD — CORRUPT-ONLY (Class A).** Same resolver, same gate. Post-edit :107-111 (call) / :74-88 (resolver) |
| 4 | `giantAncestryTraits.js:69` — Fire's Burn type | `action.automation.damageType \|\| 'Fire'` | **YES — the same row authors `damageType: "Fire"`** (2024/races.json:549) | **GAME VALUE** — identical reach to #2 (resistance/immunity lanes + copy) | **GUARD — CORRUPT-ONLY (Class A).** Same resolver, same gate. Post-edit :107-111 / :74-88 |

**Precedent-extension gate (not a dispatch face — recorded for honesty):** the ROLL-RESULT gate inside the resolver (`!damageResult || !Number.isFinite(total) || total <= 0`). Reach: a truthy JUNK formula (`damage: 'banana'`) passes the string field gate, the #945 honest-null roll returns null (diceRoller.js:123-125/:163-164 — verified this pass), and `applyAncestryDamage`'s `damageResult?.total ?? 0` leg (giantAncestryUtils.js:75 — **out of fence, untouched**) would launder the null roll into a SPENT USE + 0-damage log row. Adjudicated shape = the #1247 envenom gate (b) (attackRiderHandler.js:786-790 — "roll result — non-null + finite + > 0 total", the same damage-family reach into applyDamageToTarget); the gate also makes the out-of-fence `?? 0` leg unreachable from both guarded handlers. Class C (family extension of the #1247 adjudicated fix — identical shape, same fenced file).

**Censused, NOT guarded (report-only — outside the dispatch's face list):**
- **Storm's Thunder twins `:358` (`damage || '1d8'`) + `:360` (`damageType || 'Thunder'`)** — producers author BOTH fields (2024/races.json:640-641 — the book's "1d8 Thunder damage", :629/:637) → the SAME corrupt-only census applies, but the instance is STRUCTURALLY DIVERGENT: the uses spend (:356) PRECEDES the formula/type reads (:358-360), so the guard-before-spend idiom requires moving the resolver call above the spend — a larger reorder than a tail swap, and not named in the dispatch or in #1247's H2 text. → follow-on N1 (Class C candidate for its own turn; the landed resolver is already shaped for reuse).
- **The info-builder lane defaults** (elemental-handlers.js:9-10/:24-25/:27 — `damage: '' → '1d10'` etc.) — a DIFFERENT lane (the flat display envelope; display-only reach; pinned as the info-builder contract by elemental-handlers.test.js:48-53). Out of fence; not a handler input (see #1 census). → follow-on N3 (report only).
- **GIANT_OPTIONS** (giantAncestryOptions.js) — test-fixture only; its Frost's Chill description ("for 1 minute") and stale Hill's Tumble entry ('prone' vs the disk's 'disadvantage_next_attack') are dead fixture data already noted in the frostsChill test header. → follow-on N4 (report only).

**Net:** 4 GUARDS (faces 1-4 — all proven corrupt-only fabricators, Class A) + 1 precedent-extension roll gate (Class C) · 0 keeps (no LOG/COPY face, no book-fixed-value face, no no-op arose — every named tail launders a game-value field whose producer authors the value). Book-verify lens (Class B): the races.json rows match the 2024 PHB text verbatim ("1d10 Fire damage" / "1d6 Cold damage ... reduce its Speed by 10 feet") — no data correction owed.

---

## Fixes (1 source file + 2 test files — the fence)

1. **`src/services/automation/handlers/class-other/giantAncestryTraits.js`** —
   (a) NEW module-local resolver `resolveAncestryDamageRoll(optName, automation)` (:74-88 post-edit) with the full census comment (:50-73): gate (a) both fields validate-first (`typeof !== 'string' || !trim()` — the #1247 envenom predicate verbatim) → loud console.error + `ancestryInfoPopup` defect refusal; gate (b) roll result non-null + finite + > 0 → loud console.error + defect refusal; success returns `{ formula, damageResult, damageType }`. Module-local placement per the file's own `stonesEnduranceCapSuffixes` precedent + the `resolveAncestryUses` resolver shape (giantAncestryUtils.js is OUT of fence — the resolver could not join its siblings there); shared by both guarded handlers per the no-duplication law.
   (b) `handleFiresBurnDirect` (:107-111 post-edit): the retired `damage || '1d10'` / `damageType || 'Fire'` tail reads REPLACED by the resolver call + `if (refusal) return refusal;` — BEFORE the uses spend (:113). The roll inside the resolver writes nothing (the #1247 face-5 note).
   (c) `handleFrostsChillDirect` (:152-156 post-edit): the retired `damage || '1d6'` / `damageType || 'Cold'` tail reads REPLACED identically — BEFORE the #1247 face-5 speed-reduction guard (:158-171, BYTE-IDENTICAL, untouched) and before the uses spend (:173).
   (d) NOT touched: #1247's face-5 guard (byte-identical), Storm's Thunder (:358/:360 — follow-on N1), Stone's Endurance / Cloud's Jaunt / Hill's Tumble (no named faces), giantAncestryUtils.js (`?? 0` leg — out of fence), d20RollComputation.js (HELD face — #1248-adjacent, untouched).
2. **Test files (2):** `giantAncestry-firesBurn.test.js` (+`applyDamageToTarget` import — mirroring #1247's frostsChill import completion; +3 refusal pins) · `giantAncestry-frostsChill.test.js` (+3 refusal pins; the `applyDamageToTarget`/`addExpiration` imports were already present from #1247).

**Healthy-path behavior is byte-identical:** every live row authors both fields → the resolver's gates pass and the destructured `{ formula, damageResult, damageType }` ride downstream exactly as the old tail reads did (verified by the green happy-path pins, unedited).

**In-flight lanes untouched:** d20RollComputation.js (H1 — held) · the storeSpellLastAttack caller lanes (#1248) · the targetEffects ladder lane (#1249 — see the operating notes: verified NOT this file). `public/data/**` read-only census. Git strictly read-only (no commit/checkout/stash). Campaign data: none (code-only lane).

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**FLIPPED/MIGRATED: NONE.** Census: every pre-existing fixture in the family authors BOTH damage fields (firesBurn.test.js:95-96 '1d10'/'Fire'; firesBurn.regression.test.js:70-71; frostsChill.test.js:105-106 '1d6'/'Cold') — no test rode the retired tails, so nothing needed migration. #1247's pins (the speed-reduction refusal pin + its exact console assertion) stay green unedited — its corrupt row carries valid damage/damageType, so it passes the new resolver gates and still trips the face-5 guard exactly as before.

**ADDED (6 new pins — 3 per file, every falsifiable branch covered):**
1. `giantAncestry-firesBurn.test.js` — `'a corrupt damage field refuses loudly — zero roll/spend/damage/log (B5-13, fixpass#1250)'`: `damage: undefined` → the defect popup (exact copy) + rollExpression/setRuntimeValue/addEntry/applyDamageToTarget all NOT called + the exact loud message (second arg = the corrupt automation row). **Falsifier:** restoring the `|| '1d10'` tail launders the roll → the not-called assertions fail.
2. `giantAncestry-firesBurn.test.js` — the `damageType: undefined` operand twin (same assertions) — falsifies the damageType leg of the predicate independently (a regressor dropping only that leg reddens here).
3. `giantAncestry-firesBurn.test.js` — `'a junk damage formula (honest-null roll) refuses loudly — zero spend/damage/log (B5-13, fixpass#1250)'`: `damage: 'banana'` + `rollExpression.mockReturnValue(null)` → the roll-gate defect popup (exact copy) + rollExpression called with 'banana' + zero spend/damage/log + the exact loud message (second arg `'banana'`). **The `?? 0` launder falsifier:** without the roll gate, the null roll spends a use + logs 0 damage → the not-called assertions fail.
4-6. `giantAncestry-frostsChill.test.js` — the Frost's Chill triad (identical shapes; the frostsChill pins additionally assert `addExpiration` NOT called — the speed-reduction clock).

**MUTANT-VERIFIED (this pass):** the helper was temporarily reverted to the pre-fix mutant shape (`damage || '1d6'` + `damageType || 'Cold'` launders, both gates absent) → **exactly the 6 new pins reddened (3 per file), all 6 pre-existing pins in the two files stayed green** (the healthy fixtures author both fields — the launders never fire on them; #1247's pin trips the face-5 guard downstream, unchanged). Mutant reverted; the final run below is the post-revert state.

**HEALTHY-FACE CONTROLS (green, unedited):** the two happy-path pins (exact formula/damageType/roll/spend/log composition — they fail if the guard over-rejects a valid row) · the attackerRollGate wiring refusals · the FENCE M corrupt-uses resolver pin (firesBurn) · #1247's speed-reduction refusal pin · the full giantAncestry batch (regression parser lane, stormsThunder, hillsTumble, stonesEndurance, cloudsJaunt — control batch 1 below).

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state) except the mutant row (recorded as the falsifier proof).

**Affected (the 2 edited test files):**
```
npx vitest run src/services/automation/handlers/class-other/giantAncestry-firesBurn.test.js \
               src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js

 Test Files  2 passed (2)
      Tests  12 passed (12)
   Start at  05:27:58
   Duration  404ms (environment 67%, setup 12%, transform 8%, import 7%, tests 4%, worker 1%)
```

**MUTANT CHECK (falsifier proof — the pre-fix shape: launders restored + gates absent):**
```
npx vitest run <the same 2 files>

 Test Files  2 failed (2)
      Tests  6 failed | 6 passed (12)
   → exactly the 6 new fixpass#1250 pins reddened (3 per file); every pre-existing pin green
```

**Control batch 1 — the giant-ancestry lanes (#1245/#1247's giant-ancestry control batch, 10 files):**
```
npx vitest run giantAncestry

 Test Files  10 passed (10)
      Tests  49 passed (49)
   Start at  05:28:02
   Duration  832ms (environment 58%, tests 15%, transform 13%, import 13%, setup 11%, worker 2%)
```

**Control batch 2 — #1247's batch-1 landed pins (its other 5 affected files; the 6th, frostsChill, is in the affected run above):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/hooks/combat/saveProcessing.ac-penalty.test.js \
               src/components/char-sheet/modals/shared/SaveAttackAoeModal.ac-penalty.test.jsx \
               src/services/automation/handlers/combat/attackRiderHandler.test.js \
               src/services/combat/steps/attackRollDamageSteps-automationBonuses.test.js

 Test Files  5 passed (5)
      Tests  318 passed (318)
   Start at  05:28:08
   Duration  905ms (environment 44%, tests 19%, transform 15%, import 13%, setup 8%, worker 1%)
```

**ESLint (all 3 edited files, `--max-warnings 0`):**
```
npx eslint src/services/automation/handlers/class-other/giantAncestryTraits.js \
           src/services/automation/handlers/class-other/giantAncestry-firesBurn.test.js \
           src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check src/services/automation/handlers/class-other/giantAncestryTraits.js` → OK.

**Totals:** 17 file-runs / 379 test-runs passed across the affected + control batches (the giant-ancestry control re-ran the 2 affected files — overlaps counted per-run, as in the #1247 record); 0 failures (plus the mutant row above — 6 expected falsifier reddens, reverted green).

---

## Follow-ons (report, don't touch)

- **(N1) The Storm's Thunder twins — `giantAncestryTraits.js:358` (`damage || '1d8'`) + `:360` (`damageType || 'Thunder'`).** Producers author both fields (2024/races.json:640-641) → the identical corrupt-only census applies (Class C candidate — the adjudicated shape of this pass extends to them). NOT landed here: (a) outside the dispatch's named face list (:110/:112/:67/:69) and outside #1247's H2 text; (b) STRUCTURALLY DIVERGENT — the uses spend (:356) precedes the reads (:358-360), so the guard-before-spend idiom requires moving the resolver call above the spend (behavior-neutral for healthy rows — the reads/roll write nothing — but a reorder, not a tail swap; charter: divergent instances return rather than auto-extend). The landed `resolveAncestryDamageRoll` is already shaped for reuse in that turn.
- **(N2) `applyAncestryDamage`'s `damageResult?.total ?? 0` leg (giantAncestryUtils.js:75 — out of fence).** After this pass it is unreachable from Fire's Burn / Frost's Chill (the resolver's roll gate refuses null rolls first). It REMAINS reachable from Storm's Thunder's junk-formula path (null roll → 0-damage launder + spend + log). Adjudicate alongside N1 (its own turn; the file is outside every current fence).
- **(N3) The info-builder lane defaults (elemental-handlers.js:9-10/:24-25/:27).** `damage: '' → '1d10'` / `damageType: '' → 'Fire'` (fire_burn) + the frosts_chill twins — a DIFFERENT lane (the flat display envelope; `executeHandler` requires a nested `.automation` (index.js:694) which the envelope never carries, so the handler never sees it), display-only reach, pinned as the info-builder contract by elemental-handlers.test.js:48-53. Report only — a future S207 batch could census the envelope lane on its own terms.
- **(N4) GIANT_OPTIONS dead fixture data (giantAncestryOptions.js).** Test-fixture only (sole import: giantAncestry-stormsThunder.range.test.js:59). Its Frost's Chill description says "for 1 minute" (the RAW/landed duration is "until the start of your next turn" — already noted in the frostsChill test header :19) and its Hill's Tumble entry is stale (`effect: 'prone'` + "knock it prone" vs the disk row's 'disadvantage_next_attack'/Disadvantage). Dead data, zero runtime reach; a future fixture-hygiene turn. Report only.
- **Carried from #1247 (unchanged):** H1 — d20RollComputation.js:123 next_attack_bonus attack-roll twin (HELD — untouched this pass ✓) · H3 — the envenom log copy's hardcoded "2d6 Poison" · H4 — saveAttackHandler push-case copy-honesty · H5 — InlineChoiceModals "+5" label · H6 — the G2 cleared-input lane (consistently refused).

---

## Operating notes

- Leaf executor: no subagents spawned. Verify-first at current bytes: every claim above is content-grep/read-verified this pass — the four tails located at current bytes (:67/:69/:110/:112 — the dispatch's cites had NOT drifted); the producer census (2024/races.json:546-554 fire_burn + :569-579 frosts_chill + :638-647 storms_thunder — both fields authored on every row; the 5e-data zero-hit grep; the GIANT_OPTIONS sole-import proof; the executeHandler nested-`.automation` requirement at index.js:694 vs the flat envelope shape); the rollExpression honest-null contract re-verified at diceRoller.js:122-172 (#945); the applyAncestryDamage `?? 0` leg at giantAncestryUtils.js:75; the envenom two-gate precedent at attackRiderHandler.js:765-790; the #1247 face-5 guard's current bytes (giantAncestryTraits.js:158-171 post-edit).
- **#1249 fence check (the dispatch's STOP condition):** S131's "targetEffects ladder" is the te-FOLD ladder in conditionEffects.js (#1247's record: the ac_penalty guard :767 + the next_attack_bonus rung :316-333 live there); giantAncestryTraits.js contains NO te-fold ladder — its only te write is the single speed_reduction stamp via giantAncestryUtils.applySpeedReductionEffect. **This file is NOT the #1249 ladder lane → proceeded (no STOP).** #1248's storeSpellLastAttack caller lanes untouched; d20RollComputation.js (held) untouched.
- Fence honored: edited ONLY giantAncestryTraits.js + its 2 test files (+ this record). The giantAncestryTraits.js / frostsChill.test.js working-tree diffs include PRE-EXISTING uncommitted #1247 landed work (the face-5 speed-reduction guard + its pin + the applyDamageToTarget import) — NOT this pass; the firesBurn.test.js diff is entirely this pass; the other modified files in `git status` (public/data/**, CharActions/CharBonusActions, MonsterCardHelpers tests, etc.) belong to concurrent lanes (#1247's other files / #1248 / #1249 / data work) — untouched. `public/data/**` read-only (races.json carries pre-existing modifications from another lane — the census cited CURRENT working-tree bytes). Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): all 4 named faces resolved as CLASS A (no-fallback law — proven corrupt-only fabricators, auto-dispatch per the charter); the roll-result gate + the resolver extraction as CLASS C (family extension of the #1247 envenom adjudicated fix — identical shape, same fenced file, no-duplication law); the Storm's Thunder twins REPORTED, not auto-extended (structural divergence — spend-precedes-read — + outside the dispatch's face list). No owner short-list item arose; no book-silent design call arose (the races.json rows are book-verbatim — Class B lens clean).
