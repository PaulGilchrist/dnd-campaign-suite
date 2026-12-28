// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:26:55
/**
 * Campaign-lock DISCLOSURE (not gating) of the Delete Campaign affordance in
 * CampaignAdmin: when GET /api/server-config reports campaignLocked, the
 * delete lane renders a visible plain-English note (admin-lock-note)
 * disclosing the typed-name delete as the intentional escape hatch — while
 * the button stays ENABLED (owner ruling 2026-11-22: disclose, do NOT gate).
 * Unlocked or config-unreachable, the note renders nowhere (fail-open).
 *
 * Lock-set membership is irrelevant to this note — DeleteLockNote reads only
 * campaignLocked — so member/allowlist behavior is NOT pinned here; it is the
 * rename lane, owned by CampaignAdmin.rename-lock.test.jsx. The delete-modal
 * flow is owned by CampaignAdmin.delete.test.jsx; nothing here opens or
 * confirms the modal.
 */
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const NOTE = "Deletable while locked — typing the campaign's full name is the intentional escape hatch";

function mockServerConfig(config) {
    const fetchMock = vi.fn(async (url) => ({
        ok: true,
        status: 200,
        json: async () => {
            if (String(url).includes('/api/server-config')) return config;
            return { snapshots: [] };
        },
    }));
    vi.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
    return fetchMock;
}

function renderAdmin() {
    render(<CampaignAdmin
        campaignName={CAMPAIGN}
        theme="dark"
        toggleTheme={vi.fn()}
        onRenameCampaign={vi.fn()}
    />);
}

const deleteButton = () => screen.getByRole('button', { name: 'Delete Campaign' });

// Let every fetch the component fires on mount settle so a negative "note is
// absent" assertion is evaluated AFTER the config lane resolved, not before
// it could have rendered anything. One macrotask tick drains the mock's
// promise chain; act then flushes the resulting state updates.
async function settleMountFetches() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CampaignAdmin - Delete Campaign lock disclosure', () => {
    it('while locked, discloses the escape-hatch note and keeps the Delete button enabled', async () => {
        mockServerConfig({ campaignLocked: true });
        renderAdmin();

        await waitFor(() => expect(screen.getByText(NOTE)).toBeInTheDocument());
        expect(deleteButton()).toBeEnabled();
    });

    it.each([
        { label: 'the server reports no lock', setup: () => mockServerConfig({ campaignLocked: false }) },
        { label: 'the config fetch fails (fail-open)', setup: () => vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down')) },
    ])('renders no lock note and keeps the Delete button enabled when $label', async ({ setup }) => {
        setup();
        renderAdmin();
        await settleMountFetches();

        expect(deleteButton()).toBeEnabled();
        expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    });
});