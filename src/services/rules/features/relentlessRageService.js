// Relentless Rage (Barbarian lv11) — zero-HP interceptor (applyDamage.js ZERO_HP_INTERCEPTORS).
// Ruleset law (disk classes.json rows, both verified 2026-10-22):
// - 5e TEXT: "If you succeed, you drop to 1 hit point instead" — lawful healExpression is
//   the numeric literal 1 (#1399 data fix; the former '2 * barbarian_level' byte was the
//   2024 rule fabricated into the 5e row).
// - 2024 TEXT: "your Hit Points instead change to a number equal to twice your Barbarian
//   level" — keeps '2 * barbarian_level'.
// Engine invariants (#1403): success ALWAYS lands HP >= 1 (Math.max floor) — a raw
// overwrite of 0 would create the illegal alive-at-0 state while death saves sit cleared.
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { sendDeathSavePrompt } from '../../combat/conditions/savePromptService.js';
import { createSaveListener, logSaveDismissed } from '../../automation/common/savePrompt.js';
import utils from '../../ui/utils.js';
import { getRuntimeUsesKey } from '../../shared/usesKey.js';
import { isRageActive } from '../../shared/isRageActive.js';

function getBarbarianLevel(playerComputed) {
    return playerComputed?.class?.class_levels?.find(
        cl => cl.name === 'Barbarian'
    )?.level || playerComputed?.level || 1;
}

const HEAL_FIELD_RESOLVERS = {
    barbarian_level: getBarbarianLevel,
    level: (playerComputed) => playerComputed?.level || 1,
};

function evaluateMultiplierExpression(numericMatch, playerComputed) {
    const multiplier = parseInt(numericMatch[1], 10);
    const resolve = HEAL_FIELD_RESOLVERS[numericMatch[2].toLowerCase()];
    return multiplier * (resolve ? resolve(playerComputed) : 0);
}

function evaluateHealExpression(expression, playerComputed) { // demoted #1402 (dead-export batch): ZERO external importers — sole caller checkRelentlessRage's handleSaveResult :183; fix#105/#1403 clamp + write-budget pins ride the public saveResults/helpers surfaces
    if (typeof expression === 'number') return expression;
    if (!expression) return playerComputed?.level || 1;

    const text = String(expression);
    if (/2\s*\*\s*barbarian_level/i.test(text)) {
        return 2 * getBarbarianLevel(playerComputed);
    }

    const numericMatch = text.match(/^(\d+)\s*\*\s*(\w+)$/);
    if (numericMatch) return evaluateMultiplierExpression(numericMatch, playerComputed);

    // Numeric literal ('1'-shaped drop-to-1, #1399): exact value, NOT the level fallback.
    const numericLiteral = Number(text);
    if (Number.isFinite(numericLiteral)) return numericLiteral;

    return playerComputed?.level || 1;
}

function findRelentlessRageAutomation(allFeatures) {
    for (const feature of allFeatures) {
        if (feature?.name === 'Relentless Rage' && feature?.automation) {
            return feature.automation;
        }
    }
    return null;
}

// Death-save slot machine for the save-FAILURE leg: prompts once, consumes the matching
// promptId exactly once (eager self-unsubscribe at match, #1400/#1401), refuses malformed
// store shapes loudly instead of silently corrupting the track, and logs the outcome
// faithfully (success mirrors the byte the slot machine decided on, #1400).
function attachDeathSaveSlotMachine(creature, campaignName) {
    const deathSavePromptId = utils.guid();
    sendDeathSavePrompt(campaignName, {
        promptId: deathSavePromptId,
        targetName: creature.name,
    });

    const handleDeathSaveResult = (deathEvent) => {
        if (deathEvent.detail?.promptId !== deathSavePromptId) return;
        window.removeEventListener('death-save-result', handleDeathSaveResult);

        const dsResult = deathEvent.detail;
        const rawSaves = getRuntimeValue(creature.name, 'deathSaves', campaignName);
        const rawFailures = getRuntimeValue(creature.name, 'deathFailures', campaignName);

        // #1400 guard: counter math is only defined on arrays. A truthy NON-array
        // ('locked', {}, 7) previously spread into chars or threw a jsdom-swallowed
        // TypeError — the slot machine died silently. Refuse loudly; null/undefined
        // is the rules-defined empty track and still defaults.
        if ((rawSaves != null && !Array.isArray(rawSaves)) ||
            (rawFailures != null && !Array.isArray(rawFailures))) {
            console.error('[relentlessRage] Refusing death-save advance: non-array deathSaves/deathFailures in store', { rawSaves, rawFailures });
            return;
        }

        let newSaves = Array.isArray(rawSaves) ? [...rawSaves] : [false, false, false];
        let newFailures = Array.isArray(rawFailures) ? [...rawFailures] : [false, false, false];

        if (dsResult.isNat20) {
            newSaves = [false, false, false];
            newFailures = [false, false, false];
            setRuntimeValue(creature.name, 'currentHitPoints', 1, campaignName)
                .catch((e) => { console.error('[relentlessRage] Error:', e); });
        } else if (dsResult.success) {
            const firstEmpty = newSaves.indexOf(false);
            if (firstEmpty !== -1) newSaves[firstEmpty] = true;
        } else {
            const failMultiplier = dsResult.isNat1 ? 2 : 1;
            for (let i = 0; i < failMultiplier; i++) {
                const firstEmpty = newFailures.indexOf(false);
                if (firstEmpty !== -1) newFailures[firstEmpty] = true;
            }
        }

        setRuntimeValue(creature.name, 'deathSaves', newSaves, campaignName)
            .catch((e) => { console.error('[relentlessRage] Error:', e); });
        setRuntimeValue(creature.name, 'deathFailures', newFailures, campaignName)
            .catch((e) => { console.error('[relentlessRage] Error:', e); });

        addEntry(campaignName, {
            type: 'death_save',
            characterName: creature.name,
            roll: dsResult.roll,
            isNatural20: dsResult.isNat20,
            isNatural1: dsResult.isNat1,
            // #1400: log matches the branch — the slot machine above decided on
            // dsResult.success; the former result==='stable'/'nat20' fallback could
            // claim success on a run that advanced a FAILURE slot.
            success: dsResult.success === true,
        }).catch((e) => { console.error('[relentlessRage] Error:', e); });
    };

    window.addEventListener('death-save-result', handleDeathSaveResult);
}

export function checkRelentlessRage(creature, playerComputed, campaignName) {
    const rawAllFeatures = playerComputed?.allFeatures;
    if (rawAllFeatures == null || !Array.isArray(rawAllFeatures)) {
        return { intercepted: false };
    }
    const featureAutomation = findRelentlessRageAutomation(rawAllFeatures);

    if (!featureAutomation) {
        return { intercepted: false };
    }

    const rawBuffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(rawBuffs) ? rawBuffs : [];
    const rageActive = isRageActive(activeBuffs);
    if (!rageActive) {
        return { intercepted: false };
    }

    const usesKey = getRuntimeUsesKey('Relentless Rage');
    const storedUses = getRuntimeValue(creature.name, usesKey);
    const currentUses = Number(storedUses ?? 0);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE R lane 1 —
    // the ESCALATING-DC lane, the reactionSaveHealHandler fence-B lane-6
    // twin): a corrupt stored bucket coerces to NaN through Number(), and
    // this check has NO gate — the NaN would flow straight into the DC
    // scaling below (saveDc = baseDc + NaN × scaling = a FABRICATED NaN save
    // DC reaching the player's prompt) and into the save-result commit's
    // `currentUses + 1` write (NaN+1 = NaN wiping the escalation ladder).
    // The monster buckets ride the same unregistered-key pass-through
    // transport (keyValidators.js:538-545) — guard-worth identical to the
    // player buckets. The default leg is the literal 0 — provably finite —
    // so non-finite can ONLY be a corrupt stored bucket: the BARE
    // single-operand form applies. The guard sits BEFORE the DC scaling: a
    // corrupt face refuses with {intercepted:false} — NO save prompt (no NaN
    // DC ever reaches it), no trigger-log row (developer guard — a corrupt
    // store is NOT an exhaustion face), zero state writes. Finiteness, not
    // typeof.
    if (!Number.isFinite(currentUses)) {
        console.error(`[relentlessRage] Refusing Relentless Rage — stored ${usesKey} bucket is not a finite number:`, creature.name, storedUses);
        return { intercepted: false };
    }

    const baseDc = featureAutomation.saveDc || 10;
    const scaling = featureAutomation.dcScaling || 0;
    const saveDc = baseDc + (currentUses * scaling);

    const { promptId } = createSaveListener(campaignName, {
        targetName: creature.name,
        saveType: featureAutomation.saveType || 'CON',
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: creature.name,
        abilityName: 'Relentless Rage',
        description: `Relentless Rage triggered — ${creature.name} must make ${featureAutomation.saveType || 'CON'} save (DC ${saveDc})`,
        source: 'Relentless Rage',
        promptId,
    }).catch((e) => { console.error("[relentlessRage] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;
        // #1400/#1401 eager consume: unsubscribe AT the promptId match (mirrors the
        // death-save listener's own shape), so every consumed subscribe has exactly
        // one unsubscribe and no store rejection/stall can strand this listener for
        // replay — the same id variable guards and deregisters.
        window.removeEventListener('save-result', handleSaveResult);
        window.removeEventListener('save-dismissed', handleSaveDismissed);

        try {
            const healAmount = evaluateHealExpression(featureAutomation.healExpression, playerComputed);
            const saveRoll = event.detail.roll;
            const saveBonus = event.detail.saveBonus;
            const saveTotal = event.detail.total;

            if (event.detail.success) {
                // #1403 clamp: relentless rage leaves the creature STANDING. The raw
                // overwrite could write HP 0 (evaluator zero, malformed rows) while
                // clearing death saves below — the illegal alive-at-0 state. Floor at 1.
                const newHp = Math.max(1, healAmount);

                // maxHp for the hp_change row — read from the runtime 'hitPoints'
                // bucket exactly like the #831/#832 intercept siblings (the bucket
                // is the authority, not the combat-summary row). Absent bucket =
                // corrupt store: refuse loudly BEFORE any write — this file's
                // slot-machine refusal idiom (one named console.error, zero writes,
                // no uses bump); the siblings' throw shape has no equivalent here
                // because this branch sits inside the lane's surface-once try/catch.
                const storedMaxHp = getRuntimeValue(creature.name, 'hitPoints', campaignName);
                if (storedMaxHp == null) {
                    console.error(`[relentlessRage] Refusing resurrection commit — hitPoints not found for ${creature.name} in ${campaignName}`);
                    return;
                }
                const maxHp = storedMaxHp;

                await setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);

                creature.currentHp = newHp;

                // Coherent stabilization: clears land only AFTER HP >= 1 is committed.
                await setRuntimeValue(creature.name, 'deathSaves', [false, false, false], campaignName);
                await setRuntimeValue(creature.name, 'deathFailures', [false, false, false], campaignName);
                await setRuntimeValue(creature.name, 'isDead', 0, campaignName);

                const rawConditions = getRuntimeValue(creature.name, 'activeConditions', campaignName);
                const conditions = rawConditions || [];
                const filtered = conditions.filter(c => String(c).toLowerCase() !== 'unconscious');
                await setRuntimeValue(creature.name, 'activeConditions', filtered, campaignName);

                // Log-family parity + W11(a) stamp (owner ruling 2026-12-20 BATCH 3
                // B3-11): the 4th ZERO_HP_INTERCEPTOR's save-SUCCESS leg clears the
                // FULL death bucket (isDead:0, death saves/failures reset,
                // Unconscious strip) and lands HP >= 1 — a death→life crossing, so
                // the row rides the hp_change resurrection family like the Undying
                // Sentinel/Last Stand/Relentless Endurance/Death Ward writers
                // (resurrection is audit/display-only — no logic branch reads it).
                // SAVE-GATE SEMANTICS: unlike the siblings' AUTOMATIC intercepts,
                // this crossing is save-gated — the row lands only on a successful
                // CON save, and the saveRoll/saveBonus/saveTotal/saveDc/saveResult
                // bytes below record that gate (the trigger + failure rows stay
                // ability_use — no HP change on those legs). Literal true is
                // honest: the crossing always lands (newHp >= 1 via the #1403
                // clamp, isDead:0 written above).
                // Sign stamp (owner ruling 2026-12-20 B3-5, healingRoll.js law):
                // isHealing mirrors the delta sign — newHp >= 1 always, so the
                // stamp is sign-consistent, never claimed beside a non-heal.
                addEntry(campaignName, {
                    type: 'hp_change',
                    targetName: creature.name,
                    delta: newHp,
                    currentHp: newHp,
                    maxHp: maxHp,
                    isHealing: newHp > 0,
                    isUnconscious: false,
                    sourceName: 'Relentless Rage',
                    resurrection: true,
                    saveRoll,
                    saveBonus,
                    saveTotal,
                    saveDc,
                    saveResult: 'success',
                }).catch((e) => { console.error("[relentlessRage] Error:", e); });

                window.dispatchEvent(new CustomEvent('combat-summary-updated'));
            } else {
                addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: creature.name,
                    abilityName: 'Relentless Rage',
                    description: `${creature.name} failed CON save. Relentless Rage did not activate.`,
                    saveRoll,
                    saveBonus,
                    saveTotal,
                    saveDc,
                    saveResult: 'failure',
                    source: 'Relentless Rage',
                }).catch((e) => { console.error("[relentlessRage] Error:", e); });

                const currentHp = getRuntimeValue(creature.name, 'currentHitPoints', campaignName);
                if (currentHp != null && Number(currentHp) <= 0) {
                    attachDeathSaveSlotMachine(creature, campaignName);
                }
            }

            await setRuntimeValue(creature.name, usesKey, currentUses + 1, campaignName);
        } catch (e) {
            // #1401: store rejections surface (no unhandled escape into the void) and
            // the uses latch is NOT bumped when the commit itself failed — no phantom
            // consumption. The listener already self-removed at the match above.
            console.error("[relentlessRage] Error:", e);
        }
    };

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): a GM Dismiss
    // on the un-rolled prompt never dispatches save-result (dismiss doctrine —
    // a dismissed save never resolves), so this fire-and-forget producer used
    // to leak the window listener AND leave the ledger with a `Relentless Rage
    // triggered` row and no resolution while the creature sat at 0 HP.
    // Mirrors saveOnlyHandler's opt-in: detach BOTH listeners and log the
    // refusal through the shared logSaveDismissed seam (save_dismissed row
    // naming the feature) — zero state writes: no uses bump, no HP change, no
    // death-save FSM (the creature stays at 0 HP for the GM to re-trigger or
    // handle death saves manually).
    const handleSaveDismissed = (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-dismissed', handleSaveDismissed);
        window.removeEventListener('save-result', handleSaveResult);
        logSaveDismissed(campaignName, {
            casterName: creature.name,
            abilityName: 'Relentless Rage',
            targetName: creature.name,
            saveDc,
            saveType: featureAutomation.saveType || 'CON',
            logPrefix: '[relentlessRage]',
        });
    };

    window.addEventListener('save-result', handleSaveResult);
    window.addEventListener('save-dismissed', handleSaveDismissed);

    return {
        intercepted: true,
        awaitingSave: true,
    };
}

// #1402 (dead-export batch): the former `export { evaluateHealExpression,
// getRuntimeUsesKey }` re-export line is DELETED — both symbols demoted to
// module-private above (ZERO non-test consumers; checkRelentlessRage is the
// module's sole production surface, imported by applyDamage.js alone).
