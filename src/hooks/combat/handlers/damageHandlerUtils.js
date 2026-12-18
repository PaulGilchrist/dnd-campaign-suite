// Shared helpers for the damage handlers in this directory.
import { applyMinDamageAdjustment } from '../loggedDiceRollUtils.js';
import { hasGreatWeaponFighting, applyGreatWeaponFightingToDamage } from '../../../services/combat/automation/automationService.js';
import { getRuntimeValue } from '../../runtime/useRuntimeState.js';

export function findTargetByContext(combatSummary, context) {
    return combatSummary?.creatures?.find(c => c.name === context?.targetName) || null;
}

export function resolveTargetMaxHp(target) {
    return target?.type === 'player' ? (getRuntimeValue(target.name, 'hitPoints') ?? 0) : target?.maxHp ?? 0;
}

// Fleet consumption contract (fixpass#463 fleet idiom — HurlThroughHellModal.jsx
// landed this same shape): an INTERCEPTED result carries the applied damage under
// damageDealt — applyDamage.js:852 stamps it on EVERY intercept row — while every
// other result stamps finalDamage (buildDamageResult), including a legitimate
// engine-resolved 0 (immunity/resistance floor), which stays the number 0.
// A null/absent applyResult means NO damage was applied: the engine's null
// contract (applyDamage.js:1287 no board / :1288 unusable raw / :1290 target not
// on the board / :1324 HP-leg refusal) or a caller-side null (no target row,
// handlePlainDamage.js:1317/:200). Return honest null + log loudly — the old
// `?? 0` tails fabricated a resolved "0 damage" verdict the engine never
// rendered, indistinguishable from a real immunity 0, and the intercepted leg's
// unguarded read would have thrown on a null result.
export function resolveAppliedDamage(applyResult, isIntercepted) {
    if (applyResult == null) {
        console.error('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        return null;
    }
    if (isIntercepted) return applyResult.damageDealt;
    return applyResult.finalDamage;
}

// Temp-HP absorb disclosure (2026-11-30 temp-HP-absorb-copy backlog): every
// applyDamageToTarget frame carries tempHpAbsorb { absorbed, before, after }
// when temporary HP ate part of that leg (null otherwise). Combined-row lanes
// (primary + secondary legs sharing ONE hp_change row) merge their frames in
// APPLICATION ORDER: absorbed sums, before comes from the first absorbing
// frame, after from the last. Returns null when nothing was absorbed — the
// legacy row bytes stay untouched.
export function mergeTempHpAbsorb(framesInApplyOrder) {
    const parts = framesInApplyOrder.filter(f => f && f.absorbed > 0);
    if (parts.length === 0) return null;
    return {
        absorbed: parts.reduce((sum, f) => sum + f.absorbed, 0),
        before: parts[0].before,
        after: parts[parts.length - 1].after,
    };
}

export function getHpThreshold({ oldHp, newHp, maxHp, deadHp = newHp }) {
    const wasAlive = oldHp > 0;
    const isDead = deadHp <= 0;
    const wasBloodied = oldHp > 0 && oldHp <= Math.floor(maxHp / 2);
    const isBloodied = newHp > 0 && newHp <= Math.floor(maxHp / 2);
    if (!wasAlive && isDead) return 'dead';
    if (!wasBloodied && isBloodied) return 'bloodied';
    if (wasBloodied && !isBloodied && newHp > 0) return 'recovering';
    return undefined;
}

export function assignSecondaryFields(dest, secondaryResult, suffixes) {
    if (!secondaryResult) return;
    for (const suffix of suffixes) {
        dest['secondary' + suffix] = secondaryResult[suffix[0].toLowerCase() + suffix.slice(1)];
    }
}

// Great Weapon Fighting: re-roll 1s/2s on secondary damage dice and re-apply
// the damage minimum. Returns the adjusted secondary total.
export function computeGwfAdjustedSecondaryTotal(secondaryRollResult, playerStats, secondaryDamageType) {
    const secondaryTotal = applyMinDamageAdjustment(secondaryRollResult.total, secondaryRollResult.rolls, playerStats, secondaryDamageType);
    if (!hasGreatWeaponFighting(playerStats)) return secondaryTotal;
    const gwfSecondaryRolls = applyGreatWeaponFightingToDamage(secondaryRollResult.rolls, playerStats);
    const hasSecondaryChanges = gwfSecondaryRolls.some((r, i) => r !== secondaryRollResult.rolls[i]);
    if (!hasSecondaryChanges) return secondaryTotal;
    const gwfSecondaryTotal = gwfSecondaryRolls.reduce((sum, r) => sum + r, 0) + secondaryRollResult.modifier;
    return applyMinDamageAdjustment(gwfSecondaryTotal, gwfSecondaryRolls, playerStats, secondaryDamageType);
}

function buildDamageBreakdownEntry(applyResult, damageType, amount) {
    return {
        damageType,
        amount,
        resisted: applyResult?.resistanceDetails?.some(rd => rd.status === 'resistant') ?? false,
        status: applyResult?.resistanceDetails?.[0]?.status || null,
    };
}

// Array twin: the resistance entry plus, when a feat damage-reduction
// (e.g. Heavy Armor Master) fired inside applyDamage, a sibling entry shaped
// like the resistance entries with status 'reduced'. It re-uses the amount
// convention (POST-reduction value) and adds reducedFrom/reducedBy so the
// hp_change row explains the shrink end-to-end. Non-reduced hits return the
// exact single-entry array the old callers built inline.
export function buildDamageBreakdownEntries(applyResult, damageType, amount) {
    const entries = [buildDamageBreakdownEntry(applyResult, damageType, amount)];
    const fr = applyResult?.featureReduction;
    if (fr && fr.reducedBy > 0) {
        entries.push({
            damageType: fr.damageType || damageType,
            amount: fr.amount,
            resisted: false,
            status: 'reduced',
            source: fr.source,
            reducedFrom: fr.reducedFrom,
            reducedBy: fr.reducedBy,
        });
    }
    return entries;
}
