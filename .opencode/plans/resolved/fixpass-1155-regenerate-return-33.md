# fixpass #1155 — S63: regenerateHandler `return 33` LIVE Class A face (LANDED — GUARD)

**Date:** 2026-12-22 · **Queue item:** S63 (`.opencode/plans/test-maintain-bugs.md:73`) · **Surfaced by:** #1130 §5.1 (the #1110 "dead file" framing was FALSE — corrected on the record; `applyRegenerateEffect` is the LIVE modal-lane face) · **Executor:** LEAF (no subagents; git read-only; scoped tests only; no campaign data touched)

**Cite drift note:** the queue's "`regenerateHandler:88`" cite predates #1130's deletions; at pre-fix bytes the face was `resolveRegenerateHealAmount` at :64-68 (`return 33` at :67). Re-derived at current bytes for this pass.

---

## 1. CENSUS (the decision driver)

### [1] What the face FEEDS — full consumer trace

`resolveRegenerateHealAmount(initialRoll)` — module-private in `regenerateHandler.js`; **sole caller `rollInitialHeal`** on its two failure legs:

- **Leg A** (pre-fix :75): `evaluateAutoExpression(expression, playerStats)` returns a `number` that is not finite-positive (0 / negative / NaN — `typeof NaN === 'number'`) → corrupt arithmetic expression face. (NaN cannot escape `evaluateAutoExpression` itself — automationExpressions.js:481 gates `!isNaN(result)` — but the old `> 0` check would have PASSED `Infinity` through; now refused via `Number.isFinite`. No healthy regression: real rolls are always finite.)
- **Leg B** (pre-fix :79): `rollExpression(String(evaluated))` returns null/junk (malformed dice string; the real `rollExpression` honest-nulls per #945 — diceRoller.js:158-160) → corrupt dice-expression face.

`rollInitialHeal`'s `total` → `applyRegenerateEffect`'s `healAmount` → flows into:
- `actualHeal` clamp (`Math.max(0, Math.min(healAmount, maxHp - currentHp))`) → **`applyHealingToTarget` — ACTUAL HP restoration**,
- `hp_change` log row `rollTotal` + `formula`,
- popup text, `ability_use` row, `spell_effect` row (all carrying `"rolled <expr> = <healAmount>"` claims).

The fabricated `33` therefore produced **real heals + real log rows + real popup claims** on any corrupt evaluation — value fabrication with live write consequences (the Class A concern #1130 filed).

**Healthy path never reaches the tail:** both rulesets' rows route `heal_at_slot_level {'7': '4d8 + 15'}` → `resolveInitialHealExpression` returns `'4d8 + 15'` → `evaluateAutoExpression` returns the UNROLLED dice notation (isRollableDiceFormula early-return, automationExpressions.js:476) → `rollExpression` yields a finite positive total (**min 19** = 4×1+15) → `resolveRegenerateHealAmount` is never called. The only healthy caller path is the **positive-number passthrough** (`typeof === 'number' && > 0` — kept; a hypothetical healthy arithmetic-authored row still resolves). Modal-lane entry confirmed: `spellGates.gateRegenerate` (:1014, #1110 range guard) → `cfSetPending('regenerate', makePending(..., spell, ...))` → `useSimpleSpellHandlers.runRegenerate` (:210) passes `spell: pending.spell` — the **raw disk row** — → `confirmRegenerate` → `applyRegenerateEffect`. Disk-cast lane is a SEPARATE implementation (`helpers.applyRegenerateSpell`) behind the SERVICE_HANDLED_SPELLS shield (triggerSpells.js:64 — READ-ONLY context) and has **no 33 twin** (see [4]).

### [2] Disk rows' heal-expression authorship — BOTH EDITIONS (READ-ONLY census; #1145's uncommitted edits present in the working-tree bytes; files untouched)

- `public/data/spells.json` index 257 (5e): `level: 7`, `heal_at_slot_level: { "7": "4d8 + 15" }`, `automation: { type: 'healing_start_of_turn', healExpression: '1', bodyPartRegrowMinutes: 2 }`. Description authors "The target regains 4d8 + 15 hit points."
- `public/data/2024/spells.json` index 289 (2024): IDENTICAL shape — `level: 7`, `heal_at_slot_level: { "7": "4d8 + 15" }`, same automation block. Description authors "A creature you touch regains 4d8 + 15 Hit Points."

**Both healthy rows author the heal expression completely** (single rung, level 7 = the minimum casting slot; the book has NO upcast scaling for Regenerate). The `healExpression: '1'` is the turn-start tick (separate lane — `turnStartEffects`), not this face.

### [3] What `33` claims vs the BOOK (multi-source, recorded cites)

- **2014:** PHB'14 p.271 / SRD 5.1 p.174 — "The target regains **4d8 + 15** hit points." (5etools, dnd5e.wikidot, dnd5e.info, D&D Beyond legacy entry — all agree.)
- **2024:** PHB'24 p.311 / SRD 5.2.1 p.158 — "A creature you touch regains **4d8 + 15** Hit Points." (D&D Beyond, Roll20 Basic Rules 2024, Arbento — all agree.)
- No source in either edition states a FIXED value at any slot level; no slot-scaling variant exists.

**`33` = mean(4d8) + 15 = 18 + 15 — a fabricated statistical AVERAGE.** It is book-true at NO slot level (the book authors an expression, never a number). Even had it been book-true, the Death Ward lesson governs: a book-true literal is STILL a fabrication — the honest fix is disk authorship or a guarded absence. No disk-authorship question arises here (the rows already author the full expression); the face is pure tail.

### [4] Disk-lane twin check (census completeness — helpers.js READ-ONLY)

`helpers.js applyRegenerateSpell` (:562-615) is a distinct guarded implementation: throws loudly on missing `spell.level` (:565-568) / non-object `heal_at_slot_level` (:571-574); `rollRegenerateHeal` returns the honest `null` → `applyRegenerateInitialHeal` returns `initialHeal: 0` (no heal, no fabricated claim). **No 33 twin on the disk lane.** Nothing to follow.

---

## 2. VERDICT — CORRUPT-ONLY → GUARD (landed idiom)

Evidence chain:
1. Every healthy row in BOTH editions authors the complete heal expression (`{'7': '4d8 + 15'}` at level 7) → rolls to a finite positive total (min 19) → the tail never fires on healthy data.
2. The tail fired ONLY on: (A) a corrupt/non-positive evaluated number, (B) an unrollable dice string — both corrupt-expression faces.
3. `33` is a fabrication at every slot level (average, not book text) — the no-fallback law (B5-13) admits no book-true-ish exception, and the Death Ward lesson forecloses "but it's the average of the real value" as justification.
4. Not pinned-intentional: the only pin was a fabrication-BLESSING (apply.test.js:182-193, flipped below — the queue's own framing called it "the only honest surface" for the default, i.e., a pin OF the fabrication, not a contract protecting behavior).

**Guard shape (byte-verbatim sibling of the #1072 refusal idiom in the SAME file):** resolver validate-first + loud `console.error` naming the defect + honest refusal (`null`); caller refuses the cast with ZERO writes. Console-only per the B3-1 family shape (the file's maxHp popup shape is reserved for target-side unresolvable faces — a different class; the heal-expression refusal is a developer/data issue, matching :125's `return null` sibling exactly).

### Landed changes

**`src/services/automation/handlers/spells/regenerateHandler.js`** (+19/−6):
- `resolveRegenerateHealAmount(initialRoll, expression)` — positive finite passthrough KEPT (healthy numeric-expression lane); else loud `console.error` naming the expression + the bad value + the refusal contract; `return null`. New `expression` param feeds the honest message (the #1072 message names "the defect + the corrupt row"; here the corrupt face is the expression). Charter Class A comment block records the census + book cites.
- `rollInitialHeal` — both failure legs pass `expression` through to the resolver.
- `applyRegenerateEffect` — new validate-first guard immediately after `rollInitialHeal` (earliest-detection refusal, before `getCombatSummary`; mirrors the #1072 guard ordering): `healAmount == null` → `return null` — no heal, no `regenerateActive`, no effect stamp, no log row. The modal-lane caller absorbs null safely (`showPopupIfPresent` — `if (popup && ...)`; the #1072 refusal already returned null on this exact lane).

**`src/services/automation/handlers/spells/regenerateHandler.apply.test.js`** (+57/−13):
- **Pin flipped strongest-form** (was: "should default the heal to exactly 33..." asserting `'= 33'` in the popup + a healed clamp): now two exact-message pins per the file's own strongest-form idiom (:373/:410/:430 precedent) — leg A (0 and −5): `result` null, exact console message (`toBe`), `getCombatSummary`/`applyHealingToTarget`/`setRuntimeValue`/`addEntry` all NOT called; `'33'` appears nowhere.
- **New leg-B pin** (previously UNPINNED — the tail fabricated 33 here too): production-faithful topology — the corrupt LADDER VALUE itself is the junk (`heal_at_slot_level: { '7': 'banana' }`), `evaluateAutoExpression` mock echoes (its real behavior for non-arithmetic strings), the REAL `rollExpression` honest-nulls (#945) — exact console message pin + zero writes on all four sinks. `diceRoller` stays UN-MOCKED (no dice randomness — the junk string parses to null); the header's "un-mocked but unreachable" note updated honestly.
- **First-attempt failure recorded:** the initial leg-B pin mocked `evaluateAutoExpression → 'banana'` while the original expression stayed `'4d8 + 15'`; the resolver correctly logs the ORIGINAL expression (the mock's value is the evaluated RESULT, not the source expression) → pin expectation corrected to the production-faithful corrupt-ladder-value topology. The refusal behavior itself was correct on the first attempt (null + 1 loud error + `(got null)`).

**Deliberately NOT touched (pin-hygiene records):**
- `regenerateService.test.js:46` `healAmount: 33` — an identity-forwarding MOCK sentinel (tests five-arg pass-through), not a behavior blessing. Left as-is (minimal diff).
- `regenerateHandler.sp096.test.js:175` comment "Pre-fix never rolled: it resolved the notation to the 33 fallback" — historical mutation-kill rationale describing the PRE-fix state; still accurate. Left as-is.
- `regenerateHandler.apply.test.js:40-41` trim-history note about the old '= 33' pin — historical record of a past trim pass; the flip is recorded at the pin itself (matching the file's :361-364 "Flipped to the strongest form by..." precedent).

---

## 3. VERIFICATION (RAW numbers per run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | regenerate family (apply + sp096 + active + service) — first attempt | 4 | 34 | **1** (leg-B pin expectation wrong — recorded §2; refusal behavior was correct) |
| 2 | regenerate family — final | **4** | **34** | **0** |
| 3 | controls combined (spellCastService.heal + helpers-regenerate + earlyReturns-generic canary) | 3 | 17 | **0** |
| 3a | per-file confirm: spellCastService.heal.test.js | 1 | 5 | 0 |
| 3b | per-file confirm: helpers-regenerate.test.js | 1 | 7 | 0 |
| 3c | per-file confirm: earlyReturns-generic.test.js (canary) | 1 | 5 | 0 |

- **`npm run lint`** (full, `--max-warnings 0`): **CLEAN** — zero errors, zero warnings; no foreign transients from #1153/#1154 at lint time.
- **`node .opencode/plans/no-timers-guard.mjs`**: OK — 53 timer sites, all benign (no timers added).
- Full suite NOT run (orchestrator owns the checkpoint sweep; baseline #154 GREEN 4083/40,518/0).
- Controls: #1130 landed pins — `regenerateHandler.active.test.js` seam map (load guard) + `spellCastService.heal.test.js` (REAL disk rows → SERVICE_HANDLED shield → chain arm; `executeHandler` asserted NOT called) — both GREEN, byte-identical lane.

## 4. FENCE DISCIPLINE

- **Touched:** `regenerateHandler.js`, `regenerateHandler.apply.test.js`, this plan file. Diff stat: +83/−19 across the two source files; zero pre-existing diff on either target (verified pre-edit).
- **Read-only honored:** `public/data/spells.json` + `2024/spells.json` (census only — #1145's uncommitted edits intact), `triggerSpells.js`, `helpers.js`, `spellGates.js`, `useSimpleSpellHandlers.js`, all in-flight sets (#1153/#1154/#1149/#1148/#1150/#1152/#1144/#1140), `public/campaigns/**` (never touched).
- Foreign in-flight changes observed in `spells/` (prismaticSprayHandler.js, spellCastHandler.js) — untouched, not attributed.
- No subagents spawned; no re-adjudication of landed rulings; git read-only throughout.

## 5. FOLLOW-ONS (triaged per the Defect Class Charter at filing time)

1. **Owner short-list (low, book-silent design call — hard gates 1/4):** `resolveInitialHealExpression`'s two ADJACENT fallback faces — the no-ladder `'4d8 + 15'` constant (pre-fix :31) and the max-key-gap `|| '4d8 + 15'` tail (pre-fix :46-47). #1130/#1072's landed record in the file explicitly scoped them out ("The no-ladder book constant above consumes no slot and stays untouched; the highest-key gap fallback reads an AUTHORED rung (A5 precedent) and is likewise untouched") — NOT re-adjudicated here (landed ruling). Whether B5-13 should reach them (a book-true no-ladder constant vs guarded absence — the Death Ward lesson cuts both ways) is a design call for the owner/orchestrator, not derivable from an existing ruling. Corrupt-only in both faces (both editions' rows author the ladder + level).
2. **S64 fold-in (Class D comment honesty — already queued, extend its census):** the queue lines' `regenerateHandler:88` / `:88 return 33` cites are now stale (face retired by this pass); `regenerateService.js:15-16`'s "HANDLER_MAP 'regenerate' :614 stays wired" stale prose is ALREADY in S64 [#1130's record]. Orchestrator to extend S64's cite sweep accordingly.
3. **No Class B/C/D/E follow-ons:** disk rows are book-true and complete in both editions (no data correction); the disk lane has no twin (§1[4]); no dead code created (the retired tail had two live callers, both rewired); no log-row shape changed (refusal writes ZERO rows — the honest absence).

**Net:** S63 CLOSED — the `return 33` fabrication retired; the live regenerate modal lane now refuses corrupt heal faces loudly with zero writes; every healthy cast path byte-identical (the positive passthrough + the dice-roll path untouched).
