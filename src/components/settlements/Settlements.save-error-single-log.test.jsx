// @maintained-by-ai 2026-12-05
// Single console line per failed SETTLEMENT SAVE (improve 2026-12-05 run AV,
// mirrors the notes/quests lanes 7e7e872ac/e27e96aaa): the whole chain —
// Settlements.jsx catch → settlementsService — logs EXACTLY ONE console line
// per genuine save failure, at the service, with lane-honest "settlement"
// copy, and exactly one console.warn with ZERO console.error lines for a
// handled 409 concurrent-edit conflict. This rig wires the REAL hook + the
// REAL settlementsService over a stubbed fetch (unlike the service-mocked
// sibling rigs, which only pin their own layer's silence) — the end-to-end
// console census lives here. The per-row PUT lane calls the service
// directly, bypassing the saveItems funnel, so the funnel adds no line.
import { render, screen, fireEvent } from '@testing-library/react';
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

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /settlements answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'settlements'.
const listGet = () => okJson({ settlements: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GETs serve the list, PUTs (the per-row save
// lane) are per-test. Mount + refresh legs ride the GET leg.
function stubFetch(putLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) =>
    init?.method === 'PUT' ? putLeg() : Promise.resolve(listGet())
  );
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
