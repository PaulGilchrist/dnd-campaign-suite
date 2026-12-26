// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// Single console line per failed FACTION SAVE (planner delete-lane
// console-convergence family, fixpass#95 follow-on — the save-leg mirror of
// Factions.delete-error-single-log.test.jsx): the whole chain — Factions.jsx
// catch → useEntityManagement funnel → factionsService — logs EXACTLY ONE
// console line per genuine failure, at the service, with lane-honest copy
// ("Error saving Factions:" — the service's capital-F copy verbatim), and
// exactly one console.warn with ZERO console.error lines for a handled 409
// concurrent-edit conflict. This rig wires the REAL hook + the REAL
// factionsService over a stubbed fetch (unlike the service-mocked siblings
// Factions.test.jsx, Factions.save-transport-error.test.jsx, and
// Factions.conflict-reload.test.jsx, which only pin their own layer's
// silence) — the end-to-end save census lives here. TRIPWIRE: this census
// FAILS if the component's former "Failed to save faction:" line (shipped
// until this fix — one failed save emitted TWO red lines) or the funnel's
// "Failed to save factions:" line is ever re-added.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Factions from './Factions.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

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

const CONFLICT_MESSAGE =
  'Faction "The Iron Consortium" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /factions answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'factions'.
const listGet = () => okJson({ factions: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GET /factions serves the list, the POST
// /factions whole-array save is the per-test leg (DELETE must never fire).
function stubFetch(postLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'POST') return postLeg();
    return Promise.resolve(listGet());
  });
}

const renderFactions = async () => {
  render(<Factions campaignName="test-campaign" />);
  await screen.findByText('The Iron Consortium');
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' }));
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Factions save-failure console census (one line per failure, lane-honest)', () => {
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
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders (the funnel's plainSaveError swap rides
    // OUTSIDE the logError gate); the raw transport string never surfaces.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner.closest('.factions-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');
    // A copy-only banner carries no Reload-list action, and the honest
    // failure face holds: editor stays open with its draft, Save re-armed.
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Edit Faction' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();

    // Exactly ONE red line, lane-honest faction wording — the service site
    // ('Error saving Factions:') is the canon survivor; the funnel
    // ("Failed to save factions:") stays silenced via logError:false and the
    // component's former "Failed to save faction:" duplicate stays removed.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving Factions:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to save faction:/);
    expect(allRed).not.toMatch(/Failed to save factions:/);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a 409 conflict logs EXACTLY ONE console.warn and ZERO console.error — banner + Reload list unchanged', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      })
    );
    await renderFactions();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button.
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.factions-form-error')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('Concurrent-edit conflict saving Factions:', CONFLICT_MESSAGE);
  });
});