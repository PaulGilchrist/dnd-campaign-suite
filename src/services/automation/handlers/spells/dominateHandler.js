import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollNpcSave } from './charmSpellUtils.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { sweepClassEarlyEndCopy } from '../../../rules/effects/durationLadder.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock, SLOT/SPELL-
// AWARE). The handler is shared by Dominate Person/Beast/Monster and derives the
// clock off the DISK ROW OF THE SPELL ACTUALLY CAST, threaded at action.spell,
// UPGRADED BY THE ROW'S OWN authored upcast ladder at action.spellSlotLevel:
//   Person/Beast 5e 'Up to 1 minute' ⇒ {10,'combat'}; 2024 'Concentration, up to
//   1 minute' ⇒ same class. Monster 'Up to 1 hour' (both rulesets) ⇒ {600,'rest'}
//   (hour-scale: rests sweep it, an initiative roll never does).
// G5 (owner ruling W3=A 2026-11-30 — UPCAST ENRICHMENT): the 5e rows now author
// the established `upcast_at_slot_level` shape, byte-true to each row's own
// higher_level prose — Person {5:'1_minute',6:'10_minutes',7:'1_hour',8:'8_hours',
// 9:'8_hours'} (prose: 6th→10 min, 7th→1 hour, 8th+→8 hours); Beast {4..8:
// '1_minute', 9:'8_hours'} (prose: 9th→8 hours); Monster {8:'1_hour',9:'8_hours'}
// (prose: 9th→8 hours). The 2024 rows author NO upcast prose at all (quoted in
// the G5 report) — Data Authority: silence is not a license to invent a ladder,
// so 2024 casts ride the base byte at every slot. PICK THE HIGHEST AUTHORED
// RUNG ≤ slot level, parse via the canonical clauseDurationClock; base
// casts byte-behave exactly as the G2 legs ({10,'combat'} / Monster {600,
// 'rest'}). Unparseable/missing text is LOUD and arms NO clock (MA-1215 never-
// fabricate). DOCTRINE: BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289, untouched); the
// damage+repeat-save ender is untouched; whichever seam/clock hits first ends it.
function resolveAuthoredDuration(spell, slotLevel) {
    const ladder = spell?.upcast_at_slot_level;
    if (!ladder || typeof ladder !== 'object' || !Number.isFinite(slotLevel)) {
        return spell?.duration;
    }
    let bestRung = null;
    for (const key of Object.keys(ladder)) {
        const rung = Number(key);
        if (!Number.isInteger(rung)) {
            console.error(`[dominateHandler] Non-numeric upcast_at_slot_level key "${key}" on ${spell?.name} — rung ignored (no-guess)`);
            continue;
        }
        if (rung <= slotLevel && (bestRung === null || rung > bestRung)) bestRung = rung;
    }
    return bestRung === null ? spell?.duration : ladder[String(bestRung)];
}

function resolveDominateClock(authoredDuration) {
    const clock = clauseDurationClock(authoredDuration);
    if (!clock) {
        console.error(`[dominateHandler] Unparseable authored duration "${authoredDuration}" — no backstop clock armed (concentration/repeat-save enders remain)`);
    }
    return clock;
}

async function recordDominateSuccess({ campaignName, casterName, spellName, targetName, dc, saveResult }) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: `save-${spellName.toLowerCase().replace(/\s+/g, '-')}`,
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against ${spellName}.`,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: spellName,
            // The awaited lane result carries saveBonus (SavePromptModal
            // buildResultDispatchDetail / App.jsx redispatch / createAutoResolvedSave
            // detail) — never a bare bonus; the tolerant read mirrors the fixpass#2
            // idiom (handlePlainDamage.js resolveDeathStrike).
            description: `${targetName} succeeded on WIS save (DC ${dc}) against ${spellName}. Roll: ${saveResult.roll ?? 0} + ${saveResult.saveBonus ?? saveResult.bonus ?? 0} = ${saveResult.total ?? 0}.`,
        },
    };
}

async function applyDominateCharm({ campaignName, casterName, spellName, targetName, dc, saveResult, clock }) {
    // Failed save: apply Charmed condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    // G2 D1=B backstop clock (spell-row-derived, see resolveDominateClock doc):
    // Person/Beast ⇒ {10,'combat'}, Monster ⇒ {600,'rest'}; concentration stays
    // the primary ender — whichever seam/clock hits first.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'dominated', condition: 'charmed' },
    ], campaignName, rounds: clock?.rounds, until: clock?.until });

    // fixpass#1278 (S250 Class D log-honesty, #1273 F3 incidental): TWO
    // FABRICATED clauses REMOVED — git 7945c6825, no ruling behind them:
    // (1) "regards them as a friendly acquaintance" is the CHARM-family book
    // text (the 5e Charm Person row, spells.json:1323), absent from every
    // Dominate row in BOTH editions; (2) "ends if caster/allies deal damage"
    // dropped the book's re-save — 5e: "Each time the target takes damage, it
    // makes a new wisdom saving throw against the spell. If the saving throw
    // succeeds, the spell ends."; 2024: "Whenever the target takes damage, it
    // repeats the save, ending the spell on itself on a success." Damage
    // alone never ends the spell. The surviving clauses are book-true in both
    // editions (telepathic link + command link; damage-then-save ender).
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: `${spellName} spell`,
        note: `${targetName} is Charmed by ${casterName}. You have a telepathic link with the target as long as you are on the same plane of existence. You can use this link to issue commands to the target (no action required). The spell ends when the target takes damage and succeeds on a WIS save.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: `save-${spellName.toLowerCase().replace(/\s+/g, '-')}`,
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against ${spellName} and is Charmed.`,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    // Sweep-claim copy is CLASS-TRUE (sweepClassEarlyEndCopy, lane C):
    // Person/Beast ('combat' rung) names the initiative-roll seam, Monster
    // ('rest' rung) never claims an initiative roll.
    const earlyEnd = clock ? sweepClassEarlyEndCopy(clock.until) : null;
    const earlyEndCopy = earlyEnd ? ` ${earlyEnd[0].toUpperCase()}${earlyEnd.slice(1)}.` : '';
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: spellName,
            // saveBonus lane-result read — same shape as recordDominateSuccess
            // (fixpass#2 idiom: the dispatch carries saveBonus, never bare bonus).
            description: `${targetName} failed WIS save (DC ${dc}) against ${spellName}. Roll: ${saveResult.roll ?? 0} + ${saveResult.saveBonus ?? saveResult.bonus ?? 0} = ${saveResult.total ?? 0} — ${targetName} is Charmed by ${casterName}. You have a telepathic link with the target and can issue commands to it (no action required). The spell ends if concentration is lost.${earlyEndCopy}`,
        },
    };
}

// Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2; #23 Heightened
// forwarding, owner ruling 2026-12-20 SESSION 29): NPC targets auto-resolve
// at cast time — this lane rolls the d20 itself (rollNpcSave), so an armed
// holder within 60 ft who can see the roller cancels the save's
// Advantage/Disadvantage to a single normal d20, mirroring the #777 save
// lanes (useLoggedDiceRollSaves.js maybeCancelSaveForcedMode) and the
// charm-lane CLA-295 gate. #23 DELIBERATELY FLIPPED B4-2's pinned Heightened
// asymmetry: the NPC dice now carry the Heightened disadvantage (the
// metaCtx.metamagicHeighten chokepoint fold — CLA-219: "every save lane
// honours the disadvantage"; owner ruling: "should behave like all other
// spells"), so the consult gates on EITHER flag the roll actually carries
// and consumption clears BOTH (all-or-nothing — no partial effects; either
// flag means the roll IS affected). The PLAYER branch routes through the
// extended SavePromptModal, which carries its own consume — never consulted
// here. A plain save is never consulted (the reaction stays armed). The
// consume owns the campaign-log row (restoreBalanceState.js addEntry); this
// lane stamps NO second row. rollNpcSave stays PURE (the #858 ruling) — the
// per-lane consult mirrors the idiom here, not in the shared helper.
// Hoisted sibling to keep handle under the §45 complexity ceiling (the
// compulsionHandler BATCH-2 extraction idiom — same shape).
async function maybeCancelSaveForcedMode({ isNpcTarget, campaignName, combatSummary, rollerName, rollName, saveAdvantage, saveDisadvantage }) {
    if (!isNpcTarget || (!saveAdvantage && !saveDisadvantage)) return { saveAdvantage, saveDisadvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, rollName, 'save');
    return cancelledBy ? { saveAdvantage: false, saveDisadvantage: false } : { saveAdvantage, saveDisadvantage };
}

// #23: the cast-line mode tail (the charm-lane idiom, charmSpellUtils.js
// charmOneTarget's dual tail) — hoisted to keep handle under the complexity
// ceiling (the B4-2 extraction idiom): the Heightened disadvantage now rides
// the cast line like every other spell's save lane ("one honest mode across
// the lane").
function describeSaveMode({ saveAdvantage, saveDisadvantage }) {
    return `${saveAdvantage ? ' with Advantage' : ''}${saveDisadvantage ? ' with Disadvantage' : ''}`;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const casterName = playerStats.name;
    const spellName = action.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
        // fixpass#1256 (S225 staged plan batch 1 — Dominate Beast/Monster/Person,
        // one shared handler per automation/index.js:542-544): the PAID slot
        // level rides the stamp — action.spellSlotLevel is the service-resolved
        // paid level in BOTH payment lanes (#1253 trace: generic lane stamps
        // metaCtx.slotLevel via SP-007; metamagic lane's modifiedSpell.level is
        // the effective level). Undefined on a slotless dispatch row → the
        // producer's honest-absent face (resolver falls to the attackName
        // lookup) — never fabricated.
        overchannelSpellLevel: action.spellSlotLevel,
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: spellName,
                description: 'No target selected. Dominate has no effect.',
            },
        };
    }

    // Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
    // rule (2024 PHB p.28): a 2024 creature immune to the Charmed condition
    // AUTOMATICALLY SUCCEEDS on effects imposing Charmed, regardless of spell
    // text. Dominate Person/Beast/Monster carry NO per-spell immunity clause in
    // either edition (Dominate is NOT one of the B2-4 charm-clause spells), so
    // this 2024 gate STANDS ALONE. Placed BEFORE the Restore Balance consult so
    // an immune target never consumes the armed reaction (the save never occurs).
    // Auto-success face mirrors suggestionHandler's landed 5.7 gate (save_result
    // success + null-roll ledger, immune popup, zero condition writes, no prompt).
    if (await isConditionImmune2024(targetInfo.target, characters, 'charmed')) {
        await addTargetResult(campaignName, {
            targetName,
            saveResult: 'success',
            roll: null,
            total: null,
            conditions: [],
            appliedDamage: 0,
        });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: `save-${spellName.toLowerCase().replace(/\s+/g, '-')}`,
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds on the save against ${spellName} (immune to the Charmed condition).`,
        }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: spellName,
                description: `${targetName} is immune to the Charmed condition — ${spellName} has no effect.`,
            },
        };
    }

    // Restore Balance (CLA-295, B4-2; #23 Heightened forwarding): the armed
    // flag is consumed here too — saves are d20 rolls, so the reaction
    // answers them like the attack lane. #23: the roll now carries BOTH
    // flags (the Heightened disadvantage transports to the NPC dice like
    // every other spell), so the consult gates on EITHER flag and consumption
    // clears BOTH (all-or-nothing — the #777/charm-lane doctrine).
    const isNpcTarget = targetInfo?.target?.type === 'npc';
    const { saveAdvantage, saveDisadvantage } = await maybeCancelSaveForcedMode({
        isNpcTarget,
        campaignName,
        combatSummary: targetInfo.cs,
        rollerName: targetName,
        rollName: spellName,
        saveAdvantage: auto.advantage || false,
        saveDisadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    const saveConfig = {
        targetName,
        attackerName: casterName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        advantage: saveAdvantage,
        disadvantage: saveDisadvantage,
        condition: 'charmed',
    };

    // NPC target auto-resolves at cast time (Blindness/Deafness isNpc law):
    // a save this handler rolls itself never arms a prompt. #23: BOTH flags
    // ride the dice (rollNpcSave's disadvantage arg — CLA-219 transport).
    const npcSave = isNpcTarget
        ? rollNpcSave(targetInfo.cs?.creatures?.find(c => c.name === targetName), dc, saveAdvantage, saveDisadvantage)
        : null;

    const { promptId, promise } = isNpcTarget
        ? createAutoResolvedSave(campaignName, saveConfig, npcSave)
        : createSaveListener(campaignName, saveConfig);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: spellName,
        description: `${casterName} casts ${spellName} on ${targetName}! ${targetName} must make a WIS save (DC ${dc})${describeSaveMode({ saveAdvantage, saveDisadvantage })} or become Charmed.`,
        promptId,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return recordDominateSuccess({ campaignName, casterName, spellName, targetName, dc, saveResult });
    }

    return applyDominateCharm({ campaignName, casterName, spellName, targetName, dc, saveResult, clock: resolveDominateClock(resolveAuthoredDuration(action.spell, action.spellSlotLevel)) });
}
