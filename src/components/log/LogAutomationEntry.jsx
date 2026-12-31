import { formatTimestamp, formatEntryTypeLabel } from './log-utils.js';

export function AutomationEntry({ entry }) {
  return (
    <div className="log-entry log-automation">
      <div className="log-entry-header">
        <span className="log-icon"><i className="fas fa-wand-sparkles"></i></span>
        <span className="log-character">{entry.creatureName || entry.characterName || 'Automation'}</span>
        {/* Owner law 2027-01-01: human English, never a code identifier — an
            automation row WITHOUT a human-authored name shows its type
            humanized ('party_joined_initiative' -> 'Party Joined Initiative'),
            never the raw key. */}
        <span className="log-name">{entry.name || formatEntryTypeLabel(entry.automationType || '') || 'Automation'}</span>
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-automation-details">
        {entry.description && <span>{entry.description}</span>}
      </div>
    </div>
  );
}
