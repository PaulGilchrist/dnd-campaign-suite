// bug-hidden-badge-removal-leaks-stealth-advantage-marker — the 2024
// condition-badge × door (handleAutoBreakCondition, condition 'invisible')
// must end the Hide grant COMPLETELY: breaking the Invisible condition also
// strips the {name:'Hide', effect:'advantage_on_stealth'} marker (the SAME
// name+effect identity the event-driven reveal seams use — hiddenRevealService
// .removeHideStealthMarker stays REAL here), or the marker leaks with no badge
// anywhere for the GM to remove it while every Stealth check keeps rolling
// with "Adv (conditions)". A spell-Granted invisibility carries NO marker
// (invisibilityShared releases it at grant time) — the positive-marker gate
// leaves it untouched. A Blessing-of-the-Trickster row shares the effect KEY
// and must survive. The subject is the CLA-360 remapped holder, never the
// synthetic (Second Turn) row. Mock surface mirrors the canonical
// createAutoBreakConditionHandler.second-turn.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAutoBreakConditionHandler } from './createAutoBreakConditionHandler.js';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { removeCondition } from '../../services/combat/conditions/conditionSaveService.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    removeCondition: vi.fn(),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));
// Real structural semantics (mirrors thiefsReflexesService.isSecondTurnEntry) —
// same stub pinned in the second-turn lane.
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    isSecondTurnEntry: vi.fn((creature) => !!creature?.secondTurn),
}));

const CAMPAIGN = 'test-campaign';
const HOLDER = 'Alice';
const ST_ROW = 'Alice (Second Turn)';
const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };
const BLESSING = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };
const INVISIBLE = { key: 'invisible', label: 'Invisible' };
const POISONED = { key: 'poisoned', label: 'Poisoned' };

const mount = (creatures) => {
    const setCombatSummary = vi.fn();
    const handle = createAutoBreakConditionHandler({
        isLocalhost: true,
        combatSummary: { round: 1, creatures },
        campaignName: CAMPAIGN,
        setCombatSummary,
    });
    return { handle, setCombatSummary };
};

const row = (name, conditions, extra = {}) => ({ name, type: 'player', initiative: '20', conditions, ...extra });

beforeEach(() => {
    vi.clearAllMocks();
});

describe('handleAutoBreakCondition — the Hide-grant marker coupling', () => {
    it('breaking an invisible condition strips the Hide marker with it — the Blessing row (shared effect key) survives, ONE audit row', () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === HOLDER && key === 'activeBuffs') return [BLESSING, HIDE_MARKER];
            return null;
        });
        const { handle } = mount([row(HOLDER, [INVISIBLE])]);

        handle(HOLDER, INVISIBLE);

        // The condition lane itself is unchanged (the door's own job).
        expect(removeCondition).toHaveBeenCalledTimes(1);
        expect(removeCondition.mock.calls[0][0]).toMatchObject({ creatureName: HOLDER, campaignName: CAMPAIGN });
        // The coupling: the marker leaves WITH the condition, name+effect
        // identity only — the Blessing row survives.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'activeBuffs', [BLESSING], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: CAMPAIGN,
            action: 'broken',
            creatureName: HOLDER,
            conditionLabel: 'Invisible',
        });
    });

    it('a spell-Granted invisibility (no Hide marker) breaks the condition with ZERO buff writes — the positive-marker gate', () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === HOLDER && key === 'activeBuffs') return [{ name: 'Invisibility', effect: 'invisible', duration: 'concentration' }];
            return null;
        });
        const { handle } = mount([row(HOLDER, [INVISIBLE])]);

        handle(HOLDER, INVISIBLE);

        expect(removeCondition).toHaveBeenCalledTimes(1);
        // The grant's invisibility is NOT the Hide grant's — its buff row and
        // everything else in the bucket stay byte-identical.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logConditionEvent).toHaveBeenCalledTimes(1);
    });

    it('breaking a DIFFERENT condition leaves the Hide marker untouched — the coupling is invisible-only', () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === HOLDER && key === 'activeBuffs') return [HIDE_MARKER];
            return null;
        });
        const { handle } = mount([row(HOLDER, [POISONED])]);

        handle(HOLDER, POISONED);

        expect(removeCondition).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logConditionEvent).toHaveBeenCalledWith(expect.objectContaining({ conditionLabel: 'Poisoned' }));
    });

    it('the (Second Turn) row remap holds for the marker too — the HOLDER\'s bucket loses it, the synthetic name is never written', () => {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === HOLDER && key === 'activeBuffs') return [HIDE_MARKER];
            return null;
        });
        const { handle } = mount([
            row(HOLDER, [INVISIBLE]),
            row(ST_ROW, [INVISIBLE], { initiative: '10', secondTurn: true, holderName: HOLDER }),
        ]);

        handle(ST_ROW, INVISIBLE);

        expect(removeCondition.mock.calls[0][0]).toMatchObject({ creatureName: HOLDER });
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'activeBuffs', [], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            ST_ROW, expect.anything(), expect.anything(), expect.anything()
        );
    });
});