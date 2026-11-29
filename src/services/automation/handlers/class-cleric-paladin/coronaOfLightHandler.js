import { toggleBuff } from '../../common/buffToggle.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

const CORONA_ENEMIES_KEY = 'coronaOfLightEnemies';

export async function activateCoronaOfLight(action, playerStats, campaignName, selectedEnemies) {
    const auto = action.automation;
    const playerName = playerStats.name;

    toggleBuff(
        playerName,
        action.name,
        auto,
        campaignName,
        playerName
    );

    // Store selected enemies list on the caster's character key
    await setRuntimeValue(playerName, CORONA_ENEMIES_KEY, selectedEnemies, campaignName);

    // Set up expiration — 2026-11-29 OWNER-LAW reversion (CLA-063 clock; the
    // fix#24-era Infinity sentinel is RETIRED): disk RAW (2024 classes.json,
    // Light Domain 17): "you cause yourself to emit an aura of sunlight that
    // lasts for 1 minute" / automation.duration '1_minute' — FINITE count at
    // 1 round = 6 seconds ⇒ 10 rounds, carrying the until:'combat' sweep
    // marker so a new initiative roll, short rest, or long rest drains it
    // even before the count matures (expirationQueue.js:9-22; AGENTS.md
    // Duration policy). Whichever seam hits first wins; never wall-clock.
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_active_buff', buffName: action.name }
    ], campaignName, rounds: 10, until: 'combat' });

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Corona of Light. Enemies: ${(selectedEnemies || []).join(', ') || 'none selected (all enemies affected)'}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[coronaOfLight] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Enemies with disadvantage on saves vs Fire/Radiant: ${(selectedEnemies || []).join(', ') || 'all other creatures'}.`,
            automation: auto,
        },
    };
}

export function removeCoronaEnemies(playerName, campaignName) {
    setRuntimeValue(playerName, CORONA_ENEMIES_KEY, null, campaignName);
}
