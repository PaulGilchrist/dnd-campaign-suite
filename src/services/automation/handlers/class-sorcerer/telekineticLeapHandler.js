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

        // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 5 —
        // the autoRerollHandler:448-467 twin, same _trackedResources default
        // shape): a corrupt stored bucket coerces to NaN, and `NaN <= 0` is
        // FALSE — the zero gate below would PASS and the refresh spend would
        // write NaN−1 (counter back to "full" = infinite uses). TWO-operand
        // presence form: the defaultMax leg reads _trackedResources (not
        // provably finite from this expression), so only a PRESENT non-finite
        // stored bucket is refused; an absent key keeps the rules-true
        // defaultMax baseline. Refuse loudly naming the defect, ZERO writes
        // (the refresh is denied — the active buff is untouched). Finiteness,
        // not typeof.
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error('[telekineticLeapHandler] Refusing Telekinetic Leap refresh spend — stored psionicEnergy is not a finite number:', playerName, storedUses);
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
