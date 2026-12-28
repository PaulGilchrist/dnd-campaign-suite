// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:29:05
// The settlement→map deep-link lane (settlement-maps plan §4 item 5.3):
// the row chip advertises ONLY when both navigation handlers ride in, and
// the click resolves settlement name → settlement maps from the maps list
// ALONE (the list row carries settlementId — no per-row whole-doc GET):
//   1 hit  → activate + open (the navigate half is the App's handler);
//   >1 hit → the picker modal; a pick activates + opens, cancel is inert;
//   0 hits → the pre-filled Create lane offer (App's create handler).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Settlements from './Settlements.jsx';
import * as mapsService from '../../services/maps/mapsService.js';

const settlementMockStore = {
  items: [],
  loading: false,
  loadItems: vi.fn(),
  deleteItem: vi.fn(),
};

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => settlementMockStore,
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMaps: vi.fn(),
  activateMap: vi.fn(),
}));

const ROWS = [
  { name: 'Ironhaven', size: 'town', population: '', tags: '', services: [], description: '' },
];

const MAP_ROW = { name: 'Ironhaven Town', slug: 'ironhaven-town', type: 'settlement', settlementId: 'Ironhaven' };

const renderSettlements = (props = {}) => {
  settlementMockStore.items = ROWS;
  const onOpenSettlementMap = vi.fn();
  const onCreateSettlementMap = vi.fn();
  render(
    <Settlements
      campaignName="test"
      onOpenSettlementMap={onOpenSettlementMap}
      onCreateSettlementMap={onCreateSettlementMap}
      {...props}
    />,
  );
  return { onOpenSettlementMap, onCreateSettlementMap };
};

describe('Settlements — the map deep-link lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settlementMockStore.loading = false;
    settlementMockStore.loadItems.mockResolvedValue(undefined);
    mapsService.activateMap.mockResolvedValue({});
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the chip advertises ONLY when both navigation handlers ride in', () => {
    settlementMockStore.items = ROWS;
    // The gate needs BOTH handlers: no handlers AND each handler alone (a
    // half-ride) must all keep the chip off the row.
    const partialRides = [
      {},
      { onOpenSettlementMap: vi.fn() },
      { onCreateSettlementMap: vi.fn() },
    ];
    partialRides.forEach((props) => {
      const { unmount } = render(<Settlements campaignName="test" {...props} />);
      expect(screen.queryByTestId('settlement-open-map-Ironhaven')).not.toBeInTheDocument();
      unmount();
    });
  });

  it('one matching map: activates it and hands the row to the navigate handler', async () => {
    mapsService.loadMaps.mockResolvedValue({
      maps: [
        { name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor' },
        MAP_ROW,
      ],
    });
    const { onOpenSettlementMap } = renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));

    await waitFor(() => expect(mapsService.activateMap).toHaveBeenCalledWith('test', 'ironhaven-town'));
    // The lookup resolved from the campaign's maps list alone (no per-row GET).
    expect(mapsService.loadMaps).toHaveBeenCalledWith('test');
    expect(onOpenSettlementMap).toHaveBeenCalledWith(MAP_ROW);
    expect(onOpenSettlementMap).toHaveBeenCalledTimes(1);
  });

  it('several matching maps: the picker opens; a pick activates + opens it', async () => {
    const second = { name: 'Ironhaven Old', slug: 'ironhaven-old', type: 'settlement', settlementId: 'Ironhaven' };
    mapsService.loadMaps.mockResolvedValue({ maps: [MAP_ROW, second] });
    const { onOpenSettlementMap } = renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));

    await waitFor(() => expect(screen.getByTestId('settlement-map-picker')).toBeInTheDocument());
    expect(mapsService.activateMap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('settlement-map-pick-ironhaven-old'));
    await waitFor(() => expect(mapsService.activateMap).toHaveBeenCalledWith('test', 'ironhaven-old'));
    expect(onOpenSettlementMap).toHaveBeenCalledWith(second);
    await waitFor(() => expect(screen.queryByTestId('settlement-map-picker')).not.toBeInTheDocument());
  });

  it('the picker cancels with zero wire', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [MAP_ROW, { ...MAP_ROW, slug: 'x2' }] });
    const { onOpenSettlementMap } = renderSettlements();
    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));
    await waitFor(() => expect(screen.getByTestId('settlement-map-picker')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByTestId('settlement-map-picker')).not.toBeInTheDocument());
    // Zero wire: NEITHER half of the deep link fires on cancel.
    expect(mapsService.activateMap).not.toHaveBeenCalled();
    expect(onOpenSettlementMap).not.toHaveBeenCalled();
  });

  it('no matching map: offers the pre-filled generator lane with the settlement name + size class', async () => {
    mapsService.loadMaps.mockResolvedValue({
      maps: [{ name: 'Dungeon Vault', slug: 'dungeon-vault', type: 'indoor', settlementId: 'Other' }],
    });
    const { onCreateSettlementMap, onOpenSettlementMap } = renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));

    // The Phase-6 pre-fill: the record's size class rides the intent so the
    // generator modal opens at the settlement's own scale.
    await waitFor(() => expect(onCreateSettlementMap).toHaveBeenCalledWith('Ironhaven', 'town'));
    expect(onOpenSettlementMap).not.toHaveBeenCalled();
    expect(mapsService.activateMap).not.toHaveBeenCalled();
  });

  // ── The deep-link ERROR legs (adjudication 2026-12-27 item 5) ───────────
  // Deliberately untested while the failure feedback was unreachable: the
  // error state rendered ONLY inside SettlementModal (mounted on
  // modalOpen && formData), and the chip is clicked from a row with the
  // editor CLOSED — a rejection produced ZERO user-visible feedback. The fix
  // surfaces the failure at the click site: a row-level role="alert" on the
  // clicked row; the picker closes on an activate failure so the alert is
  // never hidden behind the overlay.
  it('loadMaps rejection: the clicked row surfaces the failure (fallback copy when the error carries no message)', async () => {
    mapsService.loadMaps.mockRejectedValue(new Error());
    renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load campaign maps');
    // The lane died before activation — neither downstream half fires.
    expect(mapsService.activateMap).not.toHaveBeenCalled();
  });

  it('single-match activateMap rejection: the clicked row surfaces the error message verbatim', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [MAP_ROW] });
    mapsService.activateMap.mockRejectedValue(new Error('activation refused'));
    const { onOpenSettlementMap } = renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('activation refused');
    // A failed deep link never hands the row to the navigate handler.
    expect(onOpenSettlementMap).not.toHaveBeenCalled();
  });

  it('picker-pick activateMap rejection: the picker closes and the clicked row surfaces the failure', async () => {
    mapsService.loadMaps.mockResolvedValue({ maps: [MAP_ROW, { ...MAP_ROW, slug: 'ironhaven-old' }] });
    mapsService.activateMap.mockRejectedValue(new Error('activation refused'));
    const { onOpenSettlementMap } = renderSettlements();

    fireEvent.click(screen.getByTestId('settlement-open-map-Ironhaven'));
    await waitFor(() => expect(screen.getByTestId('settlement-map-picker')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('settlement-map-pick-ironhaven-old'));

    // The picker closes FIRST — left open, its z-1200 overlay would hide the
    // row alert and re-create the zero-feedback defect.
    await waitFor(() => expect(screen.queryByTestId('settlement-map-picker')).not.toBeInTheDocument());
    expect(await screen.findByRole('alert')).toHaveTextContent('activation refused');
    expect(onOpenSettlementMap).not.toHaveBeenCalled();
  });
});