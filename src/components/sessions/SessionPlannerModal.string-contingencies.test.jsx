// Regression lock for bug-session-planner-key-warning-on-string-contingencies:
// designer STRING_LIST contingencies (plain strings) share the planner's
// ContingencySection with the structured {id,ifText,thenText,branch} rows the
// planner authors. Strings carry no `.id`, so keying on `c.id` collided on
// `undefined` (React `unique "key"` warning) and bound `value={c.ifText}`
// (undefined → first-keystroke uncontrolled→controlled error). Strings now
// render as honest read-only rows keyed index+string, and the id-keyed
// Sessions.jsx handlers must never be invoked with `undefined` for them.
// @maintained-by-ai 2026-12-02
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SessionPlannerModal from './SessionPlannerModal.jsx';

// Same transport stub as SessionPlannerModal.test.jsx — the footer's
// RecapButton probes GET /ai/status on mount; never hit the network here.
vi.mock('../../services/ai/aiClient.js', () => ({
  getAiStatus: vi.fn(async () => ({ configured: true })),
  refineEntity: vi.fn(),
}));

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
});
afterEach(() => {
  consoleError.mockRestore();
});

const warned = (pattern) =>
  consoleError.mock.calls.filter(args => String(args[0]).includes(pattern));

describe('SessionPlannerModal designer-string contingencies', () => {
  it('renders mixed structured+string rows with zero React key warnings — even duplicated strings', () => {
    // 'clean' twice: the index-mixed key stays unique where a string-only key
    // would re-collide; undefined keys would collide for every string row.
    const { container } = renderWith([structured, 'clean', 'tidy', 'clean']);
    expect(container.querySelectorAll('.sessions-contingency-row')).toHaveLength(4);
    expect(warned('unique "key" prop')).toHaveLength(0);
    expect(warned('uncontrolled input')).toHaveLength(0);
  });

  it('shows each designer string verbatim in a read-only row instead of a blank unbound input pair', () => {
    renderWith([structured, 'clean', 'tidy']);
    const second = screen.getByLabelText('Contingency 2 text');
    const third = screen.getByLabelText('Contingency 3 text');
    expect(second).toHaveValue('clean');
    expect(third).toHaveValue('tidy');
    expect(second).toHaveAttribute('readonly');
    expect(third).toHaveAttribute('readonly');
    // the structured row keeps its editable If/Then pair untouched
    expect(screen.getByLabelText('Contingency 1 trigger')).toHaveValue('Players parley');
    expect(screen.getByLabelText('Contingency 1 outcome')).toHaveValue('Grixxa offers a deal');
  });

  it('typing a keystroke into any row never fires the uncontrolled→controlled console error', () => {
    // Playbook §2 first-keystroke law: the pre-fix string rows only warned on
    // the FIRST input event (value undefined → defined), never on open.
    const { props } = renderWith([structured, 'clean', 'tidy']);
    fireEvent.change(screen.getByLabelText('Contingency 2 text'), { target: { value: 'cleanX' } });
    fireEvent.change(screen.getByLabelText('Contingency 1 trigger'), { target: { value: 'Players charge' } });
    expect(warned('uncontrolled input')).toHaveLength(0);
    expect(warned('unique "key" prop')).toHaveLength(0);
    // the read-only string row never reaches the id-keyed change handler
    expect(props.onContingencyChange).not.toHaveBeenCalledWith(undefined, 'ifText', 'cleanX');
    expect(props.onContingencyChange).toHaveBeenCalledWith('c1', 'ifText', 'Players charge');
  });

  it('offers remove ONLY on structured rows — onRemoveContingency is never called with undefined', () => {
    const { props, container } = renderWith([structured, 'clean', 'tidy']);
    // Pre-fix, a string row's trash button called onRemove(undefined), which
    // dropped EVERY string row in the parent filter at once.
    expect(container.querySelectorAll('.sessions-contingency-row button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove contingency' }));
    expect(props.onRemoveContingency).toHaveBeenCalledTimes(1);
    expect(props.onRemoveContingency).toHaveBeenCalledWith('c1');
  });
});
