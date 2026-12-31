// @maintained-by-ai
// Mark-as-Played recap prompt (QA backlog 2026-11-24: retires the lane's native
// window.prompt, which blocked the automation harness until browser_handle_dialog
// and gave the input no in-app Preview). Rides the shared DeleteConfirmModal
// role="dialog" chrome exactly like the delete-confirm family (Escape/backdrop/
// Cancel zero-write, Tab trap, initial focus on the dialog's first focusable
// element). Because this dialog is a PROMPT, the first focusable element is the
// recap textarea — children render before the action row, so the family's
// focus law lands the user straight on the input. The Preview line is the exact
// text the confirm writes: both lanes call buildSessionPlayedLogText (shared
// with sessionPlannerUtils), so preview and campaign-log row can never drift.
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import { buildSessionPlayedLogText } from '../../services/campaign/sessionPlannerUtils.js';

// Compact one-line digest summary for the recap prompt (P3-02): the GM closes
// the session knowing what is STILL loose. PHRASING-SAFE by the same law as
// the Preview line — the shared shell renders children inside a <p>, so this
// is block-display spans only, never a div/list. null/empty threads render
// nothing (the digest section in the planner is the full surface).
function threadsSummaryLine(threads) {
    if (!threads) return null;
    const parts = [];
    if (threads.openQuests.length > 0) {
        parts.push(`${threads.openQuests.length} open quest${threads.openQuests.length === 1 ? '' : 's'}`);
    }
    if (threads.unseenNpcs.length > 0) {
        parts.push(`${threads.unseenNpcs.length} unseen NPC${threads.unseenNpcs.length === 1 ? '' : 's'}`);
    }
    if (threads.factionDrift.rows.length > 0) {
        parts.push(`faction drift in ${threads.factionDrift.rows.length}`);
    }
    if (threads.carriedHooks && (threads.carriedHooks.unchecked.length > 0 || threads.carriedHooks.notes !== '')) {
        parts.push(`leftovers from ${threads.carriedHooks.sessionName}`);
    }
    return parts.length > 0 ? `Still loose: ${parts.join(' · ')}.` : null;
}

// `pendingSession` is the staged editingSession (null = closed). The displayed
// name mirrors the confirm path's law: the LIVE form name when typed, else the
// row's original — so the Preview names exactly what the row will write.
function SessionPlayedModal({ pendingSession, formData, recap, onRecapChange, onCancel, onConfirm, looseThreads = null }) {
  if (!pendingSession) return null;
  const sessionName = (formData?.name || '').trim() || pendingSession.name;
  const threadsLine = threadsSummaryLine(looseThreads);
  return (
    <DeleteConfirmModal
      titleId="sessions-played-title"
      title="Mark Session as Played"
      confirmLabel="Confirm"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      <label className="sessions-played-recap-label" htmlFor="session-played-recap">
        Session recap (optional) — added to the campaign log:
      </label>
      {/* P3-02: the compact loose-threads line sits between the label and the
          textarea — phrasing-safe spans, see threadsSummaryLine above. */}
      {threadsLine && (
        <span className="sessions-played-threads" aria-live="polite">
          <i className="fa-solid fa-compass" aria-hidden="true" /> {threadsLine}
        </span>
      )}
      <textarea
        id="session-played-recap"
        className="ct-textarea sessions-played-recap-input"
        rows={2}
        value={recap}
        onChange={(e) => onRecapChange(e.target.value)}
        placeholder="How did it go?"
      />
      {/* PHRASING children only: the shared shell renders children inside a
          <p>, and React throws a hydration error for <div> in <p> (live on the
          first ride of this dialog). The spans are block-display via CSS. */}
      <span className="sessions-played-preview" aria-live="polite">
        <span className="sessions-played-preview-label">Preview</span>
        <span className="sessions-played-preview-row">
          {buildSessionPlayedLogText(sessionName, recap)}
        </span>
      </span>
    </DeleteConfirmModal>
  );
}

export default SessionPlayedModal;
