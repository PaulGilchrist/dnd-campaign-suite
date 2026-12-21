import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const flySpeed = auto.flySpeed === '2x_speed'
        ? Math.max(30, playerStats.speed || 30) * 2
        : auto.flySpeed;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const isAlreadyActive = activeBuffs.some(b => b.name === action.name && b.leapEffect);

    if (isAlreadyActive) {
        const usesKey = 'psionicEnergy';
        // Canonical resolver shape (A3 protectiveFieldHandler fixpass#583 /
        // guardedMindHandler CLA-027 canon): max via ?? so an explicit max:0 is
        // honored — `||` resurrected the 6 default over a genuine 0 pool.
        const defaultMax = playerStats._trackedResources?.[usesKey]?.max ?? 6;
        const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
        const currentUses = Number(storedUses ?? defaultMax);

        // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 5, the
        // autoRerollHandler:448-467 twin — SINGLE-operand form per the SESSION
        // 29 wave-77 absent-stored ruling, digest #25 residual): a corrupt
        // stored bucket coerces to NaN, AND — the divergent face the TIER-2
        // two-operand presence form missed (stored absent → first operand
        // FALSE) — an ABSENT stored bucket flows the corrupt _trackedResources
        // max into currentUses the same way. `NaN <= 0` is FALSE: the zero gate
        // below would PASS and the refresh spend would write NaN−1 (counter
        // back to "full" = infinite uses). The guard validates the resolved
        // counter's finitude REGARDLESS of stored presence (the
        // healingHandler:626 / reactionDamageHandler:181 fail-closed idiom).
        // Refuse loudly naming the defect, ZERO writes (the refresh is denied —
        // the active buff is untouched). Finiteness, not typeof.
        if (!Number.isFinite(currentUses)) {
            console.error('[telekineticLeapHandler] Refusing Telekinetic Leap refresh spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):', playerName, { storedUses, defaultMax });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }

        if (currentUses <= 0) {
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} is already active. Spend a Psionic Energy Die to refresh, or wait for end of turn to expire.`,
                    automation: auto,
                },
            };
        }

        await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} refreshed — spent 1 Psionic Energy Die. Fly Speed ${flySpeed} ft until end of turn.`,
                automation: auto,
            },
        };
    }

    const leapEffect = {
        name: action.name,
        effect: 'telekinetic_leap',
        flySpeed: flySpeed,
        duration: auto.duration || 'until_end_of_turn',
        leapEffect: true,
    };

    const newBuffs = [...activeBuffs, leapEffect];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated — Fly Speed ${flySpeed} ft until end of turn.`,
            automation: auto,
        },
    };
}
