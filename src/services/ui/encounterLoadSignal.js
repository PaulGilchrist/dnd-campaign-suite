// Per-client UI signal bus for the starter-checklist "Join <wave>" deep link
// (backlog 2026-11-11 KW): the step promises the WAVE, but saved waves live
// behind the Encounter Builder's Load modal — so the step additionally asks
// the builder to open that wave list automatically.
//
// Two seams, one request:
//  - a pending request survives the navigation seam (the builder is not
//    mounted yet when the click fires; it consumes it on its next mount);
//  - a synchronous window event covers the already-mounted case.
// Consumption is single-shot either way, so a later sidebar visit to the
// builder never re-opens a stale request, while every repeat checklist click
// re-arms. Pure view state — never synced to the server (server-first N/A).
//
// Backlog 2026-12-05 (run AT): the request carries the STEP's exact wave
// name so the builder pre-highlights that row in the auto-opened modal (one
// click lands the load); a nameless request still opens the list with no
// highlight (honest face for a deleted/renamed row rides the same channel —
// the modal simply finds no matching row).

const EVENT_NAME = 'encounter-load-request';

// null = no request waiting; otherwise { targetName: string | null }.
let pending = null;

export function requestEncounterLoad(targetName = null) {
  pending = {
    targetName: typeof targetName === 'string' && targetName.trim() ? targetName : null,
  };
  window.dispatchEvent(new Event(EVENT_NAME));
}

// Returns the waiting request exactly once (null when none is pending).
export function consumePendingEncounterLoad() {
  const was = pending;
  pending = null;
  return was;
}

export function subscribeToEncounterLoad(handler) {
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
