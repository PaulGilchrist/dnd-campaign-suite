// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:22:18
// Lane: standard New Campaign modal dialog a11y tier (backlog 2026-11-22 SV).
// The inline quick-create modal rode the shared .modal-* chrome but used to
// lack the role="dialog" tier its seeded siblings gained in
// CampaignSelection.seed-modal-a11y.test.jsx (backlog 2026-11-04 CP) — same
// family, split parity. OWNED here (and ONLY here): the standard modal's
// panel carries role="dialog" + aria-modal with aria-labelledby wired to its
// OWN visible <h2> (the SeededCampaignModal titleId pattern mirrored inline),
// the exact-name getByRole('dialog') probe resolves exactly ONE match, the
// .modal-overlay stays role="presentation", and the input is reachable
// THROUGH the [role=dialog] and accepts typing. Trimmed 2026-12-28 — the
// rest of the former trio of tests was redundant with siblings, deliberately
// NOT re-pinned here: the Escape/Cancel/backdrop dismiss family with zero
// create traffic on ALL THREE create modals including New Campaign
// (CampaignSelection.create-modal-dismiss.test.jsx), overlay counts and the
// singleton law (CampaignSelection.modal-singleton.test.jsx), the input's
// accessible name + draft-discard contract (CampaignSelection.test.jsx
// 'create campaign modal'), and the seeded tier's own trio
// (CampaignSelection.seed-modal-a11y.test.jsx).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';

vi.mock('../../services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(),
  getCharacterFiles: vi.fn(),
  loadCharacters: vi.fn(),
  getCampaignSummaries: vi.fn(async () => ({})),
}));
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  getCampaignTypes: vi.fn(async () => ({})),
  CAMPAIGN_TYPE_BADGES: {},
}));
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));

import { getCharacterFolders } from '../../services/campaign/campaignService.js';

const newCampaignBtn = () => screen.getByRole('button', { name: 'New Campaign', exact: true });
const overlay = () => document.querySelector('.modal-overlay');

async function renderSelection() {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  render(<CampaignSelection isLocalhost />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // The picker GETs /api/server-config on mount (pre-commit lock disclosure,
  // backlog 2026-11-22 QQ). Answer it unlocked so the component's lock state
  // is deterministic; nothing in this file creates campaigns.
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ campaignLocked: false }),
  })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('standard New Campaign modal rides the seeded tier\'s dialog trio', () => {
  it('open modal carries role=dialog + aria-modal + labelledby→its own visible <h2>, and the [role=dialog] input accepts typing', async () => {
    await renderSelection();
    fireEvent.click(newCampaignBtn());

    // Parity with SeededCampaignModal: the same role + exact-name probe a
    // screen-reader user issues resolves exactly ONE match.
    const dialogs = screen.getAllByRole('dialog', { name: 'New Campaign', exact: true });
    expect(dialogs).toHaveLength(1);
    const dialog = dialogs[0];
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // aria-labelledby points at the dialog's OWN visible heading.
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    const heading = document.getElementById(labelId);
    expect(heading).toBe(dialog.querySelector('h2'));
    expect(heading).toHaveTextContent('New Campaign');

    // The backdrop stays out of the a11y tree.
    expect(overlay()).toHaveAttribute('role', 'presentation');

    // The original CP symptom: the name input is reachable THROUGH the
    // [role=dialog] and accepts typing.
    const input = dialog.querySelector('input');
    fireEvent.change(input, { target: { value: 'typed-name' } });
    expect(input).toHaveValue('typed-name');
  });
});
