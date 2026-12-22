import { executeHandler } from '../../automation/index.js';

export async function triggerFalseLife(spell, metaCtx, playerStats, campaignName, mapName) {
    const isFalseLife = (spell.name || '').toLowerCase() === 'false life';
    if (!isFalseLife) return null;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[falseLifeService] triggerFalseLife: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for false life');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    // Class A #1099 (B5-13 no-fallback law — orchestrator adjudication 2026-12-22):
    // the retired hardcoded `tempHpExpression: '2d4+4'` synthesis FABRICATED the
    // 2024-PHB value onto the automation block for BOTH editions. Benign on valid
    // casts — both editions' disk rows ship complete heal_at_slot_level ladders
    // (5e '1d4 + 4' base +5/slot; 2024 '2d4 + 4' base +5/slot), so the ladder leg
    // wins on every valid cast — but it (a) guaranteed falseLifeHandler's
    // validate-first refusal could never fire and (b) would roll the WRONG-EDITION
    // value on a 5e ladder-gap row. The service forwards the disk row only (the
    // automation block carries just the routing type); a ladder-gap row refuses
    // honestly at the handler (#1088-landed: loud console.error + null, zero
    // writes). An edition-AWARE value would KEEP a fallback — not law-derivable;
    // removal is the adjudicated shape.
    const action = {
        name: 'False Life',
        automation: {
            type: 'false_life',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[falseLife] Failed to execute False Life handler:', e);
        return null;
    }
}
