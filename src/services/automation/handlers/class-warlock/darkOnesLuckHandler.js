import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

function buildDescription(action, d20, bonus, label, dieRoll) {
    const originalTotal = d20 + bonus;
    const modifiedTotal = d20 + bonus + dieRoll;

    return `<b>${action.name}</b><br/>` +
        `${label}: d20(${d20}) + ${bonus} = ${originalTotal}` +
        ` → Modified: d20(${d20}) + ${bonus} + 1d10(${dieRoll}) = <b>${modifiedTotal}</b>`;
}

// Max uses — ruleset-split per the disk BY-name rows (fix#346; the
// trackedResources.js addFiendBlessing seed is the canonical source):
// the 5e row ("...until you finish a short or long rest") seeds EXACTLY
// ONE use — NO CHA pool; the 2024 row ("Uses = Charisma modifier
// (minimum once)") is the ONLY ruleset that scales by CHA.
function resolveMaxUses(playerStats) {
    return playerStats.rules === '2024'
        ? Math.max(1, evaluateAutoExpression('CHA modifier', playerStats))
        : 1;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const maxUses = resolveMaxUses(playerStats);

    // Check remaining uses
    const currentUses = Number(getRuntimeValue(playerName, 'darkOnesLuckUses', campaignName) ?? maxUses);

    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only — sibling arms in this fleet log '<feature>_refused'.
        // Per-ruleset rest-name copy (the #586 conditional idiom — the DOOL
        // rows carry NO `recharge` metadata, so the branch keys on the
        // ruleset): the 5e row text says "short or long rest" and the 5e
        // runtime now re-arms on both seams (the SR leg lives in
        // restRules-shortRest.js addDarkOnesLuckShortRestReArm — owner
        // ruling gated addendum 6); the 2024 row says "Regain on Long Rest"
        // and stays LR-only.
        const restName = playerStats.rules === '2024' ? 'a Long Rest' : 'a Short or Long Rest';
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: `no uses remaining (recharges on ${restName}).` });
        return infoPopup(action.name, `${action.name} has no uses remaining. Recharges on ${restName}.`, auto);
    }

    // Find the most recent ability check or saving throw by this player
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const isPlayerRoll = lastAttack?.attackerName === playerName;
    const abilityFresh = isPlayerRoll && (lastAttack?.rollType === 'check' || lastAttack?.rollType === 'skill');
    const saveFresh = isPlayerRoll && lastAttack?.rollType === 'save';

    if (!abilityFresh && !saveFresh) {
        // W13=A refusal row (fixpass#501): the recency guard is a player-facing
        // refusal (prerequisite missing) — it logs alongside its popup with the
        // same row shape as the uses-zero arm above. Nothing spent: the spend
        // below never runs.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_check_or_save', why: 'no recent ability check or saving throw found. This feature can only be used shortly after an ability check or saving throw.' });
        return infoPopup(action.name, `No recent ability check or saving throw found for ${playerName}. This feature can only be used shortly after an ability check or saving throw.`, auto);
    }

    // Roll 1d10
    const dieRoll = Math.floor(Math.random() * 10) + 1;

    let description;

    if (abilityFresh) {
        const { d20, bonus, checkName } = lastAttack;
        description = buildDescription(action, d20, bonus, checkName, dieRoll);
    } else {
        const { d20, bonus, saveType } = lastAttack;
        const saveLabel = saveType ? saveType.toUpperCase() : 'Save';
        description = buildDescription(action, d20, bonus, saveLabel, dieRoll);
    }

    // Consume one use
    await setRuntimeValue(playerName, 'darkOnesLuckUses', currentUses - 1, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name}: +1d10(${dieRoll}) to ability check/saving throw. Uses remaining: ${currentUses - 1}/${maxUses}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[darkOnesLuck] Error:", e); });

    return infoPopup(action.name, description, auto);
}
