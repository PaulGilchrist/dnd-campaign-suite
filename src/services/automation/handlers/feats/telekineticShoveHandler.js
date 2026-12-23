import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getEffectDefinition, registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { resolveFeatChosenAbility } from '../../../shared/abilityLookup.js';

const LATCH_KEY = '_Telekinetic_Shove_usedRound';
const FEAT_NAME = 'Telekinesis';

// FT-094: Telekinetic Shove (2024 Telekinesis feat) — "As a Bonus Action" once per
// turn. Latch `_Telekinetic_Shove_usedRound` on playerStats.name (round from fresh
// getCombatContext, cleared at round-wrap in initiative.jsx + navigationHandlers.js).
// DC ability derives from the ASI actually chosen (featAbilityChoices "Telekinesis-<idx>"),
// falling back to the feats.json saveAbility when no ASI choice exists. Failed save
// writes the verified CLA-357 `telekinetic_movement` te mirror (value+movedDistanceFt).
function isShoveLatchedThisTurn(latch, round) {
    return !!latch && (latch.round ?? 0) >= round;
}

async function refuseShoveAlreadyUsed(action, playerName, campaignName) {
    const reason = 'You have already used your telekinetic shove this turn.';
    await addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'telekinetic_shove_refused',
        name: action.name,
        description: `${action.name} refused — ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[telekineticShove:log-error]", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation.type,
            description: `${action.name}: ${reason}`,
            automation: action.automation,
        },
    };
}

function logShoveSaveOutcome({ campaignName, playerName, targetName, saveType, saveDc, pushDistance, auto, success }) {
    const description = success
        ? `${targetName} succeeded on ${saveType} save. No effect.`
        : `${targetName} failed ${saveType} save. Pushed ${pushDistance} feet.`;
    addEntry(campaignName, {
        type: 'save_result',
        characterName: playerName,
        rollType: `save-${auto.type}`,
        targetName,
        saveDc,
        saveType,
        success,
        description,
    }).catch((e) => { console.error("[telekineticShove] Error:", e); });
}

// No-fallback law (B5-13 / charter Class A — fixpass#1229 face (f1)): the
// `saveType || 'STR'` tail FABRICATED a STR save type for a row that authored
// none, laundering it into the SAVE PROMPT ITSELF (the roll's ability), the
// ability_use + save_result log rows and the popup. Producer census (current
// bytes): the runtime lane reads the RAW disk automation and the sole producer
// — 2024/feats.json Telekinesis benefits[2].automation (:3154) — authors
// saveType: "STR", the feat's book save ("the target must succeed on a Strength
// saving throw"); zero other telekinetic_shove rows in public/data/** or
// public/campaigns/**. The rules fact lives in the DATA row, never in a code
// fallback (#1224 face (b2) precedent); absence is reachable only by a corrupt
// row → corrupt-only. The save prompt cannot honestly exist without a save type
// ("must make a ? save"), so — same as handle's push-distance guard — refusal =
// ZERO writes: no latch stamp, no save prompt, no log rows, no
// telekinetic_movement te mirror. Returns the refusal popup, or null when the
// row authors a valid save type (declared non-empty strings ride verbatim — the
// producer's declaration is authoritative, the string-face idiom,
// reaction.js:55). Out-of-line for the eslint complexity budget: the inline
// guard pushed handle to 16 > 15 and the baseline is never raised (the #1226
// face (b2) resolveValidatedShovePushDistance extraction precedent).
function refuseInvalidShoveSaveType(action, auto) {
    const hasSaveType = typeof auto.saveType === 'string' && auto.saveType.trim() !== '';
    if (hasSaveType) {
        return null;
    }
    console.error(`[telekineticShove] "${action.name}" automation row authors no valid save type — refusing to fabricate one:`, auto.saveType);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} could not be used — its save type is missing or invalid. Nothing was spent.`,
            automation: auto,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    // No-fallback law (B5-13 / charter Class A — fixpass#1226 face (b1)): the
    // `|| 5` tail FABRICATED a 5 ft push distance for a row that authored no
    // valid pushDistance. Producer census (current bytes): the runtime lane
    // reads the RAW disk automation (the featBuffService benefits-flattening
    // carries benefits[2].automation by identity into the bonusActions click
    // row — featBuffService.ritualMaster.test.js:126 pins the identity), and
    // the sole producer — 2024/feats.json Telekinesis benefits[2].automation
    // (:3158) — authors pushDistance: 5, the feat's book distance ("or be
    // moved 5 feet toward or away from you"). The rules fact lives in the DATA
    // row, never in a code fallback (#1224 face (b2) precedent); absence is
    // reachable only by a corrupt row → validate-first, refuse LOUDLY. The
    // shove's ENTIRE effect is the movement (no independent condition effect),
    // so refusal = ZERO writes: no latch stamp, no save prompt, no log rows,
    // no telekinetic_movement te mirror — the #1222 face (c) "push WAS the
    // effect" case, NOT #1224 face (b2)'s rider-drop (there the Prone
    // condition was distance-independent).
    const hasPushDistance = Number.isFinite(auto.pushDistance) && auto.pushDistance > 0;
    if (!hasPushDistance) {
        console.error(`[telekineticShove] "${action.name}" automation row authors no valid push distance — refusing to fabricate one:`, auto.pushDistance);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} could not be used — its push distance is missing or invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    // fixpass#1229 face (f1): the save-type validate-first guard (census +
    // rationale at refuseInvalidShoveSaveType — complexity-ratchet extraction,
    // the #1226 face (b2) precedent). Sits ABOVE the latch (corrupt data
    // refuses unconditionally — the #1226 face (b1) placement), so a corrupt
    // save type refuses with ZERO writes.
    const saveTypeRefusal = refuseInvalidShoveSaveType(action, auto);
    if (saveTypeRefusal) {
        return saveTypeRefusal;
    }
    const pushDistance = auto.pushDistance;
    const playerName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    const round = cs?.round ?? 1;

    const latch = getRuntimeValue(playerName, LATCH_KEY, campaignName);
    if (isShoveLatchedThisTurn(latch, round)) {
        return refuseShoveAlreadyUsed(action, playerName, campaignName);
    }

    // Derive DC ability from the ASI chosen for this feat, not the hardcoded data value.
    const saveAbility = resolveFeatChosenAbility(FEAT_NAME, playerStats.featAbilityChoices)
        || auto.saveAbility
        || 'INT';
    const saveDc = buildSaveDc({ ...auto, saveAbility }, playerStats);

    // Stamp the latch at trigger — the bonus action is spent even if the target saves.
    await setRuntimeValue(playerName, LATCH_KEY, { round, activeCreature: playerName }, campaignName);

    const targetInfo = await resolveTarget(campaignName, playerName);
    const targetName = targetInfo?.target?.name || playerName;

    // fixpass#1229 face (f1): the validate-first guard above refuses a row that
    // authors no valid save type, so this read is the authored value verbatim —
    // no `|| 'STR'` fabrication tail.
    const saveType = auto.saveType;

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerName,
        saveType,
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name} triggered — target ${targetName} must make ${saveType} save (DC ${saveDc}) or be pushed ${pushDistance} feet`,
        promptId,
    }).catch((e) => { console.error("[telekineticShove] Error:", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    if (!success) {
        if (!getEffectDefinition('telekinetic_movement')) {
            console.error('[telekineticShove] Missing telekinetic_movement entry in targetEffectDefinitions registry');
        }
        registerTargetEffect(campaignName, targetName, 'telekinetic_movement', action.name, {
            value: pushDistance,
            movedDistanceFt: pushDistance,
            duration: 'instant',
        });
    }
    logShoveSaveOutcome({ campaignName, playerName, targetName, saveType, saveDc, pushDistance, auto, success });

    const popupDescription = success
        ? `${targetName} succeeded on the ${saveType} saving throw (DC ${saveDc}). No effect.`
        : `${targetName} failed the ${saveType} saving throw (DC ${saveDc}). Pushed ${pushDistance} feet toward or away from you.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            targetName,
            description: popupDescription,
            automation: auto,
        },
    };
}
