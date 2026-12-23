import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { handle as handleDestructiveStride } from './destructiveStrideHandler.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';

function resolveMaxFocus(playerStats) {
    return playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points || 0;
}

function buildStepOfWindTexts(playerName, actionName, expend, isHeightened, focusRemaining) {
    if (expend) {
        let description = `${playerName} expended 1 Focus Point on ${actionName}: Disengage + Dash as a bonus action, doubled jump distance.`;
        let logDesc = `${playerName} spent 1 Focus Point on ${actionName}: Disengage + Dash as a bonus action (no Opportunity Attacks against you until the start of your next turn); jump distance doubled`;
        if (isHeightened) {
            description += ' Moving a willing creature within 5 feet (Large or smaller) with you.';
            logDesc += ', moving a willing creature within 5 feet (Large or smaller) with you';
        }
        description += ` (${focusRemaining} Focus Points remaining).`;
        return { description, logDesc };
    }
    // Free base Dash — no Focus Point available, so no Disengage and no doubled jump.
    return {
        description: `${playerName} used ${actionName}: Dash as a Bonus Action (free — no Focus Point available to expend for Disengage + doubled jump).`,
        logDesc: `${playerName} used ${actionName} to Dash as a bonus action (free; no Focus Point available, so no Disengage or doubled jump)`,
    };
}

// CLA-113 advisory: the CLA-333 Option A FP spend above happens BEFORE this
// chooser opens — abandoning the Destructive Stride chain does not refund it
// (CLA-112 pre-modal-spend family; no FP-refund seam exists app-wide). The
// spend already paid out the granted Disengage + Dash, so no value is lost —
// only the optional rider. Target-confirmed chains resolve damage (see
// destructiveStrideHandler.applyTargetChoice) and never leak.
// S77 (fixpass#1144 — WOtE lineage book-honest pass): the carrier feature is
// 'Elemental Epitome' — the book (2024 PHB lv17) grants Destructive Stride as
// a bullet INSIDE Elemental Epitome; the standalone 'Destructive Stride' row
// that carried the lookup before was a non-book duplicate (deleted, with the
// mechanic re-homed here). The mechanic itself (gate, speed buff, 1d[MA die]
// once-per-turn-per-creature damage) lives in destructiveStrideHandler and is
// already book-true.
async function maybeDestructiveStride(playerStats, campaignName) {
    const epitomeActive = getRuntimeValue(playerStats.name, 'elementalEpitomeActive', campaignName);
    if (!epitomeActive) return null;
    const epitomeFeature = playerStats.specialActions?.find(f => f.name === 'Elemental Epitome');
    if (!epitomeFeature) return null;
    return await handleDestructiveStride(epitomeFeature, playerStats, campaignName);
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const isHeightened = action.name === 'Heightened Step of the Wind';

    const cost = auto.cost?.amount || 1;
    const maxFocus = resolveMaxFocus(playerStats);
    const currentFocus = Number(getRuntimeValue(playerName, 'focusPoints', campaignName) ?? maxFocus);

    // CLA-333 Option A: RAW is "Take Dash as Bonus Action, OR expend 1 Focus Point for
    // Disengage + Dash with doubled jump distance". The base Dash is a free Bonus Action
    // and is ALWAYS available; the Focus Point spend is the opt-in upgrade to Disengage.
    // We auto-upgrade when Focus Points are available (patient_defense auto-upgrade
    // pattern) and fall back to the free Dash at 0 — a Monk is never refused, since the
    // base Dash costs nothing. (Limitation: a Monk cannot opt to keep FP at FP>=1; the
    // app auto-spends — accepted for Option A.)
    const expend = currentFocus >= cost;
    const focusRemaining = currentFocus - (expend ? cost : 0);

    if (expend) {
        await setRuntimeValue(playerName, 'focusPoints', focusRemaining, campaignName);
        window.dispatchEvent(new CustomEvent('focus-points-updated'));

        // Disengage mechanical output (FP upgrade only): self-target no_opportunity_attacks
        // te until the start of your next turn (registry entry exists; consumed by
        // computeConditionEffects via riderCannotOpportunityAttack badges). CLA-333 —
        // mirrors the patientDefense Dodge expiration and executeManeuver self-te patterns.
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        await writeTargetEffectsBucket([
            ...storedEffects,
            { target: playerName, source: action.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: action.name, target: playerName },
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });
        // PP173/#402 Wave 19: the Disengage-action EVENT stamps ALONGSIDE the
        // state write (the te STAYS — OA enforcement consumes it; the event is
        // the 2024 Sentinel Guardian disjunct's own read path,
        // common/disengageEvent.js). The free-Dash face above grants NO
        // Disengage, so it stamps nothing.
        stampDisengageActionEvent({ creatureName: playerName, sourceName: action.name, campaignName });
    }

    const { description, logDesc } = buildStepOfWindTexts(playerName, action.name, expend, isHeightened, focusRemaining);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDesc,
    }).catch((e) => { console.error("[stepOfTheWindHandler:log-error]", e); });

    const epitomeResult = await maybeDestructiveStride(playerStats, campaignName);
    if (epitomeResult) {
        return epitomeResult;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: description,
            automation: auto,
        },
    };
}
