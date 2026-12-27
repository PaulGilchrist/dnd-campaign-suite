// @maintained-by-ai
/* Lane: EncounterPlaceOnMap — the builder's place-on-map action (hex-crawl-
 * travel-rework Phase 3, owner ruling R7). Pins the two doors (GM-only —
 * the map-doc PUT lane 403s visitors; saved-encounter-only — an unnamed draft
 * has no row to place), the outdoor-only map list (R7: outdoor hexes only),
 * the bounded col/row coordinate picker (the selected map's OWN grid dims —
 * the CarveWorldMapModal idiom), the validate-first submit refusals (blank
 * hex, out-of-board hex, non-outdoor doc, dimensionless doc — visible error,
 * zero writes), the happy-path whole-doc write ({ id, encounterId, col, row,
 * repeat } APPENDED to the stored list — carry, not clobber; one-shot default
 * vs the repeat toggle), the stale-load guard (a superseded map pick never
 * lands its doc), and the failure face (service owns the one console line;
 * this leaf owns the inline copy, modal stays open, no toast). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import EncounterPlaceOnMap from './EncounterPlaceOnMap.jsx';
import * as mapsService from '../../services/maps/mapsService.js';

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(),
  loadMapData: vi.fn(),
  saveMapData: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';
const OUTDOOR_ROW = { name: 'North Reach', slug: 'north-reach', type: 'outdoor' };
const SECOND_OUTDOOR_ROW = { name: 'The Marshlands', slug: 'the-marshlands', type: 'outdoor' };
const INDOOR_ROW = { name: 'Battle Arena', slug: 'battle-arena', type: 'indoor' };

// A settled outdoor doc: integer board dims, no placements yet.
const OUTDOOR_DOC = {
  type: 'outdoor',
  displayName: 'North Reach',
  gridSize: 12,
  hexCols: 10,
  terrain: { '1,1': 'hills' },
  pois: [],
};

const renderPlace = (overrides = {}) => {
  const props = {
    campaignName: CAMPAIGN,
    encounterName: 'goblin-ambush',
    isLocalhost: true,
    onToast: vi.fn(),
    ...overrides,
  };
  const utils = render(
    <div className="ct-container encounter-builder">
      <EncounterPlaceOnMap {...props} />
    </div>,
  );
  return { ...utils, props };
};

// Opens the modal with the outdoor list resolved (one outdoor + one indoor
// row) and the map's doc loaded — the happy-path starting face.
const openWithMapLoaded = async (doc = OUTDOOR_DOC) => {
  mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW, INDOOR_ROW] });
  mapsService.loadMapData.mockResolvedValue(doc);
  const utils = renderPlace();
  fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
  await waitFor(() => expect(screen.getByLabelText('Outdoor Map')).toBeInTheDocument());
  fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: OUTDOOR_ROW.slug } });
  await waitFor(() => expect(screen.getByLabelText('Col')).toBeInTheDocument());
  return utils;
};

const setHex = (col, row) => {
  fireEvent.change(screen.getByLabelText('Col'), { target: { value: col } });
  fireEvent.change(screen.getByLabelText('Row'), { target: { value: row } });
};

const placeButton = () => screen.getByRole('button', { name: /Place Encounter|Placing/ });

describe('EncounterPlaceOnMap — doors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders NOTHING for a visitor (placement is a GM act — the PUT lane 403s foreign Hosts)', () => {
    const { container } = renderPlace({ isLocalhost: false });
    expect(container.querySelector('.ct-container')).toBeEmptyDOMElement();
    expect(mapsService.loadMaps).not.toHaveBeenCalled();
  });

  it('renders NOTHING for an unnamed draft (no saved row to place)', () => {
    const { container } = renderPlace({ encounterName: null });
    expect(container.querySelector('.ct-container')).toBeEmptyDOMElement();
  });

  it('renders the toolbar button for a GM with a saved encounter', () => {
    renderPlace();
    expect(screen.getByRole('button', { name: 'Place on Map' })).toBeInTheDocument();
  });
});

describe('EncounterPlaceOnMap — map list + picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers ONLY the outdoor maps (indoor/settlement rows never offer — R7)', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW, INDOOR_ROW, SECOND_OUTDOOR_ROW] });
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(mapsService.loadMaps).toHaveBeenCalledWith(CAMPAIGN));
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toContain('North Reach');
    expect(options).toContain('The Marshlands');
    expect(options).not.toContain('Battle Arena');
  });

  it('shows the honest empty state when the campaign holds no outdoor maps', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [INDOOR_ROW] });
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByText(/No outdoor maps in this campaign/)).toBeInTheDocument());
    expect(placeButton()).toBeDisabled();
  });

  it('surfaces a failed list load inline (no select, no silent empty face)', async () => {
    mapsService.loadMaps.mockRejectedValue(new Error('Maps lane down'));
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Maps lane down'));
  });

  it('loads the picked map doc and pre-clamps the picker to its OWN board dims', async () => {
    await openWithMapLoaded();
    expect(mapsService.loadMapData).toHaveBeenCalledWith(CAMPAIGN, OUTDOOR_ROW.slug);
    expect(screen.getByLabelText('Col')).toHaveAttribute('max', '9');   // hexCols - 1
    expect(screen.getByLabelText('Row')).toHaveAttribute('max', '11');  // gridSize - 1
    expect(screen.getByText('Board: 10 × 12 hexes')).toBeInTheDocument();
  });

  it('surfaces a failed doc load inline and keeps the commit disabled', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW] });
    mapsService.loadMapData.mockRejectedValue(new Error('Doc unreadable'));
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByLabelText('Outdoor Map')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: OUTDOOR_ROW.slug } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Doc unreadable'));
    expect(placeButton()).toBeDisabled();
    expect(screen.queryByLabelText('Col')).not.toBeInTheDocument();
  });

  it('a superseded map pick never lands its stale doc (the load-sequence guard)', async () => {
    let resolveSlow;
    mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW, SECOND_OUTDOOR_ROW] });
    mapsService.loadMapData.mockImplementation((_c, slug) => (
      slug === SECOND_OUTDOOR_ROW.slug
        ? Promise.resolve({ ...OUTDOOR_DOC, displayName: 'The Marshlands', gridSize: 30, hexCols: 26 })
        : new Promise((res) => { resolveSlow = res; })
    ));
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByLabelText('Outdoor Map')).toBeInTheDocument());
    // Pick the slow map first, then switch to the fast one BEFORE the slow
    // load lands; the slow doc must never take the picker hostage.
    fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: OUTDOOR_ROW.slug } });
    expect(resolveSlow).toBeInstanceOf(Function); // the slow load is in flight
    fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: SECOND_OUTDOOR_ROW.slug } });
    await waitFor(() => expect(screen.getByText('Board: 26 × 30 hexes')).toBeInTheDocument());
    // The superseded slow load lands AFTER the switch — its doc must be dropped.
    await act(async () => { resolveSlow(OUTDOOR_DOC); });
    expect(screen.getByText('Board: 26 × 30 hexes')).toBeInTheDocument();
    expect(screen.queryByText('Board: 10 × 12 hexes')).not.toBeInTheDocument();
  });
});

describe('EncounterPlaceOnMap — validate-first submit refusals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses a blank hex with a visible error and zero writes', async () => {
    await openWithMapLoaded();
    fireEvent.click(placeButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/both Col and Row are required/i));
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });

  it('refuses an out-of-board hex against the doc\'s own bounds', async () => {
    await openWithMapLoaded();
    setHex('10', '4'); // hexCols is 10 → col 10 is off-board
    fireEvent.click(placeButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/outside the board/));
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });

  it('refuses a non-outdoor document (hand-crafted row in the list)', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW] });
    mapsService.loadMapData.mockResolvedValue({ ...OUTDOOR_DOC, type: 'indoor' });
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByLabelText('Outdoor Map')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: OUTDOOR_ROW.slug } });
    await waitFor(() => expect(screen.getByLabelText('Col')).toBeInTheDocument());
    setHex('3', '4');
    fireEvent.click(placeButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not an outdoor map/));
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });

  it('refuses a dimensionless doc (no invented board bounds)', async () => {
    const docWithoutDims = { ...OUTDOOR_DOC };
    delete docWithoutDims.hexCols;
    delete docWithoutDims.gridSize;
    mapsService.loadMaps.mockResolvedValue({ maps: [OUTDOOR_ROW] });
    mapsService.loadMapData.mockResolvedValue(docWithoutDims);
    renderPlace();
    fireEvent.click(screen.getByRole('button', { name: 'Place on Map' }));
    await waitFor(() => expect(screen.getByLabelText('Outdoor Map')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Outdoor Map'), { target: { value: OUTDOOR_ROW.slug } });
    await waitFor(() => expect(screen.getByLabelText('Col')).toBeInTheDocument());
    setHex('3', '4');
    fireEvent.click(placeButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/no grid dimensions/));
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });
});

describe('EncounterPlaceOnMap — the write', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes the one-shot entry onto the map doc (carry: every stored field rides) and toasts', async () => {
    const { props } = await openWithMapLoaded();
    mapsService.saveMapData.mockResolvedValue(undefined);
    setHex('3', '4');
    fireEvent.click(placeButton());

    await waitFor(() => expect(mapsService.saveMapData).toHaveBeenCalledTimes(1));
    const [campaign, slug, doc] = mapsService.saveMapData.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(slug).toBe(OUTDOOR_ROW.slug);
    expect(doc.type).toBe('outdoor');
    expect(doc.terrain).toEqual(OUTDOOR_DOC.terrain); // the doc's own bytes carry
    expect(doc.placedEncounters).toHaveLength(1);
    expect(doc.placedEncounters[0]).toEqual({
      id: expect.any(String),
      encounterId: 'goblin-ambush',
      col: 3,
      row: 4,
      repeat: false, // one-shot is the default (R7)
    });
    expect(props.onToast).toHaveBeenCalledWith('Placed "Goblin Ambush" on North Reach');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('the repeat toggle keeps the zone alive (repeat: true on the row)', async () => {
    await openWithMapLoaded();
    mapsService.saveMapData.mockResolvedValue(undefined);
    setHex('3', '4');
    fireEvent.click(screen.getByRole('checkbox', { name: /Repeat/ }));
    fireEvent.click(placeButton());

    await waitFor(() => expect(mapsService.saveMapData).toHaveBeenCalledTimes(1));
    const doc = mapsService.saveMapData.mock.calls[0][2];
    expect(doc.placedEncounters[0].repeat).toBe(true);
  });

  it('APPENDS to the stored placements — existing rows are never clobbered', async () => {
    const existing = [{ id: 'place-old', encounterId: 'river-ambush', col: 8, row: 2, repeat: true }];
    await openWithMapLoaded({ ...OUTDOOR_DOC, placedEncounters: existing });
    mapsService.saveMapData.mockResolvedValue(undefined);
    setHex('3', '4');
    fireEvent.click(placeButton());

    await waitFor(() => expect(mapsService.saveMapData).toHaveBeenCalledTimes(1));
    const doc = mapsService.saveMapData.mock.calls[0][2];
    expect(doc.placedEncounters).toHaveLength(2);
    expect(doc.placedEncounters[0]).toEqual(existing[0]);
    expect(doc.placedEncounters[1].encounterId).toBe('goblin-ambush');
  });

  it('a rejected write shows the inline refusal, keeps the modal open, toasts NOTHING', async () => {
    const { props } = await openWithMapLoaded();
    mapsService.saveMapData.mockRejectedValue(new Error('Network down'));
    setHex('3', '4');
    fireEvent.click(placeButton());

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Failed to place the encounter/));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(props.onToast).not.toHaveBeenCalled();
  });

  it('Cancel closes the modal without any write', async () => {
    await openWithMapLoaded();
    setHex('3', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });
});
