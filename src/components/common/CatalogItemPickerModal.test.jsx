// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:55:33
// CatalogItemPickerModal — the shared search-and-select door over the two
// item catalogs. Owned HERE (the component face): catalog loading through the
// REAL cached loaders (dataLoader mocked at the module edge), the search box →
// filter wiring, source/category scoping with the source-change category
// reset, the result cap, the pick contract (normalized descriptions, then
// close), the custom/homebrew path (button + Enter idiom, trimmed query),
// exact-match dedupe, the mount focus law, and the stacked-Escape contract
// (AiInstructionModal precedent): Escape inside the picker must answer ONLY
// the picker — a host's window-level Escape lane (PoiLootModal,
// useModalDismiss rescue) may never double-answer, in either the
// focus-inside or the stranded-focus face.
// NOT duplicated here (covered where the logic lives): description
// normalization, chips values, the filter predicate and category options —
// services/items/catalogItems.test.js; the host wiring (pick lands in the
// form, picker-over-modal Escape) — PartyInventory.catalog-picker.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CatalogItemPickerModal from './CatalogItemPickerModal.jsx';
import * as dataLoader from '../../services/ui/dataLoader.js';

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadEquipment: vi.fn(),
    loadMagicItems: vi.fn(),
}));

// Fixtures mirror the on-disk shapes: equipment descriptions as string arrays
// (or absent), magic-item descriptions as HTML, price null = Priceless.
const EQUIPMENT = [
    {
        index: 'hempen-rope',
        name: 'Hempen Rope',
        equipment_category: 'Adventuring Gear',
        cost: { quantity: 1, unit: 'gp' },
        weight: 0.5,
        description: ['Made of hempen or silk.', 'Holds up to 20 lb.'],
    },
    {
        index: 'longsword',
        name: 'Longsword',
        equipment_category: 'Weapons',
        cost: { quantity: 15, unit: 'gp' },
        weight: 2,
    },
];

const MAGIC = [
    {
        index: 'ring_of_protection',
        name: 'Ring of Protection',
        description: '<p>Archives of the past.</p><p>You gain a +1 bonus to AC.</p>',
        rarity: 'rare',
        price: 4000,
        requiresAttunement: true,
        type: 'Ring',
    },
    {
        index: 'ioun-stone',
        name: 'Ioun Stone',
        description: '<p>A stone glows faintly.</p>',
        rarity: 'rare',
        price: null,
        requiresAttunement: false,
        type: 'Wondrous Item',
    },
];

const renderPicker = (props = {}) => {
    const onClose = props.onClose || vi.fn();
    const onPick = props.onPick || vi.fn();
    const utils = render(
        <CatalogItemPickerModal onClose={onClose} onPick={onPick} {...props} />,
    );
    return { ...utils, onClose, onPick };
};

// Await the post-load face (both loaders resolve through useAsyncData).
// findAllByTestId — the unfiltered catalog legitimately renders MANY rows
// sharing the result testid; findByTestId would throw "multiple elements".
const waitForResults = async () => {
    await screen.findAllByTestId('catalog-picker-result');
};

// Rendered text of one row's cells (the row is a user-visible button).
const rowNames = () => screen.getAllByTestId('catalog-picker-result')
    .map(row => row.querySelector('.catalog-picker-result-name').textContent);
const rowChips = (row) => [...row.querySelectorAll('.catalog-picker-chip')]
    .map(chip => chip.textContent);

let hostWindowSpy;
const hostKeyDown = (e) => { if (e.key === 'Escape') hostWindowSpy(); };

beforeEach(() => {
    vi.clearAllMocks();
    dataLoader.loadEquipment.mockResolvedValue(EQUIPMENT);
    dataLoader.loadMagicItems.mockResolvedValue(MAGIC);
    // The host-window witness: stands in for PoiLootModal's window Escape
    // listener / useModalDismiss's window rescue lane.
    hostWindowSpy = vi.fn();
    window.addEventListener('keydown', hostKeyDown);
});

afterEach(() => {
    window.removeEventListener('keydown', hostKeyDown);
});

describe('CatalogItemPickerModal — catalog load & render', () => {
    it('shows the loading face, then the merged name-sorted results with source tags and per-source chips', async () => {
        renderPicker();
        expect(screen.getByText('Loading item catalog…')).toBeTruthy();
        await waitForResults();
        // Merged across both catalogs, sorted by name (buildCatalogEntries law).
        expect(rowNames()).toEqual(['Hempen Rope', 'Ioun Stone', 'Longsword', 'Ring of Protection']);
        const rows = screen.getAllByTestId('catalog-picker-result');
        // Source tag + equipment chips (cost/weight).
        const rope = rows[0];
        expect(rope.querySelector('.catalog-picker-result-source').textContent).toBe('Equipment');
        expect(rowChips(rope)).toEqual(['Adventuring Gear', '1 gp', '0.5 lb']);
        // Source tag + magic chips (type/rarity/attunement/price).
        const ring = rows[3];
        expect(ring.querySelector('.catalog-picker-result-source').textContent).toBe('Magic item');
        expect(rowChips(ring)).toEqual(['Ring', 'rare', 'requires attunement', '4,000 gp']);
    });

    it('the empty faces: an empty catalog and a no-match query both keep the custom path open', async () => {
        dataLoader.loadEquipment.mockResolvedValue([]);
        dataLoader.loadMagicItems.mockResolvedValue([]);
        renderPicker();
        // Empty catalog, no query: the empty face (which doubles as the
        // loader-failure face) still offers search + the custom-add path.
        await waitFor(() => expect(screen.getByTestId('catalog-picker-empty')).toBeTruthy());
        expect(screen.getByTestId('catalog-picker-empty').textContent).toBe('Nothing to show for this filter.');
        const search = screen.getByTestId('catalog-picker-search');
        fireEvent.change(search, { target: { value: 'Goblin Idol' } });
        // A query with no matches: the note names the query, custom path follows.
        expect(screen.getByTestId('catalog-picker-empty').textContent).toBe('No matches found.');
        expect(screen.getByTestId('catalog-picker-custom').textContent).toContain('Goblin Idol');
    });
});

describe('CatalogItemPickerModal — search & scope', () => {
    it('the search box filters the rendered list by case-insensitive name substring', async () => {
        renderPicker();
        await waitForResults();
        fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: 'ROPE' } });
        expect(rowNames()).toEqual(['Hempen Rope']);
    });

    it('the source tabs scope the list, and the category select scopes within it (switching source resets the category)', async () => {
        renderPicker();
        await waitForResults();
        fireEvent.click(screen.getByTestId('catalog-picker-source-equipment'));
        expect(screen.getAllByTestId('catalog-picker-result')).toHaveLength(2);
        expect(screen.queryByText('Ring of Protection')).toBeNull();
        // Category options are source-scoped: only equipment categories remain.
        const category = screen.getByTestId('catalog-picker-category');
        const options = [...category.querySelectorAll('option')].map(o => o.value);
        expect(options).toEqual(['all', 'Adventuring Gear', 'Weapons']);
        fireEvent.change(category, { target: { value: 'Weapons' } });
        expect(rowNames()).toEqual(['Longsword']);
        // Switching source resets the category (option sets differ per scope).
        fireEvent.click(screen.getByTestId('catalog-picker-source-magic'));
        expect(screen.getByTestId('catalog-picker-category').value).toBe('all');
        expect(rowNames()).toEqual(['Ioun Stone', 'Ring of Protection']);
    });

    it('caps the visible results and says so (the overflow note)', async () => {
        const many = Array.from({ length: 60 }, (_, i) => ({
            index: `bulk-${i}`, name: `Bulk Item ${i}`, equipment_category: 'Tools',
        }));
        dataLoader.loadEquipment.mockResolvedValue(many);
        dataLoader.loadMagicItems.mockResolvedValue([]);
        renderPicker();
        await waitForResults();
        expect(screen.getAllByTestId('catalog-picker-result')).toHaveLength(50);
        expect(screen.getByTestId('catalog-picker-overflow').textContent).toContain('50 of 60');
    });
});

describe('CatalogItemPickerModal — pick payloads', () => {
    it('picking a row fires onPick with the normalized description and closes — equipment joined, magic flattened', async () => {
        const { onPick, onClose } = renderPicker();
        await waitForResults();
        // Equipment arm: string-array description joins with blank lines.
        fireEvent.click(screen.getAllByTestId('catalog-picker-result')[0]); // Hempen Rope
        expect(onPick).toHaveBeenCalledWith({
            name: 'Hempen Rope',
            description: 'Made of hempen or silk.\n\nHolds up to 20 lb.',
            source: 'equipment',
        });
        expect(onClose).toHaveBeenCalledTimes(1);
        // Magic arm: HTML description flattens to plain text.
        fireEvent.click(screen.getByTestId('catalog-picker-source-magic'));
        fireEvent.click(screen.getAllByTestId('catalog-picker-result')[1]); // Ring of Protection
        expect(onPick).toHaveBeenCalledWith({
            name: 'Ring of Protection',
            description: 'Archives of the past.\n\nYou gain a +1 bonus to AC.',
            source: 'magic',
        });
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('the custom path: the button click AND the Enter idiom both fire onPick with the trimmed query', async () => {
        const { onPick, onClose } = renderPicker();
        await waitForResults();
        const search = screen.getByTestId('catalog-picker-search');
        fireEvent.change(search, { target: { value: '  Goblin Idol  ' } });
        const custom = screen.getByTestId('catalog-picker-custom');
        expect(custom.textContent).toContain('Goblin Idol');
        fireEvent.click(custom);
        expect(onPick).toHaveBeenCalledWith({
            name: 'Goblin Idol',
            description: '',
            source: 'custom',
        });
        expect(onClose).toHaveBeenCalledTimes(1);
        // Enter idiom: a query with no exact match mints a custom item on Enter.
        fireEvent.change(search, { target: { value: 'QA Lantern' } });
        fireEvent.keyDown(search, { key: 'Enter' });
        expect(onPick).toHaveBeenCalledWith({
            name: 'QA Lantern',
            description: '',
            source: 'custom',
        });
    });

    it('Enter on an EXACT match selects the catalog row instead of minting a duplicate', async () => {
        const { onPick } = renderPicker();
        await waitForResults();
        const search = screen.getByTestId('catalog-picker-search');
        fireEvent.change(search, { target: { value: 'hempen rope' } });
        // Exact match (case-insensitive): the custom button stands down…
        expect(screen.queryByTestId('catalog-picker-custom')).toBeNull();
        fireEvent.keyDown(search, { key: 'Enter' });
        expect(onPick).toHaveBeenCalledWith({
            name: 'Hempen Rope',
            description: 'Made of hempen or silk.\n\nHolds up to 20 lb.',
            source: 'equipment',
        });
    });
});

describe('CatalogItemPickerModal — dismissal & stacked Escape', () => {
    it('the search box takes focus ON MOUNT (focus law — the live-caught double-close pin)', async () => {
        renderPicker();
        await waitForResults();
        // autoFocus alone does not reliably steal focus for a dynamically
        // inserted element (live 2026-12-28: focus stayed on the host's
        // "Browse catalog" button and Escape double-answered — the host's own
        // React lane closed it under the picker). The mount effect must leave
        // focus INSIDE the picker so both stop lanes own the key.
        expect(document.activeElement).toBe(screen.getByTestId('catalog-picker-search'));
    });

    it('the × button closes with zero picks', async () => {
        const { onClose, onPick } = renderPicker();
        await waitForResults();
        fireEvent.click(screen.getByTestId('catalog-picker-close'));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onPick).not.toHaveBeenCalled();
    });

    it('the guard is Escape-only: typing never closes; Escape with focus inside closes exactly once and NEVER reaches the host window lane', async () => {
        const { onClose } = renderPicker();
        await waitForResults();
        const search = screen.getByTestId('catalog-picker-search');
        fireEvent.keyDown(search, { key: 'a' });
        expect(onClose).not.toHaveBeenCalled();
        expect(hostWindowSpy).not.toHaveBeenCalled();
        fireEvent.keyDown(search, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(hostWindowSpy).not.toHaveBeenCalled();
    });

    it('a body-targeted (stranded-focus) Escape also answers ONLY the picker', async () => {
        const { onClose } = renderPicker();
        await waitForResults();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(hostWindowSpy).not.toHaveBeenCalled();
    });

    it('a pure backdrop click closes; a drag that STARTED in the panel does not', async () => {
        const { onClose } = renderPicker();
        await waitForResults();
        const overlay = screen.getByTestId('catalog-picker-modal').parentElement;
        // Drag guard: mousedown inside the panel, click released on the backdrop.
        fireEvent.mouseDown(screen.getByTestId('catalog-picker-search'));
        fireEvent.click(overlay);
        expect(onClose).not.toHaveBeenCalled();
        // Pure backdrop click: mousedown AND click both outside the panel.
        fireEvent.mouseDown(overlay);
        fireEvent.click(overlay);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});