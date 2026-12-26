// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import PolymorphSelectionModal, { filterBeastSpeeds } from './PolymorphSelectionModal.jsx';
import { getClassFeatures } from '../../../services/character/classFeatures.js';
import {
    WOLF, CROCODILE, EAGLE, RAT, GIANT_SPIDER, GHAST,
    diskMonster, assertDiskRows, SHARED_MONSTER_PINS,
    WALK_ONLY, WALK_OR_SWIM, WALK_SWIM_FLY,
    findBeastItem, speedTextOf,
} from './PolymorphSelectionModal.test-utils.js';

// Core lane: loading, error branch, list filtering/sorting, search, selection,
// confirm/cancel, CLA-391 load-effect dep stability, and the filterBeastSpeeds
// limitation contract.
// Customization props (title/actionLabel), allowAnyCreature / object_into_creature
// modes and CR display live in PolymorphSelectionModal.features.test.jsx.
//
// Fixtures are shared with the features lane via PolymorphSelectionModal.test-utils.js
// (extraction per ledger pass #150 rec: mockMonsters copy-pasted and drifted):
// REAL disk rows (public/data/monsters.json and the druid rows of
// public/data/classes.json) with drift-throws — the previous hand-copied
// mockMonsters had drifted speeds (numbers instead of the disk's "40 ft."
// strings) per the bug ledger. Lane-distinctive rows (Panther/Brown Bear/
// Badger/Quipper) and their pins stay local below. classFeatures is NOT mocked here:
// real getClassFeatures on disk-derived druid levels yields the authoritative
// limitation strings (classRules.js:124-128; same vocabulary in
// classRules2024.js:293). The strings are prose where the clause before "only"
// enumerates ALLOWED modes and "(no ...)" enumerates FORBIDDEN ones —
// 'walk only (no swim or fly)' must NOT surface swim/climb/burrow
// (the old limitations.includes('fly'/'swim') gate did, pass #150).

// Lane-distinctive disk rows (the shared six come from test-utils).
const PANTHER = diskMonster('Panther');
const BROWN_BEAR = diskMonster('Brown Bear');
const BADGER = diskMonster('Badger');
// Swim-only beast (NO walk on disk) — the no-walk exclusion branch of
// filterCreatureList (a beast whose allowed speeds lack walk never lists).
// No lane fixture carried it before; the exact-list toEqual below is the
// discriminator: without the walk gate, CR-0 Quipper would surface.
const QUIPPER = diskMonster('Quipper');

// Drift-throw: pin the exact disk bytes the assertions below depend on —
// shared rows via SHARED_MONSTER_PINS, lane-distinctive rows here.
assertDiskRows(SHARED_MONSTER_PINS);
assertDiskRows({
    panther: { speed: { walk: '50 ft.', fly: '', swim: '', climb: '40 ft.', burrow: '', other: [] }, challenge_rating: '0.25', type: 'Beast' },
    'brown bear': { speed: { walk: '40 ft.', climb: '30 ft.' }, challenge_rating: '1', type: 'Beast' },
    badger: { speed: { walk: '20 ft.', burrow: '5 ft.' }, challenge_rating: '0', type: 'Beast' },
    quipper: { speed: { swim: '40 ft.' }, challenge_rating: '0', type: 'beast' },
});

const mockMonsters = [WOLF, PANTHER, CROCODILE, EAGLE, RAT, GIANT_SPIDER, BROWN_BEAR, BADGER, QUIPPER, GHAST];

vi.mock('../../../services/ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(async () => mockMonsters),
}));

// Authoritative limitation contract, derived from REAL disk rows through the real
// rules engine, with drift-throws if the prose grammar ever changes.
const diskDruid = (JSON.parse(readFileSync('public/data/classes.json', 'utf8')).results
    || JSON.parse(readFileSync('public/data/classes.json', 'utf8'))).find(c => c.index === 'druid');
if (!diskDruid) throw new Error('Fixture drift: druid class no longer exists in public/data/classes.json');

function diskLimitationsAt(level) {
    return getClassFeatures({ rules: '5e', level, class: { name: 'Druid', class_levels: diskDruid.class_levels } })?.wildShapeLimitations;
}

// Drift-throw pinning of the imported limitation vocabulary: the real engine
// must still emit exactly the shared literals at these druid levels.
for (const [actual, expected] of [
    [diskLimitationsAt(2), WALK_ONLY],
    [diskLimitationsAt(4), WALK_OR_SWIM],
    [diskLimitationsAt(8), WALK_SWIM_FLY],
]) {
    if (actual !== expected) {
        throw new Error(`Limitation contract drift: expected '${expected}' from disk druid levels, got '${actual}' - re-verify classRules.js getDruidFeatures prose against the filterBeastSpeeds parser`);
    }
}

const baseProps = {
    playerStats: { rules: '5e', level: 2, class: { name: 'Druid', class_levels: diskDruid.class_levels } },
    maxCR: 1,
    campaignName: 'test-campaign',
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
};

// Mirrors the wild_shape_select caller (CharSheet.modals.jsx) which omits
// excludeTypes and maxCR — the fresh `[]` default in the effect deps used to
// refire loadBeasts every render (infinite loop, tab crash, CLA-391).
const druidStats2024 = {
    rules: '2024',
    level: 20,
    class: { name: 'Druid', class_levels: [{ level: 20, beast_max_cr: 1, wild_shape: 4 }] },
};

function getBeastItems() {
    return Array.from(document.querySelectorAll('.wild-shape-beast-item'));
}

function beastNameOf(item) {
    const clone = item.querySelector('.wild-shape-beast-name').cloneNode(true);
    clone.querySelector('.wild-shape-beast-cr')?.remove();
    return clone.textContent.replace(/\s+/g, ' ').trim();
}

function getBeastNames() {
    return getBeastItems().map(beastNameOf);
}

// findBeastItem/speedTextOf come from test-utils (shared with features lane).

function getSelectedItemNames() {
    return Array.from(document.querySelectorAll('.wild-shape-beast-item.selected')).map(beastNameOf);
}

// Full expected list under baseProps (CR<=1), shared by the list test and the
// search-restore assertion — one pin of the CR/type filter + CR-then-name sort.
// Quipper (CR 0, swim-only) is ABSENT: the no-walk exclusion gate drops it.
const EXPECTED_BEAST_ORDER = [
    'Badger', 'Eagle', 'Rat', 'Panther', 'Wolf', 'Crocodile', 'Brown Bear', 'Giant Spider',
];

function waitForBeastsLoaded() {
    return waitFor(() => {
        expect(document.querySelectorAll('.wild-shape-beast-item').length).toBeGreaterThan(0);
    });
}

describe('filterBeastSpeeds (limitation polarity)', () => {
    it('honors the allow/forbid clauses at every limitation level, with the no-speeds and no-limitations guards', () => {
        // Walk-only: swim/climb/fly/burrow excluded. Wolf is the
        // permitted-speeds-retained case; the others carry the exclusions (the
        // old gate surfaced Wolf's fabricated swim speed from a drifted fixture).
        expect(filterBeastSpeeds(WOLF.speed, WALK_ONLY)).toEqual({ walk: '40 ft.' });
        expect(filterBeastSpeeds(CROCODILE.speed, WALK_ONLY)).toEqual({ walk: '20 ft.' });
        expect(filterBeastSpeeds(PANTHER.speed, WALK_ONLY)).toEqual({ walk: '50 ft.' });
        expect(filterBeastSpeeds(EAGLE.speed, WALK_ONLY)).toEqual({ walk: '10 ft.' });
        expect(filterBeastSpeeds(BADGER.speed, WALK_ONLY)).toEqual({ walk: '20 ft.' });

        // Walk-or-swim: positive-polarity carrier (kills an inverted-polarity
        // mutant) and the own-keyword gate — climb/burrow used to ride hasSwim,
        // so Giant Spider showed Climb and Badger showed Burrow here.
        expect(filterBeastSpeeds(CROCODILE.speed, WALK_OR_SWIM)).toEqual({ walk: '20 ft.', swim: '30 ft.' });
        expect(filterBeastSpeeds(GIANT_SPIDER.speed, WALK_OR_SWIM)).toEqual({ walk: '30 ft.' });
        expect(filterBeastSpeeds(BADGER.speed, WALK_OR_SWIM)).toEqual({ walk: '20 ft.' });
        expect(filterBeastSpeeds(EAGLE.speed, WALK_OR_SWIM)).toEqual({ walk: '10 ft.' });

        // Post-Fly-talent prose has no "only"/"no" clause: every real
        // (non-empty) speed is kept, including climb; empty-string modes from
        // disk stay filtered out.
        expect(filterBeastSpeeds(EAGLE.speed, WALK_SWIM_FLY)).toEqual({ walk: '10 ft.', fly: '60 ft.' });
        expect(filterBeastSpeeds(CROCODILE.speed, WALK_SWIM_FLY)).toEqual({ walk: '20 ft.', swim: '30 ft.' });
        expect(filterBeastSpeeds(PANTHER.speed, WALK_SWIM_FLY)).toEqual({ walk: '50 ft.', climb: '40 ft.' });

        // Guard/pass-through edges: no speeds -> {} (never fabricates), no
        // limitations -> the speeds object untouched.
        expect(filterBeastSpeeds(undefined, WALK_ONLY)).toEqual({});
        expect(filterBeastSpeeds(CROCODILE.speed, null)).toEqual(CROCODILE.speed);
    });
});

describe('PolymorphSelectionModal (core)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows a loading message and no list while creature data is in flight', async () => {
        const { loadMonsters } = await import('../../../services/ui/dataLoader.js');
        loadMonsters.mockImplementationOnce(() => new Promise(() => { /* never resolves */ }));

        render(<PolymorphSelectionModal {...baseProps} />);

        expect(screen.getByText('Loading available creatures...')).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Search beasts...')).not.toBeInTheDocument();
    });

    it('shows the error message with only a Close action, which cancels without confirming', async () => {
        const { loadMonsters } = await import('../../../services/ui/dataLoader.js');
        loadMonsters.mockRejectedValueOnce(new Error('Network error'));
        // Silence the component's intentional error-state console.error.
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

        render(<PolymorphSelectionModal {...baseProps} />);

        try {
            expect(await screen.findByText('Failed to load creature data.')).toBeInTheDocument();
            expect(screen.queryByPlaceholderText('Search beasts...')).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Close' }));
            expect(baseProps.onCancel).toHaveBeenCalledTimes(1);
            expect(baseProps.onConfirm).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // One mount, one set of props: the list/sort/copy face and the row-speed
    // face share this execution path, so they live in a single test.
    it('lists CR<=1 beasts sorted by CR then name, byte-pins the walk-only Movement panel, and renders only walk speeds on every row', async () => {
        render(<PolymorphSelectionModal {...baseProps} />);
        await waitForBeastsLoaded();

        expect(screen.getByText('Choose a beast form (CR 1 or lower)')).toBeInTheDocument();
        // Type filter (no Ghast), CR filter and no-walk filter in one exact-list
        // assertion, plus CR-then-name sort order. Every disk beast has a walk
        // speed, so Eagle (CR 0) and Badger (CR 0) legitimately remain listed —
        // with their forbidden extra modes hidden (speed asserts below).
        expect(getBeastNames()).toEqual(EXPECTED_BEAST_ORDER);

        // Exact bytes of the whole info line: the <strong> carries the label,
        // the div's textContent is "Movement: <prose>".
        expect(screen.getByText('Movement:').closest('.wild-shape-info').textContent)
            .toBe(`Movement: ${WALK_ONLY}`);

        // Exact rendered speed lists: no swim/climb/fly/burrow may surface under
        // 'walk only (no swim or fly)' (pass #150 polarity defect).
        expect(speedTextOf('Wolf')).toBe('Walk 40 ft.');
        expect(speedTextOf('Crocodile')).toBe('Walk 20 ft.');
        expect(speedTextOf('Panther')).toBe('Walk 50 ft.');
        expect(speedTextOf('Eagle')).toBe('Walk 10 ft.');
        expect(speedTextOf('Badger')).toBe('Walk 20 ft.');
        expect(speedTextOf('Giant Spider')).toBe('Walk 30 ft.');
        expect(speedTextOf('Brown Bear')).toBe('Walk 40 ft.');
        for (const span of Array.from(document.querySelectorAll('.wild-shape-beast-stats span'))) {
            expect(span.textContent).not.toMatch(/Swim|Climb|Fly|Burrow/);
        }
    });

    it('honors the maxCR prop when listing beasts', async () => {
        render(<PolymorphSelectionModal {...baseProps} maxCR={0} />);
        await waitForBeastsLoaded();

        expect(screen.getByText('Choose a beast form (CR 0 or lower)')).toBeInTheDocument();
        expect(getBeastNames()).toEqual(['Badger', 'Eagle', 'Rat']);
    });

    it('search filters by name case-insensitively, shows no-results copy, and restores on clear', async () => {
        render(<PolymorphSelectionModal {...baseProps} />);
        await waitForBeastsLoaded();

        const input = screen.getByPlaceholderText('Search beasts...');

        fireEvent.change(input, { target: { value: 'cro' } });
        await waitFor(() => {
            expect(getBeastNames()).toEqual(['Crocodile']);
        });

        fireEvent.change(input, { target: { value: 'WOLF' } });
        await waitFor(() => {
            expect(getBeastNames()).toEqual(['Wolf']);
        });

        // Exact beast-mode no-results branch of computeListCopy (the
        // creature-mode branches are pinned by the features lane); the
        // listbox/rows also un-render (plain list container + <p>).
        fireEvent.change(input, { target: { value: 'xyznonexistent' } });
        await waitFor(() => {
            expect(screen.getByText('No beasts match your Wild Shape limitations.')).toBeInTheDocument();
            expect(document.querySelectorAll('.wild-shape-beast-item')).toHaveLength(0);
        });

        fireEvent.change(input, { target: { value: '' } });
        await waitFor(() => {
            expect(getBeastNames()).toEqual(EXPECTED_BEAST_ORDER);
        });
    });

    it('single-selects a beast (switchable), and confirms once with the chosen beast', async () => {
        render(<PolymorphSelectionModal {...baseProps} />);
        await waitForBeastsLoaded();

        const confirmBtn = screen.getByRole('button', { name: 'Wild Shape' });
        expect(confirmBtn).toBeDisabled();

        fireEvent.click(findBeastItem('Wolf'));
        await waitFor(() => expect(confirmBtn).toBeEnabled());
        expect(getSelectedItemNames()).toEqual(['Wolf']);

        // Selection switches and stays single
        fireEvent.click(findBeastItem('Brown Bear'));
        await waitFor(() => expect(getSelectedItemNames()).toEqual(['Brown Bear']));

        fireEvent.click(findBeastItem('Wolf'));
        fireEvent.click(confirmBtn);

        expect(baseProps.onConfirm).toHaveBeenCalledTimes(1);
        expect(baseProps.onConfirm.mock.calls[0][0]).toMatchObject({ index: 'wolf', name: 'Wolf' });
    });

    it('calls onCancel from the Cancel button and the Escape key', async () => {
        render(<PolymorphSelectionModal {...baseProps} />);
        await waitForBeastsLoaded();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(baseProps.onCancel).toHaveBeenCalledTimes(1);

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(baseProps.onCancel).toHaveBeenCalledTimes(2);
    });

    // ── Committed latch during dispatch (fixpass#532 B2 polymorph family, the
    // ShieldBashChoiceModal fixpass#481 / #511 / #519 / #521 / #524 idiom):
    // confirm dispatches onConfirm, and ALL FOUR hosts (CharSheet.modals.jsx
    // wild_shape_select / polymorph_select / shapechange_select /
    // true_polymorph_select) setPopupHtml(null) FIRST then fire-and-forget the
    // handler — the same-tick window between the click and React's unmount
    // flush leaves the modal rendered and unlatched, so a double-press re-fires
    // the dispatch (double form activation / double use spend + log rows). The
    // latch HOLDS: the unmount-first host leaves no settle observable from this
    // instance to release against (component comment carries the full #519
    // per-member reject assessment).
    describe('Committed latch during dispatch', () => {
        it('same-tick double-press on the confirm button dispatches once, commits both footer faces inert, and holds', async () => {
            render(<PolymorphSelectionModal {...baseProps} />);
            await waitForBeastsLoaded();

            fireEvent.click(findBeastItem('Wolf'));
            await waitFor(() => expect(screen.getByRole('button', { name: 'Wild Shape' })).toBeEnabled());

            // Same-tick double-press: both clicks dispatch BEFORE React can re-render
            // the committed state — the ref latch is the only guard in this window.
            // Mutant-discriminating against a disabled-attribute-only fix: without
            // the ref guard the second click re-dispatches (times(2)).
            act(() => {
                const confirmBtn = screen.getByRole('button', { name: 'Wild Shape' });
                confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(baseProps.onConfirm).toHaveBeenCalledTimes(1);
            expect(baseProps.onConfirm.mock.calls[0][0]).toMatchObject({ index: 'wolf', name: 'Wolf' });

            // Committed face: both footer faces inert for the whole pending window
            // plus the family committed-note (the selection list stays — the host
            // owns the unmount).
            expect(screen.getByRole('button', { name: 'Wild Shape' })).toBeDisabled();
            expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // User-face re-click during the pending window — still no second
            // dispatch, and the held latch survives the flush (the host unmount
            // is outside this island): the committed face is the terminal truth.
            fireEvent.click(screen.getByRole('button', { name: 'Wild Shape' }));
            expect(baseProps.onConfirm).toHaveBeenCalledTimes(1);
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();
        });
    });

    // One guard (the joined excludeTypes key in the effect deps), two caller
    // prop-shapes — both exercised in a single test.
    it('loads monsters exactly once across rerenders, whether excludeTypes is defaulted or passed inline (CLA-391)', async () => {
        const { loadMonsters } = await import('../../../services/ui/dataLoader.js');
        const renderModal = (props) => (
            <PolymorphSelectionModal
                playerStats={druidStats2024}
                campaignName="test-campaign"
                onConfirm={vi.fn()}
                onCancel={vi.fn()}
                {...props}
            />
        );

        // Shape 1: mirrors the wild_shape_select caller (CharSheet.modals.jsx)
        // which omits excludeTypes and maxCR — the fresh `[]` default in the
        // effect deps used to refire loadBeasts every render (loop -> crash).
        const { rerender } = render(renderModal());
        await waitForBeastsLoaded();
        rerender(renderModal());
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(loadMonsters).toHaveBeenCalledTimes(1);

        // Shape 2: inline non-empty array — a new identity per render must stay
        // dep-stable by VALUE, not identity.
        vi.clearAllMocks(); // mockClear only: the async implementation survives
        const inline = { maxCR: 1, excludeTypes: ['undead'] };
        const { rerender: rerenderInline } = render(renderModal(inline));
        await waitForBeastsLoaded();
        rerenderInline(renderModal(inline));
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(loadMonsters).toHaveBeenCalledTimes(1);
    });
});
