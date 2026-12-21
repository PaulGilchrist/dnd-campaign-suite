import { executeHandler } from '../../automation/index.js';

export async function triggerConfusion(spell, metaCtx, playerStats, campaignName, mapName) {
    const isConfusion = (spell.name || '').toLowerCase() === 'confusion';
    if (!isConfusion) return null;

    let spellSaveDc;
    if (metaCtx?.spellSaveDc == null) {
        if (playerStats.spellAbilities?.saveDc == null) {
            if (playerStats.proficiency == null) {
                console.error('[confusionService] triggerConfusion: playerStats.proficiency is missing');
                throw new Error('playerStats.proficiency is required for confusion');
            }
            spellSaveDc = 8 + playerStats.proficiency;
        } else {
            spellSaveDc = playerStats.spellAbilities.saveDc;
        }
    } else {
        spellSaveDc = metaCtx.spellSaveDc;
    }

    const action = {
        name: spell.name,
        automation: {
            type: 'confusion',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: metaCtx?.slotLevel || spell.level,
        metaCtx,
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg —
        // the cast-time immunity gate (incapacitated consult). Undefined when the
        // cast flow supplies no roster; the oracle enforces the monster face only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[confusionService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
