/**
 * Plain-English banner copy for failed planner saves (improve 2026-12-05
 * run AR). A transport-level failure — an aborted or failed fetch — rejects
 * with a raw "Failed to fetch" transport string that must NEVER render as
 * visible strip copy (inventory reconcile doctrine owns the wording). The
 * raw error stays console-side: every caller logs the ORIGINAL error before
 * swapping in this one. Lives outside useEntityManagement.js on purpose:
 * the planner components' test rigs factory-mock that hook module, and a
 * new named export there would break every mock.
 */

export const SAVE_FAILED_COPY = 'Save failed — nothing was saved. Try again.';

/**
 * Swap a transport-level failure (fetch reject: TypeError "Failed to fetch"/
 * "Load failed", or an AbortError) for an Error carrying the plain-English
 * SAVE_FAILED_COPY, with the original preserved on `cause`. Anything else —
 * a server 4xx/5xx message or a handled 409 concurrent-edit conflict
 * (error.conflict, whose verbatim copy the banner + one-click "Reload list"
 * recovery key off) — passes through untouched.
 */
export function plainSaveError(error) {
  const isTransportFailure =
    error instanceof TypeError || error?.name === 'AbortError';
  if (!isTransportFailure || error.conflict) return error;
  const plain = new Error(SAVE_FAILED_COPY);
  plain.cause = error;
  return plain;
}
