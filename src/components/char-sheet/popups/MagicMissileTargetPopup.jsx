import { useState, useEffect, useCallback } from 'react';
import './MagicMissileTargetPopup.css';
import { getCastBlockReason } from '../../../services/rules/spells/spellCastService/execution/blockChecks.js';

// SP-005 unpaid-commit refusal face (bug-magic-missile-dart-confirm-commits-
// unpaid-at-zero-slots): the confirm lane pays HERE (CLA-389), so a slot
// drained by a concurrent tab mid-dwell comes back from onConfirm as a refusal
// string (pending stays armed — the popup remains open for re-selection or
// Cancel). Rendered with the same sp-note blocked-copy vocabulary as the ward
// warning; a module component (not an inline &&) keeps the picker under the
// complexity cap.
function UnpaidRefusalNote({ refusal }) {
  if (!refusal) return null;
  return (
    <p className="sp-note sp-note-danger" role="alert" data-testid="mm-unpaid-refusal">
      <i className="fa-solid fa-triangle-exclamation"></i>{' '}
      {refusal} Nothing was spent — Cancel, or cast again once slots are available.
    </p>
  );
}

export default function MagicMissileTargetPopup({ spell, playerStats, campaignName, totalMissiles, missileDamage, creatureTargets, currentTargetName, onConfirm, onSkip }) {
  void campaignName;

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
  const armedIsCandidate = !!currentTargetName && creatureTargets.includes(currentTargetName);
  const [blockReason, setBlockReason] = useState(null);

  // Refusal copy returned by the unpaid-gated confirm lane (see UnpaidRefusalNote).
  const [unpaidRefusal, setUnpaidRefusal] = useState(null);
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
    if (needsTargets) return;
    // A refused (unpaid) confirm keeps the popup open and returns its honest
    // refusal copy; a committed one clears pending and unmounts this host.
    setUnpaidRefusal(null);
    const refusal = await onConfirm({ distribution });
    if (typeof refusal === 'string') setUnpaidRefusal(refusal);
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
          <p className="metamagic-spell-name">
            <strong>{spell?.name || 'Spell'}</strong> — {totalMissiles} Missile{totalMissiles !== 1 ? 's' : ''} to Assign
          </p>
          <p>
            Each missile deals <strong>{missileDamage}</strong> Force damage. Assign all {totalMissiles} missile{totalMissiles !== 1 ? 's' : ''} across targets:
          </p>
          {blockReason && (
            <p className="sp-note sp-note-danger" role="alert" data-testid="mm-current-target-blocked">
              <i className="fa-solid fa-triangle-exclamation"></i>{' '}
              Current target {currentTargetName}: {blockReason.description}{' '}
              Missiles assigned to it would all be wasted — re-distribute them or Cancel before casting.
            </p>
          )}
          <UnpaidRefusalNote refusal={unpaidRefusal} />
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
          <div className="metamagic-actions">
            <button className="btn btn-secondary" onClick={onSkip}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={handleConfirm}
              disabled={needsTargets}
            >
              <i className="fa-solid fa-bolt"></i> Cast All Missiles
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
