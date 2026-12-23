# fixpass #1223 — S199: heal-ladder family completion phase 2 (Class C census + proven shape)

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S199 ([#1221 follow-on 1]) · **Executor:** LEAF (no subagents; git read-only; scoped tests only; campaign data untouched; in-flight lanes #1218/#1222 untouched; `public/data` read-only census)

**Proven shape cited:** `.opencode/plans/fixpass-1221-heal-ladder-family.md` (S197) + its cited predecessor `.opencode/plans/fixpass-1219-regenerate-ladder-refusal.md` (S132) — exact-key ladder lookup; no rung for the cast slot → `null` → the caller's existing refusal absorbs; net contract: **null + exactly one loud `console.error` + zero combat reads + zero writes + zero log rows** (B5-13 no-fallback law; B3-1 console-only family law). S28/falseLife #1088-S4 shape.

**Idiom mapping for this pass — recorded for honesty:** #1221's landed files (massHealHandler/massHealUtils/auraOfVitality) already carried a LOUD caller guard (the B3-1 template), so their resolver legs stayed silent and "the caller's existing loud refusal absorbed." THESE two faces' callers are SILENT (`if (!healExpression) return null;`) — there is no existing loud caller refusal to absorb into, and adding one at the caller would (1) change the no-ladder face from silent to loud and (2) double-log the MOD face — both behavior changes OUTSIDE this adjudication's evidence. Both files' OWN landed loudness placement for corrupt-data faces is the LOUD RESOLVER LEG (their fixpass#394/#393 MOD guards: loud `console.error` + `null`, caller absorbs silently) — and #1219's literal proven shape is "validate-first refusal legs, each loud `console.error` + `null` + zero writes; the caller's existing refusal absorbs the legs." Applied per #1221's own mapping principle ("Same net shape, file's own landed loudness placement") + "minimal fix consistent with surrounding code": the rung-less leg is a loud resolver leg (sibling of the MOD guard ~30 lines below); the callers are BYTE-IDENTICAL. Net observable contract is identical to #1221's: null + exactly one loud `console.error` + zero combat reads + zero writes + zero log rows.

---

## Per-face census + verdicts

### (a) `massHealSpellFactory.js:78-85` (pre-fix) — IDENTICAL INSTANCE → RETIRED (Class C auto)

**The face (verify-first at current bytes):** `resolveHealExpression`'s highestBelow block — `healAtSlotLevel[slotLevel]` exact read; on miss, `levels.filter(l => l <= slotLevel).pop()` laundered the highest rung BELOW the cast slot as the slot's. Byte-identical in shape to the face #1221 retired in `massHealUtils.js` (same `const levels = ...; const highestBelow = ...` block) and to #1219's regenerate face.

**Consumers/routing (census):** the factory is driven by two thin wrappers — `massCureWoundsService.js` (#1384, `defaultSlotLevel: 5`, CLA-038 rider) and `massHealingWordService.js` (#1385, `defaultSlotLevel: 3`, no rider). Production routing: Mass Cure Wounds 5e row [211] carries NO `automation` block → the LIVE spellCast lane `execution/index.js:495` (`handleMassCureWoundsTrigger`) → `triggerSpells.js:462-468` → factory; the dispatcher returns `{ handled: true }` on name match regardless of the service's null → a refused cast is TERMINAL (never falls through to the generic heal arm at `:512`). MHW rows [213]/[229] carry `automation.type: 'mass_healing_word'` → consumed first by the automation lane (massHealUtils factory, adjudicated #1221); the triggerSpells MHW forwarder is export-only per fix#121(c) (structurally dead legs deleted), kept byte-stable per the fix#109 constraint.

**Disk rows (read-only census, current bytes):** every served row authors the COMPLETE ladder from the spell's level through 9:
| Row | Level | Ladder | higher_level |
|---|---|---|---|
| 5e Mass Cure Wounds [211] | 5 | 5-9 (`3d8 + MOD` … `7d8 + MOD`) | "+1d8 for each slot level above 5th" — matches rungs rung-for-rung |
| 2024 Mass Cure Wounds [227] | 5 | 5-9 (`5d8 + MOD` … `9d8 + MOD`) | none recorded |
| 5e Mass Healing Word [213] | 3 | 3-9 (`1d4 + MOD` … `7d4 + MOD`) | "+1d4 for each slot level above 3rd" — matches |
| 2024 Mass Healing Word [229] | 3 | 3-9 (`2d4 + MOD` … `8d4 + MOD`) | none recorded |

**The book's off-ladder answer:** there IS no off-ladder slot for these rows on a legal cast — RAW forbids casting a spell in a slot below its level, and no slot above 9 exists; the book's upcast clauses author every rung from level→9. A healthy cast ALWAYS exact-hits ⇒ the adjacent read was **corrupt-only** (missing rung / impossible slot), and there it laundered a below-rung the book does not grant for the input slot (the book grants the slot's OWN formula-derived rung, never the rung below). Identical adjudicated shape to #1221's (b1) → **Class C auto: RETIRE** (exact-key + loud validate-first refusal).

### (b) `prayerOfHealingService.js:43-50` (pre-fix) — IDENTICAL INSTANCE → RETIRED (Class C auto)

**The face:** the byte-identical highestBelow block in the SP-091 service lane's `resolveHealExpression`.

**Consumers/routing:** `triggerPrayerOfHealing` ← `triggerSpells.js:478-484` (`handlePrayerOfHealing`) — export-only per fix#121(c) (PoH rows [244]/[273] carry `automation.type: 'prayer_of_healing'` → the automation lane massHealUtils factory consumes them first; that resolver was adjudicated #1221), kept byte-stable per fix#109. Same terminal-dispatcher shape as (a).

**Disk rows:** 5e Prayer of Healing [244] — level 2, ladder 2-9 (`2d8 + MOD` … `9d8 + MOD`), higher_level "+1d8 for each slot level above 2nd" (matches rung-for-rung); 2024 Prayer of Healing [273] — level 2, ladder 2-9 (`2d8` … `9d8`, MOD-less verbatim). Complete ladders ⇒ same structural fact ⇒ same corrupt-only verdict ⇒ **RETIRE**.

### (c) `spellCastService/execution/index.js:548-554` — PINNED-INTENTIONAL, VERIFIED, NOT TOUCHED (report below)

See "The (c) pinned-context finding" section.

---

## Fixes (landed)

- **`src/services/rules/features/massHealSpellFactory.js`** (+17/−8 vs HEAD — resolver block only, single-hunk diff check, no foreign bytes): the highestBelow block RETIRED — `let expression = healAtSlotLevel[slotLevel]; if (!expression) { console.error(...); return null; }` (exact slot-key only; `let` RETAINED — the #388 sign-aware MOD-fold legs below reassign it; the #1221 run-1 `const` trap avoided). The loud leg follows this file's own MOD-guard idiom: `${serviceTag} Refusing ${spellName} heal — heal_at_slot_level[${slotLevel}] carries no usable rung (authored keys: …); a fabricated adjacent rung is forbidden (developer/data issue — console-only per family law). No roll, no write, no log.` Charter Class C comment records the per-spell census. The trigger's `if (!healExpression) return null;` leg is BYTE-IDENTICAL (absorbs). No-ladder leg (`!healAtSlotLevel`) and the MOD guard: byte-identical (outside this adjudication).
- **`src/services/rules/features/prayerOfHealingService.js`** (+25/−14 vs HEAD — resolver block + one comment-honesty de-line, below): same retirement, same shape; message tagged `[prayerOfHealingService] Refusing ${spell?.name || 'Prayer of Healing'} heal — …` (the file's own MOD-guard tag idiom). Charter Class C comment records the PoH census. Caller byte-identical.
- **Comment honesty (both #1221 precedents):** `prayerOfHealingService.js`'s #393 fold comment carried TWO stale cross-file line refs (`massHealUtils.js:49-52 / massHealSpellFactory.js:87-90` — stale at HEAD already: HEAD `massHealSpellFactory.js:87-90` is the null-check, not the fold) plus one stale in-file ref (`:181` — the `!rollResult` leg sat at :211 pre-pass); this pass's insertion shifted them further. De-lined to named guards ("the massHealUtils.js and massHealSpellFactory.js sign-aware MOD-fold twins"; "healPrayerTarget's `if (!rollResult) return null` leg") per #1221's de-line precedent. Comment-only; no code byte touched.
- Healthy faces byte-identical end-to-end: every exact-key cast on both editions' rows rolls the same expression; controls green unedited (below).

---

## The (c) pinned-context finding (verify + report — `execution/index.js` NEVER edited)

**What the face is:** `resolveHealExpression(healAtSlotLevel, slotLevel)` at `:548-554` — the GENERIC heal arm (`resolveGenericHeal:750` ← `runGenericHealPath` ← the `if (spell.heal_at_slot_level)` branch at `:512`). It serves the RESIDUAL heal-row population — spells not claimed by a dedicated service/automation lane before `:512`.

**What it is pinned for (two pins, both verified at current bytes):**
1. `spellCastService.healingEdgeCases.test.js:507` — Arm 1: REAL disk Heal cast below its ladder minimum (slot 5 < floor 6) → null, riders still run once (the legality floor). Arm 2: a SYNTHETIC gap-ladder probe `{5:'55', 6:'70', 8:'90'}` at slot 7 → rolls `'70'` (the highest tier at or below) — the mechanism is pinned as INTENTIONAL; the file header (`:534-537`) records that every disk heal ladder is contiguous (load-time byte census), so the interior-gap face is disk-unreachable and the probe is required to exercise the mechanism.
2. `aoeSpells.test.js:388` — the REAL 2024 disk Goodberry (`{1:'1'}`) cast at slot 2 → exact-key miss → highestBelow returns `'1'`, rolls once, heals 1. The ABOVE-max-key fallback is pinned as real-disk behavior.

**Does the #1221 ruling touch it? NO — the ruling's premise does not hold for this arm's population.** #1221/#1223's census premise is COMPLETE-ladder family rows with dedicated lanes (off-ladder slots corrupt-only). The generic arm's population includes NON-SCALING partial-ladder rows: 2024 Goodberry [168] `{1:'1'}` (no upcast clause in either book — the spell's effect does not scale with slot), and the same class covers the single-rung revive family (Raise Dead [284] `{5}`, Revivify [295] `{3}`, Resurrection [289] `{7}`) and Regenerate [259]/[289] `{7}`. For those rows a legal upcast (slot ≥ level) MUST resolve to the unscaled effect — and that is EXACTLY what the highestBelow read returns. Retiring the read there would refuse legal, book-functional casts (the `aoeSpells:388` pin would redden on a real disk row). **Shape-divergent by population — the queue's DO-NOT-TOUCH is confirmed correct; the pins stand.** (The arm's corrupt-only exposure on complete-ladder rows — e.g. a gap in Cure Wounds' 1-9 — remains, but that is #1221's own filed "different adjudication territory" line; a future ruling there must be row-population-aware, not a uniform retirement. NOT dispatched from here.)

**Untouched proof:** `git status --porcelain` on `execution/index.js` clean pre- and post-pass; its two pin files ran green as controls (below).

---

## Pins flipped/added (strongest form; zero deleted-to-pass)

- **`massCureWoundsService.test.js`** (+35/−6):
  - The chain `it` title dropped "highest-below fallback"; the two blessing rows REMOVED from it — `sparse {5:'4d8', 7:'6d8'}` at slot 6 → `'4d8'` ("exact miss -> highest below") and slot 9 → `'6d8'` ("beyond top -> highest") — with the removal recorded in a comment block at the site (the file-family idiom: fabrication-pinning rows removed, replaced by the refusal pin). The below-floor row (slot 4 → null, no roll) STAYS in the chain (contract unchanged: null + no roll; comment notes the loud face is pinned standalone).
  - **ADDED 1 (the flipped face, strongest form):** "Class C #1223: a slot with no rung refuses the cast — null, loud console.error, no roll (no highestBelow adjacent read)" — gap slot 6 AND above-top slot 9 both null + `consoleSpy` ×2 + EXACT-MESSAGE `toBe` on both full refusal strings + `getCombatContext`/`rollExpression`/`rollExpressionMaximized`/`addEntry` not called + `reads` (store) `[]` + `diceQ` `[]` — per the `massCureWoundsHandler.test.js:229` #1221 pin idiom.
  - Controls byte-identical (green, unedited): the 4 remaining chain rows (metaCtx/spell.level/default/`:0`-swallow), the disk-ladder both-rulesets `it`, every MOD/fixpass#394 pin, the name-gate `consoleSpy.not.toHaveBeenCalled()` pins (return before resolution — unaffected), all selection/clamp/latch/rider pins.
- **`prayerOfHealingService.test.js`** (+30/−2):
  - The table row "slotLevel above every rung clamps to the HIGHEST rung below (:37-41)" (`LADDER_LOW {2,3}` at slot 9 → `'3d8 + 3'`) REMOVED from the resolution table, removal recorded in the table's comment block (the file's landed #1077-fu1/AoV idiom).
  - **ADDED 1:** "Class C #1223: a slot with no rung refuses the cast — null, loud console.error, no roll (no highestBelow adjacent read)" — `LADDER_LOW` at slot 9 → null + `consoleSpy` ×1 + EXACT-MESSAGE `toBe` on the full refusal string + `getCombatContext`/`rollExpression`/`rollExpressionMaximized`/`addEntry` not called (combat context + store SEEDED so a laundered cast would proceed and redden — strongest form).
  - Controls byte-identical (green, unedited): the 6 remaining table rows (exact hits + mod-priority + `:0`-swallow), the "no heal expression resolves" `it` (:321 — rows 2-3 now pass through the loud rung-less leg; the pin asserts null + no combat/roll only → green, console uncounted there by design), every fixpass#394/#393 MOD pin, latch/short-rest/target-selection pins.
- **`massHealingWordService.test.js` / `prayerOfHealingService.results.test.js`:** zero migration owed — census green: every MHW fixture rides complete ladders (disk 3-9 rows; `full` {3,4,5}; the `heal_at_slot_level: null` row hits the no-ladder leg, unchanged); the results lane's `SPELL_LV2` ladder 2-5 is cast only at slot 2 (exact). No fixture in either file rode the adjacent read.

---

## Mutant evidence (verified this pass)

- **M-A:** restored the factory's retired highestBelow block (faithful 12-line restoration) → ran `massCureWoundsService.test.js` + `massHealingWordService.test.js`: **exactly 1 redden** — the #1223 pin (46 pass / 47 total; the MHW twin green — it has no rung-less pins). Restored byte-identical (cp from the pre-mutant backup + diff + grep: only the charter-comment mention of "highestBelow" remains in the file).
- **M-B:** restored `prayerOfHealingService.js`'s retired block → ran `prayerOfHealingService.test.js` + `.results`: **exactly 1 redden** — the #1223 pin (21 pass / 22 total). Restored byte-identical (same discipline).
- Final confirmation after restore = the combined run below (0 failed).

---

## RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | flipped faces — massCureWoundsService + prayerOfHealingService (green FIRST attempt — no first-attempt failure to record) | 2 | 51 | **0** |
| 2 | controls: factory twin + results lane + the #1221 family (massHealHandler, massCureWoundsHandler + .confirm, massHealingWordHandler + .confirm, massHealUtils.sign-stamp, auraOfVitalityHandler) | 9 | 139 | **0** |
| 3 | controls: #1219 regenerate pins (apply/sp096/active) + regenerateService + helpers-regenerate + spellCastService.heal + falseLife precedent lane | 7 | 67 | **0** |
| 4 | controls: the (c) pinned faces (healingEdgeCases — the :507 two-arm pin; aoeSpells — the :388 Goodberry pin), file untouched | 2 | 7 | **0** |
| 5 | FINAL combined (runs 1+2+3+4 file sets) | 20 | **264** | **0** |
| 6 | the cited 41-test factory family's fourth member — prayerOfHealingHandler.test.js (completes run 5's coverage of it) | 1 | 10 | **0** |
| M-A | MUTANT: restore factory highestBelow → exactly the flipped pin reddens | 2 | 47 | 1 (expected) |
| M-B | MUTANT: restore PoH highestBelow → exactly the flipped pin reddens | 2 | 22 | 1 (expected) |
| — | both mutants restored byte-identical (diff+grep-checked); post-restore comment de-line re-verified: PoH files 22/22 + lint clean | | | 0 |
| 7 | **FINAL CONFIRMATION at exact final bytes** — the 21-file set (runs 1+2+3+4 + prayerOfHealingHandler), post comment de-line | 21 | **274** | **0** |

- **Lint:** `npx eslint` on all 4 edited files `--max-warnings 0` — **CLEAN** (re-run after the comment de-line).
- **`node .opencode/plans/no-timers-guard.mjs`:** OK — 53 timer sites, all benign (no timers added).
- **Fence:** edited ONLY the 4 fenced files (2 sources + 2 test files). `execution/index.js` NEVER edited (report-only face; git-status-verified clean pre/post). In-flight lanes #1218 (five sibling flow files + `spellGates.js` + `useSpellMetamagicGates`) + #1222 (`automationInfoBuilder`/`attack.js` + `targetEffectDefinitions.js` + `applyPushEffect` + shield bash) — zero contact. The working tree carries many other passes' uncommitted work (git status); all 4 fence files were verified CLEAN pre-edit, so their diffs are this pass only. `public/data` read-only census; campaign data untouched; git read-only throughout.

---

## Follow-ons (report, don't touch)

| Discovery | Triage |
|---|---|
| **A FOURTH same-shape highestBelow face lives outside this pass's evidence/fence:** `spellCastService/execution/helpers.js:485-491` (`resolveRegenerateExpression`) — the disk-cast Regenerate lane (`applyRegenerateSpell:562/:575`, routed `execution/index.js:403` → `triggerSpells.js:73`). Pinned intentional at `helpers-regenerate.test.js:256` (Arm B "downward fallback to tier 7" — synthetic `{6,7}` at level 8; the file header's mutation table :468/:488 owns the mechanism). Its disk rows are single-rung `{7}` NON-SCALING (both editions) — a slot 8/9 upcast resolves through the read to the unscaled base, which is book-faithful (the Goodberry/face-(c) class). NOTE: #1219's follow-on table claimed the disk-cast lane has "No twin" — current bytes show the adjacent read there, pinned; census correction. Whether this lane owes alignment to #1219's modal-lane refusal (Class C family) or its pin is the correct book-faithful stance is an orchestrator/owner call — shape-divergent + the lane's refusal semantics differ (Arm C: stamps + logs even when the heal skips). | **Class C family-census candidate — orchestrator dispatch call** |
| The generic heal arm's (`execution/index.js:548-554`) corrupt-only exposure on COMPLETE-ladder rows (a gap in Cure Wounds/Heal/etc.) remains — but the arm's pinned population requires the read for non-scaling rows, so any future ruling must be row-population-aware (not a uniform retirement). #1221 already filed this as "different adjudication territory"; confirmed and refined here with the Goodberry/revive-family census. | **Informational — no dispatch** |
| 2024 Aura of Vitality row ladder completeness — unchanged from #1221's owner short-list (Class B data ruling); the code faces are aligned either way. | **Owner short-list (carried from #1221)** |

## Bottom line

- **S199 CLOSED** — the two queued spellCast/service-lane highestBelow faces are retired per the #1219/#1221 proven shape (exact-key slot read; no rung → loud validate-first refusal + null; caller's existing silent leg absorbs byte-identically; net contract: one `console.error`, zero combat reads, zero writes, zero log rows). Every served row (5e/2024 × MCW/MHW/PoH) exact-hits on a healthy cast (complete ladders + the RAW legality floor); corrupt rows now refuse loud instead of laundering below-rungs (B5-13).
- **Face (c) verified, NOT touched:** pinned-intentional is correct for the generic arm's population — non-scaling partial-ladder rows (Goodberry `{1:'1'}` et al.) need the read for legal book-functional upcasts; #1221's ruling does not extend there.
- **Pins: 2 table rows flipped-out + 2 standalone refusal pins added (all mutant-verified — each restoration reddens exactly its pin) + zero deleted-to-pass**; 21 files / 274 tests green across the combined + family-completion runs; lint clean; no-timers guard OK.
- **No true ambiguity met the STOP bar** — both queued faces were identical adjudicated instances (Class C auto).
- **RAW: 6 scoped runs + 2 mutant runs — final 274/274 (20-file combined 264 + family-completion 10) · lint clean · fences held · campaign data untouched · git read-only.**
