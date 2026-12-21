// @maintained-by-ai 2026-10-17
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SoulstitchSpellsModal from './SoulstitchSpellsModal.jsx';

// CLA-321 write contract owned by this modal (it is the single writer for the
// soulstitch stamp):
//   Apply → applySoulstitchSelection(action, playerStats, campaignName, selected)
//     resolves → confirmSoulstitchSelection(selected) — stamp strictly before the
//     cast is released — then the result view shows, and Done closes WITHOUT
//     re-resolving the confirmation.
//   Cancel → confirmSoulstitchSelection([]) exactly once (decline, no deadlock),
//     even when targets were already chosen; applySoulstitchSelection never runs.
//   Overlay/modal-surface clicks are inert — .sp-overlay carries no handler.
// Dropped from the old file: the "No creatures chosen" echo case only asserted the
// mock's own resolved payload back at itself (vacuous), and the per-fragment
// description/header/Done cases are consolidated into the result-view test below.
//
// Defect ledger (fixpass#551 SUB-BATCH B, B4-FAMILY SELF-APPLY FLEET):
// 1. No in-flight guard (FIXED): handleApply awaited applySoulstitchSelection
//    with NO dispatchedRef latch — a same-tick double-press re-fired the stamp
//    over the await window (double runtime write + double log rows), and a
//    decline-close inside the pending window could resolve the cast with [].
//    The committed latch + the handleClose committed-dispatch guard pin below
//    cover both legs (HOLD verdict — no retry face exists; the result view is
//    the terminal truth).
// 2. #39 BUTTON-COPY ALIGNMENT (owner ruling, digest #39; B1-1 rename
//    2026-12-20 follow-through): the Apply face hardcoded 'Apply Soulstitch
//    (N chosen)' while the header renders {featureName} — post-rename the
//    header reads 'Sculpt Spells' and the button was the last misnomer face.
//    The button now derives its copy from the SAME featureName prop as the
//    header (aligned by construction); every button-copy pin below flips to
//    the featureName-derived string. The 'Rite of the Stitch' case is the
//    natural mutant discriminator: a re-hardcoded button fails its click pin.

// ── Mocked modules ──

vi.mock('../../../../services/automation/handlers/class-wizard/sculptSpellsHandler.js', () => ({
  applySoulstitchSelection: vi.fn(),
}));

vi.mock('../../../../services/rules/spells/postCastRiderService.js', () => ({
  confirmSoulstitchSelection: vi.fn(),
}));

// Re-import mocked modules after mocking
import { applySoulstitchSelection } from '../../../../services/automation/handlers/class-wizard/sculptSpellsHandler.js';
import { confirmSoulstitchSelection } from '../../../../services/rules/spells/postCastRiderService.js';

// ── Fixtures ──

// Fresh per call: pristine callbacks and per-test payload objects for exact-arg
// assertions, with overrides spread over the defaults (never `??`-backfilled, so
// explicit undefineds reach the component's own default-parameter path verbatim).
function makeProps(overrides = {}) {
  return {
    action: { name: 'Sculpt Spells', automation: { type: 'passive_rule', effect: 'sculpt_spells_allies_auto_save' } },
    playerStats: { name: 'Wizard1', level: 5 },
    campaignName: 'test-campaign',
    maxSelections: 2,
    eligibleTargets: ['Orc Warrior', 'Goblin Acolyte', 'Bugbear'],
    spellName: 'Fireball',
    featureName: 'Sculpt Spells',
    onClose: vi.fn(),
    ...overrides,
  };
}

function stampResult(description) {
  return {
    type: 'popup',
    payload: { type: 'automation_info', name: 'Soulstitch Spells', description },
  };
}

// ── Tests ──

describe('SoulstitchSpellsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    applySoulstitchSelection.mockResolvedValue(stampResult('Goblin Acolyte takes no damage.'));
  });

  afterEach(() => {
    // clearAllMocks keeps mockResolvedValue implementations — reset the stamp so
    // per-test overrides (null, missing description) never leak forward.
    applySoulstitchSelection.mockReset();
  });

  // ── Initial render ──

  it('renders the selection view: header, spell description, enabled checkboxes, disabled-but-inert Apply, Cancel, and no result controls', () => {
    render(<SoulstitchSpellsModal {...makeProps()} />);
    expect(screen.getByText('Sculpt Spells')).toBeInTheDocument();
    expect(screen.getByText('Fireball')).toBeInTheDocument();
    expect(screen.getByText(/automatically succeed on saving throws and take no damage\./)).toBeInTheDocument();
    expect(screen.getByText('Selected: 0 / 2')).toBeInTheDocument();

    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    ['Orc Warrior', 'Goblin Acolyte', 'Bugbear'].forEach((name) => {
      const box = screen.getByRole('checkbox', { name });
      expect(box).not.toBeChecked();
      expect(box).toBeEnabled();
    });

    const applyBtn = screen.getByRole('button', { name: 'Apply Sculpt Spells (0 chosen)' });
    expect(applyBtn).toBeDisabled();
    fireEvent.click(applyBtn);
    expect(applySoulstitchSelection).not.toHaveBeenCalled();
    expect(confirmSoulstitchSelection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('renders component defaults when maxSelections, eligibleTargets, spellName, and featureName are omitted', () => {
    // built by hand (not stripped from makeProps) so the four defaulted props
    // are genuinely absent, not passed as explicit undefined
    render(
      <SoulstitchSpellsModal
        action={{ name: 'Sculpt Spells', automation: { type: 'passive_rule', effect: 'sculpt_spells_allies_auto_save' } }}
        playerStats={{ name: 'Wizard1', level: 5 }}
        campaignName="test-campaign"
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.getByText('Soulstitch Spells')).toBeInTheDocument();
    expect(screen.getByText('Selected: 0 / 1')).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  // ── Target selection ──

  it('toggles targets via their checkboxes and keeps the counter and Apply label in step', () => {
    render(<SoulstitchSpellsModal {...makeProps()} />);
    const goblin = screen.getByRole('checkbox', { name: 'Goblin Acolyte' });

    fireEvent.click(goblin);
    expect(goblin).toBeChecked();
    expect(screen.getByText('Selected: 1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' })).toBeEnabled();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Bugbear' }));
    expect(screen.getByRole('button', { name: 'Apply Sculpt Spells (2 chosen)' })).toBeEnabled();

    fireEvent.click(goblin);
    expect(goblin).not.toBeChecked();
    expect(screen.getByText('Selected: 1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' })).toBeEnabled();
  });

  it.each([1, 2])('caps selection at maxSelections=%s: unselected boxes are disabled with tooltip and inert until one is freed, then selectable again', (maxSelections) => {
    render(<SoulstitchSpellsModal {...makeProps({ maxSelections })} />);
    const all = ['Orc Warrior', 'Goblin Acolyte', 'Bugbear'];
    const chosen = all.slice(0, maxSelections);
    const free = all.slice(maxSelections);

    chosen.forEach((name) => fireEvent.click(screen.getByRole('checkbox', { name })));
    expect(screen.getByText(`Selected: ${maxSelections} / ${maxSelections}`)).toBeInTheDocument();

    free.forEach((name) => {
      const box = screen.getByRole('checkbox', { name });
      expect(box).toBeDisabled();
      expect(box.closest('label')).toHaveAttribute('title', `You can choose up to ${maxSelections} creatures`);
      fireEvent.click(box);
      expect(box).not.toBeChecked();
    });
    expect(screen.getByText(`Selected: ${maxSelections} / ${maxSelections}`)).toBeInTheDocument();

    // freeing a slot re-enables and accepts the overflow target
    fireEvent.click(screen.getByRole('checkbox', { name: chosen[0] }));
    const refilled = screen.getByRole('checkbox', { name: free[0] });
    expect(refilled).toBeEnabled();
    expect(refilled.closest('label')).not.toHaveAttribute('title');
    fireEvent.click(refilled);
    expect(refilled).toBeChecked();
    expect(screen.getByText(`Selected: ${maxSelections} / ${maxSelections}`)).toBeInTheDocument();
  });

  // ── Cancel / close — CLA-321 decline path ──

  it('Cancel declines the cast: resolves confirmation with [] once (chosen targets discarded), closes once, and never applies', () => {
    const props = makeProps();
    render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirmSoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledWith([]);
    expect(applySoulstitchSelection).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('overlay and modal-surface clicks are inert — nothing closes or resolves', () => {
    const props = makeProps();
    const { container } = render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(container.querySelector('.sp-overlay'));
    fireEvent.click(container.querySelector('.sp-modal'));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(confirmSoulstitchSelection).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  // ── Apply — CLA-321 single-writer flow ──

  it('Apply runs the exact write contract and releases the cast only after the stamp resolves', async () => {
    const props = makeProps();
    render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bugbear' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Sculpt Spells (2 chosen)' }));
    });
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(applySoulstitchSelection).toHaveBeenCalledWith(
      props.action,
      props.playerStats,
      'test-campaign',
      ['Bugbear', 'Goblin Acolyte']
    );
    expect(confirmSoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledWith(['Bugbear', 'Goblin Acolyte']);
    // single writer: the stamp lands before the cast is released
    expect(applySoulstitchSelection.mock.invocationCallOrder[0]).toBeLessThan(
      confirmSoulstitchSelection.mock.invocationCallOrder[0]
    );
  });

  it.each([
    ['the handler description', 'Orc Warrior automatically succeeds on saves and takes no damage.'],
    ['no description', undefined],
  ])('transitions to the result view carrying %s, hides all selection controls, and Done closes once without re-resolving the cast', async (_label, description) => {
    const props = makeProps({ featureName: 'Rite of the Stitch' });
    applySoulstitchSelection.mockResolvedValue(stampResult(description));
    render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Rite of the Stitch (1 chosen)' }));
    });

    const done = screen.getByRole('button', { name: 'Done' });
    expect(screen.getByText('Rite of the Stitch')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Apply Rite of the Stitch/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    const body = document.querySelector('.sp-body');
    if (description === undefined) {
      expect(body).toBeEmptyDOMElement();
    } else {
      expect(body).toHaveTextContent(description);
    }

    confirmSoulstitchSelection.mockClear(); // cast was already released at apply time
    fireEvent.click(done);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).not.toHaveBeenCalled();
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);
  });

  it('null settle leaves the selection view committed-inert under the held latch — the cast was already released once with the selection', async () => {
    // Flipped with the fixpass#551 SUB-BATCH B latch (FiendishLegacy defect-2
    // template): the handler's null arm is unreachable (both arms return a
    // popup) and a null settle is a RESOLVED settle, not a reject — the latch
    // has NO release leg (no retry face exists), so the selection view stays
    // open but COMMITTED-INERT: both footer faces disabled + the family note.
    // The CLA-321 cast release already happened once with the selection.
    // Mutant-discriminating against a held-latch regression that re-armed the
    // faces: the disabled pins bite.
    applySoulstitchSelection.mockResolvedValue(null);
    render(<SoulstitchSpellsModal {...makeProps()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' }));
    });
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(screen.getByText('Selected: 1 / 2')).toBeInTheDocument();
    expect(confirmSoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledWith(['Goblin Acolyte']);
  });

  // ── Committed latch during dispatch (fixpass#551 B4-FAMILY SELF-APPLY
  // FLEET, SUB-BATCH B; ShieldBash #481 / #511 / #519 / #521 / #524 / #528
  // idiom): handleApply awaited applySoulstitchSelection INLINE with NO
  // dispatchedRef latch — a same-tick double-press re-fired the stamp over the
  // await window (double runtime write + double log rows; the cast release is
  // one-shot — confirmSoulstitchSelection nulls its resolver). Raw-
  // dispatchEvent same-tick shape (#511/#521 mutant-discriminating): jsdom
  // fires onClick on programmatically disabled buttons, so the ref latch is
  // the only guard in the window. HOLD verdict (#519 discipline):
  // applySoulstitchSelection cannot reject (awaited setRuntimeValue
  // sync-mirror + floating addEntry .catch) and NO retry face exists — the
  // latch holds through the settle; the result view is the terminal truth.
  it('same-tick double-press on Apply stamps once, commits both footer faces inert, and swaps to the result view', async () => {
    let resolveApply;
    applySoulstitchSelection.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    const props = makeProps();
    render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));

    act(() => {
      const btn = screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' });
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);

    // Committed face: both footer faces inert for the whole pending window
    // + the family committed-note. The cast is NOT yet released (stamp first).
    expect(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
    expect(confirmSoulstitchSelection).not.toHaveBeenCalled();

    // User-face re-click during the pending window — still no second dispatch.
    fireEvent.click(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' }));
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);

    // The wait ends on the stamp result: the cast releases ONCE with the
    // selection, then the result view replaces the chooser.
    await act(async () => {
      resolveApply(stampResult('Goblin Acolyte takes no damage.'));
    });
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledWith(['Goblin Acolyte']);
  });

  // The member-specific race the latch must also cover: the CLA-321
  // decline-close (handleClose → confirm([])) in the SAME TICK as the apply
  // press would resolve the cast as DECLINED while the stamp write is in
  // flight. The same-tick lane is the real one: after the re-render the Cancel
  // face is disabled (user contract — React suppresses clicks on disabled
  // faces), but a press dispatched before the re-render still reaches the
  // handler — the committed-dispatch guard stands the decline down; the
  // in-flight apply owns the release. Mutant-discriminating against a
  // guard-less handleClose: the confirm-not-called pin bites.
  it('a same-tick decline-close never resolves the cast with [] — the in-flight apply owns the release', async () => {
    let resolveApply;
    applySoulstitchSelection.mockReturnValueOnce(new Promise(r => { resolveApply = r; }));
    const props = makeProps();
    render(<SoulstitchSpellsModal {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));

    act(() => {
        // Apply press, then a Cancel press in the SAME tick — the DOM has not
        // re-rendered yet, so the Cancel click reaches handleClose while
        // dispatchedRef is already committed.
        screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' })
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        screen.getByRole('button', { name: 'Cancel' })
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(applySoulstitchSelection).toHaveBeenCalledTimes(1);
    // The decline stands down: no confirm([]) — the in-flight apply owns it.
    expect(confirmSoulstitchSelection).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);

    // The in-flight apply still owns the release: one confirm with the selection.
    await act(async () => {
      resolveApply(stampResult('Goblin Acolyte takes no damage.'));
    });
    expect(confirmSoulstitchSelection).toHaveBeenCalledTimes(1);
    expect(confirmSoulstitchSelection).toHaveBeenCalledWith(['Goblin Acolyte']);
  });

  // Escaped-render regression (injection-audit Wave C #17, 2026-12-15): the
  // result face renders the handler description as JSX text (the old
  // dangerouslySetInnerHTML sink is gone) — markup-laden chosen-creature
  // names (the GM-authored-data face sculptSpellsHandler's
  // applySoulstitchSelection interpolates via selectedNames.join) must render
  // LITERALLY, never as injected elements.
  // Mutant-discriminating against a sink regression: the raw literal copy
  // fails getByText (text split across injected elements) and the element
  // census bites independently.
  it('result copy escapes markup in the chosen creature names — literal text, zero element injection', async () => {
    const hostile = 'Sculpt Spells: <b>Bolgor</b>, <i>Goblin Acolyte</i> automatically succeed on saves and take no damage.';
    applySoulstitchSelection.mockResolvedValue(stampResult(hostile));
    const { container } = render(<SoulstitchSpellsModal {...makeProps()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Goblin Acolyte' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Sculpt Spells (1 chosen)' }));
    });

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(body.innerHTML).toContain('&lt;');
    expect(body.querySelector('b, i, img, script')).toBeNull();
  });
});
