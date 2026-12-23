# fixpass#1241 — S215 consumer-present B5-13 tail census + comment-accuracy micro-fixes

**Queue line:** S215 (#1236 standing follow-ons (C)+(E)) — the consumer-present B5-13 fabricator tails (per-face corrupt-only census) + comment-accuracy micro-fixes ×3.
**Fixpass:** #1241 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1236-fold-table-census.md` (follow-ons (C)+(E) verbatim + the census method) + `.opencode/plans/fixpass-1239-savebundle-sweep.md` (the sibling sweep that resolved (A)/(B)).

---

## (E) PER-FACE VERDICT TABLE — the consumer-present B5-13 tails

Method (per the dispatch): locate each tail at current bytes → census the PRODUCERS (do the live producers author the value?) → the game-value reach of the laundered default → verdict (CORRUPT-ONLY → guard per B5-13; RULES-DEFINED → keep-with-evidence + cite; LOAD-BEARING → report). The decisive census question is **"does the producer author the value?"** — if YES, a valueless row is corrupt (the producer failed) → guard; if NO (the producer is valueless by design), the valueless row is the designed shape → keep when the book fixes the value (or when the tail is a no-op).

| # | Tail (conditionEffects.js, current bytes) | Producers (do they author the value?) | Game-value reach of the laundered default | Verdict |
|---|---|---|---|---|
| 1 | `speed_reduction` `te.value \|\| 10` (:436) | **hit_target_effect passthrough** (`applyHitClauseTargetEffect`, handlePlainDamage.js:1406 — writes `{duration, ability?}`, NO value; the monsters.json rows :37568/:44198/:69761 carry the book prose, not a structured value) — valueless **BY DESIGN**. Value-bearing producers all author a NUMBER: brutalStrikeGrants.js:43 (`brutalStrikeFeet` → 15), Hamstring feat (feats.json:2869 value 10 → buildRiderEffect), Slow mastery (weaponMasteryHandler.js:28 value 10), branches (reactionDebuffHandler.js:268 value 1000), Frost's Chill (giantAncestryTraits.js:113 parseInt → 10), speedReduceClause (parsed), GM-add (EffectAdder prefill 10) | −10 ft Speed (charSummaryCalc.js:131 `Math.max(0, result - speedReduction)`) | **KEEP — RULES-DEFINED** (+ load-bearing for the passthrough lane). The book fixes **10 ft for EVERY live valueless row** (Hobgoblin Warlord Javelin / Merrow Ocean Spear / Warrior Commander Longbow — all "Speed decreases by 10 feet"); the registry declares the same `defaults.value: 10` (targetEffectDefinitions.js:1708). The tail is the LIVE mechanism for the valueless-by-design passthrough lane — guarding it would refuse the book-correct −10 ft. Not corrupt-only. |
| 2 | `frozen_grip` `te.value \|\| 10` (:456) | **hit_target_effect passthrough** (monsters.json:38410 Ice Devil Ice Spear — valueless by design, same lane as #1). GM-add (prefill 10) | −10 ft Speed (charSummaryCalc.js:131) | **KEEP — RULES-DEFINED** (+ load-bearing). The book fixes **10 ft for the one live row** (Ice Devil Ice Spear — "its Speed decreases by 10 feet"); registry `defaults.value: 10` (:1652). The speed_reduction twin — same reasoning. |
| 3 | `damage_bonus` `te.value \|\| 0` (:498) | **attackRiderHandler `buildRiderEffect`** (the sole te-row producer — `value: pickOrNull(option.value)`). Every damage_bonus option in data authors `damageExpression`/`damageType`, NEVER a numeric value (2024/feats.json:3259/3265 Enhanced Unarmed Strike; #1236 retired the dead `riderDamageExpression` parallel channel — the expression rides the OPTION lane). Valueless **BY DESIGN** | `riderAttackBonus += 0` — **ZERO reach**. Consumers gate on `> 0` (MonsterCardBody.jsx:159 / ConditionEffectBadges.jsx:448) or `|| 0` (MonsterCardModal.jsx:2934). 0 is invisible | **KEEP — NO-OP LAUNDER, NOT a fabricator.** The producer is valueless by design; every live row launders null → 0 (a no-op). Guarding would spam a loud refusal for every LEGITIMATE valueless row — the wrong direction. 0 is honest absence (no bonus), not a fabricated game value. |
| 4 | `ac_penalty` `te.value \|\| 2` (:706 → GUARDED) | **every live producer AUTHORS the value**: saveProcessing.js:1273 + SaveAttackAoeModal.jsx:1355 `grantAcPenaltyClause` (`Number(clause?.value) \|\| 2` — the clause is parsed from the save_effect book text by `parseAcPenaltyClause`, MonsterCardHelpers.js:239); GM-add (EffectAdder prefill 2). **slowHandler does NOT write an ac_penalty te** (SP-109 — the −2 AC rides the `slow` CONDITION handler, conditionEffects.js:262, a different lane). No monster `hit_target_effect: 'ac_penalty'` row exists | −N AC (CharSummary.jsx:105-108; `2` is not a universal book default — every ac_penalty feature states its own −N) | **GUARD — CORRUPT-ONLY.** The producer authors the value, so a valueless row is reachable only by corruption. The `|| 2` tail FABRICATED a −2 AC penalty for it. Retired per B5-13: validate-first + loud `console.error` + honest refusal (zero writes) — the attackRiderHandler push-guard idiom (fixpass#1222 face (c)). |
| 5 | `pass_without_trace_bonus` `te.bonusExpression \|\| '10'` (:793) | **passWithoutTraceService.js:27** always authors `bonusExpression: '+10'` (hardcoded). **GM-add lane writes `value`** (registry fields `['source','value']`, targetEffectDefinitions.js:1322; EffectAdder.jsx:176 sends `value`) — a FIELD-NAME MISMATCH: the fold reads `bonusExpression`, so a GM-added row launders | +10 to Dexterity (Stealth) (CharAbilities.jsx:251-254 `passWithoutTraceStealthBonus` parseInts, Stealth-only) | **KEEP — RULES-DEFINED** (+ load-bearing for the GM-add lane). **Book-verified (per the dispatch NOTE): "+10 bonus to Dexterity (Stealth) checks" in BOTH rulesets** (5e spells.json:7700 / 2024 spells.json:9800); the app models exactly that. The tail launders the GM-added row's absent `bonusExpression` to the book-correct `'10'`. Guarding would refuse a legitimate GM-added row. |

**Net:** 1 GUARD (ac_penalty — the only proven corrupt-only fabricator) · 4 KEEP-with-evidence (speed_reduction / frozen_grip / damage_bonus / pass_without_trace_bonus).

### The ac_penalty guard (the one behavioral change)

`conditionEffects.js` ac_penalty fold (:730-752) — the `|| 2` tail retired for a validate-first guard:

```js
if (!Number.isFinite(te.value) || te.value <= 0) {
  console.error(`[conditionEffects] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13):`, te.value);
  return;
}
effects.acPenalty = (effects.acPenalty || 0) + te.value;
```

- **Producer census (the 100%-sure bar):** the only ac_penalty te writers are `saveProcessing.grantAcPenaltyClause` (:1275) + `SaveAttackAoeModal.grantAcPenaltyClause` (:1356) — both write `Number(clause?.value) || 2` (the clause parsed from the −N book text, so always a positive number) — plus the GM-add lane (EffectAdder prefill 2). `slowHandler` deliberately writes NO ac_penalty te (SP-109 — the −2 AC rides the `slow` CONDITION handler, a separate lane; a te would double-count). No `hit_target_effect: 'ac_penalty'` monster row exists. → a valueless ac_penalty row is corrupt-only.
- **Guard shape:** the attackRiderHandler push-guard idiom (fixpass#1222 face (c), attackRiderHandler.js:660) — `!Number.isFinite(value) || value <= 0` refuses undefined/null/NaN/non-numeric/0/negative, accepts the authored positive number. Zero fabricated writes on refusal (no acPenalty, no acPenaltySource for the row).
- **No consumer change needed:** CharSummary.jsx:105-108 reads the FOLDED `acPenalty` (now written only for valid rows; the `> 0` guard renders nothing for a refused row). The CharSummary consumer tests inject `acPenalty` directly (mock) — unaffected.
- **The Slow CONDITION's −2 AC is untouched** (conditionEffects.js:262 — hardcoded, no te, a different lane).

---

## (C) Comment-accuracy micro-fixes ×3

1. **`openHandTechniqueHandler.js:301-310`** (class-fighter-rogue) — the Ledger #25 comment named "both enforcement consumers key on this effect key (assertCanAct reaction bucket, **conditionEffects riderNoReactions**)". The `riderNoReactions` stamp was DELETED in fixpass#1236 (consumer-absent). Aligned to name **assertCanAct.js:40 as the SOLE enforcement** (`bucket === 'reaction' && te.effect === 'no_reactions'` — verified at current bytes) and to record that the riderNoReactions leg was a dead stamp. Comment-only.
2. **`MonsterCardModal.ma1569-swarm-of-stirges-proboscises.test.jsx:34-38`** header — the loose reference "Grapple/te landing on the victim (condition write + **attachedBy** + grant log)" named the `attachedBy` FOLDED field, DELETED in fixpass#1236. Aligned to "attached **te-ROW** landing" with an explicit note that the hitClause lane owns the te-ROW landing, never a folded field. Comment-only.
3. **`ConditionEffectBadges.ma1012-frozen-grip.test.jsx`** — removed the dead `riderNoReactions: true` mock field (:67 `computeConditionEffects.mockReturnValue`) — harmless (the badge guard reads `speedReduction`; riderNoReactions has zero readers since #1236) but it mirrored a deleted shape (no-legacy). Also corrected the fold-shaped-base comment (:42-46) that still described the fold as setting "speedReduction + riderNoReactions" and carried the stale `:395` line ref.

---

## Pins flipped / added (strongest form — no deletions-to-pass)

**conditionEffectsCompute.test.js:**
1. **OVERRIDE `ac_penalty: { acPenalty: 2 }` — REMOVED + tombstone.** The bare (valueless) ac_penalty te is now REFUSED by the guard, so the census can no longer expect `{ acPenalty: 2 }`.
2. **`'ac_penalty'` ADDED to `COVERED_ELSEWHERE`** — the bare census row (which would trip the guard's `console.error` without a spy) is skipped; the hex_save_disadvantage precedent (bare shape degenerate → skipped, real face pinned below). Not a weakening: the refusal is pinned STRONGER below.
3. **NEW standalone refusal pin** (the push-guard test idiom — `vi.spyOn(console, 'error')` + assert the exact loud message + assert the honest `{}` refusal): `'ac_penalty valueless row is refused loudly — no fabricated −2 AC penalty (B5-13, fixpass#1241)'`. Falsifier: reverting the `|| 2` tail fails it (acPenalty: 2 reappears + no console.error).
4. **`vi` added to the vitest import** (the spy).
5. **KEPT (green, unedited):** the valid-value face `['ac_penalty honors explicit value', { value: 3 }, { acPenalty: 3 }]` (parameterized table) — the guard accepts the authored positive number. The speed_reduction / frozen_grip / pass_without_trace_bonus bare census pins (`{ speedReduction: 10 }` / `{ speedReduction: 10 }` / `{ passWithoutTraceBonus: '10' }`) + the "honors explicit value" pins — the tails are KEPT, so the pins stay.

**No test deleted.** Net census-test count unchanged (−1 bare ac_penalty row, +1 refusal pin); ac_penalty coverage is stronger (the refusal pin asserts the loud message, which the old bare row never did).

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected — the census file (the guard + pin flips):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js

 Test Files  1 passed (1)
      Tests  218 passed (218)
   Start at  04:41:30
   Duration  680ms
```

**Affected batch (5 files — the sibling census + the three (C) comment-fix files):**
```
npx vitest run conditionEffects.test.js \
               openHandTechniqueHandler.test.js openHandTechniqueHandler.addled.test.js \
               MonsterCardModal.ma1569-swarm-of-stirges-proboscises.test.jsx \
               ConditionEffectBadges.ma1012-frozen-grip.test.jsx

 Test Files  5 passed (5)
      Tests  97 passed (97)
   Start at  04:42:51
   Duration  922ms
```

**Control batch 1 (8 files — #1234/#1236/#1239 landed pins + the condition lanes + registry golden):**
```
npx vitest run conditionEffects.clairvoyant.test.js conditionEffects.symbol-discord.test.js \
               conditionEffects.animal-spirit.test.js conditionEffects.bolster.test.js \
               conditionEffectsCombine.test.js conditionEffectsInternal.test.js \
               restoreBalance.test.js targetEffectDefinitions.test.js

 Test Files  8 passed (8)
      Tests  307 passed (307)
   Start at  04:43:15
   Duration  709ms
```

**Control batch 2 (6 files — charSummary/ac_penalty consumer lanes + the ac_penalty producer lane):**
```
npx vitest run CharSummary-BadgesAndAC.test.jsx \
               charSummaryCalc.cla118-lineage-speed.test.js charSummaryCalc.ft105-dash-speed.test.js \
               charSummaryCalc.wind-walk.test.js saveProcessing.ac-penalty.test.js \
               ConditionEffectBadges.common.test.jsx

 Test Files  6 passed (6)
      Tests  28 passed (28)
   Start at  04:43:29
   Duration  878ms
```

**Control batch 3 (5 files — the assertCanAct reaction family + the hitClause owner lane, directly related to the no_reactions/riderNoReactions enforcement story the comment fixes name):**
```
npx vitest run assertCanAct.test.js assertCanAct.second-turn.test.js assertCanAct.away.test.js \
               assertCanAct.charge.test.js handlePlainDamage.hitClause.test.js

 Test Files  5 passed (5)
      Tests  46 passed (46)
   Start at  04:45:25
   Duration  763ms
```

**ESLint (all 5 edited files, `--max-warnings 0`):**
```
npx eslint conditionEffects.js conditionEffectsCompute.test.js openHandTechniqueHandler.js \
           MonsterCardModal.ma1569-swarm-of-stirges-proboscises.test.jsx \
           ConditionEffectBadges.ma1012-frozen-grip.test.jsx --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check conditionEffects.js` OK.

---

## Follow-ons (report, don't touch)

- **(F1) The ac_penalty BADGE lane carries its own consumer-side `|| 2` tail** (ConditionEffectBadges.jsx:347 `AC −${ctx.te.value || 2}` + the tooltip). It reads the te ROW's `value` directly — independent of the fold. Post-guard, a corrupt valueless ac_penalty row is REFUSED by the fold (no acPenalty) but the badge would STILL render "AC −2" (its own laundering) — an inconsistency the fold guard now highlights. This is a consumer-side B5-13 sibling family (the badge lane is outside this fence except the ma1012 test). A future census should sweep the badge-lane `te.value || N` tails (ac_penalty :347, frozen_grip :333) against the same producer census.
- **(F2) The frozen_grip badge lane `|| 10` tail** (ConditionEffectBadges.jsx:333 `Speed -${ctx.te.value || 10}`) — same consumer-side family as F1; the frozen_grip FOLD tail is KEPT (rule-defined), but the badge's own tail is a separate laundering. Same future census as F1.
- **(F3) The damage_bonus fold's `riderAttackBonus` leg is a NO-OP for every live row** (the producer authors no value — `damageExpression` carries the damage; the leg always adds 0). #1236 kept the fold (riderAttackBonus is live via `next_attack_bonus`), so this is not a deletion candidate from the tail census — but the leg is effectively dead weight and a candidate for a future fold-simplification review (does a `damage_bonus` te row semantically belong writing an ATTACK-roll bonus at all?).
- **(F4) The pass_without_trace_bonus FIELD-NAME MISMATCH** — the registry shape is `fields: ['source','value']` + `defaults: { value: 10 }` (targetEffectDefinitions.js:1322-1323) and the GM-add lane writes `value`, but the fold reads `bonusExpression` (passWithoutTraceService authors `bonusExpression: '+10'`). A GM-added PWT row's `value` input is IGNORED by the fold (the tail launders to the book-correct `'10'`, so the net effect is correct for the book-fixed +10 — but a GM authoring a custom value would be silently dropped). The registry is outside this fence; a future pass should reconcile the field name (registry `value` ↔ fold `bonusExpression`) or document the GM-add lane as PWT-display-only.
- **(F5) The producer-side tails named during the census are OUT of this fence** (reported for their own turns): `brutalStrikeGrants.js:9-15` (`brutalStrikeFeet` fallback), `giantAncestryTraits.js:113` (`|| 10`), `saveProcessing.js:1273` / `SaveAttackAoeModal.jsx:1355` (`Number(clause?.value) || 2`), `attackRiderHandler.js:731` (`logSpeedReduction` `option.value || 10`) + `:905` (the `o.value || 10` log descriptor), `saveAttackHandler.js:46` (`|| '15'` rider-description). These are PRODUCER/LOG-side launders, distinct from the FOLD tails this census ruled on; several are honest log-copy fallbacks rather than game-value fabricators and need their own producer-census turn.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read-verified this pass — the five tails located at current bytes; the per-face producer census (the hit_target_effect passthrough `applyHitClauseTargetEffect` writes `{duration, ability?}` no value + `registerTargetEffect` does NOT merge registry defaults; brutalStrikeGrants/Hamstring-feat/Slow-mastery/branches/Frost's-Chill/speedReduceClause/GM-add value-bearing producers; the damage_bonus buildRiderEffect option-copy with valueless data options; the ac_penalty grantAcPenaltyClause pair + parseAcPenaltyClause + slowHandler SP-109 no-te + no ac_penalty monster row; the passWithoutTraceService `bonusExpression: '+10'` + the EffectAdder `value` field mismatch); the book verifies (all four speed/frozen-grip monster rows "Speed decreases by 10 feet"; PWT "+10 bonus to Dexterity (Stealth) checks" in BOTH rulesets); the assertCanAct.js:40 sole-enforcement check; the registry `defaults` (EffectAdder prefill only — not merged into te rows).
- Fence honored: edited ONLY `conditionEffects.js` (the ac_penalty guard + the four KEEP evidence comments) + `conditionEffectsCompute.test.js` (the census pin flips) + `openHandTechniqueHandler.js` (the Ledger #25 comment) + the two named test files (`MonsterCardModal.ma1569-…test.jsx` header + `ConditionEffectBadges.ma1012-frozen-grip.test.jsx` dead mock field + its comment). `git diff --stat` confirms EXACTLY these 5 files. NOTE: `conditionEffects.js` / `conditionEffectsCompute.test.js` / `openHandTechniqueHandler.js` diffs include PRE-EXISTING uncommitted landed work (#1234/#1236/#1239 in the conditions files; #1216 S134 ADDLED_META_SAVE_ABILITY in openHandTechniqueHandler.js) — NOT this pass. No consumer file edited (the ac_penalty guard needs no consumer change — CharSummary reads the folded acPenalty; the consumer tests inject it directly). In-flight lanes untouched (#1238 races.json + CharActions.jsx + savePrompt.js; #1240 spell data rows). `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): S215 was filed as a census + comment micro-fix and executed as such. The (E) census resolved 1 GUARD (ac_penalty — Class A corrupt-only, auto-dispatch per the charter) + 4 KEEP-with-evidence (rule-defined / no-op). No owner short-list item arose from the verdicts themselves; the follow-ons (F1-F5) are reported debts/siblings for their own turns (the badge-lane consumer-side tail family F1/F2 is the most actionable — a future census of the badge lane's `te.value || N` launders).