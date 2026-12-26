// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Regression lock for the 2026-12-05 planner-dismiss backlog: the Factions
// .ct-modal editor (rendered INLINE in the persistent host) answers Escape
// AND a pure backdrop click as PURE ALIASES of the × lane via the shared
// useModalDismiss three-listener lane — with the persistent-host law that
// the window Escape rescue is gated `disabled` while the modal is closed.
// Faces pinned: clean Escape (panel + body rescue) / clean backdrop close
// silently, inner clicks and panel-started drags never close, dirty Escape /
// backdrop arm the SAME named discard toll (Yes discards, Cancel keeps).
// Harness mirrors Factions.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Factions from './Factions';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveCallCount = 0;
let factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3, description: 'old' }];

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => {
    loadCallCount += 1;
    return { factions: factionsFixture };
  }),
  saveFactions: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
  }),
  deleteFaction: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`faction-field-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const DISCARD_NAMED = 'Discard changes to "The Iron Consortium"?';

const renderFactions = () =>
  render(<Factions campaignName="test-campaign" />);

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => screen.getByRole('textbox', { name: /faction name/i });
const descField = () => screen.getByTestId('faction-field-faction-description');

const pressEscapeInEditor = () => fireEvent.keyDown(nameInput(), { key: 'Escape' });
const pressEscapeOnBody = () => fireEvent.keyDown(document.body, { key: 'Escape' });

const backdropClick = () => {
  fireEvent.mouseDown(overlay());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const dragFromPanelToBackdrop = () => {
  fireEvent.mouseDown(nameInput());
  fireEvent.mouseUp(overlay());
  fireEvent.click(overlay());
};

const openNew = () => {
  fireEvent.click(screen.getByRole('button', { name: /new faction/i }));
};

const openEdit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' }));
};

const dirtyDraft = () => fireEvent.change(descField(), { target: { value: 'my unsaved draft' } });

const editorGone = async () => {
  await waitFor(() =>
    expect(screen.queryByTestId('faction-field-faction-description')).toBeNull()
  );
};

describe('Factions Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3, description: 'old' }];
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the dismiss close path');
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clean draft: panel-targeted Escape closes silently — no toll, zero writes', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openNew();
    expect(screen.getByRole('heading', { name: 'New Faction' })).toBeInTheDocument();

    pressEscapeInEditor();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clean draft: body-targeted Escape (stranded focus) closes silently too', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openNew();

    pressEscapeOnBody();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('the modal-closed host is Escape-inert: a body-targeted Escape with no editor open never touches the list or a toll', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');

    pressEscapeOnBody();

    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(screen.queryByTestId('faction-field-faction-description')).toBeNull();
    expect(saveCallCount).toBe(0);
    expect(loadCallCount).toBe(1);
  });

  it('clean draft: a pure backdrop mousedown+click closes silently — no toll, zero writes', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openNew();

    backdropClick();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clicks inside the panel never close it', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openNew();

    fireEvent.mouseDown(document.querySelector('.factions-modal'));
    fireEvent.click(document.querySelector('.factions-modal'));
    fireEvent.click(screen.getByRole('heading', { name: 'New Faction' }));

    expect(overlay()).toBeInTheDocument();
    expect(saveCallCount).toBe(0);
  });

  it('a drag that starts inside the panel and releases on the backdrop does NOT close (drag guard)', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openNew();
    fireEvent.change(nameInput(), { target: { value: 'typed draft' } });

    dragFromPanelToBackdrop();

    expect(overlay()).toBeInTheDocument();
    expect(nameInput()).toHaveValue('typed draft');
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('dirty draft: Escape arms the named toll; Yes, Discard closes with zero writes', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openEdit();
    dirtyDraft();

    pressEscapeInEditor();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

    await editorGone();
    expect(saveCallCount).toBe(0);
  });

  it('dirty draft: a backdrop click arms the SAME toll; Cancel keeps the draft', async () => {
    renderFactions();
    await screen.findByText('The Iron Consortium');
    openEdit();
    dirtyDraft();

    backdropClick();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(overlay()).toBeInTheDocument();
    expect(descField()).toHaveValue('my unsaved draft');
    expect(saveCallCount).toBe(0);
  });
});
