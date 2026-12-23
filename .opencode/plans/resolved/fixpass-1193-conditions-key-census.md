# fixpass #1193 — S172: the unconditional conditions-key clear in clearAuraOfPurityBuffs (CENSUS-FIRST)

**Lane:** LOCAL. **Queue line:** `test-maintain-bugs.md` S172 (#1180 follow-on 3).
**Class:** C (family extension) — #990-fix(c)'s caster-scoped buff leg + #1180's caster-scoped te leg applied to the third face (the conditions key).
**Fence (edit scope):** `concentrationService.js` + `cleanupConcentrationEffects.test.js` ONLY. In-flight lanes untouched (six anchor-shape producers = #1191; Majesty grant lane = #1192; `auraOfPurityHandler.js` OFF-LIMITS — the census proved the fix lives at the concentrationService seam, NOT the handler). No data edits (code-only lane).

## Leaf-executor discipline

No subagents spawned. Git read-only. VERIFY-FIRST at current bytes: every cited face re-confirmed before editing (handler :110/:112-139/:199-207, enforcement gate conditionSaveService.js:75-77, manual-add createEffectAdderHandlers.js:368-391, all six `cleanupConcentrationEffects` call sites, harness helpers + `writeTargetEffectsBucket` drain-to-evict + `removeTargetEffectsByEffect` dirty guard + `cleanupBuffsByName` dual-channel). SCOPED verification only. Campaign data untouched (code-only lane). Shared working tree: sibling in-flight passes' uncommitted work present; my diff surface is exactly the two fenced files.

---

## Census trace — the two-caster scenario

**The key's shape (producer census):** `auraOfPuritySaveAdvantageConditions` is a **flat condition list with NO caster stamp** — the sole producer is the cast lane (`auraOfPurityHandler.js:134-139` writes `saveAdvantageConditions` verbatim). The manual-add lane deliberately writes NO key (#905, createEffectAdderHandlers.js:360-365). The caster attribution that EXISTS on the target is the buff row's `sourceCharacter` (handler :126) — and the handler's **name-only `existingAura` gate (:110)** means a SECOND caster adds NO buff row (only the first caster's row exists); the second caster's cast overwrites the flat key and stamps only a te + clock.

**The enforcement consumers (who reads the key):**
1. `conditionSaveService.js:75-77` — `hasAuraOfPurityAdvantage = isAuraOfPurityActive(target) && saveAdvConditions.includes(conditionKey)` → the double-d20 advantage roll. **The buff row is the active gate; the key is the condition list.**
2. `CharConditions.jsx:55-56` — same double gate for the sheet UI.
3. `ConditionEffectBadges.jsx:575` — the badge tooltip's conditions leg (#1180 Half 2).

**Scenario (concrete, producer-faithful):** Cleric **Alice** casts Aura of Purity on Bob → Bob gets buff row `{name:'Aura of Purity', sourceCharacter:'Alice', ...}` + key `[7 conditions]` + te(source Alice) + clock. Cleric **Dan** casts on Bob too → the :110 gate adds NO second buff row; Dan overwrites the flat key + stamps te(source Dan) + clock. **Dan's concentration breaks** → `cleanupConcentrationEffects('Dan', 'Aura of Purity', ...)`:
- te lane (:308, #1180): kills ONLY Dan's te — Alice's te survives ✓ caster-scoped.
- buff filter (:313): finds no Dan row — Alice's row survives ✓ caster-scoped.
- **key clear (pre-fix :317-320): UNCONDITIONAL — Bob's key wiped to `[]`.** ✗

**Post-state:** Alice's concentration ALIVE, Alice's buff row ALIVE, Alice's te ALIVE — `isAuraOfPurityActive(Bob)` = true — but `getAuraOfPuritySaveAdvantageConditions(Bob)` = `[]` → **`hasAuraOfPurityAdvantage` = false: Alice's save-advantage leg dies mid-aura with zero signal**. The badge drops its advantage claim while Alice's te badge persists. **A live wipe crossing the caster boundary.**

**Second, broader form:** `cleanupConcentrationEffects` is dispatched for EVERY concentration break and **never consults `spellName`** — :400 calls `clearAuraOfPurityBuffs(casterName, ...)` unconditionally (call sites verified: createConcentrationHandlers :168/:180, applyDamage :1167/:1675, useLoggedDiceRollEventHandlers :755, spellPreparationService :1362, clearExpirationEffects :497, clearAllConcentrations :47). A WIZARD whose Haste breaks by damage wipes EVERY roster creature's purity key — a caster who never touched purity. Same wipe, no purity caster involved at all.

**#1189 interaction re-verified:** its key clear is PER-TARGET at the expiry seam (the fired clock entry's own `targetName`, triple-scoped) — a different file/seam; no interaction with this roster-wide concentration-seam face. Confirmed at current bytes.

---

## Verdict

**CROSSES boundaries — proven live wipe (both forms above). Fix applied.** The unconditional clear lets caster B's break (or any non-purity caster's break) wipe caster A's still-active aura's key while A's enforcement gate (buff row) is alive.

## Fix (LANDED — `concentrationService.js`, `clearAuraOfPurityBuffs`)

The key clear is now **liveness-scoped**: it fires ONLY when the caster's own strip leaves NO `Aura of Purity` buff row on the creature (`!filtered.some(b => b.name === 'Aura of Purity')`). A surviving row — a foreign caster's cast row or a manual-add row — means the aura is still live for the enforcement gate, so its key survives the break. No surviving row = the aura is dead = the enforcement gate is off and the stored list is a dead record → clear (the T9 aura-less-creature behavior, now a RULE instead of a quirk).

**Why liveness and NOT pre-strip ownership attribution (the census's key structural finding):** the first implementation gated on `ownPurityBuff && !foreignPurityBuff` computed from the PRE-filter buff list — and the strongest-form pin CAUGHT IT FAILING: `cleanupBuffsByName(casterName, spellName, ...)` (:392) runs BEFORE `clearAuraOfPurityBuffs` (:400), and whenever the broken spell IS `'Aura of Purity'` (the normal break path — the handler records `addConcentration(..., 'Aura of Purity', ...)` at :156) it **strips the owner's own purity rows first** (dual-channel `sourceCharacter`/`source`, `attributedToOther` false for the caster's own name). At the aura lane's read time the owner's row is already gone, so a pre-strip ownership gate would NEVER fire for the owner — the fix would have killed the owner's clear entirely. The SURVIVORS are the only faithful proof the aura is dead. (The failed attempt is recorded here so no future pass re-derives it; the pin that caught it is T16 leg 2.)

- B5-13-clean: no fabricated values, no fallbacks, zero writes when the gate is closed or the list is absent/empty. No timers. Server-first (`setRuntimeValue`). No new mechanism — the gate reads the same buff face the adjacent filter leg reads.
- Behavior matrix (all producer-reachable states): second caster's break + foreign row alive → key SURVIVES (the fix); non-purity caster's break + foreign row alive → key SURVIVES (the fix); owner's break (rows stripped by :392 or by the aura lane's own filter) → key CLEARS; aura-less creature with a stale key → key CLEARS (dead-record leg, T9's original expectation); manual-add row present (re-activates the enforcement gate) → key SURVIVES (correct — the gate is live through the manual row).

## Pins

**Flipped:** NONE — the census RESURRECTED T9's original expectation (`[]`): under the liveness rule Bob (no purity buff) still gets his inert list cleared, so T9's expectation stands unchanged; only its stale "Quirk" comment (which cited moved line numbers) was replaced with the rule description.

**Added (1 test — the two-caster control pin, strongest form):**
- `cleanupConcentrationEffects.test.js` **T16** "S172 (#1193): the purity conditions-key clear is liveness-scoped…": producer-faithful two-caster store (Alice's buff row + flat key + cast te; Dan's te only — the :110 gate shape). **Leg 1 (Dan's break):** exact te survivors `[TE_ALICE]` + EXACT te write sequence `[['campaign','targetEffects',[TE_ALICE],CAMPAIGN,true]]`; Alice's buff row byte-intact; key byte-intact `SEVEN`; **ZERO key writes AND ZERO buff writes** (`callsFor(...)).toHaveLength(0)` — not even a rewrite). **Leg 2 (the owner's break):** te bucket drains-to-evict (`toBeUndefined()` — producer law), buffs `[]`, key `[]`, EXACT single key-write `[['Bob','auraOfPuritySaveAdvantageConditions',[],CAMPAIGN]]`, campaign-pinned on every write. Header map: T16 line added; T9 line note corrected.

**Zero deleted.** T15 (#1180) untouched and green.

## RAW vitest numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | affected: `cleanupConcentrationEffects.test.js` — FIRST implementation (pre-strip ownership attribution): T16 leg 2 FAILED (`key [] ` expected, SEVEN received) — the lane-order defect the pin caught (see Fix) | 1 | 16 | 1 |
| 2 | affected: `cleanupConcentrationEffects.test.js` (liveness gate shipped) | 1 | 16 | 0 |
| 3 | controls: `concentrationService.test.js` + `.cla107-hex-purge` + `.sp128-er-purge` + `clearExpirationEffects.aura-of-purity.test.js` (#1189) + `ConditionEffectBadges.auras.test.jsx` (#1180) | 5 | 28 | 0 |

- Final-state totals (unique): **6 files / 44 tests / 0 failed** (16+28).
- **Lint:** `npx eslint concentrationService.js cleanupConcentrationEffects.test.js --max-warnings 0` → **exit 0, zero errors/warnings.**
- Full suite NOT run (leaf-executor SCOPED clause; orchestrator owns the checkpoint sweep). Sweep delta: +1 test in cleanupConcentrationEffects.test.js (15→16); file count unchanged.

## Follow-ons (REPORTED, not touched — outside the fence)

1. **The handler's name-only `existingAura` gate (`auraOfPurityHandler.js:110`) gives a second purity caster NO buff row** — the aura's enforcement identity is single-row, so the FIRST caster's row is the aura's only active gate; if the first caster's row dies (own break / GM removal) while the second caster still concentrates, `isAuraOfPurityActive` goes false and the second caster's aura enforces NOTHING (his te + clock + concentration survive — the documented stale-te boundary). Whether a second caster's cast should stamp its own row (or re-anchor the row) is a HANDLER-lane semantics question — owner short-list candidate if the owner wants multi-caster purity semantics. The S172 fix is correct under the CURRENT single-row design.
2. **The key carries no caster stamp** — true per-caster key semantics (e.g. `{source, conditions}` shape) would need a cross-lane shape change (handler writer + badge reader + expiration clearer + conditionSaveService consumer). Feature-sized, multi-file — owner short-list ONLY if per-caster keys are ever wanted; the liveness rule is the correct minimal answer within the current flat shape.
3. **Stale-key residuals after GM buff-row removal** (key persists inert through any break — enforcement/badge both gated off): the expiration clock (#1189's per-target entry) and the GM badge-× lanes remain the cleaners for GM-intervened states. Informational — inert records, no lie.
4. **`clearExpirationEffects.js:497` `handleBreakConcentration` passes `brokenSpell` from the effect payload** — if a payload ever names a spell other than the caster's actual concentration, `cleanupBuffsByName`'s name-match misses and the aura lane's own filter still strips the owner's rows (the liveness gate is robust to this — verified in the state matrix). No action; noted for the expiration-lane owners.

## Net change summary

- `src/services/combat/concentration/concentrationService.js`: `clearAuraOfPurityBuffs` conditions-key clear gated on `!filtered.some(b => b.name === 'Aura of Purity')` (liveness) + census comment (the boundary trace, the lane-order finding, the producer shapes).
- `src/services/combat/concentration/cleanupConcentrationEffects.test.js`: T16 (two-caster control pin, both legs) + header map lines (T16 new, T9 note corrected) + T9 comment refreshed (expectation UNCHANGED).
- No data edits. No fence violations. No in-flight-lane touches. No subagents. Git read-only.
