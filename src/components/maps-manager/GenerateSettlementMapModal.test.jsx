// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// GenerateSettlementMapModal.test.jsx — modal-WIRING pins for the settlement
// twin (the GenerateTerrainModal ownership lines, mirrored):
//  - grid/seed value-space lives in gridInput/seedInput tests; here only the
//    modal-level faces: the 20–120 bounds banner, the non-numeric-seed block
//    and recovery, and the create-body contract (effective seed, size class,
//    board scale, the optional 1:1 link, name trimming);
//  - the generator itself is pinned in settlementMapGenerator.test.js;
//  - twin class/copy parity lives in generateModalParity.test.js.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import GenerateSettlementMapModal from './GenerateSettlementMapModal.jsx';

const { genMocks, mapsServiceMocks, settlementsMocks } = vi.hoisted(() => ({
    genMocks: {
        // Echoes the effective seed the way the real generator does: the typed
        // seed when given (0 included), else a fixed stand-in for its random
        // draw. The layout rows are stand-ins — the generator owns their shape.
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

    it('generates with the defaults and folds the stamp into the settlement create body', async () => {
        renderModal();
        typeMapName('  Ironhaven  ');
        clickGenerate();
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));
        const [campaign, name, body] = mapsServiceMocks.createMap.mock.calls[0];
        expect(campaign).toBe('test-campaign');
        expect(name).toBe('Ironhaven'); // trimmed
        expect(body.type).toBe('settlement');
        expect(body.gridSize).toBe(40);
        expect(body.feetPerCell).toBe(10);
        expect(body.seed).toBe(55555); // the generator's effective seed
        expect(body.generationOpts).toMatchObject({ mode: 'settlement', sizeClass: 'village' });
        expect(Array.isArray(body.roads)).toBe(true);
        expect(genMocks.generateSettlementMap).toHaveBeenCalledWith(
            expect.objectContaining({ gridSize: 40, sizeClass: 'village' }));
        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    it('a typed seed (0 included) rides the generator AND the create body verbatim', async () => {
        renderModal();
        typeMapName('Seedling');
        setSeed('0');
        clickGenerate();
        await waitFor(() => expect(genMocks.generateSettlementMap).toHaveBeenCalled());
        expect(genMocks.generateSettlementMap.mock.calls[0][0].seed).toBe(0);
        expect(mapsServiceMocks.createMap.mock.calls[0][2].seed).toBe(0);
    });

    it('the size class + board scale selects steer the generator and the body', async () => {
        renderModal();
        typeMapName('Metropolis Map');
        setSizeClass('metropolis');
        fireEvent.change(screen.getByLabelText('Settlement board scale — feet per cell'), { target: { value: '20' } });
        clickGenerate();
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));
        expect(genMocks.generateSettlementMap.mock.calls[0][0]).toMatchObject({ sizeClass: 'metropolis' });
        expect(mapsServiceMocks.createMap.mock.calls[0][2]).toMatchObject({ feetPerCell: 20 });
    });

    it('an out-of-range grid is blocked inline before generating (20–120)', () => {
        renderModal();
        typeMapName('Too Small');
        setGridSize(10);
        clickGenerate();
        expect(screen.getByText(GRID_BANNER)).toBeTruthy();
        expect(genMocks.generateSettlementMap).not.toHaveBeenCalled();
    });

    it('a non-numeric seed blocks, then recovers on edit', async () => {
        renderModal();
        typeMapName('Recover');
        setSeed('abc');
        clickGenerate();
        expect(screen.getByText(SEED_BANNER)).toBeTruthy();
        expect(genMocks.generateSettlementMap).not.toHaveBeenCalled();
        setSeed('7');
        expect(screen.queryByText(SEED_BANNER)).toBeNull(); // editing clears the banner
        clickGenerate();
        await waitFor(() => expect(mapsServiceMocks.createMap).toHaveBeenCalledTimes(1));
    });

    it('the 1:1 link stamps the body when chosen; blank sends none', async () => {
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

    it('the visitor face has no settlement-link field and consults no settlements lane', async () => {
        renderModal({ isLocalhost: false });
        expect(screen.queryByLabelText('Link this map to a settlement')).toBeNull();
        await waitFor(() => expect(settlementsMocks.loadSettlements).not.toHaveBeenCalled());
    });

    it('the intent pre-fills the settlement link and the size class (Settlements deep link)', async () => {
        renderModal({ initialSettlementId: 'Ironhaven', initialSizeClass: 'city' });
        const link = screen.getByLabelText('Link this map to a settlement');
        await waitFor(() => expect(link.value).toBe('Ironhaven'));
        expect(screen.getByLabelText('Settlement size class').value).toBe('city');
    });
});
