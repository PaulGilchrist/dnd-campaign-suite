// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for improve 2026-10-28-T: the Quests lane shares the NPC
// reload-discard guard (ba51c25ee → shared useReloadGuard) — with the editor
// open and DIRTY under a 409 banner, "Reload list" NAMES the discard: Keep is
// fully inert (banner, editor, draft survive — zero network), the toll
// RE-ARMS for the next ask, and Discard completes the existing one-GET
// recovery ladder (close → refetch → reopen seeds fresh → re-apply saves
// clean). A clean draft — untouched or reverted to the seed — keeps the
// silent one-click behavior: no toll dialog ever mounts. NOT re-pinned here:
// the toll mechanics and the deep-equal verdict (useReloadGuard.test.jsx),
// the conflict banner's recovery contract (Quests.conflict-reload.test.jsx),
// the console-line census (Quests.save-error-single-log.test.jsx), the
// dup-name guard interaction (Quests.duplicate-name.test.jsx). Harness mocks
// the quests service so loadCallCount tracks refetches; legs mirror
// NPCs.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveCallCount = 0;
let saveError = null;
let questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];

vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => {
    loadCallCount += 1;
    // Mirrors questsService.loadQuests: unwraps to a plain array.
    return questsFixture;
  }),
  saveQuests: vi.fn(async () => {
    saveCallCount += 1;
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
const DISCARD_CONFIRM = 'Reload the quest list and discard your unsaved edits?';

const conflictError = () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });

const renderQuests = () =>
  render(<Quests campaignName="test-campaign" isLocalhost />);

const editor = () => screen.queryByTestId('quest-field-quest-description');

// Open the editor, dirty the description draft, attempt a save → banner up.
const openConflictWithDraft = async (draftDescription) => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
  fireEvent.change(editor(), { target: { value: draftDescription } });
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  await screen.findByText(/NOT saved/);
};

// The shared in-app keep/discard toll, asserted to name the loss.
const openToll = async () => {
  const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
  expect(toll).toHaveTextContent(DISCARD_CONFIRM);
  return toll;
};
const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

describe('Quests 409 recovery: Reload list names the discard', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveError = conflictError();
    questsFixture = [{ id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'old' }];
    // A native confirm that FIRES on this path is a regression — make it loud.
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the reload-discard path');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dirty editor: the toll names the discard — Keep is fully inert, Discard completes the recovery ladder', async () => {
    renderQuests();
    await screen.findByText('The Lost Artifact');
    expect(loadCallCount).toBe(1);

    await openConflictWithDraft('my unsaved draft');

    // Phase 1 — Keep: the ask is NAMED, and Cancel leaves EVERYTHING inert:
    // banner verbatim, editor open, draft intact, zero network.
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    const toll = await openToll();
    expect(confirmSpy).not.toHaveBeenCalled();
    keepToll(toll);
    expect(screen.getByText(/NOT saved/)).toHaveTextContent(CONFLICT_MESSAGE);
    expect(editor()).toBeInTheDocument();
    expect(editor().value).toBe('my unsaved draft');
    expect(loadCallCount).toBe(1);

    // Phase 2 — Discard: what the other tab persisted surfaces on the refetch.
    questsFixture = [{ id: 'q1', name: 'The Sunken Shrine', status: 'active', description: 'other-tab text' }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    discardToll(await openToll());

    // The sanctioned stale close ran: editor closed AND the stale list
    // refresh consumed.
    await waitFor(() => expect(editor()).toBeNull());
    await screen.findByText('The Sunken Shrine');
    expect(loadCallCount).toBe(2);

    // Reopen re-seeds the fresh row/stamp and re-applying the edit saves
    // clean — no 409 loop.
    saveError = null;
    fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Sunken Shrine' }));
    expect(editor().value).toBe('other-tab text');
    expect(loadCallCount).toBe(2);
    fireEvent.change(editor(), { target: { value: 're-applied' } });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await waitFor(() => expect(editor()).toBeNull());
    expect(saveCallCount).toBe(2);
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
  });

  it.each([
    { label: 'untouched draft', edits: [] },
    { label: 'draft reverted to the seed', edits: ['wip', 'old'] },
  ])('clean editor ($label): Reload list stays one click — no toll, closes + refetches', async ({ edits }) => {
    renderQuests();
    await screen.findByText('The Lost Artifact');

    // Conflict with a draft that is deep-equal to the seed: either never
    // touched, or typed and undone before the save.
    fireEvent.click(screen.getByRole('button', { name: 'Edit quest: The Lost Artifact' }));
    for (const value of edits) {
      fireEvent.change(editor(), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
    await screen.findByText(/NOT saved/);

    questsFixture = [{ id: 'q1', name: 'The Sunken Shrine', status: 'active', description: 'new' }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));

    expect(confirmSpy).not.toHaveBeenCalled();
    // No toll dialog ever mounts for a seed-equal draft — the silent fast
    // path, not a resolved-then-mounted toll.
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    await waitFor(() => expect(editor()).toBeNull());
    await screen.findByText('The Sunken Shrine');
    expect(loadCallCount).toBe(2);
  });
});