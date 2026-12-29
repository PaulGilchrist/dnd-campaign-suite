// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:56:27
/**
 * Toolbar "Rollback to Snapshot" modal affordance lane (improvement
 * admin-rollback-zero-count-blind-confirm): opening the modal REFRESHES
 * GET /admin/snapshots, the warning copy then names the LATEST snapshot's
 * exact filename + a human relative age regardless of the server list
 * order (no more anonymous "the latest snapshot" — a stale 2-day-old zip
 * once silently replaced fresher data), and Confirm is natively DISABLED —
 * with a visible honest note — while the list loads, when it fails to
 * load, and at ZERO snapshots (one parameterized gate test), so no
 * destructive POST can be fired blind. The shared ConfirmModal's Cancel/×
 * dismiss legs are owned by the siblings (snapshot-restore.test.jsx pins
 * both on the shared modal, rollback-upload.test.jsx pins × on this very
 * toolbar instance), as are the legacy body-less POST semantics and the
 * per-row Restore lane.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const ROLLBACK_BTN = 'Rollback to Snapshot';
const ROLLBACK_URL = `/api/campaigns/${CAMPAIGN}/admin/rollback`;
const LIST_URL = `/api/campaigns/${CAMPAIGN}/admin/snapshots`;

const NEWEST_ZIP = 'test-campaign-2026-10-28T14-17-51-284.zip';
const OLDER_ZIP = 'test-campaign-2026-10-20T09-00-00-000.zip';

const hoursAgo = (hours) => new Date(Date.now() - hours * 3600e3).toISOString();
const snapshot = (filename, hours) => ({ filename, size: 1024, timestamp: hoursAgo(hours) });

const jsonResponse = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });
const neverSettles = () => new Promise(() => {});

function stubFetch({ snapshots } = {}) {
    const fetchMock = vi.fn((url) => {
        let result;
        if (url === LIST_URL) {
            result = snapshots ?? jsonResponse({ snapshots: [] });
        } else if (url === ROLLBACK_URL) {
            result = jsonResponse({ message: 'Rollback complete', restored: NEWEST_ZIP });
        } else {
            result = jsonResponse({});
        }
        return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

const renderAdmin = () => render(
    <CampaignAdmin
        campaignName={CAMPAIGN}
        theme="dark"
        toggleTheme={vi.fn()}
        onRenameCampaign={vi.fn()}
    />
);

const listGets = (fetchMock) =>
    fetchMock.mock.calls.filter(([u, opts]) => u === LIST_URL && !opts?.method).length;

const postCalls = (fetchMock) =>
    fetchMock.mock.calls.filter(([, opts]) => opts?.method === 'POST');

const confirmBtn = () => screen.getByRole('button', { name: 'Confirm' });

beforeEach(() => {
    vi.stubGlobal('location', { href: 'http://localhost/', reload: vi.fn() });
    sessionStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
});

describe('CampaignAdmin - toolbar Rollback modal', () => {
    it('refetches the snapshot list when the modal opens', async () => {
        const fetchMock = stubFetch();
        renderAdmin();
        await waitFor(() => expect(listGets(fetchMock)).toBe(1));

        fireEvent.click(screen.getByRole('button', { name: ROLLBACK_BTN }));

        await waitFor(() => expect(listGets(fetchMock)).toBe(2));
        expect(postCalls(fetchMock)).toHaveLength(0);
    });

    it('names the LATEST snapshot filename + human relative age regardless of the server list order', async () => {
        // Deliberately oldest-FIRST: only the newest-timestamp comparison
        // can pick NEWEST_ZIP, so a first-item grab would fail here.
        stubFetch({
            snapshots: jsonResponse({
                snapshots: [snapshot(OLDER_ZIP, 240), snapshot(NEWEST_ZIP, 48)],
            }),
        });
        renderAdmin();

        fireEvent.click(screen.getByRole('button', { name: ROLLBACK_BTN }));

        const warning = await screen.findByText(/overwrite ALL current campaign data/);
        await waitFor(() => expect(warning.textContent).toContain(NEWEST_ZIP));
        expect(warning.textContent).toContain('(2 days old)');
        expect(warning.textContent).not.toContain(OLDER_ZIP);
        expect(warning.textContent).not.toMatch(/the latest snapshot/i);
        await waitFor(() => expect(confirmBtn()).toBeEnabled());
    });

    // The three fail-closed states of the destructive gate — list in
    // flight, list failed, zero snapshots — in one parameterized test:
    // each must show its honest note and keep Confirm natively disabled,
    // so a click sends nothing (the blind-confirm regression).
    it.each([
        {
            label: 'still in flight',
            snapshots: neverSettles(),
            note: 'Loading the snapshot list…',
            message: /overwrite ALL current campaign data/,
        },
        {
            label: 'failed to load',
            snapshots: jsonResponse({ error: 'boom' }, false),
            note: /could not load the snapshot list/i,
            message: /overwrite ALL current campaign data/,
        },
        {
            label: 'empty (zero snapshots)',
            snapshots: jsonResponse({ snapshots: [] }),
            note: 'No snapshots exist',
            message: /nothing to roll back to/i,
        },
    ])(
        'while the refreshed snapshot list is $label, Confirm stays natively disabled behind an honest note — clicking it sends nothing',
        async ({ snapshots, note, message }) => {
            const fetchMock = stubFetch({ snapshots });
            renderAdmin();

            fireEvent.click(screen.getByRole('button', { name: ROLLBACK_BTN }));

            expect(screen.getByRole('heading', { name: 'Rollback Campaign' })).toBeInTheDocument();
            const noteEl = await screen.findByText(note);
            expect(noteEl).toHaveClass('admin-snapshots-empty');
            expect(screen.getByText(message)).toBeInTheDocument();
            expect(confirmBtn()).toBeDisabled();

            fireEvent.click(confirmBtn());
            await waitFor(() => expect(postCalls(fetchMock)).toHaveLength(0));
        }
    );
});
