// @maintained-by-ai 2026-10-18
// Committed-latch lane (fixpass#528 B4 self-apply cluster): handleSelect awaits
// applyWeaponMasteryChoice INLINE and both hosts are close-only onConfirm —
// the latch lives in the modal (triage anomaly 4); same-tick double-press on
// Select applies/confirms exactly once with both footer faces committed inert.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WeaponMasteryChoiceModal from './WeaponMasteryChoiceModal.jsx';

vi.mock('../../../services/automation/index.js', () => ({
  applyWeaponMasteryChoice: vi.fn(),
}));

import * as automation from '../../../services/automation/index.js';

// Mirrors applyMasterySelection's popup return shape (weaponMasteryChoiceHandler.js
// :47 — plain-text template). The result face renders it as JSX text (Wave D1 #26
// PLAIN-ESCAPE); the escaped-render census below is the hostile-input leg.
const popupFor = (mastery) => ({
  type: 'popup',
  payload: {
    type: 'automation_info',
    name: 'Weapon Master',
    description: `Mastery property set to: ${mastery}. This will be applied to your next attack.`,
  },
});

const baseProps = {
  playerStats: { name: 'Fighter1', level: 5 },
  campaignName: 'test-campaign',
  masteryProperties: ['Piercing', 'Slashing', 'Heavy'],
  onClose: vi.fn(),
  onConfirm: vi.fn(),
};

function makeProps(overrides) {
  return { ...baseProps, ...(overrides || {}) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('WeaponMasteryChoiceModal', () => {
  it('renders header, instruction, one radio per mastery property, and gates Select until a choice is made', () => {
    render(<WeaponMasteryChoiceModal {...makeProps()} />);

    expect(screen.getByText('Weapon Master — Choose Mastery')).toBeInTheDocument();
    expect(screen.getByText('Choose a mastery property to activate with your weapon attacks:')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);

    const select = screen.getByRole('button', { name: 'Select' });
    expect(select).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeEnabled();
  });

  it('renders no radio options when masteryProperties is empty', () => {
    render(<WeaponMasteryChoiceModal {...makeProps({ masteryProperties: [] })} />);

    expect(screen.getByText('Choose a mastery property to activate with your weapon attacks:')).toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('tracks a single selection as options are clicked and enables Select', () => {
    render(<WeaponMasteryChoiceModal {...makeProps()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Piercing' }));
    expect(screen.getByRole('radio', { name: 'Piercing' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Select' })).toBeEnabled();

    fireEvent.click(screen.getByRole('radio', { name: 'Heavy' }));
    expect(screen.getByRole('radio', { name: 'Heavy' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Piercing' })).not.toBeChecked();
  });

  it('Skip closes the modal without applying any mastery, even when one is selected', () => {
    const onClose = vi.fn();
    render(<WeaponMasteryChoiceModal {...makeProps({ onClose })} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Slashing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(automation.applyWeaponMasteryChoice).not.toHaveBeenCalled();
  });

  it('Select dispatches the exact choice, notifies onConfirm, and swaps the view to the rendered result', async () => {
    const onConfirm = vi.fn();
    automation.applyWeaponMasteryChoice.mockResolvedValue(popupFor('Heavy'));
    render(<WeaponMasteryChoiceModal {...makeProps({ onConfirm })} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Heavy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    expect(automation.applyWeaponMasteryChoice).toHaveBeenCalledWith(
      'Heavy',
      baseProps.playerStats,
      baseProps.campaignName
    );
    expect(onConfirm).toHaveBeenCalledWith('Heavy');

    // Result view: header + plain-text description rendered as JSX text
    // (producer-shape copy — see popupFor above; Wave D1 #26)
    expect(screen.getByText('Weapon Master')).toBeInTheDocument();
    expect(screen.getByText('Mastery property set to: Heavy. This will be applied to your next attack.')).toBeInTheDocument();
    // Choice UI is gone (positive result header gates these absences)
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.queryByText('Choose a mastery property to activate with your weapon attacks:')).not.toBeInTheDocument();
  });

  it('Done closes the result view', async () => {
    const onClose = vi.fn();
    automation.applyWeaponMasteryChoice.mockResolvedValue(popupFor('Piercing'));
    render(<WeaponMasteryChoiceModal {...makeProps({ onClose })} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Piercing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Committed latch during dispatch (fixpass#528 B4 self-apply cluster;
  // ShieldBash #481 / #511 / #519 / #521 / #524 idiom). handleSelect awaits
  // applyWeaponMasteryChoice INLINE (the modal self-applies) and BOTH hosts
  // are close-only onConfirm (useModalHandlers + CharSpecialActionsModals),
  // so the latch belongs in the modal (triage anomaly 4 — a host-side latch
  // would be misplaced). HELD verdict: applyMasterySelection cannot reject
  // (setRuntimeValue sync mirror + caught addEntry) and post-await onConfirm
  // fires (host closes) or the result view replaces this UI — no surviving
  // retry face. Raw-dispatchEvent same-tick shape (#511/#521
  // mutant-discriminating): the ref latch is the only guard in the window.
  it('same-tick double-press on Select applies once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveApply;
    automation.applyWeaponMasteryChoice.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    const onConfirm = vi.fn();
    render(<WeaponMasteryChoiceModal {...makeProps({ onConfirm })} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Heavy' }));

    act(() => {
      const select = screen.getByRole('button', { name: 'Select' });
      select.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      select.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(automation.applyWeaponMasteryChoice).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(screen.getByRole('button', { name: 'Select' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(automation.applyWeaponMasteryChoice).toHaveBeenCalledTimes(1);

    // The wait ends on the apply result: the result view replaces the chooser
    // and onConfirm fired exactly once — one apply for the whole cycle.
    await act(async () => {
      resolveApply(popupFor('Heavy'));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith('Heavy');
    expect(automation.applyWeaponMasteryChoice).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D1 #26, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (mastery property name, weapon-data face via
  // weaponMasteryChoiceHandler.js) must render LITERALLY, never as injected
  // elements. The old dangerouslySetInnerHTML sink (:28) parsed description
  // markup as raw HTML. Both legs are mutant-discriminating against a sink
  // regression: under the old sink getByText(full literal copy) fails (text
  // split across injected elements) AND the element census bites independently.
  it('result copy escapes markup — literal text, zero element injection', async () => {
    const hostile = 'Mastery property set to: <b>Bolgor</b>, <img src=x>. This will be applied to your next attack.';
    automation.applyWeaponMasteryChoice.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Weapon Master', description: hostile },
    });

    const { container } = render(<WeaponMasteryChoiceModal {...makeProps()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Heavy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });
});
