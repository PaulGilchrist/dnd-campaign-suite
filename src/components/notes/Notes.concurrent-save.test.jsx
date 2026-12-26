// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for bug-ct-editor-concurrent-save-silently-drops-other-tabs-edits:
// a rejected Notes save must SURFACE in the in-modal banner with the error's
// copy verbatim (never a silent swallow), and ONLY a flagged 409 conflict
// ({ conflict: true }, copied onto the thrown error by notesService) earns
// the "Reload list" recovery button. Everything around this contract lives
// in the sibling rigs and is deliberately NOT re-pinned here: the full
// recovery ladder (Reload → discard toll → close + refetch → re-apply) in
// Notes.reload-discard-confirm.test.jsx, the per-layer console census in
// Notes.save-error-single-log.test.jsx, the dirty-draft close toll in
// Notes.close-discard-confirm.test.jsx, and save gating/payload/success in
// Notes.test.jsx. Mocked-hook harness: this layer pins the component's own
// error/conflict gating independent of the service.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Notes from './Notes.jsx';
import { useEntityManagement } from '../../hooks/useEntityManagement.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: vi.fn(),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: function PreviewToggle({ value, onChange, placeholder }) {
    return (
      <textarea
        data-testid="preview-toggle-textarea"
        value={value || ''}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
      />
    );
  },
}));

const CONFLICT_MESSAGE =
  'Note "abc" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

describe('Notes — concurrent-save conflict surfacing', () => {
  it.each([
    {
      label: 'flagged 409 conflict',
      makeError: () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true }),
      message: CONFLICT_MESSAGE,
      offersReload: true,
    },
    {
      label: 'ordinary save failure',
      makeError: () => new Error('Failed to save notes'),
      message: 'Failed to save notes',
      offersReload: false,
    },
  ])('a rejected save surfaces verbatim in the modal; only the conflict flag earns Reload list ($label)', async ({
    makeError,
    message,
    offersReload,
  }) => {
    const loadItems = vi.fn();
    useEntityManagement.mockReturnValue({
      items: [],
      loading: false,
      loadItems,
      saveItems: vi.fn().mockRejectedValue(makeError()),
      deleteItem: vi.fn(),
    });
    render(<Notes campaignName="test" characters={[]} isLocalhost={true} />);

    // Party location is required by the Save gate (harmonized with Sessions,
    // improve 2026-11-12) — without it the button stays disabled and the
    // rejection never reaches the banner.
    fireEvent.click(screen.getByRole('button', { name: /new note/i }));
    fireEvent.change(screen.getByTestId('preview-toggle-textarea'), {
      target: { value: 'A stale edit' },
    });
    fireEvent.change(screen.getByLabelText(/party location/i), {
      target: { value: 'Stale Hollow' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    // The rejection is never swallowed: the error's copy renders verbatim in
    // the in-modal banner (findByText's exact direct-text match pins that).
    await screen.findByText(message);

    if (offersReload) {
      expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    }

    // Recovery is user-initiated: the rejection itself never refetches —
    // the only load is the mount fetch.
    expect(loadItems).toHaveBeenCalledTimes(1);
  });
});