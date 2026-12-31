
import React from 'react'
import './CharSummary.css'

import { isAuraOfLifeActive } from '../../../services/automation/handlers/buffs/auraOfLifeHandler.js'
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js'
import { isDeathWardActive } from '../../../services/automation/handlers/buffs/deathWardHandler.js'
import { loadMapData } from '../../../services/maps/mapsService.js'
import { getAltitudeFt } from '../../../services/maps/tokenAltitude.js'
import CharGold from './CharGold.jsx'
import TurnEconomyStrip from '../../initiative/TurnEconomyStrip.jsx'
import CharHitPoints from './CharHitPoints.jsx'
import CharClassFeatures from './CharClassFeatures.jsx'
import CharRaceFeatures from './CharRaceFeatures.jsx'
import CharFeatFeatures from './CharFeatFeatures.jsx'
import CharFeats from '../char-feats/CharFeats.jsx'
import AvatarImage from '../../common/AvatarImage.jsx'
import AvatarModal from '../../common/AvatarModal.jsx';
import useTrackedResource from '../../../hooks/runtime/useTrackedResource.js'

import { showBackgroundPopup } from '../../../hooks/combat/useActionPopup.js';
import useLoggedDiceRoll from '../../../hooks/combat/useLoggedDiceRoll.js';
import { useDiceRollPopup } from '../../../hooks/combat/DiceRollContext.js';
import LongRestButton from '../LongRestButton.jsx'
import ShortRestButton from '../ShortRestButton.jsx'
import ShortRestModal from '../ShortRestModal.jsx'
import { setRuntimeValue, useRuntimeValue, getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { useSyncedState } from '../../../hooks/runtime/useSyncedState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { addEntry } from '../../../services/ui/logService.js';
import CharConditions from './CharConditions.jsx'
import AllySelectionModal from '../../common/AllySelectionModal.jsx'
import MountSelectionModal from '../../common/MountSelectionModal.jsx'
import { getMountCandidates, mountRider, dismountRider } from '../../../services/rules/features/mountService.js'
import TrackedResourceInput from './TrackedResourceInput.jsx';
import CreatureBadge from '../../common/CreatureBadge.jsx'
import YourTurnCue from '../../common/YourTurnCue.jsx'
import SheetMiniStatBar from '../SheetMiniStatBar.jsx'
import ConditionEffectBadges from '../../initiative/ConditionEffectBadges.jsx'
import { isBuffActive } from '../../../services/automation/common/buffToggle.js';
import { isUnbreakableMajestyActive, getUnbreakableMajestySaveDc } from '../../../services/combat/auras/unbreakableMajesty.js';
import { endDraconicFlightBuff } from '../../../services/rules/features/draconicFlightService.js';
import { endDragonWingsBuff } from '../../../services/rules/features/dragonWingsService.js';
import { readWindWalkForm, pressWindWalkRevert } from '../../../services/automation/handlers/spells/windWalkService.js';
import { computeCharSummaryContext } from './charSummaryCalc.js';
import { resolveTeTarget, warnUnresolvedTeRow } from '../../../services/combat/conditions/targetEffectsBucket.js';
import utils from '../../../services/ui/utils.js';
import { canEditCharacter, canDeleteCharacter } from '../../../services/ui/characterPermissions.js';

const signFormatter = new Intl.NumberFormat('en-US', { signDisplay: 'always' });

const AC_BONUS_KEYS = ['hasteAcBonus', 'shieldAcBonus', 'baitAndSwitchBonus', 'shieldOfFaithBonus', 'defensiveDuelistBonus'];

function computeArmorClassValue(ctx, conditionEffects, playerStats) {
    const { circleFormsACOverride, barkskinActive, mageArmorActive, mageArmorAc, dexBonus } = ctx;
    if (circleFormsACOverride !== undefined && circleFormsACOverride !== null) return circleFormsACOverride;
    const bonuses = AC_BONUS_KEYS.reduce((sum, key) => sum + ctx[key], 0);
    const wardingBondAcBonus = conditionEffects?.wardingBondAcBonus || 0;
    const acPenalty = conditionEffects?.acPenalty || 0;
    const baseAc = mageArmorActive
        ? mageArmorAc + dexBonus + bonuses + wardingBondAcBonus - acPenalty
        : playerStats.armorClass + bonuses + wardingBondAcBonus - acPenalty;
    // Item #11 (adjudication 2026-12-27): barkskin is a FLOOR, not a replace —
    // the floor folds ON TOP of the full base AC (mirrors
    // targetAcComputation.js:86 Math.max): it never lowers a higher AC and the
    // bonus/warding/penalty folds survive.
    return barkskinActive ? Math.max(baseAc, ctx.barkskinAcFloor) : baseAc;
}

const AC_BADGE_SPECS = [
    {
        key: 'haste-mage-armor',
        guard: (ctx) => ctx.hasteAcBonus > 0 || ctx.mageArmorActive || ctx.shieldAcBonus > 0 || ctx.shieldOfFaithBonus > 0 || ctx.defensiveDuelistBonus > 0 || ctx.barkskinActive,
        render: (ctx) => <span className="aura-source" title={ctx.mageArmorActive ? `From Mage Armor (13 + ${ctx.dexBonus} Dex)` : undefined}>{ctx.hasteAcBonus > 0 && ` (+${ctx.hasteAcBonus} from Haste)`}{ctx.mageArmorActive && ` (${ctx.mageArmorAc} + ${ctx.dexBonus} Dex)`}</span>,
    },
    {
        key: 'shield',
        guard: (ctx) => ctx.shieldAcBonus > 0,
        render: () => <span className="aura-source" title="From Shield"> (+5 from Shield)</span>,
    },
    {
        key: 'shield-of-faith',
        guard: (ctx) => ctx.shieldOfFaithBonus > 0,
        render: () => <span className="aura-source" title="From Shield of Faith"> (+2 from Shield of Faith)</span>,
    },
    {
        key: 'defensive-duelist',
        guard: (ctx) => ctx.defensiveDuelistBonus > 0,
        render: (ctx) => <span className="aura-source" title="From Defensive Duelist"> (+{ctx.defensiveDuelistBonus} from Defensive Duelist)</span>,
    },
    {
        key: 'bait-and-switch',
        guard: (ctx) => ctx.baitAndSwitchBonus > 0,
        render: (ctx) => <span className="aura-source" title={`From ${ctx.baitAndSwitchSource || 'Bait and Switch'}`}> (+{ctx.baitAndSwitchBonus} from {ctx.baitAndSwitchSource || 'Bait and Switch'})</span>,
    },
    {
        key: 'barkskin',
        guard: (ctx) => ctx.barkskinActive,
        // #475 #11 follow-on (badge-copy lane): FLOOR copy, not replace — the
        // spell's AC claim is a floor (5e "can't be less than 16" / 2024 "17
        // if its AC is lower than that"), so "(AC 16 from Barkskin)" beside a
        // 19 total read as a contradiction; the span names the floor.
        render: (ctx) => <span className="aura-source" title="From Barkskin"> (floor {ctx.barkskinAcFloor} from Barkskin)</span>,
    },
    {
        key: 'warding-bond',
        // #477 family idiom (AC face): the roll side folds ANY truthy acBonus
        // into the effective AC, so a negative bond renders too — truthy gate +
        // signed value (signFormatter); zero stays hidden. A >0 gate hid a value
        // the total already includes (roll/display disagreement).
        guard: (ctx, ce) => !!ce?.wardingBondAcBonus,
        render: (ctx, ce) => <span className="aura-source" title="From Warding Bond"> ({signFormatter.format(ce.wardingBondAcBonus)} from Warding Bond)</span>,
    },
    {
        key: 'slow-penalty',
        guard: (ctx, ce) => (ce?.acPenalty || 0) > 0,
        // MA-0115: te-sourced penalties attribute to their source (Noxious
        // Miasma); the te-less Slow condition path keeps the old label.
        render: (ctx, ce) => <span className="stat--penalized" title={`${ce.acPenaltySource || 'Slow'} penalty`}> ({'−'}{ce.acPenalty} from {ce.acPenaltySource || 'Slow'})</span>,
    },
    {
        key: 'smite-cover',
        guard: (ctx) => ctx.smiteOfProtectionCoverActive,
        render: () => <span className="aura-source cover-badge" title="Half Cover from Smite of Protection — applies to all attackers while in Aura of Protection"> (+2 Cover: Smite of Protection)</span>,
    },
    {
        key: 'bulwark-cover',
        guard: (ctx) => ctx.bulwarkOfForceCoverActive,
        render: () => <span className="aura-source cover-badge" title="Half Cover from Bulwark of Force — applies to all attackers"> (+2 Cover: Bulwark of Force)</span>,
    },
    {
        key: 'sanctuary-cover',
        guard: (ctx) => ctx.naturesSanctuaryCoverActive,
        render: () => <span className="aura-source cover-badge" title="Half Cover from Nature's Sanctuary — applies to all attackers"> (+2 Cover: Nature's Sanctuary)</span>,
    },
];

function ArmorClassBadges({ ctx, conditionEffects }) {
    return AC_BADGE_SPECS.map((spec) => spec.guard(ctx, conditionEffects)
        ? <React.Fragment key={spec.key}>{spec.render(ctx, conditionEffects)}</React.Fragment>
        : null);
}

function ArmorClassSummary({ playerStats, conditionEffects, ctx, showArmorClassFormulaPopup }) {
    return (
        <div className='clickable' onClick={showArmorClassFormulaPopup}><b>Armor Class: </b>{computeArmorClassValue(ctx, conditionEffects, playerStats)}<ArmorClassBadges ctx={ctx} conditionEffects={conditionEffects} /></div>
    );
}

function speedSuffixText(ctx) {
    const { flySpeed, swimSpeed, climbSpeed, auraSpeedBonus,
        iceWalkActive, acrobaticMovementActive, glisteningFlightHover, dragonWingsHover, starryFormHover, windWalkHover } = ctx;
    let text = '';
    if (climbSpeed) text += `, climb ${climbSpeed} ft.`;
    if (swimSpeed !== null) text += `, swim ${swimSpeed} ft.`;
    if (flySpeed !== null) {
        const hoverSuffix = (glisteningFlightHover || dragonWingsHover || starryFormHover || windWalkHover) ? ' (hover)' : '';
        text += `, fly ${flySpeed + auraSpeedBonus} ft. ${hoverSuffix}`;
    }
    if (iceWalkActive) text += ', ice walk';
    if (acrobaticMovementActive) text += ', acrobatic movement';
    return text;
}

function SpeedSummary({ ctx, conditionEffects, exhaustionLevel, tokenAltitudeFt, playerName }) {
    const { auraSpeedBonus, auraSpeedSource, totalSpeedWithBuff } = ctx;
    return (
        <>
            <b>Speed: </b><span className={exhaustionLevel > 0 || conditionEffects?.speedZero ? 'stat--penalized' : ''}>{totalSpeedWithBuff} ft.{speedSuffixText(ctx)}</span> {auraSpeedBonus > 0 && auraSpeedSource && <span className="aura-source" title={`From ${auraSpeedSource}'s Aura of Alacrity`}> (+{auraSpeedBonus})</span>}{conditionEffects?.speedHalved && <span className="stat--penalized" title={conditionEffects.speedHalvedSource ? `Speed halved by ${conditionEffects.speedHalvedSource}` : 'Slow spell penalty'}>{conditionEffects.speedHalvedSource ? ` (Speed halved by ${conditionEffects.speedHalvedSource})` : ' (Speed halved from Slow)'}</span>} {tokenAltitudeFt > 0 && <span className="stat--altitude" title={`${playerName} is airborne at ${tokenAltitudeFt} ft on the active map`}>· ↑{tokenAltitudeFt} ft</span>}<br />
        </>
    );
}

function XpModal({ xpDelta, setXpDelta, displayXp, isInXpMode, handleXpSave, handleXpModeToggle, onClose }) {
    return (
        <div className='xp-modal-overlay'>
            <div className='xp-modal'>
                <h3>Experience Points</h3>
                <div className='xp-modal-section'>
                    <label>
                        <span className='xp-label-text'>Add or subtract XP:</span>
                        <input
                            type='number'
                            value={xpDelta}
                            onChange={(e) => setXpDelta(e.target.value)}
                            placeholder={'+100 or -50'}
                            autoFocus
                        />
                    </label>
                    <div className='xp-preview'>
                        Current: {displayXp.toLocaleString()} XP
                        {xpDelta && !isNaN(parseInt(xpDelta, 10)) ? (
                            <span className='xp-preview-new'>
                                {' → '}{(Math.max(0, displayXp + parseInt(xpDelta, 10))).toLocaleString()} XP
                            </span>
                        ) : null}
                    </div>
                </div>
                <div className='xp-modal-section'>
                    <label className='xp-checkbox-label'>
                        <input
                            type='checkbox'
                            checked={!isInXpMode}
                            onChange={handleXpModeToggle}
                        />
                        Milestone Leveling
                    </label>
                    {!isInXpMode && (
                        <div className='xp-modal-info'>
                            XP tracking is disabled. Uncheck to enable XP display in the subtitle.
                        </div>
                    )}
                </div>
                <div className='xp-modal-actions'>
                    <button className='char-btn ct-btn ct-btn-primary' onClick={handleXpSave}>Apply</button>
                    <button className='char-btn ct-btn' onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

function starryFormBadge(p) {
    const starryBuffs = getRuntimeValue(p.playerStats.name, 'activeBuffs') || [];
    const starryFormBuff = Array.isArray(starryBuffs) ? starryBuffs.find(b => b.name === 'Starry Form' && b.constellation) : null;
    if (!starryFormBuff) return null;
    const constellation = starryFormBuff.constellation;
    return (
        <CreatureBadge icon='fa-star' label={`Starry Form - ${constellation}`} cls='effect-buff' tooltip={`Starry Form (${constellation} constellation): Luminous form active — Resistance to Bludgeoning, Piercing, and Slashing damage${constellation === 'Archer' ? '; Bonus Action: Luminous Arrow attack' : constellation === 'Chalice' ? '; Healing spells restore extra HP to allies within 30 feet' : '; Concentration checks: Treat d20 rolls of 9 or lower as 10'}`} />
    );
}

const SUMMARY_BADGE_SPECS = [
    { key: 'wildShape', render: (p) => p.wildShapeActiveChar && (
        <CreatureBadge icon='fa-paw' label='Wild Shape' cls='effect-buff' tooltip='Wild Shape: Animal form active — spellcasting blocked, resistance types apply' />
    ) },
    { key: 'starryForm', render: starryFormBadge },
    { key: 'auraOfLife', render: (p) => isAuraOfLifeActive(p.playerStats.name, p.campaignName) && (
        <CreatureBadge icon='fa-heart-pulse' label='Aura of Life' cls='effect-buff' tooltip={'Aura of Life: Resistance to Necrotic damage, HP maximum can\'t be reduced, regain 1 HP at start of turn if at 0 HP'} />
    ) },
    { key: 'circleOfPower', render: (p) => isCircleOfPowerActive(p.playerStats.name, p.campaignName) && (
        <CreatureBadge icon='fa-shield-halved' label='Circle of Power' cls='effect-buff' tooltip='Circle of Power: Advantage on saving throws against spells and other magical effects. No damage on a successful save vs half-damage effects.' />
    ) },
    { key: 'majesty', render: (p) => p.isMajestyActiveChar && (
        <CreatureBadge icon='fa-shield-halved' label={`Majesty DC ${p.majestyDcChar}`} cls='effect-buff' tooltip={`Unbreakable Majesty (DC ${p.majestyDcChar})\n\nFirst attack per turn that hits forces attacker to make a CHA save or the attack misses.`} />
    ) },
    { key: 'wrathOfTheSea', render: (p) => p.wrathOfTheSeaActive && (
        <CreatureBadge icon='fa-water' label='Wrath of the Sea' cls='effect-buff' tooltip='Wrath of the Sea: Ocean spray emanation active — Bonus Action to force CON save or take WIS modifier d6 Cold damage' />
    ) },
    { key: 'sanctuary', render: (p) => p.sanctuaryInfoChar && (
        <CreatureBadge icon='fa-leaf' label='Sanctuary' cls='effect-buff' tooltip={`Nature's Sanctuary: Half Cover (AC +2), ${p.sanctuaryInfoChar.resistance} resistance. Protected by ${p.sanctuaryInfoChar.druid}'s Nature's Sanctuary`} />
    ) },
    { key: 'recklessAttack', render: (p) => p.recklessAttackActiveChar && (
        <CreatureBadge icon='fa-shield-halved' label='Reckless Attack' cls='effect-debuff' tooltip='Reckless Attack: Advantage on Strength attack rolls, attack rolls against you have Advantage' />
    ) },
    { key: 'concentration', render: (p) => p.concentrationForBadges && (
        <CreatureBadge icon='fa-spinner' label={`${p.concentrationForBadges.spell} DC ${p.concentrationForBadges.dc}`} cls='effect-neutral' tooltip={`Concentration: ${p.concentrationForBadges.spell} (DC ${p.concentrationForBadges.dc} Constitution)`} />
    ) },
    { key: 'barkskin', render: (p) => p.barkskinActive && (
        // gated.md item 4: chip label mirrors the :99-101 floor family —
        // "(AC 16)" beside a 19 total read as a contradiction; the spell's
        // AC claim is a floor, so the chip names the floor.
        <CreatureBadge icon='fa-tree' label={`Barkskin (floor ${p.barkskinAcFloor})`} cls='effect-buff' tooltip={`Barkskin: AC can't be less than ${p.barkskinAcFloor}. ${p.barkskinBadgeCopy}`} />
    ) },
    { key: 'huntersMark', render: (p) => p.huntersMarkOnCreature && p.markCreature && (
        <CreatureBadge icon='fa-crosshairs' label="Hunter's Mark" cls='effect-neutral' tooltip={`Marked by ${p.markCreature?.name}`} />
    ) },
    { key: 'deathWard', render: (p) => isDeathWardActive(p.playerStats.name, p.campaignName) && (
        <CreatureBadge icon='fa-shield-halved' label='Death Ward' cls='effect-buff' tooltip='Death Ward: Protected from death. First time target would drop to 0 HP, drops to 1 HP instead. Spell ends.' />
    ) },
    { key: 'heroesFeast', render: (p) => p.heroesFeastResistances.length > 0 && (
        <CreatureBadge icon='fa-champagne-glasses' label="Heroes' Feast" cls='effect-buff' tooltip={`Heroes' Feast: Resistance to ${p.heroesFeastResistances.join(', ')}, Immune to ${p.heroesFeastConditionImmunities.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(', ')}, HP maximum increased by 2d10. Lasts 24 hours.`} />
    ) },
    { key: 'innerRadiance', render: (p) => p.innerRadianceActive && (
        <CreatureBadge icon='fa-sun' label='Inner Radiance' cls='effect-buff' tooltip='Inner Radiance: Bright Light 10 ft, Dim Light 10 ft more. At the end of each of your turns, each creature within 10 feet takes Radiant damage equal to your Proficiency Bonus.' />
    ) },
];

function SummaryBadges({ playerStats, campaignName, activeMapName, characters, exhaustionLevel, conditionEffects, onConditionsChange, ctx, isLocalhost, conditionObjects, myTargetEffects, allCreaturesForBadges, concentrationForBadges, wildShapeActiveChar, isMajestyActiveChar, majestyDcChar, recklessAttackActiveChar, sanctuaryInfoChar, huntersMarkOnCreature, markCreature, innerRadianceActive }) {
    const { barkskinActive, wrathOfTheSeaActive, heroesFeastResistances, heroesFeastConditionImmunities } = ctx;
    const badgeCtx = { playerStats, campaignName, barkskinActive, barkskinAcFloor: ctx.barkskinAcFloor, barkskinBadgeCopy: ctx.barkskinBadgeCopy, wrathOfTheSeaActive, heroesFeastResistances, heroesFeastConditionImmunities, concentrationForBadges, wildShapeActiveChar, isMajestyActiveChar, majestyDcChar, recklessAttackActiveChar, sanctuaryInfoChar, huntersMarkOnCreature, markCreature, innerRadianceActive };
    return (
        <>
            <CharConditions playerStats={playerStats} campaignName={campaignName} activeMapName={activeMapName} characters={characters} exhaustionLevel={exhaustionLevel} onConditionsChange={onConditionsChange} conditionEffects={conditionEffects} />
            <ConditionEffectBadges conditions={conditionObjects} targetEffects={myTargetEffects} creatureName={playerStats.name} campaignName={campaignName} allCreatures={allCreaturesForBadges} isLocalhost={isLocalhost} playerStats={playerStats} characters={characters} />
            {SUMMARY_BADGE_SPECS.map((spec) => {
                const node = spec.render(badgeCtx);
                return node ? <React.Fragment key={spec.key}>{node}</React.Fragment> : null;
            })}
        </>
    );
}

function StatListsBlock({ playerStats, seeInvisibilityActive, trueSeeingActive }) {
    return (
        <>
            {playerStats.vulnerabilities != null && playerStats.vulnerabilities.length > 0 && <span><b>Vulnerabilities: </b>{playerStats.vulnerabilities.join(', ')}</span>}
            {playerStats.senses != null && playerStats.senses.length > 0 && <div><b>Senses: </b>{[...playerStats.senses.map((sense) => `${sense.name} ${sense.value}`), ...(seeInvisibilityActive ? [trueSeeingActive ? 'Truesight 120 ft. (True Seeing)' : 'See Invisibility'] : [])].join(', ')}</div>}
            {playerStats.proficiencies?.length > 0 && <div><b>Proficiencies: </b>{[...playerStats.proficiencies.filter(p => !/^(\d+) from: (.+)$/.test(p)), ...(playerStats.toolProficiencies || [])].join(', ')}</div>}
            {playerStats.languages != null && playerStats.languages.length > 0 && <span><b>Languages: </b>{playerStats.languages.join(', ')}</span>}<br />
        </>
    );
}

function WildSurgeBadge({ surgeEffects }) {
    if (!surgeEffects || !Array.isArray(surgeEffects) || surgeEffects.length === 0) return null;
    return (
        <div className="wild-surge-badge">
            <b>Surge Effects: </b>
            <ul className="wild-surge-effects-list">
                {surgeEffects.map((surge, index) => (
                    <li key={surge.timestamp || index} className="wild-surge-badge-name" title={surge.effect}>
                        {surge.roll === 'tamed' ? 'Tamed' : `#${surge.roll}`} — {surge.effect}
                        {surge.duration && <i className="fa-solid fa-hourglass-end" title={surge.duration}></i>}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function CharacterSummaryText({ playerStats, levelSuffix, handleXpModalOpen }) {
    return (
        <div className='summary' data-testid='char-summary-text'>
            {playerStats.race.subrace && playerStats.race.subrace.name ? playerStats.race.subrace.name : playerStats.race.name}
            {playerStats.race.type ? ` (${playerStats.race.type.toLowerCase()})` : ''},&nbsp;
            {playerStats.class.name}{playerStats.class.subclass ? ` (${playerStats.class.subclass.name.toLowerCase()}${playerStats.class.subclass.type ? `-${playerStats.class.subclass.type.toLowerCase()}` : ''})` : ''}, Level {playerStats.level}<span className='clickable' onClick={handleXpModalOpen}>{levelSuffix}</span>, {playerStats.alignment}
        </div>
    );
}

function ContextFeatureBadges({ ctx, playerName, campaignName, setPopupHtml }) {
    const { flyBuffActive, flyBuffName, largeFormActive, huntersMarkActive, tremorsenseActive } = ctx;
    // CLA-096: the spectral wings are retractable "no action required" — the
    // badge carries the retract affordance (removable + onRemove, mirroring
    // the verified .creature-badge-remove consumers).
    // CLA-099: Dragon Wings re-click retract is mirrored by the same removable
    // badge affordance (CLA-096 precedent).
    const isDraconicFlight = flyBuffName === 'Draconic Flight';
    const isDragonWings = flyBuffName === 'Dragon Wings';
    const badgeSpecs = [
        { show: flyBuffActive, icon: 'fa-feather', label: `${flyBuffName} Active`, cls: 'effect-buff', removable: isDraconicFlight || isDragonWings, onRemove: () => (isDragonWings ? endDragonWingsBuff(playerName, campaignName, 'retracted') : endDraconicFlightBuff(playerName, campaignName, 'retracted')) },
        { show: largeFormActive, icon: 'fa-expand', label: 'Large Form', cls: 'effect-buff' },
        { show: huntersMarkActive, icon: 'fa-crosshairs', label: "Hunter's Mark Active", cls: 'effect-neutral' },
        { show: tremorsenseActive, icon: 'fa-ear-listen', label: 'Tremorsense 60 ft.', cls: 'effect-buff' },
    ];
    // LANE WW2 W2 affordance (owner dispatch 2026-11-30): the same badge-press
    // family (CLA-096/099 retract precedent) drives the staged Wind Walk
    // revert. Gaseous ⇒ press begins the 1-minute reversion to normal form;
    // reverted (normal form, spell clock live — prose: "Until the spell ends,
    // a creature can revert to cloud form, which also requires the 1-minute
    // transformation") ⇒ press begins the trip back; mid-transformation and
    // no-form presses refuse through refusalLog rows (the badge change itself
    // rides the SSE te/anchor refresh).
    const windWalkState = readWindWalkForm(playerName, campaignName);
    const windWalkBadge = (() => {
        if (!windWalkState) return null;
        if (windWalkState.phase === 'gaseous') {
            return { label: 'Wind Walk — Revert (1 min)', tooltip: 'Click to begin the 1-minute reversion to normal form (the target is incapacitated/Stunned throughout; a short or long rest ends the whole spell).' };
        }
        if (windWalkState.phase === 'reverted') {
            return { label: 'Wind Walk — Return to Cloud (1 min)', tooltip: 'Wind Walk is still active: click to begin the 1-minute transformation back to cloud form (no new casting — the prose window stays open until the spell ends).' };
        }
        return { label: windWalkState.direction === 'to_cloud' ? 'Wind Walk — Reverting to Cloud…' : 'Wind Walk — Reverting to Normal…', tooltip: 'A 1-minute transformation is underway (incapacitated/Stunned until it completes or a new initiative roll or a rest sweeps it).' };
    })();
    return (
        <>
            {badgeSpecs.map((badge) => badge.show && <CreatureBadge key={badge.icon} icon={badge.icon} label={badge.label} cls={badge.cls} removable={badge.removable} onRemove={badge.onRemove} />)}
            {windWalkBadge && (
                <CreatureBadge
                    icon='fa-wind'
                    label={windWalkBadge.label}
                    cls='effect-buff'
                    tooltip={windWalkBadge.tooltip}
                    onClick={() => {
                        // Wire the returned {type:'popup'} into the sheet popup
                        // host (spell-lane setPopupHtml pattern, mirroring
                        // CharSpecialActions.jsx:808): a mid-revert re-press now
                        // renders the refusal payload ("Nothing spent.") the
                        // producer already builds, alongside its log row.
                        const result = pressWindWalkRevert({ name: playerName }, campaignName)
                        if (result?.type === 'popup') setPopupHtml(result.payload)
                    }}
                />
            )}
        </>
    );
}

function ResistanceImmunityLines({ allResistances, allImmunities, auraResistances, auraResistanceSource }) {
    return (
        <>
            {allResistances.length > 0 && <div>
                <b>Resistances: </b>
                {allResistances.filter(r => typeof r === 'string').map((r, i) => (
                    <span key={r}>
                        {i > 0 ? ', ' : ''}{r.charAt(0).toUpperCase() + r.slice(1)}
                        {auraResistances.includes(r) && auraResistanceSource && <span className="aura-source" title={`From ${auraResistanceSource}'s Aura of Warding`}>*</span>}
                    </span>
                ))}
            </div>}
            {allImmunities.length > 0 && <div>
                <b>Immunities: </b>
                {allImmunities.filter(imm => typeof imm === 'string').map((imm, i) => (
                    <span key={imm}>
                        {i > 0 ? ', ' : ''}{imm.charAt(0).toUpperCase() + imm.slice(1)}

                    </span>
                ))}
            </div>}
        </>
    );
}

function findHunterMarkCaster(creatures, playerName) {
    return creatures.find(c => c.concentration?.spell === "Hunter's Mark" && c.concentration?.target === playerName) || null;
}

function resolveCurrentAllies(storedAllies, playerName) {
    return Array.isArray(storedAllies) && storedAllies.length > 0 ? storedAllies : [playerName];
}

function computeLevelSuffix(isInXpMode, displayXp) {
    return isInXpMode ? ` (${displayXp.toLocaleString()} XP)` : ' (milestone)';
}

function filterMyTargetEffects(allTargetEffects, playerName) {
    const effects = allTargetEffects || [];
    return effects.filter(te => {
        const teTarget = resolveTeTarget(te);
        if (teTarget === undefined) warnUnresolvedTeRow(te);
        return teTarget === playerName;
    });
}

function buildConditionObjects(rawConditions, rawConditionMeta) {
    const storedConditions = rawConditions ?? [];
    const conditionMeta = rawConditionMeta ?? {};
    return storedConditions.map((key, i) => {
        const condKey = String(key).toLowerCase();
        const meta = conditionMeta[condKey] || {};
        return {
            id: `runtime-${key}-${i}`,
            key,
            label: key.charAt(0).toUpperCase() + key.slice(1),
            dc: meta.dc || 0,
            ability: meta.ability || 'con',
        };
    });
}

// CLA-252: Nature's Sanctuary — find the druid protecting this character.
function computeSanctuaryInfo(creatures, playerName, campaignName) {
    for (const other of creatures) {
        if (other.type !== 'player') continue;
        const active = getRuntimeValue(other.name, 'naturesSanctuaryActive', campaignName);
        if (!active) continue;
        const creatureList = getRuntimeValue(other.name, 'naturesSanctuaryCreatures', campaignName) || [];
        if (creatureList.includes(playerName)) {
            const resistance = getRuntimeValue(other.name, 'naturesSanctuaryResistance', campaignName) || 'None';
            return { druid: other.name, resistance };
        }
    }
    return null;
}

function computeAllyTargets(campaignName, characters) {
    const combatSummary = getCombatSummary(campaignName);
    return combatSummary?.creatures?.map(c => ({
        name: c.name,
        type: c.type,
        currentHp: c.currentHp,
        maxHp: c.maxHp,
    })) || characters.map(c => ({ name: c.name, type: c.type }));
}

function showFeatDetailPopup(feat, setPopupHtml) {
    if (!feat.desc && !feat.description) return;
    // Handle both array (5e) and string (2024) description formats
    let descriptionHtml;
    if (Array.isArray(feat.desc)) {
        descriptionHtml = feat.desc.map(desc => desc || '').join('<br/>');
    } else if (feat.description) {
        descriptionHtml = feat.description;
    } else {
        descriptionHtml = feat.desc || '';
    }
    let html = `<b>${feat.name}</b><br/><br/>${descriptionHtml}<br/>`;
    if (feat.prerequisites) {
        html += `<br/><b>Prerequisites:</b><br/>`;
        if (feat.prerequisites.level) {
            html += `Level ${feat.prerequisites.level}<br/>`;
        }
        if (feat.prerequisites.ability_scores) {
            feat.prerequisites.ability_scores.forEach(as => {
                html += `${as.name} ${as.minimum} or higher<br/>`;
            });
        }
        if (feat.prerequisites.proficiency) {
            html += `Proficiency with ${feat.prerequisites.proficiency}<br/>`;
        }
    }
    if (feat.benefits && feat.benefits.length > 0) {
        html += `<br/><b>Benefits:</b><ul>`;
        feat.benefits.forEach(benefit => {
            html += `<li>${benefit.description || benefit}</li>`;
        });
        html += `</ul>`;
    }
    setPopupHtml(html);
}

function SummaryProficiencyColumn({ playerStats, ctx, exhaustionLevel, effectiveInitiative, hasInspiration, handleInitiative, handleToggleInspiration, handleAllyModalOpen, currentAllies, setPopupHtml, campaignName, mountName, handleMountModalOpen, handleDismount }) {
    return (
        <div>
            <b>Proficiency: </b>+{playerStats.proficiency}<br />
            <span className={'clickable' + (exhaustionLevel > 0 ? ' stat--penalized' : '')} onClick={handleInitiative}><b>Initiative: </b>{signFormatter.format(effectiveInitiative)}</span><br />
            {/* F20 (visual audit 2026-11-25, Item 7): the bare checkbox square
                read as an unlabeled value slot. Same toggle semantics
                (role=checkbox, one click ⇒ one toggled update), now a styled
                token chip with a star glyph + state word. */}
            <span
                className={'inspiration-token clickable no-print' + (hasInspiration ? ' inspiration-held' : '')}
                role="checkbox"
                aria-checked={hasInspiration}
                tabIndex={0}
                onClick={handleToggleInspiration}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleToggleInspiration(); } }}
                title="Inspiration — click to mark it spent or granted"
            ><b>Inspiration: </b><i className="fa-solid fa-star" aria-hidden="true"></i> {hasInspiration ? 'Ready' : 'Spent'}</span><br />
            {playerStats.background && <div><b>Background: </b><span className="clickable" onClick={() => showBackgroundPopup(playerStats.background, setPopupHtml, playerStats.rules || '5e')}>{playerStats.background}</span></div>}
            <CharFeats playerStats={playerStats} showPopup={(feat) => showFeatDetailPopup(feat, setPopupHtml)} />
            {/* CI 2026-11-03 a11y: real <button> (was a bare clickable span) so the
                trigger is Tab-focusable and Enter/Space-actuated; accessible name comes
                from the "Allies (n)" text, icon stays decorative. */}
            <button type="button" className="ally-badge clickable no-print" onClick={handleAllyModalOpen} title="Manage allies">
                <i className="fa-solid fa-users" aria-hidden="true"></i> Allies ({currentAllies.length})
            </button>
            {mountName ? (
                <>
                    <span className="mount-badge clickable no-print" onClick={handleDismount} title="Dismount">
                        <i className="fa-solid fa-horse"></i> Mounted on {mountName} — Dismount
                    </span>
                    <span className="mount-badge clickable no-print" onClick={handleMountModalOpen} title="Change mount">
                        <i className="fa-solid fa-sync"></i> Change mount
                    </span>
                </>
            ) : (
                <span className="mount-badge clickable no-print" onClick={handleMountModalOpen} title="Mount">
                    <i className="fa-solid fa-horse"></i> Mount
                </span>
            )}
            <ContextFeatureBadges ctx={ctx} playerName={playerStats.name} campaignName={campaignName} setPopupHtml={setPopupHtml} />
        </div>
    );
}

function readBadgeCreatures(campaignName, playerName) {
    const rawCreaturesForBadges = getCombatSummary(campaignName)?.creatures;
    const allCreaturesForBadges = rawCreaturesForBadges || [];
    const concentrationForBadges = allCreaturesForBadges.find(c => c.name === playerName)?.concentration ?? null;
    return { rawCreaturesForBadges, allCreaturesForBadges, concentrationForBadges };
}

// FT-107: Mount/Dismount producer affordance — stamps mountName/mountSize on
// the rider store, mountedBy on the mount store, and isMounted/mountSize on
// the rider's combatSummary entry (mountService owns the writes + logs).
function useMountAffordances(playerStats, campaignName) {
    const [showMountModal, setShowMountModal] = React.useState(false);
    const [mountModalCreatures, setMountModalCreatures] = React.useState([]);
    const mountName = useRuntimeValue(playerStats.name, 'mountName', campaignName);
    const handleMountModalOpen = () => {
        setMountModalCreatures(getMountCandidates(campaignName));
        setShowMountModal(true);
    };
    const handleMountConfirm = (selectedMountName) => {
        setShowMountModal(false);
        return mountRider(playerStats.name, selectedMountName, campaignName, playerStats.size);
    };
    const handleDismount = () => dismountRider(playerStats.name, campaignName);
    const handleMountModalClose = () => setShowMountModal(false);
    return { showMountModal, mountModalCreatures, mountName, handleMountModalOpen, handleMountConfirm, handleMountModalClose, handleDismount };
}

// Sheet-header action group. Edit (the full character wizard) and Upload (the
// authoring import) render on EVERY device: they are the player's daily lanes
// — level-ups, re-choosing prepared spells, buying and selling kit — and the
// wizard's PUT save plus the create lane answer network origins (owner ruling
// 2026-12-07, mirrors the Sidebar Add-Character door). Delete is the one
// authoring action the GM keeps: a character file is destroyed, not edited.
// Download stays for every client: it exports the already-open read view
// (GET is open to all). Extracted as its own component to keep CharSummary
// inside the complexity ratchet.
function CharHeaderButtons({ isLocalhost, playerStats, campaignName, onEditCharacter, onUploadClick, onSaveClick, onDeleteCharacter, onShortRest, onLongRest }) {
    return (
        <div className='char-btn-group no-print'>
            {canEditCharacter() && (
                <button className="char-btn ct-btn" onClick={onEditCharacter} title="Edit Character" aria-label={`Edit "${playerStats.name}"`}><i className="fas fa-pen"></i> Edit</button>
            )}
            {canDeleteCharacter({ isLocalhost }) && (
                <button className="char-btn ct-btn ct-btn-danger" onClick={onDeleteCharacter} title="Delete Character" aria-label={`Delete "${playerStats.name}"`}>Delete</button>
            )}
            {canEditCharacter() && (
                <button className="char-btn ct-btn" onClick={onUploadClick} title="Upload Character — imports character JSON files; you can select more than one"><i className="fas fa-arrow-up"></i> Upload</button>
            )}
            <button className="char-btn ct-btn" onClick={onSaveClick} title="Download Character"><i className="fas fa-arrow-down"></i> Download</button>
            <ShortRestButton onClick={onShortRest} />
            <LongRestButton playerStats={playerStats} campaignName={campaignName} onLongRest={onLongRest} />
        </div>
    );
}

// P7 your-turn identity read (player-experience-polish): is THIS character the
// active combatant right now? The combatSummary change-data key rides the SSE
// echo, so a turn advance re-renders the sheet's cue without a poll. Hoisted
// out of CharSummary to keep it under the complexity ceiling.
function useOwnActiveTurn(campaignName, playerName) {
    const combatSummary = useRuntimeValue('campaign', 'combatSummary', campaignName);
    const activeName = combatSummary?.activeCreatureName || null;
    return !!activeName && activeName === playerName;
}

// XP modal lane (modal visibility + delta input + XP mirror + XP mode)
// hoisted out of CharSummary to keep it under the complexity ceiling — the
// same idiom as useMountAffordances. Owner ruling 2026-12-18: the mode lane
// keeps its OWN copy of the sheet (sheetStats); handleXpModeToggle updates it
// with a FRESH object and NEVER rewrites the playerStats prop in place. The
// runtime-store writes stay the persistence lane (server-first: other screens
// see the mode through the store).
function useXpLane(playerStats, campaignName) {
    const [showXpModal, setShowXpModal] = React.useState(false);
    const [xpDelta, setXpDelta] = React.useState('');
    const [displayXp, setDisplayXp] = React.useState(playerStats?.xp ?? 0);
    const [sheetStats, setSheetStats] = React.useState(playerStats);

    React.useEffect(() => {
        setDisplayXp(playerStats?.xp ?? 0);
    }, [playerStats?.xp]);

    // A fresh playerStats from the parent (character switch / re-derivation)
    // replaces the copy; the prop itself is never written to.
    React.useEffect(() => {
        setSheetStats(playerStats);
    }, [playerStats]);

    const isInXpMode = (sheetStats?.xpMode || 'milestone') === 'experience';

    const handleXpModalOpen = () => {
        setXpDelta('');
        setShowXpModal(true);
    };

    const handleXpSave = () => {
        if (!xpDelta.trim()) {
            setShowXpModal(false);
            return;
        }
        const delta = parseInt(xpDelta, 10);
        if (isNaN(delta)) {
            setShowXpModal(false);
            return;
        }
        const newXp = Math.max(0, displayXp + delta);
        setDisplayXp(newXp);
        setRuntimeValue(playerStats.name, 'xp', newXp, campaignName);
        setShowXpModal(false);
    };

    const handleXpModeToggle = (e) => {
        const newMode = e.target.checked ? 'milestone' : 'experience';
        setSheetStats(prev => ({ ...prev, xpMode: newMode }));
        setRuntimeValue(playerStats.name, 'xpMode', newMode, campaignName);
        setShowXpModal(false);
    };

    return { showXpModal, setShowXpModal, xpDelta, setXpDelta, displayXp, isInXpMode, handleXpModalOpen, handleXpSave, handleXpModeToggle };
}

function CharSummary({ playerStats, onDeleteCharacter, onEditCharacter, onUploadClick, onSaveClick, campaignName, activeMapName, characters, onLongRest, exhaustionLevel, conditionEffects, onConditionsChange, auraComboEffects }) {
    const { setPopupHtml } = useDiceRollPopup();
    const { rollInitiative } = useLoggedDiceRoll(playerStats.name, campaignName, { characters });
    const [showShortRest, setShowShortRest] = React.useState(false);
    const { showXpModal, setShowXpModal, xpDelta, setXpDelta, displayXp, isInXpMode, handleXpModalOpen, handleXpSave, handleXpModeToggle } = useXpLane(playerStats, campaignName);
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const [showAvatarModal, setShowAvatarModal] = React.useState(false);
    // Phase 6 flight (owner ruling 2026-12-31): the sheet lists the character's
    // CURRENT token altitude beside the Speed line whenever their row on the
    // active map is airborne. The read is on mount / active-map change (the map
    // doc is not a runtime bucket, so the sheet does not subscribe to map SSE —
    // a documented read-lag, the 2D board's badge is the live face). Absent map,
    // absent row or absent field all read as the ground band via getAltitudeFt —
    // no chip, no fabrication. A FAILED fetch is loud, never silent.
    const [tokenAltitudeFt, setTokenAltitudeFt] = React.useState(0);
    React.useEffect(() => {
        let cancelled = false;
        if (!campaignName || !activeMapName) {
            setTokenAltitudeFt(0);
            return undefined;
        }
        loadMapData(campaignName, activeMapName)
            .then((doc) => {
                if (cancelled) return;
                const row = (doc?.players || []).find((p) => p.name === playerStats.name);
                setTokenAltitudeFt(row ? getAltitudeFt(row) : 0);
            })
            .catch((err) => {
                if (cancelled) return;
                console.error('[CharSummary] active-map altitude read failed:', err);
                setTokenAltitudeFt(0);
            });
        return () => { cancelled = true; };
    }, [campaignName, activeMapName, playerStats.name]);
    // Zoom state is per-sheet: a character switch must never carry an armed (or
    // open) avatar zoom onto the next character's sheet — the component keeps
    // its local state across sidebar switches.
    React.useEffect(() => {
        setShowAvatarModal(false);
    }, [playerStats.name]);
    const [showAllyModal, setShowAllyModal] = React.useState(false);
    const [allyModalCreatures, setAllyModalCreatures] = React.useState([]);
    const storedAllies = useRuntimeValue(playerStats.name, 'selectedAllies', campaignName);
    const { showMountModal, mountModalCreatures, mountName, handleMountModalOpen, handleMountConfirm, handleMountModalClose, handleDismount } = useMountAffordances(playerStats, campaignName);
    const [surgeEffects, setSurgeEffects] = useSyncedState(playerStats.name, 'wildMagicSurgeEffects', null, campaignName);
    const currentAllies = resolveCurrentAllies(storedAllies, playerStats.name);
    React.useEffect(() => {
        const handleInitiative = (e) => {
            // Per-creature seam law (owner ruling 2026-11-10): a roll ends THIS
            // character's wild-magic surges only when THIS character is the one
            // that rolled. Detail-less dispatches (EB Join / Add-to-Initiative
            // join seams) clear nothing; another creature's roll must leave this
            // sheet's surges untouched.
            const rollerName = e?.detail?.characterName ? utils.getName(e.detail.characterName) : null
            if (!rollerName || rollerName !== utils.getName(playerStats.name)) return
            setSurgeEffects(null);
        };
        window.addEventListener('initiative-rolled', handleInitiative);
        return () => window.removeEventListener('initiative-rolled', handleInitiative);
    }, [playerStats.name, campaignName, setSurgeEffects]);

    // CLA-226: Special Actions "Memorize Spell:" row opens the Short Rest swap UI.
    React.useEffect(() => {
        const handleOpenShortRest = () => setShowShortRest(true);
        window.addEventListener('open-short-rest', handleOpenShortRest);
        return () => window.removeEventListener('open-short-rest', handleOpenShortRest);
    }, []);

    // Reactive cover refresh — triggers re-render when any cover-relevant runtime value changes
    // Subscribe to all character stores that might have cover-relevant values
    const coverRefresh = useSyncedState(playerStats.name, 'smiteOfProtectionActive', null, campaignName);
    const bulwarkOfForceActive = useSyncedState(playerStats.name, 'bulwarkOfForceActive', null, campaignName);
    const naturesSanctuaryActive = useSyncedState(playerStats.name, 'naturesSanctuaryActive', null, campaignName);
    const bulwarkOfForceTargets = useSyncedState(playerStats.name, 'bulwarkOfForceTargets', null, campaignName);
    const naturesSanctuaryCreatures = useSyncedState(playerStats.name, 'naturesSanctuaryCreatures', null, campaignName);
    const mantleOfMajestyActive = useSyncedState(playerStats.name, 'mantleOfMajestyActive', null, campaignName);
    const [innerRadianceActive] = useSyncedState(playerStats.name, 'innerRadianceActive', null, campaignName);
    const unbreakableMajestyActive = useSyncedState(playerStats.name, 'unbreakableMajestyActive', null, campaignName);
    // Also subscribe to campaign-level cover refresh to catch changes from other characters
    const coverRefreshCampaign = useSyncedState('campaign', 'coverRefresh', 0, campaignName);
    void [coverRefresh, bulwarkOfForceActive, naturesSanctuaryActive, bulwarkOfForceTargets, naturesSanctuaryCreatures, mantleOfMajestyActive, unbreakableMajestyActive, coverRefreshCampaign];

    const { current: hasInspiration, update: setHasInspiration } = useTrackedResource({
        storageKey: 'hasInspiration',
        playerName: playerStats.name,
        maxGetter: () => false,
        deps: [playerStats],
        campaignName
    });
    const handleToggleInspiration = () => {
        const newValue = !hasInspiration;
        setHasInspiration(newValue);
    };

    const ctx = computeCharSummaryContext({ playerStats, campaignName, characters, conditionEffects, auraComboEffects, exhaustionLevel });
    const {
        allImmunities, allResistances, auraResistances, auraResistanceSource,
        seeInvisibilityActive, trueSeeingActive, effectiveInitiative,
    } = ctx;
    const allTargetEffects = useRuntimeValue('campaign', 'targetEffects');
    const myTargetEffects = React.useMemo(() => filterMyTargetEffects(allTargetEffects, playerStats.name), [allTargetEffects, playerStats.name]);
    const rawConditions = useRuntimeValue(playerStats.name, 'activeConditions');
    // P5 mini-stat bar's live HP read — the same runtime key the sheet's HP
    // lane writes, so a change from another tab lands here through the SSE echo.
    const currentHpNow = useRuntimeValue(playerStats.name, 'currentHitPoints', campaignName);
    const rawConditionMeta = useRuntimeValue(playerStats.name, 'activeConditionMeta');
    const conditionObjects = React.useMemo(() => buildConditionObjects(rawConditions, rawConditionMeta), [rawConditions, rawConditionMeta]);

    const { rawCreaturesForBadges, allCreaturesForBadges, concentrationForBadges } = readBadgeCreatures(campaignName, playerStats.name);
    const wildShapeActiveChar = isBuffActive(playerStats.name, 'Wild Shape', campaignName);
    const isMajestyActiveChar = isUnbreakableMajestyActive(playerStats.name, campaignName);
    const majestyDcChar = isMajestyActiveChar ? getUnbreakableMajestySaveDc(playerStats.name, campaignName) : 0;
    const recklessAttackActiveChar = myTargetEffects.some(te => te.effect === 'reckless_attack');

    const sanctuaryInfoChar = React.useMemo(() => computeSanctuaryInfo(rawCreaturesForBadges || [], playerStats.name, campaignName), [rawCreaturesForBadges, campaignName, playerStats.name]);

    const markCreature = findHunterMarkCaster(allCreaturesForBadges, playerStats.name);
    const huntersMarkOnCreature = !!markCreature;

    const showArmorClassFormulaPopup = () => {
        const html = `Armor Class (${playerStats.armorClass}) = ${playerStats.armorClassFormula}`
        setPopupHtml(html);
    }

    const handleDeleteCharacter = () => {
        // House NAMED-confirm canon (Notes/NPCs/Factions/Sessions/...): the
        // target is named in the prompt (2026-10-28-P).
        if (window.confirm(`Delete character "${playerStats.name}"? This action is irreversible.`)) {
            onDeleteCharacter(playerStats.name);
        }
    };

    const handleShortRestComplete = () => {
        setShowShortRest(false);
        onLongRest && onLongRest();
    };

    const handleInitiative = () => {
        rollInitiative(effectiveInitiative, playerStats.initiativeAdvantage ? { forcedMode: 'advantage' } : undefined);
    };

    const handleAllyModalOpen = () => {
        setAllyModalCreatures(computeAllyTargets(campaignName, characters));
        setShowAllyModal(true);
    };

    const handleAllyModalConfirm = async (selectedAllies) => {
        setShowAllyModal(false);
        setRuntimeValue(playerStats.name, 'selectedAllies', selectedAllies, campaignName);
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Ally Selection',
            description: `${playerStats.name} selected allies: ${selectedAllies.join(', ')}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[CharSummary] Error logging ally selection:', e); });
    };

    const handleAllyModalCancel = () => {
        setShowAllyModal(false);
    };

    const levelSuffix = computeLevelSuffix(isInXpMode, displayXp);

    // P7 your-turn identity (player-experience-polish): when THIS character
    // is the active combatant, a player device carries the same cue the
    // tracker pill speaks (the GM device keeps the spotlight as its face).
    const isOwnActiveTurn = useOwnActiveTurn(campaignName, playerStats.name);

    return (
        <div>
             {/* P5 phone mini-stat bar (player-experience-polish): pinned vital
                 stats while the sheet scrolls — first child of the summary root
                 so the speed figure shares one source with the SpeedSummary
                 line (ctx.totalSpeedWithBuff). CSS owns the phone-only face. */}
             <SheetMiniStatBar
                 playerStats={playerStats}
                 currentHp={currentHpNow}
                 conditions={rawConditions}
                 speed={ctx.totalSpeedWithBuff}
             />
             <div className='char-header'>
                 <AvatarImage name={playerStats.name} imagePath={playerStats.imagePath} campaignName={campaignName} size={60} onClick={playerStats.imagePath ? () => setShowAvatarModal(true) : undefined} />
                <div className='char-header-text'>
                    <div className='name-row'>
                        <span className='name'>{playerStats.name}</span>&nbsp;&nbsp;
                        <YourTurnCue isActive={isOwnActiveTurn} isLocalhost={isLocalhost} ownTurn />
                        <CharHeaderButtons
                            isLocalhost={isLocalhost}
                            playerStats={playerStats}
                            campaignName={campaignName}
                            onEditCharacter={onEditCharacter}
                            onUploadClick={onUploadClick}
                            onSaveClick={onSaveClick}
                            onDeleteCharacter={handleDeleteCharacter}
                            onShortRest={() => setShowShortRest(true)}
                            onLongRest={onLongRest}
                        />
                    </div>
                    <CharacterSummaryText playerStats={playerStats} levelSuffix={levelSuffix} handleXpModalOpen={handleXpModalOpen} />
                </div>
            </div>
            <div className='summaryGrid'>
                <div>
                     <ArmorClassSummary playerStats={playerStats} conditionEffects={conditionEffects} ctx={ctx} showArmorClassFormulaPopup={showArmorClassFormulaPopup} />
                    <CharHitPoints playerStats={playerStats} campaignName={campaignName} isLocalhost={isLocalhost}></CharHitPoints>
                      <SpeedSummary ctx={ctx} conditionEffects={conditionEffects} exhaustionLevel={exhaustionLevel} tokenAltitudeFt={tokenAltitudeFt} playerName={playerStats.name} />
                    <CharGold playerStats={playerStats} campaignName={campaignName}></CharGold>
                </div>
                <SummaryProficiencyColumn
                    playerStats={playerStats}
                    ctx={ctx}
                    campaignName={campaignName}
                    exhaustionLevel={exhaustionLevel}
                    effectiveInitiative={effectiveInitiative}
                    hasInspiration={hasInspiration}
                    handleInitiative={handleInitiative}
                    handleToggleInspiration={handleToggleInspiration}
                    handleAllyModalOpen={handleAllyModalOpen}
                    currentAllies={currentAllies}
                    setPopupHtml={setPopupHtml}
                    mountName={mountName}
                    handleMountModalOpen={handleMountModalOpen}
                    handleDismount={handleDismount}
                />
                <div>
                    <TrackedResourceInput label="Short Rest Hit Dice" resourceKey="shortRestHitDice" playerName={playerStats.name} getMax={() => playerStats.level} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                    <CharClassFeatures playerStats={playerStats} campaignName={campaignName} />
                      <CharFeatFeatures playerStats={playerStats} campaignName={campaignName} />
                      <CharRaceFeatures playerStats={playerStats} campaignName={campaignName} />
                </div>
      </div>
          <ResistanceImmunityLines allResistances={allResistances} allImmunities={allImmunities} auraResistances={auraResistances} auraResistanceSource={auraResistanceSource} />
          <StatListsBlock playerStats={playerStats} seeInvisibilityActive={seeInvisibilityActive} trueSeeingActive={trueSeeingActive} />
            {showShortRest && (
                <ShortRestModal
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => setShowShortRest(false)}
                    onComplete={handleShortRestComplete}
                />
            )}
            {showXpModal && (
              <XpModal
                xpDelta={xpDelta}
                setXpDelta={setXpDelta}
                displayXp={displayXp}
                isInXpMode={isInXpMode}
                handleXpSave={handleXpSave}
                handleXpModeToggle={handleXpModeToggle}
                onClose={() => setShowXpModal(false)}
              />
            )}
            <div className='no-print'>
            {showAvatarModal && playerStats.imagePath && (
                <AvatarModal
                    name={playerStats.name}
                    imagePath={playerStats.imagePath}
                    campaignName={campaignName}
                    onClose={() => setShowAvatarModal(false)}
                />
            )}
                <div className='char-summary-badges'>
                    {/* L5-001: enforcement economy readout (renders nothing while enforcement off). */}
                    <TurnEconomyStrip creatureName={playerStats.name} speedFeet={playerStats.speed} />
                    <SummaryBadges
                        playerStats={playerStats}
                        campaignName={campaignName}
                        activeMapName={activeMapName}
                        characters={characters}
                        exhaustionLevel={exhaustionLevel}
                        conditionEffects={conditionEffects}
                        onConditionsChange={onConditionsChange}
                        ctx={ctx}
                        isLocalhost={isLocalhost}
                        conditionObjects={conditionObjects}
                        myTargetEffects={myTargetEffects}
                        allCreaturesForBadges={allCreaturesForBadges}
                        concentrationForBadges={concentrationForBadges}
                        wildShapeActiveChar={wildShapeActiveChar}
                        isMajestyActiveChar={isMajestyActiveChar}
                        majestyDcChar={majestyDcChar}
                        recklessAttackActiveChar={recklessAttackActiveChar}
                        sanctuaryInfoChar={sanctuaryInfoChar}
                        huntersMarkOnCreature={huntersMarkOnCreature}
                        markCreature={markCreature}
                        innerRadianceActive={innerRadianceActive}
                    />
                </div>
              </div>
               <WildSurgeBadge surgeEffects={surgeEffects} />
              {showAllyModal && (
                  <AllySelectionModal
                      creatures={allyModalCreatures}
                      currentAllies={currentAllies}
                      onConfirm={handleAllyModalConfirm}
                      onCancel={handleAllyModalCancel}
                  />
              )}
              {showMountModal && (
                  <MountSelectionModal
                      creatures={mountModalCreatures}
                      riderName={playerStats.name}
                      onConfirm={handleMountConfirm}
                      onCancel={handleMountModalClose}
                  />
              )}
  </div>
)
}

export default CharSummary
