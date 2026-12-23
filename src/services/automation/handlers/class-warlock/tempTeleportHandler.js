import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { getEffectDefinition, registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { applyTeleportTokenMove } from '../../../combat/teleportService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

function isIllusionActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    return (Array.isArray(stored) ? stored : []).some(b => b.effect === 'create_illusion');
}

function getAvailableSpellSlotLevel(playerStats) {
    for (let lvl = 2; lvl <= 9; lvl++) {
        const key = `spell_slots_level_${lvl}`;
        const max = playerStats.spellAbilities?.[key] || 0;
        const current = getRuntimeValue(playerStats.name, key, null);
        const available = current != null ? Math.min(max, Number(current)) : max;
        if (available > 0) {
            return lvl;
        }
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action?.automation || {};

    if (auto?.effect === 'moonlight_step_teleport') {
        const usesKey = 'moonlightStepUses';
        // fixpass#1269 (S234 census): book face — Moonlight Step uses = Wisdom
        // modifier "(minimum of once)" [#1265 8-mirror]. This default leg (read
        // when the runtime bucket is absent — a fresh character — or null, the
        // Long-Rest null re-arm) must carry that floor. The bare 'WIS modifier'
        // resolved to the RAW modifier, denying a WIS ≤ 0 Moon druid the book's
        // 1 use where this lane's seed (wisGatedPool) + sheet max already floor
        // to 1. '_min_1' is the established floor idiom (evaluator →
        // Math.max(1, …); sibling 2024 rows + mistyWandererHandler author it).
        const usesMax = evaluateAutoExpression('WIS modifier_min_1', playerStats);
        const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
        const currentUses = Number(storedUses ?? usesMax);
        // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE W lane 5
        // — the autoRerollHandler:451-467 twin, same evaluator-backed default
        // leg): a corrupt stored bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — the gate below would PASS and the teleport modal
        // would open; the confirm leg then executes the teleport while the
        // spend's `> 0` skip consumes nothing = FREE TELEPORT. TWO-operand
        // presence form: the default leg evaluates 'WIS modifier' (not provably
        // finite from this expression), so only a PRESENT non-finite stored
        // bucket is refused; an absent key keeps the rules-true usesMax default.
        // Refuse loudly naming the defect, ZERO writes, no refusal row — and NO
        // spell-slot fallback (a corrupt store is NOT an exhaustion face).
        // Finiteness, not typeof.
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error('[tempTeleportHandler] Refusing Moonlight Step uses gate — stored moonlightStepUses is not a finite number:', playerStats.name, storedUses);
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        if (currentUses <= 0) {
            const slotLevel = getAvailableSpellSlotLevel(playerStats);
            if (slotLevel !== null) {
                return {
                    type: 'modal',
                    modalName: 'moonlightStepFallback',
                    payload: {
                        action,
                        playerStats,
                        campaignName,
                        slotLevel,
                    },
                };
            }
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} has no uses remaining. Recharges on a Long Rest.`,
                    automation: auto,
                },
            };
        }
    }

    // CLA-366: Trickster's Transposition only triggers as part of the Bonus
    // Action that creates or moves the Invoke Duplicity illusion. Refuse with
    // nothing to swap with — no modal, no state, refusal logged.
    if (auto?.effect === 'teleport_swap_with_illusion' && !isIllusionActive(playerStats.name, campaignName)) {
        const refusalText = `${action.name}: Your Invoke Duplicity illusion is not active — there is no illusion to swap places with.`;
        // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
        // the hand-rolled row (name: not abilityName:, no machine reason, no
        // 'Nothing spent.', abbreviated automationType 'transposition_refused') is
        // replaced by the fleet logFeatureRefusal row — automationType follows the
        // <feature-slug>_refused law (Trickster's Transposition →
        // tricksters_transposition_refused); popup stays byte-identical; nothing
        // spent (the refusal sits before the modal/spend).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'illusion_not_active', why: 'your Invoke Duplicity illusion is not active — there is no illusion to swap places with.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'teleport',
        // fixpass#1061 (ledger #34(i) deferred lane): the payload carries the
        // `characters` roster (executeHandler's 5th arg) through the modal
        // hosts (CharActionModals spread / TeleportBlock forward) to
        // confirmTeleport — the shadow_step_teleport leg consults the 2024
        // Blinded-immunity oracle at its save seam. A roster-miss degrades
        // honestly through the oracle (never a fabricated face).
        payload: { action, playerStats, campaignName, characters },
    };
}

function consumeSpellSlot(playerName, playerStats, campaignName, consumedSlotLevel) {
    if (!consumedSlotLevel) return;
    const slotKey = `spell_slots_level_${consumedSlotLevel}`;
    const current = getRuntimeValue(playerName, slotKey, campaignName);
    const max = playerStats.spellAbilities?.[slotKey] || 0;
    const available = current != null ? Math.min(max, Number(current)) : max;
    if (available > 0) {
        setRuntimeValue(playerName, slotKey, available - 1, campaignName);
    }
}

// run2#1795 log-accuracy mirror of consumeSpellSlot's gate: the slot
// machinery is read-only and returns no signal — it silently consumes
// NOTHING when the pool is empty — so the prose gate re-derives the same
// verdict (same key, same min/max fold, same falsy-level early-out).
function isSpellSlotAvailable(playerName, playerStats, campaignName, slotLevel) {
    if (!slotLevel) return false;
    const slotKey = `spell_slots_level_${slotLevel}`;
    const current = getRuntimeValue(playerName, slotKey, campaignName);
    const max = playerStats.spellAbilities?.[slotKey] || 0;
    const available = current != null ? Math.min(max, Number(current)) : max;
    return available > 0;
}

// S246 (#1265 F2) — Moonlight Step USES face (main lane), confirm-time
// spend atomicity. The book's law: every execution spends. handle() gates
// uses at DISPATCH; the shared runtime store can change between dispatch and
// confirm (cross-tab echo / manual TrackedResourceInput edit / GM counter
// adjust). The pre-fix post-execution decrement (applyStepTeleportAdvantage)
// re-read the store but SILENTLY SKIPPED at 0 — a mid-modal drain executed
// the teleport unspent. PP120 "this lane either pays or refuses" (the ruling
// #692 applied to the slot face) extends to the uses face: re-validate
// against the confirming state at confirm time and spend NOW — the spend IS
// the validator (mirror of the #692 guard + consumeSpellSlot seam), atomic
// with the gate in the same synchronous tick: pool empty → loud refusal,
// ZERO writes, ZERO execution; otherwise spend the correct remainder of the
// confirming state, never the stale dispatch-era count. The fallback lane
// (consumedSlotLevel) pays the SLOT instead — the book's regain economy
// (slot → regain a use → spend it) implemented as slot → teleport; no use
// is charged there, so this leg is the main lane only.
// Returns the refusal popup when the pool cannot pay (or the stored bucket
// is corrupt); null when the use is spent (or the face is not this lane).
function spendMoonlightStepUse({ action, playerStats, playerName, campaignName, consumedSlotLevel }) {
    const auto = action?.automation || {};
    if (auto.effect !== 'moonlight_step_teleport' || consumedSlotLevel) return null;

    const usesKey = 'moonlightStepUses';
    const usesMax = evaluateAutoExpression('WIS modifier_min_1', playerStats);
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? usesMax);
    // #842 NaN-GATE mirror (two-operand presence form — dispatch-gate twin):
    // a corrupt stored bucket coerces to NaN and `NaN <= 0` is FALSE — the
    // gate below would PASS and write NaN. A corrupt store is NOT an
    // exhaustion face: refuse loudly naming the defect, ZERO writes, no
    // refusal row (fleet law: data-hole guards stay console-only).
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[tempTeleportHandler] Refusing Moonlight Step confirm — stored moonlightStepUses is not a finite number:', playerName, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    if (currentUses <= 0) {
        // W13=A refusal row + the dispatch face's own wording (byte-identical
        // popup) — the no_uses_remaining fleet idiom (darkOnesLuckHandler:78
        // twin). Gate BEFORE any spend: nothing spent.
        const refusalText = `${action.name} has no uses remaining. Recharges on a Long Rest.`;
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_uses_remaining',
            why: 'no uses remaining (recharges on a Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }
    // Spend at confirm time — atomic with the gate (same synchronous tick;
    // the read above IS the confirming state).
    setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
    return null;
}

// CLA-366: swap must persist a state mirror + campaign log like the
// verified CLA-357 telekinetic_movement model — popup text alone was inert.
// The illusion has no token/position entity, so the distance cap is
// stamped for GM adjudication (isWithinRange cannot measure a phantom).
function applyTranspositionOutcome(action, playerName, campaignName, auto) {
    const rangeFt = rangeToFeet(auto.distance) ?? 30;
    const description = auto.moveIllusion
        ? `${action.name}: Moved your Invoke Duplicity illusion up to ${rangeFt} feet and swapped places with it.`
        : `${action.name}: Swapped places with your illusion (up to ${rangeFt} feet).`;

    if (!getEffectDefinition('teleport_swap_with_illusion')) {
        console.error('[tempTeleportHandler] Missing teleport_swap_with_illusion entry in targetEffectDefinitions registry');
    }
    registerTargetEffect(campaignName, playerName, 'teleport_swap_with_illusion', action.name, {
        value: rangeFt,
        swappedDistanceFt: rangeFt,
        movedIllusion: !!auto.moveIllusion,
        duration: 'instant',
    });

    const logDescription = auto.moveIllusion
        ? `${playerName} used ${action.name} to move their Invoke Duplicity illusion up to ${rangeFt} feet and swap places with it.`
        : `${playerName} used ${action.name} to teleport, swapping places with their Invoke Duplicity illusion (up to ${rangeFt} feet).`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[tempTeleport] Error logging transposition:", e); });

    return description;
}

// CLA-230: replace any existing same-effect te instead of appending —
// repeat teleports must not stack "next attack" advantage markers.
function registerNextAttackAdvantage(playerName, campaignName, targetName, source) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: targetName,
        source,
        effect: 'next_attack_advantage',
        value: null,
        duration: 'until_end_of_turn',
    };
    const replacedEffects = storedEffects.filter(
        te => !(te.effect === 'next_attack_advantage' && te.target === targetName && te.source === source)
    );
    writeTargetEffectsBucket([...replacedEffects, newEffect], campaignName);
    return newEffect;
}

async function applyImprovedShadowStep(action, playerStats, playerName, campaignName, characters) {
    const improvedStep = playerStats.automation?.passives?.find(f => f.name === 'Improved Shadow Step');
    if (!improvedStep) return '';

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || 'Unknown';

    const currentEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const perceptionEffect = {
        target: targetName,
        source: 'Improved Shadow Step',
        effect: 'disadvantage_perception_checks',
        value: null,
        duration: 'until_start_of_next_turn',
    };
    writeTargetEffectsBucket([...currentEffects, perceptionEffect], campaignName);

    const saveDc = buildSaveDc({ saveDc: 'ability', saveAbility: 'WIS' }, playerStats);

    // fixpass#1061 (ledger #34(i) deferred lane) — Ruling 5.7 (owner ruling
    // 2026-12-21): the 2024 GENERAL condition-immunity rule (2024 PHB p.28).
    // A 2024 target immune to the Blinded condition AUTOMATICALLY SUCCEEDS on
    // this save regardless of feature text — condition immunity is edition-wide.
    // Auto-success face mirrors the landed fearHandler/massSuggestion gates:
    // save_result success row naming the immunity (null-roll ledger), ZERO
    // activeConditions writes, NO prompt armed, and the
    // { type: 'condition', condition: 'blinded' } expiration entry skipped.
    // ALL-OR-NOTHING (#34(iv)) applies to the CONDITION only — the teleport
    // and the perception-disadvantage te rider above STILL resolve. A
    // roster-miss degrades honestly through the oracle (no roster hit ⇒ NOT
    // immune ⇒ the save arms as before — no fabricated face either way).
    if (await isConditionImmune2024({ name: targetName }, characters, 'blinded')) {
        addExpiration({ attackerName: playerName, targetName, effects: [
            { type: 'remove_target_effect', effectKey: 'disadvantage_perception_checks', source: 'Improved Shadow Step', target: targetName }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
        addEntry(campaignName, {
            type: 'save_result',
            characterName: playerName,
            rollType: 'save-improved-shadow-step',
            targetName,
            saveDc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Blinded condition).`,
        }).catch((e) => { console.error("[tempTeleport] Error logging shadow-step immunity:", e); });
        return ` Improved Shadow Step: ${targetName} has perception disadvantage — immune to the Blinded condition, automatically succeeds on the save.`;
    }

    addExpiration({ attackerName: playerName, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'disadvantage_perception_checks', source: 'Improved Shadow Step', target: targetName },
        { type: 'condition', condition: 'blinded' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    const { promptId } = createSaveListener(campaignName, {
        targetName,
        saveType: 'WIS',
        saveDc,
    });

    const handleSaveResult = (event) => {
        if (event.detail.promptId !== promptId) return;
        if (!event.detail.success) {
            const storedConds = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
            const newConds = Array.isArray(storedConds) ? [...storedConds, 'blinded'] : ['blinded'];
            setRuntimeValue(targetName, 'activeConditions', newConds, campaignName);
        }
        window.removeEventListener('save-result', handleSaveResult);
    };
    window.addEventListener('save-result', handleSaveResult);

    return ` Improved Shadow Step: ${targetName} has perception disadvantage and must make a WIS save (DC ${saveDc}) or be Blinded.`;
}

async function applySharedMoonlight(playerStats, playerName, campaignName) {
    const lunarForm = playerStats.automation?.passives?.find(f => f.name === 'Lunar Form');
    if (!lunarForm) return '';

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || null;
    if (!targetName) return '';

    registerNextAttackAdvantage(playerName, campaignName, targetName, 'Shared Moonlight');
    addExpiration({ attackerName: playerName, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: 'Shared Moonlight', target: targetName }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
    return ` Shared Moonlight: ${targetName} also gains Advantage on their next attack roll.`;
}

// NOTE: the moonlight-step USES spend does NOT live here — it moved to
// confirmTeleport's synchronous gate (S246: pay-or-refuse at confirm time,
// atomic with the availability read). A post-execution decrement re-read the
// store after the token-move await and silently skipped at 0 — the free-
// execution face the S246 gate closed.
function applyStepTeleportAdvantage({ action, playerName, campaignName, distance, consumedSlotLevel, slotConsumed }) {
    let logDescription = `${playerName} used ${action.name} to teleport ${distance}. Gains Advantage on next attack roll.`;
    // run2#1795: gated on ACTUAL consumption — consumeSpellSlot silently
    // consumes nothing when the pool is empty, so the zero-slot face logs the
    // teleport with no expenditure claim (the consumed face is byte-identical).
    if (slotConsumed) {
        logDescription += ` Expend a level ${consumedSlotLevel} spell slot.`;
    }
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[tempTeleport] Error logging:", e); });

    registerNextAttackAdvantage(playerName, campaignName, playerName, action.name);
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: action.name, target: playerName }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
}

// Effects whose cast row is already logged elsewhere in confirmTeleport
// (applyStepTeleportAdvantage's ability_use row, or the bonus_teleport row).
// The plain leg's moved:false row below skips these so neither face
// double-logs.
const EFFECTS_WITH_OWN_CAST_LOG = new Set([
    'shadow_step_teleport',
    'moonlight_step_teleport',
    'bonus_teleport',
]);

// Plain (non-transposition) teleport leg: legacy prose + the L5-003 §8.1
// token-move seam. Destination anchor = the resolved combat target (same
// trust this file places in resolveTarget for Improved Shadow Step).
// Off / gridless / no target ⇒ moved:false and the prose stays as before.
async function applyPlainTeleport({ action, playerName, campaignName, distance, useExtended, auto }) {
    let description = `${action.name}: Teleported ${distance} to an unoccupied space you can see.`;
    if (useExtended && auto.bringAllies && auto.allyCount > 0) {
        description += ` Also brought up to ${auto.allyCount} willing creatures within ${auto.teleportRange || '10 ft'} of your destination.`;
    }

    const targetInfo = await resolveTarget(campaignName, playerName);
    const move = await applyTeleportTokenMove({
        campaignName,
        mapName: null,
        creatureName: playerName,
        anchorName: targetInfo?.target?.name || null,
        maxFeet: rangeToFeet(distance),
    });
    if (move.moved) {
        description += ` Token moved (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}) — ${Math.round(move.distanceFeet)} ft.`;
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'teleport_token_move',
            name: action.name,
            description: `${action.name}: token relocated (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}) within ${distance}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[tempTeleport] Error logging token move:", e); });
    } else if (!EFFECTS_WITH_OWN_CAST_LOG.has(auto.effect)) {
        // Every-automation-logs: a slot-spending plain teleport must leave a
        // campaign log trace even when the seam could not move the token.
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'teleport_no_token_move',
            name: action.name,
            description: `${action.name}: teleport resolved without token movement (${move.reason}).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[tempTeleport] Error logging no-move teleport:", e); });
    }
    return description;
}

// fixpass#1061 (ledger #34(i) deferred lane): `characters` is the roster
// threaded from the teleport-modal payload (handle()'s 5th param) — the
// shadow_step_teleport leg consults the 2024 Blinded-immunity oracle at its
// save seam via applyImprovedShadowStep. max-params: the 6th param is that
// roster thread; the positional signature is the established public API
// (TeleportModal + the moonlight-step fallback callers
// CharSpecialActions/InlineChoiceModals pass slotLevel positionally as the
// 5th arg), so an options-object conversion would break every caller for no
// gain — scoped exception (the attackRiderHandler applyRiderOption precedent).
// eslint-disable-next-line max-params
export async function confirmTeleport(action, playerStats, campaignName, useExtended, consumedSlotLevel, characters) {
    const auto = action?.automation || {};
    const playerName = playerStats.name;

    // run2#1795: the cast row's expenditure claim must reflect the OUTCOME —
    // mirror consumeSpellSlot's gate BEFORE the consume call (synchronous
    // store read: same tick, same verdict) and carry the fact down.
    const slotConsumed = isSpellSlotAvailable(playerName, playerStats, campaignName, consumedSlotLevel);

    // PP120 owner ruling (test-maintain-gated.md, SESSION 25 wave 1): the
    // moonlight-step slot fallback REQUIRES a spent pool slot — the
    // fontOfInspiration/warMagic confirm-refusal idiom (gate BEFORE the
    // spend; the 'no_spell_slots' reason token). When the pool is empty at
    // confirm time (the lane's slotLevel went stale between the modal open
    // and the press), the teleport REFUSES — popup + refusal row, ZERO
    // execution. The pre-ruling free execution (consumeSpellSlot's silent
    // no-op under the honest zero-claim cast row) is gone: this lane either
    // pays or refuses.
    if (auto.effect === 'moonlight_step_teleport' && consumedSlotLevel && !slotConsumed) {
        const refusalText = `No level ${consumedSlotLevel} spell slots available to use ${action.name}.`;
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_spell_slots',
            why: refusalText,
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: refusalText,
                automation: auto,
            },
        };
    }

    // S246 (#1265 F2): the moonlight-step USES face spends here, atomically
    // against the confirming state — refusal popup or null (the helper
    // documents the law + the mid-modal stale-read window it closes).
    const usesRefusal = spendMoonlightStepUse({ action, playerStats, playerName, campaignName, consumedSlotLevel });
    if (usesRefusal) return usesRefusal;

    consumeSpellSlot(playerName, playerStats, campaignName, consumedSlotLevel);

    const distance = useExtended
        ? (auto.extendedDistance || '150 ft')
        : (auto.distance || '60 ft');

    if (useExtended) {
        setRuntimeValue(playerName, '_teleportExtendedUsed', true, campaignName);
    }

    let description;
    if (auto.effect === 'teleport_swap_with_illusion') {
        description = applyTranspositionOutcome(action, playerName, campaignName, auto);
    } else {
        description = await applyPlainTeleport({ action, playerName, campaignName, distance, useExtended, auto });
    }

    if (auto.effect === 'shadow_step_teleport') {
        applyStepTeleportAdvantage({ action, playerName, campaignName, distance, consumedSlotLevel, slotConsumed });
        description += await applyImprovedShadowStep(action, playerStats, playerName, campaignName, characters);
    } else if (auto.effect === 'moonlight_step_teleport') {
        applyStepTeleportAdvantage({ action, playerName, campaignName, distance, consumedSlotLevel, slotConsumed });
        description += await applySharedMoonlight(playerStats, playerName, campaignName);
    }

    if (auto.effect === 'bonus_teleport') {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} used ${action.name} to teleport ${distance}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[tempTeleport] Error logging Blink Steps:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

export function clearExtendedFlag(playerName, campaignName) {
    setRuntimeValue(playerName, '_teleportExtendedUsed', false, campaignName);
}

export function isExtendedAvailable(playerName, campaignName) {
    return !getRuntimeValue(playerName, '_teleportExtendedUsed', campaignName);
}
