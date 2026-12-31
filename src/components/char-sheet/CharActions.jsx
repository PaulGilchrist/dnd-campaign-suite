import React, { useState, useEffect } from 'react'
import { assertCanAct } from '../../services/combat/assertCanAct.js'
import { useSyncedState } from '../../hooks/runtime/useSyncedState.js'
import { useRuntimeValue, getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { getCategories } from '../../services/character/featureCategories.js'
import { getActionSpellNames, applyPotentSpellcasting } from '../../services/ui/spellSectionUtils.js'
import { castableRowTestId } from '../../services/shared/castableRowTestId.js'
import { formatRange, formatWeaponRange, signFormatter, getAttackSpellLevel } from '../../services/ui/formatUtils.js'
import { resolveSpellDamageAtLevel, isAutoHitSpell, isHealOnlySpell, resolveHealExpression } from '../../services/rules/core/spellDamageUtils.js';
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js'
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js'
import { showWeaponMasteryPopup, buildFeatureDetailHtml } from '../../hooks/combat/useActionPopup.js'
import { useSpellUpcastFlow } from '../../hooks/combat/useSpellUpcastFlow.js'
import { computeFeatRangeEffects } from '../../services/character/featRangeService.js';
import { hasAutomation } from '../../services/combat/automation/automationService.js'
import { getInnateSorceryBonus } from '../../services/combat/buffs/buffService.js';
import { buildAttackContext, buildAttackContextSync } from '../../services/automation/contextBuilder.js';
import { applyAttackFeatureContext } from './CharActions.attackFeatureContext.js';
import { getEmpoweredSpellDescription } from '../../services/rules/spells/empoweredSpellService.js';
import { useActionSpellMetamagic } from '../../hooks/combat/useActionSpellMetamagic.js';
import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js';
import { useSimpleDamageRoll } from '../../hooks/combat/useSimpleDamageRoll.js';
import { useSpellPositionResolver } from '../../hooks/combat/useSpellPositionResolver.js';
import { useSpellCastExecutor } from '../../hooks/combat/useSpellCastExecutor.js';
import { getWeaponMastery } from '../../services/combat/weaponMasteryUtils.js';
import { getTargetFromAttacker, getCombatContext, getAttackerTargetName } from '../../services/rules/combat/damageUtils.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { executeHandler } from '../../services/automation/index.js';
import { addEntry } from '../../services/ui/logService.js';
import { toggleBuff } from '../../services/automation/common/buffToggle.js';
import { addExpiration } from '../../services/rules/effects/expirations.js';
import { createSaveListener, buildSaveDc } from '../../services/automation/common/savePrompt.js';
import CharActionModals from './CharActionModals.jsx';
import { mergeModalStates } from './modalStateMerge.js';
import CharActionSpellPopups from './CharActionSpellPopups.jsx';
import CharBonusActions from './CharBonusActions.jsx';
import useCharActionModals from './useCharActionModals.js';
import useInitiativeEffects from './useInitiativeEffects.js';
import useCharActionsAttackHandlers from './useCharActionsAttackHandlers.js';
import useExtraAttackChain from './useExtraAttackChain.js';
import useCharActionsModalHandlers from './useCharActionsModalHandlers.js';
import useCharActionsBaseActions from './useCharActionsBaseActions.js';
import useCharActionsEventListeners from './useCharActionsEventListeners.js';
import useCharActionsAutomation from './useCharActionsAutomation.js';
import useCharActionsCleave from './useCharActionsCleave.js';
import { getBaseActionTooltip } from './baseActionDescriptions.js';
import SecondaryTargetModal from './modals/shared/SecondaryTargetModal.jsx';
import TacticalMasterModal from './modals/TacticalMasterModal.jsx';
import { applyMasteryEffect } from '../../services/automation/handlers/combat/weaponMasteryHandler.js';
import { normalizeAutoDamage } from './useAttackDamageResolution.js';

import './CharActions.css'
import SectionGuide from './SectionGuide.jsx';

function resolveActionSpellRow(spell, playerStats) {
    const damageType = typeof spell.damage === 'string' ? '' : (spell.damage?.damage_type || '');
    // fixpass#300 (#22): heal-ONLY rows display the heal expression; a
    // damage+heal row (Vampiric Touch) displays its DAMAGE formula and rolls
    // its authored attack — the 'half_damage' heal is a post-damage
    // capability, not the row's display face.
    const resolvedDamage = isHealOnlySpell(spell)
        ? resolveHealExpression(spell, playerStats.level, playerStats.spellAbilities?.modifier || 0)
        : resolveSpellDamageAtLevel(spell, playerStats.level);
    const autoHit = isAutoHitSpell(spell);
    const isSpellAtk = !spell.dc;
    const hasAttackType = spell.attack_type != null && spell.attack_type !== '';
    const attackItem = { ...spell, type: 'Action', hitBonus: playerStats.spellAbilities?.toHit, saveDc: spell.dc ? playerStats.spellAbilities.saveDc : null, saveType: spell.dc?.dc_type, saveSuccess: spell.dc?.dc_success, damage: resolvedDamage, damageType };
    return { damageType, resolvedDamage, autoHit, isSpellAtk, hasAttackType, attackItem };
}

function renderActionSpellHitCell({ autoHit, isSpellAtk, hasAttackType, cannotAct, conditionAttackMode, toHit, exhaustionPenalty, saveDc, displaySaveDcBonus, dcType, attackItem, handleSpellAttackClick }) {
    if (autoHit) return <div></div>;
    if (isSpellAtk) {
        if (!hasAttackType) return <div></div>;
        const penalized = exhaustionPenalty > 0 || conditionAttackMode === 'disadvantage' || cannotAct ? ' stat--penalized' : '';
        return <div className={"clickable" + penalized + (cannotAct ? ' disabled-attack' : '')} aria-label={`${attackItem.name} attack roll`} onClick={() => handleSpellAttackClick(attackItem)}>{signFormatter.format(toHit - exhaustionPenalty)}</div>;
    }
    return <div className="save-dc-display">DC {saveDc + displaySaveDcBonus} {dcType}</div>;
}

function renderActionSpellTypeCell(spell, damageType) {
    return <div className='left'>{damageType || (isHealOnlySpell(spell) ? 'Healing' : 'Utility')}</div>;
}

function renderAutomationBadges(action, badgeSaveDc) {
    if (!hasAutomation(action)) return null;
    const auto = action.automation || {};
    const badges = [];
    // Save-vocabulary badge: 'save_attack' (generic save rows) + 'warping_implosion'
    // (the dedicated Aberrant capstone type) — two distinct live canonical types,
    // not a legacy dual-read; the CLA-384 fingerprint workaround is retired.
    if ((auto.type === 'save_attack' || auto.type === 'warping_implosion') && badgeSaveDc) badges.push(<span key="save-dc" className="automation-badge"> DC {badgeSaveDc} {auto.saveType}</span>);
    if (auto.type === 'healing_pool') badges.push(<span key="pool" className="automation-badge"> Pool: {auto.pool} HP</span>);
    if (auto.damage) badges.push(<span key="damage" className="automation-badge"> {auto.damage} {auto.damageType}</span>);
    return badges;
}

// Q5-C sleep-shake door (owner ruling 2026-11-29), W8-WIDENED (owner ruling
// 2026-11-30 W8=A — RAW full parity): the RAW wake affordance — "a sleeper
// wakes ... if another creature takes an action to shake it awake". Runtime-only
// row (SP-103 Shape-Shift idiom: CharSpecialActions.jsx:33). The gate now fires
// for ANY board creature carrying the 'unconscious' condition — WITH OR
// WITHOUT the sleep_staged te — covering Eyebite Asleep and rider-granted
// Unconscious, not just the staged Sleep/breath ladders. Two legs (see
// hasShakeableSleeper): (1) the Q5-C te leg, unchanged (sleep_staged te, both
// stages, scalar + array targets); (2) the W8 condition leg over the
// combatSummary creatures rows, reading BOTH vocabularies the handler's
// awakeTargets filter uses (players: runtime activeConditions plain strings;
// monsters: cs row conditions[].key — the dual-shape quirk
// sleepShakeHandler.confirm.test.js pins). The press rides the sibling
// hypnotic_pattern_shake lane unchanged: handleAutomationAction → executeHandler
// → HANDLER_MAP['sleep_shake'] → handle() range/condition target filters →
// modalMap 'sleepShake' → SleepShakeModal. Action-economy posture matches the
// sibling (W9=B owner ruling 2026-11-30): handleAutomationAction's assertCanAct
// gates the slot at press (UI-only denial) and the 'modal' result DEFERS the
// charge (plan §7.2) — SleepShakeModal's confirm seam then hard-consumes the
// Action exactly once (RAW "takes an action to shake it awake"); Cancel
// spends nothing. Pins: SleepShakeModal.economy-charge.test.jsx.
const SHAKE_AWAKE_ROW = {
    name: 'Shake Awake',
    automation: { type: 'sleep_shake', range: '5 ft' },
    description: 'Use your action to shake a creature within 5 feet out of magical sleep.',
};

// Gate predicate (module-scope: keeps CharActions' render complexity untouched):
// at least one OTHER creature on the board is a shakeable sleeper.
//  - te leg (Q5-C law): a 'sleep_staged' te — the sleeper vocabulary from
//    sleepService (te.target may be scalar or a per-instance array; the [0]
//    element is the sleeper, same reader law as sleepService.targetOf). Covers
//    the stage-1 'incapacitated' ladder rung, which is NOT yet unconscious.
//  - condition leg (W8 law): any combat-summary creature row carrying
//    'unconscious' — cs row conditions[].key (monster shape) OR its runtime
//    'activeConditions' plain strings (player shape; also catches Eyebite/
//    rider writes onto monster rows, a superset of the handler's per-type
//    split, and the handler's awakeTargets fallback list keeps row-visible ⇒
//    modal-has-targets). The runtime read is imperative (same non-reactive
//    merge law as Initiative.buildDisplayCreature / HandOfHealingModal's
//    getTargetConditions): the 'combatSummary' creatures subscription below is
//    the board wake; te churn (every staged-sleep producer, Eyebite included)
//    wakes on its own key.
// Self-exclusion: a sleeper cannot shake itself awake (handle() skips the
// shaker too — this only hides the tempting row).
function hasShakeableSleeper(effects, csCreatures, campaignName, selfName) {
    const teSleeper = (effects || []).some(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return te.effect === 'sleep_staged' && teTarget !== selfName;
    });
    if (teSleeper) return true;
    return (csCreatures || []).some(c => {
        if (!c || c.name === selfName) return false;
        const csConditions = Array.isArray(c.conditions) ? c.conditions : [];
        if (csConditions.some(cond => String(cond?.key ?? cond).toLowerCase() === 'unconscious')) return true;
        const stored = getRuntimeValue(c.name, 'activeConditions', campaignName) || [];
        return (Array.isArray(stored) ? stored : [])
            .some(cond => String(cond).toLowerCase() === 'unconscious');
    });
}

// The door's row rides the SAME feature-row pipeline as the character's own
// actions (no second render idiom).
function visibleFeatureActions(playerStats, categories, sleepersOnBoard) {
    const rows = (playerStats.actions || []).filter(a => !categories.featuresToIgnore.includes(a.name));
    return sleepersOnBoard ? [...rows, SHAKE_AWAKE_ROW] : rows;
}

function renderFeatureActionRow(action, playerStats, handleAutomationAction, setPopupHtml) {
    const auto = action.automation;
    const isMetamagic = action.name === 'Metamagic' && auto?.type === 'spell_modifier';
    const isClickable = action.details || hasAutomation(action);
    const handleClick = () => {
        if (hasAutomation(action)) {
            handleAutomationAction(action);
        } else {
            setPopupHtml(buildFeatureDetailHtml(action));
        }
    };
    const displayName = isMetamagic ? 'Empowered Spell' : action.name;
    const displayDesc = isMetamagic ? getEmpoweredSpellDescription(action, playerStats?.rules) : action.description;
    // fixpass#1238 (29=A display honesty): the badge DC IS the DC the handler
    // rolls — 'ability' rows resolve through the SAME buildSaveDc the save
    // lanes compute (8 + the row's authored saveAbility modifier +
    // proficiency; the RAW disk automation rides through unchanged, so the
    // display can never drift from the roll). The pre-#1238 badge read the
    // caster's SPELL save DC for every 'ability' row — a different number
    // whenever the two diverged (Dragonborn Breath Weapon / Aasimar rows
    // showed a DC the handler never rolled). Numeric saveDc rows pass
    // through byte-identical.
    const badgeSaveDc = auto?.saveDc === 'ability' ? buildSaveDc(auto, playerStats) : auto?.saveDc;
    return <div key={action.name}>
        <b className={isClickable ? "clickable" : ""} onClick={handleClick}>{displayName}:</b> <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(displayDesc) }}></span>
        {renderAutomationBadges(action, badgeSaveDc)}
    </div>;
}

function PendingActionModalsHost({
    showCleaveTargetSelection, cleaveSecondTargets, handleCleaveAttack, setShowCleaveTargetSelection, setCleaveSecondTargets,
    tacticalMasterModal, handleTacticalMasterConfirm, handleTacticalMasterDismiss, resumeAttackPipeline,
    playerStats, campaignName, modalState,
}) {
    return (
        <>
            {showCleaveTargetSelection && (
                <SecondaryTargetModal
                    title="Cleave — Choose Second Target"
                    targets={cleaveSecondTargets}
                    onTargetSelected={handleCleaveAttack}
                    onSkip={() => { setShowCleaveTargetSelection(false); setCleaveSecondTargets([]); }}
                    featureDescription="On a hit, the second creature takes weapon damage (no ability modifier to damage unless negative). Once per turn."
                />
            )}
            {tacticalMasterModal && (
                <TacticalMasterModal
                    attackName={tacticalMasterModal.attackName}
                    baseMastery={tacticalMasterModal.baseMastery}
                    replaceOptions={tacticalMasterModal.replaceOptions}
                    targetName={tacticalMasterModal.targetName}
                    isChoiceMode={tacticalMasterModal.isChoiceMode}
                    featureName={tacticalMasterModal.featureName}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onConfirm={async (chosenMastery) => { const result = await handleTacticalMasterConfirm(chosenMastery); await resumeAttackPipeline(); return result; }}
                    onClose={async () => { handleTacticalMasterDismiss(); await resumeAttackPipeline(); }}
                />
            )}
            {modalState.secondaryTargetModal && (
                // Owner ruling 2026-12-19 (:1121): COMPLETE THE SEAM — the
                // config spreads through WHOLE, the same fulfillment idiom as
                // the sibling SecondaryTargetModals host (<SecondaryTargetModal
                // {...build(state)} />): one spread, no per-field list to
                // drift, so a future config field can never be silently
                // dropped here again. Q14/#731 (E1+E2) landed the
                // skipLabel/onDismiss pass-through, but the hand list still
                // dropped every OTHER config field — the config-fulfilled/
                // DOM-unfulfilled class (Telepathic Speech + Maneuvering Ally
                // fell back to the fa-crosshairs default icon, the Flurry
                // Hand-of-Healing picker lost its confirmIcon).
                <SecondaryTargetModal {...modalState.secondaryTargetModal} />
            )}
        </>
    );
}

function getActionSpells(playerStats, campaignName) {
    const nameSet = getActionSpellNames(playerStats, campaignName);
    return (playerStats.spellAbilities?.spells || []).filter(spell => nameSet.has(spell.name));
}

function hasWeaponKindMastery(playerStats) {
    return (playerStats.automation?.passives || []).some(p => p.type === 'weapon_kind_mastery');
}

function renderCannotActLabel(cannotAct, cannotActReason) {
    if (!cannotAct) return null;
    return <span className='disabled-attack-label'>({cannotActReason || 'Incapacitated'})</span>;
}

function handleActionSpellDamageClick({ attackItem, spell, isSpellAtk, resolvedDamage, cannotAct, cannotActReason, resolveSpellDamage, actionGateMetamagic, campaignName, playerStats, setPopupHtml }) {
    // L5-001/RB-1115: the gate is fed the legacy cannotAct flag (+ the sheet's
    // condition reason when present) — a blocked press pops the shared
    // canTakeAction copy via setPopupHtml (UI-only, zero writes/logs).
    if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, cannotActReason, setPopupHtml, source: 'char-actions-spell-damage' }).allowed) return;
    // SINGLE ENTRY POINT for action spell casting:
    // - Save DC spells: resolveSpellDamage (from useActionSpellMetamagic) handles AoE modals + prepareSpellCast
    // - Non-save-DC spells: actionGateMetamagic is the single entry point (calls prepareSpellCast → spell slots, concentration)
    // NEVER call actionCastAction, castAction, or executeSpellCast directly from JSX onClick handlers.
    if (isSpellAtk && spell.saveDc) { resolveSpellDamage(attackItem); return; }
    if (isSpellAtk) { actionGateMetamagic(spell, {}); return; }
    if (resolvedDamage) { resolveSpellDamage(attackItem); return; }
    actionGateMetamagic(spell, {});
}

const CharActions = function CharActions({ playerStats, campaignName, exhaustionPenalty = 0, conditionAttackMode, conditionEffects, cannotAct, cannotActReason = null, mapName, onBuffsChange, characters, onSpellModalStateChange, spellModalState }) {
    const [actions, setActions] = useState([]);
    const [selectedActionSpell, setSelectedActionSpell] = useState(null);
    const [featRangeEffects, setFeatRangeEffects] = useState(null);
    const { saveDcBonus: displaySaveDcBonus } = getInnateSorceryBonus(playerStats.name, campaignName);
    const _activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName); (void _activeBuffs);
    const { popupHtml, setPopupHtml } = useDiceRollPopup();

    const getSpellDamageDisplay = React.useCallback((spell) => {
        if (isHealOnlySpell(spell)) {
            const spellCastingMod = playerStats.spellAbilities?.modifier || 0;
            return resolveHealExpression(spell, playerStats.level, spellCastingMod);
        }
        const resolved = resolveSpellDamageAtLevel(spell, playerStats.level);
        if (!resolved || spell.level !== 0) return resolved;
        return applyPotentSpellcasting(resolved, playerStats, campaignName);
    }, [playerStats, campaignName]);

    useEffect(() => {
        computeFeatRangeEffects(playerStats.feats, playerStats.rules, playerStats).then(setFeatRangeEffects).catch((e) => { console.error("[CharActions] Error:", e); });
    }, [playerStats.feats, playerStats.rules, playerStats]);

    useEffect(() => {
        fetch('/data/actions.json')
            .then(response => response.json())
            .then(data => setActions(data))
            .catch(error => console.error('Error loading actions:', error));
    }, []);

    const { rollAttack, rollDamage, rollSkillCheck, rollAbilityCheck } = useLoggedDiceRoll(playerStats.name, campaignName, {
        characters,
        autoDamageSource: 'char-actions',
        autoDamageRoll: async (autoDamage, isCrit) => {
            const { attack, ctx: ctxOverrides } = normalizeAutoDamage(autoDamage, isCrit, playerStats);
            await resolveAttackDamage(attack, ctxOverrides);
        },
    });

    const buildCtxSync = React.useCallback(async (attack, opts) => {
        const ctx = await buildAttackContextSync(attack, playerStats, campaignName, conditionAttackMode, opts);
        return applyAttackFeatureContext(ctx, conditionEffects);
    }, [playerStats, campaignName, conditionAttackMode, conditionEffects]);

    const buildCtx = React.useCallback(async (attack, opts) => {
        const ctx = await buildAttackContext({ attack, playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects: featRangeEffects || null, opts });
        return applyAttackFeatureContext(ctx, conditionEffects);
    }, [playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects, conditionEffects]);

    // Synced before useCharActionModals so its pause write can update this mirror
    // and TacticalMasterModal renders (CLA-351 / WM-003). Keyed on the valid shared
    // 'campaign' namespace (NOT campaignName) so the runtime store accepts the write.
    const [tacticalMasterModal, setTacticalMasterModal] = useSyncedState('campaign', 'tacticalMasterPending', null, campaignName);

    const {
        pendingDamage,
        modalState,
        setModalState: setModalStateInternal,
        resolveAttackDamage,
        resumeAttackPipeline,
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
        combatSuperiorityModal,
        setCombatSuperiorityModal,
        handleAttackRiderManeuverUse,
        handleAttackRiderManeuverSkip,
        handleCombatSuperiorityConfirm,
        handleFlurryOfBlowsConfirm,
        handleFlurryOfBlowsSkip,
        handleFlurryElementalStrikesChoice,
        handleFlurryElementalStrikesSkip,
        handleOpenHandFromFlurryConfirm,
        handleOpenHandFromFlurrySkip,
    } = useCharActionModals({
        playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects,
        popupHtml, setPopupHtml, rollDamage, rollAttack, buildCtx, buildCtxSync,
        setTacticalMasterModal,
    });

    const setModalState = React.useCallback((state) => {
        setModalStateInternal(state);
        if (onSpellModalStateChange) {
            onSpellModalStateChange(state);
        }
    }, [setModalStateInternal, onSpellModalStateChange]);

    const mergedModalState = React.useMemo(() => mergeModalStates(modalState, spellModalState), [modalState, spellModalState]);

    // IJ 2026-11-18: attack-chain dwell — while this sheet's popup host is staged
    // (popupHtml → `.popup-overlay > .popup-modal`, e.g. an attack result awaiting
    // Done/Cancel) or any of this sheet's modals is open (mergedModalState → e.g.
    // the `.sp-overlay` rider chooser), the overlay intercepts every pointer event
    // and a weapon press silently does nothing. Dim + aria-disable the weapon
    // activation cells for exactly that window so the press reads as blocked.
    // Purely per-client: derived from the sheet-local popup/modal state only
    // (never the runtime store, never a timer).
    const sheetModalMounted = Object.values(mergedModalState).some(v => v != null);
    const attackChainDwelling = popupHtml != null || sheetModalMounted;
    const dwellCls = attackChainDwelling ? ' attack-dwell-disabled' : '';
    const dwellAria = attackChainDwelling ? 'true' : undefined;

    // MA 2026-11-18 backlog, owner decision (auto-retire at chain mount): the
    // committed-damage result popup (popupHtml.damageApplied — the hp_change row
    // has ALREADY landed; the face is purely cosmetic) must never dwell as a
    // "click to dismiss" `.popup-modal` under a top-most rider-chain overlay:
    // every chain `.sp-overlay` (this sheet's chooser modals via mergedModalState
    // — charger/push-prone — or a campaign save prompt armed via the
    // pendingSavePrompts bucket — Shield Bash STR, poison, topple) intercepts
    // pointer events, so the popup's Done becomes unclickable under it and the
    // hint is a lie the user has to drain manually after the chain resolves
    // (playbook §2 OVERLAY DWELL DRAIN ORDER). Retire the popup at chain mount —
    // exactly the popup's own Done close (setPopupHtml(null): zero state, zero
    // log, damage truth already committed). Reactive in BOTH mount orders: the
    // effect re-runs when the popup arrives under an already-mounted chain and
    // when the chain arms over an already-mounted popup. A riderless commit
    // (no chooser, no save prompt) keeps the popup and its normal Done/click
    // dismissal untouched. Never gated on the staged Done-pending face (it has
    // autoDamage but no damageApplied) — staged damage still only commits or
    // honestly cancels. Purely per-client UI state; no timers.
    const pendingSavePrompts = useRuntimeValue('campaign', 'pendingSavePrompts', campaignName);
    // Q5-C door gate (2026-11-29), W8-widened (2026-11-30): see
    // hasShakeableSleeper above. The creatures subscription is the condition
    // leg's board wake (App.jsx adopts cs echoes BEFORE notifying, so the
    // getRuntimeValue reads inside the predicate land after the merge — same
    // wake-vs-read law HandOfHealingModal's live-cs subscription pins).
    const campaignTargetEffects = useRuntimeValue('campaign', 'targetEffects', campaignName);
    const combatCreatures = useRuntimeValue('combatSummary', 'creatures', campaignName);
    const sleepersOnBoard = hasShakeableSleeper(campaignTargetEffects, combatCreatures, campaignName, playerStats.name);
    // Rider-chain save prompts armed by this sheet's attacker (or by the
    // current popup's target) — the chain is mid-drain while any is live.
    // Shared by the damageApplied auto-retire below and the Extra Attack
    // chain drain watcher (useExtraAttackChain) — one predicate, one owner.
    const chainPromptArmed = React.useMemo(() => Object.values(pendingSavePrompts || {}).some(p =>
        p?.attackerName === playerStats.name || (!!popupHtml?.targetName && p?.targetName === popupHtml.targetName)),
    [pendingSavePrompts, playerStats.name, popupHtml]);
    useEffect(() => {
        if (popupHtml?.damageApplied !== true) return;
        if (sheetModalMounted || chainPromptArmed) setPopupHtml(null);
    }, [popupHtml, sheetModalMounted, chainPromptArmed, setPopupHtml]);

    const [showCleaveTargetSelection, setShowCleaveTargetSelection] = useSyncedState('campaign', 'cleavePending', false, campaignName);
    const [cleaveSecondTargets, setCleaveSecondTargets] = useSyncedState('campaign', 'cleaveSecondTargets', [], campaignName);

    // Event listeners extracted to hook
    useCharActionsEventListeners({
        setPopupHtml,
        setModalState,
        rollDamage,
        playerName: playerStats.name,
        campaignName,
        popupHtml,
        setRuntimeValue,
    });

    // Extra Attack chain — while a pressed Attack-action weapon row has
    // unused Extra Attack swings queued, stage the next swing's popup once
    // this sheet's popup/modal/save-prompt host has fully drained (the exact
    // dwell surface the attack-row dim above models).
    const { beginExtraAttackChain } = useExtraAttackChain({
        playerName: playerStats.name,
        campaignName,
        playerStats,
        popupHtml,
        sheetModalMounted,
        chainPromptArmed,
        buildCtx,
        rollAttack,
        exhaustionPenalty,
        getRuntimeValue,
        setRuntimeValue,
    });

    // Attack handlers extracted to hook
    const {
        handleAttackClick,
        handleRecklessAttackConfirm,
        handleRecklessAttackCancel,
        handleBrutalStrikeConfirm,
        handleBrutalStrikeCancel,
    } = useCharActionsAttackHandlers({
        cannotAct,
        buildCtx,
        rollAttack,
        exhaustionPenalty,
        playerName: playerStats.name,
        campaignName,
        setModalState,
        specialActions: playerStats.automation?.specialActions,
        passives: playerStats.automation?.passives,
        playerStats,
        getRuntimeValue,
        setRuntimeValue,
        setPopupHtml,
        beginExtraAttackChain,
    });

    // Modal handlers extracted to hook
    const {
        handleSweepingAttackConfirm,
        handleBaitAndSwitchChoiceConfirm,
        handleCommanderStrikeChoiceConfirm,
        handleRallyChoiceConfirm,
        handleBulwarkOfForceConfirm,
        handleZealousPresenceConfirm,
        handlePsychicWhispersConfirm,
        handleMassHealConfirm,
        handleClockworkCavalcadeHealConfirm,
        handleClockworkCavalcadeDispelConfirm,
        handleClockworkCavalcadeRepairConfirm,
        handleMassCureWoundsConfirm,
        handlePrayerOfHealingConfirm,
        handlePowerWordFortifyConfirm,
        handleMassHealingWordConfirm,
        handleNaturesSanctuaryConfirm,
        handleCoronaEnemySelectionConfirm,
        handleRadianceOfDawnConfirm,
        handleMantleOfInspirationConfirm,
        handleCelestialResilienceConfirm,
        handleCelestialResilienceSkip,
        handleInspiringSmiteConfirm,
        handleVitalityOfTheTreeConfirm,
        handleTricksterBlessingConfirm,
        handleBardicInspirationConfirm,
        handleInspiringMovementConfirm,
        handleOceanicGiftConfirm,
    } = useCharActionsModalHandlers({
        setPopupHtml,
        setModalState,
        modalState,
        mergedModalState,
    });

    // Automation handlers extracted to hook
    const {
        handleAutomationAction,
        handleDivineInterventionCast,
    } = useCharActionsAutomation({
        cannotAct,
        playerStats,
        campaignName,
        mapName,
        characters,
        conditionAttackMode,
        getRuntimeValue,
        setRuntimeValue,
        setPopupHtml,
        setModalState,
        modalState,
        rollDamage,
        rollAttack,
        executeHandler,
        addEntry,
        onBuffsChange,
    });

    // CLA-230: Moonlight Step pool-restore surface — the Druid summary tracker's
    // "Restore Uses" row dispatches this bus event; dispatch the feature's
    // resource_pool automation half via handleAutomationAction so resourcePoolHandler
    // opens MoonlightStepResourceModal (converts a level 2+ spell slot into
    // moonlightStepUses). The Bonus Actions "Moonlight Step:" row dispatches the
    // teleport half (executeHandler picks automation[0]), so the conversion half
    // otherwise has no reachable UI.
    useEffect(() => {
        const handleMoonlightStepRestore = () => {
            const poolInfo = (playerStats.automation?.actions || []).find(
                a => a.type === 'resource_pool' && a.conversion === 'spell_slot_to_moonlight_step'
            );
            if (!poolInfo) return;
            handleAutomationAction({ name: poolInfo.name, description: poolInfo.description || '', automation: poolInfo });
        };
        window.addEventListener('moonlight-step-restore', handleMoonlightStepRestore);
        return () => window.removeEventListener('moonlight-step-restore', handleMoonlightStepRestore);
    }, [handleAutomationAction, playerStats]);

    // Base actions (Hide, Dodge, Grapple, Disengage) extracted to hook
    const {
        handleHideAction,
        handleDodgeAction,
        handleGrappleAction,
        handleDisengageAction,
    } = useCharActionsBaseActions({
        cannotAct,
        getRuntimeValue,
        setRuntimeValue,
        rollSkillCheck,
        rollAbilityCheck,
        addEntry,
        setPopupHtml,
        playerStats,
        campaignName,
        exhaustionPenalty,
        conditionEffects,
        toggleBuff,
        addExpiration,
        loadCombatSummary,
        getMonsterData,
    });

    // Cleave/Tactical Master handlers extracted to hook — not yet used in JSX
    const {
        handleCleaveAttack,
        handleTacticalMasterConfirm,
        handleTacticalMasterDismiss,
    } = useCharActionsCleave({
        setShowCleaveTargetSelection,
        setCleaveSecondTargets,
        setTacticalMasterModal,
        campaignName,
        playerStats,
        rollDamage,
        getRuntimeValue,
        setRuntimeValue,
        addEntry,
        getCombatContext,
        createSaveListener,
        applyMasteryEffect,
    });

    useInitiativeEffects(playerStats, campaignName, rollDamage);

    const getTargetInfo = React.useCallback(async () => {
        const cs = await getCombatContext(campaignName);
        if (!cs) return null;
        const target = getTargetFromAttacker(cs, playerStats.name);
        if (target) return target;
        const overlayTargetName = getAttackerTargetName(cs, playerStats.name);
        if (overlayTargetName) return { name: overlayTargetName };
        return null;
    }, [playerStats.name, campaignName]);

    const handleSimpleDamageRoll = useSimpleDamageRoll(playerStats, campaignName, popupHtml, setPopupHtml);

    const {
        pendingActionMetamagic,
        handleActionMetamagicConfirm,
        handleActionMetamagicSkip,
        handleActionSpellDamageClick: resolveSpellDamage,
        handleSpellAttackClick,
    } = useActionSpellMetamagic({
        // Call shape = the hook's destructured contract EXACTLY (#1113 S37,
        // Class E): the dead handleDamageClick / exhaustionPenalty /
        // buildCtxSync / popupHtml pass-throughs were deleted — the hook
        // destructures neither nor rest-spreads, so it silently dropped them.
        playerStats,
        campaignName,
        mapName,
        cannotAct,
        setPopupHtml,
        rollAttack,
        rollDamage,
        buildCtx,
        handleAttackClick,
        setModalState,
        characters,
    });


    const { buildUpcastLevels } = useSpellUpcastFlow(playerStats, campaignName);

    const actionSpells = getActionSpells(playerStats, campaignName);
    const actionSpellNames = actionSpells.reduce((acc, spell) => { acc[spell.name] = spell; return acc; }, {});

    const actionAttacks = (playerStats.attacks || []).filter(a => a.type === 'Action');

    const handleActionSpellClick = (spellName) => {
        let spell = actionSpellNames[spellName];
        if (!spell) {
            spell = playerStats.spellAbilities?.spells?.find(s => s.name === spellName);
        }
        if (!spell) return;
        setSelectedActionSpell(spell);
    };

    const { resolvePositions: resolveActionSpellPositions, cachedPosRef: cachedActionCastPosRef } = useSpellPositionResolver(campaignName, mapName, playerStats.name);

    const { castAction: actionCastAction } = useSpellCastExecutor({ rollAttack, rollDamage, playerStats, getTargetInfo, campaignName, mapName, characters, setPopupHtml, extraMeta: { featEffects: featRangeEffects }, cachedPosRef: cachedActionCastPosRef, setModalState });

    // PP127 carrier delivery (owner ruling 2026-12-19 [2] — hub-side fold):
    // this lane's cast seam hands the executor a metaCtx carrying the LAZY
    // roll-flags carrier (metaCtx.attackRollFlags = () => the wired buildCtx
    // closure's output: forcedMode/advantageReason + the CLA-216 Lucky triple
    // — the canonical carrier shape the hub reads). The hub
    // (noSavePath.js handleNoSavePath) folds it at the roll decision point —
    // the provider fires ONLY where the roll is decided (#820 latch-theft law:
    // buildCtx consumes endSanctuaryOnAttackRoll / Stunning Strike / WM-008
    // one-shot te, so heal-only / save / Magic Missile / blocked casts never
    // call it). One seam covers EVERY gate path: damage cell, spellbook modal,
    // sorcerer confirm AND skip, cantrip/concentration lanes. The hit-chip lane
    // (useActionSpellMetamagic) keeps its own #868 caller-side fold —
    // byte-undisturbed.
    const actionCastWithRollFlags = React.useCallback((spell, metaCtx) => {
        actionCastAction(spell, { ...metaCtx, attackRollFlags: () => buildCtx(spell) });
    }, [actionCastAction, buildCtx]);

    const { pendingMetamagic: actionPendingMetamagic, gateMetamagic: actionGateMetamagic, handleConfirm: actionHandleConfirm, handleSkip: actionHandleSkip, pendingAid: actionPendingAid, handleAidConfirm: actionHandleAidConfirm, handleAidSkip: actionHandleAidSkip, pendingBane: actionPendingBane, handleBaneConfirm: actionHandleBaneConfirm, handleBaneSkip: actionHandleBaneSkip, pendingBless: actionPendingBless, handleBlessConfirm: actionHandleBlessConfirm, handleBlessSkip: actionHandleBlessSkip, pendingFaerieFire: actionPendingFaerieFire, handleFaerieFireConfirm: actionHandleFaerieFireConfirm, handleFaerieFireSkip: actionHandleFaerieFireSkip, pendingBeaconOfHope: actionPendingBeaconOfHope, handleBeaconOfHopeConfirm: actionHandleBeaconOfHopeConfirm, handleBeaconOfHopeSkip: actionHandleBeaconOfHopeSkip, pendingPassWithoutTrace: actionPendingPassWithoutTrace, handlePassWithoutTraceConfirm: actionHandlePassWithoutTraceConfirm, handlePassWithoutTraceSkip: actionHandlePassWithoutTraceSkip, pendingWindWalk: actionPendingWindWalk, handleWindWalkConfirm: actionHandleWindWalkConfirm, handleWindWalkSkip: actionHandleWindWalkSkip, pendingHaste: actionPendingHaste, handleHasteConfirm: actionHandleHasteConfirm, handleHasteSkip: actionHandleHasteSkip, pendingBarkskin: actionPendingBarkskin, handleBarkskinConfirm: actionHandleBarkskinConfirm, handleBarkskinSkip: actionHandleBarkskinSkip, pendingHeal: actionPendingHeal, handleHealConfirm: actionHandleHealConfirm, handleHealSkip: actionHandleHealSkip, pendingGreaterRestoration: actionPendingGreaterRestoration, handleGreaterRestorationConfirm: actionHandleGreaterRestorationConfirm, handleGreaterRestorationSkip: actionHandleGreaterRestorationSkip, handleGreaterRestorationNoEffects: actionHandleGreaterRestorationNoEffects, pendingRemoveCurse: actionPendingRemoveCurse, handleRemoveCurseConfirm: actionHandleRemoveCurseConfirm, handleRemoveCurseSkip: actionHandleRemoveCurseSkip, pendingMagicMissile: actionPendingMagicMissile, handleMagicMissileConfirm: actionHandleMagicMissileConfirm, handleMagicMissileSkip: actionHandleMagicMissileSkip, pendingMageArmor: actionPendingMageArmor, handleMageArmorConfirm: actionHandleMageArmorConfirm, handleMageArmorSkip: actionHandleMageArmorSkip, pendingCureWounds: actionPendingCureWounds, handleCureWoundsConfirm: actionHandleCureWoundsConfirm, handleCureWoundsSkip: actionHandleCureWoundsSkip, pendingRevivify: actionPendingRevivify, handleRevivifyConfirm: actionHandleRevivifyConfirm, handleRevivifySkip: actionHandleRevivifySkip } = useSpellMetamagicFlow({ playerStats: playerStats, campaignName: campaignName, onExecute: actionCastWithRollFlags, setSecondaryTargetModal: setModalState, characters: characters, setPopupHtml: setPopupHtml });

    const handleActionSpellCast = React.useCallback(async (spell, metaCtx) => {
        setSelectedActionSpell(null);
        await resolveActionSpellPositions();
        actionGateMetamagic(spell, metaCtx);
    }, [actionGateMetamagic, resolveActionSpellPositions]);

    const showMastery = playerStats.rules === '2024' && hasWeaponKindMastery(playerStats);

    const categories = getCategories(playerStats.rules || '5e');

    return (
        <div className="char-actions">
            {/*
             * CHAR ACTIONS — Spells with casting time of "Action" that deal damage or healing.
             * These are spells that go on the action bar of the character sheet.
             * Use getActionSpellNames() to determine which spells belong here.
             *
             * MODALS/HANDLERS: Action-based spells that need target selection or complex automation
             * go in CharActionModals.jsx and CharActionSpellPopups.jsx (e.g. Aid, Greater Restoration,
             * Mass Cure Wounds, Mass Healing Word, Prayer of Healing, Power Word Fortify, etc.).
             * These are triggered from the action spell cast flow, not from CharSpells.
             *
             * DO NOT put reaction or bonus action spell handlers here.
             */}
            <div>
                <SectionGuide section="actions" />
                {renderCannotActLabel(cannotAct, cannotActReason)}
                <div className={`attacks ${showMastery ? 'mastery-enabled' : ''}`}>
                    <div className='left'><b>Name</b></div>
                    <div><b>Level</b></div>
                    <div><b>Range</b></div>
                    <div><b>Hit</b></div>
                    <div><b>Damage</b></div>
                    <div className='left'><b>Type</b></div>
                    {showMastery && <div><b>Mastery</b></div>}
                    {actionAttacks.map((attack) => {
                        const attackLevel = getAttackSpellLevel(playerStats.spellAbilities, attack.name);
                        const attackItem = { ...attack };
                        const sacredWeaponBonus = (() => {
                            const buffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName) || [];
                            if (!Array.isArray(buffs) || !buffs.some(b => b.effect === 'sacred_weapon')) return 0;
                            if (attack.weaponType !== 'melee' && attack.weaponType !== 'unarmed') return 0;
                            const cha = playerStats.abilities?.find(a => a.name === 'Charisma');
                            return Math.max(1, cha?.bonus || 0);
                        })();
                        const effectiveHit = attack.hitBonus + sacredWeaponBonus;
                        const hitTitle = sacredWeaponBonus > 0
                            ? `Base: +${attack.hitBonus}, Sacred Weapon: +${sacredWeaponBonus}`
                            : undefined;
                        return <React.Fragment key={attack.name}>
                            <div className={'left clickable' + dwellCls} aria-disabled={dwellAria} onClick={() => handleAttackClick(attackItem)}>{attack.name}</div>
                            <div>{attackLevel != null ? (attackLevel === 0 ? 'Cantrip' : attackLevel) : ''}</div>
                            <div>{formatWeaponRange(attack)}</div>
                            {attack.saveDc
                                ? <div className="save-dc-display">DC {attack.saveDc + displaySaveDcBonus} {attack.saveType}</div>
                                : <div className={"clickable" + (exhaustionPenalty > 0 || conditionAttackMode === 'disadvantage' || cannotAct ? " stat--penalized" : "") + (cannotAct ? " disabled-attack" : "") + dwellCls} aria-disabled={dwellAria} title={hitTitle} aria-label={`${attack.name} attack roll`} onClick={() => handleAttackClick(attackItem)}>{signFormatter.format(effectiveHit - exhaustionPenalty)}</div>}
                            <div className={(attack.damage ? "clickable" : "") + (attack.damage ? dwellCls : "")} aria-disabled={attack.damage ? dwellAria : undefined} aria-label={attack.damage ? `${attack.name} damage roll` : undefined} onClick={() => {
                                // L5-001/RB-1115: cannotAct fed into the gate —
                                // blocked press pops the shared reason (UI-only).
                                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, cannotActReason, setPopupHtml, source: 'char-actions-attack-damage' }).allowed) return;
                                if (attack.saveDc) { resolveSpellDamage(attackItem); return; }
                                handleSimpleDamageRoll(attackItem);
                            }}>{attack.damage}</div>
                            <div className='left'>{attack.damageType}</div>
                            {showMastery && (() => { const mastery = getWeaponMastery(attack.name, attack, playerStats); return <div className={mastery ? "clickable" : ""} onClick={() => { if (mastery) showWeaponMasteryPopup(mastery, setPopupHtml); }}>{mastery}</div>; })()}
                        </React.Fragment>;
                    })}
                    {actionSpells.map((spell) => {
                        const { damageType, resolvedDamage, autoHit, isSpellAtk, hasAttackType, attackItem } = resolveActionSpellRow(spell, playerStats);
                        return <React.Fragment key={spell.name}>
                            <div className='left clickable' title='Open spell details to cast' data-testid={castableRowTestId(spell.name)} onClick={() => handleActionSpellClick(spell.name)}><i className="fa-solid fa-wand-magic-sparkles spell-cast-icon" aria-hidden="true"></i>{spell.name}</div>
                            <div>{spell.level === 0 ? 'Cantrip' : spell.level}</div>
                            <div>{formatRange(spell.range)}</div>
                            {renderActionSpellHitCell({ autoHit, isSpellAtk, hasAttackType, cannotAct, conditionAttackMode, toHit: playerStats.spellAbilities?.toHit, exhaustionPenalty, saveDc: playerStats.spellAbilities?.saveDc, displaySaveDcBonus, dcType: spell.dc?.dc_type, attackItem, handleSpellAttackClick })}
                            <div className={resolvedDamage ? "clickable" : ""} aria-label={resolvedDamage ? `${spell.name} damage roll` : undefined} onClick={() => handleActionSpellDamageClick({ attackItem, spell, isSpellAtk, resolvedDamage, cannotAct, cannotActReason, resolveSpellDamage, actionGateMetamagic, campaignName, playerStats, setPopupHtml })}>{getSpellDamageDisplay(spell)}</div>
                            {renderActionSpellTypeCell(spell, damageType)}
                            {showMastery && <div></div>}
                        </React.Fragment>;
                    })}
                </div>
                <div className='half-line'></div>
                <CharActionModals
                    playerStats={playerStats}
                    campaignName={campaignName}
                    mapName={mapName}
                    characters={characters}
                    modalState={modalState}
                    spellModalState={spellModalState}
                    setModalState={setModalState}
                    setSpellModalState={onSpellModalStateChange}
                    combatSuperiorityModal={combatSuperiorityModal}
                    setCombatSuperiorityModal={setCombatSuperiorityModal}
                    handleCombatSuperiorityConfirm={handleCombatSuperiorityConfirm}
                    handleAttackRiderManeuverUse={handleAttackRiderManeuverUse}
                    handleAttackRiderManeuverSkip={handleAttackRiderManeuverSkip}
                    handleSweepingAttackConfirm={handleSweepingAttackConfirm}
                    handleBaitAndSwitchChoiceConfirm={handleBaitAndSwitchChoiceConfirm}
                    handleCommanderStrikeChoiceConfirm={handleCommanderStrikeChoiceConfirm}
                    handleRallyChoiceConfirm={handleRallyChoiceConfirm}
                    handleBulwarkOfForceConfirm={handleBulwarkOfForceConfirm}
                    handleZealousPresenceConfirm={handleZealousPresenceConfirm}
                    handlePsychicWhispersConfirm={handlePsychicWhispersConfirm}
                    handleNaturesSanctuaryConfirm={handleNaturesSanctuaryConfirm}
                    handleCoronaEnemySelectionConfirm={handleCoronaEnemySelectionConfirm}
                    handleRadianceOfDawnConfirm={handleRadianceOfDawnConfirm}
                    handleMantleOfInspirationConfirm={handleMantleOfInspirationConfirm}
                    handleCelestialResilienceConfirm={handleCelestialResilienceConfirm}
                    handleCelestialResilienceSkip={handleCelestialResilienceSkip}
                    handleInspiringSmiteConfirm={handleInspiringSmiteConfirm}
                    handleVitalityOfTheTreeConfirm={handleVitalityOfTheTreeConfirm}
                    handleTricksterBlessingConfirm={handleTricksterBlessingConfirm}
                    handleBardicInspirationConfirm={handleBardicInspirationConfirm}
                    handleInspiringMovementConfirm={handleInspiringMovementConfirm}
                    handleOceanicGiftConfirm={handleOceanicGiftConfirm}
                    handleDivineInterventionCast={handleDivineInterventionCast}
                    pendingDamage={pendingDamage}
                    resumeAttackPipeline={resumeAttackPipeline}
                    buildCtx={buildCtx}
                    buildCtxSync={buildCtxSync}
                    rollDamage={rollDamage}
                    setPopupHtml={setPopupHtml}
                    mapName={mapName}
                    handleMasteryClose={handleMasteryClose}
                    handleWeaponMasteryChoice={handleWeaponMasteryChoice}
                    handleWeaponKindMasteryClose={handleWeaponKindMasteryClose}
                    handleDivineFuryDamageType={handleDivineFuryDamageType}
                    handleDivineFurySkip={handleDivineFurySkip}
                    handleGenericDamageTypeChoice={handleGenericDamageTypeChoice}
                    handleGenericDamageTypeSkip={handleGenericDamageTypeSkip}
                    handleDamageTypeModifierChoice={handleDamageTypeModifierChoice}
                    handleDamageTypeModifierSkip={handleDamageTypeModifierSkip}
                    handleElementalStrikesChoice={handleElementalStrikesChoice}
                    handleElementalStrikesSkip={handleElementalStrikesSkip}
                    handleEnhancedUnarmedChoice={handleEnhancedUnarmedChoice}
                    handleEnhancedUnarmedSkip={handleEnhancedUnarmedSkip}
                    handleFeatureChoiceConfirm={handleFeatureChoiceConfirm}
                    handleFeatureChoiceSkip={handleFeatureChoiceSkip}
                    handleConstellationSelect={handleConstellationSelect}
                    handleRecklessAttackConfirm={handleRecklessAttackConfirm}
                    handleRecklessAttackCancel={handleRecklessAttackCancel}
                    handleBrutalStrikeConfirm={handleBrutalStrikeConfirm}
                    handleBrutalStrikeCancel={handleBrutalStrikeCancel}
                    handleMassHealConfirm={handleMassHealConfirm}
                    handleClockworkCavalcadeHealConfirm={handleClockworkCavalcadeHealConfirm}
                    handleClockworkCavalcadeDispelConfirm={handleClockworkCavalcadeDispelConfirm}
                    handleClockworkCavalcadeRepairConfirm={handleClockworkCavalcadeRepairConfirm}
                    handleMassCureWoundsConfirm={handleMassCureWoundsConfirm}
                    handlePrayerOfHealingConfirm={handlePrayerOfHealingConfirm}
                    handlePowerWordFortifyConfirm={handlePowerWordFortifyConfirm}
                    handleMassHealingWordConfirm={handleMassHealingWordConfirm}
                    handleFlurryOfBlowsConfirm={handleFlurryOfBlowsConfirm}
                    handleFlurryOfBlowsSkip={handleFlurryOfBlowsSkip}
                    handleFlurryElementalStrikesChoice={handleFlurryElementalStrikesChoice}
                    handleFlurryElementalStrikesSkip={handleFlurryElementalStrikesSkip}
                    handleOpenHandFromFlurryConfirm={handleOpenHandFromFlurryConfirm}
                    handleOpenHandFromFlurrySkip={handleOpenHandFromFlurrySkip}
                />
                <CharActionSpellPopups
                    playerStats={playerStats}
                    campaignName={campaignName}
                    selectedActionSpell={selectedActionSpell}
                    setSelectedActionSpell={setSelectedActionSpell}
                    buildUpcastLevels={buildUpcastLevels}
                    handleActionSpellCast={handleActionSpellCast}
                    actionPendingMetamagic={actionPendingMetamagic}
                    actionHandleConfirm={actionHandleConfirm}
                    actionHandleSkip={actionHandleSkip}
                    actionPendingAid={actionPendingAid}
                    actionHandleAidConfirm={actionHandleAidConfirm}
                    actionHandleAidSkip={actionHandleAidSkip}
                    actionPendingBane={actionPendingBane}
                    actionHandleBaneConfirm={actionHandleBaneConfirm}
                    actionHandleBaneSkip={actionHandleBaneSkip}
                    actionPendingBless={actionPendingBless}
                    actionHandleBlessConfirm={actionHandleBlessConfirm}
                    actionHandleBlessSkip={actionHandleBlessSkip}
                    actionPendingFaerieFire={actionPendingFaerieFire}
                    actionHandleFaerieFireConfirm={actionHandleFaerieFireConfirm}
                    actionHandleFaerieFireSkip={actionHandleFaerieFireSkip}
                    actionPendingBeaconOfHope={actionPendingBeaconOfHope}
                    actionHandleBeaconOfHopeConfirm={actionHandleBeaconOfHopeConfirm}
                    actionHandleBeaconOfHopeSkip={actionHandleBeaconOfHopeSkip}
                    actionPendingPassWithoutTrace={actionPendingPassWithoutTrace}
                    actionHandlePassWithoutTraceConfirm={actionHandlePassWithoutTraceConfirm}
                    actionHandlePassWithoutTraceSkip={actionHandlePassWithoutTraceSkip}
                    actionPendingWindWalk={actionPendingWindWalk}
                    actionHandleWindWalkConfirm={actionHandleWindWalkConfirm}
                    actionHandleWindWalkSkip={actionHandleWindWalkSkip}
                    actionPendingHaste={actionPendingHaste}
                    actionHandleHasteConfirm={actionHandleHasteConfirm}
                    actionHandleHasteSkip={actionHandleHasteSkip}
                    actionPendingBarkskin={actionPendingBarkskin}
                    actionHandleBarkskinConfirm={actionHandleBarkskinConfirm}
                    actionHandleBarkskinSkip={actionHandleBarkskinSkip}
                    actionPendingHeal={actionPendingHeal}
                    actionHandleHealConfirm={actionHandleHealConfirm}
                    actionHandleHealSkip={actionHandleHealSkip}
                    actionPendingGreaterRestoration={actionPendingGreaterRestoration}
                    actionHandleGreaterRestorationConfirm={actionHandleGreaterRestorationConfirm}
                    actionHandleGreaterRestorationSkip={actionHandleGreaterRestorationSkip}
                    actionHandleGreaterRestorationNoEffects={actionHandleGreaterRestorationNoEffects}
                    actionPendingRemoveCurse={actionPendingRemoveCurse}
                    actionHandleRemoveCurseConfirm={actionHandleRemoveCurseConfirm}
                    actionHandleRemoveCurseSkip={actionHandleRemoveCurseSkip}
                    actionPendingMagicMissile={actionPendingMagicMissile}
                    actionHandleMagicMissileConfirm={actionHandleMagicMissileConfirm}
                    actionHandleMagicMissileSkip={actionHandleMagicMissileSkip}
                    actionPendingMageArmor={actionPendingMageArmor}
                    actionHandleMageArmorConfirm={actionHandleMageArmorConfirm}
                    actionHandleMageArmorSkip={actionHandleMageArmorSkip}
                    actionPendingCureWounds={actionPendingCureWounds}
                    actionHandleCureWoundsConfirm={actionHandleCureWoundsConfirm}
                    actionHandleCureWoundsSkip={actionHandleCureWoundsSkip}
                    actionPendingRevivify={actionPendingRevivify}
                    actionHandleRevivifyConfirm={actionHandleRevivifyConfirm}
                    actionHandleRevivifySkip={actionHandleRevivifySkip}
                    pendingActionMetamagic={pendingActionMetamagic}
                    handleActionMetamagicConfirm={handleActionMetamagicConfirm}
                    handleActionMetamagicSkip={handleActionMetamagicSkip}
                />
                {visibleFeatureActions(playerStats, categories, sleepersOnBoard).map((action) => renderFeatureActionRow(action, playerStats, handleAutomationAction, setPopupHtml))}
                <div><b>Base Actions:</b> {actions.map((actionName, idx) => {
                    const tooltip = getBaseActionTooltip(actionName, playerStats.rules);
                    if (actionName === 'Hide') {
                        return <React.Fragment key={idx}>{idx > 0 && ', '}<span className="base-action-clickable" title={tooltip} onClick={handleHideAction}>{actionName}</span></React.Fragment>;
                    }
                    if (actionName === 'Dodge') {
                        return <React.Fragment key={idx}>{idx > 0 && ', '}<span className="base-action-clickable" title={tooltip} onClick={handleDodgeAction}>{actionName}</span></React.Fragment>;
                    }
                    if (actionName === 'Grapple') {
                        return <React.Fragment key={idx}>{idx > 0 && ', '}<span className="base-action-clickable" title={tooltip} onClick={handleGrappleAction}>{actionName}</span></React.Fragment>;
                    }
                    // PP173/#402 Wave 19: the base Disengage action was
                    // tooltip-only (base-action-info) — the 2024 Sentinel
                    // Guardian disjunct had no event source. The click stamps
                    // the campaign-level lastDisengageAction event (the
                    // handler lives in useCharActionsBaseActions — the
                    // Hide/Dodge/Grapple sibling shape; event-only per the
                    // ruling's literal mandate, the no_opportunity_attacks
                    // state write is the QUEUED owner-rider).
                    if (actionName === 'Disengage') {
                        return <React.Fragment key={idx}>{idx > 0 && ', '}<span className="base-action-clickable" title={tooltip} onClick={handleDisengageAction}>{actionName}</span></React.Fragment>;
                    }
                    return <React.Fragment key={idx}>{idx > 0 && ', '}<span className="base-action-info" title={tooltip}>{actionName}</span></React.Fragment>;
                })}</div>
            </div>
            <CharBonusActions
                playerStats={playerStats}
                campaignName={campaignName}
                exhaustionPenalty={exhaustionPenalty}
                conditionAttackMode={conditionAttackMode}
                conditionEffects={conditionEffects}
                cannotAct={cannotAct}
                mapName={mapName}
                onAttackClick={handleAttackClick}
                onResolveSpellDamage={resolveSpellDamage}
                onAutomationAction={handleAutomationAction}
                getWeaponMastery={getWeaponMastery}
                rollAttack={rollAttack}
                rollDamage={rollDamage}
                getTargetInfo={getTargetInfo}
                characters={characters}
                modalState={modalState}
                setModalState={setModalState}
            />
            <PendingActionModalsHost
                showCleaveTargetSelection={showCleaveTargetSelection}
                cleaveSecondTargets={cleaveSecondTargets}
                handleCleaveAttack={handleCleaveAttack}
                setShowCleaveTargetSelection={setShowCleaveTargetSelection}
                setCleaveSecondTargets={setCleaveSecondTargets}
                tacticalMasterModal={tacticalMasterModal}
                handleTacticalMasterConfirm={handleTacticalMasterConfirm}
                handleTacticalMasterDismiss={handleTacticalMasterDismiss}
                resumeAttackPipeline={resumeAttackPipeline}
                playerStats={playerStats}
                campaignName={campaignName}
                modalState={modalState}
            />
        </div>
    )
}

export default CharActions
