import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';

function resolveOmenUsesMax(auto, playerStats) {
    const usesMax = auto.usesMax ?? 0;
    if (usesMax || !auto.uses_expression) return usesMax;
    return evaluateAutoExpression(auto.uses_expression, playerStats) || 0;
}

function checkOmenUses(usesMax, playerName, featureName, campaignName, auto) {
    if (!(usesMax > 0)) return null;
    const usesKey = getRuntimeUsesKey(featureName);
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? usesMax);
    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 10 — the
    // reactionDamageHandler:682-703 evaluator-default precedent): a corrupt
    // stored bucket coerces to NaN, and `NaN <= 0` is FALSE — the zero gate
    // below would PASS and consumeOmenUses would write NaN−1 (counter back to
    // "full" = infinite uses). TWO-operand presence form: the usesMax leg can
    // be the automation EXPRESSION evaluator (resolveOmenUsesMax — can return
    // ±Infinity), so only a PRESENT non-finite stored bucket is refused; an
    // absent key keeps the rules-true usesMax baseline. Refuse loudly naming
    // the defect, ZERO writes, NO no_uses_remaining refusal row (developer
    // guard — a corrupt store is NOT an exhaustion face). Finiteness, not
    // typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error(`[cosmicOmenHandler] Refusing Cosmic Omen uses gate — stored ${usesKey} is not a finite number:`, playerName, storedUses);
        return infoPopup(featureName, `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`, auto);
    }
    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest.`, auto);
    }
    return null;
}

async function consumeOmenUses(usesMax, playerName, featureName, campaignName, auto) {
    if (!(usesMax > 0)) return;
    const usesKey = getRuntimeUsesKey(featureName);
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? usesMax);
    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 11 —
    // UNGATED SPEND: this lane wrote IMMEDIATELY after the read with NO zero
    // gate at all, so a corrupt stored bucket wrote NaN−1 straight through).
    // Same TWO-operand presence form as checkOmenUses (the usesMax leg can be
    // the expression evaluator — not provably finite); an absent key keeps the
    // rules-true usesMax baseline. Refuse loudly naming the defect, ZERO
    // writes; handle() propagates the popup so the pending bonus and the
    // ability_use row are never fabricated for a refused press. Finiteness,
    // not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error(`[cosmicOmenHandler] Refusing Cosmic Omen uses spend — stored ${usesKey} is not a finite number:`, playerName, storedUses);
        return infoPopup(featureName, `${featureName} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`, auto);
    }
    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);
}

function parseOmenEffect(omenEffectRaw, featureName, auto) {
    try {
        return { omenEffect: JSON.parse(omenEffectRaw) };
    } catch (_e) {
        return { popup: infoPopup(featureName, `${featureName} has corrupted omen data.`, auto) };
    }
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Cosmic Omen';

    const usesMax = resolveOmenUsesMax(auto, playerStats);

    const usesRefusal = checkOmenUses(usesMax, playerName, featureName, campaignName, auto);
    if (usesRefusal) return usesRefusal;

    const omenEffectRaw = getRuntimeValue(playerName, 'cosmicOmenEffect', campaignName);
    if (!omenEffectRaw) {
        return infoPopup(featureName, `${featureName} has no omen active. Consult your Star Map on Long Rest.`, auto);
    }

    const parsed = parseOmenEffect(omenEffectRaw, featureName, auto);
    if (parsed.popup) return parsed.popup;
    const omenEffect = parsed.omenEffect;

    const d6Roll = rollExpression('1d6');
    if (!d6Roll) {
        return infoPopup(featureName, `${featureName} roll failed.`, auto);
    }

    const d6Value = d6Roll.total;
    const isWeal = omenEffect.type === 'Weal';
    const modifierLabel = isWeal ? `+${d6Value}` : `-${d6Value}`;

    const description = `<b>${featureName}</b><br/>Star Map result: <b>${omenEffect.type} (${omenEffect.isEven ? 'Even' : 'Odd'})</b>, Star Map roll: <b>${omenEffect.starMapRoll}</b><br/>1d6: <b>${d6Value}</b><br/>Next d20 test: <b>${modifierLabel}</b>`;

    // Lane 11 (fixpass#842 FENCE S): the spend lane guards its own read —
    // propagate its refusal so a corrupt counter at spend time denies the
    // whole press (no pending-bonus write, no ability_use row) instead of
    // fabricating a free omen effect.
    const spendRefusal = await consumeOmenUses(usesMax, playerName, featureName, campaignName, auto);
    if (spendRefusal) return spendRefusal;

    // CLA-065: pending bonus lives under the canonical global 'cosmicOmen'
    // store — ALL consumer lanes (d20RollComputation attack/check/initiative,
    // saveProcessing NPC save, SavePromptModal PC save) read
    // getRuntimeValue('cosmicOmen','cosmicOmenPendingBonus'). Writing it under
    // the druid's own name key left every consumer reading an empty store, so
    // the ±1d6 never folded and the pending leaked through the Long Rest.
    await setRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', JSON.stringify({
        value: d6Value,
        type: omenEffect.type,
    }), campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (${omenEffect.type}). Rolled 1d6: ${d6Value}. Next d20 test modified ${modifierLabel}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
        },
    };
}
