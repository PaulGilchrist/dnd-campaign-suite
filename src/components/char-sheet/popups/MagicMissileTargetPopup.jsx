import { useState, useEffect, useCallback, useRef } from 'react';
import './MagicMissileTargetPopup.css';
// Shared blocked-copy vocabulary (.resource-pool-blocked) — the same content
// CSS the ResourcePoolModal family re-uses (MoonlightStepResourceModal and
// WildCompanionModal import it directly rather than duplicate it).
import '../modals/ResourcePoolModal.css';
import { getCastBlockReason } from '../../../services/rules/spells/spellCastService/execution/blockChecks.js';
import { useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// Payment-leaf availability mirror (consumeBaseSlot :1037-1039 /
// consumeUpcastSlot :987-988 — identical arithmetic in BOTH rulesets, the key
// naming spell_slots_level_N is shared): an absent bucket falls back to the
// derived max. A caster-less mount is ungated (legacy seam face unchanged).
// Module helper keeps the picker under the complexity cap.
function computeSlotsDepleted({ casterName, slotEcho, playerStats, effectiveLevel }) {
  if (!casterName) return false;
  const slotKey = `spell_slots_level_${effectiveLevel}`;
  const max = (playerStats.spellAbilities && playerStats.spellAbilities[slotKey]) || 0;
  const available = slotEcho != null ? Number(slotEcho) : max;
  return available <= 0;
}

// Slot-echo depletion face (backlog 2026-12-04 run AK): a concurrent tab
// draining the payable tier mid-dwell must flip the CTA and say why, with the
// same honest copy style as the ResourcePoolModal blocked faces. Side-effect-
// free: this is a mirror of the consumeBaseSlot/consumeUpcastSlot availability
// arithmetic (stored ?? spellAbilities max), never a second writer.
function SlotDepletedNote({ depleted, level }) {
  if (!depleted) return null;
  return (
    <p className="resource-pool-blocked" data-testid="mm-slots-depleted">
      You have no level {level} spell slots remaining.
    </p>
  );
}

// SP-005 unpaid-commit refusal face (bug-magic-missile-dart-confirm-commits-
// unpaid-at-zero-slots): the confirm lane pays HERE (CLA-389), so a slot
// drained by a concurrent tab mid-dwell comes back from onConfirm as a refusal
// string (pending stays armed — the popup remains open for re-selection or
// Cancel). Rendered with the same sp-note blocked-copy vocabulary as the ward
// warning; a module component (not an inline &&) keeps the picker under the
// complexity cap. The tail is RESOURCE-NEUTRAL by owner ruling (#49 — the
// Class-C extension of B6-1, whose shared tail in CreatureSelectionModal
// UnpaidRefusalNote must never name slots or "cast"): this host keeps its own
// "Cancel" dismiss verb (the B6-1 shape kept its own "Skip") and rides the
// generic "try again once the resource is available" clause.
function UnpaidRefusalNote({ refusal }) {
  if (!refusal) return null;
  return (
    <p className="sp-note sp-note-danger" role="alert" data-testid="mm-unpaid-refusal">
      <i className="fa-solid fa-triangle-exclamation"></i>{' '}
      {refusal} Nothing was spent — Cancel, or try again once the resource is available.
    </p>
  );
}

// Committed-latch note (fixpass#518, the #510–#512 latch family — ShieldBash-
// ChoiceModal :140-144 committed-note shape): the confirm dispatch is in
// flight (the host awaits prepareSpellCast) and the CTA is inert — this note
// is the honest reason. A module component (not an inline &&) keeps the
// picker under the complexity cap.
function CommittedVolleyNote({ dispatched }) {
  if (!dispatched) return null;
  return (
    <p className="sp-note" data-testid="mm-committed">
      Casting — this volley is already committed.
    </p>
  );
}

// Catch-release error face (fixpass#518, ShieldBashChoiceModal :112 /
// AttackRiderModal :336-340 family shape): the host's confirm REJECTED —
// nothing committed on this leg, the latch released, the face retries.
function ConfirmErrorNote({ error }) {
  if (!error) return null;
  return (
    <p className="sp-note sp-note-danger" role="alert" data-testid="mm-confirm-error">
      <i className="fa-solid fa-triangle-exclamation"></i> {error}
    </p>
  );
}

// Spell brief (name fallback + plural copy) lifted to a module component so
// the picker body stays under the complexity cap.
function MissileBlurb({ spell, totalMissiles, missileDamage }) {
  return (
    <>
      <p className="metamagic-spell-name">
        <strong>{spell?.name || 'Spell'}</strong> — {totalMissiles} Missile{totalMissiles !== 1 ? 's' : ''} to Assign
      </p>
      <p>
        Each missile deals <strong>{missileDamage}</strong> Force damage. Assign all {totalMissiles} missile{totalMissiles !== 1 ? 's' : ''} across targets:
      </p>
    </>
  );
}

export default function MagicMissileTargetPopup({ spell, playerStats, campaignName, totalMissiles, missileDamage, creatureTargets, currentTargetName, onConfirm, onSkip }) {
  const [distribution, setDistribution] = useState(() => {
    const initial = {};
    creatureTargets.forEach(name => { initial[name] = 0; });
    return initial;
  });

  // Protection-blind picker face (backlog 2026-12-03 run AI): when the
  // pre-assigned (Current) armed target sits inside an active Globe/AMF/
  // Forcecage, the lv1-slot spend is a guaranteed block — the picker must
  // show why BEFORE the cast commits. Side-effect-free mirror of the
  // execution gate (blockChecks.getCastBlockReason reads the same campaign
  // targetEffects bucket the tabs already read); a null result (no ward,
  // no armed target, no caster) renders nothing — the unprotected face is
  // byte-unchanged.
  const effectiveLevel = spell?.upcastLevel || spell?.level || 1;
  const casterName = playerStats?.name;
  const rulesVersion = playerStats?.rules;

  // Slot-echo adoption (backlog 2026-12-04 run AK, the 52e60a1aa SpellDetailPopup
  // trigger idiom): a READ-ONLY useRuntimeValue subscription on the exact tier
  // the confirm lane charges — consumeBaseSlot pays spell_slots_level_${spell.level},
  // consumeUpcastSlot pays spell_slots_level_${effectiveSpellLevel}; both resolve
  // to spell_slots_level_${effectiveLevel} here. An external drain/refill echo
  // re-anchors the CTA and the .resource-pool-blocked copy with no close/re-open.
  const slotEcho = useRuntimeValue(casterName, `spell_slots_level_${effectiveLevel}`, campaignName);
  const slotsDepleted = computeSlotsDepleted({ casterName, slotEcho, playerStats, effectiveLevel });

  const armedIsCandidate = !!currentTargetName && creatureTargets.includes(currentTargetName);
  const [blockReason, setBlockReason] = useState(null);

  // Refusal copy returned by the unpaid-gated confirm lane (see UnpaidRefusalNote).
  const [unpaidRefusal, setUnpaidRefusal] = useState(null);

  // Committed latch (fixpass#518, the #510–#512 catch-release + latch family —
  // ShieldBashChoiceModal :27-28 / AttackRiderModal :275-299 idiom): the
  // confirm dispatch awaits the host's prepareSpellCast (slot payment + cast
  // prep) with pending still armed, so a double-click inside that window must
  // never dispatch a second volley. State drives the CTA's disabled face and
  // the committed note; the ref guards same-tick re-entry (the raw-dispatch
  // window before React can re-render). Two honest unlatches: the refusal-
  // string transport (an unpaid refusal committed NOTHING — pending stays
  // armed host-side, the popup stays open, the retained distribution retries)
  // and the dispatch catch (a host REJECT likewise committed nothing —
  // release, never wedge). A committed resolve (undefined — the host cleared
  // pending and unmounted this popup in production) HOLDS the latch through
  // the flush window; the host's identity-keyed claim
  // (useComplexSpellHandlers magicMissileClaimRef) is the non-UI backstop.
  const [dispatched, setDispatched] = useState(false);
  const dispatchedRef = useRef(false);
  const [confirmError, setConfirmError] = useState(null);
  useEffect(() => {
    if (!armedIsCandidate || !casterName || !spell?.name) {
      setBlockReason(null);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const reason = await getCastBlockReason(spell, casterName, currentTargetName, rulesVersion);
      if (!cancelled) setBlockReason(reason);
    })();
    return () => { cancelled = true; };
    // spell identity is threaded through its primitive gate bytes only — the
    // hosts rebuild the object every render (.protection-warning.test pins
    // the dispatch bytes).
  }, [spell?.name, spell?.baseLevel, effectiveLevel, casterName, rulesVersion, currentTargetName, armedIsCandidate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (currentTargetName && creatureTargets.includes(currentTargetName)) {
      setDistribution(prev => {
        if (prev[currentTargetName] === undefined || prev[currentTargetName] === 0) {
          return { ...prev, [currentTargetName]: totalMissiles };
        }
        return prev;
      });
    }
  }, [currentTargetName, totalMissiles, creatureTargets]);

  const totalAssigned = Object.values(distribution).reduce((sum, val) => sum + val, 0);
  const needsTargets = totalAssigned !== totalMissiles;

  const handleSetTarget = useCallback((targetName, value) => {
    const num = Math.max(0, Math.min(totalMissiles, parseInt(value) || 0));
    setDistribution(prev => ({ ...prev, [targetName]: num }));
    setUnpaidRefusal(null);
  }, [totalMissiles]);

  const handleConfirm = useCallback(async () => {
    if (needsTargets || dispatchedRef.current) return;
    // Commit the latch BEFORE the host await. A refused (unpaid) confirm keeps
    // the popup open and returns its honest refusal copy; a committed one
    // clears pending and unmounts this host.
    dispatchedRef.current = true;
    setDispatched(true);
    setUnpaidRefusal(null);
    setConfirmError(null);
    try {
      const refusal = await onConfirm({ distribution });
      if (typeof refusal === 'string') {
        // Honest unlatch: the unpaid refusal committed nothing — re-arm the
        // CTA for the post-refill retry (the mm-unpaid-refusal face carries
        // the copy).
        dispatchedRef.current = false;
        setDispatched(false);
        setUnpaidRefusal(refusal);
      }
    } catch (e) {
      // Catch release (ShieldBashChoiceModal :66-73 idiom, fixpass#510): the
      // host's confirm REJECTED — nothing committed on this leg; release the
      // latch and the retained distribution retries, never a wedged committed
      // face.
      dispatchedRef.current = false;
      setDispatched(false);
      console.error('Magic Missile confirm failed', e);
      setConfirmError(`Failed to cast Magic Missile: ${e.message}`);
    }
  }, [distribution, needsTargets, onConfirm]);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') onSkip();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onSkip]);

  return (
    <div className="popup-overlay">
      <div className="popup-modal magic-missile-popup">
        <div className="magic-missile-popup-inner">
          <h3><i className="fa-solid fa-bolt"></i> Distribute Magic Missiles</h3>
          <MissileBlurb spell={spell} totalMissiles={totalMissiles} missileDamage={missileDamage} />
          {blockReason && (
            <p className="sp-note sp-note-danger" role="alert" data-testid="mm-current-target-blocked">
              <i className="fa-solid fa-triangle-exclamation"></i>{' '}
              Current target {currentTargetName}: {blockReason.description}{' '}
              Missiles assigned to it would all be wasted — re-distribute them or Cancel before casting.
            </p>
          )}
          <UnpaidRefusalNote refusal={unpaidRefusal} />
          <ConfirmErrorNote error={confirmError} />
          <CommittedVolleyNote dispatched={dispatched} />
          <div className="magic-missile-distribution">
            {creatureTargets.map(name => {
              const count = distribution[name] || 0;
              return (
                <div key={name} className={`magic-missile-target-row ${name === currentTargetName ? 'magic-missile-current-target' : ''}`}>
                  <label className="magic-missile-target-label">
                    <span className="magic-missile-target-name">{name}{name === currentTargetName ? ' (Current)' : ''}</span>
                    <input
                      type="number"
                      min="0"
                      max={totalMissiles}
                      value={count}
                      onChange={e => handleSetTarget(name, e.target.value)}
                      className="magic-missile-target-input"
                    />
                  </label>
                </div>
              );
            })}
          </div>
          <div className="magic-missile-summary">
            Assigned: <strong>{totalAssigned}</strong> / {totalMissiles}
          </div>
          <SlotDepletedNote depleted={slotsDepleted} level={effectiveLevel} />
          <div className="metamagic-actions">
            <button className="btn btn-secondary" onClick={onSkip}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={handleConfirm}
              disabled={needsTargets || slotsDepleted || dispatched}
            >
              <i className="fa-solid fa-bolt"></i> Cast All Missiles
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
