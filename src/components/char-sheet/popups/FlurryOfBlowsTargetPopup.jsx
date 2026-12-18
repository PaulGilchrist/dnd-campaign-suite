import { useState, useEffect, useCallback, useRef } from 'react';
import './FlurryOfBlowsTargetPopup.css';

// Family committed-note (generic face — the non-CS copy rides, #521/#524
// shape): the committed confirm dispatch is why both footer faces are inert.
// Local face component (the exact fixpass#532/#536 sibling extraction).
// Plain-escape JSX text. The sp-note token rides the family CSS from
// common/SavePromptModal.css — not duplicated here (AOEConditionModal
// convention).
function CommittedNote({ show }) {
  if (!show) return null;
  return (
    <p className="sp-note">
      Effects are being applied — this choice is already committed.
    </p>
  );
}

export default function FlurryOfBlowsTargetPopup({ totalAttacks, creatureTargets, currentTargetName, onConfirm, onSkip }) {
  const [distribution, setDistribution] = useState(() => {
    const initial = {};
    creatureTargets.forEach(name => { initial[name] = 0; });
    return initial;
  });

  // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
  // fixpass#547; the sibling templates are fixpass#532's PolymorphSelectionModal
  // and fixpass#536's AnimalShapesSelectionModal): the host
  // handleFlurryOfBlowsConfirm (useModalHandlers.js) reads
  // modalState.flurryOfBlowsModal, nulls it FIRST (unmount-first), and only
  // then awaits applyFlurryOfBlows / executeFlurryWithHealing — the host's
  // `if (!flurryPayload) return` guard reads the render closure, so the
  // same-tick window between the click and React's unmount flush leaves this
  // popup rendered and unlatched, and a double-press re-fires the dispatch
  // (double applyFlurryOfBlows — double strikes, damage, and log rows).
  // State drives both footer faces' disabled + the committed note; the ref
  // guards same-tick re-entry. The latch HOLDS — no catch-release leg (#519
  // per-member assessment): every host await settles only AFTER this instance
  // is unmounted — the service's failure faces return null (handled by the
  // host's `if (!applyResult) return`) or reject into the fire-and-forget
  // onConfirm, and no re-render of this popup ever follows — so no settle is
  // observable to release against (contrast TruePolymorphPathModal
  // fixpass#520, whose modal STAYS open for the refusal retry and carries the
  // catch release). No scoped reset: the host unmounts this popup, never
  // re-renders it in place (contrast the OpenHandTechniqueModal fixpass#492
  // latchTargetRef queue). Escape stays live — the close lane, zero dispatch
  // exposure (the host's onSkip nulls the already-nulled key during the
  // window — idempotent).
  const [dispatched, setDispatched] = useState(false);
  const dispatchedRef = useRef(false);

  useEffect(() => {
    if (currentTargetName && creatureTargets.includes(currentTargetName)) {
      setDistribution(prev => {
        const hasAnyAssigned = Object.values(prev).some(v => v > 0);
        if (!hasAnyAssigned && (prev[currentTargetName] === undefined || prev[currentTargetName] === 0)) {
          return { ...prev, [currentTargetName]: totalAttacks };
        }
        return prev;
      });
    }
  }, [currentTargetName, totalAttacks, creatureTargets]);

  const totalAssigned = Object.values(distribution).reduce((sum, val) => sum + val, 0);
  const needsTargets = totalAssigned !== totalAttacks;

  const handleSetTarget = useCallback((targetName, value) => {
    const num = Math.max(0, Math.min(totalAttacks, parseInt(value) || 0));
    setDistribution(prev => {
      const updated = { ...prev, [targetName]: num };
      const currentTotal = Object.values(updated).reduce((sum, val) => sum + val, 0);
      if (currentTotal > totalAttacks) {
        let excess = currentTotal - totalAttacks;
        const names = Object.keys(updated);
        const idx = names.indexOf(targetName);
        for (let i = idx + 1; i < names.length && excess > 0; i++) {
          const otherName = names[i];
          const reduce = Math.min(updated[otherName], excess);
          updated[otherName] -= reduce;
          excess -= reduce;
        }
      }
      return updated;
    });
  }, [totalAttacks]);

  const handleConfirm = useCallback(() => {
    if (dispatchedRef.current) return;
    if (needsTargets) return;
    dispatchedRef.current = true;
    setDispatched(true);
    onConfirm({ distribution });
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
      <div className="popup-modal flurry-of-blows-popup">
        <div className="flurry-popup-inner">
          <h3><i className="fa-solid fa-hand-fist"></i> Distribute Flurry of Blows Attacks</h3>
          <p className="metamagic-spell-name">
            <strong>Heightened Flurry of Blows</strong> — {totalAttacks} Attack{totalAttacks !== 1 ? 's' : ''} to Assign
          </p>
          <p>
            Each attack is an Unarmed Strike. Assign all {totalAttacks} attack{totalAttacks !== 1 ? 's' : ''} across targets:
          </p>
          <div className="flurry-distribution">
            {creatureTargets.map(name => {
              const count = distribution[name] || 0;
              return (
                <div key={name} className={`flurry-target-row ${name === currentTargetName ? 'flurry-current-target' : ''}`}>
                  <label className="flurry-target-label">
                    <span className="flurry-target-name">{name}{name === currentTargetName ? ' (Current)' : ''}</span>
                    <input
                      type="number"
                      min="0"
                      max={totalAttacks}
                      value={count}
                      onChange={e => handleSetTarget(name, e.target.value)}
                      onInput={e => handleSetTarget(name, e.target.value)}
                      className="flurry-target-input"
                    />
                  </label>
                </div>
              );
            })}
          </div>
          <div className="flurry-summary">
            Assigned: <strong>{totalAssigned}</strong> / {totalAttacks}
          </div>
          <CommittedNote show={dispatched} />
          <div className="metamagic-actions">
            <button className="btn btn-secondary" onClick={onSkip} disabled={dispatched}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={handleConfirm}
              disabled={needsTargets || dispatched}
            >
              <i className="fa-solid fa-hand-fist"></i> Strike All
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
