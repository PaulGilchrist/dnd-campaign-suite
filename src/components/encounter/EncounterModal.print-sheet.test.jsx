// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/* Lane — the Load list's Print verb per saved row (Item 4). Pressing it opens
 * the paper preview portal with the sheet derived from THAT SAVED ROW plus the
 * host's live bestiary/party props — and it is a pure read: no load, no PUT,
 * no XP recompute (the load seam's updateEncounter recompute stays unreached).
 * The list survives the preview (the sheet is a sibling overlay), and the Load
 * modal itself survives the sheet's Close.
 * NOT re-pinned here (siblings own these):
 *   Print aria-label + title census — EncounterModal.row-icon-titles;
 *   portal shell, Escape/Close/backdrop mechanics — handouts/HandoutPreview;
 *   sheet content derivation (roster, CR/XP columns, verdict) —
 *     handouts/EncounterSheetHandout;
 *   loading-disable of the OTHER row verbs — EncounterModal.loading-gate
 *     (it delegates Print's loading-disable HERE).
 * 2026-12-24 improve-and-trim: the "every row carries a labeled Print button"
 * census test was removed — the exact aria-label lives in row-icon-titles, and
 * the button's enabled state is proven by the click below (the loading-gate
 * file pins that disabled buttons absorb clicks in this environment) while
 * the disabled-during-loading side is pinned at the bottom of this file. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

const saved = [
  {
    name: 'goblin-ambush',
    savedAt: '2024-01-01T00:00:00Z',
    selectedMonsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
    description: 'Ambush at the **crossing**.',
    effectiveXP: 100,
  },
];

const goblin = { index: 'goblin', name: 'Goblin', armor_class: 15, hit_points: 7, speed: { walk: '30 ft.' }, challenge_rating: '0.25', xp: 50 };

describe('EncounterModal — printed sheet lane', () => {
  beforeEach(() => {
    cleanup();
    global.fetch = vi.fn(() => Promise.reject(new Error('no fetch from the sheet lane')));
  });

  const renderLoadModal = (props = {}) => render(
    <EncounterModal
      isOpen
      onClose={vi.fn()}
      mode="load"
      onSave={vi.fn()}
      onLoad={vi.fn()}
      onDelete={vi.fn()}
      onRename={vi.fn()}
      encounters={saved}
      loading={false}
      monsters={[goblin]}
      playerLevels={[1, 1]}
      {...props}
    />
  );

  it('Print opens the paper portal with the derived roster — and dispatches NOTHING', () => {
    const onLoad = vi.fn();
    renderLoadModal({ onLoad });
    // The click succeeding is itself the enabled-state proof (a disabled row
    // button absorbs clicks — see EncounterModal.loading-gate).
    fireEvent.click(screen.getByRole('button', { name: 'Print sheet for "goblin-ambush"' }));
    const portal = document.body.querySelector('.handout-preview-portal');
    expect(portal).not.toBeNull();
    expect(portal.textContent).toContain('Encounter: goblin-ambush');
    expect(portal.textContent).toContain('Goblin');
    expect(portal.textContent).toContain('1/4'); // CR derived from the host's bestiary prop
    expect(onLoad).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('the Load list stays mounted under the sheet and the Close verb drops the sheet', () => {
    renderLoadModal();
    fireEvent.click(screen.getByRole('button', { name: 'Print sheet for "goblin-ambush"' }));
    expect(screen.getByRole('button', { name: 'Load "goblin-ambush"' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(document.body.querySelector('.handout-preview-portal')).toBeNull();
    // The Load modal itself survives the sheet close.
    expect(screen.getByRole('button', { name: 'Load "goblin-ambush"' })).toBeInTheDocument();
  });

  it('rows stay action-disabled during a list refresh, Print included', () => {
    renderLoadModal({ loading: true });
    expect(screen.getByRole('button', { name: 'Print sheet for "goblin-ambush"' })).toBeDisabled();
  });

  // fixpass#94 follow-on 2026-12-14 (c5d784d1f single-layer canon): the roster
  // fetch leg stacked TWO console layers pre-fix — the service's one
  // `Error loading encounter:` line plus this component's
  // 'Failed to fetch the saved encounter for the printed sheet:' stacker. The
  // component shed its layer: the service (REAL here — encountersService is not
  // mocked in this file) owns the one line and this leaf owns only the inline
  // copy. Targeted-prefix census (the #94 act-noise lesson): the async
  // rejection can share console.error with React's act() warning, so the shed
  // layer is pinned by its exact prefix, not a blanket not.toHaveBeenCalled().
  it('a roster fetch failure shows the inline copy — component console-silent, service owns the one line', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      global.fetch = vi.fn(() => Promise.reject(new Error('roster fetch exploded')));
      // A summary-shaped row (no selectedMonsters) takes the fetch lane.
      renderLoadModal({
        campaignName: 'test-campaign',
        encounters: [{ name: 'summary-row', effectiveXP: 100 }],
      });
      fireEvent.click(screen.getByRole('button', { name: 'Print sheet for "summary-row"' }));

      // Inline user copy unchanged (err.message lane of the loadError state).
      await waitFor(() => {
        const portal = document.body.querySelector('.handout-preview-portal');
        expect(portal?.textContent).toContain('roster fetch exploded — reopen the sheet to retry.');
      });

      // The service's one line fired…
      expect(errSpy).toHaveBeenCalledWith('Error loading encounter:', expect.any(Error));
      // …and this component's former stacker never does.
      expect(errSpy).not.toHaveBeenCalledWith(
        'Failed to fetch the saved encounter for the printed sheet:',
        expect.any(Error)
      );
    } finally {
      errSpy.mockRestore();
    }
  });
});