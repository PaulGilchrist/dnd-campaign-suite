// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SVG asset lane — static decorative token, zero mocks, golden-once.
// 12 attr-spike tests -> 4 -> 3: (1) props/ref forwarding contract,
// (2) one golden pin of the ENTIRE authored art — single root <g>, five
// path bytes, all thirteen rect boxes + fills, key outline strokes (this
// subsumes the old element-census fill counts), (3) inert-click static-art
// guard. No authored interactive variants (no handlers/state/orientation
// props in BedSVG.jsx); rotation lives in PlacedItems' prop-lane <image>
// sprite transform (rotate about the footprint center), pinned by
// PlacedItems.test.jsx — not duplicated here. ItemsPanel.test.jsx renders
// this leaf unmocked (SVG-decor mocks purged 2026-11-28). Family map:
// map/*SVG.test.jsx (Altar #890, ArrowSlitWall #891, Barrel #892).
import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import BedSVG from './BedSVG';

describe('BedSVG', () => {
  it('forwards id, className, rest props, and ref to the root <g>', () => {
    const ref = React.createRef();
    const { container } = render(
      <BedSVG id="bed-1" className="custom-bed" data-test="bed-test" ref={ref} />
    );
    const g = container.querySelector('g');
    expect(g).toBeInTheDocument();
    expect(g).toHaveAttribute('id', 'bed-1');
    expect(g).toHaveClass('custom-bed');
    expect(g).toHaveAttribute('data-test', 'bed-test');
    expect(ref.current).toBe(g);
  });

  it('pins the entire authored art verbatim — one root <g>, five paths, thirteen rects', () => {
    const { container } = render(<BedSVG />);

    // Single root group — the art carries no extra wrapper layers.
    expect(container.querySelectorAll('g')).toHaveLength(1);

    // Five paths, DOM order: blanket fold line, then four wood-grain lines.
    const paths = Array.from(container.querySelectorAll('path'));
    expect(paths.map((p) => p.getAttribute('d'))).toEqual([
      'M 20 18 Q 24 17 28 18', // blanket fold line
      'M 8 10 Q 14 9 20 10', // grain top-left
      'M 8 26 Q 14 25 20 26', // grain bottom-left
      'M 56 10 Q 62 9 66 10', // grain top-right
      'M 56 26 Q 62 25 66 26', // grain bottom-right
    ]);

    // Accent styling rides with the pinned bytes.
    expect(paths[0]).toHaveAttribute('fill', 'none');
    expect(paths[0]).toHaveAttribute('stroke', '#2A4070');
    expect(paths[0]).toHaveAttribute('stroke-width', '0.5');
    expect(paths[0]).toHaveAttribute('opacity', '0.5');
    paths.slice(1).forEach((grain) => {
      expect(grain).toHaveAttribute('fill', 'none');
      expect(grain).toHaveAttribute('stroke', '#7A4E20');
      expect(grain).toHaveAttribute('stroke-width', '0.3');
      expect(grain).toHaveAttribute('opacity', '0.4');
    });

    // Thirteen rects, DOM order: frame, mattress, pillow, pillow shade/
    // highlight, blanket, blanket fold/shade/highlight, frame
    // shade/highlight/bevels. Box + fill for EVERY rect — subsumes the old
    // census fill-count assertions with exact per-element pins.
    const rects = Array.from(container.querySelectorAll('rect'));
    const boxAndFill = (r) =>
      `${r.getAttribute('x')},${r.getAttribute('y')},${r.getAttribute('width')},${r.getAttribute('height')} ${r.getAttribute('fill')}`;
    expect(rects.map(boxAndFill)).toEqual([
      '2,4,68,28 #A0652D', // frame
      '6,8,60,20 #D4A574', // mattress
      '4,10,14,16 #F5F0E8', // pillow
      '4,10,5,16 #E0DBD0', // pillow shading
      '13,10,5,16 #FAF7F2', // pillow highlight
      '20,6,46,24 #3B5998', // blanket
      '20,28,46,3 #2A4070', // blanket fold
      '20,6,12,24 #2A4070', // blanket shading
      '50,6,16,24 #4A6FB5', // blanket highlight
      '2,4,10,28 #8B5524', // left frame shading
      '58,4,12,28 #B87A3A', // right frame highlight
      '4,5,64,1.5 #C4944A', // top edge bevel
      '4,30,64,1.5 #6B3E1F', // front edge shadow
    ]);

    // Key outline strokes ride with the anchored boxes (the four outlined
    // rects; the nine shading/bevel rects carry no stroke).
    const outline = (r) =>
      `${r.getAttribute('stroke')},${r.getAttribute('stroke-width')}`;
    expect([rects[0], rects[1], rects[2], rects[5]].map(outline)).toEqual([
      '#6B3E1F,0.8', // frame
      '#B87A3A,0.5', // mattress
      '#D4CFC4,0.5', // pillow
      '#2A4070,0.5', // blanket
    ]);
  });

  it('stays inert when clicked — decorative art, no handlers', () => {
    const { container } = render(<BedSVG />);

    // Static art: clicking changes nothing.
    const before = container.innerHTML;
    fireEvent.click(container.querySelector('g'));
    expect(container.innerHTML).toBe(before);
  });
});