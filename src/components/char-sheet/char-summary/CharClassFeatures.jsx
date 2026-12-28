
import React from 'react'
import TrackedResourceInput from './TrackedResourceInput.jsx';
import { getClassFeatures } from '../../../services/character/classFeatures.js';
import { useRuntimeValue, getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { hasGloriousDefenseActive } from '../../../services/automation/handlers/class-cleric-paladin/gloriousDefenseHandler.js';
import WeaponKindMasteryModal from '../modals/WeaponKindMasteryModal.jsx';
import { loadFightingStyles } from '../../../services/ui/dataLoader.js';
import { isUnbreakableMajestyActive, getUnbreakableMajestySaveDc, clearUnbreakableMajesty } from '../../../services/combat/auras/unbreakableMajesty.js';
import { getAuraRangeFromStats } from '../../../services/combat/auras/auraOfProtection.js';
import { computeSecondWindMax } from '../../../services/rules/trackedResources.js';
import { isRageActive } from '../../../services/shared/isRageActive.js';
import Popup from '../../common/popup.jsx';
function barbarianRageScaling2024(classLevel, playerStats) {
    return {
        extraAttacks: authoredCount(classLevel?.extra_attacks, 'Extra Attacks', playerStats),
        rageCount: authoredCount(classLevel?.rages, 'Rage count', playerStats),
        rageDamage: authoredCount(classLevel?.rage_damage, 'Rage damage', playerStats),
        // 'N/A' is the honest display label (the 5e branch renders the same —
        // the 5e Barbarian has no weapon mastery); a label, not a numeric grant.
        weaponMastery: classLevel?.weapon_mastery ?? 'N/A',
    };
}

function barbarianRageScalingLegacy(classLevel, playerStats) {
    return {
        // Book-true level threshold (2014 Extra Attack at level 5) — no row read.
        extraAttacks: playerStats.level > 4 ? 1 : 0,
        rageCount: authoredCount(classLevel?.class_specific?.rage_count, 'Rage count', playerStats),
        rageDamage: authoredCount(classLevel?.class_specific?.rage_damage_bonus, 'Rage damage bonus', playerStats),
        weaponMastery: 'N/A',
    };
}

function barbarianRageScaling(classLevel, is2024, playerStats) {
    return is2024 ? barbarianRageScaling2024(classLevel, playerStats) : barbarianRageScalingLegacy(classLevel, playerStats);
}

function barbarianWarriorMaxDice(level) {
    return level >= 17 ? 7 : level >= 12 ? 6 : level >= 6 ? 5 : 4;
}

function abilityBonus(playerStats, abilityName) {
    return playerStats.abilities?.find(a => a.name === abilityName)?.bonus || 0;
}

/* ─── Barbarian ─── */
// #18 family (adjudication 2026-12-27): the index read class_levels[level-1]
// MISSED the level-matching row on sparse shapes (single-row ladders, rows not
// at their positional index) — every field then fell through its `|| 0` tail
// and the sheet SILENTLY displayed 0 Rage / 0 Extra Attacks for a healthy
// character. The fleet .find idiom (this file's own Favored Enemy line /
// trackedResources.js) reads the row BY LEVEL. File-wide class-row resolver
// (Barbarian / Fighter / Monk / Rogue sections).
function getClassLevel(playerStats) {
    return (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
}

// #18 family loud gate (the resolveSneakAttackDice /
// resolveMaxChannelDivinityCharges twin): the disks author every class-scaling
// field on every row (explicit 0s, never omissions — 20/20 census, both
// rulesets), so an absent face is a CORRUPT row, not a grant: loud
// console.error + honest 0. The displayed value is unchanged; the silence is
// removed.
function authoredCount(value, label, playerStats) {
    if (value == null) {
        console.error(`[CharClassFeatures] Refusing ${label} — class row authors no value:`, playerStats.name, playerStats.level);
        return 0;
    }
    return value;
}

function barbarianBuffFlags(activeBuffs) {
    const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
    return {
        rageActive: isRageActive(buffs),
        recklessAttackActive: buffs.some(b => b.effect === 'advantage_attacks_advantage_against'),
        wildHeartOption: buffs.find(b => b.name === 'Rage of the Wilds')?.optionName || null,
    };
}

const BarbarianFeatures = function BarbarianFeatures({ playerStats, campaignName, onWeaponMasteryClick }) {
    const classLevel = getClassLevel(playerStats);
    const is2024 = playerStats.rules === '2024';

    const { extraAttacks, rageCount, rageDamage, weaponMastery } = barbarianRageScaling(classLevel, is2024, playerStats);

    const hasAspectOfTheWilds = (playerStats.automation?.specialActions ?? []).some(
        p => p.type === 'animal_aspect'
    );
    const aspectChoice = useRuntimeValue(playerStats.name, 'aspectOfTheWildsOption', campaignName);

    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const { rageActive, recklessAttackActive, wildHeartOption } = barbarianBuffFlags(activeBuffs);

    const warriorOfTheGodsFeature = (playerStats.bonusActions || []).find(f => f.name === 'Warrior of the Gods');
    const maxDice = barbarianWarriorMaxDice(playerStats.level);

    return (
          <div data-testid="char-class-barbarian">
               <div><b>Extra Attacks: </b>{extraAttacks}</div>
               <TrackedResourceInput label="Rage Points" resourceKey="ragePoints" playerName={playerStats.name} getMax={() => rageCount} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
               <div>
                   <b>Rage Damage Bonus: </b>
                   <span className={rageActive ? "stat--buffed" : ""}>{rageDamage}</span>
                   {rageActive && <span className="automation-badge">BPS Resist, STR Adv, +{rageDamage} dmg</span>}
               </div>
                {recklessAttackActive && <span className="automation-badge">Reckless Attack — attacks against you have Advantage</span>}
                {hasAspectOfTheWilds && aspectChoice && (
                    <div>
                        <span className="automation-badge">Aspect of the Wilds: {aspectChoice}</span>
                    </div>
                )}
                {wildHeartOption && (
                    <div>
                        <span className="automation-badge">Rage of the Wilds: {wildHeartOption}</span>
                    </div>
                )}
               <div><b>Weapon Mastery: </b><span className="clickable" onClick={onWeaponMasteryClick}>{weaponMastery}</span></div>
               {warriorOfTheGodsFeature && (
                   <TrackedResourceInput 
                       label="Warrior of the Gods" 
                       resourceKey="warriorofthegodsPool" 
                       playerName={playerStats.name} 
                       getMax={() => maxDice} 
                       deps={[playerStats]} 
                       campaignName={campaignName} 
                       playerStats={playerStats} 
                   />
               )}
          </div>
    );
};

function expertiseTextFor(playerStats) {
    if (playerStats.level <= 2) return null;
    const expertise = playerStats.expertise;
    return expertise && expertise.length > 0 ? expertise.join(', ') : null;
}

function UnbreakableMajestySection({ majestyActive, majestyDc, onToggle }) {
    if (!majestyActive) return null;
    return (
        <button
            className="automation-btn majesty-badge majesty-badge--active"
            onClick={onToggle}
            title={`Unbreakable Majesty (DC ${majestyDc})\n\nFirst attack per turn that hits forces attacker to make a CHA save or the attack misses.\nClick to deactivate.`}
        >
            <i className="fa-solid fa-shield-halved"></i> Unbreakable Majesty DC {majestyDc}
        </button>
    );
}

const BardFeatures = function BardFeatures({ playerStats, campaignName }) {
    const bardFeatures = getClassFeatures(playerStats);
    const multiMinuteBadges = useActiveBuffs(playerStats, campaignName);
    const majestyActive = isUnbreakableMajestyActive(playerStats.name, campaignName);
    const majestyDc = getUnbreakableMajestySaveDc(playerStats.name, campaignName);
    const expertiseText = expertiseTextFor(playerStats);

    function toggleMajesty() {
        if (majestyActive) {
            clearUnbreakableMajesty(playerStats.name, campaignName);
        } else {
            const chaBonus = playerStats.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
            const prof = playerStats.proficiency || 0;
            setRuntimeValue(playerStats.name, 'unbreakableMajestyActive', true, campaignName);
            setRuntimeValue(playerStats.name, 'unbreakableMajestySaveDc', 8 + chaBonus + prof, campaignName);
        }
    }

    return (
           <div data-testid="char-class-bard">
                {multiMinuteBadges.map((b, i) => <span key={i} className="automation-badge">{b.name}</span>)}
                {(playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.riderSave) && (
                    <TrackedResourceInput label="Beguiling Magic" resourceKey="postCastRider_Beguiling_Magic" playerName={playerStats.name} getMax={() => 1} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                )}
                <div><b>Bardic Inspiration Die: </b>d{bardFeatures?.bardicDie ?? 0}</div>
                <TrackedResourceInput label="Bardic Inspiration Uses" resourceKey="bardicInspirationUses" playerName={playerStats.name} getMax={() => { const charisma = playerStats.abilities?.find((a) => a.name === 'Charisma'); return charisma?.bonus || 0; }} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                {expertiseText && <div><b>Expertise: </b>{expertiseText}</div>}
                {playerStats.level > 5 && (bardFeatures?.magicalSecrets ?? false) && <div><b>Extra Attacks: </b>1</div>}
                {bardFeatures?.magicalSecrets !== null && <TrackedResourceInput label="Magical Secrets" resourceKey="magicalSecrets" playerName={playerStats.name} getMax={() => bardFeatures.magicalSecrets + bardFeatures.subclassMagicalSecrets} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />}
                <UnbreakableMajestySection majestyActive={majestyActive} majestyDc={majestyDc} onToggle={toggleMajesty} />
                {bardFeatures?.songOfRestDie && <div><b>Song of Rest Die: </b>d{bardFeatures.songOfRestDie}</div>}
            </div>
         );

    };

/* ─── Cleric ─── */
const ClericFeatures = function ClericFeatures({ playerStats, campaignName }) {
    const clericFeatures = getClassFeatures(playerStats);
    const isLifeDomain = (playerStats.class?.major?.name === 'Life Domain') || (playerStats.class?.subclass?.name === 'Life Domain');
    const preserveLifePoolMax = isLifeDomain ? (5 * playerStats.level) : 0;
    const wisMod = playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus || 0;
    return (
         <div data-testid="char-class-cleric">
             <TrackedResourceInput label="Channel Divinity Charges" resourceKey="channelDivinityCharges" playerName={playerStats.name} getMax={() => clericFeatures?.maxChannelDivinity || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
             {clericFeatures?.destroyUndeadCR !== null && <div><b>Destroy Undead Challenge Rating: </b>{clericFeatures.destroyUndeadCR}</div>}
             {isLifeDomain && (
                 <TrackedResourceInput label="Preserve Life Pool" resourceKey="preserveLifePool" playerName={playerStats.name} getMax={() => preserveLifePoolMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
             )}
             <TrackedResourceInput label="Warding Flare Uses" resourceKey="wardingFlareUses" playerName={playerStats.name} getMax={() => Math.max(1, wisMod)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
         </div>
    );
};

/* ─── Helpers for showing active buffs with multi-minute duration ─── */
 const MULTI_MINUTE_DURATIONS = new Set([
      '1_minute', '10_minutes', '1_hour', 'half_druid_level_hours',
      'long_rest', 'while_illusion_active'
  ]);

  function getMultiMinuteBadges(activeBuffs) {
      void activeBuffs;
      return Array.isArray(activeBuffs) ? activeBuffs.filter(b => MULTI_MINUTE_DURATIONS.has(b.duration)) : [];
  }

  // W11=A (lane G10, owner ruling 2026-11-30): badges show TIME-WORDS, never
  // raw snake tokens. Canonical post-migration duration tokens are snake
  // (`<count>_<unit>` or `<count>_<unit>s` — 1_round, 1_minute, 10_minutes,
  // 1_hour, 24_hours); they render re-pluralized off the count ("1 round",
  // "10 minutes", "1 hour"). Non-temporal tokens (long_rest,
  // while_illusion_active) are NOT time-words and pass through untouched —
  // no legacy-space-spelling tolerance (post-migration bytes are canonical
  // snake; no-fallbacks law). Pure display fn: the STORE bytes stay snake,
  // authored time-words in prose copy are a different surface (Q9). Exported
  // for the token→words table test (CharClassFeatures.druid.test.jsx).
  const TIME_TOKEN_UNITS = new Set(['round', 'minute', 'hour', 'day']);

  // eslint-disable-next-line react-refresh/only-export-components
  export function formatDuration(duration, playerStats) {
      if (duration === 'half_druid_level_hours') {
          const hours = Math.floor((playerStats?.level || 0) / 2);
          return `${hours} hour${hours !== 1 ? 's' : ''}`;
      }
      const match = /^(\d+)_([a-z]+?)s?$/.exec(duration);
      if (match && TIME_TOKEN_UNITS.has(match[2])) {
          const count = Number(match[1]);
          return `${count} ${match[2]}${count === 1 ? '' : 's'}`;
      }
      return duration;
  }

/* ─── Generic Hook: subscribe to buffs for any class ─── */
 function useActiveBuffs(playerStats, campaignName) {
     const activeBuffs = useRuntimeValue(playerStats?.name, 'activeBuffs', campaignName);
     return getMultiMinuteBadges(activeBuffs);
 }

 /* ─── Druid ─── */
function hasSubclassNamed(playerStats, name) {
    return playerStats.class?.major?.name === name || playerStats.class?.subclass?.name === name;
}

function CosmicOmenBadge({ cosmicOmenEffect }) {
    if (!cosmicOmenEffect) return null;
    try {
        const effect = JSON.parse(cosmicOmenEffect);
        if (!effect.type) return null;
        return <span className="automation-badge"><i className="fa-solid fa-star"></i> Cosmic Omen: {effect.type} ({effect.isEven ? 'Even' : 'Odd'})</span>;
    } catch (_e) { /* ignore */ }
    return null;
}

function CircleLandBadges({ circleOfTheLandType, elementalFuryChoice, improvedElementalFuryChoice }) {
    const badgeSpecs = [
        { value: circleOfTheLandType, icon: 'fa-mountain-sun', label: 'Circle of the Land' },
        { value: elementalFuryChoice, icon: 'fa-bolt', label: 'Elemental Fury' },
        { value: improvedElementalFuryChoice, icon: 'fa-bolt', label: 'Improved Elemental Fury' },
    ];
    return badgeSpecs.map((badge) => badge.value && (
        <span key={badge.label} className="automation-badge"><i className={`fa-solid ${badge.icon}`}></i> {badge.label}: {badge.value}</span>
    ));
}

function MoonlightStepSection({ playerStats, campaignName, moonlightStepMax }) {
    return (
        <>
            <TrackedResourceInput label="Moonlight Step Uses" resourceKey="moonlightStepUses" playerName={playerStats.name} getMax={() => moonlightStepMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            {playerStats.level >= 10 && (
                <div>
                    <b
                        className="clickable moonlight-step-restore-btn"
                        role="button"
                        title="Expend a level 2+ spell slot to regain 1 use of Moonlight Step"
                        onClick={() => window.dispatchEvent(new CustomEvent('moonlight-step-restore'))}
                    >
                        <i className="fa-solid fa-moon"></i> Restore Uses
                    </b>
                </div>
            )}
        </>
    );
}

function NaturalRecoverySection({ naturalRecoveryFreeCast, naturalRecoveryFreeCastUsed }) {
    return (
        <div>
            <div><b>Natural Recovery:</b></div>
            {Array.isArray(naturalRecoveryFreeCast) && naturalRecoveryFreeCast.length > 0 && (
                <div className="automation-badge"><i className="fa-solid fa-check"></i> Free cast: {naturalRecoveryFreeCast[0]}</div>
            )}
            {naturalRecoveryFreeCastUsed && (
                <div className="automation-badge"><i className="fa-solid fa-check"></i> Free cast used</div>
            )}
        </div>
    );
}

// CLA-013: 5e lv20 Archdruid reports Infinity max — render the unlimited
// surface (Number.isFinite guard, mirrors SetConditionModal's maxTargets pattern).
function WildShapeUsesCounter({ druidFeatures, playerStats, campaignName }) {
    if (!Number.isFinite(druidFeatures?.maxWildShapeUses)) {
        return (
            <div><b>Wild Shape Uses: </b><span className="automation-badge"><i className="fa-solid fa-infinity"></i> Unlimited</span> <span className="text-muted">(Archdruid)</span></div>
        );
    }
    return (
        <TrackedResourceInput label="Wild Shape Uses" resourceKey="wildShapeUses" playerName={playerStats.name} getMax={() => druidFeatures.maxWildShapeUses} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
    );
}

const DruidFeatures = function DruidFeatures({ playerStats, campaignName }) {
    const druidFeatures = getClassFeatures(playerStats);
    const multiMinuteBadges = useActiveBuffs(playerStats, campaignName);
    const hasNaturalRecovery = (playerStats.automation?.passives ?? []).some(
        p => p.type === 'natural_recovery'
    );
    const naturalRecoveryFreeCast = getRuntimeValue(playerStats.name, 'naturalRecoveryFreeCast');
    const naturalRecoveryFreeCastUsed = getRuntimeValue(playerStats.name, 'naturalRecoveryFreeCastUsed');
    const elementalFuryChoice = useRuntimeValue(playerStats.name, '_Elemental_Fury_option', campaignName);
    const improvedElementalFuryChoice = useRuntimeValue(playerStats.name, '_Improved_Elemental_Fury_option', campaignName);
    const circleOfTheLandType = useRuntimeValue(playerStats.name, '_circleOfTheLandType', campaignName);
    const isCircleOfTheMoon = hasSubclassNamed(playerStats, 'Circle of the Moon');
    const isCircleOfTheStars = hasSubclassNamed(playerStats, 'Circle of the Stars');
    const moonlightStepMax = isCircleOfTheMoon ? Math.max(abilityBonus(playerStats, 'Wisdom'), 1) : 0;
    const wrathOfTheSeaActive = useRuntimeValue(playerStats.name, 'wrathOfTheSeaActive', campaignName);
    const cosmicOmenEffect = useRuntimeValue(playerStats.name, 'cosmicOmenEffect', campaignName);
    if (playerStats.level < 2) return null;
    return (
           <div data-testid="char-class-druid">
                {multiMinuteBadges.map((b, i) => <span key={i} className="automation-badge">{b.name}: {formatDuration(b.duration, playerStats)}</span>)}
                {druidFeatures?.beastKnownForms > 0 && <div><b>Beast Forms Known: </b>{druidFeatures.beastKnownForms}</div>}
                {isCircleOfTheStars && playerStats.level >= 6 && (
                    <>
                        <CosmicOmenBadge cosmicOmenEffect={cosmicOmenEffect} />
                        <TrackedResourceInput label="Cosmic Omen Uses" resourceKey="cosmicOmenUses" playerName={playerStats.name} getMax={() => Math.max(abilityBonus(playerStats, 'Wisdom'), 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                        <TrackedResourceInput label="Star Map Free Casts" resourceKey="_Star_Map_freeCastCount" playerName={playerStats.name} getMax={() => Math.max(abilityBonus(playerStats, 'Wisdom'), 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                    </>
                )}
                <CircleLandBadges circleOfTheLandType={circleOfTheLandType} elementalFuryChoice={elementalFuryChoice} improvedElementalFuryChoice={improvedElementalFuryChoice} />
                {isCircleOfTheMoon && <MoonlightStepSection playerStats={playerStats} campaignName={campaignName} moonlightStepMax={moonlightStepMax} />}
                {hasNaturalRecovery && <NaturalRecoverySection naturalRecoveryFreeCast={naturalRecoveryFreeCast} naturalRecoveryFreeCastUsed={naturalRecoveryFreeCastUsed} />}
                <div><b>Wild Shape Limitations: </b>{druidFeatures.wildShapeLimitations}</div>
                <div><b>Wild Shape Max Challenge Rating: </b>{druidFeatures?.maxWildShapeChallengeRating}</div>
                <WildShapeUsesCounter druidFeatures={druidFeatures} playerStats={playerStats} campaignName={campaignName} />
                {wrathOfTheSeaActive && (
                    <span className="automation-badge"><i className="fa-solid fa-water"></i> Wrath of the Sea Active</span>
                )}
            </div>
        );
};

/* ─── Fighter ─── */
function computeActionsurgeMax(playerStats, classLevel) {
    if (playerStats.rules === '2024') {
        // Book-true level thresholds — no row read.
        if (playerStats.level >= 17) return 2;
        return playerStats.level >= 2 ? 1 : 0;
    }
    return authoredCount(classLevel?.class_specific?.action_surges, 'Action Surge count', playerStats);
}

// fix bug-5e-fighter-extra-attacks-second-wind-zeroed: mirror the Action Surge
// branch. extra_attacks is top-level only in the 2024 table; the 5e table
// nests it under class_specific (public/data/classes.json Fighter).
function computeExtraAttacksMax(playerStats, classLevel) {
    if (playerStats.rules === '2024') {
        return authoredCount(classLevel?.extra_attacks, 'Extra Attacks', playerStats);
    }
    return authoredCount(classLevel?.class_specific?.extra_attacks, 'Extra Attacks', playerStats);
}

function computeSuperiorityStats(playerStats, isBattleMaster) {
    const hasSuperiorityDice = isBattleMaster || playerStats.class.fightingStyles?.includes('Superior Technique');
    if (!hasSuperiorityDice) return { hasSuperiorityDice: false, superiorityDiceMax: 0, superiorityDieType: 0 };
    const superiorityDiceMax = playerStats._trackedResources?.superiorityDice?.max || 0;
    if (!isBattleMaster) return { hasSuperiorityDice: true, superiorityDiceMax, superiorityDieType: 6 };
    if (playerStats.level >= 18) return { hasSuperiorityDice: true, superiorityDiceMax, superiorityDieType: 12 };
    if (playerStats.level >= 10) return { hasSuperiorityDice: true, superiorityDiceMax, superiorityDieType: 10 };
    return { hasSuperiorityDice: true, superiorityDiceMax, superiorityDieType: 8 };
}

// #18 family loud gate (index-read census SOURCE BUGS #1): energy is 2024-only
// (disk census — Fighter/Psi-Warrior + Rogue/Soulknife, 36/36 energy rows
// author energy_die_num; the 5e table carries no energy rows). The section
// renders ONLY behind the hasEnergy gate (classLevel.energy present +
// required_major match, at both the Fighter and Rogue sites), so the
// rule-defined-absent faces (lv1-2 rows carry no energy block, non-energy
// majors mismatch) never reach this tail — an absent energy_die_num here IS
// a corrupt row: loud console.error + honest 0, never a silent fabricated fold.

// #23 die-TYPE sibling (Class C family extension, charter B4-1): the same
// census and gate cover energy_die_type — all 36 2024 energy rows author the
// field (6/8/10/12 numerics), so a missing/corrupt face on an EXISTING energy
// row is corruption. Validate-first + loud refusal (the
// automationExpressions.js getPsionicEnergyDieSize idiom — Number()
// normalization, integer-and-positive; this display is the site that can see
// the raw value) + the honest 'unavailable' face (fixpass#935
// monkMartialArtsDieText, same file). The raw `d{energy_die_type}` render
// emitted the literal `dundefined` on a corrupt row.
function energyDieTypeText(energyType, playerStats) {
    const die = Number(energyType);
    if (Number.isInteger(die) && die > 0) return `d${die}`;
    console.error('[CharClassFeatures] Refusing Energy Die Type — class row energy_die_type is missing or corrupt:', playerStats?.name, energyType);
    return 'unavailable';
}

function EnergyDiceSection({ playerStats, campaignName, classLevel }) {
    return (
        <div>
            <TrackedResourceInput label="Energy Dice" resourceKey="psionicEnergy" playerName={playerStats.name} getMax={() => authoredCount(classLevel?.energy?.energy_die_num, 'Energy Dice', playerStats)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            <div><b>Energy Die Type: </b>{energyDieTypeText(classLevel.energy.energy_die_type, playerStats)}</div>
        </div>
    );
}

const FighterFeatures = function FighterFeatures({ playerStats, campaignName, onWeaponMasteryClick }) {
    const classLevel = getClassLevel(playerStats);
    const majorName = playerStats.class.major?.name || playerStats.class.subclass?.name;
    const hasEnergy = classLevel?.energy && classLevel.energy.required_major === majorName;
    const isBattleMaster = majorName === 'Battle Master';
    const [fightingStylePopup, setFightingStylePopup] = React.useState(null);
    const [fightingStylesMap, setFightingStylesMap] = React.useState(null);

    React.useEffect(() => {
        let cancelled = false;
        loadFightingStyles().then(styles => {
            if (cancelled) return;
            const map = {};
            styles.forEach(s => { map[s.name] = s; });
            setFightingStylesMap(map);
        });
        return () => { cancelled = true; };
    }, []);

    const handleFightingStyleClick = (styleName) => {
        const style = fightingStylesMap?.[styleName];
        if (style) {
            setFightingStylePopup(`<b>${style.name}</b><br/>${style.description}<br/><span class="dice-roll-hint">click to dismiss</span>`);
        }
    };

    if (!classLevel) return null;

    const actionsurgeMax = computeActionsurgeMax(playerStats, classLevel);
    const { hasSuperiorityDice, superiorityDiceMax, superiorityDieType } = computeSuperiorityStats(playerStats, isBattleMaster);

    return (
          <div data-testid="char-class-fighter">
              <TrackedResourceInput label="Action Surge Uses" resourceKey="actionSurgeUses" playerName={playerStats.name} getMax={() => actionsurgeMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              {hasEnergy && <EnergyDiceSection playerStats={playerStats} campaignName={campaignName} classLevel={classLevel} />}
               <div><b>Extra Attacks: </b>{computeExtraAttacksMax(playerStats, classLevel)}</div>
               <div><b>Fighting Styles: </b>{playerStats.class.fightingStyles ? (
                   <span>{playerStats.class.fightingStyles.map((style, idx) => (
                       <React.Fragment key={style}>
                           {idx > 0 && ', '}
                           <span className="clickable" onClick={() => handleFightingStyleClick(style)}>
                               {style}
                           </span>
                       </React.Fragment>
                   ))}</span>
               ) : 'N/A'}</div>
               {fightingStylePopup && <Popup html={fightingStylePopup} onClickOrKeyDown={() => setFightingStylePopup(null)} />}
               <TrackedResourceInput label="Second Wind" resourceKey="secondWindUses" playerName={playerStats.name} getMax={() => computeSecondWindMax(playerStats)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
               {hasSuperiorityDice && (
                   <>
                   <TrackedResourceInput label="Superiority Dice" resourceKey="superiorityDice" playerName={playerStats.name} getMax={() => superiorityDiceMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                   <div><b>Superiority Die: </b>d{superiorityDieType}</div>
                   </>
                )}
            <div><b>Weapon Mastery: </b><span className="clickable" onClick={onWeaponMasteryClick}>{classLevel.weapon_mastery}</span></div>
        </div>
      );
};

/* ─── Monk ─── */

function MonkElementalBadges({ elementalAttunementActive, elementalEpitomeActive, epitomeResistanceType, destructiveStrideActive }) {
    return (
        <>
            {/* fixpass#1058 (ledger #26 — BOOK-TRUE completion): the attunement badge carries
                NO element suffix. The book-true Elemental Attunement (PHB 2024 pp. 106-107)
                commits to NO element at activation — Elemental Strikes let the monk choose
                the damage type per Unarmed Strike hit — so the fabricated single-element
                stamp (elementalAttunementElement) is dead and the badge renders the bare
                active state. */}
            {elementalAttunementActive && <span className="automation-badge automation-badge--active"><i className="fa-solid fa-wand-magic-sparkles"></i> Elemental Attunement</span>}
            <div className="automation-spacer"></div>
            {elementalEpitomeActive && <span className="automation-badge automation-badge--active"><i className="fa-solid fa-shield-halved"></i> Elemental Epitome: Resistance to {epitomeResistanceType || 'not chosen'}</span>}
            <div className="automation-spacer"></div>
            {destructiveStrideActive && <span className="automation-badge automation-badge--active"><i className="fa-solid fa-person-running"></i> Destructive Stride: +20 Speed</span>}
        </>
    );
}

// fix bug-5e-fighter-extra-attacks-second-wind-zeroed (same-file census leg):
// extra_attacks is a top-level column only in the 2024 table. The 5e monk
// table carries no such key at all — the 5e PHB grants a single Extra Attack
// at monk level 5 (the same threshold classRules.js uses for paladin/ranger).
function monkExtraAttacks(playerStats) {
    if (playerStats.rules !== '2024') {
        return playerStats.level >= 5 ? 1 : 0;
    }
    return authoredCount(getClassLevel(playerStats)?.extra_attacks, 'Extra Attacks', playerStats);
}

function monkBuffFlags(activeBuffs) {
    const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
    return {
        cloakOfShadowsActive: buffs.some(b => b.effect === 'cloak_of_shadows'),
    };
}

// fixpass#935 (owner ruling 2026-12-21 THEME 1.4 — Class A/C): the `|| 0`
// display fabrication is DELETED — d0 is not a die. An absent/corrupt die
// (the 2024 validate-first refusal null, the 5e classRules twin's `|| 0`
// face, or a missing features object) renders the honest 'unavailable' state
// instead of a fabricated d0.
function monkMartialArtsDieText(martialArtsDie) {
    const die = Number(martialArtsDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(die) || die <= 0) return 'unavailable';
    return `d${die}`;
}

const MonkFeatures = function MonkFeatures({ playerStats, campaignName }) {
    const monkFeatures = getClassFeatures(playerStats);
    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const { cloakOfShadowsActive } = monkBuffFlags(activeBuffs);
    const elementalAttunementActive = useRuntimeValue(playerStats.name, 'elementalAttunementActive', campaignName);
    const elementalEpitomeActive = useRuntimeValue(playerStats.name, 'elementalEpitomeActive', campaignName);
    const epitomeResistanceType = useRuntimeValue(playerStats.name, 'epitomeResistanceType', campaignName);
    const destructiveStrideActive = useRuntimeValue(playerStats.name, 'destructiveStrideActive', campaignName);
    if (playerStats.level < 2) return null;
    const focusSaveDc = 8 + abilityBonus(playerStats, 'Wisdom') + playerStats.proficiency;
    return (
           <div data-testid="char-class-monk">
               <div><b>Extra Attacks: </b>{monkExtraAttacks(playerStats)}</div>
               <TrackedResourceInput label="Focus Points" resourceKey="focusPoints" playerName={playerStats.name} getMax={() => monkFeatures?.maxFocusPoints || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
               <div><b>Focus Save DC: </b>{focusSaveDc}</div>
               <div><b>Martial Arts Die:</b> {monkMartialArtsDieText(monkFeatures?.martialArtsDie)}</div>
               <div><b>Unarmored Movement:</b> +{monkFeatures?.unarmoredMovementIncrease || 0} ft.</div>
                {cloakOfShadowsActive && <span className="automation-badge">Cloak of Shadows</span>}
                <div className="automation-spacer"></div>
                <MonkElementalBadges
                    elementalAttunementActive={elementalAttunementActive}
                    elementalEpitomeActive={elementalEpitomeActive}
                    epitomeResistanceType={epitomeResistanceType}
                    destructiveStrideActive={destructiveStrideActive}
                />
           </div>
      );
};

/* ─── Paladin ─── */
function AuraOfProtectionLine({ cha, playerStats }) {
    if (!cha) return null;
    return <div><b>Aura of Protection: </b>+{cha.bonus} to saves {playerStats.level >= 6 ? `(${getAuraRangeFromStats(playerStats)} ft.)` : '(locked)'}</div>;
}

function PaladinFeatureBadges({ holyNimbusActive, livingLegendActive, peerlessAthleteActive, elderChampionActive, avengingAngelActive }) {
    return (
        <>
            {holyNimbusActive && <span className="automation-badge">Holy Nimbus</span>}
            {livingLegendActive && <span className="automation-badge">Living Legend</span>}
            {peerlessAthleteActive === true && <span className="automation-badge automation-badge--active"><i className="fa-solid fa-person-running"></i> Peerless Athlete</span>}
            {elderChampionActive && <span className="automation-badge">Elder Champion</span>}
            {avengingAngelActive && <span className="automation-badge">Avenging Angel</span>}
        </>
    );
}

const PaladinFeatures = function PaladinFeatures({ playerStats, campaignName }) {
    const paladinFeatures = getClassFeatures(playerStats);
    const cha = playerStats.abilities?.find((a) => a.name === 'Charisma');
    const layOnHandsPoolMax = 5 * playerStats.level;
    const [fightingStylePopup, setFightingStylePopup] = React.useState(null);
    const [fightingStylesMap, setFightingStylesMap] = React.useState(null);

    React.useEffect(() => {
        let cancelled = false;
        loadFightingStyles().then(styles => {
            if (cancelled) return;
            const map = {};
            styles.forEach(s => { map[s.name] = s; });
            setFightingStylesMap(map);
        });
        return () => { cancelled = true; };
    }, []);

    const handleFightingStyleClick = (styleName) => {
        const style = fightingStylesMap?.[styleName];
        if (style) {
            setFightingStylePopup(`<b>${style.name}</b><br/>${style.description}<br/><span class="dice-roll-hint">click to dismiss</span>`);
        }
    };
    const holyNimbusActive = useRuntimeValue(playerStats.name, 'holyNimbusActive', campaignName);
    const livingLegendActive = useRuntimeValue(playerStats.name, 'livingLegendActive', campaignName);
    const peerlessAthleteActive = useRuntimeValue(playerStats.name, 'peerlessAthleteActive', campaignName);
    const elderChampionActive = useRuntimeValue(playerStats.name, 'elderChampionActive', campaignName);
    const avengingAngelActive = useRuntimeValue(playerStats.name, 'avengingAngelActive', campaignName);
    return (
         <div data-testid="char-class-paladin">
             <AuraOfProtectionLine cha={cha} playerStats={playerStats} />
             {paladinFeatures?.auraRange !== null && <div><b>Aura Range: </b>{paladinFeatures.auraRange}</div>}
             <TrackedResourceInput label="Channel Divinity Charges" resourceKey="channelDivinityCharges" playerName={playerStats.name} getMax={() => paladinFeatures?.maxChannelDivinity || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
             <div><b>Extra Attacks: </b>{paladinFeatures?.extraAttacks || 0}</div>
              {playerStats.class.fightingStyles && <div><b>Fighting Styles: </b>{(
                  <span>{playerStats.class.fightingStyles.map((style, idx) => (
                      <React.Fragment key={style}>
                          {idx > 0 && ', '}
                          <span className="clickable" onClick={() => handleFightingStyleClick(style)}>
                              {style}
                          </span>
                      </React.Fragment>
                  ))}</span>
              )}</div>}
              {fightingStylePopup && <Popup html={fightingStylePopup} onClickOrKeyDown={() => setFightingStylePopup(null)} />}
              <TrackedResourceInput label="Lay On Hands Pool" resourceKey="layOnHandsPool" playerName={playerStats.name} getMax={() => layOnHandsPoolMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              {hasGloriousDefenseActive(playerStats) && <TrackedResourceInput label="Glorious Defense Uses" resourceKey="gloriousDefenseUses" playerName={playerStats.name} getMax={() => Math.max(cha?.bonus || 0, 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />}
              <PaladinFeatureBadges
                  holyNimbusActive={holyNimbusActive}
                  livingLegendActive={livingLegendActive}
                  peerlessAthleteActive={peerlessAthleteActive}
                  elderChampionActive={elderChampionActive}
                  avengingAngelActive={avengingAngelActive}
              />
           </div>
    );
};

/* ─── Ranger ─── */
const RangerFeatures = function RangerFeatures({ playerStats, campaignName }) {
    const rangerFeatures = getClassFeatures(playerStats);
    const [fightingStylePopup, setFightingStylePopup] = React.useState(null);
    const [fightingStylesMap, setFightingStylesMap] = React.useState(null);

    const defensiveTacticsChoice = useRuntimeValue(playerStats.name, '_Defensive_Tactics_choice', campaignName);
    const huntersPreyChoice = useRuntimeValue(playerStats.name, "_Hunter's_Prey_choice", campaignName);

    React.useEffect(() => {
        let cancelled = false;
        loadFightingStyles().then(styles => {
            if (cancelled) return;
            const map = {};
            styles.forEach(s => { map[s.name] = s; });
            setFightingStylesMap(map);
        });
        return () => { cancelled = true; };
    }, []);

    const handleFightingStyleClick = (styleName) => {
        const style = fightingStylesMap?.[styleName];
        if (style) {
            setFightingStylePopup(`<b>${style.name}</b><br/>${style.description}<br/><span class="dice-roll-hint">click to dismiss</span>`);
        }
    };
    return (
          <div data-testid="char-class-ranger">
              {playerStats.level >= 3 && (
                  <TrackedResourceInput label="Dread Ambush" resourceKey="dreadAmbushUses" playerName={playerStats.name} getMax={() => Math.max(1, (playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus || 0))} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              )}
              {playerStats.level >= 2 && (
                  <TrackedResourceInput label="Favored Enemy" resourceKey="favoredEnemyUses" playerName={playerStats.name} getMax={() => {
                      // Schema-aware favored_enemy max (gated.md item 8, 2026-12-27):
                      // the 2024 disk authors favored_enemy on EVERY Ranger row, so an
                      // absent face is a CORRUPT row — loud refusal + honest floor (the
                      // display twin of classRules2024.getFavoredEnemy); the 5e disk
                      // authors zero rows (the 2014 Favored Enemy grants no use-count) —
                      // a rule-true absence rides the honest floor SILENTLY.
                      const authored = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)?.favored_enemy;
                      if (playerStats.rules === '2024' && authored == null) {
                          console.error('[CharClassFeatures] Ranger favored_enemy is missing — refusing to fabricate (the 2024 disk authors it on every Ranger row):', playerStats.name, playerStats.level);
                      }
                      return Math.max(1, authored || 0);
                  }} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              )}
              {playerStats.level > 2 && playerStats.expertise && playerStats.expertise.length > 0 && <div><b>Expertise: </b>{playerStats.expertise.join(', ')}</div>}
              {playerStats.class.fightingStyles && playerStats.level > 1 && <div><b>Fighting Styles: </b>{(
                  <span>{playerStats.class.fightingStyles.map((style, idx) => (
                      <React.Fragment key={style}>
                          {idx > 0 && ', '}
                          <span className="clickable" onClick={() => handleFightingStyleClick(style)}>
                              {style}
                          </span>
                      </React.Fragment>
                  ))}</span>
              )}</div>}
              {fightingStylePopup && <Popup html={fightingStylePopup} onClickOrKeyDown={() => setFightingStylePopup(null)} />}
              <div><b>Extra Attacks: </b>{rangerFeatures?.extraAttacks || 0}</div>
              {defensiveTacticsChoice && <span className="automation-badge"><i className="fa-solid fa-shield"></i> {defensiveTacticsChoice}</span>}
              {playerStats.level >= 14 && (
                  <TrackedResourceInput label="Nature's Veil" resourceKey="naturesVeilUses" playerName={playerStats.name} getMax={() => Math.max((playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus || 0), 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              )}
              {huntersPreyChoice && <span className="automation-badge"><i className="fa-solid fa-crosshairs"></i> {huntersPreyChoice}</span>}
              {playerStats.level >= 10 && (
                  <TrackedResourceInput label="Tireless" resourceKey="tirelessUses" playerName={playerStats.name} getMax={() => Math.max((playerStats.abilities?.find(a => a.name === 'Wisdom')?.bonus || 0), 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              )}
          </div>
    );
};

/* ─── Rogue ─── */
function SupremeSneakBadge({ level, majorName, stealthAttackActive }) {
    if (level < 9 || majorName !== 'Thief') return null;
    const cls = 'automation-badge' + (stealthAttackActive ? ' automation-badge--active' : '');
    const title = stealthAttackActive
        ? "Supreme Sneak: Stealth Attack active — next attack costs 1d6 Sneak Attack, Invisible preserved with cover"
        : "Supreme Sneak: Available at Rogue level 9 — activate from Actions section";
    return (
        <span className={cls} title={title}>
            <i className="fas fa-eye-slash"></i> Supreme Sneak
        </span>
    );
}

function RogueSneakAttackLine({ rogueFeatures }) {
    const diceCount = rogueFeatures?.sneakAttack?.dice_count || 0;
    const diceValue = rogueFeatures?.sneakAttack?.dice_value || 0;
    return <div><b>Sneak Attack Damage: </b>+{diceCount}d{diceValue}</div>;
}

function resolveRogueMajorName(playerStats) {
    return playerStats.class.major?.name || playerStats.class.subclass?.name;
}

const RogueFeatures = function RogueFeatures({ playerStats, campaignName }) {
    const rogueFeatures = getClassFeatures(playerStats);
    const stealthAttackCost = useRuntimeValue(playerStats.name, 'stealthAttackCost', campaignName);
    const stealthAttackActive = (stealthAttackCost ?? 0) > 0;
    const classLevel = getClassLevel(playerStats);
    const majorName = resolveRogueMajorName(playerStats);
    const hasEnergy = classLevel?.energy && classLevel.energy.required_major === majorName;
    return (
          <div data-testid="char-class-rogue">
              {rogueFeatures?.expertise?.length > 0 && <div><b>Expertise: </b>{rogueFeatures.expertise.join(', ')}</div>}
              {hasEnergy && <EnergyDiceSection playerStats={playerStats} campaignName={campaignName} classLevel={classLevel} />}
              <SupremeSneakBadge level={playerStats.level} majorName={majorName} stealthAttackActive={stealthAttackActive} />
              <RogueSneakAttackLine rogueFeatures={rogueFeatures} />
          </div>
    );
};

/* ─── Sorcerer ─── */
const SorcererFeatures = function SorcererFeatures({ playerStats, campaignName }) {
    const sorcererFeatures = getClassFeatures(playerStats);
    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const innateSorceryActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.name === 'Innate Sorcery');
    const telepathicSpeechActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.name === 'Telepathic Speech');
    const hasRestoration = (playerStats.automation?.passives ?? []).some(a => a.type === 'resource_restoration');
    const tranceActive = useRuntimeValue(playerStats.name, 'tranceOfOrderActive', campaignName) === true;
    const REVELATION_EFFECTS = {
        'aquatic_adaptation': 'Aquatic Adaptation',
        'glistening_flight': 'Glistening Flight',
        'see_the_invisible': 'See the Invisible',
        'wormhole_movement': 'Wormhole Movement',
    };
    const revelationBuffs = Array.isArray(activeBuffs) ? activeBuffs.filter(b => b.name === 'Revelation in Flesh') : [];
    return (
            <div data-testid="char-class-sorcerer">
                  {sorcererFeatures?.creatingSpellSlotCosts?.length > 0 && <div><b>Spell Slot (level 1-5) Costs: </b>{sorcererFeatures.creatingSpellSlotCosts.join(', ')}</div>}
                   <TrackedResourceInput label="Innate Sorcery" resourceKey="innateSorceryUses" playerName={playerStats.name} getMax={() => sorcererFeatures?.maxInnateSorcery || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                   {innateSorceryActive && <span className="automation-badge">+1 Save DC, Spell Adv</span>}
                   {telepathicSpeechActive && <span className="automation-badge"><i className="fa-solid fa-brain"></i> Telepathic Speech</span>}
                    <TrackedResourceInput label="Metamagic Known" resourceKey="metamagicKnown" playerName={playerStats.name} getMax={() => sorcererFeatures?.metamagicKnown || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                  {revelationBuffs.length > 0 && <span className="automation-badge">{revelationBuffs.map(b => REVELATION_EFFECTS[b.effect] || 'Revelation in Flesh').join(', ')}</span>}
                   {hasRestoration && <TrackedResourceInput label="Sorcerous Restoration" resourceKey="sorcerousRestorationUses" playerName={playerStats.name} getMax={() => 1} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />}
                   <TrackedResourceInput label="Sorcery Points" resourceKey="sorceryPoints" playerName={playerStats.name} getMax={() => sorcererFeatures?.maxSorceryPoints || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
                   {tranceActive && <span className="automation-badge">Trance of Order</span>}
             </div>
        );
};

/* ─── Warlock ─── */
function matchPatron(playerStats, patronNames) {
    const cls = playerStats?.class || {};
    const assignedNames = [cls.major?.name, cls.subclass?.name];
    return patronNames.some(name => assignedNames.includes(name));
}

function WarlockPatronFeatures({ playerStats, campaignName, isCelestialPatron, hasStepsOfTheFey, isFiendPatron, isGreatOldOnePatron, awakenedMindTarget, chaMod }) {
    return (
        <>
            {isCelestialPatron && (
                <TrackedResourceInput label="Healing Light" resourceKey="healinglightPool" playerName={playerStats.name} getMax={() => 1 + playerStats.level} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            )}
            {hasStepsOfTheFey && (
                <TrackedResourceInput label="Steps of the Fey" resourceKey="_Steps_of_the_Fey_freeCastCount" playerName={playerStats.name} getMax={() => Math.max(chaMod, 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            )}
            {isFiendPatron && (
                <TrackedResourceInput label="Dark One's Own Luck" resourceKey="darkOnesLuckUses" playerName={playerStats.name} getMax={() => (playerStats.rules === '2024' ? Math.max(1, chaMod) : 1)} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            )}
            {isGreatOldOnePatron && awakenedMindTarget && (
                <span className="automation-badge"><i className="fa-solid fa-brain"></i> Awakened Mind: {awakenedMindTarget}</span>
            )}
        </>
    );
}

function warlockInvocationsLabel(warlockFeatures) {
    return (warlockFeatures?.invocationsKnown ?? 0) > 0 ? 'Eldritch Invocations' : 'Invocations Known';
}

function warlockInvocationText(warlockFeatures) {
    const invocations = warlockFeatures?.invocations;
    if (!invocations || !Array.isArray(invocations)) return null;
    return [...invocations].sort().join(', ');
}

function ArcanumSlots({ warlockFeatures, arcanumLevels, playerStats, campaignName }) {
    if (!warlockFeatures?.hasArcanum) return null;
    return (
        <React.Fragment>
            {[6, 7, 8, 9].map(level => {
                if (!(arcanumLevels[`level${level}`] > 0)) return null;
                return (
                    <TrackedResourceInput
                        key={level}
                        label={`${level}th Level Arcanum`}
                        resourceKey={`mysticArcanumLevel${level}`}
                        playerName={playerStats.name}
                        getMax={() => 1}
                        deps={[playerStats]}
                        campaignName={campaignName}
                        playerStats={playerStats}
                    />
                );
            })}
        </React.Fragment>
    );
}

const WarlockFeatures = function WarlockFeatures({ playerStats, campaignName }) {
    const warlockFeatures = getClassFeatures(playerStats);
    const arcanumLevels = warlockFeatures.arcanumLevels || {};
    const hasStepsOfTheFey = (playerStats.automation?.bonusActions ?? []).some(a => a.type === 'steps_of_the_fey');
    const isCelestialPatron = matchPatron(playerStats, ['Celestial Patron']);
    const isFiendPatron = matchPatron(playerStats, ['Fiend', 'Fiend Patron']);
    const isGreatOldOnePatron = matchPatron(playerStats, ['Great Old One Patron']);
    const chaMod = abilityBonus(playerStats, 'Charisma');
    const awakenedMindTarget = useRuntimeValue(playerStats.name, 'awakenedMindTarget', campaignName);
    const pactBoon = warlockFeatures?.pactBoon || null;
    const invocationText = warlockInvocationText(warlockFeatures);

    return (
         <div data-testid="char-class-warlock">
              <ArcanumSlots warlockFeatures={warlockFeatures} arcanumLevels={arcanumLevels} playerStats={playerStats} campaignName={campaignName} />
              <WarlockPatronFeatures
                  playerStats={playerStats}
                  campaignName={campaignName}
                  isCelestialPatron={isCelestialPatron}
                  hasStepsOfTheFey={hasStepsOfTheFey}
                  isFiendPatron={isFiendPatron}
                  isGreatOldOnePatron={isGreatOldOnePatron}
                  awakenedMindTarget={awakenedMindTarget}
                  chaMod={chaMod}
              />
              <div><b>{warlockInvocationsLabel(warlockFeatures)}: </b>{warlockFeatures.invocationsKnown}</div>
             {invocationText && (
                 <div><b>Invocations: </b>{invocationText}</div>
             )}
             {pactBoon && <div><b>Pact Boon: </b>{warlockFeatures.pactBoon}</div>}
             <div className="automation-actions">
                 {pactBoon && (
                     <button className="automation-btn" title={`Pact Boon: ${warlockFeatures.pactBoon}`}>
                         <i className="fas fa-hand-sparkles"></i> {warlockFeatures.pactBoon}
                     </button>
                 )}
             </div>
         </div>
    );
};

/* ─── Wizard ─── */
function computeProjectedWard(playerStats) {
    const reactions = playerStats.automation?.reactions ?? [];
    const match = (a) => a.type === 'projected_ward' || a.name === 'Projected Ward';
    const reaction = reactions.find(match);
    // No-fallback law (charter Class A — fixpass#1118 S49 face [f]): the
    // retired `|| 30` tail fabricated the projection range for a row that
    // declared none (the wizard test pinned "defaults to 30 ft" — a
    // fabrication-blessing pin, flipped with this change). Census: the
    // production lane (collectAutomationFromFeatures) GUARDS every
    // projected_ward reaction row's range (positive finite number, or the row
    // is dropped — #1116 face [c] + S49 face [c]), so the tail only ever
    // fired on hand-built rows. Honest absence passes through (the
    // reaction.js null idiom) and the badge renders the range clause only
    // when the row declares a range.
    return { hasProjectedWard: !!reaction, projectedWardRange: reaction?.range ?? null };
}

function parsePortentDice(portentDice) {
    try {
        if (!portentDice) return [];
        const parsed = typeof portentDice === 'string' ? JSON.parse(portentDice) : portentDice;
        return Array.isArray(parsed) ? parsed : [];
    } catch { /* ignore */ return []; }
}

function computeArcaneWardMax(playerStats) {
    const passives = playerStats.automation?.passives ?? [];
    const hasArcaneWard = passives.some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'));
    if (!hasArcaneWard) return 0;
    const intBonus = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus || 0;
    return (2 * playerStats.level) + intBonus;
}

const WizardFeatures = function WizardFeatures({ playerStats, campaignName }) {
    const wizardFeatures = getClassFeatures(playerStats);
    const hasPortent = (playerStats.specialActions ?? []).some(
        a => a.automation?.type === 'portent'
    );
    const { hasProjectedWard, projectedWardRange } = computeProjectedWard(playerStats);
    const portentDice = useRuntimeValue(playerStats.name, 'portentDice', campaignName);
    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const thirdEyeBuff = Array.isArray(activeBuffs) ? (activeBuffs.find(b => b.name === 'The Third Eye') || null) : null;
    const THIRD_EYE_EFFECTS = {
        'darkvision_120': 'Darkvision 120 ft.',
        'greater_comprehension': 'Greater Comprehension',
        'see_invisibility': 'See Invisibility',
    };

    const parsedDice = parsePortentDice(portentDice);

    if ((wizardFeatures?.showWizardFeatures ?? true) === false) return null;
    const wardMax = computeArcaneWardMax(playerStats);
    return (
          <div data-testid="char-class-wizard">
               <TrackedResourceInput label="Arcane Recovery Levels" resourceKey="arcaneRecoveryLevels" playerName={playerStats.name} getMax={() => wizardFeatures?.arcaneRecoveryLevels || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
              {wardMax > 0 && <TrackedResourceInput label="Arcane Ward HP" resourceKey="arcaneWardHp" playerName={playerStats.name} getMax={() => wardMax} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />}
              {hasPortent && (
                   <div>
                       <b>Portent Dice:</b>
                       <span className="portent-dice-display">
                           {parsedDice.length > 0
                               ? parsedDice.map((die, i) => (
                                   <span key={i} className="portent-die">{die}{i < parsedDice.length - 1 ? ', ' : ''}</span>
                               ))
                               : <span className="automation-badge">No dice remaining</span>
                           }
                       </span>
                       <span className="automation-badge">{parsedDice.length} remaining (refreshes on Long Rest)</span>
                   </div>
               )}
               {hasProjectedWard && (
                   <div className="automation-badge">
                       {projectedWardRange != null
                           ? `Projected Ward: Allies within ${projectedWardRange} ft. (Reaction)`
                           : 'Projected Ward (Reaction)'}
                   </div>
               )}
               {thirdEyeBuff && (
                   <span className="automation-badge">The Third Eye: {THIRD_EYE_EFFECTS[thirdEyeBuff.effect] || 'Active'}</span>
               )}
           </div>
    );
};

/* ─── Registry (maps class name → component) ─── */
const CLASS_COMPONENTS = {
    Barbarian: BarbarianFeatures,
    Bard: BardFeatures,
    Cleric: ClericFeatures,
    Druid: DruidFeatures,
    Fighter: FighterFeatures,
    Monk: MonkFeatures,
    Paladin: PaladinFeatures,
    Ranger: RangerFeatures,
    Rogue: RogueFeatures,
    Sorcerer: SorcererFeatures,
    Warlock: WarlockFeatures,
    Wizard: WizardFeatures,
};

/* ─── Entry point ─── */
function hasAdrenalineRushTrait(playerStats) {
    return (playerStats?.automation?.specialActions ?? []).some(a => a.effect === 'bonus_action_dash');
}

function hasStonecunningTrait(playerStats) {
    return (playerStats?.race?.traits || []).some(t => t.name === 'Stonecunning' && t.automation);
}

function CharClassFeatures({ playerStats, campaignName }) {
    const Cmp = CLASS_COMPONENTS[playerStats?.class?.name];
    const hasAdrenalineRush = hasAdrenalineRushTrait(playerStats);
    const hasStonecunning = hasStonecunningTrait(playerStats);
    const [modalState, setModalState] = React.useState({});
    const activeBuffs = useRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const dodgeActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'dodge');

    const handleWeaponMasteryClick = () => {
        const existing = getRuntimeValue(playerStats.name, '_Weapon_Kind_Mastery_chosenWeapons', campaignName);
        setModalState({ weaponKindMasteryModal: {
            action: { automation: { maxKinds: 'class_level_scaling', meleeOnly: false } },
            meleeOnly: false,
            existing: (existing && Array.isArray(existing)) ? existing : [],
        }});
    };

    if (!Cmp && !hasAdrenalineRush && !hasStonecunning) return null;

    return (
        <>
            {dodgeActive && <span className="automation-badge">Dodge — Disadv on attacks vs you, Adv on DEX saves</span>}
            {hasAdrenalineRush && (
                <TrackedResourceInput label="Adrenaline Rush" resourceKey="adrenalineRushUses" playerName={playerStats.name} getMax={() => playerStats.proficiency || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            )}
            {hasStonecunning && (
                <TrackedResourceInput label="Stonecunning" resourceKey="stonecunningUses" playerName={playerStats.name} getMax={() => playerStats.proficiency || 0} deps={[playerStats]} campaignName={campaignName} playerStats={playerStats} />
            )}
            {Cmp && <Cmp playerStats={playerStats} campaignName={campaignName} onWeaponMasteryClick={handleWeaponMasteryClick} />}
            {modalState.weaponKindMasteryModal && (
                <WeaponKindMasteryModal
                    {...modalState.weaponKindMasteryModal}
                    playerStats={playerStats}
                    campaignName={campaignName}
                    onClose={() => setModalState({ weaponKindMasteryModal: null })}
                />
            )}
        </>
    );
}

export default CharClassFeatures;
