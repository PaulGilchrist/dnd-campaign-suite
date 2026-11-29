import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassEarlyEndCopy } from '../../../rules/effects/expirationQueue.js';
import { clauseDurationRounds, clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

const RIDER_CONDITIONS = {
    'Charmed or Frightened': ['charmed', 'frightened'],
};

// Sweep-class early-end copy: SHARED single source
// expirationQueue.js sweepClassEarlyEndCopy (lane C dedupe 2026-11-29);
// Q9 display law: 'combat' drains at a new initiative roll OR any rest;
// 'rest' at a short OR long rest ONLY; 'longRest' at a long rest only;
// unmarked entries drain at NO sweep seam → null (plain count copy).

// Duration → expiry-clock verdict (owner duration law, AGENTS.md restated
// 2026-11-29 — supersedes policy T3; dragonWingsHandler.wingsDurationToExpiry
// twin, fix#24). The live producer is the Beguiling Magic riderSave row (2024
// classes.json, College of Glamour): "the target has the Charmed or Frightened
// condition (your choice) for 1 minute" / duration '1_minute' — ≥1 MINUTE ⇒
// the canonical FINITE count at 1 round = 6 seconds: 1×10 = 10 rounds carrying
// the until:'combat' sweep marker (expirationQueue.js:9-26; a new initiative
// roll, short rest, or long rest drains it even before the count matures).
// The 2026-10 rounds: Infinity sentinel is RETIRED — never emitted or shadowed
// here. A pure sub-minute 'N_rounds' authored duration keeps arming a finite
// clock (passthrough leg). The CLA-033 parseDurationRounds() || 10 recipe is
// GONE IN BOTH HALVES: the minutes×10 laundering AND the illegal `|| 10`
// fallback (no-fallbacks twin of the retired dragonWings 600 fabrication) — an
// unparseable/missing authored duration throws LOUD, resolved BEFORE any state
// write.
function riderDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseCombatScopedDuration(lower);
    if (combatScoped) return combatScoped;
    console.error(`[postCastRider] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    throw new Error(`postCastRiderHandler: unparseable duration "${duration}" — expected N_rounds (finite) or a ≥1-minute combat-scoped duration`);
}

function showConditionChoice(targetName, conditions) {
    const promptId = `condition-choice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
        const handleChoice = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('condition-choice-selected', handleChoice);
            window.removeEventListener('condition-choice-skipped', handleSkip);
            resolve(event.detail.condition);
        };
        const handleSkip = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('condition-choice-selected', handleChoice);
            window.removeEventListener('condition-choice-skipped', handleSkip);
            resolve(null);
        };
        window.addEventListener('condition-choice-selected', handleChoice);
        window.addEventListener('condition-choice-skipped', handleSkip);
        window.dispatchEvent(new CustomEvent('condition-choice-show', {
            detail: { promptId, targetName, conditions },
        }));
    });
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    // Clock verdict resolved UP FRONT — before any uses read/write, prompt
    // creation, or log entry (no-fallbacks law): a data-hole duration can
    // never leave a dangling save listener or half-consumed economy.
    const expiry = riderDurationToExpiry(auto.duration);

    const usesKey = `postCastRider_${action.name.replace(/\s+/g, '_')}`;
    const uses = getRuntimeValue(playerStats.name, usesKey, campaignName) ?? 1;

    if (uses <= 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining.`,
            },
        };
    }

    const saveDc = buildSaveDc(auto, playerStats);
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || 'Unknown';

    const { promptId } = createSaveListener(campaignName, {
        targetName,
        saveType: auto.saveType || 'WIS',
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} triggered — target ${targetName} must make ${auto.saveType || 'WIS'} save (DC ${saveDc})`,
        promptId,
    }).catch((e) => { console.error("[postCastRider] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;

        const isSuccessful = event.detail.success;

        if (isSuccessful) {
            setRuntimeValue(playerStats.name, usesKey, uses - 1, campaignName);

            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerStats.name,
                rollType: `save-${auto.type}`,
                targetName,
                saveDc,
                saveType: auto.saveType || 'WIS',
                success: true,
                description: `${targetName} succeeded on ${auto.saveType || 'WIS'} save. No effect.`,
            }).catch((e) => { console.error("[postCastRider] Error:", e); });
        } else {
            const conditionChoices = RIDER_CONDITIONS[auto.condition] || [auto.condition.toLowerCase()];
            const appliedCondition = conditionChoices.length > 1
                ? await showConditionChoice(targetName, conditionChoices)
                : conditionChoices[0];

            if (appliedCondition === null) {
                window.removeEventListener('save-result', handleSaveResult);
                return;
            }

            setRuntimeValue(playerStats.name, usesKey, uses - 1, campaignName);

            const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
            const conditions = Array.isArray(storedConditions) ? storedConditions : [];
            const newConditions = [...conditions, appliedCondition];
            setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);

            // Log/popup duration copy threads the verdict: the live lane's
            // authored '1_minute' RAW shows its finite owner-law conversion
            // (1 round = 6 seconds ⇒ 10 rounds) with the class-true early-end
            // note; a finite N_rounds passthrough shows rounds. The early-end
            // wording is CLASS-AWARE (sweepClassEarlyEndCopy) so 'rest'/
            // 'longRest' clocks never borrow the 'combat' wording.
            const earlyEndCopy = sweepClassEarlyEndCopy(expiry.until);
            const conditionDurationText = earlyEndCopy
                ? `${expiry.rounds} rounds (${String(auto.duration || '').replace(/_/g, ' ')}; ${earlyEndCopy})`
                : `${expiry.rounds} round${expiry.rounds === 1 ? '' : 's'}`;

            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerStats.name,
                rollType: `save-${auto.type}`,
                targetName,
                saveDc,
                saveType: auto.saveType || 'WIS',
                success: false,
                description: `${targetName} failed ${auto.saveType || 'WIS'} save. ${appliedCondition.charAt(0).toUpperCase() + appliedCondition.slice(1)} for ${conditionDurationText}.`,
            })
            .catch((e) => { console.error("[postCastRider] addEntry Error:", e); });

            // CLA-033 (converted 2026-11-29): the rider's authored ≥1-minute
            // duration rides the canonical finite+marker clock (10 rounds +
            // until:'combat' for '1_minute') decided at the top of handle();
            // sub-minute 'N_rounds' passes through finite.
            addExpiration({ attackerName: playerStats.name, targetName, effects: [
                { type: 'condition', condition: appliedCondition }
            ], campaignName, rounds: expiry.rounds, until: expiry.until });

        }
        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            targetName,
            description: `Target ${targetName} must make a ${auto.saveType || 'WIS'} saving throw (DC ${saveDc}). On a failed save, choose Charmed or Frightened for 1 minute.`,
            automation: auto,
        },
    };
}
