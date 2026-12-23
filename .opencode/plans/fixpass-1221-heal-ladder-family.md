# fixpass #1221 — S197: heal-ladder sibling-face completion (queue line massHeal family)

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S197 (item-22/#1219 follow-on) · **Executor:** LEAF (no subagents; git read-only; scoped tests only; campaign data untouched; in-flight lanes #1216/#1218/#1220 untouched; `public/data` read-only census)

**Proven shape cited:** `.opencode/plans/fixpass-1219-regenerate-ladder-refusal.md` — exact-key ladder lookup + validate-first refusal legs (no-ladder / level-guard / no-usable-rung), each loud `console.error` + `null` + zero writes; the caller's existing refusal absorbs the legs. Predecessor: S28/falseLife #1088-S4 (`falseLifeHandler.js:23-37`).

**Idiom mapping for (a) — recorded for honesty:** #1219's regenerate resolver logged the loud `console.error` INSIDE each leg with a silent caller absorb; `massHealHandler.js`'s own landed A5/B3-1 architecture (owner-cited template, "B3-1 template … unresolvable → null and handle()'s guard refuses the cast") is the INVERSE — silent resolver legs + ONE loud caller guard (`handle()`'s pool-null refusal). The net observable contract is identical (null + exactly one loud console.error + zero combat reads + zero writes), and the caller-absorbs idiom keeps the file's existing A5 refusal pins green and unedited. Applied per the task's own wording ("the caller's existing refusal absorbs the legs") + "minimal fix consistent with surrounding code". Same net shape, file's own landed loudness placement.

---

## (a) IDENTICAL INSTANCE — massHealHandler.js highest-key read (Class C auto-dispatch, orchestrator triage (a))

### Census (current bytes, verify-first)

- **The face:** `resolveTotalHealPool` line 61 (pre-fix): `healAtSlotLevel[slotLevel] || healAtSlotLevel[<highest authored key>]` — BYTE-IDENTICAL in shape to the face #1219 retired in `regenerateHandler.js` (exact-key OR highest-key adjacent read; a row whose ladder carries no rung for the cast slot read the ADJACENT rung as if it were the input's).
- **Consumers:** `resolveTotalHealPool` is file-local; sole consumer `handle()` (:129 pre-fix). Slot source: `resolveMassHealConfig` → `auto?.slotLevel || action.spell?.level`.
- **Game-value reach:** `totalPool` → `massHealTarget` modal payload → `confirmMassHeal` distribution pool (real heals + `hp_change` rows). A laundered adjacent pool would open the distribution modal on a value the book does not grant for the cast slot.
- **Disk rows (read-only census):** Mass Heal — 5e `spells.json` index 212 + 2024 `spells.json` index 228: `level: 9`, `heal_at_slot_level: {'9': '700'}`, NO upcast clause (5e `higher_level: null`; 2024 row carries no higher-level field). 9 is the ONLY legal slot for a level-9 spell with no upcast → a healthy cast ALWAYS exact-hits. **Corrupt-only face.**

### Fix (landed)

`src/services/automation/handlers/healing/massHealHandler.js` (+17/−5 vs HEAD — single-hunk diff check: the resolver block only, no foreign bytes in this file):
- `resolveTotalHealPool` — the highest-key adjacent read RETIRED: `const expression = healAtSlotLevel[slotLevel];` — exact slot-key only. No rung for the input → the existing `!expression` null leg → `handle()`'s loud refusal (console.error naming defect + slot, null, zero combat reads, zero writes, zero log rows) absorbs — the file's landed B3-1 shape, caller guard byte-identical.
- A5 comment block (:49-57 pre-fix) — its now-false sentence ("The map-driven faces (exact slot key, and the highest-key gap fallback reading an AUTHORED value) are unchanged") REPLACED with the Class C #1221 census + retirement record; the stale cross-file line ref `massHealUtils.js:128-131` de-lined to the named guard (that guard moved when (b1) landed). The function now sits at :70-77.

### Pin flip (strongest form) + mutant evidence

`src/services/automation/handlers/healing/massHealHandler.test.js` (+29/−2):
- **FLIPPED 1:** the it.each row `['highest key when cast level absent from map', { spell: { level: 9, heal_at_slot_level: { 5: '200' } } }, 200]` (blessed the adjacent read: pool 200 from rung '5' at slot 9) REMOVED from the happy-path table; REPLACED by the standalone refusal pin **"pool: a slot with no rung refuses the cast — null, loud console.error, zero reads/writes (no highest-key adjacent read)"** — exact-message `toBe` on the caller's full refusal string + `toHaveBeenCalledTimes(1)` + the full zero-census (getCombatContext / resolveHealingBonusesWithDetails / getAllyList / isWithinRange / applyHealingToTarget not called; addEntry / setRuntimeValue empty) per the file's fixpass#397 + A5-block idioms.
- **Controls byte-identical (green, unedited):** it.each rows 'exact slot key' + 'automation.slotLevel outranks spell level'; the A5 refusal block (missing map / 'max' / unparsable); the #1072 slotless refusal; every confirm-lane pin. Header line-ref `massHealHandler.js:58-65` → `:70-77` (comment honesty).
- **Mutant M-A (verified this pass):** restored the retired `|| <highest-key>` read → **exactly 1 redden** (the flipped pin; 31 pass / 32 total) — the pin kills the mutant. Restored byte-identical (diff-checked).

---

## (b) DIVERGENT FACES — per-face book-verify (orchestrator triage (b): book governs per face; the (a) ruling does NOT auto-extend)

### Book-verify table

| Face | Spell served (routing) | Book text (census — in-app record + `higher_level`) | Verdict | Action |
|---|---|---|---|---|
| `massHealHandler.js:61` highest-key | Mass Heal (5e [212] + 2024 [228], `mass_heal` dispatch) | No upcast clause (5e `higher_level: null`; 2024 row none); single legal slot 9; ladder `{'9': '700'}` both editions | Byte-identical to #1219's retired face → Class C auto (triage (a)) | RETIRED (see (a)) |
| `massHealUtils.js:38-41` highestBelow | 5e Mass Healing Word [213] (`mass_healing_word`) | `higher_level`: "When you cast this spell using a spell slot of 4th level or higher, the healing increases by 1d4 for each slot level above 3rd." → ladder 3-9 COMPLETE, matches the clause rung-for-rung | Continuous formula; full ladder + legality floor (a spell is never cast below its level; no slot above 9) ⇒ healthy cast ALWAYS exact-hits; adjacent read CORRUPT-ONLY — for a missing rung the book grants the slot's OWN rung (formula-derived), never the rung below | RESOLVABLE → retire (Class C code, validate-first per B5-13) |
| same | 5e Prayer of Healing [244] (`prayer_of_healing`) | `higher_level`: "…spell slot of 3rd level or higher, the healing increases by 1d8 for each slot level above 2nd." → ladder 2-9 COMPLETE | Same | Same |
| same | 2024 Mass Healing Word [229] | No higher-level field recorded (2024 format carries `higher_level` on only 2/394 rows); ladder 3-9 COMPLETE (2d4 base) | Full ladder ⇒ exact-hit; corrupt-only | Same |
| same | 2024 Prayer of Healing [273] | No higher-level field; ladder 2-9 COMPLETE (2d8 base) | Same | Same |
| same | 2024 Mass Cure Wounds [227] (`mass_cure_wounds`) | No higher-level field; ladder 5-9 COMPLETE (5d8 base) | Same | Same |
| `auraOfVitalityHandler.js:78-80` highestBelow | Aura of Vitality — **2024 [22] ONLY** (no 5e twin exists in `public/data/spells.json`; `aura_of_vitality` dispatch) | Row authors rung '3' `'2d6'` + `automation.healExpression '2d6'`; NO higher-level clause recorded. 2014 PHB scaled (+1d6/slot above 3rd) but ships no row here; the official 2024 text was NOT resolvable from public web sources at pass time (search returned homebrew/variant-rule noise only) | **Code face is book-INDEPENDENT:** on the healthy row, retiring the adjacent read is VALUE-NEUTRAL — a rung-less slot (the live lane forwards the PAID slot: `useSimpleSpellHandlers` auraOfVitality spec `spellSlotLevel: p.metaCtx?.slotLevel \|\| p.spellLevel`) resolves through the row's AUTHORED `healExpression` ('2d6') — the same value the adjacent read returned from rung '3'; a row with NEITHER exact rung NOR healExpression refuses loudly via the #1077-fu1 guard (B5-13) instead of laundering a below-rung | RESOLVABLE → retire (Class C code). The DATA-side question (should the 2024 row carry a 3-9 ladder if the physical 2024 PHB scales?) is a Class B owner-ruling follow-on — `public/data` read-only this lane |

**Structural fact behind every massHealUtils verdict:** every served row authors the COMPLETE ladder from the spell's level through 9 (census above), and RAW forbids casting a spell in a slot below its level (no slot above 9 exists) ⇒ the exact key always hits on a healthy cast ⇒ the highestBelow read was reachable only on corrupt rows (missing rung) or impossible slots — where it laundered a value the book does not grant for the input slot.

### Fixes (landed)

- **`src/services/automation/handlers/healing/massHealUtils.js`** (+17/−7): `resolveHealExpression` — the highestBelow block RETIRED; exact slot-key read only (`let expression = healAtSlotLevel[slotLevel]; if (!expression) return null;` — `let` retained: the MOD-substitution legs below reassign). Charter Class C comment records the per-spell book-verify census. No rung → null → `handle()`'s B3-1 guard refuses loud, console-only, zero writes (caller byte-identical; its "missing or gap ladder" comment was already honest and now describes truth).
- **`src/services/automation/handlers/buffs/auraOfVitalityHandler.js`** (+50/−7 vs HEAD — the diff-vs-HEAD ALSO carries the PRIOR pass's uncommitted SP-008 work (#1196 lane: the te-strip `addExpiration` leg replacing the phantom `remove_active_buff` clock), present before this pass's first read and NOT attributed here): the highestBelow block in `resolveHealExpression` RETIRED; the exact-truthy read stays byte-identical; the #1077-fu1 `healExpression` guard + loud refusal stay byte-identical and now stand as the ONLY fallback. Charter Class C comment records the census (2024-only row, value-neutrality, data-side follow-on pointer).
- Healthy faces byte-identical end-to-end (controls): every exact-key cast on both editions' rows rolls the same expression; the AoV activation + free-recast lanes unchanged.

### Pin flips (strongest form; zero deleted-to-pass)

- **`massCureWoundsHandler.test.js`** (+23/−6) — the (c) fixture, see (c).
- **`auraOfVitalityHandler.test.js`** (+50/−6): the it.each row `['spell table highestBelow when no exact match', …, { '2': '2d6+bonus', '4': '4d6' }, 3, '2d6+bonus']` REMOVED per the file's OWN landed #1077-fu1 idiom (fabrication-pinning rows removed, replaced by refusal pins below the table — the table's comment block records the removal); REPLACED by the standalone refusal pin **"Class C #1221: a ladder with no rung for the slot and no healExpression refuses (never launders a below-rung)"** — null + `rollExpression`/applyHealing/registerTargetEffect/addConcentration/addExpiration/addEntry all uncalled + `console.error` ×1 (the #1077-fu1 guard's face).
- **Controls byte-identical (green, unedited):** the 4 remaining AoV table rows (exact-match / healExpression / slotLevel-override paths); the #1077-fu1 + #1077 slotless refusal pins; every dead-target/thin-bucket/SP-008 pin. `massHealingWordHandler.test.js` header "resolveHealExpression fallbacks" → "resolveHealExpression exact-key lookup" (comment honesty — the phrase named the retired face; the file's own pins are exact-rung/defaultSlotLevel only, all green unedited).

### Mutant evidence (M-B, M-C — verified this pass)

- **M-B:** restored the massHealUtils highestBelow block → ran the WHOLE factory family (massCureWounds + massHealingWord + prayerOfHealing + sign-stamp, 4 files / 41 tests): **exactly 1 redden** (the flipped pin; 40 pass). Restored byte-identical.
- **M-C:** restored the auraOfVitality highestBelow block → **exactly 1 redden** (the #1221 pin; 32 pass / 33 total). Restored byte-identical.

---

## (c) Fixture census — massCureWoundsHandler.test.js:218 (+ the family sweep)

- **massCureWoundsHandler.test.js:218** pinned the highestBelow face THROUGH the factory: `{ level: 9, heal_at_slot_level: { '5': '3d8 + MOD' } }` at slot 9 → expected roll `'3d8 + 3'` (rung '5' laundered as slot 9's). **Migrated per the (b1) verdict — FLIPPED** (+20/−3) to **"Class C #1221: a slot with no rung refuses the cast — null, loud console.error, no roll (no highestBelow adjacent read)"**: null + exact-message `toBe` on the B3-1 guard's full string + `getCombatContext`/`rollExpression` uncalled + `console.error` ×1. Mutant M-B verified.
- **Family sweep (no migration owed — census green):** the same file's base fixture authors the full {5..9} ladder (every other pin exact-hits — controls); `massHealingWordHandler.test.js:90-98` full 3-9 fixture + :176 two-entry default test (exact-hit at defaultSlotLevel 3); `prayerOfHealingHandler.test.js:100` {'2','3'} at slot 2 (exact) + confirm-lane direct expressions; `massHealUtils.sign-stamp.test.js:77` {'5'} at slot 5 (exact); `massHealingWordHandler.confirm.test.js:82-90` full 3-9 fixture (confirm lane — resolver not involved). **No other fixture in the family rode the adjacent read.**

---

## RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | flipped faces — FIRST ATTEMPT (honest record, #1155 §2 discipline): this pass's own resolver edit changed `let expression` → `const` while the MOD-substitution legs below reassign it → 16 "Assignment to constant variable" reddens in massCureWoundsHandler.test.js. Fixed in-pass (`let` retained). | 3 | 83 | **16** |
| 2 | flipped faces — post-fix | 3 | 83 | **0** |
| 3 | controls: #1219 regenerate pins + falseLife precedent lane + factory siblings (massHealingWord ×2, prayerOfHealing, sign-stamp, massCureWounds.confirm) | 7 | 94 | **0** |
| 4 | FINAL combined family (runs 2+3 file sets) | 10 | **177** | **0** |
| M-A | MUTANT: restore massHealHandler highest-key read → exactly the flipped pin reddens | 1 | 32 | 1 (expected) |
| M-B | MUTANT: restore massHealUtils highestBelow block → exactly the flipped pin reddens across the 4-file factory family | 4 | 41 | 1 (expected) |
| M-C | MUTANT: restore auraOfVitality highestBelow block → exactly the #1221 pin reddens | 1 | 33 | 1 (expected) |
| — | all three mutants restored byte-identical (diff-checked against backups); final confirmation = run 4 | | | 0 |

- **Lint:** `npx eslint` on all 7 edited files `--max-warnings 0` — **CLEAN**.
- **`node .opencode/plans/no-timers-guard.mjs`:** OK — 53 timer sites, all benign (no timers added).
- **Fence:** edited ONLY the 7 fenced files (3 sources + 4 test files; the 7th is a comment-only honesty touch in `massHealingWordHandler.test.js`). In-flight lanes #1218 (five sibling flow files + `spellGates.js` + `useSpellMetamagicGates` — `useSimpleSpellHandlers.js` was READ-ONLY census for the AoV spellSlotLevel forward) + #1220 (`attackRiderHandler` / shield bash) + #1216 — zero contact. The working tree carries many other passes' uncommitted work (git status); `auraOfVitalityHandler.js`'s diff-vs-HEAD includes the prior pass's uncommitted SP-008/#1196 work — present before this pass, not attributed. `public/data` read-only; campaign data untouched; git read-only throughout.

---

## Follow-ons (report, don't touch)

| Discovery | Triage |
|---|---|
| **Three MORE same-family highestBelow faces live OUTSIDE this pass's fence/evidence:** `massHealSpellFactory.js:78-85` (spellCast-trigger lane — `massCureWoundsService` #1384 / `massHealingWordService` #1385; serves the 5e Mass Cure Wounds row [211 — `automation.type: null`, so it never routes through automation dispatch] + the MHW twin), `prayerOfHealingService.js:43-50` (SP-091 service lane), and `spellCastService/execution/index.js:548-554` (generic heal arm). The first two serve the SAME complete-ladder row family → the (b) book-verified verdict shape (corrupt-only adjacent read) is the likely ruling, but they were NOT in the orchestrator's evidence list. | **Class C family-census candidate — orchestrator dispatch call** |
| `execution/index.js:548-554` highestBelow is pinned as INTENTIONAL elsewhere: `spellCastService.healingEdgeCases.test.js:507` ("synthetic gap-ladder probe at slot 7 takes the HIGHEST tier at or below ('70', not '55')") + `aoeSpells.test.js:25/:385`. Different adjudication territory — do NOT conflate with the heal-ladder family sweep. | **Informational — no dispatch** |
| **2024 Aura of Vitality row ladder completeness (Class B candidate — owner book-check + ruling):** the row authors a single rung {'3': '2d6'} + flat `healExpression '2d6'` with no higher-level clause. IF the physical 2024 PHB scales Aura of Vitality (+1d6/slot above 3rd, as the 2014 PHB did), the row under-authorizes slots 4-9 (the resolver now honestly returns the row's authored '2d6' there — value-neutral, but data-incomplete vs. a scaling book). Public web sources were noise at pass time; `public/data` is read-only this lane. The CODE face is already aligned either way — this is data-only. | **Owner short-list (Class B — data ruling required)** |
| 2024 data-format observation (census): only 2/394 2024 spell rows carry a `higher_level` field (Blindness/Deafness, Magic Missile) — the field IS used by the 2024 format when recorded, so its absence on the AoV row is the data author's recorded position, not a format gap. Feeds the row above. | **Informational** |
| The 5e Mass Cure Wounds row [211] carries NO `automation` block (`automation.type: null`) — it routes via the spellCast-trigger lane (`massCureWoundsService`), not automation dispatch; its ladder (5-9) is complete and book-faithful ("+1d8 … above 5th"). No data issue; routing noted for the family-census row above. | **Informational** |

## Bottom line

- **S197 CLOSED** — the heal-ladder family's adjacent-rung faces are retired per the #1219 proven shape: `massHealHandler.js` highest-key read (Class C auto, byte-identical instance), `massHealUtils.js` + `auraOfVitalityHandler.js` highestBelow reads (shape-divergent → book-verified per face → RESOLVABLE → aligned). Every served row exact-hits on a healthy cast (complete ladders + the RAW legality floor; the AoV row's authored `healExpression` covers rung-less slots value-neutrally); corrupt rows now refuse loud + zero writes instead of laundering adjacent values (B5-13).
- **Pins: 3 flipped (all mutant-verified — each restoration reddens exactly its pin) + zero deleted-to-pass**; the 10-file family (177 tests) green as controls; lint clean; no-timers guard OK.
- **No true ambiguity met the STOP bar** — the one open question (2024 AoV ladder completeness) is a DATA-side Class B ruling, reported to the owner short-list; the code faces are aligned book-independently.
- **RAW: 4 scoped runs + 3 mutant runs — final 177/177 · lint clean · fences held · campaign data untouched · git read-only.**
