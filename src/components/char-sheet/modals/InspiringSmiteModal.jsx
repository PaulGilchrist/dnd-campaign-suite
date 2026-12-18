import { useRef, useState, useCallback } from 'react';
import './InspiringSmiteModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// Sum of every target's allocation except the named one's share.
function othersAllocated(allocations, name) {
    return Object.entries(allocations)
        .filter(([other]) => other !== name)
        .reduce((sum, [, v]) => sum + (Number(v) || 0), 0);
}

export default function InspiringSmiteModal({
    creatureTargets,
    tempHp,
    roll,
    onConfirm,
    onSkip,
}) {
    const [selected, setSelected] = useState([]);
    const [allocations, setAllocations] = useState({});
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#511 consistency family; fixpass#519 A5 distribution-modal
    // member): the confirm dispatches onConfirm, whose host
    // (handleInspiringSmiteConfirm) awaits the CLA-200 token stamp BEHIND the
    // prop and THEN unmounts this modal — the await window leaves the modal
    // mounted and unlatched, so a same-tick double-press would double-dispatch
    // (a second ability_use log row; the temp-HP writes are max-idempotent but
    // the log is not). State drives the footer's disabled faces; the ref
    // guards same-tick re-entry. The latch HOLDS: fire-and-forget dispatch,
    // the host unmounts on settle, and the host await cannot reject
    // (setRuntimeValue's fetch legs are .catch'd; its valuesEqual path
    // resolves undefined) — no settle this modal could observe to release
    // against. No host-advance reset: the host unmounts this modal, never
    // re-renders it in place (contrast the flurry queue's latchTargetRef,
    // OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const totalAllocated = Object.values(allocations).reduce((sum, v) => sum + (Number(v) || 0), 0);
    const remaining = Math.max(0, tempHp - totalAllocated);

    const toggleTarget = useCallback((name) => {
        setSelected(prev => {
            const isSelected = prev.includes(name);
            if (!isSelected) {
                setAllocations(p => ({ ...p, [name]: 0 }));
            } else {
                // Deselected shares return to the pool so the ledger
                // (pool bar, remaining-pool clamp, submit gate) stays honest.
                setAllocations(p => {
                    const next = { ...p };
                    delete next[name];
                    return next;
                });
            }
            return isSelected
                ? prev.filter(n => n !== name)
                : [...prev, name];
        });
    }, []);

    // Disk law (public/data/2024/classes.json, "Inspiring Smite"): the pool
    // is "divided among the chosen creatures however you like" — the free
    // split must sum <= pool. Clamp each edit to the REMAINING pool
    // (pool minus every other target's share), not the full pool.
    const updateAllocation = useCallback((name, value) => {
        setAllocations(prev => {
            const max = Math.max(0, tempHp - othersAllocated(prev, name));
            return { ...prev, [name]: Math.max(0, Math.min(max, Number(value) || 0)) };
        });
    }, [tempHp]);

    const adjustAllocation = (name, delta) => {
        setAllocations(prev => {
            const max = Math.max(0, tempHp - othersAllocated(prev, name));
            const current = prev[name] || 0;
            return { ...prev, [name]: Math.max(0, Math.min(max, current + delta)) };
        });
    };

    const handleConfirm = useCallback(() => {
        if (dispatchedRef.current) return;
        const distribution = {};
        let hasAllocation = false;
        let distributed = 0;
        for (const name of selected) {
            const amount = allocations[name] || 0;
            if (amount > 0) {
                distribution[name] = amount;
                distributed += amount;
                hasAllocation = true;
            }
        }
        if (!hasAllocation) return;
        // Defense-in-depth integrity gate: edits are already clamped to the
        // remaining pool above; this refuses any hand-crafted overspend
        // (e.g. a shrunken pool) from reaching the setTempHp submit seam.
        if (distributed > tempHp) {
            console.error(
                `[InspiringSmiteModal:over-allocation] refusing submit: ${distributed} HP allocated exceeds ${tempHp} HP pool`,
                distribution
            );
            return;
        }
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm(distribution);
    }, [selected, allocations, tempHp, onConfirm]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-hand-holding-heart"></i> Inspiring Smite
                </div>
                <div className="sp-body">
                    <p className="sp-note">
                        <b>Rolled {roll}: {tempHp} total temp HP</b> to distribute among chosen allies however you like.
                    </p>
                    <div className="inspiring-smite-pool-bar">
                        <span>Pool: {tempHp} HP</span>
                        <span className="inspiring-smite-allocated">
                            Allocated: {totalAllocated} / {tempHp}
                        </span>
                        {remaining > 0 && (
                            <span className="inspiring-smite-remaining">
                                Remaining: {remaining}
                            </span>
                        )}
                    </div>
                    <div className="secondary-target-list">
                        {creatureTargets.map((target, i) => {
                            const name = target.name;
                            const isSelected = selected.includes(name);
                            const amount = allocations[name] || 0;
                            return (
                                <div
                                    key={i}
                                    className={`secondary-target-row ${isSelected ? 'secondary-target-selected' : ''}`}
                                >
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleTarget(name)}
                                        />
                                        <span className="secondary-target-name">
                                            <strong>{name}</strong>
                                        </span>
                                    </label>
                                    {isSelected && (
                                        <div className="inspiring-smite-allocation">
                                            <button
                                                className="inspiring-smite-adjust-btn"
                                                onClick={() => adjustAllocation(name, -1)}
                                                type="button"
                                            >
                                                <i className="fa-solid fa-minus"></i>
                                            </button>
                                            <input
                                                type="number"
                                                min="0"
                                                max={remaining + amount}
                                                value={amount}
                                                onChange={(e) => updateAllocation(name, e.target.value)}
                                                className="inspiring-smite-amount-input"
                                            />
                                            <button
                                                className="inspiring-smite-adjust-btn"
                                                onClick={() => adjustAllocation(name, 1)}
                                                type="button"
                                            >
                                                <i className="fa-solid fa-plus"></i>
                                            </button>
                                            <span className="inspiring-smite-allocation-label">HP</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {creatureTargets.length === 0 && (
                            <p className="sp-note">No targets available.</p>
                        )}
                    </div>
                    {remaining > 0 && totalAllocated > 0 && (
                        <div className="inspiring-smite-unallocated">
                            {remaining} HP unallocated — you may leave HP unused.
                        </div>
                    )}
                    {/* Family committed-note (AttackRiderModal :349-355 generic
                        face — the channel-charge spend is paid host-side inside
                        the dispatch, so the non-CS copy rides): the committed
                        confirm dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button
                        className="sp-roll-btn"
                        onClick={handleConfirm}
                        disabled={selected.length === 0 || dispatched}
                        type="button"
                    >
                        <i className="fa-solid fa-hand-holding-heart"></i> Inspire ({selected.length})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onSkip} disabled={dispatched} type="button">
                        Skip
                    </button>
                </div>
            </div>
        </div>
    );
}
