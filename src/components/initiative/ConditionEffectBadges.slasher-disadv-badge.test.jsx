// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:41:18
// FT 2026-11-09 golden lane for the slasher_enhanced_critical badge valence:
// the targetAttackDisadvantageCount channel (conditionEffects :343 slasher row;
// the clairvoyant_combatant defender leg :599 folds into the SAME counter) is
// the BEARER's own attack rolls being disadvantaged — so the badge must render
// in the debuff-red family (effect-debuff), never buff-blue, and its face must
// byte-match the registry label so picker chip, badge and audit log rows agree.
// Both branches of the spec build's te-ternary are covered: the stored-te face
// (tooltip names the source) and the compute-guard-only face (generic tooltip —
// it must NEVER fabricate a source from the unrelated carrier row).
// NOT owned here: removal dispatch / audit-row ownership stays in
// target-effect-removal.test.jsx; the generic dedupe/wrong-target lanes live in
// common/auras; the compute channel itself is pinned by
// conditionEffectsCompute.test.js + conditionEffects.clairvoyant.test.js.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

const VICTIM = 'Alice';
const CAMPAIGN = 'test-campaign';

describe('ConditionEffectBadges — slasher attack-disadvantage badge (FT 2026-11-09)', () => {
    it('renders the registry label on a debuff-red badge naming the slasher source', () => {
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={[{ target: VICTIM, source: 'Grim the Slasher', effect: 'slasher_enhanced_critical', duration: 'until_start_of_next_turn' }]}
                creatureName={VICTIM}
                campaignName={CAMPAIGN}
                isLocalhost={true}
            />
        );
        const def = getEffectDefinition('slasher_enhanced_critical');
        const badge = screen.getByText(def.label);
        expect(badge.closest('.creature-badge')).toHaveClass('effect-debuff');
        expect(badge.getAttribute('title')).toContain('own attack rolls');
        expect(badge.getAttribute('title')).toContain('Grim the Slasher');
    });

    it('keeps the compute-guard-only face (clairvoyant defender leg, no stored slasher te) in the debuff family with a generic tooltip', () => {
        // The channel also folds from derived te (clairvoyant_combatant
        // defender leg) — the guard fires WITHOUT a stored slasher row, so the
        // badge must still render in the debuff family, and its tooltip must
        // claim no source: an unrelated carrier's name is never attribution.
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={[{ target: VICTIM, effect: 'clairvoyant_combatant', source: 'Seer', defenderDisadvantage: true }]}
                creatureName={VICTIM}
                campaignName={CAMPAIGN}
                isLocalhost={true}
            />
        );
        const def = getEffectDefinition('slasher_enhanced_critical');
        const badge = screen.getByText(def.label);
        expect(badge.closest('.creature-badge')).toHaveClass('effect-debuff');
        expect(badge.getAttribute('title')).toContain('own attack rolls');
        expect(badge.getAttribute('title')).not.toContain('Seer');
    });
});