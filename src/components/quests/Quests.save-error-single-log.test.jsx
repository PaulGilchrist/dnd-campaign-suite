// @maintained-by-ai 2026-12-05
// Single console line per failed QUEST SAVE (improve 2026-12-05 run AS):
// the whole chain — Quests.jsx catch → useEntityManagement funnel →
// questsService — logs EXACTLY ONE console line per genuine save failure,
// at the service, with lane-honest "quests" copy (never the funnel's
// generic "items"), and exactly one console.warn with ZERO console.error
// lines for a handled 409 concurrent-edit conflict. This rig wires the REAL
// hook + the REAL questsService over a stubbed fetch (unlike the
// service/hook-mocked sibling rigs Quests.test.jsx and
// Quests.conflict-reload.test.jsx, which only pin their own layer's
// silence) — the end-to-end console census lives here.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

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

// Fetch rig keyed on method: GET /quests serves the list, POST /quests is
// per-test. Mount + modal-open list refreshes ride the GET leg.
function stubFetch(postLeg) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) =>
    init?.method === 'POST' ? postLeg() : Promise.resolve(listGet())
  );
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
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a genuine transport failure logs EXACTLY ONE console.error — service copy, no items/funnel/component duplicates', async () => {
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

    // Exactly ONE red line, lane-honest quests wording — the old triple
    // (service "Error saving quests" + funnel "Failed to save items" +
    // component "Failed to save quest") collapses to the service site.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith('Error saving quests:', expect.any(TypeError));
    const allRed = errorSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
    expect(allRed).not.toMatch(/items/);
    expect(allRed).not.toMatch(/Failed to save quest:/);
    expect(allRed).not.toMatch(/Failed to save items:/);
    expect(warnSpy).not.toHaveBeenCalled();

    // Honest failure face: modal stays open, Save re-armed for a retry.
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
    await renderQuests();
    errorSpy.mockClear();
    warnSpy.mockClear();

    await openEditorAndSave();

    // In-modal conflict banner verbatim + one-click recovery button (9cee7bfa2).
    const banner = await screen.findByText(/was modified in another tab or session/);
    expect(banner.closest('.quests-form-error')).not.toBeNull();
    expect(document.querySelector('.quests-error-reload-btn')).not.toBeNull();

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith('Concurrent-edit conflict saving quests:', CONFLICT_MESSAGE);
  });
});
