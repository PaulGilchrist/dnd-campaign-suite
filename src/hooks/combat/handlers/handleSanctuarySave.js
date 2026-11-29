// NOTE: near-duplicate of ./sanctuarySave.js (attack path) — diverged signatures;
// merging is a behavioral change, tracked in .opencode/plans/analysis_report.md (Duplication #1).
// This file is the damage path, imported by ../useLoggedDiceRollDamage.js.
import { addEntry } from '../../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import utils from '../../../services/ui/utils.js';

export async function handleSanctuarySave(characterName, campaignName, context, _logEntry) {
    if (context?.targetName && context?.saveDc && context?.saveType) {
        const sanctuaryEffect = (getRuntimeValue('campaign', 'targetEffects') || []).find(
            te => te.effect === 'sanctuary' && te.target === context.targetName && te.source !== characterName
        );
        if (sanctuaryEffect) {
            const sanctuaryCaster = sanctuaryEffect.source;
            const saveDc = sanctuaryEffect.saveDc || (() => {
                console.error('[sanctuary] Missing saveDc on targetEffect for target', context.targetName, '— defaulting to 8');
                return 8;
            })();

            const promptId = utils.guid();
            const pendingSaves = getRuntimeValue('campaign', 'pendingSavePrompts') || {};
            pendingSaves[promptId] = {
                promptId,
                campaignName,
                targetName: characterName,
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
                targetName: characterName,
                attackerName: sanctuaryCaster,
                saveType: 'WIS',
                saveDc: saveDc,
                dcSuccess: 'none',
                disadvantage: false,
                advantage: false,
                condition: 'sanctuary',
                sourceName: sanctuaryCaster,
            });

            // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an
            // un-rolled Dismiss broadcasts ONLY `save-dismissed` and never a
            // save-result, so this waiter carries a promptId-gated companion
            // that detaches BOTH listeners and resolves NEUTRAL
            // ({dismissed:true, success:true} — StepsOfTheFeyTauntModal shape).
            // The modal's Dismiss seam already drops the pendingSavePrompts row
            // (dropPendingSavePrompt), so the companion writes no state — an
            // abandoned save never strands the damage pipeline on a leak.
            const saveResult = await new Promise((resolve) => {
                const handleSaveResult = (event) => {
                    if (event.detail.promptId !== promptId) return;
                    window.removeEventListener('save-result', handleSaveResult);
                    window.removeEventListener('save-dismissed', handleSaveDismissed);
                    const saves = { ...(getRuntimeValue('campaign', 'pendingSavePrompts') || {}) };
                    delete saves[promptId];
                    // Drain-to-evict: resolving the LAST row deletes the bucket
                    // key instead of persisting {} (setSavePromptBucket).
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
                // Neutral refusal row: no roll adjudicated → the spell/damage
                // is not blocked, only the honest dismissal trace lands.
                await logSaveDismissed(campaignName, {
                    casterName: characterName,
                    abilityName: 'Sanctuary',
                    targetName: characterName,
                    saveDc: saveDc,
                    saveType: 'WIS',
                    logPrefix: '[sanctuary]',
                });
                return { blocked: false };
            }

            if (!saveResult.success) {
                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: sanctuaryCaster,
                    targetName: characterName,
                    saveDc: saveDc,
                    saveType: 'WIS',
                    success: false,
                    description: `${characterName} failed WIS save against Sanctuary on ${context.targetName} — attack is lost.`,
                }).catch((e) => { console.error("[sanctuary] Error logging:", e); });
                return { blocked: true, description: `${characterName} failed WIS save against Sanctuary on ${context.targetName}. The spell is lost.` };
            }

            await addEntry(campaignName, {
                type: 'save_result',
                characterName: sanctuaryCaster,
                targetName: characterName,
                saveDc: saveDc,
                saveType: 'WIS',
                success: true,
                description: `${characterName} succeeded on WIS save against Sanctuary on ${context.targetName}.`,
            }).catch((e) => { console.error("[sanctuary] Error logging:", e); });
        }
    }
    return { blocked: false };
}
