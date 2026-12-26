// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: ConditionEffectBadges.repeatSaveGate — the repeat-save marker-
// recognition face for the TE-badge reroll family (owner ruling W-COND-OA #9b
// — "extend marker recognition", consistency with the landed B6-4 gate): a
// TE-badge reroll whose condition key carries a repeat-save marker (B/D
// 'repeatSave' OR Hold 'holdRepeatSave') routes through the REAL
// dispatchGatedRepeatSaveClick — active-turn check + once-per-turn round latch
// + honest refusal row (its store/combat/log collaborators are mocked — the
// CreatureCard.repeatSaveGate / CharConditions.repeatSaveGate idiom).
// THREE faces, zero overlap with the legs owned elsewhere:
//   1. UNMARKED (meta entry present, NO marker): the raw dispatch fires with
//      ZERO gate side effects — the gate never over-triggers on mere meta
//      presence (protects the component-local hasHoldRepeatSaveMarker leg).
//      The exact-payload leg is owned by spell-effects.test.jsx (:163's pin
//      is the unmarked baseline) — not repeated here.
//   2. Both marker keys OUTSIDE the active turn: one honest refusal row, and
//      the row names the feature DERIVED from the gating marker (AUTO-WAVE C10
//      — a hardcoded name would misname a Hold refusal).
//   3. INSIDE the active turn: the full once-per-turn lifecycle — dispatch +
//      the canonical { round, activeCreature } latch spend, then the same-round
//      second click refused FROM THE CONSUMED LATCH (write→read latch-key
//      agreement proven end-to-end, not pre-seeded).
// The service-leg pins (consumer, marker predicate, latch semantics) stay
// owned by blindnessDeafnessService.test.js — NOT duplicated here; the
// sibling badge lanes (CreatureCard / CharConditions) own their own wiring.
// NOTE on the marker key: the gate is KEY-AGNOSTIC (it recognizes the marker
// on whatever condition key the badge rerolls) — the fixtures below seed the
// markers on the Enfeeblement te's key to exercise the recognition legs; the
// production markers land on blinded/deafened (B/D) and paralyzed (Hold).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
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
const TE_KEY = 'ray_of_enfeeble_debuff';
const LATCH_KEY = `${CREATURE_NAME}::_bdRepeatSave_${TE_KEY}_usedRound`;

// The Enfeeblement reroll face's save descriptor (the te fixture below).
const ENFEEBLE_SAVE = { key: TE_KEY, label: 'Enfeeblement', dc: 17, ability: 'con' };

// The two gating markers, one shared click-gate shape (fixpass B6-4): the B/D
// 'repeatSave' marker and the Hold 'holdRepeatSave' marker. featureName is
// what the refusal row MUST name — derived from the gating marker, never
// hardcoded (AUTO-WAVE C10).
const MARKER_CASES = [
    {
        label: 'B/D repeatSave',
        markerMeta: { dc: 17, ability: 'con', repeatSave: { source: 'Wizard', featureName: 'Ray of Enfeeblement' } },
        refusalFeature: 'Ray of Enfeeblement',
    },
    {
        label: 'Hold holdRepeatSave',
        markerMeta: { dc: 17, ability: 'con', holdRepeatSave: { source: 'Wizard', featureName: 'Hold Monster' } },
        refusalFeature: 'Hold Monster',
    },
];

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
            targetEffects={[{ target: CREATURE_NAME, effect: TE_KEY, source: 'Wizard', dc: 17 }]}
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

    it('UNMARKED save (meta entry present, no marker): the raw dispatch fires and the gate never over-triggers — zero latch writes, zero refusal rows', () => {
        metaStore = { [TE_KEY]: { dc: 17, ability: 'con' } }; // stamp present, NO repeatSave/holdRepeatSave marker
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(addEntry).not.toHaveBeenCalled();
        expect(Object.keys(latchStore)).toHaveLength(0);
    });

    it.each(MARKER_CASES)('$label marker OUTSIDE the active turn: the gate refuses loudly with one honest row naming the DERIVED feature; the raw save never dispatches and no latch is stamped', ({ markerMeta, refusalFeature }) => {
        metaStore = { [TE_KEY]: markerMeta };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        fireEvent.click(screen.getByText('Enfeeblement'));

        expect(onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: CREATURE_NAME,
            description: expect.stringContaining(`${refusalFeature} repeat-save click refused`),
        }));
        // A refusal stamps NO latch (the zero-write posture).
        expect(Object.keys(latchStore)).toHaveLength(0);
    });

    it('B/D-marked save INSIDE the active turn: the full once-per-turn lifecycle — dispatch + latch spend, then the same-round second click is refused from the CONSUMED latch', () => {
        metaStore = { [TE_KEY]: MARKER_CASES[0].markerMeta };
        mockCombatSummary = { activeCreatureName: CREATURE_NAME };
        const onRollConditionSave = vi.fn();
        renderBadges({ onRollConditionSave });

        // First click: the gated dispatch runs the save and spends the SHARED
        // latch — the canonical { round, activeCreature } record the B6-4 gate
        // stamps (the Hold RAW lane reads the same key).
        fireEvent.click(screen.getByText('Enfeeblement'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, ENFEEBLE_SAVE);
        expect(addEntry).not.toHaveBeenCalled();
        expect(latchStore[LATCH_KEY]).toEqual({ round: 3, activeCreature: CREATURE_NAME });

        // Second click, same round: the consumed latch refuses — no second
        // dispatch, exactly one honest row. The refusal fires off the latch the
        // FIRST click wrote (write→read key agreement end-to-end), proving the
        // once-per-turn cadence rather than a pre-seeded latch read.
        fireEvent.click(screen.getByText('Enfeeblement'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1].description).toContain('already repeated this save this turn');
    });
});