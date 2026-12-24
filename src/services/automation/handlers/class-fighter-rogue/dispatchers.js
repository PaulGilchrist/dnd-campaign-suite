import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { loadManeuvers } from '../../../ui/dataLoader.js';
import { getAvailableAttackRiderManeuvers, getAvailableAttackRiderManeuversByTrigger } from './combatSuperiorityQueries.js';
import * as combatSuperiorityQueries from './combatSuperiorityQueries.js';
import {
    checkSuperiorityDice,
    getKnownManeuvers,
    computeMaxOptions,
    executeSweepingAttack,
} from './combatSuperiorityUtils.js';
import { executeAttackRiderManeuver } from './executeAttackRider.js';
import { executeBonusActionManeuver, executeGrantAttackManeuver, executeMovementManeuver, executeSkillCheckManeuver, executeReactionManeuver, executeCommandingPresenceReaction } from './executeActionManeuvers.js';
import { executeManeuver } from './executeManeuver.js';
import { declareManeuverForAttack } from './maneuverDeclaration.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// ── Main Handler (route to specific dispatchers) ────────────────────────

const REACTION_TYPE_DISPATCH = {
    grant_attack: handleCombatSuperiorityGrantAttack,
    commanding_presence: handleCombatSuperiorityCommandingPresenceReaction,
};

const ACTION_TYPE_DISPATCH = {
    bonus_action: handleCombatSuperiorityBonusAction,
    sweeping_attack: handleCombatSuperioritySweepingAttack,
    movement: handleCombatSuperiorityMovement,
    skill_check: handleCombatSuperioritySkillCheck,
};

const TRIGGER_DISPATCH = {
    attack_rider: 'handleAttackRiderPrompt',
    skill_check: 'handleSkillCheckPrompt',
};

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    if (auto?.maneuverName) {
        return executeManeuver(action, playerStats, campaignName, auto.maneuverName);
    }

    if (auto?.actionType === 'reaction') {
        const reactionHandler = REACTION_TYPE_DISPATCH[auto?.reactionType] || handleCombatSuperiorityReaction;
        return reactionHandler(action, playerStats, campaignName, _mapName);
    }

    const actionHandler = ACTION_TYPE_DISPATCH[auto?.actionType];
    if (actionHandler) {
        return actionHandler(action, playerStats, campaignName, _mapName);
    }

    const triggerHandlerName = auto?.trigger ? TRIGGER_DISPATCH[auto.trigger] : null;
    if (triggerHandlerName) {
        return combatSuperiorityQueries[triggerHandlerName](action, playerStats, campaignName, _mapName);
    }

    return showCombatSuperioritySelection(action, auto, playerStats, campaignName);
}

async function showCombatSuperioritySelection(action, auto, playerStats, campaignName) {
    const allManeuvers = await loadManeuvers(playerStats.rules || '2024');

    if (allManeuvers.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver data available.',
            },
        };
    }

    // fixpass#338: mirror the executors' checkSuperiorityDice (PP104/PP105 idiom) —
    // the gate previously hand-rolled the Relentless latch (storedRound ===
    // currentRound, no Number casts, getCurrentCombatRound() WITHOUT campaign →
    // constant 1), diverging from the canonical CLA-286 latch the executors gate
    // on: a same-round stamp at round ≥ 2 opened the modal for the executor to
    // refuse, and a stale stamp never re-armed. One predicate, one decision.
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S266 (refusal-row family closure — Class C family extension, the LAST
        // face): the container press-time exhaustion gate is a genuine Face-D
        // denial — economy exhausted AT PRESS, BEFORE the modal opens (nothing
        // spent, no roll; the modal path sits below the gate). Current-bytes
        // home of #1301's cited "combatSuperiorityHandler.js inline copy"
        // (that file is a pure re-export barrel). Token 'no_dice_remaining'
        // REUSED — the fleet dice-exhaustion canon (the maneuver lane's landed
        // confirm-spend twin executeActionManeuvers.js:80 + the S262 press-time
        // gate rows); why rides the popup copy first-letter-lowercased. Row
        // before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No Superiority Dice remaining. Recharges on a Short or Long Rest.',
            },
        };
    }

    const knownManeuvers = getKnownManeuvers(playerStats, campaignName);
    const availableForAction = allManeuvers.filter(m => knownManeuvers.includes(m.name));
    // MN-003: known < all no longer pins the modal to Select-View forever
    // (known(9) !== all(20) meant array-confirm never executed and the Use
    // flow was unreachable). Selection is only required when NOTHING is known
    // yet; with known maneuvers the modal opens the Use flow (RadioItem list
    // incl. grant_attack), and "Manage Maneuvers" re-arms selection explicitly
    // via forceSelectionMode.
    const forceSelectionMode = auto?.forceSelectionMode === true;
    const selectionMode = forceSelectionMode || knownManeuvers.length === 0;

    return {
        type: 'modal',
        modalName: 'combatSuperiority',
        payload: {
            action,
            playerStats,
            campaignName,
            allManeuvers,
            knownManeuvers: availableForAction.map(m => m.name),
            maxOptions: computeMaxOptions(playerStats, auto),
            selectionMode,
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // payload to the save-DC lane as 0 (savePrompt.js contract — #495 idiom).
            saveDc: auto?.saveDc ?? 'ability',
            saveType: auto?.saveType || 'WIS',
            dieExpression: auto?.dieExpression || 'superiority_die',
        },
    };
}

// ── Modal Selection Handler ─────────────────────────────────────────────

const SELECTION_ACTION_DISPATCH = {
    skill_check: executeSkillCheckManeuver,
    grant_attack: executeGrantAttackManeuver,
    movement: executeMovementManeuver,
    reaction: executeReactionManeuver,
    bonus_action: executeBonusActionManeuver,
};

function selectionPopup(action, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

async function handleMultiManeuverSelection(action, playerStats, campaignName, selectedManeuverNames) {
    if (selectedManeuverNames.length === 0) {
        await setRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', [], campaignName);
        return selectionPopup(action, 'Battle Master selection cleared.');
    }

    const allManeuvers = await loadManeuvers(playerStats.rules || '2024');
    const allNames = allManeuvers.map(m => m.name);
    const validManeuvers = selectedManeuverNames.filter(name => allNames.includes(name));

    await setRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', validManeuvers, campaignName);

    if (validManeuvers.length === 0) {
        return selectionPopup(action, 'No valid maneuvers selected.');
    }
    return selectionPopup(action, `Maneuvers selected: ${validManeuvers.join(', ')}.`);
}

export async function onCombatSuperioritySelected(action, playerStats, campaignName, selectedManeuverNames, singleUseManeuverName) {
    const auto = action.automation || {};

    if (Array.isArray(selectedManeuverNames) && !singleUseManeuverName) {
        return handleMultiManeuverSelection(action, playerStats, campaignName, selectedManeuverNames);
    }

    const selectedName = singleUseManeuverName || (selectedManeuverNames && selectedManeuverNames[0]);

    if (!selectedName) {
        return selectionPopup(action, 'No maneuver selected.');
    }

    const stored = getRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', campaignName);
    const knownManeuvers = Array.isArray(stored) ? stored : [];

    if (auto.singleUseManeuver === selectedName && !auto.isReload) {
        const newKnown = knownManeuvers.filter(n => n !== selectedName);
        await setRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', newKnown, campaignName);
    }

    if (auto.actionType === 'attack_rider') {
        return executeAttackRiderManeuver(action, playerStats, campaignName, selectedName, auto.attackContext || null);
    }

    const executor = SELECTION_ACTION_DISPATCH[auto.actionType] || executeManeuver;
    return executor(action, playerStats, campaignName, selectedName);
}

// ── Attack Rider Options ────────────────────────────────────────────────

export async function getAttackRiderOptions(playerStats, campaignName, attackInfo) {
    const maneuvers = getAvailableAttackRiderManeuvers(playerStats, campaignName, attackInfo);
    return maneuvers.map(m => ({
        name: m.name,
        effect: m.effect || null,
        damageBonus: m.damageBonus || false,
        saveType: m.saveType || null,
        saveAbility: m.saveAbility || null,
        conditionInflicted: m.conditionInflicted || null,
        value: m.value || null,
        range: m.range || null,
        dieExpression: m.dieExpression || 'superiority_die',
    }));
}

export async function getAttackRiderOptionsByContext(playerStats, campaignName, attackInfo, context) {
    const maneuvers = getAvailableAttackRiderManeuversByTrigger(playerStats, campaignName, attackInfo);
    return maneuvers.map(m => ({
        name: m.name,
        // MN-014: consumers of miss-context options key off these fields
        // (handleAttackRiderManeuverUse routes effect==='attack_roll_bonus'
        // into handlePrecisionAttackMiss; applyRiderDieBonusToFormula reads
        // damageBonus) — they were stripped here, stranding the miss lane.
        effect: m.effect || null,
        damageBonus: !!m.damageBonus,
        dieExpression: m.dieExpression || 'superiority_die',
        trigger: m.trigger || 'any',
        actionType: m.actionType,
        context,
        saveType: m.saveType || null,
        saveDc: m.saveDc || null,
        saveAbility: m.saveAbility || null,
        conditionInflicted: m.conditionInflicted || null,
        value: m.value || null,
        range: m.range || null,
    }));
}

// ── Specific Action Dispatchers ─────────────────────────────────────────

export async function handleCombatSuperiorityBonusAction(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeBonusActionManeuver(action, playerStats, campaignName, maneuverName);
}

export async function handleCombatSuperiorityReaction(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeReactionManeuver(action, playerStats, campaignName, maneuverName);
}

export async function handleCombatSuperiorityGrantAttack(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeGrantAttackManeuver(action, playerStats, campaignName, maneuverName);
}

export async function handleCombatSuperioritySweepingAttack(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    const secondaryTargetName = action.automation?.secondaryTargetName;
    if (!secondaryTargetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'Sweeping Attack: No secondary target selected.',
            },
        };
    }
    // W19(a) unify (fixpass#699): the maneuver name is read with the sibling
    // dispatcher idiom — action.automation?.maneuverName, the canonical shape
    // for an automation row — and stamped onto the action handed to the
    // executor, whose own contract is the top-level action.maneuverName (the
    // shape the modal-confirm payload leg passes). A row that carries the name
    // under `automation` now reaches the log lanes instead of falling to the
    // stock 'Sweeping Attack' default; a nameless row stamps undefined and the
    // default keeps the stock bytes. ONE canonical read — no top-level
    // dual-read tolerance.
    return executeSweepingAttack({ ...action, maneuverName }, playerStats, campaignName, secondaryTargetName);
}

export async function handleCombatSuperiorityMovement(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeMovementManeuver(action, playerStats, campaignName, maneuverName);
}

export async function handleCombatSuperioritySkillCheck(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeSkillCheckManeuver(action, playerStats, campaignName, maneuverName);
}

// S252 F1 — the declaration row press (2014 Lunging Attack). The declaration
// act runs here (validate-first gates + die roll/spend + declaredManeuver
// stamp + log — maneuverDeclaration.js declareManeuverForAttack); the reach
// extension is consumed by the next melee weapon attack's context build
// (contextBuilder-map applyDeclaredManeuverReach). The dispatcher shape
// mirrors the sibling handlers (action.automation?.maneuverName, nameless
// row refused before any pay).
export async function handleCombatSuperiorityDeclaration(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return declareManeuverForAttack(maneuverName, playerStats, campaignName);
}

export async function handleCombatSuperiorityCommandingPresenceReaction(action, playerStats, campaignName, _mapName) {
    const maneuverName = action.automation?.maneuverName;
    if (!maneuverName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No maneuver specified.',
            },
        };
    }
    return executeCommandingPresenceReaction(action, playerStats, campaignName, maneuverName);
}
