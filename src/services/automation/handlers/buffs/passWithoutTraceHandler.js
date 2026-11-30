import { toggleBuff } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Pass
// without Trace authored 'Up to 1 hour' (disk 5e spells.json,
// concentration:true) / 2024 'Concentration, up to 1 hour' ⇒ canonical parser
// ×600 ⇒ {rounds:600, until:'rest'} (a short OR long rest sweeps it — an
// initiative roll NEVER drains an hour-scale clock; maturity at +600 is the
// whichever-first partner). BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289, untouched); the
// toggle-off lane stays; first seam wins.
const PASS_WITHOUT_TRACE_BACKSTOP_AUTHORED_DURATION = 'Up to 1 hour'; // disk-authored duration — PARSED AT CAST TIME via clauseCombatScopedDuration (lazy: import-time parses break lanes whose tests mock expirationQueue)

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const auraRange = auto.auraRange || 30;

    const { wasActive } = toggleBuff(
        playerName,
        action.name,
        {
            ...auto,
            effect: 'pass_without_trace',
            auraRange,
        },
        campaignName
    );

    if (!wasActive) {
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_active_buff', buffName: action.name }
        ], campaignName, ...clauseCombatScopedDuration(PASS_WITHOUT_TRACE_BACKSTOP_AUTHORED_DURATION) });
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'pass_without_trace_target_selection',
            name: action.name,
            creatureTargets,
            auraRange,
            automation: auto,
        },
    };
}

export function isPassWithoutTraceActive(playerName, campaignName) {
    const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    return Array.isArray(activeBuffs) && activeBuffs.some(b => b.name === 'Pass Without Trace' && b.effect === 'pass_without_trace');
}
