// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:19:07
// Ownership — this file owns ElementalAffinityModal in isolation: the chooser
// shell (apply disabled until selection, Cancel-only close), header title
// fallback, intro copy + radio options per healthy action face (new choice /
// change-current / elemental_adept / custom subset — all driven verbatim by
// action.automation.damageTypes), corrupt-face refusal (Class A #1168: no
// fabricated menu, loud console.error, Close only), the '(current)' marker
// hide-on-any-selection quirk, the applyTypeChoice seam with identity-pinned
// props, the result-view swap (verbatim description, exactly one Done),
// overlay/modal inertness, and the latch family legs (same-tick double-press
// ref guard, null-settle release, artificial-reject hold). The component is
// fully local-state — no runtime-store reads — so no live stores here; the
// handler seam is mocked.
//
// Defect ledger (pins below; full history in git):
// 1. Unguarded await in handleApply — applyTypeChoice cannot reject on
//    production props (#519 release assessment: sync setChosenRuntimeValue
//    mirror + floating addEntry .catch; no retry face exists), so NO
//    catch-release lands and the artificial-reject pin HOLDS the latch.
// 2. Same-tick double-press guarded by dispatchedRef + dispatched state
//    (fixpass#551 B4-FAMILY SELF-APPLY FLEET) — double-press pin below.
// 3. Null apply result (the handler's invalid-type arm) RELEASES the latch —
//    the selection view is the retry face, never a committed dead-end
//    (#528 SingleResistance template leg) — release pin below.
// 4. Result description renders as JSX text, never dangerouslySetInnerHTML
//    (injection-audit Wave D2 #35; real handler emits plain text —
//    elementalAffinityHandler.js:79-81) — escaped-render pin below.
// 5. RESOLVED (inline-style standards sweep batch 3, 2026-12-29): the former
//    inline styles — options-wrapper div, option-label static decoration,
//    radio inputs, and '(current)' span — are class-owned in the co-located
//    ElementalAffinityModal.css; only the option label's dynamic
//    selection/existing-state background/border ternaries remain inline
//    (dynamic-data exception, fix#313).
//
// Deferred to owners: CharSpecialActions/CharActionModals/SecondaryModals
// render-site wiring (those lanes mock this component) and
// elementalAffinityHandler.js + its test (chosenType store, log copy,
// Fiendish Resilience delegation, popup payload shape). No mechanic overlap
// with the ElementalAttunement/ElementalBurst/SingleResistanceSelection
// modal lanes — distinct components, not re-pinned here.

import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ElementalAffinityModal from './ElementalAffinityModal.jsx';

// The handler is the component's only external seam; its imports
// (choiceStorage, logService) never load under this mock, so they are not
// stubbed here — the handler lane owns them.
vi.mock('../../../services/automation/handlers/class-sorcerer/elementalAffinityHandler.js', () => ({
  applyTypeChoice: vi.fn(),
}));

import { applyTypeChoice } from '../../../services/automation/handlers/class-sorcerer/elementalAffinityHandler.js';

// ── Fixtures ──
// Frozen so the identity pins below prove the component forwards the SAME
// action/playerStats objects from props to the apply seam, unmutated. The
// popup description mirrors the real handler template verbatim
// (elementalAffinityHandler.js:79-81) — no fixture-echo of invented copy.

const DEFAULT_DAMAGE_TYPES = Object.freeze(['Acid', 'Cold', 'Fire', 'Lightning', 'Poison']);
const ADEPT_DAMAGE_TYPES = Object.freeze(['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']);

const ACTION = Object.freeze({
  name: 'Elemental Affinity',
  type: 'elemental_affinity',
  automation: Object.freeze({ type: 'elemental_affinity', damageTypes: DEFAULT_DAMAGE_TYPES }),
});

const ADEPT_ACTION = Object.freeze({
  name: 'Elemental Affinity',
  type: 'elemental_affinity',
  effect: 'elemental_adept',
  automation: Object.freeze({ type: 'elemental_affinity', damageTypes: ADEPT_DAMAGE_TYPES, effect: 'elemental_adept' }),
});

const PLAYER_STATS = Object.freeze({ name: 'Sorcerer1', level: 1, charismaModifier: 3 });

const INTRO_DEFAULT = 'Choose one damage type (Acid, Cold, Fire, Lightning, or Poison). You gain resistance to that type. When you cast a spell that deals damage of that type, add your Charisma modifier to one damage roll.';
const INTRO_ADEPT = 'Choose one of the following damage types (Acid, Cold, Fire, Lightning, or Thunder). Spells you cast ignore Resistance to damage of the chosen type. In addition, when you roll damage for a spell you cast that deals damage of that type, you can treat any 1 on a damage die as a 2.';
const INTRO_CHANGE = 'Change damage type (currently Fire):';

const NORMAL_POPUP = Object.freeze({
  type: 'popup',
  payload: Object.freeze({
    type: 'automation_info',
    name: 'Elemental Affinity',
    automationType: 'elemental_affinity',
    description: 'Elemental Affinity: Fire selected. You gain resistance to Fire damage. When you cast a spell that deals Fire damage, add your Charisma modifier.',
    automation: ACTION,
  }),
});

// Fresh onClose per call — no cross-test mock residue, no clearAllMocks.
function makeProps(overrides = {}) {
  return { action: ACTION, playerStats: PLAYER_STATS, campaignName: 'test-campaign', onClose: vi.fn(), ...overrides };
}

function makeAction(overrides = {}) {
  return { ...ACTION, ...overrides };
}

const applyBtn = () => screen.getByRole('button', { name: /Damage Type/ });

function radios(container) {
  return [...container.querySelectorAll('input[type="radio"]')];
}

// Label text minus the conditional '(current)' suffix.
function optionTexts(container) {
  return radios(container).map(r => r.closest('label').textContent.replace('(current)', '').trim());
}

// ── Tests ──

describe('ElementalAffinityModal', () => {
  let rejectionGuard = null;
  let errorSpy = null;

  beforeEach(() => {
    applyTypeChoice.mockResolvedValue(NORMAL_POPUP);
  });

  afterEach(() => {
    if (rejectionGuard) {
      process.off('unhandledRejection', rejectionGuard);
      rejectionGuard = null;
    }
    // Restored here (not inline) so a mid-test assertion failure cannot leak
    // the console.error spy into later tests.
    if (errorSpy) {
      errorSpy.mockRestore();
      errorSpy = null;
    }
    // Per-mock reset (no resetAllMocks): the seam clears its resolved-value
    // config between tests; onClose is fresh per makeProps.
    applyTypeChoice.mockReset();
  });

  // ── Chooser shell ──

  it('renders the chooser shell with Choose Damage Type disabled until selection, a live Cancel, and no Done', () => {
    const { container } = render(<ElementalAffinityModal {...makeProps()} />);
    expect(container.querySelector('.sp-overlay .sp-modal')).toBeInTheDocument();
    expect(screen.getByText('Elemental Affinity')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose Damage Type' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it.each([
    { action: makeAction({ name: 'Custom Affinity' }), title: 'Custom Affinity' },
    { action: makeAction({ name: undefined }), title: 'Elemental Affinity' },
  ])('renders header title "$title" for action.name=$action.name', ({ action, title }) => {
    render(<ElementalAffinityModal {...makeProps({ action })} />);
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  // ── Healthy faces: exact intro copy + options verbatim from the rows ──
  // Class A #1168 (S68): each healthy face renders its own intro line and the
  // row-authored menu byte-for-byte — never a sibling's copy, never a
  // fabricated menu. The corrupt faces refuse loud in the pins below.

  it.each([
    {
      label: 'new-choice', action: ACTION, intro: INTRO_DEFAULT, types: DEFAULT_DAMAGE_TYPES,
      hidden: [INTRO_CHANGE, INTRO_ADEPT],
    },
    {
      label: 'change-current', action: makeAction({ existingType: 'Fire' }), intro: INTRO_CHANGE, types: DEFAULT_DAMAGE_TYPES,
      hidden: [INTRO_DEFAULT, INTRO_ADEPT],
    },
    {
      label: 'elemental_adept', action: ADEPT_ACTION, intro: INTRO_ADEPT, types: ADEPT_DAMAGE_TYPES,
      hidden: [INTRO_DEFAULT, INTRO_CHANGE],
    },
    {
      label: 'custom-subset', action: makeAction({ automation: Object.freeze({ type: 'class_feature', damageTypes: ['Fire', 'Cold'] }) }),
      intro: INTRO_DEFAULT, types: ['Fire', 'Cold'],
      hidden: [INTRO_CHANGE, INTRO_ADEPT],
    },
  ])('renders the exact $label intro and radio options $types, never sibling copy', ({ action, intro, types, hidden }) => {
    const { container } = render(<ElementalAffinityModal {...makeProps({ action })} />);
    expect(screen.getByText(intro)).toBeInTheDocument();
    hidden.forEach(copy => expect(screen.queryByText(copy)).not.toBeInTheDocument());
    expect(optionTexts(container)).toEqual([...types]);
  });

  // Class A #1168 (S68 — FLIPPED from the old fabrication-blessing arms: the
  // no-automation action fell back to the five-type DEFAULT menu and [] rendered
  // a SILENT zero-option chooser; both faces are corrupt-only now — the disk rows
  // author the list in both editions (+ the 2024 Elemental Adept feat row) — and
  // refuse loud with honest absence, zero writes.)
  it.each([
    { label: 'no automation at all', action: Object.freeze({ name: 'Elemental Affinity' }) },
    { label: 'empty damageTypes array (the retired || never caught [] — truthy)', action: makeAction({ automation: Object.freeze({ type: 'class_feature', damageTypes: [] }) }) },
    { label: 'empty-string entry', action: makeAction({ automation: Object.freeze({ type: 'elemental_affinity', damageTypes: ['Fire', ''] }) }) },
    { label: 'non-string entry', action: makeAction({ automation: Object.freeze({ type: 'elemental_affinity', damageTypes: ['Fire', 42] }) }) },
  ])('refuses a corrupt chooser action ($label) — no fabricated menu, loud console.error, Close only', ({ action }) => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onClose = vi.fn();
    const { container } = render(<ElementalAffinityModal {...makeProps({ action, onClose })} />);
    expect(radios(container)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change Damage Type' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText(/no usable damageTypes/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[ElementalAffinityModal]'), action);
    // Close is the refusal face's only action — it must close (hosts unmount via onClose).
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // ── Selection + '(current)' marker quirk ──

  // Quirk pin: the '(current)' span renders only while NOTHING is selected
  // (`isExisting && !selected`), so choosing any type hides even the marker
  // on the current type itself. Selection also flips the apply label to
  // "Change Damage Type" and enables it.
  it('marks the existing type with "(current)", renames apply to "Change Damage Type", and hides the marker after any selection', () => {
    const { container } = render(<ElementalAffinityModal {...makeProps({ action: makeAction({ existingType: 'Fire' }) })} />);
    const fire = radios(container).find(r => r.closest('label').textContent.startsWith('Fire'));
    expect(fire.closest('label').textContent).toBe('Fire(current)');
    expect(screen.queryByText('(current)')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Cold'));
    expect(screen.getByLabelText('Cold')).toBeChecked();
    expect(screen.queryByText('(current)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Damage Type' })).toBeEnabled();
  });

  // ── Apply seam — exact identity-pinned args ──

  it('stays inert on a disabled click, then fires applyTypeChoice exactly once with the identity-pinned props and selected type', async () => {
    render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(applyBtn());
    expect(applyTypeChoice).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Fire'));
    expect(applyBtn()).toBeEnabled();
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(applyTypeChoice).toHaveBeenCalledTimes(1);
    const [sentAction, sentStats, sentCampaign, sentType] = applyTypeChoice.mock.calls[0];
    // Identity pins: the exact frozen objects from props, never a reconstructed copy.
    expect(sentAction).toBe(ACTION);
    expect(sentStats).toBe(PLAYER_STATS);
    expect(sentCampaign).toBe('test-campaign');
    expect(sentType).toBe('Fire');
  });

  // ── Result view ──

  it('replaces all controls with one Done after apply, renders the exact popup description, and closes exactly once', async () => {
    const onClose = vi.fn();
    const { container } = render(<ElementalAffinityModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByLabelText('Fire'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByText(INTRO_DEFAULT)).not.toBeInTheDocument();
    expect(screen.getByText(NORMAL_POPUP.payload.description)).toBeInTheDocument();
    expect(screen.getByText('Elemental Affinity')).toBeInTheDocument();

    fireEvent.click(done);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(done).toBeInTheDocument();
  });

  // ── Escaped-render regression (Wave D2 #35, injection-audit PLAIN-ESCAPE):
  // the result face renders result.payload.description as JSX text — a
  // markup-laden description must render LITERALLY, never as injected
  // elements. Mutant-discriminating against a dangerouslySetInnerHTML sink
  // regression: under the old sink getByText(full literal copy) fails (text
  // split across injected elements) AND the element census bites
  // independently.
  it('renders a markup-laden result description as literal escaped text, zero element injection', async () => {
    const hostile = 'Elemental Affinity: <strong>Fire</strong> selected. You gain resistance to <em>Fire</em> damage <img src=x>.';
    applyTypeChoice.mockResolvedValueOnce({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Elemental Affinity', automationType: 'elemental_affinity', description: hostile, automation: ACTION },
    });
    const { container } = render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Fire'));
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

  // ── Close / dismiss inertness (pre-apply) ──

  it('is inert to overlay and modal clicks and closes exactly once via Cancel without applying', () => {
    const onClose = vi.fn();
    const { container } = render(<ElementalAffinityModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByLabelText('Fire'));

    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(onClose).not.toHaveBeenCalled();
    expect(applyTypeChoice).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Fire')).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(applyTypeChoice).not.toHaveBeenCalled();
  });

  // ── Latch / release legs (fixpass#551 B4-FAMILY SELF-APPLY FLEET; the
  // #528 SingleResistanceSelectionModal template shape) ──

  // Defect-3 pin: the handler's null arm (invalid chosenType — observable
  // under an action.damageTypes vs automation.damageTypes prop mismatch) is a
  // settle where the modal STAYS as the only UI, so the latch RELEASES: the
  // retained selection retries instead of wedging behind a committed
  // dead-end (#510-#512 law). Mutant-discriminating against a hold-leg
  // regression: a held null settle would leave the button DISABLED with the
  // committed note.
  it('releases the latch when the handler resolves null — the retained selection retries (release leg)', async () => {
    applyTypeChoice.mockResolvedValueOnce(null);
    render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Fire'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Fire')).toBeChecked();
    expect(applyBtn()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.queryByText(/this choice is already committed/)).not.toBeInTheDocument();
    expect(applyTypeChoice).toHaveBeenCalledTimes(1);

    // The released face is live: a retry reaches the seam again.
    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(applyTypeChoice).toHaveBeenCalledTimes(2);
  });

  // Defect-2 pin: raw-dispatchEvent same-tick shape (#511/#521
  // mutant-discriminating) — jsdom fires onClick on programmatically disabled
  // buttons, so the ref latch is the only guard in the window; WITHOUT it the
  // second dispatch re-fires applyTypeChoice (times(2): double chosenType
  // write + double ability_use row). The pre-flush committed face (both
  // footer faces inert + the family note) plus the pending-window re-click
  // pin the user-facing contract; the post-resolve leg proves the result view
  // swaps with exactly one dispatch for the whole cycle.
  it('same-tick double-press on apply dispatches once, commits both footer faces inert, and holds through the settle', async () => {
    let resolveApply;
    applyTypeChoice.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Fire'));

    act(() => {
      const btn = applyBtn();
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(applyTypeChoice).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // plus the family committed-note.
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(applyBtn());
    expect(applyTypeChoice).toHaveBeenCalledTimes(1);

    // The wait ends on the apply result: the result view replaces the chooser —
    // one dispatch for the whole cycle, latch still held.
    await act(async () => {
      resolveApply(NORMAL_POPUP);
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(applyTypeChoice).toHaveBeenCalledTimes(1);
  });

  // Defect-1 pin: the landed HOLD contract (#519 release assessment) —
  // applyTypeChoice cannot reject on production props and no retry face
  // exists, so NO catch-release lands — the latch HOLDS even against the
  // artificial rejection below (the escape is still an unhandledRejection; the
  // guard keeps only the pinned view contract in play). The committed face is
  // terminal: a second click does NOT reach the seam (contrast the null-arm
  // RELEASE leg above — a refusal transport releases; a never-exists reject
  // holds).
  it('an artificial rejection (impossible on production props) leaves the latch held — no retry reaches the seam (hold verdict)', async () => {
    rejectionGuard = () => {};
    process.on('unhandledRejection', rejectionGuard);
    applyTypeChoice.mockRejectedValue(new Error('Network error'));
    render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Fire'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Fire')).toBeChecked();
    expect(applyBtn()).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(screen.queryByText(/error/i)).not.toBeInTheDocument();

    // The held latch stands the retry down — the seam is reached exactly once.
    await act(async () => {
      fireEvent.click(applyBtn());
    });
    expect(applyTypeChoice).toHaveBeenCalledTimes(1);
  });
});