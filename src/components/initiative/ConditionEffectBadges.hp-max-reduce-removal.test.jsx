// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// W22=A (owner ruling 2026-11-30) badge-✕ dispatch lane for the class-5
// hp_max_reduce drain: the badge must run the dedicated REMOVE_HANDLERS
// 'remove_hp_max_reduce' entry — manualEndHpMaxReduce (refund + eviction;
// service behavior owned by hpMaxReduceManualEnd.test.js) plus the
// audit-symmetry row of the generic arm — because the plain 'target_effect'
// arm would evict the ledger and STRAND the numeric reduction (the drain is
// real cs maxHp / PC hitPoints state). Sits OUTSIDE the effect-removal
// suite's audit-SILENCE contract on purpose (the generic arm's own audit row
// is owned by target-effect-removal.test.jsx). Faces: (1) the ✕ click
// contract — service lane + exactly one audit row, no direct store eviction;
// (2) the class-5 tooltip copy; (3) the refund-less false branch — loud,
// never a phantom removal row (regression
// bug-te-badge-removal-inert-on-target-name-only-rows).
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';
import { manualEndHpMaxReduce } from '../../services/rules/features/hpMaxReduceManualEnd.js';

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({
        attackAdvantageReasons: [],
        saveAdvantageReasons: [],
    })),
}));
vi.mock('../../services/rules/features/hpMaxReduceManualEnd.js', () => ({
    manualEndHpMaxReduce: vi.fn(() => true),
}));

const LEDGER = {
    target: 'Alice', effect: 'hp_max_reduce', source: 'Specter 1',
    baseMax: 11, reduced: 7, max: 4, duration: 'until_cured',
};

describe('ConditionEffectBadges — hp_max_reduce manual cure (W22=A)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    function renderLedger() {
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={[LEDGER]}
                creatureName="Alice"
                campaignName="test-campaign"
                isLocalhost={true}
            />
        );
    }

    function clickBadgeRemove() {
        const wrapper = screen.getByText('Max HP −7', { selector: '.creature-badge' }).parentElement;
        fireEvent.click(within(wrapper).getByTitle('Remove effect'));
    }

    it('the ✕ click runs the refund service lane with the generic arm\'s audit row — never a direct ledger eviction', () => {
        renderLedger();
        clickBadgeRemove();
        // The service owns cs/char refund + ledger eviction; the badge lane
        // must NOT additionally evict through the runtime store itself (the
        // plain target_effect arm would strand the numeric reduction).
        expect(manualEndHpMaxReduce).toHaveBeenCalledTimes(1);
        expect(manualEndHpMaxReduce).toHaveBeenCalledWith('test-campaign', 'Alice');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        // Audit symmetry with the generic arm: EXACTLY ONE removal row naming
        // creature + registry label.
        expect(logConditionEvent).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: 'test-campaign',
            action: 'target-effect-removed',
            creatureName: 'Alice',
            conditionLabel: 'HP Max Reduced',
        });
    });

    it('the badge tooltip states the class-5 truth — persists until cured, no rest ender claimed', () => {
        renderLedger();
        const badge = screen.getByText('Max HP −7', { selector: '.creature-badge' });
        expect(badge.getAttribute('title')).toMatch(/persists until cured/i);
        expect(badge.getAttribute('title')).not.toMatch(/ends on a long rest/i);
    });

    // Regression (bug-te-badge-removal-inert-on-target-name-only-rows): the
    // refund-less false branch used to be fully silent — the displayed ✕ did
    // nothing and the lane still logged a target-effect-removed row claiming
    // a cure that never happened. A failed manual end must be loud (console.
    // error) and must NEVER write the audit row.
    it('manualEnd returning false logs NO removal row and console.errors loudly', () => {
        manualEndHpMaxReduce.mockReturnValueOnce(false);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderLedger();
        clickBadgeRemove();
        expect(manualEndHpMaxReduce).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(
            expect.stringContaining('no standing ledger found for Alice')
        );
        errorSpy.mockRestore();
    });
});
