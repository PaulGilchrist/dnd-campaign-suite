// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Campaign-lock gating of the Rename Campaign affordance in CampaignAdmin:
 * when GET /api/server-config reports campaignLocked (dev:locked mode), the
 * button renders disabled with a visible note and the modal cannot open —
 * otherwise a rename strands mid-flow (the revert PUT targets the renamed
 * folder and the server's CAMPAIGN_LOCK middleware 403s it opaquely).
 * Unlocked or fail-open (failed config fetch), the button stays enabled —
 * the click-opens-modal leg is pinned by CampaignAdmin.rename.test.jsx
 * (inert global fetch ⇒ unlocked default), so only the enabled/no-note legs
 * live here.
 *
 * Owner ruling 2026-11-02 (rename-QA unblock): a set-form CAMPAIGN_LOCK lets
 * a THROWAWAY member (any member but the primary/first entry) rename onto
 * another allowlisted name — client mirror of createCampaignRenameGuard.
 * The primary stays disabled, the card names the allowlisted destinations,
 * and off-allowlist destinations are refused in-modal with honest copy
 * instead of an opaque 403.
 *
 * The full rename-modal flow lives in CampaignAdmin.rename.test.jsx; this
 * file only pins the lock legs. fetch is inert globally (src/test/setup.js)
 * so the default fail-open leg needs no override beyond the explicit mock.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const SET_LOCK = 'test-campaign,qa-arena,qa-starter,qa-renamed';
// Allowlist as the qa-starter member sees it: itself filtered out.
const THROWAWAY_TARGETS = 'test-campaign, qa-arena, qa-renamed';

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

function renderAdmin(campaignName = CAMPAIGN) {
    const props = {
        campaignName,
        theme: 'dark',
        toggleTheme: vi.fn(),
        onRenameCampaign: vi.fn(),
    };
    render(<CampaignAdmin {...props} />);
    return props;
}

const renameButton = () => screen.getByRole('button', { name: 'Rename Campaign' });

afterEach(() => {
    vi.restoreAllMocks();
});

describe('CampaignAdmin - Rename Campaign lock gating', () => {
    it.each([
        { label: 'the only lock entry', config: { campaignLocked: true, lockedCampaign: CAMPAIGN } },
        { label: 'the primary entry of a set-form lock', config: { campaignLocked: true, lockedCampaign: SET_LOCK } },
    ])('disables Rename Campaign with a visible note and blocks the modal for $label', async ({ config }) => {
        mockServerConfig(config);
        const props = renderAdmin();

        await waitFor(() => expect(renameButton()).toBeDisabled());
        expect(screen.getByText('Disabled while campaign is locked')).toBeInTheDocument();

        fireEvent.click(renameButton());
        expect(screen.queryByLabelText('New Campaign Name')).not.toBeInTheDocument();
        expect(props.onRenameCampaign).not.toHaveBeenCalled();
    });

    it.each([
        { label: 'the server reports no lock', setup: () => mockServerConfig({ campaignLocked: false }) },
        { label: 'the config fetch fails (fail-open default)', setup: () => vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down')) },
    ])('keeps Rename Campaign enabled with no lock note when $label', async ({ setup }) => {
        setup();
        renderAdmin();

        // Fail-open default: enabled immediately, and still enabled after the
        // (unlocked or failed) config request settles.
        expect(renameButton()).toBeEnabled();
        await waitFor(() => expect(renameButton()).toBeEnabled());
        expect(screen.queryByText('Disabled while campaign is locked')).not.toBeInTheDocument();
    });

    it('enables Rename for a throwaway member and names the allowlisted destinations', async () => {
        mockServerConfig({ campaignLocked: true, lockedCampaign: SET_LOCK });
        renderAdmin('qa-starter');

        await waitFor(() => expect(renameButton()).toBeEnabled());
        expect(screen.queryByText('Disabled while campaign is locked')).not.toBeInTheDocument();

        const note = screen.getByText(/renames allowed only between the allowlisted campaigns/);
        expect(note).toHaveTextContent(THROWAWAY_TARGETS);
        // The member itself is never a rename destination.
        expect(note).not.toHaveTextContent('qa-starter');
    });

    it('refuses an off-allowlist destination in-modal and submits an allowlisted one', async () => {
        mockServerConfig({ campaignLocked: true, lockedCampaign: SET_LOCK });
        const props = renderAdmin('qa-starter');
        await waitFor(() => expect(renameButton()).toBeEnabled());
        fireEvent.click(renameButton());

        // Off-allowlist: honest in-modal copy instead of an opaque 403; the
        // modal stays open so the draft is not lost.
        fireEvent.change(screen.getByLabelText('New Campaign Name'), { target: { value: 'Frostfall II' } });
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        expect(await screen.findByText(/you can only rename to an allowlisted name/)).toBeInTheDocument();
        expect(props.onRenameCampaign).not.toHaveBeenCalled();
        expect(screen.getByLabelText('New Campaign Name')).toBeInTheDocument();

        // An allowlisted destination passes the guard through to the handler.
        fireEvent.change(screen.getByLabelText('New Campaign Name'), { target: { value: 'qa-renamed' } });
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        await waitFor(() => expect(props.onRenameCampaign).toHaveBeenCalledWith('qa-renamed'));
    });
});