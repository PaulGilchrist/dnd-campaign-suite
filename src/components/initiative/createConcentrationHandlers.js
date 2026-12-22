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

// #969/6.2 (owner ruling 2026-12-21): this GM-tracker lane collects ONLY the
// UNCONDITIONAL concentration-advantage face — target 'concentration_saving_throws'
// with effect 'advantage' (the 2024 War Caster token, 2024 PHB p.209: advantage
// on concentration saves, full stop). The 2014 War Caster token face (target
// 'saving_throw' + condition 'concentration_spell_damage') is NOT collected here:
// the 2014 book scopes it to damage (2014 PHB p.170: advantage "when you take
// damage" — #957-verified), and the GM tracker roll is trigger-agnostic — the
// concentration-badge click (CreatureCard.jsx) carries only the creature name,
// and creature.concentration is { id, spell, dc, target } with NO trigger context
// — so this lane cannot tell a damage-triggered save from an environmental one.
// Collecting the damage-scoped face here would ship the over-grant (advantage on
// non-damage saves — the Sleet Storm RAW face). The damage-triggered faces live
// where the trigger is known (the player concentration prompt's producer-side
// damage gate, #957); for this lane the honest alternative for the 2014 face is
// stop-collecting, which is what this collector does.
// #1066 (ledger #17 family extension, owner ruling 2026-12-21 BOOK): the census
// ALSO collects the TE-BASED ward source — Holy Aura. BOOK: the ward protects
// EVERY warded creature (edition-wide, not spell-only) — the player concentration
// lane already collects it (concentrationPromptRoll.js via getHolyAuraSaveAdvantage)
// and the NPC damage leg collects it (#1030, applyDamage.js
// collectConcentrationAdvantageSources), so this lane missed the identical te
// class. Reader shape REUSED, not reinvented: getActiveTargetEffect — the
// registry reader this lane already uses for the MA-0038 breaker te (above) —
// performs the same target+effect match the player-lane reader does; the source
// label mirrors the player lane's literal 'Holy Aura'. Unlike the saveModifiers
// faces this one is LIVE for non-player holders today: applyHolyAura registers
// the holy_aura te for EVERY chosen target. The te check runs even WITHOUT
// saveModifiers (a warded creature typically has none) — the early-return became
// an if-wrap so the census never exits before the te arm.
function collectAdvantageSources(saveModifiers, creatureName, campaignName) {
    const advantageSources = []
    if (saveModifiers) {
        saveModifiers.forEach(mod => {
            if (mod.source && mod.target === 'concentration_saving_throws' && mod.effect === 'advantage' && !advantageSources.includes(mod.source)) {
                advantageSources.push(mod.source)
            }
        })
    }
    if (getActiveTargetEffect(campaignName, creatureName, 'holy_aura') && !advantageSources.includes('Holy Aura')) {
        advantageSources.push('Holy Aura')
    }
    return advantageSources
}

function resolveSaveMode(hasConcentrationBreaker, advantageSources) {
    if (hasConcentrationBreaker) return 'disadvantage'
    return advantageSources.length > 0 ? 'advantage' : 'normal'
}

// #969/6.2 (owner ruling 2026-12-21): the collected advantage sources THREAD to
// the DICE — the roll's advantage flag reaches rollConcentrationSave, so an
// unconditional source (2024 War Caster) rolled from the GM tracker rolls two
// dice and keeps the higher, and the log mode reflects what the dice actually
// got. Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2) keeps its
// mirroring doctrine: this lane rolls the d20 itself (the GM seam), so an armed
// holder within 60 ft who can see the roller cancels the save's forced mode to
// a single normal d20. The consult gates on the EFFECTIVE forced mode — the
// breaker/te disadvantage OR an advantage-only save — because threading makes
// both dice-forcing; a plain save is never consulted (the reaction stays
// armed). Census doctrine (saveRollAdvantage.js computeSaveAdvantage): an
// effective disadvantage cancels the passive advantage sources — the roll
// carries ONE forced flag. All-or-nothing: on consumption BOTH the flag and the
// sources clear (B4-2: a consumed save never logs advantage/disadvantage). The
// consume owns the campaign-log row (restoreBalanceState.js addEntry); this
// lane stamps NO second row. (Hoisted seam — §45 complexity cap.)
async function resolveEffectiveConcentrationMode({ hasConcentrationBreaker, advantageSources, campaignName, combatSummary, creatureName }) {
    let effectiveDisadvantage = hasConcentrationBreaker
    let effectiveSources = advantageSources
    if (hasConcentrationBreaker || advantageSources.length > 0) {
        const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, creatureName, 'Concentration', 'save')
        if (cancelledBy) {
            effectiveDisadvantage = false
            effectiveSources = []
        }
    }
    return { effectiveDisadvantage, effectiveSources }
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
        const advantageSources = collectAdvantageSources(getSaveModifiers(findCharacterByName(characters, creatureName)), creatureName, campaignName)

        const { effectiveDisadvantage, effectiveSources } = await resolveEffectiveConcentrationMode({
            hasConcentrationBreaker, advantageSources, campaignName, combatSummary, creatureName,
        })
        const effectiveAdvantage = effectiveSources.length > 0 && !effectiveDisadvantage

        const { roll: r1, success, bonus, bonusDetail, starryDragonFloor, displayRolls } = await rollConcentrationSave({
            creature, concentration, characters, campaignNpcs, campaignName, mapName, getName: (name) => name, disadvantage: effectiveDisadvantage, advantage: effectiveAdvantage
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

        const mode = resolveSaveMode(effectiveDisadvantage, effectiveSources)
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
