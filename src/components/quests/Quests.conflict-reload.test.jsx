// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Conflict-banner contract for the Quests manager: when the server refuses a
// save with a 409 concurrent-edit conflict (body { conflict: true } — the
// service copies it onto the thrown error), the banner keeps its verbatim
// conflict copy and adds a one-click "Reload list" recovery: the editor
// closes and the list refetches through the sanctioned stale-close path
// (fix 9cee7bfa2). Non-conflict failures keep the old copy-only banner, and
// a live duplicate-name banner layered over a stale error suppresses the
// recovery action. Mirrors the mocked service/SSE rig of
// Quests.sse-sync.test.jsx. Ownership split: dirty-draft reload toll →
// Quests.reload-discard-confirm.test.jsx; end-to-end console census →
// Quests.save-error-single-log.test.jsx; the dup-name guard itself →
// Quests.duplicate-name.test.jsx (this file pins only its interaction with
// the conflict banner, plus this layer's console silence).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveError = null;
let questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];

vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => {
    loadCallCount += 1;
    // Mirrors questsService.loadQuests: unwraps to a plain array.
    return questsFixture;
  }),
  saveQuests: vi.fn(async () => {
    if (saveError) throw saveError;
    return { success: true };
  }),
  deleteQuest: vi.fn(async () => ({ success: true })),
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

const conflictError = () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });

const renderQuests = () =>
  render(<Quests campaignName="test-campaign" isLocalhost />);

const openEditorAndSave = async (findByText) => {
  await findByText('The Lost Artifact');
  fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
  expect(loadCallCount).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Quests 409 banner — Reload list recovery action', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveError = null;
    questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];
  });
  afterEach(() => {
    // Console warn/error spies are per-test: restore so flagged-409 (warn)
    // and non-conflict (error) lanes never bleed across boundaries.
    vi.restoreAllMocks();
  });

  it('a flagged 409 offers Reload list — one click closes the editor and refetches the fresh row', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveError = conflictError();
    const { findByText } = renderQuests();
    await openEditorAndSave(findByText);

    const banner = await screen.findByText(/NOT saved/);
    expect(banner).toHaveTextContent(CONFLICT_MESSAGE);
    const reloadButton = screen.getByRole('button', { name: 'Reload list' });
    // Nothing re-fetched while the refusal banner is still up.
    expect(loadCallCount).toBe(1);
    // improve 2026-10-27-J: rejected edit stays amber AND silent here — the
    // service layer owns the single "Concurrent-edit conflict saving …" warn
    // (asserted in QuestsService.test.js); hook/component layers no longer
    // duplicate it.
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();

    // What the other tab already persisted server-side.
    questsFixture = [{ id: 'q1', name: 'The Sunken Shrine', status: 'active', description: 'new' }];
    fireEvent.click(reloadButton);

    // ONE click = the full sanctioned recovery: editor closed AND the stale
    // list refresh consumed (handleCloseModal's 9cee7bfa2 path).
    await waitFor(() =>
      expect(screen.queryByTestId('quest-field-quest-description')).toBeNull()
    );
    await findByText('The Sunken Shrine');
    expect(loadCallCount).toBe(2);
  });

  it('non-conflict save failures keep the old copy-only banner (no Reload list)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Mirrors the real service's non-409 shape (new Error(body.error),
    // conflict: false) with a message DISTINCT from the component's
    // fallback ('Failed to save quests') — proving the service's err.message
    // reaches the banner verbatim instead of the fallback standing in.
    saveError = Object.assign(new Error('Server refused: storage quota exceeded'), { conflict: false });
    const { findByText } = renderQuests();
    await openEditorAndSave(findByText);

    await screen.findByText('Server refused: storage quota exceeded');
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    // improve 2026-12-05 run AS: the component and the (silenced,
    // logError:false) funnel add NO console lines — questsService owns the
    // single red "Error saving quests:" line (pinned in questsService.test.js;
    // the service is mocked here). Warn channel untouched.
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('the button vanishes once a live duplicate-name banner takes over the copy', async () => {
    // A rival row exists in the loaded list so the live dup guard can fire.
    questsFixture = [
      { id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' },
      { id: 'q2', name: 'The Sunken Shrine', status: 'active', description: 'other' },
    ];
    saveError = conflictError();
    const { findByText } = renderQuests();
    await openEditorAndSave(findByText);
    await screen.findByRole('button', { name: 'Reload list' });

    fireEvent.change(screen.getByPlaceholderText('Quest name'), {
      target: { value: 'The Sunken Shrine' },
    });

    // The dup copy WINS the banner: the stale conflict copy and its stale
    // recovery action are both gone.
    expect(await screen.findByText('A quest with that name already exists')).toBeInTheDocument();
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });
});
