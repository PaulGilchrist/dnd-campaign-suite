# Injection-Audit Wave FACE (3) — Sink Census & Triage (AUTHORITATIVE for waves A–E)

Produced by fixpass⚠#11 (investigation-only dispatch, 2026-12-15, zero edits). Companion to the
⚠ PHASE block in test-maintain-backlog.md (PP11). Cited lines were verified at current bytes on
2026-12-15 — re-verify at wave dispatch (cites drift; anchor on symbols).

Class + shapes established by landed fixes:
- PLAIN-ESCAPE shape (HurlThroughHellModal fixpass#31 / ClairvoyantCombatantModal fixpass⚠#9):
  sink → plain JSX text + never-return comment + mutation-proved escaped-render pins.
- SANITIZE shape (TacticalMasterModal fixpass⚠#10, precedent DivineInterventionModal:3/:69 +
  InlineChoiceModals:187): `sanitizeHtml()` wrap of the dynamic string (src/services/ui/sanitize.js:40;
  intentional tags allowlisted at sanitize.js:19) + wrapper-keep discriminating pins.
- Pins that assert injected-HTML behavior MIGRATE, never delete.

Census totals: 95 production `dangerouslySetInnerHTML` sites tree-wide → 3 landed faces + 49
already-sanitized/markdown-lane (incl. the 2 in-modals precedents) + 40 test-local/comment lanes →
**44 active modals-folder sites in 40 files: 14 SANITIZE / 27 PLAIN-ESCAPE / 3 NO-ACTION-SAFE**.

Corrections verified at census: MassHealModal:94 has NO sanitizeHtml import (numeric/static-only
renderers — NO-ACTION-SAFE confirmed); the true sanitizeHtml precedents are DivineInterventionModal:69
+ InlineChoiceModals:187. Landed exclusions verified: HurlThroughHellModal:311 (comment-only),
ClairvoyantCombatantModal:291 (comment-only), TacticalMasterModal:81 (sanitizeHtml wrap).

> **WAVE STATUS (updated at PP13, 2026-12-15):** Waves A + B LANDED (fixpass⚠#12/#13) — all 14
> S-bucket rows are now sanitize-wrapped in source. Corrections superseding the table below:
> (1) **#43's bucket N is SUPERSEDED** — CreatureSelectionModal:561 co-wrapped after a full
> 28-importer census found five missed markup-capable note= suppliers (AOEConditionModal:698,
> HypnoticPatternModal:272, MassSuggestionModal:387, SleepModal:65, TashasLaughterModal:398); the
> verdict + evidence live in the CSM comment block. (2) Row #14's supplier cite "CharActionSpellPopups:90"
> is wrong at current bytes — that `<strong>` spec (Remove Curse) rides TOUCH_TARGET_MODAL_SPECS →
> SecondaryTargetModal (Wave A #10), not CreatureSelectionModal; the actual CSM consumer lanes are
> all-static. The canonical #14/#43 supplier census lives in CSM's comment block. (3) Wave C must run
> the §4.1 supplier sanity net for #22 AttackRiderManeuverPrompt (shared/ fan-out class). (4) Bonus
> description= suppliers covered by the CSM sink wrap: RadianceOfDawnModal:18, the five shared/
> family heads, zoneOnlyPickerCopy (SAOA:1521).
>
> **Wave C LANDED (PP14, 2026-12-15):** all nine #15–#23 rows plain-escaped + mutation-proved.
> Corrections: (1) TRIAGE UNDER-COUNT — #22/#23 carried fixture-markup pins asserting injected-HTML
> behavior (AttackRiderManeuverPrompt.test:163; WeaponMasteryModal.test:176/:189) — MIGRATED, not
> "none"; Wave D must grep test files for `<b>`/`<strong>`/`<em>`/`<br>` fixture strings before
> accepting a pin-status verdict. (2) executeActionManeuvers.js carries 6 markup-capable templates
> (:158/:281/:323/:394/:661/:914) — all feed already-sanitized lanes (SecondaryTargetModal Wave A /
> CharSheet popup lane), not Wave C sinks. (3) #20 AppliedResultView is production-dormant
> (handleCombatSuperiorityConfirm returns undefined) — the fix is defense-in-depth shape-
> unification; the PLAIN-ESCAPE shape stays correct per the wave contract.
>
> **Wave D1 LANDED (PP15, 2026-12-15):** all nine #24–#32 rows plain-escaped + mutation-proved
> (9/9 revert-fail, zero collateral). Corrections: the pin-status column UNDER-COUNTS this bucket
> family — #24 and #27 carried fixture-echo pins despite "none" (migrated), #26's "comment-only"
> row had a fixture-shape-dependent assertion (migrated). Wave D2 must grep fixture markup strings
> PLUS element-assertion patterns (querySelector/tagName/closest/innerHTML) before accepting any
> verdict. #30's producer cite corrected: applyBonusActionCommand :654-678 (the :384-413 cite was
> the sibling handleCommand lane — both plain). Critical-gate nuance recorded: CharSpecialActions-
> Modals:121 synthesizes a host-lane `<b>/<br/>` wrapper around the plain producer description —
> the popup lane owns its markup; never plain-escape a producer feeding such a wrapper.
>
> **Waves D1+D2 LANDED (PP15/PP16, 2026-12-15):** all 18 PLAIN-ESCAPE rows escaped +
> mutation-proved (9/9 + 9/9 revert-fail, zero collateral). D2 corrections: #39 under-count
> CONFIRMED (fixture-markup pin test:131/:152 — migrated); #35/#36 skepticism passes clean; #33's
> header posture comment rewritten. **INJECTION-AUDIT FAMILY COMPLETE — Wave E has NO remaining code
> work: #42 verdict recorded (PP11) · #43 co-wrapped (PP13) · #44 ChoiceListModal DISPOSITION
> LANDED (fixpass#303): census at current bytes re-verified zero live callers +
> test-LIVE (#139-shape — the async-confirm-handlers vi.mock is an inert vestige)
> → owner ruling SESSION 10 → KEEP + sanitize-wrap (:32 sink wrapped per the
> Wave A idiom + hostile-input pins added). #41's shape is preference-sensitive
> (registry-proof vs plain-shape purity) — owner packet, no code action.**

## 1. Active-sink triage table

Bucket key: **S** = SANITIZE (intentional markup → sanitizeHtml wrap) · **P** = PLAIN-ESCAPE (plain
template → plain JSX text) · **N** = NO-ACTION-SAFE. GM col = template interpolates GM/player-authored
strings (creature/target/ally/attacker/object names).

### SANITIZE bucket (14 sites / 12 files)

| # | File:Line (render face) | Producer → data flow | GM? | Markup | Pin status | Bucket |
|---|---|---|---|---|---|---|
| 1 | arcane/IllusoryRealityModal.jsx:29 (sp-body) | illusoryRealityHandler.js:76 — `<b>${featureName}</b>…<b>"${trimmedName}"</b>…<em>`; trimmedName = PLAYER-TYPED object name | YES (strongest face) | `<b>/<br/><em>` | none found | S |
| 2 | BoonFateModal.jsx:32 (sp-body) | reactionBonusHandler.js:249-283 buildD20ModifierDescription — `<strong>/<b>/<br/><i>` + lastAttack.attackerName | YES | strong family | none | S |
| 3 | BendFateModal.jsx:40 (sp-body) | same reactionBonusHandler family via applyBendFateChoice(:376-384) → applyD20Modifier | YES | strong family | none | S |
| 4 | WarMagicSpellModal.jsx:28 (sp-body) | warMagicSpellHandler.js:418-427 buildWarMagicPopupDescription — `<b>${action.name}</b>…<b>${targetName}</b>…<br/>` | YES (targetName) | `<b>/<br/>` | MIGRATE: WarMagicSpellModal.test.jsx:96 (innerHTML toContain `<b>Web</b>` — assertion survives, b allowed); update comment | S |
| 5 | WarMagicCantripModal.jsx:27 (sp-body) | warMagicCantripHandler.js:308-311 — `<b>${action.name}</b>…<b>${targetName}</b>…<br/>` | YES (targetName) | `<b>/<br/>` | none | S |
| 6 | OpenHandTechniqueModal.jsx:44 (sp-body) | openHandTechniqueHandler.js:67 — `${chosenOption.name} — <i>No target selected…</i>` | partial (targetName in sibling branches :83/:92/:113) | `<i>` | none | S |
| 7 | OpenHandTechniqueModal.jsx:65 (labelText p) | local :54-56 — `Choose an effect against <b>${targetName}</b>.` | YES (targetName) | `<b>` | none | S |
| 8 | shared/AttackRiderModal.jsx:86 (RiderResultOverlay sp-body) | suppliers: versatileTricksterHandler.js:53 `<b>Trip</b> cannot be used on ${secondaryTargetName}`; local buildStalkersFlurryResult :189-191 `<b>${selectedTargetName}</b>`; applyRiderOption family plain | YES | `<b>` | none | S |
| 9 | shared/AttackRiderModal.jsx:306 (labelText p) | local buildRiderLabelText :54-58 — ` against <b>${targetName}</b>` | YES (targetName) | `<b>` | none | S |
| 10 | shared/SecondaryTargetModal.jsx:292 (description p) | suppliers w/ markup: CharBonusActions.jsx:110 `<b>${hordeBreakerReady?.targetName}</b>`; AttackRiderModal:128/:171 `<b>${targetName}</b>`; executeAttackRider.js:137 / executeManeuver.js:490 chooserDescription (plain, targetName) | YES (targetName) | `<b>` from 2 supplier lanes | none direct | S |
| 11 | StepsOfTheFeyTauntModal.jsx:598 (sp-body) | local :223 — `…(${newCount} remaining).<br/><br/><b>${modeLabel}:</b> No targets selected.` (:103 path plain) | no (featureName/modeLabel data) | `<br/><br/><b>` | MIGRATE (comments only): dreadfulStep.test:143-145, integration.test:162-164, tokenMove.test:229-231, refreshingStep.test:159-161 — innerHTML toBe pins with `<br><br><b>` SURVIVE (br/b allowed); update comments | S |
| 12 | FeyReinforcementsModal.jsx:28 (sp-body) | feyReinforcementsHandler.js:89 — `${featureName}: ${spellName}…<br/><br/><em>…</em>` | no (feature/spell names data) | `<br/><em>` | MIGRATE (comments): FeyReinforcementsModal.test.jsx:223-235 — em/br byte-exact pins SURVIVE; update comments | S |
| 13 | DragonCompanionModal.jsx:27 (sp-body) | dragonCompanionHandler.js:69 — `${featureName}: Free cast of ${spellName}…<br/><br/><em>…</em>` | no | `<br/><em>` | comment-only: DragonCompanionModal.test.jsx:101/:211 — update at fix | S |
| 14 | shared/CreatureSelectionModal.jsx:559 (description p) | suppliers w/ markup: ElementalAttunementModal.jsx:381 `<strong>${saveType}</strong>`; SaveAttackAoeModal.jsx:1490 `<strong>${saveType}</strong>`; CharActionSpellPopups.jsx:90 `<strong>${state.range}</strong>`; rest static/numeric | no (saveType/range data) | `<strong>` | comment ref: SaveAttackAoeModal.repulsion-breath.test.jsx:175 pins `<strong>Strength</strong>` via this sink (real producer copy) — survives; stale line ref (:179→:559) update at fix | S |

### PLAIN-ESCAPE bucket — GM-authored faces (9 sites / 9 files) — fix first within bucket

| # | File:Line | Producer → data flow | GM? | Pin status | Bucket |
|---|---|---|---|---|---|
| 15 | TeleportModal.jsx:25 | tempTeleportHandler.js:260-295 + applyImprovedShadowStep:201 / applySharedMoonlight:220 — plain, targetName | YES | none | P |
| 16 | MistyWandererModal.jsx:46 | mistyWandererHandler.js:61-67 — plain, allyName | YES | none | P |
| 17 | arcane/SoulstitchSpellsModal.jsx:47 | soulstitchSpellsHandler.js:90/:98 — plain, selectedNames (chosen creature names) | YES | none | P |
| 18 | EyebiteEffectModal.jsx:476 (popup.payload) | local popup builds :77/:132/:150/:171/:179/:203/:244/:256/:273/:442 — plain, targetName/attackerName | YES | none | P |
| 19 | ShieldBashChoiceModal.jsx:60 | shieldBash.js:60/:131/:239/:263/:278 — plain, targetName | YES | none | P |
| 20 | CombatSuperiorityModal.jsx:136 (AppliedResultView) | useCombatSuperiorityModal.js:144 → executeManeuver family (:84/:218/:291/:380/:474/:509/:552) — plain, targetName/allyName | YES | none | P |
| 21 | AttackRiderManeuverPrompt.jsx:32 (isMissResult) | useAttackDamageResolution.js:240/:266 dieDesc — plain, numeric only | no | none | P |
| 22 | AttackRiderManeuverPrompt.jsx:48 (payload) | executeAttackRider.js:75/:121/:143/:261 + executeManeuver.js:474 — plain, targetName/allyName | YES | none | P |
| 23 | WeaponMasteryModal.jsx:66 | weaponMasteryHandler.js:218/:338-350 buildMasteryDescription — plain, targetName | YES | none (test:234 `<b>` pin is the JSX prompt :83, NOT this sink) | P |

### PLAIN-ESCAPE bucket — data-derived only (18 sites / 18 files)

| # | File:Line | Producer (plain-text templates) | Pin status | Bucket |
|---|---|---|---|---|
| 24 | RevelationInFleshModal.jsx:44 | revelationInFleshHandler.js:110/:116 | none | P |
| 25 | CelestialRevelationModal.jsx:40 | celestialRevelationHandler.js:69/:204 (+static TRANSFORMATION_EFFECTS) | none | P |
| 26 | WeaponMasteryChoiceModal.jsx:28 | weaponMasteryChoiceHandler.js:39/:47/:59/:67 | comment-only: test:13 — update | P |
| 27 | PrimalCompanionSummonModal.jsx:29 | primalCompanionHandler.js:342/:353/:360 | none | P |
| 28 | WarBondChooserModal.jsx:34 | warBondHandler.js:143 + refusals :31/:113/:128 (inventory weapon names) | none | P |
| 29 | MultiResistanceSelectionModal.jsx:16 | boonOfEnergyResistanceHandler.js:81 | MIGRATE: test:147-161 fixture-echo pin (`<strong>/<em>` MOCK; real producer plain) → invert to escaped-render pin | P |
| 30 | PrimalCompanionBonusActionModal.jsx:39 | primalCompanionHandler.js:384-413/:667 | MIGRATE: test:14 mock `<b>Commanded Wolf</b>` + :142 querySelector('b') — fixture-echo; real producer plain | P |
| 31 | SingleResistanceSelectionModal.jsx:23 | fiendishResilienceHandler.js:107 | none | P |
| 32 | ConstellationSelectionModal.jsx:45 | starryFormHandler.js:246 + CONSTELLATION_OPTION_DESCRIPTIONS:10-16 (verified plain) | none | P |
| 33 | WeaponKindMasteryModal.jsx:65 | weaponKindMasteryHandler.js:38/:46 (weapon names) | MIGRATE: test:98 innerHTML toBe plain (survives) + :109-129 fixture-markup leg (`<b>Battleaxe, Club</b>` mock) → invert; comments :93-94 update | P |
| 34 | FiendishLegacyModal.jsx:40 | fiendishLegacyHandler.js:54/:105 | MIGRATE: test:276-291 fixture-markup pin (`<strong>/<em>` mock; real producer plain) → inverted escaped-render pin; comment :27 update | P |
| 35 | ElementalAffinityModal.jsx:38 | elementalAffinityHandler.js:75-95 popupDescription | comment-only: test:24 — update | P |
| 36 | divine/SacredWeaponModal.jsx:39 | sacredWeaponHandler.js:178 (+static LIGHT_TEXT:12) | comment-only: test:80/:110 — update | P |
| 37 | arcane/ThirdEyeModal.jsx:41 | thirdEyeHandler.js:100/:107 (+static descriptions map) | none | P |
| 38 | arcane/ArcaneChargeModal.jsx:26 | arcaneChargeHandler.js:38/:71 | none | P |
| 39 | shared/CombatStanceModal.jsx:56 | combatStanceHandler.js:148-162 buildStanceDescription + :476-489 describeChosenOption (verified plain) | none | P |
| 40 | shared/StealthAttackModal.jsx:26 | stealthAttackHandler.js:60/:69 | none | P |
| 41 | shared/BonusActionChoiceModal.jsx:79 | bonusActionChoiceHandler.js:171 ← grant() legs (:37/:53/:80/:82 verified plain) + option.description (data verified plain both disks: classes.json:9287-9300, 2024/classes.json:9173-9186) + Fast Hands statics | none | P |

### NO-ACTION-SAFE (3 sites / 3 files)

| # | File:Line | Evidence | Bucket |
|---|---|---|---|
| 42 | MassHealModal.jsx:94 | Only renderers HealingModals.jsx:61 (no description prop → default template, numeric maxTargets/pool + static `<b>`) and :72 (static literal). Zero GM-authored path. Sibling-dispatch hypothesis confirmed. | N |
| 43 | shared/CreatureSelectionModal.jsx:561 (note p) | All note= suppliers static or numeric-only (ShortRestModal:969, LongRestButton:88, SecondaryModals:727/:760, SpecialActionsModals:395/:432/:446/:460, FeyTaunt:569/:583). Co-fix with #14 for one canonical component shape is the wave's call. | N (co-fix w/ #14) |
| 44 | shared/ChoiceListModal.jsx:32 | DEAD IN PRODUCTION — zero non-test importers (only ChoiceListModal.test.jsx + CharActionModals.async-confirm-handlers.test.jsx). Owner adjudication: delete vs keep+wrap (#139-shape: test-LIVE). | N (dead → owner packet) |

## 2. Excluded sinks (evidence)

- Landed faces (3): HurlThroughHellModal:311 (never-return comment, no sink), ClairvoyantCombatantModal:291 (comment-only), TacticalMasterModal:81 (sanitizeHtml wrap).
- Already-sanitized at call site (outside the triage set): sanitizeHtml direct — gm-screen/GMScreenQuickRef:71 · log/LogSpellEntry:42, LogAbilityUseEntry:17, LogSummonsEntry:14, LogSaveResultEntry:22 · character-creation/RaceDetailCard:27/:62, ClassDetailCard:51, FeatItemDetails:42, WizardStepSubrace:27/:52, WizardStepSubclass:25/:48, WizardStepMagicItems:235 (via local descriptionHtml:202-203) · char-sheet/CharSheet.modals:49/:55/:61, CharBonusActions:568, FeatureChoiceModal:18, CharInventory:169, CharActions:176, CharReactions:1114, CharCharacterAdvancement:35, ElfisLineageModal:20, GnomishLineageModal:20 · common/popup.jsx:127, AttackResultPopup:156 · encounter/MonsterAction:517, MonsterCardBody:410/:422/:439/:525/:547/:556/:558 · char-sheet/char-spells/SpellDetailPopup:592 + :593 (via spellDescriptionHtml:295-297) · modals/InlineChoiceModals:187 + modals/divine/DivineInterventionModal:69 (the true precedents). renderMarkdown (sanitize.js:66) — SpellDetails:27, WizardStepSpells:556, SpellListItem:28, RitualMasterModal:93, LogNarrativeEntry:23/:52, Chronicle:27, MarkdownPreview:15. renderMarkdownInline (sanitize.js:87) — CharSpecialActions:953.
- Verified no-sink neighbors: ElementalAttunementModal (its `<strong>` popup copies :129/:317/:731 ride the type:'popup' lane → CharSheet.modals sanitizeHtml; its :381 description feeds #14), SaveAttackAoeModal (feeds #14 via :1490), HexAbilityModal (test:115 guard pin), ElementalBurstModal (test:396 escaped-img pin), SearingVengeanceModal, HealingModals, AreaEffectTargetModalBase(.utils), ChromaticOrb and friends.
- Test-local stubs (not production sinks): CharClassFeatures.{ranger,fighter,paladin}.test.jsx:44/:51/:55 · CharSpells.Popups.restoration.test.jsx:126, .targetSelection.test.jsx:161/:198 · ElementalAttunementModal.{phase-flow:143-144, elemental-data:120-121, test:102-103} CreatureSelectionModal STUBS mirror the OLD raw-sink shape — update stubs to sanitizeHtml at wave dispatch so tests mirror the new contract · comment-only: LogWriteRejected.test.jsx:9, LogSinks.sanitize.test.jsx:3, CharInventory.rendering.test.jsx:119, CharCharacterAdvancement.coverage.test.jsx:12/:26, SaveAttackAoeModal.test-utils.jsx:12, MarkdownPreview.test.jsx:10.

## 3. Fix-wave plan (risk order: GM-authored faces first)

- **Wave A — SANITIZE, GM-authored legs (10 sites / 9 files):** #1 IllusoryReality, #2 BoonFate, #3 BendFate, #4 WarMagicSpell, #5 WarMagicCantrip, #6/#7 OpenHandTechnique, #8/#9 AttackRiderModal, #10 SecondaryTargetModal. Shape: sanitizeHtml() wrap (TacticalMaster:81 precedent) + never-return comment. Pin migrations: WarMagicSpellModal.test:96 (assertion survives, comment update); add TacticalMaster-style discriminating pins per file (allowed-tag survival + hostile-strip). Churn: ~9 test files, additive.
- **Wave B — SANITIZE, data-derived-markup legs (4 sites / 4 files):** #11 StepsOfTheFeyTaunt, #12 FeyReinforcements, #13 DragonCompanion, #14 CreatureSelectionModal:559 (+ decide #43 :561 co-fix here). Pin migrations: comment-only (StepsOfTheFeyTaunt ×4 lanes' innerHTML toBe pins SURVIVE; FeyReinforcements :223-235; DragonCompanion :101/:211; repulsion-breath :175 stale line ref). ElementalAttunement stub files mirror the new shape. Churn: ~8 test files, comments/refs only.
- **Wave C — PLAIN-ESCAPE, GM-authored (9 sites / 9 files):** #15-#23. Shape: sink → plain JSX text + never-return comment + mutation-proved escaped-render pins (HurlThroughHell/Clairvoyant shape). No pins found pinning injected HTML on these nine — all pin work additive. Churn: ~9 test files additive.
- **Wave D — PLAIN-ESCAPE, data-derived (18 sites / 18 files):** #24-#41. Shape as Wave C. Pin migrations (MIGRATE, never delete): WeaponKindMasteryModalResult.test:109-129 (invert fixture-markup leg; :98 survives), FiendishLegacyModal.test:276-291 (invert), MultiResistanceSelectionModal.test:147-161 (invert), PrimalCompanionBonusActionModal.test:14+:142 (mock → real plain copy). Comment-only updates: WeaponMasteryChoiceModal.test:13, ElementalAffinityModal.test:24, SacredWeaponModal.test:80/:110, FiendishLegacyModal.test:27, WeaponKindMasteryModalResult.test:93-94. Churn: ~4 assertion rewrites + ~5 comment updates. (SPLIT CANDIDATE at dispatch if scope warrants — e.g. D1 #24-#32 / D2 #33-#41.)
- **Wave E — documentation/adjudication (3 sites):** #42 MassHealModal NO-ACTION-SAFE verdict recorded (PP11); #44 ChoiceListModal dead component → OWNER ADJUDICATION (delete vs keep+wrap; #139-shape test-LIVE) → ruling package; #43 folded into Wave B decision.

## 4. Inconclusive traces — adjudicate at wave dispatch

1. **#10/#14 supplier census is sampled, not exhaustive.** CreatureSelectionModal/SecondaryTargetModal have 15+ consumer files; every markup/GM-data supplier verified (EA:381, SAOA:1490, CAP:90, CharBonusActions:110, ARM:128/:171, chooserDescription ×2, ShortRest/LongRest/SpecialActions/FeyTaunt statics) but function-form specs in CharActionSpellPopups:320 / CreatureTargetPopups lanes were not byte-enumerated. Bucket verdicts over-determined by verified suppliers; re-grep `description=|note=` at dispatch as the sanity net.
2. **#20 CombatSuperiorityModal result leg.** executeManeuver ~10 maneuver branches; every sampled branch plain (riposte string surgery at executeManeuver.js:400 on plain prose). Run the combatSuperiorityHandlerManeuver-*.test.js suites as the wave net.
3. **#41 BonusActionChoiceModal grant registry.** Four grant() legs + Fast Hands + data option rows verified plain; registry is data-EXTENSIBLE (future automation type could author markup-bearing descriptions). Classify P now; sanitizeHtml wrap is the defensive alternative if the owner prefers registry-proof over plain-shape purity.
4. **#28 WarBondChooserModal refusal legs** (warBondHandler.js:31/:113/:128) interpolate inventory weapon names — data-catalog on current bytes, but custom-magic-item names would make them player-authored. Bucket unchanged (P); awareness flag only.

## Known-pin list (re-verified at current bytes 2026-12-15)

Bug-item cites: WarMagicSpellModal.test.jsx:96 ✓ · WeaponKindMasteryModalResult.test.jsx:98 ✓ (+undiscovered sibling :129) · FeyReinforcementsModal.test.jsx:223 ✓ (assertions :229-235). Comment-only lanes: DragonCompanion :101/:211, ElementalAffinity :24, FiendishLegacy :27, SacredWeapon :80/:110, WeaponMasteryChoice :13. FIXTURE-ECHO behavioral pins the bug item did NOT list: FiendishLegacy :276-291, MultiResistance :147-161, PrimalCompanionBonusAction :14/:142, WeaponKindMastery :109-129. StepsOfTheFeyTaunt innerHTML pins (dreadfulStep:143, integration:162, tokenMove:229, refreshingStep:159) survive the Wave B SANITIZE fix untouched.