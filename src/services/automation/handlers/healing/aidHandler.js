import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';


const AID_BUFF_NAME = 'Aid';

// Class A #1077 (B5-13 no-fallback law — #1072-fu1 handler-side slot family,
// the aidHandler SLOT faces; #1062's duration face below is UNTOUCHED): the
// retired fabrication tails FABRICATED Aid's base math onto a corrupt cast
// row — the `|| '5'` expression default (BOTH disk rows, public/data/spells.json
// + 2024/spells.json index "aid", author hpMaxIncreaseExpression '5 +
// ((spellSlotLevel - 2) * 5)'), the `|| 2` slot defaults and the `: 5`
// non-positive amount tail — laundering fabricated HP-max bumps into the
// target-selection popup and (via applyAid) the runtime writes. Validate-first
// (== null — a legal level 0 flows through), loud console.error naming the
// defect + the corrupt row, honest refusal (null — console-only per the
// B3-1/A5 family shape), zero writes.
function resolveAidSlotLevel(action, spell) {
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[aidHandler] refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    return action.spellSlotLevel || spell.level;
}

function getAidHpMaxIncrease(spell, slotLevel) {
    const expr = spell.automation?.hpMaxIncreaseExpression;
    if (typeof expr !== 'string' || expr.trim() === '') {
        console.error(`[aidHandler] getAidHpMaxIncrease: refusing — the spell row carries no hpMaxIncreaseExpression (both spells.json aid rows author '5 + ((spellSlotLevel - 2) * 5)'); corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const prof = 0;
    const level = spell.level;
    const amount = evaluateAutoExpression(expr, { level, proficiency: prof }, prof, level, slotLevel);
    if (typeof amount !== 'number' || !(amount > 0)) {
        console.error(`[aidHandler] getAidHpMaxIncrease: refusing — the disk expression did not resolve to a positive HP-max amount ("${expr}" → ${JSON.stringify(amount)}); corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    return amount;
}

// Class A #1062 (the #1060 faithfulHound cast-face duration sibling): the
// validated duration face (null = corrupt/missing — the caller refuses loudly,
// never fabricates; the retired `spell.duration || '8 hours'` tail). The disk
// rows (BOTH rulesets) author '8 hours' (owner ruling D4=A — LANE G1 comment
// in applyAid below), so a row without one is corrupt: the tail silently
// fabricated the duration into the target-selection popup and the buff-row
// write for exactly those rows.
function resolveAidDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1060
// faithfulHound cast-face duration idiom, re-shaped to the POST-SPEND doctrine.
// applyAid runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS aid spec), and handle()'s picker popup
// (aid_target_selection) has ZERO JSX consumers — a dead-end reached only via
// the slot-charging trigger/pipeline route. The W13=A refusal row
// (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no HP-max bump, no buff row, no
// clock, no log) — the #1153 post-spend reference shape. Shared by handle()
// (the picker lane) + applyAid() (the post-spend confirm lane); both call
// sites take the console-only shape (one row class → one shape).
function refuseMissingAidDuration(action) {
    console.error('[aidHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${AID_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Class A #1062 (the #1060 faithfulHound cast-face duration sibling): the
    // `spell.duration || '8 hours'` fabrication is DELETED. The disk rows (BOTH
    // rulesets) author '8 hours' (owner ruling D4=A), so the face only ever
    // fired on a corrupt/missing spell row — laundering a fabricated duration
    // into the target-selection popup and (via applyAid) the buff-row write.
    // Validate-first: loud console.error + honest popup, zero writes.
    const duration = resolveAidDuration(spell);
    if (!duration) return refuseMissingAidDuration(action);

    // Class A #1077: the retired `action.spellSlotLevel || spell.level || 2`
    // fabrication is DELETED — validate-first via the shared slot guard (loud
    // console.error + null refusal, ZERO writes), then the expression/amount
    // guards inside getAidHpMaxIncrease (also null-refusal, zero writes).
    const slotLevel = resolveAidSlotLevel(action, spell);
    if (slotLevel == null) return null;

    const rangeFt = rangeToFeet(auto.range || spell.range || '30 feet');
    const maxTargets = auto.maxTargets || 3;
    const hpIncrease = getAidHpMaxIncrease(spell, slotLevel);
    if (hpIncrease == null) return null; // the helper logged loudly (Class A #1077)

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'aid_target_selection',
            name: action.name,
            creatureTargets,
            range: auto.range || spell.range || '30 feet',
            rangeFt,
            maxTargets,
            hpIncrease,
            duration,
            attackerPos,
            automation: auto,
        },
    };
}

export async function applyAid(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1077: the retired `action.spellSlotLevel || spell.level || 2`
    // fabrication is DELETED — validate-first via the shared slot guard, then
    // the expression/amount guards inside getAidHpMaxIncrease; both refuse
    // with null (console-only per the B3-1/A5 family shape), ZERO writes.
    const slotLevel = resolveAidSlotLevel(action, spell);
    if (slotLevel == null) return null;
    const hpIncrease = getAidHpMaxIncrease(spell, slotLevel);
    if (hpIncrease == null) return null; // the helper logged loudly (Class A #1077) — zero writes

    // Class A #1062 (the #1060 faithfulHound cast-face duration sibling): the
    // `spell.duration || '8 hours'` fabrication is DELETED — validate-first,
    // refuse loudly with ZERO writes on a corrupt/missing-duration row (the
    // disk rows author '8 hours', so this face only ever fired on corrupt
    // rows, laundering the fabricated duration into the buff-row write below).
    const duration = resolveAidDuration(spell);
    if (!duration) return refuseMissingAidDuration(action);

    for (const targetName of targetNames) {
        const stored = getRuntimeValue(targetName, 'aidHpMaxIncrease', campaignName);
        const currentIncrease = Number(stored) || 0;
        const newIncrease = currentIncrease + hpIncrease;
        setRuntimeValue(targetName, 'aidHpMaxIncrease', newIncrease, campaignName);

        const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
        if (storedCurrentHp != null) {
            const currentHp = Number(storedCurrentHp);
            setRuntimeValue(targetName, 'currentHitPoints', currentHp + hpIncrease, campaignName);
        }

        // LANE G1 (owner ruling D4=A 2026-11-29): Aid authors '8 hours',
        // concentration FALSE on both disk rulesets ⇒ hour-scale ladder
        // class (< 24 h): FINITE 4,800 rounds at 1 round = 6 seconds + the
        // class DERIVED via sweepClassForRounds (4800 ⇒ 'rest': a short or
        // long rest sweeps the HP-max bump early, an initiative roll never
        // does; or count maturity, whichever seam hits first). The pre-fix
        // ghost call (no rounds/no until) was an immortal hold and restRules
        // carries NO aid-key cleanup lane (dossier census), so this clock is
        // the rest-class ender; the remove_aid_buff drain leg
        // (revertHpBuff('aidHpMaxIncrease'), clearExpirationEffects.js) is
        // the exact inverse of the aidHpMaxIncrease/currentHitPoints bump
        // above.
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_aid_buff', buffName: AID_BUFF_NAME, hpKey: 'aidHpMaxIncrease' }
        ], campaignName, rounds: 4800, until: sweepClassForRounds(4800) });

        const aidBuff = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(aidBuff) ? aidBuff : [];
        const existingAid = buffs.some(b => b.name === AID_BUFF_NAME);
        if (!existingAid) {
            buffs.push({
                name: AID_BUFF_NAME,
                effect: 'aid_hp_increase',
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: hpIncrease,
            isHealing: true,
            sourceName: playerStats.name,
            note: `${action.name} (+${hpIncrease} HP max)`,
        }).catch((e) => { console.error("[aidHandler] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetNames.length} target(s) gained +${hpIncrease} HP maximum from ${action.name}.`,
        },
    };
}
