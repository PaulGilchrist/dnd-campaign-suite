// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:24:46
// Shared "?" placeholder def (mounted in Map.jsx <defs> as #generic-prop) for
// placed-item rows whose `type` has NO sprite art and NO bespoke symbol —
// legacy rows and AI-Dress-invented types (bug-unregistered-placeditem-type-
// invisible-ghost). Sibling map/*SVG.test.jsx lane: static decorative token,
// zero mocks, golden-once. The consumer wiring (ghost dispatch + hit areas)
// is owned by PlacedItems.unknown-type.test.jsx and Map.unknown-item.test.jsx.
// 2026-12-28: 3 tests -> 2. Census test removed — its per-tag counts are fully
// subsumed by the byte-pin's exact-length toEqual (which pins the element set,
// attributes, and DOM order); the inert-click guard folded into that test.

import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import GenericPropSVG from './GenericPropSVG.jsx';

describe('GenericPropSVG', () => {
  it('forwards id, className, rest props, and ref to the root <g>', () => {
    const ref = React.createRef();
    const { container } = render(
      <GenericPropSVG id="generic-prop" className="custom-ghost" data-test="ghost" ref={ref} />
    );
    const g = container.querySelector('g');
    expect(g).toBeInTheDocument();
    expect(g).toHaveAttribute('id', 'generic-prop');
    expect(g).toHaveClass('custom-ghost');
    expect(g).toHaveAttribute('data-test', 'ghost');
    expect(ref.current).toBe(g);
  });

  it('pins the authored chip + "?" glyph signatures verbatim in DOM order and stays inert when clicked', () => {
    const { container } = render(<GenericPropSVG />);
    const ATTRS = ['x', 'y', 'width', 'height', 'rx', 'cx', 'cy', 'r', 'd', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline'];
    const sig = (el) => ATTRS
      .filter((a) => el.hasAttribute(a))
      .map((a) => `${a}=${el.getAttribute(a)}`)
      .join(' ');

    // Exact-length toEqual pins the full element census (1 rect + 1 text) AND
    // their authored attributes in DOM order — subsumes any per-tag count.
    expect(Array.from(container.querySelectorAll('rect, text')).map(sig)).toEqual([
      // Dashed placeholder chip (byte pin).
      'x=3 y=3 width=30 height=30 rx=6 fill=#8A93A6 fill-opacity=0.25 stroke=#C8CFDA stroke-width=1.5 stroke-dasharray=4 3',
      // "?" glyph (byte pin).
      'x=18 y=19 fill=#E2E6EE font-size=16 font-weight=bold text-anchor=middle dominant-baseline=central',
    ]);

    // Static art: clicking changes nothing.
    const before = container.innerHTML;
    fireEvent.click(container.querySelector('g'));
    expect(container.innerHTML).toBe(before);
  });
});
