// Durable replayed-save consequence lane (bug-replayed-save-prompt-resolves-
// with-zero-consequences): condition-AoE stackers (Blindness/Deafness) arm
// player saves via a DIRECT sendSavePrompt and applied the consequence
// (addCondition + attacker-owned expiry clock + honest save/condition
// chronicle rows) ONLY inside the mounted modal's page-local `save-result`
// listener. A reload mid-stack unmounts that consumer: each replayed prompt
// re-mounts, rolls honestly and drains its arrival key while the outcome
// landed nowhere (slot paid, no condition, no rows, no clock).
//
// The close mirrors the established replay-consumer patterns rather than
// inventing a new event architecture:
//  • the outcome rides the prompt payload as a serialized `consequence`
//    contract — the payload lives under the `savePrompt-<Target>-<promptId>`
//    arrival key, so it survives the reload exactly like the prompt itself
//    (same lane the gateEffect linkage rides, savePrompt.js buildPromptPayload);
//  • the apply side runs from the SavePromptModal resolve seam beside the
//    consumerless-rescue call (resolveConsumerlessSavePrompt) and is gated by
//    the SAME page-local live-listener registry: a mounted stacker registers
//    its pending promptIds (registerLiveSaveListener — the
//    bug-aoe-live-save-stamped-reload-lapse discipline) and resolves through
//    its own listener byte-unchanged; a fresh page holds an empty registry,
//    so the replayed resolve applies for real here — conditions, clocks and
//    the exact rows the mounted consumer would have written (unlike the
//    Shield Bash lane, the store-side rules outcome IS fully appliable
//    without a parked chain, so nothing lapses).
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';
import { addEntry } from '../../ui/logService.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { addExpiration } from '../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../rules/effects/durationLadder.js';
import { hasLiveSaveListener, logSaveDismissed } from './savePrompt.js';

// Honest save lane (bug-setconditionmodal-saves-logged-as-caster-damage-rolls):
// this helper chronicles the SAVING THROW itself — the total/rolls/bonus it
// receives are the TARGET's save numbers, never a damage roll. Actor is the
// creature making the save and rollType is 'save', so the row renders through
// the describeSaveRoll / LogRollEntry save lane (mirrors the fixed
// SaveAttackAoeModal.applyPlayerSaveDamage shape). Damage lanes keep their own
// dedicated save-damage rows carrying the real damage formula/total (e.g.
// SaveAttackHealModal applyAndLogHealNpcDamage / applyAndLogSaveDamage).
// (Home of the implementation the component-side utils re-export unchanged.)
export function logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total, rolls, bonus }) {
    addEntry(campaignName, {
        type: 'roll',
        name: featureName,
        characterName: targetName,
        rollType: 'save',
        attackerName,
        targetName,
        saveDc,
        saveType,
        saveResult: success ? 'success' : 'failure',
        total,
        rolls,
        bonus,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[AreaEffectModal] Error:', e); });
}

// Serialize a stacker's outcome contract onto the savePrompt payload. Plain
// data only (stored under the arrival key); `kind` gates the applier —
// 'condition' is the condition-AoE shape (Blindness/Deafness), and the
// effect-def fields (condition key + label) are exactly what the shared
// apply below needs to reproduce the mounted consumer's commit.
export function buildConditionConsequence({ featureName, effect, dc, ability, attackerName, expiryRounds }) {
    return {
        kind: 'condition',
        featureName,
        condition: effect.condition,
        conditionLabel: effect.label,
        dc,
        ability,
        attackerName,
        expiryRounds,
    };
}

// Single-source condition commit shared by the MOUNTED stacker lane and the
// replayed apply side below: addCondition (bucket + meta via the immunity-
// checking service lane) + the attacker-owned expiry clock (owner duration
// ladder: FINITE rounds + sweepClassForRounds marker) + the honest
// `condition applied` chronicle row. Byte-identical to the shape
// BlindnessDeafnessModal.addConditionToCreature always wrote.
export function applyConditionConsequence(campaignName, { consequence, conditionDef, targetName, characters, combatSummary }) {
    const targetCharacter = (characters || []).find(c => utils.getName(c.name) === targetName);

    addCondition({
        combatSummary,
        creatureName: targetName,
        conditionDef,
        dc: consequence.dc,
        ability: consequence.ability,
        getRuntimeValue,
        setRuntimeValue,
        campaignName,
        playerStats: targetCharacter?.computedStats || targetCharacter,
    });

    addExpiration({ attackerName: consequence.attackerName, targetName, effects: [
        { type: 'condition', condition: consequence.condition },
    ], campaignName, rounds: consequence.expiryRounds, until: sweepClassForRounds(consequence.expiryRounds) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: consequence.conditionLabel,
        dc: consequence.dc,
        ability: consequence.ability,
        sourceName: consequence.attackerName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[savePromptConsequence] Error logging condition:', e); });
}

// The durable apply side for REPLAYED prompts resolved with no live same-page
// consumer. `detail` null is an un-rolled Dismiss: a dismissed save lands no
// outcome, so only the honest refusal row rides (byte-identical to the
// mounted modal's save-dismissed override via logSaveDismissed). Every prompt
// WITHOUT a consequence contract — the entire non-stacker save-prompt fleet —
// short-circuits first, and a live-registered promptId no-ops the lane, so
// mounted stackers and every other consumer stay byte-unchanged.
export function applyReplayedSaveConsequence(campaignName, prompt, detail, { characters, combatSummary } = {}) {
    const consequence = prompt?.consequence;
    if (!consequence || consequence.kind !== 'condition' || !prompt.promptId || !prompt.targetName) return;
    if (hasLiveSaveListener(prompt.promptId)) return;

    const targetName = prompt.targetName;

    if (!detail) {
        logSaveDismissed(campaignName, {
            casterName: consequence.attackerName,
            abilityName: consequence.featureName,
            targetName,
            saveDc: consequence.dc,
            saveType: consequence.ability,
            logPrefix: '[savePromptConsequence]',
        });
        return;
    }

    // Order mirrors the mounted consumer (handleSaveResultOverride): the
    // failure commit lands before the save chronicle row.
    if (!detail.success) {
        applyConditionConsequence(campaignName, {
            consequence,
            conditionDef: { key: consequence.condition, label: consequence.conditionLabel, condition: consequence.condition },
            targetName,
            characters,
            combatSummary,
        });
    }

    logSaveEntry({
        campaignName,
        featureName: consequence.featureName,
        attackerName: consequence.attackerName,
        targetName,
        saveDc: consequence.dc,
        saveType: consequence.ability,
        success: detail.success,
        total: detail.total ?? 0,
        rolls: [detail.roll ?? 0],
        bonus: detail.saveBonus ?? 0,
    });
}
