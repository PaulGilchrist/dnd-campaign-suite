// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
//
// Coverage ownership (CharSummary family delegation): automation/passive movement
// effects of computeCharSummaryContext — the ONLY owner in the family of all four
// lanes (verified by grep over all CharSummary-* siblings):
//   - passive speed_bonus + speed_increase passives (charSummaryCalc.js passiveSpeedContribution):
//     no_heavy_armor / no_armor_no_shield conditions, default & explicit bonusExpression,
//     stacking, type/effect/condition guards, NaN guard, armorClassFormula fallback
//   - acrobatic_movement suffix (applyMovementPassives automation-passives lane)
//   - elemental_attunement_movement (applyMovementPassives — production automation
//     .passives lane + the Elemental-Attunement-active runtime gate; S77 fixpass#1144)
//   - aquatic_affinity swim grant + non-override of buff-set swim speeds
//
// NOT owned here (delegated — do not re-add):
//   - Buff-driven speed (haste/speed_boost/large_form), exhaustion & condition speed,
//     fly-condition rendering → CharSummary-SpeedCalculations.test.jsx
//   - Barbarian/Monk unarmored movement, Circle Forms AC → CharSummary-Movement.test.jsx
//     (Movement also pins BOTH computeHasArmorOrShield detection arms — armor-only and
//     shield-only — so this file only needs one suppression run per affected passive)
//   - Climb/swim stat overrides, Salmon/Panther aspects, stormborn → CharSummary-AdditionalCoverage.test.jsx
//   - no_armor_no_shield calc-lane gating + default +10 parse → CharSummary.test-mocks.test.jsx
//     fixture-contract suite
//
// Trim pass (16 tests / 22 runs → 13 tests / 18 runs → 10 tests / 18 runs):
// every production branch in passiveSpeedContribution / applyMovementPassives
// stays pinned; removed tests were second and third occurrences of the same branch:
//   - Stacking test now runs on the ARMORED default fixture (speed_bonus no_heavy_armor
//     +10 default parse + speed_increase +5 → 40), absorbing the separate "speed_increase
//     unconditional" test and the unarmored single-effect grant test.
//   - no_armor_no_shield suppression keeps the shield-only run only (the quirky
//     baseName==='Shield' arm); armor-only and both were covered by Movement siblings.
//   - Malformed/missing bonusExpression folds into one it.each covering the NaN guard
//     on both effects AND the missing-bonusExpression truthy guard on speed_increase.
//   - Heavy-armor suppression and the armorClassFormula fallback share one it.each.
//   - Consolidation pass: the acrobatic (loadout), elemental (which array carries the
//     passive) and aquatic (buff pre-sets swim or not) positive/negative pairs each vary
//     ONE parameter and now share one it.each per behavior — assertions unchanged.
//   - Speed assertions scope to the Speed-row span (speedSpan helper, family convention)
//     and pin the FULL span text; guard branches previously let broken code pass silently
//     (the malformed-expression case exposed a real NaN defect, fixed in charSummaryCalc.js).
//
// Consolidation pass (2026-12-24, 11 it-blocks / 18 runs → 8 it-blocks / 18 runs):
// the three remaining hand-written positive/negative pairs (no_heavy_armor
// grant+suppress, no_armor_no_shield grant+suppress, EA active/inactive) folded
// into one it.each per behavior — the family convention the other describes
// already follow. Every run, branch and assertion is unchanged.

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

vi.mock('./CharGold.jsx', () => ({ default: () => <div data-testid="char-gold">Gold</div> }));
vi.mock('./CharHitPoints.jsx', () => ({ default: () => <div data-testid="char-hp">HP</div> }));
vi.mock('./CharClassFeatures.jsx', () => ({ default: () => <div data-testid="char-class-features">Class Features</div> }));
vi.mock('../char-feats/CharFeats.jsx', () => ({ default: () => <div data-testid="char-feats">Feats</div> }));
vi.mock('../../common/AvatarImage.jsx', () => ({ default: () => <div data-testid="avatar-image">Avatar</div> }));
vi.mock('../../common/AvatarModal.jsx', () => ({ default: () => null }));
vi.mock('../LongRestButton.jsx', () => ({ default: () => <div data-testid="long-rest-btn">Long Rest</div> }));
vi.mock('../ShortRestButton.jsx', () => ({ default: ({ onClick }) => <button data-testid="short-rest-btn" onClick={onClick}>Short Rest</button> }));
vi.mock('./CharConditions.jsx', () => ({ default: () => <div data-testid="char-conditions">Conditions</div> }));

vi.mock('../../../hooks/runtime/useTrackedResource.js', () => ({
    default: vi.fn(({ maxGetter }) => ({ current: maxGetter(), update: vi.fn() })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    useRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    getStore: vi.fn(() => new Map()),
}));

vi.mock('../../../hooks/runtime/useSyncedState.js', () => ({
    useSyncedState: vi.fn((_name, _key, defaultValue) => [defaultValue, vi.fn()]),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn(), rollInitiative: vi.fn() })),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
    sanitizeHtml: (html) => html,
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));

beforeEach(() => {
    vi.clearAllMocks();
    getActiveBuffs.mockReturnValue([]);
    // S77 (fixpass#1144): re-establish the default null read each test — the
    // elemental describe's EA-active leg overrides it for one test only.
    getRuntimeValue.mockImplementation(() => null);
});

// Fixture builder: base stats with automation passives swapped in.
const stats = (passives, overrides = {}) => ({
    ...mockPlayerStats,
    automation: { ...mockPlayerStats.automation, passives },
    ...overrides,
});

const speedBonusPassive = (condition, bonusExpression = '10') =>
    ({ type: 'passive_buff', effect: 'speed_bonus', condition, bonusExpression });

const speedIncreasePassive = (bonusExpression) =>
    ({ type: 'passive_buff', effect: 'speed_increase', bonusExpression });

const unarmored = { inventory: { equipped: [] }, equipment: [] };

// exhaustionLevel is a required numeric input to applySpeedConditions — omitting it NaNs the total.
const renderSummary = (playerStats) =>
    render(<CharSummary playerStats={playerStats} campaignName={mockCampaignName} exhaustionLevel={0} />);

// The Speed row renders as <b>Speed: </b><span>{total} ft.{suffixes}</span> —
// asserting the full span text pins totals AND the presence/order of suffixes.
const speedSpan = () => screen.getByText(/^\d+ ft\./);

// ---------------------------------------------------------------------------
// speed_bonus passive — no_heavy_armor condition
// ---------------------------------------------------------------------------
describe('speed_bonus passive — no_heavy_armor condition', () => {
    it.each([
        // Default fixture wears Scale Mail (Medium) — the mid-point between
        // unarmored and heavy, so a leaked "anything armored blocks it" bug fails here.
        ['equipped armor is Medium (Scale Mail), the bonus applies', {}, /^35 ft\.$/],
        ['heavy armor is in the equipment list, the bonus is suppressed', {
            inventory: { equipped: ['Plate'] },
            equipment: [{ name: 'Plate', armor_category: 'Heavy' }],
        }, /^25 ft\.$/],
        // Fallback branch: no equipment list at all — only the AC formula string names it.
        ['heavy armor is only named in armorClassFormula, the bonus is suppressed', {
            equipment: undefined,
            armorClassFormula: '16 + 2 (Heavy)',
        }, /^25 ft\.$/],
    ])('%s', (_label, overrides, expected) => {
        renderSummary(stats([speedBonusPassive('no_heavy_armor')], overrides));
        expect(speedSpan()).toHaveTextContent(expected);
    });
});

// ---------------------------------------------------------------------------
// speed_bonus passive — no_armor_no_shield condition
// ---------------------------------------------------------------------------
describe('speed_bonus passive — no_armor_no_shield condition', () => {
    it.each([
        // Explicit '15' pins that the parsed bonusExpression is used, not a
        // hardcoded 10 (the missing-expression default +10 parse is delegated
        // to the test-mocks fixture-contract suite — see header).
        ['nothing protective equipped, the parsed bonus applies', unarmored, /^40 ft\.$/],
        // Shield-only pins the baseName==='Shield' detection arm here; the
        // armor-only arm is pinned by CharSummary-Movement's armored negatives.
        ['a shield alone is equipped, the bonus is suppressed', {
            inventory: { equipped: ['Shield'] },
            equipment: [{ name: 'Shield', type: 'Shield' }],
        }, /^25 ft\.$/],
    ])('%s', (_label, overrides, expected) => {
        renderSummary(stats([speedBonusPassive('no_armor_no_shield', '15')], overrides));
        expect(speedSpan()).toHaveTextContent(expected);
    });
});

// ---------------------------------------------------------------------------
// speed_bonus / speed_increase guards, expression hygiene, and stacking
// ---------------------------------------------------------------------------
describe('passive speed bonus guards', () => {
    it.each([
        ['a non-passive_buff type', { type: 'action_cost', effect: 'speed_bonus', condition: 'no_armor_no_shield' }],
        ['an unrecognized effect', { type: 'passive_buff', effect: 'darkvision_bonus', condition: 'no_armor_no_shield' }],
        ['no condition at all', { type: 'passive_buff', effect: 'speed_bonus' }],
    ])('contributes nothing for %s', (_label, passive) => {
        // Unarmored setup: these also act as the positive-control baseline —
        // qualifying passives add to 25 ft. in the very same fixture above.
        renderSummary(stats([passive], unarmored));
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
    });

    it.each([
        ['a malformed speed_bonus bonusExpression', speedBonusPassive('no_armor_no_shield', 'fast'), unarmored],
        ['a malformed speed_increase bonusExpression', speedIncreasePassive('five'), undefined],
        ['speed_increase with no bonusExpression', speedIncreasePassive(undefined), undefined],
    ])('treats %s as zero instead of rendering NaN', (_label, passive, overrides) => {
        renderSummary(stats([passive], overrides));
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
    });

    it('stacks bonuses and applies speed_increase unconditionally, armor equipped', () => {
        // Default fixture wears Scale Mail + Shield: the +10 no_heavy_armor bonus
        // still qualifies (Medium), speed_increase +5 ignores armor entirely, and
        // 25+10+5=40 pins the accumulation loop (assignment instead of += fails).
        renderSummary(stats([
            speedBonusPassive('no_heavy_armor'),
            speedIncreasePassive('5'),
        ]));
        expect(speedSpan()).toHaveTextContent(/^40 ft\.$/);
    });
});

// ---------------------------------------------------------------------------
// acrobatic_movement passive — conditional suffix on the speed row
// ---------------------------------------------------------------------------
describe('acrobatic_movement passive', () => {
    it.each([
        ['nothing protective equipped — suffix appears', unarmored, /^25 ft\., acrobatic movement$/],
        ['armor equipped — suffix omitted', {
            inventory: { equipped: ['Scale Mail'] },
            equipment: [{ name: 'Scale Mail', equipment_category: 'Armor' }],
        }, /^25 ft\.$/],
    ])('%s', (_label, overrides, expected) => {
        renderSummary(stats([{ effect: 'acrobatic_movement' }], overrides));
        expect(speedSpan()).toHaveTextContent(expected);
    });
});

// ---------------------------------------------------------------------------
// elemental_attunement_movement passive — production passives lane + EA-active gate
// ---------------------------------------------------------------------------
// S77 (fixpass#1144 — WOtE lineage book-honest pass): the lv11 Stride grant
// ("While your Elemental Attunement is active, you also have a Fly Speed and a
// Swim Speed equal to your Speed" — 2024 PHB) reads automation.passives — the
// PRODUCTION lane the collector/router fill — and fires ONLY while Elemental
// Attunement is active (the book's condition, via the runtime flag — the EA
// reach face's gate shape). The former pins ("top-level passives grants /
// automation.passives grants nothing") documented a fixture-vs-production
// divergence: the top-level lane has NEVER had a production producer, so the
// book grant was dead on every sheet. Migrated with the lane fix (no-legacy —
// the dead-lane reading is gone, not kept as a compat branch).
describe('elemental_attunement_movement passive', () => {
    it.each([
        ['EA active — swim and fly mirror walk speed', true, /^25 ft\., swim 25 ft\., fly 25 ft\.\s*$/],
        ['EA inactive — the book\'s "while active" condition grants nothing', false, /^25 ft\.$/],
    ])('%s', (_label, active, expected) => {
        vi.mocked(getRuntimeValue).mockImplementation(
            (_name, key) => (key === 'elementalAttunementActive' ? active : null));
        renderSummary(stats([{ type: 'passive_buff', effect: 'elemental_attunement_movement' }]));
        expect(speedSpan()).toHaveTextContent(expected);
    });
});

// ---------------------------------------------------------------------------
// aquatic_affinity passive — swim speed grant
// ---------------------------------------------------------------------------
// Passive < buff cell: the aquatic_affinity PASSIVE yields to a swim speed the
// aquatic_adaptation BUFF already set (charSummaryCalc.js `acc.swimSpeed === null`
// guard). Distinct from AdditionalCoverage's buff > playerStats.swimSpeed cell.
describe('aquatic_affinity passive vs aquatic_adaptation buff', () => {
    it.each([
        ['no buff — the passive grants swim equal to walk speed', [], /^25 ft\., swim 25 ft\.$/],
        ['aquatic_adaptation buff already set swim 50 — the passive does not override it',
            [{ effect: 'aquatic_adaptation' }], /^25 ft\., swim 50 ft\.$/],
    ])('%s', (_label, buffs, expected) => {
        getActiveBuffs.mockReturnValue(buffs);
        renderSummary(stats([{ effect: 'aquatic_affinity' }]));
        expect(speedSpan()).toHaveTextContent(expected);
    });
});
