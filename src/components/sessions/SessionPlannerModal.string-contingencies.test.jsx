// Regression lock for bug-session-planner-key-warning-on-string-contingencies,
// rewritten to the OWNER-RULING contract (2026-12-02): designer STRING_LIST
// contingencies (plain strings) share the planner's ContingencySection with
// the structured {id,ifText,thenText,branch} rows the planner authors, and
// the planner must EDIT and DELETE both. Strings carry no `.id`, so they are
// addressed by INDEX (`onStringContingencyChange(i, value)` /
// `onStringContingencyRemove(i)` in Sessions.jsx) — the id-keyed handlers
// matching `c.id === undefined` were the original cross-row rewrite +
// mass-remove misroute. Strings persist as PLAIN STRINGS end to end (never
// converted to structured rows on save). Supersedes the interim read-only
// face shipped in cf373572e (no-legacy policy: one canonical behavior).
// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SessionPlannerModal from './SessionPlannerModal.jsx';

// Same transport stub as SessionPlannerModal.test.jsx — the footer's
// RecapButton probes GET /ai/status on mount; never hit the network here.
vi.mock('../../services/ai/aiClient.js', () => ({
  getAiStatus: vi.fn(async () => ({ configured: true })),
  refineEntity: vi.fn(),
}));

// ── Parent-level mount (Sessions.jsx handler chain) boilerplate, mirroring
// Sessions.test.jsx: the misroute fix lives in Sessions.jsx's index-addressed
// handlers, so cross-row independence is proven at the real wiring, not a
// re-implementation here. ──
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

const sessionMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => sessionMockStore,
}));

vi.mock('../../services/campaign/sessionsService.js', () => ({
  loadSessions: vi.fn(async () => ({ sessions: [] })),
  saveSession: vi.fn(async () => ({ success: true })),
  saveSessions: vi.fn(async () => ({ success: true })),
  deleteSession: vi.fn(async () => ({ success: true })),
}));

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
  addNPCToInitiative: vi.fn(async () => {}),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => ({})),
}));

import { saveSession } from '../../services/campaign/sessionsService.js';
import Sessions from './Sessions.jsx';
import { emptyLinks } from '../../services/campaign/sessionPlannerUtils.js';

const structured = { id: 'c1', ifText: 'Players parley', thenText: 'Grixxa offers a deal', branch: 'negotiate' };

function renderWith(contingencies, overrides = {}) {
  const props = {
    formData: {
      name: 'Session 7',
      date: '',
      status: 'planned',
      summary: '',
      links: { maps: [], encounters: [], npcs: [], quests: [], settlements: [], notes: [] },
      contingencies,
      checklist: [],
    },
    editingSession: { name: 'Session 7', status: 'planned' },
    otherSessions: [],
    resourceOptions: { maps: [], encounters: [], npcs: [], quests: [], settlements: [], notes: [] },
    characters: [],
    campaignName: 'test-campaign',
    saving: false,
    deleting: false,
    banner: null,
    onClose: vi.fn(),
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onFormChange: vi.fn(),
    onAddLink: vi.fn(),
    onRemoveLink: vi.fn(),
    onMoveLink: vi.fn(),
    onQuickAction: vi.fn(),
    onAddContingency: vi.fn(),
    onContingencyChange: vi.fn(),
    onRemoveContingency: vi.fn(),
    onStringContingencyChange: vi.fn(),
    onStringContingencyRemove: vi.fn(),
    onToggleChecklist: vi.fn(),
    onAddChecklistItem: vi.fn(),
    onRemoveChecklistItem: vi.fn(),
    onMarkPlayed: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<SessionPlannerModal {...props} />) };
}

let consoleError;
beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => {}) },
  });
  vi.clearAllMocks();
  sessionMockStore.items = [];
  sessionMockStore.loading = false;
});
afterEach(() => {
  consoleError.mockRestore();
});

const warned = (pattern) =>
  consoleError.mock.calls.filter(args => String(args[0]).includes(pattern));

describe('SessionPlannerModal designer-string contingencies (editable, index-addressed)', () => {
  it('renders mixed structured+string rows with zero React key warnings — even duplicated strings', () => {
    // 'clean' twice: the index-only key stays unique across duplicates and is
    // STABLE while typing (a key carrying the live value would remount the
    // input every keystroke and steal focus); undefined keys would collide
    // for every string row.
    const { container } = renderWith([structured, 'clean', 'tidy', 'clean']);
    expect(container.querySelectorAll('.sessions-contingency-row')).toHaveLength(4);
    expect(warned('unique "key" prop')).toHaveLength(0);
    expect(warned('uncontrolled input')).toHaveLength(0);
  });

  it('string rows are EDITABLE inputs bound to the string itself, never read-only', () => {
    renderWith([structured, 'clean', 'tidy']);
    const second = screen.getByLabelText('Contingency 2 text');
    const third = screen.getByLabelText('Contingency 3 text');
    expect(second).toHaveValue('clean');
    expect(third).toHaveValue('tidy');
    expect(second).not.toHaveAttribute('readonly');
    expect(third).not.toHaveAttribute('readonly');
    // the structured row keeps its editable If/Then pair untouched
    expect(screen.getByLabelText('Contingency 1 trigger')).toHaveValue('Players parley');
    expect(screen.getByLabelText('Contingency 1 outcome')).toHaveValue('Grixxa offers a deal');
  });

  it('typing a keystroke into a string row reaches the INDEX handler only — never the id-keyed change handler with undefined', () => {
    // Playbook §2 first-keystroke law: the pre-fix rows only warned on the
    // FIRST input event (value undefined → defined), never on open.
    const { props } = renderWith([structured, 'clean', 'tidy']);
    fireEvent.change(screen.getByLabelText('Contingency 2 text'), { target: { value: 'cleanX' } });
    expect(warned('uncontrolled input')).toHaveLength(0);
    expect(warned('unique "key" prop')).toHaveLength(0);
    expect(props.onStringContingencyChange).toHaveBeenCalledWith(1, 'cleanX');
    expect(props.onContingencyChange).not.toHaveBeenCalled();
    // a structured row's keystroke keeps riding the id-keyed handler unchanged
    fireEvent.change(screen.getByLabelText('Contingency 1 trigger'), { target: { value: 'Players charge' } });
    expect(props.onContingencyChange).toHaveBeenCalledWith('c1', 'ifText', 'Players charge');
    expect(props.onStringContingencyChange).toHaveBeenCalledTimes(1);
  });

  it('remove buttons exist on BOTH shapes: string removes by index, structured by id', () => {
    const { props, container } = renderWith([structured, 'clean', 'tidy']);
    // Pre-fix, a string row had NO remove affordance at all (and a naive one
    // keyed on c.id would call onRemove(undefined), dropping EVERY string row).
    const rows = [...container.querySelectorAll('.sessions-contingency-row')];
    expect(rows.map(row => row.querySelectorAll('button[title="Remove contingency"]').length))
      .toEqual([1, 1, 1]);
    fireEvent.click(rows[1].querySelector('button[title="Remove contingency"]'));
    expect(props.onStringContingencyRemove).toHaveBeenCalledWith(1);
    expect(props.onRemoveContingency).not.toHaveBeenCalled();
    fireEvent.click(rows[0].querySelector('button[title="Remove contingency"]'));
    expect(props.onRemoveContingency).toHaveBeenCalledWith('c1');
    expect(props.onStringContingencyRemove).toHaveBeenCalledTimes(1);
  });
});

// ── Parent chain (Sessions.jsx real wiring) ───────────────────────────────

const makeSession = (name, overrides = {}) => ({
  name,
  date: '',
  status: 'planned',
  summary: '',
  links: emptyLinks(),
  contingencies: [],
  checklist: [],
  ...overrides,
});

function renderSessions() {
  return render(
    <Sessions
      campaignName="test-campaign"
      characters={[]}
      isLocalhost={true}
      onViewInitiative={vi.fn()}
    />
  );
}

function openEditor(name) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`edit session: ${name}`, 'i') }));
}

describe('Sessions.jsx string contingencies — index-addressed edit/remove', () => {
  it('editing string row 2 rewrites ONLY that index — sibling strings and the structured row untouched', () => {
    sessionMockStore.items = [makeSession('Mixed Row', {
      contingencies: [structured, 'alpha', 'beta'],
    })];
    renderSessions();
    openEditor('Mixed Row');
    fireEvent.change(screen.getByLabelText('Contingency 2 text'), { target: { value: 'ALPHA edited' } });
    expect(screen.getByLabelText('Contingency 2 text')).toHaveValue('ALPHA edited');
    // the exact old misroute: `c.id === undefined` matched EVERY string row
    expect(screen.getByLabelText('Contingency 3 text')).toHaveValue('beta');
    expect(screen.getByLabelText('Contingency 1 trigger')).toHaveValue('Players parley');
    expect(screen.getByLabelText('Contingency 1 outcome')).toHaveValue('Grixxa offers a deal');
  });

  it('removing a string row splices out ONLY that row; a structured add still appends', () => {
    sessionMockStore.items = [makeSession('Mixed Row', {
      contingencies: [structured, 'alpha', 'beta'],
    })];
    renderSessions();
    openEditor('Mixed Row');
    const rowsBefore = [...document.querySelectorAll('.sessions-contingency-row')];
    fireEvent.click(rowsBefore[1].querySelector('button[title="Remove contingency"]'));
    const rowsAfter = [...document.querySelectorAll('.sessions-contingency-row')];
    expect(rowsAfter).toHaveLength(2);
    expect(screen.getByLabelText('Contingency 1 trigger')).toHaveValue('Players parley');
    expect(screen.getByLabelText('Contingency 2 text')).toHaveValue('beta');
    fireEvent.click(screen.getByRole('button', { name: /add contingency/i }));
    expect(document.querySelectorAll('.sessions-contingency-row')).toHaveLength(3);
    // the added row is the structured If/Then affordance, not a string
    expect(screen.getByLabelText('Contingency 3 trigger')).toHaveValue('');
  });

  it('a string row edited down to blank is KEPT as an empty string (blank pass-through, never silently dropped)', () => {
    sessionMockStore.items = [makeSession('Mixed Row', {
      contingencies: ['alpha', structured],
    })];
    renderSessions();
    openEditor('Mixed Row');
    fireEvent.change(screen.getByLabelText('Contingency 1 text'), { target: { value: '' } });
    expect(screen.getByLabelText('Contingency 1 text')).toHaveValue('');
    expect(document.querySelectorAll('.sessions-contingency-row')).toHaveLength(2);
  });

  it('Save persists surviving strings as PLAIN STRINGS with the structured row intact', async () => {
    sessionMockStore.items = [makeSession('Mixed Row', {
      contingencies: [structured, 'alpha', 'beta'],
    })];
    renderSessions();
    openEditor('Mixed Row');
    fireEvent.change(screen.getByLabelText('Contingency 2 text'), { target: { value: 'ALPHA edited' } });
    const rowsBefore = [...document.querySelectorAll('.sessions-contingency-row')];
    fireEvent.click(rowsBefore[2].querySelector('button[title="Remove contingency"]'));
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(saveSession).toHaveBeenCalledTimes(1));
    const [campaign, cleaned] = saveSession.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    // 'beta' removed, 'ALPHA edited' stays a STRING (never a structured object)
    expect(cleaned.contingencies).toHaveLength(2);
    expect(cleaned.contingencies[0]).toEqual(structured);
    expect(cleaned.contingencies[1]).toEqual('ALPHA edited');
    expect(typeof cleaned.contingencies[1]).toBe('string');
  });
});
