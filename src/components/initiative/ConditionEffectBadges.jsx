import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js'
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { resolveBarkskinAcFloor } from '../../hooks/combat/targetAcComputation.js'
import { writeTargetEffectsBucket, resolveTeTarget, warnUnresolvedTeRow } from '../../services/combat/conditions/targetEffectsBucket.js'
import { EFFECT_DESCRIPTIONS } from '../../services/combat/conditions/effectDescriptions.js'
import { getEffectDefinition, getEffectAdvisory } from '../../services/combat/conditions/targetEffectDefinitions.js'
import { resolveEffectTone, conditionLabel } from '../../services/combat/conditions/conditionDisplay.js'
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js'
import { creatureHasHideGrantHiddenTe, removeHideStealthMarker } from '../../services/combat/conditions/hiddenRevealService.js'
import { manualEndHpMaxReduce } from '../../services/rules/features/hpMaxReduceManualEnd.js'
import { hasRepeatSaveMarker, dispatchGatedRepeatSaveClick, BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER } from '../../services/rules/features/blindnessDeafnessService.js'
import { is2024 } from '../../services/rules/rules-helpers.js'
import { HOLD_REPEAT_SAVE_MARKER } from '../../services/automation/handlers/spells/holdMonsterHandler.js'
// 4.1 (#952 scope addition): the escape-payload derivation point — the te
// row's own conditions stamp, the ONE source the escape text, the
// condition-removed rows and this badge's onClick all read (lives in the
// escape lane that consumes the same stamp; no import cycle — the handler
// module imports no component).
import { teStampedConditions } from './createRollConditionSaveHandler.js'
import CreatureBadge from '../common/CreatureBadge.jsx'

function getEffectDescription(label) {
    if (EFFECT_DESCRIPTIONS[label]) return EFFECT_DESCRIPTIONS[label]
    if (label.startsWith('Speed -')) return 'Speed is reduced by the amount shown.'
    if (label.startsWith('+') && label.includes('to hit')) return 'Attackers gain the shown bonus to hit this creature.'
    return label
}

function removeConditionByKey(creatureName, conditionKey, campaignName) {
    const conditions = getRuntimeValue(creatureName, 'activeConditions') || []
    const filtered = conditions.filter(c => String(c).toLowerCase() !== conditionKey.toLowerCase())
    setRuntimeValue(creatureName, 'activeConditions', filtered, campaignName)
}

// Drain-to-evict lives in the shared writeTargetEffectsBucket
// (services/combat/conditions/targetEffectsBucket.js — backlog 2026-12-01 run H:
// ONE canonical writer for the campaign targetEffects bucket).

// Row→subject resolution is ONE shared helper (resolveTeTarget, conditions/
// targetEffectsBucket.js): scalar target, array target (first entry), or a
// targetName-only row — so a hand-seeded `targetName` row renders its badge
// and its ×-removal matches the same row (backlog 2026-12-01 run H).

function removeTargetEffect(targetName, effectType, campaignName) {
    const existingEffects = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = existingEffects.filter(te => !(resolveTeTarget(te) === targetName && te.effect === effectType))
    writeTargetEffectsBucket(filtered, campaignName)
}

function removeTargetEffectsByTypes(targetName, effectTypes, campaignName) {
    const existingEffects = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = existingEffects.filter(te => !(resolveTeTarget(te) === targetName && effectTypes.includes(te.effect)))
    writeTargetEffectsBucket(filtered, campaignName)
}

function removeBuffsByTypes(creatureName, buffEffects, campaignName) {
    const buffs = getRuntimeValue(creatureName, 'activeBuffs', campaignName) || []
    const filtered = buffs.filter(b => !buffEffects.includes(b.effect))
    setRuntimeValue(creatureName, 'activeBuffs', filtered, campaignName)
}

// Semantic-tone fold lives in conditionDisplay.js (shared with the map
// token indicators) — moved out verbatim so tracker and map agree.

// Single spec-finder for the whole table (the old findResolved twin is folded
// in — both now ride the shared resolveTeTarget shape tolerance).
const findDirect = (ctx, effect) => (ctx.targetEffects || []).find(te => te.effect === effect && resolveTeTarget(te) === ctx.creatureName)

function buildAttackAdvantageBadge(ctx) {
    const reasons = ctx.effects.attackAdvantageReasons || []
    const reasonText = reasons.length > 0 ? reasons.join(', ') : ''
    const buffTypes = []
    if (ctx.hasVowBuff || reasons.includes('Vow of Enmity')) buffTypes.push('vow_of_enmity')
    if (ctx.hasAdvAndSavesBuff || reasons.includes('Zealous Presence')) buffTypes.push('advantage_attacks_and_saves')
    const teTypes = ['advantage_attacks', 'foresight', 'next_attack_advantage', 'clairvoyant_combatant']
    return { label: 'Adv', cls: 'effect-buff', icon: 'fa-arrow-up', removable: true, removeAction: 'remove_derived', effectTypes: [...teTypes, ...buffTypes], tooltip: `Advantage on attack rolls${reasonText ? ' (' + reasonText + ')' : ''}` }
}

function buildTargetAdvantageBadge(ctx) {
    const reasons = ctx.effects.targetAdvantageReasons || []
    const reasonText = reasons.length > 0 ? ` (${reasons.join(', ')})` : ''
    const teTypes = ['reckless_attack', 'clairvoyant_combatant', 'crusher_enhanced_critical', 'distracting_strike_advantage', 'faerie_fire']
    return { label: 'Adv vs', cls: 'effect-debuff', icon: 'fa-arrow-up', removable: true, removeAction: 'remove_derived', effectTypes: teTypes, tooltip: `Attackers have advantage on attack rolls against this creature${reasonText}` }
}

function buildSaveAdvantageBadge(ctx) {
    const reasons = (ctx.effects.saveAdvantageReasons || []).length > 0 ? ctx.effects.saveAdvantageReasons.join(', ') : 'Advantage on saving throws'
    const teTypes = ['advantage_saves', 'foresight']
    const buffTypes = []
    if (ctx.hasAdvAndSavesBuff || reasons.includes('Zealous Presence')) buffTypes.push('advantage_attacks_and_saves')
    if (reasons.includes('Vow of Enmity')) buffTypes.push('vow_of_enmity')
    return { label: 'Adv Save', cls: 'effect-buff', icon: 'fa-shield-halved', removable: true, removeAction: 'remove_derived', effectTypes: [...teTypes, ...buffTypes], tooltip: `Advantage on saving throws${reasons !== 'Advantage on saving throws' ? ' (' + reasons + ')' : ''}` }
}

function buildAbilityCheckDisadvBadge(ctx) {
    const abilityNames = ctx.effects.abilityCheckDisadvantageAbilities.map(a => a.substring(0, 3).toLowerCase()).join(', ')
    return { label: `Check Disadv (${abilityNames})`, cls: 'effect-debuff', icon: 'fa-shield', removable: true, removeAction: 'target_effect', effectType: 'hex_ability_check_disadvantage' }
}

function buildAbilityCheckAdvantageBadge(ctx) {
    const abilityNames = ctx.effects.abilityCheckAdvantageAbilities.map(a => a.substring(0, 3).toLowerCase()).join(', ')
    return { label: `Adv Check (${abilityNames})`, cls: 'effect-buff', icon: 'fa-hand', removable: true, removeAction: 'target_effect', effectType: 'enhance_ability' }
}

function buildAbilityCheckAdvantageAllBadge(ctx) {
    const reasons = ctx.effects.abilityCheckAdvantageReasons || []
    // #829: emit bare reasons — the tooltip assembler owns the parens
    // (same contract as buildAttackAdvantageBadge:64 and buildSaveAdvantageBadge:80).
    const reasonText = reasons.length > 0 ? reasons.join(', ') : ''
    return { label: 'Adv Check', cls: 'effect-buff', icon: 'fa-hand', removable: true, removeAction: 'target_effect', effectType: 'advantage_abilities', tooltip: `Advantage on all ability checks${reasonText ? ' (' + reasonText + ')' : ''}` }
}

// Owner ruling 4.7(a)/(c) (2026-12-21): the 'No OA' badge is the
// DEFENDER-SIDE OA denial face — the `noOpportunityAttacks` boolean field on
// the rider row (Open Hand Technique Addle both editions; Improved Brutal
// Strike Staggering Blow). The SAME strict predicate the OA engine enforces
// at the block-check (opportunityTrigger.defenderBlockedReason — display
// matches enforcement, no lie in either direction). The mover-side
// `no_opportunity_attacks` (Disengage family) row no longer maps here — a
// Disengaging creature must not render this badge; it renders through the
// registry generic path with the definition's own honest copy ("movement
// doesn't provoke … does not prevent the creature from making its own
// Opportunity Attacks").
function buildNoOABadge(ctx) {
    const carriers = (ctx.targetEffects || []).filter(te =>
        resolveTeTarget(te) === ctx.creatureName && te.noOpportunityAttacks === true)
    const noOASources = [...new Set(carriers.map(te => te.source).filter(Boolean))]
    return { label: 'No OA', cls: 'effect-debuff', icon: 'fa-ban', removable: true, removeAction: 'remove_oa_denial', tooltip: noOASources.length > 0 ? `No Opportunity Attacks (from ${noOASources.join(', ')})` : undefined }
}

function buildSaveDisadvBadge(ctx) {
    const reasons = (ctx.effects.saveDisadvantage || []).length > 0 ? ` (${ctx.effects.saveDisadvantage.join(', ')})` : ''
    return { label: `Save Disadv${reasons}`, cls: 'effect-debuff', icon: 'fa-shield', removable: true, removeAction: 'target_effect', effectType: 'hex_save_disadvantage' }
}

function buildDisadvNextAttackBadge(ctx) {
    const def = getEffectDefinition('disadvantage_next_attack')
    return { label: def.label, cls: 'effect-debuff', icon: def.icon, removable: true, removeAction: 'target_effect', effectType: 'disadvantage_next_attack', tooltip: `Disadvantage on its next attack roll (from ${ctx.te.source || 'unknown'})` }
}

function buildPerceptionDisadvBadge(ctx) {
    const def = getEffectDefinition('disadvantage_perception_checks')
    return { label: def.label, cls: 'effect-debuff', icon: def.icon, removable: true, removeAction: 'target_effect', effectType: 'disadvantage_perception_checks', tooltip: `Disadvantage on Wisdom (Perception) checks (from ${ctx.te.source || 'unknown'})` }
}

function buildPassWithoutTraceBadge(ctx) {
    const def = getEffectDefinition('pass_without_trace_bonus')
    return { label: def.label, cls: 'effect-buff', icon: def.icon, removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'pass_without_trace_bonus', tooltip: `Pass Without Trace from ${ctx.te.source || 'unknown'}: +10 bonus to Dexterity (Stealth) checks and leaves no tracks (Concentration, up to 1 hour)` }
}

function buildBaneBadge(ctx) {
    const casterName = ctx.te?.source || 'unknown'
    const displayLabel = ctx.te?.displayLabel || 'Bane'
    const isSelf = casterName === ctx.creatureName
    return { label: displayLabel, cls: isSelf ? 'effect-buff' : 'effect-debuff', icon: 'fa-shield-halved', removable: true, removeAction: 'target_effect', effectType: 'bane_penalty', tooltip: `${displayLabel} from ${casterName}: -1d4 on attack rolls and saving throws` }
}

// fixpass B6-4 idiom mirror (owner ruling W-COND-OA #9b): the Hold lane marks
// its OWN condition meta (activeConditionMeta.paralyzed.holdRepeatSave —
// holdMonsterHandler owns the constant, single source), so this face family
// must recognize it beside the B/D 'repeatSave' marker or a marked save
// dispatched from a TE-badge reroll face bypasses the landed cadence gate.
// SAME SHAPE as the service's hasRepeatSaveMarker (case-insensitive condition
// lookup, null-safe read).
function hasHoldRepeatSaveMarker(conditionMeta, conditionKey) {
    const meta = conditionMeta?.[String(conditionKey ?? '').toLowerCase()]
    return !!(meta && typeof meta === 'object' && meta[HOLD_REPEAT_SAVE_MARKER])
}

// B6-4 consistency (owner ruling W-COND-OA #9b — "extend marker recognition"):
// the TE-badge reroll faces are the THIRD repeat-save dispatch family — the two
// condition-badge faces (CreatureCard.ConditionBadgeRow / CharConditions) ride
// dispatchGatedRepeatSaveClick; this family recognized NO repeat-save marker
// at all (pre-existing, whole face family). A save whose condition key carries
// a repeat-save marker (B/D 'repeatSave' OR Hold 'holdRepeatSave') routes
// through the SAME landed gate — active-turn check + once-per-turn round latch
// + honest refusal row, featureName DERIVED from the gating marker (the B6-4
// derivation idiom; an incomplete marker ⇒ undefined ⇒ the service refuses the
// click loudly, never a fabricated name). An unmarked save keeps its raw
// dispatch byte-identical.
function dispatchBadgeRepeatSave(ctx, save) {
    const meta = ctx.creatureName && ctx.campaignName
        ? getRuntimeValue(ctx.creatureName, 'activeConditionMeta', ctx.campaignName)
        : null
    if (!hasRepeatSaveMarker(meta, save.key) && !hasHoldRepeatSaveMarker(meta, save.key)) {
        ctx.onRollConditionSave(ctx.creatureName, save)
        return
    }
    const metaEntry = meta?.[String(save.key ?? '').toLowerCase()]
    const featureName = metaEntry?.[BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]?.featureName
        ?? metaEntry?.[HOLD_REPEAT_SAVE_MARKER]?.featureName
    dispatchGatedRepeatSaveClick({
        creatureName: ctx.creatureName,
        conditionKey: save.key,
        campaignName: ctx.campaignName,
        featureName,
        dispatch: () => ctx.onRollConditionSave(ctx.creatureName, save),
    })
}

// F18 (Class A no-fallback fleet sweep, 2026-12-21): a te row's spell DC is
// CASTER-derived — no rules-honest 0 exists (a DC-0 spell doesn't exist), so
// the display-side `|| 0` default this family carried FABRICATED a false
// "DC 0" tooltip claim AND dispatched a DC-0 save (a guaranteed auto-success:
// the conditions-lane bug the owner closed with the 2026-11-09 "no DC, no
// roll" click gate — CreatureCard.noDcBadgeClick.test.jsx). ONE normalizer
// for the whole te-DC badge family: absent/zero dc → null + a loud error
// (builder name + te key); each caller then OMITS the DC claim and the
// save-reroll affordance (the buildForcecageBadge conditional + the #952
// escapeKey honest-refusal idioms). The family's documented exception is
// buildMazeBadge: the Maze escape check is a BOOK-AUTHORED DC 20
// (public/data/spells.json: "it makes a DC 20 Intelligence check"), so its
// `|| 20` is a rules-honest floor (ruling 1.5 ratify-stay), never a default.
function resolveTeSaveDc(ctx, builderName) {
    const dc = ctx.te?.dc || null
    if (dc === null) {
        console.error(`${builderName}: te '${ctx.te?.effect}' carries no dc — honest absent-DC display: no DC claim in the tooltip, no save-reroll affordance (no DC, no roll — owner ruling 2026-11-09).`)
    }
    return dc
}

function buildEnfeebleBadge(ctx) {
    const rayDc = resolveTeSaveDc(ctx, 'buildEnfeebleBadge')
    return { label: 'Enfeeblement', cls: 'effect-debuff', icon: 'fa-hand', removable: true, removeAction: 'target_effect', effectType: 'ray_of_enfeeble_debuff', onClick: ctx.onRollConditionSave && rayDc !== null ? () => dispatchBadgeRepeatSave(ctx, { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: rayDc, ability: 'con' }) : undefined, tooltip: `Ray of Enfeeblement from ${ctx.te?.source || 'unknown'}: -1d8 to damage rolls, Disadvantage on STR checks.${rayDc !== null ? ` Click to reroll the CON save (DC ${rayDc}); a success ends the spell.` : ''}` }
}

// fixpass#1279 (S251 F6): the 2014 attack face's badge — the sibling of
// buildEnfeebleBadge above for the half-damage te (#1276's stamp; PHB p.269
// "the target deals only half damage with weapon attacks that use Strength").
// Same repeat-save dispatch shape (the book's end-of-turn CON save ends the
// spell on success — the same semantics both faces, #1279 F2), 2014 rider copy
// (never the 2024 "-1d8 / Disadvantage" text). The label carries the
// (Half Damage) qualifier (the registry-label convention — unique accessible
// name beside the 2024 sibling's 'Enfeeblement', dedupe-safe if both faces
// ever stand on one creature).
function buildEnfeebleHalfDamageBadge(ctx) {
    const rayDc = resolveTeSaveDc(ctx, 'buildEnfeebleHalfDamageBadge')
    return { label: 'Enfeeblement (Half Damage)', cls: 'effect-debuff', icon: 'fa-hand', removable: true, removeAction: 'target_effect', effectType: 'ray_of_enfeeble_half_damage', onClick: ctx.onRollConditionSave && rayDc !== null ? () => dispatchBadgeRepeatSave(ctx, { key: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', dc: rayDc, ability: 'con' }) : undefined, tooltip: `Ray of Enfeeblement from ${ctx.te?.source || 'unknown'}: deals only half damage with weapon attacks that use Strength.${rayDc !== null ? ` Click to reroll the CON save (DC ${rayDc}); a success ends the spell.` : ''}` }
}

// fixpass #1025 (adjudication cluster #19, book-first 2026-12-21): the spell
// imposes NO saving throw in EITHER edition — PHB'14 p.270 / PHB'24 p.310
// (D&D Beyond "Attack/Save: None" ×2) — its book benefit is poison-ENDING +
// advantage vs poison-related saves + poison resistance (never immunity). The
// former poisoned-CON-reroll affordance modeled a save this spell never
// imposes and is RETIRED: the badge is click-inert (the W17=A Forcecage
// shape — its × removal stays live), and its te row is legitimately dc-less
// (the registry itself declares fields:['source'] — no dc). The #968 gate
// (resolveTeSaveDc + the canDispatchConditionSave seam) stays live for the
// four save-reroll faces (Enfeeble / Otto's / Tasha's / Confusion); a dc-less
// PFP row is the book's honest shape, NOT a defect face, so NO
// resolveTeSaveDc error fires here (erroring on every render would be noise
// for a non-defect state). Copy is EDITION-AWARE per the #952 Otto's-badge
// precedent: the CASTER's rules field through the canonical is2024 reader
// (rules-absent defaults 5e). Book-verified wording per edition:
//   5e (PHB'14 p.270): "If it is poisoned, you neutralize the poison…
//     advantage on saving throws against being poisoned, and… resistance to
//     poison damage."
//   2024 (PHB'24 p.310): "…end the Poisoned condition on it… Advantage on
//     saving throws to avoid or end the Poisoned condition… Resistance to
//     Poison damage." (Concentration: No)
// The prior tooltip's "Concentration" claim was false in BOTH editions
// (duration 1 hour, no concentration — the handler's SP-095 note agrees);
// it is replaced with the book's duration truth.
function buildProtectionFromPoisonBadge(ctx) {
    const caster = (ctx.characters || []).find(c => c.name === ctx.te.source)
    const effectCopy = is2024(caster)
        ? 'Ends the Poisoned condition. Advantage on saving throws to avoid or end the Poisoned condition. Resistance to Poison damage.'
        : 'Neutralizes the poison afflicting it. Advantage on saving throws against being poisoned. Resistance to poison damage.'
    return { label: 'Protection from Poison', cls: 'effect-buff', icon: 'fa-shield-halved', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'protection_from_poison', tooltip: `Protection from Poison from ${ctx.te.source || 'unknown'}: ${effectCopy} Duration 1 hour, no concentration.` }
}

function buildOttoDanceBadge(ctx) {
    const danceDc = resolveTeSaveDc(ctx, 'buildOttoDanceBadge')
    // #952 (owner ruling 4.2, 2026-12-21): edition-aware copy — the C9/
    // barkskin idiom (resolveBarkskinAcFloor): the CASTER's rules field, the
    // te's source → the characters roster, read through the canonical is2024
    // reader (rules-absent defaults 5e — the same routing otosDanceHandler
    // fix#37 uses for this spell). The 5e face grants NO Charmed (no initial
    // save, speed_zero only); the 2024 face grants Charmed after the initial
    // WIS save (PHB'24 p.303). Display copy only — the onClick escape payload
    // derives from the te's own conditions stamp (the adjacent 4.1 block below
    // carries the current truth).
    const caster = (ctx.characters || []).find(c => c.name === ctx.te.source)
    const effectCopy = is2024(caster)
        ? 'Charmed, Speed 0, Disadvantage on Dexterity saving throws and attack rolls'
        : 'Speed 0, Disadvantage on Dexterity saving throws and attack rolls'
    // 4.1 (owner ruling 2026-12-21, #952 scope addition): the escape payload
    // DERIVES from the te's own conditions stamp — the condition the target
    // ACTUALLY had. The 5e face stamps ['speed_zero'] ⇒ the save dispatches
    // against Speed 0 (never a false Charmed claim); the 2024 face stamps
    // ['charmed','speed_zero'] ⇒ Charmed (byte-identical to the prior
    // payload). A row stamped WITHOUT conditions yields NO click affordance
    // (honest refusal — the badge still renders its tooltip + GM × removal).
    const escapeKey = teStampedConditions(ctx.te)[0]
    return { label: "Otto's Irresistible Dance", cls: 'effect-debuff', icon: 'fa-music', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'ottos_irresistible_dance', onClick: ctx.onRollConditionSave && escapeKey && danceDc !== null ? () => dispatchBadgeRepeatSave(ctx, { key: escapeKey, label: conditionLabel(escapeKey), dc: danceDc, ability: 'wis' }) : undefined, tooltip: `Otto's Irresistible Dance from ${ctx.te.source || 'unknown'}: ${effectCopy}.${danceDc !== null ? ` Click to reroll the WIS save (DC ${danceDc}); a success ends the spell.` : ''}` }
}

function buildTashasLaughterBadge(ctx) {
    const laughterDc = resolveTeSaveDc(ctx, 'buildTashasLaughterBadge')
    return { label: "Tasha's Hideous Laughter", cls: 'effect-debuff', icon: 'fa-music', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'tashas_hideous_laughter', onClick: ctx.onRollConditionSave && laughterDc !== null ? () => dispatchBadgeRepeatSave(ctx, { key: 'prone', label: 'Prone', dc: laughterDc, ability: 'wis' }) : undefined, tooltip: `Tasha's Hideous Laughter from ${ctx.te.source || 'unknown'}: Prone and Incapacitated.${laughterDc !== null ? ` Click to reroll the WIS save (DC ${laughterDc}); a success ends the spell.` : ''}` }
}

function buildMazeBadge(ctx) {
    const mazeDc = ctx.te.dc || 20
    return { label: 'Mazed', cls: 'effect-debuff', icon: 'fa-dungeon', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'maze', onClick: ctx.onRollConditionSave ? () => dispatchBadgeRepeatSave(ctx, { key: 'incapacitated', label: 'Incapacitated', dc: mazeDc, ability: 'int' }) : undefined, tooltip: `Mazed by ${ctx.te.source || 'unknown'}: Incapacitated in a labyrinthine demiplane. No one can attack or be attacked. On its turn the creature can use its action to Study — a DC ${mazeDc} INT (Investigation) check — to try to escape; the maze also ends when the caster's concentration ends or the 10-minute duration expires. Click to take that check.` }
}

function buildConfusionBadge(ctx) {
    const confusionDc = resolveTeSaveDc(ctx, 'buildConfusionBadge')
    return { label: 'Confused', cls: 'effect-debuff', icon: 'fa-circle-notch', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'confusion', onClick: ctx.onRollConditionSave && confusionDc !== null ? () => dispatchBadgeRepeatSave(ctx, { key: 'confused', label: 'Confused', dc: confusionDc, ability: 'wis' }) : undefined, tooltip: `Confused by ${ctx.te.source || 'unknown'}: Incapacitated and Speed 0 (owner ruling 4.3 — a confused creature is NOT Charmed). The GM adjudicates behavior each turn (at start of turn roll 1d10: 1=move random direction; 2-6=does nothing; 7-8=Attack action vs random creature within reach; 9-10=chooses behavior). End of turn, repeats WIS save${confusionDc !== null ? ` (DC ${confusionDc})` : ''}; success ends the spell.${confusionDc !== null ? ' Click to roll the WIS save.' : ''}` }
}

function buildForcecageBadge(ctx) {
    // W17=A (owner ruling 2026-11-30): no click affordance — Forcecage grants
    // NO repeat Cha save. The badge is informational; the GM × is the manual
    // ender (same shape as the Imprisoned badge). The book escape is a CHA save
    // only when a trapped creature ATTEMPTS teleportation/interplanar travel
    // (GM-adjudicated — teleport-attempt lane is a NEW QUEUE, unmodelled).
    return { label: 'Forcecaged', cls: 'effect-debuff', icon: 'fa-dungeon', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'forcecage', tooltip: `Trapped in a Forcecage from ${ctx.te.source || 'unknown'}: can't leave by nonmagical means, and no attack, spell, or effect can pass between inside and outside the prison. No repeat save — a trapped creature only escapes by attempting teleportation or interplanar travel (a CHA save ${ctx.te.dc ? `DC ${ctx.te.dc} ` : ''}on the attempt; the cage also extends into the Ethereal Plane, blocking ethereal travel), by breaking the bars (GM-adjudicated), or when the duration expires${ctx.te.concentration ? " or the caster's concentration ends" : ''}.` }
}

function buildImprisonmentBadge(ctx) {
    // fixpass#1205 S133 (item-29=A): the tooltip interpolates the te row's
    // STAMPED prisonType VERBATIM — the write-side guard (imprisonmentHandler
    // handle()) stamps the authored options[0] or refuses, so a present face is
    // always the source's own value. An ABSENT face claims NOTHING (the Aura of
    // Purity #905 idiom — "a badge whose enforcement stores are gone claims
    // nothing"): the retired `|| 'Slumber'` tail fabricated a prison type no
    // source ever wrote — the 2024 disk row authors options[0]='Burial' and
    // Slumber is 5th of 5, never the default.
    const base = `Imprisoned by ${ctx.te.source || 'unknown'}`
    const duration = ctx.te.duration || 'Until dispelled'
    return { label: 'Imprisoned', cls: 'effect-debuff', icon: 'fa-dungeon', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'imprisonment', tooltip: ctx.te.prisonType ? `${base}: ${ctx.te.prisonType}. ${duration}` : `${base}. ${duration}` }
}

const BADGE_SPECS = [
    {
        guard: ctx => ctx.creatureName && ctx.campaignName && (getRuntimeValue(ctx.creatureName, 'stealthAttackCost', ctx.campaignName) ?? 0) > 0,
        build: () => ({ label: 'Stealth Attack', cls: 'effect-neutral', icon: 'fa-eye-slash', removable: true, removeAction: 'stealth_attack' }),
    },
    // MA-1012: Ice Devil Ice Spear Frozen Grip composite te badge. Sits
    // BEFORE the speed_reduction accumulator guard so dedupeByLabel keeps
    // this spec's remove key ('frozen_grip' — the standing te); the
    // guard below still serves standalone speed_reduction te (MA-0995).
    // B5-13 census (fixpass#1245): the `|| 10` tails are KEPT — the
    // consumer-side twin of the fold tail #1241 ruled RULES-DEFINED. The sole
    // valueless-row producer is the hit_target_effect passthrough (the
    // valueless-by-design lane — applyHitClauseTargetEffect writes
    // {duration, ability?}, no value; monsters.json:38410 Ice Devil Ice
    // Spear — the book fixes "its Speed decreases by 10 feet"), and the
    // GM-add lane always authors a numeric value (registry prefill 10). The
    // tail can only fire on the book-correct 10 — guarding it would refuse
    // the book-correct −10 ft (the fold-side keep's reasoning, verbatim).
    {
        find: ctx => findDirect(ctx, 'frozen_grip'),
        build: ctx => ({ label: `Speed -${ctx.te.value || 10}`, cls: 'effect-debuff', icon: 'fa-snowflake', removable: true, removeAction: 'target_effect', effectType: 'frozen_grip', tooltip: `Frozen Grip by ${ctx.te.source || 'unknown'}: Speed reduced by ${ctx.te.value || 10} ft and no Reactions until the end of the next turn; no Bonus Action, and it can move or take one action, not both (GM-enforced)` }),
    },
    {
        guard: ctx => ctx.effects.speedReduction,
        build: ctx => ({ label: ctx.effects.speedReduction >= 1000 ? 'Speed 0' : `Speed -${ctx.effects.speedReduction}`, cls: 'effect-debuff', icon: 'fa-minus', removable: true, removeAction: 'target_effect', effectType: 'speed_reduction' }),
    },
    // MA-0073: Scorching Sands failed-save speed_half te badge.
    {
        find: ctx => findDirect(ctx, 'speed_half'),
        build: ctx => ({ label: 'Speed Halved', cls: 'effect-debuff', icon: 'fa-gauge-high', removable: true, removeAction: 'target_effect', effectType: 'speed_half', tooltip: `Speed halved by ${ctx.te.source || 'unknown'} until the end of the next turn` }),
    },
    // MA-0115: Noxious Miasma failed-save ac_penalty te badge.
    // B5-13 consumer-side guard (fixpass#1245 — the badge-lane sibling of
    // fixpass#1241's fold guard): the badge reads the RAW te row (findDirect),
    // so a corrupt valueless row bypasses the fold's refusal and the retired
    // `|| 2` tail would FABRICATE an "AC −2" claim for a row the fold refuses
    // to enforce (display/enforcement inconsistency). Producer census: every
    // live producer authors the value — grantAcPenaltyClause (saveProcessing +
    // SaveAttackAoeModal) parses the −N from the save_effect book text, and
    // the GM-add lane always writes a numeric value (registry prefill 2; a
    // cleared input lands 0, which the fold guard also refuses) — and no
    // monster hit_target_effect row exists, so a valueless row is corrupt-
    // only. Validate-first with the SAME predicate as the fold guard: refuse
    // LOUDLY and let the row fall through to the generic registry badge
    // (honest copy + × removal — the 4.7(a) mover-side shape). build then
    // reads te.value verbatim; find guarantees a valid authored positive number.
    {
        find: ctx => {
            const te = findDirect(ctx, 'ac_penalty')
            if (te && (!Number.isFinite(te.value) || te.value <= 0)) {
                console.error(`[ConditionEffectBadges] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13, consumer-side sibling of the fold guard):`, te.value)
                return undefined
            }
            return te
        },
        build: ctx => ({ label: `AC \u2212${ctx.te.value}`, cls: 'effect-debuff', icon: 'fa-shield-halved', removable: true, removeAction: 'target_effect', effectType: 'ac_penalty', tooltip: `AC reduced by ${ctx.te.value} by ${ctx.te.source || 'unknown'} until the end of the next turn` }),
    },
    // MA-1451: Shadow Draining Swipe numeric ability-score drain te badge —
    // states the live drained score ledger (te.score) on the victim card.
    {
        find: ctx => findDirect(ctx, 'ability_score_drain'),
        build: ctx => ({ label: `${(ctx.te.ability || '').toUpperCase()} \u2212${ctx.te.drained || 0}`, cls: 'effect-debuff', icon: 'fa-arrow-down', removable: true, removeAction: 'target_effect', effectType: 'ability_score_drain', tooltip: `${(ctx.te.ability || '').toUpperCase()} ${ctx.te.baseScore ?? '?'} \u2192 ${ctx.te.score ?? '?'} (\u2212${ctx.te.drained || 0}) drained by ${ctx.te.source || 'unknown'} \u2014 dies at 0; persists until cured (W22=A: no rest/seam auto-restore \u2014 Greater Restoration, badge \u2715, or GM adjudication only)` }),
    },
    // MA-1489: Specter Life Drain numeric HP-max-drain te badge — MA-1451
    // "STR −N" twin rendering the live max-HP ledger (te.max) on the victim card.
    {
        find: ctx => findDirect(ctx, 'hp_max_reduce'),
        build: ctx => ({ label: `Max HP \u2212${ctx.te.reduced || 0}`, cls: 'effect-debuff', icon: 'fa-heart-crack', removable: true, removeAction: 'remove_hp_max_reduce', tooltip: `Max HP ${ctx.te.baseMax ?? '?'} \u2192 ${ctx.te.max ?? '?'} (\u2212${ctx.te.reduced || 0}) drained by ${ctx.te.source || 'unknown'} \u2014 persists until cured (W22=A: no rest/seam auto-restore; \u2715 refunds the maximum and evicts the ledger, Greater Restoration restores player characters early)` }),
    },
    // MA-0275: Animal Spirit Pesky Swarm failed-save te badge.
    {
        find: ctx => findDirect(ctx, 'pesky_swarm'),
        build: ctx => ({ label: 'Pesky Swarm', cls: 'effect-debuff', icon: 'fa-bugs', removable: true, removeAction: 'target_effect', effectType: 'pesky_swarm', tooltip: `Disadvantage on attack rolls and ability checks by ${ctx.te.source || 'unknown'} until the end of the next turn` }),
    },
    // MA-0275: Animal Spirit Marked as Prey lord-side te badge.
    {
        find: ctx => findDirect(ctx, 'marked_as_prey'),
        build: ctx => ({ label: 'Marked as Prey', cls: 'effect-buff', icon: 'fa-crosshairs', removable: true, removeAction: 'target_effect', effectType: 'marked_as_prey', tooltip: `Advantage on attack rolls against ${ctx.te.vexTarget || 'marked target'} until the start of the next turn` }),
    },
    // MA-0367: Infernal Glaive failed-save Infernal Wound badge — removable
    // by the GM (DC 12 Wisdom (Medicine) action close; the tick/clock stay
    // engine-driven until × removes it).
    {
        find: ctx => findDirect(ctx, 'infernal_wound'),
        build: ctx => ({ label: 'Infernal Wound', cls: 'effect-debuff', icon: 'fa-droplet', removable: true, removeAction: 'target_effect', effectType: 'infernal_wound', tooltip: `Infernal Wound from ${ctx.te.source || 'unknown'} — loses ${ctx.te.bleedDie || '1d10'} Hit Points at the start of each of its turns; closes after 1 minute, on any healing, or after a DC 12 Wisdom (Medicine) action (GM-enforced)` }),
    },
    // MA-1842: Apep Constrict ongoing grapple-damage te badge — removable ×
    // early release; the tick also stops with the Grappled condition (escape
    // badge save vs the stamped escape_dc, rest, or GM removal) or a dead
    // grappler (constrictGrappleService turn-start choke points).
    {
        find: ctx => findDirect(ctx, 'constrict_grapple'),
        build: ctx => ({ label: 'Constrict', cls: 'effect-debuff', icon: 'fa-hand-fist', removable: true, removeAction: 'target_effect', effectType: 'constrict_grapple', tooltip: `Constricted by ${ctx.te.source || 'unknown'} — takes ${ctx.te.damageType || 'Bludgeoning'} damage (${ctx.te.die || '4d8'}) at the start of each of its turns until released${ctx.te.escapeDc != null ? ` (escape DC ${ctx.te.escapeDc})` : ''}` }),
    },
    {
        guard: ctx => ctx.effects.noAdvantageAgainst,
        build: () => ({ label: 'No Adv vs', cls: 'effect-buff', icon: 'fa-arrow-down', removable: true, removeAction: 'remove_derived', effectTypes: ['blur', 'foresight', 'escape_the_horde', 'protection', 'multiattack_defense'] }),
    },
    {
        guard: ctx => ctx.effects.targetDisadvantageCount > 0 && !ctx.effects.noAdvantageAgainst,
        build: () => ({ label: 'Disadv vs', cls: 'effect-buff', icon: 'fa-arrow-down', removable: true, removeAction: 'remove_derived', effectTypes: ['blur', 'foresight', 'escape_the_horde', 'protection', 'multiattack_defense', 'clairvoyant_combatant'] }),
    },
    {
        // FT 2026-11-09: this channel (conditionEffects :318 slasher_enhanced_critical
        // → combineAttackModes attackerEffects side) is the BEARER's OWN attack rolls
        // being disadvantaged — a debuff, not the buff-blue 'Disadv vs' (attacks
        // against the bearer) specs above. Label flows from the registry so picker
        // chip, badge face and the audit log rows all agree.
        guard: ctx => ctx.effects.targetAttackDisadvantageCount > 0,
        build: ctx => {
            const te = findDirect(ctx, 'slasher_enhanced_critical')
            return { label: getEffectDefinition('slasher_enhanced_critical').label, cls: 'effect-debuff', icon: 'fa-arrow-down', removable: true, removeAction: 'target_effect', effectType: 'slasher_enhanced_critical', tooltip: te ? `Disadvantage on this creature's own attack rolls (from ${te.source || 'unknown'}) until the start of the source's next turn` : 'Disadvantage on this creature\'s own attack rolls' }
        },
    },
    {
        guard: ctx => ctx.effects.attackAdvantageCount > 0,
        build: buildAttackAdvantageBadge,
    },
    {
        guard: ctx => ctx.effects.targetAdvantageCount > 0,
        build: buildTargetAdvantageBadge,
    },
    {
        guard: ctx => ctx.effects.saveAdvantageCount > 0,
        build: buildSaveAdvantageBadge,
    },
    {
        guard: ctx => ctx.effects.dexSaveAdvantageCount > 0,
        build: () => ({ label: 'Adv DEX Save', cls: 'effect-buff', icon: 'fa-shield-halved', removable: true, removeAction: 'remove_derived', effectTypes: ['dodge'], tooltip: 'Advantage on Dexterity saving throws' }),
    },
    {
        guard: ctx => ctx.effects.riderSaveDisadvantage,
        build: () => ({ label: 'Save Disadv', cls: 'effect-debuff', icon: 'fa-shield', removable: true, removeAction: 'target_effect', effectType: 'disadvantage_on_next_save' }),
    },
    // MA-1352: Psychic Gray Ooze Pseudopod ability-scoped save-disadv te badge.
    {
        find: ctx => findDirect(ctx, 'ability_save_disadvantage'),
        build: ctx => ({ label: `Save Disadv (${(ctx.te?.ability || '').toUpperCase()})`, cls: 'effect-debuff', icon: 'fa-shield', removable: true, removeAction: 'target_effect', effectType: 'ability_save_disadvantage', tooltip: `Disadvantage on ${(ctx.te?.ability || '').toUpperCase()} saving throws by ${ctx.te?.source || 'unknown'} until the end of the source's next turn` }),
    },
    {
        guard: ctx => ctx.effects.saveDisadvantageCount > 0,
        build: buildSaveDisadvBadge,
    },
    {
        guard: ctx => ctx.effects.abilityCheckDisadvantageAbilities?.length > 0,
        build: buildAbilityCheckDisadvBadge,
    },
    {
        guard: ctx => ctx.effects.abilityCheckAdvantageAbilities?.length > 0,
        build: buildAbilityCheckAdvantageBadge,
    },
    {
        guard: ctx => ctx.effects.abilityCheckAdvantage && !ctx.effects.abilityCheckAdvantageAbilities,
        build: buildAbilityCheckAdvantageAllBadge,
    },
    {
        guard: ctx => ctx.effects.riderAttackBonus > 0,
        build: ctx => ({ label: `+${ctx.effects.riderAttackBonus} to hit`, cls: 'effect-debuff', icon: 'fa-bullseye', removable: true, removeAction: 'target_effect', effectType: 'next_attack_bonus' }),
    },
    {
        guard: ctx => ctx.effects.riderCannotOpportunityAttack,
        build: buildNoOABadge,
    },
    {
        // CLA-353: the tactical_shift_no_oa passive is always-on for lv5+ 2024 Fighters —
        // it must NOT light this badge. Tactical Shift protection renders via the
        // no_opportunity_attacks te badge written at Second Wind activation.
        guard: ctx => ctx.creatureName && ctx.campaignName && getRuntimeValue(ctx.creatureName, 'inspiringMovementNoOA', ctx.campaignName),
        build: () => ({ label: 'Insp. Move', cls: 'effect-buff', icon: 'fa-person-walking', removable: true, removeAction: 'inspiring_move' }),
    },
    {
        guard: ctx => ctx.creatureName && ctx.campaignName && getRuntimeValue(ctx.creatureName, 'maneuveringStepNoOA', ctx.campaignName),
        build: ctx => ({ label: 'Mnv. Move', cls: 'effect-buff', icon: 'fa-person-walking', removable: true, removeAction: 'maneuvering_move', tooltip: `Can move up to half their Speed as a Reaction without provoking Opportunity Attacks from ${getRuntimeValue(ctx.creatureName, 'maneuveringStepNoOASource', ctx.campaignName) || 'the attacker'}` }),
    },
    {
        guard: ctx => {
            const remarkableNoOA = getRuntimeValue(ctx.creatureName, 'remarkableAthleteNoOA', ctx.campaignName)
            return ctx.creatureName && ctx.campaignName && remarkableNoOA
        },
        build: () => ({ label: 'No OA (Crit)', cls: 'effect-buff', icon: 'fa-ban', removable: true, removeAction: 'remarkable_no_oa' }),
    },
    {
        guard: ctx => ctx.hasSpeedyOpportunityDisadvantage,
        build: () => ({ label: 'OA Disadv', cls: 'effect-buff', icon: 'fa-arrow-down', removable: true, removeAction: 'oa_disadv' }),
    },
    {
        guard: ctx => ctx.hasSpeedyDifficultTerrainIgnore,
        build: () => ({ label: 'No Difficult Terrain on Dash', cls: 'effect-buff', icon: 'fa-person-walking', removable: true, removeAction: 'difficult_terrain_ignore' }),
    },
    {
        guard: ctx => ctx.coronaDisadvantage,
        build: () => ({ label: 'Disadv Fire/Radiant', cls: 'effect-debuff', icon: 'fa-sun', removable: true, removeAction: 'corona_disadvantage' }),
    },
    {
        find: ctx => findDirect(ctx, 'disadvantage_next_attack'),
        build: buildDisadvNextAttackBadge,
    },
    {
        find: ctx => findDirect(ctx, 'disadvantage_perception_checks'),
        build: buildPerceptionDisadvBadge,
    },
    {
        find: ctx => findDirect(ctx, 'taunting_step'),
        build: ctx => ({ label: 'Taunted', cls: 'effect-debuff', icon: 'fa-wand-sparkles', removable: true, removeAction: 'taunting_step', effectType: 'taunting_step', tooltip: `Disadvantage on attack rolls vs creatures other than ${ctx.te.source || 'you'}` }),
    },
    {
        find: ctx => findDirect(ctx, 'compelled_duel'),
        build: ctx => ({ label: 'Compelled Duel', cls: 'effect-debuff', icon: 'fa-hand-fist', removable: true, removeAction: 'target_effect', effectType: 'compelled_duel', tooltip: `Disadvantage on attack rolls vs creatures other than ${ctx.te.source || 'you'} (Concentration, up to 1 minute)` }),
    },
    {
        find: ctx => findDirect(ctx, 'sanctuary'),
        build: ctx => ({ label: 'Sanctuary', cls: 'effect-buff', icon: 'fa-shield-halved', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'sanctuary', tooltip: `Sanctuary from ${ctx.te.source || 'unknown'}: Creatures targeting this creature with attack rolls or damaging spells must succeed on a WIS save or lose the attack/spell. Does not protect from areas of effect. Spell ends if the warded creature attacks, casts a spell, or deals damage.` }),
    },
    {
        find: ctx => findDirect(ctx, 'bane_penalty'),
        guard: ctx => ctx.effects.banePenalty,
        build: buildBaneBadge,
    },
    // MA-0093: Giggling Magic failed-save subtract-1d6 debuff te badge.
    {
        find: ctx => findDirect(ctx, 'giggling_magic_debuff'),
        build: ctx => ({ label: ctx.te?.displayLabel || 'Giggling Magic', cls: 'effect-debuff', icon: 'fa-face-laugh-squint', removable: true, removeAction: 'target_effect', effectType: 'giggling_magic_debuff', tooltip: `Rolls ${ctx.te?.subtractDie || '1d6'} and subtracts it from ability checks and attack rolls (from ${ctx.te?.source || 'unknown'}, until the end of the next turn)` }),
    },
    {
        find: ctx => findDirect(ctx, 'ray_of_enfeeble_debuff'),
        guard: ctx => ctx.effects.rayOfEnfeebleDamageReduction,
        build: buildEnfeebleBadge,
    },
    // fixpass#1279 (S251 F6): the 2014 half-damage face — adjacent to its 2024
    // sibling (the B1-3 adjacency precedent). Find-only, NO compute guard: the
    // 2014 te carries no rider flags (the fold is flag-less by design — #1276),
    // so there is no folded effect to guard on; any standing row renders the
    // badge (GM-added rows included — the dc-less face rides the #968 gate).
    {
        find: ctx => findDirect(ctx, 'ray_of_enfeeble_half_damage'),
        build: buildEnfeebleHalfDamageBadge,
    },
    // MA-0102: Adult Gold Dragon Weakening Breath failed-save te badge.
    {
        find: ctx => findDirect(ctx, 'weakening_breath'),
        guard: ctx => ctx.effects.weakeningBreathDamageSubtract,
        build: ctx => ({ label: 'Weakened', cls: 'effect-debuff', icon: 'fa-hand-fist', removable: true, removeAction: 'target_effect', effectType: 'weakening_breath', tooltip: `Weakening Breath from ${ctx.te?.source || 'unknown'}: Disadvantage on STR-based d20 tests, -${ctx.te?.damageSubtractDie || '1d6'} damage rolls; repeats the save at the end of each of its turns (auto-succeeds after the authored 1 minute = 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier)` }),
    },
    {
        find: ctx => findDirect(ctx, 'resistance_damage_reduction'),
        guard: ctx => ctx.effects.resistanceDamageReduction,
        build: ctx => ({ label: 'Resistance', cls: 'effect-buff', icon: 'fa-shield-halved', removable: true, removeAction: 'target_effect', effectType: 'resistance_damage_reduction', tooltip: `Resistance from ${ctx.te?.source || 'unknown'}: reduces ${ctx.te?.chosenType || 'unknown'} damage by 1d4 (once per turn)` }),
    },
    {
        find: ctx => findDirect(ctx, 'bless_bonus'),
        guard: ctx => ctx.effects.blessBonus,
        build: ctx => ({ label: 'Bless', cls: 'effect-buff', icon: 'fa-hands', removable: true, removeAction: 'target_effect', effectType: 'bless_bonus', tooltip: `Bless from ${ctx.te?.source || 'unknown'}: +1d4 on attack rolls and saving throws` }),
    },
    {
        find: ctx => findDirect(ctx, 'beacon_of_hope'),
        guard: ctx => ctx.effects.beaconOfHope,
        build: ctx => ({ label: 'Beacon of Hope', cls: 'effect-buff', icon: 'fa-heart-pulse', removable: true, removeAction: 'target_effect', effectType: 'beacon_of_hope', tooltip: `Beacon of Hope from ${ctx.te?.source || ctx.te?.caster || 'unknown'}: Advantage on WIS saves, death saves, and maximized healing` }),
    },
    {
        guard: ctx => ctx.effects.hasteActive,
        build: () => ({ label: 'Hasted', cls: 'effect-buff', icon: 'fa-bolt', removable: true, removeAction: 'remove_haste', tooltip: 'Haste: Speed doubled, +2 AC, Advantage on DEX saves, Extra action (Attack, Dash, Disengage, Hide, Use Object)' }),
    },
    {
        guard: ctx => ctx.effects.barkskinActive,
        build: ctx => ({ label: 'Barkskin', cls: 'effect-buff', icon: 'fa-tree', removable: true, removeAction: 'remove_barkskin', tooltip: `Barkskin: AC can't be less than ${ctx.effects.barkskinAcFloor}` }),
    },
    {
        find: ctx => findDirect(ctx, 'silenced'),
        build: ctx => ({ label: 'Silenced', cls: 'effect-debuff', icon: 'fa-volume-xmark', removable: true, removeAction: 'target_effect', effectType: 'silenced', tooltip: `Silenced by ${ctx.te.source || 'unknown'} — Deafened, cannot cast spells with Verbal components` }),
    },
    {
        find: ctx => findDirect(ctx, 'globe_barrier'),
        build: ctx => ({ label: 'Globe of Invulnerability', cls: 'effect-buff', icon: 'fa-shield-halved', removable: true, removeAction: 'target_effect', effectType: 'globe_barrier', tooltip: `Protected by Globe of Invulnerability from ${ctx.te.source || 'unknown'} — spells of 5th level or lower blocked` }),
    },
    {
        find: ctx => findDirect(ctx, 'antimagic_field'),
        build: ctx => ({ label: 'Antimagic Field', cls: 'effect-buff', icon: 'fa-shield-halved', removable: true, removeAction: 'target_effect', effectType: 'antimagic_field', tooltip: `Affected by Antimagic Field from ${ctx.te.source || 'unknown'} — only weapon attacks allowed` }),
    },
    {
        find: ctx => findDirect(ctx, 'regenerate'),
        build: ctx => ({ label: 'Regenerate', cls: 'effect-buff', icon: 'fa-heart-pulse', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'regenerate', tooltip: `Regenerate from ${ctx.te.source || 'unknown'}: 4d8+15 initial heal, 1 HP per turn, full HP on expiration` }),
    },
    {
        find: ctx => findDirect(ctx, 'aura_of_life'),
        build: ctx => ({ label: 'Aura of Life', cls: 'effect-buff', icon: 'fa-heart-pulse', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'aura_of_life', tooltip: `Aura of Life from ${ctx.te.source || 'unknown'}: Resistance to Necrotic damage, HP maximum can't be reduced, Regains 1 HP at start of turn if at 0 HP` }),
    },
    {
        find: ctx => findDirect(ctx, 'aura_of_purity'),
        // Owner ruling 29=A (2026-12-22, S109/fixpass #1180): the tooltip reads
        // the TWO LIVE enforcement stores instead of the static book list —
        // the buff row's resistanceTypes (cast lane: the validated disk-row
        // faces, auraOfPurityHandler; manual-add: ['Poison'],
        // createEffectAdderHandlers' applyAuraOfPurityManualAdd) and the per-
        // target auraOfPuritySaveAdvantageConditions key (cast-lane-only — the
        // manual add deliberately writes NO conditions leg, #905). The stores
        // DIVERGE BY DESIGN (#905): the display shows what each source actually
        // wrote — a manual-add badge claims the resistance leg only, and a badge
        // whose enforcement stores are gone claims nothing (never the two dead
        // legs the static copy claimed). Faces validated with the same predicate
        // as the handler's apply-lane resolvers (#1131 shape, mirrored per the
        // #1172 surface-[1] precedent); values VERBATIM (S19 — the disk rows
        // author lowercase; no re-capitalization), the handler-log join idiom
        // (resistance `.join(' and ')` / conditions `.join(', ')`).
        build: ctx => {
            const auraBuff = ctx.activeBuffs.find(b => b.effect === 'aura_of_purity')
            const resistanceTypes = auraBuff?.resistanceTypes
            const saveAdvantageConditions = getRuntimeValue(ctx.creatureName, 'auraOfPuritySaveAdvantageConditions', ctx.campaignName)
            const legs = []
            if (Array.isArray(resistanceTypes) && resistanceTypes.length > 0
                && resistanceTypes.every(t => typeof t === 'string' && t.trim() !== '')) {
                legs.push(`Resistance to ${resistanceTypes.join(' and ')} damage`)
            }
            if (Array.isArray(saveAdvantageConditions) && saveAdvantageConditions.length > 0
                && saveAdvantageConditions.every(c => typeof c === 'string' && c.trim() !== '')) {
                legs.push(`Advantage on saves vs ${saveAdvantageConditions.join(', ')} conditions`)
            }
            const base = `Aura of Purity from ${ctx.te.source || 'unknown'}`
            return {
                label: 'Aura of Purity',
                cls: 'effect-buff',
                icon: 'fa-shield-halved',
                removable: ctx.isLocalhost,
                removeAction: 'target_effect',
                effectType: 'aura_of_purity',
                tooltip: legs.length > 0 ? `${base}: ${legs.join(', ')}` : base,
            }
        },
    },
    {
        find: ctx => findDirect(ctx, 'circle_of_power'),
        build: ctx => ({ label: 'Circle of Power', cls: 'effect-buff', icon: 'fa-shield-halved', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'circle_of_power', tooltip: `Circle of Power from ${ctx.te.source || 'unknown'}: Advantage on saving throws, no damage on successful save vs half-damage effects` }),
    },
    {
        find: ctx => findDirect(ctx, 'pass_without_trace_bonus'),
        build: buildPassWithoutTraceBadge,
    },
    {
        find: ctx => findDirect(ctx, 'heroism'),
        build: ctx => ({ label: 'Heroism', cls: 'effect-buff', icon: 'fa-dragon', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'heroism', tooltip: `Heroism from ${ctx.te.source || 'unknown'}: Immune to Frightened, gains temp HP at start of each turn (Concentration, up to 1 minute)` }),
    },
    {
        find: ctx => findDirect(ctx, 'holy_aura'),
        build: ctx => ({ label: 'Holy Aura', cls: 'effect-buff', icon: 'fa-sun', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'holy_aura', tooltip: `Holy Aura from ${ctx.te.source || 'unknown'}: Advantage on saving throws, other creatures have Disadvantage on attack rolls against you. Fiends/Undead that hit an affected creature must succeed on CON save or be Blinded` }),
    },
    {
        // Warding Bond: from activeBuffs (not targetEffects)
        find: ctx => ctx.activeBuffs.find(b => b.effect === 'warding_bond'),
        build: ctx => ({ label: 'Warding Bond', cls: 'effect-buff', icon: 'fa-ring', removable: ctx.isLocalhost, removeAction: 'remove_buff', tooltip: `Warding Bond from ${ctx.te.sourceCharacter || 'unknown'}: AC +1, saves +1, resistance to all damage. Caster takes same damage.` }),
    },
    {
        find: ctx => findDirect(ctx, 'protection_from_evil_and_good'),
        build: ctx => ({ label: 'Protection from Evil and Good', cls: 'effect-buff', icon: 'fa-shield-halved', removable: ctx.isLocalhost, removeAction: 'remove_pfeag', effectType: 'protection_from_evil_and_good', tooltip: `Protection from Evil and Good from ${ctx.te.source || 'unknown'}: Aberrations, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against target. Target can't gain Charmed or Frightened conditions from those types.` }),
    },
    {
        find: ctx => findDirect(ctx, 'protection_from_poison'),
        build: buildProtectionFromPoisonBadge,
    },
    {
        find: ctx => findDirect(ctx, 'ottos_irresistible_dance'),
        build: buildOttoDanceBadge,
    },
    {
        find: ctx => findDirect(ctx, 'tashas_hideous_laughter'),
        build: buildTashasLaughterBadge,
    },
    {
        find: ctx => findDirect(ctx, 'banishment'),
        build: ctx => ({ label: 'Banished', cls: 'effect-debuff', icon: 'fa-door-open', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'banishment', tooltip: `Banished by ${ctx.te.source || 'unknown'}: Incapacitated in demiplane. ${ctx.te.permanent ? 'Permanent banishment - target will not return.' : 'Concentration, up to 1 minute.'}` }),
    },
    {
        // MA-0104: monster legendary Banish (Adult/Ancient Gold Dragon) —
        // distinct te from the PC spell; honest non-concentration tooltip.
        find: ctx => findDirect(ctx, 'banished_demiplane'),
        build: ctx => ({ label: 'Banished (Demiplane)', cls: 'effect-debuff', icon: 'fa-door-open', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'banished_demiplane', tooltip: `Banished by ${ctx.te.source || 'unknown'}: Incapacitated in a harmless demiplane until the start of the dragon's next turn; reappears within 120 ft of the dragon (GM-enforced).` }),
    },
    {
        // MA-0107: Adult Gold Dragon lair action Dream Plane Banishment —
        // distinct te from banished_demiplane/PC banishment; the contested
        // Charisma escape check and initiative-20 expiry are GM-enforced.
        find: ctx => findDirect(ctx, 'lair_dream_plane'),
        build: ctx => ({ label: 'Dream Plane', cls: 'effect-debuff', icon: 'fa-cloud-moon', removable: ctx.isLocalhost, removeAction: 'target_effect', effectType: 'lair_dream_plane', tooltip: `Banished to a dream plane by ${ctx.te.source || 'unknown'}'s lair action until initiative count 20 on the next round; escape requires a contested Charisma check action (GM-enforced).` }),
    },
    {
        find: ctx => findDirect(ctx, 'maze'),
        build: buildMazeBadge,
    },
    {
        find: ctx => findDirect(ctx, 'imprisonment'),
        build: buildImprisonmentBadge,
    },
    {
        find: ctx => findDirect(ctx, 'confusion'),
        build: buildConfusionBadge,
    },
    {
        find: ctx => findDirect(ctx, 'forcecage'),
        build: buildForcecageBadge,
    },
]

const BUFF_EFFECT_HANDLERS = {
    advantage_attacks_and_saves: (effects, buff) => {
        effects.attackAdvantageCount = (effects.attackAdvantageCount || 0) + 1
        effects.attackAdvantageReasons.push(buff.name)
        effects.saveAdvantageCount = (effects.saveAdvantageCount || 0) + 1
        effects.saveAdvantageReasons.push(buff.name)
    },
    vow_of_enmity: (effects, buff) => {
        effects.attackAdvantageCount = (effects.attackAdvantageCount || 0) + 1
        effects.attackAdvantageReasons.push(buff.name)
    },
    dodge: (effects, buff, ruleset) => {
        effects.targetDisadvantageCount = (effects.targetDisadvantageCount || 0) + 1
        // BA-001: the Dex-save clause is 2014-only; 2024 Dodge is attack-roll
        // disadvantage against the dodger, no saving-throw benefit.
        if (ruleset !== '2024') effects.dexSaveAdvantageCount = (effects.dexSaveAdvantageCount || 0) + 1
    },
    clairvoyant_combatant: (effects) => {
        effects.attackAdvantageCount = (effects.attackAdvantageCount || 0) + 1
        effects.attackAdvantageReasons.push('Clairvoyant Combatant')
    },
    haste: (effects) => { effects.hasteActive = true },
    // B5-7: the barkskin floor follows the CASTER's rules field (the buff's
    // sourceCharacter → the roster) — 5e 16 / 2024 17, never a hardcoded 17.
    // The `ruleset` arg is the TARGET's ruleset (Dodge's lane); barkskin needs
    // the caster's, so it resolves through `characters` instead.
    barkskin: (effects, buff, ruleset, characters) => {
        effects.barkskinActive = true
        effects.barkskinAcFloor = resolveBarkskinAcFloor(buff, characters)
    },
}

function applyActiveBuffs(effects, activeBuffs, ruleset, characters) {
    if (!Array.isArray(activeBuffs)) return
    for (const buff of activeBuffs) {
        const handler = BUFF_EFFECT_HANDLERS[buff.effect]
        if (handler) handler(effects, buff, ruleset, characters)
    }
}

function applyVowOfEnmity(effects, allCreatures, creatureName, campaignName) {
    if (!allCreatures?.length || !campaignName) return
    const hasVow = allCreatures.some(c => getRuntimeValue(c.name, 'vowOfEnmityTarget', campaignName) === creatureName)
    if (!hasVow) return
    effects.attackAdvantageCount = (effects.attackAdvantageCount || 0) + 1
    effects.attackAdvantageReasons.push('Vow of Enmity')
}

function dedupeByLabel(badges) {
    const seenLabels = new Set()
    return badges.filter(b => {
        if (seenLabels.has(b.label)) return false
        seenLabels.add(b.label)
        return true
    })
}

// The GM EffectAdder offers the WHOLE targetEffectDefinitions registry, but
// BADGE_SPECS only covers effects with a dedicated spec. Any other stored
// registry te must at least render a generic removable badge built from its
// registry def (label/icon/cls/description) — otherwise the effect persists
// invisibly with no × affordance (redirect_attack bug 2026-10-29). Effects
// whose badge lives on CreatureCard itself are excluded to avoid rendering
// that surface twice.
const CARD_DEDICATED_TE_BADGES = new Set([
    'polymorph', 'animal_shapes', 'shapechange', 'summoned',
    'reckless_attack', 'resilient_sphere', 'starry_form',
])

function buildGenericBadges(targetEffects, creatureName, represented) {
    const badges = []
    if (!creatureName) return badges
    const seen = new Set(represented)
    for (const te of targetEffects || []) {
        if (resolveTeTarget(te) !== creatureName) continue
        if (seen.has(te.effect) || CARD_DEDICATED_TE_BADGES.has(te.effect)) continue
        const def = getEffectDefinition(te.effect)
        // Honesty (common-lane contract): unknown keys get no fabricated badge.
        if (!def) continue
        seen.add(te.effect)
        badges.push({
            label: def.label,
            cls: def.cls,
            icon: def.icon,
            removable: true,
            removeAction: 'target_effect',
            effectType: te.effect,
            tooltip: `${def.description}${te.source ? ` (from ${te.source})` : ''}${te.notes ? ` — ${te.notes}` : ''}`,
        })
    }
    return badges
}

// Runs the dedicated spec table, then the terminal registry-fallback pass.
// Tracks which te effect keys a spec already represents (matched find, or a
// built badge whose removal clears the key) so the fallback never duplicates
// a dedicated or derived badge.
function buildSpecBadges(ctx) {
    const badges = []
    const represented = new Set()
    for (const spec of BADGE_SPECS) {
        ctx.te = spec.find ? spec.find(ctx) : undefined
        if (ctx.te) represented.add(ctx.te.effect)
        if (!(spec.guard ? spec.guard(ctx) : ctx.te)) continue
        const badge = spec.build(ctx)
        badges.push(badge)
        if (badge.effectType) represented.add(badge.effectType)
        if (badge.effectTypes) badge.effectTypes.forEach(t => represented.add(t))
        if (badge.removeAction === 'remove_haste') represented.add('haste')
        if (badge.removeAction === 'remove_barkskin') represented.add('barkskin')
    }
    badges.push(...buildGenericBadges(ctx.targetEffects, ctx.creatureName, represented))
    return applyEffectAdvisories(badges, ctx)
}

// te-row advisory render pass (backlog 2026-12-01 run F): a stored te row
// carrying `advisory` (see targetEffectDefinitions.js ADVISORIES) marks its
// badge as informational-divergent — e.g. a Forcecage badge whose escape
// save SUCCEEDED but whose release continuation lapsed with a lost page, so
// the standing badge would otherwise misread as "awaiting adjudication".
// Purely a display fold of the server-first te byte: the badge's removal
// lane, class and effect key are untouched, and unknown advisory keys render
// no fabricated hint (common-lane honesty contract, as buildGenericBadges).
function applyEffectAdvisories(badges, ctx) {
    const advisoryByEffect = new Map()
    for (const te of ctx.targetEffects || []) {
        if (!te || !te.advisory) continue
        if (resolveTeTarget(te) !== ctx.creatureName) continue
        const advisory = getEffectAdvisory(te.advisory)
        if (advisory) advisoryByEffect.set(te.effect, advisory)
    }
    if (advisoryByEffect.size === 0) return badges
    return badges.map(badge => {
        const advisory = (badge.effectType && advisoryByEffect.get(badge.effectType))
            || (badge.effectTypes || []).map(t => advisoryByEffect.get(t)).find(Boolean)
        if (!advisory) return badge
        const baseTooltip = badge.tooltip || getEffectDescription(badge.label)
        return { ...badge, label: `${badge.label}${advisory.labelSuffix}`, tooltip: `${baseTooltip} — ${advisory.hint}` }
    })
}

const REMOVE_HANDLERS = {
    condition: (badge, ctx) => removeConditionByKey(ctx.creatureName, badge.removeKey, ctx.campaignName),
    target_effect: (badge, ctx) => {
        // bug-hidden-badge-removal-leaks-stealth-advantage-marker: the Hide
        // grant's OWN hidden te (source 'Hide') carries the
        // {name:'Hide', effect:'advantage_on_stealth'} marker buff — the
        // manual × must end the GRANT completely (the event-driven reveal
        // seams in hiddenRevealService already remove both legs), or the
        // marker leaks: no badge renders it and every Stealth check keeps
        // rolling with "Adv (conditions)". A manually added hidden te from
        // ANOTHER source (the GM EffectAdder convention) leaves the marker —
        // and the 2024 grant's condition — alone; the source identity is the
        // coupling gate.
        const endsHideGrant = badge.effectType === 'hidden'
            && creatureHasHideGrantHiddenTe(ctx.creatureName, ctx.campaignName)
        removeTargetEffect(ctx.creatureName, badge.effectType, ctx.campaignName)
        if (endsHideGrant) removeHideStealthMarker(ctx.creatureName, ctx.campaignName)
        // Audit symmetry with the sibling end-lanes ('broken' / 'removed' /
        // "Concentration broken; X ends."): evicting a registry te row via the
        // manual badge-× logs its end, naming creature + registry label
        // (falling back to the effect key for unregistered keys). Automation
        // eviction lanes (remove_target_effect events, expiry clocks,
        // EffectAdder clears) never route through REMOVE_HANDLERS and stay
        // single-logged by their own producers.
        const def = getEffectDefinition(badge.effectType)
        logConditionEvent({
            campaignName: ctx.campaignName,
            action: 'target-effect-removed',
            creatureName: ctx.creatureName,
            conditionLabel: def?.label || badge.effectType,
        })
    },
    taunting_step: (badge, ctx) => removeTargetEffect(ctx.creatureName, badge.effectType, ctx.campaignName),
    // Owner ruling 4.7(c) (2026-12-21): the 'No OA' badge × evicts exactly
    // the defender-side OA denial carriers the badge represents (the
    // noOpportunityAttacks boolean-field rows) — NEVER the mover-side
    // no_opportunity_attacks row (the #33 key split: a different key family;
    // the pre-ruling × removed the Disengage protection instead of the
    // denial it displayed). The carrier rows carry the rider's own effect
    // keys (no single effectType), so the predicate read replaces the
    // type-keyed removal; the audit row keeps the target_effect arm's
    // symmetry, labelled with the registry's defender-side denial copy.
    remove_oa_denial: (badge, ctx) => {
        const existingEffects = getRuntimeValue('campaign', 'targetEffects') || []
        const filtered = existingEffects.filter(te => !(resolveTeTarget(te) === ctx.creatureName && te.noOpportunityAttacks === true))
        writeTargetEffectsBucket(filtered, ctx.campaignName)
        logConditionEvent({
            campaignName: ctx.campaignName,
            action: 'target-effect-removed',
            creatureName: ctx.creatureName,
            conditionLabel: 'Cannot Make Opportunity Attacks',
        })
    },
    remove_pfeag: (badge, ctx) => {
        removeTargetEffect(ctx.creatureName, 'protection_from_evil_and_good', ctx.campaignName)
        const buffs = getRuntimeValue(ctx.creatureName, 'activeBuffs', ctx.campaignName) || []
        const filteredBuffs = buffs.filter(b => !(b.name === 'Protection from Evil and Good' && b.effect === 'protection_from_evil_and_good'))
        setRuntimeValue(ctx.creatureName, 'activeBuffs', filteredBuffs, ctx.campaignName)
        setRuntimeValue(ctx.creatureName, 'protectionFromEvilAndGoodWardedTypes', [], ctx.campaignName)
    },
    remove_derived: (badge, ctx) => {
        if (badge.effectTypes?.length > 0) removeTargetEffectsByTypes(ctx.creatureName, badge.effectTypes, ctx.campaignName)
    },
    remove_haste: (badge, ctx) => {
        removeTargetEffectsByTypes(ctx.creatureName, ['haste'], ctx.campaignName)
        removeBuffsByTypes(ctx.creatureName, ['haste'], ctx.campaignName)
    },
    remove_barkskin: (badge, ctx) => {
        removeTargetEffectsByTypes(ctx.creatureName, ['barkskin'], ctx.campaignName)
        removeBuffsByTypes(ctx.creatureName, ['barkskin'], ctx.campaignName)
    },
    remove_hp_max_reduce: (badge, ctx) => {
        // W22=A (owner ruling 2026-11-30): class-5 HP-max drain — the ONLY
        // enders are manual GM cures. The plain 'target_effect' arm would
        // evict the ledger and STRAND the numeric reduction (the drain is
        // real cs maxHp / PC hitPoints state), so this lane runs the
        // hpMaxReduceManualEnd.js manualEndHpMaxReduce refund + eviction, then
        // keeps the audit-symmetry log row of the generic arm. A false
        // return means the refund-less eviction found NO standing ledger —
        // impossible while the badge renders (both read the row through
        // resolveTeTarget), so it is a defect face: disclose it loudly and
        // NEVER log a removal that did not happen.
        const ended = manualEndHpMaxReduce(ctx.campaignName, ctx.creatureName)
        if (!ended) {
            console.error(`hp_max_reduce manual end: no standing ledger found for ${ctx.creatureName} — badge ✕ removed nothing.`)
            return
        }
        const def = getEffectDefinition('hp_max_reduce')
        logConditionEvent({
            campaignName: ctx.campaignName,
            action: 'target-effect-removed',
            creatureName: ctx.creatureName,
            conditionLabel: def?.label || 'hp_max_reduce',
        })
    },
    inspiring_move: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'inspiringMovementNoOA', false, ctx.campaignName),
    maneuvering_move: (badge, ctx) => {
        setRuntimeValue(ctx.creatureName, 'maneuveringStepGranted', null, ctx.campaignName)
        setRuntimeValue(ctx.creatureName, 'maneuveringStepNoOA', null, ctx.campaignName)
        setRuntimeValue(ctx.creatureName, 'maneuveringStepNoOASource', null, ctx.campaignName)
    },
    remarkable_no_oa: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'remarkableAthleteNoOA', false, ctx.campaignName),
    oa_disadv: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'hasSpeedyOpportunityDisadvantage', false, ctx.campaignName),
    difficult_terrain_ignore: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'hasSpeedyDifficultTerrainIgnore', false, ctx.campaignName),
    corona_disadvantage: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'coronaDisadvantage', false, ctx.campaignName),
    stealth_attack: (badge, ctx) => setRuntimeValue(ctx.creatureName, 'stealthAttackCost', 0, ctx.campaignName),
    vow_of_enmity: (badge, ctx) => {
        const vowCreature = ctx.allCreatures?.find(c => getRuntimeValue(c.name, 'vowOfEnmityTarget', ctx.campaignName) === ctx.creatureName)
        if (vowCreature) setRuntimeValue(vowCreature.name, 'vowOfEnmityTarget', null, ctx.campaignName)
    },
    remove_buff: (badge, ctx) => {
        const buffs = getRuntimeValue(ctx.creatureName, 'activeBuffs', ctx.campaignName) || []
        const filtered = buffs.filter(b => b.effect !== 'advantage_attacks_and_saves' && b.effect !== 'vow_of_enmity' && b.effect !== 'dodge' && b.effect !== 'haste' && b.effect !== 'warding_bond')
        setRuntimeValue(ctx.creatureName, 'activeBuffs', filtered, ctx.campaignName)
    },
}

function removeBadgeEffect(badge, ctx) {
    const handler = REMOVE_HANDLERS[badge.removeAction]
    if (handler) handler(badge, ctx)
}

// BA-001: ruleset resolves from the sheet's playerStats or, on initiative
// cards, the characters list — 2024 Dodge badges must not claim Dex-save adv.
function resolveBadgeRuleset(playerStats, characters, creatureName) {
    return playerStats?.rules || (characters || []).find(c => c.name === creatureName)?.rules || '5e'
}

// Unrenderable ghost rows (backlog 2026-12-01 run H silent-badge-filter): a
// row carrying NEITHER target nor targetName matches no creature, so it used
// to vanish from every badge surface with zero console noise. Disclose it via
// the shared deduped warn (targetEffectsBucket.js); the board must not crash
// and valid siblings still render.
function warnTargetlessRows(targetEffects) {
    for (const te of targetEffects || []) warnUnresolvedTeRow(te)
}

function ConditionEffectBadges({ conditions, targetEffects = [], creatureName, campaignName, allCreatures, hasSpeedyOpportunityDisadvantage, hasSpeedyDifficultTerrainIgnore, isLocalhost, coronaDisadvantage, playerStats, characters, activeMapName: _activeMapName, onRollConditionSave }) {
    warnTargetlessRows(targetEffects)
    const condKeys = (conditions || []).map(c => c.key)
    const effects = computeConditionEffects({ conditions: condKeys, saveModifiers: [], targetEffects })
    const activeBuffs = creatureName && campaignName ? (getRuntimeValue(creatureName, 'activeBuffs', campaignName) || []) : []
    applyActiveBuffs(effects, activeBuffs, resolveBadgeRuleset(playerStats, characters, creatureName), characters)
    // Check if any creature has Vow of Enmity against this creature
    applyVowOfEnmity(effects, allCreatures, creatureName, campaignName)

    const safeBuffs = Array.isArray(activeBuffs) ? activeBuffs : []
    const ctx = {
        effects,
        targetEffects,
        creatureName,
        campaignName,
        isLocalhost,
        onRollConditionSave,
        allCreatures,
        // #952: the roster channel the C9/barkskin lane already uses — the
        // Otto's badge resolves the CASTER's rules from it (te.source → name).
        characters,
        activeBuffs: safeBuffs,
        hasVowBuff: safeBuffs.some(b => b.effect === 'vow_of_enmity'),
        hasAdvAndSavesBuff: safeBuffs.some(b => b.effect === 'advantage_attacks_and_saves'),
        hasSpeedyOpportunityDisadvantage,
        hasSpeedyDifficultTerrainIgnore,
        coronaDisadvantage,
    }

    const uniqueBadges = dedupeByLabel(buildSpecBadges(ctx))

    return (
        <>
            {uniqueBadges.map((b, i) => (
                <CreatureBadge
                    key={`${b.label}-${i}`}
                    icon={b.icon}
                    label={b.label}
                    cls={resolveEffectTone(b.cls)}
                    tooltip={b.tooltip || getEffectDescription(b.label)}
                    removable={isLocalhost && b.removable}
                    onRemove={() => removeBadgeEffect(b, ctx)}
                    onClick={b.onClick}
                    disabled={b.disabled}
                />
            ))}
        </>
    )
}

export default ConditionEffectBadges
