// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
//
// Coverage ownership (per family delegation): AC totals and the acPenalty badge lane.
//   - The displayed Armor Class NUMBER (computeArmorClassValue lives ONLY in
//     CharSummary.jsx, so this file is the only place it can be verified):
//     penalty subtraction, warding-bond fold-in, buff arithmetic, barkskin pin,
//     and the mage-armor branch — every test pins the numeric total, not just
//     a label, so a broken computation fails loudly.
//   - MA-0115 acPenaltySource attribution (te-sourced penalties label themselves
//     "from Noxious Miasma"; the te-less Slow lane keeps the old label + title).
//   - Warding Bond AC badge (label + tooltip + arithmetic) — no sibling covers it.
//
// NOT owned here (delegated — do not re-add):
//   - Haste / Shield / Shield of Faith / Defensive Duelist / Barkskin / Mage Armor
//     badge text → CharSummary-BuffEffects.test.jsx
//   - Cover badges → CharSummary-Cover.test.jsx
//   - Bait and Switch badge + total → CharSummary-XPModes.test.jsx
//   - Circle Forms AC override → CharSummary-Movement.test.jsx
//   - Starry Form / Sanctuary summary badges → CharSummary-Badges.test.jsx
//   - Unmodified-fixture AC row = exactly armorClass (no noise) →
//     CharSummary-FixtureContract.test.jsx (the zero-penalty row below is the
//     distinct acPenalty:0 input boundary, not that default)
//
// Trim history: dropped the penalty:5 iteration (same path as 2), merged the
// plain-Slow and MA-0115 attribution lanes into one table, removed the solo
// Warding Bond test (the stacked warding+slow case fully subsumes it), and
// removed the solo Mage Armor row — the mage_armor+shield row exercises the
// same replace-and-stack formula line, so a broken replace or Dex fold fails
// there too. Badges are located by visible text and checked via title
// tooltips instead of querying the .stat--penalized styling class.
//
// 2026-12-24 audit: re-verified every numeric pin against the source
// (computeArmorClassValue, charSummaryCalc.js buff folding, and
// targetAcComputation.js resolveBarkskinAcFloor — 5e floor 16 / 2024 floor
// 17). All 9 cases pass and each exercises a distinct branch (base+bonus
// sum, mage-armor replace, barkskin floor ×2 ruleset arms, warding fold,
// penalty attribution, explicit-zero boundary) with no sibling overlap —
// file is at its coverage floor, nothing removed. Strengthened the two
// Warding Bond tests: the Slow badge's tautological toBeInTheDocument (a
// getByText hit is always in the document) is now a containment check in
// the AC row, matching the ward-badge assertion.
//
// 2026-12-26 audit: consolidated the two Warding Bond tests into one
// +/- sign table (identical badge/tooltip/fold-in shape). Hardened every
// AC total assertion from a substring match to an anchored
// /^Armor Class: N(?!\d)/ regex — a 160 total no longer passes a 16 pin.
// Added the one uncovered branch term: the mage-armor branch's
// conditionEffects fold (warding + penalty) — previously only the base
// branch exercised those terms, so a line-59 regression passed every test.
//
// 2026-12-27 item #11 flip (adjudication batch 2026-12-27): the barkskin
// rows pinned the REPLACE semantics (raw floor outranking base + fold-in).
// Barkskin is a FLOOR (5e "can't be less than 16" / 2024 "17 if its AC is
// lower than that") — computeArmorClassValue now folds Math.max(base, floor)
// ON TOP of the full base AC, so the rows flip to the two floor faces:
// does-not-lower at base-19, raises-at-base-15 per ruleset arm.

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

vi.mock('./CharGold.jsx', () => ({ default: () => <div data-testid="char-gold">Gold</div> }));
vi.mock('./CharHitPoints.jsx', () => ({ default: () => <div data-testid="char-hp">HP</div> }));
vi.mock('./CharClassFeatures.jsx', () => ({ default: () => <div data-testid="char-class-features">Class Features</div> }));
vi.mock('../char-feats/CharFeats.jsx', () => ({ default: () => <div data-testid="char-feats">Feats</div> }));
vi.mock('../../common/AvatarImage.jsx', () => ({ default: () => <div data-testid="avatar-image">Avatar</div> }));
vi.mock('../../common/AvatarModal.jsx', () => ({ default: () => null }));
vi.mock('../LongRestButton.jsx', () => ({ default: () => <div data-testid="long-rest-btn">Long Rest</div> }));
vi.mock('../ShortRestButton.jsx', () => ({ default: ({ onClick }) => <button data-testid="short-rest-btn" onClick={onClick}>Short Rest</button> }));
vi.mock('../ShortRestModal.jsx', () => ({ default: () => <div data-testid="short-rest-modal">Short Rest Modal</div> }));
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

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
    showBackgroundPopup: vi.fn(),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
    default: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn(), rollInitiative: vi.fn() })),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/rules/rulesFactory.js', () => ({
    default: {
        getRules: () => ({ classRules: { getUnarmoredMovementIncrease: () => 0 } }),
    },
    getRules: () => ({ classRules: { getUnarmoredMovementIncrease: () => 0 } }),
}));

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

vi.mock('../../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
}));

// ---------------------------------------------------------------------------
// Helpers — the AC row is <div class="clickable"><b>Armor Class: </b>{value}{badges}</div>
// renderSummary re-pins getActiveBuffs on every call (default: no buffs).
// mockPlayerStats: armorClass 18, Dex +2.
// ---------------------------------------------------------------------------
const renderSummary = ({ buffs = [], conditionEffects, characters } = {}) => {
    getActiveBuffs.mockReturnValue(buffs);
    render(
        <CharSummary
            playerStats={mockPlayerStats}
            campaignName={mockCampaignName}
            exhaustionLevel={0}
            conditionEffects={conditionEffects}
            characters={characters}
        />
    );
};

const armorClassLine = () => screen.getByText(/^Armor Class:/).parentElement;

// Anchored total match — the bare substring form would let "Armor Class: 160"
// pass an "Armor Class: 16" pin (and "116" pass a "16" pin).
const expectACTotal = (expected) => {
    expect(armorClassLine()).toHaveTextContent(new RegExp(`^Armor Class: ${expected}(?!\\d)`));
};

// ---------------------------------------------------------------------------
// AC penalty lane (incl. MA-0115 attribution) — the badge renders with the
// exact label and attribution tooltip, the penalty is subtracted from the
// total, and acPenalty: 0 shows nothing and subtracts nothing.
// ---------------------------------------------------------------------------
describe('CharSummary - AC Penalty and Source Attribution (MA-0115)', () => {
    it.each([
        {
            name: 'te-less Slow lane keeps the default label',
            conditionEffects: { acPenalty: 2 },
            badge: '(\u22122 from Slow)',
            title: 'Slow penalty',
        },
        {
            name: 'te-sourced penalty names its source',
            conditionEffects: { acPenalty: 2, acPenaltySource: 'Noxious Miasma' },
            badge: '(\u22122 from Noxious Miasma)',
            title: 'Noxious Miasma penalty',
        },
    ])('subtracts $badge from base AC and titles it "$title" — $name', ({ conditionEffects, badge, title }) => {
        renderSummary({ conditionEffects });
        const penaltyBadge = screen.getByText(badge);
        expect(armorClassLine()).toContainElement(penaltyBadge);
        expect(penaltyBadge).toHaveAttribute('title', title);
        expectACTotal(16);
        if (conditionEffects.acPenaltySource) {
            expect(screen.queryByText(/from Slow/)).not.toBeInTheDocument();
        }
    });

    it('shows no penalty indicator and keeps base AC when acPenalty is zero', () => {
        renderSummary({ conditionEffects: { acPenalty: 0 } });
        expect(screen.queryByText(/from Slow/)).not.toBeInTheDocument();
        expectACTotal(18);
    });
});

// ---------------------------------------------------------------------------
// Warding Bond — flat AC bonus badge folds into the total alongside an
// active Slow penalty (independent +/- modifiers on one total). Both signs
// share one table: the stacked case subsumes the unstacked one (same badge,
// tooltip, and fold-in arithmetic, with the penalty proving independence).
// ---------------------------------------------------------------------------
describe('CharSummary - AC Warding Bond Bonus', () => {
    it.each([
        { bonus: 1, badge: '(+1 from Warding Bond)', expectedAC: 17 },
        // #477 family idiom (AC face): a dialled/GM-stamped NEGATIVE bond is folded
        // into the roll's effective AC, so the badge must render it too — the >0
        // gate used to hide the value the total already includes (roll/display
        // disagreement). Signed value, not hidden.
        { bonus: -2, badge: '(-2 from Warding Bond)', expectedAC: 14 },
    ])('renders $badge and stacks it with the Slow penalty into one total of $expectedAC', ({ bonus, badge, expectedAC }) => {
        renderSummary({ conditionEffects: { wardingBondAcBonus: bonus, acPenalty: 2 } });
        const wardBadge = screen.getByText(badge);
        expect(armorClassLine()).toContainElement(wardBadge);
        expect(wardBadge).toHaveAttribute('title', 'From Warding Bond');
        const slowBadge = screen.getByText('(\u22122 from Slow)');
        expect(armorClassLine()).toContainElement(slowBadge);
        expectACTotal(expectedAC);
    });
});

// ---------------------------------------------------------------------------
// AC total calculation — buff-driven branches of computeArmorClassValue:
// multi-key bonus sum, mage-armor replace-and-stack branch (incl. its
// conditionEffects fold), barkskin pin. Numbers only; the badge TEXT for
// these buffs is owned by CharSummary-BuffEffects.test.jsx.
// ---------------------------------------------------------------------------
describe('CharSummary - Armor Class Total Calculation', () => {
    it.each([
        { name: 'stacked Haste + Shield on base AC', buffs: [{ effect: 'haste' }, { effect: 'shield' }], expectedAC: 25 },
        // Also proves the replace (not add-on) semantics: an additive or
        // ignored Mage Armor lands on 23/38, never 20.
        { name: 'Mage Armor replaces base AC (13 + Dex 2) and stacks with Shield', buffs: [{ effect: 'mage_armor', baseAc: 13 }, { effect: 'shield' }], expectedAC: 20 },
        // The mage-armor branch's conditionEffects terms: warding folds IN and
        // the penalty subtracts on THIS branch too (13 + Dex 2 + Shield 5 + 1 − 2
        // = 19) — the base-branch warding/penalty tests cannot catch a regression
        // that drops either term from the mage-armor return.
        { name: 'Mage Armor folds Warding Bond in and subtracts the Slow penalty', buffs: [{ effect: 'mage_armor', baseAc: 13 }, { effect: 'shield' }], conditionEffects: { wardingBondAcBonus: 1, acPenalty: 2 }, expectedAC: 19 },
        // Item #11 flip (2026-12-27): barkskin is a FLOOR, not a replace —
        // 5e "the target's AC can't be less than 16" / 2024 "an Armor Class
        // of 17 if its AC is lower than that." The floor folds ON TOP of the
        // full base AC (mirror targetAcComputation.js:86 Math.max). Face 1:
        // base-18 + warding-1 = 19 outranks both floors — the floor never
        // LOWERS, and the fold-in survives (the old replace branch displayed
        // the raw 16/17 here: the reported display-vs-enforcement divergence).
        { name: "Barkskin from a 5e caster does not lower AC: base-18 + warding-1 = 19 outranks the 16 floor, fold-in intact", buffs: [{ effect: 'barkskin', sourceCharacter: 'Caster5e' }], characters: [{ name: 'Caster5e', rules: '5e' }], conditionEffects: { wardingBondAcBonus: 1 }, expectedAC: 19 },
        // Faces 2+3: the floor RAISES a base below it, per the CASTER's
        // ruleset arm — 18 - Slow 4 + warding 1 = 15 → 5e 16 / 2024 17. A
        // dead branch (15), an additive one (31/32), a dropped fold or
        // penalty, or the old replace shape on a HIGH base (face 1) all fail.
        { name: "Barkskin from a 5e caster raises a base-15 AC (18 - Slow 4 + warding 1) to the 16 floor", buffs: [{ effect: 'barkskin', sourceCharacter: 'Caster5e' }], characters: [{ name: 'Caster5e', rules: '5e' }], conditionEffects: { wardingBondAcBonus: 1, acPenalty: 4 }, expectedAC: 16 },
        { name: "Barkskin from a 2024 caster raises a base-15 AC (18 - Slow 4 + warding 1) to the 17 floor", buffs: [{ effect: 'barkskin', sourceCharacter: 'Caster2024' }], characters: [{ name: 'Caster2024', rules: '2024' }], conditionEffects: { wardingBondAcBonus: 1, acPenalty: 4 }, expectedAC: 17 },
    ])('computes AC $expectedAC for $name', ({ buffs, conditionEffects, characters, expectedAC }) => {
        renderSummary({ buffs, conditionEffects, characters });
        expectACTotal(expectedAC);
    });
});
