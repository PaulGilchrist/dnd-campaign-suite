import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const FEIGN_DEATH_CONDITIONS = ['blinded', 'incapacitated', 'speed_zero'];
const FEIGN_DEATH_RESISTANCES = [
    'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
    'necrotic', 'piercing', 'poison', 'radiant', 'slashing', 'thunder',
];
const FEIGN_DEATH_CONDITION_IMMUNITY = ['poisoned'];

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk row (2024-only — the 5e file carries no
// Feign Death row) authors duration '1 hour', so a row without one is corrupt:
// the retired `spell.duration || '1 hour'` tail silently fabricated the
// duration into the target-selection modal payload and the buff row (the
// expiration is an event-seam hold — rounds: undefined — never a clock).
function resolveFeignDeathDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyFeignDeath runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS feignDeath spec), and handle()'s picker modal
// (feignDeathTargetSelection → the feignDeathModal state key) has ZERO JSX
// renderers — a dead-end reached only via the slot-charging trigger/pipeline
// route. The W13=A refusal row (logFeatureRefusal — its "Nothing spent." tail
// at refusalLog.js:44 is TRUE only BEFORE a spend) would be a FALSE claim
// here. Loud console.error + honest popup carrying NO spend claim + ZERO writes
// (no buff row, no conditions, no clock, no log) — the #1153 post-spend
// reference shape. Shared by handle() (the picker lane) + applyFeignDeath()
// (the post-spend confirm lane); both call sites take the console-only shape
// (one row class → one shape).
function refuseMissingFeignDeathDuration(action) {
    console.error('[feignDeathHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk row (2024-only) authors range 'Touch' top-level,
// and every dispatch lane threads the sheet row (action.spell.range), so a row
// without one is corrupt: the retired `spell.range || 'Touch'` tail silently
// fabricated the range onto the target-selection modal. Owner adjudication
// lineage (#1092 S16, 2026-12-22): the row is the sole author — the handler
// must never author ANY range (a book-true default is still a fabrication; the
// corrupt-only face refuses).
function resolveFeignDeathRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyFeignDeath does NOT consume range — the buff row carries no
// range field — so the range face lives on handle()/the modal only.)
function refuseMissingFeignDeathRange(action, playerStats, campaignName) {
    console.error('[feignDeathHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // target-selection modal payload or (via apply) the buff row.
    const duration = resolveFeignDeathDuration(spell);
    if (!duration) return refuseMissingFeignDeathDuration(action);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // modal payload as a fabricated 'Touch'.
    const range = resolveFeignDeathRange(spell);
    if (!range) return refuseMissingFeignDeathRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'modal',
        modalName: 'feignDeathTargetSelection',
        payload: {
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

async function applyFeignDeathToTarget(action, sourceName, targetName, campaignName, duration) {
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
    if (!buffs.some(b => b.name === action.name)) {
        const buff = {
            name: action.name,
            effect: 'feign_death',
            duration,
            resistanceTypes: FEIGN_DEATH_RESISTANCES,
            conditionImmunity: FEIGN_DEATH_CONDITION_IMMUNITY,
            sourceCharacter: sourceName,
        };
        buffs.push(buff);
        setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
    }

    applyFeignDeathConditions(targetName, campaignName);

    const currentConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    if (Array.isArray(currentConditions)) {
        const filtered = currentConditions.filter(c => String(c).toLowerCase() !== 'poisoned');
        if (filtered.length !== currentConditions.length) {
            setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
        }
    }

    addExpiration({ attackerName: sourceName, targetName, effects: [
        { type: 'remove_feign_death_buff', buffName: action.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: targetName });

    const isSelf = targetName === sourceName;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: sourceName,
        abilityName: action.name,
        description: `${sourceName} cast ${action.name} on ${isSelf ? 'themself' : targetName}. Target appears dead: Blinded, Incapacitated, Speed 0, Resistant to all damage except Psychic, Immune to Poisoned. Expires on initiative roll, short rest, or long rest.`,
    }).catch((e) => { console.error('[feignDeath] Error logging:', e); });
}

export async function applyFeignDeath(action, playerStats, campaignName, _mapName, targetNames) {
    if (!Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the buff row (the #1062 idiom; zero writes on refusal).
    const duration = resolveFeignDeathDuration(spell);
    if (!duration) return refuseMissingFeignDeathDuration(action);
    const sourceName = playerStats.name;
    const targets = [];

    for (const targetName of targetNames) {
        await applyFeignDeathToTarget(action, sourceName, targetName, campaignName, duration);
        targets.push(targetName);
    }

    const targetsList = targets.length === 1 ? targets[0] : targets.join(', ');
    const description = targets.length === 1
        ? `${sourceName} cast ${action.name} on ${isSelfOrTarget(targets[0], sourceName) ? 'themself' : targets[0]}. Target appears dead: Blinded, Incapacitated, Speed 0, Resistant to all damage except Psychic, Immune to Poisoned.`
        : `${sourceName} cast ${action.name} on ${targetsList}. Targets appear dead: Blinded, Incapacitated, Speed 0, Resistant to all damage except Psychic, Immune to Poisoned.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

function isSelfOrTarget(targetName, sourceName) {
    return targetName === sourceName;
}

function applyFeignDeathConditions(targetName, campaignName) {
    const currentConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(currentConditions) ? currentConditions : [];
    const updated = [...conditions];
    for (const cond of FEIGN_DEATH_CONDITIONS) {
        if (!updated.some(c => String(c).toLowerCase() === cond)) {
            updated.push(cond);
        }
    }
    setRuntimeValue(targetName, 'activeConditions', updated, campaignName);
}
