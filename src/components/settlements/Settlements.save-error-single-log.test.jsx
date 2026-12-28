// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Single console line per failed SETTLEMENT SAVE or DELETE (improve 2026-12-05
// run AV, mirrors the notes/quests lanes 7e7e872ac/e27e96aaa; the delete leg
// converged 2026-12-14, planner delete-lane console-convergence family): the
// whole chain — Settlements.jsx catch → useEntityManagement funnel →
// settlementsService — logs EXACTLY ONE console line per genuine failure, at
// the service, with lane-honest "settlement" copy, and exactly one
// console.warn with ZERO console.error lines for a handled 409 concurrent-
// edit conflict. This rig wires the REAL hook + the REAL settlementsService
// over a stubbed fetch (unlike the service-mocked sibling rigs, which only
// pin their own layer's silence) — the end-to-end console census for BOTH
// lanes lives here. The per-row PUT lane calls the service directly,
// bypassing the saveItems funnel; the DELETE leg rides the funnel, silenced
// via logError:false.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`preview-toggle-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

// Import-satisfying mock — this lane never triggers generation here.
vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

const CONFLICT_MESSAGE =
  'Settlement "Ironhaven" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [
  { name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 },
];

// The funnel's canonical delete-failure copy — useEntityManagement.js keeps
// DELETE_FAILED_COPY module-private on purpose (the planner rigs' factory
// mocks provide `useEntityManagement` only), so it is pinned as a LITERAL
// here exactly like the hook's own rig does.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /settlements answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'settlements'.
const listGet = () => okJson({ settlements: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GETs serve the list, PUTs (the per-row save
// lane) and DELETEs (the delete leg) are per-test. Mount + refresh legs ride
// the GET leg.
function stubFetch(putLeg, deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'PUT') return putLeg();
    if (init?.method === 'DELETE') return deleteLeg();
    return Promise.resolve(listGet());
  });
}

const renderSettlements = async () => {
  render(<Settlements campaignName="test-campaign" />);
  await screen.findByText('Ironhaven');
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit settlement: Ironhaven' }));
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Settlements save-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no component duplicate', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderSettlements();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders; the raw transport string never surfaces.
    expect(await screen.findByText(SAVE_FAILED_COPY)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest settlement wording — the old pair
    // (service "Error saving settlement:" + component "Failed to save
    // settlement:") collapses to the service site.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving settlement:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to save settlement:/);
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, draft preserved, Save re-armed.
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();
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
    await renderSettlements();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button.
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.settlements-form-error')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'Concurrent-edit conflict saving settlement:',
      CONFLICT_MESSAGE
    );
  });
});

// The DELETE leg's census (planner delete-lane console-convergence family,
// fixpass#75 follow-on, converged 2026-12-14): the component's former
// "Failed to delete settlement:" console.error duplicated the service's
// "Error deleting settlement:", and the LIVE useEntityManagement funnel added
// a third "Failed to delete settlements:" line — one failed delete emitted
// THREE red lines. Post-fix the funnel is silenced via logError:false and the
// service owns the ONE line; this end-to-end rig is the tripwire — it FAILS
// if the component or funnel line is ever re-added. FLIPPED 2026-12-14
// (owner ruling — silent-delete-banner family): the delete catch now raises
// the panel's banner (it used to be console-only). The panel's banner surface
// is EDITOR-SCOPED (.settlements-form-error renders inside SettlementModal
// only), so the console census keeps riding the row-chip arm (chip mechanics
// owned by Settlements.row-delete.test.jsx) and the EXACT banner copy is
// pinned on the editor-footer leg — both arms fire the same
// requestSettlementDelete chain.
describe('Settlements delete-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
    stubFetch(
      () => Promise.reject(new Error('PUT must not fire on the delete leg')),
      () => Promise.reject(new TypeError('Failed to fetch'))
    );
    await renderSettlements();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Delete "Ironhaven"' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Settlement' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the confirm dialog closes, the editor never opened,
    // and the row survives for a retry. The delete catch raises the failure at
    // the click site (adjudication 2026-12-27 item-5 sibling — delete leg):
    // the panel's banner surface is EDITOR-SCOPED, so the row-chip arm (editor
    // closed, confirm tier closed on confirm) renders the copy as a row-level
    // alert on the row it belongs to; the editor-scoped banner copy is pinned
    // on the footer leg below (surface law pinned here).
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Edit Settlement' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete "Ironhaven"' })).toBeInTheDocument();
    const rowAlert = screen.getByText(DELETE_FAILED_COPY);
    expect(rowAlert.closest('.settlements-row-error')).not.toBeNull();
    expect(rowAlert).toHaveAttribute('role', 'alert');
    // The plain-English swap law holds on this leg too: the raw transport
    // string never surfaces (the funnel's plainDeleteError swap rides outside
    // the logError gate, so the component only ever sees the family copy).
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest settlement wording — the service site
    // ('Error deleting settlement:') is the canon survivor (save lane, improve
    // 2026-12-05 run AV); the funnel ("Failed to delete settlements:") and the
    // component's former "Failed to delete settlement:" duplicate stay silent.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting settlement:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to delete settlement:/);
    expect(allRed).not.toMatch(/Failed to delete settlements:/);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('the editor-footer arm renders the EXACT banner copy — plain-English transport swap, same one-line census', async () => {
    stubFetch(
      () => Promise.reject(new Error('PUT must not fire on the delete leg')),
      () => Promise.reject(new TypeError('Failed to fetch'))
    );
    await renderSettlements();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Edit settlement: Ironhaven' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Settlement' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // The delete-failure banner owns user feedback (owner ruling 2026-12-14):
    // the funnel's plainDeleteError swap rides OUTSIDE the logError gate, so
    // the transport rejection renders the family's canonical plain-English
    // copy and the raw transport string never surfaces.
    const banner = await screen.findByText(DELETE_FAILED_COPY);
    expect(banner.closest('.settlements-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Honest failure face: the confirm dialog closes, the editor stays open
    // with its draft, the row survives behind it, and Delete is re-armed.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete "Ironhaven"' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();

    // The console census is NOT re-asserted here: both arms fire the same
    // requestSettlementDelete chain, and the one-line census (service copy,
    // zero funnel/component duplicates) is pinned once on the row-chip arm
    // above — the census's designated home per the surface law in the header.
  });
});
