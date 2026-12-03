import { addEntry } from '../../../../services/ui/logService.js';
import storage from '../../../../services/ui/storage.js';
import { setCombatSummaryCache } from '../../../../services/encounters/combatData.js';

export function renderTargetList({ eligibleTargets, selected, toggleTarget, _isCarefulAlly, heightenTarget, setHeightenTarget, metamagicHeighten }) {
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

  return (
    <div className="abjure-targets-list">
      {eligibleTargets.map(c => (
        <label key={c.name} className={`abjure-target-row ${selected.has(c.name) ? 'abjure-target-selected' : ''}`}>
          <input
            type="checkbox"
            checked={selected.has(c.name)}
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
      ))}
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

// Honest save lane (bug-setconditionmodal-saves-logged-as-caster-damage-rolls):
// this helper chronicles the SAVING THROW itself — the total/rolls/bonus it
// receives are the TARGET's save numbers, never a damage roll. Actor is the
// creature making the save and rollType is 'save', so the row renders through
// the describeSaveRoll / LogRollEntry save lane (mirrors the fixed
// SaveAttackAoeModal.applyPlayerSaveDamage shape). Damage lanes keep their own
// dedicated save-damage rows carrying the real damage formula/total (e.g.
// SaveAttackHealModal applyAndLogHealNpcDamage / applyAndLogSaveDamage).
export function logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total, rolls, bonus }) {
  addEntry(campaignName, {
    type: 'roll',
    name: featureName,
    characterName: targetName,
    rollType: 'save',
    attackerName,
    targetName,
    saveDc,
    saveType,
    saveResult: success ? 'success' : 'failure',
    total,
    rolls,
    bonus,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[AreaEffectModal] Error:', e); });
}

export function persistAndNotify(combatSummary, campaignName) {
  setCombatSummaryCache(combatSummary, campaignName);
  storage.set('combatSummary', combatSummary, campaignName);
  window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}
