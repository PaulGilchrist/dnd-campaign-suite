import { SAVE_FAILED_COPY } from '../ui/saveErrorCopy.js';

// Exhausted-ladder strip copy (backlog 2026-12-05 run BE): once the bounded
// retry ladder burns all its rungs, NOTHING fires automatically anymore — a
// recovered server will NOT self-heal the queued document (live-proved: the
// unblocked lane stayed unsaved until a manual Retry). The generic copy reads
// as "it's still trying"; this variant tells the author the one remaining
// recovery path is the Retry click beside it.
export const SAVE_RETRY_EXHAUSTED_COPY = 'Automatic retries stopped — Retry to save.';

// Shared fail-fast decision for BOTH map-doc loaders (indoor
// components/map/hooks/useMapLoader.js + hex twin components/hex-map/hooks/
// useMapLoader.js). The bounded retry ladder (2s doubling, 30s cap, 6 rungs)
// exists for TRANSIENT refusals — dropped network, server restart, 5xx — where
// a later identical PUT can succeed. A 4xx from the whole-doc PUT is a
// DETERMINISTIC validator refusal (400 shape/whitelist "Map save rejected:
// …", 403 GM-only): re-PUTting the same bytes can never succeed, so each rung
// only burns a red "Error saving map data:" console line (witnessed climbing
// past 14). A 4xx therefore fails fast: the document stays queued behind the
// visible strip, no ladder timer arms, and the strip names the server's
// refusal reason instead of the generic transient copy.
//
// The refusal `status` is stamped onto the thrown Error by
// mapsService.saveMapData (transport rejects carry none, so they keep the
// ladder). Copy convention mirrors services/ui/saveErrorCopy.js: raw
// transport strings never render; only a server-authored refusal message does.

/**
 * True when a save rejection is a deterministic HTTP 4xx refusal — the same
 * payload can never succeed, so the retry ladder must not re-knock it.
 */
export function isDeterministicSaveRejection(error) {
    return Number.isInteger(error?.status) && error.status >= 400 && error.status < 500;
}

/**
 * Strip copy for a failed map-doc flush: the server's own refusal message on a
 * 4xx (it names the rejected fields — e.g. "Map save rejected: unknown map
 * field(s): bogusField — …"), otherwise the shared generic transient-failure
 * copy (network abort, 5xx, anything without a 4xx status).
 */
export function mapSaveFailureCopy(error) {
    if (isDeterministicSaveRejection(error) && error.message) return error.message;
    return SAVE_FAILED_COPY;
}
