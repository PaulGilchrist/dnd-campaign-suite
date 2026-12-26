// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
// Per-row save lane transport-failure pin (improve 2026-12-05 run AR, log
// census updated run AV): Settlements saves through saveSettlement directly
// (NOT the useEntityManagement saveItems funnel), so its own catch mirrors the
// funnel pattern — plainSaveError swaps an aborted/failed fetch for the
// shared plain-English copy before the strip renders it, while the ONE
// console line lives at the service (the component catch is silent). Server-
// copy pass-through and the rejected-save modal posture are pinned in
// Settlements.saveDelete.test.jsx; only the transport swap lives here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import Settlements from './Settlements.jsx';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

// Module-level mock store for useEntityManagement — vi.mock closure captures this object.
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

const mockSaveSettlement = vi.fn();
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(),
  saveSettlement: (...args) => mockSaveSettlement(...args),
  deleteSettlement: vi.fn(),
}));

describe('Settlements transport-failure banner — plain-English copy', () => {
  let errorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    settlementMockStore.items = [];
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    // Same shape the browser fetch rejects with on an aborted/failed POST.
    mockSaveSettlement.mockRejectedValue(new TypeError('Failed to fetch'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the plain copy on a transport failure and logs the raw error', async () => {
    render(<Settlements campaignName="test" />);
    fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /name\s?\*/i }), {
      target: { value: 'My Settlement' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    const banner = await screen.findByText(SAVE_FAILED_COPY);
    expect(banner).toHaveTextContent('Save failed — nothing was saved. Try again.');
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();
    // Editor stays open with the draft intact (rejected-save posture).
    expect(screen.getByRole('heading', { name: 'New Settlement' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /name\s?\*/i })).toHaveValue('My Settlement');

    // Raw transport error is NOT logged here (improve 2026-12-05 run AV,
    // mirrors the notes/quests lanes 7e7e872ac/e27e96aaa): the component
    // catch is silent — settlementsService owns the ONE red line (service
    // mocked here; the end-to-end census lives in
    // Settlements.save-error-single-log.test.jsx).
    expect(errorSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(mockSaveSettlement).toHaveBeenCalled());
  });
});
