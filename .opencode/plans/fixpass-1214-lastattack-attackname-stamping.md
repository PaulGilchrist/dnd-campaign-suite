# fixpass #1214 — S188 save/AOE lastAttack attackName stamping (producer-lane true-fix)

**Queue line:** S188 — save/AOE lastAttack attackName stamping [#1211 follow-on 1]
(producer-lane true-fix): save/AOE lastAttack rows stamp no attackName → the
Counterspell press lookup fails → post-#1211 those presses refuse loudly
[the charter-honest floor] instead of resolving the true level. The true fix:
the producer lane stamps attackName/level so the lookup resolves.

**VERDICT: FIXED.** Verify-first at current bytes: both #1211-named producers
(`buildSaveLastAttackEntry` handleNpcSaveDamage.js:658, `buildAoeLastAttackData`
handleAoeDamage.js:100) stamp NEITHER `attackName` NOR any level face — the
Counterspell trigger gate passes (saveType+saveDc leg) but the resolver finds
no level → `level_corrupt` refusal on a level the producer KNEW. The census
found every OTHER save/AOE-side producer already stamps `attackName` (table §1)
— the gap was exactly the two named faces. Both now stamp `attackName` (the
spell name) + `overchannelSpellLevel` (the SLOT level — the RAW-correct Counterspell
level, not the base-level lookup). #1209/#1211/#1207's pins pass byte-identical
as controls. Nothing deleted; one exact-shape pin flipped to the new row shape
(the shape IS the fix). Mutant-discriminating: reverting either stamp hunk
reddens its pins (proved — §4).

---

## 1. Census — every lastAttack producer at current bytes + the lookup key

**The lookup the Counterspell press consumes** (CONTROL — not edited): the
modal's `resolveGatedSpellLevel` (MonsterCardModal.jsx:1982-1989, #1211's landed
boundary) resolves the triggering cast's level by priority:
`spellLevel` stamp → `overchannelSpellLevel` stamp → `isCantrip === true` →
`findMonsterSpell(lastAttack.attackName)?.level` (5e-then-2024 spells.json
exact-match). The helper-default resolver (MonsterCardHelpers.js:3101
`Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0)`) is TEST-ONLY —
production always injects the modal resolver (MonsterCardModal.jsx:3247
`deps: { resolveSpellLevel: resolveGatedSpellLevel, ... }`). The trigger gate
`isSpellOriginLastAttack` (MonsterCardHelpers.js:1669) passes save/AOE rows via
the `saveType != null && saveDc != null` leg; `counterspellTriggerSatisfied`
(:1682) additionally requires `attackerIsPC`. So the gate PASSES on both gap
rows and the resolver then finds no level face → #1209's guard refuses
`level_corrupt` — the #1211-honest floor this pass lifts.

**Producer census (content-grep `setRuntimeValue('campaign', 'lastAttack')` +
`storeSpellLastAttack` at current bytes):**

| # | Producer | File | `attackName` | `overchannelSpellLevel` | Counterspell verdict pre-fix |
|---|---|---|---|---|---|
| 1 | Weapon-attack lane `storeCampaignLastAttack` | attackPostProcessing.js:137 | ✓ `name` | ✓ context (`LAST_ATTACK_CONTEXT_DEFAULTS`, `\|\| null`) | resolves (priority 2/3) |
| 2 | **NPC save damage `buildSaveLastAttackEntry`** | handleNpcSaveDamage.js:658 | **✗ GAP** | **✗ GAP** | trigger passes → resolver finds nothing → `level_corrupt` — **FIXED** |
| 3 | **AOE overlay hook `buildAoeLastAttackData`** | handleAoeDamage.js:100 | **✗ GAP** | **✗ GAP** | trigger passes → resolver finds nothing → `level_corrupt` — **FIXED** |
| 4 | Spell handlers + AOE picker `storeSpellLastAttack` | damageRollback.js:174 | ✓ `spellName \|\| null` | ✗ | resolves via attackName lookup (base level — established shape; its config carries no slot level) |
| 5 | Monster-card save lane `stampPlayerSaveLastAttack` / `stampNpcSaveLastAttack` | saveProcessing.js:68 / :224 | ✓ | ✗ | attacker = monster → `attackerIsPC` false → trigger refuses (no counter owed) |
| 6 | Player-target save event `buildSaveAttackDamageFields` | useLoggedDiceRollEventHandlers.js:270 | ✓ `pending.name \|\| pending.sourceName` | ✗ | resolves via lookup |
| 7 | Plain-damage merge `storeDamageLastAttack` | handlePlainDamage.js:702 | ✓ (merge leg) | ✗ | merge — preserves existing keys |
| 8 | Auto-miss `buildAutoMissLastAttack` | handleAutoMiss.js:74 | ✗ | ✗ | trigger REFUSES (rollType 'auto-miss', stamps no saveType/saveDc/damageSchool/spell-* rollType) — follow-on 1 |
| 9 | Heal-modal feat lane `buildHealLastAttackPayload` / `buildSaveAttackPayload` | SaveAttackHealModal.jsx:77 / :137 | ✗ | ✗ | trigger passes (saveType+saveDc) but the row is a FEAT (Land's Aid) — lookup cannot resolve a feat name → honest refusal stands — follow-on 2 |
| 10 | applyDamage merges `buildLastAttackUpdate` | applyDamage.js:813 / :1435 | preserved | preserved | merge legs |

**Why `overchannelSpellLevel` and NOT attackName-only:** SRD 5.1 Counterspell
resolves "the spell's level" — for an upcast that is the SLOT used (a Fireball
cast at 5th level is a 5th-level spell → a 3rd-level Counterspell needs a check
at DC 15, NOT an auto-counter). An attackName-only stamp resolves via the
spells.json lookup → the spell's BASE level → an upcast would under-level
(auto-counter a 5th-level Fireball). The slot level is the cast context's
`overchannelSpellLevel` (`metaCtx?.slotLevel || spell.level` —
savePath.js:256 `buildSingleTargetSaveContext`; the AOE hook lane's context IS
that same builder's output — the overlay-armed dispatch is pinned at
savePath-single-target.test.js:188 "aoe-overlay-lane-disposition"). The weapon
lane (#1) already stamps this exact face for spell attacks; the two fixed
producers now mirror it. `attackName` rides alongside (message honesty — the
resolver's outcome row reads `lastAttack.attackName || 'the triggering spell'`,
MonsterCardHelpers.js:3138 — + the lookup fallback face when the level stamp is
absent + row-shape uniformity with producers #4/#5/#6).

**Consumer-safety census for the new keys (all traced, none changes behavior):**
gates key on identity fields (hit/rollType/targetAc/damageApplied/spell-origin),
never on attackName/overchannelSpellLevel for pass/fail — attackName appears in
post-gate display/nonces only (parry/shield/protection/jinx/redirect nonce
`attackerName:attackName` — unreachable by save rows: spell-origin rejection at
parryIdentityRefusal :1990, no `hit`/`targetAc` on save rows). Strict-equality
readers (`quiveringPalmHandler` 'Unarmed Strike', `inspiringSmiteHandler`
'divine smite') — save rows never carry those names. `damageRollback.js:281`
`attackName || damageName` — same value either way (both are the spell name).
`bonusActionAttackHandler:59` reads damageName FIRST. `psionicStrikeHandler:89`
reads `isCantrip` — deliberately NOT stamped here (follow-on 5). PC-side
`counterSpellHandler` self-cast gate (:104 `attackerName === playerName` →
refuse) fires BEFORE its :147 attackName read — PC-origin rows never reach it.
`monsterSpellReflection.spellOriginLastAttack` reads the trigger predicate only.
The helper-default resolver (:3101) would now also resolve these rows — but it
is test-only (production injects the modal resolver). No timer, no data file,
no campaign data touched.

## 2. Book cite

**SRD 5.1 Counterspell** (web-verified 2026-12-23; SRD_CC_v5.1.pdf p.131 per
the rpgstack source note; dnd5e.info/5esrd.com text identical): "You attempt to
interrupt a creature in the process of casting a spell. If the creature is
casting a spell of 3rd level or lower, its spell fails and has no effect. If it
is casting a spell of 4th level or higher, make an ability check using your
spellcasting ability. The DC equals 10 + the spell's level. On a success, the
creature's spell fails and has no effect."

**The upcast leg (the level the reaction must resolve):** "The spell's level is
the slot it's cast with. A *fireball* cast with a 5th-level slot is a 5th-level
spell for this purpose, so a 3rd-level counterspell needs a check against
DC 15" (rollfortwo.com Counterspell guide, worked-example table; dndtoolkit.com
matches). The app-side boundary is already adjudicated and byte-kept:
MonsterCardHelpers.js:1724-1753 (CLA-322 + #1207's ≤3 auto / ≥4 check, DC
10+level) + the #1209 guard + the #1211 boundary. This pass changes NONE of
them — it makes the knowable level knowable so the reaction resolves the TRUE
level instead of refusing on a producer omission.

## 3. Fix (two producer hunks + one complexity split)

**`handleNpcSaveDamage.js` (save lane):** new sibling builder
`buildCounterspellStampFields({ name, overchannelSpellLevel })` →
`{ attackName: name || null, overchannelSpellLevel: overchannelSpellLevel ?? null }`,
spread into `buildSaveLastAttackEntry` after `targetName`;
`storeSaveLastAttack` destructures `overchannelSpellLevel` from the cast context
and threads it (the CLA-037 `spellSchool` threading precedent). The sibling
builder is the MA-0501 family-split idiom (playbook §5) — `buildSaveLastAttackEntry`
sat AT the complexity ceiling (15) and the two stamp branches pushed it to 17;
the split restores it (lint-enforced, zero warnings).

**`handleAoeDamage.js` (AOE lane):** `buildAoeLastAttackData` stamps the same
two faces — `attackName: name || null` +
`overchannelSpellLevel: context?.overchannelSpellLevel ?? null` (the context is
already a parameter).

**Stamp shape law (both lanes):** `??` not `||` on the level — an authored 0
(cantrip cast level) MUST ride (the #495/#613 honest-null law the AOE row's
`saveDc ?? null` stamp already follows); the resolver reads the face with
`!= null`, so 0 (cantrip → auto-counter, the #1211-adjudicated authored face)
stays distinguishable from the honest null absence (→ falls to the attackName
lookup → base level or `undefined` → the #1209 guard refuses — NEVER a
fabricated 0). `attackName: name || null` mirrors the lane's own name idiom
(`damageName: name || null`) and producer #4's `attackName: spellName || null`.
**The #1211 guard stays armed** — a genuinely missing level still refuses
loudly; the stamping makes the knowable knowable, it removes no guard.

**Deliberate omission — `isCantrip` NOT stamped** (documented decision): the
resolver's priority 2 (`overchannelSpellLevel != null`) fires before `isCantrip`
on every healthy row (the cast context always carries the slot level; cantrip 0
rides it → auto-counter). Stamping `isCantrip` would shift
`psionicStrikeHandler` gate-3's refusal reason for cantrip save rows
(`not_a_weapon_attack` instead of `attack_missed` — both refuse, zero spend) —
a behavior change in an out-of-fence lane, not needed for the fix. Minimal
discipline: skip it.

## 4. Pins — flipped / added (nothing deleted)

**Flipped (1):** `useLoggedDiceRollDamage.aoe-overlay.test.js` exact-shape pin
"stamps the full production lastAttack shape for the coverspell rollback lane" —
the row shape IS the fix; the pin now carries `attackName: 'Fireball'` +
`overchannelSpellLevel: null` (its `saveCtx` fixture authors no level → honest
null). Not a deletion — the pin stands, inverted to the new shape.

**Added (5):**
- `handleNpcSaveDamage.test.js` — new describe "save lastAttack Counterspell
  stamp (#1214 / S188)": (1) leveled save cast stamps spell name + slot level
  (`attackName 'Fireball'` + `overchannelSpellLevel 3`); (2) cantrip save cast
  level 0 rides, never collapses (`?? not ||` falsifier); (3) context without a
  level stamp carries the honest null + the attackName (the resolver falls to
  the lookup — the #1211/#1209 guard face stays armed).
- `useLoggedDiceRollDamage.aoe-overlay.test.js` — (4) leveled AOE cast stamps
  spell name + slot level (3); (5) cantrip AOE level 0 rides, never collapses.

**Mutant discrimination (proved, both restored byte-identical — git-diff
verified):** revert the save-lane stamp (`buildCounterspellStampFields` → `{}`)
→ exactly the 3 new save pins RED, 19 existing pass. Revert the AOE-lane stamp
→ the flipped exact-shape pin + the 2 new AOE pins RED, 13 existing pass.

**Controls — byte-identical, run, all pass:** #1211's 30 s186 pins + #1209's
guard pins + #1207's boundary pins (`MonsterCardHelpers.gated-reaction.test.js`
— 64) + #1203's s121 pins (15); the Counterspell lane suites ma0300/ma0305/
ma0314/ma1120 + usage (19); `damageRollback.test.js` + `savePath-single-target.test.js`
(62 — the attackName reader + the context producer the stamp reads); the
wrapper-lane lastAttack seams (`useLoggedDiceRollDamage.last-attack.test.js` —
auto-miss + plain-damage exact shapes, untouched lanes),
`useLoggedDiceRollEventHandlers.test.js` + `handlePlainDamage.test.js` (54
combined).

**Composition note (strongest form, fence-honest):** the falsifier's antecedent
(the producer row carries the resolver's faces) is pinned + mutant-proved in
the producer test files; the consequent (the resolver resolves those exact
faces — `overchannelSpellLevel` passes through at #1211's :204/:215, the
attackName lookup resolves at :220-221, end-to-end auto/check at :295-327) is
#1211's controls, run byte-identical; the ≤3 auto / ≥4 check boundary is
#1207's controls; the genuinely-corrupt-face refusal is #1209/#1211's controls.
A literal row→resolver end-to-end pin would require importing the modal's
module graph into a producer test (the fence forbids editing the modal/helpers;
the s186 harness is the control's landed vehicle) — the union of the two pinned
halves shares the stamped row shape as its contract and is the verified
composition.

## 5. RAW vitest numbers

```
npx vitest run <15-file scoped scope: the 2 affected producer test files +
  s186 + gated-reaction + s121 + ma0300 + ma0305 + ma0314 + ma1120 + usage +
  damageRollback + savePath-single-target + last-attack + eventHandlers +
  handlePlainDamage>
 Test Files  15 passed (15)
      Tests  282 passed (282)
   Duration  1.66s

Per-batch (same runs, pre-consolidation):
  handleNpcSaveDamage.test.js + useLoggedDiceRollDamage.aoe-overlay.test.js
   → 38 passed (22 save [19 existing + 3 new] + 16 AOE [14 existing + 2 new,
     one flipped])
  s186 + gated-reaction + s121                        → 109 passed (controls)
  ma0300/0305/0314/1120 + usage + damageRollback +
  savePath-single-target                              →  81 passed
  last-attack + eventHandlers + handlePlainDamage     →  54 passed

Mutant runs (reverted hunks — temporary, restored byte-identical):
  save-lane stamp reverted  → 3 failed | 19 passed (the 3 new pins RED)
  AOE-lane stamp reverted   → 3 failed | 13 passed (flipped + 2 new RED)

npx eslint src/hooks/combat/handlers/handleNpcSaveDamage.js \
           src/hooks/combat/handlers/handleNpcSaveDamage.test.js \
           src/hooks/combat/handlers/handleAoeDamage.js \
           src/hooks/combat/useLoggedDiceRollDamage.aoe-overlay.test.js \
           --max-warnings 0
  → LINT_CLEAN (0 errors, 0 warnings)
```

Scoped only, per discipline — no full suite. No timers added (no-timers guard
untouched). No data file edited. No campaign data touched (code-only lane;
test-campaign not needed).

## 6. Follow-ons (report — not touched)

1. **[INFORMATIONAL — trigger-gate adjudication, out of fence]** The auto-miss
   lane's comment (handleAutoMiss.js:147 "Write lastAttack for auto-miss —
   counterspell needs this") is aspirational: auto-miss rows stamp NO
   saveType/saveDc/damageSchool/spell-* rollType, so `isSpellOriginLastAttack`
   (MonsterCardHelpers.js:1669 — control) REFUSES them and Counterspell never
   triggers on a missed spell attack. Whether a missed spell-attack cast should
   satisfy the Counterspell trigger is a trigger-gate design call in the
   control file — not this producer lane.
2. **[INFORMATIONAL — trigger-gate adjudication, out of fence]** The heal-modal
   feat lane (SaveAttackHealModal.jsx — Land's Aid et al.) stamps rows the
   trigger gate admits (saveType+saveDc) but which are FEATS, not spells: the
   attackName lookup cannot resolve a feat name in spells.json, so the honest
   `level_corrupt` refusal stands (correct — Counterspell counters spells).
   Excluding non-spell save rows from the trigger gate is a control-file call.
3. **[INFORMATIONAL — comment drift, control file]** s186 pin :180's label
   "missing attackName (save/AOE lanes stamp none)" — post-fix the save/AOE
   lanes DO stamp; the pin's semantics (missing face → undefined → refusal)
   remain valid as a resolver-boundary control, but the parenthetical is now
   stale. MonsterCardModal.s186-level-tails.test.jsx is #1211's control surface
   — not touched.
4. **[INFORMATIONAL — handler-lane upcast face]** Producer #4
   (`storeSpellLastAttack`) resolves via the attackName lookup → the spell's
   BASE level; its ~15 callers' config carries no slot level, so an upcast cast
   through a handler lane would under-level for Counterspell. Pre-existing
   established shape (#1211 left the lookup resolving); fixing it would need
   caller-side slot-level threading across ~15 handlers — a separate census,
   not proposed here (out of the queue line's named scope).
5. **[DOCUMENTED DECISION — this pass]** `isCantrip` deliberately NOT stamped on
   the save/AOE rows (§3): the resolver's priority-2 `overchannelSpellLevel`
   face covers the cantrip (0 rides) before `isCantrip` is consulted, and
   stamping it would shift `psionicStrikeHandler`'s gate-3 refusal reason for
   cantrip save rows (out-of-fence behavior change, not needed for the fix).
6. **[CLOSED by this record]** #1211 §5 item 1 — the save/AOE producer-lane
   true-fix — FIXED here (S188). The #1211 floor (honest refusal on a genuinely
   missing level) is unchanged and stays armed.

## Files touched (fence audit)

- `src/hooks/combat/handlers/handleNpcSaveDamage.js` — `buildCounterspellStampFields`
  (new sibling) + the spread in `buildSaveLastAttackEntry` + the
  `overchannelSpellLevel` thread in `storeSaveLastAttack`. The file's other
  content untouched.
- `src/hooks/combat/handlers/handleAoeDamage.js` — the two stamp keys in
  `buildAoeLastAttackData` only.
- `src/hooks/combat/handlers/handleNpcSaveDamage.test.js` — 3 new pins (new
  describe block). No existing pin modified or deleted.
- `src/hooks/combat/useLoggedDiceRollDamage.aoe-overlay.test.js` — 1 exact-shape
  pin flipped to the new row shape + 2 new pins. Nothing deleted.
- `MonsterCardModal.jsx` / `MonsterCardHelpers.js` NEVER edited (the #1211/#1209
  landed faces are controls). In-flight lanes untouched (#1212 shield bash,
  #1213 divine intervention). Git read-only throughout (no commit/checkout/
  stash).