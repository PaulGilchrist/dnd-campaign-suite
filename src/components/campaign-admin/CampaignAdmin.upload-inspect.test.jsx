// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Archive pre-flight of the CampaignAdmin upload lane (backlog
 * 2026-10-28-O: empty/foreign zips accepted silently): choosing a valid
 * .zip must run a read-only POST to /admin/upload-inspect BEFORE the
 * destructive confirm gate opens. A recognised archive releases the busy
 * line and opens the confirm modal; zero recognizable campaign files, a
 * corrupt archive (server 400), a failed request, and an unreadable
 * inspection payload all abort with a visible error status and never reach
 * /admin/upload (fail-closed).
 *
 * Not repeated here (sibling-owned): the confirm modal copy and the
 * confirmed-upload wiring (CampaignAdmin.rollback-upload.test.jsx —
 * stronger, with an encoded campaign name), the Cancel/× input reset and
 * same-file re-pick (CampaignAdmin.upload-cancel.test.jsx), and the
 * endpoint contract (server/routes/campaigns-admin-upload-inspect.test.js).
 *
 * Reuses the mocking conventions of CampaignAdmin.rollback-upload.test.jsx
 * (routed fetch stub, neutral child-console responses).
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';

const adminPath = (campaignName, action) =>
    `/api/campaigns/${encodeURIComponent(campaignName)}/admin/${action}`;

const jsonResponse = (body, ok = true, status = 200) => ({
    ok,
    status,
    headers: { get: () => 'application/json' },
    json: () => Promise.resolve(body),
});
const neverSettles = () => new Promise(() => {});

const RECOGNISED = { entryCount: 3, recognizableCount: 2, recognizable: ['data/', 'Hero.json'] };

/**
 * Routed fetch stub: inspect defaults to a recognising payload, upload to a
 * success (a stray upload POST must still answer sanely instead of falling
 * through). Handlers may be a response object or an Error (rejects).
 */
function stubFetch({ inspect, upload } = {}) {
    const fetchMock = vi.fn((url) => {
        let result;
        if (url.endsWith('/admin/upload-inspect')) {
            result = inspect ?? jsonResponse(RECOGNISED);
        } else if (url.endsWith('/admin/upload')) {
            result = upload ?? jsonResponse({ message: 'Upload complete' });
        } else if (url.endsWith('/admin/snapshots')) {
            result = jsonResponse({ snapshots: [] });
        } else {
            result = jsonResponse({});
        }
        return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

const renderAdmin = () =>
    render(
        <CampaignAdmin
            campaignName={CAMPAIGN}
            theme="dark"
            toggleTheme={vi.fn()}
            onRenameCampaign={vi.fn()}
        />
    );

const fileInput = () => document.querySelector('.admin-upload-label input[type="file"]');

/** Pick a file through the upload control. */
function selectFile(name, type = 'application/zip') {
    const file = new File(['zip-bytes'], name, { type });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    return file;
}

const postCount = (fetchMock, url) =>
    fetchMock.mock.calls.filter(([u, opts]) => u === url && opts?.method === 'POST').length;

beforeEach(() => {
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.stubGlobal('location', { href: 'http://localhost/', reload: vi.fn() });
    sessionStorage.clear();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    sessionStorage.clear();
});

describe('CampaignAdmin - upload archive pre-flight inspection', () => {
    it('a recognised archive: the zip is posted once to upload-inspect as FormData "file", the busy line is released, and the confirm modal opens', async () => {
        const fetchMock = stubFetch();
        renderAdmin();

        const file = selectFile('backup.zip');
        await screen.findByRole('heading', { name: 'Upload Campaign' });

        expect(postCount(fetchMock, adminPath(CAMPAIGN, 'upload-inspect'))).toBe(1);
        const [, options] = fetchMock.mock.calls.find(([u]) => u.endsWith('/admin/upload-inspect'));
        expect(options.body).toBeInstanceOf(FormData);
        expect(options.body.get('file')).toBe(file);
        // The successful check releases its busy line before the modal opens.
        expect(screen.queryByText('Checking archive...')).not.toBeInTheDocument();
    });

    it('shows a "Checking archive..." busy line while the inspection is in flight', async () => {
        stubFetch({ inspect: neverSettles() });
        renderAdmin();

        selectFile('backup.zip');

        const busy = await screen.findByText('Checking archive...');
        expect(busy.closest('.admin-status')).toHaveClass('admin-status--loading');
        expect(screen.queryByRole('heading', { name: 'Upload Campaign' })).not.toBeInTheDocument();
        expect(fileInput()).toBeDisabled();
    });

    // One row per fail-closed branch of inspectUploadArchive — each must
    // surface a visible error status and never reach /admin/upload.
    const ABORT_CASES = [
        {
            name: 'the archive recognises zero campaign files',
            file: 'empty.zip',
            inspect: jsonResponse({ entryCount: 0, recognizableCount: 0, recognizable: [] }),
            statusText: 'No campaign data found in empty.zip — contains 0 recognizable campaign files',
        },
        {
            name: 'the server cannot read it as a zip (HTTP 400)',
            file: 'broken.zip',
            inspect: jsonResponse({ error: 'Could not read the archive — it is not a valid zip file' }, false, 400),
            statusText: 'Upload aborted — Could not read the archive — it is not a valid zip file',
        },
        {
            name: 'the inspection request never reaches the server',
            file: 'backup.zip',
            inspect: new Error('Network down'),
            statusText: 'Upload aborted — could not check the archive (Network down)',
        },
        {
            name: 'the server answers 200 with an unreadable payload',
            file: 'backup.zip',
            inspect: jsonResponse({}),
            statusText: 'Upload aborted — the archive check returned an unreadable response',
        },
    ];

    it.each(ABORT_CASES)(
        'fails closed when $name — visible error status, no modal, no upload POST, input cleared',
        async ({ file, inspect, statusText }) => {
            const fetchMock = stubFetch({ inspect });
            renderAdmin();

            selectFile(file);

            const status = await screen.findByText(statusText);
            expect(status.closest('.admin-status')).toHaveClass('admin-status--error');
            expect(screen.queryByRole('heading', { name: 'Upload Campaign' })).not.toBeInTheDocument();
            expect(fileInput().value).toBe('');
            expect(window.alert).not.toHaveBeenCalled();
            expect(window.location.reload).not.toHaveBeenCalled();
            await waitFor(() => expect(postCount(fetchMock, adminPath(CAMPAIGN, 'upload'))).toBe(0));
        }
    );
});