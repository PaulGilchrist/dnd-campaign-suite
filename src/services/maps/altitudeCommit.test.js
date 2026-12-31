// Phase 6 flight (owner ruling 2026-12-31): the altitude-step DECISION face —
// the fly gate (takeoff needs an authored fly speed), face-value charging
// (|Δ| feet against the per-turn pool, enforcement-gated), and refusal-never-
// snap (a quantum has no intermediate altitude to clamp to). The write + the
// chargeMovement billing live in Map.jsx's handler; this file pins the decision
// bytes the handler acts on. Runtime reads are mocked (enforcement / turnState
// lanes), the same shape as the movement-budget pins.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

import { resolveAltitudeStep } from './altitudeCommit.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const FLYER = { id: 'p1', name: 'Aria', altitudeFt: 0, flySpeed: 60 };
const GROUND_ONLY = { id: 'p2', name: 'Thorin', altitudeFt: 0 };
const AIRBORNE = { id: 'p3', name: 'FeyRanger', altitudeFt: 20, flySpeed: 60 };

// Enforcement ON + a turnState pool: used feet 0, ceiling 60 → 60 left.
const enforcementOn = (usedFeet = 0) => {
    getRuntimeValue.mockImplementation((bucket, key) => {
        if (bucket === 'campaign' && key === 'enforcement') return { mode: 'on', movementBudget: true };
        if (bucket === 'campaign' && key === 'turnState') {
            return { Aria: { movementUsedFeet: usedFeet }, Thorin: { movementUsedFeet: usedFeet }, FeyRanger: { movementUsedFeet: usedFeet } };
        }
        return null;
    });
};

describe('resolveAltitudeStep (Phase 6 flight economics)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    it('the fly gate refuses a takeoff with no authored fly speed — named reason, no write', () => {
        enforcementOn();
        const out = resolveAltitudeStep({ player: GROUND_ONLY, direction: 1, campaignName: 'test-campaign', characters: [] });
        expect(out.ok).toBe(false);
        expect(out.altitudeFt).toBe(0);
        expect(out.denial.reason).toContain('Thorin has no fly speed — cannot take off');
    });

    it('a flyer takes off at face-value charge: +5 ft, 5 feet billed when enforcement is on', () => {
        enforcementOn();
        const out = resolveAltitudeStep({ player: FLYER, direction: 1, campaignName: 'test-campaign', characters: [] });
        expect(out).toMatchObject({ ok: true, altitudeFt: 5, feet: 5, budgetActive: true });
        expect(out.denial).toBeNull();
    });

    it('descent charges face value too (the ruling: up AND down)', () => {
        enforcementOn();
        const out = resolveAltitudeStep({ player: AIRBORNE, direction: -1, campaignName: 'test-campaign', characters: [] });
        expect(out).toMatchObject({ ok: true, altitudeFt: 15, feet: 5, budgetActive: true });
    });

    it('an over-budget step REFUSES with the named reason — never snaps to a partial height', () => {
        enforcementOn(58); // 60 ceiling − 58 used = 2 left < the 5-ft step
        const out = resolveAltitudeStep({ player: AIRBORNE, direction: 1, campaignName: 'test-campaign', characters: [] });
        expect(out.ok).toBe(false);
        expect(out.altitudeFt).toBe(20);
        expect(out.denial.reason).toContain('cannot climb 5 ft (2 ft left this turn)');
    });

    it('a refused DESCENT names descend in the copy (the family names the direction)', () => {
        enforcementOn(58);
        const out = resolveAltitudeStep({ player: AIRBORNE, direction: -1, campaignName: 'test-campaign', characters: [] });
        expect(out.ok).toBe(false);
        expect(out.denial.reason).toContain('cannot descend 5 ft');
    });

    it('enforcement OFF is byte-identical passthrough: the step writes, nothing bills', () => {
        getRuntimeValue.mockReturnValue(null);
        const out = resolveAltitudeStep({ player: FLYER, direction: 1, campaignName: 'test-campaign', characters: [] });
        expect(out).toMatchObject({ ok: true, altitudeFt: 5, feet: 5, budgetActive: false });
    });

    it('the ground band floors the stepper — −5 at 0 is a zero-foot no-op, not a negative altitude', () => {
        enforcementOn();
        const out = resolveAltitudeStep({ player: GROUND_ONLY, direction: -1, campaignName: 'test-campaign', characters: [] });
        expect(out).toMatchObject({ ok: true, altitudeFt: 0, feet: 0 });
    });

    it('the fly gate still refuses a takeoff with enforcement OFF (the gate is a rules law, not a budget law)', () => {
        getRuntimeValue.mockReturnValue(null);
        const out = resolveAltitudeStep({ player: GROUND_ONLY, direction: 1, campaignName: 'test-campaign', characters: [] });
        expect(out.ok).toBe(false);
        expect(out.denial.reason).toContain('no fly speed');
    });
});
