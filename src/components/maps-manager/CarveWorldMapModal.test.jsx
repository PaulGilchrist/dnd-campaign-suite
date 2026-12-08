// @maintained-by-ai 2026-12-07
// CarveWorldMapModal.test.jsx — wiring pins for the world-atlas carve modal
// (plan .opencode/plans/faerun-world-map.md).
//  - The slice math, window guards and the GM gate are server-side and pinned in
//    server/routes/maps-carve.test.js; the pure window solver is pinned in
//    scripts/generate-faerun-world-map.test.js. This file owns only the form:
//    which lane a dropdown choice posts to, and what it posts.
//  - The World Map row is the atlas overview's own entry: it refreshes the
//    published copy (maps/world-map), it is never carved, and it has no name to
//    choose because the published document owns the file name.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CarveWorldMapModal from './CarveWorldMapModal.jsx';

const { mapsServiceMocks } = vi.hoisted(() => ({
  mapsServiceMocks: {
    loadWorldMaps: vi.fn(),
    carveMap: vi.fn().mockResolvedValue({}),
    refreshWorldMap: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../../services/maps/mapsService.js', () => mapsServiceMocks);

const OVERVIEW = { id: 'world-map', name: 'faerun-overview', displayName: 'Faerûn — World Map', miPerHex: 24, rows: 87, cols: 174 };
const SECTIONS = [
  { id: 'icewind-dale', name: 'Icewind Dale', displayName: 'Faerûn — Icewind Dale & the Spine', col: 114, row: 13, rows: 53, cols: 46 },
  { id: 'sword-coast-north', name: 'Sword Coast North', displayName: 'Faerûn — Sword Coast North', col: 75, row: 45, rows: 98, cols: 85 },
];

const openModal = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Carve world map section' }));
  await waitFor(() => expect(screen.getByLabelText('World-map section')).toBeInTheDocument());
};

const chooseSection = (id) =>
  fireEvent.change(screen.getByLabelText('World-map section'), { target: { value: id } });

const typeFileName = (name) =>
  fireEvent.change(screen.getByLabelText('File name'), { target: { value: name } });

const typeMapName = (name) =>
  fireEvent.change(screen.getByLabelText('Map Name'), { target: { value: name } });

describe('CarveWorldMapModal', () => {
  let props;

  beforeEach(() => {
    vi.clearAllMocks();
    mapsServiceMocks.loadWorldMaps.mockResolvedValue({
      atlases: [{
        atlas: 'faerun-world',
        displayName: 'Faerûn',
        hexCols: 462,
        hexRows: 345,
        overview: OVERVIEW,
        sections: SECTIONS,
      }],
    });
    props = { campaignName: 'test-campaign', onCarved: vi.fn(), isLocalhost: true };
  });

  it('renders nothing for a network client (the carve lane is GM-only)', () => {
    render(<CarveWorldMapModal {...props} isLocalhost={false} />);
    expect(screen.queryByRole('button', { name: 'Carve world map section' })).not.toBeInTheDocument();
  });

  it('lists the published World Map above the section presets', async () => {
    render(<CarveWorldMapModal {...props} />);
    await openModal();
    const options = [...screen.getByLabelText('World-map section').options].map((o) => o.value);
    expect(options[0]).toBe('world-map');
    expect(options).toContain('icewind-dale');
    expect(options).toContain('custom');
  });

  describe('the World Map row', () => {
    it('posts the refresh lane, not a carve, and asks for no name', async () => {
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      // It is the default choice, and its CTA names the lane it presses.
      expect(screen.getByLabelText('World-map section').value).toBe('world-map');
      expect(screen.getByRole('button', { name: 'Refresh World Map' })).toBeEnabled();
      expect(screen.queryByLabelText('Map Name')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('File name')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Refresh World Map' }));
      await waitFor(() => expect(mapsServiceMocks.refreshWorldMap).toHaveBeenCalledWith('test-campaign'));
      expect(mapsServiceMocks.carveMap).not.toHaveBeenCalled();
    });

    it('closes and re-reads the list on success', async () => {
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      fireEvent.click(screen.getByRole('button', { name: 'Refresh World Map' }));
      await waitFor(() => expect(props.onCarved).toHaveBeenCalledTimes(1));
      expect(screen.queryByLabelText('World-map section')).not.toBeInTheDocument();
    });

    it('keeps the modal open with the server refusal on the failure face', async () => {
      mapsServiceMocks.refreshWorldMap.mockRejectedValue(new Error('No world-map overview is published'));
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      fireEvent.click(screen.getByRole('button', { name: 'Refresh World Map' }));
      await waitFor(() => expect(screen.getByText('No world-map overview is published')).toBeInTheDocument());
      expect(screen.getByLabelText('World-map section')).toBeInTheDocument();
      expect(props.onCarved).not.toHaveBeenCalled();
    });
  });

  describe('a section preset', () => {
    it('posts the carve lane with the preset id and the typed name', async () => {
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      chooseSection('icewind-dale');
      typeFileName('Icewind Dale');
      fireEvent.click(screen.getByRole('button', { name: 'Carve Section' }));
      await waitFor(() => expect(mapsServiceMocks.carveMap).toHaveBeenCalledWith(
        'test-campaign',
        { preset: 'icewind-dale', name: 'Icewind Dale' },
      ));
      expect(mapsServiceMocks.refreshWorldMap).not.toHaveBeenCalled();
    });

    it('stays disabled until a name is typed (sections are named by the GM)', async () => {
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      chooseSection('sword-coast-north');
      // Choosing a preset pre-fills its id, so the CTA starts armed; clearing the
      // name is what disarms it.
      expect(screen.getByRole('button', { name: 'Carve Section' })).toBeEnabled();
      typeFileName('   ');
      expect(screen.getByRole('button', { name: 'Carve Section' })).toBeDisabled();
    });

    it('labels the name field File name and says the displayed name follows the preset', async () => {
      render(<CarveWorldMapModal {...props} />);
      await openModal();
      chooseSection('icewind-dale');
      // Honest-label law: on a preset row the typed value only names the file/slug
      // (carveDisplayName keeps the preset's displayName for the board/row), so the
      // field must not call itself Map Name here.
      expect(screen.queryByLabelText('Map Name')).not.toBeInTheDocument();
      const fileInput = screen.getByLabelText('File name');
      expect(fileInput).toBeInTheDocument();
      expect(fileInput).toHaveValue('icewind-dale');
      expect(screen.getByText("Names the map's file only — the map displays as “Faerûn — Icewind Dale & the Spine”.")).toBeInTheDocument();
    });
  });

  it('a custom window posts col/row/rows instead of a preset', async () => {
    render(<CarveWorldMapModal {...props} />);
    await openModal();
    chooseSection('custom');
    fireEvent.change(screen.getByLabelText('Col'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Row'), { target: { value: '34' } });
    fireEvent.change(screen.getByLabelText('Rows'), { target: { value: '60' } });
    typeMapName('My Window');
    fireEvent.click(screen.getByRole('button', { name: 'Carve Section' }));
    await waitFor(() => expect(mapsServiceMocks.carveMap).toHaveBeenCalledWith(
      'test-campaign',
      { col: 12, row: 34, rows: 60, name: 'My Window' },
    ));
  });

  it('keeps the honest Map Name label on the custom window (there the typed name is the map name)', async () => {
    render(<CarveWorldMapModal {...props} />);
    await openModal();
    chooseSection('custom');
    expect(screen.getByLabelText('Map Name')).toBeInTheDocument();
    expect(screen.queryByLabelText('File name')).not.toBeInTheDocument();
    expect(screen.queryByText(/file only/)).not.toBeInTheDocument();
  });

  it('bounds the custom col/row inputs to the atlas law the server enforces', async () => {
    render(<CarveWorldMapModal {...props} />);
    await openModal();
    chooseSection('custom');
    // carveWindowBoundsError: col + hexColsForSquare(rows) ≤ hexCols, row + rows ≤
    // hexRows, rows ≥ 5. So the largest ever-acceptable col is 462 − 4 (the
    // square law at MIN_ROWS) and row is 345 − 5; any smaller max vetoes a legal
    // window, any larger one courts a server refusal.
    expect(screen.getByLabelText('Col')).toHaveAttribute('max', '458');
    expect(screen.getByLabelText('Col')).toHaveAttribute('min', '0');
    expect(screen.getByLabelText('Row')).toHaveAttribute('max', '340');
    expect(screen.getByLabelText('Row')).toHaveAttribute('min', '0');
    // The rows bound is the server's own range, unchanged.
    expect(screen.getByLabelText('Rows')).toHaveAttribute('min', '5');
    expect(screen.getByLabelText('Rows')).toHaveAttribute('max', '150');
  });

  it('omits the col/row max attributes when the payload carries no atlas dimensions', async () => {
    // Honest degradation: never render a bogus max derived from a hardcoded
    // fallback — the attribute waits for the fetched dimensions, and the
    // server stays the real gate meanwhile.
    mapsServiceMocks.loadWorldMaps.mockResolvedValue({
      atlases: [{ atlas: 'faerun-world', displayName: 'Faerûn', overview: OVERVIEW, sections: SECTIONS }],
    });
    render(<CarveWorldMapModal {...props} />);
    await openModal();
    chooseSection('custom');
    expect(screen.getByLabelText('Col')).not.toHaveAttribute('max');
    expect(screen.getByLabelText('Row')).not.toHaveAttribute('max');
  });
});
