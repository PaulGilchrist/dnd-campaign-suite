import React, { useEffect } from 'react';
import { setSkipFlag } from '../../services/automation/common/oncePerTurn.js';
import HealingPoolModal from './modals/divine/HealingPoolModal.jsx'
import HandOfHealingModal from './modals/shared/HandOfHealingModal.jsx'
import HandOfUltimateMercyModal from './modals/shared/HandOfUltimateMercyModal.jsx'
import FontOfMagicModal from './modals/FontOfMagicModal.jsx'
import ResourcePoolModal from './modals/ResourcePoolModal.jsx'
import WildCompanionModal from './modals/WildCompanionModal.jsx'
import SetConditionModal from './modals/shared/SetConditionModal.jsx'
import BlindnessDeafnessModal from './modals/BlindnessDeafnessModal.jsx'
import EyebiteEffectModal from './modals/EyebiteEffectModal.jsx'
// THEME 3 (owner ruling 2026-12-21 — Symbol build): the cast-lane glyph
// chooser (the GZ leg routes the cast to symbolHandler → this modal).
import SymbolGlyphModal from './modals/SymbolGlyphModal.jsx'
import AttackRiderModal from './modals/shared/AttackRiderModal.jsx'
import OpenHandTechniqueModal from './modals/OpenHandTechniqueModal.jsx'
import ShieldBashChoiceModal from './modals/ShieldBashChoiceModal.jsx'
import QuiveringPalmModal from './modals/QuiveringPalmModal.jsx'
import WeaponMasteryModal from './modals/WeaponMasteryModal.jsx'
import WeaponMasteryChoiceModal from './modals/WeaponMasteryChoiceModal.jsx'
import WeaponKindMasteryModal from './modals/WeaponKindMasteryModal.jsx'
import BastionOfLawModal from './modals/divine/BastionOfLawModal.jsx'
import CombatStanceModal from './modals/shared/CombatStanceModal.jsx'
import TeleportModal from './modals/TeleportModal.jsx'
import RevelationInFleshModal from './modals/RevelationInFleshModal.jsx'
import MoonlightStepResourceModal from './modals/MoonlightStepResourceModal.jsx'
import { handleApply } from '../../services/automation/handlers/class-cleric-paladin/bastionOfLawHandler.js'
import { applyTargetChoice } from '../../services/automation/handlers/combat/destructiveStrideHandler.js'
import { applyStarryChaliceHeal } from '../../services/rules/spells/postCastHealService.js'
import { getCombatContext } from '../../services/rules/combat/damageUtils.js'
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { sanitizeHtml } from '../../services/ui/sanitize.js'
import { logHealingToSSE } from '../../services/automation/common/healingRoll.js'
import { addEntry } from '../../services/ui/logService.js'
import SecondaryModals from './CharActionModals.SecondaryModals.jsx';
import { mergeModalStates } from './modalStateMerge.js';
import { isCunningStrikeFeatureName, resolveRoundStamp } from '../../services/automation/handlers/combat/cunningStrikeUtils.js';
import { getCurrentCombatRound, getCombatSummary } from '../../services/encounters/combatData.js';

const CLOCKWORK_CHOICE_MODAL_KEYS = {
    heal: 'clockworkCavalcadeHealModal',
    dispel: 'clockworkCavalcadeDispelModal',
    repair: 'clockworkCavalcadeRepairModal',
};

// NaN-GATE W2(c) SPLIT ruling (2026-12-18, .opencode/plans/test-maintain-gated.md
// Wave 2): the Healing Illusion HP `||` fold was a WRONG-VALUE fold — it
// fabricated the target's HP from secondary legs (combat summary, then
// hardcoded 0) whenever the runtime store was unresolved, and the resulting
// Math.min(0, currentHp + heal) could write 0 (killing targets). RULED LOUD
// REFUSAL — mirror the landed HealingIllusionModal parse-and-refuse law:
// unresolved HP means the target state is unknown; parse to null and refuse,
// never fabricate (no-fallbacks convention).
function parseHp(value) {
    if (value == null || value === '') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

const getFlurryTarget = (flurry) => flurry?.targets[flurry.currentIndex] ?? {};

const isMoonlightStepTeleport = (teleportModal) => teleportModal.action?.automation?.effect === 'moonlight_step_teleport';

const handleHealingIllusionConfirm = async (targetName, { payload, campaignName, onClose }) => {
    const { action, playerStats } = payload;
    const casterName = playerStats.name;
    // Validate-first (W2(c)): resolve the target's HP from the runtime store
    // BEFORE any write — an unresolved face refuses loudly with ZERO writes
    // (the buff stays, the modal stays open; the GM repairs the target HP and
    // the caster re-confirms).
    const storedCurrent = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const storedMax = targetName === playerStats.name
        ? playerStats.hitPoints
        : getRuntimeValue(targetName, 'hitPoints', campaignName);
    const currentHp = parseHp(storedCurrent);
    const maxHp = parseHp(storedMax);
    if (currentHp == null || maxHp == null) {
        console.error(
            `[CharActionModals] Refusing Healing Illusion heal for ${targetName}: unresolved runtime HP values ` +
            `(currentHitPoints=${JSON.stringify(storedCurrent)}, maxHp=${JSON.stringify(storedMax)}). No write performed.`
        );
        return;
    }
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = activeBuffs.filter(b => b.name !== action.name);
    setRuntimeValue(casterName, 'activeBuffs', newBuffs, campaignName);
    setRuntimeValue(casterName, 'invokeDuplicityAdvantageTargets', [], campaignName);
    const healAmount = playerStats.level || 1;
    const newHp = Math.min(maxHp, currentHp + healAmount);
    await setRuntimeValue(targetName, 'currentHitPoints', newHp, campaignName);
    logHealingToSSE(campaignName, {
        targetName,
        sourceName: action.name,
        actualHeal: newHp - currentHp,
        newHp,
        maxHp,
        healingName: 'Healing Illusion',
    });
    onClose();
};

function ResourcePoolsHostModals({ mergedModalState, setModalState, playerStats, campaignName }) {
    return (
        <>
            {mergedModalState.healingPoolModal && (
                <HealingPoolModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    name={mergedModalState.healingPoolModal.name}
                    poolMax={mergedModalState.healingPoolModal.pool}
                    poolExpression={mergedModalState.healingPoolModal.poolExpression}
                    isDicePool={mergedModalState.healingPoolModal.isDicePool}
                    dieType={mergedModalState.healingPoolModal.dieType}
                    resourceKey={mergedModalState.healingPoolModal.resourceKey}
                    alsoCures={mergedModalState.healingPoolModal.alsoCures}
                    cureCost={mergedModalState.healingPoolModal.cureCost}
                    bloodiedOnly={mergedModalState.healingPoolModal.bloodiedOnly}
                    restoringTouchConditions={mergedModalState.healingPoolModal.restoringTouchConditions}
                    maxDicePerUse={mergedModalState.healingPoolModal.maxDicePerUse}
                    creatureTargets={mergedModalState.healingPoolModal.creatureTargets}
                    resourceCost={mergedModalState.healingPoolModal.resourceCost}
                    onClose={() => setModalState({ healingPoolModal: null })}
                />
            )}
            {mergedModalState.handOfHealingModal && (
                <HandOfHealingModal
                    {...mergedModalState.handOfHealingModal}
                    campaignName={campaignName}
                    onClose={() => setModalState({ handOfHealingModal: null })}
                />
            )}
            {mergedModalState.handOfUltimateMercyModal && (
                <HandOfUltimateMercyModal
                    {...mergedModalState.handOfUltimateMercyModal}
                    campaignName={campaignName}
                />
            )}
            {mergedModalState.fontOfMagicModal && (
                <FontOfMagicModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => setModalState({ fontOfMagicModal: null })}
                />
            )}
            {mergedModalState.resourcePoolModal && (
                <ResourcePoolModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    automation={mergedModalState.resourcePoolModal.automation}
                    onClose={() => setModalState({ resourcePoolModal: null })}
                />
            )}
            {mergedModalState.moonlightStepResourceModal && (
                <MoonlightStepResourceModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    automation={mergedModalState.moonlightStepResourceModal.automation}
                    onClose={() => setModalState({ moonlightStepResourceModal: null })}
                />
            )}
            {mergedModalState.wildCompanionModal && (
                <WildCompanionModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => setModalState({ wildCompanionModal: null })}
                />
            )}
        </>
    );
}

function ConditionSetHostModals({ mergedModalState, setModalState, characters }) {
    return (
        <>
            {mergedModalState.setConditionModal && (
                <SetConditionModal
                    {...mergedModalState.setConditionModal}
                    characters={characters}
                    onClose={() => setModalState({ setConditionModal: null })}
                />
            )}
            {mergedModalState.blindnessDeafnessModal && (
                <BlindnessDeafnessModal
                    {...mergedModalState.blindnessDeafnessModal}
                    characters={characters}
                    onClose={() => setModalState({ blindnessDeafnessModal: null })}
                />
            )}
            {mergedModalState.eyebiteEffectModal && (
                <EyebiteEffectModal
                    {...mergedModalState.eyebiteEffectModal}
                    characters={characters}
                    onClose={() => setModalState({ eyebiteEffectModal: null })}
                />
            )}
            {mergedModalState.symbolGlyphModal && (
                <SymbolGlyphModal
                    {...mergedModalState.symbolGlyphModal}
                    onClose={() => setModalState({ symbolGlyphModal: null })}
                />
            )}
        </>
    );
}

function UnarmedTechniqueHostModals({ mergedModalState, setModalState, characters, flurryTarget, handleOpenHandFromFlurryConfirm, handleOpenHandFromFlurrySkip, resumeAttackPipeline }) {
    return (
        <>
            {mergedModalState.openHandTechniqueModal && (
                <OpenHandTechniqueModal
                    {...mergedModalState.openHandTechniqueModal}
                    characters={characters}
                    onClose={() => { setModalState({ openHandTechniqueModal: null }); window.dispatchEvent(new CustomEvent('target-effects-updated')); window.dispatchEvent(new CustomEvent('combat-summary-updated')); }}
                />
            )}
            {mergedModalState.shieldBashModal && (
                <ShieldBashChoiceModal
                    {...mergedModalState.shieldBashModal}
                    // fixpass#1075 — ruling #34(i): the characters roster rides the
                    // modal prop into applyShieldBashEffect's Prone-leg immunity
                    // gate (the #1073 OpenHandTechniqueModal :213 threading shape).
                    characters={characters}
                    onClose={() => { setModalState({ shieldBashModal: null }); window.dispatchEvent(new CustomEvent('target-effects-updated')); window.dispatchEvent(new CustomEvent('combat-summary-updated')); return resumeAttackPipeline?.(); }}
                />
            )}
            {mergedModalState.quiveringPalmModal && (
                <QuiveringPalmModal
                    {...mergedModalState.quiveringPalmModal}
                    onClose={() => { setModalState({ quiveringPalmModal: null }); window.dispatchEvent(new CustomEvent('target-effects-updated')); window.dispatchEvent(new CustomEvent('combat-summary-updated')); }}
                />
            )}
            {mergedModalState.openHandFromFlurry && (
                <OpenHandTechniqueModal
                    action={flurryTarget.action}
                    playerStats={flurryTarget.playerStats}
                    campaignName={flurryTarget.campaignName}
                    targetName={flurryTarget.targetName}
                    saveDc={mergedModalState.openHandFromFlurry.saveDc}
                    onClose={() => { handleOpenHandFromFlurrySkip(); window.dispatchEvent(new CustomEvent('target-effects-updated')); window.dispatchEvent(new CustomEvent('combat-summary-updated')); }}
                    onConfirm={(optionName) => {
                        // Return the dispatch promise (fixpass#510): the modal's
                        // onConfirm leg awaits it and its catch consumes a host
                        // REJECT — the visual latch's only release signal on the
                        // error path. Discarding it here re-wedges the committed
                        // face (dead-end) when applyOpenHandTechnique rejects.
                        // The refresh events stay synchronous, as before.
                        // fixpass#1073 — ruling #34(i): the characters roster
                        // rides the confirm argument into the host's
                        // applyOpenHandTechnique dispatch (the hook has no
                        // characters prop; this host does).
                        const pending = handleOpenHandFromFlurryConfirm({ optionName, characters });
                        window.dispatchEvent(new CustomEvent('target-effects-updated'));
                        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
                        return pending;
                    }}
                />
            )}
        </>
    );
}

function CharActionModals({
    playerStats,
    campaignName,
    characters,
    _rollSkillCheck,
    _rollAbilityCheck,
    modalState,
    spellModalState,
    setModalState,
    setSpellModalState,
    combatSuperiorityModal, setCombatSuperiorityModal,
    handleCombatSuperiorityConfirm,
    handleAttackRiderManeuverUse,
    handleAttackRiderManeuverSkip,
    handleSweepingAttackConfirm,
    handleBaitAndSwitchChoiceConfirm,
    handleCommanderStrikeChoiceConfirm,
    handleRallyChoiceConfirm,
    handleBulwarkOfForceConfirm,
    handleZealousPresenceConfirm,
    handlePsychicWhispersConfirm,
    handleNaturesSanctuaryConfirm,
    handleCoronaEnemySelectionConfirm,
    handleRadianceOfDawnConfirm,
    handleMantleOfInspirationConfirm,
    handleCelestialResilienceConfirm,
    handleCelestialResilienceSkip,
    handleVitalityOfTheTreeConfirm,
    handleInspiringSmiteConfirm,
    handleTricksterBlessingConfirm,
    handleBardicInspirationConfirm,
    handleInspiringMovementConfirm,
    handleOceanicGiftConfirm,
    handleDivineInterventionCast,
    pendingDamage,
    resumeAttackPipeline,
    buildCtx,
    buildCtxSync,
    rollDamage,
    setPopupHtml,
    mapName,
    handleMasteryClose,
    handleWeaponMasteryChoice,
    handleWeaponKindMasteryClose,
    handleDivineFuryDamageType,
    handleDivineFurySkip,
    handleGenericDamageTypeChoice,
    handleGenericDamageTypeSkip,
    handleDamageTypeModifierChoice,
    handleDamageTypeModifierSkip,
    handleElementalStrikesChoice,
    handleElementalStrikesSkip,
    handleEnhancedUnarmedChoice,
    handleEnhancedUnarmedSkip,
    handleFeatureChoiceConfirm,
    handleFeatureChoiceSkip,
    handleConstellationSelect,
    handleRecklessAttackConfirm,
    handleRecklessAttackCancel,
    handleBrutalStrikeConfirm,
    handleBrutalStrikeCancel,
    handleMassHealConfirm,
    handleClockworkCavalcadeHealConfirm,
    handleClockworkCavalcadeDispelConfirm,
    handleClockworkCavalcadeRepairConfirm,
    handleMassCureWoundsConfirm,
    handlePrayerOfHealingConfirm,
    handlePowerWordFortifyConfirm,
    handleMassHealingWordConfirm,
    handleFlurryOfBlowsConfirm,
    handleFlurryElementalStrikesChoice,
    handleFlurryElementalStrikesSkip,
    handleOpenHandFromFlurryConfirm,
    handleOpenHandFromFlurrySkip,
}) {
    const [combatSummary, setCombatSummary] = React.useState(null);
    const mergedModalState = React.useMemo(() => {
        return mergeModalStates(modalState, spellModalState);
    }, [modalState, spellModalState]);

    useEffect(() => {
        // Enter-seam dedupe (backlog 2026-11-22 SV): the campaign-select
        // callback pre-loads combatSummary into the combatData cache (from the
        // ONE shared enter-seam change-data GET) BEFORE it arms the sheet view,
        // so adopt that snapshot by reference instead of re-fetching the same
        // bytes on this mount (cache-first idiom of spellGates.js). The cache
        // stays live via Initiative's SSE seeding and every action-lane load.
        // Only a genuinely uncached mount (no board loaded yet) fetches.
        const cached = getCombatSummary(campaignName);
        if (cached) {
            setCombatSummary(cached);
            return;
        }
        getCombatContext(campaignName).then(cs => {
            if (cs) setCombatSummary(cs);
        });
    }, [campaignName]);

    const handleClockworkCavalcadeChoice = React.useCallback((choice) => {
        const choiceModal = mergedModalState.clockworkCavalcadeModal;
        if (!choiceModal) return;
        setModalState({ clockworkCavalcadeModal: null });
        const modalKey = CLOCKWORK_CHOICE_MODAL_KEYS[choice];
        if (modalKey) setModalState({ [modalKey]: choiceModal });
    }, [mergedModalState.clockworkCavalcadeModal, setModalState]);

    const handleStarryChaliceConfirm = async (targetName) => {
        setModalState({ starryChaliceHealModal: null });
        const result = await applyStarryChaliceHeal(targetName, campaignName);
        if (result) {
            setPopupHtml({
                type: 'heal',
                name: 'Starry Form: Chalice',
                formula: `${mergedModalState.starryChaliceHealModal.amount} HP`,
                rolls: [],
                total: mergedModalState.starryChaliceHealModal.amount,
                targetName: result.targetName,
                finalHeal: result.actualHeal,
            });
        }
    };

    // CLA-113 twin (epitome): ElementalEpitomeModal SELF-APPLIES applyResistanceChoice
    // and passes the RESULT PAYLOAD to onConfirm — re-calling applyResistanceChoice here
    // double-applied with the payload as chosenType (→ null at the handler's invalid-type
    // guard), so the confirm popup never mounted. Mount the payload the modal already
    // applied — the CharSpecialActions (host 2) twin: popup-only, no re-apply.
    const handleEpitomeConfirm = async (payload) => {
        setModalState({ epitomeModal: null });
        if (payload) {
            setPopupHtml(payload);
        }
    };

    // CLA-113: DestructiveStrideModal SELF-APPLIES the chosen type
    // (applyDamageTypeChoice) and passes the RESULT OBJECT to onConfirm — re-calling
    // applyDamageTypeChoice here double-applied and then returned null (chosenType was
    // the result object, not a DAMAGE_TYPE), so the target picker never mounted.
    // Mount result.payload directly — the CharSpecialActions (host 2) twin, byte-shape.
    const handleDestructiveStrideConfirm = async (result) => {
        setModalState({ destructiveStrideModal: null });
        if (result?.type === 'modal' && result.modalName === 'destructiveStrideTarget') {
            setModalState({ destructiveStrideTargetModal: result.payload });
        } else if (result?.payload) {
            setPopupHtml(result.payload);
        }
    };

    const handleDestructiveStrideTargetConfirm = async (targetName) => {
        const payload = mergedModalState.destructiveStrideTargetModal;
        setModalState({ destructiveStrideTargetModal: null });
        const result = await applyTargetChoice({
    action: payload?.action,
    playerStats,
    campaignName,
    targetName,
    chosenType: payload?.chosenType,
    martialArtsDie: payload?.martialArtsDie,
});
        if (result?.payload) {
            setPopupHtml(result.payload);
        }
    };

    // #567 scan fix #1: the type-picker stage ALREADY committed the activation
    // (applyDamageTypeChoice stamped destructiveStrideActive, granted the speed
    // buff + expiration arm, and logged the ability_use row BEFORE the target
    // picker mounted). Re-running skipTargetChoice here double-committed — a
    // second "no target chosen" ability_use row (false at this stage), a second
    // addExpiration arm, and a misleading popup. Mirror Host 2
    // (CharSpecialActions.jsx): ZERO-WRITE raw clear. The legit skip lane lives
    // in DestructiveStrideModal itself (pre-commit), not here.
    const handleDestructiveStrideTargetSkip = async () => {
        setModalState({ destructiveStrideTargetModal: null });
    };

    const buildHealingIllusionTargets = () => {
        const allCreatures = [...(characters || []), ...(combatSummary?.creatures || [])];
        const names = new Set(allCreatures.map(c => c.name));
        const result = Array.from(names)
            .map(name => {
                const creature = allCreatures.find(c => c.name === name);
                return { name: creature.name, type: creature.type, size: creature.size, currentHp: creature.currentHp, maxHp: creature.maxHp };
            });
        return result;
    };

    const buildInvokeDuplicityTargets = () => {
        const allCreatures = [...(characters || []), ...(combatSummary?.creatures || [])];
        const names = new Set(allCreatures.map(c => c.name));
        const result = Array.from(names)
            .map(name => {
                const creature = allCreatures.find(c => c.name === name);
                return { name: creature.name, type: creature.type, currentHp: creature.currentHp, maxHp: creature.maxHp };
            });
        return result;
    };

    const handleInvokeDuplicityConfirm = async (selectedAllyNames, payload, campaignName, onClose) => {
        const { playerStats } = payload;
        if (selectedAllyNames.length === 0) {
            onClose();
            return;
        }
        await setRuntimeValue(playerStats.name, 'invokeDuplicityAdvantageTargets', selectedAllyNames, campaignName);
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Improved Duplicity',
            description: `${playerStats.name} used Improved Duplicity, granting Advantage to ${selectedAllyNames.join(', ')}.`,
        }).catch((e) => { console.error("[charActionModals:log-error]", e); });
        window.dispatchEvent(new CustomEvent('buffs-updated'));
        onClose();
    };

    // IJ 2026-11-18: CS-family chooser close — a Cancel (no option applied)
    // latches the per-round decline exactly like the Charger/Stalker's Flurry
    // branches: the rider step (offerCunningStrikeModal) reads
    // `_cunningStrikeSkippedRound` and suppresses offers for the holder's rest
    // of the round. A successful Apply already stamped `_CunningStrike_usedRound`
    // for this round via markOncePerTurn (oncePerTurn is authored on every CS
    // variant), so the used-latch owns that lane — never stack a skip. Either
    // way resume the paused damage stage exactly once.
    const closeCunningStrikeRider = async (modalAction, modalPlayerStats, modalCampaignName) => {
        if (!isCunningStrikeFeatureName(modalAction?.name)) return;
        const usedRound = resolveRoundStamp(getRuntimeValue(modalPlayerStats.name, '_CunningStrike_usedRound', modalCampaignName));
        if (usedRound !== getCurrentCombatRound(modalCampaignName)) {
            await setSkipFlag('_cunningStrikeSkippedRound', modalPlayerStats, modalCampaignName);
        }
        await resumeAttackPipeline?.();
    };

    const handleAttackRiderClose = async () => {
        const modalAction = mergedModalState.attackRiderModal?.action;
        const modalPlayerStats = mergedModalState.attackRiderModal?.playerStats;
        const modalCampaignName = mergedModalState.attackRiderModal?.campaignName;
        setModalState({ attackRiderModal: null });
        window.dispatchEvent(new CustomEvent('target-effects-updated'));
        if (modalAction?.name === "Stalker's Flurry") {
            const optKey = `_${modalAction.name.replace(/\s+/g, '_')}_option`;
            const chosen = getRuntimeValue(modalPlayerStats.name, optKey, modalCampaignName);
            if (!chosen) {
                const skipKey = `_${modalAction.name.replace(/\s+/g, '_')}_skippedRound`;
                await setSkipFlag(skipKey, modalPlayerStats, modalCampaignName);
            }
            // CLA-326: the featureRiders step paused BEFORE proceedToDamage while
            // this modal was open. Resume so the triggering hit's weapon damage
            // lands; stalkersFlurryPostDamage (Sudden Strike) then runs downstream
            // off damage:applied. oncePerTurn is already stamped by applyRiderOption
            // (Apply path) or gated by the skip flag (Cancel path).
            await resumeAttackPipeline?.();
        }
        // Cunning Strike family close (no-op for other riders; the helper
        // guards on the CS-family name) — decline latch + resume, once.
        await closeCunningStrikeRider(modalAction, modalPlayerStats, modalCampaignName);
        // Charger: pause happens before damage lands. Latch the skip flag when
        // the player declines so later melee hits this round don't re-prompt,
        // then resume so the triggering hit's weapon damage applies.
        if (modalAction?.trigger === 'melee_hit_after_10ft_charge') {
            const base = `_${modalAction.name.replace(/\s+/g, '_')}`;
            const chosen = getRuntimeValue(modalPlayerStats.name, `${base}_option`, modalCampaignName);
            if (!chosen) {
                await setSkipFlag(`${base}_skippedRound`, modalPlayerStats, modalCampaignName);
            }
            await resumeAttackPipeline?.();
        }
    };

    const flurryTarget = getFlurryTarget(mergedModalState.openHandFromFlurry);

    return (
        <>
            <ResourcePoolsHostModals
                mergedModalState={mergedModalState}
                setModalState={setModalState}
                playerStats={playerStats}
                campaignName={campaignName}
            />
            <ConditionSetHostModals
                mergedModalState={mergedModalState}
                setModalState={setModalState}
                characters={characters}
            />
            {mergedModalState.attackRiderModal && (
                <AttackRiderModal
                    {...mergedModalState.attackRiderModal}
                    characters={characters}
                    onClose={handleAttackRiderClose}
                />
            )}
            <UnarmedTechniqueHostModals
                mergedModalState={mergedModalState}
                setModalState={setModalState}
                characters={characters}
                flurryTarget={flurryTarget}
                handleOpenHandFromFlurryConfirm={handleOpenHandFromFlurryConfirm}
                handleOpenHandFromFlurrySkip={handleOpenHandFromFlurrySkip}
                resumeAttackPipeline={resumeAttackPipeline}
            />
            {mergedModalState.weaponMasteryModal && (
                <WeaponMasteryModal
                    {...mergedModalState.weaponMasteryModal}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    targetName={null}
                    onClose={handleMasteryClose}
                />
            )}
            {mergedModalState.weaponMasteryChoiceModal && (
                <WeaponMasteryChoiceModal
                    {...mergedModalState.weaponMasteryChoiceModal}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => { setModalState({ weaponMasteryChoiceModal: null }); }}
                    onConfirm={handleWeaponMasteryChoice}
                />
            )}
            {mergedModalState.weaponKindMasteryModal && (
                <WeaponKindMasteryModal
                    {...mergedModalState.weaponKindMasteryModal}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={handleWeaponKindMasteryClose}
                />
            )}
            {mergedModalState.combatStanceModal && (
                <CombatStanceModal
                    {...mergedModalState.combatStanceModal}
                    onClose={() => { setModalState({ combatStanceModal: null }); window.dispatchEvent(new CustomEvent('buffs-updated')); }}
                />
            )}
            {mergedModalState.revelationInFleshModal && (
                <RevelationInFleshModal
                    {...mergedModalState.revelationInFleshModal}
                    onClose={() => { setModalState({ revelationInFleshModal: null }); window.dispatchEvent(new CustomEvent('buffs-updated')); }}
                />
            )}
            {mergedModalState.bastionOfLawModal && (
                <BastionOfLawModal
                    {...mergedModalState.bastionOfLawModal}
                    campaignName={campaignName}
                    onConfirm={async (spAmount, selectedTargetName) => {
                        const action = { name: mergedModalState.bastionOfLawModal.featureName, automation: mergedModalState.bastionOfLawModal.auto };
                        const result = await handleApply(action, playerStats, campaignName, spAmount, selectedTargetName);
                        if (result?.payload) {
                            setPopupHtml(result.payload);
                        }
                        setModalState({ bastionOfLawModal: null });
                    }}
                    onClose={() => setModalState({ bastionOfLawModal: null })}
                />
            )}
            {mergedModalState.teleportModal && (
                <TeleportModal
                    {...mergedModalState.teleportModal}
                    onClose={() => { setModalState({ teleportModal: null }); window.dispatchEvent(new CustomEvent('buffs-updated')); }}
                    isMoonlightStep={isMoonlightStepTeleport(mergedModalState.teleportModal)}
                />
            )}
            <SecondaryModals
                mergedModalState={mergedModalState}
                setModalState={setModalState}
                setSpellModalState={setSpellModalState}
                combatSuperiorityModal={combatSuperiorityModal}
                setCombatSuperiorityModal={setCombatSuperiorityModal}
                handleCombatSuperiorityConfirm={handleCombatSuperiorityConfirm}
                handleAttackRiderManeuverUse={handleAttackRiderManeuverUse}
                handleAttackRiderManeuverSkip={handleAttackRiderManeuverSkip}
                handleConstellationSelect={handleConstellationSelect}
                handleBulwarkOfForceConfirm={handleBulwarkOfForceConfirm}
                handleZealousPresenceConfirm={handleZealousPresenceConfirm}
                handlePsychicWhispersConfirm={handlePsychicWhispersConfirm}
                handleCoronaEnemySelectionConfirm={handleCoronaEnemySelectionConfirm}
                handleRadianceOfDawnConfirm={handleRadianceOfDawnConfirm}
                handleMantleOfInspirationConfirm={handleMantleOfInspirationConfirm}
                handleCelestialResilienceConfirm={handleCelestialResilienceConfirm}
                handleCelestialResilienceSkip={handleCelestialResilienceSkip}
                handleVitalityOfTheTreeConfirm={handleVitalityOfTheTreeConfirm}
                handleInspiringSmiteConfirm={handleInspiringSmiteConfirm}
                handleEpitomeConfirm={handleEpitomeConfirm}
                handleDestructiveStrideConfirm={handleDestructiveStrideConfirm}
                handleRecklessAttackConfirm={handleRecklessAttackConfirm}
                handleRecklessAttackCancel={handleRecklessAttackCancel}
                handleBrutalStrikeConfirm={handleBrutalStrikeConfirm}
                handleBrutalStrikeCancel={handleBrutalStrikeCancel}
                handleDivineInterventionCast={handleDivineInterventionCast}
                handleClockworkCavalcadeChoice={handleClockworkCavalcadeChoice}
                handleFlurryOfBlowsConfirm={handleFlurryOfBlowsConfirm}
                handleFlurryElementalStrikesChoice={handleFlurryElementalStrikesChoice}
                handleFlurryElementalStrikesSkip={handleFlurryElementalStrikesSkip}
                playerStats={playerStats}
                campaignName={campaignName}
                characters={characters}
                combatSummary={combatSummary}
                handleHealingIllusionConfirm={handleHealingIllusionConfirm}
                handleInvokeDuplicityConfirm={handleInvokeDuplicityConfirm}
                buildHealingIllusionTargets={buildHealingIllusionTargets}
                buildInvokeDuplicityTargets={buildInvokeDuplicityTargets}
                setPopupHtml={setPopupHtml}
                pendingDamage={pendingDamage}
                mapName={mapName}
                buildCtx={buildCtx}
                buildCtxSync={buildCtxSync}
                rollDamage={rollDamage}
                handleDivineFuryDamageType={handleDivineFuryDamageType}
                handleDivineFurySkip={handleDivineFurySkip}
                handleEnhancedUnarmedChoice={handleEnhancedUnarmedChoice}
                handleEnhancedUnarmedSkip={handleEnhancedUnarmedSkip}
                handleGenericDamageTypeChoice={handleGenericDamageTypeChoice}
                handleGenericDamageTypeSkip={handleGenericDamageTypeSkip}
                handleDamageTypeModifierChoice={handleDamageTypeModifierChoice}
                handleDamageTypeModifierSkip={handleDamageTypeModifierSkip}
                handleElementalStrikesChoice={handleElementalStrikesChoice}
                handleElementalStrikesSkip={handleElementalStrikesSkip}
                handleFeatureChoiceConfirm={handleFeatureChoiceConfirm}
                handleFeatureChoiceSkip={handleFeatureChoiceSkip}
                handleClockworkCavalcadeRepairConfirm={handleClockworkCavalcadeRepairConfirm}
                sanitizeHtml={sanitizeHtml}
                handleSweepingAttackConfirm={handleSweepingAttackConfirm}
                handleBaitAndSwitchChoiceConfirm={handleBaitAndSwitchChoiceConfirm}
                handleCommanderStrikeChoiceConfirm={handleCommanderStrikeChoiceConfirm}
                handleRallyChoiceConfirm={handleRallyChoiceConfirm}
                handleTricksterBlessingConfirm={handleTricksterBlessingConfirm}
                handleBardicInspirationConfirm={handleBardicInspirationConfirm}
                handleInspiringMovementConfirm={handleInspiringMovementConfirm}
                handleOceanicGiftConfirm={handleOceanicGiftConfirm}
                handleDestructiveStrideTargetConfirm={handleDestructiveStrideTargetConfirm}
                handleDestructiveStrideTargetSkip={handleDestructiveStrideTargetSkip}
                handleStarryChaliceConfirm={handleStarryChaliceConfirm}
                handleMassHealConfirm={handleMassHealConfirm}
                handleClockworkCavalcadeHealConfirm={handleClockworkCavalcadeHealConfirm}
                handleClockworkCavalcadeDispelConfirm={handleClockworkCavalcadeDispelConfirm}
                handleMassCureWoundsConfirm={handleMassCureWoundsConfirm}
                handlePrayerOfHealingConfirm={handlePrayerOfHealingConfirm}
                handlePowerWordFortifyConfirm={handlePowerWordFortifyConfirm}
                handleMassHealingWordConfirm={handleMassHealingWordConfirm}
                handleNaturesSanctuaryConfirm={handleNaturesSanctuaryConfirm}
            />
        </>
    );
}

export default CharActionModals;
