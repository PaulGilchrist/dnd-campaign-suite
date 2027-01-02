import { useState } from 'react';
import { summarizeEffects } from '../../services/campaign/travelEventPool.js';
import TallyPips from '../common/TallyPips.jsx';

/**
 * Travel challenge modal (travel-events-expansion plan §1) — the shared
 * resolution surface for the skill-challenge mechanic. Rides the
 * `travel-activeChallenge` key on EVERY device (server-first, SSE-synced):
 * title/description, the approach buttons (ability + DC visible), the live
 * success/failure tally, and who rolled what.
 *
 * WHO ROLLS: any party member attempts an available approach FROM THEIR OWN
 * DEVICE — their character (this device's sidebar-selected character, the
 * ownership-tint identity lane), their bonus, through the canonical dice lane
 * (the caller rolls rollD20; the lane owns the modifier/DC/tally math). Each
 * approach is usable ONCE per character per challenge — the button shows who
 * already tried and refuses a second attempt with the reason (the lane's
 * refusal carries the visible reason; the button pre-gates the obvious case).
 *
 * WHO CONFIRMS: Phase 1 is GM-driven (owner ruling 2026-12-09) — the outcome
 * is DETERMINED at a threshold (or by exhausting every approach × character
 * pair) but APPLIED only by the GM's adjudicate/confirm press. The GM row
 * renders the three outcomes; the determined one is highlighted "ready".
 * Visitors see the same board read-only plus their own roll buttons.
 *
 * The challenge WAITS INDEFINITELY (adjudication-prompt law): no timers, no
 * auto-resolve, no auto-decisions — every state change is a press somewhere.
 *
 * Faces live in small hoisted components (the repo's complexity-ceiling law —
 * TravelPanel's TravelHeaderMessage pattern): the main export stays a
 * composition of them. Dark chrome throughout (the travel panel's theme-
 * agnostic dark law — NarrationControl.css `.travel-panel` override precedent).
 */
const KIND_META = {
  puzzle: { icon: 'fa-puzzle-piece', label: 'Puzzle' },
  chase: { icon: 'fa-person-running', label: 'Chase' },
  social: { icon: 'fa-handshake', label: 'Social Encounter' },
  hazard: { icon: 'fa-triangle-exclamation', label: 'Hazard' },
  setpiece: { icon: 'fa-crown', label: 'Set-Piece' },
};

const OUTCOME_META = {
  success: { label: 'Success', icon: 'fa-circle-check' },
  partial: { label: 'Partial Success', icon: 'fa-circle-half-stroke' },
  fail: { label: 'Failure', icon: 'fa-circle-xmark' },
};

const OUTCOME_ORDER = ['success', 'partial', 'fail'];

function ChallengeHeader({ challenge }) {
  const kind = KIND_META[challenge.kind] || { icon: 'fa-circle', label: 'Challenge' };
  return (
    <div className="travel-challenge-header">
      <span className="travel-challenge-kind-icon">
        <i className={`fa-solid ${kind.icon}`}></i>
      </span>
      <div className="travel-challenge-title-group">
        <span className="travel-challenge-kind-label">
          {kind.label}
          {challenge.source === 'journey' && <span className="travel-challenge-source"> · Journey set-piece</span>}
        </span>
        <span className="travel-challenge-title">{challenge.title}</span>
      </div>
    </div>
  );
}

function ChallengeTally({ challenge }) {
  const successes = challenge.successes || 0;
  const failures = challenge.failures || 0;
  return (
    <div className="travel-challenge-tally" data-testid="travel-challenge-tally">
      <span className="travel-challenge-tally-row">
        <span className="travel-challenge-tally-label travel-challenge-tally-success">Successes</span>
        <TallyPips count={successes} needed={challenge.successesNeeded} tone="success" />
        <span className="travel-challenge-tally-count">{successes} / {challenge.successesNeeded}</span>
      </span>
      <span className="travel-challenge-tally-row">
        <span className="travel-challenge-tally-label travel-challenge-tally-fail">Failures</span>
        <TallyPips count={failures} needed={challenge.failuresAllowed} tone="fail" />
        <span className="travel-challenge-tally-count">{failures} / {challenge.failuresAllowed}</span>
      </span>
    </div>
  );
}

// The outcome banner + effects preview once a threshold has been reached (or
// every approach × character pair tried). The GM's confirm press applies it;
// visitors are told the GM will.
function ChallengeOutcomeBanner({ challenge, isLocalhost }) {
  if (!challenge.outcome) return null;
  const meta = OUTCOME_META[challenge.outcome] || OUTCOME_META.fail;
  const effects = challenge.outcome === 'success'
    ? challenge.onSuccess?.effects
    : challenge.outcome === 'partial'
      ? challenge.onPartial?.effects
      : challenge.onFail?.effects;
  return (
    <div className={`travel-challenge-outcome travel-challenge-outcome-${challenge.outcome}`}>
      <span className="travel-challenge-outcome-label">
        <i className={`fa-solid ${meta.icon}`}></i> Outcome determined: {meta.label}
      </span>
      <span className="travel-challenge-outcome-effects">{summarizeEffects(effects)}</span>
      {!isLocalhost && (
        <span className="travel-challenge-outcome-waiting">The GM will confirm and apply it.</span>
      )}
    </div>
  );
}

function ChallengeApproachRow({ challenge, index, roller, onRoll }) {
  const approach = challenge.approaches[index];
  const attempts = (challenge.attempts || []).filter((a) => a.approachIndex === index);
  const triedByRoller = !!roller && attempts.some((a) => a.character === roller);
  const decided = !!challenge.outcome;
  const canRoll = !!roller && !triedByRoller && !decided && typeof onRoll === 'function';
  const rollTitle = canRoll
    ? `Roll ${approach.ability} as ${roller}`
    : triedByRoller
      ? `${roller} has already tried this approach.`
      : decided
        ? 'The outcome is already determined.'
        : 'Choose your character first.';
  return (
    <div className="travel-challenge-approach" data-testid={`travel-challenge-approach-${index}`}>
      <div className="travel-challenge-approach-head">
        <span className="travel-challenge-approach-label">{approach.label}</span>
        <span className="travel-challenge-approach-dc">{approach.ability} · DC {approach.dc}</span>
        <button
          type="button"
          className="travel-challenge-roll"
          data-testid={`travel-challenge-roll-${index}`}
          onClick={() => onRoll(index, roller)}
          disabled={!canRoll}
          title={rollTitle}
        >
          <i className="fa-solid fa-dice-d20"></i> Roll
        </button>
      </div>
      {attempts.length > 0 && (
        <ul className="travel-challenge-attempts">
          {attempts.map((a, i) => (
            <li key={i} className={`travel-challenge-attempt${a.success ? ' success' : ' failure'}`}>
              <span className="travel-challenge-attempt-character">{a.character}</span>
              <span className="travel-challenge-attempt-math">
                {a.roll}{a.modifier >= 0 ? ` + ${a.modifier}` : ` - ${Math.abs(a.modifier)}`} = {a.total}
              </span>
              <span className="travel-challenge-attempt-result">
                {a.success ? `success (DC ${a.dc})` : `failure (DC ${a.dc})`}
              </span>
              <span className="travel-challenge-attempt-text">{a.success ? approach.successText : approach.failureText}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The roller identity lane: this device's sidebar-selected character (the
// ownership-tint identity — localCharacterName) when it is in the roster;
// otherwise an explicit roster pick (never a silent roll as someone else).
function ChallengeRollerRow({ roster, roller, onSelectRoller }) {
  if (roster.length === 0) {
    return (
      <span className="travel-challenge-roller-empty">
        No characters in the campaign — the GM can still adjudicate.
      </span>
    );
  }
  if (roller) {
    return (
      <span className="travel-challenge-roller">
        <i className="fa-solid fa-user"></i> Rolling as <strong>{roller}</strong>
      </span>
    );
  }
  return (
    <label className="travel-challenge-roller travel-challenge-roller-select">
      <i className="fa-solid fa-user"></i> Rolling as
      <select value="" onChange={(e) => onSelectRoller(e.target.value)} aria-label="Choose your character">
        <option value="" disabled>Choose your character…</option>
        {roster.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>
  );
}

// The GM's adjudicate/confirm row (Phase 1: GM-driven). One mechanism for both
// faces: the three outcomes resolve the challenge with the chosen effects; the
// DETERMINED outcome is highlighted "ready" (confirm), the others stay clickable
// (override). Visitors never render this row.
function ChallengeAdjudicateRow({ challenge, isLocalhost, onResolve }) {
  if (!isLocalhost || typeof onResolve !== 'function') return null;
  return (
    <div className="travel-challenge-adjudicate">
      <span className="travel-challenge-adjudicate-label">
        {challenge.outcome ? 'Confirm (or override):' : 'Adjudicate:'}
      </span>
      {OUTCOME_ORDER.map((outcome) => {
        const meta = OUTCOME_META[outcome];
        const ready = challenge.outcome === outcome;
        return (
          <button
            key={outcome}
            type="button"
            className={`travel-challenge-resolve travel-challenge-resolve-${outcome}${ready ? ' ready' : ''}`}
            data-testid={`travel-challenge-resolve-${outcome}`}
            onClick={() => onResolve(outcome)}
            title={ready
              ? `Outcome reached — confirm and apply ${meta.label.toLowerCase()}`
              : `Override — resolve as ${meta.label.toLowerCase()}`}
          >
            <i className={`fa-solid ${meta.icon}`}></i> {meta.label}
          </button>
        );
      })}
    </div>
  );
}

// The GM's camp-night FORCE row (owner clarification 2027-01-02: the roll is
// the app's suggestion — on the camp modal the GM may force the night combat
// encounter instead of the roll). Rendered ONLY on the camp's owed instance
// (source 'camp' + nightWatch true) on the GM face: while the foraging waits,
// the GM arms the beat (`nightForce` rides the shared key — every device sees
// the armed face); the encounter fires, forced, when the adjudication lands.
// Camps stay every-origin; the force lever is GM agency.
function CampNightWatchRow({ challenge, isLocalhost, onForceCampEncounter }) {
  if (!isLocalhost || typeof onForceCampEncounter !== 'function') return null;
  if (challenge.source !== 'camp' || challenge.nightWatch !== true) return null;
  if (challenge.nightForce === true) {
    return (
      <div className="travel-challenge-nightwatch travel-challenge-nightwatch-forced" data-testid="travel-challenge-nightwatch-forced">
        <i className="fa-solid fa-moon"></i>
        <span>The GM has forced the night encounter — it fires when this foraging is adjudicated.</span>
      </div>
    );
  }
  return (
    <div className="travel-challenge-nightwatch" data-testid="travel-challenge-nightwatch">
      <span className="travel-challenge-nightwatch-label">
        <i className="fa-solid fa-moon"></i> Night watch:
      </span>
      <button
        type="button"
        className="travel-challenge-force-night"
        data-testid="travel-challenge-force-night"
        onClick={onForceCampEncounter}
        title="Force a night combat encounter when the foraging is adjudicated — instead of the app's suggested roll (the roll is the suggestion; the GM does what is most appropriate for the story)"
      >
        <i className="fa-solid fa-moon"></i> Provoke Camp Encounter
      </button>
    </div>
  );
}

// The roster derivation (validate-first, the no-fallback law — family #2's
// proven shape): the roster IS the pick-identity lane, so every pick option
// must be a usable non-empty string name. The old `c?.name || c` fallback
// leaked a nameless entry's raw object into the options — rendered as
// `[object Object]` and dispatchable BY REFERENCE as the roller name. A
// nameless entry is dropped loudly; the roster simply refuses it (the
// existing empty-roster face covers the all-dropped outcome).
function rosterNames(characters) {
  const names = [];
  for (const c of Array.isArray(characters) ? characters : []) {
    if (!c || typeof c.name !== 'string' || c.name.trim() === '') {
      console.error('[TravelChallengeModal] roster dropping a character entry without a usable name — the roller identity lane requires a non-empty char.name:', c);
      continue;
    }
    names.push(c.name);
  }
  return names;
}

function TravelChallengeModal({ challenge, characters, localCharacterName, isLocalhost, onRoll, onResolve, onForceCampEncounter }) {
  // The roster-pick fallback state (per-client UI, never game state): only
  // used when this device's selected character is not in the roster — and
  // only while the pick itself is still in the roster (validate-first at the
  // derivation: a roster change that removes the picked character re-arms the
  // select, so a roll can never dispatch for a removed character).
  const [pickedRoller, setPickedRoller] = useState(null);
  if (!challenge || typeof challenge !== 'object' || !Array.isArray(challenge.approaches)) return null;

  const roster = rosterNames(characters);
  const roller = roster.includes(localCharacterName)
    ? localCharacterName
    : (roster.includes(pickedRoller) ? pickedRoller : null);

  return (
    <div className="travel-challenge-overlay">
      <div className="travel-challenge-modal" data-testid="travel-challenge-modal" role="dialog" aria-label={`Journey challenge: ${challenge.title}`}>
        <ChallengeHeader challenge={challenge} />
        <div className="travel-challenge-body">
          <p className="travel-challenge-description">{challenge.description}</p>
          {challenge.grantedSuccess && (
            <p className="travel-challenge-granted">
              <i className="fa-solid fa-circle-info"></i>
              <span>The party's knowledge of the land — this challenge starts with 1 success.</span>
            </p>
          )}
          <ChallengeTally challenge={challenge} />
          <ChallengeOutcomeBanner challenge={challenge} isLocalhost={isLocalhost} />
          <div className="travel-challenge-approaches">
            {challenge.approaches.map((approach, index) => (
              <ChallengeApproachRow
                key={`${approach.label}-${index}`}
                challenge={challenge}
                index={index}
                roller={roller}
                onRoll={onRoll}
              />
            ))}
          </div>
        </div>
        <div className="travel-challenge-footer">
          <ChallengeRollerRow
            roster={roster}
            roller={roller}
            onSelectRoller={setPickedRoller}
          />
          <span className="travel-challenge-terrain">Terrain: {challenge.terrain}</span>
        </div>
        {/* The camp night watch's GM force door (owner clarification 2027-01-02)
            rides the camp modal: the foraging resolves first, then the owed
            night beat (forced or rolled) fires on this adjudication. */}
        <CampNightWatchRow
          challenge={challenge}
          isLocalhost={isLocalhost}
          onForceCampEncounter={onForceCampEncounter}
        />
        <ChallengeAdjudicateRow challenge={challenge} isLocalhost={isLocalhost} onResolve={onResolve} />
      </div>
    </div>
  );
}

export default TravelChallengeModal;
