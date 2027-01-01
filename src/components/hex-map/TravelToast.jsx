// @maintained-by-ai 2026-12-18
// Arrival toast — display-only "travel complete" confirmation (backlog 2026-10-25 pm).
// ARRIVAL flips travel-mode inactive and the TravelPanel unmounts, taking its
// lastMessage with it, so the completion used to close silently mid-harness.
// This toast renders above the panel's slot (HexMap.jsx owns the state + the
// benign auto-hide timer via useHexMapToast) so the message survives the
// panel's unmount. Mirrors the MapSnapToast.jsx pattern (.map-toast tokens in
// Map.css).
// Sticky lane (backlog 2027-01-01): the encounter-start refusal at the hex
// marker-menu + POI-popover doors rides the SAME single slot with
// { sticky: true } — the amber warning posture of the indoor sticky face
// (MapNoticeToast.jsx: no auto-hide + a visible × dismiss control; the
// indoor door's acknowledgement posture). Every other lane keeps the green
// flag-checkered face and the timer decides.
const TravelToast = ({ message, sticky = false, onDismiss }) => {
    if (!message) return null;
    return (
        <div className={`travel-toast${sticky ? ' travel-toast-sticky' : ''}`} role="status">
            <i className={`fa-solid ${sticky ? 'fa-triangle-exclamation' : 'fa-flag-checkered'}`} aria-hidden="true" /> {message}
            {sticky && (
                <button
                    type="button"
                    className="travel-toast-dismiss"
                    aria-label="Dismiss notice"
                    title="Dismiss notice"
                    onClick={onDismiss}
                >
                    <i className="fa-solid fa-xmark" aria-hidden="true" />
                </button>
            )}
        </div>
    );
};

export default TravelToast;
