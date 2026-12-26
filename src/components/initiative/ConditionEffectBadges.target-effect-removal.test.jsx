// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Canonical owner of the generic removeAction:'target_effect' click→store
// removal dispatch + its audit row (ConditionEffectBadges.jsx
// REMOVE_HANDLERS.target_effect → removeTargetEffect →
// writeTargetEffectsBucket + ONE logConditionEvent row). Cited here by the
// pass-without-trace, banished-demiplane, ma1012-frozen-grip, common,
// disadvantage-next-attack, no-oa-speedy, save-ability, spell-effects and
// generic-registry-badge tests. The composite/derived lanes (remove_derived,
// remove_buff, remove_haste/barkskin, remove_pfeag, taunting_step,
// stealth_attack) and their AUDIT-SILENCE contract are owned by
// ConditionEffectBadges.effect-removal.test.jsx; per-badge payload pins for
// banished_demiplane and frozen_grip live in their own files; the
// hp_max_reduce refund lane in hp-max-reduce-removal.test.jsx; isLocalhost
// remove-gating is owned by auras.test.jsx — rows here render localhost-only,
// no gating law is claimed.
//
// Face per row: exactly ONE badge rendered (anti-duplicate), the × click
// writes the campaign store EXACTLY once with the byte-exact survivor
// payload — the removal te, a wrong-target decoy sharing the effect, and a
// wrong-effect decoy sharing the creature (survivors prove the filter evicted
// the right row — anti-vacuous; payload asserted as fixture literals, never
// recomputed filters; exact count times(1)). The same click logs EXACTLY ONE
// 'target-effect-removed' audit row naming creature + registry label. Fresh
// fixture built inside every case; mocks pinned per render.
//
// Two path representatives — each row earns its slot by a distinct shape:
//   sanctuary  → canonical findDirect spec, plain-string target, registry
//                label identical to the badge face.
//   forcecage  → array-target row: the dedicated findDirect spec resolves
//                target[0] AND the removal filter evicts the array row; the
//                audit label comes from the registry ('Forcecage'), not the
//                badge face ('Forcecaged') — the audit names the EFFECT,
//                never the face (the only row that can catch an audit wired
//                to badge.label).
// Dropped keys, byte-shaped identical to sanctuary's spec (same findDirect +
// target_effect + shared audit arm, only the string varies): banishment,
// pass_without_trace_bonus, regenerate, aura_of_life, aura_of_purity,
// circle_of_power, heroism, holy_aura, maze, imprisonment, confusion, and
// slasher_enhanced_critical (its guard-emitted face is a RENDER owned by
// slasher-disadv-badge.test.jsx; the removal arm is the same shared handler
// — and the former fixture row DID carry a find-matched te, so it proved
// nothing the sanctuary row doesn't).
// protection_from_poison additionally shares forcecage's array-target
// filter; its click-inert span face is pinned in auras.test.jsx (#1025: the
// spell imposes no save in either edition — the former CON-reroll
// affordance is retired).
// Also dropped (2026-12-24): the 'disadvantage_on_next_save'
// unregistered-key row. That key IS registered ('Save Disadv (Next)') in
// targetEffectDefinitions.js, and EVERY badge effectType the component can
// build is registry-registered (all spec keys enumerated against the
// registry; generic badges require a def) — so the audit arm's
// `def?.label || effectType` fallback is unreachable in production, and the
// module mock that pinned it simulated a state the app cannot produce.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { logConditionEvent } from '../../services/encounters/combatLoggingService.js';

// The component's only runtime-store surface is this get/set pair
// (targetEffectsBucket.js forwards the bucket write to setRuntimeValue; the
// empty-bucket DELETE branch is unit-owned by targetEffectsBucket.test.js
// and unreachable here — the decoys survive every click below).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

// Falsy-guard house shape (pass-without-trace-lane pattern): the computed
// effects object is fully caller-controlled — an empty shape keeps every
// accumulator guard falsy, so only the fixture-matched find-based spec can
// produce a badge.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

// Manual badge-× removal must log exactly one symmetric audit row
// (action:'target-effect-removed', creature + registry label). Pinned via
// mock.
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';

describe('ConditionEffectBadges - generic target_effect removal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    function renderBadgeFace(removalKey, target) {
        const removal = { target, effect: removalKey, source: 'Cleric' };
        const wrongTargetDecoy = { target: 'Bob', effect: removalKey, source: 'Wizard' };
        const wrongEffectDecoy = { target: CREATURE, effect: 'bless_bonus', source: 'Other' };
        const targetEffects = [removal, wrongTargetDecoy, wrongEffectDecoy];
        runtimeState.getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return targetEffects;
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
        return { wrongTargetDecoy, wrongEffectDecoy };
    }

    const pathRepresentatives = [
        { key: 'sanctuary', label: 'Sanctuary', path: 'findDirect spec, plain-string target' },
        { key: 'forcecage', label: 'Forcecage', target: ['Alice', 'Bob'], path: 'array target resolves via target[0]; audit label from registry, not badge face' },
    ];

    it.each(pathRepresentatives)(
        'removes $key via one byte-exact campaign write and one audit row — $path',
        ({ key, label, target = CREATURE }) => {
            const { wrongTargetDecoy, wrongEffectDecoy } = renderBadgeFace(key, target);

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
            // condition row naming creature + registry label, mirroring the
            // 'broken'/'removed' sibling end-lanes and the apply lane's
            // 'target-effect-applied'.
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