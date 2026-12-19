// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BastionOfLawModal from './BastionOfLawModal.jsx';

// ── Ownership ──
// This file owns the CREATE-ward modal UI in isolation: target radio selection,
// SP input bounds/clamping (the LIVE pool-aware bound — W16 ruling, backlog
// #404 Face A: remaining shown, input clamped to the pool, button disabled
// when pool < minSP), Create-Ward gating, the confirm seam emitting
// exactly (spAmount, selectedTargetName) before onClose, and the committed
// latch during the host apply (fixpass#517).
// Deferred to owners:
// - CharActionModals.inline-modals.test.jsx — onConfirm → handleApply payload
//   → setPopupHtml flow (CharActionModals.jsx wires the wrapper at its
//   bastionOfLawModal render site).
// - bastionOfLawHandler.js handleApply — SP pool enforcement, ward dice
//   writes to bastionOfLawWard* runtime keys, popups.
// - restRules-longRest.js resetBastionOfLaw — long-rest ward reset.
// - BastionOfLawSpendModal.test.jsx / CharReactions.*.test.jsx — the
//   reaction spend-dice lane (separate component).

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(),
}));

import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ──

// Live mutable store the mocked runtime read drains from — tests mutate
// spStore directly instead of re-mocking per scenario.
let spStore;

function makeProps(overrides = {}) {
  return {
    featureName: 'Bastion of Law',
    creatureTargets: [
      { name: 'Sorcerer1', type: 'player', currentHp: 45, maxHp: 45 },
      { name: 'AllyWarrior', type: 'npc', currentHp: 30, maxHp: 30 },
      { name: 'AllyRogue', type: 'npc', currentHp: 25, maxHp: 25 },
    ],
    playerName: 'Sorcerer1',
    campaignName: 'test-campaign',
    sorceryPointMax: 5,
    auto: { maxSP: 5, minSP: 1, range: '30_ft' },
    onClose: vi.fn(),
    onConfirm: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderModal(overrides) {
  return render(<BastionOfLawModal {...makeProps(overrides)} />);
}

const spInput = () => screen.getByLabelText('Sorcery Points to spend:');
const createBtn = () => screen.getByRole('button', { name: /Create Ward/ });
const targetRadio = (name) => screen.getByRole('radio', { name: new RegExp(name) });

// ── Tests ──

describe('BastionOfLawModal', () => {
  beforeEach(() => {
    spStore = { sorceryPoints: 10 };
    // Mirror the real hook's absent-key contract (null, never a fabricated
    // number): a stored 0 stays 0 — the falsy-swallow that made the old bound
    // pool-blind is the defect this lane pins away.
    runtimeState.useRuntimeValue.mockImplementation((_player, key) => {
      const value = spStore[key];
      return value === undefined ? null : value;
    });
  });

  afterEach(() => {
    runtimeState.useRuntimeValue.mockReset();
  });

  // ── Rendering ──

  describe('rendering', () => {
    it('renders the ward prompt and every ward detail line verbatim', () => {
      renderModal();
      expect(screen.getByText('Bastion of Law')).toBeInTheDocument();
      expect(screen.getByText(
        'Choose a creature to create a magical ward on. Each sorcery point spent creates one d8 in the ward dice pool.'
      )).toBeInTheDocument();
      expect(screen.getByText('Ward dice: 1d8')).toBeInTheDocument();
      expect(screen.getByText('Range: 30 ft')).toBeInTheDocument();
      expect(screen.getByText('Duration: Long Rest or until target uses it')).toBeInTheDocument();
      expect(screen.getByText('Target uses Reaction when taking damage to spend dice')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('lists each creature as an unchecked radio with exact HP and type segments', () => {
      renderModal();
      expect(screen.getAllByRole('radio')).toHaveLength(3);
      expect(screen.getByText('Sorcerer1')).toBeInTheDocument();
      expect(screen.getByText('AllyWarrior')).toBeInTheDocument();
      expect(screen.getByText('AllyRogue')).toBeInTheDocument();
      expect(screen.getByText('45/45 HP')).toBeInTheDocument();
      expect(screen.getByText('30/30 HP')).toBeInTheDocument();
      expect(screen.getByText('25/25 HP')).toBeInTheDocument();
      expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    });

    it('subscribes to the sorcery point pool live via useRuntimeValue with exact arguments', () => {
      renderModal();
      // W16 ruling (backlog #404 Face A): the pool-aware bound reads through
      // the runtime-store subscription — event-driven (SSE echoes re-render),
      // never a mount-only one-shot read.
      expect(runtimeState.useRuntimeValue).toHaveBeenCalledWith(
        'Sorcerer1', 'sorceryPoints', 'test-campaign'
      );
    });
  });

  // ── Pool-aware bound (W16 ruling — backlog #404 Face A) ──
  // The spendable bound consults the LIVE pool: the remaining count renders,
  // the input clamps to the pool, and the button disables when the pool cannot
  // meet minSP. The handler stays the backstop gate (its own suite pins the
  // refusal) — the modal never offers a spend the handler would refuse.

  describe('pool-aware bound', () => {
    it('spent-all pool disables Create Ward and shows the remaining count', () => {
      spStore.sorceryPoints = 0;
      renderModal();
      fireEvent.click(targetRadio('AllyWarrior'));

      expect(screen.getByText('Sorcery Points remaining: 0')).toBeInTheDocument();
      expect(spInput().max).toBe('0');
      expect(createBtn()).toBeDisabled();
    });

    it('pool below minSP disables Create Ward even with a target selected', () => {
      spStore.sorceryPoints = 1;
      renderModal({ auto: { maxSP: 5, minSP: 2, range: '30_ft' } });
      fireEvent.click(targetRadio('AllyWarrior'));

      expect(screen.getByText('Sorcery Points remaining: 1')).toBeInTheDocument();
      expect(createBtn()).toBeDisabled();
    });

    it('pool at minSP with a target selected enables Create Ward', () => {
      spStore.sorceryPoints = 2;
      renderModal({ auto: { maxSP: 5, minSP: 2, range: '30_ft' } });
      fireEvent.click(targetRadio('AllyWarrior'));

      expect(screen.getByText('Sorcery Points remaining: 2')).toBeInTheDocument();
      expect(createBtn()).toBeEnabled();
    });

    it('clamps the input max to a pool below the feature cap', () => {
      spStore.sorceryPoints = 3;
      renderModal();

      expect(spInput().max).toBe('3');

      fireEvent.change(spInput(), { target: { value: '5' } });
      expect(spInput().value).toBe('3');
      expect(screen.getByText('Creates 3d8 ward')).toBeInTheDocument();
    });

    it('an unset pool falls through to the payload sheet max (the retired spMax=10 face)', () => {
      spStore.sorceryPoints = undefined;
      renderModal({ sorceryPointMax: 4 });

      expect(screen.getByText('Sorcery Points remaining: 4')).toBeInTheDocument();
      expect(spInput().max).toBe('4');
    });

    it.each([
      ['an unset pool with no payload max', { sp: undefined, sorceryPointMax: undefined }],
      ['a corrupt (non-finite) pool bucket', { sp: 'abc', sorceryPointMax: 5 }],
    ])('fails closed to zero spendable with %s', (_label, { sp, sorceryPointMax }) => {
      spStore.sorceryPoints = sp;
      renderModal({ sorceryPointMax });
      fireEvent.click(targetRadio('AllyWarrior'));

      expect(screen.getByText('Sorcery Points remaining: 0')).toBeInTheDocument();
      expect(spInput().max).toBe('0');
      expect(createBtn()).toBeDisabled();
    });
  });

  // ── SP input bounds and clamping ──

  describe('SP input bounds', () => {
    it.each([
      { label: 'defaults', auto: { maxSP: 5, minSP: 1, range: '30_ft' }, min: '1', max: '5', value: '1', rangeLine: 'Range: 30 ft' },
      { label: 'custom bounds and underscore range', auto: { maxSP: 8, minSP: 2, range: '60_ft' }, min: '2', max: '8', value: '2', rangeLine: 'Range: 60 ft' },
      { label: 'missing minSP and range', auto: { maxSP: 3 }, min: '1', max: '3', value: '1', rangeLine: 'Range: 30 ft' },
      { label: 'null auto', auto: null, min: '1', max: '5', value: '1', rangeLine: 'Range: 30 ft' },
      { label: 'undefined auto', auto: undefined, min: '1', max: '5', value: '1', rangeLine: 'Range: 30 ft' },
    ])('applies min/max/default and range for $label', ({ auto, min, max, value, rangeLine }) => {
      renderModal({ auto });
      const input = spInput();
      expect(input.min).toBe(min);
      expect(input.max).toBe(max);
      expect(input.value).toBe(value);
      expect(screen.getByText(rangeLine)).toBeInTheDocument();
    });

    it.each([
      { typed: '0', expected: '1', auto: { maxSP: 5, minSP: 1, range: '30_ft' } },
      { typed: '10', expected: '3', auto: { maxSP: 3, minSP: 1, range: '30_ft' } },
      { typed: '', expected: '1', auto: { maxSP: 5, minSP: 1, range: '30_ft' } },
      { typed: 'abc', expected: '1', auto: { maxSP: 5, minSP: 1, range: '30_ft' } },
      { typed: '4', expected: '4', auto: { maxSP: 5, minSP: 1, range: '30_ft' } },
    ])('clamps typed SP "$typed" to $expected and mirrors it in preview and button', ({ typed, expected, auto }) => {
      renderModal({ auto });
      const input = spInput();
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(expected);
      expect(screen.getByText(`Creates ${expected}d8 ward`)).toBeInTheDocument();
      expect(screen.getByText(`Ward dice: ${expected}d8`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `Create Ward (${expected}d8)` })).toBeInTheDocument();
    });
  });

  // ── Selection gating ──

  describe('selection gating', () => {
    it('enables Create Ward only when a target radio is checked, and the check follows re-selection', () => {
      renderModal();
      expect(createBtn()).toBeDisabled();

      fireEvent.click(targetRadio('AllyWarrior'));
      expect(createBtn()).not.toBeDisabled();
      expect(targetRadio('AllyWarrior')).toBeChecked();
      expect(targetRadio('AllyRogue')).not.toBeChecked();

      fireEvent.click(targetRadio('AllyRogue'));
      expect(targetRadio('AllyRogue')).toBeChecked();
      expect(targetRadio('AllyWarrior')).not.toBeChecked();
      expect(createBtn()).not.toBeDisabled();
    });

    it('does not confirm or close when Create Ward is clicked with no target selected', async () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });

      await act(async () => {
        fireEvent.click(createBtn());
      });

      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  // ── Confirm seam ──

  describe('confirm seam', () => {
    it('emits the exact (spAmount, selectedTargetName) payload, then closes once', async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });

      fireEvent.click(targetRadio('AllyWarrior'));
      fireEvent.change(spInput(), { target: { value: '2' } });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Create Ward (2d8)' }));
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith(2, 'AllyWarrior');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('confirms the untouched minSP default with the selected target', async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose, auto: { maxSP: 5, minSP: 3, range: '30_ft' } });

      fireEvent.click(targetRadio('AllyRogue'));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Create Ward (3d8)' }));
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith(3, 'AllyRogue');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes without confirming when Cancel is clicked', () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });

      fireEvent.click(targetRadio('AllyWarrior'));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it('stays inert when the overlay is clicked after selecting a target', () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });

      fireEvent.click(targetRadio('AllyWarrior'));
      fireEvent.click(document.querySelector('.sp-overlay'));

      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
      expect(targetRadio('AllyWarrior')).toBeChecked();
    });
  });

  // ── Committed latch during dispatch (fixpass#517 A2, ShieldBashChoiceModal
  // fixpass#481 family idiom): Create Ward awaits the host's onConfirm — the
  // full bastionOfLawHandler apply (SP deduction + ward writes + log) — with
  // the chooser still open; the host (CharActionModals.jsx:568-575) unmounts
  // LAST, so a double-click inside the apply window double-dispatched (DOUBLE
  // SP spend). The ref guards same-tick re-entry; the state drives the disabled
  // faces. The latch HOLDS on resolve (the host unmounts this modal on resolve
  // — the committed face is the terminal truth in this island); a REJECT
  // releases it (ShieldBash's catch-release, #510): selection retained,
  // retryable.
  describe('Committed latch during dispatch', () => {
    // Deferred onConfirm: models the real apply window — the host's handleApply
    // has NOT resolved yet.
    function deferred() {
      let resolve;
      const promise = new Promise(r => { resolve = r; });
      return { promise, resolve };
    }

    it('same-tick double-press on Create Ward dispatches once, commits both faces inert, and holds through the settle', async () => {
      const { promise, resolve } = deferred();
      const onConfirm = vi.fn(() => promise);
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });
      fireEvent.click(targetRadio('AllyWarrior'));

      // Same-tick double-press: both clicks dispatch BEFORE React can re-render
      // the committed state — the ref latch is the only guard in this window.
      // Mutant-discriminating against a disabled-attribute-only fix: without
      // the ref guard the second click re-dispatches (times(2) = DOUBLE SP spend).
      await act(async () => {
        const btn = createBtn();
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onConfirm).toHaveBeenCalledWith(1, 'AllyWarrior');

      // Committed face: both footer faces inert + the family committed-note.
      expect(createBtn()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

      // User-face re-click during the apply window — still no second dispatch.
      await act(async () => {
        fireEvent.click(createBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // The apply resolves: onClose fires exactly once, and the HELD latch
      // survives the settle flush (the host unmounts this modal on resolve —
      // no host unmount in this island): the committed face is the terminal
      // truth.
      await act(async () => {
        resolve(undefined);
      });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(createBtn()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    });

    it('a REJECTED dispatch releases the latch — the retained selection retries (#510 catch-release)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onConfirm = vi.fn().mockRejectedValueOnce(new Error('spend failed'));
      const onClose = vi.fn();
      renderModal({ onConfirm, onClose });
      fireEvent.click(targetRadio('AllyWarrior'));

      await act(async () => {
        fireEvent.click(createBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);

      // Rejected = nothing committed: latch released, selection retained, no
      // close, loud log (family shape).
      expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
      expect(createBtn()).toBeEnabled();
      expect(targetRadio('AllyWarrior')).toBeChecked();
      expect(onClose).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith('Bastion of Law ward creation failed', expect.any(Error));

      // The same selection stays retryable: a re-click re-dispatches and the
      // resolve closes exactly once.
      onConfirm.mockResolvedValueOnce(undefined);
      await act(async () => {
        fireEvent.click(createBtn());
      });
      expect(onConfirm).toHaveBeenCalledTimes(2);
      expect(onClose).toHaveBeenCalledTimes(1);
      errorSpy.mockRestore();
    });
  });

  // ── Target list edges ──

  describe('target list edges', () => {
    it('renders no radios and keeps Create Ward disabled for an empty target list', () => {
      renderModal({ creatureTargets: [] });
      expect(screen.queryAllByRole('radio')).toHaveLength(0);
      expect(createBtn()).toBeDisabled();
    });

    it('omits the HP segment for a target without HP', () => {
      renderModal({ creatureTargets: [{ name: 'Mystery', type: 'npc', currentHp: null, maxHp: null }] });
      expect(screen.getByRole('radio')).toBeEnabled();
      expect(screen.getByText('Mystery')).toBeInTheDocument();
      expect(screen.queryByText(/\d+\/\d+ HP/)).not.toBeInTheDocument();
    });
  });
});
