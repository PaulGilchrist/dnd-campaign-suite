import './EncounterBuilder.css';
import { useMemo } from 'react';
import usePartyAttacks from '../../hooks/ui/usePartyAttacks.js';
import { totalMonsterAttacks } from '../../services/encounters/monsterAttackCount.js';

// Action-economy readout for the Encounter Builder (GM encounter balancing):
// the party's attacks per round (Attack action + Extra Attack — the
// usePartyAttacks hook resolves the class-table legs) vs the draft's monster
// attacks (Σ qty × attacks-per-turn, runtime-derived from the stat blocks by
// totalMonsterAttacks). Lives below the summary panel as its own component so
// EncounterBuilder stays at its statement ceiling and the summary panel keeps
// its presentational props-verbatim contract.
//
// Honesty faces: the party side is an em-dash while the class-table cache
// resolves (null); a selected monster with no determinate count (variable
// Multiattack like the Hydra's, or an unresolvable stub ref) rides the dagger
// marker on the monster total and its own table row shows "—", so neither
// total is ever silently short or fabricated.
function EncounterActionEconomy({ characters, selectedMonsters }) {
  const partyAttacks = usePartyAttacks(characters);
  const monsterAttacks = useMemo(
    () => totalMonsterAttacks(selectedMonsters),
    [selectedMonsters]
  );

  return (
    <div className="summary-action-economy" data-testid="summary-action-economy">
      <span className="summary-label">Action Economy</span>
      <div className="action-economy-row">
        <span
          className="action-economy-side"
          title="Attacks the party makes per round (Attack action + Extra Attack)"
        >
          <i className="fa-solid fa-users" aria-hidden="true" />
          Party
          <strong data-testid="action-economy-party">
            {partyAttacks === null ? '—' : partyAttacks}
          </strong>
        </span>
        <span className="action-economy-versus">vs</span>
        <span
          className="action-economy-side"
          title={monsterAttacks.unknown > 0
            ? `${monsterAttacks.unknown} selected monster${monsterAttacks.unknown > 1 ? 's have' : ' has'} no determinate attack count`
            : 'Attacks the selected monsters make per round'}
        >
          <i className="fa-solid fa-dragon" aria-hidden="true" />
          Monsters
          <strong data-testid="action-economy-monsters">
            {monsterAttacks.total}
            {monsterAttacks.unknown > 0 ? '†' : ''}
          </strong>
        </span>
      </div>
    </div>
  );
}

export default EncounterActionEconomy;
