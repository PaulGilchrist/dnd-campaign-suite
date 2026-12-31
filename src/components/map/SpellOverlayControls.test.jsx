// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Component-level contract for SpellOverlayControls: shape picker + DEFAULTS
// reset, per-shape param face (labels, fallbacks, writes, declared-bounds
// clamping), armed-only copy, active-list counting/skipping, and remove/
// Clear-All wiring. Sibling split: same-shape chip identity (label/tooltip/
// aria) lives in SpellOverlayControls.chip-label.test.jsx; the unarmed
// manage-only face (disabled controls, both placement hints absent) in
// SpellOverlayControls.unarmed-params.test.jsx; toolbar-owned mount gating
// and setter fan-out in MapToolbar.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellOverlayControls from './SpellOverlayControls.jsx';
import { OverlayShape, DEFAULTS } from '../../models/SpellOverlay.js';

// Mirrors PARAM_FIELDS in the component: numeric inputs + label/fallback per
// shape, plus the armed placement hint (drag-for-angle for CONE/LINE/CUBE).
// Pinning labels here also locks the cone rename to `Cone Spread (°)` — the
// old `Angle (°)` label collided with the hint's ORIENTATION meaning
// (backlog FU 2026-11-09) — while the param key stays the contract.
const SHAPE_CASES = [
  { shape: OverlayShape.SPHERE, hint: 'Click map to place', fields: [{ param: 'radiusFt', label: 'Radius (ft)', fallback: 20 }, { param: 'heightFt', label: 'Elevation (ft)', fallback: 0 }] },
  { shape: OverlayShape.CYLINDER, hint: 'Click map to place', fields: [{ param: 'radiusFt', label: 'Radius (ft)', fallback: 20 }, { param: 'heightFt', label: 'Elevation (ft)', fallback: 0 }] },
  { shape: OverlayShape.CUBE, hint: 'Click map to place, drag for angle', fields: [{ param: 'sizeFt', label: 'Size (ft)', fallback: 15 }, { param: 'heightFt', label: 'Elevation (ft)', fallback: 0 }] },
  { shape: OverlayShape.CONE, hint: 'Click map to place, drag for angle', fields: [{ param: 'distanceFt', label: 'Distance (ft)', fallback: 60 }, { param: 'coneAngle', label: 'Cone Spread (°)', fallback: 90 }, { param: 'heightFt', label: 'Elevation (ft)', fallback: 0 }] },
  { shape: OverlayShape.LINE, hint: 'Click map to place, drag for angle', fields: [{ param: 'distanceFt', label: 'Distance (ft)', fallback: 60 }, { param: 'widthFt', label: 'Width (ft)', fallback: 5 }, { param: 'heightFt', label: 'Elevation (ft)', fallback: 0 }] },
];

const PREV_PARAMS = { radiusFt: 20, sizeFt: 15, distanceFt: 60, coneAngle: 90, widthFt: 5, heightFt: 0 };

describe('SpellOverlayControls', () => {
  const setSelectedShape = vi.fn();
  const setShapeParams = vi.fn();
  const onRemoveOverlay = vi.fn();
  const onClearAll = vi.fn();
  const onCancelMode = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (props = {}) =>
    render(<SpellOverlayControls
      selectedShape={OverlayShape.SPHERE}
      setSelectedShape={setSelectedShape}
      shapeParams={{}}
      setShapeParams={setShapeParams}
      overlays={[]}
      onRemoveOverlay={onRemoveOverlay}
      onClearAll={onClearAll}
      onCancelMode={onCancelMode}
      isActive={false}
      {...props}
    />);

  // Resolve what setShapeParams received (updater fn from param edits, or DEFAULTS object on shape change).
  const appliedParams = () => {
    const arg = setShapeParams.mock.calls.at(-1)[0];
    return typeof arg === 'function' ? arg(PREV_PARAMS) : arg;
  };

  it('shape picker lists every shape, mirrors the current selection, and resets params to the new shape defaults on change', () => {
    renderComponent({ selectedShape: OverlayShape.CONE, isActive: true });
    expect(screen.getByText('Spell Overlay')).toBeInTheDocument();
    const select = screen.getByRole('combobox');
    expect(select).toHaveValue(OverlayShape.CONE);
    expect(screen.getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Sphere', 'Cylinder', 'Cube', 'Cone', 'Line']);
    fireEvent.change(select, { target: { value: OverlayShape.CYLINDER } });
    expect(setSelectedShape).toHaveBeenCalledWith(OverlayShape.CYLINDER);
    expect(appliedParams()).toEqual(DEFAULTS[OverlayShape.CYLINDER]);
  });

  it('shows cancel button only when active and calls onCancelMode when clicked', () => {
    const { unmount } = renderComponent();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    unmount();

    renderComponent({ isActive: true });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancelMode).toHaveBeenCalled();
  });

  it.each(SHAPE_CASES)('$shape: shows $hint and edits each labeled param with its fallback', ({ shape, hint, fields }) => {
    renderComponent({ selectedShape: shape, isActive: true });
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(fields.length);
    fields.forEach((field) => {
      const input = screen.getByLabelText(field.label);
      expect(input).toHaveValue(field.fallback);
      fireEvent.change(input, { target: { value: '25' } });
      expect(appliedParams()).toEqual(expect.objectContaining({ [field.param]: 25 }));
    });
  });

  // Falsy-param law (bug-overlay-falsy-param-placement-silent-ghost): 0 and
  // below-min values clamp to the field's declared min, non-numeric/empty
  // input re-coerces to the field's fallback — the face (`value ?? fallback`)
  // and the placed row always agree, so a placement never POSTs a size the
  // server refuses with a named 400.
  it('clamps below-min input to the field min and unparseable input to the fallback', () => {
    renderComponent({ selectedShape: OverlayShape.SPHERE, isActive: true });
    const input = screen.getByLabelText('Radius (ft)');
    for (const [value, expected] of [['0', 5], ['-3', 5], ['4', 5], ['not-a-number', 20], ['', 20]]) {
      fireEvent.change(input, { target: { value } });
      expect(appliedParams()).toEqual(expect.objectContaining({ radiusFt: expected }));
    }
    // At/above the floor the typed value is kept verbatim.
    fireEvent.change(input, { target: { value: '25' } });
    expect(appliedParams()).toEqual(expect.objectContaining({ radiusFt: 25 }));
  });

  // Criterion parity: the clamp enforces the CEILING a field declares (the
  // backlog 2026-12-06 BH hole — cone spread said max=360 while state carried
  // 400) and must NOT fabricate one where none is declared (Distance).
  it('enforces each field declared bounds: ceiling only where declared, floor everywhere', () => {
    renderComponent({ selectedShape: OverlayShape.CONE, isActive: true });
    const spread = screen.getByLabelText('Cone Spread (°)');
    expect(spread).toHaveAttribute('max', '360');
    for (const [value, expected] of [['400', 360], ['361', 360], ['360', 360], ['1', 1], ['0', 1]]) {
      fireEvent.change(spread, { target: { value } });
      expect(appliedParams()).toEqual(expect.objectContaining({ coneAngle: expected }));
    }
    // Distance declares no max — the clamp must not fabricate one, but still floors.
    const distance = screen.getByLabelText('Distance (ft)');
    fireEvent.change(distance, { target: { value: '2' } });
    expect(appliedParams()).toEqual(expect.objectContaining({ distanceFt: 5 }));
    fireEvent.change(distance, { target: { value: '600' } });
    expect(appliedParams()).toEqual(expect.objectContaining({ distanceFt: 600 }));
  });

  // The input face mirrors STATE, never a fallback lie: a stored 0 (only
  // reachable via non-panel producers now) must render 0, not 20 — the old
  // `value || fallback` face promised radius 20 while the placed row
  // carried 0 (bug-overlay-falsy-param-placement-silent-ghost).
  it('renders the stored value verbatim, never masking it with the fallback', () => {
    renderComponent({ selectedShape: OverlayShape.SPHERE, isActive: true, shapeParams: { radiusFt: 0 } });
    expect(screen.getByLabelText('Radius (ft)')).toHaveValue(0);
  });

  it('shows the params-apply-to-next-placement hint while armed', () => {
    renderComponent({ isActive: true });
    expect(screen.getByText('Params apply to the next placement only')).toBeInTheDocument();
  });

  // Panel fixtures must be renderable overlays — malformed rows are skipped
  // by design now (no phantom "Active (N)" rows, backlog 2026-11-02 BD).
  const validOverlay = (item) => ({
    startGridX: 1,
    startGridY: 1,
    radiusFt: 20,
    sizeFt: 15,
    distanceFt: 60,
    coneAngle: 53,
    widthFt: 5,
    heightFt: 0,
    color: 'rgba(255,80,60,0.07)',
    mapName: 'test-map',
    ...item,
  });

  it('hides the active section when every row is malformed', () => {
    renderComponent({ overlays: [{ id: 'junk', shape: 'sphere', x: 1, y: 1, radius: 5 }] });
    expect(screen.queryByText(/Active/)).not.toBeInTheDocument();
  });

  it('lists only valid rows with an honest count and shape+cell labels', () => {
    const overlays = [
      validOverlay({ id: 'o1', shape: OverlayShape.CUBE }),
      validOverlay({ id: 'o2', shape: OverlayShape.CONE }),
      { id: 'junk-1', shape: 'sphere', x: 5, y: 5, radius: 20 },
      { id: 'junk-2', name: 'Fireball', level: 3 },
      { id: 'junk-3', shape: 'unknown-shape', startGridX: 0, startGridY: 0 },
    ];
    const { container } = renderComponent({ overlays });
    expect(screen.getByText('Active (2)')).toBeInTheDocument();
    const items = container.querySelectorAll('.spell-overlay-item');
    expect(items).toHaveLength(2);
    expect(Array.from(items, (i) => i.querySelector('span').textContent))
      .toEqual(['Cube (1,1)', 'Cone (1,1)']);
  });

  it('calls onRemoveOverlay with the clicked chip id and onClearAll from the active list', () => {
    const { container } = renderComponent({ overlays: [validOverlay({ id: 'o1', shape: OverlayShape.CUBE })] });
    fireEvent.click(container.querySelector('.spell-overlay-item button'));
    expect(onRemoveOverlay).toHaveBeenCalledTimes(1);
    expect(onRemoveOverlay).toHaveBeenCalledWith('o1');
    fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });
});