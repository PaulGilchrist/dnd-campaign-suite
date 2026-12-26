// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Transport-failure RECOVERY POSTURE for the Factions manager (trimmed
// 2026-12-25 improve pass): when the whole-array save POST fails at the
// transport level (fetch rejects with TypeError "Failed to fetch"), the
// editor stays open and the typed DRAFT SURVIVES verbatim — a transient
// network failure must never eat the user's edit. This was the file's only
// weak-but-unique face (it merely checked the draft field EXISTED); it now
// types a draft and pins its VALUE, matching the family convention in
// Settlements.save-transport-error.test.jsx. Everything else this file used
// to assert is pinned elsewhere and was removed as redundant: the banner
// face (plain-English SAVE_FAILED_COPY strip, raw transport string out of
// the DOM, no Reload-list action, editor open + Save re-armed) and the
// one-line-per-failure console census live end-to-end over the REAL hook +
// REAL service in Factions.save-error-single-log.test.jsx; the non-conflict
// verbatim pass-through in Factions.conflict-reload.test.jsx; the
// plainSaveError swap itself in services/ui/saveErrorCopy.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Factions from './Factions';
import { SAVE_FAILED_COPY } from '../../services/ui/saveErrorCopy.js';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

const factionsFixture = [
  { id: 'f1', name: 'The Iron Consortium', description: '', influence: 3 },
];

// This rig only exercises the failure leg: the save always rejects with the
// exact TypeError shape the browser fetch throws on an aborted/failed POST.
vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => ({ factions: factionsFixture })),
  saveFactions: vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }),
  deleteFaction: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`faction-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

describe('Factions transport-failure posture — the typed draft survives a rejected save', () => {
  it('a transport-failed save shows the plain banner, keeps the editor open, and preserves the typed draft verbatim', async () => {
    render(<Factions campaignName="test-campaign" />);

    await screen.findByText('The Iron Consortium');
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' })
    );
    fireEvent.change(screen.getByTestId('faction-field-faction-description'), {
      target: { value: 'draft that must survive' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));

    // The plain-English banner is the sync point proving the rejection was
    // handled (the copy/raw-string contract itself is the census's).
    await screen.findByText(SAVE_FAILED_COPY);
    // The failure posture holds: editor still open, typed draft intact.
    expect(
      screen.getByTestId('faction-field-faction-description')
    ).toHaveValue('draft that must survive');
  });
});