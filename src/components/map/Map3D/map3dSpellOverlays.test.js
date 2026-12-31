// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: overlay SHAPE -> exact 3D scene-graph bytes using REAL THREE (geometry,
// material, outline, group transform of one createOverlayGroup call).
// Distinct seams: useSpellHandlers #913 (2D draft + shapeParams bytes),
// sseHandlers-overlay #873 (SSE payload bodies), useSpellOverlay #914 (persistence),
// Map3D.test.jsx #925 (verbatim overlays-prop forwarding; THREE never loaded there).
// Update/remove/dispose semantics live in the map3dScene rebuild lane, not here.
// Goldens #815: expected bytes are literals hand-derived ONCE from the fixtures
// (1 ft = 8 units; EFFECT_HEIGHT = 80 units = 10 ft), never re-run source formulas.
import * as THREE from 'three';
import { describe, it, expect, vi } from 'vitest';
import { createOverlayGroup, parseOverlayColor, ghostOverlayColor, GHOST_PREVIEW_ALPHA } from './map3dSpellOverlays.js';
import { OverlayShape } from '../../../models/SpellOverlay.js';

// rgba(255,80,60,·) converted sRGB->linear: g = ((80/255+0.055)/1.055)^2.4,
// b = ((60/255+0.055)/1.055)^2.4, r = 1 (hand-derived golden, #815).
const GOLDEN_LINEAR_RGB = [1, 0.080220, 0.045186];

const expectGoldenColor = (color) => {
    expect(color.r).toBeCloseTo(GOLDEN_LINEAR_RGB[0], 5);
    expect(color.g).toBeCloseTo(GOLDEN_LINEAR_RGB[1], 5);
    expect(color.b).toBeCloseTo(GOLDEN_LINEAR_RGB[2], 5);
};

const makeOverlay = (overrides = {}) => ({
    id: 'o1',
    shape: OverlayShape.SPHERE,
    startGridX: 2,
    startGridY: 3,
    angle: 0,
    radiusFt: 20,
    coneAngle: 0,
    widthFt: 0,
    distanceFt: 0,
    sizeFt: 0,
    heightFt: 0,
    color: 'rgba(255,80,60,0.35)',
    ...overrides,
});

// Each row: fixture overrides + every byte the builder must emit in local space
// (+X east, +Z south, +Y up; ft x 8 = units; cones: apex at origin, opens +X).
// `lit` marks the sphere lane (MeshLambertMaterial — the volume-shading fix,
// map-visual-polish Phase 2 item 14); `rim` is the grounding line: the sphere
// gets a floor ring (the 2D circle stroke's 3D twin), everything else the
// EdgesGeometry outline.
const SHAPE_CASES = [
    {
        name: 'sphere (lit volume dome + base rim ring, floor-seated)',
        overlay: {},
        x: 100, z: -50,
        rotationY: 0,
        meshType: 'SphereGeometry',
        params: { radius: 160, thetaStart: 0, thetaLength: Math.PI / 2 }, // 20 ft, upper hemisphere
        bboxMin: [-160, 0, -160],
        bboxMax: [160, 160, 160],
        rim: 'ring',
    },
    {
        name: 'cylinder (floor to EFFECT_HEIGHT, outlined)',
        overlay: { shape: OverlayShape.CYLINDER },
        x: 0, z: 0,
        rotationY: 0,
        meshType: 'CylinderGeometry',
        params: { radiusTop: 160, radiusBottom: 160, height: 80 },
        bboxMin: [-160, 0, -160],
        bboxMax: [160, 80, 160],
        rim: 'edges',
    },
    {
        name: 'cube (size^3 on floor, angle 90 -> rotation.y = -PI/2)',
        overlay: { shape: OverlayShape.CUBE, sizeFt: 15, angle: 90 },
        x: 0, z: 0,
        rotationY: -1.5708,
        meshType: 'BoxGeometry',
        params: { width: 120, height: 120, depth: 120 }, // 15 ft
        bboxMin: [-60, 0, -60],
        bboxMax: [60, 120, 60],
        rim: 'edges',
    },
    {
        name: 'cone 60deg (apex at origin)',
        overlay: { shape: OverlayShape.CONE, distanceFt: 60, coneAngle: 60 },
        x: 0, z: 0,
        rotationY: 0,
        meshType: 'ConeGeometry',
        params: { height: 480, radius: 277.12813 }, // 480 x tan(30deg)
        bboxMin: [0, -277.128, -277.128],
        bboxMax: [480, 277.128, 277.128],
        rim: 'edges',
    },
    {
        name: 'cone 200deg (past 180deg: base radius capped at distance, not the negative tan)',
        overlay: { shape: OverlayShape.CONE, distanceFt: 60, coneAngle: 200 },
        x: 0, z: 0,
        rotationY: 0,
        meshType: 'ConeGeometry',
        // Discriminating golden: tan(100deg) = -5.67 -> radius would be -2721
        // if the >= π/2 cap branch were removed; the cap emits 480.
        params: { height: 480, radius: 480 },
        bboxMin: [0, -480, -480],
        bboxMax: [480, 480, 480],
        rim: 'edges',
    },
    {
        name: 'cone 360deg (full cylinder fallback)',
        overlay: { shape: OverlayShape.CONE, distanceFt: 60, coneAngle: 360 },
        x: 0, z: 0,
        rotationY: 0,
        meshType: 'CylinderGeometry',
        params: { radiusTop: 480, radiusBottom: 480, height: 80 },
        bboxMin: [-480, 0, -480],
        bboxMax: [480, 80, 480],
        rim: 'edges',
    },
    {
        name: 'line (beam along +X)',
        overlay: { shape: OverlayShape.LINE, distanceFt: 60, widthFt: 5 },
        x: 0, z: 0,
        rotationY: 0,
        meshType: 'BoxGeometry',
        params: { width: 480, height: 80, depth: 40 }, // 60 ft long, 5 ft wide
        bboxMin: [0, 0, -20],
        bboxMax: [480, 80, 20],
        rim: 'edges',
    },
];

describe('createOverlayGroup', () => {
    it.each(SHAPE_CASES)(
        'builds $name with exact geometry, material, outline, and group bytes',
        ({ overlay, x, z, rotationY, meshType, params, bboxMin, bboxMax, rim }) => {
            const group = createOverlayGroup(THREE, makeOverlay(overlay), x, z);

            expect(group.position.toArray()).toEqual([x, 0, z]);
            expect(group.rotation.y).toBeCloseTo(rotationY, 4);

            const mesh = group.children[0];
            expect(mesh).toBeInstanceOf(THREE.Mesh);
            expect(mesh.geometry.type).toBe(meshType);
            for (const [key, expected] of Object.entries(params)) {
                expect(mesh.geometry.parameters[key]).toBeCloseTo(expected, 4);
            }
            mesh.geometry.computeBoundingBox();
            const min = mesh.geometry.boundingBox.min.toArray();
            const max = mesh.geometry.boundingBox.max.toArray();
            bboxMin.forEach((v, i) => expect(min[i]).toBeCloseTo(v, 3));
            bboxMax.forEach((v, i) => expect(max[i]).toBeCloseTo(v, 3));

            const material = mesh.material;
            // EVERY volume is lit (owner feedback 2026-12-31: an unlit cone
            // "looked 2D") — Lambert shading + a self-glow is what reads as a
            // 3D volume in unlit dungeon corners.
            expect(material).toBeInstanceOf(THREE.MeshLambertMaterial);
            expectGoldenColor(material.color);
            expect(material.transparent).toBe(true);
            expect(material.opacity).toBeCloseTo(0.35);
            expect(material.depthTest).toBe(false);
            expect(material.depthWrite).toBe(false);
            expect(material.side).toBe(THREE.DoubleSide);
            expect(mesh.renderOrder).toBe(1001);
            expectGoldenColor(material.emissive);
            expect(material.emissiveIntensity).toBeCloseTo(0.35);

            expect(group.children).toHaveLength(2);
            const rimLine = group.children[1];
            expectGoldenColor(rimLine.material.color);
            expect(rimLine.material.opacity).toBeCloseTo(0.2);
            expect(rimLine.renderOrder).toBe(1002);
            if (rim === 'edges') {
                expect(rimLine).toBeInstanceOf(THREE.LineSegments);
                expect(rimLine.geometry.type).toBe('EdgesGeometry');
            } else {
                // Base ring: a flat circle on the floor at the dome radius.
                expect(rimLine).toBeInstanceOf(THREE.Line);
                rimLine.geometry.computeBoundingBox();
                const rmin = rimLine.geometry.boundingBox.min.toArray();
                const rmax = rimLine.geometry.boundingBox.max.toArray();
                expect(rmin[1]).toBeCloseTo(0.5, 6);
                expect(rmax[1]).toBeCloseTo(0.5, 6);
                expect(rmax[0]).toBeCloseTo(160, 3);
            }
        }
    );

    it('returns null for a missing overlay, missing shape, or unknown shape without throwing', () => {
        expect(createOverlayGroup(THREE, null, 0, 0)).toBeNull();
        expect(createOverlayGroup(THREE, makeOverlay({ shape: undefined }), 0, 0)).toBeNull();
        expect(createOverlayGroup(THREE, makeOverlay({ shape: 'hexagon' }), 0, 0)).toBeNull();
    });
});

describe('elevation (owner ruling 2026-12-31)', () => {
    it('lifts every shape by ftToUnits(heightFt) — 20 ft = 160 units at 1 ft = 8 units', () => {
        const sphere = createOverlayGroup(THREE, makeOverlay({ heightFt: 20 }), 100, -50);
        expect(sphere.position.toArray()).toEqual([100, 160, -50]);
        const cylinder = createOverlayGroup(THREE, makeOverlay({ shape: OverlayShape.CYLINDER, heightFt: 10 }), 0, 0);
        expect(cylinder.position.toArray()).toEqual([0, 80, 0]);
    });

    it('airborne sphere is a FULL sphere (thetaLength π), not the floor dome', () => {
        const group = createOverlayGroup(THREE, makeOverlay({ heightFt: 20, radiusFt: 20 }), 0, 0);
        const mesh = group.children[0];
        expect(mesh.geometry.type).toBe('SphereGeometry');
        expect(mesh.geometry.parameters.thetaLength).toBeCloseTo(Math.PI, 4);
        mesh.geometry.computeBoundingBox();
        // Full sphere spans -r..+r on Y (centered), unlike the floor dome's 0..r.
        expect(mesh.geometry.boundingBox.min.y).toBeCloseTo(-160, 3);
        expect(mesh.geometry.boundingBox.max.y).toBeCloseTo(160, 3);
    });

    it('airborne sphere drops the floor rim ring (mesh only); the floor dome keeps it', () => {
        const airborne = createOverlayGroup(THREE, makeOverlay({ heightFt: 20 }), 0, 0);
        expect(airborne.children).toHaveLength(1); // mesh, no ring
        const floor = createOverlayGroup(THREE, makeOverlay({ heightFt: 0 }), 0, 0);
        expect(floor.children).toHaveLength(2); // mesh + rim ring
    });

    it('floor rows stay byte-identical: heightFt 0 → y = 0', () => {
        const group = createOverlayGroup(THREE, makeOverlay({ heightFt: 0 }), 100, -50);
        expect(group.position.toArray()).toEqual([100, 0, -50]);
    });

    // 3D presence floor (owner feedback 2026-12-31): the row's thin 0.07 fill
    // is a 2D tint; a 3D volume that thin is a flat wash. The 3D surface lifts
    // it to the floor so the shading reads — the stored row color is untouched.
    it('lifts a thin row alpha to the 3D presence floor without touching the row', () => {
        const thin = createOverlayGroup(THREE, makeOverlay({ color: 'rgba(255,80,60,0.07)' }), 0, 0);
        expect(thin.children[0].material.opacity).toBeCloseTo(0.2, 6);
        // A row already above the floor keeps its own alpha verbatim.
        const rich = createOverlayGroup(THREE, makeOverlay({ color: 'rgba(255,80,60,0.35)' }), 0, 0);
        expect(rich.children[0].material.opacity).toBeCloseTo(0.35, 6);
    });

    // Breath-weapon cone (owner ruling 2026-12-31): the narrow end (apex) is
    // pinned to the caster's floor cell and ONLY the wide end (base) rides the
    // elevation — a tilted cone, never a rigidly lifted one.
    it('breath cone: apex stays on the floor, the wide end rides the elevation', () => {
        const coneOpts = { shape: 'cone', distanceFt: 60, coneAngle: 60 };
        const floor = createOverlayGroup(THREE, makeOverlay({ ...coneOpts, heightFt: 0 }), 0, 0);
        const airborne = createOverlayGroup(THREE, makeOverlay({ ...coneOpts, heightFt: 20 }), 0, 0);
        // The cone's group NEVER rides heightFt (the apex must stay at the caster).
        expect(floor.position.y).toBe(0);
        expect(airborne.position.y).toBe(0);
        // Floor cone: horizontal, slant = the horizontal reach, base straddles
        // y=0 symmetrically (the base disc is vertical, centred on the floor).
        expect(floor.children[0].geometry.parameters.height).toBeCloseTo(480, 3);
        // Airborne cone: the slant is longer (apex→lifted base) and the volume
        // biases UPWARD — the wide end reaches higher than the floor cone's.
        expect(airborne.children[0].geometry.parameters.height).toBeCloseTo(Math.hypot(480, 160), 3);
        airborne.children[0].geometry.computeBoundingBox();
        floor.children[0].geometry.computeBoundingBox();
        expect(airborne.children[0].geometry.boundingBox.max.y)
            .toBeGreaterThan(floor.children[0].geometry.boundingBox.max.y);
        expect(airborne.children[0].geometry.boundingBox.max.y).toBeGreaterThan(0);
    });
});

describe('ghostOverlayColor (wand placement cursor)', () => {
    it('rewrites the trailing alpha to the ghost level', () => {
        expect(GHOST_PREVIEW_ALPHA).toBe(0.3);
        expect(ghostOverlayColor('rgba(255,80,60,0.07)')).toBe(`rgba(255,80,60,${GHOST_PREVIEW_ALPHA})`);
    });

    it('passes a non-rgba color through untouched (parseOverlayColor owns the refusal)', () => {
        expect(ghostOverlayColor('not-a-color')).toBe('not-a-color');
        expect(ghostOverlayColor(undefined)).toBeUndefined();
    });
});

describe('parseOverlayColor', () => {
    it.each([
        { label: 'parses valid rgba to the golden linear color and alpha', input: 'rgba(255,80,60,0.35)', alpha: 0.35, errors: false },
        { label: 'tolerates whitespace inside rgba()', input: 'rgba( 255 , 80 , 60 , 0.35 )', alpha: 0.35, errors: false },
        { label: 'falls back to default rgba(255,80,60,0.07) and logs for bad input', input: 'not-a-color', alpha: 0.07, errors: true },
    ])('$label', ({ input, alpha, errors }) => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { color, alpha: parsedAlpha } = parseOverlayColor(THREE, input);
        expectGoldenColor(color);
        expect(parsedAlpha).toBeCloseTo(alpha);
        expect(spy).toHaveBeenCalledTimes(errors ? 1 : 0);
        spy.mockRestore();
    });
});
