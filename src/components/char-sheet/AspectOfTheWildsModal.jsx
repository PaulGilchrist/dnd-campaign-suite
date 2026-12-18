
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';
import { useRef, useState } from 'react';
const aspectOptions = [
    { name: 'Owl', description: 'You have Darkvision with a range of 60 feet. If you already have Darkvision, its range increases by 60 feet.', icon: 'eye' },
    { name: 'Panther', description: 'You have a Climb Speed equal to your Speed.', icon: 'paw' },
    { name: 'Salmon', description: 'You have a Swim Speed equal to your Speed.', icon: 'fish' },
];

function AspectOfTheWildsModal({ aspectOfTheWildsModal, handleAspectOfTheWildsConfirm, handleAspectOfTheWildsSkip }) {
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // 2026-12-17 #540-scan adjudication, B-sev-4 SYNC trio member 3): the
    // radio onChange dispatches the host handleAspectOfTheWildsConfirm
    // (CharSpecialActions.jsx:481) — a SYNC body (three setRuntimeValue
    // mirror-writes + unconditional setAspectOfTheWildsModal(null) unmount at
    // :499 + .catch'd addEntry + setPopupHtml). The same-tick window before
    // the host's unmount flush re-fires the whole dispatch on a double-press
    // (#531 B1 shape): idempotent buff-array writes + a DUPLICATE ability_use
    // log row (the B-sev-4 double-log-row shape). State drives the disabled
    // faces; the ref guards same-tick re-entry. Release assessment (#519
    // discipline): the host confirm cannot reject observably (the log leg is
    // .catch'd and cannot change state) and NO retry face exists — the host
    // unmounts this modal on the confirm beat — so the latch HOLDS with no
    // release leg.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    const handleConfirm = (optionName) => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        handleAspectOfTheWildsConfirm(optionName);
    };

    if (!aspectOfTheWildsModal) return null;
    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-paw"></i> Aspect of the Wilds
                </div>
                <div className="sp-body">
                    <p>Choose an animal aspect:</p>
                    <div style={{ textAlign: 'left', marginTop: '12px' }}>
                        {aspectOptions.map((opt, i) => (
                            <label key={i} style={{ display: 'block', padding: '8px 12px', margin: '4px 0', borderRadius: '6px', cursor: 'pointer', background: 'transparent', border: '1px solid transparent' }}>
                                <input
                                    type="radio"
                                    name="aspectOption"
                                    onChange={() => handleConfirm(opt.name)}
                                    disabled={dispatched}
                                    style={{ marginRight: '8px' }}
                                />
                                <i className={`fas fa-${opt.icon}`}></i> <strong>{opt.name}</strong> — {opt.description}
                            </label>
                        ))}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why every face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={handleAspectOfTheWildsSkip} disabled={dispatched}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default AspectOfTheWildsModal;
