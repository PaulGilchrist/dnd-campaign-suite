// @maintained-by-ai 2026-11-28
// Canonical owner of the generic removeAction:'target_effect' click→store
// removal dispatch + its audit row (jsx removeTargetEffect via
// REMOVE_HANDLERS.target_effect). Cited here by pass-without-trace.test.jsx,
// banished-demiplane.test.jsx, ma1012-frozen-grip.test.jsx, common.test.jsx,
// disadvantage-next-attack.test.jsx, no-oa-speedy.test.jsx, save-ability.test
// .jsx, spell-effects.test.jsx. The composite/derived lanes (remove_derived,
// remove_buff, remove_haste/barkskin, remove_pfeag, taunting_step,
// stealth_attack) and their AUDIT-SILENCE contract are owned by
// ConditionEffectBadges.effect-removal.test.jsx; per-badge payload pins for
// banished_demiplane and frozen_grip live in their own files; isLocalhost
// remove-gating is owned by auras.test.jsx (generic-registry-badge delegates it
// there) — all rows here render localhost-only, no gating law is claimed.
//
// Face per row: exactly ONE badge rendered (anti-duplicate), the × click
// writes the campaign store EXACTLY once with the byte-exact survivor
// payload — the removal te, a wrong-target decoy sharing the effect, and a
// wrong-effect decoy sharing the creature (survivors prove the filter evicted
// the right row — anti-vacuous; payload asserted as fixture literals, never
// recomputed filters; exact count times(1)). The same click logs EXACTLY ONE
// 'target-effect-removed' audit row naming creature + label. Fresh fixture
// built inside every case; mocks pinned per render.
//
// Path representatives only — each row earns its slot by a distinct
// removeTargetEffect / audit-label branch, not a distinct string:
//   sanctuary                  → findDirect spec (canonical plain-string target)
//   forcecage                  → array-target row: filter resolves target[0];
//                                also proves the audit label comes from the
//                                registry ('Forcecage'), not the badge face
//                                ('Forcecaged')
//   slasher_enhanced_critical  → compute-guard-emitted badge: removal key is
//                                the builder-constant effectType with no
//                                find-matched te backing the spec itself
//   disadvantage_on_next_save  → unregistered key (module mock below makes
//                                getEffectDefinition miss): audit label falls
//                                back to the raw key, never 'undefined'
// Dropped keys, each byte-shaped identical to sanctuary's spec (same
// findDirect + target_effect + shared audit arm, only the string varies):
// banishment, pass_without_trace_bonus, regenerate, aura_of_life,
// aura_of_purity, circle_of_power, heroism, holy_aura, maze, imprisonment,
// confusion. protection_from_poison additionally shares forcecage's
// findResolved array-target filter; its click-inert span face is pinned
// in auras.test.jsx (#1025: the spell imposes no save in either edition —
// the former CON-reroll affordance is retired).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

// Falsy-guard house shape (pass-without-trace-lane pattern): the computed
// effects object is fully caller-controlled — with an empty shape every
// accumulator guard stays falsy and only the fixture-matched find-based spec
// (or an explicit per-case override) can produce a badge.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

// Manual badge-× removal must log exactly one symmetric audit row
// (action:'target-effect-removed', creature + registry label). Pinned via
// mock.
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

// Simulate an unregistered te key without touching the real registry: the
// riderSaveDisadvantage spec hard-codes this effectType as a builder constant,
// so its badge exists even though the lookup misses — the audit row must name
// the raw key via the def?.label || effectType fallback.
const UNREGISTERED_KEY = 'disadvantage_on_next_save';
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getEffectDefinition: (key) =>
            key === UNREGISTERED_KEY ? undefined : actual.getEffectDefinition(key),
    };
});

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';

describe('ConditionEffectBadges - generic target_effect removal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function renderBadgeFace(removalKey, target, computeOverrides = {}) {
        const removal = { target, effect: removalKey, source: 'Cleric' };
        const wrongTargetDecoy = { target: 'Bob', effect: removalKey, source: 'Wizard' };
        const wrongEffectDecoy = { target: CREATURE, effect: 'bless_bonus', source: 'Other' };
        const targetEffects = [removal, wrongTargetDecoy, wrongEffectDecoy];
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return targetEffects;
            return null;
        });
        computeConditionEffects.mockReturnValue({ ...computeOverrides });
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={targetEffects}
                creatureName={CREATURE}
                campaignName={CAMPAIGN}
                isLocalhost={true}
            />
        );
        return { wrongTargetDecoy, wrongEffectDecoy };
    }

    const pathRepresentatives = [
        { key: 'sanctuary', label: 'Sanctuary', path: 'findDirect spec, plain-string target' },
        { key: 'forcecage', label: 'Forcecage', target: ['Alice', 'Bob'], path: 'array target resolves via target[0]; audit label from registry, not badge face' },
        { key: 'slasher_enhanced_critical', label: 'Slasher Crit: Attacks Disadv', compute: { targetAttackDisadvantageCount: 1 }, path: 'compute-guard-emitted badge, builder-constant effectType' },
        { key: UNREGISTERED_KEY, label: UNREGISTERED_KEY, compute: { riderSaveDisadvantage: true }, path: 'unregistered key falls back to raw key in the audit row' },
    ];

    it.each(pathRepresentatives)(
        'removes $key via one byte-exact campaign write and one audit row — $path',
        ({ key, label, target = CREATURE, compute }) => {
            const { wrongTargetDecoy, wrongEffectDecoy } = renderBadgeFace(key, target, compute);

            const removeBtns = screen.getAllByTitle('Remove effect');
            expect(removeBtns).toHaveLength(1);

            fireEvent.click(removeBtns[0]);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'campaign',
                'targetEffects',
                [wrongTargetDecoy, wrongEffectDecoy],
                CAMPAIGN
            );

            // Audit symmetry (FT 2026-11-09 backlog): the eviction logs ONE
            // condition row naming creature + registry label (raw key when
            // unregistered), mirroring the 'broken'/'removed' sibling
            // end-lanes and the apply lane's 'target-effect-applied'.
            expect(logConditionEvent).toHaveBeenCalledTimes(1);
            expect(logConditionEvent).toHaveBeenCalledWith({
                campaignName: CAMPAIGN,
                action: 'target-effect-removed',
                creatureName: CREATURE,
                conditionLabel: label,
            });
        }
    );
});
