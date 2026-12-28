// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:02:48
// MapsManager.rename-sibling-lock.test.jsx — backlog 2026-11-25 BC: while a
// rename editor is armed on one row, EVERY sibling row is locked — its action
// buttons (Open, Activate/Deactivate, Rename, Description, AI Dress,
// Regenerate, Delete) render disabled with the cause-naming title and the row
// dims (`rename-locked`) while the armed row highlights (`renaming`) with its
// Confirm/Cancel pair live; a stray cross-row click cannot arm a second
// editor. The lock is released by EVERY close lane (Cancel, Escape,
// blur-revert, Confirm-commit) so the sibling rows are fully live again. The
// locked row also cancels a pointer press (defaultPrevented) — live-proved
// race: a click on a disabled button still blurs the armed input, and the
// revert re-render let the click's tail re-arm the sibling — and only while
// armed.
// Trimmed 2026-12-28 from 9 tests to 3: the armed census (was 2), the
// close-lane unlock census as one it.each over the four lanes (was 4), and
// the gesture blocker with its idle baseline (was 2). The idle title-integrity
// legs ride MapsManager.description-tooltip / .regenerate; the per-lane write
// contracts (blur = revert zero-writes, Enter/Confirm commit args, Escape/
// Cancel zero-writes) ride MapsManager.rename-blur-revert / .rename-confirm-
// cancel / .rename-aria-label. Harness mirrors those files.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

const LOCK_TITLE = 'Rename editor open on another row — confirm or cancel that rename first';

vi.mock('../../services/maps/mapsService.js', async (importActual) => ({
    ...await importActual(),
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    deactivateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));

import * as mapsService from '../../services/maps/mapsService.js';

const makeMap = (overrides) => ({
    fileName: 'map1.json',
    name: 'Test Map',
    type: 'indoor',
    isActive: false,
    ...overrides,
});

const twoMaps = () => [
    makeMap({ fileName: 'battle-arena.json', name: 'Battle Arena' }),
    makeMap({ fileName: 'test-map.json', name: 'Test Map', generationOpts: { mode: 'bsp', seed: 7, gridSize: 40, density: 0.8 } }),
];

const rowOf = (name) => screen.getByText(name).closest('li');

/** The armed row's <li>: while armed the row's name span is REPLACED by the
 *  editor input (no text node to match), so locate through the input itself. */
const armedRow = () => screen.getByPlaceholderText('Rename to…').closest('li');

/** Every action button in a row's action strip (the sibling census). */
const actionButtonsOf = (name) =>
    Array.from(rowOf(name).querySelectorAll('.maps-manager-item-actions button'));

describe('MapsManager — sibling rows lock while a rename editor is armed', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: twoMaps() });
        mapsService.renameMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    const mount = async () => {
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Battle Arena')).toBeInTheDocument());
    };

    const armRename = async (name = 'Battle Arena') => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: `Rename "${name}"` }));
        return screen.getByPlaceholderText('Rename to…');
    };

    it('while armed: every sibling action button is disabled with the cause title and a stray cross-row click cannot arm a second editor; the armed row keeps its live Confirm/Cancel and the rows carry the state classes', async () => {
        await armRename('Battle Arena');

        // Sibling census: every action button dead with the cause-naming title.
        const buttons = actionButtonsOf('Test Map');
        expect(buttons.length).toBeGreaterThanOrEqual(6); // Open/Activate/Rename/Description/AI Dress/Regenerate/Delete
        for (const b of buttons) {
            expect(b.disabled).toBe(true);
            expect(b.getAttribute('title')).toBe(LOCK_TITLE);
        }

        // The armed row keeps its Confirm/Cancel pair live (no lock title).
        const confirm = screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' });
        const cancel = screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' });
        expect(confirm.disabled).toBe(false);
        expect(cancel.disabled).toBe(false);
        expect(confirm.getAttribute('title')).not.toBe(LOCK_TITLE);
        expect(cancel.getAttribute('title')).not.toBe(LOCK_TITLE);

        // Row state classes: the armed row is highlighted, the sibling dimmed.
        expect(armedRow().className).toContain('renaming');
        expect(armedRow().className).not.toContain('rename-locked');
        expect(rowOf('Test Map').className).toContain('rename-locked');
        expect(rowOf('Test Map').className).not.toContain('renaming');

        // A stray click on the locked sibling Rename arms NOTHING: the armed
        // editor stays mounted on its own row and no second input exists.
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Test Map"' }));
        expect(screen.queryAllByPlaceholderText('Rename to…')).toHaveLength(1);
        // The one input still lives on the originally-armed row: the row that
        // carries the `renaming` class is the sibling of the untouched row.
        expect(armedRow()).not.toBe(rowOf('Test Map'));
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it.each([
        ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' }))],
        ['Escape', (input) => fireEvent.keyDown(input, { key: 'Escape' })],
        ['blur-revert', (input) => fireEvent.blur(input)],
        ['Confirm-commit', () => fireEvent.click(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' }))],
    ])('closing via %s releases the lock: every sibling button is live again and the sibling row can arm its own editor', async (_lane, close) => {
        const input = await armRename('Battle Arena');
        // A pending value rides every lane: the lock must not survive (and,
        // for blur, the value must not block the revert) regardless of what
        // was typed. The lanes' WRITE contracts (blur = revert zero-writes,
        // Confirm commit args, Escape/Cancel zero-writes) are pinned by
        // MapsManager.rename-blur-revert / .rename-confirm-cancel /
        // .rename-aria-label — this census is only about the lock release.
        fireEvent.change(input, { target: { value: 'Renamed Arena' } });
        close(input);

        await waitFor(() => expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument());

        // Sibling census released: every action button live, no cause title.
        for (const b of actionButtonsOf('Test Map')) {
            expect(b.disabled).toBe(false);
            expect(b.getAttribute('title')).not.toBe(LOCK_TITLE);
        }
        // Row state classes cleared on both rows.
        expect(rowOf('Test Map').className).not.toContain('rename-locked');
        expect(rowOf('Battle Arena').className).not.toContain('renaming');

        // The lock is FULLY released: the sibling row arms its own editor,
        // prefilled with its own name, and only that one editor exists.
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Test Map"' }));
        expect(screen.getByPlaceholderText('Rename to…')).toHaveValue('Test Map');
        expect(screen.queryAllByPlaceholderText('Rename to…')).toHaveLength(1);
        // The one input lives on the sibling row (its own name span is
        // replaced by the editor, so anchor against the OTHER row's text).
        expect(armedRow()).not.toBe(rowOf('Battle Arena'));
    });

    it('a pointer press on a locked sibling row is cancelled (defaultPrevented) so it cannot blur-and-rearm mid-gesture — and idle rows take the pointer normally', async () => {
        await mount();

        // Idle baseline: the sibling row's buttons are live and a pointer
        // press is NOT cancelled — the lock (and its gesture blocker) is not
        // always-on.
        const idleSibling = screen.getByRole('button', { name: 'Rename "Test Map"' });
        expect(idleSibling.disabled).toBe(false);
        const idleDown = new Event('pointerdown', { bubbles: true, cancelable: true });
        idleSibling.dispatchEvent(idleDown);
        expect(idleDown.defaultPrevented).toBe(false);

        // Arm the sibling row's editor, then press on the locked row.
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));

        // Real-browser race (live-proved 2026-11-25): clicking a DISABLED
        // button still blurs the armed input; the revert re-renders the row
        // ENABLED and the click tail re-arms it. The locked row's
        // onPointerDown preventDefault cancels the whole gesture before the
        // blur can start it (Chrome dispatches pointer events even to
        // disabled controls, so this is the one lane that sees the press).
        const lockedSibling = screen.getByRole('button', { name: 'Rename "Test Map"' });
        const down = new Event('pointerdown', { bubbles: true, cancelable: true });
        lockedSibling.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);

        const up = new Event('pointerup', { bubbles: true, cancelable: true });
        lockedSibling.dispatchEvent(up);
        expect(up.defaultPrevented).toBe(false);

        // No press = no blur = the armed editor (and its value) survives.
        expect(screen.queryAllByPlaceholderText('Rename to…')).toHaveLength(1);
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });
});