// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Regression lock for bug-admin-upload-cancel-keeps-file-selection: dismissing
 * the "Upload Campaign" confirmation modal (Cancel or the × close) must reset
 * the file input, so re-choosing the SAME file fires a fresh change event
 * (the native picker sends none while value/files are unchanged) instead of
 * looking like a dead button. The reset is scoped to the Upload gate by
 * title: dismissing a DIFFERENT confirm modal (the per-row Rollback lane)
 * must leave the status line untouched.
 *
 * Not repeated here (sibling coverage): the confirmed-upload face (the
 * upload-inspect sibling's recognised lane + rollback-upload.test.jsx's
 * OUTCOMES matrix), the non-zip/oversize rejection lanes, the pre-flight
 * inspection lanes, and the shared modal's generic dismissal legs. The close
 * handler's status clear gets no separate pin: the pre-flight check releases
 * the status line before the modal opens, so a cancel-time clear is not
 * observable through the UI.
 *
 * Reuses the mocking conventions of CampaignAdmin.rollback-upload.test.jsx
 * (routed fetch stub, neutral child-console responses).
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';
const SNAPSHOT = {
    filename: 'test-campaign-2026-10-10T12-34-56-789.zip',
    size: 1024,
    timestamp: '2026-10-10T12:34:56.789Z',
};

const adminPath = (campaignName, action) =>
    `/api/campaigns/${encodeURIComponent(campaignName)}/admin/${action}`;

const jsonResponse = (body, ok = true, { status = 200, contentType = 'application/json' } = {}) => ({
    ok,
    status,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? contentType : null) },
    json: () => Promise.resolve(body),
});

function stubFetch({ upload, inspect, snapshots } = {}) {
    const fetchMock = vi.fn((url) => {
        let result;
        if (url.endsWith('/admin/upload-inspect')) {
            // Default: the archive sniff recognises the file (rejection lanes
            // live in CampaignAdmin.upload-inspect.test.jsx).
            result = inspect ?? jsonResponse({ entryCount: 2, recognizableCount: 2, recognizable: ['data/', 'Hero.json'] });
        } else if (url.endsWith('/admin/upload')) {
            result = upload ?? jsonResponse({ message: 'Upload complete' });
        } else if (url.endsWith('/admin/snapshots')) {
            result = jsonResponse({ snapshots: snapshots ?? [] });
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

/** Pick a file through the upload control and return it. */
function selectFile(name, type = 'application/zip') {
    const file = new File(['zip-bytes'], name, { type });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    return file;
}

const clickModalButton = (name) =>
    fireEvent.click(screen.getByRole('button', { name }));

/**
 * Pick a zip the default inspect stub recognises and wait for the pre-flight
 * sniff to resolve — the confirm modal only opens after inspection passes.
 */
async function selectRecognisedZip(name = 'garbage.zip') {
    const file = new File(['zip-bytes'], name, { type: 'application/zip' });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    await screen.findByRole('heading', { name: 'Upload Campaign' });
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

describe('CampaignAdmin - Upload cancel resets the file selection', () => {
    it.each([
        { way: 'Cancel', dismiss: () => clickModalButton('Cancel') },
        { way: 'the × close', dismiss: ({ container }) => fireEvent.click(container.querySelector('.ct-modal-header .ct-modal-close')) },
    ])('dismissing via $way resets the input so re-picking the SAME file re-opens the modal, and nothing is uploaded', async ({ dismiss }) => {
        const fetchMock = stubFetch();
        const { container } = renderAdmin();

        await selectRecognisedZip('garbage.zip');
        // jsdom's fireEvent.change populates files but not the fakepath value.
        expect(fileInput().files).toHaveLength(1);

        dismiss({ container });

        expect(screen.queryByRole('heading', { name: 'Upload Campaign' })).not.toBeInTheDocument();
        // The whole bug: the cancelled file used to persist in the input, so
        // re-choosing the SAME file fired no change event (dead button).
        expect(fileInput().value).toBe('');
        expect(fileInput().files).toHaveLength(0);

        // The lane is re-runnable after a dismiss: the same pick re-opens the gate.
        await selectRecognisedZip('garbage.zip');
        expect(screen.getByRole('heading', { name: 'Upload Campaign' })).toBeInTheDocument();

        // Dismissing never confirms: zero upload POSTs across the whole sequence.
        await waitFor(() => expect(postCount(fetchMock, adminPath(CAMPAIGN, 'upload'))).toBe(0));
    });

    it('dismissing a DIFFERENT confirm modal (per-row Rollback) leaves the upload error status untouched — the input reset is scoped to the Upload gate by title', async () => {
        stubFetch({ snapshots: [SNAPSHOT] });
        renderAdmin();

        // A rejected non-zip pick leaves the error line up (the input clears
        // itself on that early-return path).
        selectFile('notes.txt', 'text/plain');
        expect(screen.getByText('Please select a .zip file')).toBeInTheDocument();

        // The per-row Restore lane opens the SAME shared ConfirmModal under a
        // different title; its dismiss must not run the Upload gate's reset.
        const restoreBtn = await waitFor(() =>
            screen.getByRole('button', { name: `Restore "${SNAPSHOT.filename}"` })
        );
        fireEvent.click(restoreBtn);
        expect(screen.getByRole('heading', { name: 'Rollback Campaign' })).toBeInTheDocument();

        clickModalButton('Cancel');

        expect(screen.queryByRole('heading', { name: 'Rollback Campaign' })).not.toBeInTheDocument();
        expect(screen.getByText('Please select a .zip file')).toBeInTheDocument();
    });
});