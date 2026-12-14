import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

// Stunning Strike's success lane speaks the EXPIRATION-side shape
// ({ type: 'stunned', condition: 'speed_halved' }): clearExpirationEffects'
// handleStunned is the only handler that clears the 'stunned_speedHalved'
// latch and it keys off type 'stunned' (an unknown type is loud-skipped,
// never silently cleaned), so the apply lane (applySuccessEffects' 'stunned'
// case) and the expire lane must read ONE shape. The pre-fix success-leg
// addExpiration hardcoded exactly these bytes, so routing the RESOLVED
// effects through addExpiration keeps the default path byte-identical
// (run2#1851: custom auto.effects now flow through instead).
const STUNNING_STRIKE_EFFECTS = {
    success: [
        { type: 'stunned', condition: 'speed_halved' },
        { type: 'advantage_on_target' },
    ],
    fail: [
        { type: 'stunned', condition: 'stunned' },
    ],
};

function getDefaultEffects(automationName, auto) {
    if (automationName === 'Stunning Strike') {
        return STUNNING_STRIKE_EFFECTS;
    }
    return { success: [], fail: [{ type: 'stunned', condition: auto?.effects?.fail?.[0]?.condition || 'stunned' }] };
}

// Refusal slug convention: derived from the ACTION name (monsterSelfBuff
// precedent — Stunning Strike → stunning_strike_refused).
function refusalSlug(actionName) {
    return String(actionName || 'save_only').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

// Log-copy condition phrase: 'speed_halved' → 'Speed halved', 'blinded' →
// 'Blinded' (first word capitalized, rest verbatim — matches the pinned
// Stunning-Strike copy bytes).
function conditionPhrase(condition) {
    return String(condition)
        .split('_')
        .map((word, i) => (i === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word))
        .join(' ');
}

// "<Phrases> until start of next turn." naming a lane's conditions — as a
// LEADING-SPACE clause ('' when the lane names none) so the save_result
// descriptions append it verbatim after the base sentence with no ternary in
// the commit handler. Both legs derive their copy from the RESOLVED effects
// (pre-fix hardcoded 'Speed halved'/'Stunned' regardless of custom
// auto.effects — run2#1851 sibling ⚠, same root cause as the hardcoded
// expiration payloads). The clock is always the round-anchor
// (expireOnCreatureName) seam, so the turn-anchored copy is lane-independent.
function laneExpiryCopy(effects) {
    if (!Array.isArray(effects)) return '';
    const phrases = effects.map(e => e?.condition).filter(Boolean).map(conditionPhrase);
    return phrases.length ? ` ${phrases.join(', ')} until start of next turn.` : '';
}

function saveOnlyRefusal(action, playerStats, campaignName, reason, message) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        abilityName: action.name,
        automationType: action.automation?.type || 'save_only',
        automationDetail: `${refusalSlug(action.name)}_refused`,
        reason,
        description: `${action.name} refused — ${reason}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[saveOnly] Error logging refusal:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type || 'save_only',
            description: message,
            automation: action.automation,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const saveDc = buildSaveDc(auto, playerStats);

    // Every save_only consumer requires another creature (Stunning Strike:
    // "when you hit a creature"; Color Spray/Entangle/Grease/Arms of Hadar/
    // Dominate Monster: creatures in an area/point of your choice) — self is
    // never a legal target. Refuse with a popup instead of the old
    // `|| playerStats.name` fallback that forced a save prompt on the caster.
    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = targetInfo?.target?.name || null;

    if (!targetName) {
        return saveOnlyRefusal(action, playerStats, campaignName, 'no_target',
            `No target selected — ${action.name} requires another creature. Select a target in combat first.`);
    }

    if (targetName === playerStats.name) {
        return saveOnlyRefusal(action, playerStats, campaignName, 'cannot_target_self',
            `You can't target yourself with ${action.name} — it requires another creature.`);
    }

    const effects = auto.effects || getDefaultEffects(action.name, auto);
    const { promptId } = createSaveListener(campaignName, {
        targetName,
        saveType: auto.saveType || 'CON',
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} triggered — target ${targetName} must make ${auto.saveType || 'CON'} save (DC ${saveDc})`,
        promptId,
    }).catch((e) => { console.error("[saveOnly] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-result', handleSaveResult);
        window.removeEventListener('save-dismissed', handleSaveDismissed);

        const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const isSuccessful = event.detail.success;

        if (isSuccessful) {
            applySuccessEffects(effects.success, targetName, playerStats.name, campaignName);

            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerStats.name,
                rollType: `save-${auto.type}`,
                targetName,
                saveDc,
                saveType: auto.saveType || 'CON',
                success: true,
                description: `${targetName} succeeded on ${auto.saveType || 'CON'} save.${laneExpiryCopy(effects.success)}`,
            }).catch((e) => { console.error("[saveOnly] Error:", e); });

            // Payload rides the RESOLVED success lane (custom effects flow
            // through; an absent lane arms an empty round-anchor clock that
            // clears nothing — never the hardcoded Stunning-Strike bytes).
            addExpiration({ attackerName: playerStats.name, targetName, effects: effects.success || [], campaignName, rounds: undefined, expireOnCreatureName: targetName });
        } else {
            const conditionKey = effects.fail?.[0]?.condition || 'stunned';
            const filtered = conditions.filter(c => String(c).toLowerCase() !== conditionKey.toLowerCase());
            const newConditions = [...filtered, conditionKey];

            setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);

            // Clock payload mirrors the RESOLVED fail lane (custom effects
            // flow through — pre-fix hardcoded the Stunning-Strike bytes);
            // when the lane is empty, the applied fallback condition rides a
            // single stunned-shaped entry so the clock always removes what
            // the save applied. Default path: effects.fail IS the pre-fix
            // payload bytes, byte-identical.
            const failEffects = effects.fail?.length
                ? effects.fail
                : [{ type: 'stunned', condition: conditionKey }];

            const failCopy = laneExpiryCopy(failEffects);
            addEntry(campaignName, {
                type: 'save_result',
                characterName: playerStats.name,
                rollType: `save-${auto.type}`,
                targetName,
                saveDc,
                saveType: auto.saveType || 'CON',
                success: false,
                description: `${targetName} failed ${auto.saveType || 'CON'} save.${failCopy}`,
            }).catch((e) => { console.error("[saveOnly] Error:", e); });

            addExpiration({ attackerName: playerStats.name, targetName, effects: failEffects, campaignName, rounds: undefined, expireOnCreatureName: targetName });
        }
    };

    // Dismiss hygiene (save-dismissed family, 2026-11-05): a GM Dismiss on the
    // un-rolled prompt never dispatches save-result (dismiss doctrine — a
    // dismissed save never resolves), so this raw listener used to leak one
    // window listener + closure set per dismissed cast while createSaveListener's
    // own listener detached itself. Mirrors savePrompt.js:167-172 /
    // DivineSparkModal's save-dismissed opt-in: detach BOTH listeners and log
    // the abandonment as <feature>_refused (save_dismissed) — zero further
    // state; the spend stays (§9 pay-early family).
    const handleSaveDismissed = (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-dismissed', handleSaveDismissed);
        window.removeEventListener('save-result', handleSaveResult);
        // Popup return value is unused (the queued prompt is gone; the cast's
        // ability_use spend row already landed) — this call logs the refusal.
        saveOnlyRefusal(action, playerStats, campaignName, 'save_dismissed',
            `${action.name} abandoned — the save prompt was dismissed, no condition applied to ${targetName}.`);
    };

    window.addEventListener('save-result', handleSaveResult);
    window.addEventListener('save-dismissed', handleSaveDismissed);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            targetName,
            description: `Target ${targetName} must make a ${auto.saveType || 'CON'} saving throw (DC ${saveDc}).`,
            automation: auto,
        },
    };
}

function applySuccessEffects(effects, targetName, attackerName, campaignName) {
    if (!effects || !Array.isArray(effects)) return;
    for (const effect of effects) {
        switch (effect.type) {
            case 'stunned': {
                // Stunning Strike default success lane — the same shape the
                // expiration side clears (handleStunned): latch the
                // speed-halved flag.
                if (effect.condition === 'speed_halved') {
                    setRuntimeValue(targetName, 'stunned_speedHalved', true, campaignName);
                }
                break;
            }
            case 'speed_halved': {
                // CLA-342: canonical key consumed by CharSheet.conditionEffects and
                // cleared by clearExpirationEffects — the old timestamped key was dead.
                const key = effect.condition === 'speed_halved' ? 'stunned_speedHalved' : `stunned_${effect.condition}`;
                setRuntimeValue(targetName, key, true, campaignName);
                break;
            }
            case 'advantage_on_target': {
                const advKey = `_advantageOn_${targetName}`;
                const storedAdv = getRuntimeValue(attackerName, advKey) || [];
                if (!storedAdv.includes(targetName)) {
                    setRuntimeValue(attackerName, advKey, [...storedAdv, targetName], campaignName);
                  }
                break;
            }
          }
    }
}
