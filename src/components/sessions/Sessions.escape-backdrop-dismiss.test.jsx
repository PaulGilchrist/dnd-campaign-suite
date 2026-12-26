// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Regression lock for the 2026-12-05 planner-dismiss backlog: the Sessions
// planner .ct-modal editor answers Escape AND a pure backdrop click as PURE
// ALIASES of the × lane via the shared useModalDismiss three-listener lane —
// clean draft closes silently (no toll, zero writes), inner clicks and
// panel-started drags never close, dirty drafts arm the SAME named discard
// toll ×/Cancel arm (Yes discards, Cancel keeps banner + editor + draft).
// Unlike the Sessions.reload-discard-confirm rig this file renders the REAL
// SessionPlannerModal — the dismiss listeners live on its overlay markup.
// Service mocks mirror Sessions.conflict-reload.test.jsx; the aiClient/
// clipboard mocks mirror SessionPlannerModal.test.jsx (the footer recap probe
// must never hit the network here).
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sessions from './Sessions';

let loadCallCount = 0;
let saveCallCount = 0;
let sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];

vi.mock('../../services/campaign/sessionsService.js', () => ({
  loadSessions: vi.fn(async () => {
    loadCallCount += 1;
    return { sessions: sessionsFixture };
  }),
  saveSession: vi.fn(async () => {
    saveCallCount += 1;
    return { success: true };
  }),
  saveSessions: vi.fn(async () => ({ success: true })),
  deleteSession: vi.fn(async () => ({ success: true })),
}));

// Picker loaders — inert empty pickers for these tests.
vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(async () => ({ maps: [] })),
  activateMap: vi.fn(async () => ({ success: true })),
}));
vi.mock('../../services/encounters/encountersService.js', () => ({
  loadEncounters: vi.fn(async () => ({ encounters: [] })),
}));
vi.mock('../../services/npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(async () => ({ npcs: [] })),
}));
vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuests: vi.fn(async () => ({ quests: [] })),
}));
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => ({ settlements: [] })),
}));
vi.mock('../../services/campaign/notesService.js', () => ({
  loadNotes: vi.fn(async () => ({ notes: [] })),
}));
vi.mock('../../services/npcs/npcCombatService.js', () => ({
  addNPCToInitiative: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

// The footer recap probe + refine transport — never live in unit tests.
vi.mock('../../services/ai/aiClient.js', () => ({
  getAiStatus: vi.fn(async () => ({ configured: true })),
  refineEntity: vi.fn(),
}));

// Row mock keeps the harness light (the row face has its own files).
vi.mock('./SessionListItem.jsx', () => ({
  default: ({ session, onEdit }) => (
    <li aria-label={`Edit session: ${session.name}`}>
      <span>{session.name} {session.date}</span>
      <button onClick={() => onEdit(session)}>Edit</button>
    </li>
  ),
}));

const DISCARD_NAMED = 'Discard changes to "Session 7"?';

const renderSessions = () =>
  render(
    <Sessions
      campaignName="test-campaign"
      characters={[]}
      isLocalhost={true}
      onViewInitiative={vi.fn()}
    />
  );

const overlay = () => document.querySelector('.ct-modal-overlay');
const nameInput = () => document.getElementById('session-name');
const summaryField = () => document.getElementById('session-summary');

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
  fireEvent.click(screen.getByRole('button', { name: /new session/i }));
};

const openEdit = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  await screen.findByRole('heading', { name: 'Plan Session — Session 7' });
};

const dirtyDraft = () => fireEvent.change(summaryField(), { target: { value: 'my unsaved outline' } });

const editorGone = async () => {
  await waitFor(() => expect(overlay()).toBeNull());
};

describe('Sessions planner Escape + backdrop dismiss (pure aliases of the × lane)', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    sessionsFixture = [{ name: 'Session 7', date: '2026-10-27', summary: '', links: {}, updatedAt: 1 }];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => {}) },
    });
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
    renderSessions();
    await openEdit();

    pressEscapeInEditor();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
    // No missed broadcast on the clean path: close never refetches the list.
    expect(loadCallCount).toBe(1);
  });

  it('clean draft: body-targeted Escape (stranded focus) closes silently too', async () => {
    renderSessions();
    await openNew();
    expect(screen.getByRole('heading', { name: 'New Session' })).toBeInTheDocument();

    pressEscapeOnBody();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('clean draft: a pure backdrop mousedown+click closes silently — no toll, zero writes', async () => {
    renderSessions();
    await openEdit();

    backdropClick();

    await editorGone();
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    expect(saveCallCount).toBe(0);
  });

  it('clicks inside the panel never close it', async () => {
    renderSessions();
    await openEdit();

    fireEvent.mouseDown(document.querySelector('.sessions-modal'));
    fireEvent.click(document.querySelector('.sessions-modal'));
    fireEvent.click(screen.getByRole('heading', { name: 'Plan Session — Session 7' }));

    expect(overlay()).toBeInTheDocument();
    expect(saveCallCount).toBe(0);
  });

  it('a drag that starts inside the panel and releases on the backdrop does NOT close (drag guard)', async () => {
    renderSessions();
    await openEdit();
    fireEvent.change(nameInput(), { target: { value: 'Renamed draft' } });

    dragFromPanelToBackdrop();

    expect(overlay()).toBeInTheDocument();
    expect(nameInput()).toHaveValue('Renamed draft');
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
  });

  it('dirty draft: Escape arms the named toll; Yes, Discard closes with zero writes', async () => {
    renderSessions();
    await openEdit();
    dirtyDraft();

    pressEscapeInEditor();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

    await editorGone();
    expect(saveCallCount).toBe(0);
  });

  it('dirty draft: a backdrop click arms the SAME toll; Cancel keeps the draft', async () => {
    renderSessions();
    await openEdit();
    dirtyDraft();

    backdropClick();

    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(within(toll).getByText(DISCARD_NAMED)).toBeInTheDocument();
    fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));

    expect(overlay()).toBeInTheDocument();
    expect(summaryField()).toHaveValue('my unsaved outline');
    expect(saveCallCount).toBe(0);
  });
});
