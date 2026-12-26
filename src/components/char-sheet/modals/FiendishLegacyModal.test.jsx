// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Ownership — this file owns FiendishLegacyModal in isolation: exact header and
// intro copy; the three legacy rows (names, descriptions, icons) driven by the
// component's hardcoded FIENDISH_LEGACIES; the spellcasting-ability radio group
// (Intelligence/Wisdom/Charisma — the PLAYER's book choice, 2024 PHB: choose
// when you select the legacy); the disabled-until-BOTH-choices gate across the
// two radio groups ('fiendishLegacyOption' + 'fiendishLegacyAbility') with
// independent single-select per group; the confirmFiendishLegacy seam (stats,
// legacy, ability, campaign) with identity-pinned frozen props; the result view
// (popup description rendered as JSX text, exactly one Done closing exactly
// once); pre-apply inertness + Cancel-only close; the committed-latch
// double-press guard and its catch-release (reject) face; and the error
// lifecycle (exact console.error + inline message, single-message replacement,
// retry to success).
//
// FIXTURE PROVENANCE: option rows and result descriptions mirror the real
// handler contract verbatim (fiendishLegacyHandler.js:183 description template,
// :30 LEGACY_SPELLCASTING_ABILITIES) — no fixture-echo of invented copy. The
// runtime store (setRuntimeObject merged write on confirm) is owned by
// fiendishLegacyHandler.test.js and never loads under this mock; the modal
// itself is pure local state.
//
// Source-defect ledger (report-only, verified 2026-12-24):
// 1. fiendishLegacyHandler.js:136-187 returns a popup on EVERY branch — the
//    component's `applied && result` null arm (FiendishLegacyModal.jsx:67) is
//    unreachable from the real seam; a null settle is mock-invented and its
//    committed-inert dead-end is deliberately NOT pinned here.
// 2. `action` prop ignored (`action: _action`): header title and lineage rows
//    are hardcoded, so a renamed feature or a disk-row change drifts silently
//    from the modal's vocabulary (names/spells match
//    public/data/2024/races.json today). Component-side design flag.
// 3. Inline styles on the options wrapper/labels/radios (house-rule violation,
//    component-side).
//
// Deferred to owners:
// - Render sites (CharSpecialActions.jsx / CharSpecialActionsModals.jsx /
//   CharActionModals.SecondaryModals.jsx) mock this modal; grid-host
//   mount/dismiss is pinned in CharSpecialActions.modals.test.jsx.
// - fiendishLegacyHandler.test.js — the merged _fiendishLegacy* runtime
//   writes, invalid-input guard, and popup payload shape consumed here.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import FiendishLegacyModal from './FiendishLegacyModal.jsx';

// The handler is the component's only external seam; its runtime-store
// imports never load under this mock — the handler lane owns them. The mock
// keeps the REAL module exports (importOriginal spread) and overrides ONLY
// confirmFiendishLegacy: the modal imports LEGACY_SPELLCASTING_ABILITIES from
// the same module, and a hand-copied mock export could drift from validation's
// set. The render pins below tie the rendered ability vocabulary to the book
// literal.
vi.mock('../../../services/automation/handlers/class-other/fiendishLegacyHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    confirmFiendishLegacy: vi.fn(),
  };
});

import { confirmFiendishLegacy } from '../../../services/automation/handlers/class-other/fiendishLegacyHandler.js';

// ── Fixtures ──
// Frozen so the identity pins prove the component forwards the SAME
// playerStats object from props to the seam, unmutated. Rows and popup copy
// mirror fiendishLegacyHandler.js byte-for-byte.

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

// The book's ability set (2024 PHB Fiendish Legacy) — the literal bytes of
// the handler's exported LEGACY_SPELLCASTING_ABILITIES (fiendishLegacyHandler.js
// :30). The render pin ties the modal's radio vocabulary to these book values.
const ABILITIES = Object.freeze(['Intelligence', 'Wisdom', 'Charisma']);

const INTRO = 'Choose a fiendish legacy (this determines your granted spells) and the spellcasting ability for those spells — Intelligence, Wisdom, or Charisma, chosen when you select the legacy:';

// Real handler template (fiendishLegacyHandler.js confirmFiendishLegacy:183).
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

  // ── Chooser face: structure + verbatim content + mount purity ──

  it('renders the dragon header, exact intro, three verbatim legacy rows with icons, the three book ability radios, disabled "Select Legacy", live Cancel — touching neither seam nor onClose on mount', () => {
    const { container } = render(<FiendishLegacyModal {...makeProps()} />);
    expect(container.querySelector('.sp-overlay .sp-modal')).toBeInTheDocument();
    expect(screen.getByText('Fiendish Legacy')).toBeInTheDocument();
    expect(container.querySelector('.sp-header i.fa-dragon')).toBeInTheDocument();
    expect(screen.getByText(INTRO)).toBeInTheDocument();

    // Three legacy rows, verbatim: name + icon + exact description, one radio
    // each; NO per-legacy ability line (the ability is a separate player
    // choice — the book's choice, never a per-legacy constant).
    expect(optionTexts(container)).toEqual(LEGACY_ROWS.map(r => `${r.name}— ${r.description}`));
    LEGACY_ROWS.forEach(({ name, icon }) => {
      expect(radioFor(name).closest('label').querySelector(`i.fa-solid.${icon}`)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Spellcasting ability: Charisma/)).not.toBeInTheDocument();

    // Ability group: the book's three choices, verbatim.
    const radios = [...container.querySelectorAll('input[type="radio"]')];
    expect(radios).toHaveLength(6);
    expect(radios.filter(r => r.name === 'fiendishLegacyOption')).toHaveLength(3);
    expect(abilityTexts(container)).toEqual(ABILITIES);

    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Failed to select legacy/)).not.toBeInTheDocument();
    // Mount purity: no side effects before user action.
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
  });

  // ── Selection gate + single-select independence ──

  it('gates apply on BOTH choices — legacy alone and ability alone stay disabled — and single-selects independently within each group', () => {
    const first = render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Abyssal'));
    expect(applyBtn()).toBeDisabled();
    first.unmount();

    render(<FiendishLegacyModal {...makeProps()} />);
    fireEvent.click(radioFor('Charisma'));
    expect(applyBtn()).toBeDisabled();

    fireEvent.click(radioFor('Abyssal'));
    expect(applyBtn()).toBeEnabled();

    // Switching the legacy keeps the ability.
    fireEvent.click(radioFor('Infernal'));
    expect(radioFor('Infernal')).toBeChecked();
    expect(radioFor('Abyssal')).not.toBeChecked();
    expect(radioFor('Charisma')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    // Switching the ability keeps the legacy.
    fireEvent.click(radioFor('Wisdom'));
    expect(radioFor('Wisdom')).toBeChecked();
    expect(radioFor('Charisma')).not.toBeChecked();
    expect(radioFor('Infernal')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    // Exactly one checked radio per group at all times.
    expect(screen.getAllByRole('radio').filter(r => r.checked)).toHaveLength(2);
  });

  // ── Pre-apply inertness + Cancel-only close ──

  it('before applying: the disabled apply never reaches the seam, overlay/modal clicks never close or clear the selection, and Cancel closes exactly once', () => {
    const onClose = vi.fn();
    const { container } = render(<FiendishLegacyModal {...makeProps({ onClose })} />);
    fireEvent.click(applyBtn()); // disabled — nothing selected
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();

    fireEvent.click(radioFor('Chthonic'));
    fireEvent.click(radioFor('Wisdom'));
    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
    expect(radioFor('Chthonic')).toBeChecked();
    expect(radioFor('Wisdom')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(confirmFiendishLegacy).not.toHaveBeenCalled();
  });

  // ── Apply → result view → close ──

  it('selects a legacy + Charisma, fires confirmFiendishLegacy once with identity-pinned args (stats, legacy, ability, campaign), swaps to the exact popup result view, and Done closes exactly once', async () => {
    const onClose = vi.fn();
    const { container } = render(<FiendishLegacyModal {...makeProps({ onClose })} />);
    fireEvent.click(radioFor('Infernal'));
    fireEvent.click(radioFor('Charisma'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(confirmFiendishLegacy).toHaveBeenCalledTimes(1);
    const [sentStats, sentLegacy, sentAbility, sentCampaign] = confirmFiendishLegacy.mock.calls[0];
    // Identity pins: the exact frozen object from props, never a copy; the
    // ability half is the player's radio choice, forwarded verbatim.
    expect(sentStats).toBe(PLAYER_STATS);
    expect(sentLegacy).toBe('Infernal');
    expect(sentAbility).toBe('Charisma');
    expect(sentCampaign).toBe(CAMPAIGN);

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getByText(successPopup('Infernal', 'Charisma').payload.description)).toBeInTheDocument();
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

  // ── Committed latch: same-tick double-press guard ──
  // (ShieldBashChoiceModal fixpass#481 family idiom — fixpass#551 B4-FAMILY
  // SELF-APPLY FLEET.) jsdom fires onClick on programmatically disabled
  // buttons, so the ref latch is the only guard in the await window; WITHOUT
  // it the second dispatch re-fires confirmFiendishLegacy (times(2): double
  // merged runtime write).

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

  // ── Catch-release + error lifecycle ──
  // A REJECTED dispatch RELEASES the latch (the #510-#512 law made concrete):
  // the failed dispatch committed nothing, so the retained selection retries
  // instead of wedging behind the committed face. Mutant-discriminating against
  // a hold-leg regression: a held latch would leave both footer faces inert
  // with the note after the reject flush.

  it('a rejection releases the latch — exact console.error + inline message with the retained selection and no committed note; a retry-fail REPLACES the message; a retry succeeds to the result view', async () => {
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

    // Catch-release: nothing committed — the error paragraph is the retry
    // face, the committed note is gone, both footer faces are live again.
    expect(consoleSpy).toHaveBeenCalledWith('Fiendish Legacy failed', err1);
    expect(screen.getByText('Failed to select legacy: Network error')).toBeInTheDocument();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    expect(applyBtn()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(radioFor('Abyssal')).toBeChecked();
    expect(radioFor('Charisma')).toBeChecked();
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

  // ── Escaped-render regression (injection-audit Wave D2 #34) ──
  // The result face renders result.payload.description as JSX text — a
  // markup-laden description must render LITERALLY, never as injected
  // elements. Mutant-discriminating against a dangerouslySetInnerHTML sink
  // regression: under the old sink the text splits across injected elements
  // and the literal getByText fails; the element census bites independently.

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
    // No element was injected into the body.
    const body = container.querySelector('.sp-body');
    expect(body.querySelector('b, i, em, strong, img, script')).toBeNull();
  });
});