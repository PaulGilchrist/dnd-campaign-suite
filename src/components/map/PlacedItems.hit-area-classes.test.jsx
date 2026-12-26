// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Shared hit-area class contract (backlog 2026-11-01 BB): every GM hit shape
// across the placed-marker lanes carries the ONE shared class `placed-hit-area`
// IN ADDITION TO its lane-specific anchor, so automation can probe all lanes
// with a single selector instead of hardcoding per-lane anchors:
//   furniture (circle/rect .item-hit-area)  | indoor POI (.poi-hit-area)
//   hex POI (POILayer rects inside g.poi-item)
// Each lane's DISPATCH is pinned at its strongest level elsewhere and is NOT
// repeated here, except where this file was designated the owner:
//   creature tokens (rect + stacked-circle class, contextmenu menu-arming)
//     → PlacedItems-event-handlers / PlacedItems.token-stacking /
//       PlacedItems.last-known / Map-context-menus
//   furniture contextmenu payload bytes → PlacedItems-event-handlers
//   indoor POI right-click menu → Map.indoor-pois (end-to-end)
//   hex enter/click routing + pointer-capture seam → POILayer.story /
//     POILayer.enter-click
//   hex NON-ENTERABLE contextmenu wiring → HERE (POILayer.enter-click.test.jsx
//   delegates it), asserted through the classed rect below.

import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlacedItems, { baseProps, mockGridCenterX, mockGridCenterY } from './PlacedItems.test-utils';
import IndoorPoiLayer from './IndoorPoiLayer.jsx';
import POILayer from '../hex-map/POILayer.jsx';

const SHARED = 'placed-hit-area';

const makeItem = (overrides) => ({
  id: 'item-1',
  type: 'barrel',
  gridX: 0,
  gridY: 0,
  visible: true,
  ...overrides,
});

const renderItems = (items) => render(<PlacedItems {...baseProps} placedItems={items} />);

const renderIndoorPois = (pois) => render(
  <IndoorPoiLayer
    pois={pois}
    isLocalhost
    fog={new Map()}
    gridCenterX={mockGridCenterX}
    gridCenterY={mockGridCenterY}
    handlePoiContextMenu={vi.fn()}
    selectedPoi={null}
  />
);

const makeHexPoi = (overrides = {}) => ({
  id: 'poi-1',
  type: 'city',
  col: 0,
  row: 0,
  label: 'City A',
  visible: true,
  linkedMap: null,
  ...overrides,
});

const renderHexPois = (pois, overrides = {}) => {
  const props = {
    pois,
    onPoiPointerDown: vi.fn(),
    onPoiContextMenu: vi.fn(),
    poiDragging: null,
    poiHover: null,
    isLocalhost: true,
    partyPosition: null,
    onPoiEnter: vi.fn(),
    validLinkedMaps: new Set(),
    roadStartPoiId: null,
    ...overrides,
  };
  const result = render(<POILayer {...props} />);
  return { props, ...result };
};

describe('placed-hit-area shared class (backlog 2026-11-01 BB)', () => {
  it('furniture hit areas keep the .item-hit-area anchor AND gain the shared class (circle + rect builders)', () => {
    const { container } = renderItems([
      makeItem({ id: 'b1', type: 'barrel' }),
      makeItem({ id: 'c1', type: 'chest', gridX: 1 }),
    ]);
    // The barrel's circle and the shared rectHitArea builder (20+ types,
    // incl. the outdoor prop lane) each carry BOTH classes on the same
    // element, so the single-selector probe sees the whole furniture lane.
    expect(container.querySelector(`circle.item-hit-area.${SHARED}`)).toBeInTheDocument();
    expect(container.querySelector(`rect.item-hit-area.${SHARED}`)).toBeInTheDocument();
  });

  it('indoor POI hit rect keeps the .poi-hit-area anchor and gains the shared class', () => {
    const { container } = renderIndoorPois([
      { id: 'poi-a', label: 'Well', gridX: 3, gridY: 4, visible: true },
    ]);
    expect(container.querySelector(`rect.poi-hit-area.${SHARED}`)).toBeInTheDocument();
  });

  it('hex POI hit rects carry the shared class in both enterable and non-enterable branches, and the non-enterable rect still arms the menu', () => {
    const { container, props } = renderHexPois(
      [
        makeHexPoi(), // non-enterable: no linked map
        makeHexPoi({ id: 'enter', type: 'dungeon', col: 0, row: 1, linkedMap: 'dungeon-map.json' }),
      ],
      // Party adjacent to the dungeon with a valid target => enterable branch.
      { partyPosition: { col: 0, row: 0 }, validLinkedMaps: new Set(['dungeon-map.json']) }
    );
    const plain = container.querySelector(`g.poi-item:not(.poi-item-enterable) rect.${SHARED}`);
    const chip = container.querySelector(`g.poi-item-enterable rect.${SHARED}`);
    expect(plain).toBeInTheDocument();
    expect(chip).toBeInTheDocument();
    // The one dispatch this file owns (delegated from POILayer.enter-click).
    fireEvent.contextMenu(plain);
    expect(props.onPoiContextMenu).toHaveBeenCalledWith('poi-1', expect.any(Object));
  });
});