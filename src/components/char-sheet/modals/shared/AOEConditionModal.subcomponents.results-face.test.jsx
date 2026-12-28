// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:29:14
// The condition-lane Results face itself (improve-condition-aoe-results-face,
// 2026-11-24). The Stinking Cloud sheet-cast chain terminates on this SAME
// ResultsSummaryModal the AOEConditionModal selection lane rides (renderPopup
// routes the handler's `aoe_condition_results` payload here), so the face's
// copy laws are pinned directly at the unit level:
//   · saved/failed rows print the reconciled `rolled R + B = T vs DC D`
//     equation via saveEquationText on BOTH verdicts, reusing the damage
//     lane's `.abjure-result` visual vocabulary;
//   · the cast-time immune skip prints "Immune — no save needed, unaffected"
//     with NO equation (there was no roll to reconcile) — the exact row match
//     pins that, so a precedence flip onto the saved branch fails loudly;
//   · condition outcomes are honest — NEVER damage or halving vocabulary
//     (the condition lane deals none);
//   · the count line separates saved / failed / immune / dismissed.
// Cross-file ownership (not re-pinned here): the dismissed row's "Save
// dismissed — unaffected" copy and its count leg through the integration
// lane — AOEConditionModal.save-dismissed.test.jsx; the renderPopup Close
// drain — CharSheet.modals.aoe-condition-results.test.jsx; the modal-lane
// wiring of the same equation rows — AOEConditionModal.results-face.test.jsx.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { ResultsSummaryModal } from './AOEConditionModal.subcomponents.jsx';

const RESULTS = [
  { targetName: 'Goblin A', success: true, roll: 13, saveBonus: 3, total: 16, conditionApplied: false },
  { targetName: 'Goblin B', success: false, roll: 4, saveBonus: -1, total: 3, conditionApplied: true },
  { targetName: 'Orc Warden', success: true, immune: true, roll: null, total: 0, saveBonus: 0, conditionApplied: false },
  { targetName: 'Skull Chief', success: true, dismissed: true, roll: null, total: 0, saveBonus: 0, conditionApplied: false },
];

function renderFace() {
  const onClose = vi.fn();
  render(
    <ResultsSummaryModal
      results={RESULTS}
      conditionLabel="Poisoned"
      saveDc={15}
      onClose={onClose}
    />
  );
  return onClose;
}

function rowTexts() {
  return [...document.querySelectorAll('.abjure-results-list .abjure-result')].map(r => r.textContent);
}

describe('ResultsSummaryModal — condition-lane Results face', () => {
  it('prints the reconciled equation on both verdicts and an equation-free honest row on the immune skip, in the shared abjure vocabulary', () => {
    renderFace();

    const rows = rowTexts();
    expect(rows).toContain('Goblin A: Saved — unaffected (rolled 13 + 3 = 16 vs DC 15)');
    expect(rows).toContain('Goblin B: Failed — Poisoned! (rolled 4 + -1 = 3 vs DC 15)');
    expect(rows).toContain('Orc Warden: Immune — no save needed, unaffected');
    // Verdict coloring classes are the damage lane's shared vocabulary.
    expect(document.querySelector('.abjure-result-success')).toBeTruthy();
    expect(document.querySelector('.abjure-result-fail')).toBeTruthy();
  });

  it('never claims damage or halving on the condition lane', () => {
    renderFace();

    expect(document.body.textContent).not.toMatch(/damage/i);
    expect(document.body.textContent).not.toMatch(/halv/i);
  });

  it('counts saved, failed, immune and dismissed targets on separate legs', () => {
    renderFace();

    expect(document.querySelector('.sp-body p').textContent)
      .toBe('1 target saved, 1 target failed, 1 dismissed, 1 immune.');
  });

  it('Close button drains the face via onClose', () => {
    const onClose = renderFace();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});