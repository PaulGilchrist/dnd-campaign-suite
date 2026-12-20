import { cloneDeep } from 'lodash'
import storage from '../../services/ui/storage.js'
import { rollConcentrationSave, breakConcentration, buildConcentrationPopup } from '../../services/combat/concentration/concentrationService.js'
import { cleanupConcentrationEffects } from '../../services/combat/concentration/concentrationService.js'
import { stripSummonedFromCombatSummary } from '../../services/combat/summons/summonedCreatureService.js'
import { logConcentrationSave } from '../../services/encounters/combatLoggingService.js'
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js'
import { getActiveTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js'
import { addEntry } from '../../services/ui/logService.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js'

function findCharacterByName(characters, name) {
    return characters.find(c => c.name === name || c.name.startsWith(name + ' ')) || null
}

function getSaveModifiers(character) {
    return character?.saveModifiers || character?.computedStats?.saveModifiers
}

function resolveConcentrationBreaker(saveModifiers) {
    return saveModifiers?.some(mod =>
        mod.condition === 'concentration_breaker' && mod.effect === 'disadvantage'
    ) ?? false
}

function collectAdvantageSources(saveModifiers) {
    const advantageSources = []
    if (!saveModifiers) return advantageSources
    saveModifiers.forEach(mod => {
        const qualifies = mod.target === 'concentration_saving_throws' ||
            (mod.target === 'saving_throw' && mod.condition === 'concentration_spell_damage' && mod.effect === 'advantage' && mod.abilities && mod.abilities.includes('Constitution'))
        if (mod.source && qualifies && !advantageSources.includes(mod.source)) {
            advantageSources.push(mod.source)
        }
    })
    return advantageSources
}

function resolveSaveMode(hasConcentrationBreaker, advantageSources) {
    if (hasConcentrationBreaker) return 'disadvantage'
    return advantageSources.length > 0 ? 'advantage' : 'normal'
}

/**
 * Creates concentration-related handlers for the initiative component.
 */
export function createConcentrationHandlers({
    combatSummary,
    campaignName,
    characters,
    campaignNpcs,
    mapName,
    setConditionPopup,
    setCombatSummary,
}) {
    const handleRollConcentrationSave = async function handleRollConcentrationSave(creatureName) {
        if (!combatSummary) return
        const creature = combatSummary.creatures.find(c => c.name === creatureName)
        if (!creature || !creature.concentration) return

        const concentration = creature.concentration

        const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName)
        const attackerName = lastAttack?.attackerName
        const attacker = attackerName ? findCharacterByName(characters, attackerName) : null
        // MA-0038: static concentration_breaker OR the live failed-save te
        // (e.g. Adult Black Dragon Cloud of Insects concentration_disadvantage).
        const teConcentrationDis = getActiveTargetEffect(campaignName, creatureName, 'concentration_disadvantage')
        if (teConcentrationDis) {
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'concentration_disadvantage_applied',
                characterName: creatureName,
                sourceName: teConcentrationDis.source,
                abilityName: teConcentrationDis.actionName || 'Concentration Save',
                description: `${creatureName} rolls this Concentration save with Disadvantage (${teConcentrationDis.source}${teConcentrationDis.actionName ? ` — ${teConcentrationDis.actionName}` : ''}).`,
            }).catch((e) => { console.error('[createConcentrationHandlers:concentration-disadvantage]', e); });
        }
        const hasConcentrationBreaker = resolveConcentrationBreaker(getSaveModifiers(attacker)) || !!teConcentrationDis
        const advantageSources = collectAdvantageSources(getSaveModifiers(findCharacterByName(characters, creatureName)))

        // Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2): this lane
        // rolls the d20 itself (the GM seam), so an armed holder within 60 ft
        // who can see the roller cancels the save's forced mode to a single
        // normal d20, mirroring the #777 save lanes. The roll's ONLY dice-
        // forcing flag is the breaker disadvantage — the roller's advantage
        // sources never reach the dice in this lane (resolveSaveMode's
        // flattening is the lane's pinned log presentation), so the consult
        // gates on the ONE flag the roll actually carries: an advantage-only
        // concentration save is a plain d20 and NEVER spends the reaction.
        // All-or-nothing: the flag clears on consumption, and the log mode
        // resolves from the EFFECTIVE flag (a consumed save never logs
        // 'disadvantage'). A plain save is never consulted (the reaction stays
        // armed). The consume owns the campaign-log row (restoreBalanceState.js
        // addEntry); this lane stamps NO second row.
        let effectiveDisadvantage = hasConcentrationBreaker
        if (hasConcentrationBreaker) {
            const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, creatureName, 'Concentration', 'save')
            if (cancelledBy) effectiveDisadvantage = false
        }

        const { roll: r1, success, bonus, bonusDetail, starryDragonFloor, displayRolls } = await rollConcentrationSave({
            creature, concentration, characters, campaignNpcs, campaignName, mapName, getName: (name) => name, disadvantage: effectiveDisadvantage
        })

        if (!success) {
            creature.concentration = null
            // SP-114: drop summons from THIS reference before persisting so the
            // write-back cannot resurrect creatures cleanupConcentrationEffects removes.
            stripSummonedFromCombatSummary(combatSummary, creatureName)
        }

        storage.set('combatSummary', combatSummary, campaignName)
        setCombatSummary(cloneDeep(combatSummary))

        setConditionPopup(buildConcentrationPopup({ roll: r1, bonus, bonusDetail, spellName: concentration.spell, dc: concentration.dc, success, starryDragonFloor, displayRolls }))

        const mode = resolveSaveMode(effectiveDisadvantage, advantageSources)
        logConcentrationSave({ campaignName, creatureName, roll: r1, bonus, bonusDetail, spellName: concentration.spell, dc: concentration.dc, success, mode })

        if (!success) {
            cleanupConcentrationEffects(creatureName, concentration.spell, campaignName)
        }
    }

    const handleBreakConcentration = function handleBreakConcentration(creatureName) {
        if (!combatSummary) return
        const spell = breakConcentration(combatSummary, creatureName)
        if (!spell) return
        stripSummonedFromCombatSummary(combatSummary, creatureName)
        storage.set('combatSummary', combatSummary, campaignName)
        setCombatSummary(cloneDeep(combatSummary))
        logConditionEvent({ campaignName, action: 'removed', creatureName, conditionLabel: `Concentration: ${spell}` })
        cleanupConcentrationEffects(creatureName, spell, campaignName)
    }

    return {
        handleRollConcentrationSave,
        handleBreakConcentration,
    }
}
