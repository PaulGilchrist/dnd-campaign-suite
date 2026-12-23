// @maintained-by-ai 2026-10-17
// Ownership — this file owns ElementalAffinityModal in isolation: exact header
// and intro copy across all three branches (new choice / change-current /
// elemental_adept); radio options driven verbatim by action.automation.damageTypes
// (disk-verbatim default, custom subset, adept list — corrupt faces refuse loud
// per Class A #1168 / S68, the chooser-menu fabrication family); the
// disabled-until-selected gate with Choose/Change Damage Type labels; the
// '(current)' marker and its hide-on-any-selection quirk; the applyTypeChoice
// seam with identity-pinned frozen props; the result-view swap (popup description
// rendered verbatim, exactly one Done closing exactly once); Cancel-only close;
// and overlay/modal inertness in both views. The component is fully local-state —
// no runtime-store reads — so no live stores here; the handler seam is mocked.
//
// NOTE — defect ledger (ElementalAffinityModal audit):
// 1. Unguarded await: handleApply awaits applyTypeChoice with no try/catch — a
//    rejection escapes as an unhandledRejection (guarded in the pin below).
//    NO catch-release is landed: the #519 release assessment says
//    applyTypeChoice cannot reject on production props (the sync
//    setChosenRuntimeValue mirror + the floating addEntry .catch) and no
//    setError retry face exists → the latch HOLDS (contrast BastionOfLaw's
//    catch-release forward leg); the artificial-reject pin below records the
//    held contract.
// 2. No in-flight guard (FIXED — fixpass#551 B4-FAMILY SELF-APPLY FLEET):
//    the dispatchedRef latch + dispatched state guard the await window; the
//    same-tick double-press pin below now asserts times(1) + the inert
//    committed face.
// 3. Null-result trap (FIXED — fixpass#551, the #528 SingleResistance
//    template leg): a null apply result (the handler's invalid-type arm)
//    RELEASES the latch — the selection view is the retry face, never a
//    committed dead-end. The pin below asserts the released contract.
// 4. XSS sink (FIXED — injection-audit Wave D2 #35): result.payload.description
//    used to flow through dangerouslySetInnerHTML with no sanitize.js import;
//    the result face now renders it as JSX text (real handler emits plain text —
//    elementalAffinityHandler.js:79-81). The escaped-render pin below guards
//    the shape.
// 5. House-rule violation: inline styles on the options wrapper, radio inputs,
//    intro spacer, and '(current)' span (component-side, flagged only).
//
// Deferred to owners:
// - CharSpecialActions.jsx + CharSpecialActionsModals.jsx / CharActionModals.
//   SecondaryModals.jsx render sites — the elemental_affinity and
//   damage_type_choice interactive-types lane (CharSpecialActions.modalMocks.jsx),
//   the setElementalAffinityModal open payload wiring, and close-on-unmount
//   (CharSpecialActions.modalOnClose.elemental.test.jsx; secondary-targets /
//   modal-closes-3 / async-confirm-handlers lanes mock this component).
// - elementalAffinityHandler.js + elementalAffinityHandler.test.js — chosenType
//   store reads/writes, "set to"/"changed to" log copy, Fiendish Resilience
//   delegation, and the popup payload shape consumed here as verbatim frozen
//   mirrors (elementalAffinityHandler.js:79-81).
// - No mechanic overlap with ElementalAttunementModal / ElementalBurstModal /
//   SingleResistanceSelectionModal lanes — distinct features and components, not
//   re-pinned here. (S77 fixpass#1144: the StrideOfTheElementsModal lane is
//   retired with the fabricated lv6 row — the mention above is gone with it.)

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
// action/playerStats objects from props to the apply seam, unmutated. Popup
// descriptions mirror the real handler templates verbatim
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

const ADEPT_POPUP = Object.freeze({
  type: 'popup',
  payload: Object.freeze({
    type: 'automation_info',
    name: 'Elemental Affinity',
    automationType: 'elemental_affinity',
    description: 'Elemental Affinity: Fire selected. Spells you cast ignore Resistance to damage of the chosen type. In addition, when you roll damage for a spell you cast that deals damage of that type, you can treat any 1 on a damage die as a 2.',
    automation: ADEPT_ACTION,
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

  beforeEach(() => {
    applyTypeChoice.mockResolvedValue(NORMAL_POPUP);
  });

  afterEach(() => {
    if (rejectionGuard) {
      process.off('unhandledRejection', rejectionGuard);
      rejectionGuard = null;
    }
    // Per-mock reset (no resetAllMocks): the seam clears its resolved-value
    // config between tests; onClose is fresh per makeProps.
    applyTypeChoice.mockReset();
  });

  // ── Initial render ──

  it('renders the bolt header, exact default intro, five default radios, disabled "Choose Damage Type" and live Cancel', () => {
    const { container } = render(<ElementalAffinityModal {...makeProps()} />);
    expect(container.querySelector('.sp-overlay .sp-modal')).toBeInTheDocument();
    expect(screen.getByText('Elemental Affinity')).toBeInTheDocument();
    expect(container.querySelector('.sp-header i.fa-bolt')).toBeInTheDocument();
    expect(screen.getByText(INTRO_DEFAULT)).toBeInTheDocument();
    expect(screen.queryByText(INTRO_ADEPT)).not.toBeInTheDocument();
    expect(screen.queryByText('(current)')).not.toBeInTheDocument();
    expect(optionTexts(container)).toEqual([...DEFAULT_DAMAGE_TYPES]);
    expect(screen.getByRole('button', { name: 'Choose Damage Type' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it.each([
    { action: ACTION, title: 'Elemental Affinity' },
    { action: makeAction({ name: 'Custom Affinity' }), title: 'Custom Affinity' },
    { action: makeAction({ name: undefined }), title: 'Elemental Affinity' },
  ])('renders header title "$title" for action.name=$action.name', ({ action, title }) => {
    render(<ElementalAffinityModal {...makeProps({ action })} />);
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  // ── Intro copy branches ──

  it.each([
    { label: 'new-choice', action: ACTION, shown: INTRO_DEFAULT, hidden: INTRO_CHANGE },
    { label: 'change-current', action: makeAction({ existingType: 'Fire' }), shown: INTRO_CHANGE, hidden: INTRO_DEFAULT },
    { label: 'elemental_adept', action: ADEPT_ACTION, shown: INTRO_ADEPT, hidden: INTRO_DEFAULT },
  ])('renders the exact $label intro line and never the sibling copy', ({ action, shown, hidden }) => {
    render(<ElementalAffinityModal {...makeProps({ action })} />);
    expect(screen.getByText(shown)).toBeInTheDocument();
    expect(screen.queryByText(hidden)).not.toBeInTheDocument();
  });

  // ── Damage type options ──
  // Class A #1168 (S68): the healthy faces render the row-authored menu
  // byte-for-byte (custom subset + adept list — the disk-verbatim default menu
  // is pinned above at :158). The corrupt faces (no automation; [] — the retired
  // `||` never caught [] (truthy); non-string entries) moved to the refusal pins
  // below: the chooser offers only what the rows author.
  it.each([
    { action: makeAction({ automation: Object.freeze({ type: 'class_feature', damageTypes: ['Fire', 'Cold'] }) }), types: ['Fire', 'Cold'] },
    { action: ADEPT_ACTION, types: ADEPT_DAMAGE_TYPES },
  ])('renders radio options exactly $types from action.automation.damageTypes', ({ action, types }) => {
    const { container } = render(<ElementalAffinityModal {...makeProps({ action })} />);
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
    { label: 'empty-string entry', action: makeAction({ automation: Object.freeze({ type: 'class_feature', damageTypes: ['Fire', ''] }) }) },
    { label: 'non-string entry', action: makeAction({ automation: Object.freeze({ type: 'class_feature', damageTypes: ['Fire', 42] }) }) },
  ])('refuses a corrupt chooser action ($label) — no fabricated menu, loud console.error, Close only', ({ action }) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<ElementalAffinityModal {...makeProps({ action })} />);
    expect(radios(container)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Choose Damage Type' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change Damage Type' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByText(/no usable damageTypes/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[ElementalAffinityModal]'), action);
    errorSpy.mockRestore();
  });

  // ── Selection round-trip ──

  it('single-selects radios, enabling apply, and keeps the previous radio unchecked on switch', () => {
    render(<ElementalAffinityModal {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Fire'));
    expect(screen.getByLabelText('Fire')).toBeChecked();
    expect(applyBtn()).toBeEnabled();

    fireEvent.click(screen.getByLabelText('Cold'));
    expect(screen.getByLabelText('Cold')).toBeChecked();
    expect(screen.getByLabelText('Fire')).not.toBeChecked();
  });

  // Quirk pin: the '(current)' span renders only while NOTHING is selected
  // (`isExisting && !selected`), so choosing any type hides even the marker
  // on the current type itself.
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

  it.each([
    { label: 'baseline resistance popup', popup: NORMAL_POPUP, action: ACTION, description: NORMAL_POPUP.payload.description },
    { label: 'elemental_adept popup', popup: ADEPT_POPUP, action: ADEPT_ACTION, description: ADEPT_POPUP.payload.description },
  ])('replaces all controls with one Done after apply ($label), renders the exact popup description, and closes exactly once', async ({ popup, action, description }) => {
    const onClose = vi.fn();
    applyTypeChoice.mockResolvedValue(popup);
    const { container } = render(<ElementalAffinityModal {...makeProps({ action, onClose })} />);
    fireEvent.click(screen.getByLabelText('Fire'));
    await act(async () => {
      fireEvent.click(applyBtn());
    });

    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryByText(INTRO_DEFAULT)).not.toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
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
  // markup-laden description (feature name + chosen damage type, rules-data
  // face via elementalAffinityHandler.js:79-81 popupDescription) must render
  // LITERALLY, never as injected elements. The old dangerouslySetInnerHTML
  // sink parsed description markup as raw HTML. Both legs are
  // mutant-discriminating against a sink regression: under the old sink
  // getByText(full literal copy) fails (text split across injected elements)
  // AND the element census bites independently.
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

  // Defect-3 pin, MIGRATED to the landed RELEASE leg: the handler's null arm
  // (invalid chosenType — observable under an action.damageTypes vs
  // automation.damageTypes prop mismatch) is a settle where the modal STAYS as
  // the only UI, so the latch RELEASES: the retained selection retries instead
  // of wedging behind a committed dead-end (#510-#512 law). Mutant-
  // discriminating against a hold-leg regression: a held null settle would
  // leave the button DISABLED with the committed note.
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

  // Defect-2 pin, FLIPPED to the landed latch contract: raw-dispatchEvent
  // same-tick shape (#511/#521 mutant-discriminating) — jsdom fires onClick on
  // programmatically disabled buttons, so the ref latch is the only guard in
  // the window; WITHOUT it the second dispatch re-fires applyTypeChoice
  // (times(2): double chosenType write + double ability_use row). The pre-flush
  // committed face (both footer faces inert + the family note) pins the
  // user-facing contract; the post-flush re-click leg proves the held latch
  // survives the settle flush.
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

  // Defect-1 pin, FLIPPED to the landed HOLD contract (#519 release
  // assessment): applyTypeChoice cannot reject on production props (the sync
  // setChosenRuntimeValue mirror + the floating addEntry .catch) and no retry
  // face exists, so NO catch-release lands — the latch HOLDS even against the
  // artificial rejection below (the escape is still an unhandledRejection; the
  // guard keeps only the pinned view contract in play). The committed face is
  // terminal: a second click does NOT reach the seam (contrast the null-arm
  // RELEASE leg above — a refusal transport releases; a never-exists reject
  // holds; contrast BastionOfLaw's catch-release forward leg).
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
