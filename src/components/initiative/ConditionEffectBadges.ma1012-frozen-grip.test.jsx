// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1012: Ice Devil Ice Spear frozen_grip badge consumer lane — the ONE face
// this file owns is the 'Speed -N' label COLLISION between the frozen_grip
// spec (BADGE_SPECS ticket-authored numeric label) and the speed_reduction
// accumulator guard that the real fold (conditionEffects.js frozen_grip fold:
// speedReduction += te.value||10) always lights. dedupeByLabel first-wins
// must keep the frozen_grip badge, so the surviving 'Speed -10' × must evict
// the STANDING 'frozen_grip' te — if the accumulator badge had won the
// dedupe, the same click would filter 'speed_reduction' (no such te stored)
// and the grip would persist invisibly. Kill-matrix:
//   T1 kills (a) spec reordered after the accumulator guard,
//      (b) label derived from the registry def ('Frozen Grip') instead of the
//      spec's numeric face, (c) keeper built with the wrong remove key,
//      (d) tooltip losing the source/numeric/GM-enforced honesty clauses;
//   T2 kills a stale RAW-10 read that ignores the live te.value ledger.
// Fixtures are byte-faithful to the two real write sites: the hit-clause
// passthrough registerTargetEffect (te without `value`; expiry seam-driven
// via addExpiration anchored on the attacker — no wall clock) and the GM
// EffectAdder entry (buildEffectEntry → te WITH `value`, no duration key).
// Lane ownership (do not re-pin here): generic first-wins dedupe machinery —
// common.test.jsx; standalone 'Speed -N'/'Speed 0' accumulator branches —
// ConditionEffectBadges.test.jsx; click→store dispatch mechanics +
// 'target-effect-removed' audit row — target-effect-removal.test.jsx;
// wrong-target exclusion — control-spells/auras; fold arithmetic —
// conditionEffectsCompute.test.js; monster-row authoring — MonsterAction.ma1012 test.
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

// Fold-shaped base: the frozen_grip fold sets ONLY speedReduction (the
// riderNoReactions byte was deleted in fixpass#1236 — the reaction denial is
// enforced on the te-row key channel by assertCanAct.js); every other guard
// reads falsy so the badge set is exactly the collision pair pre-dedupe.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

const CREATURE_NAME = 'Bandit 1';
const CAMPAIGN_NAME = 'test-campaign';
const DEVIL = 'Ice Devil 1';

// Passthrough write shape (registerTargetEffect output, no `value` field).
const gripTe = (extra = {}) => ({
    target: CREATURE_NAME,
    effect: 'frozen_grip',
    source: DEVIL,
    duration: 'until_start_of_next_turn',
    ...extra,
});

function renderBadges(targetEffects, foldedReduction) {
    // Pinned per render (not just beforeEach) so each case owns its face.
    getRuntimeValue.mockImplementation((name, key) =>
        name === 'campaign' && key === 'targetEffects' ? targetEffects : null
    );
    computeConditionEffects.mockReturnValue({ speedReduction: foldedReduction });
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

describe('MA-1012 frozen_grip badge consumer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('dedupes the frozen_grip⇄speed_reduction collision to one spec-authored badge whose × evicts the standing frozen_grip te', () => {
        const def = getEffectDefinition('frozen_grip');
        // The accumulator badge would evict this key; it must LOSE the dedupe.
        const bystander = { target: CREATURE_NAME, effect: 'speed_reduction', source: 'Other', value: 5 };
        const grip = gripTe();
        renderBadges([grip, bystander], 10);

        // Exactly one badge — the duplicate 'Speed -10' is gone.
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(1);
        const badge = screen.getByText('Speed -10');
        const wrapper = badge.parentElement;

        // Spec-authored numeric face, NOT the registry label: a refactor
        // deriving from def.label would render 'Frozen Grip' and break here.
        // (The def.label pin below is the anti-vacuity guard for that null.)
        expect(def.label).toBe('Frozen Grip');
        expect(screen.queryByText('Frozen Grip')).toBeNull();

        // Tooltip honesty clauses (source + numeric ledger + GM-enforced
        // idiom — §-nomenclature is banned from rendered copy, #616/#622
        // register); full-byte prose is spec copy owned with the builder, not
        // this lane.
        const tooltip = badge.getAttribute('title');
        expect(tooltip).toContain(`Frozen Grip by ${DEVIL}`);
        expect(tooltip).toContain('Speed reduced by 10 ft');
        expect(tooltip).toContain('GM-enforced');
        expect(tooltip).not.toContain('§');

        // The keeper's remove key, proven behaviorally: one strict campaign
        // write with the survivors as a fixture literal — the grip evicted,
        // the colliding bystander te spared (wrong keeper → different list).
        // getByTitle also enforces exactly ONE × for this badge.
        fireEvent.click(within(wrapper).getByTitle('Remove effect'));
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [bystander],
            CAMPAIGN_NAME
        );
    });

    it('surfaces the live te.value ledger, not the RAW default, when the GM-stamped grip carries a custom reduction', () => {
        // GM EffectAdder shape: `value` rides the entry, duration does not.
        const gmTe = { target: CREATURE_NAME, effect: 'frozen_grip', source: DEVIL, value: 15 };
        // Mirror the real fold so the accumulator guard ALSO builds
        // 'Speed -15' — first-wins must keep frozen_grip's badge with the
        // live ledger and render no default-10 ghost. The title check proves
        // the keeper: the accumulator badge carries no tooltip (its fallback
        // description would fail the 'Speed reduced by 15 ft' assertion).
        renderBadges([gmTe], 15);

        expect(screen.getAllByTestId('creature-badge')).toHaveLength(1);
        expect(screen.queryByText('Speed -10')).toBeNull();
        expect(screen.getByText('Speed -15').getAttribute('title')).toContain('Speed reduced by 15 ft');
    });
});