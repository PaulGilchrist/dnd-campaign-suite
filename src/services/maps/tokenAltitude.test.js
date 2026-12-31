// Phase 6 flight (owner ruling 2026-12-31): the ONE reading of a token's
// altitudeFt row field — the default reader every surface (2D badge, stepper,
// future 3D lift, occupancy banding) MUST go through, plus the step math the
// input surfaces share and the airborne band the occupancy ruling defines.
import { describe, it, expect } from 'vitest';
import {
    ALTITUDE_STEP_FT,
    GROUND_ALTITUDE_FT,
    getAltitudeFt,
    isAltitudeLegal,
    stepAltitude,
    isAirborne,
    altitudeBand,
} from './tokenAltitude.js';

describe('tokenAltitude', () => {
    it('the constants are the ruled quantum: 5-ft steps, ground at 0', () => {
        expect(ALTITUDE_STEP_FT).toBe(5);
        expect(GROUND_ALTITUDE_FT).toBe(0);
    });

    describe('getAltitudeFt — the single default reader', () => {
        it('reads a legal number verbatim (0 and above included)', () => {
            expect(getAltitudeFt({ altitudeFt: 0 })).toBe(0);
            expect(getAltitudeFt({ altitudeFt: 30 })).toBe(30);
        });

        it('ABSENT / junk rows read as the ground band — never NaN, never a throw', () => {
            expect(getAltitudeFt({})).toBe(0);
            expect(getAltitudeFt(null)).toBe(0);
            expect(getAltitudeFt(undefined)).toBe(0);
            expect(getAltitudeFt({ altitudeFt: null })).toBe(0);
            expect(getAltitudeFt({ altitudeFt: '20' })).toBe(0);
            expect(getAltitudeFt({ altitudeFt: NaN })).toBe(0);
            expect(getAltitudeFt({ altitudeFt: -5 })).toBe(0);
        });
    });

    describe('isAltitudeLegal — the server guard\'s shared predicate', () => {
        it('accepts only real numbers, ground or above', () => {
            expect(isAltitudeLegal(0)).toBe(true);
            expect(isAltitudeLegal(30)).toBe(true);
            expect(isAltitudeLegal(2.5)).toBe(true);
        });

        it('refuses strings, null, undefined, NaN and negatives — never coerced', () => {
            expect(isAltitudeLegal('20')).toBe(false);
            expect(isAltitudeLegal(null)).toBe(false);
            expect(isAltitudeLegal(undefined)).toBe(false);
            expect(isAltitudeLegal(NaN)).toBe(false);
            expect(isAltitudeLegal(-5)).toBe(false);
        });
    });

    describe('stepAltitude — the stepper math', () => {
        it('steps by the 5-ft quantum in both directions', () => {
            expect(stepAltitude(0, 1)).toBe(5);
            expect(stepAltitude(30, 1)).toBe(35);
            expect(stepAltitude(30, -1)).toBe(25);
        });

        it('floors at the ground band — never negative altitude', () => {
            expect(stepAltitude(0, -1)).toBe(0);
            expect(stepAltitude(5, -1)).toBe(0);
        });

        it('reads a junk current as ground before stepping (one safe door)', () => {
            expect(stepAltitude(null, 1)).toBe(5);
            expect(stepAltitude('20', 1)).toBe(5);
        });
    });

    describe('isAirborne — the occupancy band law (ground vs airborne)', () => {
        it('only strictly-above-ground is airborne', () => {
            expect(isAirborne({ altitudeFt: 0 })).toBe(false);
            expect(isAirborne({})).toBe(false);
            expect(isAirborne({ altitudeFt: 5 })).toBe(true);
        });
    });

    describe('altitudeBand — the ONE band reading the occupancy law applies', () => {
        it('ground vs airborne, junk and absent reading as ground (never a fabricated band)', () => {
            expect(altitudeBand({ altitudeFt: 0 })).toBe('ground');
            expect(altitudeBand({})).toBe('ground');
            expect(altitudeBand({ altitudeFt: '20' })).toBe('ground');
            expect(altitudeBand({ altitudeFt: 5 })).toBe('airborne');
            expect(altitudeBand(null)).toBe('ground');
        });
    });
});
