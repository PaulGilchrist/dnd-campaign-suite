import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getClassFeatures } from '../../../character/classFeatures.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

// S314 — the Hide reveal marker's identity, re-stated on the GRANT side (the
// S311 precedent, invisibilityShared.js:18-19): the SAME name+effect pair
// hideCheckService.withHideStealthMarker stamps (hideCheckService.js:80-81,
// :93) and hiddenRevealService's leg-2 gate keys on (hiddenRevealService.js
// :32-33, :42, :66-79). Re-stated rather than imported because the marker's
// source-of-truth modules are hide-lane files outside this fix's fence (the
// S311 restatement idiom — each grant-lane module carries its own copy).
const HIDE_MARKER_NAME = 'Hide';
const HIDE_MARKER_EFFECT = 'advantage_on_stealth';

async function removeInvisibleCondition(playerName, campaignName) {
    const condStored = getRuntimeValue(playerName, 'activeConditions', campaignName) || [];
    const condArray = Array.isArray(condStored) ? condStored : [];
    const filteredConds = condArray.filter(c => String(c).toLowerCase() !== 'invisible');
    if (filteredConds.length !== condArray.length) {
        await setRuntimeValue(playerName, 'activeConditions', filteredConds, campaignName);
    }
}

async function addInvisibleCondition(playerName, campaignName) {
    const storedConditions = getRuntimeValue(playerName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    if (!conditions.some(c => String(c).toLowerCase() === 'invisible')) {
        await setRuntimeValue(playerName, 'activeConditions', [...conditions, 'invisible'], campaignName);
    }
}

async function endCloakOfShadows(action, playerName, campaignName, auto) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const newBuffs = activeBuffs.filter(b => b.name !== action.name);
    setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // Remove invisible condition
    await removeInvisibleCondition(playerName, campaignName);

    // Clear invisibility tracking key
    await setRuntimeValue('campaign', `_activeInvisibility_${playerName}`, null, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} ended ${action.name}.`,
    }).catch((e) => { console.error("[cloakOfShadowsHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} ended`,
            automation: auto,
        },
    };
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const wasActive = activeBuffs.some(b => b.name === action.name);

    if (wasActive) {
        return await endCloakOfShadows(action, playerName, campaignName, auto);
    }

    const maxFocus = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points
        || getClassFeatures(playerStats)?.maxFocusPoints || 0;
    const currentFocus = Number(getRuntimeValue(playerName, 'focusPoints', campaignName) ?? maxFocus);

    // Validate-first guard (fixpass⚠#480 twin-family census — CLASS C extension
    // of the superiorDefenseHandler / reactionDamageHandler consumeResourceCost
    // focus-spend finiteness idiom — same `||`-ladder resolve chain): a corrupt
    // focus face reaches here non-finite — the stored bucket via Number() (NaN)
    // or a corrupt-TRUTHY class face via the `||` ladder ('abc' → NaN) — and
    // `NaN < 3` is FALSE: the insufficient gate FAILS OPEN and the spend below
    // would write NaN−3 into the focusPoints bucket. Refuse loudly naming the
    // defect, ZERO writes, no refusal-log row (a corrupt store is NOT an
    // exhaustion face — family law PP143). Finiteness, not typeof.
    if (!Number.isFinite(currentFocus)) {
        console.error('[cloakOfShadowsHandler] Refusing Focus Point spend — resolved focusPoints is not a finite number:', playerName, currentFocus);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} could not be used — its focus counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    if (currentFocus < 3) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `Not enough Focus Points. Need 3, have ${currentFocus}.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, 'focusPoints', currentFocus - 3, campaignName);

    // Set invisible condition
    await addInvisibleCondition(playerName, campaignName);

    // Set invisibility tracking key (for endInvisibilityOnHostileAction)
    await setRuntimeValue('campaign', `_activeInvisibility_${playerName}`, playerStats.name, campaignName);

    // Register initiative expiration (expires at start of player's next turn)
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'condition', condition: 'invisible' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    // Log to campaign log
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated ${action.name}. You gain Invisibility, can move through occupied spaces, and Flurry of Blows costs no Focus Points.`,
    }).catch((e) => { console.error("[cloakOfShadowsHandler:log-error]", e); });

    const buff = {
        name: action.name,
        effect: 'cloak_of_shadows',
        duration: auto.duration || '1_minute',
        hasAutomation: true,
    };

    // S314 — the Hide reveal marker release (the S311 marker-FIRST ownership
    // transfer, mirrored from invisibilityShared.js resolveGrantBuffs :86-103):
    // while the marker ({name:'Hide', effect:'advantage_on_stealth'}) stands on
    // the target, hiddenRevealService leg 2 (:66-79) removes the bare
    // 'invisible' condition BY NAME on ANY Hide terminator — so a marker left
    // under this grant lets an attack/cast/DAMAGE-taken terminator cut the
    // feature's "1 minute, until Incapacitated or ending your turn in Bright
    // Light" short (the feature's own text carries NO such terminator —
    // BOOK > DATA > CODE). The release rides the grant buff stamp in ONE
    // coherent write: from here the feature's duration governs the condition.
    const releasedHideMarker = activeBuffs.some(b => b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT);
    const baseBuffs = releasedHideMarker
        ? activeBuffs.filter(b => !(b && b.name === HIDE_MARKER_NAME && b.effect === HIDE_MARKER_EFFECT))
        : activeBuffs;
    const newBuffs = [...baseBuffs, buff];
    setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    // S314 — the marker release is its OWN honest row (a distinct state change:
    // the Hide reveal marker left the target's buff list). Emitted ONLY when
    // the marker was actually present and removed — an inert grant (no marker)
    // never fabricates a row (the S311 idiom, invisibilityShared.js:162-169).
    if (releasedHideMarker) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName}'s Hide reveal marker was released — ${action.name}'s invisibility now governs the Invisible condition, so Hide's auto-reveal terminators (attack / cast / damage taken) no longer cut its duration short; the feature's duration is the feature's.`,
        }).catch((e) => { console.error("[cloakOfShadowsHandler:log-error]", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated. You gain Invisibility, can move through occupied spaces, and Flurry of Blows costs no Focus Points.`,
            automation: auto,
        },
    };
}
