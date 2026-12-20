import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const OVERCHANNEL_KEY = 'Overchannel_useCount';

export async function handle(action, playerStats, _campaignName, _mapName) {
    const usesKey = OVERCHANNEL_KEY;

    const storedUseCount = getRuntimeValue(playerStats.name, usesKey);
    const currentUseCount = Number(storedUseCount ?? 0);
    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE M lane 12
    // idiom — BARE form): the default leg is the literal 0 (provably finite),
    // so ANY non-finite currentUseCount can ONLY be a corrupt stored
    // Overchannel_useCount bucket. A NaN count flows into the consumption leg
    // below — nextUseCount = NaN + 1 — and the label legs fabricate
    // "Use #NaN" / "take NaNd12 necrotic damage" (the fabrication this guard
    // kills; the pipeline charge-write leg is damageCalculation.js
    // computeOverchannel — FENCE R, a separate dispatch). Refuse loudly
    // naming the defect with this lane's own popup, ZERO writes, no
    // refusal-log row (developer guard). Finiteness, not typeof.
    if (!Number.isFinite(currentUseCount)) {
        console.error('[overchannelHandler] Refusing Overchannel use read — stored Overchannel_useCount is not a finite number:', playerStats.name, storedUseCount);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored Overchannel_useCount counter is invalid. Nothing was spent.`,
                automation: action.automation,
            },
        };
    }

    const nextUseCount = currentUseCount + 1;
    const useLabel = nextUseCount === 1 ? 'First use' : `Use #${nextUseCount}`;
    const damageNote = nextUseCount === 1 ? 'no adverse effect' : `take ${Math.max(2, nextUseCount)}d12 necrotic damage per spell slot level`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name}: You can deal maximum damage with a Wizard spell (slot levels 1-5) on the turn you cast it. ${useLabel}: ${damageNote}.`,
            automation: action.automation,
        },
    };
}

export function getOverchannelNecroticDamage(spellLevel, useCount) {
    const spellSlotLevel = spellLevel || 1;
    if (useCount <= 1) {
        return 0;
    }
    const dicePerLevel = Math.max(2, useCount);
    return {
        formula: `${dicePerLevel}d12`,
        damageType: 'Necrotic',
        ignoresResistance: true,
        ignoresImmunity: true,
        perSpellLevel: true,
        expression: `${dicePerLevel * spellSlotLevel}d12`,
    };
}
