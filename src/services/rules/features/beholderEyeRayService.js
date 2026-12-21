import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration, sweepClassForRounds } from '../effects/expirationQueue.js';
import { registerTargetEffect } from '../../combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// MA-0374: Beholder Eye Rays — per-ray failed-save grants + the two
// repeat-save ladders (Paralyzing Ray end-of-turn repeat with the 1-minute
// auto-success clock; Petrification Ray Restrained → Petrified two-stage).
// paralyzingBreathService (MA-0248) / frightfulPresenceService (MA-0048)
// shapes; distinct te keys so the Silver Dragon breath ladders stay inert.
// One addExpiration clock per ray grant (playbook §5 — never two racing
// clocks).
//
// OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — supersedes the
// 2026-10/16 Infinity-sentinel program): 1 round = 6 seconds. The Paralyzing
// Ray disk rows (monsters.json Beholder/Death Tyrant ray tables) author
// "After 1 minute, it succeeds automatically" — the auto-success clock is the
// canonical FINITE count at that rate: 1×10 = 10 rounds — carrying the
// until:'combat' sweep marker (expirationQueue.js:7-22;
// sweepCombatScopedExpirations drains it at a new initiative roll, short
// rest, or long rest — maturity OR sweep, whichever hits first; the ladder
// itself still matures only at turn-END repeat saves). `rounds: Infinity` is
// RETIRED — never emitted here. Non-ladder rays pass their AUTHORED finite
// ray.clock_rounds bytes through UNCHANGED — the charm (600) and sleep (10)
// disk rows are law-true counts (1 hour × 600 / 1 minute × 10 at 1 round = 6
// seconds; disk audit 2026-11-29 vs each row's own save_effect text: Beholder
// + Death Tyrant Charm Ray "Charmed condition for 1 hour", Sleep Ray
// "Unconscious condition for 1 minute", the rounds:2 rows "until the end of
// its next turn") — and each ray clock's SWEEP CLASS is set by the owner
// duration ladder on its AUTHORED count (fix#40 producer flip; the fix#37-era
// blanket until:'combat' is REVERSED): sub-minute counts (the clock_rounds:2
// rows) ride PLAIN FINITE clocks with NO marker — the count matures inside
// the round cadence, no sweep seam may drain it early; ≥1-minute <1-hour
// counts carry 'combat'; ≥1-hour <24-hour counts carry 'rest'; ≥24-hour carry
// 'longRest' (expirationQueue.js:222-234). Never defaulted, never
// count-altered here.

export const EYE_RAY_PARALYZED_TE = 'eye_ray_paralyzed';
export const EYE_RAY_PETRIFYING_TE = 'eye_ray_petrifying';

const TE_VALUE_DEFAULTS = { telekinetic_movement: 30 };

// Authored ray clock (rounds at 1 round = 6 seconds) → owner-law sweep class
// (AGENTS.md Duration policy, restated 2026-11-29; machinery single source
// expirationQueue.js SWEEP_CLASS_SEAMS): sub-minute (<10 rounds) ⇒ NO marker
// (plain finite count — never swept); ≥1 minute <1 hour (<600) ⇒ 'combat';
// ≥1 hour <24 hours (<14400) ⇒ 'rest' (a new initiative roll must NEVER
// drain an hour-scale ray effect); ≥24 hours ⇒ 'longRest'. LANE C DEDUPE
// (2026-11-29): the fix#41-era local ladder body is replaced by the shared
// sweepClassForRounds — BYTE-IDENTICAL for every ray value the disk authors:
// 2 ⇒ null (undefined normalised), 10 ⇒ 'combat', 600 ⇒ 'rest' — proof legs
// pinned in beholderEyeRayService.test.js. null (not undefined) is this
// service's payload contract.
function eyeRaySweepClass(rounds) {
    return sweepClassForRounds(rounds) ?? null;
}

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function capitalize(word) {
    const s = String(word || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function targetOf(te) {
    return Array.isArray(te?.target) ? te.target[0] : te?.target;
}

function applyCondition(targetName, condition, campaignName, skipSync = false) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    if (conditions.some(c => lower(c) === lower(condition))) return;
    setRuntimeValue(targetName, 'activeConditions', [...conditions, condition], campaignName, skipSync);
}

function removeCondition(targetName, condition, campaignName, skipSync = false) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== lower(condition));
    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName, skipSync);
    }
}

function removeStagedTe(campaignName, targetName, effectKey, attackerName) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = effects.findIndex(te => te.effect === effectKey && targetOf(te) === targetName && te.source === attackerName);
    if (idx >= 0) effects.splice(idx, 1);
    writeTargetEffectsBucket(effects, campaignName, true);
}

// Failed-save grants for the picked ray (invoked from saveProcessing on a
// failed save; damage + plain condition legs ride the standard seam).
export async function applyEyeRayFailedGrants({ campaignName, attackerName, targetName, ray }) {
    if (!ray || !targetName) return;
    if (ray.ladder === 'paralyzed') return stageParalyzedRay({ campaignName, attackerName, targetName, ray });
    if (ray.ladder === 'petrification') return stagePetrificationRay({ campaignName, attackerName, targetName, ray });

    const teGrants = Array.isArray(ray.te_grants) ? ray.te_grants : [];
    for (const effectKey of teGrants) {
        const extra = {};
        const value = TE_VALUE_DEFAULTS[effectKey];
        if (value != null) extra.value = value;
        extra.saveType = String(ray.save_ability || '').toUpperCase();
        registerTargetEffect(campaignName, targetName, effectKey, attackerName, extra);
    }
    const rounds = Number(ray.clock_rounds);
    // Finite passthrough leg (owner duration law 2026-11-29): the authored
    // ray.clock_rounds byte arms its own count UNCHANGED — never defaulted,
    // never count-altered in the service. The charm (600 = 1 hour × 600) and
    // sleep (10 = 1 minute × 10) disk rows are law-true counts at 1 round = 6
    // seconds; the SWEEP CLASS is derived from the count (eyeRaySweepClass):
    // the clock_rounds:2 sub-minute rows ride PLAIN FINITE clocks with NO
    // marker (fix#37's blanket 'combat' REVERSED per the Q9-amended law
    // corollary), the 1-minute sleep row carries 'combat', the 1-hour charm
    // row carries 'rest' (expirationQueue.js:222-234).
    if (Number.isFinite(rounds) && rounds > 0) {
        const effects = teGrants.map(effectKey => ({ type: 'remove_target_effect', effectKey, source: attackerName, target: targetName }));
        for (const cond of (ray.conditions || [])) {
            effects.push({ type: 'condition', condition: cond });
        }
        addExpiration({ attackerName, targetName, effects, campaignName, rounds, until: eyeRaySweepClass(rounds) });
    }
}

async function stageParalyzedRay({ campaignName, attackerName, targetName, ray }) {
    // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 16` was a
    // FABRICATION on this MULTI-monster lane — eye-ray rows author per-monster
    // statblock DCs (Gazer 12 / Spectator 12 / Beholder Zombie 14 / Beholder
    // 16 / Death Tyrant 17 / Elemental Cataclysm 23); 16 matched only the
    // Beholder. A ray missing save_dc is a data hole: REFUSE the staging
    // BEFORE any write (condition/te/clock/logs all stay zero), loud log.
    if (ray.save_dc == null) {
        console.error(`[beholderEyeRayService] refusing to stage ${EYE_RAY_PARALYZED_TE} — ray "${ray.name}" carries NO save_dc: no fabricated save DC (the retired ?? 16 matched only the Beholder of the per-monster statblock DCs; the GM must stamp the action row's book DC)`);
        return;
    }
    applyCondition(targetName, 'paralyzed', campaignName);
    registerTargetEffect(campaignName, targetName, EYE_RAY_PARALYZED_TE, attackerName, {
        dc: ray.save_dc,
        saveType: 'CON',
        stage: 'paralyzed',
        duration: 'repeat_save_each_turn_end',
    });
    // Auto-success clock: the disk authors "After 1 minute" (its
    // duration_note "(10-round clock)" is the same law-true count) ⇒ the
    // owner-law FINITE 10 rounds at 1 round = 6 seconds. 1 minute is ≥1
    // minute and <1 hour, so the ladder class is until:'combat'
    // (eyeRaySweepClass parity — maturity OR sweep, whichever seam hits
    // first; expirationQueue.js:222-234).
    addExpiration({ attackerName, targetName, campaignName, rounds: 10, until: 'combat', effects: [
        { type: 'condition', condition: 'paralyzed' },
        { type: 'remove_target_effect', effectKey: EYE_RAY_PARALYZED_TE, source: attackerName, target: targetName },
    ] });
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Paralyzed',
        sourceName: attackerName,
        sourceAbility: 'Paralyzing Ray (Eye Rays)',
        note: 'Repeats the CON save at the end of each of its turns, ending the effect on itself on a success; after 1 minute it succeeds automatically (lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).',
        timestamp: Date.now(),
    }).catch(e => console.error('[beholderEyeRayService:paralyzed-granted]', e));
}

async function stagePetrificationRay({ campaignName, attackerName, targetName, ray }) {
    // F25 census 2026-12-21 (no-fallbacks law): same fabrication family as
    // stageParalyzedRay — the Petrification-Ray ladder serves the Beholder
    // (DC 16) AND the Death Tyrant (DC 17); a dc-less ray is a data hole:
    // REFUSE the staging BEFORE any write, loud log.
    if (ray.save_dc == null) {
        console.error(`[beholderEyeRayService] refusing to stage ${EYE_RAY_PETRIFYING_TE} — ray "${ray.name}" carries NO save_dc: no fabricated save DC (the retired ?? 16 matched only the Beholder, never the Death Tyrant's 17; the GM must stamp the action row's book DC)`);
        return;
    }
    applyCondition(targetName, 'restrained', campaignName);
    registerTargetEffect(campaignName, targetName, EYE_RAY_PETRIFYING_TE, attackerName, {
        dc: ray.save_dc,
        saveType: 'CON',
        stage: 'restrained',
        duration: 'ladder_until_repeat_save',
    });
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Restrained',
        sourceName: attackerName,
        sourceAbility: 'Petrification Ray (Eye Rays)',
        note: 'First failure — Restrained; repeats the CON save at the end of its next turn, a second failure Petrifies it instead.',
        timestamp: Date.now(),
    }).catch(e => console.error('[beholderEyeRayService:petrify-stage1]', e));
}

// Turn-END repeat-save consumer (navigationHandlers.applyOutgoingTurnEndPasses
// seam): Paralyzing Ray ladder repeats the CON save at the end of each of the
// target's turns (auto-success rides the finite 10-round owner-law clock +
// until:'combat' sweep marker);
// Petrification ladder resolves at the end of the next turn — success sheds
// Restrained, a second failure becomes Petrified.
export async function applyEyeRaysTurnEnd(campaignName, targetName, options = {}) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const te = effects.find(te2 => (te2.effect === EYE_RAY_PARALYZED_TE || te2.effect === EYE_RAY_PETRIFYING_TE) && targetOf(te2) === targetName);
    if (!te) return { handled: false };

    const skipSync = options.skipSync === true;
    // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 16` was a
    // FABRICATION (per-monster eye-ray DCs 12-23 — see the grant-leg notes
    // above). A dc-less staged te is a data hole (sparse GM add or lost
    // transport bytes): REFUSE the repeat save, zero writes, loud log.
    const saveDc = te.dc;
    if (saveDc == null) {
        console.error(`[beholderEyeRayService] ${te.effect} te on ${targetName} carries NO dc — refusing its repeat save: no fabricated save DC (the GM must stamp the te's dc)`);
        return { handled: false };
    }
    const attackerName = te.source;
    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);
    const { roll, saveBonus, success } = await resolveEyeRayRepeatSave({ csCreature, targetName, attackerName, saveDc, campaignName, te });
    const total = roll + saveBonus;

    await addEntry(campaignName, {
        type: 'save_result',
        characterName: attackerName,
        rollType: te.effect === EYE_RAY_PETRIFYING_TE ? 'save-petrification-repeat' : 'save-paralyzing-repeat',
        targetName,
        saveDc,
        saveType: 'CON',
        success,
        roll,
        total,
        saveBonus,
        description: describeRepeatSave({ te, targetName, roll, saveBonus, total, success, saveDc }),
        timestamp: Date.now(),
    }).catch(e => console.error('[beholderEyeRayService:repeat-save-log]', e));

    if (success) {
        removeStagedTe(campaignName, targetName, te.effect, attackerName);
        removeCondition(targetName, te.effect === EYE_RAY_PETRIFYING_TE ? 'restrained' : 'paralyzed', campaignName, skipSync);
        await addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: capitalize(te.effect === EYE_RAY_PETRIFYING_TE ? 'restrained' : 'paralyzed'),
            reason: 'Eye Ray repeat save succeeded',
            sourceName: attackerName,
            timestamp: Date.now(),
        }).catch(e => console.error('[beholderEyeRayService:repeat-success]', e));
        return { handled: true, success: true, roll, total };
    }

    if (te.effect === EYE_RAY_PETRIFYING_TE) {
        removeStagedTe(campaignName, targetName, te.effect, attackerName);
        removeCondition(targetName, 'restrained', campaignName);
        applyCondition(targetName, 'petrified', campaignName);
        await addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: 'Petrified',
            sourceName: attackerName,
            sourceAbility: 'Petrification Ray (Eye Rays)',
            note: 'Second failure — Petrified instead of Restrained.',
            timestamp: Date.now(),
        }).catch(e => console.error('[beholderEyeRayService:petrify-stage2]', e));
    }
    return { handled: true, success: false, roll, total };
}

function describeRepeatSave({ te, targetName, roll, saveBonus, total, success, saveDc }) {
    if (success) {
        return `${targetName} succeeded on its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — the Eye Ray effect ends.`;
    }
    if (te.effect === EYE_RAY_PETRIFYING_TE) {
        return `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — becomes Petrified.`;
    }
    return `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains Paralyzed (auto-succeeds after 1 minute — lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`;
}

// PC targets get the queued save prompt; NPC/monster targets auto-roll their
// authored CON bonus (paralyzingBreathService.resolveRepeatSave shape).
async function resolveEyeRayRepeatSave({ csCreature, targetName, attackerName, saveDc, campaignName, te }) {
    if (csCreature?.type !== 'player') {
        const saveBonus = csCreature?.saveBonuses?.con ?? 0;
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }
    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc,
        dcSuccess: 'none',
        sourceName: attackerName,
        condition: te.effect === EYE_RAY_PETRIFYING_TE ? 'Petrification Ray (repeat save)' : 'Paralyzing Ray (repeat save)',
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: attackerName,
        abilityName: te.effect === EYE_RAY_PETRIFYING_TE ? 'Petrification Ray (Eye Rays)' : 'Paralyzing Ray (Eye Rays)',
        description: `${targetName} repeats its Constitution save (DC ${saveDc}) at the end of its turn.`,
        promptId,
        timestamp: Date.now(),
    }).catch(e => console.error('[beholderEyeRayService:repeat-prompt]', e));
    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}
