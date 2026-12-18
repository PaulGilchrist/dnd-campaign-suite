import { useRef, useState } from 'react';
import { isInteractive } from '../../../services/ui/modalDismissUtils.js';
import { onSurgeSelected, onTamedSurgeSelected } from '../../../services/automation/handlers/class-sorcerer/wildMagicSurgeHandler.js';
import '../CharSheet.css';
import './WildMagicSurgeModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';

// Mode views (fixpass#551 complexity re-shape — the TeleportModal view-
// subcomponent pattern): the three modes are mutually exclusive renders, each
// a pure face over the parent's state/handlers. Extracting them keeps the
// host's own complexity within the rule's budget while the committed-note
// faces ride every dispatch leg unchanged.
function WmsControlledChaosView({ featureName, roll1, roll2, roll1Surge, roll2Surge, selectedRoll, onSelectRoll, onConfirm, dispatched, overlayRef }) {
    return (
        <div className="sp-overlay wms-overlay--no-dismiss" ref={overlayRef}>
            <div className="sp-modal sp-modal--wide wms-modal--centered" data-testid="wild-magic-surge-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p><b>Controlled Chaos — Choose your roll:</b></p>
                    <div className="wms-rolls-display wms-rolls-display--centered">
                        <div className={`wms-roll-badge ${selectedRoll === roll1 ? 'wms-roll-badge--selected' : ''}`}
                             onClick={() => onSelectRoll(roll1)}
                             style={{ cursor: 'pointer' }}>
                            <span className="wms-roll-number">Roll 1: {roll1}</span>
                            {roll1Surge && <span className="wms-roll-effect">{roll1Surge.effect}</span>}
                        </div>
                        <div className={`wms-roll-badge ${selectedRoll === roll2 ? 'wms-roll-badge--selected' : ''}`}
                             onClick={() => onSelectRoll(roll2)}
                             style={{ cursor: 'pointer' }}>
                            <span className="wms-roll-number">Roll 2: {roll2}</span>
                            {roll2Surge && <span className="wms-roll-effect">{roll2Surge.effect}</span>}
                        </div>
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the Done face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" type="button" onClick={onConfirm} disabled={!selectedRoll || dispatched}>Done</button>
                </div>
            </div>
        </div>
    );
}

function WmsTamedSurgeView({ featureName, availableSurges, selectedSurge, onSelectSurge, onConfirm, onCancel, dispatched, overlayRef }) {
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal sp-modal--wide" data-testid="wild-magic-surge-modal" onClick={(e) => {
                if (isInteractive(e.target)) return;
                onCancel?.();
            }}>
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p><b>Tamed Surge — Choose your effect:</b></p>
                    <p>Choose one effect from the Wild Magic Surge table.</p>
                    <div className="wms-table">
                        {availableSurges.map((surge, idx) => (
                            <button
                                key={idx}
                                className={`wms-entry ${selectedSurge === surge ? 'wms-entry--selected' : ''}`}
                                onClick={() => onSelectSurge(surge)}
                                title={surge.effect}
                            >
                                <span className="wms-entry-range">{surge.min}-{surge.max}</span>
                                <span className="wms-entry-effect">{surge.effect}</span>
                            </button>
                        ))}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why both footer faces are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onConfirm} disabled={!selectedSurge || dispatched}>Confirm</button>
                    <button className="sp-dismiss-btn" onClick={onCancel} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

function WmsRollView({ featureName, roll, currentRollSurge, onDone, onDismiss, dispatched, overlayRef }) {
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal sp-modal--wide" data-testid="wild-magic-surge-modal" onClick={(e) => {
                if (isInteractive(e.target)) return;
                onDismiss?.();
            }}>
                <div className="sp-header">
                    <i className="fa-solid fa-bolt"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p><b>Wild Magic Surge — Rolled: {roll}</b></p>
                    <div className="wms-rolls-display">
                        <div className={`wms-roll-badge ${currentRollSurge ? 'wms-roll-badge--result' : ''}`}>
                            <span className="wms-roll-number">Rolled: {roll}</span>
                            {currentRollSurge && <span className="wms-roll-effect">{currentRollSurge.effect}</span>}
                        </div>
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the Done face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={onDone} disabled={dispatched}>Done</button>
                </div>
            </div>
        </div>
    );
}

function WildMagicSurgeModal({ featureName, surgeTable, campaignName, playerStats, mode, onClose, roll, roll1, roll2 }) {
    const [selectedRoll, setSelectedRoll] = useState(null);
    const [selectedSurge, setSelectedSurge] = useState(null);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET): THREE dispatch legs share ONE
    // latch (the #524 A8 multi-leg shape — the three modes are mutually
    // exclusive renders of this one instance, so any double-press, including a
    // cross-leg same-tick press, is the same double-apply defect):
    // handleConfirmRoll (controlledChaos) and handleRollModeDone (roll) await
    // onSurgeSelected, and the tamed Confirm awaits onTamedSurgeSelected —
    // ALL service-import SELF-APPLIES (NOT state-injected; the #537
    // COVERED-CENTRAL reasoning does not extend here), and every result face
    // is effective only post-resolve (the modal closes after the await). A
    // same-tick double-press re-fires the apply over the window (double surge
    // effect write + double ability_use row; onSurgeSelected's same-tick
    // alreadyApplied check cannot stand the second press down — the first
    // addSurgeEffect has not landed yet). State drives the dispatch legs'
    // disabled faces + the committed note; the ref guards same-tick re-entry.
    // Release assessment (#519 discipline): neither handler can reject (sync
    // getSurgeEffects read + setRuntimeValue mirror + floating addEntry .catch)
    // and NO retry face exists (no setError); the null arms (alreadyApplied /
    // exhausted uses) are RESOLVED settles and the modal closes unconditionally
    // after the await — the host unmounts → HOLDS. The roll-mode Done WITHOUT
    // a matched surge is a bare close (no dispatch, no stamp — #510-#512: a
    // no-op leg never wedges the face).
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const getSurgeForRoll = (rollNum) => {
        if (!surgeTable || surgeTable.length === 0) return null;
        return surgeTable.find(e => rollNum >= e.min && rollNum <= e.max);
    };

    const getAvailableSurges = () => {
        if (!surgeTable || surgeTable.length === 0) return [];
        return surgeTable.slice(0, -1);
    };

    const handleSelectRoll = async (rollNum) => {
        const surge = getSurgeForRoll(rollNum);
        if (!surge) return;
        setSelectedRoll(rollNum);
        setSelectedSurge(surge);
    };

    const handleConfirmRoll = async () => {
        if (!selectedRoll || dispatchedRef.current) return;
        const surge = getSurgeForRoll(selectedRoll);
        if (!surge) return;
        dispatchedRef.current = true;
        setDispatched(true);

        await onSurgeSelected(
            featureName,
            playerStats || { name: 'Player' },
            campaignName,
            selectedRoll,
            surge
        );
        onClose();
    };

    const handleSelectSurge = async (surge) => {
        setSelectedSurge(surge);
    };

    const handleRollModeDone = async () => {
        if (roll && currentRollSurge) {
            if (dispatchedRef.current) return;
            dispatchedRef.current = true;
            setDispatched(true);
            await onSurgeSelected(
                featureName,
                playerStats || { name: 'Player' },
                campaignName,
                roll,
                currentRollSurge
            );
        }
        onClose();
    };

    const handleConfirmTamedSurge = async () => {
        if (!selectedSurge || dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        await onTamedSurgeSelected(
            { name: featureName, automation: { type: 'wild_magic_tamed' } },
            playerStats || { name: 'Player' },
            campaignName,
            selectedSurge
        );
        onClose();
    };

    const roll1Surge = roll1 ? getSurgeForRoll(roll1) : null;
    const roll2Surge = roll2 ? getSurgeForRoll(roll2) : null;
    const currentRollSurge = roll ? getSurgeForRoll(roll) : null;

    if (mode === 'controlledChaos') {
        return (
            <WmsControlledChaosView
                featureName={featureName}
                roll1={roll1}
                roll2={roll2}
                roll1Surge={roll1Surge}
                roll2Surge={roll2Surge}
                selectedRoll={selectedRoll}
                onSelectRoll={handleSelectRoll}
                onConfirm={handleConfirmRoll}
                dispatched={dispatched}
                overlayRef={overlayRef}
            />
        );
    }

    if (mode === 'tamedSurge') {
        return (
            <WmsTamedSurgeView
                featureName={featureName}
                availableSurges={getAvailableSurges()}
                selectedSurge={selectedSurge}
                onSelectSurge={handleSelectSurge}
                onConfirm={handleConfirmTamedSurge}
                onCancel={onClose}
                dispatched={dispatched}
                overlayRef={overlayRef}
            />
        );
    }

    return (
        <WmsRollView
            featureName={featureName}
            roll={roll}
            currentRollSurge={currentRollSurge}
            onDone={handleRollModeDone}
            onDismiss={onClose}
            dispatched={dispatched}
            overlayRef={overlayRef}
        />
    );
}

export default WildMagicSurgeModal;
