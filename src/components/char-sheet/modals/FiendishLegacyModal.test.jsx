// @maintained-by-ai 2026-10-17
// Ownership — this file owns FiendishLegacyModal in isolation: exact header and
// intro copy; the three legacy rows (names, descriptions, icons) driven by the
// component's hardcoded FIENDISH_LEGACIES; the spellcasting-ability radio group
// (Intelligence/Wisdom/Charisma — the PLAYER's book choice, 2024 PHB: choose
// when you select the legacy); the disabled-until-BOTH-choices gate across the
// two radio groups ('fiendishLegacyOption' + 'fiendishLegacyAbility'); the
// confirmFiendishLegacy seam (stats, legacy, ability, campaign) with
// identity-pinned frozen props; the handler-template-verbatim result view
// (popup description rendered as JSX text, exactly one Done closing exactly
// once); Cancel-only close; overlay/modal inertness in both views; and the full
// error lifecycle (exact console.error + inline message, single-message
// replacement, retry to success).
//
// FIXTURE PROVENANCE: option rows and result descriptions mirror the real
// handler templates verbatim (fiendishLegacyHandler.js FIENDISH_LEGACIES +
// confirmFiendishLegacy) — no fixture-echo of invented copy. The runtime store
// (setRuntimeObject merged write on confirm) is owned by
// fiendishLegacyHandler.test.js and never loads under this mock; the modal
// itself is pure local state.
//
// NOTE — defect ledger (FiendishLegacyModal audit):
// 1. No in-flight guard (FIXED — fixpass#551 B4-FAMILY SELF-APPLY FLEET):
//    the dispatchedRef latch + dispatched state guard the await window; the
//    same-tick double-press pin below now asserts times(1) + the inert
//    committed face. This is the fleet's CATCH-RELEASE member: the
//    try/catch → setError face IS the retry face, so the #510-#512 law makes
//    it concrete — a rejected dispatch RELEASES the latch (the retained
//    selection retries instead of wedging behind the committed face); the
//    error-lifecycle + release-window pins below pin both halves.
// 2. Null-result fall-through: the `applied && result` guard falls through to
//    the selection view when the seam resolves null. The null arm is
//    unreachable from this face (the radios are the handler's own three
//    legacies), and a null settle is a RESOLVED settle, not a reject — under
//    the latch it leaves the selection view COMMITTED-INERT (the catch leg is
//    the only release path). The pin below asserts the held contract.
// 3. Unguarded result.payload.description: a resolved result without payload
//    throws mid-render (no error boundary at any mount site) — flag only.
// 4. XSS sink (FIXED — injection-audit Wave D2 #34): result.payload.description
//    used to flow through dangerouslySetInnerHTML; the result face now renders
//    it as JSX text (real handler emits plain text — fiendishLegacyHandler.js
//    :54/:105). The escaped-render pin below guards the shape.
// 5. `action` prop ignored (`action: _action`): header title and lineage rows
//    are hardcoded, so a renamed feature or custom automation.options drifts
//    silently (drift pinned; mirrors ElementalAffinity option-driven design).
// 6. House-rule violation: inline styles on the options wrapper, label rows,
//    radio inputs, and description spans (component-side, flagged only).
//
// Deferred to owners:
// - CharSpecialActions.jsx / CharSpecialActionsModals.jsx /
//   CharActionModals.SecondaryModals.jsx render sites and the shared mock
//   lane (CharSpecialActions.modalMocks.jsx now mocks this modal; grid-host
//   mount/dismiss pinned in CharSpecialActions.modals.test.jsx;
//   secondary-targets / async-confirm-handlers lanes mock it too).
// - fiendishLegacyHandler.test.js — the merged _fiendishLegacy* runtime
//   writes, invalid-input guard, and popup payload shape consumed here.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import FiendishLegacyModal from './FiendishLegacyModal.jsx';

// The handler is the component's only external seam; its runtime-store
// imports never load under this mock — the handler lane owns them. S56
// (fixpass #1175): the mock keeps the REAL module exports (importOriginal
// spread) and overrides ONLY confirmFiendishLegacy — the modal imports
// LEGACY_SPELLCASTING_ABILITIES from the same module, and the drift-guard
// pin below renders the radio set off the REAL export (a hand-copied modal
// list could drift from validation's set; an import cannot).
vi.mock('../../../services/automation/handlers/class-other/fiendishLegacyHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    confirmFiendishLegacy: vi.fn(),
  };
});

import { confirmFiendishLegacy, LEGACY_SPELLCASTING_ABILITIES } from '../../../services/automation/handlers/class-other/fiendishLegacyHandler.js';

// ── Fixtures ──
// Frozen so the identity pins prove the component forwards the SAME
// playerStats object from props to the seam, unmutated. Rows and popup copy
// mirror fiendishLegacyHandler.js:10-13 and :105 byte-for-byte.

const CAMPAIGN = 'test-campaign';

const ACTION = Object.freeze({
  name: 'Fiendish Legacy',
  automation: Object.freeze({ type: 'fiendish_legacy' }),
});

const PLAYER_STATS = Object.freeze({ name: 'Warlock1', level: 1, hitPoints: 30 });

const LEGACY_ROWS = Object.freeze([
  { name: 'Abyssal', icon: 'fa-dragon', description: 'Resistance to Poison damage + Poison Spray cantrip. Level 3: Ray of Sickness. Level 5: Hold Person.' },
  { name: 'Chthonic', icon: 'fa-ghost', description: 'Resistance to Necrotic damage + Chill Touch cantrip. Level 3: False Life. Level 5: Ray of Enfeeblement.' },
  { name: 'Infernal', icon: 'fa-fire', description: 'Resistance to Fire damage + Fire Bolt cantrip. Level 3: Hellish Rebuke. Level 5: Darkness.' },
]);
const LEGACIES = LEGACY_ROWS.map(r => r.name);

// The book's ability set (2024 PHB Fiendish Legacy) — the literal bytes of
// the handler's exported LEGACY_SPELLCASTING_ABILITIES (fiendishLegacyHandler.js,
// the wizard's single source, #1124/B1). The literal fixture pins the book
// values; the S56 drift-guard pin ties the rendered radio set to the export.
const ABILITIES = Object.freeze(['Intelligence', 'Wisdom', 'Charisma']);

const INTRO = 'Choose a fiendish legacy (this determines your granted spells) and the spellcasting ability for those spells — Intelligence, Wisdom, or Charisma, chosen when you select the legacy:';

// Real handler template (fiendishLegacyHandler.js confirmFiendishLegacy).
const successPopup = (legacy, ability) => Object.freeze({
  type: 'popup',
  payload: Object.freeze({
    type: 'automation_info',
    name: 'Fiendish Legacy',
    description: `Selected ${legacy} legacy. Spellcasting ability: ${ability}.`,
    automation: Object.freeze({ type: 'fiendish_legacy' }),
  }),
});

// Fresh onClose per call — no cross-test mock residue, no clearAllMocks.
function makeProps(overrides = {}) {
  return { action: ACTION, playerStats: PLAYER_STATS, campaignName: CAMPAIGN, onClose: vi.fn(), ...overrides };
}

const applyBtn = () => screen.getByRole('button', { name: 'Select Legacy' });
const radioFor = (name) => screen.getByLabelText(new RegExp(`^${name}`));

// Scoped to the LEGACY group — the ability group's labels are separate rows.
function optionTexts(container) {
  return [...container.querySelectorAll('input[name="fiendishLegacyOption"]')]
    .map(r => r.closest('label').textContent.replace(/\s+/g, ' ').trim());
}

function abilityTexts(container) {
  return [...container.querySelectorAll('input[name="fiendishLegacyAbility"]')]
    .map(r => r.closest('label').textContent.replace(/\s+/g, ' ').trim());
}

// ── Tests ──

describe('FiendishLegacyModal', () => {
  let consoleSpy = null;

  beforeEach(() => {
    // Default seam behaviour mirrors the real handler's success template —
    // the ability half is whatever the modal's second radio group chose.
    confirmFiendishLegacy.mockImplementation(async (_stats, legacy, ability) => successPopup(legacy, ability));
  });

  afterEach(() => {
    // Per-mock reset (no resetAllMocks): the seam clears its implementation
    // between tests; onClose is fresh per makeProps.
    confirmFiendishLegacy.mockReset();
    if (consoleSpy) {
      consoleSpy.mockRestore();
      consoleSpy = null;
    }
  });

  // ── Initial render / mount purity ──

  it('renders the dragon header, exact intro, three legacy + three ability radios, disabled "Select Legacy", live Cancel — touching neither seam nor onClose on mount', () => {
    const { container } = render(<FiendishLegacyModal {...makeProps()} />);
    expect(container.querySelector('.sp-overlay .sp-modal')).toBeInTheDocument();
    expect(screen.getByText('Fiendish Legacy')).toBeInTheDocument();
    expect(container.querySelector('.sp-header i.fa-dragon')).toBeInTheDocument();
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    const radios = [...container.querySelectorAll('input[type="radio"]')];
    expect(radios).toHaveLength(6);
    const legacyRadios = radios.filter(r => r.name === 'fiendishLegacyOption');
    const abilityRadios = radios.filter(r => r.name === 'fiendishLegacyAbility');
    expect(legacyRadios).toHaveLength(3);
    expect(abilityRadios).toHaveLength(3);
    expect(abilityTexts(container)).toEqual(ABILITIES);
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Failed to select legacy/)).not.toBeInTheDocument();
    // Mount purity: no side effects before user action.
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
  });

  // S56 drift guard (fixpass #1175): the modal's ability radio set IS the
  // handler's exported LEGACY_SPELLCASTING_ABILITIES — the modal imports the
  // single source (#1124/B1), so the rendered vocabulary can never drift from
  // validation's set. Mutant-discriminating: a re-copied local list would
  // fail this pin the moment the handler export changes.
  it('S56 drift guard: the ability radio set equals the handler export LEGACY_SPELLCASTING_ABILITIES (single source, imported)', () => {
    const { container } = render(<FiendishLegacyModal {...makeProps()} />);
    expect(abilityTexts(container)).toEqual(LEGACY_SPELLCASTING_ABILITIES);
    expect(abilityTexts(container)).toEqual(ABILITIES);
  });

  it('renders each legacy row verbatim — icon, name, exact description; NO per-legacy ability line (the ability is a separate player choice, ledger #30)', () => {
    const { container } = render(<FiendishLegacyModal {...makeProps()} />);
    const expected = LEGACY_ROWS.map(r => `${r.name}— ${r.description}`);
    expect(optionTexts(container)).toEqual(expected);
    LEGACY_ROWS.forEach(({ name, icon }) => {
      expect(radioFor(name).closest('label').querySelector(`i.fa-solid.${icon}`)).toBeInTheDocument();
    });
    // The fabricated "Spellcasting ability: Charisma" per-row span is dead.
    expect(screen.queryByText(/Spellcasting ability: Charisma/)).not.toBeInTheDocument();
  });

  // ── Selection gate ──

  it('clicking the disabled apply is inert; Cancel closes exactly once without ever reaching the seam', () => {
    const onClose = vi.fn();
    const { container } = render(<FiendishLegacyModal {...makeProps({ onClose })} />);
    fireEvent.click(applyBtn());
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
    expect(container.querySelector('.sp-overlay')).toBeInTheDocument();
  });

  it('gates apply on BOTH choices — legacy alone stays disabled, ability alone stays disabled, both chosen enables (ledger #30)', () => {
    const first = render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    expect(applyBtn()).toBeDisabled();
    first.unmount();

    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Charisma'));
    expect(applyBtn()).toBeDisabled();
  });

  it('single-selects within each group independently: switching the legacy keeps the ability, switching the ability keeps the legacy, apply stays enabled', () => {
    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    fireEvent.click(radioFor('Charisma'));
    expect(applyBtn()).toBeEnabled();

    fireEvent.click(radioFor('Infernal'));
    expect(radioFor('Infernal')).toBeChecked();
    expect(radioFor('Abyssal')).not.toBeChecked();
    expect(radioFor('Charisma')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    fireEvent.click(radioFor('Wisdom'));
    expect(radioFor('Wisdom')).toBeChecked();
    expect(radioFor('Charisma')).not.toBeChecked();
    expect(radioFor('Infernal')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    // Exactly one checked radio per group at all times.
    const checked = screen.getAllByRole('radio').filter(r => r.checked);
    expect(checked).toHaveLength(2);
  });

  // ── Apply → result view → close (per legacy) ──

  it.each(LEGACIES)('selects %s + Charisma, fires confirmFiendishLegacy once with identity-pinned args (stats, legacy, ability, campaign), swaps to the exact popup result view, and Done closes exactly once', async (legacy) => {
    const onClose = vi.fn();
    const { container } = render(<FiendishLegacyModal {...makeProps({ onClose })} />);
    fireEvent.click(radioFor(legacy));
    fireEvent.click(radioFor('Charisma'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);
    const [sentStats, sentLegacy, sentAbility, sentCampaign] = confirmFiendishLegacy.mock.calls[0];
    // Identity pins: the exact frozen object from props, never a copy; the
    // ability half is the player's radio choice, forwarded verbatim.
    expect(sentStats).toBe(PLAYER_STATS);
    expect(sentLegacy).toBe(legacy);
    expect(sentAbility).toBe('Charisma');
    expect(sentCampaign).toBe(CAMPAIGN);

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText(successPopup(legacy, 'Charisma').payload.description)).toBeInTheDocument();
    expect(screen.getByText('Fiendish Legacy')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select Legacy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByText(INTRO)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Result-view inertness: overlay and modal clicks never close.
    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(done).toBeInTheDocument();
  });

  // ── Pre-apply inertness ──

  it('ignores overlay and modal clicks before applying, keeping both selections and the seam untouched', () => {
    const onClose = vi.fn();
    const { container } = render(<FiendishLegacyModal {...makeProps({ onClose })} />);
    fireEvent.click(radioFor('Chthonic'));
    fireEvent.click(radioFor('Wisdom'));

    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
    expect(radioFor('Chthonic')).toBeChecked();
    expect(radioFor('Wisdom')).toBeChecked();
    expect(applyBtn()).toBeEnabled();
  });

  // ── Hardcoded title/options drift (defect 5) ──

  it('ignores action entirely — a renamed action.name and custom options never reach header, rows, or the ability group (defect 5)', () => {
    const customAction = Object.freeze({
      name: 'Custom Legacy Feature',
      automation: Object.freeze({ type: 'other', options: [{ name: 'Mephistopheles' }] }),
    });
    const { container } = render(<FiendishLegacyModal {...makeProps({ action: customAction })} />);
    expect(screen.getByText('Fiendish Legacy')).toBeInTheDocument();
    expect(screen.queryByText('Custom Legacy Feature')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mephistopheles/)).not.toBeInTheDocument();
    expect(optionTexts(container)).toEqual(LEGACY_ROWS.map(r => `${r.name}— ${r.description}`));
    expect(abilityTexts(container)).toEqual(ABILITIES);
  });

  // ── Latch / release legs (fixpass#551 B4-FAMILY SELF-APPLY FLEET — the
  // fleet's CATCH-RELEASE member; ShieldBash #481 / #510 / #511 / #519 / #521
  // / #524 / #528 idiom) ──

  // Defect-1 pin, FLIPPED to the landed latch contract: raw-dispatchEvent
  // same-tick shape (#511/#521 mutant-discriminating) — jsdom fires onClick on
  // programmatically disabled buttons, so the ref latch is the only guard in
  // the window; WITHOUT it the second dispatch re-fires confirmFiendishLegacy
  // (times(2): double merged runtime write).
  it('same-tick double-press on Select stamps once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveStamp;
    confirmFiendishLegacy.mockReturnValueOnce(new Promise(r => { resolveStamp = r; }));
    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Infernal'));
    fireEvent.click(radioFor('Charisma'));

    act(() => {
      const btn = applyBtn();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(applyBtn());
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);

    // The wait ends on the stamp result: the result view replaces the chooser —
    // one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveStamp(successPopup('Infernal', 'Charisma'));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);
  });

  // Catch-release window pin (the #510-#512 law made concrete — the fleet's
  // one mandated release): a REJECTED dispatch releases the latch mid-window —
  // the committed face lifts, the error face is the retry face, and the
  // retained selection retries instead of wedging behind a committed dead-end.
  // Mutant-discriminating against a hold-leg regression: a held latch would
  // leave both footer faces inert with the note after the reject flush.
  it('a rejection during the pending window RELEASES the latch — the error face is the retry face, never a wedge', async () => {
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let rejectStamp;
    const stamp = new Promise((_r, rej) => { rejectStamp = rej; });
    confirmFiendishLegacy.mockReturnValueOnce(stamp);

    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Chthonic'));
    fireEvent.click(radioFor('Wisdom'));

    act(() => {
      const btn = applyBtn();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    // The double-press stands down on the latch DURING the pending window…
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // …the reject flushes: catch-release lifts the latch, the error paragraph
    // is the retry face, the committed note is gone.
    await act(async () => {
      rejectStamp(new Error('Network error'));
    });
    expect(consoleSpy).toHaveBeenCalledWith('Fiendish Legacy failed', expect.any(Error));
    expect(screen.getByText('Failed to select legacy: Network error')).toBeInTheDocument();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    expect(applyBtn()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(radioFor('Chthonic')).toBeChecked();
    expect(radioFor('Wisdom')).toBeChecked();

    // The released face is live: a retry reaches the seam again (back on the
    // beforeEach success impl) and swaps to the result view.
    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(2);
  });

  // Defect-2 pin, FLIPPED to the landed HOLD contract: the handler's null arm
  // ("No legacy selected.") is unreachable from this face (the radios are the
  // handler's own three legacies) and a null settle is a RESOLVED settle, not
  // a reject — the catch leg is the ONLY release path, so the null settle
  // leaves the selection view committed-inert (no re-click invitation).
  it('a null settle (unreachable arm, pinned anyway) leaves the selection view committed-inert under the held latch (defect 2)', async () => {
    confirmFiendishLegacy.mockResolvedValueOnce(null);
    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    fireEvent.click(radioFor('Charisma'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Selected Abyssal legacy/)).not.toBeInTheDocument();
    expect(radioFor('Abyssal')).toBeChecked();
    expect(radioFor('Charisma')).toBeChecked();
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);
  });

  // ── Escaped-render regression (Wave D2 #34, injection-audit PLAIN-ESCAPE;
  // MIGRATED from the old defect-4 fixture-markup pin that asserted
  // <strong>/<em> injection): the result face renders result.payload.description
  // as JSX text — a markup-laden description (legacy name + spellcasting
  // ability, rules-data face via fiendishLegacyHandler.js
  // confirmFiendishLegacy) must render LITERALLY, never as injected elements. The old dangerouslySetInnerHTML
  // sink parsed description markup as raw HTML. Both legs are
  // mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = '<strong>Fiendish Legacy:</strong> <em>Abyssal selected.</em> <img src=x>.';
    confirmFiendishLegacy.mockResolvedValueOnce({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Fiendish Legacy', description: hostile, automation: { type: 'fiendish_legacy' } },
    });
    const { container } = render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    fireEvent.click(radioFor('Charisma'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    await screen.findByRole('button', { name: 'Done' });
    // Literal render: the RAW markup string is one text node's content.
    expect(screen.getByText(hostile)).toBeInTheDocument();
    // Escaped bytes present, and NO element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });

  // ── Error lifecycle ──

  it('surfaces the exact inline error on rejection, replaces (never stacks) it on retry-fail, and swaps to the result view on retry-success', async () => {
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err1 = new Error('Network error');
    const err2 = new Error('Server exploded');
    confirmFiendishLegacy
      .mockRejectedValueOnce(err1)
      .mockRejectedValueOnce(err2);

    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    fireEvent.click(radioFor('Charisma'));

    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(consoleSpy).toHaveBeenCalledWith('Fiendish Legacy failed', err1);
    expect(screen.getByText('Failed to select legacy: Network error')).toBeInTheDocument();
    expect(screen.getByText(INTRO)).toBeInTheDocument();
    expect(radioFor('Abyssal')).toBeChecked();
    expect(radioFor('Charisma')).toBeChecked();
    expect(applyBtn()).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();

    // Retry fails again: exactly one error paragraph, updated copy.
    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(screen.queryByText('Failed to select legacy: Network error')).not.toBeInTheDocument();
    expect(screen.getAllByText(/Failed to select legacy/)).toHaveLength(1);
    expect(screen.getByText('Failed to select legacy: Server exploded')).toBeInTheDocument();

    // Retry succeeds (back on the beforeEach success impl): result view,
    // error gone with the whole selection view.
    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.queryByText(/Failed to select legacy/)).not.toBeInTheDocument();
    expect(screen.getByText(successPopup('Abyssal', 'Charisma').payload.description)).toBeInTheDocument();
    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(3);
  });
});
