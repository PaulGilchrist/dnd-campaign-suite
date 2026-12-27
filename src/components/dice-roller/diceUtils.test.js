// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:56:13
// Pure dice-math contract for the 3D stage (ported from dnd-tools'
// dice-roller package, plus the percentile-pair sum this project added for
// the tray's d100). The scene/rendering lanes live in diceScene.test.js and
// DiceStage.test.jsx.
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
    DIE_TYPES,
    computeTargetQuaternion,
    displayValueFor,
    faceMappingUrl,
    modelUrl,
    percentileValue,
    rollDie,
} from './diceUtils';

describe('DIE_TYPES', () => {
    it('lists the six polyhedral dice in bar order, each with its face count', () => {
        expect(DIE_TYPES.map((d) => d.type)).toEqual(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);
        for (const { type, sides } of DIE_TYPES) {
            expect(sides).toBe(Number(type.slice(1)));
        }
    });
});

describe('displayValueFor', () => {
    it('reads a d10 zero as 10 and passes every other face through', () => {
        expect(displayValueFor('d10', 0)).toBe(10);
        expect(displayValueFor('d10', 7)).toBe(7);
        expect(displayValueFor('d20', 20)).toBe(20);
        expect(displayValueFor('d4', 3)).toBe(3);
        // The zero→max reading is d10-only — never a generic rule.
        expect(displayValueFor('d6', 0)).toBe(0);
    });
});

describe('percentileValue (the tray d100 pair)', () => {
    it('sums the raw face values, with double zero reading 100 — never 0', () => {
        expect(percentileValue(3, 7)).toBe(37);
        expect(percentileValue(0, 7)).toBe(7);
        expect(percentileValue(9, 0)).toBe(90);
        expect(percentileValue(4, 4)).toBe(44);
        expect(percentileValue(0, 0)).toBe(100);
    });
});

describe('rollDie', () => {
    const faces = [{ value: 5 }, { value: 11 }, { value: 17 }];

    it('maps an injected roll onto a face: 0 → first, mid → middle, 1 → clamped last', () => {
        expect(rollDie(faces, () => 0).value).toBe(5);
        expect(rollDie(faces, () => 0.5).value).toBe(11);
        expect(rollDie(faces, () => 1).value).toBe(17);
    });

    it('defaults to Math.random and only ever returns a face from the mapping', () => {
        for (let i = 0; i < 50; i += 1) {
            const face = rollDie(faces);
            expect(faces).toContainEqual(face);
        }
    });
});

describe('asset paths', () => {
    it('points at the shipped /models/dice/ assets', () => {
        expect(modelUrl('d20')).toBe('/models/dice/d20.glb');
        expect(faceMappingUrl()).toBe('/models/dice/dice-faces.json');
    });
});

describe('computeTargetQuaternion', () => {
    const apply = (q, v) => new Vector3(v[0], v[1], v[2]).applyQuaternion(q);

    it('is the identity when the face already looks at the camera upright', () => {
        const q = computeTargetQuaternion([0, 0, 1], [0, 1, 0]);
        expect(q.x).toBeCloseTo(0, 6);
        expect(q.y).toBeCloseTo(0, 6);
        expect(q.z).toBeCloseTo(0, 6);
        expect(q.w).toBeCloseTo(1, 6);
    });

    it('turns a +X face to the camera with its number upright', () => {
        const q = computeTargetQuaternion([1, 0, 0], [0, 0, 1]);
        const n = apply(q, [1, 0, 0]);
        const u = apply(q, [0, 0, 1]);
        expect(n.x).toBeCloseTo(0, 6);
        expect(n.y).toBeCloseTo(0, 6);
        expect(n.z).toBeCloseTo(1, 6);
        expect(u.x).toBeCloseTo(0, 6);
        expect(u.y).toBeCloseTo(1, 6);
        expect(u.z).toBeCloseTo(0, 6);
    });

    it('handles a tilted face from the real d12 mapping', () => {
        // A real d12 face (value 4) from public/models/dice/dice-faces.json:
        // tilted normal with its tangent up.
        const normal = [0, 0.525731, -0.850651];
        const up = [0, 0.850651, 0.525731];
        const q = computeTargetQuaternion(normal, up);
        const n = apply(q, normal);
        const u = apply(q, up);
        expect(n.z).toBeCloseTo(1, 5);
        expect(u.y).toBeCloseTo(1, 5);
        expect(u.z).toBeCloseTo(0, 5);
    });

    it('orthogonalizes an up that is not perpendicular to the normal', () => {
        const n = new Vector3(0.3, -0.9, 0.31).normalize();
        const uRaw = new Vector3(0.6, 0.2, 0.77); // deliberately NOT perpendicular to n
        const q = computeTargetQuaternion(n.toArray(), uRaw.toArray());
        // The face normal still lands exactly on the camera axis.
        const nOut = apply(q, n.toArray());
        expect(nOut.z).toBeCloseTo(1, 6);
        // The up's along-normal component is discarded; its in-plane part
        // still lands on screen-up.
        const uOrtho = uRaw.clone().addScaledVector(n, -uRaw.dot(n)).normalize();
        const uOut = apply(q, uOrtho.toArray());
        expect(uOut.y).toBeCloseTo(1, 6);
        expect(uOut.z).toBeCloseTo(0, 6);
    });
});
