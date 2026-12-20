import { toggleBuff } from '../../common/buffToggle.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const maxUses = auto.usesMax ?? auto.uses ?? 0;
    if (maxUses > 0) {
        const usesKey = auto.resourceKey || getRuntimeUsesKey(action.name);
        const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
        const currentUses = Number(storedUses ?? maxUses);
        // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE B lane 1 —
        // the celestialRevelationHandler fence-S twin, same automation-data
        // default shape): a corrupt stored bucket coerces to NaN, and
        // `NaN <= 0` is FALSE — the zero gate below would PASS and the spend
        // would write NaN−1 (counter back to "full" = infinite uses). The
        // maxUses leg reads automation data (auto.usesMax ?? auto.uses ?? 0 —
        // not provably finite from this expression), so only a PRESENT
        // non-finite stored bucket is refused; an absent key keeps the
        // rules-true maxUses baseline. Refuse loudly naming the defect, ZERO
        // writes, no no_uses_remaining refusal row (developer guard — a
        // corrupt store is NOT an exhaustion face). Finiteness, not typeof.
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error(`[buffAllyHandler] Refusing ${action.name} uses gate — stored ${usesKey} is not a finite number:`, playerStats.name, storedUses);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        if (currentUses <= 0) {
            // Economy-exhausted refusal leaves a campaign log row (every-
            // automation-logs constitution; W13=A fleet pattern via
            // logFeatureRefusal — same no_uses_remaining token the sibling
            // tracked-uses gates carry, why mirroring gateBuffUses' Long Rest
            // copy in buffHandler.js).
            logFeatureRefusal(campaignName, {
                featureName: action.name,
                characterName: playerStats.name,
                reason: 'no_uses_remaining',
                why: 'no uses remaining (recharges on a Long Rest).',
            });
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
