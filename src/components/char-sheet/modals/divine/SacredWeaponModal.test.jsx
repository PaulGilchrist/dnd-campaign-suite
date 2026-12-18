// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SacredWeaponModal from './SacredWeaponModal.jsx';

// ── Ownership ──
// This file owns the damage-type picker modal UI in isolation: verbatim header,
// prompt, radio-option rendering and mutually-exclusive selection gating, the
// Activate disabled→enabled seam, the apply choke point emitting EXACT args
// (identity-pinned frozen action/playerStats + campaignName + selected option
// NAME, not damageType), the result view (verbatim handler description, picker
// fully replaced, Done→onClose exactly once), Cancel precedence (onCancel wins,
// onClose fallback), overlay/modal inertness, and empty/missing-automation
// degradation (no radios, permanently disabled Activate).
// The component holds all state locally — no runtime-store reads, no
// sanitize.js import, no window listeners, so no live stores and sanitizer
// inertness pins are N/A in this lane.
// Deferred to owners:
// - CharActionModals.SecondaryModals.jsx render site — onClose →
//   setModalState({ sacredWeaponModal: null }) and onCancel → CLA-301
//   cancelSacredWeapon charge refund wiring (its secondary-targets and
//   async-confirm-handlers tests mock this component outright).
// - sacredWeaponHandler.js handle() — opens this picker only when
//   automation.options.length > 0, Channel Divinity charge spend, activeBuffs
//   / expirations writes, addEntry logs, activateSacredWeapon result copy.
//   Consumed here only as a mocked seam with exact-arg pins.
// - useCharActionsAutomation.js — sacredWeaponModal open-state seeding.

// ── Mocked modules ──

vi.mock(
  '../../../../services/automation/handlers/class-cleric-paladin/sacredWeaponHandler.js',
  () => ({
    applyDamageTypeChoice: vi.fn(),
  })
);

// ── Re-import mocked modules ──

import * as sacredWeaponHandler from '../../../../services/automation/handlers/class-cleric-paladin/sacredWeaponHandler.js';

// ── Fixtures & helpers ──
// Frozen so the identity pins below prove the component forwards the SAME
// action/playerStats objects to the apply choke point, unmutated.

const baseAction = Object.freeze({
  name: 'Sacred Weapon',
  automation: Object.freeze({
    type: 'sacred_weapon',
    options: Object.freeze([
      Object.freeze({ name: 'Radiant', damageType: 'Radiant' }),
      Object.freeze({ name: 'Fire', damageType: 'Fire' }),
      Object.freeze({ name: 'Cold', damageType: 'Cold' }),
    ]),
  }),
});

const basePlayerStats = Object.freeze({ name: 'Paladin1', level: 5, hitPoints: 40 });

// Fresh onClose/onCancel per call — no cross-test mock residue, no clearAllMocks.
function makeProps(overrides = {}) {
  return {
    action: baseAction,
    playerStats: basePlayerStats,
    campaignName: 'test-campaign',
    onClose: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
}

function renderModal(overrides) {
  return render(<SacredWeaponModal {...makeProps(overrides)} />);
}

const activateBtn = () => screen.getByRole('button', { name: 'Activate Sacred Weapon' });
const radio = (name) => screen.getByRole('radio', { name });

// Result descriptions are plain strings the component renders as JSX text in
// the sp-body div (Wave D2 #36 PLAIN-ESCAPE) — getByText (exact) matches
// the whole line against the node's text content.
function makeResult(description = 'Sacred Weapon activated for 10 minutes.') {
  return {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: 'Sacred Weapon',
      automationType: 'sacred_weapon',
      description,
    },
  };
}

// NOTE — flagged product defects (divine-lane audit), NOT fixed here:
// 1. Unguarded await: handleApply awaits applyDamageTypeChoice with no
//    try/catch — a rejection is an unhandled rejection and the modal stays
//    silently on the picker with no error feedback (picker-resolves-null
//    variant pinned below; rejection deliberately unpinned to avoid
//    failing the run on the unhandled rejection).
// 2. Null-result no-op (FIXED — fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY
//    FLEET): handler resolving null trips the `applied && result` guard false
//    — the picker re-renders. Under the committed latch the null settle is a
//    RESOLVED settle (terminal truth): the picker stays but COMMITTED-INERT
//    (the pin below asserts the held contract).
// 3. Double-fire (FIXED — fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET):
//    the Activate button used to stay enabled while the apply await was in
//    flight — rapid clicks re-fired the handler, each real activation costing
//    a Channel Divinity charge downstream. The dispatchedRef latch + dispatched
//    state now guard the await window (the same-tick pin below is
//    mutant-discriminating: WITHOUT the latch the second dispatch re-fires).
// 4. Dead guard: `if (!selected) return;` is unreachable via the UI — the
//    button carries disabled={!selected} (pinned: a disabled click never
//    reaches the seam).
// 5. Unsanitized sink (FIXED — injection-audit Wave D2 #36): result.payload.
//    description used to go through dangerouslySetInnerHTML with no sanitize.js
//    import; the result face now renders it as JSX text (trusted handler
//    constants — sacredWeaponHandler.js:178 + static LIGHT_TEXT:12). The
//    escaped-render pin below guards the shape.
// 6. Missing-payload crash: a result without a `payload` key throws in
//    render on result.payload.description (the applied guard checks result
//    truthiness only).

// ── Tests ──

describe('SacredWeaponModal', () => {
  beforeEach(() => {
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValue(makeResult());
  });

  afterEach(() => {
    // Per-mock reset (no resetAllMocks): the bare vi.fn() clears its
    // resolved value back to the factory default between tests.
    sacredWeaponHandler.applyDamageTypeChoice.mockReset();
  });

  // ── Rendering ──

  describe('rendering', () => {
    it('renders header, prompt, three unchecked radios, and an initially disabled Activate beside an enabled Cancel', () => {
      renderModal();
      expect(document.querySelector('.sp-overlay')).toBeInTheDocument();
      expect(screen.getByText('Sacred Weapon')).toBeInTheDocument();
      expect(screen.getByText('Choose the damage type for Sacred Weapon:')).toBeInTheDocument();
      expect(screen.getAllByRole('radio')).toHaveLength(3);
      for (const name of ['Radiant', 'Fire', 'Cold']) {
        expect(radio(name)).not.toBeChecked();
      }
      expect(activateBtn()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      expect(screen.getAllByRole('button')).toHaveLength(2);
      expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    });

    it('renders a single radio when only one option is available', () => {
      renderModal({
        action: Object.freeze({
          ...baseAction,
          automation: Object.freeze({
            type: 'sacred_weapon',
            options: Object.freeze([Object.freeze({ name: 'Radiant', damageType: 'Radiant' })]),
          }),
        }),
      });
      expect(screen.getAllByRole('radio')).toHaveLength(1);
      expect(screen.queryByRole('radio', { name: 'Fire' })).not.toBeInTheDocument();
      expect(activateBtn()).toBeDisabled();
    });

    it.each([
      { label: 'automation is null', automation: null },
      { label: 'automation has no options', automation: Object.freeze({ type: 'sacred_weapon' }) },
      { label: 'options is empty', automation: Object.freeze({ type: 'sacred_weapon', options: Object.freeze([]) }) },
    ])('degrades to no radios with Activate permanently inert when $label', async ({ automation }) => {
      const onClose = vi.fn();
      const action = Object.freeze({ ...baseAction, automation });
      renderModal({ action, onClose, onCancel: undefined });

      expect(screen.getByText('Sacred Weapon')).toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(activateBtn()).toBeDisabled();

      // The disabled button never reaches the apply seam; Cancel still closes.
      await act(async () => {
        fireEvent.click(activateBtn());
      });
      expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
      // Cancel's preferred onCancel seam stays present; with none provided,
      // the fallback onClose still closes the degraded modal.
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays inert when the overlay or modal container is clicked', () => {
      const onClose = vi.fn();
      renderModal({ onClose });

      fireEvent.click(document.querySelector('.sp-overlay'));
      fireEvent.click(document.querySelector('.sp-modal'));

      expect(onClose).not.toHaveBeenCalled();
      expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
      expect(screen.getAllByRole('button')).toHaveLength(2);
    });
  });

  // ── Selection gating ──

  it.each(['Radiant', 'Fire', 'Cold'])(
    'selecting %s enables Activate and keeps exactly one radio checked',
    (name) => {
      renderModal();
      expect(activateBtn()).toBeDisabled();

      fireEvent.click(radio(name));
      expect(radio(name)).toBeChecked();
      expect(activateBtn()).toBeEnabled();
      expect(screen.getAllByRole('radio').filter((r) => r.checked)).toHaveLength(1);

      // Switching selection moves the single check and keeps Activate enabled.
      const other = name === 'Cold' ? 'Fire' : 'Cold';
      fireEvent.click(radio(other));
      expect(radio(other)).toBeChecked();
      expect(radio(name)).not.toBeChecked();
      expect(activateBtn()).toBeEnabled();
      expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
    }
  );

  it('reaches the apply seam only through an enabled, selected Activate click', async () => {
    renderModal();

    await act(async () => {
      fireEvent.click(activateBtn());
    });
    // NOTE defect 4: `if (!selected) return;` dead guard — the disabled button
    // already prevents reaching handleApply unselected.
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  // ── Apply seam ──

  it('emits the exact identity-pinned args (action, playerStats, campaignName, selected option name)', async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Radiant'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledWith(
      baseAction,
      basePlayerStats,
      'test-campaign',
      'Radiant'
    );
    // Identity pins: the SAME frozen objects, forwarded unmutated.
    const [sentAction, sentStats] = sacredWeaponHandler.applyDamageTypeChoice.mock.calls[0];
    expect(sentAction).toBe(baseAction);
    expect(sentStats).toBe(basePlayerStats);
    expect(onClose).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('replaces the whole picker with the verbatim result view and closes once via Done (onClose, never onCancel)', async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    const description =
      'Sacred Weapon activated for 10 minutes. Your melee weapon sheds bright light in a 20-foot radius and dim light for an additional 20 feet. Damage type set to Fire.';
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValueOnce(makeResult(description));
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Fire'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activate Sacred Weapon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText('Choose the damage type for Sacred Weapon:')).not.toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);
    // Charge already spent by the handler — Done must NOT trigger the refund lane.
    expect(onCancel).not.toHaveBeenCalled();
  });

  // ── Escaped-render regression (Wave D2 #36, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description (action name + static LIGHT_TEXT + chosen
  // damageType/charges, rules-data face via sacredWeaponHandler.js:178) must
  // render LITERALLY, never as injected elements. The old
  // dangerouslySetInnerHTML sink parsed description markup as raw HTML. Both
  // legs are mutant-discriminating against a sink regression: under the old
  // sink getByText(full literal copy) fails (text split across injected
  // elements) AND the element census bites independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = 'Sacred Weapon activated for 10 minutes. <strong>Sheds bright light</strong> <img src=x> Channel Divinity: 1/2.';
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValueOnce(makeResult(hostile));
    const { container } = renderModal();

    fireEvent.click(radio('Fire'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    await screen.findByRole('button', { name: 'Done' });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });

  // Defect-3 pin, FLIPPED to the landed latch contract (fixpass#SUB-BATCH-C
  // B4-FAMILY SELF-APPLY FLEET): raw-dispatchEvent same-tick shape
  // (#511/#521 mutant-discriminating) — jsdom fires onClick on programmatically
  // disabled buttons, so the ref latch is the only guard in the window;
  // WITHOUT it the second dispatch re-fires applyDamageTypeChoice (times(2):
  // double activeBuffs write + double expiration clock + double ability_use
  // row). The latch HOLDS (#519 release assessment): the chain cannot reject
  // and no retry face exists — the result view replaces the picker on settle.
  it('same-tick double-press on Activate applies once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveFirst;
    sacredWeaponHandler.applyDamageTypeChoice.mockReturnValueOnce(
      new Promise((resolve) => { resolveFirst = resolve; })
    );
    renderModal();

    fireEvent.click(radio('Cold'));
    act(() => {
      const btn = activateBtn();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note. Cancel joins — the dispatch is committed,
    // and abandoning mid-flight would race the CLA-301 refund lane against the
    // in-flight activation write.
    expect(activateBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(activateBtn());
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);

    // The wait ends on the activation result: the result view replaces the
    // picker — one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveFirst(makeResult());
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);
  });

  // Defect-2 pin, FLIPPED to the landed HOLD contract: the null settle is a
  // RESOLVED settle, not a reject — the catch leg is the only release path and
  // this member has none (no try/catch: the chain cannot reject), so the null
  // settle leaves the picker COMMITTED-INERT (no re-click invitation).
  it('leaves the picker committed-inert when the handler resolves null under the held latch (defect 2)', async () => {
    sacredWeaponHandler.applyDamageTypeChoice.mockResolvedValueOnce(null);
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(radio('Radiant'));
    await act(async () => {
      fireEvent.click(activateBtn());
    });

    // Picker stays (no crash, no result view) but is now committed-inert:
    // both footer faces disabled + the family committed-note.
    expect(screen.getByText('Choose the damage type for Sacred Weapon:')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(activateBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(sacredWeaponHandler.applyDamageTypeChoice).toHaveBeenCalledTimes(1);
  });

  // ── Cancel ──

  it('routes Cancel to onCancel exactly once, bypassing onClose and the apply seam', () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    renderModal({ onClose, onCancel });

    fireEvent.click(radio('Radiant'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(sacredWeaponHandler.applyDamageTypeChoice).not.toHaveBeenCalled();
  });

  it('falls back to onClose when Cancel has no onCancel provided', () => {
    const onClose = vi.fn();
    renderModal({ onClose, onCancel: undefined });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
