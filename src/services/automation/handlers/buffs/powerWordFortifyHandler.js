import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { setTempHp } from './tempHpService.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { rollExpression } from '../../../dice/diceRoller.js';

const POWER_WORD_FORTIFY_NAME = 'Power Word Fortify';

const PURE_ARITHMETIC = /^[\d\s+\-*/().]+$/;

// Returns { total } on success, or { error: true } when the expression can't produce HP.
function rollFortifyTempHp(expression) {
    const diceMatch = expression.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (diceMatch) {
        const result = rollExpression(expression);
        return result ? { total: result.total } : { error: true };
    }
    if (PURE_ARITHMETIC.test(expression)) {
        try {
            const total = new Function(`"use strict"; return (${expression});`)();
            if (typeof total === 'number' && isFinite(total)) {
                return { total: Math.round(total) };
            }
        } catch (e) {
            console.error('[powerWordFortify] Expression eval failed:', e);
        }
        return { error: true };
    }
    const numeric = parseInt(expression, 10);
    return isNaN(numeric) ? { error: true } : { total: numeric };
}

async function collectFortifyEligible(combatSummary, playerName, rangeFt) {
    const allyNames = getAllyList(playerName);
    const allyList = Array.isArray(allyNames) && allyNames.length > 0 ? allyNames : [];
    const effectiveAllies = allyList.length > 0 && allyList.some(a => a !== playerName)
        ? allyList
        : combatSummary.creatures?.map(c => c.name) || [];
    const eligible = [];

    for (const allyName of effectiveAllies) {
        const creature = combatSummary.creatures?.find(c => c.name === allyName);
        if (!creature) continue;
        if (await isWithinRange(playerName, allyName, rangeFt)) {
            eligible.push(creature);
        }
    }
    return eligible;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const maxTargets = auto?.maxTargets || 6;
    const rangeFt = auto?.range ? rangeToFeet(auto.range) : 60;
    const tempHpExpression = resolveTempHpExpression(auto, action);
    // Class A #1076-fu4 + the expression-family sibling: resolveTempHpExpression
    // refuses a corrupt cast row with null (loud console.error inside — the
    // temp-HP expression itself missing, or the spellSlotLevel placeholder
    // without any slot source) — honest refusal, ZERO writes (no pool roll, no
    // modal, no temp HP). The popup names BOTH corrupt faces honestly (the
    // console.error carries the exact one).
    if (tempHpExpression == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: POWER_WORD_FORTIFY_NAME,
                description: `${POWER_WORD_FORTIFY_NAME} could not resolve its temporary HP pool — the cast row is missing its temp-HP expression or the spell slot level the expression requires.`,
            },
        };
    }

    const roll = rollFortifyTempHp(tempHpExpression);
    if (roll.error) {
        return {
            type: 'popup',
            payload: { type: 'automation_info', name: POWER_WORD_FORTIFY_NAME, description: `${POWER_WORD_FORTIFY_NAME} failed to roll temporary HP.` },
        };
    }
    const totalTempHp = roll.total;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return null;
    }

    const eligible = await collectFortifyEligible(combatSummary, playerName, rangeFt);

    if (eligible.length === 0) {
        return {
            type: 'popup',
            payload: { type: 'automation_info', name: POWER_WORD_FORTIFY_NAME, description: `${POWER_WORD_FORTIFY_NAME}: No allies within range.` },
        };
    }

    const creatureTargets = eligible.map(c => ({ name: c.name, type: c.type, currentHp: c.currentHp, maxHp: c.maxHp }));

    return {
        type: 'modal',
        modalName: 'powerWordFortifyTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets,
            totalTempHp,
            tempHpExpression,
        },
    };
}

// The three real slot sources, in precedence order (a legal level 0 flows
// through — ?? not ||). Out-of-line to keep resolveTempHpExpression inside
// the eslint complexity budget (§45 hoist precedent — the guardianOfFaith
// validator hoists).
function resolveSlotLevel(auto, action) {
    return auto?.slotLevel ?? action?.metaCtx?.slotLevel ?? action?.spell?.level;
}

function resolveTempHpExpression(auto, action) {
    // Charter Class A (B5-13 no-fallback law — the #1076-fu4 slot-level
    // sibling, the expression-family face): the retired `|| '120'` /
    // `return '120'` tail FABRICATED the temp-HP pool expression for a
    // corrupt cast row — the disk row (2024 spells.json power-word-fortify)
    // AUTHORS tempHpExpression ('120 + ((spellSlotLevel - 7) * 5)'), so a
    // row without one is corrupt and the fabricated 120 minted a pool the
    // row never authored. Validate-first, the slot-level guard below: loud
    // console.error naming the defect + the corrupt row, honest refusal
    // (null — handle() refuses), ZERO writes.
    if (!auto?.tempHpExpression) {
        console.error(`[powerWordFortify] resolveTempHpExpression: refusing — the cast row authors no tempHpExpression (the disk row is the only source; never fabricate the pool). Corrupt cast row ${JSON.stringify(action?.spell ?? null)} (developer/data issue). No pool, no write.`);
        return null;
    }
    // Charter Class A (B5-13 no-fallback law — #1076-fu4 slot-level family):
    // the retired `... || playerStats.level || 7` tail FABRICATED Power Word
    // Fortify's spell slot onto a corrupt cast row — the CHARACTER level (and
    // the hardcoded 7) stood in for the spell slot level and drove the
    // spellSlotLevel substitution in the temp-HP pool expression (a lv20 caster
    // minted a 185-HP pool from a lv9 spell). The spellSlotLevel placeholder is
    // the ONLY reason a slot level is needed — an expression that never
    // substitutes it (the canonical 2024 row '120 + ((spellSlotLevel - 7) * 5)'
    // does) resolves without one. Validate-first (the three real slot sources;
    // a legal level 0 flows through) ONLY when the placeholder is used: loud
    // console.error naming the defect + the corrupt row, honest refusal (null —
    // handle() refuses), ZERO writes. The live cast lane always supplies
    // spell.level (the disk row) or metaCtx.slotLevel (upcast), so this face
    // only ever fired on a corrupt row.
    const usesSlotPlaceholder = auto.tempHpExpression.includes('spellSlotLevel');
    const slotLevel = resolveSlotLevel(auto, action);
    if (usesSlotPlaceholder && slotLevel == null) {
        console.error(`[powerWordFortify] resolveTempHpExpression: refusing — the expression substitutes spellSlotLevel but no slot level resolves (automation.slotLevel, metaCtx.slotLevel and spell.level all missing); corrupt cast row ${JSON.stringify(action?.spell ?? null)} (developer/data issue). No pool, no write.`);
        return null;
    }
    return auto.tempHpExpression.replace(/spellSlotLevel/g, String(slotLevel));
}

const refuse = (action, reason) => ({
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: POWER_WORD_FORTIFY_NAME,
        automationType: action?.automation?.type,
        description: reason,
    },
});

export async function confirmPowerWordFortify({ action, playerStats, campaignName, distribution, totalTempHp, tempHpExpression }) {
    const playerName = playerStats.name;
    const maxTargets = action?.automation?.maxTargets || 6;
    const targetNames = Object.keys(distribution);
    const totalAllocated = targetNames.reduce((sum, n) => sum + (Number(distribution[n]) || 0), 0);

    if (targetNames.length > maxTargets) {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'power_word_fortify_refused',
            name: POWER_WORD_FORTIFY_NAME,
            description: `${POWER_WORD_FORTIFY_NAME} refused — target_cap_exceeded (${targetNames.length} selected, max ${maxTargets})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[powerWordFortify:log-error]', e); });
        return refuse(action, `${POWER_WORD_FORTIFY_NAME}: cannot fortify ${targetNames.length} targets — max ${maxTargets}.`);
    }

    if (totalAllocated > totalTempHp) {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'power_word_fortify_refused',
            name: POWER_WORD_FORTIFY_NAME,
            description: `${POWER_WORD_FORTIFY_NAME} refused — pool_exceeded (${totalAllocated} allocated, pool ${totalTempHp})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[powerWordFortify:log-error]', e); });
        return refuse(action, `${POWER_WORD_FORTIFY_NAME}: allocated ${totalAllocated} temp HP exceeds the pool of ${totalTempHp}.`);
    }

    const results = [];

    for (const targetName of targetNames) {
        const grantAmount = distribution[targetName];
        if (grantAmount <= 0) continue;

        // setTempHp returns the value the bucket ACTUALLY holds (the max()
        // no-stack rule) — when the bucket keeps a higher existing value the
        // popup's breakdown note says so (copy-vs-effect honesty; the row
        // shape itself is owner-ratified W-LOGFAMILY territory, untouched).
        const bucketAmount = setTempHp(targetName, grantAmount, campaignName);
        const keptNote = Number(bucketAmount) > Number(grantAmount) ? ` (keeps higher ${bucketAmount})` : '';

        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7): temp HP is neither the heal hp_change family nor a bare
        // ability_use — the per-target allocation rides temp_hp with the
        // family's canonical stamps; the pool bytes (rolled expression) ride
        // the description (the old row's note/formula legs).
        await addEntry(campaignName, {
            type: 'temp_hp',
            targetName,
            amount: grantAmount,
            sourceName: POWER_WORD_FORTIFY_NAME,
            description: `${playerName} grants ${grantAmount} temporary hit points to ${targetName} from ${POWER_WORD_FORTIFY_NAME} (pool rolled ${tempHpExpression}).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[powerWordFortify] Error:', e); });

        results.push({ targetName, tempHpAmount: grantAmount, keptNote });
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const breakdown = results.map(r => `${r.targetName}: ${r.tempHpAmount}${r.keptNote}`).join(', ');
    // The "distributed" headline carries the DISTRIBUTED total (the sum the
    // breakdown actually shows) — never the pool: the picker allows partial
    // allocation, and a pool figure there self-contradicted its own breakdown
    // line. The pool rides as parenthetical context (the pool_exceeded
    // refusal copy's "allocated N … pool M" convention, mirrored).
    const distributedTotal = results.reduce((sum, r) => sum + r.tempHpAmount, 0);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: POWER_WORD_FORTIFY_NAME,
            automationType: action.automation.type,
            description: `${POWER_WORD_FORTIFY_NAME}: ${distributedTotal} temp HP distributed (pool ${totalTempHp}) — ${breakdown || 'none'}.`,
        },
    };
}
