# fixpass#1254 — S207 BATCH 4 producer-side tail census — per-face verdicts + corrupt-only guards

**Queue line:** S207 BATCH 4 (.opencode/plans/test-maintain-bugs.md) — the four identified faces:
H1 [#1247] `d20RollComputation.js:123` the `|| 5` attack-roll twin of the guarded fold ·
N5 [#1252] `giantAncestryTraits.js:393` the `rangeToFeet(...) ?? 60` tail ·
Batch-4 candidates [#1248 §8.3 Class A] `counterSpellHandler.js:49/:162` the `|| 3` pair +
`MassSuggestionModal.jsx:487` the `|| 6`.
**Fixpass:** #1254 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1247-s207-batch1-producer-tails.md` (the census method +
the guard idioms — the face-7 next_attack_bonus fold guard is face 1's direct template) +
`fixpass-1250-s207-batch2-giant-ancestry.md` + `fixpass-1252-s207-batch3-storms-thunder.md`
(the `resolveAncestryDamageRoll` resolver + the defect-popup idiom + the spend-placement care).
**The decisive question (every face):** "does the producer author the value?" — YES → a
valueless/corrupt row is corrupt-only → guard; NO → keep when the book fixes the value or the
tail is a no-op/log-copy.

**Cite drift check:** every cited line HAD drifted or moved under this pass's own edits —
re-located at current bytes by content-grep before any edit. Pre-edit cites: d20 `:123` ·
giantAncestry `:393` · counterSpell `:49`/`:162` · MassSuggestion `:487`. Post-edit numbers are
given per hunk below.

---

## PER-FACE VERDICT TABLE

Method (per the dispatch): locate each tail at current bytes → CENSUS the PRODUCERS (does every
live producer author the value?) → the GAME-VALUE reach (write-side into the bucket? a rolled
total? a gate boundary? a slot ledger?) → verdict (CORRUPT-ONLY → guard per B5-13 [the landed
idiom]; RULES-DEFINED/NO-OP/LOG-COPY → keep-with-evidence).

| # | Face (pre-edit cite) | Tail | Producers (do they author the value?) | Game-value reach | Verdict |
|---|---|---|---|---|---|
| 1 | `d20RollComputation.js:123` `computeSunderingBlowBonus` (H1 — #1247-H1) | `parseInt(te.value, 10) \|\| 5` | **YES — every live producer authors the value.** Both live Sundering Blow option rows author `value: 5` (2024/classes.json:581 lv13, :745 lv17); `brutalStrikeGrants` copies it (its own `|| 5` producer-side tail retired in #1247 face 4); the GM-add lane prefills the registry default 5 (targetEffectDefinitions.js:70). A GM-cleared input lands 0 (#1245 G2 — the reachable corrupt shape). 5 is NOT a universal book default (the #1247 face-7 census verbatim). | **GAME VALUE — the attack-roll total.** `sunderingBlowBonus` folds into `effectiveBonus` (:291) AND the `finalBonusDetail` '+N [Sundering Blow]' copy — a fabricated +5 is a real attack bonus on the d20 lane. This is the ATTACK-ROLL twin of the conditionEffects.js:316 fold guard (#1247 face 7) — the last raw-`te.value` `\|\| 5` reader (MonsterCardModal reads the folded `riderAttackBonus`, not the raw value; grep-confirmed no other `\|\| 5` next_attack_bonus reader). | **GUARD — CORRUPT-ONLY (Class C — family extension of the #1247 face-7 adjudicated fix: identical te key `next_attack_bonus`, identical launder-to-5, the attack-roll lane).** Validate-first (the fold guard's family predicate: parseInt parse + finite + > 0), loud `console.error`, the corrupt row contributes NOTHING (per-row `continue` — the fold guard's per-row `return`); valid rows still fold. Post-edit :130-143. |
| 2 | `giantAncestryTraits.js:393` `handleStormsThunderDirect` (N5 — #1252-N5) | `rangeToFeet(action.automation.range) ?? 60` | **YES — the sole live `storms_thunder` row authors `range: "60_ft"`** (2024/races.json:642 — the book's "within 60 feet", :637). Census scope: the 5e data carries NO giant-ancestry rows (#1250/#1252 zero-hit grep re-confirmed); GIANT_OPTIONS is a test fixture only. A valueless/garbage range is corrupt-only. | **GAME VALUE — the gate WIDTH.** `isWithinRange(attackerName, playerStats.name, rangeFt)` decides the trigger's admit/refuse AND the out-of-range refusal copy (`stormsThunderRangeRefusal` interpolates `rangeFt`). The laundered 60 fabricates the book value instead of refusing — the same B5-13 laundering class as the damage/type twins, different reach shape (gate boundary, not a rolled total). #1252 flagged "refuse-vs-default is a behavior call" — RESOLVED here: the producer authors the value → corrupt-only → the B5-13 no-fallback law (not a new ruling) governs; the defect-popup refusal is the #1250/#1252 idiom. | **GUARD — CORRUPT-ONLY (Class A).** Validate-first (the family predicate: finite + > 0 — the gate needs a measurable width; null/0/negative/Infinity refuse), loud `console.error`, `ancestryInfoPopup` defect refusal BEFORE the uses spend (the range gate already sits above the :415 spend → zero writes: no spend, no damage, no log, no te). Post-edit :390-408. |
| 3 | `counterSpellHandler.js:49` `counterspellRoundRefusal` (#1248 §8.3(a)) | `(action.spell?.isUpcast && action.spell?.upcastLevel) \|\| action.spell?.level \|\| 3` | **YES — the live lane authors the level.** `handleGenericAutomation` (triggerSpells.js:516-521) stamps `action.spell = spell` (the disk row); the Counterspell row authors `level: 3` in BOTH rulesets (5e spells.json:2333, 2024 spells.json:3086); the upcast lane authors `isUpcast`+`upcastLevel` (SpellDetailPopup — `{isUpcast:false, upcastLevel:undefined}` base or `{isUpcast:true, upcastLevel:N}` upcast, never a partial shape). A missing level is corrupt-only. | **SLOT-RETURN LEDGER — NOT the auto-counter boundary (see the census note below).** The laundered 3 keys the refund to `spell_slots_level_3` → an UNERVED level-3 slot credit on a corrupt row (the cast path paid nothing on a level-less row — `consumeUpcastSlot` availableSlots 0 → false). Belt-grade reach (the corrupt shape is reachable only via a data edit or a fabricated action — the live lane always authors the level), but the laundered value WOULD reach the slot ledger — the #1218 belt precedent. | **GUARD — CORRUPT-ONLY (Class A — #1248 §8.3(a); the #1218 `refuseCorruptPendingSpellLevel` template).** Shared module-local resolver `resolveCastSlotLevel(action)` (:36-42) — validate-first (a Counterspell slot level is a positive integer; 0 is NOT a legal refund here — the spell is never a cantrip), loud `console.error` naming the defect + the corrupt spell, honest refusal (null). Post-edit :81-95. |
| 4 | `counterSpellHandler.js:162` `refundSpellBreakerSlot` (#1248 §8.3(a)) | same `\|\| 3` expression | Same producer (identical census to face 3). | Same slot-return ledger — `spell_slots_level_${castLevel}` refund write + the 'Spell Breaker' log row (`...spell slot level ${castLevel} refunded.`). | **GUARD — CORRUPT-ONLY (Class A — same resolver).** `resolveCastSlotLevel(action)` → null refusal returns BEFORE the refund + the log (the #1218 honest-refusal shape — zero writes). Post-edit :199-200. |
| 5 | `MassSuggestionModal.jsx:487` (+ the :498 refusal copy) `handleCreatureSelectionConfirm` (#1248 §8.3(b)) | `slotLevel \|\| 6` | **YES — the producer authors the slot level.** `modalSpells.js handleMassSuggestion` (:45-104) authors it — its #1080 guard (:56-59) refuses the both-null face; the disk row authors `level: 6` (2024/spells.json:8799). The payload `slotLevel: spell.slotLevel \|\| spell.level` (:76) is falsy only when the row authors a 0/'' level (the #1080 `== null` guard lets 0 through) — corrupt-only for a 6th-level spell (Mass Suggestion is never a cantrip). | **SLOT PAYMENT — 6 launders a SLOT LEVEL, not a DC (the dispatch's census question answered).** `consumeMassSuggestionSlot` → `prepareSpellCast({ name, level: slotLevel })` PAYS the slot at the laundered level (a game-resource write) + `isFreeCastAuthorized(..., slotLevel, ...)` + the cast-log `spellLevel` + the :498 refusal copy. The #1171 display-only valve does NOT apply — the slot is a game resource, so the honest refusal is to refuse the cast. | **GUARD — CORRUPT-ONLY (Class A — #1248 §8.3(b); the consumer-side twin of #1080's producer guard).** Validate-first (a slot level is a positive integer), loud `console.error`, honest refusal (NO slot spent, NO saves, `onClose` + return). The validated `slotLevel` rides downstream — both `|| 6` tails retired. Post-edit :465-482 (guard) + :505/:516 (tails retired). |

### Census note — the dispatch's PRIORITY ATTENTION on the counterSpell `|| 3` (face 3/4)

The dispatch asked: "3 sits at the Counterspell auto-counter boundary [#1207's ≤3 auto / ≥4
check]: if a missing level launders to 3, a corrupt row could AUTO-COUNTER what should be a
check." **The census FALSIFIES the premise for :49/:162:**

- The `|| 3` at :49/:162 feeds the **SLOT-RETURN ledger** (`spell_slots_level_N`), NOT any
  auto-counter boundary.
- The player-side `counterSpellHandler` has **NO auto-counter path at all** — pinned by the
  spell-level-honesty lane (`counterSpellHandler.test.js:377-400`: "handle() never compares
  spell levels — there is no auto-counter for lower-level spells"; it ALWAYS arms the CON save).
- The ≤3 auto / ≥4 check boundary (#1207) is the **MONSTER-side** `resolveCounterspellCheck`
  (`MonsterCardHelpers.js:1747`), which reads the **COUNTERED spell's** level (the attacker's
  cast stamp — a different producer, a different file) and is **guarded upstream by #1209**
  (`MonsterCardHelpers.js:1743` validate-first — `!Number.isInteger(spellLevel) || spellLevel < 0`
  refuses a corrupt level BEFORE the ≤3/≥4 split, so a missing level can NEVER launder to ≤3 →
  auto there).

→ The #1209/#1211 laundering family is **closed upstream** on the boundary lane. The :49/:162
faces are a DIFFERENT (refund-lane) defect — still a proven corrupt-only fabricator (the producer
authors the level; the laundered 3 is an unearned slot credit), guarded here per the #1218 belt
precedent. No auto-counter exposure exists on these faces.

---

## Fixes (4 source files + 5 test files — the fence)

1. **`src/hooks/combat/d20RollComputation.js`** — `computeSunderingBlowBonus` (:130-143
   post-edit): the retired `parseInt(te.value, 10) || 5` → parseInt + validate-first (finite +
   > 0 — the #1247 face-7 family predicate) + loud `[d20RollComputation]` console.error +
   per-row `continue` (the corrupt row contributes nothing; valid rows still fold). The attack-roll
   twin of the conditionEffects.js:316 fold guard.
2. **`src/services/automation/handlers/class-other/giantAncestryTraits.js`** —
   `handleStormsThunderDirect` range gate (:390-408 post-edit): the retired
   `rangeToFeet(...) ?? 60` → validate-first (finite + > 0) + loud `[giantAncestry]`
   console.error + `ancestryInfoPopup` defect refusal ("...authors no valid range. Nothing was
   spent."), placed BEFORE the uses spend (the range gate already sat above the :415 spend →
   zero writes). The #1250/#1252 defect idiom; the resolver was NOT extended (the range is a
   different field/reach — a standalone validate-first gate, per #1252's "no range resolver
   exists" note).
3. **`src/services/automation/handlers/spells/counterSpellHandler.js`** — NEW module-local
   resolver `resolveCastSlotLevel(action)` (:36-42) with the full census comment (:16-35):
   validate-first (positive integer — 0 is not a legal Counterspell refund) + loud console.error
   + null refusal (the #1218 `refuseCorruptPendingSpellLevel` template). BOTH faces consult it:
   (a) `counterspellRoundRefusal` (:81-95) — the refund is gated on `refusedLevel != null`
   (zero writes on refusal) + an honest `slotReturnClause` ('The spell slot level is unreadable —
   no slot returned.' on refusal; the healthy 'Spell slot level N returned.' is byte-identical);
   (b) `refundSpellBreakerSlot` (:199-200) — `if (castLevel == null) return;` before the refund +
   the log (zero writes). The `:123` `?? 60` RANGE sibling is NOT in the dispatch's face list and
   is pinned as a rules-known default — see follow-ons.
4. **`src/components/char-sheet/modals/shared/MassSuggestionModal.jsx`** —
   `handleCreatureSelectionConfirm` deferSlotPayment leg (:465-482 post-edit): NEW validate-first
   guard (positive integer) + loud console.error + honest refusal (`onClose` + return — NO slot
   spent, NO saves; the #1171 display-only valve does NOT apply). Both `|| 6` tails retired —
   the validated `slotLevel` rides `consumeMassSuggestionSlot` (:505) + the :516 refusal copy.

**Test files (5):** useLoggedDiceRollAttack.misc-effects.test.js (third-leg flip) ·
counterSpellHandler.spellBreaker.test.js (DELETE-row migration + upcast branch kept) ·
counterSpellHandler.rejections.test.js (`makeAction` migrated to the live shape) ·
giantAncestry-stormsThunder.range.test.js (+1 corrupt-range pin) ·
MassSuggestionModal.pay-at-confirm.test.jsx (+1 corrupt-slotLevel pin).

**Healthy-path behavior is byte-identical:** every live producer authors the value → the guards'
gates pass and the values ride downstream exactly as the old tails read (verified by the green
happy-path pins, unedited — the d20 default+5/custom-value legs, the stormsThunder 60-ft consult +
spend log, the counterSpell healthy refunds + the corruptLatch 'level 3 returned' copy, the
MassSuggestion lv6 pay-at-confirm).

**In-flight lanes untouched:** attackRiderHandler.js :802 + saveAttackHandler.js :50 +
InlineChoiceModals.jsx (#1251's copy faces) · #1253's read-only trace files · d20RollComputation's
sibling consumers. `public/data/**` read-only census. Git strictly read-only. Campaign data: none
(code-only lane).

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**FLIPPED/MIGRATED (3):**
1. **useLoggedDiceRollAttack.misc-effects.test.js third leg FLIPPED** — the `value: 'invalid'`
   leg pinned the d20 `|| 5` launder (bonus 10 = 5+5). Migrated to the FIXED behavior: the corrupt
   row is refused loudly — `bonus: 5` (base, no fabricated +5) + `bonusDetail` NOT containing
   'Sundering Blow' + the exact loud console.error (second arg `'invalid'`). The `it` title updated
   ("unparseable falls back to +5" → "unparseable refused loudly — no fabricated bonus (B5-13)").
   The two healthy legs (default +5, custom value 10) are byte-identical (unedited). NOT a
   weakening: the refusal is pinned STRONGER (the exact loud message the old launder leg never
   asserted). The #1247-H1 note ("its test lane ... pins the d20 lane's OWN launder") is CLOSED.
2. **counterSpellHandler.spellBreaker.test.js DELETE row MIGRATED** — the it.each row
   `['no spell metadata on the action', 'DELETE', 3, ...level 3 refunded.]` pinned the `|| 3`
   launder (a no-spell-metadata action refunded a fabricated level-3 slot). Migrated: the it.each
   keeps the healthy upcast branch (as a standalone `it`, byte-identical assertions — refund at
   level 7 + the exact log); the DELETE face becomes a standalone REFUSAL `it` — no refund
   (`saveSlotCalls` 0), no Spell Breaker log (0), the exact loud console.error (second arg
   `undefined`), the success branch still disarms its one-shot listener. NOT a deletion: the
   DELETE face is still tested, now with the fixed behavior.
3. **counterSpellHandler.rejections.test.js `makeAction` MIGRATED** — the helper carried NO `spell`
   key, so its refund-guard describe (null/undefined/negative/0 slot reads) rode the retired
   `|| 3` launder to key the refund to `spell_slots_level_3`. Migrated to the LIVE shape
   (`spell: { name: 'Counterspell', level: 3 }` — handleGenericAutomation stamps the disk row,
   which authors level 3). The refund now keys to the AUTHORED level 3 (SLOT_KEY
   'spell_slots_level_3' unchanged) — the slot-COUNT guard's behavior is identical; only the
   fixture's level face moved from laundered to authored. The no-legacy policy: a fixture that
   pinned the retired branch is migrated with the removal, not kept as its regression-protector.

**ADDED (3 new pins — one per guarded face with no pre-existing corrupt-face pin):**
4. **giantAncestry-stormsThunder.range.test.js** — `'a corrupt range refuses loudly — zero
   spend/damage/log, gate never consulted (B5-13, fixpass#1254)'`: `range: undefined` → the defect
   popup (exact copy asserted) + `isWithinRange` NOT consulted + `setRuntimeValue`/`addEntry` NOT
   called + the exact loud console.error (second arg `undefined`). Falsifier: reverting the guard
   laundries 60 → the gate is consulted + a use may spend → the not-called assertions fail.
5. **MassSuggestionModal.pay-at-confirm.test.jsx** — `'CORRUPT payload (slotLevel 0): loud guard,
   refuses the cast — no slot spent, no saves (B5-13, fixpass#1254)'`: `slotLevel: 0` (the face
   #1080's `== null` guard lets through) → `onClose` called + the loud console.error
   (`carries no valid slotLevel`) + `prepareSpellCast`/`addEntry`/`addExpiration` all NOT called.
   Falsifier: reverting the guard laundries 0 → 6 and pays a lv6 slot → the prepareSpellCast-
   not-called assertion fails.
6. **counterSpellHandler.spellBreaker.test.js** — the DELETE-face refusal pin (added in #2 above —
   counted here as the new corrupt-face pin for the counterSpell faces).

**MUTANT-VERIFIED (this pass — all four guards):**
- **d20:** reverted to `bonus += parseInt(te.value, 10) || 5` → **exactly the flipped misc-effects
  pin reddened** (`bonusDetail "(+5 to hit, +5 [Sundering Blow])"` reappeared; 1 failed | 14
  passed). Reverted green.
- **giantAncestry range:** reverted to `rangeToFeet(...) ?? 60` → **exactly the corrupt-range pin
  reddened** (1 failed | 3 passed). Reverted green.
- **counterSpell:** `resolveCastSlotLevel` reverted to the `return 3` launder (no console.error) →
  **exactly the DELETE-refusal pin reddened** (1 failed | 16 passed). Reverted green.
- **MassSuggestion:** guard disabled (`slotLevel === '__MUTANT__'`) + `|| 6` restored → **exactly
  the corrupt-slotLevel pin reddened** (1 failed | 4 passed). Reverted green.
- Residual-mutant grep after reverts: CLEAN (no `__MUTANT__` / `return 3;` / retired tails in the
  four sources).

**KEPT (green, unedited):** the #1247 landed pins (the conditionEffects.js:316 next_attack_bonus
fold refusal + the ac_penalty guards + COVERED_ELSEWHERE + the "honors explicit value" face) ·
the #1250/#1252 giant-ancestry pins (firesBurn/frostsChill/stormsThunder corrupt damage/type triads
— they retain `range: '60_ft'`, so the new range guard passes and the damage resolver refuses
exactly as before) · the stormsThunder 60-ft consult + spend-log + out-of-range refusal pins · the
counterSpell healthy refund faces (level 3, upcast 7) + the corruptLatch 'level 3 returned' copy +
the free-cast no-return + the latch lifecycle · the MassSuggestion lv6 pay-at-confirm + the #1171
castingTime valve + the no-slot refusal · the registry golden (targetEffectDefinitions.test.js:44).
**No test deleted.** Net census-test count: 3 flips/migrations + 3 new pins.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final
state, after the mutant reverts).

**Affected (the 5 edited test files):**
```
npx vitest run src/hooks/combat/useLoggedDiceRollAttack.misc-effects.test.js \
               src/services/automation/handlers/spells/counterSpellHandler.spellBreaker.test.js \
               src/services/automation/handlers/spells/counterSpellHandler.rejections.test.js \
               src/services/automation/handlers/class-other/giantAncestry-stormsThunder.range.test.js \
               src/components/char-sheet/modals/shared/MassSuggestionModal.pay-at-confirm.test.jsx

 Test Files  5 passed (5)
      Tests  52 passed (52)
   Start at  05:56:44
   Duration  950ms (environment 40%, transform 25%, import 20%, setup 8%, tests 7%)
```

**MUTANT CHECKS (falsifier proof — each guard reverted to its pre-fix shape; reverted green after):**
```
d20 (`|| 5` restored):        1 failed | 14 passed (15)  → exactly the flipped misc-effects pin
giantAncestry (`?? 60`):      1 failed |  3 passed (4)   → exactly the corrupt-range pin
counterSpell (`return 3`):    1 failed | 16 passed (17)  → exactly the DELETE-refusal pin
MassSuggestion (`|| 6`):      1 failed |  4 passed (5)   → exactly the corrupt-slotLevel pin
```

**Control batch 1 — the counterSpellHandler lanes + the d20/attack-roll lanes (24 files):**
```
npx vitest run counterSpellHandler useLoggedDiceRollAttack d20RollComputation

 Test Files  24 passed (24)
      Tests  241 passed (241)
   Duration  2.53s
```
(Re-ran the affected files — overlaps counted per-run, as in the #1247/#1250/#1252 records.)

**Control batch 2 — the giant-ancestry + MassSuggestionModal lanes (15 files):**
```
npx vitest run giantAncestry MassSuggestionModal

 Test Files  15 passed (15)
      Tests  78 passed (78)
   Start at  05:56:51
   Duration  5.65s
```

**Control batch 3 — the Counterspell MONSTER-side lanes (#1207/#1209 boundary + the #1247 fold
guard) (6 files):**
```
npx vitest run MonsterCardHelpers.gated-reaction MonsterCardHelpers.ma0300-arcanaloth-counterspell \
               MonsterCardHelpers.ma0305-arch-hag-counterspell MonsterCardHelpers.ma0314-archmage-counterspell \
               MonsterCardHelpers.ma1120-mage-counterspell conditionEffectsCompute

 Test Files  6 passed (6)
      Tests  290 passed (290)
   Start at  05:56:51
   Duration  2.54s
```

**ESLint (all 9 edited files, `--max-warnings 0`):**
```
npx eslint src/hooks/combat/d20RollComputation.js \
           src/services/automation/handlers/class-other/giantAncestryTraits.js \
           src/services/automation/handlers/spells/counterSpellHandler.js \
           src/components/char-sheet/modals/shared/MassSuggestionModal.jsx \
           src/hooks/combat/useLoggedDiceRollAttack.misc-effects.test.js \
           src/services/automation/handlers/spells/counterSpellHandler.spellBreaker.test.js \
           src/services/automation/handlers/spells/counterSpellHandler.rejections.test.js \
           src/services/automation/handlers/class-other/giantAncestry-stormsThunder.range.test.js \
           src/components/char-sheet/modals/shared/MassSuggestionModal.pay-at-confirm.test.jsx \
           --max-warnings 0
→ ESLINT-CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check` on the three .js sources OK (MassSuggestionModal.jsx is JSX —
covered by ESLint + the vitest render lane).

**Totals:** 50 file-runs / 661 test-runs passed across the affected + control batches (the control
batches re-ran the affected files — overlaps counted per-run, as in the #1247/#1250/#1252
records); 0 failures in the final state (plus the four mutant rows — 4 expected falsifier reddens,
reverted green).

---

## Follow-ons (report, don't touch)

- **(R1) `counterSpellHandler.js:158` (current bytes; the pre-helper cite `:123`) — the
  `rangeToFeet(auto.range) ?? 60` RANGE sibling.** Same corrupt-only class as the guarded N5 face
  (the Counterspell row authors `range: "60 ft"` in BOTH rulesets — 5e spells.json:2346,
  2024 spells.json:3107 — so a valueless range is corrupt-only). NOT landed: (a) OUTSIDE the
  dispatch's face list (the dispatch names :49/:162 `|| 3`, not the range leg); (b) it IS pinned
  by `counterSpellHandler.test.js:305-309` ("the rules-known 60 ft (no-range default leg)") — a
  pinned face the charter's Class A exclusion covers ("Pinned intentional contracts are EXCLUDED
  (report them)"); guarding it would require migrating that pin (a behavior call on the
  no-range-vs-corrupt-range distinction). → report for its own turn (the N5 adjudicated shape
  extends to it; the pin migration is the adjudication).
- **(R2) `modalSpells.js:76` (current bytes) — the producer-side `slotLevel: spell.slotLevel ||
  spell.level` tail.** The #1080 guard (:56-59) refuses the both-NULL face but its `== null`
  predicate lets a falsy 0 through; `spell.slotLevel || spell.level` then laundries a 0 slotLevel
  to the row's level. A Mass Suggestion row authoring `slotLevel: 0` (corrupt — the spell is
  level 6) is paid at the row's level by the producer BEFORE the modal's new guard sees it. This
  is the producer-side sibling of the guarded consumer face (#1248 §8.3(b) family). OUT of this
  fence (modalSpells.js is not one of the four named files). → report for a producer-side turn
  (the #1080 guard's predicate could widen from `== null` to a positive-integer validate-first).
- **(R3) The #1247 carried follow-ons (unchanged, untouched):** H3 — the envenom log copy's
  hardcoded "2d6 Poison" (attackRiderHandler.js:802, #1251's in-flight copy face) · H4 —
  saveAttackHandler push-case copy-honesty (:50, #1251) · H5 — InlineChoiceModals "+5" label
  (#1251) · H6 — the G2 cleared-input lane (consistently refused by the fold + badge + d20
  guards). **H1 (the d20 attack-roll twin) is CLOSED by this pass** (guarded + the misc-effects
  launder pin flipped).
- **(R4) The #1252 carried follow-ons (unchanged):** N3 — the info-builder lane defaults
  (elemental-handlers.js, display-only envelope) · N4 — GIANT_OPTIONS dead fixture data. **N5
  (the `?? 60` range tail) is CLOSED by this pass** (guarded in giantAncestryTraits.js). The R1
  counterSpell range sibling is the same class in a different (pinned, out-of-face-list) lane.

---

## Operating notes

- Leaf executor: no subagents spawned. Verify-first at current bytes: every claim above is
  content-grep/read-verified this pass — the five tails located at current bytes (all four cited
  lines had drifted or moved under this pass's edits — re-located before each edit); the producer
  censuses (both Sundering Blow rows 2024/classes.json:581/745 + the brutalStrikeGrants #1247
  producer guard + the registry default targetEffectDefinitions.js:70; the storms_thunder range
  2024/races.json:642 + the 5e-data zero-hit; the Counterspell level 3 in BOTH rulesets
  5e spells.json:2333 / 2024 spells.json:3086 + handleGenericAutomation triggerSpells.js:516-521
  `action.spell = spell` + the upcast lane's isUpcast/upcastLevel authoring; the Mass Suggestion
  level 6 2024/spells.json:8799 + the modalSpells.js #1080 producer guard :56-59/:76); the
  reach classifications (the d20 attack-roll total into effectiveBonus :291; the giantAncestry
  gate width into isWithinRange + the refusal copy; the counterSpell slot-return ledger — with the
  #1209 upstream-boundary census + the player-side no-auto-counter honesty pin; the MassSuggestion
  slot payment via prepareSpellCast); the #1218 `refuseCorruptPendingSpellLevel` template
  (useSimpleSpellHandlers.js:92-98) + the #1247 face-7 fold-guard predicate (conditionEffects.js
  :328-332) + the #1250/#1252 defect-popup idiom (giantAncestryTraits.js:79-93); the rejections
  test's launder-riding `makeAction` (no spell key) + the spellBreaker DELETE row.
- Fence honored: edited ONLY the 4 fenced source files + their 5 test files (+ this record). The
  giantAncestryTraits.js working-tree diff includes PRE-EXISTING uncommitted #1250/#1252 landed
  work (the resolver + the batch-2/batch-3 guards) — NOT this pass; this pass's hunks are the
  range guard (:390-408). The counterSpellHandler.js diff includes this pass's resolver + the two
  face guards. The other modified files in `git status` (public/data/**, CharActions,
  MonsterCardHelpers, InlineChoiceModals, etc.) belong to concurrent lanes (#1247/#1250/#1251/
  #1252/#1253 + data work) — untouched. `public/data/**` read-only (the census cited CURRENT
  working-tree bytes). Git strictly read-only. Campaign data: none (code-only lane).
- In-flight lanes: #1251 owns the copy faces (attackRiderHandler :802, saveAttackHandler :50,
  InlineChoiceModals) — untouched. #1253's read-only trace writes nothing — no write conflict;
  this pass's fence is the four named files. d20RollComputation's sibling consumers untouched.
- Triage note (charter intake): all 5 guarded faces resolved as CORRUPT-ONLY fabricators — face 1
  as CLASS C (family extension of the #1247 face-7 adjudicated fix — identical te key + launder-to-
  5, the attack-roll lane, same fenced family); faces 2-5 as CLASS A (no-fallback law — proven
  corrupt-only fabricators, auto-dispatch). The counterSpell auto-counter-boundary premise was
  FALSIFIED by the census (the `|| 3` feeds the refund lane, not the #1207 boundary, which is
  guarded upstream by #1209) — recorded so the next session does not re-file it. The rejections
  `makeAction` migration is the no-legacy policy applied to a fixture that rode the retired branch.
  No owner short-list item arose; no book-silent design call arose (the races.json/spells.json rows
  are book-verbatim — Class B lens clean). The two new follow-ons (R1 the pinned counterSpell range
  sibling, R2 the modalSpells producer-side `||` tail) are reported debts for their own turns.