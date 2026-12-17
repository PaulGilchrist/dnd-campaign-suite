import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

// Canonical dead detection: PC truth is the runtime store (combatSummary player
// entries are 1/1 placeholders — pitfall 37); monsters carry real HP on the
// combatSummary entry (CLA-303).
export function isCreatureDead(combatSummary, creatureName) {
  const creature = combatSummary?.creatures?.find(c => c.name === creatureName);
  if (!creature) return false;
  if (creature.type === 'player') {
    // HP-consistent corpse (HoUoM collectCorpseTargets precedent): the bucket's
    // currentHitPoints is canonical and DECIDES — a stale isDead latch left by a
    // desynced writer must not invert a positive-HP bucket into a corpse
    // (bug-revivify-stale-isdead-negative-heal: Revivify's `1 - oldHp` delta went
    // negative and a revive drained a living ally). The isDead flag only
    // corroborates when the bucket carries no HP to check against.
    const isDead = getRuntimeValue(creature.name, 'isDead');
    const currentHp = getRuntimeValue(creature.name, 'currentHitPoints');
    if (currentHp != null) return Number(currentHp) <= 0;
    return !!isDead;
  }
  return creature.currentHp != null && Number(creature.currentHp) <= 0;
}

// Heal-seam dead verdict (bug-heal-lanes-revive-dead-creatures, 2026-12-06):
// the healing-specific cut of the canonical isCreatureDead model above.
// Ordinary healing never revives the dead — but "at 0 HP" is not "dead" for
// every creature kind:
//   MONSTER: per the canonical model a monster at 0 HP is DEAD — defeat is
//     terminal (GM 'Clear death state' or a Revivify-class resurrection lane
//     restores it), so a positive heal refuses at the seam (CLA-303 rows).
//   PLAYER: only the terminal isDead latch (third death-save failure, instant
//     death, or a GM mark) is dead-to-healing. A dying or Stable 0-HP PC is
//     RAW-healable — any HP regained wakes them, and applyHealingToTarget's
//     CLA-092 crossing resets the death-save buckets. The HP-consistent belt
//     mirrors isCreatureDead: a positive bucket outranks a stale latch, so a
//     heal never refuses a living ally (bug-revivify-stale-isdead-negative-
//     heal lineage).
// Revive lanes that LEGITIMATELY cross death→life (Revivify) opt out of the
// seam gate via applyHealingToTarget's { reviveAuthorized: true } option;
// Hand of Ultimate Mercy / Revivification own their resurrection writes and
// never route through the heal seam; Spare the Dying stabilizes without
// healing (no positive amount ever reaches the gate).
export function playerHealIsDead(creatureName, campaignName) {
  if (!getRuntimeValue(creatureName, 'isDead', campaignName)) return false;
  const currentHp = getRuntimeValue(creatureName, 'currentHitPoints', campaignName);
  if (currentHp != null && currentHp !== '' && Number.isFinite(Number(currentHp)) && Number(currentHp) > 0) {
    return false;
  }
  return true;
}

export function healTargetIsDead(combatSummary, creatureName, campaignName) {
  const creature = combatSummary?.creatures?.find(c => c.name === creatureName);
  if (!creature) return false;
  if (creature.type === 'player') {
    return playerHealIsDead(creatureName, campaignName);
  }
  return creature.currentHp != null && Number(creature.currentHp) <= 0;
}

// Shared HP ladder for both lanes (the fix#352(a) twin-byte idiom now literally
// shares one implementation): floor at 0, upper clamp only on a KNOWN max
// (Math.min(undefined, n) === NaN once poisoned the summary), then the
// heal-never-drains floor (bug-hoh-negative-heal-stale-snapshot-clamp): a
// POSITIVE delta must never write a lower HP — an upper clamp below the current
// value (a stale row max, e.g. a 1/1 Initiative fan-out placeholder under a
// healed-up bucket, or a GM maxHp edit below current) would otherwise turn a
// heal into a drain and log it as isHealing:true. maxHp 0 is exempt: the
// ??-fallback STRUCT pin (hpModifier.test.js) preserves that impossible-RAW
// lane's bytes.
function clampHpLadder(oldHp, delta, maxHp) {
  let newHp = Math.max(0, oldHp + delta);
  if (maxHp != null) {
    newHp = Math.min(maxHp, newHp);
  }
  if (delta > 0 && maxHp > 0 && newHp < oldHp) {
    newHp = oldHp;
  }
  return newHp;
}

// Player leg of the ladder (extracted to keep modifyHitPoints within the
// complexity budget): resolves oldHp/newHp from runtime truth and either
// DEFERS the write (opt-in CLA-092 seam — value returned as deferredHpWrite
// for the commit owner), performs the historical setRuntimeValue in place, or
// REFUSES a corrupt face (null — the fix#337S twin of the monster leg).
function resolvePlayerHp(creature, delta, maxHp, campaignName, deferWrite) {
  const storedHp = getRuntimeValue(creature.name, 'currentHitPoints');
  const oldHp = Number(storedHp ?? 0);
  const newHp = clampHpLadder(oldHp, delta, maxHp);
  // Validate-first guard (NaN-GATE family idiom, #371 pattern): the player leg
  // read its bucket RAW (`?? 0` only catches null/undefined), so a corrupt
  // currentHitPoints bucket flowed straight into clampHpLadder and re-stamped
  // NaN on the SAME bucket ('abc' + delta is NaN; bounded — no cross-bucket
  // amplification). The MONSTER leg has carried this refusal since fix#337S —
  // this closes the twin-leg asymmetry. Two-operand: `?? 0` keeps absent = 0
  // (zero-is-data pin 'currentHitPoints null defaults oldHp to 0'), so
  // non-finite can ONLY be a corrupt stored bucket, a corrupt delta, or a
  // corrupt maxHp riding the ladder. Finite faces (numeric strings included —
  // Number() coerces them; finiteness checked, not typeof) are untouched.
  // Refuse loudly naming the defect; ZERO writes, no dispatch, no log row.
  if (!Number.isFinite(oldHp) || !Number.isFinite(newHp)) {
    console.error(`modifyHitPoints: non-finite HP for ${creature.name} (currentHitPoints=${String(storedHp)}, delta=${String(delta)}, maxHp=${String(maxHp)}) — refused, no write, no dispatch`);
    return null;
  }
  if (deferWrite) {
    return { oldHp, newHp, deferredHpWrite: newHp };
  }
  setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);
  return { oldHp, newHp, deferredHpWrite: null };
}

// options (all opt-in — every existing caller/shape stays byte-identical):
//   deferPlayerHpWrite: the player leg SKIPS its setRuntimeValue('currentHitPoints')
//     and instead carries the resolved value on the result as `deferredHpWrite`
//     (also suppressing the 'combat-summary-updated' dispatch — the commit owner
//     dispatches AFTER writing, preserving write-before-event order). Used ONLY by
//     applyHealingToTarget's choke so a revive (oldHp<=0 -> newHp>0) can fold the
//     HP + death-state reset into ONE setRuntimeBatch POST (CLA-092 write-batching,
//     handOfUltimateMercy/CharHitPoints one-POST idiom) instead of HP-POST + three
//     sequential reset-POSTs (4 SSE echoes -> 1).
export function modifyHitPoints(combatSummary, targetName, delta, campaignName, options = {}) {
  if (!combatSummary || !combatSummary.creatures) {
    return null;
  }

  const creature = combatSummary.creatures.find(c => c.name === targetName);
  if (!creature) {
    return null;
  }

  const isPlayer = creature.type === 'player';
  const maxHp = isPlayer
    ? (getRuntimeValue(creature.name, 'hitPoints') ?? creature.maxHp)
    : creature.maxHp;

  let oldHp, newHp;
  let deferredHpWrite = null;
  if (isPlayer) {
    // Corrupt-face refusal (fix#337S twin): the leg's own console.error already
    // fired; propagate its null so NO write, NO dispatch, and the NaN never
    // rides the result (applyHealingToTarget's `if (!result) return null`).
    const resolved = resolvePlayerHp(creature, delta, maxHp, campaignName, options.deferPlayerHpWrite);
    if (!resolved) return null;
    ({ oldHp, newHp, deferredHpWrite } = resolved);
  } else {
    // fix#352(a): twin-byte parity with the player leg — '?? 0' (absent HP is a
    // zero: this file's zero-is-data stance, the pin at hpModifier.test.js
    // 'currentHitPoints null defaults oldHp to 0') and the shared clampHpLadder
    // (upper clamp only on a known max, heal-never-drains floor).
    // Non-finite HP (NaN delta, non-numeric currentHp on the entry) is
    // LOUD-refused with ZERO write and ZERO dispatch — NaN never lands on
    // combatSummary.currentHp and never rides the event (fix#337S stamp).
    oldHp = creature.currentHp ?? 0;
    newHp = clampHpLadder(oldHp, delta, maxHp);
    if (!Number.isFinite(oldHp) || !Number.isFinite(newHp)) {
      console.error(`modifyHitPoints: non-finite HP for ${creature.name} (currentHp=${String(creature.currentHp)}, delta=${String(delta)}, maxHp=${String(maxHp)}) — refused, no write, no dispatch`);
      return null;
    }
    creature.currentHp = newHp;
  }

  const actualDelta = newHp - oldHp;

  // Deferred lane: the commit owner (applyHealingToTarget) dispatches once the
  // write has landed, so listeners never read a stale currentHitPoints.
  if (actualDelta !== 0 && deferredHpWrite === null) {
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
  }

  const result = { oldHp, newHp, delta: actualDelta, isPlayer, creature, maxHp };
  // Only present on the opt-in defer lane (hpModifier.test.js toStrictEqual
  // pins keep the default result shape byte-identical for every other caller).
  if (deferredHpWrite !== null) {
    result.deferredHpWrite = deferredHpWrite;
  }
  return result;
}
