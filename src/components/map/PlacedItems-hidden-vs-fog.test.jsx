// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:17:41
// ─── Lane: GM hidden-vs-fog tier differentiation ─────────────────────────────
// Backlog 2026-11-11 (IE): on the 2D GM board a visible:false item (dimmed to
// HIDDEN_MARKER_OPACITY) read identically to a fogged-but-visible item (full-
// opacity art under the translucent .fog-cell veil) — "I hid this" was
// indistinguishable from "nobody has seen this". The hidden tier now also
// carries a dashed amber ring (.hidden-item-ring, Map.css). Pinned here:
//   • the two tiers are DOM-distinct (ring presence + opacity attribute),
//   • the ring rides every GM-hidden marker family (props, doors, creature
//     tokens),
//   • visitor gating UNCHANGED: hidden items stay fully absent to LAN clients
//     — the ring is GM-only chrome that never leaks.
// Owned elsewhere: fog hiding + fogged-cell absence → PlacedItems-fog.test.jsx;
// the shared hidden dim on tokens → PlacedItems.tokens.test.jsx; the shared
// dim value on unknown-type ghosts → PlacedItems.unknown-type.test.jsx; the
// 3D/hex/POI lanes' own dim tests.

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';

function makeItem(type, overrides = {}) {
  return {
    id: `${type}-1`,
    type,
    gridX: 0,
    gridY: 0,
    visible: true,
    ...overrides,
  };
}

// Side-by-side rig on the GM board: hidden barrel in clear LOS, fogged-but-
// visible chest under fog, plus a clear in-LOS visible crate as control.
const TIERS = [
  makeItem('barrel', { visible: false }),
  makeItem('chest', { gridX: 1, gridY: 1 }),
  makeItem('crate', { gridX: 2, gridY: 2 }),
];
const FOG = new Map([['1,1', true]]);

const renderTiers = (isLocalhost = true) =>
  render(<PlacedItems {...baseProps} placedItems={TIERS} fog={FOG} isLocalhost={isLocalhost} />);

const RING = '.hidden-item-ring';

describe('PlacedItems - GM hidden vs fogged tiers are distinct', () => {
  it('hidden prop: shared dim + dashed ring; fogged-visible prop: full opacity, no ring', () => {
    const { container } = renderTiers();
    const hidden = container.querySelector('image[href="/images/items/barrel.png"]');
    const fogged = container.querySelector('image[href="/images/items/chest.png"]');
    const clear = container.querySelector('image[href="/images/items/crate.png"]');

    expect(hidden.getAttribute('opacity')).toBe(String(HIDDEN_MARKER_OPACITY));
    expect(fogged.getAttribute('opacity')).toBe('1');
    expect(clear.getAttribute('opacity')).toBe('1');

    // ONE ring for the whole board — the hidden barrel's group only. The two
    // visible items (fogged and clear) prove fog alone never earns a ring.
    const rings = container.querySelectorAll(RING);
    expect(rings).toHaveLength(1);
    expect(rings[0].closest('.placed-item')?.getAttribute('title')).toBe('barrel (0,0)');
    // Ring is sibling chrome, never dimmed with the art.
    expect(rings[0].hasAttribute('opacity')).toBe(false);
  });

  it('the ring rides creature tokens and doors too (one law for every GM-hidden marker)', () => {
    const { container } = render(
      <PlacedItems
        {...baseProps}
        placedItems={[
          makeItem('npc', { name: 'Goblin', visible: false }),
          makeItem('door', { visible: false, gridX: 1, gridY: 1 }),
        ]}
        fog={new Map()}
      />,
    );
    expect(container.querySelector('g.npc-group .hidden-item-ring')).toBeInTheDocument();
    expect(container.querySelector('g.placed-item .hidden-item-ring')).toBeInTheDocument();
    // Two hidden markers -> exactly two rings, none on visible rows.
    expect(container.querySelectorAll(RING)).toHaveLength(2);
  });

  it('visitor gating unchanged: hidden items stay absent and no ring leaks to LAN', () => {
    const { container } = renderTiers(false);
    // The hidden barrel is stripped for LAN even though it sits in clear LOS.
    expect(container.querySelector('image[href="/images/items/barrel.png"]')).toBeNull();
    // A visible item proves the visitor board is not being blanked wholesale.
    expect(container.querySelector('image[href="/images/items/crate.png"]')).toBeInTheDocument();
    // The GM ring chrome never exists on a visitor board.
    expect(container.querySelectorAll(RING)).toHaveLength(0);
  });

  it('a hidden item deep under fog stays absent for visitors but keeps its ring for the GM', () => {
    const items = [makeItem('barrel', { gridX: 1, gridY: 1, visible: false })];
    const lan = render(<PlacedItems {...baseProps} placedItems={items} fog={FOG} isLocalhost={false} />);
    expect(lan.container.querySelectorAll('.placed-item')).toHaveLength(0);
    const gm = render(<PlacedItems {...baseProps} placedItems={items} fog={FOG} />);
    expect(gm.container.querySelector('image[href="/images/items/barrel.png"]')).toBeInTheDocument();
    expect(gm.container.querySelector(RING)).toBeInTheDocument();
  });
});