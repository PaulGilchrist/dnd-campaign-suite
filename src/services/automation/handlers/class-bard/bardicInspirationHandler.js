import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { executeHandler } from '../../index.js';

function resolveNumericPool(raw, fallback) {
    if (typeof raw === 'object' && raw !== null) {
        const n = Number(raw.current);
        return Number.isFinite(n) ? n : 0;
    }
    if (raw != null) {
        const n = Number(raw);
        return Number.isFinite(n) ? n : 0;
    }
    return fallback;
}

function resolveBardicDieSize(playerStats) {
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    return classLevel?.bardic_die || classLevel?.class_specific?.bardic_inspiration_die || 6;
}

function buildCreatureTargets(creatures, playerStats, hasCombatOptions) {
    return creatures
        .filter(c => c.name !== playerStats.name || hasCombatOptions)
        .map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const usesMax = auto.uses_expression
        ? evaluateAutoExpression(auto.uses_expression, playerStats)
        : 0;

    if (usesMax > 0) {
        const currentUses = resolveNumericPool(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName), usesMax);
        if (!(currentUses > 0)) {
            addEntry(campaignName, {
                type: 'automation',
                characterName: playerStats.name,
                automationType: 'bardic_inspiration_refused',
                name: action.name,
                description: `${action.name}: no uses remaining. Recharges on a Long Rest.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[bardicInspirationHandler:refusal-log-error]', e); });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: 'bardic_inspiration_refused',
                    description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
                    automation: auto,
                },
            };
        }
    }

    const dieSize = resolveBardicDieSize(playerStats);

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary || !combatSummary.creatures || combatSummary.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a target. Select a creature in combat and try again.`,
                automation: auto,
            },
        };
    }

    const hasCombatOptions = (playerStats.automation?.passives || []).some(
        p => p.effect === 'bardic_inspiration_combat_options'
    );

    const creatureTargets = buildCreatureTargets(combatSummary.creatures, playerStats, hasCombatOptions);

    if (creatureTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No valid targets available. There must be another creature in combat.',
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'bardicInspirationTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            dieSize,
            hasCombatOptions,
        },
    };
}

export async function applyBardicInspiration({ action, playerStats, campaignName, targetName, dieSize, hasCombatOptions }) {
    const auto = action.automation;
    const usesMax = auto.uses_expression
        ? evaluateAutoExpression(auto.uses_expression, playerStats)
        : 0;

    if (usesMax > 0) {
        const currentUses = resolveNumericPool(getRuntimeValue(playerStats.name, 'bardicInspirationUses', campaignName), usesMax);
        await setRuntimeValue(playerStats.name, 'bardicInspirationUses', currentUses - 1, campaignName);
    }

    await setRuntimeValue(targetName, 'bardicInspirationDie', String(dieSize), campaignName);
    await setRuntimeValue(targetName, 'bardicInspirationGrantedBy', playerStats.name, campaignName);
    // Self-grant: the target key shares the bard's numeric pool namespace —
    // writing the {current,max} grant token there would clobber the pool and
    // crash the sheet. The numeric pool (already decremented above) plus the
    // die/grantedBy keys are the self-grant state; granted-token consumers
    // fall back to the bard pool.
    if (targetName !== playerStats.name) {
        await setRuntimeValue(targetName, 'bardicInspirationUses', { current: 1, max: 1 }, campaignName);
    }

    if (hasCombatOptions) {
        const options = auto.options || ['defense_add_to_ac', 'offense_add_to_damage'];
        await setRuntimeValue(targetName, 'bardicInspirationCombatOptions', JSON.stringify(options), campaignName);
        if (targetName !== playerStats.name) {
            await setRuntimeValue(playerStats.name, 'bardicInspirationDie', String(dieSize), campaignName);
            await setRuntimeValue(playerStats.name, 'bardicInspirationGrantedBy', playerStats.name, campaignName);
            await setRuntimeValue(playerStats.name, 'bardicInspirationCombatOptions', JSON.stringify(options), campaignName);
        }
    }

    // LANE G1 (owner ruling D4=A 2026-11-29): classes.json Bardic Inspiration
    // authors "Once within the next 10 minutes, the creature can roll the
    // die" (classes.json:660; no concentration) ⇒ FINITE 100-round clock at
    // 1 round = 6 seconds + the class DERIVED via sweepClassForRounds
    // (100 ⇒ 'combat': a new initiative roll, short rest, or long rest drains
    // it earlier; whichever seam hits first). The SPEND lanes are the PRIMARY
    // enders and stay untouched — CharSheet.handlers.js:185/:230 and
    // AttackResultPopup.jsx:110 clear the die/grantedBy/combatOptions keys on
    // use; this clock is the elapsed-time backstop for an unspent die AND the
    // fix for the pre-fix ghost shape (no rounds/no until = an immortal grant
    // token — permanent bard-store residue the remove_bardic_inspiration
    // drain leg finally makes sweepable).
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_bardic_inspiration' }
    ], campaignName, rounds: 100, until: sweepClassForRounds(100) });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} granted Bardic Inspiration (d${dieSize}) to ${targetName}.`,
    }).catch((e) => { console.error("[bardicInspirationHandler] Error:", e); });

    const hasAgileStrikes = (playerStats.automation?.passives || []).some(
        p => p.type === 'passive_rule' && p.effect === 'agile_strike'
    );

    if (hasAgileStrikes) {
        const agileStrikeAction = {
            name: 'Agile Strikes',
            automation: {
                type: 'agile_strike',
                bardicDie: dieSize,
            },
        };
        const strikeResult = await executeHandler(agileStrikeAction, playerStats, campaignName, null);
        if (strikeResult && strikeResult.type === 'popup') {
            return strikeResult;
        }
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} (d${dieSize}) granted to ${targetName}. They can roll it on one ability check.`,
            automation: auto,
        },
    };
}
