// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Base lane for ConditionEffectBadges: the empty-state canonical (cited by
// auras #828 / pass-without-trace — and it carries the CLA-353 negative
// face too: with no flag and no te, the always-on no-OA passive must render
// ZERO badges, which the exact-count pin proves), plus the base
// counter/flag faces the sibling lanes explicitly delegate here
// (save-ability, no-oa-speedy #827): the 'Speed -N' accumulator branches
// (incl. the 'Speed 0' >=1000 threshold), 'Disadv vs'/'No Adv vs' with
// guard precedence, '+5 to hit' rider bonus, Insp. Move from
// inspiringMovementNoOA, the 'No OA' badge faces under owner ruling 4.7
// (2026-12-21) — the defender-side noOpportunityAttacks-carrier positive +
// the Disengage mover-side negative (the registry generic copy renders
// instead) — and the B5-13 consumer-side ac_penalty guard faces
// (fixpass#1245). Dropped per carried recs: 'Save Disadv' rider row (#822
// — common.test.jsx:82-97 owns the surviving-badge + tooltip face through
// the same guard); 'No OA' label row (#827 — no-oa-speedy.test.jsx:90-99
// owns the full fallback-tooltip face through the same guard); the
// standalone CLA-353 negative test (2026-12-24 pass — same render as the
// empty-state canonical with strictly weaker assertions; the exact-count 0
// pin subsumes it). Golden te/aura/control/spell faces, dedupe/order
// (common #822), the frozen_grip speed collision (ma1012), click→store
// removal (#825 lanes), and isLocalhost gating (#820) live in the sibling
// lanes — never re-pin them here.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';

// Trimmed to the two functions the component imports (#828 pattern, as
// spell-effects): the transitive readers of useRuntimeState never execute
// in this lane's render path.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

// Falsy-guard house shape (save-ability lane pattern): attackAdvantageReasons
// is the ONLY accumulator field with no reader-side fallback (applyVowOfEnmity
// and the buff handlers push into it directly; this lane feeds neither buffs
// nor allCreatures, but the field stays for safety). Every numeric/boolean
// guard reads undefined-falsy; makeEffects flips exactly the flags a test
// exercises.
const defaultEffects = {
    attackAdvantageReasons: [],
};

function makeEffects(overrides = {}) {
    return { ...defaultEffects, ...overrides };
}

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => makeEffects({})),
}));

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';

// Determinism (#827): both mocks are pinned on every render, so no test can
// inherit a stale implementation from its predecessor. `runtime` flips only
// named runtime-store keys for CREATURE_NAME; everything else stays null.
function renderBadges({ targetEffects = [], effects = {}, runtime = {} } = {}) {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === CREATURE_NAME && key === 'activeBuffs') return [];
        if (name === CREATURE_NAME && key in runtime) return runtime[key];
        return null;
    });
    computeConditionEffects.mockReturnValue(makeEffects(effects));
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE_NAME}
            campaignName={CAMPAIGN_NAME}
        />
    );
}

describe('ConditionEffectBadges', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('empty state', () => {
        // Canonical zero-badge pin (cited by auras #828 / pass-without-trace).
        // It also carries the CLA-353 negative face: the tactical_shift_no_oa
        // passive is permanent for lv5+ Fighters and must NEVER render an
        // always-on badge — with no runtime flag and no te, the exact-count 0
        // proves no guard fires without its flag (a flagless firing would
        // render ≥1 badge).
        it('should render nothing when conditions is empty and no effects apply', () => {
            renderBadges();
            // Exact count of 0 badges — testid catches span badges too,
            // which a role=button query would miss.
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(0);
        });
    });

    describe('badges from conditions and target effects', () => {
        it.each([
            ['Speed -15', { speedReduction: 15 }, 'Speed -15'],
            ['Speed 0', { speedReduction: 1000 }, 'Speed 0'],
            ['Disadv vs', { targetDisadvantageCount: 2 }, 'Disadv vs'],
            ['No Adv vs', { noAdvantageAgainst: true }, 'No Adv vs'],
            ['+5 to hit', { riderAttackBonus: 5 }, '+5 to hit'],
        ])('should render %s badge when condition is active', (_, effects, expectedLabel) => {
            renderBadges({ effects });
            // Each flag lights exactly one badge (#744).
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
            expect(screen.getByText(expectedLabel)).toBeInTheDocument();
        });

        it('should prefer No Adv vs over Disadv vs when both are set', () => {
            renderBadges({ effects: { noAdvantageAgainst: true, targetDisadvantageCount: 3 } });
            expect(screen.getByText('No Adv vs')).toBeInTheDocument();
            expect(screen.queryByText('Disadv vs')).not.toBeInTheDocument();
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
        });
    });

    describe('badges from props', () => {
        it('should render Insp. Move badge when inspiringMovementNoOA is set', () => {
            renderBadges({ runtime: { inspiringMovementNoOA: true } });
            expect(screen.getByText('Insp. Move')).toBeInTheDocument();
            // Exactly one badge — the key-pinned runtime mock must not light
            // Stealth Attack / Mnv. Move / No OA (Crit) siblings.
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
        });

        // Owner ruling 4.7(c) (2026-12-21): the 'No OA' badge is the
        // DEFENDER-SIDE denial face — the noOpportunityAttacks boolean-field
        // carrier (the same field the OA engine enforces at the block-check).
        it('renders No OA badge with the denial source from the noOpportunityAttacks carrier (4.7c)', () => {
            renderBadges({
                effects: { riderCannotOpportunityAttack: true },
                targetEffects: [{ target: CREATURE_NAME, source: 'Open Hand Technique', effect: 'addled', noOpportunityAttacks: true, duration: 'until_start_of_next_turn' }],
            });
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
            // Exact-byte tooltip (#829): buildNoOABadge authors
            // 'No Opportunity Attacks (from <sources>)'.
            expect(screen.getByText('No OA').closest('[title]')).toHaveAttribute('title', 'No Opportunity Attacks (from Open Hand Technique)');
        });

        // Owner ruling 4.7(a) (2026-12-21): the Disengage-family mover-side
        // row must NOT render the 'No OA' badge (a Disengaging creature CAN
        // still make its own OAs — RAW). The row renders through the registry
        // generic path with the definition's own honest copy.
        it('a mover-side no_opportunity_attacks row never renders the No OA badge — the registry copy renders instead (4.7a)', () => {
            renderBadges({
                effects: { riderCannotOpportunityAttack: false },
                targetEffects: [{ target: CREATURE_NAME, source: 'Tactical Shift', effect: 'no_opportunity_attacks', duration: 'until_start_of_next_turn' }],
            });
            expect(screen.queryByText('No OA')).not.toBeInTheDocument();
            expect(screen.getByText('No Opportunity Attacks')).toBeInTheDocument();
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
        });

        // B5-13 consumer-side guard (fixpass#1245 — the badge-lane sibling of
        // fixpass#1241's fold guard): the badge reads the RAW te row, so a
        // corrupt valueless ac_penalty row bypasses the fold's refusal — the
        // retired `|| 2` tail would FABRICATE an "AC −2" claim for a row the
        // fold refuses to enforce. The row must fall through to the generic
        // registry copy (the 4.7(a) shape) with a loud disclosure.
        it('a corrupt valueless ac_penalty row never renders a fabricated AC penalty number — the registry copy renders instead (B5-13, fixpass#1245)', () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            renderBadges({
                targetEffects: [{ target: CREATURE_NAME, source: 'Adult Green Dragon 1', effect: 'ac_penalty', duration: 'until_end_of_next_turn' }],
            });
            expect(screen.queryByText('AC \u22122')).not.toBeInTheDocument();
            expect(screen.getByText('AC Penalty')).toBeInTheDocument();
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
            expect(consoleError).toHaveBeenCalledWith(
                '[ConditionEffectBadges] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13, consumer-side sibling of the fold guard):',
                undefined,
            );
            consoleError.mockRestore();
        });

        // The guard's accept face: the producer-authored positive value renders
        // verbatim (the retired `|| 2` tail never fired for valid rows — the
        // guard must not over-reject them; the fold-side "ac_penalty honors
        // explicit value" twin in conditionEffectsCompute.test.js).
        it('an authored ac_penalty value renders verbatim — the guard accepts the producer-authored number (fixpass#1245)', () => {
            renderBadges({
                targetEffects: [{ target: CREATURE_NAME, source: 'Adult Green Dragon 1', effect: 'ac_penalty', value: 3, duration: 'until_end_of_next_turn' }],
            });
            expect(screen.queryAllByTestId('creature-badge')).toHaveLength(1);
            expect(screen.getByText('AC \u22123')).toBeInTheDocument();
        });
    });
});
