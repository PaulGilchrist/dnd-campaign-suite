// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/**
 * Deferred plan D — ItemDetailsDock token art lane: creature rows (npc/
 * monster) get upload + emoji + Remove art; props/doors never do, and a
 * creature without a campaign name never does (the upload lane would POST to
 * an undefined campaign). Upload posts the FileReader data URL to
 * /token-image and patches the row with the RETURNED campaign-relative
 * imagePath (the row never keeps bytes); a refused upload surfaces the
 * server's error line and patches nothing.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { vi, describe, it, expect, afterEach } from 'vitest';

import ItemDetailsDock from './ItemDetailsDock.jsx';

const item = (over = {}) => ({ id: 'i1', type: 'npc', name: 'Goblin', gridX: 1, gridY: 1, visible: true, ...over });

const renderDock = (it_ = item(), extra = {}) => render(
    <ItemDetailsDock
        item={it_}
        handleDeleteItem={vi.fn()}
        onDismiss={vi.fn()}
        campaignName="test-campaign"
        onPatchItem={vi.fn()}
        {...extra}
    />
);

afterEach(() => {
    cleanup();
    // The upload tests stub fetch + FileReader; never let a stub leak into
    // the next test (or survive a mid-test failure).
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

// jsdom lacks FileReader.readAsDataURL plumbing for real files — stub per test.
const stubReadAsDataURL = (result) => vi.spyOn(FileReader.prototype, 'readAsDataURL')
    .mockImplementation(function () {
        this.onload && this.onload({ target: { result } });
    });

describe('ItemDetailsDock token art (plan D)', () => {
    it.each([
        ['creature npc shows the controls', item(), {}, true],
        ['creature monster shows the controls', item({ type: 'monster' }), {}, true],
        ['barrel prop hides them', item({ type: 'barrel' }), {}, false],
        ['door hides them', item({ type: 'door' }), {}, false],
        ['creature without a campaign name hides them (upload lane would be broken)', item(), { campaignName: undefined }, false],
    ])('token art controls: %s', (_title, it_, extra, visible) => {
        renderDock(it_, extra);
        const controls = screen.queryByText(/Set token art/);
        if (visible) {
            expect(controls).toBeInTheDocument();
        } else {
            expect(controls).not.toBeInTheDocument();
        }
        // Every case here has no art yet — the Remove button must not exist.
        expect(screen.queryByRole('button', { name: /Remove art/ })).not.toBeInTheDocument();
    });

    it('emoji pick patches the row immediately; Remove art clears both fields', () => {
        const onPatchItem = vi.fn();
        renderDock(item({ emoji: '🧙' }), { onPatchItem });
        fireEvent.click(screen.getByRole('button', { name: 'Set 🐉 token art' }));
        expect(onPatchItem).toHaveBeenCalledWith('i1', { emoji: '🐉' });
        fireEvent.click(screen.getByRole('button', { name: /Remove art/ }));
        expect(onPatchItem).toHaveBeenLastCalledWith('i1', { imagePath: undefined, emoji: undefined });
    });

    it('upload: FileReader data URL → POST /token-image → row keeps ONLY the returned imagePath', async () => {
        const onPatchItem = vi.fn();
        const fetchMock = vi.fn(async () => ({
            ok: true, json: async () => ({ imagePath: 'images/token-1.png' }),
        }));
        vi.stubGlobal('fetch', fetchMock);
        stubReadAsDataURL('data:image/png;base64,AA==');
        renderDock(item(), { onPatchItem });
        fireEvent.change(document.querySelector('.item-details-dock-art-row input[type=file]'), {
            target: { files: [new File(['x'], 'gob.png', { type: 'image/png' })] },
        });
        // Exact-args assertion: the patch payload is exactly the returned path —
        // the row never keeps the base64 bytes.
        await waitFor(() => expect(onPatchItem).toHaveBeenCalledWith('i1', { imagePath: 'images/token-1.png' }));
        const [url, opts] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/campaigns/test-campaign/token-image');
        expect(JSON.parse(opts.body)).toMatchObject({ image: 'data:image/png;base64,AA==', imageName: 'gob.png' });
    });

    it('refused upload surfaces the honest error line, patching nothing', async () => {
        const onPatchItem = vi.fn();
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: 'image must be a base64 data URL' }) })));
        stubReadAsDataURL('not-a-data-url');
        renderDock(item(), { onPatchItem });
        fireEvent.change(document.querySelector('.item-details-dock-art-row input[type=file]'), {
            target: { files: [new File(['x'], 'gob.png', { type: 'image/png' })] },
        });
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/image must be a base64 data URL/));
        expect(onPatchItem).not.toHaveBeenCalled();
    });
});