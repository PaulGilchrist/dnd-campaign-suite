// @maintained-by-ai 2026-12-05
// Transport-failure banner contract for the Factions manager (improve
// 2026-12-05 run AR; console criterion flipped twice 2026-12-14 — planner
// delete-lane console-convergence family (fixpass#75), then this save-leg
// convergence (fixpass#95 follow-on)): when the whole-array save POST fails at the
// transport level (aborted/failed fetch rejects with TypeError "Failed to
// fetch"), the modal's error strip shows the shared plain-English copy —
// NEVER the raw transport string. The hook is wired logError:false and the
// component's save catch is console-silent (one-line-per-failure canon,
// improve 2026-12-05): in production factionsService owns the ONE save-leg
// line — mocked in this rig, so the component+funnel chain here is silent
// end-to-end; the exactly-one-service-line census lives in
// Factions.save-error-single-log.test.jsx (REAL hook + REAL service over a
// stubbed fetch). This file rides the REAL useEntityManagement hook (like
// Factions.conflict-reload.test.jsx), so the plainSaveError swap is
// exercised end-to-end, not mocked away.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Factions from './Factions';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let saveError = null;
const factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => ({ factions: factionsFixture })),
  saveFactions: vi.fn(async () => {
    if (saveError) throw saveError;
    return { success: true };
  }),
  deleteFaction: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`faction-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

describe('Factions transport-failure banner — plain-English copy', () => {
  beforeEach(() => {
    saveError = new TypeError('Failed to fetch');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('an aborted/failed save shows the plain copy, keeps the raw string out of the DOM, and the component+funnel lanes stay console-silent', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Factions campaignName="test-campaign" />);

    await screen.findByText('The Iron Consortium');
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' })
    );
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    // Criterion 1: plain-English strip, no raw transport string anywhere.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner).toHaveTextContent('Save failed — nothing was saved. Try again.');
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();
    // The editor stays open with its draft (same recovery posture as any
    // rejected save), and a copy-only banner carries no Reload-list action.
    expect(
      screen.getByTestId('faction-field-faction-description')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();

    // Criterion 2 (FLIPPED AGAIN 2026-12-14 — save-leg convergence,
    // fixpass#95 follow-on, one-line-per-failure canon improve 2026-12-05):
    // the component's save catch is console-silent too — its former
    // "Failed to save faction:" line duplicated the service's "Error saving
    // Factions:" — and the funnel stays silenced via logError:false. With
    // the service mocked here the whole component+funnel chain is silent
    // end-to-end; in production factionsService owns the ONE save-leg line,
    // pinned by the exactly-one-service-line census in
    // Factions.save-error-single-log.test.jsx (REAL hook + REAL service).
    expect(errorSpy).not.toHaveBeenCalled();
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to save faction:/);
    expect(allRed).not.toMatch(/Failed to save factions:/);
  });
});
