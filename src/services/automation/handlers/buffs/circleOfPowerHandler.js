import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

const CIRCLE_OF_POWER_BUFF_NAME = 'Circle of Power';

// S73 (fixpass #1139 — owner ruling 2026-12-22 #4→(a)): clock-replace-on-stamp.
// Drop any queued remove_active_buff expiry for THIS buff on THIS target from
// the CASTER's store BEFORE arming the fresh one, so a lingering old clock (the
// buff was consumed early — manual removal — and its entry rode on) can never
// strip the re-granted buff at its older seam. The landed re-grant-hygiene
// shape — foresightService.js:86-101 revert-then-arm, the dropQueuedBuffExpiry
// idiom (armorOfAgathysHandler/trueSeeingHandler), and its TARGET-SCOPED twin
// protectionFromPoisonHandler:208-213 — extended to the skip-if-exists lanes;
// scoped to (targetName, buffName) because this lane is multi-target: a sibling
// target's live clock is NOT stale and must survive byte-identical. Idempotent:
// no matching entry ⇒ zero writes; the arm proceeds regardless. This lane arms
// its clock on EVERY cast (the buff stamp is the skip-if-exists face), so the
// drop rides the arm unconditionally — one live clock per (buff, target) at all
// times, never a stacked twin (the tricksterBlessingClock 6.6(2) doctrine).
function dropQueuedBuffExpiry(casterName, targetName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(e?.target === targetName
        && Array.isArray(e?.effects)
        && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const combatSummary = await getCombatSummary(campaignName);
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

    // Include ALL creatures including the caster
    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            creatureTargets,
            maxTargets: 5,
            automation: action.automation || {},
        },
    };
}

export async function applyCircleOfPower(action, playerStats, campaignName, mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const casterName = playerStats.name;
    const appliedTargets = [];

    for (const targetName of targetNames) {
        // Add activeBuffs entry with circle of power effect
        const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const existingAura = buffs.some(b => b.name === CIRCLE_OF_POWER_BUFF_NAME);
        if (!existingAura) {
            buffs.push({
                name: CIRCLE_OF_POWER_BUFF_NAME,
                effect: 'circle_of_power',
                duration: 'Concentration, up to 10 minutes',
                sourceCharacter: casterName,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        // Register targetEffect for badge display on CreatureCard
        registerTargetEffect(campaignName, targetName, 'circle_of_power', casterName);

        // Register expirations: remove buff on initiative roll (concentration expiry)
        // S73: clock-replace-on-stamp — the old clock for this buff on this
        // target dies BEFORE the fresh one arms (dropQueuedBuffExpiry above).
        dropQueuedBuffExpiry(casterName, targetName, CIRCLE_OF_POWER_BUFF_NAME, campaignName);
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: CIRCLE_OF_POWER_BUFF_NAME },
        ], campaignName, rounds: undefined, expireOnCreatureName: casterName });

        // Add concentration for caster
        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) {
            // #481 null-guard: addConcentration derefs combatSummary.creatures
            // (concentrationService.js:99) — a null summary would TypeError. The
            // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
            // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
            // and null pre-load — a mid-transition edge. Loud + skip the stamp
            // (POST-SPEND: this target's buff/te/clock legs already landed — the
            // guard refuses the stamp, never fabricates, never rolls back); the
            // remaining targets + log legs are unaffected.
            console.error('[circleOfPower] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', casterName);
        } else {
            addConcentration(combatSummary, casterName, 'Circle of Power', 10 + Math.floor(playerStats.concentrationBonus || 0));
        }

        appliedTargets.push(targetName);

        // Log to campaign
        await addEntry(campaignName, {
            type: 'spell_effect',
            characterName: casterName,
            spellName: action.name,
            targetName,
            effects: ['Advantage on saving throws against spells and other magical effects', 'No damage on a successful save vs half-damage effects'],
            timestamp: Date.now(),
        }).catch((e) => { console.error('[circleOfPower] Error:', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${appliedTargets.length} target(s) gained advantage on saving throws and no damage on successful saves from ${action.name}.`,
            automation: auto,
        },
    };
}

export function isCircleOfPowerActive(targetName, campaignName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return storedEffects.some(te => te.effect === 'circle_of_power' && te.target === targetName);
}
