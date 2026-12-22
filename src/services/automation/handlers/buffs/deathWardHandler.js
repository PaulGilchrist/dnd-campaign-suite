import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rangeToFeet } from '../../../../services/rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const DEATH_WARD_BUFF_NAME = 'Death Ward';

// Class A #1086 (the #1078 duration sibling — longstriderHandler
// resolveLongstriderDuration / refuseMissingLongstriderDuration idiom, VERBATIM
// shape; same buffs folder): the validated duration face (null = corrupt/missing
// — the caller refuses loudly, never fabricates). The disk Death Ward rows
// (BOTH rulesets) author '8 hours' top-level (the 2014 row also on the
// death_ward automation entry), and every dispatch lane threads the sheet row
// (action.spell.duration — the generic picker dispatch passes `spell: <row>`,
// the confirm lane's applySpell passes `spell: pending.spell`), so a row
// without one is corrupt: the retired `spell.duration || '8 hours'` tail
// silently fabricated the duration onto the buff row. Owner adjudication
// 2026-12-22 (the #1062-fu3 contract is RETIRED): the retired literal was
// BOOK-INCORRECT on top of being a fabrication — Death Ward is Concentration,
// up to 1 minute (the '8 hours' value is Mage Armor's duration conflated onto
// this spell); the handler must never author ANY duration — the row is the
// sole author. (The rows' own '8 hours' book-error is a DATA matter reported
// separately — a row that authors a value is not a missing-duration gap.)
function resolveDeathWardDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal shared by handle() and
// applyDeathWard() (validate-first guard + loud console.error +
// logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingLongstriderDuration twin). Returns the refusal popup for the
// caller.
function refuseMissingDeathWardDuration(action, playerStats, campaignName) {
    console.error('[deathWardHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: DEATH_WARD_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${DEATH_WARD_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1086: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup or (via applyDeathWard) the buff row.
    const duration = resolveDeathWardDuration(spell);
    if (!duration) return refuseMissingDeathWardDuration(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(spell.range || 'Touch');

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'death_ward_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || 'Touch',
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyDeathWard(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1086: validate-first — the fabricated duration never launders
    // into the buff row (the #1062 idiom; zero writes on refusal).
    const duration = resolveDeathWardDuration(spell);
    if (!duration) return refuseMissingDeathWardDuration(action, playerStats, campaignName);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingDeathWard = buffs.some(b => b.name === DEATH_WARD_BUFF_NAME);
        if (!existingDeathWard) {
            buffs.push({
                name: DEATH_WARD_BUFF_NAME,
                effect: 'death_ward',
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: DEATH_WARD_BUFF_NAME,
            description: `${playerStats.name} cast ${DEATH_WARD_BUFF_NAME} on ${targetName}. Target is protected from death.`,
        }).catch((e) => { console.error("[deathWard] Error:", e); });
    }

    const targetsList = targetNames.length === 1 ? targetNames[0] : targetNames.join(', ');
    const description = targetNames.length === 1
        ? `${targetNames[0]} gained Death Ward protection from ${action.name}.`
        : `${targetNames.length} targets gained Death Ward protection from ${action.name}: ${targetsList}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

export function isDeathWardActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === DEATH_WARD_BUFF_NAME && b.effect === 'death_ward');
}
