import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { computeSecondWindMax } from '../../../rules/trackedResources.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const isAbilityCheck = lastAttack?.rollType === 'check' || lastAttack?.rollType === 'skill';
    const isPlayerRoll = lastAttack?.attackerName === playerName;

    if (!isAbilityCheck || !isPlayerRoll) {
        // W13=A refusal row (Q14 2026-12-19 reclassification, fixpass#684 fleet
        // idiom): the recency guard is a player-facing refusal (prerequisite
        // missing) — it logs alongside its popup in the <feature-slug>_refused
        // class via logFeatureRefusal (twin: darkOnesLuckHandler's
        // no_recent_check_or_save; Tactical Mind accepts checks only, hence the
        // check-only token). Nothing spent — all three refusal paths sit before
        // the Second Wind spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_check', why: 'no recent ability check found. This feature can only be used shortly after an ability check.' });
        return infoPopup(action.name, `No recent ability check found for ${playerName}. This feature can only be used shortly after an ability check.`, auto);
    }

    const { d20, bonus: checkBonus, checkName } = lastAttack;
    const originalTotal = d20 + checkBonus;
    const d10Roll = Math.floor(Math.random() * 10) + 1;
    const modifiedTotal = originalTotal + d10Roll;

    if (d20 === 20) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'natural_20_no_bonus', why: 'natural 20 — no bonus needed.' });
        return infoPopup(action.name, `${action.name}: Natural 20 — no bonus needed.`, auto);
    }

    const description = `<b>${action.name}</b><br/>` +
        `${checkName}: d20(${d20}) + ${checkBonus} = ${originalTotal}` +
        ` → +1d10(${d10Roll}) = <b>${modifiedTotal}</b>`;

    // CLA-352: never auto-refill a zeroed pool — spend only real remaining uses.
    // S285 convergence (darkOnesLuck twin + the CharSheet.handlers.handleTacticalMind
    // twin): an UNSEEDED bucket is a legitimate mid-session-add state (#1317) and
    // absorbs the BOOK-GRANTED pool (computeSecondWindMax) — both engine faces read
    // the same truth.
    const currentUses = Number(getRuntimeValue(playerName, 'secondWindUses', campaignName) ?? computeSecondWindMax(playerStats));

    if (!(currentUses > 0)) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no Second Wind uses remaining (recharges on a Short or Long Rest).' });
        return infoPopup(action.name, `${action.name}: No Second Wind uses remaining.`, auto);
    }

    await setRuntimeValue(playerName, 'secondWindUses', currentUses - 1, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name}: +${d10Roll} to ${checkName} (d20 ${d20} + ${checkBonus} = ${originalTotal} → ${modifiedTotal}). Second Wind use expended; if the check still fails the GM restores the use.`,
        d10Roll,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[tacticalMind] Error:", e); });

    return infoPopup(action.name, description, auto);
}

export { handle };
