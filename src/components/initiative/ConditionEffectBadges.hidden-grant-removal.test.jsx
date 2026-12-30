// bug-hidden-badge-removal-leaks-stealth-advantage-marker — the 2014 te-badge
// × door (REMOVE_HANDLERS.target_effect, effectType 'hidden') must end the
// Hide grant COMPLETELY: the hidden te row AND the
// {name:'Hide', effect:'advantage_on_stealth'} marker leave the store in ONE
// press (the event-driven reveal seams in hiddenRevealService already remove
// both legs — the manual door must not be weaker than the automatic ones).
// A Blessing-of-the-Trickster row shares the effect KEY and must survive —
// the name+effect identity is the gate, never the bare key. A manually added
// hidden te from ANOTHER source (the GM EffectAdder convention) evicts the
// row but leaves the marker + the 2024 grant alone — the source identity is
// the coupling gate. Mock surface mirrors the canonical
// ConditionEffectBadges.target-effect-removal.test.jsx; hiddenRevealService
// stays REAL (its exported helpers are the coupling under test — their own
// store surface is this get/set pair).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

// Falsy-guard house shape (target-effect-removal pattern): the computed
// effects object is fully caller-controlled — an empty shape keeps every
// accumulator guard falsy, so only the fixture-matched generic registry badge
// ('hidden' IS registry-registered) can produce a badge.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

// The audit-symmetry row (action:'target-effect-removed') is pinned via mock.
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';
const HIDE_MARKER = { name: 'Hide', effect: 'advantage_on_stealth' };
const BLESSING = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };

describe('ConditionEffectBadges - hidden-badge removal ends the Hide grant', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function renderHiddenBadge({ hiddenSource, activeBuffs }) {
        const hiddenTe = { target: CREATURE, effect: 'hidden', source: hiddenSource, duration: null, observers: ['Goblin'] };
        const wrongTargetDecoy = { target: 'Bob', effect: 'hidden', source: hiddenSource };
        const wrongEffectDecoy = { target: CREATURE, effect: 'bless_bonus', source: 'Other' };
        const targetEffects = [hiddenTe, wrongTargetDecoy, wrongEffectDecoy];
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return targetEffects;
            if (name === CREATURE && key === 'activeBuffs') return activeBuffs;
            return null;
        });
        computeConditionEffects.mockReturnValue({});
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={targetEffects}
                creatureName={CREATURE}
                campaignName={CAMPAIGN}
                isLocalhost={true}
            />
        );
        return { hiddenTe, wrongTargetDecoy, wrongEffectDecoy };
    }

    it('× on the Hide-grant Hidden badge evicts the te row AND the marker in one press — the Blessing row (shared effect key) survives, ONE audit row', () => {
        renderHiddenBadge({ hiddenSource: 'Hide', activeBuffs: [BLESSING, HIDE_MARKER] });

        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);

        fireEvent.click(removeBtns[0]);

        // Leg 1 — the te bucket (the canonical writeTargetEffectsBucket lane;
        // survivors prove the filter evicted the right row).
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [
                { target: 'Bob', effect: 'hidden', source: 'Hide' },
                { target: CREATURE, effect: 'bless_bonus', source: 'Other' },
            ],
            CAMPAIGN
        );
        // Leg 2 — the marker, name+effect identity ONLY: the Blessing row
        // shares the effect key and survives (the leak's whole point was the
        // marker outliving the state it belongs to).
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            CREATURE,
            'activeBuffs',
            [BLESSING],
            CAMPAIGN
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);

        // The audit row is unchanged by the coupling — ONE removal row.
        expect(logConditionEvent).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: CAMPAIGN,
            action: 'target-effect-removed',
            creatureName: CREATURE,
            conditionLabel: 'Hidden',
        });
    });

    it('a manually added hidden te (source ≠ Hide) evicts the row but leaves the marker + the 2024 grant alone — ZERO activeBuffs writes', () => {
        renderHiddenBadge({ hiddenSource: 'EffectAdder', activeBuffs: [HIDE_MARKER] });

        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);

        fireEvent.click(removeBtns[0]);

        // The te row still evicts (the door's own job — unchanged face).
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [
                { target: 'Bob', effect: 'hidden', source: 'EffectAdder' },
                { target: CREATURE, effect: 'bless_bonus', source: 'Other' },
            ],
            CAMPAIGN
        );
        // The marker is NOT the manual row's to remove — the grant (and its
        // stealth advantage) stays until ITS OWN ender fires.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
            CREATURE, 'activeBuffs', expect.anything(), CAMPAIGN
        );
        expect(logConditionEvent).toHaveBeenCalledTimes(1);
    });
});