# fixpass #1219 — S132: regenerate adjacent-face refusal (the no-ladder gap)

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md:24` (S132 — regenerate adjacent-face refusal [item 22 self-adjudicated]) · **Executor:** LEAF (no subagents; git read-only; scoped tests only; campaign data untouched; in-flight lanes #1216/#1218 untouched)

---

## 1. Precedent cite — the S28/falseLife shape

- **The precedent (#1088-S4, the S28/falseLife adjudication)** is embodied in the LANDED bytes of `src/services/automation/handlers/buffs/falseLifeHandler.js:23-37` (landed in commit `3c25ab89d`): the temp-HP expression is an EXACT slot-level key lookup — `spell.heal_at_slot_level?.[slotLevel] || auto.tempHpExpression` — with **NO adjacent-rung read and NO fabricated constant**; a row with neither authored source refuses: loud `console.error` naming the defect + the corrupt row + the family-law parenthetical, `return null`, zero writes, no popup. The retired tail was `|| '2d4+4'` (a fabricated 2024-PHB value driving the roll).
- **Record search:** no `fixpass-28*.md` exists in `.opencode/plans/resolved/`; `git log --grep='falseLife'`/`--grep='S28'` yield no commit-message matches (the lineage is cited in code + records: `#1158 §3.2` — "the #1095 searingVengeance + #1088 falseLife 'tail retired → validate-first' idiom"; the #1088-S4 charter comment block in falseLifeHandler.js itself). The landed falseLife lane IS the precedent's strongest form at current bytes.
- **The item this line resolves:** `resolved/fixpass-1155-regenerate-return-33.md §5 follow-on 1` filed `resolveInitialHealExpression`'s two ADJACENT fallback faces (the no-ladder `'4d8 + 15'` constant + the max-key-gap `|| '4d8 + 15'` tail) to the OWNER SHORT-LIST as a book-silent design call ("#1072's landed record … explicitly scoped them out … NOT re-adjudicated here"). Item 22's self-adjudication (S132) answered it: **refusal on a no-ladder gap per the S28/falseLife precedent** — B5-13 reaches them.
- **In-file + family lineage reused:** this function's own #1072 level==null guard (`:41-44` pre-fix) and #1155's resolver guard; the sibling family already refuses LOUD on the identical faces — arcaneVigor #1042 (missing ladder / no rung for slot — `arcaneVigorHandler.test.js:376/:384`) and massCureWounds (no-ladder console-only refusal — `massCureWoundsHandler.test.js:241`). Regenerate was the family exception until this adjudication.

## 2. Census (current bytes — verify-first)

### The ladder face
`heal_at_slot_level` — the slot-level → heal-expression ladder, read by exact key `healAtSlotLevel[slotLevel]`. Healthy shape (read-only census at current bytes): BOTH editions author the complete ladder + level — `public/data/spells.json` index 259 and `public/data/2024/spells.json` index 289: `level: 7`, `heal_at_slot_level: {'7': '4d8 + 15'}` (the book authors the expression; no upcast scaling exists in either edition — #1155 §1[3] multi-source record stands). The modal lane forwards the RAW DISK ROW: `spellGates.gateRegenerate` → `useSimpleSpellHandlers.js:210-219 runRegenerate` (`spell: pending.spell`) → `regenerateService.js:26 confirmRegenerate` → `applyRegenerateEffect` (sole production consumer — `.apply` header + regenerateService census block). The disk-cast lane is a SEPARATE implementation (`helpers.applyRegenerateSpell` — already honest: throws on missing ladder/level, honest-null roll → `initialHeal: 0`; #1155 §1[4], no twin).

### The gap faces (the ADJACENT faces) + today's behavior
Three fabrication faces in `resolveInitialHealExpression` (pre-fix bytes :29-48), ALL silent-fabrication with the `return 33`-class write consequence (#1155): the fabricated value fed `rollInitialHeal` → a real heal via `applyHealingToTarget` + real `hp_change`/`ability_use`/`spell_effect` log rows + a popup claim:

1. **No-ladder constant** (pre-fix :31): `if (!healAtSlotLevel) return '4d8 + 15';` — a row with NO ladder silently fabricated the book-true base expression.
2. **Adjacent-rung read** (pre-fix :46): `healAtSlotLevel[slotLevel] || healAtSlotLevel[maxKey]` — the input slot has NO rung → the ADJACENT (highest authored) rung was read as if it were the input's. THE item-22 face: no rung for the input → fabricate the adjacent value.
3. **Falsy-rung tail** (pre-fix :47): `return expression || '4d8 + 15';` — even the max-key rung falsy → fabricate the constant.

**Corrupt-only:** both editions author the complete ladder + level; the modal lane forwards the raw disk row (level 7 → exact-key hit); no healthy caller reaches any gap. The #1072 guard (level==null while ladder authored) already refused its face; the three above were the scoped-out remainder this adjudication closed.

## 3. Fix (landed — the falseLife precedent shape, this file's own idiom)

**`src/services/automation/handlers/spells/regenerateHandler.js`** (+43/−14 net):
- `resolveInitialHealExpression` — the ladder is now an EXACT slot-level key lookup with THREE validate-first refusal legs, each loud `console.error` (defect + authored keys/corrupt row + family-law parenthetical) + `return null` (console-only per the B3-1 family shape):
  1. `!healAtSlotLevel` → "the spell row authors no heal_at_slot_level ladder, so no rung exists for the cast slot (a fabricated heal expression is forbidden)" — the no-ladder constant retired.
  2. `spell.level == null` → the #1072 guard BYTE-IDENTICAL (message + `== null` semantics unchanged; a legal level 0 still flows through).
  3. `!expression` on `healAtSlotLevel[slotLevel]` → "heal_at_slot_level[${slotLevel}] carries no usable rung (authored keys: …; a fabricated adjacent rung or constant is forbidden)" — the adjacent-rung read AND the falsy-rung constant tail retired. Truthiness guard = the exact inverse of the retired tail's trigger (#1158 §3.2 discipline).
- Charter Class A comment block above the function records the census + the S28/falseLife cite + the sibling-family precedent; the #1072 inline comment's now-stale scope-out sentences ("stays untouched … likewise untouched") replaced with a pointer to the S132 adjudication (comment honesty — the faces ARE touched now).
- Caller `applyRegenerateEffect`: the existing `if (initialHealExpression == null) return null;` zero-writes refusal (:138-140) absorbs all three legs unchanged; its comment updated to name the widened resolver refusal faces (#1072 slotless / #1219 no-ladder / no-rung).
- Healthy lane byte-identical end-to-end: exact-key hit on both editions' rows → the same `'4d8 + 15'` expression → the same roll/clamp/log/popup faces.

## 4. Pins — flip / add / fixture migration (zero deleted-to-pass)

**`src/services/automation/handlers/spells/regenerateHandler.apply.test.js`** (+87/−12):

- **FLIPPED 2 (fabrication-blessing → refusal, strongest form, exact-message `toBe` pins per the file's landed idiom :198/:230/:418, mutant-noted):**
  - "should use default expression 4d8+15 when no heal_at_slot_level" → "Class A #1219: a ladderless row refuses — null, loud console.error, zero writes (no fabricated constant)". Mutant (verified this pass): restore the constant → the pin reddens alone.
  - "should fall back to highest slot level when current slot not in heal_at_slot_level" → "Class A #1219: a slot with no rung refuses — null, loud console.error, zero writes (no adjacent-rung read)". Mutant (verified): restore the adjacent read → this + the falsy-rung pin redden together.
- **ADDED 1:** "Class A #1219: a falsy rung refuses — null, loud console.error, zero writes (no constant substitution)" (`{'7': ''}`) — the falsy-rung face the retired `|| '4d8 + 15'` tail fabricated through. Mutant (verified): restore the tail → reddens.
- **Fixture migration (S49-style, owed alongside the guard — #1158 §8 idiom):** the local `makeAction` authored NO `heal_at_slot_level` and rode the retired no-ladder constant for every no-override call (the first run's 18 reddens — §5 run 1 — are exactly this dependency). The base now authors the DISK-FAITHFUL shape (`heal_at_slot_level: {'7': '4d8 + 15'}` — the sp096.test.js:80 twin); the no-ladder pin authors the face EXPLICITLY via `heal_at_slot_level: undefined` (the sibling idiom — massCureWoundsHandler.test.js:243). Migration note recorded at the fixture itself; the header trim-history (:40-58) left as-is per #1155's pin-hygiene discipline (flips recorded at the pin).
- **Byte-identity controls (green, unedited):** the #1072 no-level refusal pin (:148); the exact-key rung pin ('6d8 + 20', :174); #1155 leg A (0/−5 — the same `'4d8 + 15'` expression now via the AUTHORED ladder; message byte-identical) + leg B ('banana' rung); the hp_change formula pin (:389); every HP-source/cap/badge/log/return-value/maxHp-refusal pin.

## 5. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | apply.test.js — FIRST ATTEMPT (post-source-fix, pre-fixture-migration) — the makeAction no-ladder dependency surfaced (18 reddens = every no-override call riding the retired constant; honest record, #1155 §2 discipline) | 1 | 26 | **18** |
| 2 | apply.test.js — after the S49-style fixture migration + explicit no-ladder authoring | 1 | 26 | **0** |
| 3 | controls: sp096 + active + regenerateService + helpers-regenerate (disk lane) + spellCastService.heal (heal hub) | 5 | 21 | **0** |
| 4 | FINAL combined family: apply + sp096 + active + service + helpers-regenerate + heal | 6 | **47** | **0** |
| M-A | MUTANT CHECK: restore the adjacent-rung read + `\|\| '4d8 + 15'` tail → exactly the 2 gap-face #1219 pins redden (24 pass) — pins kill the mutant | 1 | 26 | 2 (expected) |
| M-B | MUTANT CHECK: restore the no-ladder constant → exactly the ladderless #1219 pin reddens (25 pass) | 1 | 26 | 1 (expected) |
| — | fix restored from backup; final confirmation run = run 4's file set, 26/26 on apply.test.js | | | 0 |

- **Lint:** `npx eslint regenerateHandler.js regenerateHandler.apply.test.js --max-warnings 0` — **CLEAN**.
- **`node .opencode/plans/no-timers-guard.mjs`:** OK — 53 timer sites, all benign (no timers added).
- Fence: both target files verified CLEAN pre-edit (`git status --porcelain`); post-edit the spells/ folder diff shows foreign in-flight lanes (beaconOfHope/faithfulHound/imprisonment/powerWordStun — #1218-adjacent, untouched, not attributed). In-flight lanes #1216 (openHandTechnique/spellThief) + #1218 (five sibling flow files + spellGates.js + useSpellMetamagicGates) — zero contact. Git read-only throughout; campaign data untouched.

## 6. Follow-ons (report, don't touch)

| Discovery | Triage |
|---|---|
| **Sibling adjacent-rung faces LIVE elsewhere** — `massHealHandler.js:61` (exact-key `\|\|` highest-key read — byte-identical to the face retired here; its test PINS the behavior: massHealHandler.test.js:270 "highest key when cast level absent from map"), `massHealUtils.js:38-41` (highestBelow variant), `auraOfVitalityHandler.js:78-80` (highestBelow variant), `massCureWoundsHandler.test.js:218` (pins "falls back to highest available slot below requested level"). SHAPE DIVERGENCE: regenerate's retired face was a HIGHEST-KEY read; the other lanes are highestBelow (highest ≤ slot) — plus each carries its own A5-era "reads an AUTHORED rung" scoping prose (massHealHandler.js:56). Per the charter, divergent instances return to the owner: whether item-22's ruling extends family-wide is an orchestrator/owner call, NOT derivable here. | **Class C family-census candidate (queued — owner gate: shape divergence)** |
| Disk-cast lane (`helpers.applyRegenerateSpell`) — already honest (loud throws on missing ladder/level; honest-null roll → `initialHeal: 0`; #1155 §1[4]); helpers-regenerate control green this pass. No twin. | **Informational — no dispatch** |
| No data follow-on: both editions' Regenerate rows book-true + complete at current bytes (spells.json:259 / 2024:289 census — read-only). | **None** |
| First-attempt failure (run 1) recorded per discipline: the fixture migration was the owed companion of the guard (S49/#1158 §8) — no pin was deleted-to-pass; the 2 flips are strictly stronger (zero-write census + refusal message vs. the old happy-path call assertions). | **None (recorded)** |

## 7. Bottom line

- **S132 CLOSED** — the regenerate lane's no-ladder gap now REFUSES per the S28/falseLife #1088-S4 precedent: exact-key ladder lookup; no rung for the input → validate-first + loud `console.error` + honest refusal (null) + ZERO writes (no heal, no regenerateActive, no effect stamp, no log row); the three fabrication faces (no-ladder constant · highest-key adjacent-rung read · falsy-rung constant tail) retired; the #1072 level guard byte-identical; every healthy cast path byte-identical (both editions' rows exact-key hit the same `'4d8 + 15'`).
- **Pins: 2 flipped + 1 added (all mutant-verified this pass) + 1 fixture migration (disk-faithful base; explicit no-ladder authoring at the pin)** — zero deleted-to-pass; the full family (6 files / 47 tests) green as controls.
- **RAW: 4 scoped runs + 2 mutant runs — final 47/47 · lint clean · no-timers guard OK · fences held · campaign data untouched · git read-only.**