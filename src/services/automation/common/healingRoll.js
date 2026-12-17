import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { isHealingBlocked, isDeadPlayerHealRefused } from '../../rules/combat/healingBlock.js';
import { removeInfernalWoundOnHeal } from '../../rules/features/infernalWoundService.js';
import { addEntry } from '../../ui/logService.js';

export function applyHealingDirectly(playerStats, targetName, amount, campaignName, targetMaxHp) {
    const maxHp = targetMaxHp ?? playerStats.hitPoints;

    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a corrupt
    // currentHitPoints bucket coerces to NaN through the stored-truth selector above
    // (it only catches null/''); the UNCONDITIONAL commit below (Math.min(maxHp,
    // NaN + amount) RETURNS NaN) would write NaN back to the bucket — and an Infinity
    // face would silently self-heal to maxHp. Two-operand: the absent/'' face
    // legitimately falls back to maxHp (the thin-bucket shape), so only a PRESENT
    // non-finite bucket refuses. Refuse loudly naming the defect, the blocked-leg
    // shape ({ maxHp, newHp, actualHeal: 0 } — callers' `actualHeal > 0` gates fail
    // closed), ZERO writes, no W13=A refusal row. Finite faces (numeric strings
    // included) are untouched — this checks finiteness, not typeof.
    if (storedHp != null && storedHp !== '' && !Number.isFinite(Number(storedHp))) {
        console.error('[healingRoll] Refusing heal — stored currentHitPoints bucket is not a finite number:', targetName, storedHp);
        return { maxHp, newHp: currentHp, actualHeal: 0 };
    }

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
