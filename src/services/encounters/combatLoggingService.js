import utils from '../ui/utils.js'
import { addEntry } from '../ui/logService.js'
import { computeFinalRoll } from '../../components/char-sheet/DiceRollResult.computed.js'

function logConditionEvent({ campaignName, action, creatureName, conditionLabel, dc, ability }) {
    return addEntry(campaignName, {
        type: 'condition',
        action,
        characterName: creatureName,
        condition: conditionLabel,
        dc,
        ability,
        timestamp: Date.now(),
        id: utils.guid(),
    }).catch((e) => { console.error("[combatLogging] Error:", e); })
}

function logConcentrationSave({ campaignName, creatureName, roll, bonus, bonusDetail, spellName, dc, success, mode = 'normal' }) {
    return addEntry(campaignName, {
        type: 'roll',
        rollType: 'concentration-save',
        characterName: creatureName,
        name: 'Constitution',
        rolls: [roll],
        mode,
        total: roll,
        bonus,
        bonusDetail,
        // fix#337S #1075: no literal 'Concentration: undefined' when a caller
        // omits spellName — honest bare label, never a fake name.
        condition: spellName ? `Concentration: ${spellName}` : 'Concentration',
        dc,
        success,
        timestamp: Date.now(),
        id: utils.guid(),
    }).catch((e) => { console.error("[combatLogging] Error:", e); })
}

// `roll` accepts a scalar OR the rolled dice array — a multi-dice array means Advantage
// (CLA-209: Powerful Build grapple escape must log both dice with mode 'advantage').
// B6-7: MODE-AWARE die selection. An explicitly declared mode governs the
// selection via computeFinalRoll (advantage → higher, disadvantage → lower,
// normal → first): 'disadvantage' takes the LOWER die, which the old
// length-blind Math.max could never do. Absent a declared mode, the dice count
// speaks for the two advantage-only stampers — BOTH current callers stamp 2
// dice ONLY under advantage (conditionSaveService.rollConditionSave's
// hasAdvantage sources + CharConditions.computeConditionSaveAdvantage carry no
// disadvantage path), so the length-derived read is THEIR CONTRACT, never the
// authority. The #33b gate keys on the raw die(s) the mode reads:
// computeFinalRoll's `|| 0` would launder a missing die into a fabricated
// total of 0 — a corrupt roll logs the entry (the save happened) with the
// total OMITTED + a loud console.error.
function logConditionSave({ campaignName, creatureName, roll, bonus, bonusDetail, conditionLabel, abilityLabel, dc, success, mode }) {
    const rolls = Array.isArray(roll) ? roll : [roll]
    const resolvedMode = mode || (rolls.length > 1 ? 'advantage' : 'normal')
    const readDice = (resolvedMode === 'advantage' || resolvedMode === 'disadvantage') ? [rolls[0], rolls[1]] : [rolls[0]]
    const diceHonest = readDice.every(Number.isFinite)
    if (!diceHonest) {
        console.error(`[combatLogging] logConditionSave: condition save carries no honest d20 (roll: ${JSON.stringify(roll)}) — total omitted from the log (no fabricated zeros)`)
    }
    const finalRoll = diceHonest ? computeFinalRoll(resolvedMode, rolls) : undefined
    return addEntry(campaignName, {
        type: 'roll',
        rollType: 'condition-save',
        characterName: creatureName,
        name: abilityLabel,
        rolls,
        mode: resolvedMode,
        total: finalRoll,
        bonus,
        bonusDetail,
        condition: conditionLabel,
        dc,
        success,
        timestamp: Date.now(),
        id: utils.guid(),
    }).catch((e) => { console.error("[combatLogging] Error:", e); })
}

export {
    logConditionEvent,
    logConcentrationSave,
    logConditionSave,
}
