import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { rollNpcSave } from './charmSpellUtils.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Crown of
// Madness authors 'Concentration, up to 1 minute' on BOTH disk rows (#1264
// authored the 5e row; the 2024 row is the original — byte-identical duration
// strings, so this one constant parses identically for either ruleset) ⇒
// {rounds:10, until:'combat'} (canonical parser ×10). BACKSTOP ONLY —
// CONCENTRATION remains the primary ender (clearPendingExpirations,
// concentrationService.js:289, untouched); first seam wins.
// S247 FACE 3 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"): the #1271 record ("CoM arms NO
// repeat-WIS-save lane ... both books' end-of-turn repeat save is GM-adjudicated
// via the note/popup text ... unimplemented as a lane in BOTH rulesets") is
// RETIRED — both books DO grant the charmed target an end-of-turn repeat WIS
// save that ENDS THE SPELL on a success. 2014 PHB: "Also, the target can make a
// Wisdom saving throw at the end of each of its turns. On a success, the spell
// ends."; 2024 PHB: "The target repeats the save at the end of each of its turns,
// ending the spell on itself on a success." applyCrownCharm now stamps the
// CROWN_REPEAT_SAVE_MARKER lane marker below (only when the charm actually
// lands), and crownOfMadnessService.applyCrownOfMadnessTurnEnd adjudicates it at
// the turn-end seam (the #756 B/D template — owner ruling 2026-12-19 Q13 item 1,
// the holdMonsterService.applyHoldTurnEnd shape). The backstop clock stays armed;
// the repeat save is the RAW escape mechanism. First seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

// S247 FACE 3 (owner ruling 2026-12-23): the lane marker this handler stamps
// into the charmed condition meta (applyCrownCharm) and the turn-end consumer
// (crownOfMadnessService.applyCrownOfMadnessTurnEnd) keys on — stamped ONLY when
// the charm actually lands (a save success never reaches the stamp —
// never-fabricate, the holdMonsterHandler HOLD_REPEAT_SAVE_MARKER law). The field
// is 'crownRepeatSave', NOT the B/D 'repeatSave' ON PURPOSE (the
// holdMonsterHandler rationale): applyBlindnessDeafnessTurnEnd scans EVERY
// repeatSave-marked condition and its copy hardcodes Constitution — a CoM
// 'repeatSave' marker would double-adjudicate (two saves per turn) and mislabel
// the WIS save. The handler owns the constant (single source); the consumer
// imports it.
export const CROWN_REPEAT_SAVE_MARKER = 'crownRepeatSave';

async function recordCrownSaveSuccess({ campaignName, casterName, action, targetName, dc, saveResult }) {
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
        rollType: 'save-crown-of-madness',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against Crown of Madness.`,
    }).catch((e) => { console.error("[crownOfMadness] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} succeeded on WIS save against Crown of Madness.`,
        },
    };
}

async function applyCrownCharm({ campaignName, casterName, action, playerStats, targetName, dc, saveResult }) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);

    // S247 FACE 3 (owner ruling 2026-12-23): stamp the repeat-WIS-save lane
    // marker into the charmed condition meta (the #756 B/D template —
    // crownOfMadnessService.applyCrownOfMadnessTurnEnd adjudicates it at the
    // turn-end seam; holdMonsterHandler.applyParalyzedOnFail is the shape). The
    // marker is SELF-CONTAINED — dc + ability ride ON it, NOT on the meta top
    // level: the charmed meta slot is SHARED with the charm lane
    // (charmSpellUtils.applyCharmFailure writes {dc, ability} and its spread
    // PRESERVES an existing marker), so a top-level dc read could mis-roll the
    // CoM repeat at a LATER charm's DC — the marker's own dc is always THIS
    // CoM cast's. ability derives from the save type with the rules-defined WIS
    // default (the holdMonsterHandler idiom; both books' CoM save is Wisdom).
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        charmed: {
            ...(existingMeta.charmed || {}),
            [CROWN_REPEAT_SAVE_MARKER]: {
                source: casterName,
                featureName: action.name,
                dc,
                ability: String(action.automation?.saveType || 'WIS').toLowerCase(),
            },
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration
        // DC IS the caster's spell-save DC (the cached builder value), never an
        // invented formula. Class A (gated item 2): the retired
        // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row —
        // loud refusal + skip the stamp.
        const concentrationDc = playerStats.spellAbilities?.saveDc;
        if (!concentrationDc) {
            console.error('[crownOfMadness] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        } else {
            addConcentration(combatSummary, casterName, 'Crown of Madness', concentrationDc);
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
        }
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Crown of Madness spell',
        note: `${targetName} is Charmed by ${casterName}. On each of its turns, ${targetName} must use its action to make a melee attack against a creature chosen by ${casterName} before moving. At the end of each of its turns, ${targetName} can repeat the Wisdom saving throw — on a success, the spell ends.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[crownOfMadness] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-crown-of-madness',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save and is Charmed by Crown of Madness.`,
    }).catch((e) => { console.error("[crownOfMadness] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} failed WIS save and is Charmed by Crown of Madness. On each of its turns, ${targetName} must use its action to make a melee attack against a creature chosen by ${casterName} before moving. At the end of each of its turns, ${targetName} can repeat the Wisdom saving throw — on a success, the spell ends.`,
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

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No target selected. Crown of Madness has no effect.',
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
        rollName: action.name,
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
        abilityName: action.name,
        description: `${casterName} casts Crown of Madness on ${targetName}! ${targetName} must make a WIS save (DC ${dc})${describeSaveMode({ saveAdvantage, saveDisadvantage })} or become Charmed.`,
        promptId,
    }).catch((e) => { console.error("[crownOfMadness] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return recordCrownSaveSuccess({ campaignName, casterName, action, targetName, dc, saveResult });
    }

    return applyCrownCharm({ campaignName, casterName, action, playerStats, targetName, dc, saveResult });
}
