import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../rules/effects/expirations.js';
import { rangeToFeet } from '../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../common/targetResolver.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { clauseDurationClock } from '../../rules/effects/zoneDurationClock.js';

const SHIELD_OF_FAITH_BUFF_NAME = 'Shield of Faith';

// S73 (fixpass #1139 — owner ruling 2026-12-22 #4→(a)): clock-replace-on-stamp.
// Drop any queued remove_active_buff expiry for THIS buff on THIS target from
// the CASTER's store BEFORE arming the fresh one, so a lingering old clock (the
// buff was consumed early — manual removal — and its entry rode on) can never
// strip the re-granted buff at its older seam. The landed re-grant-hygiene
// shape — foresightService.js:86-101 revert-then-arm, the dropQueuedBuffExpiry
// idiom (armorOfAgathysHandler/trueSeeingHandler), and its TARGET-SCOPED twin
// protectionFromPoisonHandler:208-213 — extended to the skip-if-exists lanes;
// scoped to (targetName, buffName) because this lane is multi-target: a sibling
// target's live clock is NOT stale and must survive byte-identical. Idempotent:
// no matching entry ⇒ zero writes; the arm proceeds regardless. This lane arms
// its clock on EVERY cast (the buff stamp is the skip-if-exists face), so the
// drop rides the arm unconditionally — one live clock per (buff, target) at all
// times, never a stacked twin (the tricksterBlessingClock 6.6(2) doctrine).
function dropQueuedBuffExpiry(casterName, targetName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(e?.target === targetName
        && Array.isArray(e?.effects)
        && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// ('Up to 10 minutes' 5e / 'Concentration, up to 10 minutes' 2024), so a row
// without one is corrupt: the retired `spell.duration || 'Concentration, up to
// 10 minutes'` tail silently fabricated the duration into the picker popup and
// (via the CharSheet modal lane, which re-threads popupHtml.duration onto the
// synthesized action.spell) the buff row + the {100,'combat'} backstop clock.
function resolveShieldOfFaithDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// BOTH legs of the live CharSheet modal lane are POST-SPEND: the slot is paid
// at the metamagic confirm/skip (useMetamagicHandler → prepareSpellCast) BEFORE
// onExecute → castAction → executeSpellCast ever runs handle(), and the
// CharSheet modal confirm (handleShieldOfFaithTargetSelected) merely
// re-threads the ALREADY-VALIDATED popupHtml.duration onto applyShieldOfFaith.
// The picker (shield_of_faith_target_selection — the family's only JSX-consumed
// popup, CharSheet.jsx:864) is therefore NOT a pre-spend picker: the W13=A
// refusal row (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44
// is TRUE only BEFORE a spend) would be a FALSE claim at both call sites. Loud
// console.error + honest popup carrying NO spend claim + ZERO writes (no buff
// row, no clock, no log) — the #1153 post-spend reference shape. Shared by
// handle() (the picker lane) + applyShieldOfFaith() (the modal-confirm lane);
// both call sites take the console-only shape (one row class → one shape).
function refuseMissingShieldOfFaithDuration(action) {
    console.error('[shieldOfFaithHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${SHIELD_OF_FAITH_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the fabricated duration
    // never launders onto the picker popup the modal lane re-threads.
    const duration = resolveShieldOfFaithDuration(spell);
    if (!duration) return refuseMissingShieldOfFaithDuration(action);

    const rangeFt = rangeToFeet(spell.range || '60 feet');

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'shield_of_faith_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || '60 feet',
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyShieldOfFaith(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the buff row / backstop clock (the #1062 idiom; the disk rows
    // author the duration, so this face only ever fired on corrupt rows).
    const duration = resolveShieldOfFaithDuration(spell);
    if (!duration) return refuseMissingShieldOfFaithDuration(action);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingShield = buffs.some(b => b.name === SHIELD_OF_FAITH_BUFF_NAME);
        if (!existingShield) {
            buffs.push({
                name: SHIELD_OF_FAITH_BUFF_NAME,
                effect: 'shield_of_faith',
                acBonus: 2,
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        // G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): the
        // authored `duration` threaded above (5e 'Up to 10 minutes' / 2024
        // 'Concentration, up to 10 minutes', both concentration:true) is PARSED
        // by the canonical law parser at 1 round = 6 seconds ⇒ {rounds:100,
        // until:'combat'}. BACKSTOP ONLY — CONCENTRATION remains the primary
        // ender (clearPendingExpirations, concentrationService.js:289,
        // untouched); first seam wins.
        // S73: clock-replace-on-stamp — the old clock for this buff on this
        // target dies BEFORE the fresh one arms (dropQueuedBuffExpiry above).
        dropQueuedBuffExpiry(playerStats.name, targetName, SHIELD_OF_FAITH_BUFF_NAME, campaignName);
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_active_buff', buffName: SHIELD_OF_FAITH_BUFF_NAME }
        ], campaignName, ...clauseDurationClock(duration) });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: SHIELD_OF_FAITH_BUFF_NAME,
            description: `${playerStats.name} cast ${SHIELD_OF_FAITH_BUFF_NAME} on ${targetName}. Target's AC increases by 2.`,
        }).catch((e) => { console.error("[shieldOfFaith] Error:", e); });
    }

    const targetsList = targetNames.length === 1 ? targetNames[0] : targetNames.join(', ');
    const description = targetNames.length === 1
        ? `${targetNames[0]} gained +2 AC from ${action.name}.`
        : `${targetNames.length} targets gained +2 AC from ${action.name}: ${targetsList}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

export function isShieldOfFaithActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === SHIELD_OF_FAITH_BUFF_NAME && b.effect === 'shield_of_faith');
}

export function getShieldOfFaithBonus(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const shieldBuff = activeBuffs.find(b => b.name === SHIELD_OF_FAITH_BUFF_NAME && b.effect === 'shield_of_faith');
    return shieldBuff ? shieldBuff.acBonus || 2 : 0;
}
