// @maintained-by-ai
// Player description field (map-campaign-weave, owner ruling 2026-12-10): the
// Settlements editor gains the authored player-facing line — prefill on edit,
// draft updates on typing, verbatim ride on the save PUT — and the size-change
// refill law keeps hand-written player prose (it is NOT a procedural pick).
// Harness mirrors Settlements.formChanges.test.jsx (useEntityManagement mock +
// PreviewToggle mock + descriptions fetch spy); the save leg asserts the real
// service call through a module mock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
      description: 'GM-ONLY description text',
    });

    // The PreviewToggle mock renders label+textarea without wiring the id, so
    // the field is addressed by its testid and the label by its text.
    expect(screen.getByText('Player Description')).toBeInTheDocument();
    expect(playerDescriptionInput()).toHaveValue('Smoke and forge-light rise from the cliff face.');
    // The GM description field still renders beside it (both are authored
    // here — the SERVER board lane is what withholds the GM text from players).
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByTestId('preview-toggle-settlement-description')).toBeInTheDocument();
  });

  it('an absent playerDescription opens blank (no backfill, no helper — owner ruling)', () => {
    renderEditingSettlement({ name: 'Riverwood', size: 'village' });

    expect(playerDescriptionInput()).toHaveValue('');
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

  it('the size-change refill leaves hand-written player prose untouched (not a procedural pick)', () => {
    renderEditingSettlement({
      name: 'Ironhaven',
      size: 'town',
      playerDescription: 'Hand-written player lore.',
    });

    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'city' } });

    expect(playerDescriptionInput()).toHaveValue('Hand-written player lore.');
  });
});