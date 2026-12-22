import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../rules/effects/expirations.js';
import { rangeToFeet } from '../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../common/targetResolver.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { clauseDurationClock } from '../../rules/effects/zoneDurationClock.js';
import { logFeatureRefusal } from '../common/refusalLog.js';

const SHIELD_OF_FAITH_BUFF_NAME = 'Shield of Faith';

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

// §45-hoist: the missing-duration refusal shared by handle() and
// applyShieldOfFaith() (validate-first guard + loud console.error +
// logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingShieldOfFaithDuration(action, playerStats, campaignName) {
    console.error('[shieldOfFaithHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: SHIELD_OF_FAITH_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${SHIELD_OF_FAITH_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the fabricated duration
    // never launders onto the picker popup the modal lane re-threads.
    const duration = resolveShieldOfFaithDuration(spell);
    if (!duration) return refuseMissingShieldOfFaithDuration(action, playerStats, campaignName);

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
    if (!duration) return refuseMissingShieldOfFaithDuration(action, playerStats, campaignName);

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
