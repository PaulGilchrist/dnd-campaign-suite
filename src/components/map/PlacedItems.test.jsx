// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// PlacedItems structural contracts: the full non-NPC per-type census (sprite
// href, hit-area shape, drag-highlight shape), rotation dispatch across every
// census type, door open/closed shapes, grid anchoring, contact-shadow
// grounding, empty input. Owned elsewhere: fog visibility (PlacedItems-fog),
// shared `placed-hit-area` class + contextmenu dispatch
// (PlacedItems.hit-area-classes), remote hiding + NPC rendering
// (PlacedItems-localhost-rendering {,-2} — the -2 GM control also owns
// "only the dragged item highlights"), hidden-tier dimming
// (PlacedItems-hidden-vs-fog), callback wiring
// (PlacedItems-event-handlers), token stacking
// (PlacedItems.token-stacking).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';

const makeItem = (overrides) => ({
  id: 'item-1',
  type: 'barrel',
  gridX: 0,
  gridY: 0,
  visible: true,
  ...overrides,
});

const renderItems = (items, extra = {}) =>
  render(<PlacedItems {...baseProps} placedItems={items} {...extra} />);

// Full non-NPC type census (NPCs owned by -localhost-rendering). Each row
// pins BOTH GM shapes: the persistent hit area and the drag highlight.
// Exceptions: the barrel's hit area and highlight are both circles; the
// firepit is the one mismatched pair — rect hit area, circle highlight.
const DRAG_SHAPES = [
  ['barrel', 'circle', 'circle'],
  ['firepit', 'rect', 'circle'],
  ...['altar', 'arrowSlitWall', 'bed', 'bookshelf', 'boulder', 'bush',
    'chair', 'chest', 'crate', 'door', 'fountain', 'pillar', 'secretDoor',
    'skeleton', 'stairs', 'statue', 'table', 'torch', 'trap', 'tree',
    'web'].map((type) => [type, 'rect', 'rect']),
];

// The registry's rotatable flag — the ONLY input to rotation dispatch
// (`opts.rotatable ? (item.rotation || 0) : 0`), so one angle per type pins
// the whole contract: rotatable types spin at any non-zero angle, the rest
// never transform whatever the row carries.
const ROTATABLE = new Set(['arrowSlitWall', 'bed', 'bookshelf', 'chair',
  'door', 'secretDoor', 'skeleton', 'stairs', 'torch', 'altar', 'table']);

describe('PlacedItems - contact shadows (grounding law, item 15)', () => {
  it('grounds every placed prop with a feathered pool over the shared gradient', () => {
    const { container } = renderItems([makeItem(), makeItem({ id: 'item-2', type: 'crate', gridX: 2, gridY: 2 })]);
    const defs = container.querySelector('radialGradient#item-contact-shadow');
    expect(defs).not.toBeNull();
    const pools = container.querySelectorAll('ellipse[fill="url(#item-contact-shadow)"]');
    expect(pools).toHaveLength(2);
  });
});

describe('PlacedItems - rendering', () => {
  it('renders nothing for an empty item list', () => {
    const { container } = renderItems([]);
    expect(container.querySelector('g.placed-item, g.npc-group')).toBeNull();
  });

  it.each(DRAG_SHAPES)(
    'renders %s icon with a %s GM hit area, highlighted as %s while dragging',
    (type, hitShape, hlShape) => {
      const { container, rerender } = renderItems([makeItem({ type })]);
      expect(container.querySelector(`g.placed-item image[href="/images/items/${type}.png"]`)).toBeInTheDocument();
      const otherHit = hitShape === 'circle' ? 'rect' : 'circle';
      expect(container.querySelector(`${hitShape}.item-hit-area`)).toBeInTheDocument();
      expect(container.querySelector(`${otherHit}.item-hit-area`)).toBeNull();
      expect(container.querySelector('.reposition-highlight')).toBeNull();

      rerender(
        <PlacedItems {...baseProps} placedItems={[makeItem({ type })]} itemDragging={{ itemId: 'item-1' }} />,
      );
      const otherHl = hlShape === 'circle' ? 'rect' : 'circle';
      expect(container.querySelector(`${hlShape}.reposition-highlight`)).toBeInTheDocument();
      expect(container.querySelector(`${otherHl}.reposition-highlight`)).toBeNull();
    },
  );
});

describe('PlacedItems - grid placement', () => {
  // Mock grid centers are x*50+25 / y*50+25; icons are 36px (x=cx-18).
  // Wide items (bed) shift along their long axis via CELL_SIZE and swap the
  // anchor box at 90°.
  it.each([
    ['cell-sized barrel at 2,3', { type: 'barrel', gridX: 2, gridY: 3 }, '107', '157'],
    ['horizontal bed', { type: 'bed' }, '9', '7'],
    ['vertical bed', { type: 'bed', rotation: 90 }, '-11', '27'],
  ])('anchors the %s icon', (_label, item, x, y) => {
    const { container } = renderItems([makeItem(item)]);
    const el = container.querySelector(`image[href="/images/items/${item.type}.png"]`);
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('x', x);
    expect(el).toHaveAttribute('y', y);
  });
});

describe('PlacedItems - door open/closed state', () => {
  it.each([
    ['closed', {}, true, null, null],
    ['open, horizontal', { open: true }, false, '36', '5'],
    ['open, rotated 90°', { open: true, rotation: 90 }, false, '5', '36'],
  ])('renders the %s door as icon or pane rects', (_label, extra, hasIcon, w, h) => {
    const { container } = renderItems([makeItem({ type: 'door', ...extra })]);
    const icon = container.querySelector('image[href="/images/items/door.png"]');
    const panes = container.querySelectorAll('rect[fill="#8B5A2B"]');
    if (hasIcon) {
      expect(icon).toBeInTheDocument();
      expect(panes).toHaveLength(0);
    } else {
      expect(icon).toBeNull();
      expect(panes).toHaveLength(2);
      expect(panes[0]).toHaveAttribute('width', w);
      expect(panes[0]).toHaveAttribute('height', h);
    }
  });
});

describe('PlacedItems - rotation', () => {
  // One angle per census type: 45° must transform exactly the ROTATABLE set
  // (art spins about the footprint centre; wide types swap their anchor box
  // only at 90/270 — pinned under grid placement). The falsy-rotation path
  // is shared by every type, so one representative row covers it.
  it.each(DRAG_SHAPES.map(([type]) => [type, ROTATABLE.has(type)]))(
    '%s at rotation 45 renders a rotation transform: %s',
    (type, hasTransform) => {
      const { container } = renderItems([makeItem({ type, rotation: 45 })]);
      const artEl = container.querySelector(`image[href="/images/items/${type}.png"]`);
      expect(artEl).toBeInTheDocument();
      expect(artEl.hasAttribute('transform')).toBe(hasTransform);
      if (hasTransform) {
        expect(artEl.getAttribute('transform')).toMatch(/^rotate\(45,/);
      }
    },
  );

  it('omits the transform when no rotation is set', () => {
    const { container } = renderItems([makeItem({ type: 'bed' })]);
    const artEl = container.querySelector('image[href="/images/items/bed.png"]');
    expect(artEl).toBeInTheDocument();
    expect(artEl.hasAttribute('transform')).toBe(false);
  });
});
