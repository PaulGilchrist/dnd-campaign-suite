import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { spendSorceryPoints, getCurrentSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getClassFeatures } from '../../../character/classFeatures.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { dispelSpellsOnTarget } from './clockworkCavalcadeDispel.js';

const USES_KEY = 'clockworkCavalcadeUses';
const RANGE_FT = 30;

function getFeatureInfo(action) {
    const auto = action.automation || {};
    return {
        featureName: action.name || 'Clockwork Cavalcade',
        maxHeal: auto.maxHeal || 100,
        restoreCost: auto.restoreCost || 7,
    };
}

function getUsesRemaining(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, USES_KEY, campaignName);
    return stored != null ? Number(stored) : 1;
}

function notConsumedPopup(action, reason) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name || 'Clockwork Cavalcade',
            description: reason,
            automation: action.automation || {},
        },
    };
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation || {};
    const playerName = playerStats.name;
    const { featureName, maxHeal, restoreCost } = getFeatureInfo(action);

    const usesRemaining = getUsesRemaining(playerName, campaignName);

    if (usesRemaining <= 0) {
        const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
        const currentSP = getCurrentSorceryPoints(playerName, maxSP);
        if (currentSP < restoreCost) {
            // W13=G12c promotion (G11-a list): press-path no-uses-and-cannot-
            // restore refusal was popup-only; log before the popup (nothing spent).
            logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_insufficient_sorcery_points', why: `no uses remaining (recharges on a Long Rest) and only ${currentSP} Sorcery Points available to restore it (${restoreCost} required).` });
            return notConsumedPopup(action, `${featureName} has no uses remaining (recharges on a Long Rest). You need ${restoreCost} Sorcery Points to restore it, but you only have ${currentSP}.`);
        }
    }

    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = [];
    if (combatSummary?.creatures) {
        for (const creature of combatSummary.creatures) {
            if (await isWithinRange(playerName, creature.name, RANGE_FT)) {
                creatureTargets.push({
                    name: creature.name,
                    type: creature.type,
                    currentHp: creature.currentHp,
                    maxHp: creature.maxHp,
                });
            }
        }
    }

    return {
        type: 'modal',
        modalName: 'clockworkCavalcade',
        payload: {
            action,
            playerStats,
            featureName,
            playerName,
            campaignName,
            auto,
            maxHeal,
            restoreCost,
            creatureTargets,
            combatSummary,
        },
    };
}

export async function consumeUse(action, playerStats, campaignName) {
    const playerName = playerStats.name;
    const { featureName, restoreCost } = getFeatureInfo(action);
    const usesRemaining = getUsesRemaining(playerName, campaignName);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): getUsesRemaining coerces a non-numeric uses bucket
    // to NaN through Number(), and `NaN <= 0` is FALSE — the restore branch
    // would be skipped and the spend line's Math.max(0, NaN − 1) RETURNS NaN
    // (Math.max with a NaN argument is NaN) into the bucket. The default leg is
    // provably finite (literal 1), so non-finite can ONLY be a corrupt stored
    // bucket. Refuse loudly naming the defect with this leg's own refused shape
    // (static copy — no corrupt value in player-facing text), ZERO writes.
    // This is the write-lane choke point: handle()'s pre-screen opens the
    // modal on a corrupt bucket, but every confirm routes through here.
    // Finiteness, not typeof.
    if (!Number.isFinite(usesRemaining)) {
        console.error('[clockworkCavalcade] Refusing use consume — stored uses bucket is not a finite number:', playerName)
        return { ok: false, reason: `${featureName} has no uses remaining.` };
    }

    let spentSP = 0;
    if (usesRemaining <= 0) {
        const maxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
        const currentSP = getCurrentSorceryPoints(playerName, maxSP);
        if (currentSP < restoreCost) {
            return {
                ok: false,
                reason: `${featureName} has no uses remaining. You need ${restoreCost} Sorcery Points to restore it, but you only have ${currentSP}.`,
            };
        }
        spendSorceryPoints(playerName, restoreCost, campaignName, maxSP);
        spentSP = restoreCost;
        await setRuntimeValue(playerName, USES_KEY, 1, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${playerName} restored ${featureName} by spending ${restoreCost} Sorcery Points.`,
        }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });
    }

    await setRuntimeValue(playerName, USES_KEY, Math.max(0, usesRemaining - 1), campaignName);

    return {
        ok: true,
        spentSP,
        usesLeft: Math.max(0, usesRemaining - 1),
    };
}

// PC combatSummary entries are 1/1 placeholders (campaign-select re-seed); player HP truth
// is the runtime 'hitPoints'/'currentHitPoints' keys — mirror MassHealModal.jsx / hpModifier.js.
function resolveCubeTargetMaxHp(creature, targetName, playerStats, campaignName) {
    if (creature && creature.type !== 'player') return Number(creature.maxHp) || 0;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '') return Number(storedMax);
    return Number(playerStats.hitPoints) || (creature ? Number(creature.maxHp) || 0 : 0);
}

function resolveCubeTargetCurrentHp(creature, targetName, maxHp, campaignName) {
    if (creature && creature.type !== 'player') return creature.currentHp ?? maxHp;
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    return storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;
}

async function healCubeTarget({ combatSummary, playerStats, campaignName, featureName, playerName, targetName, userAmount, remainingPool }) {
    const amount = Number(userAmount) || 0;
    if (amount <= 0) return null;

    const creatures = combatSummary && combatSummary.creatures ? combatSummary.creatures : [];
    const creature = creatures.find(c => c.name === targetName);
    const maxHp = resolveCubeTargetMaxHp(creature, targetName, playerStats, campaignName);
    const currentHp = resolveCubeTargetCurrentHp(creature, targetName, maxHp, campaignName);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): the
    // cube-target resolvers return RAW Number(storedMax/storedHp) with NO cap for
    // player targets — a corrupt bucket yields NaN, and `NaN > 0` below is FALSE
    // (the heal is skipped) but the NaN still flows UNGATED into the hp_change
    // log row, the returned healAmount → totalHealed → the ability_use row and
    // the popup; an INFINITE stored max makes missingHp Infinity so a real
    // (uncapped) heal fires. The resolver default legs are capped (|| 0) or fall
    // back to maxHp, so non-finite can ONLY be a corrupt stored bucket. Refuse
    // loudly, ZERO writes for this target — null is this function's own inert-skip
    // refusal (the caller `continue`s). Finiteness, not typeof. This is the HP
    // frame ONLY — do NOT re-touch consumeUse's #361 uses guard.
    if (!Number.isFinite(maxHp) || !Number.isFinite(currentHp)) {
        console.error('[clockworkCavalcade] Refusing cube heal — stored HP bucket is not a finite number:', targetName);
        return null;
    }
    const missingHp = Math.max(0, maxHp - currentHp);
    const actualHeal = Math.min(amount, missingHp, remainingPool);

    if (actualHeal > 0) {
        applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
        remainingPool -= actualHeal;
    }

    const newHp = Math.min(maxHp, currentHp + actualHeal);
    await addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        isHealing: true,
        sourceName: playerName,
        note: featureName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });

    return { entry: { targetName, healAmount: actualHeal }, remainingPool };
}

export async function confirmClockworkCavalcadeHeal(action, playerStats, campaignName, distribution, maxHeal) {
    const playerName = playerStats.name;
    const { featureName } = getFeatureInfo(action);
    const totalPool = Number(maxHeal) || 100;

    const consumed = await consumeUse(action, playerStats, campaignName);
    if (!consumed.ok) return notConsumedPopup(action, consumed.reason);

    const combatSummary = await getCombatContext(campaignName);
    const results = [];
    let remainingPool = totalPool;

    for (const [targetName, userAmount] of Object.entries(distribution || {})) {
        const healed = await healCubeTarget({ combatSummary, playerStats, campaignName, featureName, playerName, targetName, userAmount, remainingPool });
        if (!healed) continue;
        remainingPool = healed.remainingPool;
        results.push(healed.entry);
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const totalHealed = results.reduce((sum, r) => sum + r.healAmount, 0);
    const targetList = results.map(r => `${r.targetName} (+${r.healAmount} HP)`).join(', ') || 'none';

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (Heal), restoring ${totalHealed} HP across ${results.length} creature(s): ${targetList}${consumed.spentSP > 0 ? ` (${consumed.spentSP} SP spent to restore the use)` : ''}.`,
    }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: action.automation?.type,
            description: `${featureName} (Heal) restored ${totalHealed} HP across ${results.length} creature(s) in the Cube: ${targetList}.`,
            automation: action.automation || {},
        },
    };
}

export async function confirmClockworkCavalcadeDispel(action, playerStats, campaignName, selectedTargets) {
    const playerName = playerStats.name;
    const { featureName } = getFeatureInfo(action);

    const consumed = await consumeUse(action, playerStats, campaignName);
    if (!consumed.ok) return notConsumedPopup(action, consumed.reason);

    const targets = Array.isArray(selectedTargets) ? selectedTargets : [];
    const allRemoved = [];

    for (const targetName of targets) {
        const removed = await dispelSpellsOnTarget(targetName, campaignName);
        allRemoved.push(removed);

        for (const condition of removed.conditions) {
            await addEntry(campaignName, {
                type: 'condition',
                action: 'removed',
                characterName: targetName,
                condition: typeof condition === 'string' ? condition : condition.key,
                reason: `${featureName} (Dispel)`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });
        }
    }

    window.dispatchEvent(new CustomEvent('target-effects-updated'));
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const effectCount = allRemoved.reduce((sum, r) => sum + r.effects.length + r.buffs.length + r.conditions.length, 0);
    const detailLines = allRemoved
        .filter(r => r.effects.length > 0 || r.buffs.length > 0 || r.conditions.length > 0)
        .map(r => {
            const parts = [];
            if (r.effects.length > 0) parts.push(`${r.effects.length} spell effect(s)`);
            if (r.buffs.length > 0) parts.push(`${r.buffs.length} buff(s)`);
            if (r.conditions.length > 0) parts.push(`${r.conditions.length} condition(s)`);
            return `${r.target}: ${parts.join(', ')}`;
        });

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (Dispel) on ${targets.length} creature(s), ending ${effectCount} spell effect(s) of level 6 or lower.${consumed.spentSP > 0 ? ` (${consumed.spentSP} SP spent to restore the use)` : ''}`,
    }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: action.automation?.type,
            description: effectCount === 0
                ? `${featureName} (Dispel): No spells of level 6 or lower were found on the selected creature(s).`
                : `${featureName} (Dispel) ended ${effectCount} spell effect(s) of level 6 or lower on ${targets.length} creature(s): ${detailLines.join('; ') || 'none'}.`,
            automation: action.automation || {},
        },
    };
}

export async function confirmClockworkCavalcadeRepair(action, playerStats, campaignName) {
    const playerName = playerStats.name;
    const { featureName } = getFeatureInfo(action);

    const consumed = await consumeUse(action, playerStats, campaignName);
    if (!consumed.ok) return notConsumedPopup(action, consumed.reason);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} (Repair). Damaged objects within the 30-foot Cube are repaired instantly.${consumed.spentSP > 0 ? ` (${consumed.spentSP} SP spent to restore the use)` : ''}`,
    }).catch((e) => { console.error("[clockworkCavalcade] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: action.automation?.type,
            description: `${featureName} (Repair) — damaged objects in the 30-foot Cube are repaired instantly.`,
            automation: action.automation || {},
        },
    };
}
