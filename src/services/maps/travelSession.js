import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { isLocalhostBrowser } from '../ui/isLocalhostBrowser.js';

/**
 * Per-tab identity for shared-state provenance
 * (bug-hex-trip-clobbered-by-second-client). A TRIP is shared campaign state,
 * but WHICH TAB started it is not — sessionStorage scopes the token to this
 * browser tab and survives a reload/reopen (the exact case the reopen +
 * toggle-off cancel used to destroy), while a second tab mints its own token
 * and can therefore never be mistaken for the owner. sessionStorage holds a
 * random UI-identity ONLY (like an SSE connection id) — zero game state, so
 * the server-first rule is untouched; the SHARED half of the stamp
 * (`travel-started-by`) rides the campaign change-data store like every
 * other travel byte.
 *
 * The shared stamp is a { token, label } record (improve 2026-12-05 run-AY
 * proposer attribution): `token` stays the ownership byte every guard
 * compares against getSessionId(), and `label` is this client's honest
 * display name — 'GM' on a localhost tab, `Client <short-id>` on a network
 * tab (the same trust-tier read isLocalhostBrowser gives every other shared-
 * table lane) — so a panel auto-opened by ANOTHER client can show "travel
 * proposed by …" instead of feeling like a hijack.
 */
const TOKEN_KEY = 'dnd-session-token';
export const TRIP_OWNER_KEY = 'travel-started-by';

export function getSessionId() {
    let id = window.sessionStorage.getItem(TOKEN_KEY);
    if (!id) {
        id = (window.crypto?.randomUUID?.() ?? `s-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
        window.sessionStorage.setItem(TOKEN_KEY, id);
    }
    return id;
}

/** This tab's display label for shared-table attribution. */
export function getClientLabel() {
    if (isLocalhostBrowser()) return 'GM';
    return `Client ${getSessionId().slice(0, 4)}`;
}

/** The stamped value the quiet-arming press writes into TRIP_OWNER_KEY. */
export function tripOwnerStamp() {
    return { token: getSessionId(), label: getClientLabel() };
}

/** Token half of a stored stamp ('' when absent or malformed). */
export function tripStampToken(stored) {
    return stored && typeof stored === 'object' && typeof stored.token === 'string' ? stored.token : '';
}

/** Label half of a stored stamp ('' when absent or malformed). */
export function tripStampLabel(stored) {
    return stored && typeof stored === 'object' && typeof stored.label === 'string' ? stored.label : '';
}

/** The tab that owns the live trip, per the shared stamp ('' = unclaimed). */
export function getTripOwner(campaignName) {
    if (!campaignName) return '';
    return tripStampToken(getRuntimeValue('campaign', TRIP_OWNER_KEY));
}

/** Shared stamp cleared ⇒ no session owns the trip anymore. */
export function releaseTripOwner(campaignName) {
    if (!campaignName) return;
    setRuntimeValue('campaign', TRIP_OWNER_KEY, null, campaignName);
}

/**
 * Arrival copy (improve 2026-11-11 arrival-echo-notice). Pinned here because
 * the PRODUCER (useTravelManagement's final advance writes TRIP_ARRIVAL_MESSAGE
 * into travel-lastMessage) and the CONSUMERS (the arrival toast copy shared by
 * the presser's handleAdvance trigger and the observer's echo notice) must
 * byte-match — the echo detection compares travel-lastMessage against
 * TRIP_ARRIVAL_MESSAGE, and that key survives arrival by design while the
 * panel that used to render it unmounts.
 */
export const TRIP_ARRIVAL_MESSAGE = 'The party has arrived at their destination.';
export const TRIP_ARRIVAL_TOAST_MESSAGE = 'Arrived at destination — travel complete';

/**
 * Zero-budget forced-march refusal copy (bug-forced-march-budget-dedupe-zero-
 * penalty). The PRODUCER (useTravelManagement's forcedMarch() refusal branch,
 * which writes it into travel-lastMessage) and the CONSUMER (TravelPanel's
 * stale-refusal message-row gate) must byte-match — the same shared-copy-
 * module law as TRIP_ARRIVAL_MESSAGE above, and exporting copy from a
 * component file would trip react-refresh. The panel gate identifies the
 * refusal precisely: when a budget re-bake (pace change, Camp) lifts
 * travel-dailyBudget above zero the causing condition no longer holds, so
 * the line stops rendering (the stored byte survives — suppression is
 * render-side, like the stale-arrival gate).
 */
export const FM_ZERO_BUDGET_MESSAGE =
    'Cannot forced march — the day\'s travel budget is already spent to zero.';

/**
 * Visitor-origin combat-accept refusal copy (bug-visitor-travel-event-accept-
 * half-applies): a combat event's Accept consequences (battle-map spawn, the
 * initiative-board replace, the turn pointer, the session phase) ride GM-only
 * server lanes, so a network-origin Accept now refuses BEFORE anything
 * consumes the shared event. The EventDialog advisory line and the HexMap
 * refusal toast share this module so the two faces stay honest (arrival-copy
 * precedent above; exporting copy from a component file would also trip
 * react-refresh). The toast anchors on the server's lane refusal wording
 * ("Access denied: GM-only feature", maps.js/gmGuard) — the app's posture on
 * every visitor-denied affordance.
 */
export const VISITOR_COMBAT_ACCEPT_REFUSAL =
    'Access denied: GM-only feature — only the GM can Accept a combat encounter. Nothing was changed.';
export const VISITOR_COMBAT_ACCEPT_HINT =
    'Only the GM can Accept a combat encounter — the battle-map spawn and initiative start are GM-only. Skip and Re-roll are available to everyone at the table.';

/**
 * Visitor-origin route-choice refusal (travel-route-choices plan, owner ruling
 * 2026-12-09: route choice is GM-only on outdoor maps). With journey choices
 * enabled, a destination click IS the route-commit affordance, so a network
 * origin refuses it with a named toast + one advisory audit row instead of
 * silently committing the single A* path (the pre-feature behavior every
 * origin keeps while the feature is OFF). The anchor wording matches the
 * server's lane refusal ("Access denied: GM-only feature") — the app's
 * posture on every visitor-denied affordance (VISITOR_COMBAT_ACCEPT_REFUSAL
 * precedent above).
 */
export const ROUTE_CHOICE_VISITOR_REFUSAL =
    'Access denied: GM-only feature — only the GM can choose a route. Ask the GM to pick the road for the party.';
