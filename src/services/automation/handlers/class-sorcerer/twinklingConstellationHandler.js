import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatSummary, getActiveCreatureName, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';
import { cancelStarryFormClock } from './starryFormHandler.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const CONSTELLATION_OPTIONS = ['Archer', 'Chalice', 'Dragon'];

// CLA-368: once-per-turn press latch (CLA-346 recipe) — stamped at chooser
// open, re-armed at round wrap via navigationHandlers PLAYER_ROUND_LATCH_KEYS
// and Initiative.jsx combat reset.
const TURN_LATCH_KEY = '_Twinkling_Constellations_usedRound';

// CLA-368: the switch is only legal while Starry Form is active — read the
// stamp the Starry Form lane writes (same check as starryFormHandler.js:27).
function isStarryFormActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    if (activeBuffs.some(b => b.name === 'Starry Form' && b.constellation)) return true;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects');
    const tes = Array.isArray(storedEffects) ? storedEffects : [];
    return tes.some(te => te.effect === 'starry_form' && te.source === playerName && te.target === playerName);
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const level = playerStats.level || 1;
    const isTwinkled = level >= 10;

    const refusal = (reason) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name}: ${reason}`,
            automation: auto,
        },
    });

    const logRefusal = (reason) => {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'twinkling_constellations_refused',
            name: action.name,
            description: `${action.name} refused — ${reason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[twinklingConstellationHandler:log-error]", e); });
    };

    if (!isTwinkled) {
        // W13=A refusal row (popup kept): 'insufficient_level' — the fleet
        // level-gate token (celestialRevelationHandler precedent). The sibling
        // Starry Form prerequisite gate below logs via this file's local
        // logRefusal; the level gate carries the machine reason token the fleet
        // standard requires. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'insufficient_level',
            why: 'requires level 10.',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Twinkling Constellations requires level 10.`,
                automation: action.automation,
            },
        };
    }

    // CLA-368: Starry Form prerequisite gate — never open the chooser (and
    // never bootstrap the constellation benefit) without an active Starry Form.
    if (!isStarryFormActive(playerName, campaignName)) {
        const reason = 'Starry Form is not active. Assume Starry Form first.';
        await logRefusal(reason);
        return refusal(reason);
    }

    // CLA-368: RAW switch only at the start of your own turn. Top-level
    // activeCreatureName is truth (CLA-044). Outside initiative there is no
    // turn context — allowed with an advisory note (GM-enforced family).
    const cs = getCombatSummary(campaignName);
    const currentCreature = getRuntimeValue('campaign', 'activeCreatureName', campaignName) || getActiveCreatureName(campaignName);
    if (!cs && !currentCreature) {
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            automationType: 'twinkling_constellations_advisory',
            name: action.name,
            description: `${action.name}: no initiative context — the start-of-your-turn switch is advisory outside combat.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[twinklingConstellationHandler:log-error]", e); });
        return {
            type: 'modal',
            modalName: 'twinklingConstellation',
            payload: { action, playerStats, campaignName },
        };
    }

    if (currentCreature && currentCreature !== playerName) {
        const reason = `You can only change constellation at the start of your turn — it is ${currentCreature}'s turn.`;
        await logRefusal(reason);
        return refusal(reason);
    }

    const round = getCurrentCombatRound(campaignName);
    // W11(a) single-shape read (#822 record-shape convergence — the
    // damageReductionHandler:157-198 falling-latch twin): the stamp is the
    // canonical { round, activeCreature } record (or absent — the null leg
    // keeps the provably finite 0 default; the round-wrap / initiative-roll
    // clear lanes null this key unconditionally, so the guard below can never
    // brick the latch).
    const storedLatch = getRuntimeValue(playerName, TURN_LATCH_KEY, campaignName);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 15 — the
    // damageReductionHandler:165-182 #361 fail-open LATCH mirror): a corrupt
    // stored latch resolves to a non-finite round (a non-record face has no
    // .round; a record's .round can be NaN/'abc'), and `NaN >= round` is
    // FALSE — the inverted once-per-turn gate FAILS OPEN and admits same-turn
    // re-use (a DECISION leak, not a NaN write — the stamp side writes a
    // finite round). The null-leg 0 default is provably finite, so non-finite
    // can ONLY be a corrupt stored bucket. FAIL CLOSED: loud console.error +
    // defect-naming popup, ZERO writes (no latch stamp), NO
    // twinkling_constellations_refused row (a corrupt store is NOT an
    // already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[twinklingConstellationHandler] Refusing constellation switch — stored round latch is not a finite number:', playerName, TURN_LATCH_KEY);
        return refusal('could not be used — its stored round latch is invalid. Nothing was spent.');
    }
    if (latchRound >= round) {
        const reason = 'You have already changed constellation this turn.';
        await logRefusal(reason);
        return refusal(reason);
    }
    setRuntimeValue(playerName, TURN_LATCH_KEY, { round, activeCreature: playerName }, campaignName);

    return {
        type: 'modal',
        modalName: 'twinklingConstellation',
        payload: { action, playerStats, campaignName },
    };
}

export async function applyConstellationOption(action, playerStats, campaignName, optionName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const isTwinkled = (playerStats.level || 1) >= 10;

    if (!CONSTELLATION_OPTIONS.includes(optionName)) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `Invalid constellation: ${optionName}`,
                automation: auto,
            },
        };
    }

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];

    const buffEntry = {
        name: 'Starry Form',
        effect: 'starry_form',
        constellation: optionName,
        // L5-3 CLOSED (Q8, owner ruling 2026-11-29): the switch rides the
        // Starry Form disk row (2024 classes.json ~:4397, Circle of the
        // Stars), whose automation.duration migrated '1_minute' →
        // '10_minutes' in the same ruling that armed the base-form clock —
        // the display stamp now cites the disk byte instead of the stale
        // '1_minute' the pre-Q8 queue flagged.
        duration: '10_minutes',
        hasAutomation: true,
        resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
    };

    if (optionName === 'Dragon' && isTwinkled) {
        buffEntry.effect = 'fly_speed_20_hover';
        buffEntry.flySpeed = 20;
    }

    // Build a NEW array (never splice the store's own reference): in-place
    // mutation makes setRuntimeValue's dirty-check see the same reference and
    // silently skip the POST (CLA-368).
    const newBuffs = [...activeBuffs.filter(b => b.name !== 'Starry Form'), buffEntry];
    await setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    const storedEffects = getRuntimeValue('campaign', 'targetEffects');
    const allTargetEffects = Array.isArray(storedEffects) ? storedEffects : [];
    const starryTargetEffect = {
        effect: 'starry_form',
        source: playerName,
        target: playerName,
        constellation: optionName,
        duration: '10_minutes', // L5-3 CLOSED (Q8): cite the migrated disk row (see buffEntry above)
    };
    const newTargetEffects = [...allTargetEffects.filter(te => te.effect !== 'starry_form' || te.source !== playerName), starryTargetEffect];
    writeTargetEffectsBucket(newTargetEffects, campaignName, true);

    // CLA-368 (clock converted 2026-11-29 OWNER-LAW reversion; the fix#28-era
    // Infinity sentinel is RETIRED): disk RAW BY-name (2024 classes.json
    // ~:4397, Circle of Stars): Starry Form "The form lasts for 10 minutes" —
    // the Twinkling switch rides that same form duration ⇒ FINITE count at
    // 1 round = 6 seconds ⇒ 100 rounds, carrying the until:'combat' sweep
    // marker so sweepCombatScopedExpirations drains it at a new initiative
    // roll, short rest, or long rest even before the count matures
    // (expirationQueue.js:9-22; AGENTS.md Duration policy). ONE merged
    // addExpiration (§38: anchorless for long buffs). NOTE (Q8, owner ruling
    // 2026-11-29): the display stamps above read '10_minutes' — the disk row
    // migrated to match its own 10-minute prose, so stamp bytes and clock
    // bytes now agree (the pre-Q8 display-data mismatch queue flag is
    // CLOSED; the base form's own ceiling clock arms the identical
    // disk-derived shape in starryFormHandler.js).
    // SF3 (lane G10, owner ruling 2026-11-30): REVERT-THEN-ARM — the switch
    // re-arms the shared Starry Form ceiling clock, so first cancel the
    // prior-mode clock via the base handler's exported lane
    // (starryFormHandler.js): a re-choose leaves exactly ONE starry clock +
    // ONE te (the buff splice above and the te filter already swap the mode)
    // instead of letting the older entry strip the switched form early.
    await cancelStarryFormClock(playerName, campaignName);
    addExpiration({
        attackerName: playerName,
        targetName: playerName,
        effects: [
            { type: 'remove_active_buff', buffName: 'Starry Form' },
            { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
        ],
        campaignName,
        rounds: 100,
        until: 'combat',
    });

    const optionEffects = [];

    if (optionName === 'Archer') {
        const damageDice = isTwinkled ? '2d8' : '1d8';
        optionEffects.push(`Ranged Spell Attack: ${damageDice} + Wisdom Modifier Radiant damage`);
    } else if (optionName === 'Chalice') {
        const healDice = isTwinkled ? '2d8' : '1d8';
        optionEffects.push(`Healing Spell Ally Buff: ${healDice} + Wisdom Modifier HP to ally within 30 feet`);
    } else if (optionName === 'Dragon') {
        optionEffects.push('Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10');
        if (isTwinkled) {
            optionEffects.push('Fly Speed 20 feet (hover)');
        }
    }

    const description = `${optionName} constellation chosen (Twinkling Constellations). ${optionEffects.join('. ')}.`;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} changed Starry Form constellation to ${optionName} with Twinkling Constellations. ${optionEffects.join('. ')}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[twinklingConstellationHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}
