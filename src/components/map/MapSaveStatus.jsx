// @maintained-by-ai
// Unsaved-changes strip for BOTH map boards (indoor bug-map-autosave-silent-
// write-loss + its outdoor hex twin bug-hex-map-unload-drops-pending-autosave).
// The debounced whole-document PUT used to fail in total silence: the board kept
// rendering the optimistic edit while the disk held the old document, and the
// lost write was never re-attempted. useMapLoader now keeps the rejected
// document queued (bounded retry ladder) and reports the failure here, so the
// author sees the same plain-English law every planner lane already shows
// (services/ui/saveErrorCopy.js) until a flush succeeds.
//
// The Retry control is the loader's own chokepoint (flushSave) with the backoff
// cap cleared — the exact lane a pointer-up flush rides, so a click can never
// send a partial document. Rides the shared .map-toast slot (Map.css) in its
// sticky variant (pointer-events on, no auto-hide): a data-loss warning that
// fades away after 4 s would be the same silence in a nicer coat.
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';
import './MapSaveStatus.css';

// `failureCopy` lets a loader name the server's refusal reason when the PUT
// died on a deterministic 4xx (e.g. "Map save rejected: unknown map field(s):
// bogusField — …") — re-knocking those bytes can never succeed, so the strip
// says WHY and waits for the author's fix + Retry instead of a silent ladder.
// Transient legs (network abort, 5xx) pass no copy and keep the generic
// SAVE_FAILED_COPY while their ladder self-heals behind the scenes.
const MapSaveStatus = ({ saveFailed, failureCopy, onRetry }) => {
    if (!saveFailed) return null;
    return (
        <div className="map-toast map-toast-sticky map-save-status" role="alert">
            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {failureCopy || SAVE_FAILED_COPY}
            <button
                type="button"
                className="map-toast-dismiss map-save-status-retry"
                aria-label="Retry saving the map now"
                title="Retry saving the map now"
                onClick={onRetry}
            >
                <i className="fa-solid fa-rotate-right" aria-hidden="true" /> Retry
            </button>
        </div>
    );
};

export default MapSaveStatus;
