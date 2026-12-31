import { formatTimestamp, formatEntryTypeLabel, getEntryText } from './log-utils.js';

// Generic fallback for entry types missing from Log.jsx's ENTRY_COMPONENTS
// registry (e.g. entries POSTed straight to the log API, or future types
// before they get a dedicated row). Keeps the shared audit trail honest:
// nothing is stored-but-invisible. The ai_* audit family renders through
// AiAuditEntry instead (family unification 2026-11-22).
export function GenericEntry({ entry }) {
  const typeLabel = formatEntryTypeLabel(String(entry.type ?? 'unknown'));
  // The canonical readable text (getEntryText resolves the stamped-`message`
  // roll/hp_change rows, the join `description` rows, and the session family's
  // `text` rows through one documented precedence). A row with NO readable
  // text at all renders an honest human sentence — NEVER a JSON excerpt: the
  // owner's log law (2027-01-01) is human English in every casing, and a raw
  // payload dump is code, not prose. The row itself stays visible (header +
  // this line), so nothing stored is invisible.
  const text = getEntryText(entry) ?? 'No readable description stored for this entry.';
  return (
    <div className="log-entry log-generic">
      <div className="log-entry-header">
        <span className="log-icon"><i className="fas fa-circle-info"></i></span>
        <span className="log-character">{entry.characterName}</span>
        <span className="log-generic-type">{typeLabel}</span>
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-generic-text">{text}</div>
    </div>
  );
}
