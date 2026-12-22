import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// TWO-SOURCE chain shape; the #1877 bless/bane mirror seam — byte-identical
// to blessHandler's pair except the popup string): the validated range face
// (null = corrupt/missing — the caller refuses loudly, never fabricates). The
// disk Bane rows author top-level range '30 feet' on BOTH rulesets and carry
// NO automation block, so the row's top-level range is the disk-authoring
// source; the automation leg rides the dispatch lane's synth
// (baneService.triggerBaneSpell stamps automation.range off the row). The
// chain legs stay (automation first, then the row); the retired
// `|| '30 feet'` fabrication tail is gone — a chain with neither leg is
// corrupt and refuses (#1092 S16 lineage: the row is the sole author, and a
// book-true default is still a fabrication).
function resolveBaneRange(auto, spell) {
    const autoRange = auto?.range;
    if (typeof autoRange === 'string' && autoRange.trim() !== '') return autoRange;
    const spellRange = spell?.range;
    if (typeof spellRange === 'string' && spellRange.trim() !== '') return spellRange;
    return null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// Fires before any write (the target-selection payload is the lane's only
// output).
function refuseMissingBaneRange(action, playerStats, campaignName) {
    console.error('[baneHandler] Range chain (automation.range, spell.range) carries no range — refusing the cast with zero writes (never fabricate):', action);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Bane',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the range could not be resolved from the automation block or the spell row",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Bane'} refused: the range could not be resolved from the automation block or the spell row. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 1` tail FABRICATED Bane's base slot onto a corrupt cast
    // row (no paid slot, no disk level) — the fabricated value drove maxTargets
    // and the target-selection payload. Validate-first (== null — a legal level
    // 0 flows through), loud console.error naming the defect + the corrupt row,
    // honest refusal (null — console-only per the B3-1/A5 family shape), zero
    // writes, no popup.
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[baneHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no write.`);
        return null;
    }
    const slotLevel = action.spellSlotLevel || spell.level;

    // Class A #1115 (S43): validate-first — a corrupt range chain refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto
    // the target-selection payload as a fabricated '30 feet'.
    const range = resolveBaneRange(auto, spell);
    if (!range) return refuseMissingBaneRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);
    const maxTargets = Math.max(3, 3 + (slotLevel - 1));

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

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

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'bane_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            maxTargets,
            slotLevel,
            attackerPos,
            automation: auto,
        },
    };
}
