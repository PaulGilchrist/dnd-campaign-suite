// @maintained-by-ai 2026-12-06
// ─── Lane: PARAM_BOUNDS + isValidOverlay size-param bounds (backlog 2026-12-06 BH) ──
// The panel inputs declare [min,max] (the cone spread even declares max=360)
// but a crafted coneAngle:400 used to pass every validator and persist to
// disk. These tests pin the canonical bounds table and the shared client
// guard isValidOverlay — the server route imports the SAME PARAM_BOUNDS/
// isParamInBounds (server/routes/spell-overlay.js), so one table, every lane.
// Sibling split: SpellOverlay.test.js owns geometry/DEFAULTS; the panel clamp
// face lives in SpellOverlayControls.test.jsx.
import { describe, it, expect } from 'vitest';
import { PARAM_BOUNDS, isParamInBounds, isValidOverlay, createOverlay } from './SpellOverlay.js';

describe('PARAM_BOUNDS', () => {
  it('pins the panel-declared [min,max] for every size param', () => {
    // Mirrors PARAM_FIELDS in src/components/map/SpellOverlayControls.jsx —
    // if the panel changes a declaration, this pin (and the controls clamp
    // tests) change with it.
    expect(PARAM_BOUNDS).toEqual({
      radiusFt: { min: 5 },
      sizeFt: { min: 5 },
      distanceFt: { min: 5 },
      widthFt: { min: 5 },
      coneAngle: { min: 1, max: 360 },
    });
  });

  it('isParamInBounds: inclusive edges, open ceilings default to unbounded', () => {
    expect(isParamInBounds('coneAngle', 1)).toBe(true);
    expect(isParamInBounds('coneAngle', 360)).toBe(true);
    expect(isParamInBounds('coneAngle', 0.5)).toBe(false);
    expect(isParamInBounds('coneAngle', 360.1)).toBe(false);
    expect(isParamInBounds('coneAngle', 400)).toBe(false);
    expect(isParamInBounds('radiusFt', 5)).toBe(true);
    expect(isParamInBounds('radiusFt', 4.9)).toBe(false);
    // No declared ceiling on the ft params — a 5000-ft radius is out of the
    // panel's way, not out of bounds.
    expect(isParamInBounds('radiusFt', 5000)).toBe(true);
    // Keys with no declared bounds (angle, color, …) always pass.
    expect(isParamInBounds('angle', 9999)).toBe(true);
  });
});

describe('isValidOverlay — size params must sit inside PARAM_BOUNDS', () => {
  const COLOR = 'rgba(255,80,60,0.07)';
  const row = (shape, overrides) => ({
    id: 'ov-1',
    shape,
    startGridX: 3,
    startGridY: 4,
    angle: 0,
    color: COLOR,
    mapName: 'test-map',
    ...overrides,
  });

  it('rejects the BH witness row: a cone with coneAngle 400', () => {
    expect(isValidOverlay(row('cone', { distanceFt: 60, coneAngle: 400 }))).toBe(false);
    // Edge stays honest: 360 is IN bounds, 1 is IN bounds, below 1 is not.
    expect(isValidOverlay(row('cone', { distanceFt: 60, coneAngle: 360 }))).toBe(true);
    expect(isValidOverlay(row('cone', { distanceFt: 60, coneAngle: 1 }))).toBe(true);
    expect(isValidOverlay(row('cone', { distanceFt: 60, coneAngle: 0.5 }))).toBe(false);
  });

  it.each([
    ['sphere below min radius', row('sphere', { radiusFt: 2 }), false],
    ['sphere at min radius', row('sphere', { radiusFt: 5 }), true],
    ['cube below min size', row('cube', { sizeFt: 4 }), false],
    ['line below min width', row('line', { distanceFt: 60, widthFt: 4 }), false],
    ['cone below min distance', row('cone', { distanceFt: 3, coneAngle: 53 }), false],
  ])('%s → %s', (_label, overlay, expected) => {
    expect(isValidOverlay(overlay)).toBe(expected);
  });

  it('only screens the shape-relevant keys — DEFAULTS 0-bytes on irrelevant params stay valid', () => {
    // A sphere row carries coneAngle/widthFt/distanceFt/sizeFt = 0 (DEFAULTS);
    // the bounds check must NOT touch keys its shape never renders from.
    expect(isValidOverlay(createOverlay('sphere', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('cone', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('line', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    // An out-of-bounds value on an IRRELEVANT key cannot poison a valid row.
    expect(isValidOverlay(row('sphere', { radiusFt: 20, coneAngle: 400 }))).toBe(true);
  });
});

// Per-active-map scope law (owner ruling 2026-12-06, run BH): every row names
// the map (slug) it was placed on. A mapless row belongs to no board, so it is
// invalid — the server GET/boot screens drop pre-existing mapless rows through
// this same guard (cold migration, no legacy dual-read branch).
describe('isValidOverlay — mapName scope law', () => {
  const base = {
    id: 'ov-1', shape: 'sphere', startGridX: 3, startGridY: 4, angle: 0,
    radiusFt: 20, color: 'rgba(255,80,60,0.07)',
  };

  it.each([
    ['absent mapName', {}],
    ['empty mapName', { mapName: '' }],
    ['blank mapName', { mapName: '   ' }],
    ['non-string mapName', { mapName: 42 }],
    ['null mapName', { mapName: null }],
  ])('rejects a row with %s', (_label, extra) => {
    expect(isValidOverlay({ ...base, ...extra })).toBe(false);
  });

  it('accepts the canonical createOverlay row + stamped mapName', () => {
    expect(isValidOverlay({ ...base, mapName: 'test-map' })).toBe(true);
    expect(isValidOverlay(createOverlay('sphere', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
  });
});

// Row-identity law (backlog 2026-12-06 BJ run): every row carries a non-empty
// string id — the add lane dedups BY id and the remove lane needs an
// overlayId, so an id-less row is silently discarded or lands individually
// unremovable. The client producer (createOverlay) always stamps safeUuid();
// the guard closes the crafted-input face, and the server route's
// overlayShapeProblem names the same law with its 400 copy (one canonical
// shape on both sides).
describe('isValidOverlay — id law', () => {
  const base = {
    shape: 'sphere', startGridX: 3, startGridY: 4, angle: 0,
    radiusFt: 20, color: 'rgba(255,80,60,0.07)', mapName: 'test-map',
  };

  it.each([
    ['absent id', {}],
    ['empty id', { id: '' }],
    ['blank id', { id: '   ' }],
    ['non-string id', { id: 42 }],
    ['null id', { id: null }],
  ])('rejects a row with %s', (_label, extra) => {
    expect(isValidOverlay({ ...base, ...extra })).toBe(false);
  });

  it('accepts the createOverlay row — its safeUuid id always satisfies the law', () => {
    expect(isValidOverlay({ ...base, id: 'ov-1' })).toBe(true);
    expect(isValidOverlay(createOverlay('sphere', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
  });
});

// Row-identity law (backlog 2026-12-06 BJ run): every row carries a non-empty
// string id — the add lane dedups BY id and the remove lane needs an
// overlayId, so an id-less row is either silently discarded or an
// individually-unremovable resident. The server route imports the SAME
// isValidOverlayId predicate (server/routes/spell-overlay.js), so one law,
// both sides: the crafted-POST face 400s, never lands.
describe('isValidOverlay — row-identity (id) law', () => {
  const { id, ...base } = {
    id: 'ov-1', shape: 'sphere', startGridX: 3, startGridY: 4, angle: 0,
    radiusFt: 20, color: 'rgba(255,80,60,0.07)', mapName: 'test-map',
  };
  void id;

  it.each([
    ['absent id', {}],
    ['empty id', { id: '' }],
    ['blank id', { id: '   ' }],
    ['non-string id', { id: 42 }],
    ['null id', { id: null }],
  ])('rejects a row with %s', (_label, extra) => {
    expect(isValidOverlay({ ...base, ...extra })).toBe(false);
  });

  it('accepts the canonical createOverlay row (safeUuid id stamped)', () => {
    expect(isValidOverlay(createOverlay('sphere', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
  });
});

// Prototype-lookup hardening (owner ticket #265): the shape check used to be a
// bare SHAPE_SIZE_KEYS[shape] bracket access — Object.prototype members
// ('constructor', '__proto__', 'toString' …) resolve truthy through the
// literal's prototype, so a JSON-expressible crafted row PASSED the
// known-shape check and then THREW at sizeKeys.every (a render-phase crash →
// ErrorBoundary, and a pre-guard persisted row could wedge the boot screen).
// The lookup is now Object.hasOwn-gated, so these rows are rejected exactly
// like any unknown shape — cleanly, never thrown. The server twin
// (overlayShapeProblem in server/routes/spell-overlay.js) rides the same law
// with its named-400 copy.
describe('isValidOverlay — shape law: prototype-chain names rejected, never thrown', () => {
  const base = {
    id: 'ov-1', startGridX: 3, startGridY: 4, angle: 0,
    radiusFt: 20, color: 'rgba(255,80,60,0.07)', mapName: 'test-map',
  };

  it.each([
    ['constructor', 'constructor'],
    ['__proto__', '__proto__'],
    ['toString', 'toString'],
    ['hasOwnProperty', 'hasOwnProperty'],
    ['valueOf', 'valueOf'],
  ])('rejects shape %s cleanly — false, no throw', (_label, shape) => {
    const row = { ...base, shape };
    expect(() => isValidOverlay(row)).not.toThrow();
    expect(isValidOverlay(row)).toBe(false);
  });

  it('every real OverlayShape value is still accepted (verdicts byte-identical)', () => {
    expect(isValidOverlay(createOverlay('sphere', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('cylinder', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('cube', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('cone', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
    expect(isValidOverlay(createOverlay('line', 1, 1, 0, { mapName: 'test-map' }))).toBe(true);
  });
});
