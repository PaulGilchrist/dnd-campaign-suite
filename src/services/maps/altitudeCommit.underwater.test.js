// Lane: underwater-encounters rule B (owner 2026-12-31) — underwater ACTS LIKE
// FLYING: a mover in water can swim up and down, so the altitude stepper's fly
// gate is open in water (on land it still demands an authored fly speed). The
// vertical ceiling in water composes with rule A (swim, or half walk without
// one) — exercised via resolveMoveCeilingFeet's own pins; here the gate + the
// non-enforcement passthrough are pinned. campaignName:null skips the
// enforcement read, so no runtime mock is needed.
import { describe, it, expect } from 'vitest';
import { resolveAltitudeStep } from './altitudeCommit.js';

const GROUND_ONLY = { name: 'Cyclops', gridX: 0, gridY: 0 };
const SWIMMER = { name: 'Giant Squid', gridX: 0, gridY: 0 };
const MONSTERS = [
    { name: 'Giant Squid', speed: { walk: '10 ft.', swim: '40 ft.' } },
    { name: 'Cyclops', speed: { walk: '30 ft.' } },
];

describe('resolveAltitudeStep — underwater rule B', () => {
    it('in water a ground-only mover CAN step up (underwater acts like flying)', () => {
        const out = resolveAltitudeStep({ player: GROUND_ONLY, direction: 1, campaignName: null, characters: [], monsters: MONSTERS, inWater: true });
        expect(out.ok).toBe(true);
        expect(out.altitudeFt).toBe(5);
    });

    it('in water a swimmer CAN step up', () => {
        const out = resolveAltitudeStep({ player: SWIMMER, direction: 1, campaignName: null, characters: [], monsters: MONSTERS, inWater: true });
        expect(out.ok).toBe(true);
        expect(out.altitudeFt).toBe(5);
    });

    it('on land the fly gate still refuses a ground-only takeoff (regression)', () => {
        const out = resolveAltitudeStep({ player: GROUND_ONLY, direction: 1, campaignName: null, characters: [], monsters: MONSTERS });
        expect(out.ok).toBe(false);
        expect(out.denial.reason).toMatch(/no fly speed/);
    });

    it('descent stays open in water for everyone (landing is never the illegal half)', () => {
        const out = resolveAltitudeStep({ player: { ...GROUND_ONLY, altitudeFt: 5 }, direction: -1, campaignName: null, characters: [], monsters: MONSTERS, inWater: true });
        expect(out.ok).toBe(true);
        expect(out.altitudeFt).toBe(0);
    });
});