import storage from '../../../../services/ui/storage.js';
import { setCombatSummaryCache } from '../../../../services/encounters/combatData.js';
import './AreaEffectTargetModalBase.utils.css';

// Cap-reached un-ticked rows render visibly disabled — the sibling
// CreatureSelectionModal PickerTargetRow pattern (:106-112,
// secondary-target-disabled + native disabled input) and the
// MultiResistanceSelectionModal/WarBondChooserModal .capped vocabulary.
// maxTargets defaults to Infinity so every uncapped consumer
// (SaveAttackAoeModal, SaveAttackHealModal, …) keeps byte-identical markup;
// only the capped pickers (BlindnessDeafnessModal, SetConditionModal) pass a
// finite cap. Already-ticked rows stay fully operable at cap — un-ticking is
// the escape lane. The disabled input + explanatory title are the refusal
// cue: the base's toggleTarget clamp stays the commit-side backstop, so what
// gets written to the store is unchanged.
export function renderTargetList({ eligibleTargets, selected, toggleTarget, _isCarefulAlly, heightenTarget, setHeightenTarget, metamagicHeighten, maxTargets = Infinity }) {
  const handleHeightenSelect = (name) => {
    if (setHeightenTarget) {
      // #174 dead-path cleanup: browsers never fire change on a re-click of an
      // already-checked radio, so the old `heightenTarget === name ? null : name`
      // deselect ternary was unreachable. No base/"none" radio exists because none
      // is needed — heightenTarget starts null (never-clicked = base-level cast)
      // and clicking only moves the single disadvantage mark to this target.
      setHeightenTarget(name);
    }
  };

  const atCap = Number.isFinite(maxTargets) && selected.size >= maxTargets;

  return (
    <div className="abjure-targets-list">
      {eligibleTargets.map(c => {
        const isSelected = selected.has(c.name);
        const isCapped = atCap && !isSelected;
        return (
        <label
          key={c.name}
          className={`abjure-target-row ${isSelected ? 'abjure-target-selected' : ''} ${isCapped ? 'abjure-target-disabled' : ''}`}
          title={isCapped ? `Max ${maxTargets} target${maxTargets === 1 ? '' : 's'} — deselect one first` : undefined}
        >
          <input
            type="checkbox"
            checked={isSelected}
            disabled={isCapped}
            onChange={() => toggleTarget(c.name)}
          />
          <span className="abjure-target-name">{c.name}</span>
          <span className="abjure-target-type">({c.type})</span>&nbsp;&nbsp;
          {c.carefulSpellProtected && <span className="sp-note" style={{ fontSize: '0.85em', color: '#4ade80' }}>✓ Careful Spell protected</span>}
          {metamagicHeighten && (
            <span style={{ fontSize: '0.85em', color: '#60a5fa', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input
                type="radio"
                name="heightenTarget"
                checked={heightenTarget === c.name}
                onChange={() => handleHeightenSelect(c.name)}
                title="Select this target for Heightened Spell disadvantage"
              />
              Heighten
            </span>
          )}
        </label>
        );
      })}
      {eligibleTargets.length === 0 && (
        <p className="sp-note">No valid targets in range.</p>
      )}
    </div>
  );
}

export function renderResultsSection({ results, pendingPrompts, allResolved, saveType, saveDc, getResultText }) {
  return (
    <>
      <p>Resolving {saveType} saving throws (DC {saveDc})...</p>
      <div className="abjure-results-list">
        {results.map(r => (
          <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
            <strong>{r.targetName}</strong>: {typeof getResultText === 'function' ? getResultText(r) : (r.dismissed ? 'Save dismissed — unaffected' : (r.success ? 'Saved — unaffected' : 'Failed!'))}
            {!r.dismissed && typeof r.roll === 'number' && <> (Roll: {r.roll}{r.saveBonus !== 0 ? ' +' + r.saveBonus : ''} = {r.total})</>}
          </div>
        ))}
        {pendingPrompts.map(p => (
          <div key={p.promptId} className="abjure-result abjure-result-pending">
            <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
          </div>
        ))}
      </div>
      {allResolved && (
        <p className="sp-note" style={{ marginTop: '8px' }}>All targets resolved.</p>
      )}
    </>
  );
}

// logSaveEntry implementation moved to the shared service lane
// (services/automation/common/savePromptConsequence.js) so the durable
// replayed-save apply side chronicles the byte-identical save row; re-exported
// here unchanged for every existing consumer.
export { logSaveEntry } from '../../../../services/automation/common/savePromptConsequence.js';

export function persistAndNotify(combatSummary, campaignName) {
  setCombatSummaryCache(combatSummary, campaignName);
  storage.set('combatSummary', combatSummary, campaignName);
  window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}
