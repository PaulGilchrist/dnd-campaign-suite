// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:05:31
// GenerateTerrainModal.test.jsx — modal-WIRING pins for the terrain twin.
// Ownership lines (2026-12-13 maintenance, mirroring GenerateDungeonModal):
//  - grid/seed value-space is pinned in gridInput.test.js / seedInput.test.js;
//    these tests only sample the modal-level faces: the 30–150 bounds copy in
//    the block banner, the blank-field (Number('') === 0) nuance, and one
//    non-numeric-seed block-and-recover row — proving the modal's block wiring.
//  - the body-targeted Escape rescue lane and once-only firing are pinned in
//    useModalDismiss.escape-body-focus.test.jsx; here we only prove THIS modal
//    attaches the handlers and feeds `disabled: generating` into them.
//  - twin class/copy parity (seed placeholder, shared tokens) lives in
//    generateModalParity.test.js.
//  - the create-body row table is the single contract for the effective-
//    options document: untouched defaults, typed grid+seed, name trimming,
//    BOTH unclamped boundaries (the 10 floor — lowered from 30 so a map can
//    start small, plan map-resize.md — and the 150 ceiling), and seed "0"
//    fidelity.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import GenerateTerrainModal from './GenerateTerrainModal.jsx';

const { terrainMocks, mapsServiceMocks } = vi.hoisted(() => ({
  terrainMocks: {
    // Echoes the effective seed the way the real generator now does: the
    // typed seed when given (0 included), else a fixed stand-in for the
    // generator's internal random draw.
    generateHexTerrain: vi.fn((opts) => ({ terrain: {}, seed: opts?.seed ?? 98765 })),
  },
  mapsServiceMocks: {
    createMap: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../../services/maps/hexTerrainGenerator.js', () => terrainMocks);
vi.mock('../../services/maps/mapsService.js', () => mapsServiceMocks);

// ---------------------------------------------------------------------------
// Interaction helpers (label-scoped: field copy like the shared seed
// placeholder is not this file's contract to pin)
// ---------------------------------------------------------------------------
const typeMapName = (name) =>
  fireEvent.change(screen.getByLabelText(/Map Name/), { target: { value: name } });

const setGridSize = (value) =>
  fireEvent.change(screen.getByLabelText(/Grid Size/), { target: { value } });

const setSeed = (value) =>
  fireEvent.change(screen.getByLabelText(/Seed/), { target: { value } });

const clickGenerate = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Generate' }));

const getGenerateButton = () =>
  screen.getByRole('button', { name: 'Generate' });

const GRID_BANNER = 'Grid size must be between 10 and 150';
const SEED_BANNER = 'Seed must be a whole number';

describe('GenerateTerrainModal', () => {
  let props;

  beforeEach(() => {
    vi.clearAllMocks();
    props = {
      campaignName: 'test-campaign',
      initialMapName: '',
      onClose: vi.fn(),
      onMapCreated: vi.fn(),
    };
  });

  // Render, fill the form (defaults leave fields untouched), and generate.
  const generateWith = ({ name = 'Test', gridSize, seed } = {}) => {
    render(<GenerateTerrainModal {...props} />);
    typeMapName(name);
    if (gridSize !== undefined) setGridSize(gridSize);
    if (seed !== undefined) setSeed(seed);
    clickGenerate();
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  describe('rendering', () => {
    // Slim smoke: the fields, buttons and default grid (30) are all exercised
    // by the behavioural tests below, so only the identity surfaces no other
    // test touches are pinned here. The static note copy is not a contract
    // worth pinning.
    it('renders the title and pre-fills the map name from initialMapName', () => {
      render(<GenerateTerrainModal {...props} initialMapName="My Terrain" />);
      expect(screen.getByRole('heading', { name: 'Generate Terrain Map' })).toBeInTheDocument();
      expect(screen.getByLabelText(/Map Name/)).toHaveValue('My Terrain');
    });

    it('updates the hex count hint with the grid size (default 30 → 780 total)', () => {
      render(<GenerateTerrainModal {...props} />);
      expect(screen.getByText(/780 hexes/)).toBeInTheDocument();
      setGridSize('50');
      expect(screen.getByText(/2150 hexes/)).toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // F11 family law (Item 7): shared useModalDismiss Escape/backdrop close.
  // Lane mechanics live in the hook's own tests — this proves THIS modal
  // attaches the handlers. The busy-state half of the wiring (`disabled:
  // generating` feeding the hook) is pinned with the rest of the generating-
  // state contract in "generation flow" below.
  // -------------------------------------------------------------------------
  describe('dismissal wiring (useModalDismiss lane)', () => {
    it('Cancel, a pure backdrop click and Escape close; a panel click does not; nothing creates a map', () => {
      render(<GenerateTerrainModal {...props} />);
      const panel = document.querySelector('.maps-manager-modal');
      const overlay = panel.closest('.maps-manager-modal-overlay');

      // A click that starts inside the panel must never dismiss.
      fireEvent.mouseDown(panel);
      fireEvent.click(panel);
      expect(props.onClose).not.toHaveBeenCalled();

      // A mousedown+click fully on the backdrop dismisses.
      fireEvent.mouseDown(overlay);
      fireEvent.click(overlay);
      expect(props.onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(props.onClose).toHaveBeenCalledTimes(2);

      fireEvent.keyDown(overlay, { key: 'Escape' });
      expect(props.onClose).toHaveBeenCalledTimes(3);

      expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Generation flow
  // -------------------------------------------------------------------------
  describe('generation flow', () => {
    it('enables Generate only when the map name has non-whitespace content', () => {
      render(<GenerateTerrainModal {...props} />);
      expect(getGenerateButton()).toBeDisabled();
      typeMapName('   ');
      expect(getGenerateButton()).toBeDisabled();
      typeMapName('Test');
      expect(getGenerateButton()).toBeEnabled();
    });

    // Full create-body contract (UF backlog 2026-11-12): the document carries
    // the EFFECTIVE options — mode + typed grid + the generator's effective
    // seed (the random draw when the field was blank, echoed as docSeed) —
    // and success notifies onMapCreated before closing. The row table also
    // owns the retired-clamp faces: the 10 row is the true minimum-boundary
    // unclamped pass (the floor came down from 30 so a map can start small
    // and grow, plan map-resize.md — a re-introduced floor clamp would land
    // a bigger map than the hint promised), the 150 row the maximum one, and
    // the seed "0" row proves a falsy typed seed is honoured verbatim (the
    // old `parseInt(seed) || undefined` silently random-ized it).
    it.each([
      ['untouched defaults', {}, { name: 'Test', gridSize: 30, seed: undefined, docSeed: 98765 }],
      ['typed grid size and seed', { gridSize: '50', seed: '42' }, { name: 'Test', gridSize: 50, seed: 42, docSeed: 42 }],
      ['whitespace trimmed from the name', { name: '  Trimmed  ' }, { name: 'Trimmed', gridSize: 30, seed: undefined, docSeed: 98765 }],
      ['minimum boundary 10 unclamped', { gridSize: '10' }, { name: 'Test', gridSize: 10, seed: undefined, docSeed: 98765 }],
      ['maximum boundary 150 unclamped', { gridSize: '150' }, { name: 'Test', gridSize: 150, seed: undefined, docSeed: 98765 }],
      ['seed "0" honoured, not dropped', { seed: '0' }, { name: 'Test', gridSize: 30, seed: 0, docSeed: 0 }],
    ])('passes %s through to terrain generation and createMap, then notifies and closes', async (_label, inputs, expected) => {
      generateWith(inputs);
      await waitFor(() => {
        expect(terrainMocks.generateHexTerrain).toHaveBeenCalledWith({
          gridSize: expected.gridSize,
          seed: expected.seed,
        });
        expect(mapsServiceMocks.createMap).toHaveBeenCalledWith('test-campaign', expected.name, {
          type: 'outdoor',
          gridSize: expected.gridSize,
          terrain: {},
          pois: [],
          seed: expected.docSeed,
          generationOpts: {
            mode: 'terrain',
            gridSize: expected.gridSize,
            seed: expected.docSeed,
          },
        });
        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
      });
    });

    // The silent clamp (Math.max(30, ...)) is retired (TE backlog 2026-11-12):
    // a bad grid BLOCKS with a persistent inline error, exactly like the
    // dungeon twin. The full value-space (101, 45.5, NaN) is pinned in
    // gridInput.test.js; these two sample the modal wiring: out-of-range
    // (whose banner copy also pins THIS modal's 10–150 bounds — the floor came
    // down from 30 so a map can start small and grow, plan map-resize.md) and
    // the blank field (React-19: Number('') === 0) that used to slip past.
    it.each(['5', ''])(
      'blocks grid size "%s" with an inline error and no map created, modal stays open',
      async (typed) => {
        generateWith({ gridSize: typed });

        const error = await screen.findByText(GRID_BANNER);
        expect(error).toHaveClass('maps-manager-error');
        expect(terrainMocks.generateHexTerrain).not.toHaveBeenCalled();
        expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
        expect(props.onMapCreated).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
        // Persistent and recoverable: Generate stays enabled, the field keeps
        // the offending value for fixing (blank reads as 0).
        expect(getGenerateButton()).toBeEnabled();
        expect(screen.getByLabelText(/Grid Size/)).toHaveValue(Number(typed));
      },
    );

    // TE backlog 2026-11-12: editing any of the three fields clears a stale
    // banner so it never lingers beside now-valid inputs mid-form.
    it.each([
      ['map name', () => typeMapName('Renamed')],
      ['grid size', () => setGridSize('40')],
      ['seed', () => setSeed('7')],
    ])('editing the %s field clears a stale error banner', async (_label, edit) => {
      render(<GenerateTerrainModal {...props} />);
      typeMapName('Test');
      setGridSize('5');
      clickGenerate();

      expect(await screen.findByText(GRID_BANNER)).toBeInTheDocument();

      edit();
      expect(screen.queryByText(GRID_BANNER)).not.toBeInTheDocument();
    });

    // Criterion 2 (seedInput.test.js owns the value-space; this one row
    // samples the modal wiring): a non-numeric seed blocks with a persistent
    // inline error (no silent random fallback) and a fixed seed then
    // generates, notifies and closes — the recovery face shared by both gates.
    it('blocks a non-numeric seed with an inline error and recovers after a fix', async () => {
      generateWith({ seed: 'abc' });

      const error = await screen.findByText(SEED_BANNER);
      expect(error).toHaveClass('maps-manager-error');
      expect(terrainMocks.generateHexTerrain).not.toHaveBeenCalled();
      expect(mapsServiceMocks.createMap).not.toHaveBeenCalled();
      expect(props.onMapCreated).not.toHaveBeenCalled();
      expect(props.onClose).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue('abc')).toBeInTheDocument();
      expect(getGenerateButton()).toBeEnabled();

      setSeed('7');
      clickGenerate();
      await waitFor(() => {
        expect(terrainMocks.generateHexTerrain).toHaveBeenCalledWith(
          expect.objectContaining({ seed: 7 }),
        );
        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
      });
    });

    // The busy state is ONE concept with three faces, pinned together on the
    // shared deferred-promise machinery: while createMap is pending the modal
    // shows Generating..., disables Cancel, AND refuses Escape (the modal's
    // `disabled: generating` flag feeds the shared useModalDismiss lane — the
    // F11 family law); on resolve it notifies and closes exactly once.
    it('locks the UI while createMap is pending — Generating..., Cancel and Escape inert — then notifies and closes', async () => {
      let release;
      mapsServiceMocks.createMap.mockImplementationOnce(
        () => new Promise((resolve) => { release = resolve; }),
      );
      generateWith();

      expect(await screen.findByRole('button', { name: 'Generating...' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

      // Escape mid-generation must not dismiss (the map would close under an
      // in-flight create).
      fireEvent.keyDown(document.querySelector('.maps-manager-modal-overlay'), { key: 'Escape' });
      expect(props.onClose).not.toHaveBeenCalled();

      release({});
      await waitFor(() => {
        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
      });
    });
  });

  // -------------------------------------------------------------------------
  // Error handling
  // -------------------------------------------------------------------------
  describe('error handling', () => {
    // Both failure sites live in ONE try/catch — one row per site proves the
    // wiring: a generator throw (sync) and a createMap rejection (async) both
    // surface inline, keep the modal open, and succeed on retry. The third row
    // is the message-less error: without the `|| 'Failed to generate terrain'`
    // fallback, an empty message is falsy in JSX and NO banner would render.
    it.each([
      ['terrain generation throws', () => terrainMocks.generateHexTerrain.mockImplementationOnce(() => { throw new Error('Boom'); }), 'Boom'],
      ['createMap rejects', () => mapsServiceMocks.createMap.mockRejectedValueOnce(new Error('Save failed')), 'Save failed'],
      ['the error has no message', () => terrainMocks.generateHexTerrain.mockImplementationOnce(() => { throw new Error(); }), 'Failed to generate terrain'],
    ])('shows the error, stays open, and succeeds on retry when %s', async (_label, arrange, message) => {
      arrange();
      generateWith();

      await screen.findByText(message);
      expect(props.onMapCreated).not.toHaveBeenCalled();
      expect(props.onClose).not.toHaveBeenCalled();
      expect(getGenerateButton()).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();

      clickGenerate();
      await waitFor(() => {
        expect(props.onMapCreated).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
      });
    });
  });
});