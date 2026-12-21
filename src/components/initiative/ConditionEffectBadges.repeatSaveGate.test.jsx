// @maintained-by-ai 2026-12-20
// LANE: ConditionEffectBadges.repeatSaveGate — the repeat-save marker-
// recognition face for the TE-badge reroll family (owner ruling W-COND-OA #9b
// — "extend marker recognition", consistency with the landed B6-4 gate): a
// TE-badge reroll whose condition key carries a repeat-save marker (B/D
// 'repeatSave' OR Hold 'holdRepeatSave') routes through the REAL
// dispatchGatedRepeatSaveClick — active-turn check + once-per-turn round latch
// + honest refusal row (its store/combat/log collaborators are mocked — the
// CreatureCard.repeatSaveGate / CharConditions.repeatSaveGate idiom). An
// UNMARKED save keeps its raw dispatch byte-identical (the spell-effects test
// owns that face — :163's pin is the unmarked baseline). The service-leg pins
// (consumer, marker predicate, latch semantics) stay owned by
// blindnessDeafnessService.test.js — NOT duplicated here.
// NOTE on the marker key: the gate is KEY-AGNOSTIC (it recognizes the marker
// on whatever condition key the badge rerolls) — the fixtures below seed the
// markers on the Enfeeblement te's key to exercise the recognition legs; the
// production markers land on blinded/deafened (B/D) and paralyzed (Hold).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

// Neutral base: only the Enfeeblement spec's guard is on, so the reroll face is
// the only clickable badge in the render.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({ rayOfEnfeebleDamageReduction: true })),
}));

// The REAL service's collaborators (the CreatureCard.repeatSaveGate idiom):
// combatSummary (isActive at click time), the round, the log (refusal rows),
// and the save-prompt channel (never armed by the gate face — mocked so
// savePrompt.js stays out of the render graph).
let mockCombatSummary = null;
let mockRound = 3;
vi.mock('../../services/encounters/combatData.js', async () => {
    const actual = await vi.importActual('../../services/encounters/combatData.js');
    return {
        ...actual,
        getCombatSummary: vi.fn(() => mockCombatSummary),
        getCurrentCombatRound: vi.fn(() => mockRound),
    };
});
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';
const LATCH_KEY = `${CREATURE_NAME}::_bdRepeatSave_ray_of_enfeeble_debuff_usedRound`;

// The Enfeeblement reroll face's save descriptor (the te fixture below).
const ENFEEBLE_SAVE = { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: 17, ability: 'con' };

// Seedable stores: metaStore = the activeConditionMeta read (the marker gate);
// latchStore backs the real service's latch read + spend.
let metaStore = null;
let latchStore = {};

function renderBadges({ onRollConditionSave = vi.fn() } = {}) {
    getRuntimeValue.mockImplementation((owner, key) => {
        if (owner === CREATURE_NAME && key === 'activeBuffs') return [];
        if (owner === CREATURE_NAME && key === 'activeConditionMeta') return metaStore;
        return latchStore[`${owner}::${key}`];
    });
    setRuntimeValue.mockImplementation((owner, key, value) => {
        latchStore[`${owner}::${key}`] = value;
        return Promise.resolve();
    });
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={[{ target: CREATURE_NAME, effect: 'ray_of_enfeeble_debuff', source: 'Wizard', dc: 17 }]}
            creatureName={CREATURE_NAME}
            campaignName={CAMPAIGN_NAME}
            isLocalhost={true}
            onRollConditionSave={onRollConditionSave}
        />
    );
}

describe('ConditionEffectBadges - TE-badge reroll repeat-save marker recognition (W-COND-OA #9b)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        metaStore = null;
        latchStore = {};
        mockRound = 3;
        mockCombatSummary = { activeCreatureName: null };
    });

    it('UNMARKED save: the raw dispatch stays byte-identical (no gate, no latch, no refusal row)', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, ENFEEBLE_SAVE);
        expect(addEntry).not.toHaveBeenCalled();
        expect(Object.keys(latchStore)).toHaveLength(0);
    });

    it('B/D-marked save OUTSIDE the active turn: the gate refuses loudly, the raw save never dispatches', () => {
        metaStore = { ray_of_enfeeble_debuff: { dc: 17, ability: 'con', repeatSave: { source: 'Wizard', featureName: 'Ray of Enfeeblement' } } };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: CREATURE_NAME,
            description: expect.stringContaining('Ray of Enfeeblement repeat-save click refused'),
        }));
        // A refusal stamps NO latch (the zero-write posture).
        expect(Object.keys(latchStore)).toHaveLength(0);
    });

    it('B/D-marked save INSIDE the active turn: the gate consumes the shared round latch + dispatches the raw save', () => {
        metaStore = { ray_of_enfeeble_debuff: { dc: 17, ability: 'con', repeatSave: { source: 'Wizard', featureName: 'Ray of Enfeeblement' } } };
        mockCombatSummary = { activeCreatureName: CREATURE_NAME };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, ENFEEBLE_SAVE);
        expect(addEntry).not.toHaveBeenCalled();
        // The SHARED latch spend — the canonical { round, activeCreature }
        // record the B6-4 gate stamps (the Hold RAW lane reads the same key).
        expect(latchStore[LATCH_KEY]).toEqual({ round: 3, activeCreature: CREATURE_NAME });
    });

    it('Hold-marked save (holdRepeatSave) is recognized beside the B/D marker', () => {
        metaStore = { ray_of_enfeeble_debuff: { dc: 17, ability: 'con', holdRepeatSave: { source: 'Wizard', featureName: 'Hold Monster' } } };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
            automationType: 'repeat_save_click_refused',
            description: expect.stringContaining('Hold Monster repeat-save click refused'),
        }));
    });

    it('a same-round latch (the manual click already resolved) refuses the second dispatch — one repeat per turn', () => {
        metaStore = { ray_of_enfeeble_debuff: { dc: 17, ability: 'con', repeatSave: { source: 'Wizard', featureName: 'Ray of Enfeeblement' } } };
        mockCombatSummary = { activeCreatureName: CREATURE_NAME };
        latchStore[LATCH_KEY] = { round: 3, activeCreature: CREATURE_NAME };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1].description).toContain('already repeated this save this turn');
    });
});
