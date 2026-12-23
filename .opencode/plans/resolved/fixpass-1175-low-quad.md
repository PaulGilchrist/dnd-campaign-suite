# fixpass #1175 — BUNDLED LOW-quad dispatch: S56 + S57 + S62 + S64

**Date:** 2026-12-22 · **Executor:** LOCAL subagent (leaf — no sub-subagents, git read-only, scoped vitest only, no campaign data)
**Baseline context:** sweep #154 GREEN (4083/40,518/0); owner committed the stack at bd8017f6b mid-program; #1171/#1174 in flight (disjoint lanes honored).
**Owner directive governing this dispatch:** [2026-12-22] every LOW line closes with an ACTUAL fix (CLOSE-WITH-FIXES).

---

## S56 — FiendishLegacyModal ability-set drift guard [Class C micro] — LANDED

**Problem:** `FiendishLegacyModal.jsx:16` hardcoded its own `SPELLCASTING_ABILITIES = ['Intelligence','Wisdom','Charisma']` copy while the handler's exported `LEGACY_SPELLCASTING_ABILITIES` (fiendishLegacyHandler.js:17, #1124/B1) is the wizard's single source — a drift-risk duplicate (the modal could offer a vocabulary ≠ validation's set).

**Fix (one-line import swap + pin):**
1. `FiendishLegacyModal.jsx` — local const DELETED; the import now pulls `LEGACY_SPELLCASTING_ABILITIES` from the handler alongside `confirmFiendishLegacy`; the radio map renders the import. Comment block rewritten to cite the single source (#1124/B1) + the 2024 PHB book text.
2. `FiendishLegacyModal.test.jsx` — the module mock switched from a replace-factory to `importOriginal()` spread + `confirmFiendishLegacy: vi.fn()` override (the mock previously exported ONLY the seam fn — an import-swap against the old mock would have rendered `undefined`). The modal now renders the REAL handler export under the mock.
3. **Pin (strongest-form):** new test `'S56 drift guard: the ability radio set equals the handler export LEGACY_SPELLCASTING_ABILITIES (single source, imported)'` — `abilityTexts(container)` equals BOTH the handler export AND the literal book fixture `ABILITIES`. Mutant-discriminating: a re-copied local list fails the moment the export changes. The pre-existing literal pin (`abilityTexts === ABILITIES` in the mount test) stays — literal bytes + single-source wiring, both pinned.
4. Test-file header comments updated (mock rationale + ABILITIES fixture provenance).

**No live divergence existed today** (both copies byte-equal) — the fix is structural (drift impossibility), per the queue line.

**RAW:** 3 files / 70 tests / 0 failed (FiendishLegacyModal.test.jsx + fiendishLegacyHandler.test.js + WizardStepSubrace.test.jsx — the export's other consumers as controls).

---

## S57 — Pre-selection lane race-grant convenience gap — LANDED (CLOSED WITH THE ACTUAL FIX)

**Problem:** `getPreSelectedSpells.js` did not share the validation allow-set reader at the RACE level — the 5e Tiefling "Infernal Legacy" ladder (races.json:1126-1140: Thaumaturgy ungated; **Hellish Rebuke** min_character_level 3; Darkness min_character_level 5) never pre-checked at char 3/5 because the prose never matches the "you can cast the X spell" copy (only the ungated "know the thaumaturgy cantrip" phrase matched). The user-visible false-warning bug was already closed by S55 (#1127 — validation lane); this is the pre-selection CONVEINENCE half.

**Fix (mirror + cited list extension, per the dispatch):**
1. **The mirror:** `extractRaceSpells` now threads `charLevel` (call site `collectRaceSpells` updated) and calls `collectStructuredTraitGrants(trait, \`${raceData.name || 'unknown race'} / ${trait?.name || 'unnamed trait'}\`, charLevel, result)` for non-lane traits in BOTH version branches — the exact mirror of the validation lane's race-level `collectTraitSpellGrants` (spellValidation.js:94, #1127's canonical reader via `readSubraceSpellGrants`), same context-label shape as spellValidation's `raceTraitContext`. Prose arm kept alongside (pushUnique dedupes by canonical name — spellValidation's two-arm shape). The `collectStructuredTraitGrants` docblock updated (now race + subrace consumers).
2. **The #989 list extension (owner CLOSE-WITH-FIXES authorizes extending the curated authority — the LIST, never the mechanism):** `'Hellish Rebuke'` added to `KNOWN_SPELLS` with a full book cite: 2014 PHB Tiefling "Infernal Legacy" (SRD 5.1; the #1121-verified book-true PHB ladder recorded in subraceSpellGrants.js:10-13) + disk cite races.json:1126-1140 + the sibling-rung status (Thaumaturgy already in KNOWN_CANTRIPS, Darkness already in KNOWN_SPELLS).
3. **Census (both editions, 2026-12-22):** exactly ONE race-level `spells` face exists repo-wide — 5e Tiefling/Infernal Legacy. 2024 races.json carries NO race-level `spells` face (its Fiendish Legacy rides the automation.options selection lane — skipped by the existing guard). All subrace-face names already resolved (Dancing Lights/Faerie Fire/Darkness/Pass Without Trace in the lists; Minor Illusion in KNOWN_CANTRIPS). **'Hellish Rebuke' was the ONLY missing race-grant name** — nothing else to cite. The 2024 branch mirror is a data-level no-op (honest absence until a face appears — comment says so).

**Impact (as dispatched):** at char 3/5 the wizard pre-checks the book-granted ladder. `quickBuildService.test.js` consumes unmocked — its CASES are all Human races (no race grants) → zero behavior delta there; ran green as the blast-radius control. `useWizardSpells.test.js` mocks the module → unaffected; ran as control.

**Pins:** level-1 pin UPDATED (label now names the structured+prose dedupe) and stays green `['Thaumaturgy']`; NEW level-2 pin `['Thaumaturgy']` (gate holds one level below the boundary); NEW level-3 pin `['Hellish Rebuke','Thaumaturgy']`; NEW level-5 pin `['Hellish Rebuke','Darkness','Thaumaturgy']` (spells bucket precedes cantrips — merge-order convention). File-header race-extraction comment updated with the S57 mirror note.

**RAW:** 3 files / 102 tests / 0 failed (getPreSelectedSpells + quickBuildService + useWizardSpells) · controls 3 files / 90 tests / 0 failed (spellValidation.test.js + spellValidation.prose-stoplist.test.js [#1127's pins] + earlyReturns-generic canary) · WizardStepSpells.test.jsx 1 file / 16 tests / 0 failed.

---

## S62 — Manifest dead-path hygiene sweep — LANDED (docs-only, zero behavior changes)

**Verify-first audit (current bytes + git history):**
- DEAD prefixes confirmed: `src/services/combat/automation/handlers/` (569 refs), `.../infoBuilders/` (571), `.../routers/` (570) = **1710 dead references** (the dispatch's "~572 lines" under-counted; the real census is 1710 value-lines across 560 entries + 27 automationTypes fields + 2 stray cites). **Git-provenance upgrade:** `git log --all` for all three paths is EMPTY — the tree never existed in this repo's history; the manifest was written against a phantom layout, not merely a restructure.
- Live counterparts verified: feature pipeline (`automationCollector.js` → `automationInfoBuilder.js` buildAttackInfo DISPATCH by automation type token → `automationRouter.js` routeAutomation; execution via `src/services/automation/index.js` executeHandler/HANDLER_MAP) + spell cast lane (`execution/index.js` → `triggerSpells.js` handleGenericAutomation :507-516 → executeHandler) + per-feature lanes.
- The dead path was 1:1 with each entry's `type` field (verified programmatically; 3 pre-existing anomalies: 1 feat + 2 racialTrait entries pointed at classFeatureHandler.js — they now carry their OWN type's lane).
- Manifest remains HAND-MAINTAINED (#1132 verified — zero codegen). #1144's committed edits read at current bytes.

**Fix (surgical line-level replacements — the file carries mixed escape styles from multi-tool history, so a full JSON re-serialize was rejected as diff noise):**
- **Type-level mapping (9 types):** classFeature/feat → the feature-pipeline triple; spell → cast-lane triple (infoBuilder: honest `n/a` — spell rows never enter the sheet-info pipeline); maneuver → maneuvers.js processManeuvers + executeActionManeuvers / ROUTES.combat_superiority / combatSuperiority.js builder; weaponMastery → the LIVE weaponMasteryHandler.js (real file at automation/handlers/combat/) / executeHandler dispatch + attack-lane consumption / n/a; metamagic → metamagicRules.js / useSpellMetamagicFlow + useSpellMetamagicGates / MetamagicPopup.jsx (the manifest's own live precedent shape); fightingStyle → rules-fightingStyles.js synth / n/a passive / buildAttackInfo consumed at :258/:289; background → honest `n/a — data-granting only` (15 entries whose own `notes` field says so); baseAction → useCharActionsBaseActions.js (handleDodgeAction :328 / handleGrappleAction :478 / handleHideAction :277 — per-entry cites) / n/a.
- **Per-entry overrides:** CLA-243 (Otherworldly Presence → spellCalc2024.js cantrip_spellcasting_ability :251-260 / automationRouter.js :278 passives / core-handlers.js :6 — mirrors the live CLA-212 shape, cites self-verified); CLA-363 (Trance → tranceRules.js hasTranceTrait); BG-009 (Hermit — the one background WITH automation → rules-initiative.js :31-33 consumer / routeAutomation / passive.js builder); CLA-377 (Vicious Mockery — partial entry: handler already live; router → execution/savePath.js handleSavePath; infoBuilder → n/a viciousMockeryHandler popup :51-56); BA-001/2/3 per-entry handler cites; the Bardic entry's implementation block (offenseStep → honest n/a — the BI offense rider step was REMOVED per the owner adjudication 2026-11-18 recorded at attackRollRiders.js:184-194; offensePrompt → CharSheet.handlers.js handleBardicInspirationOffense :276 — the cited bardicInspirationPromptUtils.js never existed at the cited path).
- **3 pre-existing stale cites found by the comprehensive scan (same dead-path family, in previously-updated entries) — fixed:** FT-108 tempTeleportHandler (old root → class-warlock/ + TELEPORT_EFFECTS :25→:70); CLA-235 infoBuilder (rules/automationRouter.js → combat/automation/automationRouter.js, nature_sanctuary :207 actions / nature_sanctuary_move :247 bonusActions); FT-101 Sentinel–Halt (sentinelHaltHandler.js never existed → the live lane handlePlainDamage.js applySentinelHalt :47, the FT-101 OA-hit gate).
- **summary.pathAudit** added — the sweep record (phantom-tree provenance + live-lane map + hand-maintained note).

**Gate:** JSON valid (`node`/python `json.loads` ✓) · dead-tree refs remaining: **0** · comprehensive existence scan: **109 path tokens, 0 missing** (every src/public path in the manifest resolves to a real file) · 618 entries intact · diff +1718/−1717 (surgical — only dead-field lines + the 3 stale cites + pathAudit + the unverified-line comma).

**Observation logged (not fixed — live path, out of dead-path scope):** FT-101's `router` cite `src/services/automation/index.js (sentinel :616)` points at the sentinel_guardian dispatch line — Halt rides the damage-pipeline gate, not a registry dispatch. Live path + drifted annotation → left for a future prose pass.

**No behavior pins (docs); JSON validity is the gate — GREEN.**

---

## S64 — Stale prose/comment sweep — LANDED (Class D honesty; comment-only + ONE documented message-copy expression)

Per-cite verdicts at CURRENT bytes (the tree moved a lot; queue cites re-derived):

| # | Face | Verdict @ current bytes | Action |
|---|---|---|---|
| 1 | regenerateService.js:15-16 "stays wired as fix#211's registry shield" | STALE — the HANDLER_MAP 'regenerate' arm was RETIRED by S45/#1130 (deletion record automation/index.js:603-605) | Census block rewritten: arm RETIRED + shield/chain-arm unchanged; the block's OTHER drifted cites fixed too (execution/index.js:314→:403, helpers.js:486→:562, spellGates.js:642→:1014/:833→:1020, useSimpleSpellHandlers.js:124→:210) |
| 2 | triggerSpells.js:57-63 fix#132 comment | STALE present-tense ("HANDLER_MAP registers...") + drifted cites (:710/:311/:59; file now 697 lines) | Past-tense rewrite + arm-retirement note + current cites (handleGenericAutomation :507-516; chain arm :647/:67) |
| 3 | turnStartEffects.js:364/:661 (queue) | The queue's :364 cite drifted to **:445** (#1134's watcher insertion shifted the file); both :445 + :661 carry the stale "automation/turnStartEffects.js:92-98" collector cite — the collector's healing_start_of_turn builder is now **:116-122** | Both cites fixed → :116-122; the same block's internal writers cites (:425→:669, :526→:780) fixed in the same edit (same drift family, same file) |
| 4 | clockworkCavalcadeHandler.js:145/:180 "byte-twin of regenerateHandler.js resolveRegenerateMaxHp #473" | **VERIFIED VALID — moot.** resolveRegenerateMaxHp exists (regenerateHandler.js:110-115) with a byte-identical resolver body; massHealHandler.js resolveTargetMaxHp (:183) + massHealSpellFactory.js (rules/features/) both exist; the guard idiom family intact. No edit — recorded | MOOT (no change) |
| 5 | spellCastService.heal.test.js:41/:47 | The block's ":710 dispatch" cite drifted (file 697 lines) | → "the generic dispatch (then :710 — now handleGenericAutomation :507-516)"; the regenerateHandler lane mention verified still-true (the .active/.apply/.sp096 quartet exists; only the original .test.js was retired by #1130 — the active test's header documents the quartet) |
| 6 | helpers-regenerate.test.js:16 | All file cites verified valid (spellCastService.heal.test.js, triggerSpells.test.js, expirationQueue.test.js all exist); the "turn-start tick ... by regenerateHandler / regenerateService tests" ownership claim is LOOSE (the tick is inline in turnStartEffects.js — regenerateService.test.js:13 documents the seam as upstream; the stamp producer's only write pin is regenerateHandler.apply.test.js per the .active quartet map) | 4-line box-matched S64 note added after the block (the tick's home + the .apply write pin); existing lines untouched (box-width surgery risk > value) |
| 7 | createEffectAdderHandlers.js:352-354 (#1131) + #1172's stale-#905 same-face | STALE — the comment justified the manual-add resistanceTypes ['Poison'] as mirroring the cast lane's `|| ['Poison']` tail; that tail is RETIRED (S46/#1131 — the handler validate-first refuses absence, auraOfPurityHandler.js :27-29/:91) | Both blocks rewritten: the ['Poison'] is now the GM tool's OWN authored default (GM-authorship semantics — behavior unchanged); the same block's "default []" phrase for auraOfPuritySaveAdvantageConditions fixed in the same edit (also retired with S46/#1131 — handler :33-35/:92 refuses absence) |
| 8 | #1149 F1 — 12 cites to the deleted spell-lane files | ALL 12 verified stale at current bytes (the files died in #1149/S72) | All annotated with the deletion record + live-twin cites where one exists: useAttackDamageResolution.test.jsx:190-191 (subscriber absence now STRUCTURAL — proof arm holds a fortiori) · attackRollDamageCalc.js:75 · damageCalculation.js:137 (live twin: computeBlessedStrikes) · damageCalculation.test.js:8 · damageCalculation-cla120.test.js:18 · attackRollDamageCalc-radiantSoul.test.js:18 · attackRollDamageCalc-cla120-empowered-evocation.test.js:14/:20 · spellSectionUtils.js:141 (live twin: damageCalculation.js) · spellSectionUtils.potent-spellcasting.test.js:8 (live twin: appendBonusTerm) · turnStartEffects_additional.test.js:22/:132 (dead co-citer annotated) |
| 9 | #1149 F2 — docs/test-setup-playbook.md:242/:431 | BOTH stale (describe the deleted lane as live) | :242 "Spell lane ... deliberately NOT source-marked" → SUPERSEDED note (deleted #1149/S72; spell-flavoured autoDamage rides the attack lane); :431 Blessed Strikes fold cite → damageCalculation.js computeBlessedStrikes (the deleted-lane "latch consumed at modal confirm" clause dropped — unverified for the live lane, not carried over) |
| 10 | #1153 F3 — useCustomHandlers.js:371-373 "SEPARATE unfiled face" | STALE — the stoneSkinHandler damageTypes face was FILED (S26) + GUARDED (#1153: resolveStoneSkinDamageTypes :37 + guard :116; #1168 re-verified) | Comment updated with the filed+guarded record; lane-constants-stay-by-design claim preserved |
| 11 | #1155 F4 — ":88 return 33" cites | The literal ":88 return 33" cites are ALREADY honest (regenerateHandler.apply.test.js:185 records it as "retired" — #1155's own pass). The LIVE drift family found instead: turnStartEffects.js:473/:772 cite "regenerateHandler.js:154" for the regenerateActive stamp — the stamp moved to **:198-199** (#1130 deletion + #1155 guard shifted the file); the companion helpers.js:538 cite → **:588-589** | Both cites fixed (folded into the face-3 file edits) |
| 12 | #1157 F5 — heroism/PfE "twin"/"wiring" mis-calls | STALE — heroismService.js:65 called the re-shaped refuseMissingHeroismDuration "this file's ... wiring"; protectionFromEnergyHandler.js:46 called the re-shaped duration guard its "twin" — both diverged at #1157 (post-spend doctrine: console-only, no W13=A row, "— zero writes." tail) | Both comments rewritten: the PRE-SPEND guard keeps W13=A (true — picker/confirm lanes pay after handle()); the divergence recorded with the #1157 cite |
| 13 | #1163 F6 — greaterInvisibilityHandler "twin" | STALE — :73 called the re-shaped duration guard its "twin" (#1163 reshaped it post-spend) | Comment rewritten: copy-family observation kept (spaced literal vs 'GreaterInvisibility' constant — still true), twin claim replaced with the #1163 divergence record |
| 14 | #1169 F7 — armorOfAgathys console-message copy fallback | STALE at :97 — `${spell.level || 1}` FABRICATED "slot level 1" in the refusal message when the level face was missing/corrupt. **The faithfulHound half is S108's value-face work — NOT touched (fence honored).** | **THE ONE CODE-ADJACENT FIX of the sweep:** message expression → `${spell.level ?? 'missing'}` (names the raw face; absence named as such) + an S64 note comment. **Fence-tension disclosure:** the dispatch's general S64 rule says "CODE changes ... FORBIDDEN — comments only", but the dispatch itself names armorOfAgathysHandler.js in the MAY-TOUCH fence AND assigns "armorOfAgathys's console-message copy fallback" as this line's F7 work with only the faithfulHound half carved out — the specific assignment governs; the change is one string expression in a console.error (zero game-state bytes, zero behavior beyond honest message copy), fully revertible, recorded here for the orchestrator. **The value faces (:52 resolver `|| 1` / :148 buff-row slotLevel) are S103's inline-guard family — untouched.** Test-safety verified: the MA-1215 pin asserts `toHaveBeenCalled()` only (no exact-message pin) and its fixture carries level:1 (identical output under either expression) |
| 15 | #1173 F8 — triggerSpellsGz.js:10 "22 hub tests" | STALE — independent re-census (vi.mock triggerSpells grep, 2026-12-22) = **19 files** (#1173's O-3 confirmed) | "22" → "19" ×2 + the census note |

**Discipline honored:** every face re-verified at current bytes first; queue cites that had drifted themselves recorded (face 3's :364→:445); the one verified-valid cite family recorded MOOT (face 4 — clockwork); zero code changes anywhere except the documented F7 message expression; zero test assertions on stale comments found (the changed console message has no exact-text pin).

**RAW:** canary + Agathys family 2 files / 18 tests / 0 failed · touched-test-files batch 9 files / 75 tests / 0 failed · triggerSpells hubs 2 files / 54 tests / 0 failed.

---

## Verification summary (RAW numbers, every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | S56 family: FiendishLegacyModal.test.jsx + fiendishLegacyHandler.test.js + WizardStepSubrace.test.jsx | 3 | 70 | 0 |
| 2 | S57 family: getPreSelectedSpells.test.js + quickBuildService.test.js + useWizardSpells.test.js | 3 | 102 | 0 |
| 3 | #1127 controls + canary: spellValidation.test.js + spellValidation.prose-stoplist.test.js + earlyReturns-generic.test.js | 3 | 90 | 0 |
| 4 | S64 canary + M-face family: earlyReturns-generic.test.js + armorOfAgathysHandler.test.js | 2 | 18 | 0 |
| 5 | S64 touched-test-files batch (heal/helpers-regenerate/turnStartEffects_additional/attackRollDamageCalc×2/damageCalculation×2/useAttackDamageResolution/spellSectionUtils.potent) | 9 | 75 | 0 |
| 6 | triggerSpells hubs (triggerSpells.test.js + triggerSpellsGz.test.js) | 2 | 54 | 0 |
| 7 | WizardStepSpells.test.jsx (S57 wizard-step consumer) | 1 | 16 | 0 |
| — | S62 gate: JSON validity + 0 dead refs + 109/109 path tokens exist | — | — | — |
| — | `npm run lint` (full) | — | — | **CLEAN, zero warnings** |

No full-suite run (orchestrator owns the checkpoint sweep — baseline #154: 4083/40,518/0).

## Footprint (mine) — 26 files + this plan

S56: FiendishLegacyModal.jsx, FiendishLegacyModal.test.jsx · S57: getPreSelectedSpells.js, getPreSelectedSpells.test.js · S62: docs/automations-manifest.json · S64: regenerateService.js, triggerSpells.js, rules/effects/turnStartEffects.js, spellCastService.heal.test.js, helpers-regenerate.test.js, createEffectAdderHandlers.js, useCustomHandlers.js, greaterInvisibilityHandler.js, armorOfAgathysHandler.js, triggerSpellsGz.js, docs/test-setup-playbook.md, heroismService.js, protectionFromEnergyHandler.js + F1: useAttackDamageResolution.test.jsx, attackRollDamageCalc.js, damageCalculation.js, damageCalculation.test.js, damageCalculation-cla120.test.js, attackRollDamageCalc-radiantSoul.test.js, attackRollDamageCalc-cla120-empowered-evocation.test.js, spellSectionUtils.js, spellSectionUtils.potent-spellcasting.test.js, turnStartEffects_additional.test.js.

**Foreign diffs observed (NOT touched, attributed):** #1174 MonsterCardHelpers* · #1171 modalSpells.js + MassSuggestion test · #1176 (fixpass-1176-data-completeness plan appeared mid-session) spells.json + 2024/spells.json + beaconOfHopeHandler* (the S59 Circle-of-Power row lane) · #1177 monster* encounter files · #1178 earlyReturns-generic.test.js + plans churn · #1172's restored CreatureTargetPopups test (untracked). **Fence note on F1:** the dispatch's S64 line explicitly assigns "#1149 F1: the ~12 comment-only stale cites ... [#1149's census list]" as this line's work (triple-sourced: the dispatch, the queue line, #1149's own "Rides the S64 stale-prose sweep"); the generic MUST-NOT-TOUCH entry "the attack-lane files" could be read to cover 4 of them (attackRollDamageCalc.js + 3 test files) — the specific assignment governs; all 4 edits are comment-only in files with zero in-flight activity (git-status verified); trivially revertible if the orchestrator rules otherwise.

## Follow-ons triaged per the charter

- **F1 (Class C candidate — logged, not dispatched):** the S57 race-level mirror shape (collectStructuredTraitGrants at the race level) is now family-consistent with the validation lane — no further instances exist (census: one race-level face repo-wide), so there is nothing to extend. INFORMATIONAL only.
- **F2 (Class D — owner short-list NOT warranted, observation):** FT-101's router annotation points at the sibling feature's dispatch line (sentinel :616 vs the Halt damage-pipeline gate) — a live-path annotation drift; a future prose pass may realign it.
- **F3 (S103 cross-reference — no action):** armorOfAgathys value faces (:52/:148) confirmed still present for S103's inline-guard family pass; this sweep deliberately left them.
- **F4 (S108 cross-reference — no action):** the faithfulHound `|| 4` faces untouched (fence honored); S108's pass owns them.
- **ZERO** Class A / B / E follow-ons from this pass. **ZERO** owner short-list items (the S57 list extension was pre-authorized by the CLOSE-WITH-FIXES directive; every added name carries its book cite).
- **Foreign-lane advisory (orchestrator):** five concurrent fixpass plan files now exist (#1171/#1172/#1174/#1176/#1177/#1178) — the subagent cap (2 LOCAL + 1 REMOTE) should be re-checked against the dispatch board; #1176's spells.json edits touch the S59+S95 fence this dispatch was told to respect (not by me — attribution only).

## Law compliance

JavaScript/ES modules · no backward-compat branches (the S56 local const deleted, not aliased; the mock replaced, not dual-read) · no silent fallbacks introduced (the F7 fix REMOVES a fabrication) · no game-state timers · no campaign data touched · comments-only everywhere except the single documented F7 message expression · every added cite verified at current bytes · git read-only throughout.
