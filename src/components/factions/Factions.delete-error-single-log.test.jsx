// @maintained-by-ai 2026-12-14
// Single console line per failed FACTION DELETE (planner delete-lane
// console-convergence family, fixpass#75 follow-on): the whole chain —
// Factions.jsx catch → useEntityManagement funnel → factionsService — logs
// EXACTLY ONE console line per genuine failure, at the service, with
// lane-honest copy ("Error deleting Faction:" — the service's capital-F copy
// verbatim; a report-only copy inconsistency, do not "fix" it here). This
// rig wires the REAL hook + the REAL factionsService over a stubbed fetch —
// the save leg converged 2026-12-14 (fixpass#95 follow-on) and its census
// lives in Factions.save-error-single-log.test.jsx; the service-mocked
// siblings (Factions.test.jsx, Factions.save-transport-error.test.jsx,
// Factions.conflict-reload.test.jsx) only pin their own layer's silence.
// TRIPWIRE: this census FAILS if the component's former "Failed to delete
// faction:" line or the funnel's "Failed to delete factions:" line is ever
// re-added.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Factions from './Factions.jsx';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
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

const fixture = () => [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /factions answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'factions'.
const listGet = () => okJson({ factions: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GET /factions serves the list, DELETE
// /factions/:id is the per-test leg (POST must never fire on a delete).
function stubFetch(deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'DELETE') return deleteLeg();
    if (init?.method === 'POST') return Promise.reject(new Error('POST must not fire on the delete leg'));
    return Promise.resolve(listGet());
  });
}

const renderFactions = async () => {
  render(<Factions campaignName="test-campaign" />);
  await screen.findByText('The Iron Consortium');
};

describe('Factions delete-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderFactions();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Faction' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the confirm dialog closes, the editor stays open
    // with its draft, the row survives, and Delete is re-armed (this lane's
    // delete catch is console-only — no banner — the failure face IS the
    // user feedback).
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Edit Faction' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete "The Iron Consortium"' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();

    // Exactly ONE red line, lane-honest faction wording — the service site
    // ('Error deleting Faction:') is the canon survivor; the funnel
    // ("Failed to delete factions:") and the component's former "Failed to
    // delete faction:" duplicate stay silent.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting Faction:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to delete faction:/);
    expect(allRed).not.toMatch(/Failed to delete factions:/);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});