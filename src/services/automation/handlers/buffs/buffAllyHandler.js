import { toggleBuff } from '../../common/buffToggle.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';

// B7-A #14 (2026-12-20): the uses-consumption lane was DELETED as dead — no disk buff_ally row declares uses/usesMax (both Haste rows are uses-free, both rulesets); re-implement consumption when a uses-bearing row lands (gate on !wasActive — the buffHandler.consumeBuffUse idiom — or the shared recastToggleOffDisclosure pattern).
export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const { wasActive } = toggleBuff(
        playerStats.name,
        action.name,
        { ...auto, effect: auto.buffExpression || auto.effect },
        campaignName
    );

    if (!wasActive) {
        // G2 D1=B: the former designed-hold emitter is folded into the shared
        // buffBackstopClock emitter (single source of truth across all three
        // Haste lanes — hasteHandler, buffAllyHandler, buffHandler). Disk law:
        // type 'buff_ally' IS the Haste automation row (both rulesets,
        // automation.duration 'Concentration, up to 1 minute') ⇒ {rounds:10,
        // until:'combat'} backstop; concentration stays the primary ender.
        armBuffBackstopClock({ attackerName: playerStats.name, targetName: playerStats.name, buffName: action.name, durationText: auto.duration, campaignName });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: wasActive
                ? `${action.name} expired`
                : `${action.name} activated — allies have Advantage on attack rolls and saving throws until the start of your next turn`,
            automation: auto,
        },
    };
}
