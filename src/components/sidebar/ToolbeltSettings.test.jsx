// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Toolbelt dialog (Item 1): checkbox-per-view list seeded from the stored
// hidden set; optimistic draft behind a benign 600ms network debounce (a
// click burst coalesces to ONE save carrying the final set; unmount flushes,
// never drops); starting-point pills batch-set the checkboxes and their
// ACTIVE state is derived (a manual checkbox move reads Custom the instant
// it happens); a pill click on the already-active preset is a true no-op
// (zero save churn — batch-set idempotency); honest success/failure line
// after the flush; kit close wiring (Escape / × / Done / backdrop) proves
// THIS dialog's onClose + panelSelector hookup only — the dismiss hook's own
// semantics are unit-tested in src/hooks/ui/useModalDismiss.escape-body-focus
// .test.jsx.
import { render, fireEvent, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TOOLBELT_VIEWS, TOOLBELT_PRESETS } from '../../services/ui/sidebarNav.js';
import { ToolbeltSettings } from './ToolbeltSettings.jsx';

const DEBOUNCE_SETTLE = 650; // > TOOLBELT_PERSIST_DEBOUNCE_MS

const preset = (id) => TOOLBELT_PRESETS.find((p) => p.id === id);
const checkbox = (label) => screen.getByLabelText(new RegExp(`^${label}$`));

let onSave;
function open(props = {}) {
  onSave = props.onSave ?? vi.fn().mockResolvedValue({});
  const onClose = props.onClose ?? vi.fn();
  const utils = render(
    <ToolbeltSettings
      hiddenViews={props.hiddenViews ?? []}
      onSave={onSave}
      onClose={onClose}
    />,
  );
  return { ...utils, onSave, onClose };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ToolbeltSettings — the checkbox list', () => {
  it('renders exactly one checkbox per sidebar view; a TICK means SHOWN, so stored-hidden boxes start unticked', () => {
    open({ hiddenViews: ['sound', 'initiative'] });
    expect(screen.getAllByRole('checkbox').length).toBe(TOOLBELT_VIEWS.length);
    expect(checkbox('Sound')).not.toBeChecked();
    expect(checkbox('Initiative')).not.toBeChecked();
    expect(checkbox('Log')).toBeChecked();
    // Admin is NEVER hideable (owner standing law 2026-12-31) — it has no
    // checkbox in the hideable set at all.
    expect(screen.queryByLabelText(/^Admin$/)).not.toBeInTheDocument();
  });

  it('un-ticking a view saves the grown hidden set once the debounce lands, with plain-English success copy', async () => {
    open({ hiddenViews: [] });
    fireEvent.click(checkbox('Sound'));
    expect(onSave).not.toHaveBeenCalled(); // optimistic draft first
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(['sound']);
    expect(document.querySelector('.toolbelt-status--success')).toHaveTextContent('everyone at this table');
  });

  it('a click BURST coalesces into ONE save carrying the FINAL set', async () => {
    open({ hiddenViews: [] });
    fireEvent.click(checkbox('Sound'));
    fireEvent.click(checkbox('Log'));
    fireEvent.click(checkbox('Sound')); // re-show Sound → only Log left hidden
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(['campaignLog']);
  });

  it('closing mid-burst FLUSHES the pending write (clicks are deferred, never dropped)', () => {
    const utils = open({ hiddenViews: [] });
    fireEvent.click(checkbox('Maps'));
    // The sidebar unmounts the dialog when the GM closes it — the unmount
    // cleanup is what must fire the stranded write.
    utils.unmount();
    // Exactly once: the unmount flush fires the stranded write and never
    // double-writes alongside a timer that already fired or was cleared.
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(['mapsManager']);
  });

  it('a failed save names the problem honestly and does not claim success', async () => {
    open({
      hiddenViews: [],
      onSave: vi.fn().mockRejectedValue(new Error('Only the GM (localhost) can set the campaign meta')),
    });
    fireEvent.click(checkbox('Sound'));
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(document.querySelector('.toolbelt-status--error')).toHaveTextContent(
      'Save failed: Only the GM (localhost) can set the campaign meta',
    );
    expect(document.querySelector('.toolbelt-status--success')).toBeNull();
  });

  it('opening and touching NOTHING writes NOTHING (an absent field stays an absent field)', async () => {
    open({ hiddenViews: ['sound'] });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('ToolbeltSettings — starting-point pills (batch-set, never a mode)', () => {
  it.each([
    ['Theater of the mind', [], 'theater'],
    ['Everything', preset('full-digital').hidden, 'everything'],
  ])(
    'the "%s" pill batch-sets every checkbox from any starting state and saves the preset hidden set exactly once',
    async (label, startingHidden, presetId) => {
      open({ hiddenViews: startingHidden });
      fireEvent.click(screen.getByRole('button', { name: label }));
      const hidden = preset(presetId).hidden;
      for (const { view, label: boxLabel } of TOOLBELT_VIEWS) {
        if (hidden.includes(view)) expect(checkbox(boxLabel)).not.toBeChecked();
        else expect(checkbox(boxLabel)).toBeChecked();
      }
      await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith(hidden);
    },
  );

  it('presets are conveniences: after a pill, one checkbox move DERIVES Custom and keeps every box editable', () => {
    open({ hiddenViews: [] });
    const theaterBtn = screen.getByRole('button', { name: 'Theater of the mind' });
    fireEvent.click(theaterBtn);
    expect(theaterBtn).toHaveAttribute('aria-pressed', 'true');
    // Manual move off the preset batch-set → Custom chip appears, pill dims.
    fireEvent.click(checkbox('Sound'));
    expect(theaterBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Custom')).toBeInTheDocument();
    expect(checkbox('Sound')).not.toBeChecked();
    expect(checkbox('Maps')).not.toBeChecked();
  });

  it('batch-set idempotency: re-clicking the ACTIVE preset is a no-op — zero extra saves', async () => {
    open({ hiddenViews: preset('print-dice').hidden });
    const pill = screen.getByRole('button', { name: 'Print & real dice' });
    expect(pill).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pill); // already applied
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('ToolbeltSettings — kit dialog wiring', () => {
  // The shared useModalDismiss hook carries its own exhaustive unit tests;
  // what is THIS dialog's to prove is that every close lane reaches ITS
  // onClose and that its panelSelector ('.ct-modal') matches the rendered
  // panel. onClose is a prop here (the host decides unmounting), so all
  // lanes can fire against one mounted dialog.

  it('Escape, the × button and Done all close with no extra write', async () => {
    const utils = open({ hiddenViews: [] });
    // Sequential counts pin WHICH lane broke if one stops answering.
    fireEvent.keyDown(document.querySelector('.ct-modal'), { key: 'Escape' });
    expect(utils.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector('.ct-modal-close'));
    expect(utils.onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(utils.onClose).toHaveBeenCalledTimes(3);
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('backdrop: a pure overlay click closes, a click INSIDE the panel never does — no extra write', async () => {
    const utils = open({ hiddenViews: [] });
    const overlay = document.querySelector('.ct-modal-overlay');
    // Inside-panel press+click bubbles to the overlay handler but must not
    // dismiss (this also proves the hook's panel selector matches THIS panel).
    fireEvent.mouseDown(document.querySelector('.toolbelt-intro'));
    fireEvent.click(document.querySelector('.toolbelt-intro'));
    expect(utils.onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(overlay);
    fireEvent.click(overlay);
    expect(utils.onClose).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(DEBOUNCE_SETTLE); });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('is a labelled modal the whole table can trust: dialog role + campaign-wide copy', () => {
    open({ hiddenViews: [] });
    const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName('Sidebar toolbelt');
    expect(dialog.textContent).toContain('not fixed modes');
    expect(dialog.textContent.toLowerCase()).not.toMatch(/\bmode\b|\blevel\b/);
  });
});

describe('ToolbeltSettings — journey-choices fieldset (travel-route-choices plan)', () => {
  // The campaign-meta lane's travel gate rides the SAME dialog: a single
  // boolean on the partial-upsert PUT /meta lane. The fieldset renders ONLY
  // when the host supplies the save callback (the pre-feature harness faces
  // stay byte-identical), the checkbox is a controlled read of the prop, and
  // the write is IMMEDIATE (a deliberate boolean — no burst to coalesce) with
  // the dialog's honest status line.
  const journeyToggle = () => screen.getByTestId('journey-choices-toggle');

  it('is absent when the host supplies no save callback', () => {
    open({ hiddenViews: [] });
    expect(screen.queryByTestId('journey-choices-toggle')).not.toBeInTheDocument();
  });

  it('renders the gate reflecting the prop, and a click writes immediately', async () => {
    const onSaveJourneyChoices = vi.fn().mockResolvedValue({});
    render(
      <ToolbeltSettings
        hiddenViews={[]}
        onSave={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
        journeyChoices={true}
        onSaveJourneyChoices={onSaveJourneyChoices}
      />,
    );
    expect(journeyToggle()).toBeChecked();
    fireEvent.click(journeyToggle());
    // Immediate — no debounce wait (the toolbelt checkboxes debounce; this
    // single deliberate boolean does not).
    expect(onSaveJourneyChoices).toHaveBeenCalledWith(false);
    // The success line lands on the promise settle (microtask).
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector('.toolbelt-status--success')).toHaveTextContent('Journey choices updated');
  });

  it('a failed save names the problem honestly', async () => {
    render(
      <ToolbeltSettings
        hiddenViews={[]}
        onSave={vi.fn().mockResolvedValue({})}
        onClose={vi.fn()}
        journeyChoices={false}
        onSaveJourneyChoices={vi.fn().mockRejectedValue(new Error('Only the GM (localhost) can set the campaign meta'))}
      />,
    );
    expect(journeyToggle()).not.toBeChecked();
    fireEvent.click(journeyToggle());
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector('.toolbelt-status--error')).toHaveTextContent(
      'Save failed: Only the GM (localhost) can set the campaign meta',
    );
  });
});