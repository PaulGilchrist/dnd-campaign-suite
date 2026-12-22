import { executeHandler } from '../../automation/index.js';

const MAZE_SPELL_NAMES = new Set(['maze']);

export async function triggerMaze(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!MAZE_SPELL_NAMES.has(spellName)) return null;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[mazeService] triggerMaze: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for maze');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'maze',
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
