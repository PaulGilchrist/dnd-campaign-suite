// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:24:25
// PP173/#402 Wave 19 — the Disengage-action event source
// (common/disengageEvent.js): the stamp helper's record shape (the #398
// lastSpellCast mirror — {creatureName, sourceName, round, timestamp}), the
// round source (the SYNC cached board — getCombatSummary; a cold cache
// degrades to round 1, the documented round-1 aliasing residual), and the
// campaign-level write lane. The gate-side read (staleness guard, fail-closed
// corrupt round) is pinned in reactionDamageHandler.test.js's disjunct block.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

const { setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { getCombatSummary } = await import('../../encounters/combatData.js');
const { stampDisengageActionEvent, LAST_DISENGAGE_ACTION_KEY } = await import('./disengageEvent.js');

const FROZEN_NOW = 1735689600000;

describe('stampDisengageActionEvent (PP173/#402 Disengage-action event source)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('exports the key literal the campaignKeys/changeDataKeys registrations pin', () => {
        expect(LAST_DISENGAGE_ACTION_KEY).toBe('lastDisengageAction');
    });

    it('writes the campaign-level record with the cached-board round (the #398 lastSpellCast shape)', () => {
        getCombatSummary.mockReturnValue({ round: 3 });

        stampDisengageActionEvent({ creatureName: 'TestRogue', sourceName: 'Cunning Action', campaignName: 'test-campaign' });

        // The round must come from THIS campaign's cached board — not a bare
        // getCombatSummary() call that would read whatever campaign is active.
        expect(getCombatSummary).toHaveBeenCalledWith('test-campaign');
        // Exactly one campaign write per stamp — no accidental double-stamp.
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastDisengageAction', {
            creatureName: 'TestRogue',
            sourceName: 'Cunning Action',
            round: 3,
            timestamp: FROZEN_NOW,
        }, 'test-campaign');
    });

    it('a cold cache degrades to round 1 (the documented round-1 aliasing residual)', () => {
        getCombatSummary.mockReturnValue(null);

        stampDisengageActionEvent({ creatureName: 'TestMonk', sourceName: 'Step of the Wind', campaignName: 'test-campaign' });

        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', LAST_DISENGAGE_ACTION_KEY, {
            creatureName: 'TestMonk',
            sourceName: 'Step of the Wind',
            round: 1,
            timestamp: FROZEN_NOW,
        }, 'test-campaign');
    });
});