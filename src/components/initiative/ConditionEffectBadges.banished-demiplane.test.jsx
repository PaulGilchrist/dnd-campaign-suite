// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-0104: banished_demiplane te renders its own badge (monster legendary
// Banish, Adult Gold Dragon) — honest non-concentration tooltip, distinct
// from the PC spell `banishment` badge. GM removal filters only this te and
// leaves a same-target banishment te in place. Fixture mirrors the real
// write at saveProcessing.js:1215 (target/effect/source/duration); expiry
// there is seam-driven (addExpiration rounds:2), never a wall-clock timer.
//
// Lane ownership (do not re-pin here):
// - Badge render mechanics / localhost gating / counts: CreatureBadge +
//   ConditionEffectBadges.auras.test.jsx (#820).
// - Wrong-target exclusion via findDirect: the generic machinery is covered
//   by ConditionEffectBadges.control-spells.test.jsx:71-77 and
//   auras.test.jsx:84-87 — banished_demiplane shares the identical
//   findDirect shape (jsx:462), so no wrong-target pin here.
// - Generic target_effect remove-click dispatch + audit log:
//   ConditionEffectBadges.target-effect-removal.test.jsx:106-145 (tests
//   'banishment' there; the banished_demiplane payload pin lives here).
// - PC spell banishment permanent/concentration tooltips:
//   ConditionEffectBadges.control-spells.test.jsx:143-159.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(),
}));

// Isolate the banish lane: badge presence is driven purely by the
// targetEffects array, not by derived condition aggregation (owned by
// ConditionEffectBadges.test.jsx).
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

const CREATURE_NAME = 'ElderPaladin';
const CAMPAIGN_NAME = 'test-campaign';
const DRAGON = 'Adult Gold Dragon 1';

// The te shape saveProcessing.js:1215 writes on a failed dragon Banish save.
const demiplaneTe = (target = CREATURE_NAME) => ({
    target,
    effect: 'banished_demiplane',
    source: DRAGON,
    duration: 'until_start_of_attacker_next_turn',
});

function renderBadges(targetEffects) {
    // Pinned per render (not just in beforeEach) so each case owns its face.
    getRuntimeValue.mockImplementation((name, key) =>
        name === 'campaign' && key === 'targetEffects' ? targetEffects : null
    );
    computeConditionEffects.mockReturnValue({});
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

describe('MA-0104 ConditionEffectBadges banished_demiplane badge', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('renders the monster Banish badge with the registry label and icon and an honest non-concentration tooltip', () => {
        const def = getEffectDefinition('banished_demiplane');
        renderBadges([demiplaneTe()]);

        // Exactly one badge, exactly one GM remove — nothing else leaked in.
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(1);
        expect(screen.getAllByTitle('Remove effect')).toHaveLength(1);

        // Content only (registry-driven label/icon/tooltip); class
        // serialization is CreatureBadge's own contract, not this lane's.
        const badge = screen.getByText(def.label);
        expect(badge.querySelector('i')).toHaveClass(def.icon);

        const tooltip = badge.getAttribute('title');
        expect(tooltip).toContain(`Banished by ${DRAGON}`);
        expect(tooltip).toContain('demiplane');
        expect(tooltip).toContain("until the start of the dragon's next turn");
        expect(tooltip).toContain('120 ft');
        expect(tooltip).toContain('GM-enforced');
        // MA-0104 honesty contract: monster legendary Banish is NOT
        // concentration (unlike the PC spell badge owned by control-spells).
        expect(tooltip).not.toMatch(/concentration/i);
    });

    it('is a distinct te from PC spell banishment — both badges render, and removing Demiplane spares Banished', () => {
        const def = getEffectDefinition('banished_demiplane');
        const pcBanishment = { target: CREATURE_NAME, effect: 'banishment', source: 'Cleric' };
        const bystander = { target: 'SomeoneElse', effect: 'banishment', source: 'Cleric' };
        renderBadges([demiplaneTe(), pcBanishment, bystander]);

        // Two distinct badges sharing one icon and near-identical labels,
        // never conflated (exact count).
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(2);
        expect(screen.getByText(def.label)).toBeInTheDocument();
        expect(screen.getByText('Banished')).toBeInTheDocument();

        // Two identical "Remove effect" titles (known gotcha) — scope the
        // query to the Demiplane badge's wrapper, then click posts its own
        // effectType filter: the same-target PC banishment te and the
        // bystander te survive (survivors as fixture literals, not
        // recomputed filters).
        const demiplaneWrapper = screen.getByText(def.label).parentElement;
        fireEvent.click(within(demiplaneWrapper).getByTitle('Remove effect'));

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [pcBanishment, bystander],
            CAMPAIGN_NAME
        );
    });
});
