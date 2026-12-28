// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// GenerateSettlementMapModal.test.jsx — modal-WIRING pins for the settlement
// twin (the GenerateTerrainModal ownership lines, mirrored):
//  - grid/seed value-space lives in gridInput/seedInput tests; here only the
//    modal-level faces: the 20–120 bounds banner, the non-numeric-seed block
//    and recovery, and the create-body contract as ONE row table (the terrain
//    twin's single-contract shape): effective seed, grid knob, size class,
//    board scale, name trimming, the generated-layout fold, and the blank
//    1:1 link's unbound shape;
//  - the generator itself is pinned in settlementMapGenerator.test.js;
//  - twin class/copy parity lives in generateModalParity.test.js;
//  - the Settlements deep-link pre-fill is pinned end-to-end in
//    MapsManager.settlement-intent.test.jsx (stronger: real parent wiring +
//    intent consumption) — deliberately not duplicated here;
//  - the error leg (generator throw → inline banner, modal stays open, the
//    busy flag resets) mirrors the terrain twin's error table.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import GenerateSettlementMapModal from './GenerateSettlementMapModal.jsx';

const { genMocks, mapsServiceMocks, settlementsMocks } = vi.hoisted(() => ({
    genMocks: {
        // Echoes the effective seed the way the generator's law intends: the
        // typed seed when given (0 included), else a fixed stand-in for the
        // generator's own random draw (the modal normalizes a blank field —
        // { seed: null } → undefined — at the handoff, so the null never
        // reaches the generator; the generator's absent-seed branch is pinned
        // in settlementMapGenerator.test.js). The layout rows are stand-ins —
        // the generator owns their shape.
        generateSettlementMap: vi.fn((opts) => Promise.resolve({
            roads: [{ id: 'r1', cells: ['1,1', '2,1'], width: 2, surface: 'cobble' }],
            buildings: [],
            seed: opts?.seed ?? 55555,
            generationOpts: { mode: 'settlement', seed: opts?.seed ?? 55555, sizeClass: opts?.sizeClass, gridSize: opts?.gridSize },
        })),
    },
    mapsServiceMocks: { createMap: vi.fn().mockResolvedValue({}) },
    settlementsMocks: { loadSettlements: vi.fn() },
}));

vi.mock('../../services/maps/settlementMapGenerator.js', () => genMocks);
vi.mock('../../services/maps/mapsService.js', () => mapsServiceMocks);
vi.mock('../../services/campaign/settlementsService.js', () => settlementsMocks);

const typeMapName = (name) =>
    fireEvent.change(screen.getByLabelText(/Map Name/), { target: { value: name } });
const setGridSize = (value) =>
    fireEvent.change(screen.getByLabelText(/Grid Size/), { target: { value } });
const setSeed = (value) =>
    fireEvent.change(screen.getByLabelText(/Seed/), { target: { value } });
const setSizeClass = (value) =>
    fireEvent.change(screen.getByLabelText('Settlement size class'), { target: { value } });
const setFeetPerCell = (value) =>
    fireEvent.change(screen.getByLabelText('Settlement board scale — feet per cell'), { target: { value } });
const clickGenerate = () => fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

const GRID_BANNER = 'Grid size must be between 20 and 120';
const SEED_BANNER = 'Seed must be a whole number';

describe('GenerateSettlementMapModal', () => {
    let props;

    beforeEach(() => {
        vi.clearAllMocks();
        settlementsMocks.loadSettlements.mockResolvedValue({
            settlements: [{ name: 'Ironhaven' }, { name: 'Neverwinter' }],
        });
        props = {
            campaignName: 'test-campaign',
            initialMapName: '',
            isLocalhost: true,
            onClose: vi.fn(),
            onMapCreated: vi.fn(),
        };
    });

    const renderModal = (overrides = {}) =>
        render(<GenerateSettlementMapModal {...props} {...overrides} />);

    // Render, set only the knobs the row exercises (the rest stay at the
    // modal's defaults), and generate.
    const generateWith = ({ name = 'Test', gridSize, seed, sizeClass, feetPerCell } = {}) => {
        renderModal();
        typeMapName(name);
        if (gridSize !== undefined) setGridSize(gridSize);
        if (seed !== undefined) setSeed(seed);
        if (sizeClass !== undefined) setSizeClass(sizeClass);
        if (feetPerCell !== undefined) setFeetPerCell(feetPerCell);
        clickGenerate();
    };

    // The create-body row table (the terrain twin's single-contract shape):
    // the generator receives exactly the modal's three knobs — the typed seed
    // verbatim (0 included); a blank field parses to { seed: null } and
    // normalizes to undefined at the handoff (the terrain-twin law), so the
    // generator draws its own random seed. The body folds the generator's
    // EFFECTIVE seed, its layout rows and generationOpts, the trimmed name,
    // and the blank link's unbound shape. Success notifies and closes exactly
    // once.
    it.each([
        ['untouched defaults', {}, { name: 'Test', gridSize: 40, feetPerCell: 10, sizeClass: 'village', genSeed: undefined, docSeed: 55555 }],
        ['the typed name trimmed', { name: '  Ironhaven  ' }, { name: 'Ironhaven', gridSize: 40, feetPerCell: 10, sizeClass: 'village', genSeed: undefined, docSeed: 55555 }],
        ['the maximum grid boundary 120 passes unclamped', { gridSize: '120' }, { name: 'Test', gridSize: 120, feetPerCell: 10, sizeClass: 'village', genSeed: undefined, docSeed: 55555 }],
        ['a typed seed 0 is honoured, not dropped', { seed: '0' }, { name: 'Test', gridSize: 40, feetPerCell: 10, sizeClass: 'village', genSeed: 0, docSeed: 0 }],
        ['the size class + board scale steer the knobs', { sizeClass: 'metropolis', feetPerCell: '20' }, { name: 'Test', gridSize: 40, feetPerCell: 20, sizeClass: 'metropolis', genSeed: undefined, docSeed: 55555 }],
    ])('passes %s through to the generator and the settlement create body', async (_label, inputs, expected) => {
        generateWith(inputs);
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));

        expect(genMocks.generateSettlementMap).toHaveBeenCalledWith({
            gridSize: expected.gridSize,
            seed: expected.genSeed,
            sizeClass: expected.sizeClass,
        });

        const [campaign, name, body] = mapsServiceMocks.createMap.mock.calls[0];
        expect(campaign).toBe('test-campaign');
        expect(name).toBe(expected.name);
        const genResult = await genMocks.generateSettlementMap.mock.results[0].value;
        expect(body).toMatchObject({
            type: 'settlement',
            gridSize: expected.gridSize,
            feetPerCell: expected.feetPerCell,
            seed: expected.docSeed,
            roads: genResult.roads,
            buildings: genResult.buildings,
            generationOpts: genResult.generationOpts,
        });
        // The blank 1:1 link ships unbound.
        expect(body.settlementId).toBeUndefined();

        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    // The settlement grid bounds (20–120 — the config clamp law) block inline
    // BEFORE generating; the value-space itself is gridInput.test.js's, this
    // row samples the modal wiring and THIS modal's bounds copy.
    it('an out-of-range grid is blocked inline before generating (20–120)', () => {
        renderModal();
        typeMapName('Too Small');
        setGridSize(10);
        clickGenerate();
        expect(screen.getByText(GRID_BANNER)).toBeInTheDocument();
        expect(genMocks.generateSettlementMap).not.toHaveBeenCalled();
        expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
    });

    // A non-numeric seed is refused inline, never silently randomized; the
    // banner clears on edit and a fixed seed then generates — the recovery
    // face shared by both gates.
    it('a non-numeric seed blocks, then recovers on edit', async () => {
        renderModal();
        typeMapName('Recover');
        setSeed('abc');
        clickGenerate();
        expect(screen.getByText(SEED_BANNER)).toBeInTheDocument();
        expect(genMocks.generateSettlementMap).not.toHaveBeenCalled();
        expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
        setSeed('7');
        expect(screen.queryByText(SEED_BANNER)).not.toBeInTheDocument(); // editing clears the banner
        clickGenerate();
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));
    });

    // The chosen link stamps the body; the blank link's unbound shape is the
    // row table's `settlementId` undefined pin above.
    it('the chosen settlement link stamps the create body', async () => {
        renderModal();
        typeMapName('Linked Town');
        const link = screen.getByLabelText('Link this map to a settlement');
        // The options ride the async settlements lane — wait for them before
        // changing the select (a change to a not-yet-mounted option is lost).
        await waitFor(() => expect(link.querySelector('option[value="Ironhaven"]')).toBeTruthy());
        fireEvent.change(link, { target: { value: 'Ironhaven' } });
        clickGenerate();
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));
        expect(mapsServiceMocks.createMap.mock.calls[0][2].settlementId).toBe('Ironhaven');
    });

    // The settlements lane is consulted ONLY for the GM (the create-form's
    // dropdown gate, mirrored): a visitor tab sees no link field at all, and
    // the effect's gate is its first synchronous statement — after render
    // there is nothing left to flush.
    it('the visitor face has no settlement-link field and consults no settlements lane', () => {
        renderModal({ isLocalhost: false });
        expect(screen.queryByLabelText('Link this map to a settlement')).toBeNull();
        expect(settlementsMocks.loadSettlements).not.toHaveBeenCalled();
    });

    // One try/catch wraps both failure sites: a generator throw surfaces the
    // message inline, keeps the modal open, and the busy flag resets so a
    // retry can succeed (Generate re-enabled). The message-less row pins the
    // 'Failed to generate settlement' fallback — an empty message is falsy in
    // JSX, so without the fallback NO banner would render.
    it.each([
        ['the generator throws', () => genMocks.generateSettlementMap.mockImplementationOnce(() => { throw new Error('Boom'); }), 'Boom'],
        ['the error has no message', () => genMocks.generateSettlementMap.mockImplementationOnce(() => { throw new Error(); }), 'Failed to generate settlement'],
    ])('shows the error inline and stays usable when %s', async (_label, arrange, message) => {
        arrange();
        generateWith();

        expect(await screen.findByText(message)).toBeInTheDocument();
        expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
        expect(props.onMapCreated).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Generate' })).toBeEnabled();
    });
});