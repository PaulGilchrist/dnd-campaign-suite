// @maintained-by-ai 2026-11-30
// W22=A (owner ruling 2026-11-30) badge-✕ lane: the hp_max_reduce badge no
// longer routes through the plain 'target_effect' arm (that would evict the
// ledger and STRAND the numeric reduction — the drain is real cs maxHp /
// PC hitPoints state). It runs the dedicated REMOVE_HANDLERS
// 'remove_hp_max_reduce' entry: manualEndHpMaxReduce (refund + eviction,
// service behavior owned by hpMaxReduceManualEnd.test.js) plus the
// audit-symmetry log row of the generic arm (target-effect-removed, registry
// label) — so this file sits OUTSIDE the effect-removal suite's
// audit-SILENCE contract on purpose.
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

    it('clicking ✕ runs the refund service lane, NOT the plain target-effect evict', () => {
        renderLedger();
        const wrapper = screen.getByText('Max HP −7', { selector: '.creature-badge' }).parentElement;
        fireEvent.click(within(wrapper).getByTitle('Remove effect'));
        // The service owns cs/char refund + ledger eviction; the badge lane
        // must NOT additionally evict through the runtime store itself.
        expect(manualEndHpMaxReduce).toHaveBeenCalledTimes(1);
        expect(manualEndHpMaxReduce).toHaveBeenCalledWith('test-campaign', 'Alice');
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('keeps the generic arm\'s audit row: target-effect-removed, registry label', () => {
        renderLedger();
        const wrapper = screen.getByText('Max HP −7', { selector: '.creature-badge' }).parentElement;
        fireEvent.click(within(wrapper).getByTitle('Remove effect'));
        expect(logConditionEvent).toHaveBeenCalledWith({
            campaignName: 'test-campaign',
            action: 'target-effect-removed',
            creatureName: 'Alice',
            conditionLabel: 'HP Max Reduced',
        });
    });

    it('the badge copy no longer claims a long-rest ender (W22=A class-5 truth)', () => {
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
        const wrapper = screen.getByText('Max HP −7', { selector: '.creature-badge' }).parentElement;
        fireEvent.click(within(wrapper).getByTitle('Remove effect'));
        expect(manualEndHpMaxReduce).toHaveBeenCalledTimes(1);
        expect(logConditionEvent).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(
            expect.stringContaining('no standing ledger found for Alice')
        );
        errorSpy.mockRestore();
    });
});
