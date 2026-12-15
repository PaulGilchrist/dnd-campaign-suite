import { useRef, useState } from 'react';
import { confirmIllusoryReality } from '../../../../services/automation/handlers/class-wizard/illusoryRealityHandler.js';
import { sanitizeHtml } from '../../../../services/ui/sanitize.js';
import '../../CharSheet.css';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

function IllusoryRealityModal({ action, playerStats, campaignName, onClose }) {
    const [objectName, setObjectName] = useState('');
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const featureName = action?.featureName || 'Illusory Reality';

    const handleConfirm = async () => {
        const res = await confirmIllusoryReality(action, playerStats, campaignName, objectName);
        setResult(res);
        setApplied(true);
    };

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye"></i> {featureName}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery): the
                        handler description carries intentional <b>/<br/><em> markup around
                        the PLAYER-TYPED object name — the allowlist (sanitize.js:19) keeps
                        the tags, strips hostile ones with their content. Never return to a
                        raw dangerouslySetInnerHTML here (GM-authored-data face). */}
                    <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.payload.description) }}>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-eye"></i> {featureName}
                </div>
                <div className="sp-body">
                    <p>Choose one inanimate, nonmagical object that is part of an illusion spell you cast with a spell slot. The object becomes real for 1 minute.</p>
                    <p style={{ fontSize: '0.85em', opacity: 0.7, marginTop: '4px' }}>The object cannot deal damage or impose any conditions.</p>
                    <div style={{ marginTop: '12px' }}>
                        <input
                            type="text"
                            placeholder="Enter object name (e.g., 'a 5-foot cube of stone')"
                            value={objectName}
                            onChange={e => setObjectName(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '8px 12px',
                                fontSize: '0.95em',
                                borderRadius: '6px',
                                border: '1px solid rgba(255,255,255,0.2)',
                                background: 'rgba(0,0,0,0.3)',
                                color: '#fff',
                                outline: 'none',
                                boxSizing: 'border-box',
                            }}
                        />
                    </div>
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={handleConfirm} disabled={!objectName.trim()}>
                        <i className="fa-solid fa-eye"></i> Make Object Real
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default IllusoryRealityModal;
