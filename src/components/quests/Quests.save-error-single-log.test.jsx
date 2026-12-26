// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// End-to-end console census for the QUESTS save and delete failure lanes, over
// the REAL hook + REAL questsService on a stubbed fetch: EXACTLY ONE console
// line per genuine failure, at the SERVICE site, with lane-honest "quests"
// copy (never the funnel's generic "items"), and exactly one console.warn with
// ZERO console.error for a handled 409 concurrent-edit conflict. The sibling
// rigs (Quests.test.jsx, Quests.conflict-reload.test.jsx) factory-mock the
// service, so they only pin their own layer's silence — this file owns the
// whole-chain census for both lanes. The 409 banner + "Reload list" recovery
// BEHAVIOR is owned by Quests.conflict-reload.test.jsx; the 409 test below
// pins only banner presence and the real chain's warn/error tally. The delete
// confirm-modal tier is owned by Quests.delete-close.test.jsx.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

// Delete-lane plain copy is module-private in useEntityManagement.js on
// purpose (planner rigs factory-mock that hook, so its export surface must not
// grow) — the literal is pinned here as the observable banner contract.
const DELETE_FAILED_COPY = 'Delete failed — nothing was deleted. Try again.';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`quest-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../common/MarkdownPreview.jsx', () => ({
  default: ({ text }) => <span>{text}</span>,
}));

const CONFLICT_MESSAGE =
  'Quest "The Lost Artifact" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const fixture = () => [
  { id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old', rewards: '', notes: '' },
];

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

const listGet = () => okJson({ quests: fixture() });

let errorSpy;
let warnSpy;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// Fetch rig keyed on method: GET /quests serves the list, POST /quests and
// DELETE /quests/:id are per-test legs. Mount + modal-open list refreshes
// ride the GET leg.
function stubFetch(postLeg, deleteLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    if (init?.method === 'POST') return postLeg();
    if (init?.method === 'DELETE') return deleteLeg();
    return Promise.resolve(listGet());
  });
}

const renderQuests = async () => {
  render(<Quests campaignName="test-campaign" isLocalhost />);
  await screen.findByText('The Lost Artifact');
};

const openEditorAndSave = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Quests save-failure console census (one line per failure, lane-honest)', () => {
  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no funnel/component duplicates', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await renderQuests();
    // Mount-load legs are out of scope; judge the SAVE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Plain-English strip renders; the raw transport string never surfaces.
    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner.closest('.quests-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');

    // The census: exactly ONE red line, and its args are exactly the service
    // site's ('Error saving quests:'). One call with exactly these args
    // mathematically excludes the funnel's "Failed to save items:" and the
    // component's former "Failed to save quest:" duplicates.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving quests:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, Save re-armed for a retry.
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();
  });

  it('a 409 conflict logs EXACTLY ONE console.warn and ZERO console.error', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: () => Promise.resolve({ error: CONFLICT_MESSAGE, conflict: true }),
      })
    );
    await renderQuests();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // Banner presence on the REAL chain (banner copy + the one-click "Reload
    // list" recovery behavior are owned by Quests.conflict-reload.test.jsx).
    await screen.findByText(/was modified in another tab or session/);

    // The handled-conflict classification: benign warn, never the red channel.
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('Concurrent-edit conflict saving quests:', CONFLICT_MESSAGE);
  });
});

describe('Quests delete-failure console census (one line per failure, lane-honest)', () => {
  it('a genuine transport failure logs EXACTLY ONE console.error — plain-English banner, row survives', async () => {
    stubFetch(
      () => Promise.reject(new Error('POST must not fire on the delete leg')),
      () => Promise.reject(new TypeError('Failed to fetch'))
    );
    await renderQuests();
    // Mount-load legs are out of scope; judge the DELETE failure only.
    errorSpy.mockClear();
    warnSpy.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Quest' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete Permanently' }));

    // Honest failure face: the plain-English banner owns user feedback (the
    // raw transport string never surfaces), the editor stays open with its
    // draft, the row survives, and Delete is re-armed.
    const banner = await screen.findByText(DELETE_FAILED_COPY);
    expect(banner.closest('.quests-form-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Failed to fetch');
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' })).toBeInTheDocument();

    // The census: exactly ONE red line, and its args are exactly the service
    // site's ('Error deleting quest:') — the funnel's "Failed to delete
    // items:" and the component's former "Failed to delete quest:"
    // duplicates are mathematically excluded by the two assertions below.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error deleting quest:', expect.any(TypeError));
    expect(warnSpy).not.toHaveBeenCalled();
  });
});