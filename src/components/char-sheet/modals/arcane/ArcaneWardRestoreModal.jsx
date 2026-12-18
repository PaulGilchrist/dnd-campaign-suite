import { useState, useEffect, useRef } from 'react';
import { getRuntimeValue, setRuntimeBatch } from '../../../../hooks/runtime/useRuntimeState.js';
import './ArcaneWardRestoreModal.css';

function ArcaneWardRestoreModal({ action, playerStats, campaignName, onClose, onConfirm }) {
    const name = playerStats.name;
    const [selectedLevel, setSelectedLevel] = useState(null);
    const [wardInfo, setWardInfo] = useState({ currentHp: 0, maxHp: 0 });
    const [availableSlots, setAvailableSlots] = useState({});
    const [wardCorrupt, setWardCorrupt] = useState(false);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#528 B4 self-apply cluster, held-latch shape per #511/#519 +
    // the #521 arcane trio): handleApply is SYNC — setRuntimeBatch +
    // onConfirm + onClose in one tick — and nothing between the two clicks
    // of a same-tick double-press changes any state that gates canApply, so
    // both hosts' render sites (CharReactions ReactionModals +
    // CharActionModals.SecondaryModals — close-only, no await behind the
    // prop) would otherwise see a double batch write + double onConfirm +
    // double onClose from a re-fired click. The latch HOLDS: nothing here
    // can reject (setRuntimeBatch is the fire-and-forget server-first mirror)
    // and onClose fires unconditionally — the host unmounts on settle, so
    // there is no surviving release face (contrast BastionOfLawModal's
    // catch-release). State drives both footer faces' disabled + the
    // committed note; the ref guards same-tick re-entry. No host-advance
    // reset: the host unmounts this modal, never re-renders it in place.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    useEffect(() => {
        const currentHp = Number(getRuntimeValue(name, 'arcaneWardHp', campaignName) ?? 0);
        const maxHp = Number(getRuntimeValue(name, 'arcaneWardMax', campaignName) ?? 0);
        // Validate-first guard (NaN-GATE family — the fixpass⚠#374-filed modal
        // twin of the arcaneWardHandler.js lane guards #366/#367): the modal
        // reads the ward buckets RAW from the runtime store — no caller hands it
        // ward values (both render sites forward only {action} + playerStats.name
        // + campaignName), so the handler lane's fence does NOT cover this read —
        // and `?? 0` catches null/undefined only, so a corrupt bucket coerces to
        // NaN through Number() (or stays Infinity). Math.min RETURNS NaN with a
        // NaN argument and handleApply's setRuntimeBatch writes arcaneWardHp
        // unconditionally — its sibling arm would spend a spell slot for nothing.
        // Refuse loudly naming the defect, disable the whole restore action via
        // canApply (ZERO writes — neither batch arm can run), honest
        // player-facing copy in the body. Finiteness, not typeof — numeric-string
        // faces coerce finite and ride the normal path.
        const corrupt = !Number.isFinite(currentHp) || !Number.isFinite(maxHp);
        if (corrupt) {
            console.error('[ArcaneWardRestoreModal] Refusing ward restore — stored ward HP bucket is not a finite number:', name);
        }
        setWardCorrupt(corrupt);
        setWardInfo({ currentHp, maxHp });

        const slots = {};
        for (let lvl = 1; lvl <= 9; lvl++) {
            const stored = getRuntimeValue(name, `spell_slots_level_${lvl}`, campaignName);
            slots[lvl] = Number(stored) || 0;
        }
        setAvailableSlots(slots);
    }, [name, campaignName]);

    const restoreAmount = (selectedLevel || 0) * 2;
    const newHp = Math.min(wardInfo.maxHp, wardInfo.currentHp + restoreAmount);
    const canApply = !wardCorrupt && selectedLevel != null && availableSlots[selectedLevel] > 0;

    const handleApply = () => {
        if (!canApply || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const updates = {};
        updates[`arcaneWardHp`] = newHp;
        updates[`spell_slots_level_${selectedLevel}`] = availableSlots[selectedLevel] - 1;
        setRuntimeBatch(name, updates, campaignName);
        if (onConfirm) {
            onConfirm(selectedLevel, restoreAmount, wardInfo.currentHp, newHp);
        }
        onClose();
    };

    return (
        <div className="arcane-ward-restore-overlay">
            <div className="arcane-ward-restore-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-shield-halved"></i> {action.name}
                </div>
                <div className="sp-body">
                    {wardCorrupt ? (
                        <p>Arcane Ward could not be restored — its stored HP is invalid. No HP was restored and no spell slot was spent.</p>
                    ) : (
                        <>
                            <p><b>Arcane Ward HP:</b> {wardInfo.currentHp}/{wardInfo.maxHp}</p>
                            <p>Choose a spell slot level to expend. Ward HP restored = 2 × slot level.</p>
                            <div className="arcane-ward-slot-grid">
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(lvl => (
                                    <label
                                        key={lvl}
                                        className={`arcane-ward-slot-option ${selectedLevel === lvl ? 'selected' : ''} ${availableSlots[lvl] === 0 ? 'disabled' : ''}`}
                                        onClick={() => availableSlots[lvl] > 0 && setSelectedLevel(lvl)}
                                    >
                                        <input
                                            type="radio"
                                            name="arcaneWardSlotLevel"
                                            checked={selectedLevel === lvl}
                                            onChange={() => {}}
                                            disabled={availableSlots[lvl] === 0}
                                        />
                                        <span className="slot-level">Level {lvl}</span>
                                        <span className="slot-available">{availableSlots[lvl]} available</span>
                                        <span className="slot-restore">+{lvl * 2} HP</span>
                                    </label>
                                ))}
                            </div>
                            {selectedLevel && (
                                <div className="arcane-ward-preview">
                                    <b>Preview:</b> {wardInfo.currentHp} → {newHp}/{wardInfo.maxHp}
                                </div>
                            )}
                            {/* Family committed-note (generic face — the non-CS
                                copy rides): the committed dispatch is why both
                                footer faces are inert. */}
                            {dispatched && (
                                <p className="sp-note">
                                    Effects are being applied — this choice is already committed.
                                </p>
                            )}
                        </>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleApply} disabled={!canApply || dispatched}>
                        <i className="fa-solid fa-shield-halved"></i> Restore Ward
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default ArcaneWardRestoreModal;
