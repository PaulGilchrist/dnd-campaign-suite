import { getMaxSorceryPoints, getCurrentSorceryPoints, spendSorceryPoints, logMetamagicUse } from '../../../hooks/combat/useMetamagic.js';
import { parseExpression } from '../../dice/diceRoller.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { applyDamageToTarget } from '../combat/applyDamage.js';
import { applyHealingToTarget } from '../combat/applyHealing.js';
import { endInvisibilityOnHostileAction } from '../features/invisibilityService.js';
import { resolveAppliedDamage } from '../../../hooks/combat/handlers/damageHandlerUtils.js';

// fix#464: the builder emits damageTypes [] when the damage popup carries no
// type (DiceRollResult.handlers.js:112); ?.length covers absent AND empty.
function hasDamageTypes(lastEvent) {
    return lastEvent.damageTypes?.length > 0;
}

export async function executeEmpoweredReroll({ campaignName, playerStats, lastEvent, chaMod, characters }) {
    const parsed = parseExpression(lastEvent.damageFormula);
    if (!parsed) return null;

    const name = playerStats.name;
    const maxSP = getMaxSorceryPoints(playerStats);
    const currentSP = getCurrentSorceryPoints(name, maxSP);

    if (currentSP < 1) {
        return {
            popupState: {
                type: 'empowered_spell',
                name: 'Metamagic - Empowered Spell',
                currentSP,
                maxSP,
                lastEvent,
                chaMod,
                error: 'Not enough sorcery points. Empowered Spell costs 1 SP.',
            },
        };
    }

    // fix#464: owner ruling 2026-12-17 — pre-spend refusal replaces the dead []
    // fallback: the builder emits damageTypes [] when the damage popup carries no
    // type (DiceRollResult.handlers.js:112), and the old truthy check let [] pass
    // into applyDamageToTarget, which throws 'damageTypes is required'
    // (applyDamage.js:81) AFTER the SP spend + lastAttack stamp. Refuse in the
    // lane's existing refusal idiom; NO fabricated default type (ruling +
    // anti-fabrication precedent #310).
    if (!hasDamageTypes(lastEvent)) {
        return {
            popupState: {
                type: 'empowered_spell',
                name: 'Metamagic - Empowered Spell',
                currentSP,
                maxSP,
                lastEvent,
                chaMod,
                error: 'No damage type found. Cannot reapply damage.',
            },
        };
    }

    const { sides, modifier } = parsed;
    const originalRolls = lastEvent.rolls || [];

    let rerollIndices;
    if (playerStats.rules === '2024') {
        rerollIndices = new Set(
            originalRolls
                .map((r, i) => ({ value: r, index: i }))
                .filter(x => x.value <= 2)
                .map(x => x.index)
        );
        if (rerollIndices.size === 0) {
            return {
                popupState: {
                    type: 'empowered_spell',
                    name: 'Metamagic - Empowered Spell',
                    currentSP,
                    maxSP,
                    lastEvent,
                    chaMod,
                    error: 'No damage dice showing 1 or 2 to reroll.',
                },
            };
        }
    } else {
        const sortedWithIndex = originalRolls
            .map((r, i) => ({ value: r, index: i }))
            .sort((a, b) => a.value - b.value);
        // Owner ruling 2026-12-18 (run2#2870): RAW "up to your Charisma modifier
        // (minimum of one)" (classes.json Metamagic text) — the count floors at 1
        // at chaMod≤0, so the 1 SP spend is never wasted on zero rerolls.
        const rerollWanted = Math.max(1, Math.min(chaMod, originalRolls.length));
        rerollIndices = new Set(sortedWithIndex.slice(0, rerollWanted).map(x => x.index));
    }
    const rerollCount = rerollIndices.size;

    const newRolls = originalRolls.map((r, i) =>
        rerollIndices.has(i) ? Math.floor(Math.random() * sides) + 1 : r
    );
    const newTotal = newRolls.reduce((sum, r) => sum + r, 0) + modifier;
    const damageDifference = newTotal - lastEvent.rawDamage;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary || !lastEvent.targetName) {
        return {
            popupState: {
                type: 'empowered_spell',
                name: 'Metamagic - Empowered Spell',
                currentSP,
                maxSP,
                lastEvent,
                chaMod,
                error: 'No combat summary found. Cannot reapply damage.',
            },
        };
    }

    spendSorceryPoints(name, 1, campaignName, maxSP);
    logMetamagicUse(campaignName, name, lastEvent.spellName, ['Empowered Spell'], 1);

    const logEntry = {
        type: 'metamagic',
        characterName: name,
        rollType: 'empowered-spell',
        spellName: lastEvent.spellName,
        originalDamage: lastEvent.rawDamage,
        newTotal,
        damageDifference,
        targetName: lastEvent.targetName,
        rerolledDiceCount: rerollCount,
        originalDice: originalRolls,
        newDice: newRolls,
    };

    const updatedLastEvent = {
        ...lastEvent,
        rawDamage: newTotal,
        rolls: newRolls,
        timestamp: Date.now(),
    };

    if (damageDifference > 0) {
        // fix#345: HIGHER reroll = extra damage owed. Route the POSITIVE delta to
        // the damage lane (mirror choose-higher sibling CharSheet.handlers.js:325).
        const applyResult = await applyDamageToTarget(combatSummary, lastEvent.targetName, damageDifference, lastEvent.damageTypes, { campaignName, characters: characters, ignoreResistance: false, attackerName: name });

        // fixpass#671 (INTERCEPT-BLIND census site 8): the old raw gate
        // `applyResult.finalDamage > 0` read the DECOY `finalDamage: 0` the
        // interceptors stamp onto an INTERCEPTED row (applyDamage.js:852 — the
        // applied amount rides damageDealt on EVERY intercept row; Relentless
        // Rage carries NO finalDamage key), so the invisibility break
        // under-claimed when the reroll DELTA dropped a player target to 0 and
        // an interceptor absorbed it. The lane IS player-reachable: the target
        // is the original spell event's targetName and the app's spell-target
        // pickers present every present creature (no type filter), so the
        // rerolled spell can have hit a player ally.
        const appliedDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
        if (appliedDamage > 0) {
            endInvisibilityOnHostileAction(name, campaignName);
        }

        return {
            logEntries: [logEntry],
            popupState: {
                type: 'empowered_spell',
                name: 'Metamagic - Empowered Spell',
                currentSP: currentSP - 1,
                maxSP,
                lastEvent: updatedLastEvent,
                chaMod,
                result: {
                    oldTotal: lastEvent.rawDamage,
                    newTotal,
                    damageDifference,
                    rerollCount,
                    rerolledDice: rerollIndices,
                    originalDice: originalRolls,
                    newDice: newRolls,
                    targetCurrentHp: applyResult?.newHp,
                },
                completed: true,
            },
        };
    }

    if (damageDifference < 0) {
        // fix#345: LOWER reroll ("You must use the new rolls." :261/:263) = refund of
        // over-applied damage. Negatives are NOT damage — the damage lane loud-refuses
        // them (applyDamage.js:985 fix#143), so the reduction routes through the
        // canonical heal choke point, mirroring the retroactive-negation idiom
        // damageRollback.js:76 (rollbackDamage) / :323 (rollbackTarget).
        const healResult = applyHealingToTarget(combatSummary, lastEvent.targetName, -damageDifference, campaignName);

        return {
            logEntries: [logEntry],
            popupState: {
                type: 'empowered_spell',
                name: 'Metamagic - Empowered Spell',
                currentSP: currentSP - 1,
                maxSP,
                lastEvent: updatedLastEvent,
                chaMod,
                result: {
                    oldTotal: lastEvent.rawDamage,
                    newTotal,
                    damageDifference,
                    rerollCount,
                    rerolledDice: rerollIndices,
                    originalDice: originalRolls,
                    newDice: newRolls,
                    targetCurrentHp: healResult?.newHp,
                },
                completed: true,
            },
        };
    }

    return {
        logEntries: [logEntry],
        popupState: {
            type: 'empowered_spell',
            name: 'Metamagic - Empowered Spell',
            currentSP: currentSP - 1,
            maxSP,
            lastEvent: updatedLastEvent,
            chaMod,
            result: {
                oldTotal: lastEvent.rawDamage,
                newTotal,
                damageDifference: 0,
                rerollCount,
                message: 'Reroll did not change the damage total.',
            },
            completed: true,
        },
    };
}

export function hasEmpoweredSpell(playerStats) {
    if (!playerStats) return false;
    const metamagicAction = playerStats.actions?.find(a => a.name === 'Metamagic' && a.automation?.type === 'spell_modifier');
    if (!metamagicAction) return false;
    const options = metamagicAction.automation.options || [];
    return options.some(o => o.effect === 'reroll_damage_dice');
}

export function getEmpoweredSpellDescription(action, rules) {
    if (action.details) {
        const match = action.details.match(
            /<li><b>Empowered Spell<\/b>\.?\s*([\s\S]*?)<\/li>/i
        );
        if (match) return match[1].trim();
    }
    if (rules === '2024') {
        return 'When you roll damage for a spell, you can spend 1 sorcery point to reroll any number of those dice that rolled a 1 or a 2. You must use the new rolls.';
    }
    return 'When you roll damage for a spell, you can spend 1 sorcery point to reroll a number of the damage dice up to your Charisma modifier (minimum of one). You must use the new rolls.';
}
