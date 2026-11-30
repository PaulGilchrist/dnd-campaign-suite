import { toggleBuff } from '../../common/buffToggle.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const maxUses = auto.usesMax ?? auto.uses ?? 0;
    if (maxUses > 0) {
        const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
        const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? maxUses);
        if (currentUses <= 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name} has been used and cannot be used again until a long rest.` +
                        (auto.recharge === 'long_rest_or_expend_rage' ? ' You may expend one use of Rage to restore it.' : ''),
                    automation: auto,
                },
            };
        }
        await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    }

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
