# fixpass #1173 — S60: triggerSpellsGz.js synth tails (investigate-first)

**Date:** 2026-12-22 · **Queue item:** S60 (surfaced by #1129 §8.3) · **Governing precedent:** #1115's X3 family adjudication (METHOD applied at current bytes; no re-litigation)
**Verdict:** ALL FIVE FACES = **LOAD-BEARING-FOR-DISPATCH** (bare dispatch-key plumbing; fabricates NO values). **ZERO code changes** — `triggerSpellsGz.js` stays BYTE-IDENTICAL. No guards applied, no pins flipped (no guarded faces exist).
**Covered re-flags:** triggerSpells.js :530/:562/:594 [#1129 §8.3] logged as COVERED by #1115's standing adjudications — not re-adjudicated (§3 below).

---

## 1. Lane-identity census — what LANE GZ IS

**triggerSpellsGz.js** (`src/services/rules/spells/spellCastService/execution/`) is the **LANE GZ sibling module** (header :1-24, GX4=C owner ruling 2026-11-30): cast legs for hour-scale/zone spells whose **disk rows carry NO `automation` block**, so the dispatch token is **SYNTHESIZED in code** ("exactly like the longstrider/heroism twins in ./triggerSpells.js consume the row's existing fields"). Authoring disk bytes would be a NEW owner sanction — `public/**` off-limits (the file's standing law, restated at :112-114 for Symbol).

**Why a sibling instead of legs inside triggerSpells.js** (header :9-14): the hub tests mock `./triggerSpells.js` with exhaustive export factories — adding names to that module's surface breaks every mocked cast. Verified at current bytes: **19 test files** in `execution/` carry `vi.mock('./triggerSpells.js', …)` (grep census 2026-12-22; the header's "22" is prose drift — §5 observation O-3). A dedicated UN-MOCKED sibling keeps those pins byte-identical while the legs sit on the same chains, at the same seams, with the same handled-result contract.

**Relationship to triggerSpells.js:** triggerSpells.js is the **dispatch-hub leg library** (~30 named leg functions consumed by the `execution/index.js` chain — heroism/longstrider/spareTheDying/enhanceAbility/protection lanes + `handleGenericAutomation`). triggerSpellsGz.js is the **same-shape sibling for the automation-free rows** (the #1115 X3 family's cousins). NOT a gate/zone lane — the "Gz" name is the lane label from the GX4=C ruling; the fence roster (`CAST_BURST_FENCE_SPELLS` / edition-qualified Map, #1009/#1011/#1014/#1145 landed work) is a family extension inside this file, NOT the lane's identity.

**Callers (census):** single consumer — `execution/index.js:38` imports the six exports; chain placement verified:
- `handleTrueSeeing` → index.js:419 (the no-damage trigger chain; 4-arg, no roster).
- `handleArmorOfAgathys` / `handleGuardianOfFaith` / `handleFaithfulHound` / `handleSymbol` → index.js:1203-1211 (early chain, BEFORE the generic save/no-save paths — they consume casts whose disk damage/dc/attack_type bytes are zone/turn/glyph triggers, never cast bursts).
- `handleCastBurstFence` → index.js:1228 (fence, #1145's landed edits — controls, untouched).
- `handleGenericAutomation` (triggerSpells.js:507-523) runs EARLIER at index.js:1190 and is gated on `spell.automation?.type` existing ON DISK (:509) — the GZ rows never reach it (no disk automation), so the synth tails are the rows' ONLY dispatch route. (S105 grease context confirmed: :509's `.type` gate + executeHandler's array branch at automation/index.js:707-725 are both irrelevant to the GZ synths — bare objects, no disk automation.)

**Dispatch mechanism (verified at current bytes):** each leg builds `action = { name, spell, automation: spell.automation || { type: '<token>' } }` → `executeHandler(action, …)` (automation/index.js:693) → `resolveHandler(auto)` (:673) → `HANDLER_MAP[auto.type]` (:621-624 for true_seeing/armor_of_agathys/guardian_of_faith/faithful_hound; symbol registered at :201 import + map). The `type` key IS the routing key; `executeHandler`'s `!action?.automation` guard (:694) returns null without it.

**Do the feeding rows author automation? DISK CENSUS — NO, ALL NINE ROWS (verified at current bytes 2026-12-22):**

| Spell | Row | Disk location | `automation` field? |
|---|---|---|---|
| True Seeing | 5e | spells.json:10469-10496 | **NONE** |
| True Seeing | 2024 | 2024/spells.json:14002-14033 | **NONE** |
| Armor of Agathys | 2024 ONLY (5e has no row — handler header census) | 2024/spells.json:587-627 | **NONE** |
| Guardian of Faith | 5e | spells.json:5178-5213 | **NONE** |
| Guardian of Faith | 2024 | 2024/spells.json:6572-6611 | **NONE** |
| Faithful Hound | 5e ONLY (2024 has no row — handler header census) | spells.json:3790-3820 | **NONE** |
| Symbol | 5e | spells.json:10020-10049 | **NONE** |
| Symbol | 2024 | 2024/spells.json:13259-13308 | **NONE** |

⇒ Every synth tail fires on EVERY healthy cast; the synthesized `type` key is the sole enabler of each lane. The `spell.automation ||` prefix is disk-precedence plumbing (pinned: triggerSpellsGz.test.js:74-83 "a disk automation byte wins over the synthesized token") — forward-shaped, currently never taken.

**Consumer-side census — what the five handlers read (all read at current bytes):**
- `trueSeeingHandler.handle` (:147-193): reads `action.spell.duration` + `action.spell.range` (both validate-first guarded, #1078/#1110). **Zero `action.automation` reads.**
- `armorOfAgathysHandler.handle` (:82-197): reads `action.spell.damage.damage_at_slot_level` / `.level` / `.duration` (validate-first, #1078). **Zero reads.**
- `guardianOfFaithHandler.handle` (:199-367): reads `action.spell.level` / damage ladder / `.duration` / `damage.damage_type` / `dc.dc_type` / `dc.dc_success` (validate-first, #1062/#1074/#1076-fu1). **Zero reads.**
- `faithfulHoundHandler.handle` (:147-280): reads `action.spell.damage` ladder / `.damage_type` / `.duration`. **Zero reads.**
- `symbolHandler.handle` (:186-216): reads `action.spell.level` (validate-first, #1072) + `action.spell.damage` ladder via `resolveDeathDamageExpression`. **Zero reads.**
- Grep proof: `action\.automation|auto\.(type|effect|range|duration|damage)` across all five handler files → **NO MATCHES**. The only consumers of the automation object anywhere in the lane are `executeHandler` itself: routing (`resolveHandler` → `HANDLER_MAP[auto.type]`) and the error echo (`${auto.type}/${auto.effect}`, index.js:737 — a popup-echo read, unrendered values; the #1092 INERT precedent class).

---

## 2. Per-face adjudications (all five; #1115 X3 METHOD, re-derived at current bytes)

The #1115 X3 shapes (plan file line 9, verified against current triggerSpells.js bytes):
- **:578-class VALUE-FABRICATING** → the synth carried a VALUE field (`range: 'Touch'`) a consumer could read → field DELETED, guarded absence kept (`{ type }` only) [landed at current :594 with the full evidence comment :578-593].
- **:546/:562-class LOAD-BEARING-FOR-DISPATCH** → the synth's `type` key is the SOLE router for the row → "no change", reported.
- **:595/:608/:621-class INERT** → tail fabricates nothing AND routes nothing observable (protection lanes: result discarded, `?? {}` routes nowhere — `HANDLER_MAP[undefined]` → null).

### Face-by-face (triggerSpellsGz.js current bytes)

| # | Line | Synth | Verdict | Evidence |
|---|---|---|---|---|
| 1 | :36 | `spell.automation \|\| { type: 'true_seeing' }` | **LOAD-BEARING-FOR-DISPATCH** | Row(s) author no automation (§1 census) → tail fires every cast; `type` is the sole router to `trueSeeingHandler` (HANDLER_MAP :621); handler reads ONLY `action.spell` (duration/range, validate-first). Bare `{type}` — zero value fields. Removing the tail → `executeHandler` null (:694) → picker-popup lane dies. |
| 2 | :56 | `… \|\| { type: 'armor_of_agathys' }` | **LOAD-BEARING-FOR-DISPATCH** | 2024-only row, no automation → sole router to `armorOfAgathysHandler` (:622); handler reads ONLY `action.spell` (ladder/level/duration). Temp-HP grant + Cold rider die without it. |
| 3 | :76 | `… \|\| { type: 'guardian_of_faith' }` | **LOAD-BEARING-FOR-DISPATCH** | Both rows no automation → sole router (:623); handler reads ONLY `action.spell` (six validate-first faces). Force-record + turn-start lane dies without it. |
| 4 | :95 | `… \|\| { type: 'faithful_hound' }` | **LOAD-BEARING-FOR-DISPATCH** | 5e-only row, no automation → sole router (:624); handler reads ONLY `action.spell`. Force-record + bite-row lane dies without it. |
| 5 | :120 | `… \|\| { type: 'symbol' }` | **LOAD-BEARING-FOR-DISPATCH** | Both rows no automation (the file's own :112-114 census comment, re-verified §1) → sole router (symbolHandler, index.js:201/:625-adjacent); handler reads ONLY `action.spell.level` (+ ladder). Glyph-chooser modal dies without it. |

**Common shape (the family finding):** all five synths are **bare `{ type: '<token>' }` — zero value fields whatsoever** (contrast :578's `range: 'Touch'`). No consumer reads any automation field beyond the routing key. The synths fabricate NOTHING a consumer can launder — they are the lanes' dispatch contracts. This is the #1115 ":546/:562 no change" class, NOT the ":578 delete" class and NOT the ":595/:608 inert" class (these DO route to real registered handlers — removing them changes behavior).

**No hard gate fired:** no pinned-contract conflict (the co-located pins already BLESS the synth contract with evidence — triggerSpellsGz.test.js:62-71 pins the exact `{ type: token }` call shape; :74-83 pins disk-precedence; :85-91 pins null-result silence; :93-102 pins the name-gate negatives — all left untouched), no load-bearing-face STOP (load-bearing here = "report the shape", per the brief), no semantics ambiguity.

**Guards applied: NONE. Pins flipped: NONE. `triggerSpellsGz.js`: BYTE-IDENTICAL** (the #1145 landed fence-roster edits in the file are controls — untouched; `git status` confirms zero edits from this fixpass).

---

## 3. Covered re-flags log [#1129 §8.3 — logged, NOT re-adjudicated]

Per the S60 queue line: the triggerSpells.js :530/:562/:594 re-flags are **COVERED by #1115's standing X3 family adjudications** [inert / load-bearing-for-dispatch / range-retired]. No re-litigating landed family rulings. Current-bytes verification of the three faces (read-only):

- **triggerSpells.js:530** — `handleHeroism`: `automation: spell.automation || { type: 'heroism' }` — bare-type synth, the same family #1115 adjudicated (the X3 census list included :530). Covered.
- **triggerSpells.js:562** — `handleSpareTheDying`: `spell.automation || { type: 'spare_the_dying' }` — #1115 explicitly ruled ":546/:562 load-bearing-for-dispatch [no change]". Covered.
- **triggerSpells.js:594** — `handleEnhanceAbility`: `spell.automation || { type: 'enhance_ability' }` — this IS #1115's landed guard (the :578-593 evidence comment records the range-retirement; the fabricated `range: 'Touch'` is gone, guarded absence kept). Covered.

**Action taken: none** (log-only). No follow-on from these three — the standing adjudications close them.

---

## 4. Verification — RAW numbers (scoped runs only; zero code changes ⇒ byte-identity controls)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `triggerSpellsGz.test.js` + `execution.laneGz.test.js` + `earlyReturns-generic.test.js` (canary) | **3 passed** | **89 passed** | **0** |
| 2 | five rows' dispatch lanes: `earlyReturns-noDamage.test.js` + `earlyReturns-noDamage-healing.test.js` (GZ deliberately NOT mocked) + `attackLane-cast-row-count.test.js` (mocks GZ :221) + all five handler tests (`trueSeeingHandler` / `armorOfAgathysHandler` / `guardianOfFaithHandler` / `faithfulHoundHandler` / `symbolHandler`) | **8 passed** | **161 passed** | **0** |
| 3 | triggerSpells.js hub family as adjacent controls: `triggerSpells.test.js` + `triggerSpells.transport.test.js` + `triggerSpells.tasha.test.js` + `triggerSpells.removeCurse.test.js` + `triggerSpells.metaCtx.test.js` | **5 passed** | **33 passed** | **0** |

`npm run lint` (full, `--max-warnings 0`): **CLEAN — zero warnings, zero errors. NO foreign transients** from #1171/#1172's in-flight lanes.

Full suite NOT run (orchestrator owns the checkpoint sweep — baseline sweep #154 GREEN 4083/40,518/0). No campaign data touched. No fence violations: the only file written this fixpass is this plan file.

---

## 5. Follow-ons triaged per the Defect Class Charter (all OUT of this fixpass's fence — orchestrator dispatches)

- **F-1 — Class C (family extension, auto-dispatch candidate): `faithfulHoundHandler.js` still carries the `spell.level || 4` face that #1076-fu1 RETIRED from the identical twin `guardianOfFaithHandler.js`.** Current-byte cites: **:60** (`const slotLevel = spell.level || 4;` in `resolveHoundDamageFormula` — feeds the ladder rung pick), **:132** (`slotLevel: spell.level || 4,` in `buildHoundBuffRow` — persists into the stored buff row + log copy), **:153** (the same `|| 4` inside the console message template). The guardian-side retirement comment (guardianOfFaithHandler.js:202-218) is the adjudicated shape: `parseFiniteFace(spell.level)` validate-first + loud refusal, zero writes. IDENTICAL instance elsewhere ⇒ Class C.
- **F-2 — Class C (family extension candidate): `faithfulHoundHandler.js:342` `force.markerName || HOUND_BUFF_NAME`** — the exact twin of the guardian-side `guardian.markerName || GUARDIAN_BUFF_NAME` face #1076-fu1 RETIRED (guardianOfFaithHandler.js:405-417: "a fabricated markerName misidentifies the target token" — the range-gate input). `isValidHoundForce` (:93-98) proves damageFormula/damageType/attackBonus/biteRangeFt but NOT markerName ⇒ a corrupt stored record launders a fabricated marker into `isWithinRange`. Same adjudicated shape applies (validate markerName in the guard or refuse at the gate).
- **F-3 — Class C candidate (WEAKER — record-face family): `symbolHandler.js` stored-record tails.** Cites: **:481** `record.dcSuccess || 'none'`, **:487** `[record.damageType || 'Necrotic']`, **:507/:539** `record.durationText || '1 minute'`, **:257** `deathDamageExpression || SYMBOL_DEATH_DAMAGE_EXPRESSION` (arm-side), **:254** `glyph.dcSuccess || 'none'` (arm-side; table authors every glyph's dcSuccess, so dead-arm). The #1074 read-side validate-first shape (guardianOfFaithHandler `isValidGuardianRecord`) is the precedent family — BUT the healthy path is fully covered by arm-time authorship from the closed glyph tables (every face authored), so these tails fire ONLY on state corruption. Filed for the orchestrator's confidence call; NOT auto-adjudicated here (the consumer shape differs — record vs spell row — so this is a judgment dispatch, not a byte-identical twin).
- **O-3 — observation, log-only (no class): `triggerSpellsGz.js:10` header prose says "22 spellCastService hub tests mock './triggerSpells.js'" — current grep census = 19** (execution/ directory, 2026-12-22). Comment-only prose drift from test churn since 2026-11-30; precedent: #1129's ":327 '175-row sweep' prose [actually 735]" was logged, not edited. Lowest priority; a comment-only edit would break this fixpass's byte-identity control for zero behavioral gain.

**No owner short-list items from this fixpass.** No book-text data corrections (Class B): the disk rows are consistent with the books as quoted in the handler headers; the synths author no book values.

---

## 6. Summary

S60 CLOSED as **investigate-and-adjudicate, zero-change landing**: the lane-identity census (LANE GZ = the un-mocked sibling module for automation-free cast legs; 19 mocked-hub-test files keep it separate; single consumer execution/index.js) + the nine-row disk census (ZERO automation blocks) + the five-handler consumer census (ZERO `action.automation` reads) prove all five synth tails (:36/:56/:76/:95/:120) are **bare dispatch-key plumbing — LOAD-BEARING-FOR-DISPATCH, value-fabricating nowhere**. The #1129 §8.3 triggerSpells.js re-flags (:530/:562/:594) are logged as covered by #1115's standing adjudications. Verification: 16 files / 283 tests / 0 failed across the three scoped runs; lint clean; `triggerSpellsGz.js` byte-identical; three out-of-fence follow-ons filed (two strong Class C twins of #1076-fu1/#1074 retired faces, one weaker candidate) + one log-only prose observation.