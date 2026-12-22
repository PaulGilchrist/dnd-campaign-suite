import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// PP169/#398 Wave 19 (a) + B4-6 (owner ruling 2026-12-20 — "extend the stamp
// to those lanes"): the cast-event source extended to the FEATURE-ACTION
// 'bless:' dispatch lane. The central PC cast seam (executeSpellCast) stamps
// the campaign-level lastSpellCast record for every cast that reaches it
// (#789), but this handler is ALSO dispatched straight through the automation
// registry (HANDLER_MAP 'bless:' via executeHandler) WITHOUT passing through
// executeSpellCast — the feature-action lane stamped NOTHING, so the
// creature_within_5ft_casts_spell trigger gate (reactionDamageHandler.js
// gateNearbySpellCast — the Mage Slayer face) stayed blind to it. Same record
// shape as the central seam; round from the SYNC cached board
// (getCombatSummary — the #789 template: no per-cast fetch, the stamp never
// depends on the async combat-context fetcher; a cold cache degrades to round
// 1, the documented round-1 aliasing residual). The literal is MIRRORED here
// rather than imported from execution/index.js per the monsterSpellReflection
// .js MONSTER_REACTION_USES_KEY circular-import precedent: this module is
// imported BY the automation barrel that execution/index.js itself imports, so
// a back-import would be circular. The key is registered in CAMPAIGN_KEYS
// (campaignKeys.js) so the SSE echo adopts campaign-level on every mounted
// tab (the casting PC's tab is not the holder's).
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampFeatureActionSpellCast(spellName, playerStats, campaignName) {
    setRuntimeValue('campaign', LAST_SPELL_CAST_KEY, {
        casterName: playerStats.name,
        spellName,
        round: getCombatSummary(campaignName)?.round ?? 1,
        timestamp: Date.now(),
    }, campaignName);
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// TWO-SOURCE chain shape): the validated range face (null = corrupt/missing —
// the caller refuses loudly, never fabricates). The disk Bless rows author
// top-level range '30 feet' on BOTH rulesets and carry NO automation block,
// so the row's top-level range is the disk-authoring source; the automation
// leg rides the dispatch lane's synth (blessService.triggerBlessSpell stamps
// automation.range off the row). The chain legs stay (automation first, then
// the row); the retired `|| '30 feet'` fabrication tail is gone — a chain
// with neither leg is corrupt and refuses (#1092 S16 lineage: the row is the
// sole author, and a book-true default is still a fabrication).
function resolveBlessRange(auto, spell) {
    const autoRange = auto?.range;
    if (typeof autoRange === 'string' && autoRange.trim() !== '') return autoRange;
    const spellRange = spell?.range;
    if (typeof spellRange === 'string' && spellRange.trim() !== '') return spellRange;
    return null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// Fires BEFORE the B4-6 cast-event stamp below (a blocked cast is not a cast
// — the stamp rides the proceeding face only) and before any write.
function refuseMissingBlessRange(action, playerStats, campaignName) {
    console.error('[blessHandler] Range chain (automation.range, spell.range) carries no range — refusing the cast with zero writes (never fabricate):', action);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Bless',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the range could not be resolved from the automation block or the spell row",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Bless'} refused: the range could not be resolved from the automation block or the spell row. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 1` tail FABRICATED Bless's base slot onto a corrupt cast
    // row (no paid slot, no disk level) — the fabricated value drove maxTargets
    // and the target-selection payload. Validate-first (== null — a legal level
    // 0 flows through), loud console.error naming the defect + the corrupt row,
    // honest refusal (null — console-only per the B3-1/A5 family shape), zero
    // writes, no popup, no B4-6 cast-event stamp (a blocked cast is not a cast).
    if (action.spellSlotLevel == null && spell.level == null) {
        console.error(`[blessHandler] handle: refusing cast — no slot level resolves (action.spellSlotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No popup, no stamp, no write.`);
        return null;
    }
    const slotLevel = action.spellSlotLevel || spell.level;

    // Class A #1115 (S43): validate-first — a corrupt range chain refuses
    // here (loud + refusal row + popup, zero writes, no B4-6 stamp), never
    // laundered onto the target-selection payload as a fabricated '30 feet'.
    const range = resolveBlessRange(auto, spell);
    if (!range) return refuseMissingBlessRange(action, playerStats, campaignName);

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

    // B4-6: the cast-event stamp fires on the PROCEEDING face only — the
    // no-combat-context refusal above is a cast that cannot proceed (the #789
    // principle: a blocked cast is not a cast), so it stamps nothing.
    stampFeatureActionSpellCast(action.name, playerStats, campaignName);

    return {
        type: 'popup',
        payload: {
            type: 'bless_target_selection',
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
