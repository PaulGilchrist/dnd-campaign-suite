import { useState } from 'react';
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { raceHasFiendishLegacy, LEGACY_SPELLCASTING_ABILITIES } from '../../services/automation/handlers/class-other/fiendishLegacyHandler.js';
import './WizardStepSubrace.css';

function getSubraceTraits(selectedSubrace, ruleset) {
  if (!selectedSubrace) return [];
  const traits = [];
  if (selectedSubrace.damage_resistance) {
    // Disk shapes are mixed (races.json): Earth/Water Genasi carry arrays,
    // all other subraces strings. Render both via the house human-list join.
    const resistanceList = Array.isArray(selectedSubrace.damage_resistance)
      ? selectedSubrace.damage_resistance.join(', ')
      : selectedSubrace.damage_resistance;
    traits.push({
      name: 'Damage Resistance',
      description: `You have resistance to ${resistanceList} damage.`
    });
  }
  // F-993-D: subrace trait text lives under DIFFERENT keys per ruleset — 5e
  // rows carry `racial_traits` (the key race-rules/5e.js reads exclusively,
  // and the only trait key 5e subrace rows have), 2024 rows carry `traits`
  // (the key race-rules/2024.js reads exclusively — the 2024 Goliath
  // giant-ancestry subraces). ONE canonical read per edition, dispatched on
  // the ruleset prop the wizard already threads here (steps-config.js step 4)
  // — no dual-read: the disk census proves the keys are disjoint per row.
  // The former `traits`-only read made every 5e subrace trait (High Elf
  // Cantrip, Earth Walk, …) invisible in this card.
  const editionTraits = ruleset === '2024' ? selectedSubrace.traits : selectedSubrace.racial_traits;
  if (editionTraits) {
    traits.push(...editionTraits);
  }
  return traits;
}

function TraitDescription({ description }) {
  if (description.includes('<')) {
    return <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />;
  }
  return description;
}

function SubraceDetailCard({ subrace, traits, expanded, onToggle }) {
  return (
    <div className="subrace-detail-card">
      <div className="detail-card-header" onClick={onToggle}>
        <h3>
          <i className="fa-solid fa-dragon" />
          {subrace.name} Details
        </h3>
        <button className="toggle-details-btn" onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          {expanded ? 'Hide Details' : 'Show Details'}
        </button>
      </div>

      {expanded && (
        <div className="detail-card-body">
          {subrace.description && (
            <div className="detail-section">
              <h4>Description</h4>
              <div
                className="detail-content"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(subrace.description) }}
              />
            </div>
          )}

          {traits.length > 0 && (
            <div className="detail-section">
              <h4>Subrace Traits</h4>
              {traits.map((trait, index) => (
                <div key={index} className="trait-item">
                  <div className="trait-header">
                    <span className="trait-name">{trait.name}</span>
                  </div>
                  <div className="trait-description">
                    <TraitDescription description={trait.description} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// B1 — 2024 PHB Fiendish Legacy (Tiefling): "Intelligence, Wisdom, or
// Charisma is your spellcasting ability for the spells you cast with this
// trait (choose the ability when you select the legacy)." The choice rides
// the legacy selection: it renders once the legacy (subrace) is chosen, from
// the handler's exported validated set (one source — never a second
// hand-copied list), and persists through formData.fiendishLegacyAbility →
// the runtime _fiendishLegacyAbility key (useCharacterWizard stamp lane).
// Data-driven gate: the race row's fiendish_legacy trait (2024 races.json —
// racesData is the active ruleset's feed; the 5e Tiefling row carries no
// automation, so the group never renders on the 5e lane, whose book fixes
// Charisma with no choice).
function FiendishLegacyAbilityChoice({ race, formData, errors, onInputChange }) {
  if (!raceHasFiendishLegacy(race)) return null;
  return (
    <div className="form-group fiendish-legacy-ability">
      <label>Fiendish Legacy Spellcasting Ability *</label>
      <p className="fiendish-legacy-ability-note">
        Intelligence, Wisdom, or Charisma is your spellcasting ability for the spells you cast with
        your Fiendish Legacy — choose the ability when you select the legacy.
      </p>
      <div className="fiendish-legacy-ability-options">
        {LEGACY_SPELLCASTING_ABILITIES.map((abilityName) => (
          <label key={abilityName} className="fiendish-legacy-ability-option">
            <input
              type="radio"
              name="fiendishLegacyAbility"
              value={abilityName}
              checked={formData.fiendishLegacyAbility === abilityName}
              onChange={() => onInputChange('fiendishLegacyAbility', abilityName)}
            />
            {abilityName}
          </label>
        ))}
      </div>
      {errors.fiendishLegacyAbility && <span className="error-message">{errors.fiendishLegacyAbility}</span>}
    </div>
  );
}

function WizardStepSubrace({ stepNumber, formData, errors, racesData, ruleset, onInputChange }) {
  const [expanded, setExpanded] = useState(false);

  const selectedRaceName = formData.race?.name || '';
  const selectedRace = racesData.find(r => r.name === selectedRaceName);

  const subraces = selectedRace?.subraces || [];
  const hasSubraces = subraces.length > 0;
  const selectedSubraceName = formData.race?.subrace?.name || '';
  const selectedSubrace = hasSubraces
    ? subraces.find(s => s.name === selectedSubraceName)
    : null;

  const subraceTraits = getSubraceTraits(selectedSubrace, ruleset);

  return (
    <div className="wizard-step wizard-step-subrace">
      <h2>Step {stepNumber}: Subrace</h2>

      {!hasSubraces ? (
        <div className="no-subrace-message">
          <i className="fa-solid fa-circle-info" />
          <p>Your selected race ({selectedRaceName}) has no subraces. You can proceed to the next step.</p>
        </div>
      ) : (
        <>
          <div className="form-group">
            <label>Subrace *</label>
            <select
              value={selectedSubraceName}
              onChange={(e) => {
                onInputChange('race', {
                  ...formData.race,
                  subrace: { name: e.target.value }
                });
              }}
              className={errors.subrace ? 'error' : ''}
            >
              <option value="">Select a subrace</option>
              {subraces.map(subrace => (
                <option key={subrace.name} value={subrace.name}>{subrace.name}</option>
              ))}
            </select>
            {errors.subrace && <span className="error-message">{errors.subrace}</span>}
          </div>

          {selectedSubrace && (
            <>
              <FiendishLegacyAbilityChoice
                race={selectedRace}
                formData={formData}
                errors={errors}
                onInputChange={onInputChange}
              />
              <SubraceDetailCard
                subrace={selectedSubrace}
                traits={subraceTraits}
                expanded={expanded}
                onToggle={() => setExpanded(!expanded)}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export default WizardStepSubrace;
