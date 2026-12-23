import { useCallback, useState, useRef } from 'react';
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../services/ui/logService.js';
import Popup from './popup.jsx';
import DiceRollResult from '../char-sheet/DiceRollResult.jsx';
import { resolveMissManeuverStandalone } from '../char-sheet/useAttackDamageResolution.js';
import { boonOfCombatProwessLocked } from '../../services/rules/features/boonOfCombatProwess.js';
import { computeFinalRoll } from '../char-sheet/DiceRollResult.computed.js';

// S284 (BI-defense popup spend convergence): the runtime bucket is the live
// truth and stored ALWAYS wins — an exhausted 0 stays 0 (never fabricates).
// An UNSEEDED bucket is a legitimate state (mid-session-add character / LR-
// null refill, #1317), so the fallback rides the gate-stamped uses face
// (hitResolution applyBardicInspirationDefense — the same face its offer
// consumed, incl. the _trackedResources mirror) through popupHtml: the
// darkOnesLuck twin shape (DiceRollResult:685 — stored ?? tracked ?? 0).
// Neither face present → 0: the >0 gate at the spend site refuses — the
// never-stored falsifier stands.
function resolveInspirationUses(raw, gateUses) {
  if (typeof raw === 'object' && raw !== null) return raw.current;
  return Number(raw ?? gateUses ?? 0);
}

// #763 follow-on (BI-defense log face — owner ruling 2026-12-19, the twin of
// the #788 Q3 fix 2 that landed for the precision-conversion face): the log's
// attack total reads the MODE-SELECTED d20 — the face the popup displays and
// recomputes (computeFinalRoll: advantage → higher, disadvantage → lower,
// normal → first), not rolls[0]: the producer stamps BOTH raw dice under
// advantage/disadvantage (buildPopupData — rolls: [r1, r2]) and rolls[0] can
// be the discarded one. The #33b no-fabrication gate applies to the LOG face:
// it keys on the raw die(s) the mode reads (computeFinalRoll's `|| 0` would
// launder a missing die into a fabricated 0) plus the bonus; a popup with no
// honest die/bonus logs the defense WITHOUT an attack total — never a
// fabricated "(0 + 0)" arithmetic. The Lucky-reroll shape stamps a single
// die, which IS the selected face in any mode — the #827 template law
// (CharSheet.handlers.js resolvePopupLogFace): normalized to 'normal' so the
// rerolled face never rides a two-die min/max (under disadvantage
// computeFinalRoll's `|| 0` would fabricate a 0 for the absent second die —
// reachable: the halfling roll_equals_1 auto-reroll fires while forcedMode
// stays 'disadvantage'). The raw-finiteness gate below stays load-bearing:
// it refuses, never launders.
function resolveBiDefenseAttackTotal(popupHtml) {
  const safeRolls = Array.isArray(popupHtml.rolls) ? popupHtml.rolls : [];
  const mode = popupHtml.luckyRerolled ? 'normal' : (popupHtml.forcedMode || 'normal');
  const twoDieMode = mode === 'advantage' || mode === 'disadvantage';
  const readDice = twoDieMode ? [safeRolls[0], safeRolls[1]] : [safeRolls[0]];
  if (!(readDice.every(Number.isFinite) && Number.isFinite(popupHtml.bonus))) {
    console.error(`[BI Defense] AttackResultPopup: popup carries no numeric d20/bonus (rolls: ${JSON.stringify(popupHtml.rolls)}, bonus: ${JSON.stringify(popupHtml.bonus)}) — attack total omitted from the log`);
    return null;
  }
  return computeFinalRoll(mode, safeRolls) + popupHtml.bonus;
}

// attackTotal is the honest mode-selected total (die + bonus) from
// resolveBiDefenseAttackTotal, or null when the popup carries no numeric
// die/bonus — the #33b no-fabrication shape for the log face: the defense is
// still logged (it happened), but the arithmetic clause is omitted rather
// than invented.
function buildBiDefenseDescription({ attackerName, targetName, dieValue, newAc, attackTotal, willMiss }) {
  if (willMiss) {
    const totalNote = attackTotal == null ? '' : ` Attack total (${attackTotal}) < new AC (${newAc}).`;
    return `${attackerName || 'The attacker'}'s attack missed! ${targetName} used Combat Inspiration - Defense, rolling ${dieValue} to boost AC to ${newAc}.${totalNote}`;
  }
  const totalNote = attackTotal == null ? '' : ` (${attackTotal} >= ${newAc})`;
  return `${targetName} used Combat Inspiration - Defense, rolling ${dieValue} to boost AC to ${newAc}, but the attack still hits${totalNote}.`;
}

function DiceRollPopupContent({ popupHtml, playerStats, missToHitApplied, boonUsed, onDone, onStrokeOfLuck, onBardicInspirationDefense, ...callbacks }) {
  return (
    <DiceRollResult
      {...popupHtml}
      hit={missToHitApplied || popupHtml?.hit}
      missToHitApplied={missToHitApplied}
      autoDamage={popupHtml?.autoDamage}
      playerStats={playerStats}
      onBardicInspirationDefense={popupHtml?.bardicInspirationDefense ? onBardicInspirationDefense : undefined}
      onDone={popupHtml?.autoDamage ? onDone : undefined}
      onStrokeOfLuck={popupHtml?.strokeOfLuck || (popupHtml?.autoRerollForAttack && !missToHitApplied && !boonUsed) ? onStrokeOfLuck : undefined}
      {...callbacks}
    />
  );
}

function AttackResultPopup({ popupHtml, onClose, campaignName, attackerName, playerStats, setPopupHtml, onBeforeBiDefense, onAfterBiDefense, onStrokeOfLuck, ...callbacks }) {
  const [missToHitApplied, setMissToHitApplied] = useState(false);
  // bug-stroke-of-luck-natural-20-no-crit-damage: a 2024 Stroke of Luck press
  // turns the d20 face into a 20 — on an attack roll that is a natural 20, so
  // the Done dispatch must arm crits on the SAME isCrit channel a genuine
  // nat-20 uses. The Boon twin ("hit instead", never a 20) and check/save
  // conversions never set this.
  const [strokeNat20Applied, setStrokeNat20Applied] = useState(false);
  const hasBoonBeenUsedRef = useRef(false);

  // FT-007: round-latch consult (campaignName threaded) — the boon re-arms
  // at the start of the holder's next turn, not only on a new combat.
  if (popupHtml?.autoRerollForAttack && attackerName) {
    hasBoonBeenUsedRef.current = boonOfCombatProwessLocked(attackerName, campaignName);
  }

  const handleDone = useCallback((computedHit, chosenDamageType) => {
    const actualHit = computedHit !== undefined ? computedHit : (missToHitApplied || popupHtml?.hit);
    if (popupHtml?.autoDamage && actualHit) {
      const autoDamage = chosenDamageType
        ? { ...popupHtml.autoDamage, damageType: chosenDamageType }
        : popupHtml.autoDamage;
      window.dispatchEvent(new CustomEvent('dice-roll-done', {
        // strokeNat20Applied first so a popup that never knew crits keeps
        // dispatching isCrit:undefined byte-identically (close-behavior/
        // MA-1363 pins); the stroke-converted face wins with true.
        detail: { autoDamage, isCrit: strokeNat20Applied || popupHtml.isCrit, hit: true },
      }));
    }
    if (onClose) onClose();
  }, [popupHtml, onClose, missToHitApplied, strokeNat20Applied]);

  const handleMissToHit = useCallback((featureKey) => {
    if (!popupHtml || missToHitApplied || (featureKey === 'boonOfCombatProwess' && hasBoonBeenUsedRef.current)) return;
    setMissToHitApplied(true);
    if (featureKey === 'strokeOfLuck' && popupHtml?.rollType === 'attack' && playerStats?.rules === '2024') {
      setStrokeNat20Applied(true);
    }
    if (onStrokeOfLuck) onStrokeOfLuck(featureKey);
  }, [popupHtml, missToHitApplied, onStrokeOfLuck, playerStats]);

  const handleBardicInspirationDefense = useCallback(async (dieValue, dieSize, newAc, willMiss) => {
    if (!popupHtml) return;
    const targetName = popupHtml.bardicInspirationDefenseTargetName;
    if (!targetName) {
      console.error('[BI Defense] AttackResultPopup: No targetName in popupHtml');
      return;
    }
    if (onBeforeBiDefense) {
      await onBeforeBiDefense({ dieValue, dieSize, newAc, willMiss, targetName });
    }
    const grantedBy = getRuntimeValue(targetName, 'bardicInspirationGrantedBy', campaignName);
    if (grantedBy !== targetName) {
      const currentUses = resolveInspirationUses(getRuntimeValue(targetName, 'bardicInspirationUses', campaignName), popupHtml.bardicInspirationDefenseUses);
      if (currentUses > 0) {
        await setRuntimeValue(targetName, 'bardicInspirationUses', currentUses - 1, campaignName);
      }
    }
    if (willMiss && setPopupHtml) {
      setPopupHtml({ ...popupHtml, hit: false, isAutoMiss: true });
    }
    const attackTotal = resolveBiDefenseAttackTotal(popupHtml);
    try {
      await logService.addEntry(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Combat Inspiration - Defense',
        description: buildBiDefenseDescription({ attackerName, targetName, dieValue, newAc, attackTotal, willMiss }),
        biDieRoll: dieValue,
        timestamp: Date.now(),
      });
    } catch (e) {
      console.error('[BI Defense] AttackResultPopup: Failed to log entry:', e);
    }
    await setRuntimeValue(targetName, 'bardicInspirationDie', null, campaignName);
    await setRuntimeValue(targetName, 'bardicInspirationCombatOptions', null, campaignName);
    await setRuntimeValue(targetName, 'bardicInspirationGrantedBy', null, campaignName);
    if (onAfterBiDefense) {
      await onAfterBiDefense({ dieValue, dieSize, newAc, willMiss, targetName });
    }
  }, [popupHtml, campaignName, attackerName, setPopupHtml, onBeforeBiDefense, onAfterBiDefense]);

  // PP103 (owner ruling 2026-12-17 — REVIVE): the popup-inline miss-maneuver
  // adjudication (the ruling's (b) shape) — the miss popup's offer button
  // (DiceRollResult FeatureTriggerButtons) commits through here: the standalone
  // seam rolls + expends the superiority die through the real executor,
  // adjudicates the conversion on THIS popup's dice (PP102 die-state gate —
  // never a re-rolled face), and updates the popup in place. A standing miss
  // stays a miss; a converted hit (honest arithmetic vs the popup's
  // authoritative AC) flips the popup to HIT, where the existing Done-commit
  // lane applies damage — the Stroke of Luck / Boon of Combat Prowess
  // precedent (persistConvertedAttackHit.js "apply damage
  // AS A HIT"). Self-contained like the BI Defense lane above: the component
  // owns the bookkeeping callback, the host wires nothing new.
  const handleMissManeuver = useCallback(async (maneuver) => {
    await resolveMissManeuverStandalone({ maneuver, popupHtml, playerStats, campaignName, setPopupHtml });
  }, [popupHtml, playerStats, campaignName, setPopupHtml]);

  const showsOwnDone = typeof popupHtml === 'object' && !!popupHtml?.autoDamage && !popupHtml?.isAutoMiss && (missToHitApplied || !!popupHtml?.hit);

  // Staged-damage guard (2026-11-11 improve hit-popup-backdrop-void-guard,
  // dismissal law threaded 2026-11-16): while a HIT popup stages Done-gated
  // damage, the shared Popup is marked dismissable={false} — its backdrop and
  // Escape stay inert and the footer Done is suppressed, so Done (apply) and
  // this Cancel (honest attack_cancelled log row, zero damage) are the ONLY
  // exits — a stray click or key can never silently void the staged damage.
  // Cancel closes without dispatching dice-roll-done. Every OTHER face (string
  // refusals, plain roll results, misses — nothing pending) rides the shared
  // modal-family law: Escape/pure-backdrop route to onClose, exactly the same
  // close-only handler its footer Done already uses.
  const handleCancelStagedDamage = useCallback(() => {
    const autoDamage = popupHtml?.autoDamage;
    const attackName = autoDamage?.name || popupHtml?.name || 'attack';
    const targetNote = autoDamage?.targetName ? ` against ${autoDamage.targetName}` : '';
    const attacker = attackerName || autoDamage?.source || 'The attacker';
    logService.addEntry(campaignName, {
      type: 'automation',
      automationType: 'attack_cancelled',
      reason: 'staged_damage_cancelled',
      characterName: attacker,
      abilityName: attackName,
      description: `${attacker} cancelled ${attackName}${targetNote} after the hit roll — staged damage voided, no damage applied.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[AttackResultPopup] attack_cancelled log failed:', e); });
    // Extra Attack chain: cancelling staged damage leaves the rest of the
    // Attack action unused — the chain watcher (useExtraAttackChain) drops
    // the queued swings. Sibling of the Done `dice-roll-done` dispatch.
    window.dispatchEvent(new CustomEvent('attack-staged-cancelled', {
        detail: { characterName: attacker, attackName },
    }));
    if (onClose) onClose();
  }, [popupHtml, campaignName, attackerName, onClose]);

  return (
    <Popup onClickOrKeyDown={onClose} showCloseButton={!showsOwnDone} dismissable={!showsOwnDone}>
      {typeof popupHtml === 'string' ? (
        <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(popupHtml) }} />
      ) : (
        <DiceRollPopupContent
          popupHtml={popupHtml}
          playerStats={playerStats}
          missToHitApplied={missToHitApplied}
          boonUsed={hasBoonBeenUsedRef.current}
          onDone={handleDone}
          onStrokeOfLuck={handleMissToHit}
          onBardicInspirationDefense={handleBardicInspirationDefense}
          onMissManeuver={handleMissManeuver}
          {...callbacks}
        />
      )}
      {showsOwnDone && (
        <div className="popup-close-row">
          <button type="button" className="popup-close-btn" onClick={handleCancelStagedDamage}>Cancel attack</button>
        </div>
      )}
    </Popup>
  );
}

export default AttackResultPopup;
