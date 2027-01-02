import { VISITOR_COMBAT_ACCEPT_HINT } from '../../services/maps/travelSession.js';
import { MAX_TUNED_QTY } from '../../services/campaign/travelEventTuning.js';

const EVENT_ICONS = {
  combat: 'fa-solid fa-crosshairs',
  discovery: 'fa-solid fa-gem',
  hazard: 'fa-solid fa-triangle-exclamation',
  npc: 'fa-solid fa-handshake',
  weatherChange: 'fa-solid fa-cloud-rain',
  navigation: 'fa-solid fa-compass',
};

const EVENT_COLORS = {
  combat: '#c44',
  discovery: '#FFD700',
  hazard: '#e87040',
  npc: '#5ba0d9',
  weatherChange: '#8ab',
  navigation: '#b99',
};

const EVENT_TYPE_NAMES = {
  combat: 'Combat Encounter',
  discovery: 'Discovery',
  hazard: 'Hazard',
  npc: 'NPC Encounter',
  weatherChange: 'Weather Change',
  navigation: 'Navigation',
};

// One roster row: skull + qty + name, with the GM tuning steppers when the
// dialog's gate allows them (owner request 2027-01-02). The row's branches
// live HERE so the dialog's own complexity stays under the ceiling.
function MonsterRosterRow({ monster, index, canTune, onAdjustMonster }) {
  return (
    <li className="event-monster-item">
      <i className="fa-solid fa-skull"></i>
      {canTune && (
        <button
          type="button"
          className="event-qty-btn"
          onClick={() => onAdjustMonster(index, -1)}
          disabled={monster.qty <= 1}
          aria-label={`Remove one ${monster.name}`}
          title={`Remove one ${monster.name}`}
        >
          <i className="fa-solid fa-minus"></i>
        </button>
      )}
      <span className="event-monster-qty">{monster.qty}x</span>
      <span className="event-monster-name">{monster.name}</span>
      {canTune && (
        <button
          type="button"
          className="event-qty-btn"
          onClick={() => onAdjustMonster(index, 1)}
          disabled={monster.qty >= MAX_TUNED_QTY}
          aria-label={`Add one ${monster.name}`}
          title={`Add one ${monster.name}`}
        >
          <i className="fa-solid fa-plus"></i>
        </button>
      )}
    </li>
  );
}

// The encounter block: difficulty chip + total XP + the roster rows. Extracted
// from EventDialog (together with MonsterRosterRow's gate) so the dialog's own
// complexity stays under the ceiling — the block's branches ride HERE.
function EncounterBlock({ encounter, canTune, onAdjustMonster }) {
  return (
    <div className="event-encounter-info">
      <div className="event-encounter-header">
        <span className="event-encounter-difficulty" data-difficulty={encounter.difficultyLabel}>
          <i className="fa-solid fa-shield-halved"></i> {encounter.difficultyLabel}
        </span>
        <span className="event-encounter-xp">{encounter.totalXP} XP</span>
      </div>
      <ul className="event-monster-list">
        {encounter.monsters?.map((m, i) => (
          <MonsterRosterRow key={i} monster={m} index={i} canTune={canTune} onAdjustMonster={onAdjustMonster} />
        ))}
      </ul>
    </div>
  );
}

// GM encounter tuning gate (owner request 2027-01-02): the roster steppers
// are the GM's pre-accept lever on the generated quantity — same GM gate as
// the combat-accept consequence (a visitor tuning the roster the GM is about
// to spawn would be authoring the encounter, not seeing it). Every origin
// still SEES the tuned roster (the shared travel-pendingEvent key carries it).
function canTuneRoster(event, onAdjustMonster, isLocalhost) {
  return isLocalhost && event.type === 'combat'
    && typeof onAdjustMonster === 'function'
    && Array.isArray(event.encounter?.monsters);
}

// isLocalhost mirrors the app's per-origin GM law (isLocalhostBrowser/
// gmHost): fail-closed — a mount that does not pass it renders the visitor
// face. Only the combat-accept advisory branches on it; Skip/Reroll stay
// shared adjudication on every origin (run BG proved visitor Re-roll lands).
function EventDialog({ event, rerollsRemaining, onAccept, onSkip, onReroll, onAdjustMonster, isLocalhost = false }) {
  if (!event) return null;

  const icon = EVENT_ICONS[event.type] || 'fa-solid fa-circle';
  const color = EVENT_COLORS[event.type] || '#888';
  const typeName = EVENT_TYPE_NAMES[event.type] || 'Event';
  const tuneRoster = canTuneRoster(event, onAdjustMonster, isLocalhost);

  return (
    <div className="event-dialog-overlay">
      <div className="event-dialog">
        <div className="event-dialog-header" style={{ borderLeftColor: color }}>
          <span className="event-dialog-icon" style={{ color }}>
            <i className={icon}></i>
          </span>
          <div className="event-dialog-title-group">
            <span className="event-dialog-type">{typeName}</span>
            <span className="event-dialog-title">{event.title}</span>
          </div>
        </div>

        <div className="event-dialog-body">
          <p className="event-dialog-description">{event.description}</p>
          {event.encounter && (
            <EncounterBlock encounter={event.encounter} canTune={tuneRoster} onAdjustMonster={onAdjustMonster} />
          )}
          {/* Backlog 2026-10-25 (eve): accepting a non-combat npc event only logs
              travel/event_accept — no popup/state/spawn (HexMap.jsx handleEventAccept
              auto-effects combat + weatherChange only). Scope kept to `npc` per the
              backlog; discovery/hazard/navigation share the advisory-only lane but the
              copy below is encounter-specific. */}
          {event.type === 'npc' && (
            <p className="event-dialog-hint">
              <i className="fa-solid fa-circle-info"></i>
              <span>Accepting only records this encounter — the GM adjudicates it off-map. Nothing spawns automatically.</span>
            </p>
          )}
          {/* Visitor tier (bug-visitor-travel-event-accept-half-applies): the
              dialog is adopted from the shared travel-pendingEvent key on every
              tab, but a combat Accept's consequences are GM-only lanes — the
              HexMap handler refuses visitor presses before anything is
              consumed; this line says so BEFORE the dead click. */}
          {event.type === 'combat' && !isLocalhost && (
            <p className="event-dialog-hint">
              <i className="fa-solid fa-circle-info"></i>
              <span>{VISITOR_COMBAT_ACCEPT_HINT}</span>
            </p>
          )}
          <span className="event-dialog-terrain">Terrain: {event.terrain}</span>
        </div>

        <div className="event-dialog-actions">
          <button
            className="event-btn event-btn-accept"
            onClick={onAccept}
          >
            <i className="fa-solid fa-check"></i> Accept
          </button>
          <button
            className="event-btn event-btn-skip"
            onClick={onSkip}
          >
            <i className="fa-solid fa-xmark"></i> Skip
          </button>
          <button
            className="event-btn event-btn-reroll"
            onClick={onReroll}
            disabled={rerollsRemaining <= 0}
            title={rerollsRemaining > 0
                ? `Re-roll (${rerollsRemaining} left today; resets when you Camp)`
                : 'No re-rolls left today — Camp to start a new day'}
          >
            <i className="fa-solid fa-dice"></i> Re-roll
            {rerollsRemaining > 0 && <span className="reroll-count">({rerollsRemaining})</span>}
          </button>
        </div>
      </div>
    </div>
  );
}

export default EventDialog;
