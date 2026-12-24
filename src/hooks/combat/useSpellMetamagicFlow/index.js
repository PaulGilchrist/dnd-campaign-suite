import React from 'react'
import { gateMetamagic as executeGateMetamagic } from '../useSpellMetamagicGates.js'
import { useConfirmableFlow } from '../useConfirmableFlow.js'
import { useMetamagicHandler } from './useMetamagicHandler.js'
import { useMultiTargetHandler } from './useMultiTargetHandler.js'
import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js'
import { useTwoStageHandlers } from './useTwoStageHandlers.js'
import { useCustomHandlers } from './useCustomHandlers.js'
import { useAreaEffectHandlers } from './useAreaEffectHandlers.js'
import { useComplexSpellHandlers } from './useComplexSpellHandlers.js'
import { hasMaterial } from '../../../services/rules/spells/materialComponents.js'
import { buildPendingStates } from './pendingStates.js'

export function useSpellMetamagicFlow({ playerStats, campaignName, onExecute, setSecondaryTargetModal, characters = [], setPopupHtml }) {
  const isSorcerer = playerStats?.class?.name === 'Sorcerer'
  const { setPending: cfSetPending, getPending, createConfirmHandler, createSkipHandler, clearPending: cfClearPending } = useConfirmableFlow(playerStats, campaignName)

  // Create handler factories
  const { handleConfirm, handleSkip } = useMetamagicHandler({ playerStats, campaignName, cfClearPending, getPending, onExecute, setPopupHtml })
  const { handleConfirm: handleMultiTargetConfirm, handleSkip: handleMultiTargetSkip } = useMultiTargetHandler(playerStats, campaignName, cfClearPending, getPending, onExecute)
  const simpleHandlers = useSimpleSpellHandlers({ createConfirmHandler, createSkipHandler, playerStats, campaignName, setPopupHtml, getPending, cfClearPending, onExecute, characters })
  const twoStageHandlers = useTwoStageHandlers({ playerStats, campaignName, cfClearPending, getPending, setPopupHtml })
  const customHandlers = useCustomHandlers({ playerStats, campaignName, cfClearPending, getPending, setPopupHtml, characters })
  // Run CK 2026-12-09: the Globe/AMF/Forcecage confirms ride createConfirmHandler
  // (payment, SP-005 refusal face, one canonical spell row) — getPending/
  // cfClearPending are no longer theirs to thread.
  const areaHandlers = useAreaEffectHandlers({ createConfirmHandler, createSkipHandler, playerStats, campaignName, setPopupHtml })
  const complexHandlers = useComplexSpellHandlers({ createConfirmHandler, playerStats, campaignName, cfClearPending, getPending, cfSetPending, setPopupHtml, onExecute })

  // Destructure all handlers from factories
  const {
    handleAidConfirm, handleAidSkip,
    handleBaneConfirm, handleBaneSkip,
    handleBlessConfirm, handleBlessSkip,
    handleFaerieFireConfirm, handleFaerieFireSkip,
    handleHolyAuraConfirm, handleHolyAuraSkip,
    handleSlowConfirm, handleSlowSkip,
    handleHasteConfirm, handleHasteSkip,
    handleInvisibilityConfirm, handleInvisibilitySkip,
    handleGreaterInvisibilityConfirm, handleGreaterInvisibilitySkip,
    handleFeignDeathConfirm, handleFeignDeathSkip,
    handleHealConfirm, handleHealSkip,
    handleHeroesFeastConfirm, handleHeroesFeastSkip,
    handleLongstriderConfirm, handleLongstriderSkip,
    handleTrueSeeingConfirm, handleTrueSeeingSkip,
    // LANE WW1 (bug-wind-walk-spells-tab-picker-never-renders): the Wind Walk
    // confirm runners are built by useSimpleSpellHandlers (SIMPLE_SPECS key
    // 'WindWalk') but were never re-exposed here, so BOTH sheet hosts
    // destructured undefined handlers against a defined pending.
    handleWindWalkConfirm, handleWindWalkSkip,
    handleSpareTheDyingConfirm, handleSpareTheDyingSkip,
    handleBeaconOfHopeConfirm, handleBeaconOfHopeSkip,
    handleAuraOfLifeConfirm, handleAuraOfLifeSkip,
    handleAuraOfPurityConfirm, handleAuraOfPuritySkip,
    handleCircleOfPowerConfirm, handleCircleOfPowerSkip,
    handleCompulsionConfirm, handleCompulsionSkip,
    handleAuraOfVitalityConfirm, handleAuraOfVitalitySkip,
    handleConfusionConfirm, handleConfusionSkip,
    handleDeathWardConfirm, handleDeathWardSkip,
    handleHeroismConfirm, handleHeroismSkip,
    handleGreaterRestorationConfirm, handleGreaterRestorationSkip,
    handleGreaterRestorationNoEffects,
    handleLesserRestorationConfirm, handleLesserRestorationSkip,
    handleCureWoundsConfirm, handleCureWoundsSkip,
    handleStinkingCloudConfirm, handleStinkingCloudSkip,
    handleWebConfirm, handleWebSkip,
    handleGreaseConfirm, handleGreaseSkip,
    handleRemoveCurseConfirm, handleRemoveCurseSkip,
    handleMageArmorConfirm, handleMageArmorSkip,
    handleForesightConfirm, handleForesightSkip,
    handleProtectionFromEvilAndGoodConfirm, handleProtectionFromEvilAndGoodSkip,
    handleRegenerateConfirm, handleRegenerateSkip,
    handleHealingWordConfirm, handleHealingWordSkip,
    handleSanctuaryConfirm, handleSanctuarySkip,
    handleSleetStormConfirm, handleSleetStormSkip,
    handleHoldMonsterConfirm, handleHoldMonsterSkip,
    handleHoldPersonConfirm, handleHoldPersonSkip,
    handlePolymorphConfirm, handlePolymorphSkip,
    handleAnimalFriendshipConfirm, handleAnimalFriendshipSkip,
    handleCharmPersonConfirm, handleCharmPersonSkip,
    handleCharmMonsterConfirm, handleCharmMonsterSkip,
    handleBanishmentConfirm, handleBanishmentSkip,
    handlePrismaticSprayConfirm, handlePrismaticSpraySkip,
    handleHexConfirm, handleHexSkip,
    handleRevivifyConfirm, handleRevivifySkip,
  } = simpleHandlers

  const {
    resistanceStage,
    protectionFromEnergyStage,
    enhanceAbilityStage,
    handleResistanceTargetSelect, handleResistanceTypeSelect, handleResistanceSkip,
    handleProtectionFromEnergyTargetSelect, handleProtectionFromEnergyTypeSelect, handleProtectionFromEnergySkip,
    handleEnhanceAbilityAbilitySelect, handleEnhanceAbilityConfirm, handleEnhanceAbilitySkip,
  } = twoStageHandlers

  const {
    handleBarkskinConfirm, handleBarkskinSkip,
    handlePassWithoutTraceConfirm, handlePassWithoutTraceSkip,
    handleProtectionFromPoisonConfirm, handleProtectionFromPoisonSkip,
    handleStoneSkinConfirm, handleStoneSkinSkip,
    handleWardingBondConfirm, handleWardingBondSkip,
  } = customHandlers

  const {
    handleGlobeConfirm, handleGlobeSkip,
    handleForcecageConfirm, handleForcecageSkip,
    handleAntimagicFieldConfirm, handleAntimagicFieldSkip,
  } = areaHandlers

  const {
    handleAnimalShapesTargetConfirm,
    handleTruePolymorphPathSelect,
    handleTruePolymorphTargetConfirm,
    handleTruePolymorphSkip,
    handleMagicMissileConfirm,
    handleMagicMissileSkip,
  } = complexHandlers

  const handleAnimalShapesSkip = createSkipHandler('animalShapes', (pending) => pending.creatureTargets)

  // B3-4 (shapechange-chooser-teardown): gateShapechange arms the 'shapechange'
  // pending, but the chooser's CONFIRM runner lives LOCALLY in
  // CreatureTargetPopups.jsx (PolymorphSelectionModal's form payload) — so the
  // flow exposes only the TEARDOWN seam. Both terminal seams route through it:
  // the local confirm after the transform settles, and cancel/Escape.
  // cfClearPending is the canonical dismissal (identity-guarded no-op when
  // nothing is armed — the handler-guards complex-skip shape).
  const handleShapechangeSkip = React.useCallback(() => {
    cfClearPending('shapechange')
  }, [cfClearPending])

  const gateMetamagic = React.useCallback(async (spell, metaCtx = {}) => {
    await executeGateMetamagic(spell, metaCtx, {
      hasMaterial, setPopupHtml, isSorcerer, playerStats, campaignName, cfSetPending, setSecondaryTargetModal, characters, onExecute
    })
  }, [isSorcerer, playerStats, campaignName, onExecute, cfSetPending, setSecondaryTargetModal, characters, setPopupHtml])

  // Pending state getters
  const {
    pendingMetamagic, pendingMultiTarget, pendingAid, pendingBane, pendingBless,
    pendingFaerieFire, pendingHolyAura, pendingBeaconOfHope, pendingSlow, pendingHaste,
    pendingEnhanceAbility, pendingBarkskin, pendingInvisibility, pendingGreaterInvisibility,
    pendingFeignDeath, pendingHeal, pendingHeroesFeast, pendingGreaterRestoration,
    pendingLesserRestoration, pendingMageArmor,
    pendingProtectionFromEvilAndGood, pendingProtectionFromPoison, pendingStoneSkin,
    pendingProtectionFromEnergy, pendingResistance, pendingRemoveCurse, pendingMagicMissile,
    pendingPassWithoutTrace, pendingGlobe, pendingForcecage, pendingAntimagicField,
    pendingRegenerate, pendingHealingWord, pendingCureWounds, pendingStinkingCloud, pendingWeb,
    pendingGrease,
    pendingAnimalFriendship, pendingAuraOfLife, pendingAuraOfPurity, pendingCircleOfPower,
    pendingCompulsion, pendingAuraOfVitality, pendingForesight, pendingLongstrider,
    pendingTrueSeeing, pendingWindWalk,
    pendingSpareTheDying, pendingPrismaticSpray, pendingConfusion, pendingRevivify,
    pendingSanctuary, pendingSleetStorm, pendingHoldMonster, pendingHoldPerson, pendingPolymorph,
    pendingShapechange, pendingAnimalShapes, pendingTruePolymorph, pendingCharmPerson,
    pendingCharmMonster, pendingBanishment, pendingHeroism, pendingHex, pendingDeathWard,
    pendingWardingBond,
  } = buildPendingStates(getPending)

  return {
    pendingMetamagic, pendingMultiTarget, pendingAid, pendingBane, pendingShapechange, pendingBless, pendingFaerieFire,
    handleFaerieFireConfirm, handleFaerieFireSkip, pendingHolyAura, pendingBeaconOfHope, pendingSlow, pendingHaste,
    pendingEnhanceAbility, pendingBarkskin, pendingInvisibility, pendingGreaterInvisibility, pendingHeal,
    pendingHeroesFeast, pendingGreaterRestoration, handleGreaterRestorationConfirm, handleGreaterRestorationSkip, pendingLesserRestoration, pendingMageArmor,
    pendingProtectionFromEvilAndGood, pendingProtectionFromPoison, pendingStoneSkin, pendingProtectionFromEnergy,
    pendingResistance, pendingRemoveCurse, pendingMagicMissile, pendingPassWithoutTrace, pendingGlobe, pendingForcecage,
    pendingAntimagicField, pendingRegenerate, handleRegenerateConfirm, handleRegenerateSkip, pendingHealingWord, handleHealingWordConfirm, handleHealingWordSkip, pendingCureWounds, handleCureWoundsConfirm, handleCureWoundsSkip, pendingStinkingCloud, handleStinkingCloudConfirm, handleStinkingCloudSkip, pendingWeb, handleWebConfirm, handleWebSkip, pendingGrease, handleGreaseConfirm, handleGreaseSkip,
    pendingAnimalFriendship, pendingAuraOfLife, pendingAuraOfPurity, pendingCircleOfPower, pendingCompulsion,
    pendingAuraOfVitality, pendingForesight,     pendingLongstrider, handleLongstriderConfirm, handleLongstriderSkip,
    pendingTrueSeeing, handleTrueSeeingConfirm, handleTrueSeeingSkip,
    // LANE WW1: gateWindWalk's pending + the SIMPLE_SPECS 'WindWalk' confirm
    // runner must reach the hosts (bug-wind-walk-spells-tab-picker-never-renders).
    pendingWindWalk, handleWindWalkConfirm, handleWindWalkSkip,
    pendingSpareTheDying, handleSpareTheDyingConfirm, handleSpareTheDyingSkip,
    pendingPrismaticSpray,
    handlePrismaticSprayConfirm, handlePrismaticSpraySkip,
    pendingRevivify, handleRevivifyConfirm, handleRevivifySkip,
    pendingConfusion, handleConfusionConfirm, handleConfusionSkip,
    pendingSanctuary, handleSanctuaryConfirm, handleSanctuarySkip, pendingSleetStorm, handleSleetStormConfirm, handleSleetStormSkip,
    pendingAnimalShapes, handleAnimalShapesTargetConfirm, handleAnimalShapesSkip,
    // B3-4: the Shapechange chooser's teardown seam — the local confirm runner
    // (CreatureTargetPopups) and the cancel button/Escape both clear through it.
    handleShapechangeSkip,
    pendingTruePolymorph, handleTruePolymorphPathSelect, handleTruePolymorphTargetConfirm, handleTruePolymorphSkip,
    handleGlobeConfirm, handleGlobeSkip, handleForcecageConfirm, handleForcecageSkip, handleAntimagicFieldConfirm, handleAntimagicFieldSkip,
    pendingHoldMonster, handleHoldMonsterConfirm, handleHoldMonsterSkip,
    pendingHoldPerson, handleHoldPersonConfirm, handleHoldPersonSkip,
    pendingPolymorph, handlePolymorphConfirm, handlePolymorphSkip,
    pendingCharmPerson, handleCharmPersonConfirm, handleCharmPersonSkip,
    pendingCharmMonster, handleCharmMonsterConfirm, handleCharmMonsterSkip,
    pendingBanishment, handleBanishmentConfirm, handleBanishmentSkip,
    pendingDeathWard, handleDeathWardConfirm, handleDeathWardSkip,
    pendingHeroism, handleHeroismConfirm, handleHeroismSkip,
    pendingHex, handleHexConfirm, handleHexSkip,
    handleAnimalFriendshipConfirm, handleAnimalFriendshipSkip,
    pendingWardingBond, handleWardingBondConfirm, handleWardingBondSkip,
    resistanceStage, enhanceAbilityStage, protectionFromEnergyStage,
    handleResistanceTargetSelect, handleResistanceTypeSelect, handleResistanceSkip,
    handleProtectionFromEnergyTargetSelect, handleProtectionFromEnergyTypeSelect, handleProtectionFromEnergySkip,
    handleEnhanceAbilityAbilitySelect, handleEnhanceAbilityConfirm, handleEnhanceAbilitySkip,
    gateMetamagic, handleConfirm, handleSkip, handleMultiTargetConfirm, handleMultiTargetSkip,
    handleAidConfirm, handleAidSkip, handleBaneConfirm, handleBaneSkip, handleBlessConfirm, handleBlessSkip,
    handleHolyAuraConfirm, handleHolyAuraSkip, handleBeaconOfHopeConfirm, handleBeaconOfHopeSkip,
    handleSlowConfirm, handleSlowSkip, handleHasteConfirm, handleHasteSkip,
    handleBarkskinConfirm, handleBarkskinSkip, handleInvisibilityConfirm, handleInvisibilitySkip,
    handleGreaterInvisibilityConfirm, handleGreaterInvisibilitySkip, pendingFeignDeath,
    handleFeignDeathConfirm, handleFeignDeathSkip, handleHealConfirm, handleHealSkip,
    handleHeroesFeastConfirm, handleHeroesFeastSkip, handleAuraOfLifeConfirm, handleAuraOfLifeSkip,
    handleAuraOfPurityConfirm, handleAuraOfPuritySkip, handleCircleOfPowerConfirm, handleCircleOfPowerSkip,
    handleCompulsionConfirm, handleCompulsionSkip, handleAuraOfVitalityConfirm, handleAuraOfVitalitySkip,
    handleLesserRestorationConfirm, handleLesserRestorationSkip,
    handleRemoveCurseConfirm, handleRemoveCurseSkip, handleMageArmorConfirm, handleMageArmorSkip,
    handleForesightConfirm, handleForesightSkip, handleProtectionFromEvilAndGoodConfirm,
    handleProtectionFromEvilAndGoodSkip,
    handleProtectionFromPoisonConfirm, handleProtectionFromPoisonSkip, handleStoneSkinConfirm,
    handleStoneSkinSkip, handlePassWithoutTraceConfirm, handlePassWithoutTraceSkip, handleGreaterRestorationNoEffects,
    handleMagicMissileConfirm, handleMagicMissileSkip,
  }
}
