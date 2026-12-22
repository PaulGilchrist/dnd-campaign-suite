import { setTempHp } from './tempHpService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const playerName = playerStats.name;

    let tempHpExpression = auto.tempHpExpression || '2d4+4';

    const spell = action.spell || {};
    // Class A #1077 (B5-13 no-fallback law — #1072-fu2 handler-side slot family):
    // the retired `|| 1` tail FABRICATED False Life's base slot onto a corrupt
    // cast row (no paid slot, no disk level) — the fabricated value selected the
    // heal_at_slot_level expression that drove the temp-HP roll. Validate-first
    // (== null — a legal level 0 flows through), loud console.error naming the
    // defect + the corrupt row, honest refusal (null — console-only per the
    // B3-1/A5 family shape), zero writes, no popup.
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[falseLifeHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const slotLevel = action.spellSlotLevel || spell.level;

    if (spell.heal_at_slot_level && spell.heal_at_slot_level[slotLevel]) {
        tempHpExpression = spell.heal_at_slot_level[slotLevel];
    }

    const result = rollExpression(tempHpExpression);
    if (!result) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name}: Could not roll temp HP (${tempHpExpression}).`,
                automation: auto,
            },
        };
    }

    const amount = result.total;

    setTempHp(playerName, amount, campaignName);

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7 — the B3-5 follow-on's owner ruling): temp HP is NEITHER the heal
    // hp_change family (the B3-5 sign-stamp law governs healing rows) NOR a
    // bare ability_use — the grant rides the temp_hp class with the family's
    // canonical stamps (targetName/amount/sourceName/description).
    await addEntry(campaignName, {
        type: 'temp_hp',
        targetName: playerName,
        amount,
        sourceName: action.name,
        description: `${playerName} gains ${amount} temporary hit points from ${action.name} (rolled ${tempHpExpression}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[falseLifeHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: Gained ${amount} temporary hit points (rolled ${tempHpExpression}).`,
            automation: auto,
        },
    };
}
