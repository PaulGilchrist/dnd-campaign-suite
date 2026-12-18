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

// PC combatSummary entries are 1/1 placeholders (campaign-select re-seed); player max HP
// truth is the runtime 'hitPoints' key — mirror MassHealModal.jsx / hpModifier.js.
// No-fallback law (fixpass#473 census adjudication — the SIXTH landing of the
// #378/#397 tail idiom; byte-twin of regenerateHandler.js resolveRegenerateMaxHp #473
// and massHealHandler.js resolveTargetMaxHp CLA-055): when the target carries no max
// ANYWHERE (no runtime bucket, no row max) the resolver returns undefined and
// healCubeTarget's validate-first guard refuses loudly. The retired tails —
// `Number(playerStats.hitPoints) || (creature ? ... : 0)` (player leg) and the
// `Number(creature.maxHp) || 0` coercion (monster leg) — fabricated a FINITE ceiling
// for a bucket-less/corrupt row: the caster's own HP frame became the target's max
// (the #397 healer-frame shape exactly — FINITE, so the #361 finite guard PASSED it →
// finite-but-wrong clamped writes + lying hp_change rows stamped with the caster's HP),
// or a 0-ceiling delta-0 log row. The raw row-max faces (creature.maxHp — the
// canonical monsters.json bake / the CLA-055 player placeholder) are the
// adjudicated-correct legs and stay; only the tails are deleted. playerStats is no
// longer read by this resolver at all (signature drops it — prayerOfHealingService
// #1393 precedent).
function resolveCubeTargetMaxHp(creature, targetName, campaignName) {
    if (creature && creature.type !== 'player') return creature.maxHp || undefined;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '') return Number(storedMax);
    return (creature && creature.maxHp) || undefined;
}

function resolveCubeTargetCurrentHp(creature, targetName, maxHp, campaignName) {
    if (creature && creature.type !== 'player') return creature.currentHp ?? maxHp;
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    return storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;
}

async function healCubeTarget({ combatSummary, campaignName, featureName, playerName, targetName, userAmount, remainingPool }) {
    const amount = Number(userAmount) || 0;
    if (amount <= 0) return null;

    const creatures = combatSummary && combatSummary.creatures ? combatSummary.creatures : [];
    const creature = creatures.find(c => c.name === targetName);
    const maxHp = resolveCubeTargetMaxHp(creature, targetName, campaignName);
    // No-fallback law validate-first guard (fixpass#473 census — the SIXTH landing
    // of the #378/#397 idiom; byte-twin of regenerateHandler.js #473 /
    // massHealSpellFactory.js #470 / massHealHandler.js CLA-055): the retired
    // playerStats.hitPoints tail resolved a bucket-less/corrupt row to the CASTER's
    // frame — FINITE, so the #361 guard passed it (the #397 shape). The resolver now
    // returns undefined when the target carries no max ANYWHERE; this guard refuses
    // loudly — ZERO writes for this target (null is this function's own inert-skip
    // refusal, the caller `continue`s; the closing popup reports the healed targets
    // honestly). Undefined (no row max, no runtime bucket) and corrupt values ('abc'
    // survives the resolver legs, the Number() kills it; an INFINITE stored max makes
    // missingHp Infinity so a real uncapped heal fired) all refuse; numeric-string
    // bucket faces pass (finiteness of the VALUE, not typeof). Max face ONLY — do
    // NOT re-touch consumeUse's #361 uses guard.
    if (!Number.isFinite(Number(maxHp))) {
        console.error(`[clockworkCavalcade] refusing cube heal of ${targetName} — unresolvable target maxHp (runtime 'hitPoints'=${JSON.stringify(getRuntimeValue(targetName, 'hitPoints', campaignName))}, no combatSummary row max). No clamp, no write, no log row.`);
        return null;
    }
    const currentHp = resolveCubeTargetCurrentHp(creature, targetName, maxHp, campaignName);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom — the
    // landed lane guard, currentHp face only since the max face moved into its own
    // dedicated guard above): the ceiling is pre-validated finite and the resolver's
    // default legs fall back to it, so a non-finite currentHp can ONLY be a corrupt
    // stored currentHitPoints bucket — pre-fix the NaN still flowed UNGATED into the
    // hp_change log row + the returned healAmount → totalHealed. Refuse loudly,
    // ZERO writes for this target. Finiteness, not typeof.
    if (!Number.isFinite(currentHp)) {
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

    const distributionEntries = Object.entries(distribution || {});

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the use spend gates on
    // a NON-EMPTY distribution slice — an empty confirm consumes no use and
    // restores no Sorcery Point (pre-fix it spent a use and healed nothing).
    // The ability_use row + popup stay unconditional (#466
    // honest-event-record).
    let spentSP = 0;
    if (distributionEntries.length > 0) {
        const consumed = await consumeUse(action, playerStats, campaignName);
        if (!consumed.ok) return notConsumedPopup(action, consumed.reason);
        spentSP = consumed.spentSP;
    }

    const combatSummary = await getCombatContext(campaignName);
    const results = [];
    let remainingPool = totalPool;

    for (const [targetName, userAmount] of distributionEntries) {
        const healed = await healCubeTarget({ combatSummary, campaignName, featureName, playerName, targetName, userAmount, remainingPool });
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
        description: `${playerName} used ${featureName} (Heal), restoring ${totalHealed} HP across ${results.length} creature(s): ${targetList}${spentSP > 0 ? ` (${spentSP} SP spent to restore the use)` : ''}.`,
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

    // FT-046 slice-then-gate idiom (owner ruling 2026-12-17; siblings
    // confirmEncouragingSong / confirmPsychicWhispers): the use spend gates on
    // a NON-EMPTY target slice — a zero-target confirm consumes no use and
    // restores no Sorcery Point (pre-fix the spend ran BEFORE the target list
    // was read, so an empty selection burned the use for nothing). The
    // ability_use row + popup stay unconditional (#466 honest-event-record).
    const targets = Array.isArray(selectedTargets) ? selectedTargets : [];
    let spentSP = 0;
    if (targets.length > 0) {
        const consumed = await consumeUse(action, playerStats, campaignName);
        if (!consumed.ok) return notConsumedPopup(action, consumed.reason);
        spentSP = consumed.spentSP;
    }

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
        description: `${playerName} used ${featureName} (Dispel) on ${targets.length} creature(s), ending ${effectCount} spell effect(s) of level 6 or lower.${spentSP > 0 ? ` (${spentSP} SP spent to restore the use)` : ''}`,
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
