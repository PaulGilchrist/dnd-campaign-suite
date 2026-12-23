# fixpass #1278 — #1273 Honesty + Dead-Code Cleanup (S250 line)

**Queue line:** S250 · **Fixpass:** #1278 · **Date:** 2026-12-23
**Executor:** LEAF (no subagents) · **Git:** READ-ONLY honored (working-tree deletions only, uncommitted) · **Campaign:** none touched
**Baseline:** #1273's just-landed triggerSpells.js/index.js edits (current bytes verified by content-grep before every edit)
**Source:** `.opencode/plans/fixpass-1273-rider-divergences.md` (F3 incidental / F6 family note / F8 cascade)

**Verdicts: (a) FIXED (Class D log-honesty) · (b) DELETED ×2 (Class C dead twins) · (c) DELETED ×4 triggers / 3 files / 4 test files (Class E orphans) — with ONE fence-extension adjudication (aoeHealingSpecial.test.js, standing-rule self-adjudication, precedent chain recorded below).**

---

## FACE (a) — dominateHandler.js:123 log-honesty → **FIXED**

### Book-verify (both editions, at current bytes — the app's own rows are the canonical book text per Data Authority)

The re-save clause IS in both editions (#1273 F3 verified; re-verified this pass):
- **5e** (spells.json:3259/:3297/:3350 — the three dominate rows): *"Each time the target takes damage, it makes a new wisdom saving throw against the spell. If the saving throw succeeds, the spell ends."*
- **2024** (2024/spells.json:4119/:4154/:4190): *"Whenever the target takes damage, it repeats the save, ending the spell on itself on a success."*
- The telepathic-link + command-link sentences in the note are **book-true** in both editions (2024: "You have a telepathic link ... issue commands to the target (no action required)"; 5e: same substance) — NOT touched (the dispatch scoped this face to the TWO fabricated claims only).

### The two fabricated claims (confirmed at current bytes)

1. *"regards them as a friendly acquaintance"* — this is the **CHARM-family** book text (the 5e Charm Person row, spells.json:1323: "The charmed creature regards you as a friendly acquaintance"), **absent from every Dominate row in both editions**. It was borrowed into the dominate handler by git 7945c6825 with no ruling.
2. *"The spell ends if ${caster} or allies deal damage to the target"* — the books require **damage + a successful WIS save**; damage alone never ends the spell. (The note's own second disjunct — "when the target takes damage and succeeds on a WIS save" — was already book-true.)

### Fix (landed)

- `dominateHandler.js:123` → note rewritten: fabricated clause (1) removed ("...is Charmed by ${casterName}." ends the first sentence), fabricated clause (2) removed (only the book-true damage-then-save ender survives: "The spell ends when the target takes damage and succeeds on a WIS save."). Provenance comment added above the addEntry (house style; both editions' clause text quoted).
- The fix is shared correctly across all 3 dominate spells (Person/Beast/Monster) — the handler + note are one shared lane; no per-spell divergence exists in the note.
- `dominateHandler.beast.test.js:467` — the single verbatim note pin migrated to the corrected string (grep confirms it was the ONLY note pin in the dominate family: monster/person/restore-balance tests pin the :150 popup description — unchanged — and the dominate *service* tests contain no note references).
- The :150 popup description ("The spell ends if concentration is lost." + sweep copy) is untouched — out of this face's scope, not flagged by #1273.

---

## FACE (b) — PFE/PfP dead-twin legs → **DELETED ×2 (Class C family extension)**

### Deletion trace (100%-sure bar, every leg verified at current bytes this pass)

Identical shape to #1273's F6 Resistance deletion, leg for leg:

1. **Every production PFE/PfP shape carries automation → consumed EARLIER by the generic-automation arm** (index.js:1187 handleGenericAutomation runs in the early chain, BEFORE runNoDamagePath at :1238 — order verified this pass):
   - Disk rows (all four, automation.type present, NO effects.fail/success):
     - 5e PFE "Protection From Energy" (capital F — spells.json:8368-8410, automation :8396-8409, type `protection_from_energy`)
     - 5e PfP spells.json:8455-8487 (automation :8481-8486, type `protection_from_poison`)
     - 2024 PFE 2024/spells.json:10559-10603 (automation :10589-10602; `damage: null`, `attack_type: null` :10576-77)
     - 2024 PfP 2024/spells.json:10653-10690 (automation :10684-10689; `damage: null`, `attack_type: null` :10670-71)
   - Neither name is in SERVICE_HANDLED_SPELLS (triggerSpells.js:37-66 — verified this pass).
   - Spellbook rows are full disk clones (#1273 F6 trace) → the generic arm dispatches them to the LIVE handlers (automation/index.js:102-103/584/586 HANDLER_MAP → protectionFromEnergyHandler/protectionFromPoisonHandler — the live lane, untouched) and returns `{handled:true}`.
2. **The only shape that ever reached the legs is automation-free, and it produced NOTHING:** the legs built `automation: spell.automation ?? {}` → for a lightweight `{name, level, baseLevel}` payload that is `{}` → `executeHandler` → `resolveHandler({})` → `HANDLER_MAP[undefined]` → `null` — pure no-op swallow (the fix#121(c) retired-leg shape exactly).
3. **The lightweight producer is unreachable for both in production:** the only automation-free producer is `castNoSpellAttack` (useActionSpellMetamagic.js, called only when `!spell`); the path to it is gated by CharActions.jsx `handleActionSpellDamageClick` — **:267 `isSpellAtk && spell.saveDc`** or **:269 `resolvedDamage`** (both verified at current bytes this pass). PFE/PfP are Touch buffs: no damage, no saveDc, not spell attacks (disk rows verified above) → never reach `castNoSpellAttack`. The gate is name-blind — #1273's F6 trace applies verbatim.
4. **The LIVE lane is separate:** the generic arm's HANDLER_MAP dispatch to the two buff handlers (above) — untouched by this deletion.

### Deletion (landed)

- `triggerSpells.js`: deleted `handleProtectionFromEnergy` + `handleProtectionFromPoison` fns + both export entries (clean deletion — #1273's idiom: no tombstone in code; provenance lives here + in the test pins).
- `execution/index.js`: removed both names from the :33 import; deleted the `protectionOutcome` runTriggerChain block (old :519-523) — the no-damage tail now flows generic-heal gate → RemoveCurse → dispel fallback → `{handled:false}`. `swallow`/`executeHandler` remain used elsewhere (grep-verified). Fixed the one stale comment reference to `protectionOutcome` in the RemoveCurse leg's fix#358 comment (:526-528 era).

### Pin handling (mirrors #1273 §3a/§3b exactly)

- `earlyReturns-noDamage-healing.test.js`: `TAIL_ARMS` dropped PFE/PfP → `[mockRemoveCurse]`; `RETIRED_TAIL_LEGS` extended → `[mockResistance, mockProtectionFromEnergy, mockProtectionFromPoison]` with full provenance comment; PFE/PfP tail rows DELETED; RemoveCurse row's `before`/`order` updated (PFE/PfP dropped — they never run), `after: [mockResistance]` kept (#1273's shipped shape); unused `posBuff` helper in that describe removed; header (tail-arm text + hijack disposition) + describe title updated. **Factory keys `handleProtectionFromEnergy`/`handleProtectionFromPoison`/`handleResistance` KEPT (:259-261) — the landmine stays a valid regression guard** (re-adding a leg re-wires the mock → `times(0)` trips). The fix#121(c) fall-through census (`TAIL_ARMS` ×1) stays green with RemoveCurse as the sole declined tail arm.
- `spellCastService.noformula-utility.test.js`: PFE (2024-only ruleset) + PfP (both) ROWS routing entries DELETED (Class E migration — the #1273 Resistance precedent); **`AUDIT_NAMES` KEEPS both names** with a provenance comment so the S1/S2 disk-fate census still audits the disk rows (5e PFE classifies `'absent'` — the 5e disk name is byte-exact "Protection From Energy", capital F; 2024 PFE + both PfP = `'strip'` — S1 expected map untouched, GREEN). Header + describe title updated ("/protection-from-energy/poison", "/protections" dropped).
- **Untouched per #1273 §3c/§3d precedent (inert, documented):** ~16 hub-test factories carry inert `handleProtectionFromEnergy:`/`handleProtectionFromPoison:` keys (self-contained module replacement — index.js no longer imports the names); `earlyReturns-noDamage.test.js:411` DOWNSTREAM list + `:524` not-called assertion stays GREEN trivially-true (same as the #1273 handleResistance precedent); `earlyReturns-noDamage.arm-reachability.census.test.js` self-contained factory name-lists + `index.magicalAmbushTransport.test.js` factory — inert, unedited; `blockChecks.cantrip-lane.test.js` declined() keys — inert.

---

## FACE (c) — 4 orphaned service triggers → **DELETED (Class E cascade)**

### Deletion trace (100%-sure bar — exhaustive importer census at current bytes)

Precise static-import grep (`from '...(massSuggestion|massHealingWord|prayerOfHealing|hypnoticPattern)Service.js'`) + dynamic-import grep + barrel check (NO features barrel exists) over the WHOLE repo:

| Trigger | Production importers | Verdict |
|---|---|---|
| `triggerHypnoticPattern` | **ZERO** (only: its own test, `spellCastService.special.test.js:142` which imports the **vi.mock factory surface** — the factory keeps providing it; `createCreatureHandlers.sp069.test.js:18` imports the LIVE `breakHypnoticPatternOnDamage`, not the trigger) | ORPHAN → deleted |
| `triggerMassSuggestion` | **ZERO** (live producer is `modalSpells.handleMassSuggestion` — #1273 F8 verified self-contained) | ORPHAN → file deleted |
| `triggerMassHealingWord` | **ZERO** (live lane: generic arm → massHealUtils factory — fix#121(c)) | ORPHAN → file deleted |
| `triggerPrayerOfHealing` | **ZERO** (live lane: same massHealUtils/prayerOfHealingHandler lane) | ORPHAN → file deleted |
| `triggerConfusion` | **LIVE** — index.js:23 import + :1169/:1172 early-chain + modalSpells.js (dispatch note honored: NOT touched) | kept |

The ONLY non-test references to all four were the #1273-deleted triggerSpells.js forwarders + their imports — the exact orphan condition #1273 F8 recorded.

### Deletion (landed)

- `hypnoticPatternService.js`: `triggerHypnoticPattern` fn + the now-unused `executeHandler` import DELETED. **File STAYS** — the live `breakHypnoticPatternOnDamage` export (SP-069 damage-break; consumers verified live: `applyDamage.js:18/:902` + `createCreatureHandlers.js:17/:364`, both current-bytes verified).
- `massSuggestionService.js` — DELETED (sole export was the dead trigger; only import was executeHandler).
- `massHealingWordService.js` — DELETED (sole export was the dead trigger). `massHealSpellFactory.js` STAYS — live consumer `massCureWoundsService.js:32` verified (factory coverage survives via massCureWoundsService.test.js — GREEN).
- `prayerOfHealingService.js` — DELETED (sole export was the dead trigger). `prayerOfHealingLatch.js` STAYS — live consumer `massHealUtils.js:8` verified.
- Test files DELETED (they tested ONLY the deleted functions — honest pin handling; every live lane keeps its own suite, all GREEN): `massSuggestionService.test.js`, `massHealingWordService.test.js`, `prayerOfHealingService.test.js`, `prayerOfHealingService.results.test.js`.
- `hypnoticPatternService.test.js` — MIGRATED (rewritten): the `triggerHypnoticPattern (PRODUCER)` describe (T1-T9) + its imports/mocks/constants DELETED; the `breakHypnoticPatternOnDamage` describe (B1-B3) kept byte-stable; header rewritten with the deletion provenance + corrected caller-evidence line refs. This also **resolves #1273 follow-on #2** (the stale-comment test headers): 3 of the 4 stale service-test files are deleted, the 4th (hypnoticPatternService.test.js) is rewritten.

### ⚠ Fence-extension adjudication — `aoeHealingSpecial.test.js` (standing-rule self-adjudication)

**The breaker (found by scoped verification, captured RAW):** after the file deletions, `aoeHealingSpecial.test.js` FAILED at transform time — `Error: Failed to resolve import "../../../features/prayerOfHealingService.js" ... Does the file exist?` (vite:import-analysis). Its :203-204 **dynamic imports** of the deleted modules are REAL imports Vite must resolve — categorically different from the inert vi.mock factory keys #1273 §3d left untouched. (The vi.mock REGISTRATION itself is proven inert-safe: vitest's mocker falls back to unresolved ids for unresolvable mock paths without throwing — `node_modules/vitest/dist/chunks/index.C7Nn66Gy.js:78-92` "could not resolve id, fallback to unresolved values"; the 6 other hub tests mocking deleted modules passed untouched.)

**Adjudication (BOOK > DATA > CODE + landed doctrine, per the 2026-12-23 standing rule):**
1. The Class E charter + this dispatch require the orphan deletion — the trace is 100%-sure; the deletion is not the question.
2. Precedent chain for migrating hub-test pins when a deletion forces it: **#1273 §3a** migrated `earlyReturns-noDamage-healing.test.js` (a hub test) as the canonical "honest pin handling" execution for the Resistance deletion — and this dispatch says "REUSE #1273's deletion idioms exactly [... honest pin handling]"; **fix#294** purged the fearService mock entries from hub tests when that module was deleted (hexEffects "mocks PURGED: dead-module hunt" + noformula-modals "Inert entries ... were removed" comments).
3. The fence's protective purpose is the in-flight lanes (#1276 rayOfEnfeeblementHandler.js, #1277 spellCalc.js + race/counter) — aoeHealingSpecial.test.js collides with NONE of them (disjoint).
4. The alternative (keeping empty shell modules to satisfy the dynamic imports) would ship dead-code debris against the charter + no-legacy policy.

**Minimal migration (landed):** deleted the 2 vi.mock lines (old :169-170) + the 2 dynamic imports (old :203-204); the :517 hijack-census test keeps its LIVE face (generic-arm consumption envelope, no-dice, undefined result — all still asserted) and loses only the `featureTrigger` not-called landmine (the module deletion IS the landmine now — nothing remains that could dispatch it); provenance comment added. Suite GREEN post-migration (batch 3b).

---

## Pins + mutant evidence

- **Deletion clean (grep, post-edit):** ZERO production references to all 6 deleted symbols (`handleProtectionFromEnergy`/`handleProtectionFromPoison` legs, `triggerHypnoticPattern`, `triggerMassSuggestion`, `triggerMassHealingWord`, `triggerPrayerOfHealing`). Remaining references are ONLY: inert vi.mock factory keys (~9 hub files — all proven GREEN untouched), `special.test.js` mock-surface import (:142 — factory provides the symbol; :265 dead-span-twin not-called pin GREEN trivially-true, #1266 control unedited), plan/record docs, and one stale comment (`hypnoticPatternHandler.test.js:19` — out of fence, follow-on).
- **Healing-test landmine (structural, #1273-identical):** factory keys :259-261 kept + mock refs :315-316 + `RETIRED_TAIL_LEGS` loop :474 — re-adding ANY of the 3 retired legs re-wires its mock and trips `times(0)` on every row.
- **noformula-utility S1/S2 disk-fate census GREEN** with AUDIT_NAMES retaining both Protection names (strip-class; 5e PFE 'absent' capital-F byte honesty pinned in the provenance comment).
- **#1273 landed pins GREEN:** healing-test migration census (TAIL_ARMS×1 fall-through), arm-reachability census (`ts.handleResistance` :459 pin — untouched), noformula-utility S1-S5.
- **aoeHealingSpecial census:** live consumption face kept (executeHandler envelope identity + no dice + undefined); the deleted-module landmine face removed WITH the modules (recorded above).
- **Live-lane suites all GREEN** (batch 3b): massHealingWordHandler.confirm, prayerOfHealingHandler, massSuggestionHandler(+rejections), hypnoticPatternHandler, applyDamage.hypnotic-break, createCreatureHandlers.sp069, massCureWoundsService (factory consumer), restRules-longRest.sp091-prayer-latch (latch consumer).

## RAW vitest numbers (scoped — never the full suite)

| Batch | Scope | Files | Result |
|---|---|---|---|
| 1 | edited files + Dominate family (beast/monster/person/restore-balance) | 7 | **75 passed** |
| 2 | Resistance/PFE/PfP family + #1273 pins (earlyReturns-noDamage, census, modal, magicalAmbushTransport, noformula-services/modals) | 6 | **102 passed** |
| 2b | triggerSpells gate family (triggerSpells, metaCtx, removeCurse, transport, tasha, Gz) | 6 | **81 passed** |
| 3 | hub tests mocking deleted services (PRE-aoeHealingSpecial-fix) | 7 | 6 passed (22 tests) + **1 FAILED** — aoeHealingSpecial transform error (captured RAW above, then adjudicated + migrated) |
| 3b | aoeHealingSpecial post-migration + aoeSpells + 9 live-lane suites | 11 | **111 passed** |
| 4 | inert factory-key neighbors (cantrip-lane, spellStats, cla389, early-resolutions, block-checks, compelledDuelExpiry, castEventSource, castRowTargetName, genericHealFortified, generic-metaCtx, genericHealMonsterBoardRow, attackLane-cast-row-count) | 12 | **66 passed** |

**ESLint `--max-warnings 0`:** all 9 edited files (incl. aoeHealingSpecial.test.js) — **EXIT 0, zero warnings**.

47 unique test files exercised; every batch green post-migration.

## Files touched this pass (9 edited + 7 deleted — all uncommitted, git READ-ONLY honored)

1. `src/services/automation/handlers/spells/dominateHandler.js` (note + provenance comment)
2. `src/services/automation/handlers/spells/dominateHandler.beast.test.js` (note pin)
3. `src/services/rules/spells/spellCastService/execution/triggerSpells.js` (−2 fns −2 exports)
4. `src/services/rules/spells/spellCastService/execution/index.js` (−2 imports −chain block −stale comment ref)
5. `src/services/rules/spells/spellCastService/execution/earlyReturns-noDamage-healing.test.js` (Class C migration)
6. `src/services/rules/spells/spellCastService.noformula-utility.test.js` (Class E row migration + AUDIT_NAMES)
7. `src/services/rules/features/hypnoticPatternService.js` (−trigger −import)
8. `src/services/rules/features/hypnoticPatternService.test.js` (rewritten — break lane only)
9. `src/services/rules/spells/spellCastService/execution/aoeHealingSpecial.test.js` (fence-extension adjudication — minimal breaker migration)
10-16. DELETED: `massSuggestionService.js`, `massHealingWordService.js`, `prayerOfHealingService.js` + their 4 test files.

**No data rows edited. No campaign/server interaction. No timers added. In-flight lanes untouched (#1276 rayOfEnfeeblementHandler.js, #1277 spellCalc.js/race-counter).**

## Follow-ons (recorded, NOT actioned — out of fence)

1. **Inert factory-key cleanup sweep** (~2 future-pass items): the vi.mock factory keys for deleted modules in ~9 hub test files (noformula-utility:135-136/146/151, noformula-modals:138-139/171-172, noformula-services:113/118/140-141, special:121, hexEffects:130-136, powerWordHeal:135-140, featureTriggers:138/143/169-170, aoeSpells:151-152/183-184, aoeHealingSpecial:137-138) + the ~19 inert `handleResistance`/`handleProtectionFromEnergy`/`handleProtectionFromPoison` factory keys (#1273 §3d) — all inert, all GREEN, cleanup-only.
2. **Stale comment:** `hypnoticPatternHandler.test.js:19` still names "triggerHypnoticPattern dispatch" — out of fence (live handler test).
3. **`special.test.js` dead-span-twin pins** (:229/:265 + :142 mock-surface import) — #1266 control, GREEN trivially-true; a future control-sweep may retire them.
4. **Class D observation (INFORMATIONAL, unverified — future candidate):** `animalFriendshipHandler.js:62/:232` notes carry "deal damage"/"friendly acquaintance" phrasing — the Animal-Friendship book text was NOT verified this pass (out of fence/scope). `charmSpellUtils.js:127` matches the 5e Charm Person row (spells.json:1323) — book-true for the charm family, no action.
5. **#1273 follow-ons unchanged:** F1 Holy Aura 2014 third-party clock + F2 Sleet Storm 2014 CON-save (owner short-list), #1264 data rows (owner-ruling gated).