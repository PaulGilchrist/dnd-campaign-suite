import { getRuntimeValue, setRuntimeObject, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { isBuffActive } from '../../common/buffToggle.js';
import { KEY as PENDING_EXPIRATIONS_KEY } from '../../../rules/effects/expirations.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const STONECANNING_USES_KEY = 'stonecunningUses';

function resolveStonecunningUsesMax(auto, playerStats) {
    if (auto.uses === 'proficiency_bonus') {
        return playerStats.proficiency || 0;
    }
    if (typeof auto.uses === 'number') {
        return auto.uses;
    }
    return auto.usesMax != null ? auto.usesMax : 1;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Stonecunning';

    const usesKey = STONECANNING_USES_KEY;

    const usesMax = resolveStonecunningUsesMax(auto, playerStats);

    const stored = getRuntimeValue(playerName, usesKey, campaignName);
    const usesRemaining = stored != null ? Number(stored) : usesMax;

    if (!(usesRemaining > 0)) {
        // W13=A refusal row (popup kept): stonecunning_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName} has no uses remaining. Recharges on a Long Rest.`,
                automation: auto,
            },
        };
    }

    // Re-click while active refuses without touching state (CLA-334 BUG-2):
    // mirrors naturesSanctuaryHandler — no buff removal, no use spent.
    if (isBuffActive(playerName, featureName, campaignName)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                automationType: auto.type,
                description: `${featureName} is already active. It lasts ${auto.duration}.`,
                automation: auto,
            },
        };
    }

    const newUses = usesRemaining - 1;
    const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];

    // The server replaces the whole character object with each full-store
    // POST body (server/routes/campaigns-changedata.js), so two POSTs race
    // regardless of client-side sequencing (playbook §6-#18) — live probe
    // showed a separate addExpiration POST losing the race (exps stayed []).
    // Everything therefore lands in ONE merged setRuntimeObject POST: the
    // buff, the uses decrement (CLA-334 BUG-1), and the duration expiration
    // (CLA-334 BUG-3). Entry shape is identical to expirationQueue.js
    // addExpiration entries; consumed by expireStaleEffects →
    // clearExpirationEffects 'remove_active_buff'.
    const storedExpirations = getRuntimeValue(playerName, PENDING_EXPIRATIONS_KEY, campaignName);
    const expirations = Array.isArray(storedExpirations) ? storedExpirations : [];

    // LANE G4 (owner ruling D6=A, 2026-11-29): the retired recipe was
    // `parseDurationRounds(auto.duration) || STONECANNING_ROUNDS` — the 0
    // sentinel made '10_minutes' disk bytes (public/data/2024/races.json:312)
    // falsy and the `||` laundered a fabricated 100 with NO sweep marker. The
    // clock now comes from the AUTHORED BYTE ONLY via the canonical ladder
    // parser clauseDurationClock (zoneDurationClock.js:84-90):
    // '10_minutes' ⇒ {rounds:100,'combat'} (1 round = 6 seconds +
    // sweepClassForRounds class — AGENTS.md ladder: ≥1 min <1 h drains at a
    // new initiative roll, short rest, OR long rest, whichever seam hits
    // first). Absent/unparseable byte ⇒ LOUD refusal to arm any clock (never
    // `||`, never fabricate — MA-1215): the buff lands but only a manual GM
    // removal clears it. This leg now guards malformed/homebrew rows only —
    // the bogus durationless 5e Stonecunning automation block it once
    // caught was deleted from public/data/races.json (owner ruling W6=A,
    // 2026-11-30: 5e Stonecunning is a passive History-check trait with no
    // activation at all).
    const authoredClock = clauseDurationClock(auto.duration);
    if (!authoredClock) {
        console.error(`[stonecunningHandler:duration-unparseable] "${auto.duration}" — disk row authors no parseable ≥1-minute duration; no expiration armed (buff clears by manual GM action only).`);
    }
    const expirationEntry = authoredClock && {
        target: playerName,
        effects: [{ type: 'remove_active_buff', buffName: featureName }],
        appliedRound: getCurrentCombatRound(campaignName),
        expiryRounds: authoredClock.rounds,
        expireOnCreatureName: null,
        until: authoredClock.until,
    };

    setRuntimeObject(playerName, {
        activeBuffs: [...activeBuffs, {
            name: featureName,
            effect: auto.effect,
            duration: auto.duration,
            castingTime: auto.casting_time || '',
            sourceCharacter: playerName,
        }],
        [usesKey]: newUses,
        [PENDING_EXPIRATIONS_KEY]: expirationEntry ? [...expirations, expirationEntry] : expirations,
    }, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${featureName} activated. Tremorsense 60 ft. (${newUses} use${newUses !== 1 ? 's' : ''} remaining).`,
    }).catch((e) => { console.error("[stonecunning] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName} activated on yourself (1 bonus action, ${auto.duration}) — ${newUses} use${newUses !== 1 ? 's' : ''} remaining.`,
            automation: auto,
        },
    };
}

export function restoreUses(playerName, campaignName) {
    setRuntimeValue(playerName, STONECANNING_USES_KEY, null, campaignName);
}
