/**
 * Payload adoption for the `<kind>-list-<campaign>` SSE frame family
 * (improve 2026-12-07 drafts-approve-payload-adoption).
 *
 * Every producer of these frames carries the mutation ITSELF, not just a
 * signal, so a mounted list view merges the frame instead of re-fetching its
 * whole lane. ONE canonical frame shape (the server routes publish exactly
 * this):
 *
 *   { action: 'created', id, row } — row is the kind's list-GET projection
 *   { action: 'updated', id, row } — id is the row's list identity
 *   { action: 'renamed', id, row } — id is the OLD identity, row carries the new
 *   { action: 'deleted', id }       — the row retired from the list
 *   { action: 'replaced', rows }    — whole-list POST lane (uuid-array kinds)
 *
 * `id` is the row's LIST identity: row.id for uuid-array kinds
 * (factions/quests/notes), row.name for the name-keyed PUT-upsert lanes
 * (settlements/npcs/sessions/encounters), the slug for maps. Frame-row merges
 * stay idempotent — a self-echoed frame landing after the acting tab's own
 * re-load is a replace with the same row, never a duplicate.
 *
 * Frames whose action never changes the row set (the maps lane's
 * activated/deactivated twins) pass through untouched. A row-mutating frame
 * missing its payload is a PRODUCER bug — surface it via console.error and
 * leave state untouched; there is no refetch fallback (no-legacy law: the
 * payload is always sufficient).
 */

const missing = (frame, what) => {
  console.error(`[listFrameAdoption] ${frame?.action} frame without ${what} — producer bug, list left untouched:`, frame);
};

/** Insert/replace for a created/updated/renamed frame. 'renamed' addresses
 *  the row by its OLD identity (frame.id); created/updated by the row's own
 *  identity. Matching either never duplicates a row whose identity moved. */
function upsertFrame(rows, frame, idOf, isRename) {
  const row = frame.row;
  if (!row || typeof row !== 'object' || idOf(row) == null) {
    missing(frame, 'a row payload');
    return rows;
  }
  const oldId = isRename ? frame.id : (frame.id ?? idOf(row));
  const rowId = idOf(row);
  const index = rows.findIndex(r => idOf(r) === oldId || idOf(r) === rowId);
  if (index === -1) return [...rows, row];
  if (rows[index] === row) return rows;
  const next = rows.slice();
  next[index] = row;
  return next;
}

/** Merge one `<kind>-list` frame into a local list state array. */
export function applyListFrame(rows, frame, { idOf }) {
  switch (frame?.action) {
    case 'created':
    case 'updated':
      return upsertFrame(rows, frame, idOf, false);
    case 'renamed':
      return upsertFrame(rows, frame, idOf, true);
    case 'deleted': {
      if (frame.id == null) {
        missing(frame, 'an id payload');
        return rows;
      }
      return rows.filter(r => idOf(r) !== frame.id);
    }
    case 'replaced': {
      if (!Array.isArray(frame.rows)) {
        missing(frame, 'a rows payload');
        return rows;
      }
      return frame.rows;
    }
    default:
      // Row-set-neutral frames (maps activated/deactivated twins) and unknown
      // actions carry no list mutation to merge.
      return rows;
  }
}

/**
 * The Drafts panel variant: its per-kind lane holds ONLY the kind's draft
 * rows. The same merge runs, then the lane re-derives its draft filter — a
 * promoted row (draft flag gone) retires itself, a staged row (draft:true)
 * lands or updates in place.
 */
export function applyDraftListFrame(rows, frame, cfg) {
  return applyListFrame(rows, frame, cfg).filter(row => row.draft === true);
}
