// @maintained-by-ai 2026-12-05
// Single console line per failed NPC SAVE (improve 2026-12-05 run AV, mirrors
// the notes/quests lanes 7e7e872ac/e27e96aaa): the whole chain — NPCs.jsx
// catch → npcsService — logs EXACTLY ONE console line per genuine save
// failure, at the service, with lane-honest "NPC" copy, and exactly one
// console.warn with ZERO console.error lines for a handled 409 concurrent-edit
// conflict. This rig wires the REAL hook + the REAL npcsService over a stubbed
// fetch (unlike the service-mocked sibling rigs, which only pin their own
// layer's silence) — the end-to-end console census lives here. The per-row PUT
// lane calls the service directly, bypassing the saveItems funnel, so the
// funnel adds no line. Row/modal mocks mirror NPCs.stale-list-recovery.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import NPCs from './NPCs.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../../services/npcs/npcCombatService.js', () => ({
  addNPCToInitiative: vi.fn(),
}));

vi.mock('../../services/npcs/npcGenerator.js', () => ({
  generateNPC: vi.fn(async () => ({})),
}));

// Row mock renders the notes so the seeded draft is observable.
vi.mock('./NPCListItem.jsx', () => ({
  default: ({ npc, onEdit }) => (
    <li aria-label={`Edit NPC: ${npc.name}`}>
      <span>{npc.name} {npc.notes}</span>
      <button onClick={() => onEdit(npc)}>Edit</button>
    </li>
  ),
}));

// Modal mock mirrors the sibling rigs: exposes the seeded draft, the inline
// error banner + Reload list contract, and Save wired to the real handler.
vi.mock('./NPCFormModal.jsx', () => ({
  default: ({ formData, setFormData, error, errorConflict, onReloadList, onClose, onSave }) => (
    <div data-testid="npc-form-modal">
      {error ? (
        <div className="npcs-form-error">
          {error}
          {errorConflict && onReloadList ? (
            <button onClick={onReloadList}>Reload list</button>
          ) : null}
        </div>
      ) : null}
      <input
        data-testid="npc-notes-input"
        value={formData?.notes ?? ''}
        onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
      />
      <button onClick={onSave}>Save</button>
      <button onClick={onClose}>Cancel</button>
    </div>
  ),
}));

const CONFLICT_MESSAGE =
  'NPC "Marta Copperkettle" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [
  { name: 'Marta Copperkettle', notes: 'old notes', updatedAt: 1 },
];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /npcs answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'npcs'.
const listGet = () => okJson({ npcs: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GETs serve the list (and the inert bestiary
// name-set leg), PUTs (the per-row save lane) are per-test.
function stubFetch(putLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) =>
    init?.method === 'PUT' ? putLeg() : Promise.resolve(listGet())
  );
}

const renderNPCs = async () => {
  render(<NPCs campaignName="test-campaign" onViewInitiative={vi.fn()} />);
  await screen.findByText(/old notes/);
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByText('Edit'));
  fireEvent.click(screen.getByText('Save'));
};

describe('NPCs save-failure console census (one line per failure, lane-honest)', () => {
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no component duplicate', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderNPCs();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders; the raw transport string never surfaces.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner.closest('.npcs-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest NPC wording — the old pair
    // (service "Error saving NPC:" + component "Failed to save NPC:")
    // collapses to the service site.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving NPC:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/Failed to save NPC:/);
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, draft preserved, Save re-armed.
    expect(screen.getByTestId('npc-form-modal')).toBeInTheDocument();
    expect(screen.getByTestId('npc-notes-input')).toHaveValue('old notes');
    expect(screen.getByText('Save')).toBeEnabled();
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
    await renderNPCs();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button.
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.npcs-form-error')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'Concurrent-edit conflict saving NPC:',
      CONFLICT_MESSAGE
    );
  });
});
