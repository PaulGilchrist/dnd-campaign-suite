// NOTE: near-duplicate of ./handleSanctuarySave.js (damage path) — diverged signatures;
// merging is a behavioral change, tracked in .opencode/plans/analysis_report.md (Duplication #1).
// This file is the attack path, imported by ../useLoggedDiceRollAttack.js.
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import utils from '../../../services/ui/utils.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { addTargetResult } from '../../../services/automation/common/damageRollback.js';
import { addEntry } from '../../../services/ui/logService.js';

export async function handleSanctuarySave(attackerName, targetName, campaignName, setPopupHtml, _logEntry) {
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const sanctuaryEffect = allTargetEffects.find(
        te => te.effect === 'sanctuary' && te.target === targetName && te.source !== attackerName
    );
    if (!sanctuaryEffect) return true;

    const sanctuaryCaster = sanctuaryEffect.source;
    const saveDc = sanctuaryEffect.saveDc || (() => {
        console.error('[sanctuary] Missing saveDc on targetEffect for target', targetName, '— defaulting to 8');
        return 8;
    })();

    const promptId = utils.guid();
    const pendingSaves = getRuntimeValue('campaign', 'pendingSavePrompts') || {};
    pendingSaves[promptId] = {
        promptId,
        campaignName,
        targetName: attackerName,
        attackerName: sanctuaryCaster,
        saveType: 'WIS',
        saveDc: saveDc,
        dcSuccess: 'none',
        disadvantage: false,
        advantage: false,
        condition: 'sanctuary',
        sourceName: sanctuaryCaster,
    };
    setRuntimeValue('campaign', 'pendingSavePrompts', pendingSaves, campaignName);

    sendSavePrompt(campaignName, {
        promptId,
        targetName: attackerName,
        attackerName: sanctuaryCaster,
        saveType: 'WIS',
        saveDc: saveDc,
        dcSuccess: 'none',
        disadvantage: false,
        advantage: false,
        condition: 'sanctuary',
        sourceName: sanctuaryCaster,
    });

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an un-rolled
    // Dismiss broadcasts ONLY `save-dismissed` and never a save-result, so this
    // waiter carries a promptId-gated companion that detaches BOTH listeners and
    // resolves NEUTRAL ({dismissed:true, success:true} — StepsOfTheFeyTauntModal
    // shape). The modal's Dismiss seam already drops the pendingSavePrompts row
    // (dropPendingSavePrompt), so the companion writes no state — an abandoned
    // save never blocks the attack and never strands the pipeline on a leak.
    const saveResult = await new Promise((resolve) => {
        const handleSaveResult = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            const saves = { ...(getRuntimeValue('campaign', 'pendingSavePrompts') || {}) };
            delete saves[promptId];
            // Drain-to-evict: dismissing/resolving the LAST row deletes the
            // bucket key instead of persisting {} (setSavePromptBucket).
            setSavePromptBucket(campaignName, 'pendingSavePrompts', saves);
            resolve(event.detail);
        };
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            resolve({ dismissed: true, success: true });
        };
        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);
    });

    if (saveResult.dismissed) {
        // Neutral refusal row: no roll adjudicated → Sanctuary imposes no
        // block, the attack proceeds, only the honest dismissal trace lands.
        await logSaveDismissed(campaignName, {
            casterName: attackerName,
            abilityName: 'Sanctuary',
            targetName: attackerName,
            saveDc: saveDc,
            saveType: 'WIS',
            logPrefix: '[sanctuary]',
        });
        return true;
    }

    if (!saveResult.success) {
        await addTargetResult(campaignName, {
            targetName: attackerName,
            saveResult: 'failure',
            roll: saveResult.roll ?? 0,
            total: saveResult.total ?? 0,
            conditions: ['sanctuary'],
            appliedDamage: 0,
        });
        await addEntry(campaignName, {
            type: 'save_result',
            characterName: sanctuaryCaster,
            targetName: attackerName,
            saveDc: saveDc,
            saveType: 'WIS',
            success: false,
            description: `${attackerName} failed WIS save against Sanctuary on ${targetName} — attack is lost.`,
        }).catch((e) => { console.error("[sanctuary] Error logging:", e); });
        setPopupHtml({
            type: 'automation_info',
            name: 'Sanctuary',
            description: `${attackerName} failed WIS save against Sanctuary on ${targetName}. The attack is lost.`,
        });
        return false;
    }

    await addTargetResult(campaignName, {
        targetName: attackerName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    await addEntry(campaignName, {
        type: 'save_result',
        characterName: sanctuaryCaster,
        targetName: attackerName,
        saveDc: saveDc,
        saveType: 'WIS',
        success: true,
        description: `${attackerName} succeeded on WIS save against Sanctuary on ${targetName} — attack proceeds.`,
    }).catch((e) => { console.error("[sanctuary] Error logging:", e); });

    return true;
}
