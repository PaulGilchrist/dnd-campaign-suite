import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

// #34(iii) disposition (fixpass #1046, SESSION 34 wave 2 — ORCHESTRATOR
// ADJUDICATION LEDGER): the `banishment` targetEffect below is the EXILE
// MARKER — it tracks the demiplane exile + the return/permanent leg (the
// isBanishmentBlocked attack-blocking pair + the duration:'Concentration'
// expiry + the permanent-type branch). It is NOT a CONDITION IMPOSITION, so
// the condition-immunity gate (ruling 5.7 / isConditionImmune2024 /
// playerIsImmuneToCondition — PHB-conditions-only scope) does NOT apply to it.
// BOOK: no book lists "banished" as a PHB condition with a declared-immunity
// face; the marker is the app's exile-tracking device, not a condition a
// creature can be immune to. Do NOT add an immunity oracle consult keyed on
// the banishment te — it would match no declared immunity (silent no-op).

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Banishment
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' (the row this file's te stamps verbatim) ⇒
// canonical parser ×10 ⇒ {rounds:10, until:'combat'}. BACKSTOP ONLY —
// CONCENTRATION remains the primary ender (clearPendingExpirations,
// concentrationService.js:289, untouched); whichever seam/clock hits first ends
// it. The permanent-type (extraplanar) branch and the return leg riding the
// anchor entry are untouched law (fix#33/#36 lane).
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

function getBanishmentEffects() {
    return (getRuntimeValue('campaign', 'targetEffects') || []).filter(te => te.effect === 'banishment');
}

// isCreatureTrappedInBanishment: DEAD EXPORT — REMOVED 2026-11-30 (owner
// ruling W7=A, trapped-check retirement sweep, superseding the #1875 lane's
// KEEP-as-API-pin judgement). Zero non-test callers repo-wide and unused
// inside this module (isBanishmentBlocked below reads getBanishmentEffects()
// directly). Its export-only test lanes retired in the same change; the
// inline UI duplicate (AreaEffectTargetModalBase.jsx) never imported it.

/**
 * True when an attack/effect between attacker and target must be blocked by
 * a Banishment demiplane. Allowed only when both are banished by the same caster.
 */
export function isBanishmentBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;
    const banishmentEffects = getBanishmentEffects();
    if (banishmentEffects.length === 0) return false;

    const attackerTrapped = banishmentEffects.some(te => te.target === attackerName);
    const targetTrapped = banishmentEffects.some(te => te.target === targetName);

    if (!attackerTrapped && !targetTrapped) return false;
    if (attackerTrapped && targetTrapped) {
        const attackerSources = banishmentEffects
            .filter(te => te.target === attackerName)
            .map(te => te.source);
        return !banishmentEffects.some(te => te.target === targetName && attackerSources.includes(te.source));
    }
    return true;
}

// Creature types that get permanently banished when the spell lasts 1 minute
const PERMANENT_BANISHMENT_TYPES = new Set([
    'aberration',
    'celestial',
    'elemental',
    'fey',
    'fiend',
]);

async function banishFailingTarget({ campaignName, casterName, action, targetName, dc, targetCreature, saveResult }) {
    // Apply Incapacitated condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'incapacitated');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'incapacitated'], campaignName);

    // Store condition metadata
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        incapacitated: {
            ...(existingMeta.incapacitated || {}),
            dc,
            ability: 'cha',
        },
    }, campaignName);

    // Check if target is a creature type that gets permanently banished
    const creatureType = (targetCreature?.monsterType || '').toLowerCase().replace(/\s+/g, '');
    const isPermanentType = PERMANENT_BANISHMENT_TYPES.has(creatureType);
    const permanentNote = isPermanentType
        ? ' (permanent banishment - target will not return)'
        : '';

    // Add banishment target effect
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const existingBanishment = targetEffects.filter(te => te.effect !== 'banishment' || te.target !== targetName || te.source !== casterName);
    writeTargetEffectsBucket([
        ...existingBanishment,
        {
            effect: 'banishment',
            target: targetName,
            source: casterName,
            duration: 'Concentration, up to 1 minute',
            permanent: isPermanentType,
        },
    ], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['incapacitated'],
        appliedDamage: 0,
    });

    // Register expirations: remove condition + remove target effect badge + break concentration
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'incapacitated' },
        { type: 'remove_target_effect', effectKey: 'banishment', target: targetName, source: casterName },
        { type: 'break_concentration', spell: action.name },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-banishment',
        targetName,
        saveDc: dc,
        saveType: 'CHA',
        success: false,
        description: `${targetName} failed CHA save against ${action.name} and is banished.${permanentNote}`,
    }).catch((e) => { console.error("[banishment] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Incapacitated',
        reason: action.name,
        note: `${targetName} is Incapacitated by ${action.name} (banished to demiplane).${permanentNote}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[banishment] Error:", e); });
}

async function resolveBanishmentTargets(action, auto, campaignName, casterName) {
    const banishmentTargets = action.metaCtx?.banishmentTargets;
    if (banishmentTargets && Array.isArray(banishmentTargets) && banishmentTargets.length > 0) {
        return { targetNames: banishmentTargets, popup: null };
    }

    const providedTargetName = auto.targetName || action.targetName;
    if (providedTargetName) {
        return { targetNames: [providedTargetName], popup: null };
    }

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;
    if (!targetName) {
        return {
            targetNames: null,
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    description: `No target selected. ${action.name} has no effect.`,
                },
            },
        };
    }
    return { targetNames: [targetName], popup: null };
}

// Restore Balance (CLA-295, owner ruling 6.1 2026-12-21 — #911 observation;
// mirrors fixpass#907's landed compulsionHandler shape): NPC targets
// auto-resolve at cast time — this lane rolls the d20 itself
// (npcBanishmentSaveResult), so an armed holder within 60 ft who can see the
// roller cancels the save's Advantage/Disadvantage to a single normal d20,
// mirroring the #777 save lanes and the #907/B4-2 dominate/crown twins. The
// consult gates on EITHER flag the roll actually carries and consumption
// clears BOTH (all-or-nothing — no partial effects; either flag means the
// roll IS affected). A plain save is never consulted (the reaction stays
// armed). The PLAYER branch routes through the extended SavePromptModal,
// which carries its own consume — never consulted here. The consume owns
// the campaign-log row (restoreBalanceState.js addEntry); this lane stamps
// NO second row. Hoisted sibling to keep handle under the complexity
// ceiling (the compulsionHandler BATCH-2 extraction idiom — same shape).
async function maybeCancelSaveForcedMode({ isNpcTarget, campaignName, combatSummary, rollerName, rollName, saveAdvantage, saveDisadvantage }) {
    if (!isNpcTarget || (!saveAdvantage && !saveDisadvantage)) return { saveAdvantage, saveDisadvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, rollName, 'save');
    return cancelledBy ? { saveAdvantage: false, saveDisadvantage: false } : { saveAdvantage, saveDisadvantage };
}

// CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape) + owner
// ruling 6.1 (2026-12-21, #911 observation): the CAST-TIME mode flags,
// derived ONCE — the Heightened disadvantage plus the spell's own advantage
// lane (no producer stamps advantage on this spell; the derivation mirrors
// the #907 twins so the consult gate sees the same two-flag shape). Hoisted
// sibling to keep handle under the complexity ceiling (the compulsionHandler
// BATCH-2 extraction idiom — same shape).
function deriveCastSaveModeFlags(action, auto) {
    return {
        saveAdvantage: auto.advantage || false,
        saveDisadvantage: !!action.metaCtx?.metamagicHeighten,
    };
}

// CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape): BOTH
// effective flags ride the NPC dice — rollSaveForCreature's 4th positional
// is the disadvantage, the 5th the advantage — like every other spell's
// save lane. Ruling 6.1 (#959): the flags are the EFFECTIVE ones (post-
// Restore-Balance consult), never the raw cast-time pair.
function npcBanishmentSaveResult(targetCreature, dc, saveAdvantage, saveDisadvantage) {
    return rollSaveForCreature(targetCreature, 'CHA', dc, saveDisadvantage, saveAdvantage);
}

async function banishmentSavedLeg({ campaignName, casterName, action, targetName, dc, saveResult }) {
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
        rollType: 'save-banishment',
        targetName,
        saveDc: dc,
        saveType: 'CHA',
        success: true,
        description: `${targetName} succeeded on CHA save against ${action.name}.`,
    }).catch((e) => { console.error("[banishment] Error:", e); });
}

// fixpass#1260 (S225 staged plan batch 2 — the gated-lane CLA-312 face): the
// PAID slot level derivation. action.spell carries the producer's upcastLevel
// IFF the cast is an upcast (SpellDetailPopup :592/:602); the base cast IS at
// base level — so `upcastLevel ?? level` IS the paid level (#1253 trace §5:
// no runner changes; the runner metaOf is bare, :558). A spell-less dispatch
// row (GM/registry lane) carries neither face → undefined → the producer's
// honest-absent face (damageRollback stamps no key; the resolver falls to the
// attackName lookup) — never fabricated. Module scope: the `?.`/`??` branches
// stay out of handle()'s complexity budget.
function resolvePaidSpellLevel(action) {
    return action.spell?.upcastLevel ?? action.spell?.level;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No creatures in combat. ${action.name} has no effect.`,
            },
        };
    }

    const casterName = playerStats.name;

    // CLA-219 + ruling 6.1: derive the CAST-TIME mode flags ONCE via the
    // hoisted helper (the compulsionHandler BATCH-2 extraction idiom); they
    // feed the per-target Restore Balance consult below — the EFFECTIVE flags
    // ride BOTH legs: the NPC dice (npcBanishmentSaveResult → rollSaveFor-
    // Creature's advantage/disadvantage positionals) and the honest
    // saveConfig row (the prompt leg).
    const { saveAdvantage: castSaveAdvantage, saveDisadvantage: castSaveDisadvantage } = deriveCastSaveModeFlags(action, auto);

    // Get target names from metaCtx (multi-target) or single targetName
    const { targetNames, popup: targetPopup } = await resolveBanishmentTargets(action, auto, campaignName, casterName);
    if (targetPopup) return targetPopup;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'CHA',
        saveDc: dc,
        attackScope: 'single',
        // fixpass#1260 (S225 staged plan batch 2 — Banishment): the PAID slot
        // level rides the stamp via the CLA-312 face (resolvePaidSpellLevel
        // above — the derivation lives out of handle()'s complexity budget).
        overchannelSpellLevel: resolvePaidSpellLevel(action),
    });

    // Set concentration on the caster
    const combatSummary = await getCombatContext(campaignName);
    if (combatSummary) {
        addConcentration(combatSummary, casterName, action.name, dc);
    }

    let banishedCount = 0;
    let savedCount = 0;
    const banishedTargets = [];
    const savedTargets = [];

    for (const targetName of targetNames) {
        const targetCreature = cs.creatures.find(c => c.name === targetName);
        const isTargetNpc = targetCreature && targetCreature.type !== 'player';

        // Restore Balance (CLA-295, owner ruling 6.1): the armed flag is
        // consumed here per target — saving throws ARE d20 rolls, so the
        // reaction answers them like the attack lane. The consult gates on
        // EITHER flag the roll actually carries and consumption clears BOTH
        // (all-or-nothing — the #777/charm-lane doctrine). One use answers
        // one affected roll: the consume clears the armed flag, so a
        // multi-target upcast past the first affected target consults an
        // already-spent reaction (null) and its save keeps its mode.
        const { saveAdvantage, saveDisadvantage } = await maybeCancelSaveForcedMode({
            isNpcTarget: isTargetNpc,
            campaignName,
            combatSummary: cs,
            rollerName: targetName,
            rollName: action.name,
            saveAdvantage: castSaveAdvantage,
            saveDisadvantage: castSaveDisadvantage,
        });

        const saveConfig = {
            targetName,
            saveType: 'CHA',
            saveDc: dc,
            dcSuccess: 'none',
            advantage: saveAdvantage,
            disadvantage: saveDisadvantage,
        };

        // NPC target auto-resolves at cast time (Blindness/Deafness isNpc
        // law): a save this handler rolls itself never arms a prompt. #907:
        // BOTH effective flags ride the dice (CLA-219 transport).
        const npcSave = isTargetNpc ? npcBanishmentSaveResult(targetCreature, dc, saveAdvantage, saveDisadvantage) : null;

        const { promptId, promise } = isTargetNpc
            ? createAutoResolvedSave(campaignName, saveConfig, npcSave)
            : createSaveListener(campaignName, saveConfig);

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} must make a CHA save (DC ${dc}) or be banished.`,
            promptId,
        }).catch((e) => { console.error("[banishment] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await banishmentSavedLeg({ campaignName, casterName, action, targetName, dc, saveResult });
            savedTargets.push(targetName);
        } else {
            banishedCount++;
            await banishFailingTarget({ campaignName, casterName, action, targetName, dc, targetCreature, saveResult });
            banishedTargets.push(targetName);
        }
    }

    const summary = banishedCount > 0
        ? `${banishedCount} creature(s) banished: ${banishedTargets.join(', ')}. ${savedCount} creature(s) saved: ${savedTargets.join(', ')}.`
        : `No creatures banished. ${savedCount} creature(s) saved: ${savedTargets.join(', ')}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
