import React, { useState } from 'react'
import Popup from '../common/popup.jsx'
import MetamagicPopup from './popups/MetamagicPopup.jsx'
import SpellDetailPopup from './char-spells/SpellDetailPopup.jsx'
import HexAbilityModal from './modals/HexAbilityModal.jsx'
import SecondaryTargetModal from './modals/shared/SecondaryTargetModal.jsx'
import { reanchorTargetsToLiveBoard } from '../../services/automation/handlers/healing/liveTargetHp.js'
import CreatureSelectionModal from './modals/shared/CreatureSelectionModal.jsx'
import TargetSpellPopups from './char-spells/TargetSpellPopups.jsx'

import { getCategories } from '../../services/character/featureCategories.js'
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { getBonusActionSpellNames, applyPotentSpellcasting } from '../../services/ui/spellSectionUtils.js'
import { castableRowTestId } from '../../services/shared/castableRowTestId.js'
import { showWeaponMasteryPopup, buildFeatureDetailHtml } from '../../hooks/combat/useActionPopup.js'
import { hasAutomation } from '../../services/combat/automation/automationService.js'
import { buildSaveDc } from '../../services/automation/common/savePrompt.js'
import { addEntry } from '../../services/ui/logService.js'

import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { getCombatContext } from '../../services/rules/combat/damageUtils.js'
import { isWithinRange } from '../../services/rules/combat/rangeCheck.js'
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js'
import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js'
import { buildAttackContext } from '../../services/automation/contextBuilder.js'
import { foldConditionAttackMode } from '../../services/automation/contextBuilder-sync.js'
import { applyAttackFeatureContext } from './CharActions.attackFeatureContext.js'
import { useSpellUpcastFlow } from '../../hooks/combat/useSpellUpcastFlow.js'
import { getCurrentCombatRound } from '../../services/encounters/combatData.js'
import { getInnateSorceryBonus } from '../../services/combat/buffs/buffService.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { formatRange, signFormatter, getAttackSpellLevel } from '../../services/ui/formatUtils.js';
import { resolveSpellDamageAtLevel, isAutoHitSpell, isHealOnlySpell, resolveHealExpression } from '../../services/rules/core/spellDamageUtils.js';
import { useSimpleDamageRoll } from '../../hooks/combat/useSimpleDamageRoll.js';
import { useSpellPositionResolver } from '../../hooks/combat/useSpellPositionResolver.js';
import { useSpellCastExecutor } from '../../hooks/combat/useSpellCastExecutor.js';
import { assertCanAct } from '../../services/combat/assertCanAct.js';
import { chargeSlot } from '../../services/combat/chargeEconomy.js';
import { resolveSpiritualWeaponMoveAndAttack } from '../../services/rules/features/spiritualWeaponService.js';
// LANE GZ (GX4=C owner ruling 2026-11-30): Faithful Hound bite row — the
// start-of-turn summon attack rides the verified Spiritual Weapon row lane
// (service refusal family + round latch; costs no bonus slot).
import { resolveFaithfulHoundBite } from '../../services/automation/handlers/spells/faithfulHoundHandler.js';
import ArcaneVigorModal from './ArcaneVigorModal.jsx';
import WarBondChooserModal from './modals/WarBondChooserModal.jsx';
import { handleBond as handleWarBondBind, inventoryWeaponNames } from '../../services/automation/handlers/class-fighter-rogue/warBondHandler.js';
import { FLEET_STEP_GRANT_KEY, FLEET_STEP_ROW_NAME, isFleetStepEligible, consumeFleetStep } from '../../services/rules/features/fleetStepService.js';
import { loadWeapons } from './modals/weapon-kind-mastery-cache.js';
import './CharActions.css'
import SectionGuide from './SectionGuide.jsx';

// PP127 carrier source (owner ruling 2026-12-19 [2] — hub-side fold): the
// canonical buildCtx shape on the CharBonusActions lane's inputs — the
// map-variant builder (delegates to the sync builder when gridless) + the
// CLA-216 Lucky arm (applyAttackFeatureContext). conditionEffects rides the
// additive prop from CharActions (the sheet's CE pipeline owner);
// featRangeEffects stays null — the legitimate un-wired face (CharActions
// passes `featRangeEffects || null` while its own state loads). Module scope
// so the component body carries no extra statement (it is at the
// max-statements ceiling); the carrier DELIVERY is inlined at the lane's
// useSpellMetamagicFlow onExecute seam.
function buildBonusSpellRollFlags({ attack, playerStats, campaignName, mapName, conditionAttackMode, conditionEffects }) {
    return buildAttackContext({ attack, playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects: null })
        .then(ctx => applyAttackFeatureContext(ctx, conditionEffects));
}

function SpellCastPopups({ selectedBonusSpell, setSelectedBonusSpell, playerStats, campaignName, buildUpcastLevels, handleBonusSpellCast, pendingMetamagic, handleConfirm, handleSkip }) {
    return (
        <>
            {selectedBonusSpell && (
                <Popup onClickOrKeyDown={() => setSelectedBonusSpell(null)} showCloseButton={false}>
                    <SpellDetailPopup
                        spell={selectedBonusSpell}
                        playerStats={playerStats}
                        campaignName={campaignName}
                        playerLevel={playerStats.level}
                        upcastLevels={buildUpcastLevels(selectedBonusSpell)}
                        onClose={() => setSelectedBonusSpell(null)}
                        onCast={handleBonusSpellCast}
                    />
                </Popup>
            )}
            {pendingMetamagic && (
                <div>
                    <MetamagicPopup
                        spell={{ name: pendingMetamagic.spellName, level: pendingMetamagic.spellLevel || 0 }}
                        playerStats={{ ...playerStats, _metamagicCurrentSP: pendingMetamagic._currentSP }}
                        campaignName={campaignName}
                        onConfirm={handleConfirm}
                        onSkip={handleSkip}
                    />
                </div>
            )}
        </>
    );
}

function BonusAidSelectionModal({ pendingAid, handleAidConfirm, handleAidSkip, campaignName, attackerName }) {
    if (!pendingAid) return null;
    return (
        <CreatureSelectionModal
            title="Aid"
            icon="fa-hand-holding-heart"
            confirmLabel="Cast Aid"
            description="Your spell bolsters your allies with toughness and resolve. Choose up to 3 creatures within range."
            targets={pendingAid.creatureTargets}
            maxTargets={pendingAid.maxTargets}
            onConfirm={handleAidConfirm}
            onSkip={handleAidSkip}
            campaignName={campaignName}
            attackerName={attackerName}
        />
    );
}

// CLA-066: armed guard for the shared TargetSpellPopups mount — hoisted out
// of the component to hold the complexity cap.
function targetSpellPopupsArmed(pendingLesserRestoration, pendingHex) {
    return !!pendingLesserRestoration || !!pendingHex;
}

// B5-7: the barkskin copy floor follows the CASTER's rules field (the sheet
// owner is the caster here) — 5e 16 / 2024 17; rules-absent defaults to 5e
// (rulesFactory.js:27). Lane-local ternary per the #695 handler shape — the
// shared floor helper in targetAcComputation.js pulls coverService's
// module-load side effect, which this lane's test harness (partial
// rangeValidation mock) cannot load. Also keeps the `?.` out of the modal
// host's complexity budget.
// #476 family extension (barkskin badge-copy lane, Class C): FLOOR copy, not
// replace — barkskin is a floor (5e "the target's AC can't be less than 16"),
// so "AC becomes 16" is book-false for a target already above the floor.
function barkskinCastDescription(playerStats) {
    return `Choose a willing creature within range. Target's AC can't be less than ${playerStats?.rules === '2024' ? 17 : 16}.`;
}

function BonusActionTargetModals({ hordeBreakerTargets, setHordeBreakerTargets, hordeBreakerReady, hordeBreakerAttackItem, handleHordeBreakerTargetSelected, pendingHexSpell, handleHexAbilitySelected, handleHexCancel, pendingAid, handleAidConfirm, handleAidSkip, pendingBarkskin, handleBarkskinConfirm, handleBarkskinSkip, pendingHealingWord, handleHealingWordConfirm, handleHealingWordSkip, pendingSanctuary, handleSanctuaryConfirm, handleSanctuarySkip, pendingLesserRestoration, handleLesserRestorationConfirm, handleLesserRestorationSkip, pendingLesserRestorationTarget, setPendingLesserRestorationTarget, pendingHex, handleHexConfirm, handleHexSkip, campaignName, modalState, setModalState, warBondBondModal, setWarBondBondModal, warBondMax, playerStats }) {
    return (
        <>
            <BonusAidSelectionModal pendingAid={pendingAid} handleAidConfirm={handleAidConfirm} handleAidSkip={handleAidSkip} campaignName={campaignName} attackerName={playerStats?.name} />
            {hordeBreakerTargets && (
                <SecondaryTargetModal
                    title="Horde Breaker"
                    targets={hordeBreakerTargets}
                    description={`Choose a different creature within 5 feet of <b>${hordeBreakerReady?.targetName || 'the original target'}</b> to attack with your ${hordeBreakerAttackItem?.weaponName || 'weapon'}:`}
                    onTargetSelected={handleHordeBreakerTargetSelected}
                    onSkip={() => setHordeBreakerTargets(null)}
                    confirmLabel="Attack Target"
                    confirmIcon="fa-bolt"
                    showSize={true}
                />
            )}
            {pendingHexSpell && (
                <HexAbilityModal
                    onAbilitySelected={handleHexAbilitySelected}
                    onCancel={handleHexCancel}
                />
            )}
            {pendingBarkskin && (
                <SecondaryTargetModal
                    title="Barkskin"
                    targets={pendingBarkskin.creatureTargets.map(name => ({ name, type: 'creature' }))}
                    onTargetSelected={(targetName) => handleBarkskinConfirm([targetName])}
                    onSkip={handleBarkskinSkip}
                    description={barkskinCastDescription(playerStats)}
                    confirmLabel="Cast Barkskin"
                    confirmIcon="fa-tree"
                />
            )}
            {/* Heal lane (run BK heal-picker affordance improve): mirror the
                Aura of Vitality pattern — candidates re-anchor onto live board
                HP (which also stamps dead rows, replacing the bare
                markDeadHealTargets pass) and the picker arms liveHp +
                fullHpCue, so rows show live HP and full-HP candidates are
                disclosed `At full HP` before the commit CTA. Cue informs
                only; the dead-row gate from cb7d50729 rides the stamp. */}
            {pendingHealingWord && (
                <SecondaryTargetModal
                    title="Healing Word"
                    targets={reanchorTargetsToLiveBoard(pendingHealingWord.creatureTargets.map(name => ({ name, type: 'creature' })), campaignName)}
                    campaignName={campaignName}
                    liveHp={true}
                    fullHpCue={true}
                    onTargetSelected={(targetName) => handleHealingWordConfirm({ targetName })}
                    onSkip={handleHealingWordSkip}
                    description="Choose a creature within range. The target regains hit points equal to the roll of your dice plus your spellcasting ability modifier."
                    confirmLabel="Cast Healing Word"
                    confirmIcon="fa-heart"
                />
            )}
            {pendingSanctuary && (
                <SecondaryTargetModal
                    title="Sanctuary"
                    targets={pendingSanctuary.creatureTargets.map(name => ({ name, type: 'creature' }))}
                    onTargetSelected={(targetName) => handleSanctuaryConfirm(targetName)}
                    onSkip={handleSanctuarySkip}
                    description="Choose a creature within range. Until the spell ends, any creature who targets the warded creature with an attack roll or a damaging spell must succeed on a WIS save or lose the attack or spell. Does not protect from areas of effect. Spell ends if the warded creature makes an attack roll, casts a spell, or deals damage."
                    confirmLabel="Cast Sanctuary"
                    confirmIcon="fa-shield-halved"
                />
            )}
            {/* CLA-066: hoist pendingHex out of the pendingLesserRestoration
                guard — the bonus-row Hex cast lane (SpellDetailPopup →
                HexAbilityModal → gateMetamagic → cfSetPending('hex')) armed
                pendingHex on this flow instance, but the target modal never
                rendered because TargetSpellPopups was only mounted for
                pendingLesserRestoration props. Mirror mount pattern. */}
            {targetSpellPopupsArmed(pendingLesserRestoration, pendingHex) && (
                <TargetSpellPopups
                    campaignName={campaignName}
                    pendingLesserRestoration={pendingLesserRestoration}
                    handleLesserRestorationConfirm={handleLesserRestorationConfirm}
                    handleLesserRestorationSkip={handleLesserRestorationSkip}
                    pendingLesserRestorationTarget={pendingLesserRestorationTarget}
                    setPendingLesserRestorationTarget={setPendingLesserRestorationTarget}
                    pendingHex={pendingHex}
                    handleHexConfirm={handleHexConfirm}
                    handleHexSkip={handleHexSkip}
                />
            )}
            {modalState?.arcaneVigorModal && (
                <ArcaneVigorModal
                    {...modalState.arcaneVigorModal}
                    onClose={() => setModalState({ arcaneVigorModal: null })}
                    onComplete={() => setModalState({ arcaneVigorModal: null })}
                />
            )}
            {warBondBondModal && (
                <WarBondChooserModal
                    title="War Bond — Bond Weapons"
                    icon="fa-link"
                    options={warBondBondModal.options}
                    maxChoices={warBondMax}
                    existing={warBondBondModal.existing}
                    confirmLabel="Bond"
                    onConfirm={(selected) => handleWarBondBind(selected, playerStats, campaignName, warBondMax)}
                    onClose={() => setWarBondBondModal(null)}
                />
            )}
        </>
    );
}

function sacredWeaponBonusFor(attack, playerStats, campaignName) {
    const buffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(buffs) || !buffs.some(b => b.effect === 'sacred_weapon')) return 0;
    if (attack.weaponType !== 'melee' && attack.weaponType !== 'unarmed') return 0;
    const cha = playerStats.abilities?.find(a => a.name === 'Charisma');
    return Math.max(1, cha?.bonus || 0);
}

function renderWeaponMasteryCell({ attack, playerStats, is2024Rules, hasWeaponMastery, getWeaponMastery, setPopupHtml }) {
    if (!is2024Rules || !hasWeaponMastery) return null;
    const mastery = getWeaponMastery(attack.name, attack, playerStats);
    return <div className={mastery ? "clickable" : ""} onClick={() => { if (mastery) showWeaponMasteryPopup(mastery, setPopupHtml); }}>{mastery}</div>;
}

function attackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct) {
    return "clickable" + (exhaustionPenalty > 0 || conditionAttackMode === 'disadvantage' || cannotAct ? " stat--penalized" : "") + (cannotAct ? " disabled-attack" : "");
}

function renderBonusAttackHitCell({ attack, isHbRow, effectiveHit, exhaustionPenalty, conditionAttackMode, cannotAct, displaySaveDcBonus, hordeBreakerReady, hitTitle, hbClick, attackItem, onAttackClick }) {
    if (attack.saveDc) {
        // ?? 0: absent sorcery bonus collapses to the zero-bonus render (mirrors
        // getInnateSorceryBonus's numeric 0; Run2 #27 NaN class).
        return <div className="save-dc-display">DC {attack.saveDc + (displaySaveDcBonus ?? 0)} {attack.saveType}</div>;
    }
    const className = attackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct);
    // ?? 0: absent exhaustionPenalty is the lawful no-exhaustion penalty (RAW
    // exhaustion level 0) — guards signFormatter.format(NaN) (Run2 #27).
    const bonusText = signFormatter.format(effectiveHit - (exhaustionPenalty ?? 0));
    if (isHbRow) {
        const title = `Attack a different creature within 5 feet of ${hordeBreakerReady?.targetName || 'the original target'} with your ${attack.weaponName || attack.name}`;
        return <div className={className} title={title} aria-label={`${attack.name} bonus action attack roll`} onClick={hbClick}>{bonusText}</div>;
    }
    // Run2 #22 ruling (owner): the hit cell intentionally stays clickable when
    // cannotAct — the click delegates to the parent's self-guarded handleAttackClick
    // (CharActions.jsx:732 → useCharActionsAttackHandlers.js:49 reportCannotActAttack
    // + zero rolls; runAttackClick re-gates via assertCanAct with cannotAct fed in).
    // A :253-shape silent guard HERE would shadow the Stinking Cloud denial popup
    // (pinned at useCharActionsAttackHandlers.test.js:151) — do not add one.
    return <div className={className} title={hitTitle} aria-label={`${attack.name} bonus action attack roll`} onClick={() => onAttackClick(attackItem)}>{bonusText}</div>;
}

function BonusAttackRow({ attack, playerStats, campaignName, exhaustionPenalty, conditionAttackMode, cannotAct, is2024Rules, hasWeaponMastery, displaySaveDcBonus, hordeBreakerReady, onAttackClick, onResolveSpellDamage, handleSimpleDamageRoll, handleHordeBreakerClick, getWeaponMastery, setPopupHtml }) {
    const attackLevel = getAttackSpellLevel(playerStats.spellAbilities, attack.name);
    const attackItem = { ...attack };
    const isHbRow = !!attack.isHordeBreaker;
    const hbClick = () => handleHordeBreakerClick();
    const sacredWeaponBonus = sacredWeaponBonusFor(attack, playerStats, campaignName);
    const effectiveHit = attack.hitBonus + sacredWeaponBonus;
    const hitTitle = sacredWeaponBonus > 0
        ? `Base: +${attack.hitBonus}, Sacred Weapon: +${sacredWeaponBonus}`
        : undefined;
    return <React.Fragment>
        <div className={isHbRow ? 'left clickable' : 'left'} onClick={isHbRow ? hbClick : undefined}>{attack.name}</div>
        <div>{attackLevel != null ? (attackLevel === 0 ? 'Cantrip' : attackLevel) : ''}</div>
        <div>{formatRange(attack.range)}</div>
        {renderBonusAttackHitCell({
            attack,
            isHbRow,
            effectiveHit,
            exhaustionPenalty,
            conditionAttackMode,
            cannotAct,
            displaySaveDcBonus,
            hordeBreakerReady,
            hitTitle,
            hbClick,
            attackItem,
            onAttackClick,
        })}
        <div className={attack.damage ? "clickable" : ""} aria-label={attack.damage ? `${attack.name} bonus action damage roll` : undefined} onClick={() => {
            // L5-001/RB-1115: enforcement gate fed the legacy cannotAct flag —
            // a blocked press pops the shared canTakeAction reason (UI-only).
            if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'bonus-attack-damage-cell' }).allowed) return;
            if (isHbRow) { hbClick(); return; }
            if (attack.saveDc) { onResolveSpellDamage(attackItem); return; }
            handleSimpleDamageRoll(attackItem);
        }}>{attack.damage}</div>
        <div className='left'>{attack.damageType}</div>
        {renderWeaponMasteryCell({ attack, playerStats, is2024Rules, hasWeaponMastery, getWeaponMastery, setPopupHtml })}
    </React.Fragment>;
}

function bonusSpellDamageType(spell) {
    if (typeof spell.damage === 'string') return '';
    return spell.damage?.damage_type || '';
}

function bonusSpellTypeLabel(spell, isUtilityConc, damageType) {
    if (isUtilityConc) return 'Utility';
    return damageType || (isHealOnlySpell(spell) ? 'Healing' : 'Utility');
}

function BonusSpellHitCell({ isUtilityConc, autoHit, isSpellAtk, hasAttackType, spell, attackItem, playerStats, exhaustionPenalty, conditionAttackMode, cannotAct, displaySaveDcBonus, onAttackClick }) {
    if (isUtilityConc || autoHit || (isSpellAtk && !hasAttackType)) return <div></div>;
    if (isSpellAtk) {
        // ?? 0 on both addends: absent exhaustionPenalty/toHit collapse to the
        // zero render (same Run2 #27 NaN class).
        return <div className={attackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct)} aria-label={`${spell.name} bonus action attack roll`} onClick={() => onAttackClick(attackItem)}>{signFormatter.format((playerStats.spellAbilities?.toHit ?? 0) - (exhaustionPenalty ?? 0))}</div>;
    }
    // ?? 0 on both addends: absent saveDc/bonus collapse to the zero render
    // (same class as signFormatter.format NaN — Run2 #27).
    return <div className="save-dc-display">DC {(playerStats.spellAbilities?.saveDc ?? 0) + (displaySaveDcBonus ?? 0)} {spell.dc?.dc_type}</div>;
}

function buildBonusSpellAttackItem(spell, playerStats, resolvedDamage, damageType) {
    return {
        ...spell,
        type: 'Bonus Action',
        hitBonus: playerStats.spellAbilities?.toHit,
        saveDc: spell.dc ? playerStats.spellAbilities.saveDc : null,
        saveType: spell.dc?.dc_type,
        saveSuccess: spell.dc?.dc_success,
        damage: resolvedDamage,
        damageType,
    };
}

function BonusSpellRow({ spell, playerStats, campaignName, exhaustionPenalty, conditionAttackMode, cannotAct, is2024Rules, hasWeaponMastery, displaySaveDcBonus, onAttackClick, onResolveSpellDamage, gateMetamagic, getBonusSpellDamageDisplay, onSpellNameClick, setPopupHtml }) {
    const damageType = bonusSpellDamageType(spell);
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
    const isUtilityConc = spell.concentration && !spell.dc;
    const attackItem = buildBonusSpellAttackItem(spell, playerStats, resolvedDamage, damageType);
    const handleDamageClick = () => {
        if (isUtilityConc) return;
        // L5-001/RB-1115: the cannotAct press routes through assertCanAct's
        // popup lane (shared reason copy, UI-only denial) instead of returning
        // silently.
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'bonus-spell-damage-cell' }).allowed) return;
        // SINGLE ENTRY POINT for bonus action spell casting:
        // - Save DC spells: onResolveSpellDamage handles AoE modals + prepareSpellCast (from parent)
        // - Non-save-DC spells: gateMetamagic is the single entry point (calls prepareSpellCast → spell slots, concentration)
        // NEVER call bonusCastAction, castAction, or executeSpellCast directly from JSX onClick handlers.
        if (isSpellAtk && spell.saveDc) { onResolveSpellDamage(attackItem); return; }
        gateMetamagic(spell, {});
    };
    return <React.Fragment>
        <div className='left clickable' data-testid={castableRowTestId(spell.name)} onClick={() => onSpellNameClick(spell.name)}>{spell.name}</div>
        <div>{spell.level === 0 ? 'Cantrip' : spell.level}</div>
        <div>{formatRange(spell.range)}</div>
        <BonusSpellHitCell
            isUtilityConc={isUtilityConc}
            autoHit={autoHit}
            isSpellAtk={isSpellAtk}
            hasAttackType={hasAttackType}
            spell={spell}
            attackItem={attackItem}
            playerStats={playerStats}
            exhaustionPenalty={exhaustionPenalty}
            conditionAttackMode={conditionAttackMode}
            cannotAct={cannotAct}
            displaySaveDcBonus={displaySaveDcBonus}
            onAttackClick={onAttackClick}
        />
        <div className={isUtilityConc ? "" : (resolvedDamage ? "clickable" : "")} aria-label={!isUtilityConc && resolvedDamage ? `${spell.name} bonus action damage roll` : undefined} onClick={handleDamageClick}>{isUtilityConc ? '' : getBonusSpellDamageDisplay(spell)}</div>
        <div className='left'>{bonusSpellTypeLabel(spell, isUtilityConc, damageType)}</div>
        {is2024Rules && hasWeaponMastery && <div></div>}
    </React.Fragment>;
}

function BonusAttacksSection({ displayedBonusAttacks, bonusActionSpells, playerStats, campaignName, exhaustionPenalty, conditionAttackMode, cannotAct, is2024Rules, hasWeaponMastery, displaySaveDcBonus, hordeBreakerReady, onAttackClick, onResolveSpellDamage, handleSimpleDamageRoll, handleHordeBreakerClick, getWeaponMastery, setPopupHtml, gateMetamagic, getBonusSpellDamageDisplay, handleBonusSpellClick }) {
    const showSection = displayedBonusAttacks.length > 0 || bonusActionSpells.length > 0;
    if (!showSection) return null;
    return (
        <div className={`attacks ${is2024Rules && hasWeaponMastery ? 'mastery-enabled' : ''}`}>
            <div className='left'><b>Name</b></div>
            <div><b>Level</b></div>
            <div><b>Range</b></div>
            <div><b>Hit</b></div>
            <div><b>Damage</b></div>
            <div className='left'><b>Type</b></div>
            {is2024Rules && hasWeaponMastery && <div><b>Mastery</b></div>}
            {displayedBonusAttacks.map((attack) => (
                <BonusAttackRow
                    key={attack.name}
                    attack={attack}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    exhaustionPenalty={exhaustionPenalty}
                    conditionAttackMode={conditionAttackMode}
                    cannotAct={cannotAct}
                    is2024Rules={is2024Rules}
                    hasWeaponMastery={hasWeaponMastery}
                    displaySaveDcBonus={displaySaveDcBonus}
                    hordeBreakerReady={hordeBreakerReady}
                    onAttackClick={onAttackClick}
                    onResolveSpellDamage={onResolveSpellDamage}
                    handleSimpleDamageRoll={handleSimpleDamageRoll}
                    handleHordeBreakerClick={handleHordeBreakerClick}
                    getWeaponMastery={getWeaponMastery}
                    setPopupHtml={setPopupHtml}
                />
            ))}
            {bonusActionSpells.map((spell) => (
                <BonusSpellRow
                    key={spell.name}
                    spell={spell}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    exhaustionPenalty={exhaustionPenalty}
                    conditionAttackMode={conditionAttackMode}
                    cannotAct={cannotAct}
                    is2024Rules={is2024Rules}
                    hasWeaponMastery={hasWeaponMastery}
                    displaySaveDcBonus={displaySaveDcBonus}
                    onAttackClick={onAttackClick}
                    onResolveSpellDamage={onResolveSpellDamage}
                    gateMetamagic={gateMetamagic}
                    getBonusSpellDamageDisplay={getBonusSpellDamageDisplay}
                    onSpellNameClick={handleBonusSpellClick}
                    setPopupHtml={setPopupHtml}
                />
            ))}
            <div className='half-line'></div>
        </div>
    );
}

function EatTreatRow({ handleEatBolsteringTreat }) {
    return (
        <div>
            <b className="clickable" onClick={handleEatBolsteringTreat}>Eat Bolstering Treat:</b> <span>Eat treat to gain a number of Temporary Hit Points equal to your Proficiency Bonus.</span>
        </div>
    );
}

function ApplyPoisonRow({ playerStats, handleApplyPoison }) {
    const dexMod = playerStats.abilities?.find(a => a.name === 'Dexterity')?.bonus ?? 0;
    const intMod = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus ?? 0;
    const saveDc = 8 + Math.max(dexMod, intMod) + (playerStats.proficiency || 0);
    return (
        <div>
            <b className="clickable" onClick={handleApplyPoison}>Apply Poison:</b> <span>{`Apply a poison dose to a weapon. Target must succeed on a CON save (DC ${saveDc}) or take 2d8 Poison damage and have the Poisoned condition until the end of your next turn.`}</span>
        </div>
    );
}

function WarBondRow({ openWarBondChooser, bondedWeapons, warBondMax }) {
    return (
        <div>
            <b className="clickable" onClick={openWarBondChooser}>Bond Weapon:</b> <span>{bondedWeapons.length > 0 ? `Bonded: ${bondedWeapons.join(', ')} (${bondedWeapons.length}/${warBondMax}).` : `No bonded weapons — choose up to ${warBondMax} from your inventory.`}</span>
        </div>
    );
}

function PsychicTeleportationRow({ psychicTeleportationAuto, onAutomationAction }) {
    return (
        <div>
            <b className="clickable" onClick={() => onAutomationAction({
                name: 'Psychic Teleportation',
                description: 'Expend 1 Psionic Energy die, throw a manifested Psychic Blade to an unoccupied space you can see, and teleport to that space. The blade vanishes.',
                automation: psychicTeleportationAuto,
            })}>Psychic Teleportation:</b> <span>Expend 1 Psionic Energy die and teleport up to 10 ft per the die roll to an unoccupied space you can see. The blade vanishes.</span>
        </div>
    );
}

function findWarBondRow(bonusActions) {
    return (bonusActions || []).find(a =>
        (Array.isArray(a.automation) ? a.automation : [a.automation]).some(x => x && x.type === 'war_bond_summon'));
}

function findWarBondAutomation(row) {
    return (Array.isArray(row?.automation) ? row.automation : [row?.automation]).find(x => x && x.type === 'war_bond_summon');
}

function showApplyPoisonRow(playerStats, poisonDoses, cannotAct) {
    const hasApplyPoison = (playerStats.automation?.bonusActions ?? []).some(
        a => a.type === 'apply_poison' && a.name === 'Apply Poison'
    );
    return hasApplyPoison && Number(poisonDoses ?? 0) > 0 && !cannotAct;
}

function computeShowHordeBreakerRow({ playerStats, huntersPreyChoice, hordeBreakerReady, hordeBreakerUsedRound, cannotAct, hordeBreakerWeapon, campaignName }) {
    const hordeBreakerMarker = (playerStats.attacks || []).find(a => a.isHordeBreaker);
    const showHordeBreakerRow = !!hordeBreakerMarker
        && huntersPreyChoice === 'Horde Breaker'
        && !!hordeBreakerReady
        && hordeBreakerReady.round === getCurrentCombatRound(campaignName)
        && hordeBreakerUsedRound?.round !== getCurrentCombatRound(campaignName)
        && !cannotAct;
    if (showHordeBreakerRow && !hordeBreakerWeapon) {
        console.error('Horde Breaker: no attack entry found for weapon', hordeBreakerReady.attackName);
    }
    return showHordeBreakerRow;
}

function buildHordeBreakerAttackItem(hordeBreakerMarker, hordeBreakerWeapon) {
    if (!hordeBreakerMarker || !hordeBreakerWeapon) return null;
    return {
        ...hordeBreakerMarker,
        damage: hordeBreakerWeapon.damage,
        damageType: hordeBreakerWeapon.damageType,
        hitBonus: hordeBreakerWeapon.hitBonus,
        hitBonusFormula: hordeBreakerWeapon.hitBonusFormula,
        range: hordeBreakerWeapon.range,
        weaponName: hordeBreakerWeapon.name,
    };
}

// WM-003: this Light row's extra attack was folded into the Attack action only
// when Nick is latched this round AND this specific weapon carries Nick mastery
// AND it passes the kind-bucket gate (_Weapon_Kind_Mastery_chosenWeapons —
// parity with collectWeaponMastery's WM-008 kind gate). Non-Nick Light weapons
// (e.g. Vex Shortsword) must keep their bonus row.
function nickConsumedRow(attack, playerStats, campaignName) {
    const nickUsedRound = getRuntimeValue(playerStats.name, '_Nick_UsedRound', campaignName);
    if (nickUsedRound?.round !== getCurrentCombatRound(campaignName)) return false;
    if ((attack.mastery || null) !== 'Nick') return false;
    const passives = playerStats.automation?.passives || [];
    const hasKindGate = passives.some(p => p.type === 'weapon_kind_mastery');
    if (!hasKindGate) return true;
    const baseName = String(attack.weaponName || attack.name || '').replace(/^\+\d+\s+/, '');
    const chosen = getRuntimeValue(playerStats.name, '_Weapon_Kind_Mastery_chosenWeapons', campaignName);
    return Array.isArray(chosen) && chosen.includes(baseName);
}

function hasWeaponKindMastery(playerStats) {
    return (playerStats.automation?.passives || []).some(p => p.type === 'weapon_kind_mastery');
}

function hasPositiveCount(value) {
    return Number(value ?? 0) > 0;
}

function resolveWarBondMax(warBondInfo) {
    return warBondInfo?.bondedWeaponCount || 2;
}

function filterKnownBonusSpells(playerStats, bonusSpellNameSet) {
    return (playerStats.spellAbilities?.spells || []).filter(spell => bonusSpellNameSet.has(spell.name));
}

function findPsychicTeleportationAuto(playerStats) {
    return (playerStats.automation?.bonusActions ?? []).find(
        a => a.effect === 'psychic_teleportation'
    );
}

function findHordeBreakerMarker(playerStats) {
    return (playerStats.attacks || []).find(a => a.isHordeBreaker);
}

// fixpass#1243 (S217 — 29=A display honesty extended to the bonus channel,
// #1238 follow-on 2): the bonus-channel DC badge. Mirrors the landed
// CharActions surface — the badge DC IS the DC the handler rolls: 'ability'
// rows resolve through the SAME buildSaveDc the save lanes compute
// (CharActions.jsx:189's alignment), behind the same
// save_attack/warping_implosion type gate and the same badge text
// (CharActions.jsx:93). The bonus channel had NO DC badge lane at all
// (pool + damage only). Module-scope helpers: the map callback stays under
// the complexity ceiling, and the two decisions (resolve / gate+render)
// mirror CharActions' renderFeatureActionRow + renderAutomationBadges split.
function bonusRowBadgeSaveDc(auto, playerStats) {
    return auto?.saveDc === 'ability' ? buildSaveDc(auto, playerStats) : auto?.saveDc;
}

function renderBonusSaveDcBadge(auto, badgeSaveDc) {
    if ((auto?.type === 'save_attack' || auto?.type === 'warping_implosion') && badgeSaveDc) {
        return <span className="automation-badge"> DC {badgeSaveDc} {auto.saveType}</span>;
    }
    return null;
}

function BonusFeatureList({ playerStats, onAutomationAction, setPopupHtml }) {
    return <div>
        {((playerStats.bonusActions || []).filter(a => getCategories(playerStats.rules || '5e').featuresToIgnore.includes(a.name) === false)).map((bonusAction) => {
            const isBonusClickable = bonusAction.details || hasAutomation(bonusAction);
            const handleBonusClick = () => {
                if (hasAutomation(bonusAction)) {
                    onAutomationAction(bonusAction);
                } else {
                    setPopupHtml(buildFeatureDetailHtml(bonusAction));
                }
            };
            const auto = bonusAction.automation;
            // fixpass#1243 (S217): the badge DC IS the DC the handler rolls —
            // resolution + gate/render live in the module-scope helpers above
            // (the landed CharActions.jsx:189 alignment + :93 badge surface).
            const badgeSaveDc = bonusRowBadgeSaveDc(auto, playerStats);
            return <div key={bonusAction.name}>
                <b className={isBonusClickable ? "clickable" : ""} onClick={handleBonusClick}>{bonusAction.name}:</b> <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(bonusAction.description) }}></span>
                {renderBonusSaveDcBadge(auto, badgeSaveDc)}
                {hasAutomation(bonusAction) && bonusAction.automation?.type === 'healing_pool' && <span className="automation-badge"> Pool: {bonusAction.automation.pool} HP</span>}
                {hasAutomation(bonusAction) && bonusAction.automation?.damage && <span className="automation-badge"> {bonusAction.automation.damage} {bonusAction.automation.damageType}</span>}
            </div>;
        })}
    </div>;
}

function WrathOfTheSeaRow({ playerStats, campaignName, onAutomationAction }) {
    const wrathActive = getRuntimeValue(playerStats.name, 'wrathOfTheSeaActive', campaignName);
    if (!wrathActive) return null;
    const hasWotSInBonusActions = (playerStats.bonusActions || []).some(a => a.name === 'Wrath of the Sea');
    if (hasWotSInBonusActions) return null;
    return (
        <div>
            <b className="clickable" onClick={() => onAutomationAction({
                name: 'Wrath of the Sea',
                description: 'Force a creature to make a CON save or take WIS modifier d6 Cold damage.',
                automation: {
                    type: 'wrath_of_the_sea',
                    action: 'bonus_action',
                    allyAttack: true,
                },
            })}>Wrath of the Sea:</b> <span>Force a creature to make a CON save or take WIS modifier d6 Cold damage.</span>
        </div>
    );
}

function StarryFormArcherRow({ playerStats, activeBuffs, onAutomationAction }) {
    const starryFormBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b.name === 'Starry Form' && b.constellation === 'Archer') : null;
    if (!starryFormBuff) return null;
    const level = playerStats.level || 1;
    const isTwinkled = level >= 10;
    const damageDice = isTwinkled ? '2d8' : '1d8';
    const wis = playerStats.abilities.find(a => a.name === 'Wisdom');
    const wisMod = wis?.bonus || 0;
    const spellAttackMod = playerStats.spellAbilities?.toHit || 0;
    return (
        <div>
            <b className="clickable" onClick={() => onAutomationAction({
                name: 'Starry Form: Luminous Arrow',
                description: `Ranged spell attack, 60 ft. On a hit: ${damageDice} + ${wisMod} Radiant damage.`,
                automation: {
                    type: 'starry_form_arrow',
                    action: 'bonus_action',
                    damageDice,
                    damageType: 'Radiant',
                    damageBonus: wisMod,
                    spellAttackMod,
                    range: '60_ft',
                },
            })}>Starry Form: Luminous Arrow:</b> <span>{`Ranged spell attack, 60 ft. On a hit: ${damageDice} + ${wisMod} Radiant damage.`}</span>
        </div>
    );
}

function SpiritualWeaponMoveRow({ playerStats, activeBuffs, campaignName, cannotAct, exhaustionPenalty, rollAttack, setPopupHtml }) {
    // SP-112: Spiritual Weapon — once the spectral
    // force is active, surface a "Move up to 20 ft & repeat the attack" Bonus Action row
    // on the caster's LATER turns (activatedRound gate), mirroring the
    // Starry Form conditional-row pattern.
    const forceBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b.effect === 'spiritual_weapon_force') : null;
    if (!forceBuff) return null;
    const currentRound = getCurrentCombatRound(campaignName);
    if (currentRound <= (forceBuff.activatedRound ?? 0)) return null;
    const spellAttackMod = playerStats.spellAbilities?.toHit || 0;
    return (
        <div>
            <b className={"clickable" + (cannotAct ? " disabled-attack" : "")} onClick={async () => {
                // L5-001/RB-1115: cannotAct fed into the gate — blocked press
                // pops the shared reason (UI-only denial).
                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'spiritual-weapon-move' }).allowed) return;
                const res = await resolveSpiritualWeaponMoveAndAttack(playerStats, campaignName);
                if (res.refused) { setPopupHtml({ type: 'automation_info', name: 'Spiritual Weapon', description: res.message }); return; }
                // L5-002: the bonus attack fires here — charge the bonus slot.
                chargeSlot({ creatureName: playerStats.name, bucket: 'bonusAction', campaignName });
                rollAttack(res.attack.name, res.attack.hitBonus - (exhaustionPenalty || 0), {
                    targetName: res.targetName,
                    damageType: res.attack.damageType,
                    autoDamageFormula: res.attack.autoDamageFormula,
                    autoDamageName: res.attack.autoDamageName,
                    autoDamageSchool: res.attack.autoDamageSchool,
                    spellName: 'Spiritual Weapon',
                });
            }}>Spiritual Weapon: Move 20 ft &amp; Attack:</b> <span>Move the spectral force up to 20 feet and repeat the melee spell attack (+{spellAttackMod}) against a creature within 5 feet of it. {forceBuff.damageFormula} Force.</span>
        </div>
    );
}

function FaithfulHoundBiteRow({ playerStats, activeBuffs, campaignName, exhaustionPenalty, rollAttack, setPopupHtml }) {
    // LANE GZ (GX4=C 2026-11-30): Faithful Hound (5e disk row) — "At the
    // start of each of your turns, the hound attempts to bite one creature
    // within 5 feet of it that is hostile to you." The row is pressed at the
    // caster's turn start (Spiritual Weapon row-lane precedent — the engine's
    // verified summon-attack seam); the service round-latch enforces
    // once-per-turn and the bite charges NO bonus action (the hound acts on
    // its own — assertCanAct/cannotAct deliberately do NOT gate the press,
    // the written text never makes the bite the caster's action).
    const houndBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b.effect === 'faithful_hound') : null;
    if (!houndBuff) return null;
    const currentRound = getCurrentCombatRound(campaignName);
    if (currentRound <= (houndBuff.activatedRound ?? 0)) return null;
    const alreadyBit = houndBuff.biteRound === currentRound;
    return (
        <div>
            <b className={"clickable" + (alreadyBit ? " disabled-attack" : "")} onClick={async () => {
                const res = await resolveFaithfulHoundBite(playerStats, campaignName);
                if (res.refused) { setPopupHtml({ type: 'automation_info', name: 'Faithful Hound', description: res.message }); return; }
                rollAttack(res.attack.name, res.attack.hitBonus - (exhaustionPenalty || 0), {
                    targetName: res.targetName,
                    damageType: res.attack.damageType,
                    autoDamageFormula: res.attack.autoDamageFormula,
                    autoDamageName: res.attack.autoDamageName,
                    autoDamageSchool: res.attack.school,
                    spellName: 'Faithful Hound',
                });
            }}>Faithful Hound: Bite ({alreadyBit ? 'already bitten this round' : 'start of your turn'}):</b> <span>The invisible watchdog bites one hostile creature within 5 feet of it (+{houndBuff.attackBonus || 0} to hit). {houndBuff.damageFormula || '4d8'} Piercing on a hit.</span>
        </div>
    );
}

function InvokeDuplicityMoveRow({ activeBuffs, playerStats, campaignName, cannotAct, onAutomationAction, setPopupHtml }) {
    // CLA-366: Invoke Duplicity "Move" bonus action — while the
    // illusion is active, surface the move row (GM adjudicates the
    // illusion position; no illusion token exists). Trickster's
    // Transposition lets the caster swap places as part of the
    // same Bonus Action, so the row routes to the swap confirm.
    const illusionBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b.effect === 'create_illusion') : null;
    if (!illusionBuff) return null;
    return (
        <div>
            <b className={"clickable" + (cannotAct ? " disabled-attack" : "")} onClick={() => {
                // L5-001/RB-1115: cannotAct fed into the gate — blocked press
                // pops the shared reason (UI-only denial).
                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'invoke-duplicity-move' }).allowed) return;
                onAutomationAction({
                    name: 'Trickster\'s Transposition',
                    description: 'Move the Invoke Duplicity illusion up to 30 feet, swapping places with it.',
                    automation: {
                        type: 'temp_buff',
                        effect: 'teleport_swap_with_illusion',
                        action: 'bonus_action',
                        duration: 'while_illusion_active',
                        distance: '30 ft',
                        casting_time: '1 bonus action',
                        moveIllusion: true,
                    },
                });
            }}>Move Invoke Duplicity (Transposition):</b> <span>Move the illusion up to 30 feet (GM adjudicates its position) and swap places with it.</span>
        </div>
    );
}

function ExpeditiousRetreatDashRow({ playerStats, campaignName, expeditiousRetreatActive, cannotAct, onAutomationAction, setPopupHtml }) {
    // SP-128: Expeditious Retreat (2024) — while the concentration stamp is
    // active ("until the spell ends, you can take that action again as a
    // Bonus Action"), surface the Dash grant row (mirror Wrath of the Sea /
    // Invoke Duplicity conditional rows). Routes via HANDLER_MAP
    // expeditious_retreat_dash → expeditiousRetreatDashHandler (Dash =
    // speed_boost double-speed, once per turn, refusals logged).
    if (!expeditiousRetreatActive) return null;
    const speed = playerStats.speed || 30;
    return (
        <div>
            <b className={"clickable" + (cannotAct ? " disabled-attack" : "")} onClick={() => {
                // L5-001/RB-1115: cannotAct fed into the gate — blocked press
                // pops the shared reason (UI-only denial).
                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'expeditious-retreat-dash' }).allowed) return;
                onAutomationAction({
                    name: 'Dash (Expeditious Retreat)',
                    description: `Take the Dash action — your Speed doubles ${speed} → ${speed * 2} ft until the end of the turn. Available on each of your turns until Concentration ends.`,
                    automation: {
                        type: 'expeditious_retreat_dash',
                        action: 'bonus_action',
                        casting_time: '1 bonus action',
                        duration: 'until_end_of_turn',
                    },
                });
            }}>Dash (Expeditious Retreat):</b> <span>{`Take the Dash action — your Speed doubles ${speed} → ${speed * 2} ft until the end of the turn (once per turn; available each turn until the spell ends).`}</span>
        </div>
    );
}

function fleetStepRowVisible(playerStats, fleetStepGrantRound, campaignName) {
    return isFleetStepEligible(playerStats)
        && fleetStepGrantRound != null
        && fleetStepGrantRound?.round === getCurrentCombatRound(campaignName);
}

function FleetStepRow({ playerStats, campaignName, cannotAct, onAutomationAction, setPopupHtml }) {
    // CLA-405: Fleet Step (Warrior of the Open Hand lv11, 2024) — after a
    // Bonus Action other than Step of the Wind, the fleetStepGrantRound latch
    // (fleetStepService, SP-128 flag-lane shape) offers this row. Click
    // consumes the grant (awaited BEFORE dispatch — §5 same-endpoint write
    // merge) and executes the canonical step_of_the_wind lane; FP accounting
    // is the existing CLA-333 Option A handler (1 FP upgrade at FP>=1, free
    // Dash at 0 — no free casts fabricated). No 'trigger' field: Fleet Step
    // IS the grant; the after_attack_action gate must not refuse it.
    return (
        <div>
            <b className={"clickable" + (cannotAct ? " disabled-attack" : "")} onClick={async () => {
                // L5-001/RB-1115: cannotAct fed into the gate BEFORE consume —
                // a blocked press pops the shared reason (UI-only denial) and
                // burns no grant / writes nothing.
                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'fleet-step' }).allowed) return;
                const consumed = await consumeFleetStep(playerStats, campaignName);
                if (!consumed) return;
                onAutomationAction({
                    name: 'Step of the Wind',
                    description: 'Take Dash as Bonus Action, or expend 1 Focus Point for Disengage + Dash with doubled jump distance.',
                    automation: {
                        type: 'step_of_the_wind',
                        action: 'bonus_action',
                        cost: { resource: 'focus_points', amount: 1 },
                        casting_time: '1 bonus action',
                    },
                });
            }}>{FLEET_STEP_ROW_NAME}:</b> <span>Granted by Fleet Step after your Bonus Action — take Dash as a Bonus Action immediately (canonical Step of the Wind costs apply).</span>
        </div>
    );
}

function computeHasBonusContent(bonusActionSpells, bonusActionAttacks, hasBonusActions, visibleHordeBreakerItem, grantRows) {
    return bonusActionSpells.length > 0 || bonusActionAttacks.length > 0 || hasBonusActions || !!visibleHordeBreakerItem || !!grantRows;
}

function CharBonusActions({ playerStats, campaignName, exhaustionPenalty, conditionAttackMode, conditionEffects, cannotAct, mapName, characters, onAttackClick, onResolveSpellDamage, onAutomationAction, getWeaponMastery, rollAttack, rollDamage, getTargetInfo, setModalState, modalState }) {
    const { popupHtml, setPopupHtml } = useDiceRollPopup();
    const [selectedBonusSpell, setSelectedBonusSpell] = useState(null);
    const [pendingHexSpell, setPendingHexSpell] = useState(null);

    const handleHexCancel = React.useCallback(() => {
      setPendingHexSpell(null);
    }, []);

    const { saveDcBonus: displaySaveDcBonus } = getInnateSorceryBonus(playerStats.name, campaignName);
    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    // SP-128: reactive Expeditious Retreat Dash grant flag (server-first).
    const expeditiousRetreatActive = useRuntimeValue(playerStats.name, 'expeditiousRetreatActive', campaignName);
    // CLA-405: reactive Fleet Step grant latch (holder-keyed round, server-first).
    const fleetStepGrantRound = useRuntimeValue(playerStats.name, FLEET_STEP_GRANT_KEY, campaignName);
    const showFleetStepRow = fleetStepRowVisible(playerStats, fleetStepGrantRound, campaignName);

    const [hordeBreakerTargets, setHordeBreakerTargets] = useState(null);
    const huntersPreyChoice = useRuntimeValue(playerStats.name, "_Hunter's_Prey_choice", campaignName);
    const hordeBreakerReady = useRuntimeValue(playerStats.name, '_Hunters_Prey_HordeBreaker_Ready', campaignName);
    const hordeBreakerUsedRound = useRuntimeValue(playerStats.name, '_Hunters_Prey_HordeBreaker_UsedRound', campaignName);

    const is2024Rules = playerStats.rules === '2024';
    const hasWeaponMastery = hasWeaponKindMastery(playerStats);

    const bolsteringTreat = useRuntimeValue(playerStats.name, 'bolsteringTreat', campaignName);
    const chefBolsteringTreats = useRuntimeValue(playerStats.name, 'chefBolsteringTreats', campaignName);
    const hasBolsteringTreat = hasPositiveCount(bolsteringTreat);
    const hasChefBolsteringTreats = hasPositiveCount(chefBolsteringTreats);
    const showEatTreat = hasBolsteringTreat || hasChefBolsteringTreats;

    const poisonDoses = useRuntimeValue(playerStats.name, 'poisonDoses', campaignName);
    const showApplyPoison = showApplyPoisonRow(playerStats, poisonDoses, cannotAct);

    // CLA-379: War Bond (Eldritch Knight lv3, 2024) — in-app bond writer row.
    // warBondWeapons previously had zero production writers, so the pool was
    // unreachable in-app. This row opens a chooser over inventory weapons
    // (cap bondedWeaponCount) that persists warBondWeapons via handleBond.
    const warBondRow = findWarBondRow(playerStats.bonusActions);
    const warBondInfo = findWarBondAutomation(warBondRow);
    const warBondMax = resolveWarBondMax(warBondInfo);
    const storedBonded = useRuntimeValue(playerStats.name, 'warBondWeapons', campaignName);
    const bondedWeapons = React.useMemo(() => (Array.isArray(storedBonded) ? storedBonded : []), [storedBonded]);
    const [warBondBondModal, setWarBondBondModal] = useState(null);

    const openWarBondChooser = React.useCallback(async () => {
        try {
            const allItems = await loadWeapons();
            const weaponNames = new Set(allItems.filter(w => w.equipment_category === 'Weapon').map(w => w.name));
            const options = inventoryWeaponNames(playerStats).filter(n => weaponNames.has(n));
            setWarBondBondModal({ options, existing: bondedWeapons });
        } catch (e) {
            console.error('[CharBonusActions:war-bond-weapons-load]', e);
        }
    }, [playerStats, bondedWeapons]);

    // CLA-320: Soulknife Soul Blades Psychic Teleportation — the router routes
    // the auto_effect half into automation.bonusActions; render it as a
    // clickable Bonus Actions row (same pattern as Apply Poison) that
    // dispatches psychicTeleportationHandler (expends 1 Psionic Energy die).
    const psychicTeleportationAuto = findPsychicTeleportationAuto(playerStats);
    const showPsychicTeleportation = !!psychicTeleportationAuto && !cannotAct;

    // Same-tick double-press latch (fixpass#580 — #546 doctrine: a same-tick
    // double-press is ONE user action and must consume ONCE). The fresh-read
    // `currentDoses <= 0` gate below closes the NEGATIVE/exhaustion axis only:
    // both dispatches of a misfired press run this fully-synchronous body (no
    // await), so dispatch 2's fresh getRuntimeValue read sees dispatch 1's
    // synchronous mirror-write (useRuntimeState.js:177 store.set) — the
    // POST-decrement value — and passes the gate whenever uses ≥ 2, DOUBLE-
    // CONSUMING a dose + writing a second audit row. Why not the landed
    // siblings: the ResourcePoolModal round-scoped used-key would add an
    // owner-visible once-per-round restriction the rules do not author (the
    // #548/#546 rejection reasoning); the lane-keyed WeakSet carrier (#546
    // member 2 / #570) needs a per-press lane payload object — this face is a
    // PERSISTENT inline row (no unmount on commit, no payload key); a held-
    // forever component ref (#548 shape) would wedge the next legitimate press
    // (the row never unmounts while doses remain). The #561 ref shape ADAPTED
    // to the synchronous handler: claimed AFTER every refuse gate (a refused
    // press spends nothing and stays re-armable) and released on settle — the
    // release cannot be the synchronous body's end (dispatch 2 runs only after
    // dispatch 1's handler returns, so an inline release lands BEFORE it), it
    // rides the microtask queue (Promise.resolve().then — the landed focus-
    // restore deferral, useOverlayEntranceFocus.js:73). #519 reject-trace:
    // nothing in the commit path can reject (mirror-writes sync + fire-and-
    // forget PATCH, addEntry .catch'd, setPopupHtml sync) — the release is
    // unconditional and the latch never wedges a later deliberate press; the
    // ref is instance-scoped (a remounted sheet gets a fresh latch).
    // Carrier shape: ONE component-scoped ref with per-lane fields — the two
    // consume faces are INDEPENDENT lanes (a poison press must not stand down a
    // treat press), and the single declaration keeps the component body within
    // the max-statements cap (the hoist-out discipline of CLA-066's
    // targetSpellPopupsArmed guard above).
    const consumableDispatchLatchesRef = React.useRef({ poison: false, treat: false });

    const handleApplyPoison = React.useCallback(async () => {
        // L5-001/RB-1115: cannotAct fed into the gate — blocked press pops the
        // shared reason (UI-only denial, zero dose/state writes, zero logs).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'apply-poison' }).allowed) return;
        const storedDoses = getRuntimeValue(playerStats.name, 'poisonDoses', campaignName);
        const currentDoses = Number(storedDoses ?? 0);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
        // corrupt poisonDoses bucket coerces to NaN through the ?? 0 selector (which
        // only catches null/undefined), and `NaN <= 0` is FALSE — the gate below would
        // PASS and the spend would write NaN−1 into the bucket (the PP130 root-cause
        // shape). Single-operand: the ?? 0 default leg is provably finite, so
        // non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming the
        // defect, the leg's own no-press shape (identical to the exhausted `return` —
        // zero dose/slot writes, zero logs), no W13=A refusal row. Finite faces
        // (numeric strings included) untouched — this checks finiteness, not typeof.
        if (!Number.isFinite(currentDoses)) {
            console.error('[CharBonusActions] Refusing Apply Poison — stored poisonDoses bucket is not a finite number:', playerStats.name, storedDoses);
            return;
        }
        if (currentDoses <= 0) return;
        // Misfire stand-down (latch comment above): a same-tick second dispatch
        // of THIS press — silent, zero-write, the exhausted gate's own shape.
        if (consumableDispatchLatchesRef.current.poison) return;
        consumableDispatchLatchesRef.current.poison = true;
        // L5-002: the poison is applied here — charge the bonus slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'bonusAction', campaignName });
        const dexMod = playerStats.abilities?.find(a => a.name === 'Dexterity')?.bonus ?? 0;
        const intMod = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus ?? 0;
        const poisonerAbilityModifier = Math.max(dexMod, intMod);
        const proficiencyBonus = playerStats.proficiency || 0;
        const saveDc = 8 + poisonerAbilityModifier + proficiencyBonus;
        setRuntimeValue(playerStats.name, 'poisonDoses', currentDoses - 1, campaignName);
        setRuntimeValue(playerStats.name, 'poisonedWeaponsActive', true, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Apply Poison',
            description: `${playerStats.name} applied a poison dose to a weapon. Doses remaining: ${currentDoses - 1}. Poisoned weapons active until initiative roll, short rest, or long rest.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charBonusActions:log-error]", e); });
        const html = `<b>Apply Poison</b><br/>Poison applied to weapons. Doses Remaining ${currentDoses - 1}.<br/>When a creature takes damage from a poisoned weapon, it must succeed on a CON save (DC ${saveDc}) or take 2d8 Poison damage and have the Poisoned condition until the end of your next turn.<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        // Settle-release (microtask deferral — latch comment above): queued past
        // the same-tick window so dispatch 2 stands down, then drained so the
        // next deliberate press re-arms.
        Promise.resolve().then(() => { consumableDispatchLatchesRef.current.poison = false; });
    }, [cannotAct, campaignName, setPopupHtml, playerStats.abilities, playerStats.name, playerStats.proficiency]);

    // Same-tick double-press latch (fixpass#580 — #546 doctrine; full
    // adjudication at the Apply Poison latch above — same lane shape, same
    // idiom; rides the shared carrier's `treat` field). The fresh-read
    // `current <= 0` gate below closes the NEGATIVE/exhaustion axis only: a
    // same-tick double-press's dispatch 2 reads the POST-decrement store
    // (dispatch 1's synchronous mirror-write) and passes whenever uses ≥ 2 —
    // DOUBLE-CONSUMING a treat, DOUBLE-GRANTING temp HP (setTempHp) and
    // writing a second audit row.
    const handleEatBolsteringTreat = React.useCallback(async () => {
        // L5-001/RB-1115: cannotAct fed into the gate — blocked press pops the
        // shared reason (UI-only denial, zero temp-HP/state writes, zero logs).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'eat-bolstering-treat' }).allowed) return;
        const isChef = hasChefBolsteringTreats;
        const usesKey = isChef ? 'chefBolsteringTreats' : 'bolsteringTreat';
        const storedTreats = getRuntimeValue(playerStats.name, usesKey, campaignName);
        const current = Number(storedTreats ?? 0);
        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
        // corrupt treat-uses bucket coerces to NaN through the ?? 0 selector (which
        // only catches null/undefined), and `NaN <= 0` is FALSE — the gate below
        // would PASS and the spend would write NaN−1 into the bucket (the PP130
        // root-cause shape). Single-operand: the ?? 0 default leg is provably finite,
        // so non-finite can ONLY be a corrupt stored bucket. Refuse loudly naming the
        // defect, the leg's own no-press shape (identical to the exhausted `return` —
        // zero temp-HP/slot writes, zero logs), no W13=A refusal row. Finite faces
        // (numeric strings included) untouched — this checks finiteness, not typeof.
        if (!Number.isFinite(current)) {
            console.error('[CharBonusActions] Refusing Bolstering Treat — stored uses bucket is not a finite number:', playerStats.name, usesKey, storedTreats);
            return;
        }
        if (current <= 0) return;
        // Misfire stand-down (latch comment above): silent, zero-write, the
        // exhausted gate's own shape.
        if (consumableDispatchLatchesRef.current.treat) return;
        consumableDispatchLatchesRef.current.treat = true;
        // L5-002: the treat is eaten here — charge the bonus slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'bonusAction', campaignName });
        const tempHpAmount = playerStats.proficiency || 0;
        setTempHp(playerStats.name, tempHpAmount, campaignName);
        setRuntimeValue(playerStats.name, usesKey, current - 1, campaignName);
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7): temp HP is neither the heal hp_change family nor a bare
        // ability_use — the treat grant rides temp_hp with the family's
        // canonical stamps (targetName/amount/sourceName/description).
        addEntry(campaignName, {
            type: 'temp_hp',
            targetName: playerStats.name,
            amount: tempHpAmount,
            sourceName: 'Bolstering Treat',
            description: `${playerStats.name} ate a bolstering treat, gaining ${tempHpAmount} temporary hit points.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charBonusActions:log-error]", e); });
        const html = `<b>Bolstering Treat</b><br/>Gained ${tempHpAmount} temporary hit points. (${current - 1} treat${current - 1 !== 1 ? 's' : ''} remaining)<br/><span class="dice-roll-hint">click to dismiss</span>`;
        setPopupHtml(html);
        // Settle-release (microtask deferral — latch comment above): queued past
        // the same-tick window so dispatch 2 stands down, then drained so the
        // next deliberate press re-arms.
        Promise.resolve().then(() => { consumableDispatchLatchesRef.current.treat = false; });
    }, [cannotAct, hasChefBolsteringTreats, playerStats, campaignName, setPopupHtml]);

    const getBonusSpellDamageDisplay = React.useCallback((spell) => {
        if (isHealOnlySpell(spell)) {
            const spellCastingMod = playerStats.spellAbilities?.modifier || 0;
            return resolveHealExpression(spell, playerStats.level, spellCastingMod);
        }
        const resolved = resolveSpellDamageAtLevel(spell, playerStats.level);
        if (!resolved || spell.level !== 0) return resolved;
        return applyPotentSpellcasting(resolved, playerStats, campaignName);
    }, [playerStats, campaignName]);

    const handleBonusSpellClick = (spellName) => {
        const spell = bonusSpellNames[spellName];
        if (!spell) return;
        setSelectedBonusSpell(spell);
     };

    const handleSimpleDamageRoll = useSimpleDamageRoll(playerStats, campaignName, popupHtml, setPopupHtml);

    const { resolvePositions: resolveBonusSpellPositions, cachedPosRef: cachedBonusCastPosRef } = useSpellPositionResolver(campaignName, mapName, playerStats.name);

    const { castAction: bonusCastAction } = useSpellCastExecutor({ rollAttack, rollDamage, playerStats, getTargetInfo, campaignName, mapName, characters, setPopupHtml, extraMeta: { innateSorceryActive: !!displaySaveDcBonus }, cachedPosRef: cachedBonusCastPosRef, setModalState });

    // PP127 carrier delivery (owner ruling 2026-12-19 [2] — hub-side fold;
    // see CharActions' actionCastWithRollFlags for the full law): the cast
    // seam hands the executor a metaCtx carrying the LAZY roll-flags carrier
    // (buildBonusSpellRollFlags — the canonical buildCtx shape on THIS lane's
    // inputs; conditionEffects rides the additive prop from CharActions, the
    // sheet's CE pipeline owner; featRangeEffects stays null — the legitimate
    // un-wired face). The provider is LAZY: the hub (noSavePath.js) fires it
    // only at the roll decision point (#820 latch-theft law), so bonus heals /
    // save / blocked casts never consume the attack latches. The wrap is
    // inlined into the flow call below — this component body is at the
    // max-statements ceiling, and the carrier shape is the canonical one.
    // SP-127: 2024 Aid is a Bonus Action — its gated chooser needs a host on this
    // lane too (row routing moved when casting_time became canonical Bonus Action).
    const { pendingMetamagic, pendingAid, handleAidConfirm, handleAidSkip, pendingBarkskin, pendingHealingWord, pendingSanctuary, gateMetamagic, handleConfirm, handleSkip, handleBarkskinConfirm, handleBarkskinSkip, handleHealingWordConfirm, handleHealingWordSkip, handleSanctuaryConfirm, handleSanctuarySkip, pendingLesserRestoration, handleLesserRestorationConfirm, handleLesserRestorationSkip, pendingHex, handleHexConfirm, handleHexSkip } = useSpellMetamagicFlow({ playerStats: playerStats, campaignName: campaignName, onExecute: (spell, metaCtx) => bonusCastAction(spell, { ...metaCtx, attackRollFlags: () => buildBonusSpellRollFlags({ attack: spell, playerStats, campaignName, mapName, conditionAttackMode, conditionEffects }) }), setSecondaryTargetModal: null, characters: characters, setPopupHtml: setPopupHtml });
    const [pendingLesserRestorationTarget, setPendingLesserRestorationTarget] = useState(null);
    const { buildUpcastLevels } = useSpellUpcastFlow(playerStats, campaignName);

    const handleBonusSpellCast = React.useCallback(async (spell, metaCtx) => {
      if (spell.name === 'Hex') {
        setPendingHexSpell(spell);
        return;
      }
      setSelectedBonusSpell(null);

      await resolveBonusSpellPositions();
      gateMetamagic(spell, metaCtx);
    }, [gateMetamagic, resolveBonusSpellPositions]);

    const handleHexAbilitySelected = React.useCallback((hexAbility) => {
      const spell = pendingHexSpell;
      setPendingHexSpell(null);
      if (spell) {
        setSelectedBonusSpell(null);
        resolveBonusSpellPositions().then(() => {
          gateMetamagic(spell, { hexAbility });
        });
      }
    }, [pendingHexSpell, gateMetamagic, resolveBonusSpellPositions]);

    const bonusActionAttacks = playerStats.attacks.filter((attack) => {
        if (attack.type !== 'Bonus Action') return false;
        // Horde Breaker placeholder is rendered conditionally below (after a melee weapon hit)
        if (attack.isHordeBreaker) return false;
        // WM-003: hide ONLY the Light row whose extra attack was folded into the
        // Attack action by Nick (per-weapon mastery + kind-bucket gate parity
        // with collectWeaponMastery/resolveOffHandActionType). Non-Nick Light
        // weapons (e.g. Vex Shortsword) keep their bonus row.
        if (attack.properties?.includes('Light') && is2024Rules && nickConsumedRow(attack, playerStats, campaignName)) {
            return false;
        }
        return true;
    });
    const bonusSpellNameSet = getBonusActionSpellNames(playerStats, campaignName);
    const bonusActionSpells = filterKnownBonusSpells(playerStats, bonusSpellNameSet);
    const hasBonusActions = playerStats.bonusActions.length > 0;

    const hordeBreakerMarker = findHordeBreakerMarker(playerStats);
    const hordeBreakerWeapon = React.useMemo(() => {
        if (!hordeBreakerReady || !hordeBreakerReady.attackName) return null;
        return (playerStats.attacks || []).find(a => !a.isHordeBreaker && a.name === hordeBreakerReady.attackName) || null;
    }, [hordeBreakerReady, playerStats.attacks]);
    const showHordeBreakerRow = computeShowHordeBreakerRow({ playerStats, huntersPreyChoice, hordeBreakerReady, hordeBreakerUsedRound, cannotAct, hordeBreakerWeapon, campaignName });
    const hordeBreakerAttackItem = React.useMemo(() => buildHordeBreakerAttackItem(hordeBreakerMarker, hordeBreakerWeapon), [hordeBreakerMarker, hordeBreakerWeapon]);
    const visibleHordeBreakerItem = showHordeBreakerRow ? hordeBreakerAttackItem : null;
    const displayedBonusAttacks = visibleHordeBreakerItem ? [...bonusActionAttacks, visibleHordeBreakerItem] : bonusActionAttacks;

    const handleHordeBreakerClick = React.useCallback(async () => {
        if (!hordeBreakerAttackItem || !hordeBreakerReady) return;
        // L5-001/RB-1115: cannotAct fed into the gate — arming must not
        // consume attention reserved for a spent bonus-action budget, and a
        // blocked press now pops the shared reason (UI-only denial).
        if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'bonusAction', cannotAct, setPopupHtml, source: 'horde-breaker' }).allowed) return;
        const cs = await getCombatContext(campaignName);
        const creatures = cs?.creatures || [];
        const validTargets = [];
        for (const c of creatures) {
            if (c.name === hordeBreakerReady.targetName) continue;
            if ((c.currentHp ?? 1) <= 0) continue;
            const nearOriginal = await isWithinRange(hordeBreakerReady.targetName, c.name, 5);
            if (!nearOriginal) continue;
            const inWeaponRange = await isWithinRange(playerStats.name, c.name, hordeBreakerAttackItem.range || 5);
            if (!inWeaponRange) continue;
            validTargets.push({ name: c.name, type: 'creature' });
        }
        if (validTargets.length === 0) {
            setPopupHtml(`<b>Horde Breaker</b><br/>No valid target — no other creature within 5 feet of ${hordeBreakerReady.targetName} and within weapon range.<br/><span class="dice-roll-hint">click to dismiss</span>`);
            return;
        }
        setHordeBreakerTargets(validTargets);
    }, [cannotAct, hordeBreakerAttackItem, hordeBreakerReady, campaignName, setPopupHtml, playerStats.name]);

    const handleHordeBreakerTargetSelected = React.useCallback(async (selectedName) => {
        setHordeBreakerTargets(null);
        if (!hordeBreakerAttackItem || !hordeBreakerReady) return;
        // L5-002: the bonus attack fires here — charge the bonus slot.
        chargeSlot({ creatureName: playerStats.name, bucket: 'bonusAction', campaignName });
        // W-COND-OA #30 sibling (owner ruling 2026-12-20 — the #884/#891/#894
        // family): the attacker-own condition face FOLDS on the Horde Breaker
        // extra-attack roll too (foldConditionAttackMode — RAW: blinded =
        // disadvantage on ALL attack rolls, including bonus-action extras).
        rollAttack('Horde Breaker', (hordeBreakerAttackItem.hitBonus || 0) - (exhaustionPenalty || 0), {
            targetName: selectedName,
            forcedMode: foldConditionAttackMode(conditionAttackMode),
            damageType: hordeBreakerAttackItem.damageType,
            autoDamageFormula: hordeBreakerAttackItem.damage,
            autoDamageName: 'Horde Breaker',
        });
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Horde Breaker',
            description: `${playerStats.name} used Horde Breaker: extra attack with ${hordeBreakerAttackItem.weaponName} against ${selectedName} (within 5 ft of ${hordeBreakerReady.targetName}).`,
            targetName: selectedName,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[charBonusActions:log-error]", e); });
    }, [hordeBreakerAttackItem, hordeBreakerReady, campaignName, exhaustionPenalty, conditionAttackMode, playerStats.name, rollAttack]);

    const hasBonusContent = computeHasBonusContent(bonusActionSpells, bonusActionAttacks, hasBonusActions, visibleHordeBreakerItem, expeditiousRetreatActive || showFleetStepRow);

    if (!hasBonusContent) return null;

    const bonusSpellNames = bonusActionSpells.reduce((acc, spell) => { acc[spell.name] = spell; return acc; }, {});

    return (
         <div className='char-actions'>
            {/*
             * CHAR BONUS ACTIONS — Spells with casting time of "Bonus Action".
             * These go on the bonus action bar of the character sheet.
             * Use getBonusActionSpellNames() to determine which spells belong here.
             *
             * MODALS/HANDLERS: Bonus action spells that need target selection or complex
             * automation should go in CharBonusActions modals (e.g. Elder Champion converts
             * action spells to bonus action spells).
             *
             * DO NOT put action or reaction spell handlers here.
             */}
              <SectionGuide section="bonusActions" />
                <BonusAttacksSection
                    displayedBonusAttacks={displayedBonusAttacks}
                    bonusActionSpells={bonusActionSpells}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    exhaustionPenalty={exhaustionPenalty}
                    conditionAttackMode={conditionAttackMode}
                    cannotAct={cannotAct}
                    is2024Rules={is2024Rules}
                    hasWeaponMastery={hasWeaponMastery}
                    displaySaveDcBonus={displaySaveDcBonus}
                    hordeBreakerReady={hordeBreakerReady}
                    onAttackClick={onAttackClick}
                    onResolveSpellDamage={onResolveSpellDamage}
                    handleSimpleDamageRoll={handleSimpleDamageRoll}
                    handleHordeBreakerClick={handleHordeBreakerClick}
                    getWeaponMastery={getWeaponMastery}
                    setPopupHtml={setPopupHtml}
                    gateMetamagic={gateMetamagic}
                    getBonusSpellDamageDisplay={getBonusSpellDamageDisplay}
                    handleBonusSpellClick={handleBonusSpellClick}
                />
              <SpellCastPopups
                  selectedBonusSpell={selectedBonusSpell}
                  setSelectedBonusSpell={setSelectedBonusSpell}
                  playerStats={playerStats}
                  campaignName={campaignName}
                  buildUpcastLevels={buildUpcastLevels}
                  handleBonusSpellCast={handleBonusSpellCast}
                  pendingMetamagic={pendingMetamagic}
                  handleConfirm={handleConfirm}
                  handleSkip={handleSkip}
              />
                {(popupHtml && hasBonusActions) && <br />}
                {hasBonusActions && <BonusFeatureList playerStats={playerStats} onAutomationAction={onAutomationAction} setPopupHtml={setPopupHtml} />}

                <WrathOfTheSeaRow playerStats={playerStats} campaignName={campaignName} onAutomationAction={onAutomationAction} />

                <StarryFormArcherRow playerStats={playerStats} activeBuffs={activeBuffs} onAutomationAction={onAutomationAction} />

                <SpiritualWeaponMoveRow playerStats={playerStats} activeBuffs={activeBuffs} campaignName={campaignName} cannotAct={cannotAct} exhaustionPenalty={exhaustionPenalty} rollAttack={rollAttack} setPopupHtml={setPopupHtml} />

                <FaithfulHoundBiteRow playerStats={playerStats} activeBuffs={activeBuffs} campaignName={campaignName} exhaustionPenalty={exhaustionPenalty} rollAttack={rollAttack} setPopupHtml={setPopupHtml} />

                <InvokeDuplicityMoveRow activeBuffs={activeBuffs} playerStats={playerStats} campaignName={campaignName} cannotAct={cannotAct} onAutomationAction={onAutomationAction} setPopupHtml={setPopupHtml} />

                <ExpeditiousRetreatDashRow playerStats={playerStats} campaignName={campaignName} expeditiousRetreatActive={expeditiousRetreatActive} cannotAct={cannotAct} onAutomationAction={onAutomationAction} setPopupHtml={setPopupHtml} />

                {showFleetStepRow && <FleetStepRow playerStats={playerStats} campaignName={campaignName} cannotAct={cannotAct} onAutomationAction={onAutomationAction} setPopupHtml={setPopupHtml} />}

                {showEatTreat && <EatTreatRow handleEatBolsteringTreat={handleEatBolsteringTreat} />}

                {showApplyPoison && <ApplyPoisonRow playerStats={playerStats} handleApplyPoison={handleApplyPoison} />}

                {warBondInfo && <WarBondRow openWarBondChooser={openWarBondChooser} bondedWeapons={bondedWeapons} warBondMax={warBondMax} />}

                {showPsychicTeleportation && <PsychicTeleportationRow psychicTeleportationAuto={psychicTeleportationAuto} onAutomationAction={onAutomationAction} />}

                <BonusActionTargetModals
                    hordeBreakerTargets={hordeBreakerTargets}
                    setHordeBreakerTargets={setHordeBreakerTargets}
                    hordeBreakerReady={hordeBreakerReady}
                    hordeBreakerAttackItem={hordeBreakerAttackItem}
                    handleHordeBreakerTargetSelected={handleHordeBreakerTargetSelected}
                    pendingHexSpell={pendingHexSpell}
                    handleHexAbilitySelected={handleHexAbilitySelected}
                    handleHexCancel={handleHexCancel}
                    pendingAid={pendingAid}
                    handleAidConfirm={handleAidConfirm}
                    handleAidSkip={handleAidSkip}
                    pendingBarkskin={pendingBarkskin}
                    handleBarkskinConfirm={handleBarkskinConfirm}
                    handleBarkskinSkip={handleBarkskinSkip}
                    pendingHealingWord={pendingHealingWord}
                    handleHealingWordConfirm={handleHealingWordConfirm}
                    handleHealingWordSkip={handleHealingWordSkip}
                    pendingSanctuary={pendingSanctuary}
                    handleSanctuaryConfirm={handleSanctuaryConfirm}
                    handleSanctuarySkip={handleSanctuarySkip}
                    pendingLesserRestoration={pendingLesserRestoration}
                    handleLesserRestorationConfirm={handleLesserRestorationConfirm}
                    handleLesserRestorationSkip={handleLesserRestorationSkip}
                    pendingLesserRestorationTarget={pendingLesserRestorationTarget}
                    setPendingLesserRestorationTarget={setPendingLesserRestorationTarget}
                    pendingHex={pendingHex}
                    handleHexConfirm={handleHexConfirm}
                    handleHexSkip={handleHexSkip}
                    campaignName={campaignName}
                    modalState={modalState}
                    setModalState={setModalState}
                    warBondBondModal={warBondBondModal}
                    setWarBondBondModal={setWarBondBondModal}
                    warBondMax={warBondMax}
                    playerStats={playerStats}
                />

            </div>
        );
}

export default CharBonusActions
