import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js'
import storage from '../../services/ui/storage.js'
import { CONDITIONS } from '../../services/combat/conditions/conditionUtils.js'
import { addCondition } from '../../services/combat/conditions/conditionSaveService.js'
import { getAuraConditionImmunities } from '../../services/combat/auras/auraConditionImmunity.js'
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js'
import { addConcentration } from '../../services/combat/concentration/concentrationService.js'
import { isCreaturePresent } from '../../services/combat/creaturePresence.js'
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js'
import { produceFallDamage } from '../../services/combat/fallDamage.js'
import { cloneDeep } from 'lodash'
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'
import { isRageActive } from '../../services/shared/isRageActive.js'

// CLA-019: aura-granted condition immunities (Aura of Courage) gate the GM add seam —
// addCondition suppresses + logs when the target is covered by an in-range aura.
// The suppressed outcome is returned (not swallowed) so EffectAdder can keep the
// modal open with a visible inline notice naming the immunity source.
async function applyConditionTabEffect({ combatSummary, campaignName, characters, setCombatSummary, data }) {
    const conditionDef = CONDITIONS.find(c => c.key === data.conditionKey)
    if (!conditionDef) return false
    const targetCharacter = characters.find(c => c.name === data.target || c.name.startsWith(data.target + ' '))
    const targetStats = targetCharacter?.computedStats || targetCharacter
    const aura = await getAuraConditionImmunities({ targetName: data.target, characters })
    const result = addCondition({ combatSummary, creatureName: data.target, conditionDef, dc: data.dc, ability: data.ability, getRuntimeValue, setRuntimeValue, campaignName, playerStats: targetStats, auraImmunities: aura.immunities, auraImmunitySources: aura.immunitySources })
    if (result?.suppressed) {
        return { suppressed: true, conditionLabel: conditionDef.label, immunitySource: result.immunitySource || 'condition immunity' }
    }
    storage.set('combatSummary', combatSummary, campaignName)
    setCombatSummary(cloneDeep(combatSummary))
    logConditionEvent({ campaignName, action: 'applied', creatureName: data.target, conditionLabel: conditionDef.label, dc: data.dc, ability: data.ability })
    return true
}

function buildEffectEntry(data) {
    const effectEntry = { target: data.target, effect: data.effectKey }
    if (data.source) effectEntry.source = data.source
    if (data.value !== undefined) effectEntry.value = data.value
    // improve leaked-saveAbility (2026-11-19): saveAbility rides the entry ONLY
    // when the chosen definition actually asked for an ability (EffectAdder sends
    // ability as undefined unless fields includes 'ability'). The old `|| 'wis'`
    // fallback fabricated a lying key on fixed-DC lane definitions like
    // Grease (Zone) — whose adjudication reads the caster key's saveType, never
    // te.saveAbility. Mirror of the data.ability conditional-stamp idiom above.
    if (data.ability) {
        effectEntry.ability = data.ability
        effectEntry.saveAbility = data.ability
    }
    if (data.dc !== undefined) effectEntry.saveDc = data.dc
    if (data.notes) effectEntry.notes = data.notes
    return effectEntry
}

// #8A (owner ruling, SESSION 29 handoff :2095): Barkskin is the one registry
// effect whose enforcement lives in the TARGET's activeBuffs bucket — the
// AC-floor resolver (targetAcComputation.findBarkskinBuff) and every display
// lane (displayCreatureUtils, charSummaryCalc, ConditionEffectBadges'
// dedicated badge) read activeBuffs, while a campaign targetEffects row is
// display-only (the generic badge fallback) — a manual-add te row enforced
// nothing. Route the manual add to the enforcement bucket: the SAME buff
// shape the cast lane writes (barkskinHandler processBarkskinTarget) MINUS
// duration — the no-fallback law (B5-13) never fabricates one, and the
// marker stands until the GM removes it via the badge × (remove_barkskin
// clears both buckets; both rest lanes clear the buff bucket anyway).
// Re-application is a NO-OP mirroring the cast lane's "no effect"
// re-application: an existing barkskin buff already enforces, and replacing
// a cast buff would orphan its expiry clock.
function applyBarkskinManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'barkskin')) return
    // 'Barkskin' mirrors barkskinHandler's BARKSKIN_BUFF_NAME — NOT imported
    // (that handler's import graph drags rangeValidation's top-level
    // rangeToFeet into the component harness, the B5-7 module-graph hazard).
    const buff = { name: 'Barkskin', effect: 'barkskin' }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// te-row leg (the manual-add door's display/audit row): dedupe the
// target+effect row, append the fresh entry, write the bucket. Shared by the
// default path and the PfE&G manual add below (which routes enforcement to
// activeBuffs but keeps its cast-lane te row — the badge spec's find source).
function appendTargetEffectRow(campaignName, data) {
    const effectEntry = buildEffectEntry(data)
    const existing = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = existing.filter(te => !(te.target === data.target && te.effect === data.effectKey))
    writeTargetEffectsBucket([...filtered, effectEntry], campaignName)
}

// warding_bond (#8A Class-C sibling, fixpass#900 report): EVERY enforcement
// leg reads the target's activeBuffs — the AC fold
// (loggedDiceRollUtils.getWardingBondAcBonus + its displayCreatureUtils card
// mirror), the saves fold (saveProcessing.resolveWardingBondSaveBonus + the
// SavePromptModal chip), the resistance fold (applyDamage.addBuffResistances),
// the RAW damage-share leg (wardingBondService.applyWardingBond — it resolves
// the caster from the TARGET buff's sourceCharacter, never the caster-side
// record), and the badge (ConditionEffectBadges' warding_bond spec finds the
// buff). A manual-add te row enforced AND displayed nothing. Route the manual
// add to the enforcement bucket: the cast-lane TARGET-side buff shape
// (wardingBondHandler) MINUS duration — the no-fallback law (B5-13) never
// fabricates a clock; the marker stands until the GM removes it via the badge
// × (remove_buff filters the effect), and both rest lanes clear the buff
// bucket anyway. The caster-side bond record (bondTarget) is NOT mirrored: no
// production lane reads it (the handler's recast-break scan is the only
// consumer, cast-lane-only), and the GM tool's free-text source is not a
// caster to fabricate a relationship ledger from. Re-application is a NO-OP:
// an existing bond (even a cast one carrying its 600-round clock) already
// enforces, and replacing it would orphan that clock.
const WARDING_BOND_RESISTANCE_TYPES = [
    'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
    'piercing', 'poison', 'slashing', 'thunder',
    'necrotic', 'psychic', 'radiant'
]

function applyWardingBondManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'warding_bond')) return
    // 'Warding Bond' + the full canonical 13-type resistance set mirror
    // wardingBondHandler's target-side buff — NOT imported (the B5-7
    // module-graph hazard, the #8A barkskin precedent: the handler's graph
    // drags damageUtils/changeDataSnapshot/expirations/combatData into the
    // component harness).
    const buff = {
        name: 'Warding Bond',
        effect: 'warding_bond',
        resistanceTypes: [...WARDING_BOND_RESISTANCE_TYPES],
        acBonus: 1,
        saveBonus: 1,
    }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// protection_from_evil_and_good (#8A Class-C sibling, fixpass#900 report):
// the Charmed/Frightened immunity (automationImmunities.isWardedConditionImmunity
// via playerIsImmuneToCondition) reads TWO target runtime keys — the buff
// (isProtectionFromEvilAndGoodActive keys name+effect) AND the warded-types
// list (isCreatureWarded) — and both refusal-log legs (saveProcessing's
// logWardedConditionImmunity, handlePlainDamage's logWardedHitClauseBlock)
// re-read the same pair. A manual-add te row enforced NOTHING. Route the
// manual add to the enforcement bucket mirroring activateProtection's write
// set MINUS duration/concentration/expiration: buff + warded-types land in
// ONE merged setRuntimeObject write (SP-094 single-write discipline — the
// cast lane's own), and the cast-lane te row stays too (the badge spec's
// findDirect reads targetEffects — without the row there is no badge and no
// × leg). No duration stamp (B5-13); the marker stands until the badge ×
// (remove_pfeag clears buff + warded-types + te row), and both rest lanes
// clear the buff bucket. Re-application is a NO-OP: an existing ward (even a
// cast one carrying its 100-round clock) already enforces.
const PFEG_BUFF_NAME = 'Protection from Evil and Good'
const PFEG_WARDED_CREATURE_TYPES = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead']

function applyProtectionFromEvilAndGoodManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'protection_from_evil_and_good')) return
    // PFEG_BUFF_NAME / PFEG_WARDED_CREATURE_TYPES mirror
    // protectionFromEvilAndGoodHandler's SPELL_NAME / WARDED_CREATURE_TYPES —
    // NOT imported (the B5-7 module-graph hazard: the handler's graph drags
    // rangeValidation's top-level rangeToFeet into the component harness, the
    // #8A barkskin precedent).
    const buff = { name: PFEG_BUFF_NAME, effect: 'protection_from_evil_and_good' }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeObject(data.target, {
        activeBuffs: buffs,
        // Key name mirrors the handler's PROTECTION_FROM_EVIL_AND_GOOD_KEY —
        // the enforcement readers (saveProcessing, handlePlainDamage,
        // isCreatureWarded) all read this literal.
        protectionFromEvilAndGoodWardedTypes: [...PFEG_WARDED_CREATURE_TYPES],
    }, campaignName)
    appendTargetEffectRow(campaignName, data)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// dodge (#8A Class-C sibling, fixpass#902 census): EVERY enforcement leg
// reads the target's activeBuffs — the DEX-save-advantage fold
// (saveRollAdvantage.isDodgeDexAdvantage, 2014-only per BA-001), the
// attacker-disadvantage folds on both attack lanes (contextBuilder-sync
// .countDodgeDisadvantage + MonsterCardModal.applyDodgePenalty, the BA-001
// active-buff seam), and the badge (ConditionEffectBadges'
// BUFF_EFFECT_HANDLERS.dodge counter fold). A manual-add te row enforced
// nothing (the conditionEffects dodge te fold is display-only — its counters
// feed badge guards + the char-sheet chips, never a roll). Route the manual
// add to the enforcement bucket: the cast-lane buff shape
// (useCharActionsBaseActions.handleDodgeAction + patientDefenseHandler, both
// via toggleBuff: name 'Dodge', effect 'dodge') MINUS duration — the
// no-fallback law (B5-13) never fabricates the cast lane's
// until-start-of-next-turn clock; the marker stands until a rest lane clears
// the buff bucket (the cast lane's own enders are the free toggle-off + the
// round-seam expiry, neither of which exists here). Re-application is a NO-OP
// mirroring the cast lane: an existing dodge buff already enforces, and
// replacing it would orphan its expiry clock (the cast lane's own
// isBuffActive('Dodge') name check already treats a manual buff named 'Dodge'
// as active — same identity, no double buff). No te row: the cast lane writes
// none, and the badge is buff-driven.
function applyDodgeManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'dodge')) return
    // 'Dodge' mirrors the cast lane's toggleBuff action name — NOT imported
    // (the B5-7 module-graph hazard: the cast lanes' graphs drag buffToggle/
    // expirations/combatData into the component harness, the #8A barkskin
    // precedent).
    const buff = { name: 'Dodge', effect: 'dodge' }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// death_ward (#8A Class-C sibling, fixpass#902 census): EVERY enforcement leg
// reads the target's activeBuffs — the 0-HP intercept (deathWardService
// .checkDeathWard keys name+effect off the bucket, the applyDamage
// interceptor chain) and the active check (deathWardHandler.isDeathWardActive,
// the CharSummary badge). A manual-add te row enforced nothing. (fixpass#890
// removed the Death-Ward save-ADVANTAGE conflations from the census lanes —
// Death Ward grants no save advantage; its true lane is the intercept — a
// different concern this write-side fix does not disturb.) Route the manual
// add to the enforcement bucket: the cast-lane buff shape
// (deathWardHandler.applyDeathWard: name 'Death Ward', effect 'death_ward',
// sourceCharacter) MINUS duration — the no-fallback law (B5-13) never
// fabricates the spell's 8-hour clock; the marker stands until the GM removes
// it via the badge × (CreatureCard's DeathWardBadge finds the buff and its ×
// filters it out of the bucket), and both rest lanes clear the buff bucket
// anyway. Re-application is a NO-OP: an existing ward (even a cast one
// carrying its 8-hour clock) already enforces, and replacing it would orphan
// that clock. No te row: the cast lane writes none, and the badge is
// buff-driven.
function applyDeathWardManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'death_ward')) return
    // 'Death Ward' mirrors deathWardHandler's DEATH_WARD_BUFF_NAME — NOT
    // imported (the B5-7 module-graph hazard: the handler's graph drags
    // rangeValidation's top-level rangeToFeet + combatData into the component
    // harness, the #8A barkskin precedent).
    const buff = { name: 'Death Ward', effect: 'death_ward' }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// protection_from_poison (#8A Class-C sibling, fixpass#902 census): EVERY
// enforcement leg reads the target's activeBuffs — the poison save-advantage
// gate (handlePlayerSaveDamage's isProtectionFromPoisonActive keys name+effect
// → the 'protection_from_poison_active' saveModifiers gate), the RAW-scoped
// save-advantage fold (saveRollAdvantage.isProtectionFromPoisonSaveAdvantage
// keys name + the buff's saveAdvantageTypes marker, Poisoned prompts only —
// owner ruling #20(c)), and the resistance fold (applyDamage.addBuffResistances
// reads the buff's resistanceTypes). A manual-add te row enforced nothing.
// (fixpass#890 scoped the PfP save-ADVANTAGE census — again a different
// concern; this is the write side.) Route the manual add to the enforcement
// bucket mirroring the cast lane (protectionFromPoisonHandler's newBuff)
// MINUS duration: the buff carries the enforcement marker pair
// (resistanceTypes ['Poison'] + saveAdvantageTypes ['poisoned'] — both are
// enforcement reads, not decoration), and the cast-lane te row stays too (the
// badge spec is te-driven — findDirect reads targetEffects; without the row
// there is no badge and no × leg — the #902 PfE&G shape). The cast lane's
// Poisoned-condition removal + 600-round expiry clock are cast-lane legs, NOT
// mirrored (the same minimalism as #902 not mirroring warding_bond's
// caster-side bond record): the marker stands until the badge × evicts the te
// row and a rest lane clears the buff bucket. Re-application is a NO-OP: an
// existing ward (even a cast one carrying its clock) already enforces, and
// replacing it would orphan that clock.
function applyProtectionFromPoisonManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'protection_from_poison')) return
    // 'Protection from Poison' + the resistanceTypes/saveAdvantageTypes marker
    // pair mirror protectionFromPoisonHandler's newBuff — NOT imported (the
    // B5-7 module-graph hazard: the handler's graph drags expirations/
    // durationLadder/combatData into the component harness, the #8A barkskin
    // precedent).
    const buff = {
        name: 'Protection from Poison',
        effect: 'protection_from_poison',
        resistanceTypes: ['Poison'],
        saveAdvantageTypes: ['poisoned'],
    }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    appendTargetEffectRow(campaignName, data)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// aura_of_life (#8A Class-C sibling, fixpass#905 census): the resistance
// enforcement leg reads the target's activeBuffs — applyDamage.addBuffResistances
// folds the buff's resistanceTypes into the player's live resistances on BOTH
// the attack lane (resolveCreatureDefenses) and the save lane
// (resolveSaveLaneDefenses) — and the active check
// (auraOfLifeHandler.isAuraOfLifeActive) keys name+effect off the bucket. A
// manual-add te row enforced NOTHING. Route the manual add to the enforcement
// bucket mirroring the cast lane (auraOfLifeHandler's newBuffs entry) MINUS
// duration — the no-fallback law (B5-13) never fabricates the Concentration,
// up to 10 minutes clock — and the cast-lane te row stays too (the badge spec
// is te-driven — ConditionEffectBadges' findDirect reads targetEffects;
// without the row there is no badge and no × leg — the #902 PfE&G shape). The
// cast lane's OTHER legs — the auraOfLifeHpMaxProtected key, the
// aura_of_life_turn_start_heal turnStartEffects row, the 100-round backstop
// clock, the caster's concentration — are cast-lane-only and NOT mirrored (the
// same minimalism as #902 not mirroring warding_bond's caster-side bond
// record): the marker stands until the badge × evicts the te row and a rest
// lane clears the buff bucket. Re-application is a NO-OP: an existing aura
// (even a cast one carrying its clock) already enforces, and replacing it
// would orphan that clock.
function applyAuraOfLifeManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'aura_of_life')) return
    // 'Aura of Life' + resistanceTypes ['Necrotic'] mirror
    // auraOfLifeHandler's AURA_OF_LIFE_BUFF_NAME / newBuffs entry — NOT
    // imported (the B5-7 module-graph hazard: the handler's graph drags
    // expirations/durationLadder/combatData/logService into the component
    // harness, the #8A barkskin precedent).
    const buff = {
        name: 'Aura of Life',
        effect: 'aura_of_life',
        resistanceTypes: ['Necrotic'],
    }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    appendTargetEffectRow(campaignName, data)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

// aura_of_purity (#8A Class-C sibling, fixpass#905 census): the resistance
// enforcement leg reads the target's activeBuffs — applyDamage.addBuffResistances
// folds the buff's resistanceTypes into the player's live resistances on BOTH
// the attack lane (resolveCreatureDefenses) and the save lane
// (resolveSaveLaneDefenses) — and the save-advantage fold's active gate
// (conditionSaveService's isAuraOfPurityActive) keys name+effect off the
// bucket. A manual-add te row enforced NOTHING. Route the manual add to the
// enforcement bucket mirroring the cast lane (auraOfPurityHandler's buff
// entry) MINUS duration (B5-13 never fabricates the Concentration clock),
// with the GM tool's OWN authored default resistanceTypes ['Poison'] — S64
// note (fixpass#1175): this default once mirrored the cast lane's
// `auto.resistanceTypes || ['Poison']` tail; that tail is RETIRED (S46/#1131
// — the cast lane now validate-first refuses a missing/corrupt face,
// auraOfPurityHandler.js :27-29/:91). The GM lane's ['Poison'] stays as
// GM-authorship semantics (the registry entry has fields ['source'] only —
// the GM tool authors its own default; no cast-lane mirror claim).
// The cast-lane te row stays too (the badge spec is te-driven — the #902
// PfE&G shape). The cast lane's auraOfPuritySaveAdvantageConditions key
// (validated automation data — the `|| []` default retired with S46/#1131,
// the handler refuses absence, :33-35/:92; the condition list rides the
// spell's automation payload, which the registry cannot carry, so a
// manual-add enforces the resistance leg but NOT the condition
// save-advantage list) + its expiry clock + concentration are cast-lane-only
// and NOT mirrored. Re-application is a NO-OP: an existing aura already
// enforces, and replacing it would orphan its clock.
function applyAuraOfPurityManualAdd(campaignName, data) {
    const stored = getRuntimeValue(data.target, 'activeBuffs', campaignName) || []
    const buffs = Array.isArray(stored) ? stored : []
    if (buffs.some(b => b && b.effect === 'aura_of_purity')) return
    // 'Aura of Purity' + resistanceTypes ['Poison'] — the GM lane's OWN
    // authored default (GM-authorship; NOT a mirror of the cast lane — its
    // `|| ['Poison']` tail retired with S46/#1131, the handler now
    // validate-first refuses absence, :27-29/:91). Buff name mirrors
    // auraOfPurityHandler's AURA_OF_PURITY_BUFF_NAME (:9) / buff entry —
    // NOT imported (the B5-7 module-graph hazard: the handler's
    // graph drags expirations/combatData/logService into the component harness,
    // the #8A barkskin precedent).
    const buff = {
        name: 'Aura of Purity',
        effect: 'aura_of_purity',
        resistanceTypes: ['Poison'],
    }
    if (data.source) buff.sourceCharacter = data.source
    buffs.push(buff)
    setRuntimeValue(data.target, 'activeBuffs', buffs, campaignName)
    appendTargetEffectRow(campaignName, data)
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey })
}

function applyEffectTabEntry(campaignName, data, ctx) {
    // CLA-315: one-shot fall-event producer — stamp trigger:'falling' +
    // roll/applied damage, no persisted te entry (the chip IS the event).
    if (data.effectKey === 'falling') {
        // producer logs the fall_damage automation entry itself
        produceFallDamage({ combatSummary: ctx.combatSummary, targetName: data.target, feet: data.value, campaignName, characters: ctx.characters })
        return
    }
    // #8A: barkskin rides the enforcement bucket (the target's activeBuffs),
    // not the display-only te row — see applyBarkskinManualAdd above.
    if (data.effectKey === 'barkskin') {
        applyBarkskinManualAdd(campaignName, data)
        return
    }
    // #8A Class-C siblings (fixpass#900): warding_bond and
    // protection_from_evil_and_good enforce from the target's activeBuffs
    // (+ PfE&G's warded-types key) — a manual-add te row enforced nothing.
    // Route both to the enforcement bucket; see the two manual-add functions
    // above.
    if (data.effectKey === 'warding_bond') {
        applyWardingBondManualAdd(campaignName, data)
        return
    }
    if (data.effectKey === 'protection_from_evil_and_good') {
        applyProtectionFromEvilAndGoodManualAdd(campaignName, data)
        return
    }
    // fixpass#902 census (the #8A Class-C family extension): dodge, death_ward
    // and protection_from_poison are the same enforcement-GAP twins — every
    // enforcement leg reads the target's activeBuffs, so a manual-add te row
    // enforced nothing. Route all three to the enforcement bucket; see the
    // three manual-add functions above (dodge/death_ward are buff-only mirrors
    // of their cast lanes; PfP mirrors the #902 PfE&G shape — buff with the
    // enforcement marker pair + the badge te row).
    if (data.effectKey === 'dodge') {
        applyDodgeManualAdd(campaignName, data)
        return
    }
    if (data.effectKey === 'death_ward') {
        applyDeathWardManualAdd(campaignName, data)
        return
    }
    if (data.effectKey === 'protection_from_poison') {
        applyProtectionFromPoisonManualAdd(campaignName, data)
        return
    }
    // fixpass#905 census (the #8A Class-C family extension, second wave):
    // aura_of_life and aura_of_purity are the same enforcement-GAP twins —
    // applyDamage.addBuffResistances reads the buff's resistanceTypes off the
    // target's activeBuffs (attack + save lanes), so a manual-add te row
    // enforced nothing. Route both to the enforcement bucket; see the two
    // manual-add functions above (both mirror the #905 PfP shape — buff
    // carrying the enforcement resistanceTypes marker + the badge te row).
    if (data.effectKey === 'aura_of_life') {
        applyAuraOfLifeManualAdd(campaignName, data)
        return
    }
    if (data.effectKey === 'aura_of_purity') {
        applyAuraOfPurityManualAdd(campaignName, data)
        return
    }
    appendTargetEffectRow(campaignName, data)
    // FT 2026-11-09: audit rows name the REGISTRY LABEL (matching the badge-×
    // 'target-effect-removed' lane), falling back to the raw key for
    // unregistered effects — apply and removal rows byte-agree with the badge.
    const def = getEffectDefinition(data.effectKey)
    logConditionEvent({ campaignName, action: 'target-effect-applied', creatureName: data.target, conditionLabel: def?.label || data.effectKey, dc: data.dc, ability: data.ability })
}

function isRaging(target, campaignName) {
    const targetBuffs = getRuntimeValue(target, 'activeBuffs', campaignName)
    return Array.isArray(targetBuffs) && isRageActive(targetBuffs)
}

function applyConcentrationTabEffect({ combatSummary, campaignName, setCombatSummary, data }) {
    addConcentration(combatSummary, data.target, data.spellName, data.dc)
    storage.set('combatSummary', combatSummary, campaignName)
    setCombatSummary(cloneDeep(combatSummary))
    logConditionEvent({ campaignName, action: 'concentration-started', creatureName: data.target, conditionLabel: `Concentration: ${data.spellName}`, dc: data.dc, ability: 'con' })
}

/**
 * Creates the effect adder handlers for the initiative component.
 */
export function createEffectAdderHandlers({
    campaignName,
    characters,
    combatSummary,
    setEffectAdderTarget,
    setCombatSummary,
}) {
    const handleApplyEffect = async function handleApplyEffect(tab, data) {
        if (!combatSummary) return

        // Owner ruling 2026-11-10 (improve gate-away-condition-add): the manual
        // door never WRITES onto an AWAY row either — honest refusal for the
        // stale-modal race (modal opened while present, then Split Party parks
        // the creature away before Apply). An absent row (e.g. cleared board)
        // keeps its existing semantics — only an explicitly-away row refuses.
        const targetRow = (combatSummary.creatures || []).find(c => c.name === data?.target)
        if (targetRow && !isCreaturePresent(targetRow)) {
            // QA run CH 2026-12-09: the refusal must be VISIBLE (mirrors the
            // CLA-019 immunity doctrine below) — keep the modal open and hand
            // EffectAdder the away notice instead of the old silent close.
            // Data posture unchanged: zero writes, zero log rows.
            return { awayRefusal: true, targetName: data.target }
        }

        if (tab === 'conditions') {
            const outcome = await applyConditionTabEffect({ combatSummary, campaignName, characters, setCombatSummary, data })
            if (outcome?.suppressed) {
                // CLA-019 refusal must be visible: keep the modal open and hand the
                // immunity info to EffectAdder for its inline notice (mirrors the
                // CLA-011/232 rest-refusal doctrine). The immunity log row already
                // persisted inside addCondition.
                return outcome
            }
            if (!outcome) return
        } else if (tab === 'effects') {
            applyEffectTabEntry(campaignName, data, { combatSummary, characters })
        } else if (tab === 'concentration') {
            if (isRaging(data.target, campaignName)) {
                setEffectAdderTarget(null)
                return
            }
            applyConcentrationTabEffect({ combatSummary, campaignName, setCombatSummary, data })
        }

        setEffectAdderTarget(null)
    }

    return {
        handleApplyEffect,
    }
}
