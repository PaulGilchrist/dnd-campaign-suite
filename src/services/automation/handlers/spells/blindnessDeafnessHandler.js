import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

const BLINDNESS_DEAFNESS_OPTIONS = [
    { key: 'blinded', label: 'Blinded', condition: 'blinded' },
    { key: 'deafened', label: 'Deafened', condition: 'deafened' },
];

// The spell's base slot level (2024 PHB p.248); also the ladder floor — a
// rung below it would mean negative scaling (mirror of animateDeadHandler's
// base-level tail default; live popup casts always arrive with a level).
const BASE_SLOT_LEVEL = 2;

// Chosen slot level chain (same precedence as animateDeadHandler.getSlotLevel):
// automation.slotLevel > the paid-slot stamp metaCtx.slotLevel > the
// modifiedSpell.level prepareSpellCast re-stamps on an upcast > base level.
function getSlotLevel(action) {
    if (action.automation?.slotLevel) return action.automation.slotLevel;
    if (action.metaCtx?.slotLevel) return action.metaCtx.slotLevel;
    if (action.spell?.level) return action.spell.level;
    return BASE_SLOT_LEVEL;
}

// Book RAW target ladder: "You can target one additional creature for each
// spell slot level above 2." (2024 PHB p.248 — the higher_level block the
// row carries on disk; restored in this same change after eb06097f7 had
// stripped it). L2 → 1 target, L3 → 2, … L9 → 8.
function getMaxTargets(slotLevel) {
    return Math.max(1, 1 + (slotLevel - BASE_SLOT_LEVEL));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const saveDc = buildSaveDc(auto, playerStats);
    if (saveDc == null || saveDc === 10) {
        console.error(`[blindnessDeafnessHandler] Could not compute spell save DC for ${playerStats.name}. Check automation.saveDc in spell data.`);
    }
    const rangeFeet = rangeToFeet(auto.range) || 120;
    const slotLevel = getSlotLevel(action);

    const cs = await getCombatContext(campaignName);

    let attackerPos = null;
    let mapData = null;
    if (_mapName) {
        try {
            mapData = await mapsService.loadMapData(campaignName, _mapName);
            const attackerPlayer = mapData?.players?.find(p => p.name === playerStats.name);
            if (attackerPlayer) {
                attackerPos = { gridX: attackerPlayer.gridX, gridY: attackerPlayer.gridY };
            }
        } catch (error) { console.warn('[blindnessDeafnessHandler] Attacker position unavailable:', error); }
    }

    return {
        type: 'modal',
        modalName: 'blindnessDeafness',
        payload: {
            combatSummary: cs,
            attackerName: playerStats.name,
            attackerPos,
            saveDc,
            campaignName,
            mapData,
            featureName: action.name,
            rangeFeet,
            // Book RAW target ladder (2024 PHB p.248): "You can target one
            // additional creature for each spell slot level above 2." — the
            // disk row's higher_level block, restored after eb06097f7 had
            // stripped it (see .opencode/plans/test-maintain-bugs.md). The
            // cap derives from the SELECTED slot level the popup commit paid
            // (metaCtx.slotLevel / modifiedSpell.level), so the picker never
            // accepts selections the apply lane cannot resolve
            // (bug-blindnessdeafness-multi-select-drops-targets-and-freezes-
            // stacker); the base toggleTarget clamps at this cap, mirroring
            // animateDeadHandler's slot-derived maxTargets + SetConditionModal's
            // max-3 Necrotic-Shroud picker.
            maxTargets: getMaxTargets(slotLevel),
        },
    };
}

export function getEffectOptions() {
    return BLINDNESS_DEAFNESS_OPTIONS;
}
