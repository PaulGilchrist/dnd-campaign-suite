// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Label-set regression ledger for the .sp-modal rider-chooser footer family
// (2026-11-07 QA backlog: one shared footer API, labels byte-pinned).
// This file owns TWO contracts — live QA automation matches these exact
// strings, so any change here MUST be a deliberate re-bless:
//   1. CHOOSER_FOOTER_LABELS canonical bytes (exact-set toEqual: re-adding a
//      key fails, renaming a value fails).
//   2. ChooserModalFooter's shared confirm+decline contract: the
//      .sp-actions/.sp-roll-btn/.sp-dismiss-btn conventions, the confirmIcon
//      glyph, zero inline styles, and the committed (DG paid-cost) latch —
//      both faces inert, decline explains itself via title.
// Per-face label rendering is pinned byte-literal by each modal's own test
// file — stronger than the face smoke pins this file used to carry (trimmed
// 2026-12-24, no duplicate coverage lost):
//   AttackRiderModal.test.jsx / AttackRiderModal.versatileTrickster.test.jsx /
//   AttackRiderModal.charger-rows.test.jsx / AttackRiderModal.option-aria-labels.test.jsx
//   ../ShieldBashChoiceModal.test.jsx / ../OpenHandTechniqueModal.test.jsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ChooserModalFooter from './ChooserModalFooter.jsx';
import { CHOOSER_FOOTER_LABELS } from './chooserFooterLabels.js';

const L = CHOOSER_FOOTER_LABELS;

describe('chooserFooterLabels — canonical bytes', () => {
  it('pins every chooser-face label byte-identical to the pre-refactor modals', () => {
    // applyFear ('Apply Fear') deleted 2026-12-22 (#1113 S41, Class E): its sole
    // production consumer — AttackRiderModal's Mass Fear epicenter confirm — was
    // production-dead and deleted by #1109; the zero-consumer entry went with it.
    // This toEqual is exact: re-adding any key fails here (deliberate re-bless).
    expect(L).toEqual({
      applyEffect: 'Apply Effect',
      applyEffects: 'Apply Effects',
      tripSecondaryTarget: 'Trip Secondary Target',
      attackTarget: 'Attack Target',
      cancel: 'Cancel',
      skipNoConsumeUse: 'Skip (do not consume use)',
      paidCostCommittedTitle: 'Cost already committed — resolve the effect instead',
    });
  });
});

describe('ChooserModalFooter — shared pair mechanics', () => {
  it('renders the confirm+decline pair with .sp-actions/.sp-roll-btn/.sp-dismiss-btn and no inline styles', () => {
    render(
      <ChooserModalFooter
        confirmIcon="fa-bolt"
        confirmLabel={L.applyEffects}
        onConfirm={vi.fn()}
        confirmDisabled
        declineLabel={L.cancel}
        onDecline={vi.fn()}
      />
    );
    const actions = document.querySelector('.sp-actions');
    expect(actions).toBeInTheDocument();
    expect(actions.getAttribute('style')).toBeNull();
    const confirm = screen.getByRole('button', { name: L.applyEffects });
    const decline = screen.getByRole('button', { name: L.cancel });
    expect(confirm.className).toBe('sp-roll-btn');
    expect(decline.className).toBe('sp-dismiss-btn');
    expect(confirm.querySelector('i.fa-solid.fa-bolt')).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    expect(decline).not.toBeDisabled();
    expect(decline.getAttribute('title')).toBeNull();
  });

  it('committed latch disables BOTH faces and explains the closed decline hatch via title', () => {
    const onConfirm = vi.fn();
    const onDecline = vi.fn();
    render(
      <ChooserModalFooter
        confirmLabel={L.applyEffect}
        onConfirm={onConfirm}
        declineLabel={L.cancel}
        onDecline={onDecline}
        committed
      />
    );
    const confirm = screen.getByRole('button', { name: L.applyEffect });
    const decline = screen.getByRole('button', { name: L.cancel });
    expect(confirm).toBeDisabled();
    expect(decline).toBeDisabled();
    expect(decline.getAttribute('title')).toBe(L.paidCostCommittedTitle);
    fireEvent.click(confirm);
    fireEvent.click(decline);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
  });
});