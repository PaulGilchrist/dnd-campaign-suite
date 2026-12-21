import { formatTimestamp } from './log-utils.js';

// Dedicated temp-HP log-row class (owner ruling 2026-12-20 W-LOGFAMILY,
// Class-D log family — digest #7): temp HP is NEITHER the heal hp_change
// family (the B3-5 sign-stamp law governs healing rows) NOR a bare
// ability_use, so every temp-HP grant producer records its grant in this one
// row class — same row class → same stamps:
//   { type: 'temp_hp', targetName, amount, sourceName, description }
// The face reuses the hp_change family's temp-HP chrome (log-temp-hp +
// fa-shield — HpChangeEntry's isTempHp face, LogHpHealingEntry.jsx) so the
// log reads as one temp-HP vocabulary; the row CLASS is distinct (its own
// registry key + renderer), never an hp_change row.
export function TempHpEntry({ entry }) {
  return (
    <div className="log-entry log-hp-change log-temp-hp">
      <div className="log-entry-header">
        <span className="log-icon">
          <i className="fas fa-shield"></i>
        </span>
        <span className="log-character">{entry.targetName}</span>
        <span className="log-name">Temporary Hit Points</span>
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-hp-details">
        <span className="log-hp-delta">+{entry.amount} temp HP</span>
        {entry.sourceName && <span className="log-roll-info"> ({entry.sourceName})</span>}
      </div>
    </div>
  );
}