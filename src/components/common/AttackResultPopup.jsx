import { useCallback, useState, useRef } from 'react';
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../services/ui/logService.js';
import Popup from './popup.jsx';
import DiceRollResult from '../char-sheet/DiceRollResult.jsx';
import { resolveMissManeuverStandalone } from '../char-sheet/useAttackDamageResolution.js';
import { boonOfCombatProwessLocked } from '../../services/rules/features/boonOfCombatProwess.js';

function resolveInspirationUses(raw) {
  if (typeof raw === 'object' && raw !== null) return raw.current;
  return raw != null ? Number(raw) : 0;
}

function buildBiDefenseDescription({ attackerName, targetName, dieValue, newAc, attackTotal, willMiss }) {
  return willMiss
    ? `${attackerName || 'The attacker'}'s attack missed! ${targetName} used Combat Inspiration - Defense, rolling ${dieValue} to boost AC to ${newAc}. Attack total (${attackTotal}) < new AC (${newAc}).`
    : `${targetName} used Combat Inspiration - Defense, rolling ${dieValue} to boost AC to ${newAc}, but the attack still hits (${attackTotal} >= ${newAc}).`;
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
      const currentUses = resolveInspirationUses(getRuntimeValue(targetName, 'bardicInspirationUses', campaignName));
      if (currentUses > 0) {
        await setRuntimeValue(targetName, 'bardicInspirationUses', currentUses - 1, campaignName);
      }
    }
    if (willMiss && setPopupHtml) {
      setPopupHtml({ ...popupHtml, hit: false, isAutoMiss: true });
    }
    const attackTotal = (popupHtml?.rolls?.[0] || 0) + (popupHtml?.bonus || 0);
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
  // precedent (CharSheet.handlers.js persistConvertedAttackHit "apply damage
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
