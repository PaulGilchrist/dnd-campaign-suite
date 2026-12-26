// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Naming-surface contract (backlog 2026-11-01 AW): EVERY placed-item marker —
// prop, door, NPC, monster, same-type twins alike — carries
// title={placedItemLabel(item)}, so any marker is discoverable by a mouseless
// DOM [title] probe (no hover/click) and the map title always matches the
// click-dock / delete-confirm label. ONE sweep pins it: the full dispatch
// matrix renders in a single pass and the sorted title multiset must equal the
// sorted placedItemLabel multiset — this fails on a dropped title, a divergent
// title source, a forgotten lane, or a dropped/duplicated marker (count check).
// Not tautological: placedItemLabel's own outputs are pinned with hardcoded
// strings in hooks/usePlacedItems.test.js; this file only tests the component
// APPLYING that one source of truth to every marker.
// Owned by siblings (not re-pinned here): label semantics
// (hooks/usePlacedItems.test.js), ghost/unknown-type lane + renamed-ghost
// title (PlacedItems.unknown-type.test.jsx), named-token title + npc-group
// class (PlacedItems.tokens / -token-stacking.test.jsx), last-known ghost
// title variant (PlacedItems.last-known.test.jsx), fog cull (PlacedItems-fog).
// 2026-12-24 trim: the four single-purpose title tests folded into this sweep —
// the named-twin and fallback cases ride its data (two same-type named chests;
// every unnamed prop titles through the label fallback), and the "both lanes"
// test was dropped because PlacedItems.jsx has no lane branch (one renderProp
// path serves indoor decor and outdoor props alike).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';
import { placedItemLabel } from './hooks/usePlacedItems.js';

const makeItem = (overrides) => ({
  id: 'item-1',
  type: 'barrel',
  gridX: 0,
  gridY: 0,
  visible: true,
  ...overrides,
});

describe('PlacedItems - marker name surface (title attrs)', () => {
  it('every dispatched marker titles through placedItemLabel — twins distinguishable, all lanes covered', () => {
    // Full dispatch matrix (every prop type + door + npc + monster) plus the
    // two contract-critical extras: same-type named twins (the backlog-AW
    // distinguishability case) and unnamed props (fallback label through the
    // real component). One marker per item, each titled by the shared law.
    const propTypes = ['altar', 'barrel', 'bed', 'bookshelf', 'boulder', 'bush',
      'chair', 'chest', 'crate', 'door', 'firepit', 'fountain', 'pillar',
      'secretDoor', 'skeleton', 'stairs', 'statue', 'table', 'torch', 'trap',
      'tree', 'web', 'arrowSlitWall'];
    const items = [
      ...propTypes.map((type, i) => makeItem({ id: `p${i}`, type, gridX: i, gridY: i })),
      makeItem({ id: 'twin-a', type: 'chest', gridX: 40, gridY: 4, name: 'Ration Chest' }),
      makeItem({ id: 'twin-b', type: 'chest', gridX: 41, gridY: 4, name: 'Gold Chest' }),
      makeItem({ id: 'npc-1', type: 'npc', name: 'Marta', gridX: 1, gridY: 42 }),
      makeItem({ id: 'mon-1', type: 'monster', name: 'Skull Lord', gridX: 2, gridY: 42 }),
    ];
    const { container } = render(<PlacedItems {...baseProps} placedItems={items} />);
    const markers = container.querySelectorAll('g.placed-item, g.npc-group');
    expect(markers).toHaveLength(items.length);
    const rendered = Array.from(markers, (m) => m.getAttribute('title')).sort();
    expect(rendered).toEqual(items.map(placedItemLabel).sort());
  });
});
