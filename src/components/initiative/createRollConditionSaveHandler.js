import { cloneDeep } from 'lodash'
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import storage from '../../services/ui/storage.js'
import { rollConditionSave, removeCondition, buildConditionPopup } from '../../services/combat/conditions/conditionSaveService.js'
// handleForcecageSuccess (badge reroll CHA-save escape) + its removeForcecageEffect
// import: RETIRED 2026-11-30 (owner ruling W17=A). Forcecage grants NO repeat
// save — the app-invented reroll seam is gone; the te clears only at clock
// maturity {600,'rest'} (5e), concentration break (2024), or a manual GM
// badge-× removal.
import { removeMazeEffect } from '../../services/automation/handlers/spells/mazeHandler.js'
import { removeSlowEffectsForTarget } from '../../services/combat/conditions/slowEffects.js'
import { getAbilityLabel } from '../../services/combat/conditions/conditionUtils.js'
import { conditionLabel } from '../../services/combat/conditions/conditionDisplay.js'
import { logConditionSave } from '../../services/encounters/combatLoggingService.js'
import { isSecondTurnEntry } from '../../services/combat/thiefsReflexesService.js'
import * as logService from '../../services/ui/logService.js'
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'

function logEntry(campaignName, entry) {
    return logService.addEntry(campaignName, entry).catch((e) => { console.error("[initiativeConditionSave:log-error]", e); })
}

function findTargetEffect(creatureName, effect) {
    return (getRuntimeValue('campaign', 'targetEffects') || []).find(
        te => te.effect === effect && te.target === creatureName
    )
}

function removeTargetEffect(creatureName, effect, campaignName) {
    const remainingEffects = (getRuntimeValue('campaign', 'targetEffects') || []).filter(
        te => !(te.target === creatureName && te.effect === effect)
    )
    writeTargetEffectsBucket(remainingEffects, campaignName)
}

// 4.1 (owner ruling 2026-12-21, #952 scope addition): the escape lane's
// condition claims — the save_result text, the condition-removed row, and
// the badge onClick payload (ConditionEffectBadges buildOttoDanceBadge) —
// all DERIVE from the te row's own `conditions` stamp: the spell lane's
// record of what it ACTUALLY applied (ottosDanceHandler 5e: ['speed_zero']
// — the 2014 spell grants no Charmed; 2024: ['charmed','speed_zero'];
// confusionHandler: ['incapacitated','speed_zero'] per the 4.3 re-model).
// No per-spell hardcoding and
// no edition branch — the stamp IS the edition-aware truth, so no face can
// drift from it (a 5e target never had Charmed ⇒ claims no Charmed).
// A row stamped WITHOUT a conditions array (Demogorgon Confusing Gaze —
// registerTargetEffect shape; its 1d10 behavior is GM-enforced) derives the
// EMPTY list: the escape claims no conditions. Same existence-guard idiom
// as concentrationService's te.conditions read (:268).
export function teStampedConditions(te) {
    return Array.isArray(te?.conditions) ? te.conditions : []
}

// Prose enumeration for the save_result description tail: 2 keys read
// "Charmed and Speed 0 removed." (the prior 2024-true bytes), 1 key "Speed 0
// removed." (the 5e face), 0 keys the bare "The spell ends." — nothing was
// removed, so nothing is claimed.
function removedConditionsClause(stamped) {
    if (stamped.length === 0) return 'The spell ends.'
    const labels = stamped.map(conditionLabel)
    const list = labels.length > 1
        ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`
        : labels[0]
    return `The spell ends; ${list} removed.`
}

// Comma list for the condition-removed row's `condition` field ("Charmed,
// Speed 0"). The caller logs the row ONLY when the stamp is non-empty — an
// unstamped effect removed no conditions, so no row may claim one.
function removedConditionsRow(stamped) {
    return stamped.map(conditionLabel).join(', ')
}

async function handleSlowSuccess({ creatureName, campaignName }) {
    // SP-109: Slow ends on itself on a successful repeat save — strip its target effects
    if (removeSlowEffectsForTarget(creatureName, campaignName)) {
        await logEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: creatureName,
            condition: 'Slow effects',
            reason: 'Slow (successful repeat save)',
            note: `${creatureName} succeeded on the WIS repeat save; Slow ends and its target effects are removed.`,
            timestamp: Date.now(),
        })
    }
}

async function handleOttoSuccess({ combatSummary, creatureName, condition, campaignName }) {
    const danceEffect = findTargetEffect(creatureName, 'ottos_irresistible_dance')
    if (!danceEffect) return
    // 4.1: every condition claim derives from the te's own stamp — the 5e
    // face stamped ['speed_zero'] (no Charmed grant) claims only Speed 0;
    // the 2024 face stamped both and claims both truthfully.
    const stamped = teStampedConditions(danceEffect)
    removeCondition({ combatSummary, creatureName, condition: { key: 'speed_zero' }, getRuntimeValue, setRuntimeValue, campaignName })
    removeTargetEffect(creatureName, 'ottos_irresistible_dance', campaignName)
    await logEntry(campaignName, {
        type: 'save_result',
        characterName: danceEffect.source,
        rollType: 'save-ottos-dance',
        targetName: creatureName,
        saveDc: condition.dc,
        saveType: 'WIS',
        success: true,
        description: `${creatureName} succeeded on WIS save against Otto's Irresistible Dance. ${removedConditionsClause(stamped)}`,
    })
    if (stamped.length > 0) {
        await logEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: creatureName,
            condition: removedConditionsRow(stamped),
            reason: "Otto's Irresistible Dance (successful reroll)",
            note: `${creatureName} succeeded on the WIS reroll; Otto's Irresistible Dance ends.`,
            timestamp: Date.now(),
        })
    }
}

async function handleTashasLaughterSuccess({ combatSummary, creatureName, condition, campaignName }) {
    const laughterEffect = findTargetEffect(creatureName, 'tashas_hideous_laughter')
    if (!laughterEffect) return
    // 4.1: every condition claim derives from the te's own stamp — both
    // producers (tashasLaughterHandler + TashasLaughterModal) stamp
    // ['prone','incapacitated']; a row stamped WITHOUT conditions claims
    // nothing.
    const stamped = teStampedConditions(laughterEffect)
    removeCondition({ combatSummary, creatureName, condition: { key: 'prone' }, getRuntimeValue, setRuntimeValue, campaignName })
    removeCondition({ combatSummary, creatureName, condition: { key: 'incapacitated' }, getRuntimeValue, setRuntimeValue, campaignName })
    removeTargetEffect(creatureName, 'tashas_hideous_laughter', campaignName)
    await logEntry(campaignName, {
        type: 'save_result',
        characterName: laughterEffect.source,
        rollType: 'save-tashas-laughter',
        targetName: creatureName,
        saveDc: condition.dc,
        saveType: 'WIS',
        success: true,
        description: `${creatureName} succeeded on WIS save against Tasha's Hideous Laughter. ${removedConditionsClause(stamped)}`,
    })
    if (stamped.length > 0) {
        await logEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: creatureName,
            condition: removedConditionsRow(stamped),
            reason: "Tasha's Hideous Laughter (successful reroll)",
            note: `${creatureName} succeeded on the WIS reroll; Tasha's Hideous Laughter ends.`,
            timestamp: Date.now(),
        })
    }
}

async function handleConfusionSuccess({ combatSummary, creatureName, condition, campaignName }) {
    const confusionEffect = findTargetEffect(creatureName, 'confusion')
    if (!confusionEffect) return
    // 4.1: every condition claim derives from the te's own stamp — the
    // spell handler stamped ['incapacitated','speed_zero'] per the 4.3
    // re-model; a row stamped WITHOUT
    // conditions (Demogorgon Confusing Gaze) claims nothing.
    const stamped = teStampedConditions(confusionEffect)
    removeCondition({ combatSummary, creatureName, condition: { key: 'incapacitated' }, getRuntimeValue, setRuntimeValue, campaignName })
    removeCondition({ combatSummary, creatureName, condition: { key: 'speed_zero' }, getRuntimeValue, setRuntimeValue, campaignName })
    removeTargetEffect(creatureName, 'confusion', campaignName)
    await logEntry(campaignName, {
        type: 'save_result',
        characterName: confusionEffect.source,
        rollType: 'save-confusion',
        targetName: creatureName,
        saveDc: condition.dc,
        saveType: 'WIS',
        success: true,
        description: `${creatureName} succeeded on WIS save against Confusion. ${removedConditionsClause(stamped)}`,
    })
    if (stamped.length > 0) {
        await logEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: creatureName,
            condition: removedConditionsRow(stamped),
            reason: 'Confusion (successful reroll)',
            note: `${creatureName} succeeded on the WIS reroll; Confusion ends.`,
            timestamp: Date.now(),
        })
    }
}

async function handleMazeSuccess({ combatSummary, creatureName, condition, campaignName, r1, bonus }) {
    const mazeEffect = findTargetEffect(creatureName, 'maze')
    if (!mazeEffect) return
    removeMazeEffect(creatureName, mazeEffect.source, campaignName)
    setRuntimeValue(creatureName, 'mazeData', null, campaignName)
    const storedConditions = getRuntimeValue(creatureName, 'activeConditions') || []
    const conditions = Array.isArray(storedConditions) ? storedConditions : []
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'incapacitated')
    setRuntimeValue(creatureName, 'activeConditions', filtered, campaignName)
    await logEntry(campaignName, {
        type: 'save_result',
        characterName: mazeEffect.source,
        rollType: 'save-maze-escape',
        targetName: creatureName,
        saveDc: condition.dc,
        saveType: 'INT',
        success: true,
        description: `${creatureName} used its Study action and succeeded on the INT (Investigation) check (${r1} + ${bonus} = ${r1 + bonus} vs DC ${condition.dc}) and escaped the Maze.`,
    })
    await logEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: creatureName,
        condition: 'Incapacitated',
        reason: 'Maze escape (successful Study action — INT Investigation check)',
        note: `${creatureName} escaped the Maze and is no longer Incapacitated.`,
        timestamp: Date.now(),
    })
    if (mazeEffect.source) {
        const caster = combatSummary?.creatures?.find(c => c.name === mazeEffect.source)
        if (caster?.concentration && String(caster.concentration.spell).toLowerCase() === 'maze') {
            caster.concentration = null
            await logEntry(campaignName, {
                type: 'automation',
                automationType: 'maze_concentration_released',
                characterName: mazeEffect.source,
                abilityName: 'Maze',
                description: `${mazeEffect.source}'s concentration on Maze ends — ${creatureName} escaped the Maze with its Study action.`,
                timestamp: Date.now(),
            })
        }
    }
}

// fixpass#1279 (S251 F2): the repeat-save removal lane serves BOTH Ray of
// Enfeeblement faces — the 2024 CON-save face (ray_of_enfeeble_debuff,
// PHB'24 p.311) and the 2014 attack face (ray_of_enfeeble_half_damage,
// PHB p.269; #1276's landed stamp). The book's end-of-turn semantics are
// shared: "At the end of each of the target's turns, it can make a
// Constitution saving throw against the spell. On a success, the spell ends."
// (#1276 multi-mirror verification). The RIDER copy is per-face — the 2014
// failure log carries the 2014 rider copy, NEVER the 2024 "-1d8 /
// Disadvantage on STR checks" text (#1276 F2 flagged the old :270 note as
// 2024-specific). The te key IS the face: the badge lane dispatches the key of
// the te that stands (ConditionEffectBadges buildEnfeebleBadge /
// buildEnfeebleHalfDamageBadge), so the dispatched key and the stored te can
// never diverge. The matcher entries + the failure branch enumerate the table's
// keys; a key outside the table never reaches these handlers.
const ENFEEBLEMMENT_FACES = {
    ray_of_enfeeble_debuff: {
        conditionLabel: 'Ray of Enfeeblement debuff',
        successTail: 'The spell ends; the enfeeblement debuff is removed.',
        failureTail: '(-1d8 damage rolls, Disadvantage on STR checks).',
    },
    ray_of_enfeeble_half_damage: {
        conditionLabel: 'Ray of Enfeeblement (half damage)',
        successTail: 'The spell ends; the half-damage effect is removed.',
        failureTail: '(the target deals only half damage with weapon attacks that use Strength).',
    },
};

async function handleEnfeeblementSuccess({ combatSummary, creatureName, condition, campaignName }) {
    const effectKey = String(condition.key).toLowerCase()
    const face = ENFEEBLEMMENT_FACES[effectKey]
    const rayEffect = findTargetEffect(creatureName, effectKey)
    if (!rayEffect) return
    removeTargetEffect(creatureName, effectKey, campaignName)
    const caster = combatSummary.creatures.find(c => c.name === rayEffect.source)
    if (caster && caster.concentration && caster.concentration.spell === 'Ray of Enfeeblement') {
        caster.concentration = null
    }
    await logEntry(campaignName, {
        type: 'save_result',
        characterName: rayEffect.source,
        rollType: 'save-ray-of-enfeeblement',
        targetName: creatureName,
        saveDc: condition.dc,
        saveType: 'CON',
        success: true,
        description: `${creatureName} succeeded on CON save against Ray of Enfeeblement. ${face.successTail}`,
    })
    await logEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: creatureName,
        condition: face.conditionLabel,
        reason: 'Ray of Enfeeblement (successful repeat save)',
        note: `${creatureName} succeeded on the CON repeat save; Ray of Enfeeblement save ends.`,
        timestamp: Date.now(),
    })
}

async function handleEnfeeblementFailure({ creatureName, condition, campaignName }) {
    const effectKey = String(condition.key).toLowerCase()
    const face = ENFEEBLEMMENT_FACES[effectKey]
    if (!findTargetEffect(creatureName, effectKey)) return
    await logEntry(campaignName, {
        type: 'condition',
        action: 'kept',
        characterName: creatureName,
        condition: face.conditionLabel,
        reason: 'Ray of Enfeeblement (failed repeat save)',
        note: `${creatureName} failed the CON repeat save; Enfeeblement continues ${face.failureTail}`,
        timestamp: Date.now(),
    })
}

// Ordered success cleanups — evaluated in declaration order on a successful save.
const SUCCESS_CLEANUPS = [
    { matches: (key) => key === 'slow', run: handleSlowSuccess },
    { matches: (key) => key === 'charmed', run: handleOttoSuccess },
    // 4.1 (owner ruling 2026-12-21, #952 scope addition): the 5e Otto's
    // escape payload dispatches the condition the 5e spell ACTUALLY stamped
    // (speed_zero — the 2014 face grants no Charmed). Route it to the SAME
    // guarded cleanup — handleOttoSuccess early-returns without an Otto's te,
    // so every other speed_zero source is untouched by this matcher.
    { matches: (key) => key === 'speed_zero', run: handleOttoSuccess },
    { matches: (key) => key === 'prone' || key === 'incapacitated', run: handleTashasLaughterSuccess },
    { matches: (key) => key === 'confused', run: handleConfusionSuccess },
    // forcecaged branch retired 2026-11-30 (W17=A) with handleForcecageSuccess —
    // see the import-site note above.
    { matches: (key) => key === 'incapacitated', run: handleMazeSuccess },
    // fixpass#1279 (S251 F2): BOTH RoE faces route to the face-aware
    // handleEnfeeblementSuccess — the dispatched key selects the face (te key
    // + rider copy) from ENFEEBLEMMENT_FACES.
    { matches: (key) => key === 'ray_of_enfeeble_debuff' || key === 'ray_of_enfeeble_half_damage', run: handleEnfeeblementSuccess },
]

// F26 (Class A, owner ruling 2026-11-09 "no DC, no roll"): the chokepoint's
// OWN validate-first dc gate. Both badge edges refuse dc-less dispatch before
// it reaches this handler — the conditions-lane click gate (CreatureCard
// ConditionBadgeRow's `!!cond.dc`, #952) and the te-badge normalizer (#968's
// resolveTeSaveDc) — but the seam itself passed `condition.dc` RAW into every
// downstream face: conditionSaveService's `total >= dc` (a null/0 dc coerces
// to 0 → GUARANTEED auto-success; undefined → guaranteed failure), the popup
// `dc:` claim, and the audit rows' `saveDc:`/`dc:` claims. The census found a
// LIVE dc-less producer row — protectionFromPoisonHandler.js stamps its te
// WITHOUT dc — the badge edge gates it today, but any future dc-less dispatch
// caller would hit the unguarded pass. REUSE verdict on #968's
// resolveTeSaveDc: module-local in ConditionEffectBadges.jsx (unexported),
// and that file imports THIS module's teStampedConditions — a reverse import
// would cycle and pull a JSX component into a non-UI lane. Mirror its
// contract instead: no usable dc → loud refusal, zero writes.
function hasRollableSaveDc(condition) {
    const raw = condition?.dc
    // The EffectAdder conditions lane stamps dc as a STRING ('15' from its
    // number input); the spell/te lanes stamp numbers. Both coerce
    // identically downstream (`total >= dc`), so both are legal faces.
    if (typeof raw !== 'number' && typeof raw !== 'string') return false
    const dc = Number(raw)
    // Finiteness + positivity: null/0 coerce to a guaranteed auto-success
    // (`total >= 0`), NaN/negative/'' are corrupt faces. No rules-honest
    // DC 0 exists for a spell DC (#968's census).
    return Number.isFinite(dc) && dc > 0
}

// F26 gate predicate — complexity-budget hoist: handleRollConditionSave sat
// AT the 15 ceiling (the §45/BATCH-2 extraction idiom, #959/#969 precedent),
// so the gate folds into the handler's existing first-guard line at net-zero
// complexity. ORDER: the dc check runs FIRST — a dc-less dispatch is refused
// LOUDLY even when the board is structurally dead (validate-first, ahead of
// the silent combatSummary guard).
function canDispatchConditionSave(combatSummary, creatureName, condition) {
    if (!hasRollableSaveDc(condition)) {
        console.error(`[createRollConditionSaveHandler] Refusing condition save — condition '${condition?.key ?? condition?.label}' on ${creatureName} carries no usable dc (got ${JSON.stringify(condition?.dc) ?? 'undefined'}). No DC, no roll: no roll, no condition removal, no popup, no audit row — zero writes.`)
        return false
    }
    if (!combatSummary) return false
    return true
}

/**
 * Creates the handleRollConditionSave handler.
 */
export function createRollConditionSaveHandler({
    combatSummary,
    campaignName,
    characters,
    campaignNpcs,
    mapName,
    setConditionPopup,
    setCombatSummary,
}) {
    return async function handleRollConditionSave(creatureName, condition) {
        // F26: "no DC, no roll" — validate-first at the chokepoint itself
        // (owner ruling 2026-11-09); the predicate refuses dc-less dispatch
        // loudly ahead of the silent structural guards below.
        if (!canDispatchConditionSave(combatSummary, creatureName, condition)) return
        const row = combatSummary.creatures.find(c => c.name === creatureName)
        if (!row) return
        // CLA-360 law (mirrors handleAutoBreakCondition 583d078ff / openAllyEditor):
        // a structural (Second Turn) row card DISPLAYS the holder's conditions
        // (buildDisplayCreature resolves via holderName), so its badge CLICK must
        // resolve the save as the HOLDER. Rolling on the synthetic row loses the
        // holder's save bonus (the character lookup matches no file), audits a
        // creature with no character file, and removeCondition materializes a
        // phantom {activeConditions:[]} change-data bucket while the holder's
        // real condition silently survives.
        const subjectName = isSecondTurnEntry(row) && row.holderName ? row.holderName : creatureName
        const creature = subjectName === creatureName ? row : combatSummary.creatures.find(c => c.name === subjectName)
        if (!creature) return

        const { roll: r1, success, bonus, bonusDetail, rolls, starryDragonFloor } = await rollConditionSave({
            creature, condition, characters, campaignNpcs, campaignName, mapName, getName: (name) => name
        })

        const conditionKey = String(condition.key).toLowerCase()
        const ctx = { combatSummary, creatureName: subjectName, condition, campaignName, r1, bonus }

        if (success) {
            removeCondition({ combatSummary, creatureName: subjectName, condition, getRuntimeValue, setRuntimeValue, campaignName })
            for (const cleanup of SUCCESS_CLEANUPS) {
                if (cleanup.matches(conditionKey)) await cleanup.run(ctx)
            }
        } else if (conditionKey === 'ray_of_enfeeble_debuff' || conditionKey === 'ray_of_enfeeble_half_damage') {
            await handleEnfeeblementFailure(ctx)
        }

        storage.set('combatSummary', combatSummary, campaignName)
        setCombatSummary(cloneDeep(combatSummary))

        setConditionPopup(buildConditionPopup({
            roll: r1,
            bonus,
            bonusDetail,
            abilityLabel: getAbilityLabel(condition.ability),
            conditionLabel: condition.label,
            dc: condition.dc,
            success,
            rolls,
            advantage: rolls && rolls.length > 1,
            starryDragonFloor,
        }))

        // Pass the full dice array so advantage rolls log both dice + mode 'advantage' (CLA-209)
        logConditionSave({ campaignName, creatureName: subjectName, roll: Array.isArray(rolls) && rolls.length > 1 ? rolls : r1, bonus, bonusDetail, conditionLabel: condition.label, abilityLabel: getAbilityLabel(condition.ability), dc: condition.dc, success })
    }
}
