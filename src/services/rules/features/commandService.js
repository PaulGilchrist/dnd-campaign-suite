import { executeHandler } from '../../automation/index.js';

export async function triggerCommand({ spell, commandChoice, metaCtx, playerStats, campaignName, mapName }) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    const slotLevel = metaCtx?.slotLevel || spell.level || 1;

    const action = {
        name: spell.name,
        automation: {
            type: 'command',
            commandChoice,
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane (the command modal payload rides it in
        // metaCtx; CommandModal forwards verbatim) and forwarded as the handler's
        // 5th arg — the grovel-prone immunity gate. Undefined when the cast flow
        // supplies no roster; the oracle enforces the monster face only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[commandService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
