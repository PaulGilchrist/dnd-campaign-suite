// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Single console line per failed NPC SAVE or DELETE (improve 2026-12-05 run
// AV, mirrors the notes/quests lanes 7e7e872ac/e27e96aaa; the delete leg
// converged 2026-12-14, planner delete-lane console-convergence family): the
// whole chain — NPCs.jsx catch → useEntityManagement funnel → npcsService —
// logs EXACTLY ONE console line per genuine failure, at the service, with
// lane-honest "NPC" copy, and exactly one console.warn with ZERO console.error
// lines for a handled 409 concurrent-edit conflict. This rig wires the REAL
// hook + the REAL npcsService over a stubbed fetch (unlike the service-mocked
// sibling rigs, which only pin their own layer's silence) — the end-to-end
// console census for BOTH lanes lives here. The per-row PUT lane calls the
// service directly, bypassing the saveItems funnel; the DELETE leg rides the
// funnel, silenced via logError:false. Row/modal mocks mirror
// NPCs.stale-list-recovery.test.jsx. Failure-face overlaps (modal stays open)
// live in NPCs.test.jsx; the 409 banner/Reload-list ladder lives in
// NPCs.reload-discard-confirm.test.jsx — this rig pins the CONSOLE channels
// and the plain-English copy swap end-to-end, nothing else.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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
// error banner + Reload list contract, Save wired to the real handler, and
// the footer Delete button (the real modal's deleting-aware label + onDelete
// leg — the delete census below drives it).
vi.mock('./NPCFormModal.jsx', () => ({
  default: ({ formData, setFormData, error, errorConflict, onReloadList, onClose, onSave, onDelete, deleting }) => (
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
      <button onClick={onDelete}>{deleting ? 'Deleting…' : 'Delete'}</button>
      <button onClick={onClose}>Cancel</button>
    </div>
  ),
}));

const CONFLICT_MESSAGE =
  'NPC "Marta Copperkettle" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [
  { name: 'Marta Copperkettle', notes: 'old notes', updatedAt: 1 },
];

// The funnel's canonical delete-failure copy — useEntityManagement.js keeps
// DELETE_FAILED_COPY module-private on purpose (the planner rigs' factory
// mocks provide `useEntityManagement` only), so it is pinned as a LITERAL
// here exactly like the hook's own rig does.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

// GET /npcs answers the WRAPPED envelope — the funnel unwraps via
// responseKey: 'npcs'.
const listGet = () => okJson({ npcs: fixture() });

let errorSpy;
let warnSpy;

// Fetch rig keyed on method: GETs serve the list (and the inert bestiary
// name-set leg), PUTs (the per-row save lane) and DELETEs (the delete leg)
// are per-test.
function stubFetch(putLeg, deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'PUT') return putLeg();
    if (init?.method === 'DELETE') return deleteLeg();
    return Promise.resolve(listGet());
  });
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
    // collapses to the service site. The exact-count + exact-copy pair
    // leaves no room for any second line (component duplicate included).
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving NPC:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, draft preserved, Save re-armed.
    expect(screen.getByTestId('npc-form-modal')).toBeInTheDocument();
    expect(screen.getByTestId('npc-notes-input')).toHaveValue('old notes');
    expect(screen.getByText('Save')).toBeEnabled();
  });

  it('a 409 conflict logs EXACTLY ONE console.warn and ZERO console.error — conflict banner copy passes through the swap untouched', async () => {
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

    // The conflict message renders VERBATIM — end-to-end proof that
    // plainSaveError passes a flagged conflict through untouched instead of
    // swapping in the plain-English save copy. (The banner's Reload-list
    // ladder is pinned in NPCs.reload-discard-confirm.test.jsx.)
    await screen.findByText(CONFLICT_MESSAGE);

    // Handled 409 = warn channel only; the red ERROR channel stays silent.
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'Concurrent-edit conflict saving NPC:',
      CONFLICT_MESSAGE
    );
  });
});

// The DELETE leg's census (planner delete-lane console-convergence family,
// fixpass#75 follow-on, converged 2026-12-14): the component's former
// "Failed to delete NPC:" console.error duplicated the service's "Error
// deleting NPC:", and the LIVE useEntityManagement funnel added a third
// "Failed to delete npcs:" line — one failed delete emitted THREE red lines.
// Post-fix the funnel is silenced via logError:false and the service owns the
// ONE line; this end-to-end rig is the tripwire — it FAILS if the component
// or funnel line is ever re-added. FLIPPED 2026-12-14 (owner ruling —
// silent-delete-banner family): the delete catch now raises the panel's
// banner (it used to be console-only), so this census additionally pins the
// EXACT banner copy the transport leg renders.
describe('NPCs delete-failure console census (one line per failure, lane-honest)', () => {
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
    await renderNPCs();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete NPC' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the confirm dialog closes, the editor stays open
    // with its draft, the row survives, and Delete is re-armed.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('npc-form-modal')).toBeInTheDocument();
    expect(screen.getByTestId('npc-notes-input')).toHaveValue('old notes');
    expect(screen.getByText(/old notes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();

    // The delete-failure banner owns user feedback (owner ruling 2026-12-14
    // — silent-delete-banner family): the funnel's plainDeleteError swap
    // rides OUTSIDE the logError gate, so the transport rejection renders
    // the family's canonical plain-English copy and the raw transport
    // string never surfaces.
    const banner = await screen.findByText(DELETE_FAILED_COPY);
    expect(banner.closest('.npcs-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // Exactly ONE red line, lane-honest NPC wording — the service site
    // ('Error deleting NPC:') is the canon survivor (save lane, improve
    // 2026-12-05 run AV). The exact-count + exact-copy pair is the
    // tripwire: a re-added funnel ("Failed to delete npcs:") or component
    // ("Failed to delete NPC:") line would make the count 2 and fail here.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting NPC:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
