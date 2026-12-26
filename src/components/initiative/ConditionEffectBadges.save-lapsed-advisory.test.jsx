// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Lapsed-gate advisory render lane (backlog 2026-12-01 run F): a te row
// stamped `advisory: 'save_lapsed'` by the consumerless rescue lane
// (savePrompt.js) must read on the mounted sheet / Initiative badge as
// "escape save succeeded but the effect lapsed — remove manually", so the
// GM never re-runs a cage nobody is actually in. Locks:
//  • a forcecage te carrying the advisory renders the suffixed label and the
//    registry hint copy in the tooltip, on top of the normal Forcecaged copy;
//  • an advisory on ANOTHER creature's row leaves this creature's own
//    unstamped badge on its normal face (target filter is load-bearing —
//    the own-row badge must be present for the negative to bite);
//  • the fold is generic over the registry fallback too (any stored te key);
//  • an unknown advisory key renders no fabricated hint (common-lane honesty).
// Mock convention (getRuntimeValue + neutral computeConditionEffects) per
// ConditionEffectBadges.control-spells.test.jsx.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

// Neutral computeConditionEffects result: only the find-based specs produce
// badges in these tests.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({
        attackAdvantageReasons: [],
        targetAdvantageReasons: [],
        saveAdvantageReasons: [],
        saveDisadvantage: [],
    })),
}));

const CREATURE_NAME = 'DustWisp';
const CAMPAIGN_NAME = 'test-campaign';

function forcecageTe(props = {}) {
    return { target: CREATURE_NAME, effect: 'forcecage', source: 'ElderPaladin', dc: 19, saveAbility: 'CHA', duration: 'concentration', concentration: true, ...props };
}

function renderBadges(targetEffects) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === CREATURE_NAME && key === 'activeBuffs') return [];
        return null;
    });
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE_NAME}
            campaignName={CAMPAIGN_NAME}
            isLocalhost={true}
        />
    );
}

describe('ConditionEffectBadges — save_lapsed te advisory (run F lapsed-gate face)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('stamped forcecage row: label carries the (lapsed) suffix and the tooltip states the escape succeeded, the effect lapsed, and manual removal', () => {
        renderBadges([forcecageTe({ advisory: 'save_lapsed' })]);
        expect(screen.getByText('Forcecaged (lapsed)')).toBeInTheDocument();
        const badge = screen.getByTitle(/Forcecage from ElderPaladin/);
        expect(badge.title).toContain('DC 19');
        expect(badge.title).toContain('Escape save succeeded but the effect lapsed');
        expect(badge.title).toContain('Remove it manually');
    });

    it('an advisory on another creature\'s row leaves this creature\'s own unstamped badge on its normal face (no suffix, no hint)', () => {
        // Own unstamped forcecage row renders the badge; the stamped row is
        // the decoy — if the target filter in applyEffectAdvisories were
        // dropped, the Goblin's advisory would land on DustWisp's badge.
        renderBadges([
            forcecageTe(),
            { ...forcecageTe(), target: 'Goblin', advisory: 'save_lapsed' },
        ]);
        expect(screen.getByText('Forcecaged')).toBeInTheDocument();
        expect(screen.queryByText('Forcecaged (lapsed)')).not.toBeInTheDocument();
        expect(screen.queryByTitle(/Escape save succeeded/)).not.toBeInTheDocument();
    });

    it('the fold is generic: a registry-fallback te key carrying the advisory gets the hint too', () => {
        renderBadges([{ target: CREATURE_NAME, effect: 'no_reactions', source: 'Vex', advisory: 'save_lapsed' }]);
        expect(screen.getByText('No Reactions (lapsed)')).toBeInTheDocument();
        expect(screen.getByTitle(/Escape save succeeded but the effect lapsed/)).toBeInTheDocument();
    });

    it('an unknown advisory key renders no fabricated hint (badge face untouched)', () => {
        renderBadges([forcecageTe({ advisory: 'made_up_key' })]);
        expect(screen.getByText('Forcecaged')).toBeInTheDocument();
        expect(screen.queryByTitle(/Escape save succeeded/)).not.toBeInTheDocument();
    });
});
