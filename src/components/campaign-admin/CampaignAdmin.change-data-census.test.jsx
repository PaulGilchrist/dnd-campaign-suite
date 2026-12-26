// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Change-Data Census section of CampaignAdmin (backlog 2026-11-17 CD): the
 * Admin panel surfaces top-level change-data keys the server does NOT
 * recognize (phantom buckets from the blindly-accepting wildcard lane).
 * Locks the rendered faces: the mount fetch contract + honest "none" (empty
 * store), the all-known key-count face, the phantom list (key name +
 * type/summary + flagged-face count copy), every fail-visible error trigger
 * (transport reject, declined response, OK-but-unusable body), the re-census
 * after Clear Change Data, and the section's own Refresh control (backlog
 * 2026-11-17 EG: the census only fetched on mount, so a phantom landing
 * while the view stayed mounted left the face silently stale).
 * Classification itself is server-side and pinned in
 * server/routes/campaigns-admin-change-data-census.test.js — the known-key
 * filtering is structurally unbreakable client-side (the response only ever
 * carries unknownKeys), so it is not re-proven here.
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const CENSUS_URL = `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/admin/change-data-census`;

const jsonResponse = (body, ok = true) => ({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(body),
});

// `census` is either a fetch response object or an Error (transport reject).
// Everything else the component fetches on mount (snapshots list, starter-seed
// probe) gets neutral OK JSON.
function stubFetchWithCensus(census) {
    const fetchMock = vi.fn((url) => {
        if (url.endsWith('/admin/snapshots')) {
            return Promise.resolve(jsonResponse({ snapshots: [] }));
        }
        if (url.endsWith('/admin/change-data-census')) {
            return census instanceof Error ? Promise.reject(census) : Promise.resolve(census);
        }
        return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

const createDefaultProps = (overrides = {}) => ({
    campaignName: CAMPAIGN,
    theme: 'dark',
    toggleTheme: vi.fn(),
    onRenameCampaign: vi.fn(),
    ...overrides,
});

beforeEach(() => {
    // QA backlog 2026-11-24: the wipe trio rides the shared role="dialog"
    // tier — a native confirm firing here is a regression.
    vi.spyOn(window, 'confirm').mockImplementation(() => {
        throw new Error('native window.confirm fired on an admin data-wipe path');
    });
    vi.stubGlobal('location', { href: 'http://localhost/', reload: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('CampaignAdmin - change-data census', () => {
    it('fetches the census lane on mount and renders the empty-store none face', async () => {
        const fetchMock = stubFetchWithCensus(jsonResponse({ totalKeys: 0, unknownKeys: [] }));
        const { container } = render(<CampaignAdmin {...createDefaultProps()} />);

        const none = await screen.findByText('No unknown top-level keys — change data is empty.');
        expect(fetchMock).toHaveBeenCalledWith(CENSUS_URL);
        expect(none).toHaveAttribute('role', 'status');
        // The census error face never leaks into the panel's status strip,
        // and the none face renders zero phantom rows.
        expect(container.querySelector('.campaign-admin .admin-status--error')).toBeNull();
        expect(container.querySelectorAll('.admin-snapshot-row')).toHaveLength(0);
    });

    it('all-known store names the key count on the none face', async () => {
        stubFetchWithCensus(jsonResponse({ totalKeys: 3, unknownKeys: [] }));
        render(<CampaignAdmin {...createDefaultProps()} />);

        expect(await screen.findByText('No unknown top-level keys — all 3 keys recognized.')).toBeInTheDocument();
    });

    it('lists each unknown key with type, summary, and the flagged-face count copy', async () => {
        stubFetchWithCensus(jsonResponse({
            totalKeys: 3,
            unknownKeys: [
                { key: 'inventory', type: 'object', summary: '2 keys: campaign, items' },
            ],
        }));
        const { container } = render(<CampaignAdmin {...createDefaultProps()} />);

        const row = await waitFor(() => {
            const row = container.querySelector('.admin-snapshot-row');
            if (!row) throw new Error('census row not rendered yet');
            return row;
        });
        expect(row.querySelector('.admin-snapshot-name').textContent).toContain('inventory');
        expect(row.querySelector('.admin-snapshot-meta').textContent).toBe('object · 2 keys: campaign, items');
        // Exactly one row per unknown key — no duplicates, no filler rows.
        expect(container.querySelectorAll('.admin-snapshot-row')).toHaveLength(1);
        expect(screen.getByText(/1 of 3 top-level keys not recognized/)).toBeInTheDocument();
    });

    // Fail-visible law (mirrors the snapshots lane): every census failure —
    // transport reject, declined response, or well-OK-but-unusable body —
    // must land on the error face with one console.error diagnostic, never
    // a crash or a silently blank section.
    it.each([
        ['a transport reject', new Error('boom'), 'boom'],
        ['a non-OK response', jsonResponse({ error: 'Server declined' }, false), 'Server declined'],
        ['an OK response with an unusable body', jsonResponse({ surprise: 'shape' }), 200],
    ])('renders the error face without throwing on %s', async (_label, census, logged) => {
        stubFetchWithCensus(census);
        render(<CampaignAdmin {...createDefaultProps()} />);

        const face = await screen.findByText('Could not load the change-data census from the server.');
        expect(face).toHaveAttribute('role', 'status');
        expect(console.error).toHaveBeenCalledWith('Failed to load change-data census:', logged);
    });

    it('re-censuses after Clear Change Data succeeds (phantom swept -> none face)', async () => {
        const phantom = { totalKeys: 1, unknownKeys: [{ key: 'inventory', type: 'object', summary: '2 keys: campaign, items' }] };
        let censusCall = 0;
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (url.endsWith('/admin/snapshots')) return Promise.resolve(jsonResponse({ snapshots: [] }));
            if (url.endsWith('/admin/change-data-census')) {
                censusCall += 1;
                return Promise.resolve(jsonResponse(censusCall === 1 ? phantom : { totalKeys: 0, unknownKeys: [] }));
            }
            return Promise.resolve(jsonResponse({ message: 'Change data cleared' }));
        }));
        render(<CampaignAdmin {...createDefaultProps()} />);

        await screen.findByText('inventory');

        fireEvent.click(screen.getByRole('button', { name: 'Clear Change Data' }));
        const wipeDialog = screen.getByRole('dialog', { name: 'Clear Change Data' });
        fireEvent.click(within(wipeDialog).getByRole('button', { name: 'Yes, Clear Change Data' }));
        await screen.findByText('Change data cleared');

        expect(await screen.findByText('No unknown top-level keys — change data is empty.')).toBeInTheDocument();
        expect(censusCall).toBe(2);
    });

    // The census section owns its refresh affordance (the Snapshots/Backup
    // lanes never re-fetched it — mount-only fetch let a phantom key land
    // while the mounted panel kept claiming "all N recognized", EG law).
    it('Refresh control re-fetches the census without a view swap: flagged -> clean', async () => {
        const clean = { totalKeys: 3, unknownKeys: [] };
        const phantom = {
            totalKeys: 4,
            unknownKeys: [{ key: 'eg-census-probe', type: 'object', summary: '1 key: leaked' }],
        };
        let censusCall = 0;
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (url.endsWith('/admin/snapshots')) return Promise.resolve(jsonResponse({ snapshots: [] }));
            if (url.endsWith('/admin/change-data-census')) {
                censusCall += 1;
                return Promise.resolve(jsonResponse(censusCall === 2 ? phantom : clean));
            }
            return Promise.resolve(jsonResponse({}));
        }));
        const { container } = render(<CampaignAdmin {...createDefaultProps()} />);

        const section = screen.getByRole('heading', { level: 3, name: 'Change-Data Census' }).closest('.admin-section');
        // One Refresh per census face position — this one lives IN the census
        // section header, not the adjacent audit lane.
        const refresh = within(section).getByRole('button', { name: 'Refresh' });

        expect(await within(section).findByText('No unknown top-level keys — all 3 keys recognized.')).toBeInTheDocument();

        // Phantom lands server-side -> press Refresh.
        fireEvent.click(refresh);
        // Transient loading note while the re-fetch is in flight: plain copy,
        // never a live region (rendering-idle contract shape).
        const loading = within(section).getByText('Loading change-data census…');
        expect(loading).not.toHaveAttribute('role');
        expect(within(section).queryByRole('status')).toBeNull();

        // Flagged face: N of M copy + .fa-ghost row, and (known live law) the
        // flagged face carries NO role=status.
        expect(await within(section).findByText(/1 of 4 top-level keys not recognized/)).toBeInTheDocument();
        const ghostRow = container.querySelector('.admin-snapshot-row');
        expect(ghostRow.querySelector('.fa-ghost')).toBeInTheDocument();
        expect(ghostRow.textContent).toContain('eg-census-probe');
        expect(ghostRow.textContent).toContain('object · 1 key: leaked');
        expect(within(section).queryByRole('status')).toBeNull();

        // Probe deleted server-side -> press Refresh again, clean face returns
        // byte-consistently (and the none face carries role=status again).
        fireEvent.click(refresh);
        const none = await within(section).findByText('No unknown top-level keys — all 3 keys recognized.');
        expect(none).toHaveAttribute('role', 'status');
        expect(censusCall).toBe(3);
        expect(container.querySelectorAll('.fa-ghost')).toHaveLength(0);
    });
});