import { useState } from 'react';
import RaceDetailCard from './RaceDetailCard.jsx';
import './WizardStepRace.css';

function WizardStepRace({ stepNumber, formData, errors, allRacesData, racesData, ruleset, onInputChange }) {
  const [expanded, setExpanded] = useState(false);

  const selectedRaceName = formData.race?.name || '';
  const selectedRace = racesData.find(r => r.name === selectedRaceName);
  const fullRaceData = allRacesData.find(r => r.name === selectedRaceName);

  const handleRaceChange = (e) => {
    onInputChange('race', {
      name: e.target.value,
      subrace: { name: '' }
    });
  };

  return (
    <div className="wizard-step wizard-step-race">
      <h2>Step {stepNumber}: Race</h2>

      <div className="form-group">
        <label>Race *</label>
        <select
          value={selectedRaceName}
          onChange={handleRaceChange}
          className={errors.race ? 'error' : ''}
        >
          <option value="">Select a race</option>
          {racesData.map(race => (
            <option key={race.name} value={race.name}>{race.name}</option>
          ))}
        </select>
        {errors.race && <span className="error-message">{errors.race}</span>}
      </div>

      {selectedRace && (
        <RaceDetailCard
          selectedRace={selectedRace}
          fullRaceData={fullRaceData}
          ruleset={ruleset}
          expanded={expanded}
          onToggle={() => setExpanded(!expanded)}
        />
      )}

      {/* Phase 6 flight (owner ruling 2026-12-31: fly speed is LISTED on the
          movement): the authored fly-speed door. The race card above shows the
          WALK speed the race authors; this input carries the character's own
          fly speed (feet, blank = ground-only). It rides formData straight into
          the character JSON on complete (useWizardForm merges characterData, so
          edit mode re-displays it), and charSummaryCalc seeds the movement
          accumulator from it — the sheet's Speed line then lists ", fly N ft."
          with zero display changes. Junk (non-number) never reaches the seed:
          the input is type=number and the seed reads numbers only. */}
      <div className="form-group">
        <label htmlFor="wizard-fly-speed">Fly speed (ft)</label>
        <input
          id="wizard-fly-speed"
          type="number"
          min="0"
          step="5"
          placeholder="Ground-only — leave blank"
          value={formData.flySpeed ?? ''}
          onChange={(e) => onInputChange('flySpeed', e.target.value === '' ? null : Number(e.target.value))}
        />
      </div>
    </div>
  );
}

export default WizardStepRace;
