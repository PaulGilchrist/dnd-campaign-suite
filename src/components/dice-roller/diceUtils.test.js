// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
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
    percentileValue,
    rollDie,
} from './diceUtils';

describe('DIE_TYPES', () => {
    it('lists the six polyhedral dice in order', () => {
        expect(DIE_TYPES.map((d) => d.type)).toEqual(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);
    });

    it('matches each type to its face count', () => {
        for (const { type, sides } of DIE_TYPES) {
            expect(sides).toBe(Number(type.slice(1)));
        }
    });
});

describe('displayValueFor', () => {
    it('reads a d10 zero as 10', () => {
        expect(displayValueFor('d10', 0)).toBe(10);
    });

    it('passes every other value through', () => {
        expect(displayValueFor('d10', 7)).toBe(7);
        expect(displayValueFor('d20', 20)).toBe(20);
        expect(displayValueFor('d4', 3)).toBe(3);
    });
});

describe('percentileValue (the tray d100 pair)', () => {
    it('sums tens + ones raw face values', () => {
        expect(percentileValue(3, 7)).toBe(37);
        expect(percentileValue(0, 7)).toBe(7);
        expect(percentileValue(9, 0)).toBe(90);
        expect(percentileValue(4, 4)).toBe(44);
    });

    it('reads a double zero as 100 — never 0', () => {
        expect(percentileValue(0, 0)).toBe(100);
    });

    it('stays inside the 1-100 percentile range for every face pair', () => {
        for (let tens = 0; tens <= 9; tens += 1) {
            for (let ones = 0; ones <= 9; ones += 1) {
                const value = percentileValue(tens, ones);
                expect(value).toBeGreaterThanOrEqual(1);
                expect(value).toBeLessThanOrEqual(100);
            }
        }
    });
});

describe('rollDie', () => {
    const faces = [{ value: 5 }, { value: 11 }, { value: 17 }];

    it('picks the first face when the roll is 0', () => {
        expect(rollDie(faces, () => 0).value).toBe(5);
    });

    it('picks the middle face for a mid roll', () => {
        expect(rollDie(faces, () => 0.5).value).toBe(11);
    });

    it('clamps a roll of 1 to the last face', () => {
        expect(rollDie(faces, () => 1).value).toBe(17);
    });

    it('never exceeds the face count', () => {
        for (let i = 0; i < 50; i += 1) {
            const face = rollDie(faces);
            expect(faces).toContainEqual(face);
        }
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

    it('handles a tilted face from the real d20 mapping', () => {
        // A d20 face normal with its tangent up, as stored in dice-faces.json
        // (rounded to 6 decimals there, so normalise before comparing).
        const normal = new Vector3(0, 0.5257, 0.8507).normalize().toArray();
        const up = new Vector3(0, 0.8507, -0.5257).normalize().toArray();
        const q = computeTargetQuaternion(normal, up);
        const n = apply(q, normal);
        const u = apply(q, up);
        expect(n.z).toBeCloseTo(1, 5);
        expect(u.y).toBeCloseTo(1, 5);
        expect(u.z).toBeCloseTo(0, 5);
    });

    it('keeps the face frame orthonormal for any input', () => {
        const nIn = new Vector3(0.3, -0.9, 0.31).normalize();
        const uRaw = new Vector3(0.6, 0.2, 0.77);
        const uIn = uRaw.clone().addScaledVector(nIn, -uRaw.dot(nIn)).normalize();
        const q = computeTargetQuaternion(nIn.toArray(), uIn.toArray());
        const n = apply(q, nIn.toArray());
        const u = apply(q, uIn.toArray());
        expect(n.length()).toBeCloseTo(1, 6);
        expect(u.length()).toBeCloseTo(1, 6);
        expect(n.dot(u)).toBeCloseTo(0, 6);
    });
});