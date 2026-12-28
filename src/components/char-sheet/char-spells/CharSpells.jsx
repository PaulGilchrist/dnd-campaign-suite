
import React from 'react'
import { assertCanAct } from '../../../services/combat/assertCanAct.js'
import { cloneDeep } from 'lodash';
import useActionPopup from '../../../hooks/combat/useActionPopup.js'
import useLoggedDiceRoll from '../../../hooks/combat/useLoggedDiceRoll.js'
import { useDiceRollPopup } from '../../../hooks/combat/DiceRollContext.js'
import CharSpellSlots from './CharSpellSlots.jsx'
import SpellTargetPopups from './SpellTargetPopups.jsx'
import CreatureTargetPopups from './CreatureTargetPopups.jsx'
import TargetSpellPopups from './TargetSpellPopups.jsx'
import { getExcludedSpellNames, isSpellBreakerBonusActionSpell } from '../../../services/ui/spellSectionUtils.js'
import { castableRowTestId } from '../../../services/shared/castableRowTestId.js'
import { useSpellMetamagicFlow } from '../../../hooks/combat/useSpellMetamagicFlow.js'
import { useSpellUpcastFlow } from '../../../hooks/combat/useSpellUpcastFlow.js'
import { useSpellCastExecutor } from '../../../hooks/combat/useSpellCastExecutor.js';
import { buildAttackContext } from '../../../services/automation/contextBuilder.js';
import { applyAttackFeatureContext } from '../CharActions.attackFeatureContext.js';
import { useSpellPositionResolver } from '../../../hooks/combat/useSpellPositionResolver.js';
import { isInnateSorceryActive } from '../../../services/combat/buffs/buffService.js';
import { getTargetFromAttacker, getCombatContext, getAttackerTargetName } from '../../../services/rules/combat/damageUtils.js';
import { useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { normalizeAutoDamage, resolveAttackDamageStandalone } from '../useAttackDamageResolution.js';
// #38 (owner-ordered W-BUILDS resume-wiring): the shieldBash RESUME pause host for
// this lane's melee spell-cast face — the seam routes the pause's wired payload
// into the local damageSeamModalState bag; the whole-config spread fulfills the
// modal (the STR save already resolved UPSTREAM inside the shieldBashRider step).
import ShieldBashChoiceModal from '../modals/ShieldBashChoiceModal.jsx';
import './CharSpells.css'

function resolveSpellDamageDisplay(spell, dmgObj, playerStats) {
    const isCantrip = spell.level === 0;
    // CLA-050: Circle of the Land fixed-level rows show their formula at the
    // stamped level; cantrip-tier ladders (Fire Bolt) keep character scaling.
    if (spell._circleOfTheLandFixedLevel != null && dmgObj[spell._circleOfTheLandFixedLevel]) {
        return dmgObj[spell._circleOfTheLandFixedLevel];
    }
    let damageDisplay = isCantrip ? dmgObj[Math.max(...Object.keys(dmgObj).map(Number).filter(l => l <= playerStats.level))] || dmgObj[Object.keys(dmgObj)[0]] : dmgObj[Object.keys(dmgObj)[0]];
    if (spell.name === "Hunter's Mark" && playerStats.class?.name === 'Ranger' && playerStats.level >= 20) {
        damageDisplay = damageDisplay.replace('1d6', '1d10');
    }
    return damageDisplay;
}

function computeSpellEffectLabel(spell, playerStats) {
    if (spell.damage) {
        const slotDmg = spell.damage.damage_at_slot_level;
        const charDmg = spell.damage.damage_at_character_level;
        const dmgObj = slotDmg && Object.keys(slotDmg).length ? slotDmg : charDmg;
        if (!dmgObj) return 'Utility';
        const damageDisplay = resolveSpellDamageDisplay(spell, dmgObj, playerStats);
        let effect = `${damageDisplay} ${spell.damage.damage_type}`;
        if (spell.dc) {
            // dc_success data space (spells.json): 'half' = success pays half;
            // 'none' = success negates the damage (save-or-damage, e.g. Ice
            // Knife / Acid Splash); 'other' = the success outcome lives in
            // dc.description (Feeblemind "always takes the damage") — it earns
            // the bare save type, never a fabricated 'negates' claim.
            const saveLabel = spell.dc.dc_success === 'half' ? 'half' : spell.dc.dc_success === 'none' ? 'negates' : '';
            effect += ` (${spell.dc.dc_type}${saveLabel ? ` ${saveLabel}` : ''})`;
        }
        return effect;
    }
    if (spell.dc) {
        const saveLabel = spell.dc.dc_success === 'half' ? 'half' : '';
        return spell.dc.dc_type + (saveLabel ? ` ${saveLabel}` : '');
    }
    return 'Utility';
}

function formatSpellCastingTime(playerStats, spell) {
    // CLA-322: Spell Breaker shows Dispel Magic as Bonus Action
    const ct = isSpellBreakerBonusActionSpell(playerStats, spell.name) ? 'bonus action' : spell.casting_time;
    return ct ? ct.replace(/\bbonus action\b/g, 'BA').replace(/\baction\b/g, ' A').replace(/\breaction\b/g, 'Reaction').replace(/\bminute\b/g, 'min').replace(/\bminutes\b/g, 'min') : '';
}

function formatSpellDuration(spell) {
    if (!spell.duration) return '';
    return spell.duration.replace('Instantaneous','Instant').replace('minute','min').replace('minutes','min').replace('up to ','');
}

function computeShowPreparedColumn(is2024, isWizard) {
    // Only 5e shows the prepared column for everyone; in 2024 it's Wizard-only (spellbook vs prepared).
    return !is2024 || (is2024 && isWizard);
}

function SpellAbilitySummary({ spellAbilities, showPreparedColumn }) {
    return (
        <div>
            <b>Cantrips Known:</b> {spellAbilities.cantrips_known ? spellAbilities.cantrips_known : 0}<br/>
            {showPreparedColumn && <div>
                <b>Prepared Spells:</b> {spellAbilities.prepared_spells || spellAbilities.spells_known ? (spellAbilities.prepared_spells || spellAbilities.spells_known) : 'All'}<br/>
                <b>Max Prepared:</b> {spellAbilities.maxPreparedSpells ? spellAbilities.maxPreparedSpells : 'All'}
            </div>}
        </div>
    );
}

function SpellPreparedCell({ spell, handleTogglePreparedSpells }) {
    if (spell.prepared !== 'Prepared' && spell.prepared !== '') return <td>{spell.prepared}</td>;
    return <td><input tabIndex={0} type="checkbox" checked={spell.prepared === 'Prepared'} onChange={() => handleTogglePreparedSpells(spell.name)}/></td>;
}

function spellAttackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct) {
    return (exhaustionPenalty > 0 || conditionAttackMode === 'disadvantage' || cannotAct ? ' stat--penalized' : '');
}

function SpellAttackHeaderRow({ playerStats, cannotAct, exhaustionPenalty, conditionAttackMode, innateSorceryActive, isSorcerer, rollAttack, campaignName, setPopupHtml }) {
    const toHit = playerStats.spellAbilities.toHit - exhaustionPenalty;
    const forcedMode = conditionAttackMode !== 'normal' ? conditionAttackMode : (isSorcerer && innateSorceryActive ? 'advantage' : undefined);
    return (
        <div>
            <b className={'clickable' + (cannotAct ? ' disabled-attack' : '') + spellAttackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct)} onClick={() => {
                // L5-001/RB-1115: cannotAct fed into the gate — blocked press
                // pops the shared reason (UI-only denial).
                // Spell attack rolls immediately on allow ⇒ charge the action slot.
                if (!assertCanAct({ campaignName, creatureName: playerStats.name, bucket: 'action', cannotAct, setPopupHtml, source: 'spell-attack-header', charge: true }).allowed) return;
                rollAttack('Spell Attack', toHit, { forcedMode });
            }}>Attack (to hit):</b> <span className={spellAttackPenalizedClassName(exhaustionPenalty, conditionAttackMode, cannotAct).trim()}>+{toHit}</span><br/>
            <b>Modifier:</b> <span className={exhaustionPenalty > 0 ? 'stat--penalized' : ''}>+{playerStats.spellAbilities.modifier - exhaustionPenalty}</span><br/>
            <b>Save DC:</b> {playerStats.spellAbilities.saveDc + (innateSorceryActive ? 1 : 0)}
        </div>
    );
}

function SpellRow({ spell, is2024, isWizard, showPreparedColumn, setSelectedSpell, handleTogglePreparedSpells, playerStats }) {
    const notes = spell.components ? [spell.components.join('/')] : [];
    const effect = computeSpellEffectLabel(spell, playerStats);
    const isPrepared = spell.prepared === 'Always' || spell.prepared === 'Prepared';
    // 2024 wizards: unprepared non-ritual spells are in the spellbook but not castable;
    // unprepared rituals remain castable via Ritual Adept. Other classes always have
    // prepared spells, so nothing is ever grayed.
    const isGrayedNonCastable = is2024 && isWizard && !isPrepared && !spell.ritual;
    return <tr key={spell.name} className={isGrayedNonCastable ? 'spell-row-not-castable' : ''}>
        <td className={`left spell-name ${isGrayedNonCastable ? 'not-castable' : 'clickable'}`} title={isGrayedNonCastable ? 'Not prepared' : undefined} data-testid={castableRowTestId(spell.name)} onClick={() => { if (!isGrayedNonCastable) setSelectedSpell(spell); }}>{spell.name}</td>
        <td>{spell.level === 0 ? 'Cantrip' : spell.level}</td>
        {showPreparedColumn && <SpellPreparedCell spell={spell} handleTogglePreparedSpells={handleTogglePreparedSpells} />}
        <td>{formatSpellCastingTime(playerStats, spell)}</td>
        <td>{spell.range}</td>
        <td>{effect}</td>
        <td>{formatSpellDuration(spell)}</td>
        <td className='left'>{notes.join(', ').replace('Concentration','Con')}</td>
    </tr>;
}

const CharSpells = function CharSpells({ playerStats, handleTogglePreparedSpells, campaignName, exhaustionPenalty = 0, conditionAttackMode, conditionEffects, cannotAct, mapName, characters, setModalState }) {
    const _activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName); (void _activeBuffs); // subscribe to activeBuffs changes for re-render
    const innateSorceryActive = isInnateSorceryActive(playerStats.name, campaignName);
    useActionPopup('spell');
    const { setPopupHtml } = useDiceRollPopup();
    const [wordsOfCreationTarget, setWordsOfCreationTarget] = React.useState(null);
    // #38 (owner-ordered W-BUILDS resume-wiring): the damage seam's LOCAL modal
    // bag — the melee spell-cast face's shieldBash RESUME pause routes here (the
    // B4-8 census's primary shieldBash assignment; the #38 trace also wired the
    // CharReactions Reactive-Spell face). LOCAL, never the setModalState prop:
    // the prop writes CharSheet's SHARED charActionsModalState, where CharAction-
    // Modals would render shieldBashModal with its OWN onClose override driving
    // the CharActions HOOK-lane resumeAttackPipeline — the wrong stash for a pause
    // this lane owns (the seam's payload rides its own wired onClose that resumes
    // this lane's per-call resumeAttackPipeline). The CharReactions.jsx local-bag
    // idiom.
    const [damageSeamModalState, setDamageSeamModalState] = React.useState({});
    const { rollAttack, rollDamage } = useLoggedDiceRoll(playerStats.name, campaignName, {
        characters,
        autoDamageSource: 'char-spells',
        autoDamageRoll: async (autoDamage, isCrit) => {
            const { attack, ctx: ctxOverrides } = normalizeAutoDamage(autoDamage, isCrit, playerStats);
            await resolveAttackDamageStandalone(attack, ctxOverrides, { playerStats, campaignName, setPopupHtml, rollDamage, setModalState: setDamageSeamModalState });
        },
    });
    const [selectedSpell, setSelectedSpell] = React.useState(null);
    const [pendingGreaterRestorationTarget, setPendingGreaterRestorationTarget] = React.useState(null);
    const [pendingLesserRestorationTarget, setPendingLesserRestorationTarget] = React.useState(null);
    const isSorcerer = playerStats.class?.name === 'Sorcerer';
    const isWizard = playerStats.class?.name === 'Wizard';

    const { resolvePositions: resolveSpellPositions, cachedPosRef: cachedCastPosRef } = useSpellPositionResolver(campaignName, mapName, playerStats.name);

    const getTargetInfo = React.useCallback(async () => {
        const cs = await getCombatContext(campaignName);
        if (!cs) return null;
        const target = getTargetFromAttacker(cs, playerStats.name);
        if (target) return target;
        const overlayTargetName = getAttackerTargetName(cs, playerStats.name);
        if (overlayTargetName) return { name: overlayTargetName };
        return null;
    }, [playerStats.name, campaignName]);

    const { castAction } = useSpellCastExecutor({ rollAttack, rollDamage, playerStats, getTargetInfo, campaignName, mapName, characters, setPopupHtml, extraMeta: {}, cachedPosRef: cachedCastPosRef, setModalState });

    // PP127 carrier delivery (owner ruling 2026-12-19 [2] — hub-side fold;
    // see CharActions' actionCastWithRollFlags for the full law). Carrier
    // source = the canonical buildCtx shape on THIS lane's inputs: the
    // map-variant builder (delegates to the sync builder when gridless) +
    // the CLA-216 Lucky arm (applyAttackFeatureContext — B4-10: conditionEffects
    // rides the additive prop from CharSheet, the sheet's CE pipeline owner,
    // mirroring CharBonusActions' buildBonusSpellRollFlags). featRangeEffects
    // null (the legitimate un-wired face). The provider is LAZY — the hub fires
    // it only at the roll decision point (#820 latch-theft law), so
    // save/heal/blocked casts never consume the attack latches.
    const buildSpellRollFlags = React.useCallback(async (attack) => buildAttackContext({
        attack, playerStats, campaignName, mapName, conditionAttackMode, featRangeEffects: null,
    }).then(ctx => applyAttackFeatureContext(ctx, conditionEffects)), [playerStats, campaignName, mapName, conditionAttackMode, conditionEffects]);

    const castWithRollFlags = React.useCallback((spell, metaCtx) => {
        castAction(spell, { ...metaCtx, attackRollFlags: () => buildSpellRollFlags(spell) });
    }, [castAction, buildSpellRollFlags]);

    const { pendingMetamagic, pendingMultiTarget, gateMetamagic, handleConfirm, handleSkip, handleMultiTargetConfirm, handleMultiTargetSkip, pendingHeroesFeast, handleHeroesFeastConfirm, handleHeroesFeastSkip, pendingGreaterRestoration, handleGreaterRestorationConfirm, handleGreaterRestorationSkip, handleGreaterRestorationNoEffects, pendingLesserRestoration, handleLesserRestorationConfirm, handleLesserRestorationSkip, pendingMageArmor, handleMageArmorConfirm, handleMageArmorSkip, pendingBane, handleBaneConfirm, handleBaneSkip, pendingBless, handleBlessConfirm, handleBlessSkip, pendingFaerieFire, handleFaerieFireConfirm, handleFaerieFireSkip, pendingHolyAura, handleHolyAuraConfirm, handleHolyAuraSkip, pendingBeaconOfHope, handleBeaconOfHopeConfirm, handleBeaconOfHopeSkip, pendingSlow, handleSlowConfirm, handleSlowSkip, pendingHaste, handleHasteConfirm, handleHasteSkip, pendingEnhanceAbility, enhanceAbilityStage, handleEnhanceAbilityAbilitySelect, handleEnhanceAbilityConfirm, handleEnhanceAbilitySkip, pendingBarkskin, handleBarkskinConfirm, handleBarkskinSkip, pendingInvisibility, handleInvisibilityConfirm, handleInvisibilitySkip, pendingGreaterInvisibility, handleGreaterInvisibilityConfirm, handleGreaterInvisibilitySkip, pendingFeignDeath, handleFeignDeathConfirm, handleFeignDeathSkip, pendingHeal, handleHealConfirm, handleHealSkip, pendingProtectionFromEvilAndGood, handleProtectionFromEvilAndGoodConfirm, handleProtectionFromEvilAndGoodSkip, pendingProtectionFromPoison, handleProtectionFromPoisonConfirm, handleProtectionFromPoisonSkip, pendingStoneSkin, handleStoneSkinConfirm, handleStoneSkinSkip, pendingProtectionFromEnergy, protectionFromEnergyStage, handleProtectionFromEnergyTargetSelect, handleProtectionFromEnergyTypeSelect, handleProtectionFromEnergySkip, pendingResistance, resistanceStage, handleResistanceTargetSelect, handleResistanceTypeSelect, handleResistanceSkip, pendingRemoveCurse, handleRemoveCurseConfirm, handleRemoveCurseSkip, pendingMagicMissile, handleMagicMissileConfirm, handleMagicMissileSkip, pendingPassWithoutTrace, handlePassWithoutTraceConfirm, handlePassWithoutTraceSkip, pendingGlobe, handleGlobeConfirm, handleGlobeSkip, pendingForcecage, handleForcecageConfirm, handleForcecageSkip, pendingAntimagicField, handleAntimagicFieldConfirm, handleAntimagicFieldSkip, pendingRegenerate, handleRegenerateConfirm, handleRegenerateSkip, pendingHealingWord, handleHealingWordConfirm, handleHealingWordSkip, pendingCureWounds, handleCureWoundsConfirm, handleCureWoundsSkip, pendingStinkingCloud, handleStinkingCloudConfirm, handleStinkingCloudSkip, pendingWeb, handleWebConfirm, handleWebSkip, pendingGrease, handleGreaseConfirm, handleGreaseSkip, pendingAnimalFriendship, handleAnimalFriendshipConfirm, handleAnimalFriendshipSkip, pendingAuraOfLife, handleAuraOfLifeConfirm, handleAuraOfLifeSkip, pendingAuraOfPurity, handleAuraOfPurityConfirm, handleAuraOfPuritySkip, pendingCircleOfPower, handleCircleOfPowerConfirm, handleCircleOfPowerSkip, pendingCompulsion, handleCompulsionConfirm, handleCompulsionSkip, pendingAuraOfVitality, handleAuraOfVitalityConfirm, handleAuraOfVitalitySkip, pendingForesight, handleForesightConfirm, handleForesightSkip, pendingLongstrider, handleLongstriderConfirm, handleLongstriderSkip, pendingTrueSeeing, handleTrueSeeingConfirm, handleTrueSeeingSkip, pendingWindWalk, handleWindWalkConfirm, handleWindWalkSkip, pendingSpareTheDying, handleSpareTheDyingConfirm, handleSpareTheDyingSkip,     pendingConfusion, handleConfusionConfirm, handleConfusionSkip, pendingDeathWard, handleDeathWardConfirm, handleDeathWardSkip,     pendingHeroism, handleHeroismConfirm, handleHeroismSkip, pendingHex, handleHexConfirm, handleHexSkip,   pendingHoldMonster: flowHoldMonster, pendingHoldPerson: flowHoldPerson, handleHoldMonsterConfirm, handleHoldMonsterSkip, handleHoldPersonConfirm, handleHoldPersonSkip,     pendingPolymorph: flowPolymorph, handlePolymorphConfirm, handlePolymorphSkip, pendingShapechange: pendingShapechange, handleShapechangeSkip, pendingAnimalShapes: flowAnimalShapes, handleAnimalShapesTargetConfirm, handleAnimalShapesSkip, pendingTruePolymorph: flowTruePolymorph, handleTruePolymorphPathSelect, handleTruePolymorphTargetConfirm, handleTruePolymorphSkip, pendingCharmPerson: flowCharmPerson, handleCharmPersonConfirm, handleCharmPersonSkip, pendingCharmMonster: flowCharmMonster, handleCharmMonsterConfirm, handleCharmMonsterSkip,         pendingBanishment: flowBanishment, handleBanishmentConfirm, handleBanishmentSkip, pendingPrismaticSpray: flowPrismaticSpray, handlePrismaticSprayConfirm, handlePrismaticSpraySkip, pendingRevivify, handleRevivifyConfirm, handleRevivifySkip, pendingSanctuary, handleSanctuaryConfirm, handleSanctuarySkip, pendingSleetStorm, handleSleetStormConfirm, handleSleetStormSkip, pendingWardingBond, handleWardingBondConfirm, handleWardingBondSkip } = useSpellMetamagicFlow({ playerStats: playerStats, campaignName: campaignName, onExecute: castWithRollFlags, setSecondaryTargetModal: setWordsOfCreationTarget, characters: characters, setPopupHtml: setPopupHtml });
    const { buildUpcastLevels } = useSpellUpcastFlow(playerStats, campaignName);

    const handleSpellCast = React.useCallback(async (spell, metaCtx) => {
        setSelectedSpell(null);
        await resolveSpellPositions();

        gateMetamagic(spell, metaCtx);
    }, [gateMetamagic, resolveSpellPositions]);

    const [filterPrepared, setFilterPrepared] = React.useState(false);
    const [spells, setSpells] = React.useState([]);
    const is2024 = playerStats.rules === '2024';
    const showPreparedColumn = computeShowPreparedColumn(is2024, isWizard);

    React.useEffect(() => {
        if(playerStats.spellAbilities) {
            setFilterPrepared(false);
            const excludedSpellNames = getExcludedSpellNames(playerStats, campaignName);
            const allSpells = playerStats.spellAbilities.spells;
            setSpells(allSpells.filter(spell => !excludedSpellNames.has(spell.name)));
          }
      }, [playerStats, campaignName]);
    const handleTogglePreparedFilter = () => {
        const excludedSpellNames = getExcludedSpellNames(playerStats, campaignName);
        const spells = cloneDeep(playerStats.spellAbilities.spells);
        if(!filterPrepared) {
            const filtered = spells.filter(spell => !excludedSpellNames.has(spell.name) && (spell.prepared === 'Always' || spell.prepared === 'Prepared'));
            setSpells(filtered);
        } else {
            const filtered = spells.filter(spell => !excludedSpellNames.has(spell.name));
            setSpells(filtered);
        }
        setFilterPrepared(!filterPrepared)
    }
    const handleSortLevel = () => {
        const spells = cloneDeep(playerStats.spellAbilities.spells);
        // Sort by level (ascending) then by name
        spells.sort((a, b) => {
            if (a.level !== b.level) {
                return a.level - b.level;
            } else {
                return a.name.localeCompare(b.name);
              }
          });
        setSpells(spells);
    }
    const handleSortSpell = () => {
        const spells = cloneDeep(playerStats.spellAbilities.spells);
        spells.sort((a, b) => a.name.localeCompare(b.name));
        setSpells(spells);
    }
return (
        <div className="char-spells">
            {(playerStats.spellAbilities) && <div className="spell-popup-parent">
                    <SpellTargetPopups
                        playerStats={playerStats}
                        campaignName={campaignName}
                        selectedSpell={selectedSpell}
                        setSelectedSpell={setSelectedSpell}
                        buildUpcastLevels={buildUpcastLevels}
                        pendingMetamagic={pendingMetamagic}
                        handleConfirm={handleConfirm}
                        handleSkip={handleSkip}
                        pendingMultiTarget={pendingMultiTarget}
                        handleMultiTargetConfirm={handleMultiTargetConfirm}
                        handleMultiTargetSkip={handleMultiTargetSkip}
                        pendingMagicMissile={pendingMagicMissile}
                        handleMagicMissileConfirm={handleMagicMissileConfirm}
                        handleMagicMissileSkip={handleMagicMissileSkip}
                        wordsOfCreationTarget={wordsOfCreationTarget}
                        handleSpellCast={handleSpellCast}
                    />
                    <CreatureTargetPopups
                        playerStats={playerStats}
                        campaignName={campaignName}
                        flowHoldMonster={flowHoldMonster}
                        handleHoldMonsterConfirm={handleHoldMonsterConfirm}
                        handleHoldMonsterSkip={handleHoldMonsterSkip}
                        flowHoldPerson={flowHoldPerson}
                        handleHoldPersonConfirm={handleHoldPersonConfirm}
                        handleHoldPersonSkip={handleHoldPersonSkip}
                        flowPolymorph={flowPolymorph}
                        handlePolymorphConfirm={handlePolymorphConfirm}
                        handlePolymorphSkip={handlePolymorphSkip}
                        pendingShapechange={pendingShapechange}
                        handleShapechangeSkip={handleShapechangeSkip}
                        flowAnimalShapes={flowAnimalShapes}
                        handleAnimalShapesTargetConfirm={handleAnimalShapesTargetConfirm}
                        handleAnimalShapesSkip={handleAnimalShapesSkip}
                        flowTruePolymorph={flowTruePolymorph}
                        handleTruePolymorphPathSelect={handleTruePolymorphPathSelect}
                        handleTruePolymorphSkip={handleTruePolymorphSkip}
                        handleTruePolymorphTargetConfirm={handleTruePolymorphTargetConfirm}
                        flowCharmPerson={flowCharmPerson}
                        handleCharmPersonConfirm={handleCharmPersonConfirm}
                        handleCharmPersonSkip={handleCharmPersonSkip}
                        flowCharmMonster={flowCharmMonster}
                        handleCharmMonsterConfirm={handleCharmMonsterConfirm}
                        handleCharmMonsterSkip={handleCharmMonsterSkip}
                        flowBanishment={flowBanishment}
                        handleBanishmentConfirm={handleBanishmentConfirm}
                        handleBanishmentSkip={handleBanishmentSkip}
                        flowPrismaticSpray={flowPrismaticSpray}
                        handlePrismaticSprayConfirm={handlePrismaticSprayConfirm}
                        handlePrismaticSpraySkip={handlePrismaticSpraySkip}
                        pendingHeroesFeast={pendingHeroesFeast}
                        handleHeroesFeastConfirm={handleHeroesFeastConfirm}
                        handleHeroesFeastSkip={handleHeroesFeastSkip}
                        pendingBane={pendingBane}
                        handleBaneConfirm={handleBaneConfirm}
                        handleBaneSkip={handleBaneSkip}
                        pendingBless={pendingBless}
                        handleBlessConfirm={handleBlessConfirm}
                        handleBlessSkip={handleBlessSkip}
                        pendingFaerieFire={pendingFaerieFire}
                        handleFaerieFireConfirm={handleFaerieFireConfirm}
                        handleFaerieFireSkip={handleFaerieFireSkip}
                        pendingHolyAura={pendingHolyAura}
                        handleHolyAuraConfirm={handleHolyAuraConfirm}
                        handleHolyAuraSkip={handleHolyAuraSkip}
                        pendingBeaconOfHope={pendingBeaconOfHope}
                        handleBeaconOfHopeConfirm={handleBeaconOfHopeConfirm}
                        handleBeaconOfHopeSkip={handleBeaconOfHopeSkip}
                        pendingSlow={pendingSlow}
                        handleSlowConfirm={handleSlowConfirm}
                        handleSlowSkip={handleSlowSkip}
                        pendingPassWithoutTrace={pendingPassWithoutTrace}
                        handlePassWithoutTraceConfirm={handlePassWithoutTraceConfirm}
                        handlePassWithoutTraceSkip={handlePassWithoutTraceSkip}
                        pendingWindWalk={pendingWindWalk}
                        handleWindWalkConfirm={handleWindWalkConfirm}
                        handleWindWalkSkip={handleWindWalkSkip}
                        pendingGlobe={pendingGlobe}
                        handleGlobeConfirm={handleGlobeConfirm}
                        handleGlobeSkip={handleGlobeSkip}
                        pendingAntimagicField={pendingAntimagicField}
                        handleAntimagicFieldConfirm={handleAntimagicFieldConfirm}
                        handleAntimagicFieldSkip={handleAntimagicFieldSkip}
                        pendingForcecage={pendingForcecage}
                        handleForcecageConfirm={handleForcecageConfirm}
                        handleForcecageSkip={handleForcecageSkip}
                        pendingStinkingCloud={pendingStinkingCloud}
                        handleStinkingCloudConfirm={handleStinkingCloudConfirm}
                        handleStinkingCloudSkip={handleStinkingCloudSkip}
                        pendingConfusion={pendingConfusion}
                        handleConfusionConfirm={handleConfusionConfirm}
                        handleConfusionSkip={handleConfusionSkip}
                        pendingWeb={pendingWeb}
                        handleWebConfirm={handleWebConfirm}
                        handleWebSkip={handleWebSkip}
                        pendingGrease={pendingGrease}
                        handleGreaseConfirm={handleGreaseConfirm}
                        handleGreaseSkip={handleGreaseSkip}
                        pendingAnimalFriendship={pendingAnimalFriendship}
                        handleAnimalFriendshipConfirm={handleAnimalFriendshipConfirm}
                        handleAnimalFriendshipSkip={handleAnimalFriendshipSkip}
                        pendingAuraOfLife={pendingAuraOfLife}
                        handleAuraOfLifeConfirm={handleAuraOfLifeConfirm}
                        handleAuraOfLifeSkip={handleAuraOfLifeSkip}
                        pendingAuraOfPurity={pendingAuraOfPurity}
                        handleAuraOfPurityConfirm={handleAuraOfPurityConfirm}
                        handleAuraOfPuritySkip={handleAuraOfPuritySkip}
                        pendingCircleOfPower={pendingCircleOfPower}
                        handleCircleOfPowerConfirm={handleCircleOfPowerConfirm}
                        handleCircleOfPowerSkip={handleCircleOfPowerSkip}
                        pendingCompulsion={pendingCompulsion}
                        handleCompulsionConfirm={handleCompulsionConfirm}
                        handleCompulsionSkip={handleCompulsionSkip}
                        pendingSleetStorm={pendingSleetStorm}
                        handleSleetStormConfirm={handleSleetStormConfirm}
                        handleSleetStormSkip={handleSleetStormSkip}
                    />
                    <TargetSpellPopups
                        playerStats={playerStats}
                        campaignName={campaignName}
                        pendingAuraOfVitality={pendingAuraOfVitality}
                        handleAuraOfVitalityConfirm={handleAuraOfVitalityConfirm}
                        handleAuraOfVitalitySkip={handleAuraOfVitalitySkip}
                        pendingForesight={pendingForesight}
                        handleForesightConfirm={handleForesightConfirm}
                        handleForesightSkip={handleForesightSkip}
                        pendingProtectionFromEvilAndGood={pendingProtectionFromEvilAndGood}
                        handleProtectionFromEvilAndGoodConfirm={handleProtectionFromEvilAndGoodConfirm}
                        handleProtectionFromEvilAndGoodSkip={handleProtectionFromEvilAndGoodSkip}
                        pendingProtectionFromPoison={pendingProtectionFromPoison}
                        handleProtectionFromPoisonConfirm={handleProtectionFromPoisonConfirm}
                        handleProtectionFromPoisonSkip={handleProtectionFromPoisonSkip}
                        pendingStoneSkin={pendingStoneSkin}
                        handleStoneSkinConfirm={handleStoneSkinConfirm}
                        handleStoneSkinSkip={handleStoneSkinSkip}
                        pendingLongstrider={pendingLongstrider}
                        handleLongstriderConfirm={handleLongstriderConfirm}
                        handleLongstriderSkip={handleLongstriderSkip}
                        pendingTrueSeeing={pendingTrueSeeing}
                        handleTrueSeeingConfirm={handleTrueSeeingConfirm}
                        handleTrueSeeingSkip={handleTrueSeeingSkip}
                        pendingSpareTheDying={pendingSpareTheDying}
                        handleSpareTheDyingConfirm={handleSpareTheDyingConfirm}
                        handleSpareTheDyingSkip={handleSpareTheDyingSkip}
                        pendingDeathWard={pendingDeathWard}
                        handleDeathWardConfirm={handleDeathWardConfirm}
                        handleDeathWardSkip={handleDeathWardSkip}
                        pendingHeroism={pendingHeroism}
                        handleHeroismConfirm={handleHeroismConfirm}
                        handleHeroismSkip={handleHeroismSkip}
                        pendingHex={pendingHex}
                        handleHexConfirm={handleHexConfirm}
                        handleHexSkip={handleHexSkip}
                        pendingWardingBond={pendingWardingBond}
                        handleWardingBondConfirm={handleWardingBondConfirm}
                        handleWardingBondSkip={handleWardingBondSkip}
                        pendingHaste={pendingHaste}
                        handleHasteConfirm={handleHasteConfirm}
                        handleHasteSkip={handleHasteSkip}
                        pendingEnhanceAbility={pendingEnhanceAbility}
                        enhanceAbilityStage={enhanceAbilityStage}
                        handleEnhanceAbilityAbilitySelect={handleEnhanceAbilityAbilitySelect}
                        handleEnhanceAbilityConfirm={handleEnhanceAbilityConfirm}
                        handleEnhanceAbilitySkip={handleEnhanceAbilitySkip}
                        pendingBarkskin={pendingBarkskin}
                        handleBarkskinConfirm={handleBarkskinConfirm}
                        handleBarkskinSkip={handleBarkskinSkip}
                        pendingInvisibility={pendingInvisibility}
                        handleInvisibilityConfirm={handleInvisibilityConfirm}
                        handleInvisibilitySkip={handleInvisibilitySkip}
                        pendingGreaterInvisibility={pendingGreaterInvisibility}
                        handleGreaterInvisibilityConfirm={handleGreaterInvisibilityConfirm}
                        handleGreaterInvisibilitySkip={handleGreaterInvisibilitySkip}
                        pendingSanctuary={pendingSanctuary}
                        handleSanctuaryConfirm={handleSanctuaryConfirm}
                        handleSanctuarySkip={handleSanctuarySkip}
                        pendingFeignDeath={pendingFeignDeath}
                        handleFeignDeathConfirm={handleFeignDeathConfirm}
                        handleFeignDeathSkip={handleFeignDeathSkip}
                        pendingHeal={pendingHeal}
                        handleHealConfirm={handleHealConfirm}
                        handleHealSkip={handleHealSkip}
                        pendingRegenerate={pendingRegenerate}
                        handleRegenerateConfirm={handleRegenerateConfirm}
                        handleRegenerateSkip={handleRegenerateSkip}
                        pendingHealingWord={pendingHealingWord}
                        handleHealingWordConfirm={handleHealingWordConfirm}
                        handleHealingWordSkip={handleHealingWordSkip}
                        pendingCureWounds={pendingCureWounds}
                        handleCureWoundsConfirm={handleCureWoundsConfirm}
                        handleCureWoundsSkip={handleCureWoundsSkip}
                        pendingRevivify={pendingRevivify}
                        handleRevivifyConfirm={handleRevivifyConfirm}
                        handleRevivifySkip={handleRevivifySkip}
                        pendingGreaterRestoration={pendingGreaterRestoration}
                        handleGreaterRestorationConfirm={handleGreaterRestorationConfirm}
                        handleGreaterRestorationSkip={handleGreaterRestorationSkip}
                        handleGreaterRestorationNoEffects={handleGreaterRestorationNoEffects}
                        pendingGreaterRestorationTarget={pendingGreaterRestorationTarget}
                        setPendingGreaterRestorationTarget={setPendingGreaterRestorationTarget}
                        pendingLesserRestoration={pendingLesserRestoration}
                        handleLesserRestorationConfirm={handleLesserRestorationConfirm}
                        handleLesserRestorationSkip={handleLesserRestorationSkip}
                        pendingLesserRestorationTarget={pendingLesserRestorationTarget}
                        setPendingLesserRestorationTarget={setPendingLesserRestorationTarget}
                        pendingRemoveCurse={pendingRemoveCurse}
                        handleRemoveCurseConfirm={handleRemoveCurseConfirm}
                        handleRemoveCurseSkip={handleRemoveCurseSkip}
                        pendingMageArmor={pendingMageArmor}
                        handleMageArmorConfirm={handleMageArmorConfirm}
                        handleMageArmorSkip={handleMageArmorSkip}
                        pendingProtectionFromEnergy={pendingProtectionFromEnergy}
                        protectionFromEnergyStage={protectionFromEnergyStage}
                        handleProtectionFromEnergyTargetSelect={handleProtectionFromEnergyTargetSelect}
                        handleProtectionFromEnergyTypeSelect={handleProtectionFromEnergyTypeSelect}
                        handleProtectionFromEnergySkip={handleProtectionFromEnergySkip}
                        pendingResistance={pendingResistance}
                        resistanceStage={resistanceStage}
                        handleResistanceTargetSelect={handleResistanceTargetSelect}
                        handleResistanceTypeSelect={handleResistanceTypeSelect}
                        handleResistanceSkip={handleResistanceSkip}
                    />
            {damageSeamModalState.shieldBashModal && (
                // #38 — the shieldBash RESUME pause host (the seam's
                // buildShieldBashPayload rides the wired onClose: clear + the two
                // refresh events + resume the paused chain). Whole-config spread =
                // the owner ruling 2026-12-19 (:1121) fulfillment idiom.
                // fixpass#1075 — ruling #34(i): the characters roster rides the
                // modal prop into applyShieldBashEffect's Prone-leg immunity gate
                // (the #1073 CharActionModals threading shape).
                <ShieldBashChoiceModal {...damageSeamModalState.shieldBashModal} characters={characters} />
            )}
            <br />
            <div className='spell-abilities'>
                {/*
                 * CHAR SPELLS — The remaining spells after Action, Bonus Action, and Reaction spells
                 * have been placed in their respective sections. These are primarily non-damage,
                 * non-healing spells (utility, ritual, etc.) that don't fit elsewhere.
                 *
                 * A spell exists in EXACTLY ONE section on the character sheet. No duplicates.
                 * Action spells with damage/healing → CharActions
                 * Bonus action spells → CharBonusActions
                 * Reaction spells → CharReactions
                 * Everything else → CharSpells (including non-damage/non-healing action spells)
                 *
                 * HANDLERS: Standard spell slot casting via useSpellCastExecutor / useSpellMetamagicFlow.
                 * Spells with special target selection (e.g. Aid, Heroes' Feast) are gated in the hook
                 * and shown via popups.
                 */}
                <div className="sectionHeader"><h4>&nbsp;Spells</h4></div>
                <SpellAttackHeaderRow playerStats={playerStats} cannotAct={cannotAct} exhaustionPenalty={exhaustionPenalty} conditionAttackMode={conditionAttackMode} innateSorceryActive={innateSorceryActive} isSorcerer={isSorcerer} rollAttack={rollAttack} campaignName={campaignName} setPopupHtml={setPopupHtml} />
                 <SpellAbilitySummary spellAbilities={playerStats.spellAbilities} showPreparedColumn={showPreparedColumn} />
                <CharSpellSlots playerStats={playerStats} campaignName={campaignName}></CharSpellSlots>
            </div>
            {spells.length > 0 && <table className='table-spells table-striped'>
                <thead>
                    <tr>
                        <th className='left clickable' onClick={handleSortSpell}>Spell</th>
                        <th className='clickable' onClick={handleSortLevel}>Level</th>
                        {showPreparedColumn && <th className='clickable' onClick={handleTogglePreparedFilter}>Prepared</th>}
                        <th>Time</th>
                        <th>Range</th>
                        <th>Effect</th>
                        <th>Duration</th>
                        <th className='left'>Notes</th>
                    </tr>
                </thead>
                <tbody>
                    {spells.map((spell) => (
                        <SpellRow key={spell.name} spell={spell} is2024={is2024} isWizard={isWizard} showPreparedColumn={showPreparedColumn} setSelectedSpell={setSelectedSpell} handleTogglePreparedSpells={handleTogglePreparedSpells} playerStats={playerStats} />
                    ))}
                </tbody>
            </table>}
        </div>}
    </div>
    )
};

export default CharSpells
