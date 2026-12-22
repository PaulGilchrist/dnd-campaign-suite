import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { isSpareTheDyingTarget } from '../../../../hooks/combat/spellGateHelpers.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// SP-110: Spare the Dying stabilizes — the target STAYS at 0 Hit Points and
// gains 3 successful death saves (the app's canonical Stable model,
// deathSaveRules.isStable). It never heals to 1 HP. Canonical HP truth:
// PCs via the runtime store, monsters via combatSummary currentHp (pitfall 29);
// undead and constructs are immune. Shared predicate with gateSpareTheDying.

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2, spell-row
// shape): the validated range face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Spare the Dying rows author
// top-level range on BOTH rulesets ('Touch' 5e / '15 feet' 2024), so a row
// without one is corrupt: the retired `spell.range || '15 feet'` tail silently
// fabricated a range onto the picker popup — and on the 5e row it was even
// BOOK-WRONG (the 5e row's authored range is 'Touch', not '15 feet'; a
// book-true literal is still a fabrication, #1092 S16 lineage). The row is
// the sole author — the handler must never author ANY range; the corrupt-only
// face refuses. (applySpareTheDying does NOT consume range — the range face
// lives on handle()/the picker only.)
function resolveSpareTheDyingRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
function refuseMissingSpareTheDyingRange(action, playerStats, campaignName) {
    console.error('[spareTheDyingHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Spare the Dying',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Spare the Dying'} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // Class A #1115 (S43): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated range.
    const range = resolveSpareTheDyingRange(spell);
    if (!range) return refuseMissingSpareTheDyingRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const casterName = playerStats?.name;
    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== casterName)
        .filter(c => isSpareTheDyingTarget(combatSummary, c.name))
        .map(c => {
            const isPlayer = c.type === 'player';
            const hp = isPlayer
                ? (getRuntimeValue(c.name, 'currentHitPoints', campaignName) ?? 0)
                : (c.currentHp ?? 0);
            return {
                name: c.name,
                isValidTarget: true,
                hp,
                isDead: false,
                type: c.monsterType,
            };
        });

    if (creatureTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No valid targets found. Target must have 0 HP, not be dead, and not be undead or a construct.',
            },
        };
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: 'Select a creature with 0 HP to make stable.',
            automation: spell.automation || {},
            targets: creatureTargets,
            range,
            rangeFt,
        },
    };
}

export async function applySpareTheDying(action, playerStats, campaignName, _mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const casterName = playerStats.name;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    // SP-110: re-validate on the canonical 0-HP-not-dead gate before writing.
    if (!isSpareTheDyingTarget(combatSummary, targetName)) {
        console.error(`[spareTheDying] Invalid target refused: ${targetName}`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} is no longer a valid target for Spare the Dying. Target must be a living creature at 0 Hit Points.`,
            },
        };
    }

    // Stabilize WITHOUT healing: 3 successful death saves, currentHitPoints untouched.
    setRuntimeValue(targetName, 'deathSaves', [true, true, true], campaignName);
    setRuntimeValue(targetName, 'deathFailures', getRuntimeValue(targetName, 'deathFailures', campaignName) || [false, false, false], campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} cast ${action.name} on ${targetName}: ${targetName} is stabilized and becomes Stable at 0 Hit Points.`,
        targetName,
        timestamp: Date.now(),
    });

    await addEntry(campaignName, {
        type: 'spell_effect',
        characterName: casterName,
        spellName: action.name,
        targetName,
        effects: ['Target becomes Stable'],
        timestamp: Date.now(),
    }).catch((e) => { console.error('[spareTheDying] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: 'spare_the_dying',
            description: `${targetName} becomes Stable and remains at 0 Hit Points.`,
        },
    };
}
