# fixpass#1252 — S207 BATCH 3 Storm's Thunder twins (#1250's N1 follow-on) — guard landed with the spend-precedes-read placement care

**Queue line:** S207 BATCH 3 (.opencode/plans/test-maintain-bugs.md) — the Storm's Thunder damage-field twins at the current bytes `giantAncestryTraits.js:403/:405` (the dispatch's cites `:358/:360` — see the cite-drift note below): `damage || '1d8'` + `damageType || 'Thunder'`, the identical corrupt-only census #1250 ran but did NOT guard (structural divergence + outside #1250's dispatch face list → its follow-on N1).
**Fixpass:** #1252 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1250-s207-batch2-giant-ancestry.md` — the `resolveAncestryDamageRoll` resolver (validate-first fields + roll result, loud console.error + defect-popup refusal, BEFORE the uses spend, zero writes) + the face-5 idiom + the precedent-extension roll gate.

**Cite-drift check:** the dispatch's cites HAD drifted — `:358` (formula) / `:360` (type) / `:356` (spend) are the PRE-#1250-edit numbers; #1250's ~45-line insertions above (the resolver block + the two batch-2 guards) shifted the handler down. At the current bytes pre-#1252-edit: spend `:401`, formula twin `:403`, type twin `:405`. Content verified verbatim by content-grep this pass — the tails exist exactly as cited. Post-#1252-edit line numbers are given per hunk below.

---

## Census re-confirmation (at current bytes, this pass)

**Producer census (the decisive question — "does the producer author the value?"):** YES for both fields. The sole live `storms_thunder` row is the Storm Giant race trait: `damage: "1d8"` (2024/races.json:640) + `damageType: "Thunder"` (2024/races.json:641) — the book's "1d8 Thunder damage" (2024/races.json:629/:637, verbatim). Census scope: `grep storms_thunder public/data/**` → ONE hit (the 2024 row); the 5e data carries NO giant-ancestry rows (zero hits — #1250's census re-confirmed); `GIANT_OPTIONS` (giantAncestryOptions.js) is a TEST FIXTURE ONLY (sole importer giantAncestry-stormsThunder.range.test.js:59 reads `.description` for the option-text pin — never fed to a handler). **A valueless/garbage `damage`/`damageType` field on a storms_thunder row is corrupt-only → guard (Class A, the #1250 adjudicated shape).**

**Game-value reach (identical to batch 2):** the formula IS the rolled damage input (`rollExpression(formula)` → `applyAncestryDamage` → `applyDamageToTarget` — real HP on the attacker that hit the PC) + the two log rows + the damage popup; the type rides `applyDamageToTarget`'s resistance/immunity/absorption/ward lanes (giantAncestryUtils.js:75 `[damageType]`) + the log/popup copy. Pre-fix, a corrupt row laundried to a fabricated 1d8/Thunder roll — and (the structural divergence) SPENT A USE BEFORE THE LAUNDER.

---

## Spend-read ordering census (N1's named divergence, at current bytes pre-edit)

`handleStormsThunderDirect` (:367-431 pre-edit): resolveAncestryUses (:369) → corrupt-uses guard (:374) → zero-uses gate (:376-377) → `stormsThunderTargetGate` (:379-381) → attackerName read (:383) → rangeFt read + 60-ft gate (:388-399) → **spend `setRuntimeValue` (:401) → formula read `|| '1d8'` (:403) → roll (:404) → type read `|| 'Thunder'` (:405)** → applyAncestryDamage (:407-408) → 2 log rows (:410-428) → popup (:430).

**CONFIRMED: the spend PRECEDES the reads** — the structural opposite of batch 2, where the resolver call sits above the spend because the reads were already above it. A tail-swap in place (replacing :403/:405 with resolver calls) would have kept the spend at :401 above the refusal → **the refusal would DRAIN the spend** (use consumed, no damage, no honest log). The #1148/#1161 "resource never spent on a corrupt face" law + #1250's "before the uses spend" model govern: the resolver call must MOVE ABOVE the spend.

## Guard placement (landed)

1. **Handler (:406-415 post-edit):** the retired 3-line tail block (spend + `|| '1d8'`/roll/`|| 'Thunder'` reads) REPLACED by the #1250 resolver call + `if (refusal) return refusal;` placed ABOVE the spend — after the range gate, mirroring the batch-2 idiom (all existing refusal gates first → resolver → spend). The destructured `{ formula, damageResult, damageType }` names ride downstream byte-identically (:417-441 untouched — applyAncestryDamage, both log rows, popup). **Healthy-path behavior is unchanged:** every live row authors both fields → the gates pass; the only ordering change is that the roll (which writes NOTHING — diceRoller is pure) now runs before the spend instead of after.
2. **Resolver comment block (:50-78 post-edit):** updated — the retired-tails sentence now names the `'1d8'`/`'Thunder'` tails; the producer census adds the Storm Giant row (2024/races.json:640-641); the stale "filed follow-on / diverges from the guard-before-spend idiom" closing sentence replaced with the landed record (shared by all three guarded handlers; the resolver call lands above Storm's Thunder's spend because its spend preceded the reads). The resolver BODY (:79-93) is BYTE-IDENTICAL — pure reuse, zero duplication (no-duplication law).
3. **Roll gate (the precedent-extension, dispatch step 3):** the resolver's gate (b) (`!damageResult || !Number.isFinite(total) || total <= 0`) covers Storm's Thunder's roll result — a junk formula (`damage: 'banana'`) passes the string gate, the #945 honest-null roll returns null (diceRoller.js:123-125/:160-164, re-verified this pass), and gate (b) refuses BEFORE the spend. This makes `applyAncestryDamage`'s `damageResult?.total ?? 0` leg (giantAncestryUtils.js:75 — OUT of fence, untouched) **unreachable from ALL THREE damage handlers** (Fire's Burn, Frost's Chill — #1250; Storm's Thunder — this pass). #1250's N2 ("remains reachable from Storm's Thunder's junk-formula path") is RESOLVED by this pass — see follow-ons.
4. **NOT touched:** #1250's resolver body + the two batch-2 guards (byte-identical) · #1247's face-5 speed-reduction guard · giantAncestryUtils.js (`?? 0` leg — out of fence) · d20RollComputation.js (HELD H1 face — excluded by the dispatch) · attackRiderHandler.js / saveAttackHandler.js / InlineChoiceModals (#1251's in-flight copy faces) · conditionEffects.js (landed-pass lane).

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**FLIPPED/MIGRATED: NONE.** Census: both pre-existing stormsThunder fixtures author BOTH damage fields (giantAncestry-stormsThunder.test.js:96-97 '1d8'/'Thunder'; giantAncestry-stormsThunder.range.test.js:66-67) — no test rode the retired tails, so nothing needed migration. No pin asserts roll-vs-spend call ORDER (they assert called-times/args — the roll-before-spend reorder is invisible to them); the healthy controls pass unedited.

**ADDED (3 new pins — giantAncestry-stormsThunder.test.js, the direct-entry lane; + the `applyDamageToTarget` import mirroring #1250's firesBurn completion; every falsifiable branch covered):**
1. `'a corrupt damage field refuses loudly — zero roll/spend/damage/log (B5-13, fixpass#1252)'`: `damage: undefined` → the defect popup (exact copy: "Storm's Thunder could not be used — its automation row authors no valid damage formula or damage type. Nothing was spent.") + `rollExpression`/`setRuntimeValue`/`addEntry`/`applyDamageToTarget` all NOT called + the exact loud console.error (second arg = the corrupt automation row). **The spend-precedes-read falsifier:** `setRuntimeValue` NOT called is the placement proof — the pre-fix shape spends at :401 BEFORE the launder and reddens here.
2. The `damageType: undefined` operand twin (same assertions) — falsifies the damageType leg of the predicate independently.
3. `'a junk damage formula (honest-null roll) refuses loudly — zero spend/damage/log (B5-13, fixpass#1252)'`: `damage: 'banana'` + `rollExpression.mockReturnValue(null)` → the roll-gate defect popup (exact copy: "…its damage roll produced no valid total. Nothing was spent.") + `rollExpression` called with 'banana' + zero spend/damage/log + the exact loud message (second arg `'banana'`). **The `?? 0` launder falsifier:** without the roll gate AND with the pre-fix spend-first ordering, the null roll spends a use + logs 0 damage → the not-called assertions fail.

**MUTANT-VERIFIED (this pass):** the handler was temporarily reverted to the pre-fix mutant shape (spend first + `damage || '1d8'` / `damageType || 'Thunder'` launders, no resolver call) → **exactly the 3 new pins reddened (3 failed | 2 passed), both pre-existing pins stayed green** (the healthy fixtures author both fields — the launders never fire on them; the target-gate wiring pin's refusal path is upstream of the resolver, unchanged). Mutant reverted; the final runs below are the post-revert state.

**HEALTHY-FACE CONTROLS (green, unedited):** the happy-path pin (exact popup/spend/log composition — fails if the guard over-rejects a valid row) · the stormsThunderTargetGate wiring refusal · the range lane's 60-ft consult + spend-log pin + out-of-range refusal (zero spend) · the option-text fixture pin · #1250's batch-2 pins (firesBurn/frostsChill triads — green unedited) · #1247's face-5 pin · the full giantAncestry control batch (10 files below).

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state) except the mutant row (the falsifier proof).

**Affected (the 2 edited test files + #1250's batch-2 control pair in one run):**
```
npx vitest run src/services/automation/handlers/class-other/giantAncestry-stormsThunder.test.js \
               src/services/automation/handlers/class-other/giantAncestry-firesBurn.test.js \
               src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js

 Test Files  3 passed (3)
      Tests  17 passed (17)
   Start at  05:33:25
   Duration  473ms (environment 73%, setup 13%, transform 10%, import 6%, tests 2%, worker 1%)
```
(stormsThunder 5 = 2 pre-existing + 3 new; firesBurn 6 + frostsChill 6 = #1250's 12, unchanged.)

**MUTANT CHECK (falsifier proof — the pre-fix shape: spend-first + launders restored + no resolver call):**
```
npx vitest run src/services/automation/handlers/class-other/giantAncestry-stormsThunder.test.js

 Test Files  1 failed (1)
      Tests  3 failed | 2 passed (5)
   → exactly the 3 new fixpass#1252 pins reddened; both pre-existing pins green
```

**Control batch 1 — #1247's batch-1 giant-ancestry control batch (the giantAncestry filter, 10 files; includes both stormsThunder lanes + the 2 edited files):**
```
npx vitest run giantAncestry

 Test Files  10 passed (10)
      Tests  52 passed (52)
   Start at  05:33:28
   Duration  977ms (environment 54%, transform 19%, import 14%, setup 10%, tests 2%, worker 1%)
```
(#1250's control batch was 49 tests; 49 + 3 new pins = 52 — the arithmetic closes exactly.)

**ESLint (both edited files, `--max-warnings 0`):**
```
npx eslint src/services/automation/handlers/class-other/giantAncestryTraits.js \
           src/services/automation/handlers/class-other/giantAncestry-stormsThunder.test.js --max-warnings 0
→ ESLINT-CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check src/services/automation/handlers/class-other/giantAncestryTraits.js` → SYNTAX-OK.

**Totals:** 14 test-runs across the affected + mutant + control batches (the giantAncestry control re-ran the affected files — overlaps counted per-run, as in the #1250 record); 0 failures in the final state (plus the mutant row — 3 expected falsifier reddens, reverted green).

---

## Follow-ons (report, don't touch)

- **(N1 — CLOSED by this pass.)** The Storm's Thunder twins guarded, resolver reused, spend-guarded. #1250's N2 is RESOLVED alongside: `applyAncestryDamage`'s `damageResult?.total ?? 0` leg (giantAncestryUtils.js:75 — out of fence) is now unreachable from ALL THREE damage handlers (the resolver's roll gate refuses null rolls before any handler reaches the leg). The leg itself remains as dead defensive code in an out-of-fence file — a future fence could adjudicate its removal (no-runtime-reach either way; Class E verify-trace candidate, NOT dispatched here — the file is outside this pass's fence).
- **(NEW — N5) The `rangeToFeet(action.automation.range) ?? 60` tail (giantAncestryTraits.js:393 current bytes — the same handler, the third silent-fallback tail).** Census this pass incidentally: the producer authors `range: "60_ft"` (2024/races.json:642 — the book's "within 60 feet"), so a valueless range is corrupt-only and `?? 60` fabricates the book value instead of refusing — the same B5-13 laundering class. NOT landed: (a) outside the dispatch's named face list (the damage/type twins only); (b) a DIFFERENT reach shape (the range-gate WIDTH — the gate decides refusal, not damage value) and a different guard shape (no range resolver exists; the refusal semantics for a corrupt range need their own adjudication — refuse-vs-default is a behavior call). → own turn (charter: divergent instances return rather than auto-extend).
- **Carried from #1250 (unchanged):** N3 — the info-builder lane defaults (elemental-handlers.js:9-10/:24-25/:27 — display-only envelope lane, pinned contract). N4 — GIANT_OPTIONS dead fixture data (the "1 minute" Frost's Chill description + the stale Hill's Tumble 'prone' entry).
- **Carried from #1247 (unchanged):** H1 — d20RollComputation.js:123 next_attack_bonus attack-roll twin (HELD — excluded by this dispatch's fence, untouched ✓) · H3 — the envenom log copy's hardcoded "2d6 Poison" · H4 — saveAttackHandler push-case copy-honesty · H5 — InlineChoiceModals "+5" label · H6 — the G2 cleared-input lane (consistently refused).

---

## Operating notes

- Leaf executor: no subagents spawned. Verify-first at current bytes: every claim above is content-grep/read-verified this pass — the twins located at the DRIFTED current bytes (:403/:405, spend :401 — the cites :358/:360/:356 confirmed as pre-#1250-edit numbers); the producer census (2024/races.json:636-647 storms_thunder — both fields + range authored on the sole live row; the 5e-data zero-hit grep); the honest-null contract re-verified at diceRoller.js:123-125/:160-164; the `?? 0` leg at giantAncestryUtils.js:75; #1250's resolver + pin shapes read at current bytes (giantAncestryTraits.js:74-88 pre-edit; firesBurn.test.js:218-295).
- Fence honored: edited ONLY giantAncestryTraits.js + giantAncestry-stormsThunder.test.js (+ this record). The giantAncestryTraits.js working-tree diff includes PRE-EXISTING uncommitted #1250 landed work (the resolver + the two batch-2 guards) — NOT this pass; this pass's hunks are the comment-block update (:50-78 post-edit) + the handler reorder (:406-415 post-edit). The stormsThunder.test.js diff is entirely this pass (+91: the import + 3 pins). d20RollComputation.js / conditionEffects.js / attackRiderHandler.js / saveAttackHandler.js / InlineChoiceModals untouched. `public/data/**` read-only (races.json carries pre-existing modifications from another lane — the census cited CURRENT working-tree bytes). Git strictly read-only. Campaign data: none (code-only lane).
- In-flight lanes: #1248's census DEFERS giantAncestryTraits.js to this dispatch — owned, no conflict. #1251 owns the copy faces (attackRiderHandler :802, saveAttackHandler :50, InlineChoiceModals) — untouched.
- Triage note (charter intake): the twins resolved as CLASS A (no-fallback law — proven corrupt-only fabricators; #1250's adjudicated shape extended to the identical instances = Class C family extension, same fenced file, resolver reused verbatim). The placement care (resolver above the spend) is the #1148/#1161 resource-never-spent law applied, not a new ruling. No owner short-list item arose; no book-silent design call arose (the races.json row is book-verbatim — Class B lens clean). The NEW `?? 60` range tail (N5) is reported, not auto-extended — divergent reach/guard shape returns rather than auto-dispatches.