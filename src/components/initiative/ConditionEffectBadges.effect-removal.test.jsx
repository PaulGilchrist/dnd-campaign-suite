// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Owner of the COMPOSITE/DERIVED removal handlers (REMOVE_HANDLERS in
// ConditionEffectBadges.jsx): remove_pfeag, remove_buff, remove_derived,
// remove_haste, remove_barkskin, taunting_step, stealth_attack. The generic
// removeAction:'target_effect' arm (including its audit log row) is owned by
// ConditionEffectBadges.target-effect-removal.test.jsx — every lane here is
// the inverse contract: derived/composite removals have their own producers,
// so each click must evict state and stay AUDIT-SILENT (no logConditionEvent
// row), enforced once in the shared click helper below. oa_disadv /
// difficult_terrain_ignore removal lives with its badge pin in
// no-oa-speedy.test.jsx — not restated here.
//
// Face per case: click the × inside the clicked badge's wrapper
// (within + title 'Remove effect' — remove buttons share that title when
// multiple badges render); setRuntimeValue fires EXACTLY the pinned number
// of times with byte-exact payloads (never recomputed filters #786; living
// bystanders prove the right entries were evicted — anti-vacuous #825).
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

// The component imports only these two functions from the runtime store.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => makeEffects({})),
}));

// applyActiveBuffs pushes onto these arrays for advantage-style buffs;
// every other guard field is supplied per-test via overrides, so only the
// badge each case pins can light unless buffs say otherwise.
const defaultEffects = {
    attackAdvantageReasons: [],
    saveAdvantageReasons: [],
};

function makeEffects(overrides = {}) {
    return { ...defaultEffects, ...overrides };
}

describe('ConditionEffectBadges - composite/derived removal handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function renderWithEffects({ targetEffects = [], computeOverrides = {}, buffs = [], stealthAttackCost = 0 } = {}) {
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return targetEffects;
            if (name === 'Alice' && key === 'activeBuffs') return buffs;
            if (name === 'Alice' && key === 'stealthAttackCost') return stealthAttackCost;
            return null;
        });
        computeConditionEffects.mockReturnValue(makeEffects(computeOverrides));
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={targetEffects}
                creatureName="Alice"
                campaignName="test-campaign"
                isLocalhost={true}
            />
        );
    }

    function clickRemoveForBadge(label) {
        const wrapper = screen.getByText(label, { selector: '.creature-badge' }).parentElement;
        const removeBtn = within(wrapper).getByTitle('Remove effect');
        fireEvent.click(removeBtn);
        // Audit-silence contract: these lanes evict state without the
        // target_effect arm, so no condition log row may appear.
        expect(logConditionEvent).not.toHaveBeenCalled();
    }

    it('remove_pfeag writes exactly three stores: filtered targetEffects, filtered activeBuffs, cleared warded types', () => {
        renderWithEffects({
            targetEffects: [
                { target: 'Alice', effect: 'protection_from_evil_and_good', source: 'Cleric' },
                { target: 'Bob', effect: 'sanctuary', source: 'Cleric' },
            ],
            buffs: [
                { name: 'Protection from Evil and Good', effect: 'protection_from_evil_and_good' },
                // Same-name buff with a different effect must survive the name+effect filter.
                { name: 'Protection from Evil and Good', effect: 'shield_of_faith' },
                { name: 'Bless', effect: 'bless_bonus' },
            ],
        });
        clickRemoveForBadge('Protection from Evil and Good');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(3);
        expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
            1,
            'campaign',
            'targetEffects',
            [{ target: 'Bob', effect: 'sanctuary', source: 'Cleric' }],
            'test-campaign'
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
            2,
            'Alice',
            'activeBuffs',
            [
                { name: 'Protection from Evil and Good', effect: 'shield_of_faith' },
                { name: 'Bless', effect: 'bless_bonus' },
            ],
            'test-campaign'
        );
        expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
            3,
            'Alice',
            'protectionFromEvilAndGoodWardedTypes',
            [],
            'test-campaign'
        );
    });

    it('remove_buff (Warding Bond) drops all five hard-coded buff effect types and preserves the rest, payload byte-exact', () => {
        renderWithEffects({
            buffs: [
                { name: 'Zealous Presence', effect: 'advantage_attacks_and_saves' },
                { name: 'Vow of Enmity', effect: 'vow_of_enmity' },
                { name: 'Dodge', effect: 'dodge' },
                { name: 'Haste', effect: 'haste' },
                { name: 'Warding Bond', effect: 'warding_bond' },
                { name: 'Other Buff', effect: 'other' },
            ],
        });
        clickRemoveForBadge('Warding Bond');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Alice',
            'activeBuffs',
            [{ name: 'Other Buff', effect: 'other' }],
            'test-campaign'
        );
    });

    it('remove_derived filters only the badge effectTypes for this creature — other effects on OTHER targets AND other effects on this creature survive', () => {
        renderWithEffects({
            targetEffects: [
                { target: 'Alice', effect: 'blur', source: 'Mage' },
                // Same-creature bystander outside the [blur, foresight, ...]
                // type list: a target-only filter bug would wrongly evict it.
                { target: 'Alice', effect: 'bane_penalty', source: 'Cleric' },
                { target: 'Alice', effect: 'foresight', source: 'Mage' },
                // Wrong-target bystander sharing a listed type is NOT the
                // badge's to evict.
                { target: 'Bob', effect: 'sanctuary', source: 'Cleric' },
            ],
            computeOverrides: { noAdvantageAgainst: true },
        });
        clickRemoveForBadge('No Adv vs');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [
                { target: 'Alice', effect: 'bane_penalty', source: 'Cleric' },
                { target: 'Bob', effect: 'sanctuary', source: 'Cleric' },
            ],
            'test-campaign'
        );
    });

    describe.each([
        { effect: 'haste', badgeLabel: 'Hasted', computeOverride: { hasteActive: true } },
        { effect: 'barkskin', badgeLabel: 'Barkskin', computeOverride: { barkskinActive: true } },
    ])('remove_$effect', ({ effect, badgeLabel, computeOverride }) => {
        it('clears the target effect and the buff while preserving unrelated entries in both stores', () => {
            renderWithEffects({
                targetEffects: [
                    { target: 'Alice', effect, source: 'Cleric' },
                    { target: 'Bob', effect: 'sanctuary', source: 'Cleric' },
                ],
                computeOverrides: computeOverride,
                buffs: [
                    { name: effect.charAt(0).toUpperCase() + effect.slice(1), effect },
                    { name: 'Bless', effect: 'bless_bonus' },
                ],
            });
            clickRemoveForBadge(badgeLabel);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
            expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
                1,
                'campaign',
                'targetEffects',
                [{ target: 'Bob', effect: 'sanctuary', source: 'Cleric' }],
                'test-campaign'
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenNthCalledWith(
                2,
                'Alice',
                'activeBuffs',
                [{ name: 'Bless', effect: 'bless_bonus' }],
                'test-campaign'
            );
        });
    });

    it('taunting_step removes only the taunting_step target effect, preserving other effects on the same creature', () => {
        renderWithEffects({
            targetEffects: [
                { target: 'Alice', effect: 'taunting_step', source: 'Rogue' },
                { target: 'Alice', effect: 'haste', source: 'Wizard' },
            ],
        });
        clickRemoveForBadge('Taunted');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [{ target: 'Alice', effect: 'haste', source: 'Wizard' }],
            'test-campaign'
        );
    });

    it('stealth_attack resets stealthAttackCost to 0 with no other store writes', () => {
        renderWithEffects({ stealthAttackCost: 5 });
        clickRemoveForBadge('Stealth Attack');
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'Alice',
            'stealthAttackCost',
            0,
            'test-campaign'
        );
    });
});
