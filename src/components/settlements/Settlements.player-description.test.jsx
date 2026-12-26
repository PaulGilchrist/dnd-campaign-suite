// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Player description field (map-campaign-weave, owner ruling 2026-12-10): the
// Settlements editor gains the authored player-facing line — prefill on edit,
// draft updates on typing, verbatim ride on the save PUT — and the field is
// NEVER a procedural pick: it opens blank when the row has none, and a
// size-change refill that fills blank GM fields leaves it blank too.
// Harness mirrors Settlements.formChanges.test.jsx (useEntityManagement mock +
// PreviewToggle mock + descriptions fetch spy); the save leg asserts the real
// service call through a module mock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Settlements from './Settlements.jsx';

const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => settlementMockStore,
}));

const serviceMock = {
  saveSettlement: vi.fn(() => Promise.resolve({ success: true })),
};

vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(() => Promise.resolve({ settlements: [] })),
  saveSettlement: (campaignName, settlement, oldName) => serviceMock.saveSettlement(campaignName, settlement, oldName),
  deleteSettlement: vi.fn(() => Promise.resolve({ success: true })),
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

const renderEditingSettlement = (settlement) => {
  settlementMockStore.items = [settlement];
  render(<Settlements campaignName="test" />);
  fireEvent.click(
    screen.getByRole('button', { name: new RegExp(`edit settlement: ${settlement.name}`, 'i') }),
  );
};

const playerDescriptionInput = () => screen.getByTestId('preview-toggle-settlement-player-description');

// Minimal stand-in for public/data/settlement-descriptions.json — only the
// town descriptions the refill proof needs. With Math.random pinned to 0,
// `pick` selects index 0, making the procedural refill value exact.
const descriptionsData = {
  town: { descriptions: ['A bustling town'] },
};

describe('Settlements - player description field', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settlementMockStore.items = [];
    settlementMockStore.loading = false;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('labels the field and prefills it from the row being edited', () => {
    renderEditingSettlement({
      name: 'Ironhaven',
      size: 'town',
      playerDescription: 'Smoke and forge-light rise from the cliff face.',
    });

    // The PreviewToggle mock renders label+textarea without wiring the id, so
    // the field is addressed by its testid and the label by its text.
    expect(screen.getByText('Player Description')).toBeInTheDocument();
    expect(playerDescriptionInput()).toHaveValue('Smoke and forge-light rise from the cliff face.');
  });

  it('is never a procedural pick: opens blank when absent and survives a size-change refill that fills the blank GM description', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(descriptionsData),
    });
    renderEditingSettlement({ name: 'Riverwood', size: 'village' });
    // Flush the descriptions fetch so descDataRef is populated for the refill.
    await act(async () => {});

    // Opening never backfills the player face (owner ruling: promotion from
    // GM prose to the player face is always an explicit GM act).
    expect(playerDescriptionInput()).toHaveValue('');

    // The size change DOES refill the blank GM description — proof the refill
    // ran — but playerDescription is not part of the procedural pick set and
    // stays blank.
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'town' } });

    expect(playerDescriptionInput()).toHaveValue('');
    expect(screen.getByTestId('preview-toggle-settlement-description')).toHaveValue('A bustling town');
  });

  it('typing updates the draft and the save PUT carries playerDescription verbatim', async () => {
    renderEditingSettlement({ name: 'Ironhaven', size: 'town' });

    fireEvent.change(playerDescriptionInput(), {
      target: { value: 'The forge district never sleeps.' },
    });
    expect(playerDescriptionInput()).toHaveValue('The forge district never sleeps.');

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(serviceMock.saveSettlement).toHaveBeenCalled());
    const [campaignName, settlement, oldName] = serviceMock.saveSettlement.mock.calls[0];
    expect(campaignName).toBe('test');
    expect(oldName).toBe('Ironhaven');
    expect(settlement.playerDescription).toBe('The forge district never sleeps.');
    expect(settlement.name).toBe('Ironhaven');
  });
});