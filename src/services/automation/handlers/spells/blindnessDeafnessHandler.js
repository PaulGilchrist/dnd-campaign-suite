import { buildSaveDc } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import * as mapsService from '../../../maps/mapsService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';

const BLINDNESS_DEAFNESS_OPTIONS = [
    { key: 'blinded', label: 'Blinded', condition: 'blinded' },
    { key: 'deafened', label: 'Deafened', condition: 'deafened' },
];

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const saveDc = buildSaveDc(auto, playerStats);
    if (saveDc == null || saveDc === 10) {
        console.error(`[blindnessDeafnessHandler] Could not compute spell save DC for ${playerStats.name}. Check automation.saveDc in spell data.`);
    }
    const rangeFeet = rangeToFeet(auto.range) || 120;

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
            // RAW target cap: the 2024 disk spell — the ONLY ruleset row
            // carrying this automation (the 5e spells.json row has none) —
            // authors "One creature" with NO higher_level scaling, and the
            // spell-detail popup offers no upcast ladder (base-level cast
            // only). The picker must never accept selections the apply lane
            // cannot resolve (bug-blindnessdeafness-multi-select-drops-
            // targets-and-freezes-stacker); the base toggleTarget clamps at
            // this cap, mirroring SetConditionModal's max-3 Necrotic-Shroud
            // picker and reactionSpellHandler's `maxTargets || 1`.
            maxTargets: 1,
        },
    };
}

export function getEffectOptions() {
    return BLINDNESS_DEAFNESS_OPTIONS;
}
