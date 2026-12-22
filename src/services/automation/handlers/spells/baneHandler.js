import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 1` tail FABRICATED Bane's base slot onto a corrupt cast
    // row (no paid slot, no disk level) — the fabricated value drove maxTargets
    // and the target-selection payload. Validate-first (== null — a legal level
    // 0 flows through), loud console.error naming the defect + the corrupt row,
    // honest refusal (null — console-only per the B3-1/A5 family shape), zero
    // writes, no popup.
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[baneHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const slotLevel = action.spellSlotLevel || spell.level;

    const rangeFt = rangeToFeet(auto.range || spell.range || '30 feet');
    const maxTargets = Math.max(3, 3 + (slotLevel - 1));

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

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
            type: 'bane_target_selection',
            name: action.name,
            creatureTargets,
            range: auto.range || spell.range || '30 feet',
            rangeFt,
            maxTargets,
            slotLevel,
            attackerPos,
            automation: auto,
        },
    };
}
