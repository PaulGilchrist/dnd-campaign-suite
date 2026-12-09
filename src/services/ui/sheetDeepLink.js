// Sheet deep-link parsing (backlog sheet-deeplink-precedence 2026-12-09): a
// shared "open THIS sheet" link looks like `/character/<name>?campaign=<c>`.
// Vite/Express serve the SPA bundle for any path, but until this lane existed
// the app ignored the URL entirely — the enter seam always seeded the first
// roster entry, so a fresh navigation opened the WRONG sheet under the right
// address. This module is the single pure parser for that URL shape; the
// adoption lanes live in hooks/ui/useSheetDeepLink.js (mirror of the
// post-rollback auto-select pattern, usePostRestoreNotice.js).

// `/character/<segment>` with nothing after it (a nested path like
// `/character/a/b` is NOT a sheet link — honest null, never a guess).
const SHEET_PATH = /^\/character\/([^/]+)\/?$/;

function decodeSegment(segment) {
    try {
        return decodeURIComponent(segment).trim();
    } catch {
        // A malformed percent-escape (`/character/100%%hero`) is a BAD link,
        // not a crash: fall back to the raw segment so the roster lookup
        // simply misses and the enter seam keeps its normal restore target.
        return segment.trim();
    }
}

/**
 * Parse the two deep-link faces from a Location-shaped source (defaults to the
 * live browser location; tests pass their own). Non-string pathname/search
 * (a stubbed jsdom location without them) parse to null, never throw.
 * @returns {{ campaign: string|null, characterName: string|null }}
 */
export function parseSheetDeepLink(location = globalThis.location) {
    const pathname = typeof location?.pathname === 'string' ? location.pathname : '';
    const search = typeof location?.search === 'string' ? location.search : '';

    const match = pathname.match(SHEET_PATH);
    const characterName = match ? decodeSegment(match[1]) : '';
    let campaign = '';
    try {
        campaign = (new URLSearchParams(search).get('campaign') || '').trim();
    } catch {
        campaign = '';
    }
    return {
        campaign: campaign || null,
        characterName: characterName || null,
    };
}
