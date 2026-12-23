# Fixpass #1144 — S77: Warrior-of-the-Elements lineage, data + implementation book-honest pass (SESSION 35, REMOTE)

**Owner ruling (#9, 2026-12-22): "CHANGE DATA AND IMPLEMENTATION TO BE BOOK HONEST"** — the full
lineage pass: verify the book feature table; correct the data (the fabricated lv6 'Stride of the
Elements' row; the lv17 'Destructive Stride' standalone duplicate reconciled); align the
implementation; the double-dip census folds in; the manifest CLA-111/CLA-405 refresh rides with it.
Sequenced after B3 (#1137 LANDED — its per-hit implementation is part of the book-true end-state).

## 1. BOOK VERIFICATION (multi-source, 2024-12-22)

The 2024 PHB Warrior of the Elements feature table (queue cites pp.106-107), verified against
SEVEN independent sources — dnd2024.wikidot (full page fetched, "Source: Player's Handbook"),
aidedd.org/en/monk-2024, olddungeonmaster 5.5 PHB review, rpgbot 2024 subclass guide, pocketdm,
gameland, wastedwizardgames (+ dndbeyond post, justroll, dicewilldecide, enworld, scribd PHB scan):

| Level | Book feature | Book text (dnd2024.wikidot, verbatim) |
|---|---|---|
| 3 | **Elemental Attunement** | "At the start of your turn, you can expend 1 Focus Point to imbue yourself with elemental energy. The energy lasts for 10 minutes or until you have the Incapacitated condition. … **Reach.** … **Elemental Strikes.** …" (B2/B3 territory — READ-ONLY; disk row byte-matches) |
| 3 | **Manipulate Elements** | "You know the Elementalism spell. Wisdom is your spellcasting ability for it." (disk row condensed — substance true) |
| 6 | **Elemental Burst** | "As a Magic action, you can expend 2 Focus Points to cause elemental energy to burst in a 20-foot-radius Sphere centered on a point within 120 feet of yourself. Choose a damage type: Acid, Cold, Fire, Lightning, or Thunder. Each creature in the Sphere must make a Dexterity saving throw. On a failed save, a creature takes damage of the chosen type equal to three rolls of your Martial Arts die. On a successful save, a creature takes half as much damage." (disk row byte-matches) |
| 11 | **Stride of the Elements** | "While your Elemental Attunement is active, you also have a Fly Speed and a Swim Speed equal to your Speed." (disk row condensed — substance true) |
| 17 | **Elemental Epitome** | "While your Elemental Attunement is active, you also gain the following benefits. **Damage Resistance.** … **Destructive Stride.** When you use your Step of the Wind, your Speed increases by 20 feet until the end of the turn. For that duration, any creature of your choice takes damage equal to one roll of your Martial Arts die when you enter a space within 5 feet of it. The damage type is your choice of Acid, Cold, Fire, Lightning, or Thunder. A creature can take this damage only once per turn. **Empowered Strikes.** …" (disk row carries ALL THREE bullets VERBATIM) |

**NO source grants a lv6 'Stride of the Elements'** — the lv6 slot is Elemental Burst unanimously.
**NO source grants a standalone lv17 'Destructive Stride' feature** — it is a bullet INSIDE
Elemental Epitome unanimously.

**Provenance (git, read-only):** the ORIGINAL 2024 data import (`65513839d "Add 2024 data"`)
carried EXACTLY the book table — 5 features (EA/Manipulate/Burst/Stride-lv11/Epitome), zero
automation blocks. The fabricated lv6 'Stride of the Elements' row + `stride_of_the_elements`
automation were added later by `d46b0019f "Stride of the Elements - Monk - Warrior of the
Elements"` (which also created the handler + modal + CharSpecialActions host); the standalone lv17
'Destructive Stride' row + `destructive_stride` automation by `dc01525af "Elemental Epitome - Monk
- Warrior of the Elements - Phase 1"` (which also created the destructiveStrideHandler +
DestructiveStrideModal + ElementalEpitomeModal + epitomeEmpoweredStrikes step). The lv11 row's
`passive_buff`/`elemental_attunement_movement` automation came from `dd31624e9 "Stride of the
Elements"`.

## 2. THE LV6 DECISION — DELETE the fabricated row (no authoring needed)

**Evidence:** the book-true lv6 feature (Elemental Burst) ALREADY EXISTS as a row (`:6765` era,
present since the original import `65513839d`) WITH a complete live lane (elementalBurstHandler.js
FP gate + ElementalBurstModal.jsx type-chooser + the shared SaveAttackAoeModal AOE leg + the
automationInfoBuilder/save.js elemental_burst builder + automationRouter.js:185 routing + the
automation/index.js:473 registration). The ruling's "author the book-true lv6 feature" branch is
MOOT — nothing to author. The fabricated lv6 'Stride of the Elements' row (Cold = Ice Walk /
Fire = +10ft Speed / Lightning = Fly Speed / Thunder = teleport 30 ft, 4 authored options) has NO
book basis → **DELETE + orphan-cleanup** (the S6 precedent: pure fabrication → clean delete).

**The re-home hypothesis is FALSIFIED by census:** the dispatch asked whether the lv11 book-true
Stride row "may be the handler/modal's REAL home". It is NOT — the handler's STRIDE_OPTIONS
(Cold/Fire/Lightning/Thunder movement chooser) are the FABRICATED row's own options; the lv11 row
is a DIFFERENT mechanism entirely (a passive fly+swim grant with no chooser, consumed via
charSummaryCalc's movement section — see §5). Nothing to re-home → RETIRE the lane.

## 3. THE DOUBLE-DIP CENSUS — VERDICT: NO DOUBLE-GRANT ever existed

Question: does the standalone lv17 'Destructive Stride' row DOUBLE-GRANT alongside the Epitome
row's bullet? **Answer: NO.** Evidence:
- The Epitome row's automation (`elemental_epitome`) implements ONLY the Damage Resistance face +
  the `elementalEpitomeActive` flag stamp (elementalEpitomeHandler.handle → modal →
  applyResistanceChoice stamps the epitome_resistance buff). It carries NO stride mechanic.
- The Destructive Stride mechanic existed in EXACTLY ONE implementation: destructiveStrideHandler
  (+ the DestructiveStrideModal + the stepOfTheWindHandler delegation), CARRIED by the standalone
  row (stepOfTheWindHandler looked up `specialActions.find(f => f.name === 'Destructive Stride')`).
- The third bullet (Empowered Strikes) has its own implementation: the epitomeEmpoweredStrikes
  pipeline feature step (gated on elementalEpitomeActive + unarmed, once-per-round latch).
- So the "duplicate" was a DATA-level redundancy (two rows describing one book grant) + the
  standalone row's DIVERGENT WORDING (dropped "one roll"/"once per turn"/the type choice) — while
  the HANDLER already implemented the book-true semantics (1d[MA die], once-per-turn-PER-CREATURE
  latch via `_Destructive_Stride_usedRound`, type chooser, +20 Speed until end of turn). No
  gameplay double-dip; the live concern was the divergent row copy, which the deletion resolves.

## 4. THE LV17 RECONCILIATION — delete the standalone row, re-home the carrier

The book grants Destructive Stride INSIDE Elemental Epitome → the book-honest data shape is the
Epitome row as the SOLE carrier. The standalone row was DELETED; the mechanic's carrier migrated:
`stepOfTheWindHandler.maybeDestructiveStride` now looks up
`specialActions.find(f => f.name === 'Elemental Epitome')` (was 'Destructive Stride') and forwards
the Epitome row to `handleDestructiveStride`. The Epitome row IS in specialActions (B2 record:
"the WOtE siblings … follow the same shape — no BA economy → specialActions"; B2's disk-true rig
pins the categorizer shape through the REAL categorizeFeatures + categories2024). The handler,
modal, and mechanic are BYTE-UNCHANGED (already book-true); the copy faces interpolate the carrier
row name generically (`action?.name || 'Destructive Stride'`) — log rows now attribute the benefit
to the granting feature (abilityName 'Elemental Epitome' + description 'Destructive Stride
activated…' — honest attribution, the book's own structure).

**Gate note (REPORT-ONLY, not adjudicated):** the stride fires only after `elementalEpitomeActive`
is stamped (the Epitome activation press) — the book grants the benefits "while your Elemental
Attunement is active". The activation-press modeling is the PRE-EXISTING lane behavior (the
standalone row was gated identically), unchanged by this pass; a gate-semantics question is not
derivable from the ruling → hard gate (3)/(4) territory, reported for the owner short-list only if
the owner wants it.

## 5. THE LV11 DEAD-FACE FIX (census discovery — in-scope "align the implementation")

**Discovery:** the lv11 book-true Stride row's grant was DEAD IN PRODUCTION. charSummaryCalc's
reader (`applyMovementPassives`) read the TOP-LEVEL `playerStats.passives` lane — which has NEVER
had a production producer (the collector/router fill `playerStats.automation.passives`; the
top-level lane is written by NOTHING in src/ or server/ — verified by exhaustive grep). The row's
passive envelope (passive_buff → automationInfoBuilder/passive.js → routePassiveUnlessPsychicTeleport
→ automation.passives) never reached the reader. The book grant (fly + swim while EA active) was
unreachable on every sheet since the reader was born (`dd31624e9`, later moved by `bb289a5ae`);
the CharSummary-PassiveEffects pins documented a FIXTURE-vs-PRODUCTION divergence (they injected
the top-level lane by hand).

**Fix (bounded, book-derived, lane-local — the reader is the ONLY consumer of the
`elemental_attunement_movement` effect):** the reader now reads the PRODUCTION lane
(`findAutomationPassive(playerStats, 'elemental_attunement_movement')`) and enforces the book's
EA-active condition via the `elementalAttunementActive` runtime flag (the same gate shape as B3's
EA reach face in contextBuilder-map); `campaignName` threaded through computeMovementSection (the
file's existing runtime-read precedent: computeBaitAndSwitch/checkSmiteOfProtectionCover). The pins
migrated with the lane fix (no-legacy: the dead-lane reading is gone, not kept as a compat
branch): CharSummary-PassiveEffects.test.jsx's elemental describe → "EA active + the passive in
automation.passives grants swim and fly mirroring walk" + "EA inactive grants nothing even with the
passive — the book's 'while active' condition".

**Triage note:** this face was NOT in the #1126 evidence package (the dispatch called the lv11 row
"book-true" — the DATA is book-true; its IMPLEMENTATION was dead). It is fixed here because the
ruling's mandate is "CHANGE DATA AND IMPLEMENTATION TO BE BOOK HONEST" for the lineage and the
owner's standing never-defer principle makes an unimplemented book-granted feature mandatory; the
fix is bounded (one reader + one condition gate + pin migration), book-derived (the row's own
condition field + the book text), and lane-local (no shared-lane semantics change). Files beyond
the named fence: charSummaryCalc.js + its test — reported here for diff hygiene.

## 6. LANE RETIREMENT / RE-HOMING MAP

**FABRICATED lv6 Stride lane — RETIRED (Class E clean delete):**
- DELETED: `strideOfTheElementsHandler.js` + `.test.js`; `StrideOfTheElementsModal.jsx` +
  `.test.jsx`; `CharSpecialActions.strideConfirmLatch.test.jsx` (the lane's dedicated latch pin).
- `automation/index.js`: the stride import + `stride_of_the_elements` registration DELETED.
- `automationService.js`: `'stride_of_the_elements'` removed from INTERACTIVE_HANDLER_TYPES
  (tombstone comment).
- `CharSpecialActions.jsx`: MODAL_DISPATCH.strideOfTheElements entry, the strideConfirmInFlight
  WeakSet + its census comment, useStrideMovementHandlers' handleStrideConfirm (the hook SURVIVES —
  it still carries handleMoonlightStepFallbackConfirm; the name is a historical artifact, kept to
  minimize the diff), the strideModal state (from useWarriorOfTheElementsModals), the setter-bag +
  deps + props faces.
- `CharSpecialActionsModals.jsx`: the StrideOfTheElementsModal import + render + props.
- `CharSpecialActions.modalMocks.jsx`: the StrideOfTheElementsModal mock + the mirror-list entries
  (`stride_of_the_elements` + the `stride_of_elements` typo variant + `destructive_stride` — the
  mirror's stated contract is to mirror the real service).
- `CharClassFeatures.jsx`: MONK_STRIDE_LABELS + the strideBuff badge face + the monkBuffFlags
  strideBuff leg (the buff's only producer was handleStrideConfirm's stamp — dead with the lane).
- Tests migrated: `CharSpecialActions.elementalEffects.test.jsx` (the STRIDE describe + constant +
  helper gone; the EPITOME describe intact), `.modals.test.jsx` (the stride table entry),
  `.modalOnClose.elemental.test.jsx` (header), `.test.jsx` (the modal-absent census list),
  `CharClassFeatures.monk.test.jsx` (the stride badge describe), `modals/ElementalAffinityModal.test.jsx`
  (header comment).

**LV17 standalone Destructive Stride row — RE-HOMED (the mechanic lives):**
- `stepOfTheWindHandler.js`: the carrier lookup 'Destructive Stride' → 'Elemental Epitome'
  (+ re-home comment). `stepOfTheWindHandler.test.js`: the delegation pins migrated to the
  Epitome-row fixture shape.
- `destructiveStrideHandler.js`: **ZERO EDITS** — the mechanic (gate, speed buff, 1d[MA die]
  once-per-turn-per-creature damage, type chooser) is already book-true; the carrier row changed,
  the lane did not.
- **The CharSpecialActions row-click host for the DS modal is ORPHANED by the row deletion and
  CLEANED (Class E):** with the disk row + the registry entry gone, NO production path can open
  the DS modal through the CharSpecialActions lane (100%-sure trace: executeHandler dispatches by
  automation.type via HANDLER_MAP; no row carries the type; no registry entry; the only handler
  returning the DS modal is destructiveStrideHandler, called directly only from stepOfTheWindHandler
  — the bonus-action lane). The LIVE host is the CharActions tree (useCharActionsAutomation
  modalMap :497-498 → CharActionModals.SecondaryModals.jsx:850 DestructiveStrideModal +
  SecondaryTargetModals.jsx:177-190 the target host) — the re-homed Step-of-the-Wind flow rides
  it, fully pinned by CharActionModals.async-confirm-handlers.test.jsx + internal-handlers +
  the destructiveStrideHandler.* + DestructiveStrideModal lanes. Cleaned: the CharSpecialActions
  DS state bag + useDestructiveStrideHandlers + MODAL_DISPATCH.destructiveStride/Target entries +
  the CharSpecialActionsModals renders (DestructiveStrideModal + the DS-target SecondaryTargetModal
  + both now-dead imports) + the modalMocks DestructiveStrideModal + destructiveStrideHandler
  mocks + the mirror entries; tests: combatHandlers (the DS describe + helper + import),
  modalOnClose.elemental (the DS entry), modalsInline (the DS null-case), modals.test (the DS
  entry). The SecondaryTargetModal mock STAYS (inert scaffolding; no provable-unused trace).
- `automation/index.js`: the `destructive_stride` registration + import DELETED (Class E — no row
  carries the type; the handler is imported directly by stepOfTheWindHandler).
- `automationService.js`: `'destructive_stride'` removed from INTERACTIVE_HANDLER_TYPES (tombstone).
- `automationService.interactive.test.js`: the registration census comment 52→50 / 48→46 with the
  S77 note + refreshed line cites (HANDLER_MAP :311, elemental_attunement :472, row-branch cites
  :359/:376/:378/:380).

## 7. MANIFEST REFRESH (entries only — the dead-path sweep is S62's line)

- **CLA-111 (Elemental Attunement):** `verified` STALE→re-verified (post-B2/B3 truth, the #1132
  deferral honored); `triggerConditions` — the row carries NO economy fields (B2 re-route; the
  start-of-turn activation, not a bonus action); `expectedBehavior` — the per-hit faces ARE landed
  (B3: reach via contextBuilder-map / per-strike choice via the damageTypeModifiers step +
  `_elementalStrikes` / STR save-or-move via elementalStrikesHandler, move LOG-ONLY), the canonical
  save contract consumed-never-re-authored, the row's hosting shape, the owner-item-17 gaps
  (Flurry lane, multi-chooser), the #1126 + S77 deletions recorded.
- **CLA-112 (Elemental Burst):** handler/router/infoBuilder → the REAL lanes (elementalBurstHandler
  / index.js:473 / automationInfoBuilder/save.js); `verified` re-verified — the DC face per the
  B2-6 owner ruling (see §8), the FP-pre-modal family note, the report-only DEX-vs-WIS observation.
- **CLA-113 (Elemental Epitome):** handler/router/infoBuilder → elementalEpitomeHandler /
  index.js:342; `verified` re-verified — all THREE bullets have implementations (resistance modal /
  Destructive Stride re-homed onto this row via stepOfTheWindHandler / epitomeEmpoweredStrikes
  step); the double-dip census verdict; the gate note.
- **CLA-400 (Stride of the Elements):** REWRITTEN — the entry described the FABRICATED lv6 lane
  (its 2026-10-09 PASS-subset verified that lane); it now describes the book-true lv11 row + its
  real implementation state (passive lane, the S77 dead-face fix, the retired chooser lane, the
  deleted badge face).
- **CLA-405 (Fleet Step):** the stale "not implemented" status superseded — the lane IS implemented
  (fleetStepService + CharBonusActions FleetStepRow + the arming wiring); B2's arming fix recorded
  (field-driven gate; the EA row's economy-field deletion means EA use no longer arms Fleet Step —
  book-true); the book text + the Open Hand subclass attribution verified (foundryvtt/dnd5e yml +
  rollquest + dd2024.fr + pocketdm — the data row IS under Warrior of the Open Hand, book-true;
  the manifest's "class: Monk" is the parent-class simplification convention). The stale `note`
  field deleted.

## 8. REPORT-ONLY OBSERVATION — the Elemental Burst DC (B2-6 landed ruling, NOT re-adjudicated)

The lv6 row authors `saveType: "DEX"` (book-true — the target makes a Dexterity save) +
`saveAbility: "DEX"` (the DC ability). The 2026-10-04 CLA-112 verification flagged the DEX-based
DC as a DEFECT against the sheet's 8+WIS+PB Focus Save DC (CharClassFeatures MonkFeatures
focusSaveDc), and the rules consensus for 2024 monk Focus-Point-feature saves is WIS (the fleet
siblings — OHT :6851 saveAbility WIS + the EA row saveAbility WIS — and the wastedwizardgames /
theroleplayersguild 2024 monk guides). HOWEVER: the B2-6 owner ruling (2026-12-21, landed
`ce6bfeab8`) touched this EXACT face — it replaced the modal's inline `8 + DEX + proficiency`
math with `buildSaveDc(action.automation, playerStats)` (the row-contract lane), preserving the
row's DEX-based value. Per the LEAF EXECUTOR clause (do NOT re-adjudicate landed rulings) the row
is UNCHANGED; the tension is recorded in the CLA-112 manifest entry as report-only. If the owner
ever rules WIS, it is a one-field data fix (saveAbility) + pin migration.

## 9. DATA DIFFS + VALIDITY

`public/data/2024/classes.json` — markers-only, exact-string, TWO row deletions (−40 lines, zero
other bytes):
1. The fabricated lv6 'Stride of the Elements' row (name/description/level 6/automation
   stride_of_the_elements + 4 options) — book cite: the 2024 PHB grants lv6 = Elemental Burst
   (7 sources, §1); the lv6 Stride has NO book basis; provenance: added by `d46b0019f` (the
   original import `65513839d` had only the book 5).
2. The standalone lv17 'Destructive Stride' row (name/description/level 17/automation
   destructive_stride) — book cite: the 2024 PHB grants Destructive Stride as a bullet INSIDE
   Elemental Epitome lv17 (the Epitome row carries it verbatim); provenance: added by `dc01525af`.

Result: the WOtE feature list now matches the book table EXACTLY — lv3 Elemental Attunement +
Manipulate Elements · lv6 Elemental Burst · lv11 Stride of the Elements · lv17 Elemental Epitome.
JSON VALID (python json.load). COLD DISK verified (`lsof -nP -iTCP:80 -sTCP:LISTEN` → nothing).
NO campaign data touched. The lv3/B2/B3 rows + the lv11 row + the Elemental Burst row are
BYTE-UNCHANGED (read-only reference per the fence).

## 10. CENSUS SCAN (#1129/#1135 lesson)

Test-tree consumers of 2024/classes.json grepped; the WOtE-related set run scoped:
CharSpecialActions.elementalAttunement.test.jsx (B2 disk-true rig — green), the 7
ElementalAttunementModal.* lanes (green), useCharActionsAutomation.fleetStep.test.js (B2 CLA-405
falsifier — green), spellCalc2024-shadow-arts (incidental WOtE mention — green), the
featureCategories family (62 tests — green), the character-creation family (55 files — green),
the automation-index disk consumers (psychicTeleportation / inspiringSmite / sacredWeapon — green).
NO test pinned the deleted rows on disk (the delegation pins used synthetic fixtures — migrated
with evidence in §4/§6). `earlyReturns-generic.test.js` canary: GREEN.

## 11. RAW VERIFICATION NUMBERS (scoped vitest — NEVER the full suite)

| Run | Files | Tests | Failed |
|---|---|---|---|
| Batch 1 — lineage handlers + retirement surface + census (stepOfTheWind, destructiveStride ×3, elementalEpitomeHandle, DestructiveStrideModal, CharSpecialActions elementalEffects/modals/modalOnClose.elemental/combatHandlers/modalsInline/test, CharClassFeatures.monk, automationService interactive+collection) | 15 | 234 | 0 |
| char-summary family (the lv11 fix + pins) | 65 | 709 | 0 |
| EA cluster (B2/B3 pins — byte-identity control: EA handler + 4 modal lanes + watcher + elementalStrikes + attackRollDamageSteps-featureDamage + contextBuilder-map + useModalHandlers-damage + standalonePauseSubclasses + fleetStep ×2) | 14 | 179 | 0 |
| earlyReturns-generic canary + CharActionModals family + CharSpecialActions family + CharClassFeatures family | 65 | 618 | 0 |
| useCharActions + CharBonusActions + combat/automation | 118 | 1570 | 0 |
| EA modal remainder (npc-save/player-save/save-dismissed) + spellCalc2024-shadow-arts + featureCategories2024 | 4 | 14 | 0 |
| featureCategories family (2024 + 5e + categorizationUtils) | 3 | 62 | 0 |
| character-creation family + disk-consumer batch (combatStance/patientDefense/warMagic/useMagicDevice/spellCastHandler ×2/starryForm/useWizardData) | 55 | 638 | 0 |
| **FINAL comprehensive union (all of the above + elementalBurst lane + steps + registry consumers)** | **420** | **5012** | **0** |

First batch-1 run caught 2 failures (the modals.test DS routing + the combatHandlers DS face) —
the DS-host orphan cascade of §6; after the cleanup, green.

**Lint:** `npm run lint` (full): CLEAN — 0 errors, 0 warnings.
**JSON:** classes.json VALID · automations-manifest.json VALID.
**Fences:** #1145's set (spells.json ×2 + the spell-damage engine), #1146's set (races.json +
trackedResources + rest seams), spellCalc.js, monsters.json/feats.json/spellGates.js, the EA
activation/economy lanes, public/campaigns/** — ALL UNTOUCHED. `automationService.collection.test.js`
was dirty from a foreign pass at dispatch (verified; NOT edited by this pass — it ran green).

## 12. FOLLOW-ONS (triaged per the charter at filing time)

1. **The Epitome-gate semantics question** (the stride requires the Epitome activation press; the
   book grants the benefits while EA is active) — REPORT-ONLY (hard gate 3/4 — a behavior change
   not derivable from the ruling). Owner short-list candidate ONLY if the owner wants it.
2. **The Elemental Burst saveAbility DEX-vs-WIS tension** (§8) — REPORT-ONLY (the B2-6 landed
   ruling governs; the owner may rule WIS = one-field data fix + pins). Owner short-list candidate.
3. **Optional coverage idea (NOT a defect):** a disk-true lineage-shape pin (the WOtE feature
   list = the book 5) would guard against row resurrection — no charter class requires it; the
   migrated behavior pins + the recorded diffs cover this pass. Filed as a note, not a dispatch.
4. **The `useStrideMovementHandlers` hook name** is a historical artifact (it now carries only the
   moonlight-step fallback confirm) — cosmetic; kept to minimize the diff. No action.

**STOPPED FOR OWNER:** nothing hard-gated. The two report-only items above are recorded for the
owner short-list at the orchestrator's discretion; neither blocks this pass.