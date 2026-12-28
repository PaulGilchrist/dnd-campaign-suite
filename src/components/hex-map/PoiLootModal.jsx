// @maintained-by-ai
// PoiLootModal — the OUTDOOR loot editor door (story-campaign-commands WS3).
// The hex board's twin of the indoor chest dock: a GM-only dialog hosting the
// SAME ChestLootControls editor + Award lane the indoor dock uses, pointed at
// a POI row's optional `loot` field instead of a chest placedItem. The editor
// only ever reads `item.id` + `item.loot` and writes via
// `onPatchItem(id, { loot })`, so a POI row drives it unchanged.
//
// Chrome: the POIBindModal precedent (role=dialog, dark, phone-legible,
// Escape = plain close with zero writes). Edits commit LIVE through
// onApplyLoot (the parent patches the POI row through the ONE setPois merge —
// the bind-apply precedent — and the hex autosave PUT carries them), so there
// is no staged draft here: the modal is a window onto the same lanes.
import { useEffect } from 'react';
import ChestLootControls from '../map/ChestLootControls.jsx';

export default function PoiLootModal({ campaignName, poi, onClose, onApplyLoot }) {
    // Escape = dismiss-zero-write (the modal-family law POIBindModal ships).
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    if (!poi) return null;

    return (
        <div className="poi-bind-overlay no-print">
            <div
                className="poi-bind-modal poi-loot-modal"
                data-testid="poi-loot-modal"
                role="dialog"
                aria-modal="true"
                aria-label={`Chest contents for ${poi.label || poi.id}`}
            >
                <div className="poi-bind-header">
                    <div className="poi-bind-title-group">
                        <span className="poi-bind-kind">
                            <i className="fa-solid fa-box-open" aria-hidden="true"></i> Chest contents · GM only
                        </span>
                        <span className="poi-bind-title">{poi.label || poi.id}</span>
                    </div>
                    <button
                        type="button"
                        className="poi-bind-close"
                        onClick={onClose}
                        title="Close"
                        aria-label="Close"
                    >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                </div>

                <div className="poi-bind-body">
                    {/* Keyed by POI id so the editor's staged draft re-initializes
                        when the door re-opens on a different POI. */}
                    <ChestLootControls
                        key={poi.id}
                        item={poi}
                        campaignName={campaignName}
                        onPatchItem={(poiId, patch) => onApplyLoot(poiId, patch.loot)}
                    />
                </div>
            </div>
        </div>
    );
}
