import React from 'react';
import CreatureSelectionModal from '../modals/shared/CreatureSelectionModal.jsx';
import PolymorphSelectionModal from '../modals/PolymorphSelectionModal.jsx';
import TruePolymorphPathModal from '../modals/TruePolymorphPathModal.jsx';
import { confirmShapechangeTransform } from '../../../services/automation/handlers/spells/shapechangeService.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../services/rules/spells/spellPreparationService.js';
import { rangeToFeet } from '../../../services/rules/combat/rangeValidation.js';
import { authoredCubeSideFt } from '../../../services/maps/areaMembership.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { recastToggleOffDisclosure } from '../../../services/automation/common/buffToggle.js';
import { useDiceRollPopup } from '../../../hooks/combat/DiceRollContext.js';

function renderCreaturePopup(spec, props) {
    if (!spec.guard) return null;
    const rangeSource = spec.guard.range || spec.guard.spell?.range;
    return (
        <CreatureSelectionModal
            key={spec.key || spec.title}
            title={spec.title}
            icon={spec.icon}
            targets={spec.targets(spec.guard)}
            maxTargets={spec.maxTargets ? spec.maxTargets(spec.guard) : undefined}
            description={typeof spec.description === 'function' ? spec.description(spec.guard) : spec.description}
            confirmLabel={spec.confirmLabel}
            confirmIcon={spec.confirmIcon}
            areaCubeFt={spec.areaCubeFt ? spec.areaCubeFt(spec.guard) : undefined}
            wardCue={spec.wardCue}
            onConfirm={spec.onConfirm}
            onSkip={spec.onSkip}
            campaignName={props.campaignName}
            attackerName={props.playerStats?.name}
            rangeFt={rangeSource ? rangeToFeet(rangeSource) : null}
        />
    );
}

const creatureTargets = (flow) => flow.creatureTargets;
const flowMaxTargets = (flow) => flow.maxTargets;
const beastTargets = (flow) => flow.creatureTargets.map(name => ({ name, type: 'beast' }));
const auraMaxTargets = () => 5;

// ASLAN-1 (2026-11-29): the Animal Shapes concentration/duration copy was a
// hardcoded "No concentration required. Duration: 24 hours." — the 2024 face
// only; the 5e textbook row is "Concentration, up to 24 hours". The disk rows
// diverge BY design (5e spells.json: concentration:true + duration "Up to
// 24 hours"; 2024 spells.json: concentration:false + duration "24 hours" —
// both anchored BY-name in animalShapesSpellData.test.js). The gate machine's
// pending carries the CAST ROW ITSELF (the object the spell list built from
// dataLoader's dual-ruleset path, keyed off the caster's own `rules` field),
// so the popup reads that row's bytes — per-ruleset, no hardcoded
// convention, no fabricated fallback: an absent/non-string authored duration
// is a data hole — console.error LOUD and drop the duration sentence.
const ANIMAL_SHAPES_BASE = 'Choose any number of willing creatures you can see within range. Each target will be transformed into a beast of your choice (CR 4 or lower, Large or smaller).';
// eslint-disable-next-line react-refresh/only-export-components
export function animalShapesPopupDescription(spell) {
    const duration = spell?.duration;
    if (typeof duration !== 'string' || !duration.trim()) {
        console.error('[CreatureTargetPopups] Animal Shapes cast row carries no authored string duration — dropping the duration copy (ASLAN-1: never a fabricated fallback)', { spellName: spell?.name, duration });
        return ANIMAL_SHAPES_BASE;
    }
    const durationCopy = spell.concentration
        ? `Concentration, ${duration.toLowerCase()}.`
        : `No concentration required. Duration: ${duration}.`;
    return `${ANIMAL_SHAPES_BASE} ${durationCopy}`;
}

// S102 (2026-12-22, #1162 follow-on [3] Class C): the Aura of Purity picker's
// effects sentence hardcoded the book list ("resistance to Poison damage ...
// Blinded, Charmed, ... Stunned condition") — honest for the production 2024
// row ONLY; a variant row would make the picker claim effects the spell does
// not grant (the S20 guardianOfFaith shape #1162 face [3] adjudicated). The
// CAST ROW rides the pending (makePending carries it; gateAuraOfPurity arms
// from the spell row), so the copy follows the data: validate both authored
// faces (the same predicate as the handler's apply-lane resolvers — those are
// module-local and the handler is fenced, so the predicate is mirrored here),
// values VERBATIM (S19 — no re-capitalization), the log-join idiom
// (`.join(' and ')` / `.join(', ')`, #1162 face [3] — no new helper), and the
// face-[3] phrasing. Data hole (either face missing/empty/non-string) →
// console.error LOUD + the effects sentence DROPPED (the ASLAN-1 shape above —
// never a fabricated fallback; the handler's post-confirm apply lane loudly
// refuses the same corrupt row anyway). KEPT-STATIC framing: "up to 5" is the
// app picker cap (auraMaxTargets above — owner item 25(a); #1162 face [2]:
// the disk authors no maxTargets and the book gives no count); "within 30
// feet" is book-true (2024 PHB 30-foot Emanation; the row's area_of_effect
// 30-foot + automation.auraRange: 30 byte-match — honest today; auraRange
// interpolation is outside S102's census scope, logged as an observation).
const AURA_OF_PURITY_BASE = 'Choose up to 5 willing creatures within 30 feet.';
// eslint-disable-next-line react-refresh/only-export-components
export function auraOfPurityPopupDescription(spell) {
    const resistanceTypes = spell?.automation?.resistanceTypes;
    const saveAdvantageConditions = spell?.automation?.saveAdvantageConditions;
    const resistanceUsable = Array.isArray(resistanceTypes) && resistanceTypes.length > 0
        && resistanceTypes.every(t => typeof t === 'string' && t.trim() !== '');
    const conditionsUsable = Array.isArray(saveAdvantageConditions) && saveAdvantageConditions.length > 0
        && saveAdvantageConditions.every(c => typeof c === 'string' && c.trim() !== '');
    if (!resistanceUsable || !conditionsUsable) {
        console.error('[CreatureTargetPopups] Aura of Purity cast row carries no usable automation resistanceTypes/saveAdvantageConditions — dropping the effects copy (S102: never a fabricated fallback)', { spellName: spell?.name, resistanceTypes, saveAdvantageConditions });
        return AURA_OF_PURITY_BASE;
    }
    return `${AURA_OF_PURITY_BASE} Each target gains resistance to ${resistanceTypes.join(' and ')} damage and Advantage on saving throws against ${saveAdvantageConditions.join(', ')} conditions.`;
}

const CREATURE_POPUP_RENDERERS = [
    (h) => ({ guard: h.flowHoldMonster, title: 'Hold Monster', icon: 'fa-hand-back-fist', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a creature that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration. At the end of each of its turns, the target repeats the save, ending the spell on itself on a success. Concentration, up to 1 minute.", confirmLabel: 'Cast Hold Monster', confirmIcon: 'fa-hand-back-fist', onConfirm: h.handleHoldMonsterConfirm, onSkip: h.handleHoldMonsterSkip }),
    (h) => ({ guard: h.flowHoldPerson, title: 'Hold Person', icon: 'fa-hand-back-fist', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration. At the end of each of its turns, the target repeats the save, ending the spell on itself on a success. Concentration, up to 1 minute.", confirmLabel: 'Cast Hold Person', confirmIcon: 'fa-hand-back-fist', onConfirm: h.handleHoldPersonConfirm, onSkip: h.handleHoldPersonSkip }),
    (h) => ({ guard: h.flowPolymorph, title: 'Polymorph', icon: 'fa-paw', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a creature you can see within range. The target must succeed on a Wisdom saving throw or be transformed into a beast whose Challenge Rating is equal to or less than the target's Challenge Rating or level. The spell has no effect on a shapechanger or a creature with 0 hit points. Concentration, up to 1 hour.", confirmLabel: 'Cast Polymorph', confirmIcon: 'fa-paw', onConfirm: h.handlePolymorphConfirm, onSkip: h.handlePolymorphSkip }),
];

const ANIMAL_SHAPES_RENDERERS = [
    // ASLAN-1: the description is LAZY (function-of-guard, same pattern as
    // targets/maxTargets) so it is only computed INSIDE renderCreaturePopup
    // AFTER the guard passes — an idle render with no Animal Shapes flow
    // armed must never reach animalShapesPopupDescription(undefined) and
    // false-fire the loud data-hole console.error.
    (h) => ({ guard: h.flowAnimalShapes, title: 'Animal Shapes', icon: 'fa-paw', targets: creatureTargets, description: (guard) => animalShapesPopupDescription(guard.spell), confirmLabel: 'Cast Animal Shapes', confirmIcon: 'fa-paw', onConfirm: h.handleAnimalShapesTargetConfirm, onSkip: h.handleAnimalShapesSkip }),
];

const LATE_CREATURE_POPUP_RENDERERS = [
    (h) => ({ key: 'true-polymorph-creature', guard: h.flowTruePolymorph?.path === 'creature_to_creature' ? h.flowTruePolymorph : null, title: 'True Polymorph', icon: 'fa-paw', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a creature you can see within range. The target must succeed on a Wisdom saving throw or be transformed into a creature of your choice whose Challenge Rating is equal to or less than the target's Challenge Rating or level. The spell has no effect on a shapechanger or a creature with 0 hit points. Concentration, up to 1 hour.", confirmLabel: 'Cast True Polymorph', confirmIcon: 'fa-paw', onConfirm: h.handleTruePolymorphTargetConfirm, onSkip: h.handleTruePolymorphSkip }),
    (h) => ({ key: 'true-polymorph-object', guard: h.flowTruePolymorph?.path === 'creature_to_object' ? h.flowTruePolymorph : null, title: 'True Polymorph', icon: 'fa-paw', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'Choose a creature you can see within range. The target is transformed into a nonmagical object. The target gains the incapacitated condition. Concentration, up to 1 hour.', confirmLabel: 'Cast True Polymorph', confirmIcon: 'fa-paw', onConfirm: h.handleTruePolymorphTargetConfirm, onSkip: h.handleTruePolymorphSkip }),
    (h) => ({ guard: h.flowCharmPerson, title: 'Charm Person', icon: 'fa-heart', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration. The charmed creature regards you as a friendly acquaintance. The spell ends if you or your companions do anything harmful to the target.", confirmLabel: 'Cast Charm Person', confirmIcon: 'fa-heart', onConfirm: h.handleCharmPersonConfirm, onSkip: h.handleCharmPersonSkip }),
    (h) => ({ guard: h.flowCharmMonster, title: 'Charm Monster', icon: 'fa-heart', targets: creatureTargets, maxTargets: flowMaxTargets, description: "Choose a creature that you can see within range. The target must succeed on a Wisdom saving throw or have the Charmed condition for the duration. The charmed creature regards you as a friendly acquaintance. The spell ends if you or your companions do anything harmful to the target.", confirmLabel: 'Cast Charm Monster', confirmIcon: 'fa-heart', onConfirm: h.handleCharmMonsterConfirm, onSkip: h.handleCharmMonsterSkip }),
    (h) => ({ guard: h.flowBanishment, title: 'Banishment', icon: 'fa-door-open', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'Choose a creature that you can see within range. The target must succeed on a Charisma saving throw or be transported to a harmless demiplane for the duration. While there, the target has the Incapacitated condition. Concentration, up to 1 minute.', confirmLabel: 'Cast Banishment', confirmIcon: 'fa-door-open', onConfirm: h.handleBanishmentConfirm, onSkip: h.handleBanishmentSkip }),
    (h) => ({ guard: h.flowPrismaticSpray, title: 'Prismatic Spray', icon: 'fa-eye', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'Eight rays of light flash from you in a 60-foot Cone. Each creature in the Cone makes a DEX saving throw. For each target, roll 1d8 to determine which ray affects it (an 8 strikes two rays). Choose creatures in the cone.', confirmLabel: 'Cast Prismatic Spray', confirmIcon: 'fa-eye', onConfirm: h.handlePrismaticSprayConfirm, onSkip: h.handlePrismaticSpraySkip }),
    (h) => ({ guard: h.pendingHeroesFeast, title: "Heroes' Feast", icon: 'fa-champagne-glasses', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'You conjure a feast that benefits up to twelve creatures. Each target gains resistance to Poison damage, immunity to the Frightened and Poisoned conditions, and their Hit Point maximum increases by 2d10. These benefits last 24 hours.', confirmLabel: "Cast Heroes' Feast", onConfirm: h.handleHeroesFeastConfirm, onSkip: h.handleHeroesFeastSkip }),
    (h) => ({ guard: h.pendingBane, title: 'Bane', icon: 'fa-shield-halved', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'Curse up to three creatures of your choice that you can see within range. Affected creatures subtract 1d4 from attack rolls and saving throws.', confirmLabel: 'Cast Bane', onConfirm: h.handleBaneConfirm, onSkip: h.handleBaneSkip }),
    (h) => ({ guard: h.pendingBless, title: 'Bless', icon: 'fa-hands', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'You bless up to three creatures of your choice within range. Affected creatures add 1d4 to attack rolls and saving throws.', confirmLabel: 'Cast Bless', onConfirm: h.handleBlessConfirm, onSkip: h.handleBlessSkip }),
    (h) => ({ guard: h.pendingFaerieFire, title: 'Faerie Fire', icon: 'fa-fire', targets: creatureTargets, description: "Each creature in a 20-foot Cube within range must succeed on a Dexterity saving throw or be outlined in light for the duration. Affected creatures shed Dim Light in a 10-foot radius, can't benefit from the Invisible condition, and attack rolls against them have Advantage if the attacker can see them. Concentration, up to 1 minute.", confirmLabel: 'Cast Faerie Fire', confirmIcon: 'fa-fire', onConfirm: h.handleFaerieFireConfirm, onSkip: h.handleFaerieFireSkip }),
    (h) => ({ guard: h.pendingHolyAura, title: 'Holy Aura', icon: 'fa-sun', targets: creatureTargets, description: 'You emit an aura in a 30-foot Emanation. While in the aura, creatures of your choice have Advantage on all saving throws, and other creatures have Disadvantage on attack rolls against them. In addition, when a Fiend or an Undead hits an affected creature with a melee attack roll, the attacker must succeed on a Constitution saving throw or be Blinded until the end of its next turn.', confirmLabel: 'Cast Holy Aura', onConfirm: h.handleHolyAuraConfirm, onSkip: h.handleHolyAuraSkip }),
    (h) => ({ guard: h.pendingBeaconOfHope, title: 'Beacon of Hope', icon: 'fa-star-of-life', targets: creatureTargets, description: 'Choose any number of creatures within range. Targets gain advantage on WIS saving throws and death saves, and regain maximum HP when healed.', confirmLabel: 'Cast Beacon of Hope', onConfirm: h.handleBeaconOfHopeConfirm, onSkip: h.handleBeaconOfHopeSkip }),
    (h) => ({ guard: h.pendingSlow, title: 'Slow', icon: 'fa-clock', targets: creatureTargets, description: 'Choose a creature within range. The target must make a WIS saving throw or be affected by Slow: Speed halved, -2 AC penalty, disadvantage on DEX saves, no reactions, action or bonus action (not both), one attack max, 25% somatic spell failure chance. Repeats WIS save at end of each turn.', confirmLabel: 'Cast Slow', onConfirm: h.handleSlowConfirm, onSkip: h.handleSlowSkip }),
    (h) => ({ guard: h.pendingPassWithoutTrace, title: 'Pass Without Trace', icon: 'fa-ghost', targets: creatureTargets, description: "A veil of shadows and silence radiates from you, masking you and your companions from detection. Choose creatures within 30 feet of you. Each chosen creature has a +10 bonus to Dexterity (Stealth) checks and can't be tracked except by magical means.", confirmLabel: 'Cast Pass Without Trace', onConfirm: h.handlePassWithoutTraceConfirm, onSkip: h.handlePassWithoutTraceSkip }),
    // LANE WW1 (W-WALK sanction 2026-11-30): the Spells-tab Cast press is gated
    // by gateWindWalk (handled:true) — without this renderer the pending lands
    // in a store nothing reads and the cast vanishes silently. maxTargets rides
    // the DISK byte (10) through the pending (flowMaxTargets twin of the
    // CharActions host's ALLY_SELECTION_MODAL_SPECS Wind Walk entry).
    (h) => ({ guard: h.pendingWindWalk, title: 'Wind Walk', icon: 'fa-wind', targets: creatureTargets, maxTargets: flowMaxTargets, description: 'You and up to ten willing creatures you can see within range assume gaseous cloud forms for 8 hours (Fly Speed 300 feet). Choose the creatures to transform.', confirmLabel: 'Cast Wind Walk', onConfirm: h.handleWindWalkConfirm, onSkip: h.handleWindWalkSkip }),
    // ToggleBuff-family disclosure (owner ruling 2026-12-03): these two lanes
    // pay the slot at confirm (the shared createConfirmHandler seam pays before
    // the runner picks the toggle leg) and the handler's wasActive
    // branch only ENDS an active effect — the picker copy must disclose the
    // OFF leg BEFORE any spend. The buff name rides the pending's spellName
    // (the handler toggles action.name = pending.spellName), so the shared
    // recastToggleOffDisclosure leaf checks it directly. While inactive the
    // description is byte-unchanged (normal activation, normal pay).
    // wardCue (protection-blind pickers, backlog 2026-12-03 run AI): these
    // three ward-family pickers mark candidates already carrying a
    // Globe/AMF/Forcecage ward te — casting INTO an established ward is a
    // gated face the row must show before commit.
    (h) => ({ guard: h.pendingGlobe, title: 'Globe of Invulnerability', icon: 'fa-shield-halved', wardCue: true, targets: creatureTargets, description: (guard) => `Choose creatures within 10 feet to protect by the globe barrier. All creatures inside the barrier are protected from spells of 5th level or lower from outside the globe.${recastToggleOffDisclosure(h.playerStats?.name, guard?.spellName, h.campaignName)}`, confirmLabel: 'Activate Globe', onConfirm: h.handleGlobeConfirm, onSkip: h.handleGlobeSkip }),
    (h) => ({ guard: h.pendingAntimagicField, title: 'Antimagic Field', icon: 'fa-shield-halved', wardCue: true, targets: creatureTargets, description: (guard) => `Select all creatures within the 10-foot radius of the antimagic field. The caster is included by default. Only weapon attacks are allowed within the field — all magic and spells are suppressed.${recastToggleOffDisclosure(h.playerStats?.name, guard?.spellName, h.campaignName)}`, confirmLabel: 'Cast Antimagic Field', onConfirm: h.handleAntimagicFieldConfirm, onSkip: h.handleAntimagicFieldSkip }),
    // Forcecage area helper (owner shape "A: in-modal area helper", 2026-12-01
    // run D): the cube side comes from the CAST ROW's authored area_of_effect —
    // 5e {type:'cube', size:20} and 2024 {shape:'cage', size:'20 feet on a
    // side'} both parse to 20 (rules text: "A prison in the shape of a cage
    // can be up to 20 feet on a side"). Lazily computed inside the guard like
    // targets/description so an idle render never touches the pending; an
    // unparseable/absent area yields undefined → today's free roster pick.
    (h) => ({ guard: h.pendingForcecage, title: 'Forcecage', icon: 'fa-dungeon', wardCue: true, targets: creatureTargets, areaCubeFt: (guard) => authoredCubeSideFt(guard.spell?.area_of_effect), description: "Select the creatures completely inside the prison to trap. Trapped creatures can't leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. There is no repeat save — attempting teleportation or interplanar travel forces a CHA save (GM-adjudicated). Duration 1 hour (2024: Concentration, up to 1 hour).", confirmLabel: 'Cast Forcecage', onConfirm: h.handleForcecageConfirm, onSkip: h.handleForcecageSkip }),
    (h) => ({ guard: h.pendingStinkingCloud, title: 'Stinking Cloud', icon: 'fa-cloud', targets: creatureTargets, description: 'A 20-foot-radius sphere of yellow, nauseating gas appears. Each creature in the area must make a CON save or become Poisoned. The cloud is heavily obscured. Concentration, up to 1 minute. Expires on concentration loss, initiative roll, short rest, or long rest.', confirmLabel: 'Cast Stinking Cloud', onConfirm: h.handleStinkingCloudConfirm, onSkip: h.handleStinkingCloudSkip }),
    (h) => ({ guard: h.pendingConfusion, title: 'Confusion', icon: 'fa-circle-notch', targets: creatureTargets, description: 'A 10-foot-radius sphere of swirling chaos appears at a point within range. Each creature in the area must make a WIS save or become Confused: Incapacitated and its Speed is 0 (a confused creature is NOT Charmed). The GM adjudicates the confused creature\'s behavior each turn (1d10 at the start of each turn). End of turn: repeat WIS save (DC {dc}); success ends the spell. Concentration, up to 1 minute.', confirmLabel: 'Cast Confusion', confirmIcon: 'fa-circle-notch', onConfirm: h.handleConfusionConfirm, onSkip: h.handleConfusionSkip }),
    (h) => ({ guard: h.pendingWeb, title: 'Web', icon: 'fa-spider', targets: creatureTargets, description: 'A 20-foot cube of sticky webbing appears at a point within range. Each creature in the area must make a DEX save or become Restrained. The webs are difficult terrain and lightly obscured. Concentration, up to 1 hour. STR save each turn or remain Restrained. Restrained creatures can use action for STR (Athletics) check vs DC to break free.', confirmLabel: 'Cast Web', onConfirm: h.handleWebConfirm, onSkip: h.handleWebSkip }),
    // S136 (owner "WIRE IT" 2026-11-19 dispatch wiring): the grease zone-writer
    // chooser — gateGrease arms pendingGrease, confirm rides the
    // areaExecute('grease_area_save') spec (the web twin). Icon matches the
    // targetEffectDefinitions 'grease' registry entry (fa-oil-can).
    (h) => ({ guard: h.pendingGrease, title: 'Grease', icon: 'fa-oil-can', targets: creatureTargets, description: 'Slick grease covers the ground in a 10-foot square centered on a point within range and turns it into difficult terrain for the duration. Each creature standing in its area must succeed on a DEX save or fall Prone. A creature that enters the area or ends its turn there must also succeed on that save or fall Prone. Duration 1 minute.', confirmLabel: 'Cast Grease', onConfirm: h.handleGreaseConfirm, onSkip: h.handleGreaseSkip }),
    (h) => ({ guard: h.pendingAnimalFriendship, title: 'Animal Friendship', icon: 'fa-paw', targets: beastTargets, maxTargets: flowMaxTargets, description: 'This spell lets you convince a beast that you mean it no harm. Choose a beast that you can see within range. It must see and hear you. The target must succeed on a WIS saving throw or be charmed by you for the duration. If you or one of your allies deals damage to the target, the spell ends. You can target one additional Beast for each spell slot level above 1.', confirmLabel: 'Cast Animal Friendship', onConfirm: h.handleAnimalFriendshipConfirm, onSkip: h.handleAnimalFriendshipSkip }),
    (h) => ({ guard: h.pendingAuraOfLife, title: 'Aura of Life', icon: 'fa-heart-pulse', targets: creatureTargets, description: 'An aura radiates from you in a 30-foot Emanation. Choose all willing allies within the aura (you and your selected allies — no target limit). Each target gains resistance to necrotic damage, their hit point maximum can\'t be reduced, and they regain 1 HP at the start of their turn if they have 0 HP. Concentration, up to 10 minutes.', confirmLabel: 'Cast Aura of Life', onConfirm: h.handleAuraOfLifeConfirm, onSkip: h.handleAuraOfLifeSkip }),
    (h) => ({ guard: h.pendingAuraOfPurity, title: 'Aura of Purity', icon: 'fa-shield-halved', targets: creatureTargets, maxTargets: auraMaxTargets, description: (guard) => auraOfPurityPopupDescription(guard.spell), confirmLabel: 'Cast Aura of Purity', onConfirm: h.handleAuraOfPurityConfirm, onSkip: h.handleAuraOfPuritySkip }),
    (h) => ({ guard: h.pendingCircleOfPower, title: 'Circle of Power', icon: 'fa-shield-halved', targets: creatureTargets, maxTargets: auraMaxTargets, description: 'An aura radiates from you in a 30-foot Emanation. Choose up to 5 creatures within the aura (including yourself). Each target gains Advantage on saving throws against spells and other magical effects, and takes no damage on a successful save against effects that allow half damage. Concentration, up to 10 minutes.', confirmLabel: 'Cast Circle of Power', onConfirm: h.handleCircleOfPowerConfirm, onSkip: h.handleCircleOfPowerSkip }),
    (h) => ({ guard: h.pendingCompulsion, title: 'Compulsion', icon: 'fa-people-arrows', targets: creatureTargets, description: 'Choose creatures within 30 feet. Each target must make a WIS saving throw or become Charmed. As a bonus action on each of its turns, the charmed creature must use its movement to travel to the nearest space that is furthest away from you. Concentration, up to 1 minute. Expires on concentration loss, initiative roll, short rest, or long rest.', confirmLabel: 'Cast Compulsion', onConfirm: h.handleCompulsionConfirm, onSkip: h.handleCompulsionSkip }),
    (h) => ({ guard: h.pendingSleetStorm, title: 'Sleet Storm', icon: 'fa-snowflake', targets: creatureTargets, description: 'Sleet falls in a 40-foot-tall, 20-foot-radius Cylinder within range. The area is Heavily Obscured. When a creature enters the Cylinder for the first time on a turn or starts its turn there, it must succeed on a DEX saving throw or have the Prone condition and lose Concentration. Concentration, up to 1 minute.', confirmLabel: 'Cast Sleet Storm', confirmIcon: 'fa-snowflake', onConfirm: h.handleSleetStormConfirm, onSkip: h.handleSleetStormSkip }),
];

const CreatureTargetPopups = function CreatureTargetPopups(props) {
    const {
        playerStats,
        campaignName,
        flowTruePolymorph,
        pendingShapechange,
        handleShapechangeSkip,
        handleTruePolymorphPathSelect,
        handleTruePolymorphSkip,
    } = props;
    // The char-sheet shared popup lane (DiceRollContext.Provider wraps the whole
    // sheet tree — CharSheet.modals.jsx renderPopup renders the automation_info
    // face), the same setter CharSpells.jsx itself feeds the spell flow.
    const { setPopupHtml } = useDiceRollPopup();

    const handleShapechangeConfirm = async (form) => {
        // SP-103: recast while transformed is a free RAW form change — no slot spend.
        const isFormChange = !!getCombatSummary(campaignName)?.creatures?.find(c => c.name === playerStats.name)?.shapechangeOriginal;
        const isCantrip = pendingShapechange.spell.level === 0;
        if (!isCantrip && !isFormChange) {
            const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, pendingShapechange.spell.name, pendingShapechange.spell.level, playerStats, campaignName);
            const isUpcast = pendingShapechange.spell.isUpcast;
            const upcastLevel = pendingShapechange.spell.upcastLevel;
            await prepareSpellCast(pendingShapechange.spell, {}, {
                playerName: playerStats.name,
                playerStats,
                campaignName,
                isUpcast,
                upcastLevel,
                freeCastAuthorized,
            });
        }
        // Q14 (:1123 sibling extension of the #696/#813 idiom, owner ruling
        // 2026-12-19): the service's {ok:false} settles must SURFACE — the
        // transform stays unexecuted and the player learns why. Two refusal
        // reasons, copy byte-identical with the CharSheet.jsx landed twin:
        // not_shapechanged (a form change at a caster that is not transformed —
        // never the combat claim over that cause) and no_target (the shared
        // not-in-combat copy — the self-target caster missing from the
        // initiative tracker refuses here).
        const result = await confirmShapechangeTransform({
            targetName: playerStats.name,
            form,
            casterName: playerStats.name,
            spell: pendingShapechange.spell,
            spellLevel: pendingShapechange.spellLevel,
            playerStats,
            campaignName,
            formChange: isFormChange,
        });
        if (!result.ok) {
            setPopupHtml({
                type: 'automation_info',
                name: 'Shapechange',
                description: result.reason === 'not_shapechanged'
                    ? `${playerStats.name} is not transformed — the form change was not applied. Cast Shapechange on them first.`
                    : `${playerStats.name} is not in combat — the transformation was not applied. Add them to the initiative tracker first.`,
            });
        }
        // B3-4 lifecycle (shapechange-chooser-teardown): the confirm seam is
        // TERMINAL — the transform attempt has settled (accepted, or refused
        // with the popup above as the transport), so tear the chooser down:
        // the flow's handleShapechangeSkip clears the armed 'shapechange'
        // pending (the same seam cancel/Escape routes through). A THROWN step
        // above leaves the pending armed — the modal's Escape lane stays the
        // cancel seam for a retry (the #510–#512 reject law).
        handleShapechangeSkip();
    };

    return (
        <>
            {CREATURE_POPUP_RENDERERS.map((build) => renderCreaturePopup(build(props), props))}
            {pendingShapechange && (
                <PolymorphSelectionModal
                    playerStats={playerStats}
                    maxCR={playerStats.level}
                    campaignName={campaignName}
                    title="Shapechange"
                    icon="fa-paw"
                    actionLabel="Shapechange"
                    allowAnyCreature={true}
                    excludeTypes={['construct', 'undead']}
                    onConfirm={handleShapechangeConfirm}
                    onCancel={handleShapechangeSkip}
                />
            )}
            {ANIMAL_SHAPES_RENDERERS.map((build) => renderCreaturePopup(build(props), props))}
            {flowTruePolymorph && !flowTruePolymorph.path && (
                <TruePolymorphPathModal
                    onConfirm={handleTruePolymorphPathSelect}
                    onCancel={handleTruePolymorphSkip}
                />
            )}
            {LATE_CREATURE_POPUP_RENDERERS.map((build) => renderCreaturePopup(build(props), props))}
        </>
    );
};

export default CreatureTargetPopups;
