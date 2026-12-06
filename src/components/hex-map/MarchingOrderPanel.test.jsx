// @maintained-by-ai 2026-11-28
// Lanes owned here: the panel's prop-driven ordering surface only — exact
// dispatch payloads, ranks, leader promotion, add/remove, and the insert-
// before picker. Token-face cosmetics live in MarchingOrderPanel.cosmetics
// .test.jsx; the server-first party-travel marchingOrder lane (visitor-
// writable all-tab) is pinned end-to-end by HexMap.travel-toggle-adoption
// .test.jsx and hooks/useMapLoader.travelState.test.js — nothing here
// restates it. No clocks; rows/pickers are plain divs (no roles), so only
// structure-only queries use classes; controls go by accessible name.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import MarchingOrderPanel from './MarchingOrderPanel.jsx';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';

const characters = [
    { name: 'Alice', imagePath: '/alice.png' },
    { name: 'Bob', imagePath: null },
    { name: 'Charlie', imagePath: '/charlie.png' },
];
const fullRoster = [...characters, { name: 'Dana', imagePath: null }];

// Controlled harness: captures every exact resolved setMarchingOrder payload
// and keeps the rendered roster in sync (the panel is fully prop-driven).
function renderPanel({ initialOrder = ['Alice', 'Bob'], roster = characters, campaignName } = {}) {
    const onClose = vi.fn();
    const writes = [];
    let current = initialOrder;
    let rerender;
    const setMarchingOrder = vi.fn(update => {
        current = typeof update === 'function' ? update(current) : update;
        writes.push(current);
        rerender(ui(current));
    });
    const ui = (order) => (
        <MarchingOrderPanel
            marchingOrder={order}
            setMarchingOrder={setMarchingOrder}
            characters={roster}
            onClose={onClose}
            campaignName={campaignName}
        />
    );
    const utils = render(ui(current));
    rerender = utils.rerender;
    return { ...utils, writes, onClose, setMarchingOrder, lastWrite: () => writes[writes.length - 1] };
}

describe('MarchingOrderPanel', () => {
    // Leak-free: the identity row reads the shared runtime store; clear every
    // owner this file can ever render so no test can inherit a stored row.
    beforeEach(() => {
        for (const owner of ['Alice', 'Bob', 'Charlie', 'Dana', 'Ghost', 'campaign']) {
            getStore(owner).clear();
        }
    });

    const namesIn = container => [...container.querySelectorAll('.marching-order-name')].map(el => el.textContent);
    const ranksIn = container => [...container.querySelectorAll('.marching-order-rank')].map(el => el.textContent);
    const leaderName = container => container.querySelector('.marching-order-leader .marching-order-name')?.textContent ?? null;
    const addButtons = container => [...container.querySelectorAll('.marching-order-add-btn')].map(el => el.textContent);
    // Rows are plain divs with no role; controls inside are buttons named by
    // their row-differentiated aria-label (`Move up <Name>` idiom — the title
    // attribute stays the short generic tooltip), so locate the row by its
    // name text and query by accessible role/composed name.
    const rowControl = (container, name, controlName) => {
        const row = [...container.querySelectorAll('.marching-order-row')]
            .find(r => within(r).queryByText(name));
        return within(row).getByRole('button', { name: `${controlName} ${name}` });
    };
    // queryAllBy (not getAllBy): the exhausted-roster arm asserts zero toggles.
    const insertToggles = container => within(container).queryAllByRole('button', { name: /^Insert before .+/ });
    const pickerLists = container => [...container.querySelectorAll('.marching-order-insert-list')];
    const pickerButtons = container => pickerLists(container).flatMap(l => [...l.querySelectorAll('.marching-order-insert-btn')].map(el => el.textContent));
    const listFaces = container => [...container.querySelector('.marching-order-list').children]
        .map(el => el.className.includes('insert-list') ? 'picker' : el.querySelector('.marching-order-name')?.textContent);

    it('renders the titled panel and fires onClose exactly once without touching the order', () => {
        const { onClose, setMarchingOrder } = renderPanel();
        expect(screen.getByText('Marching Order')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Close marching order'));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(setMarchingOrder).not.toHaveBeenCalled();
    });

    it('every row button carries a row-differentiated aria-label embedding the character name, titles intact, unique panel-wide', () => {
        const { container } = renderPanel({ initialOrder: ['Alice', 'Bob'], roster: fullRoster });
        // The four actions per row: short generic title tooltip preserved,
        // accessible name is the verb + row character (app-wide idiom).
        const ROW_ACTIONS = [
            ['Insert before', 'Insert before'],
            ['Move up', 'Move up'],
            ['Move down', 'Move down'],
            ['Remove from order', 'Remove from order'],
        ];
        for (const name of ['Alice', 'Bob']) {
            for (const [title, verb] of ROW_ACTIONS) {
                const label = `${verb} ${name}`;
                const btn = rowControl(container, name, verb);
                expect(btn).toHaveAttribute('aria-label', label);
                expect(btn).toHaveAttribute('title', title);
                // Unique across the whole panel: exactly one button per label.
                expect(within(container).getAllByRole('button', { name: label })).toHaveLength(1);
            }
        }
        // No anonymous (title-only) duplicates of the four verbs remain.
        for (const [, verb] of ROW_ACTIONS) {
            expect(within(container).queryAllByRole('button', { name: verb })).toHaveLength(0);
        }
    });

    it('renders rows in exact order with contiguous ranks, exactly one leader mark, images and initials — tolerating stale names', () => {
        const { container } = renderPanel({ initialOrder: ['Alice', 'Bob', 'Ghost'] });
        expect(namesIn(container)).toEqual(['Alice', 'Bob', 'Ghost']);
        expect(ranksIn(container)).toEqual(['1', '2', '3']);
        expect(container.querySelectorAll('.marching-order-leader')).toHaveLength(1);
        expect(leaderName(container)).toBe('Alice');
        const img = container.querySelector('.marching-order-img');
        expect(img).toHaveAttribute('src', '/alice.png');
        expect(img).toHaveAttribute('alt', 'Alice');
        // Bob (no image) and the stale 'Ghost' (no roster entry at all) both
        // fall back to initials — the panel never drops or crashes on stale names.
        expect([...container.querySelectorAll('.marching-order-initial')].map(el => el.textContent)).toEqual(['B', 'G']);
    });

    it('empty order shows the honest message and full roster; tail adds append to the end, offer only missing characters, and the section hides once everyone is placed', () => {
        const { container, lastWrite, setMarchingOrder } = renderPanel({ initialOrder: [] });
        expect(screen.getByText('No characters assigned to march order.')).toBeInTheDocument();
        expect(namesIn(container)).toEqual([]);
        expect(addButtons(container)).toEqual(['+ Alice', '+ Bob', '+ Charlie']);

        fireEvent.click(screen.getByText('+ Alice'));
        expect(setMarchingOrder).toHaveBeenCalledTimes(1);
        expect(lastWrite()).toEqual(['Alice']);
        expect(screen.queryByText('No characters assigned to march order.')).not.toBeInTheDocument();
        expect(addButtons(container)).toEqual(['+ Bob', '+ Charlie']);

        fireEvent.click(screen.getByText('+ Bob'));
        fireEvent.click(screen.getByText('+ Charlie'));
        expect(lastWrite()).toEqual(['Alice', 'Bob', 'Charlie']);
        expect(namesIn(container)).toEqual(['Alice', 'Bob', 'Charlie']);
        expect(container.querySelector('.marching-order-add-section')).not.toBeInTheDocument();
    });

    it('move up and move down emit exact swapped payloads once each and re-rank; ends are disabled', () => {
        const { container, lastWrite, setMarchingOrder } = renderPanel({ initialOrder: ['Alice', 'Bob', 'Charlie'] });
        expect(rowControl(container, 'Alice', 'Move up')).toBeDisabled();
        expect(rowControl(container, 'Charlie', 'Move down')).toBeDisabled();

        fireEvent.click(rowControl(container, 'Bob', 'Move up'));
        expect(setMarchingOrder).toHaveBeenCalledTimes(1);
        expect(lastWrite()).toEqual(['Bob', 'Alice', 'Charlie']);
        expect(namesIn(container)).toEqual(['Bob', 'Alice', 'Charlie']);
        expect(leaderName(container)).toBe('Bob');

        fireEvent.click(rowControl(container, 'Alice', 'Move down'));
        expect(setMarchingOrder).toHaveBeenCalledTimes(2);
        expect(lastWrite()).toEqual(['Bob', 'Charlie', 'Alice']);
        expect(namesIn(container)).toEqual(['Bob', 'Charlie', 'Alice']);
        expect(ranksIn(container)).toEqual(['1', '2', '3']);
        expect(leaderName(container)).toBe('Bob');
    });

    it('remove emits the exact filtered payload, promotes the next leader, and re-offers the character', () => {
        const { container, lastWrite, setMarchingOrder } = renderPanel();
        fireEvent.click(rowControl(container, 'Alice', 'Remove from order'));
        // Remove dispatches a functional updater — the harness resolves it, so
        // this pins both the exact filter result and the updater contract.
        expect(setMarchingOrder).toHaveBeenCalledTimes(1);
        expect(lastWrite()).toEqual(['Bob']);
        expect(namesIn(container)).toEqual(['Bob']);
        expect(ranksIn(container)).toEqual(['1']);
        expect(leaderName(container)).toBe('Bob');
        expect(screen.getByText('+ Alice')).toBeInTheDocument();
    });

    it('resolves image paths: campaign-relative gets prefixed, absolute URLs stay untouched', () => {
        const { container } = renderPanel({
            roster: [
                { name: 'Alice', imagePath: 'alice.png' },
                { name: 'Bob', imagePath: 'https://example.com/bob.png' },
            ],
            campaignName: 'SummerCampaign',
        });
        const srcs = [...container.querySelectorAll('.marching-order-img')].map(el => el.getAttribute('src'));
        expect(srcs).toEqual(['campaigns/SummerCampaign/alice.png', 'https://example.com/bob.png']);
    });

    it('insert-before toggles arm every row while characters are available, keep exactly one picker open, and vanish when the roster is exhausted', () => {
        const { container } = renderPanel({ initialOrder: ['Alice', 'Bob'], roster: fullRoster });
        expect(insertToggles(container)).toHaveLength(2);

        fireEvent.click(rowControl(container, 'Alice', 'Insert before'));
        expect(listFaces(container)).toEqual(['picker', 'Alice', 'Bob']);

        fireEvent.click(rowControl(container, 'Bob', 'Insert before'));
        expect(listFaces(container)).toEqual(['Alice', 'picker', 'Bob']);

        fireEvent.click(rowControl(container, 'Bob', 'Insert before'));
        expect(pickerLists(container)).toHaveLength(0);

        // Non-vacuity for the exhausted arm: an armed render above showed two
        // toggles, so zero below is the gate closing, not a control missing.
        const full = renderPanel({ initialOrder: ['Alice', 'Bob', 'Charlie'] });
        expect(insertToggles(full.container)).toHaveLength(0);
        expect(full.container.querySelector('.marching-order-insert-list')).not.toBeInTheDocument();
    });

    it('insert-before splices the pick into the exact slot: keeps the leader at row > 0, promotes at row 0, closes the picker, and drains every offer', () => {
        const { container, lastWrite, setMarchingOrder } = renderPanel({ initialOrder: ['Alice', 'Bob'], roster: fullRoster });

        fireEvent.click(rowControl(container, 'Bob', 'Insert before'));
        expect(listFaces(container)).toEqual(['Alice', 'picker', 'Bob']);
        expect(pickerButtons(container)).toEqual(['+ Charlie', '+ Dana']);

        fireEvent.click(within(pickerLists(container)[0]).getByText('+ Charlie'));
        expect(setMarchingOrder).toHaveBeenCalledTimes(1);
        expect(lastWrite()).toEqual(['Alice', 'Charlie', 'Bob']);
        expect(namesIn(container)).toEqual(['Alice', 'Charlie', 'Bob']);
        expect(ranksIn(container)).toEqual(['1', '2', '3']);
        expect(leaderName(container)).toBe('Alice');
        expect(pickerLists(container)).toHaveLength(0);
        expect(addButtons(container)).toEqual(['+ Dana']);

        fireEvent.click(rowControl(container, 'Alice', 'Insert before'));
        expect(listFaces(container)).toEqual(['picker', 'Alice', 'Charlie', 'Bob']);
        fireEvent.click(within(pickerLists(container)[0]).getByText('+ Dana'));
        expect(setMarchingOrder).toHaveBeenCalledTimes(2);
        expect(lastWrite()).toEqual(['Dana', 'Alice', 'Charlie', 'Bob']);
        expect(leaderName(container)).toBe('Dana');
        // Exhausted roster: the picks can never be offered again anywhere.
        expect(container.querySelector('.marching-order-add-section')).not.toBeInTheDocument();
        expect(insertToggles(container)).toHaveLength(0);
    });

    it('every mutator (move up, move down, remove) closes the open picker and keeps its payload exact', () => {
        const { container, lastWrite } = renderPanel({ initialOrder: ['Alice', 'Bob'] });

        fireEvent.click(rowControl(container, 'Bob', 'Insert before'));
        fireEvent.click(rowControl(container, 'Bob', 'Move up'));
        expect(lastWrite()).toEqual(['Bob', 'Alice']);
        expect(pickerLists(container)).toHaveLength(0);

        fireEvent.click(rowControl(container, 'Alice', 'Insert before'));
        fireEvent.click(rowControl(container, 'Bob', 'Move down'));
        expect(lastWrite()).toEqual(['Alice', 'Bob']);
        expect(pickerLists(container)).toHaveLength(0);

        fireEvent.click(rowControl(container, 'Bob', 'Insert before'));
        fireEvent.click(rowControl(container, 'Alice', 'Remove from order'));
        expect(lastWrite()).toEqual(['Bob']);
        expect(pickerLists(container)).toHaveLength(0);
    });
});
