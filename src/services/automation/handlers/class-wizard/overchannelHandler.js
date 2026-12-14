import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const OVERCHANNEL_KEY = 'Overchannel_useCount';

export async function handle(action, playerStats, _campaignName, _mapName) {
    const usesKey = OVERCHANNEL_KEY;

    const currentUseCount = Number(getRuntimeValue(playerStats.name, usesKey) ?? 0);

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
