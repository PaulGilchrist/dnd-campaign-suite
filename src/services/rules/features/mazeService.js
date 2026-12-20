import { executeHandler } from '../../automation/index.js';

const MAZE_SPELL_NAMES = new Set(['maze']);

export async function triggerMaze(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!MAZE_SPELL_NAMES.has(spellName)) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    const slotLevel = metaCtx?.slotLevel || spell.level || 8;

    const action = {
        name: spell.name,
        automation: {
            type: 'maze',
            saveDc: spellSaveDc,
            // B2-3 (owner ruling): NO saveType — Maze grants no saving throw
            // (SRD-verified; neither data row declares one; escape is a DC 20
            // Intelligence (Investigation) check on the target's turn). The
            // former synthesized saveType:'WIS' was a dead write — the sole
            // consumer (mazeHandler.handle via executeHandler) reads only
            // auto.saveDc. Removed; do not re-add.
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[mazeService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
