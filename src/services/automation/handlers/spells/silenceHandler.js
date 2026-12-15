import { toggleBuff } from '../../common/buffToggle.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { removeSilencedTargets } from '../../../rules/features/silenceService.js';

const SILENCE_EFFECT = 'silence';
const SILENCE_KEY = 'silenceCaster';
const SILENCE_CENTER_KEY = 'silenceCenter';
const SILENCE_RADIUS_KEY = 'silenceRadius';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock, concentration
// families). Silence's authored duration: disk 5e spells.json 'Up to 10 minutes'
// (concentration:true) / 2024 'Concentration, up to 10 minutes'. The CANONICAL
// law parser (clauseDurationClock, zoneDurationClock.js — ×10 at 1 round =
// 6 seconds) converts it to a FINITE count + the universal-ladder sweep class:
// 10 min ⇒ {rounds:100, until:'combat'} (drains at a new initiative roll, short
// rest, OR long rest, or matures at +100 — whichever seam hits first).
// DOCTRINE: this clock is a BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289 on break/replace/
// save-fail, untouched); whichever seam/clock hits first ends the effect.
const SILENCE_AUTHORED_DURATION = 'Up to 10 minutes'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

// JSON string of the caster's grid position, or null when unplaced.
function resolveSilenceCenter(combatSummary, casterName) {
    if (!combatSummary) return null;
    const casterPos = combatSummary.players?.find(p => p.name === casterName);
    if (casterPos && casterPos.gridX != null && casterPos.gridY != null) {
        return JSON.stringify({ gridX: casterPos.gridX, gridY: casterPos.gridY });
    }
    return null;
}

function clearSilenceZone(casterName, campaignName) {
    setRuntimeValue(casterName, SILENCE_KEY, false, campaignName);
    setRuntimeValue(casterName, SILENCE_CENTER_KEY, null, campaignName);
    setRuntimeValue(casterName, SILENCE_RADIUS_KEY, null, campaignName);
}

// Strip the Deafened condition from every silenced target of this caster.
function clearSilencedTargetConditions(silencedTargets, campaignName) {
    for (const targetName of silencedTargets) {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'deafened');
        if (filtered.length !== conditions.length) {
            setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
        }
    }
}

function buildSilenceTargetList(combatSummary) {
    const allTargets = [];
    if (!combatSummary) return allTargets;
    const players = combatSummary.players || [];
    const creatures = combatSummary.creatures || [];
    const allCreatures = [...players, ...creatures];
    for (const creature of allCreatures) {
        const name = creature.name;
        const isPlayer = combatSummary.players?.some(p => p.name === name);
        const hpInfo = !isPlayer && creature.currentHp != null && creature.maxHp != null
            ? { currentHp: creature.currentHp, maxHp: creature.maxHp }
            : {};
        allTargets.push({ name, type: isPlayer ? 'player' : 'creature', ...hpInfo });
    }
    return allTargets;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const buffName = action.name;

    const aoeRadius = auto.aoeRadius || 20;

    const { wasActive } = toggleBuff(
        playerName,
        buffName,
        { ...auto, effect: SILENCE_EFFECT, aoeRadius },
        campaignName
    );

    if (wasActive) {
        clearSilenceZone(playerName, campaignName);
        clearSilencedTargetConditions(removeSilencedTargets(playerName, campaignName), campaignName);

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: buffName,
                automationType: auto.type,
                description: `${buffName} ended`,
                automation: auto,
            },
        };
    }

    const combatSummary = await getCombatContext(campaignName);

    setRuntimeValue(playerName, SILENCE_KEY, true, campaignName);
    setRuntimeValue(playerName, SILENCE_CENTER_KEY, resolveSilenceCenter(combatSummary, playerName), campaignName);
    setRuntimeValue(playerName, SILENCE_RADIUS_KEY, aoeRadius, campaignName);

    // fix#32-Hex backstop clock (G2): authored 10 min ⇒ {100,'combat'}; see
    // SILENCE doctrine pin above — concentration (buff re-toggle/GM removal)
    // remains the primary ender.
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_active_buff', buffName },
        { type: 'clear_silence_zone', casterName: playerName },
    ], campaignName, ...clauseDurationClock(SILENCE_AUTHORED_DURATION) });

    return {
        type: 'popup',
        payload: {
            type: 'silence_target_selection',
            name: buffName,
            automationType: auto.type,
            targets: buildSilenceTargetList(combatSummary),
            aoeRadius,
            automation: auto,
        },
    };
}
