import { rollExpression, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { hasHealingMaximizationForTarget } from '../../combat/automation/automationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../rules/combat/applyHealing.js';
import { isHealingBlocked, isDeadPlayerHealRefused } from '../../rules/combat/healingBlock.js';
import { removeInfernalWoundOnHeal } from '../../rules/features/infernalWoundService.js';
import { addEntry } from '../../ui/logService.js';


export function rollHealingForAction(auto, playerStats, campaignName, isSelf = false) {
    const formula = auto.healExpression || '';
    if (!formula) return Promise.resolve(null);

    const targetName = isSelf ? playerStats.name : null;
    const maximize = hasHealingMaximizationForTarget(playerStats, targetName, campaignName);
    const result = maximize ? rollExpressionMaximized(formula) : rollExpression(formula);
    if (!result) return Promise.resolve(null);

    const healAmount = result.total;

    getCombatContext(campaignName).then(cs => {
        let targetName;
        if (isSelf) {
            targetName = playerStats.name;
          } else {
            const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
            targetName = target ? target.name : playerStats.name;
         }

         const result = applyHealingToTarget(cs, targetName, healAmount, campaignName);
         if (result) {
              addEntry(campaignName, {
                  type: 'hp_change',
                  targetName,
                  // applyHealingToTarget returns actualHeal (there is no `delta`
                  // key) — the old `result.delta` byte would have logged an
                  // undefined delta. Sign-stamp law (healingRoll.js:88) applies
                  // to this lane too: a heal clamped to 0 at full HP stamps
                  // isHealing:false. (Zero call sites repo-wide — see
                  // healingRoll.test.js header — but the bytes stay law-clean.)
                  delta: result.actualHeal,
                  currentHp: result.newHp,
                  maxHp: result.maxHp,
                  isHealing: result.actualHeal > 0,
                  isUnconscious: false,
              }).catch((e) => { console.error("[healingRoll] Error:", e); });
         }
      });

    return { healAmount, formula, rolls: result.rolls };
}

export function applyHealingDirectly(playerStats, targetName, amount, campaignName, targetMaxHp) {
    const maxHp = targetMaxHp ?? playerStats.hitPoints;

    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;

    if (isHealingBlocked(targetName, campaignName, amount)) {
        return { maxHp, newHp: currentHp, actualHeal: 0 };
    }

    // Dead-target gate (bug-heal-lanes-revive-dead-creatures): this bucket
    // choke writes currentHitPoints directly, so without the gate a heal onto
    // a dead PC credited HP while the terminal isDead latch stayed set — the
    // living-corpse half-state. Refuses with one named healing_refused row.
    if (isDeadPlayerHealRefused(targetName, campaignName, amount)) {
        return { maxHp, newHp: currentHp, actualHeal: 0 };
    }

    const newHp = Math.min(maxHp, currentHp + amount);
    const actualHeal = newHp - currentHp;

    setRuntimeValue(targetName, 'currentHitPoints', newHp, campaignName);

    // MA-0367: any HP restored closes the Infernal Wound + cancels its clock
    // (MA-0016 heal choke point; no-op when unwounded).
    if (actualHeal > 0) {
        removeInfernalWoundOnHeal(targetName, campaignName).catch((e) => { console.error('[healingRoll:infernal-wound-close]', e); });
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    return { maxHp, newHp, actualHeal };
}

export function logHealingToSSE(campaignName, info) {
    const { targetName, sourceName, actualHeal, newHp, maxHp, rollInfo, maximize, healingName, remainingUses, skipPopup, bonusDetails } = info;
    const bonusDetailsArray = bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined;
    addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        sourceName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        // Audit honesty (bug-hoh-negative-heal-stale-snapshot-clamp): the sign
        // of the written delta is the truth — a heal that clamped to zero (or
        // any pathological negative) must never stamp isHealing:true beside an
        // "(Already at full HP)" ability_use row on the same click.
        isHealing: actualHeal > 0,
        isUnconscious: false,
        rollInfo: rollInfo || null,
        maximizeHealingDice: maximize || false,
        bonusDetails: bonusDetailsArray,
      }).catch((e) => { console.error("[healingRoll] Error:", e); });

    if (healingName && !skipPopup) {
        const healDesc = actualHeal > 0
            ? `Regained ${actualHeal} HP`
            : 'Already at full HP';
        const maximizeNote = maximize ? ' (dice maximized by Supreme Healing)' : '';
        const bonusSuffix = bonusDetailsArray
            ? ` plus ${bonusDetailsArray.map(d => `${d.amount} [${d.name}]`).join(', ')}`
            : '';
        const popupText = `${healingName} on ${targetName}: ${rollInfo}${bonusSuffix}${maximizeNote} — ${healDesc}${remainingUses !== undefined ? (remainingUses > 0 ? ` (${remainingUses} use${remainingUses > 1 ? 's' : ''} remaining)` : ' (no uses remaining)') : ''}`;

        window.dispatchEvent(new CustomEvent('healing-popup', {
            detail: {
                targetName,
                sourceName,
                healingName,
                rollInfo: rollInfo || null,
                maximizeHealingDice: maximize || false,
                popupText,
            },
        }));
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}
