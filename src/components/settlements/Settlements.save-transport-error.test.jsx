// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:49:29
// Transport-failure pin for the per-row CREATE-save lane (improve 2026-12-05
// run AR; console census converged run AV): Settlements saves through
// saveSettlement directly (NOT the useEntityManagement saveItems funnel), so
// its own catch mirrors the funnel pattern — plainSaveError swaps the
// rejected transport error for the shared plain-English copy while the
// component catch stays console-silent (settlementsService owns the ONE red
// line). This rig factory-mocks the service, pinning the component's
// ISOLATED contract on the create form: plain copy, raw string never
// surfaces, editor stays open with the draft intact, Save re-arms, zero
// console lines. The EDIT-form transport face + the end-to-end one-line
// census live in Settlements.save-error-single-log.test.jsx (real service);
// the non-transport verbatim face lives in Settlements.saveDelete.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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

// Import-satisfying mock — this lane never triggers generation.
vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

// saveSettlement is the rejection-injection point for this lane; the other
// service exports are import-satisfying only. The lazy wrapper defers the
// reference past vi.mock hoisting.
const mockSaveSettlement = vi.fn();
vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(),
  saveSettlement: (...args) => mockSaveSettlement(...args),
  deleteSettlement: vi.fn(),
}));

describe('Settlements create-save transport failure — component-isolated contract', () => {
  let errorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    settlementMockStore.items = [];
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Same shape the browser fetch rejects with on an aborted/failed POST.
    // (No fetch spy needed: nothing in this rig fetches — the hook, service,
    // and generator are all mocked; setup.js provides an inert global fetch.)
    mockSaveSettlement.mockRejectedValue(new TypeError('Failed to fetch'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('swaps the raw transport error for the plain copy, keeps the draft, re-arms Save, and stays console-silent', async () => {
    render(<Settlements campaignName="test" />);
    fireEvent.click(screen.getByRole('button', { name: /new settlement/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /name\s?\*/i }), {
      target: { value: 'My Settlement' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    // The plain-English strip renders; the raw transport string never surfaces.
    expect(await screen.findByText(SAVE_FAILED_COPY)).toBeInTheDocument();
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument();

    // Rejected-save posture: editor stays open with the typed draft intact and
    // Save re-armed for a retry (setSaving(false) in the finally lands in the
    // same batch as the catch's showError, per the saveDelete rig's precedent).
    expect(screen.getByRole('heading', { name: 'New Settlement' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /name\s?\*/i })).toHaveValue('My Settlement');
    expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled();

    // The component catch is console-silent — the ONE red line belongs to
    // settlementsService (mocked here; the end-to-end census lives in
    // Settlements.save-error-single-log.test.jsx). The banner itself proves
    // the catch ran off the saveSettlement rejection (the only rejecting leg
    // of the try block — loadItems is a no-op mock), so no call-count probe
    // is needed here.
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
