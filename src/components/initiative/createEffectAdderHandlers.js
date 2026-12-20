import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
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

function applyEffectTabEntry(campaignName, data, ctx) {
    // CLA-315: one-shot fall-event producer — stamp trigger:'falling' +
    // roll/applied damage, no persisted te entry (the chip IS the event).
    if (data.effectKey === 'falling') {
        // producer logs the fall_damage automation entry itself
        produceFallDamage({ combatSummary: ctx.combatSummary, targetName: data.target, feet: data.value, campaignName, characters: ctx.characters })
        return
    }
    const effectEntry = buildEffectEntry(data)
    const existing = getRuntimeValue('campaign', 'targetEffects') || []
    const filtered = existing.filter(te => !(te.target === data.target && te.effect === data.effectKey))
    writeTargetEffectsBucket([...filtered, effectEntry], campaignName)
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
