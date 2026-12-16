import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { applyD20Modifier } from './reactionBonusHandler.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const RANGE_FT = 60;

function buildEventLabel(lastAttack, attackerName, isAttack, isCheck) {
    if (isAttack) return `Attack by ${attackerName}`;
    if (isCheck) return `${lastAttack.checkName || 'Ability check'} by ${attackerName}`;
    const saveLabel = lastAttack.saveType ? lastAttack.saveType.toUpperCase() : 'Save';
    return `${saveLabel} by ${attackerName}`;
}

// null when no DC/AC applies; otherwise the thresholded outcome label.
function rollStatus(originalTotal, threshold, successLabel, failureLabel) {
    if (threshold == null) return null;
    return originalTotal >= threshold ? successLabel : failureLabel;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const boonKey = 'boonOfFateUsed';

    const boonUsed = getRuntimeValue(playerName, boonKey, campaignName);
    if (boonUsed) {
        // W13=G12c promotion (G11-b list): press-path latch-exhausted refusal
        // was popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on Initiative or a Short or Long Rest).' });
        return infoPopup(action.name, `${action.name} has no uses remaining. Recharges on Initiative or Short or Long Rest.`, auto);
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);

    if (!lastAttack) {
        // W13=A (unlogged-refusal family, tail-B): terminal denial of the
        // reaction-row press (PP32 trace: modify_d20_roll → routeModifyD20Roll
        // ct '1 reaction' → CharReactions.handleReactionClick → executeHandler
        // → setPopupHtml — nothing returned is discarded) = Face-D; row before
        // the unchanged popup via the file's OWN canon (the no-uses +
        // out-of-range legs above). Token 'no_recent_roll' REUSED (PP32 mint —
        // roll-generic d20-test record-missing shape; this gate reads the same
        // campaign lastAttack d20-lane key).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_roll', why: 'no recent D20 test found. This feature can only be used shortly after a creature rolls a d20.' });
        return infoPopup(action.name, `${action.name}: No recent D20 test found. This feature can only be used shortly after a creature rolls a d20.`, auto);
    }

    const attackerName = lastAttack.attackerName;
    if (!attackerName) {
        // W13=A (tail-B): the record-exists gate above already passed, so this
        // gate isolates the missing-field-on-existing-record shape. Token
        // 'no_attacker' REUSED (PP33 mint — giantAncestryUtils
        // stormsThunderTargetGate byte-structural twin: record exists,
        // attackerName missing; distinct from no_recent_roll's missing-record
        // shape, which the gate above owns).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_attacker', why: 'no attacker found in recent D20 test.' });
        return infoPopup(action.name, `${action.name}: No attacker found in recent D20 test.`, auto);
    }

    const inRange = await isWithinRange(playerName, attackerName, RANGE_FT);
    if (!inRange) {
        // W13=A (unlogged-refusal family): terminal denial of the reaction-row
        // press (CharReactions.handleReactionClick → handleAutomationReaction →
        // executeHandler → setPopupHtml — nothing returned is discarded) = Face-D;
        // row before the unchanged popup via the file's OWN canon (the no-uses
        // leg above — in-file divergence fixed). Token 'out_of_range' REUSED
        // (fleet reaction-family range token; reactionDamageHandler :176 /
        // psionicStrikeHandler :82 twins). why mirrors the popup copy minus the
        // feature-name prefix (the helper frames it).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${attackerName} is out of range (must be within ${RANGE_FT} ft).` });
        return infoPopup(action.name, `${action.name}: ${attackerName} is out of range (must be within ${RANGE_FT} ft).`, auto);
    }

    const roll2d4 = rollExpression('2d4');
    if (!roll2d4) {
        return infoPopup(action.name, `${action.name}: Roll failed.`, auto);
    }

    const rollType = lastAttack.rollType || 'attack';
    const isAttack = rollType === 'attack';
    const isSave = rollType === 'save' || (rollType === 'attack' && lastAttack.saveDc != null && lastAttack.saveResult != null);
    const isCheck = rollType === 'check' || rollType === 'skill';

    const eventLabel = buildEventLabel(lastAttack, attackerName, isAttack, isCheck);

    const originalTotal = (lastAttack.d20 || 0) + (lastAttack.bonus || 0);
    const hitStatus = rollStatus(originalTotal, isAttack ? lastAttack.targetAc : null, 'Hit', 'Miss');
    const saveStatus = rollStatus(originalTotal, isSave ? lastAttack.saveDc : null, 'Success', 'Failure');

    return {
        type: 'modal',
        modalName: 'boonFateChoice',
        payload: {
            action,
            playerStats,
            campaignName,
            roll2d4,
            lastAttack,
            attackerName,
            eventLabel,
            hitStatus,
            saveStatus,
            isAttack,
            isSave,
            isCheck,
        },
    };
}

export async function applyBoonFateChoice({ action, playerStats, campaignName, roll2d4, lastAttack, mode }) {
    const playerName = playerStats.name;
    const diceValue = typeof roll2d4 === 'object' ? roll2d4.total : roll2d4;

    return applyD20Modifier({
        action, playerName, campaignName, diceValue, lastAttack, mode,
        options: {
            featureName: action.name || 'Improve Fate',
            // The latch is PAIRED with the commit (fixpass#24 committed
            // contract): onSpent fires ONLY when applyD20Modifier committed an
            // outcome shift. The uncommitted refusal face (null combat context /
            // unrecognized roll type) commits nothing and never calls onSpent,
            // so the boon survives a no-effect refusal — the pre-fix
            // pre-written latch burned the feature there (fixpass⚠#40).
            onSpent: () => setRuntimeValue(playerName, 'boonOfFateUsed', true, campaignName),
        },
    });
}
