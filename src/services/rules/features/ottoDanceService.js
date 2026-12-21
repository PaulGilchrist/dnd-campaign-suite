import { executeHandler } from '../../automation/index.js';

export async function triggerOttoDance(spell, metaCtx, playerStats, campaignName, mapName) {
    const isOttoDance = (spell.name || '').toLowerCase() === "otto's irresistible dance" || (spell.name || '').toLowerCase() === 'irresistible dance';
    if (!isOttoDance) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    const slotLevel = metaCtx?.slotLevel || spell.level || 6;

    const action = {
        name: spell.name,
        automation: {
            type: 'ottos_dance',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // B2-4: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg
        // — the cast-time charm-immunity gate (W12(a) precedent). Undefined when
        // the cast flow supplies no roster; the oracle then enforces the monster
        // face (monsters.json) only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[ottoDanceService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
