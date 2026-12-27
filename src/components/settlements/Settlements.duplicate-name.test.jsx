// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:28:36
// Live duplicate-name validation lane (ported from the Factions/Quests
// affordance, QA backlog 2026-12-02 run Q): the `.settlements-form-error`
// banner must appear WHILE TYPING (before any Save click), disable Save with
// zero write attempts (no service call, no POST/PUT on the wire), clear the
// moment the name is fixed, and exempt the settlement being edited
// (case-insensitive, mirrors the server guard). The click-time guard in
// handleSave remains only as a backstop. Server-400 lane: a duplicate error
// surfaced by the server (stale-list race, same message bytes) also clears as
// soon as the name input changes, while unrelated save failures persist — and
// only a genuine 409 conflict earns the "Reload list" button (never a live
// duplicate banner). Generic server-rejected save copy lives in the saveDelete
// lane; the 409 conflict-reload mechanics in conflict-reload.
//
// 2026-12-26 trim pass: exact-collision case dropped from the typing sweep
// (the case-insensitive and whitespace-padded cases each exercise a strictly
// larger normalization branch — no implementation can pass one and fail the
// other); standalone self-exempt-while-typing test folded into the
// save-under-own-name test, whose saveSettlement call assertion is strictly
// stronger (a false-positive guard would block the save).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Settlements from './Settlements.jsx';

// Exact bytes must match Settlements.jsx DUPLICATE_NAME_ERROR; getByText
// additionally enforces the message renders exactly once.
const DUPLICATE_ERROR = 'A settlement with that name already exists';

// Module-level mock store for useEntityManagement — vi.mock closure captures this object.
const settlementMockStore = {
  items: [],
  loadItems: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => settlementMockStore,
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: function PreviewToggle({ value, onChange, placeholder, label, id }) {
    return (
      <div className="preview-toggle-wrapper">
        {label && <label htmlFor={id}>{label}</label>}
        <textarea
          data-testid={`preview-toggle-${id}`}
          value={value || ''}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
        />
      </div>
    );
  },
}));

vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn().mockResolvedValue({}),
}));

const mockSaveSettlement = vi.fn();
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(),
  saveSettlement: (...args) => mockSaveSettlement(...args),
  deleteSettlement: vi.fn(),
}));

describe('Settlements live duplicate-name validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveSettlement.mockResolvedValue({ success: true });
    settlementMockStore.loadItems.mockResolvedValue(undefined);
    settlementMockStore.items = [{ name: 'QA Riverside Hamlet', size: 'village' }];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const openNewSettlement = () => {
    fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
  };

  const openEditSettlement = (name) => {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`edit settlement: ${name}`, 'i') }));
  };

  const nameInput = () => screen.getByRole('textbox', { name: /name\s?\*/i });

  const typeSetName = (name) => {
    fireEvent.change(nameInput(), { target: { value: name } });
  };

  const saveButton = () => screen.getByRole('button', { name: /^save$/i });

  const clickSave = () => {
    fireEvent.click(saveButton());
  };

  // Wire-frozen witness: any POST/PUT fetch the component makes (the mount-time
  // descriptions GET is baseline noise and must not be counted).
  const wireWrites = () =>
    fetch.mock.calls.filter(([, opts]) => ['POST', 'PUT'].includes(opts?.method));

  const expectZeroWire = () => {
    expect(mockSaveSettlement).not.toHaveBeenCalled();
    expect(wireWrites()).toHaveLength(0);
  };

  it.each([
    ['a case-insensitive collision', 'qa riverside hamlet'],
    ['a whitespace-padded collision', '  QA Riverside Hamlet  '],
  ])('flags %s WHILE TYPING before any Save click: live inline error, Save disabled, zero wire, and clears the moment the name is fixed', (_case, name) => {
    render(<Settlements campaignName="test" />);

    openNewSettlement();
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();

    typeSetName(name);
    // LIVE gate — no Save click needed for the banner + disabled affordance.
    expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    // A duplicate banner is never dressed up as a reloadable conflict.
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    expectZeroWire();

    typeSetName(`${name} 2`);
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();
    expect(saveButton()).not.toBeDisabled();
    expectZeroWire();
  });

  it('blocks renaming an edited settlement onto another settlement name — live, with the modal open and zero writes', () => {
    settlementMockStore.items = [
      { name: 'QA Riverside Hamlet' },
      { name: 'Ironhaven' },
    ];
    render(<Settlements campaignName="test" />);

    openEditSettlement('Ironhaven');
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();

    typeSetName('QA RIVERSIDE HAMLET');
    expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    clickSave();

    expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument();
    expectZeroWire();
    expect(screen.getByRole('heading', { name: 'Edit Settlement' })).toBeInTheDocument();
    expect(nameInput()).toHaveValue('QA RIVERSIDE HAMLET');
  });

  // Consolidated 2026-12-26: absorbs the former standalone "self-exempt
  // while typing" test — a false-positive guard would block this save, so the
  // saveSettlement call assertion subsumes the banner/enabled checks.
  it('never flags the settlement being edited with its own name (case-insensitive self-exempt) and saves the edit under that name', async () => {
    settlementMockStore.items = [
      { name: 'QA Riverside Hamlet' },
      { name: 'Ironhaven' },
    ];
    render(<Settlements campaignName="test" />);

    openEditSettlement('Ironhaven');
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();

    typeSetName('Ironhaven');
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();
    expect(saveButton()).not.toBeDisabled();

    fireEvent.change(screen.getByTestId('preview-toggle-settlement-notes'), {
      target: { value: 'Still mine' },
    });
    clickSave();

    await waitFor(() => {
      expect(mockSaveSettlement).toHaveBeenCalledWith(
        'test',
        expect.objectContaining({ name: 'Ironhaven', notes: 'Still mine' }),
        'Ironhaven'
      );
    });
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();
  });

  it('clears a server-surfaced duplicate error as soon as the name changes, and unrelated failures persist', async () => {
    // Stale-list race: local items carry no collision, so the duplicate comes
    // back from the server with the exact same message bytes.
    // NOTE: the service mock is re-exported through a stable closure, so
    // per-test behavior is steered with mockRejectedValueOnce only.
    mockSaveSettlement.mockRejectedValueOnce(new Error(DUPLICATE_ERROR));
    render(<Settlements campaignName="test" />);

    openNewSettlement();
    typeSetName('Race Condition Hamlet');
    clickSave();

    await waitFor(() => expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument());

    typeSetName('Race Condition Hamlet II');
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();

    // Unrelated failure must NOT be wiped by a name edit.
    mockSaveSettlement.mockRejectedValueOnce(new Error('Network unavailable'));
    clickSave();
    await waitFor(() => expect(screen.getByText('Network unavailable')).toBeInTheDocument());

    typeSetName('Still Broken Hamlet');
    expect(screen.getByText('Network unavailable')).toBeInTheDocument();
  });

  it('clears the duplicate-name banner when the modal is closed and reopened', () => {
    render(<Settlements campaignName="test" />);

    openNewSettlement();
    typeSetName('QA Riverside Hamlet');
    expect(screen.getByText(DUPLICATE_ERROR)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    openNewSettlement();
    expect(screen.queryByText(DUPLICATE_ERROR)).not.toBeInTheDocument();
  });
});
