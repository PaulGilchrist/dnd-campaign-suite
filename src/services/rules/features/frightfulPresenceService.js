import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { registerExpiryLegHandler } from '../effects/clearExpirationEffects.js';
import { registerTargetEffect } from '../../combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// MA-0048: Adult Blue Dracolich Frightful Presence. Failed save → Frightened
// (MA-0017 damageless-save seam). This service carries the RAW residuals:
// repeat save at the end of each frightened turn (success ends the effect),
// and 24h immunity to THIS dracolich's FP after a success or effect-end.
//
// FIX#27-FAMILY CONVERT → OWNER-LAW REVERSION (2026-11-29, weakeningBreathService
// sibling): every frightful-presence disk row authors "frightened for 1
// minute" with a turn-END repeat save (repeat_save.duration_minutes: 1 — Adult
// Blue Dracolich, Adult White, Ancient Black, Adult Gold, Smaug, Tarrasque,
// Tiamat ...). OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — supersedes
// the 2026-10/16 Infinity-sentinel program): 1 round = 6 seconds, so the
// frightened LADDER face is the canonical FINITE count at that rate —
// 1×10 = 10 rounds — carrying the until:'combat' sweep marker
// (expirationQueue.js:7-22; sweepCombatScopedExpirations drains it at a new
// initiative roll / short rest / long rest — maturity OR sweep, whichever
// hits first; the ladder itself still matures only at turn-END repeat saves).
// `rounds: Infinity` is RETIRED — never emitted here; the immunity_grant leg
// fires at whichever seam drains the clock ("or the effect ends for it").
// The 24-hour IMMUNITY face is NOT combat-scoped either — RAW says "immune
// ... for the next 24 hours", so it keeps its FINITE CLA-334 minutes×10 clock
// (1440 × 10 = 14400 rounds — the same law-rate encoding as the MA-0030
// 1-hour gaze, 600) and carries the DAY-SCALE sweep class until:'longRest'
// (AGENTS.md Duration policy + save-granted-immunity ladder, restated
// 2026-11-29: authored duration ≥ 24 hours ⇒ 'longRest' — cleared ONLY by a
// long rest, a manual GM action, or count maturity; an initiative roll or a
// short rest must NEVER drain it. Fix#29/#33-era marker-FREE posture
// superseded by the fix#40 SWEEP_CLASS_SEAMS machinery, expirationQueue
// .js:222-234: a NO-marker hold would wrongly make the immunity count the
// sole drain when the day-scale class exists precisely for this duration).

export const FP_TE_EFFECT = 'frightful_presence';
export const FP_IMMUNITY_TE_EFFECT = 'frightful_presence_immunity';
const FP_IMMUNITY_ROUNDS = 14400;

// Authored frightened duration, verbatim from every FP disk row's
// repeat_save.duration_minutes (1) / prose "for 1 minute". The producer seam
// (saveProcessing armRepeatSaveClause) now forwards duration_minutes on every
// call (F1 thread, fix#36 — all seven FP disk rows
// author duration_minutes:1), so this constant is the FALLBACK-ONLY disk
// value for rows with no minutes byte, not a stopgap stamp.
const FP_FRIGHTENED_MINUTES = 1;

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function findFrightfulPresenceEffect(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.find(te => te.effect === FP_TE_EFFECT && te.target === targetName) || null;
}

// OWNER-LAW producer-contract guard (no-fallbacks law, weakeningBreathService
// fix#27 mirror): the frightened clause is authored ≥1 minute on every FP
// disk row, so the ladder arms its FINITE count at 1 round = 6 seconds + the
// until:'combat' sweep marker — a ≥1-minute authored duration is required
// before ANY state write. A missing/invalid minutes value is a data hole:
// throw LOUD, never fabricate a round count. Sub-minute transports are
// REFUSED here too (loud, pinned): policy would demand a sub-minute clock
// this ladder does not implement — if a sub-minute frightened row is ever
// authored, this seam must grow that clock deliberately, never by silent
// pass-through.
function requireCombatScopedFright(autoSuccessMinutes) {
    const minutes = Number(autoSuccessMinutes);
    if (!Number.isFinite(minutes) || minutes < 1) {
        console.error(`[frightfulPresenceService] refusing to arm ${FP_TE_EFFECT} without a ≥1-minute authored duration (finite count at 1 round = 6 seconds + until:combat marker) — got`, autoSuccessMinutes);
        throw new Error('trackFrightfulPresence requires autoSuccessMinutes >= 1 — never a fabricated round clock');
    }
    return minutes;
}

// Failed-save tracker: te marker (dc + save type for the turn-end repeat)
// + ONE merged owner-law clock — the authored 1-minute frightened
// clause is ≥1 minute, so the auto-success seam arms the FINITE count
// (minutes × 10 at 1 round = 6 seconds) carrying the until:'combat' sweep
// marker, so a new initiative roll / short rest / long rest drains it even
// before the count matures. Whichever seam hits first strips the marker and
// the Frightened condition, then grants the 24h immunity (the RAW
// "or the effect ends for it" clause lands here).
export async function trackFrightfulPresence({ campaignName, attackerName, targetName, saveType, saveDc, autoSuccessMinutes = FP_FRIGHTENED_MINUTES }) {
    if (!campaignName || !attackerName || !targetName || saveDc == null) return;
    const minutes = requireCombatScopedFright(autoSuccessMinutes);
    // #1368(c): re-arm dedup. registerTargetEffect dedups the te itself
    // (target+effect+source, fix#93 census) but addExpiration APPENDS — every
    // repeat trigger stacked a second clock, and at the sweep seam
    // each twin fired its own frightful_presence_immunity_grant leg (duplicate
    // immunity clocks + duplicate granted logs). A live same-source te means
    // the clock and its immunity leg are already armed — skip all writes
    // (dirty-guard shape, same as stripFrightened/removeFrightfulPresenceTe
    // below).
    const liveEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const liveTe = liveEffects.find(te => te.effect === FP_TE_EFFECT && te.target === targetName && te.source === attackerName);
    if (liveTe) return;
    registerTargetEffect(campaignName, targetName, FP_TE_EFFECT, attackerName, {
        condition: 'frightened',
        saveType: saveType || 'WIS',
        dc: saveDc,
        // The duration byte carries the AUTHORED clause count (disk:
        // frightened for 1 minute); the auto-success clock arms the
        // owner-law FINITE count at 1 round = 6 seconds (minutes × 10)
        // with the until:'combat' sweep marker — never Infinity.
        duration: `${minutes}_minute${minutes === 1 ? '' : 's'}`,
        autoSuccessMinutes: minutes,
        until: 'combat',
    });
    addExpiration({
        attackerName,
        targetName,
        campaignName,
        rounds: minutes * 10,
        until: 'combat',
        effects: [
            { type: 'remove_target_effect', effectKey: FP_TE_EFFECT, source: attackerName, target: targetName },
            { type: 'condition', condition: 'frightened' },
            // NB-1 (lane B 2026-11-29): the leg carries no payload bytes —
            // it routes through grantFrightfulPresenceImmunity below (the
            // single canonical immunity emitter); the former `immunityEffect`
            // byte was an unread duplicate of the service's FP_IMMUNITY_TE
            // constant and is deleted (no dead-shape authoring).
            { type: 'frightful_presence_immunity_grant' },
        ],
    });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'frightful_presence_tracked',
        characterName: targetName,
        sourceName: attackerName,
        abilityName: 'Frightful Presence',
        description: `${targetName} is Frightened by ${attackerName}'s Frightful Presence (DC ${saveDc}) — repeats the save at the end of each of its turns (auto-succeeds after ${minutes} minute${minutes === 1 ? '' : 's'} — lasts ${minutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier), then ${targetName} is immune to ${attackerName}'s Frightful Presence for 24 hours (14400 rounds; a long rest ends it early).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[frightfulPresenceService:tracked]', e); });
}

// 24h immunity grant (repeat-save success leg). Row-click refusals vs this te
// are enforced by the MA-0030 immunity gate (gazeImmunityActive reads the
// effect key from the row's authored success_immunity).
export async function grantFrightfulPresenceImmunity({ campaignName, attackerName, targetName, reason }) {
    // #1368(c) mirror: a live same-source immunity te means its 14400-round
    // clock is already armed — re-granting appends duplicate clocks + duplicate
    // granted logs (te write itself is deduped upstream, fix#93). Skip.
    const liveEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const liveImmunity = liveEffects.find(te => te.effect === FP_IMMUNITY_TE_EFFECT && te.target === targetName && te.source === attackerName);
    if (liveImmunity) return;
    registerTargetEffect(campaignName, targetName, FP_IMMUNITY_TE_EFFECT, attackerName, {
        duration: '24_hours',
        rounds: FP_IMMUNITY_ROUNDS,
        until: 'longRest',
    });
    addExpiration({
        attackerName,
        targetName,
        campaignName,
        rounds: FP_IMMUNITY_ROUNDS,
        until: 'longRest',
        effects: [{ type: 'remove_target_effect', effectKey: FP_IMMUNITY_TE_EFFECT, source: attackerName, target: targetName }],
    });
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${FP_IMMUNITY_TE_EFFECT}_granted`,
        characterName: targetName,
        sourceName: attackerName,
        abilityName: 'Frightful Presence',
        description: `${targetName} is immune to ${attackerName}'s Frightful Presence for the next 24 hours (14400 rounds; a long rest ends it early) — ${reason}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[frightfulPresenceService:immunity-granted]', e); });
}

function stripFrightened(targetName, campaignName) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== 'frightened');
    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }
}

function removeFrightfulPresenceTe(targetName, campaignName) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const filtered = effects.filter(te => !(te.effect === FP_TE_EFFECT && te.target === targetName));
    if (filtered.length !== effects.length) {
        writeTargetEffectsBucket(filtered, campaignName);
    }
}

// NPC repeats auto-roll inline (applySleepTurnEnd shape); PCs get a queued
// save listener prompt at the end of their own turn.
// #1368(a/b): the ability is read from the te bytes at consumption — never
// hardcoded. Prompt + bonus both key on te.saveType (disk tokens: 'Charisma'
// for Adult White/Gold FP, 'Wisdom' for Dracolich/Tarrasque/Black/Smaug).
// SavePromptModal renders `(saveType).toUpperCase()` and re-derives the bonus
// via normalizeSaveType(saveType).toLowerCase() (CLA-303) — 'WIS' over a CHA
// te made the player roll the WRONG save. Prompt token: uppercase abbrev
// (repeatSaveService family); bonus key: te full word + lowercase-abbrev
// fallback (MA-0303 key-mismatch family, CLA-303) — no cross-ability fallback.
async function resolveFrightfulPresenceRepeatSave(csCreature, targetName, saveType, saveDc, campaignName) {
    if (csCreature?.type !== 'player') {
        const bonuses = csCreature?.saveBonuses || {};
        const key = lower(saveType);
        const saveBonus = Number(bonuses[key] ?? bonuses[key.substring(0, 3)] ?? 0);
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }
    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType: String(saveType).toUpperCase().substring(0, 3),
        saveDc,
        dcSuccess: 'none',
        condition: 'Frightful Presence (repeat save)',
    });
    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// the registered applySleepTurnEnd family). Repeats the FP save at the end of
// each frightened turn: success sheds Frightened + grants 24h immunity; failure
// keeps Frightened (the finite auto-success count, carrying the until:'combat'
// sweep marker, ends the effect at whichever seam hits first and grants
// immunity).
export async function applyFrightfulPresenceTurnEnd(campaignName, targetName) {
    const fpEffect = findFrightfulPresenceEffect(targetName, campaignName);
    if (!fpEffect) return { handled: false };

    // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 18` was a
    // FABRICATION on this MULTI-monster lane — FP disk rows author per-monster
    // statblock DCs (Adult White 14 / Adult Black 17 / Tarrasque 17 / Dracolich
    // 18 / Ancient White 18 / Ancient Black 21 / Adult Gold 21 / Smaug 22 /
    // Tiamat 26); 18 matched only Dracolich + Ancient White. A dc-less te is a
    // data hole: REFUSE the repeat save, zero writes, loud log — the GM must
    // stamp the te's dc.
    const saveDc = fpEffect.dc;
    if (saveDc == null) {
        console.error(`[frightfulPresenceService] ${FP_TE_EFFECT} te on ${targetName} carries NO dc — refusing its repeat save: no fabricated save DC (the retired ?? 18 matched only Dracolich/Ancient White of the per-monster statblock DCs; the GM must stamp the te's dc)`);
        return { handled: false };
    }
    const saveType = fpEffect.saveType || 'WIS';
    const attackerName = fpEffect.source;
    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);

    const { roll, saveBonus, success } = await resolveFrightfulPresenceRepeatSave(csCreature, targetName, saveType, saveDc, campaignName);
    const total = roll + saveBonus;

    await addEntry(campaignName, {
        type: 'save_result',
        characterName: attackerName,
        rollType: 'save-fp-repeat',
        targetName,
        saveDc,
        saveType,
        success,
        roll,
        total,
        saveBonus,
        description: success
            ? `${targetName} succeeded its repeat ${saveType} save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — Frightful Presence ends; immune to ${attackerName}'s Frightful Presence for 24 hours.`
            : `${targetName} failed its repeat ${saveType} save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains Frightened.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[frightfulPresenceService:repeat-result]', e); });

    if (success) {
        stripFrightened(targetName, campaignName);
        removeFrightfulPresenceTe(targetName, campaignName);
        await grantFrightfulPresenceImmunity({ campaignName, attackerName, targetName, reason: 'repeat save succeeded' });
        await addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Frightened',
            reason: 'Frightful Presence ends (repeat save succeeded)',
            sourceName: attackerName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[frightfulPresenceService:repeat-removed]', e); });
        return { handled: true, success: true, roll, total };
    }

    return { handled: true, success: false, roll, total };
}

// NB-1 (lane B, 2026-11-29) — register the ladder clock's immunity-grant leg
// with the expiration-clear switch at module init. DELEGATION (register →
// call) rather than a static clearExpirationEffects → service import: this
// module already reaches clearExpirationEffects through expirationQueue, and
// closing that cycle statically breaks importActual-style queue mocks
// (ma1577 witness). The leg routes here — the SINGLE canonical immunity
// emitter — when the armed FP ladder clock matures or is swept, so the
// 24-hour (DAY-SCALE, until:'longRest') immunity gets its real
// 14400-round clock instead of the former clockless "stands until admin
// clear" class-5 accident. Only this service's producers arm such legs, so
// the registration is always loaded where the leg can fire.
registerExpiryLegHandler('frightful_presence_immunity_grant', ({ campaignName, attackerName, targetName, reason }) => {
    // grantFrightfulPresenceImmunity runs its te + clock writes synchronously
    // before its first await (log only), so the queue's NB-1 reload-merge
    // (expirationQueue mergeAfterDispatch) sees the late-armed immunity.
    grantFrightfulPresenceImmunity({ campaignName, attackerName, targetName, reason })
        .catch((e) => { console.error('[frightfulPresenceService:expiry-immunity-leg]', e); });
});
