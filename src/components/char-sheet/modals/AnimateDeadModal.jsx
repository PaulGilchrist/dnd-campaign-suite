import { useRef, useState } from 'react';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

export default function AnimateDeadModal({ maxTargets, onConfirm, onClose }) {
    const [zombieCount, setZombieCount] = useState(0);
    const [skeletonCount, setSkeletonCount] = useState(maxTargets);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#531 B1 undead/summon inline trio): the confirm dispatches
    // onConfirm, whose host (SummonConfirmationModals) NULLS this modal's
    // state FIRST and THEN awaits confirmAnimateDead — React flushes the
    // unmount after the tick, so the same-tick window leaves this modal
    // rendered and unlatched, and a double-press re-fires the dispatch
    // (double board write + double log rows). State drives the confirm
    // button's disabled face; the ref guards same-tick re-entry. The latch
    // HOLDS: fire-and-forget dispatch, the host await cannot reject
    // (loadMonsters' loader-body catch, storage.set's try/catch + .catch'd
    // legs, sync writeTargetEffectsBucket, .catch'd addEntry) — no settle
    // this modal could observe to release against. No scoped reset: the
    // host unmounts this modal, never re-renders it in place (contrast the
    // flurry queue's latchTargetRef, OpenHandTechniqueModal fixpass#492).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const total = zombieCount + skeletonCount;

    const adjustZombie = (delta) => {
        const newCount = Math.max(0, Math.min(maxTargets, zombieCount + delta));
        setZombieCount(newCount);
        if (newCount + skeletonCount > maxTargets) {
            setSkeletonCount(Math.max(0, maxTargets - newCount));
        }
    };

    const adjustSkeleton = (delta) => {
        const newCount = Math.max(0, Math.min(maxTargets, skeletonCount + delta));
        setSkeletonCount(newCount);
        if (zombieCount + newCount > maxTargets) {
            setZombieCount(Math.max(0, maxTargets - newCount));
        }
    };

    const handleConfirm = () => {
        if (dispatchedRef.current) return;
        if (total <= 0) return;
        dispatchedRef.current = true;
        setDispatched(true);
        onConfirm({ zombieCount, skeletonCount });
    };

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bone"></i> Animate Dead
                </div>
                <div className="sp-body">
                    <p>You can create up to <b>{maxTargets}</b> undead creature(s). Choose how many are Zombies and how many are Skeletons.</p>
                    <div style={{ marginTop: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                            <button
                                className="sp-dismiss-btn"
                                onClick={() => adjustZombie(-1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-minus"></i>
                            </button>
                            <span style={{ width: '40px', textAlign: 'center', fontWeight: 'bold' }}>{zombieCount}</span>
                            <button
                                className="sp-roll-btn"
                                onClick={() => adjustZombie(1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-plus"></i>
                            </button>
                            <span style={{ fontWeight: 'bold' }}>Zombie(s)</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <button
                                className="sp-dismiss-btn"
                                onClick={() => adjustSkeleton(-1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-minus"></i>
                            </button>
                            <span style={{ width: '40px', textAlign: 'center', fontWeight: 'bold' }}>{skeletonCount}</span>
                            <button
                                className="sp-roll-btn"
                                onClick={() => adjustSkeleton(1)}
                                type="button"
                                style={{ padding: '4px 10px', fontSize: '1em' }}
                            >
                                <i className="fa-solid fa-plus"></i>
                            </button>
                            <span style={{ fontWeight: 'bold' }}>Skeleton(s)</span>
                        </div>
                    </div>
                    <div style={{ marginTop: '12px', padding: '8px 12px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', fontSize: '0.9em' }}>
                        <span>Total creatures: <b>{total}</b> / {maxTargets}</span>
                    </div>
                    {/* Family committed-note (generic face — this modal's single
                        dispatch face rides): the committed confirm dispatch is
                        why the confirm face is inert. */}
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
                        disabled={total <= 0 || dispatched}
                        type="button"
                        style={{ opacity: total <= 0 ? 0.5 : 1 }}
                    >
                        <i className="fa-solid fa-bone"></i> Animate Dead ({total})
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                </div>
            </div>
        </div>
    );
}
