import { formatTimestamp } from './log-utils.js';
import { TRAVEL_ACTION_CONFIG } from './TravelActionConfig.js';

// R5 lost-row copy (hex-crawl-travel-rework Phase 2): the step row's
// structured lost detail → one honest sentence. The drift face names the
// coin's side and the hex the party LANDED on; the refused-drift face says so
// loudly instead of inventing a position; the pass face re-orients.
function lostLineCopy(lost) {
  const check = `Survival check (${lost.who} rolled ${lost.roll} vs DC ${lost.dc})`;
  if (lost.pass) return `${check} — re-oriented.`;
  if (lost.driftedTo) {
    return `${check} — LOST: drifted ${lost.direction === 'left' ? 'LEFT' : 'RIGHT'} to (${lost.driftedTo.col}, ${lost.driftedTo.row}).`;
  }
  return `${check} — LOST: drift refused (both lateral sides off-board).`;
}

export function TravelEntry({ entry }) {
  const config = TRAVEL_ACTION_CONFIG[entry.action] || TRAVEL_ACTION_CONFIG.advance;
  const hexStr = entry.hex ? `(${entry.hex.col}, ${entry.hex.row})` : '';

  return (
    <div className="log-entry log-travel" style={{ borderLeftColor: config.color }}>
      <div className="log-entry-header">
        <span className="log-icon" style={{ color: config.color }}>
          <i className={`fas ${config.icon}`}></i>
        </span>
        <span className="log-travel-action" style={{ color: config.color }}>
          {config.label}
        </span>
        {hexStr && <span className="log-travel-coords">{hexStr}</span>}
        <span className="log-time">{formatTimestamp(entry.timestamp)}</span>
      </div>
      <div className="log-travel-details">
        {entry.terrain && (
          <span className="log-travel-terrain">
            <i className="fas fa-mountain"></i> {entry.terrain}
          </span>
        )}
        {entry.weather && (
          <span className="log-travel-weather">
            <i className={`fas fa-${entry.weatherIcon || 'sun'}`}></i> {entry.weather}
          </span>
        )}
      </div>
      {/* Authored prose line (travel-route-choices plan): the route/
          knowledge/refusal rows carry their own canonical `message` (route
          name, rolled check, refusal reason) — the generic travel rows carry
          none and render exactly as before. */}
      {entry.message && (
        <div className="log-travel-message">{entry.message}</div>
      )}
      {/* R5 (Phase 2): the lost check's authored detail — rides the same
          prose-line face as the route/refusal rows' `message`. */}
      {entry.lost && (
        <div className="log-travel-message">{lostLineCopy(entry.lost)}</div>
      )}
      {entry.eventTitle && (
        <div className="log-travel-event">
          <span className="log-travel-event-type">{entry.eventType}</span>
          <span className="log-travel-event-title">{entry.eventTitle}</span>
        </div>
      )}
      {/* Owner 2026-12-27 (Chronicle-as-story): the fired event's description
          prose rides the row in the authored-prose face — the Chronicle reads
          as the STORY in the event's own words. A dedicated face on purpose:
          a row that also carries the dismount/beach note keeps both lines. */}
      {entry.eventDescription && (
        <div className="log-travel-message">{entry.eventDescription}</div>
      )}
    </div>
  );
}
