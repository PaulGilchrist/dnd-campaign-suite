// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-02
// Generate-settlement behavior only: the generator's output lands in the new-
// settlement modal as a fully prefilled draft, failures are logged without
// opening the modal, and no confirm toll ever gates the button. The old
// dirty-form replace guard + its confirm dialog were RETIRED (QA backlog
// 2026-12-02 run Q): the toolbar Generate button sits BEHIND the editor's
// ct-modal overlay, so no editor-open face can ever arm it live (hit-test +
// blocked-click proved), while every editor close path clears formData — the
// guard's branch was unreachable from the live UI.
// Intentionally NOT duplicated here (sibling lanes):
//   - generate button disabled/"Generating…"/re-enabled, modal open/close,
//     delete-button visibility -> Settlements.modalActions.test.jsx
//   - generic save/delete error logging -> Settlements.saveDelete.test.jsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Settlements from './Settlements.jsx';
import { generateSettlement } from '../../services/campaign/settlementGenerator.js';

// Module-level mock store captured by the vi.mock factory. Tests mutate its
// fields before rendering so the component reads fresh state.
const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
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
  generateSettlement: vi.fn(),
}));

// saveSettlement is mocked so the generate tests can prove nothing POSTs.
const mockSaveSettlement = vi.fn();
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(),
  saveSettlement: (...args) => mockSaveSettlement(...args),
  deleteSettlement: vi.fn(),
}));

// Mirrors the exact shape settlementGenerator.generateSettlement() returns.
const generatedSettlement = {
  name: 'Generated Town',
  size: 'town',
  description: 'A bustling town of brick and smoke.',
  atmosphere: 'Lively',
  government: 'Council of Elders',
  population: '1,500 souls',
  services: [{ type: 'inn', name: 'The Rusty Anchor', description: 'A fine inn' }],
  notableNPCs: [{ name: 'Mayor Aldric', role: 'Mayor', description: 'Old and shrewd' }],
  rumors: ['A dragon sleeps in the hills'],
  tags: 'generated',
  notes: '',
  threat: 'Bandits',
};

describe('Settlements - generate settlement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settlementMockStore.items = [];
    settlementMockStore.loading = false;
    settlementMockStore.loadItems.mockResolvedValue(undefined);
    vi.mocked(generateSettlement).mockResolvedValue(generatedSettlement);
    // The component fetches settlement-descriptions.json on mount; no test here
    // changes the size select, so the response body is irrelevant.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renderAndGenerate = () => {
    render(<Settlements campaignName="test" />);
    fireEvent.click(screen.getByRole('button', { name: /generate settlement/i }));
  };

  it('opens the new settlement modal prefilled with every generated field', async () => {
    renderAndGenerate();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'New Settlement' })).toBeInTheDocument();
    });

    expect(screen.getByRole('textbox', { name: /name\s?\*/i })).toHaveValue('Generated Town');
    expect(screen.getByRole('combobox', { name: /size/i })).toHaveValue('town');
    expect(screen.getByLabelText('Population')).toHaveValue('1,500 souls');
    expect(screen.getByLabelText(/tags/i)).toHaveValue('generated');
    expect(screen.getByTestId('preview-toggle-settlement-government')).toHaveValue('Council of Elders');
    expect(screen.getByTestId('preview-toggle-settlement-description')).toHaveValue('A bustling town of brick and smoke.');
    expect(screen.getByTestId('preview-toggle-settlement-atmosphere')).toHaveValue('Lively');
    expect(screen.getByPlaceholderText(/current dangers or tensions/i)).toHaveValue('Bandits');

    expect(screen.getByDisplayValue('The Rusty Anchor')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Mayor Aldric')).toBeInTheDocument();
    expect(screen.getByTestId('preview-toggle-settlement-rumor-0')).toHaveValue('A dragon sleeps in the hills');

    // Generated output is a draft for a new settlement, not an edit in place.
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('generates with zero friction — no confirm toll ever gates the button', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the generate path');
    });
    renderAndGenerate();

    // The retired replace toll must not exist on any tier (the editor itself
    // is not a role="dialog").
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'New Settlement' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog', { name: 'Generate Settlement' })).toBeNull();
    expect(confirmSpy).not.toHaveBeenCalled();
    // Generating is a draft-only action — no save without the Save button.
    expect(mockSaveSettlement).not.toHaveBeenCalled();
  });

  it('logs the error, keeps the modal closed, and re-enables the button when generation fails', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(generateSettlement).mockRejectedValueOnce(new Error('Generation failed'));
    renderAndGenerate();

    await waitFor(() => {
      expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to generate settlement:', expect.any(Error));
      expect(screen.getByRole('button', { name: /generate settlement/i })).toBeEnabled();
    });

    expect(screen.queryByRole('heading', { name: 'New Settlement' })).not.toBeInTheDocument();
  });
});
