// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Per-snapshot Restore rows of the "Available Snapshots" list: one aria-
 * labelled danger Restore button per row, the shared ConfirmModal naming BOTH
 * campaign and exact filename, Cancel/close dismissal that sends nothing, and
 * the confirmed lane — POST {filename} JSON to /admin/rollback,
 * postRestoreNotice handoff, acting-tab reload — plus busy-gating of the row
 * buttons. Two pins live HERE by explicit sibling delegation
 * (rollback-upload.test.jsx): the shared modal's dismiss legs and the
 * server-rejection face of runRollback. The toolbar lane's latest-filename +
 * age copy lives in rollback-modal.test.jsx; only its legacy body-less POST
 * contract is re-pinned here so the widened route's newest-first lane stays
 * reachable from the UI.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const ROLLBACK_URL = `/api/campaigns/${CAMPAIGN}/admin/rollback`;
const LIST_URL = `/api/campaigns/${CAMPAIGN}/admin/snapshots`;

const OLDER_ZIP = 'test-campaign-2026-10-08T10-00-00-000.zip';
const NEWER_ZIP = 'test-campaign-2026-10-09T11-00-00-000.zip';
const SNAPSHOT_LIST = [
    { filename: NEWER_ZIP, size: 2048, timestamp: '2026-10-09T11:00:00.000Z' },
    { filename: OLDER_ZIP, size: 1024, timestamp: '2026-10-08T10:00:00.000Z' },
];

const jsonResponse = (body, ok = true) => ({ ok, json: () => Promise.resolve(body) });
const neverSettles = () => new Promise(() => {});

function stubFetch({ rollback, snapshots } = {}) {
    const fetchMock = vi.fn((url) => {
        let result;
        if (url === LIST_URL) {
            result = snapshots ?? jsonResponse({ snapshots: SNAPSHOT_LIST });
        } else if (url === ROLLBACK_URL) {
            result = rollback ?? jsonResponse({ message: 'Rollback complete', restored: OLDER_ZIP });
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

const postCalls = (fetchMock) =>
    fetchMock.mock.calls.filter(([, opts]) => opts?.method === 'POST');

const restoreBtn = (filename) => screen.getByRole('button', { name: `Restore "${filename}"` });

beforeEach(() => {
    vi.stubGlobal('location', { href: 'http://localhost/', reload: vi.fn() });
    sessionStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
});

describe('CampaignAdmin - per-snapshot Restore rows', () => {
    it('renders an aria-labelled danger Restore button per row; its confirm gate names the campaign AND the exact filename and sends nothing yet', async () => {
        const fetchMock = stubFetch();
        renderAdmin();

        await waitFor(() => expect(document.querySelectorAll('.admin-snapshot-row')).toHaveLength(2));
        expect(restoreBtn(NEWER_ZIP)).toHaveClass('ct-btn', 'ct-btn-danger');
        expect(restoreBtn(OLDER_ZIP)).toHaveClass('ct-btn', 'ct-btn-danger');

        fireEvent.click(restoreBtn(OLDER_ZIP));

        expect(screen.getByRole('heading', { name: 'Rollback Campaign' })).toBeInTheDocument();
        const warning = screen.getByText(/overwrite ALL current campaign data/);
        expect(warning.textContent).toContain(`"${CAMPAIGN}"`);
        expect(warning.textContent).toContain(`"${OLDER_ZIP}"`);
        expect(screen.getByRole('button', { name: 'Confirm' })).toHaveClass('ct-btn-danger');
        expect(postCalls(fetchMock)).toHaveLength(0);
    });

    it('Cancel and close are fully inert — no POST, no notice, no reload, no status', async () => {
        const fetchMock = stubFetch();
        const { container } = renderAdmin();

        fireEvent.click(await waitFor(() => restoreBtn(OLDER_ZIP)));
        fireEvent.click(container.querySelector('.ct-modal-header .ct-modal-close'));
        expect(screen.queryByRole('heading', { name: 'Rollback Campaign' })).not.toBeInTheDocument();

        fireEvent.click(restoreBtn(NEWER_ZIP));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('heading', { name: 'Rollback Campaign' })).not.toBeInTheDocument();

        // A rollback POST would already be recorded — the confirm handler
        // dispatches it synchronously — so no flush is needed to prove zero.
        expect(postCalls(fetchMock)).toHaveLength(0);
        expect(document.querySelector('.campaign-admin .admin-status')).toBeNull();
        expect(sessionStorage.getItem('postRestoreNotice')).toBeNull();
        expect(window.location.reload).not.toHaveBeenCalled();
    });

    it('confirmed row Restore posts the exact filename, hands off the notice, and reloads', async () => {
        const fetchMock = stubFetch();
        renderAdmin();

        fireEvent.click(await waitFor(() => restoreBtn(OLDER_ZIP)));
        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

        const status = await screen.findByText('Rollback complete');
        expect(status.closest('.admin-status')).toHaveClass('admin-status--success');
        const posts = postCalls(fetchMock);
        expect(posts).toHaveLength(1);
        const [url, options] = posts[0];
        expect(url).toBe(ROLLBACK_URL);
        expect(options.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(options.body)).toEqual({ filename: OLDER_ZIP });
        expect(JSON.parse(sessionStorage.getItem('postRestoreNotice'))).toEqual({
            campaign: CAMPAIGN,
            restored: OLDER_ZIP,
        });
        await waitFor(() => expect(window.location.reload).toHaveBeenCalledTimes(1));
    });

    it('surfaces a server rejection without reloading or storing a notice', async () => {
        const fetchMock = stubFetch({ rollback: jsonResponse({ error: 'Snapshot not found' }, false) });
        renderAdmin();

        fireEvent.click(await waitFor(() => restoreBtn(OLDER_ZIP)));
        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

        const status = await screen.findByText('Snapshot not found');
        expect(status.closest('.admin-status')).toHaveClass('admin-status--error');
        expect(postCalls(fetchMock)).toHaveLength(1);
        expect(window.location.reload).not.toHaveBeenCalled();
        expect(sessionStorage.getItem('postRestoreNotice')).toBeNull();
        expect(restoreBtn(OLDER_ZIP)).toBeEnabled();
    });

    it('busy state disables every row button and blocks duplicate restores', async () => {
        const fetchMock = stubFetch({ rollback: neverSettles() });
        renderAdmin();

        fireEvent.click(await waitFor(() => restoreBtn(OLDER_ZIP)));
        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

        expect(await screen.findByText('Rolling back...')).toBeInTheDocument();
        expect(restoreBtn(OLDER_ZIP)).toBeDisabled();
        expect(restoreBtn(NEWER_ZIP)).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Rollback to Snapshot' })).toBeDisabled();
        expect(postCalls(fetchMock)).toHaveLength(1);
    });

    it('toolbar Rollback keeps the legacy body-less POST so the server newest-first lane stays reachable', async () => {
        const fetchMock = stubFetch();
        renderAdmin();

        // Confirm unlocks once the modal's snapshot-list refresh lands; the
        // latest-filename + age copy is pinned in rollback-modal.test.jsx.
        fireEvent.click(screen.getByRole('button', { name: 'Rollback to Snapshot' }));
        const confirmBtn = screen.getByRole('button', { name: 'Confirm' });
        await waitFor(() => expect(confirmBtn).toBeEnabled());
        fireEvent.click(confirmBtn);

        await screen.findByText('Rollback complete');
        const posts = postCalls(fetchMock);
        expect(posts).toHaveLength(1);
        expect(posts[0][0]).toBe(ROLLBACK_URL);
        expect(posts[0][1].body).toBeUndefined();
    });
});