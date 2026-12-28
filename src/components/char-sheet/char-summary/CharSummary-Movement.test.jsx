// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 18:58:36
//
// Coverage ownership (per family delegation):
//   - Class-based unarmored movement in the Speed row: Barbarian (fixture-driven
//     class_levels lookup, incl. level-index and shield-only blocking) and Monk
//     (rulesFactory classRules lane — the only place that seam is verified).
//   - Circle Forms AC override (delegated here by CharSummary-BadgesAndAC).
//
// NOT owned here (delegated — do not re-add):
//   - Exhaustion / condition speed / fly / ice walk → CharSummary-SpeedCalculations.test.jsx
//   - Passive speed_bonus passives (Fast Movement etc.) → CharSummary-PassiveEffects.test.jsx
//   - AC totals, penalties, barkskin/mage-armor numbers → CharSummary-BadgesAndAC.test.jsx
//   - Climb/swim stat overrides → CharSummary-AdditionalCoverage.test.jsx
//
// Quality improvements over previous revision (15 runs → 12):
//   - Dropped the level-1 Barbarian test: the level-index test (level 2 with
//     class_levels [35,10] → 35) dominates it — same positive lane, and it
//     additionally catches missing-bonus AND wrong-index mutations.
//   - Dropped the Monk shield-block case: the shield branch lives in the
//     shared computeHasArmorOrShield already proven by the Barbarian shield
//     test; one armored-Monk negative still proves Monk's own
//     `!hasArmorOrShield` guard line (separate from Barbarian's).
//   - Dropped the short-name 'Moon' Circle Forms negative: same code path as
//     the Land Druid negative (both identifier fields miss → no override).
//   - AC assertions scope to the Armor Class row (armorClassLine helper) and
//     speed assertions pin the exact span text with an absent-bonus check on
//     negative paths, so broken rendering fails loudly.
//
// 2026-12-27 re-audit vs. current CharSummary.jsx / charSummaryCalc.js: 12
// tests kept, none prunable, none added — each verifies a distinct branch
// (the #18 level-matching class_levels .find, Barbarian vs. Monk
// `!hasArmorOrShield` guards, the armor equipment_category vs. Shield
// baseName branches of computeHasArmorOrShield, both major/subclass
// identifier branches of computeCircleFormsACOverride, large_form vs.
// shape_shift, missing-Wisdom ?? 0, and the class-name and no-buff gate
// negatives). Sibling scan re-confirmed sole ownership: CharClassFeatures.
// monk.test.jsx owns the CLASS-FEATURES "Unarmored Movement" text row (a
// different component); ft105/Remaining/PassiveEffects/etc. only neutralize
// the classRules mock. The prior note about a stray ')' in the descriptor
// row is retired — CharacterSummaryText (CharSummary.jsx:317-325) now
// null-guards class.subclass with a ternary.

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import rulesFactory from '../../../services/rules/rulesFactory.js';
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

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
    getActiveBuffs: vi.fn(() => []),
}));

// Shared mock fn so Monk tests can pin the unarmored movement bonus the sheet
// should apply; default 0 keeps non-Monk fixtures unaffected.
vi.mock('../../../services/rules/rulesFactory.js', () => {
    const getUnarmoredMovementIncrease = vi.fn(() => 0);
    const getRules = vi.fn(() => ({ classRules: { getUnarmoredMovementIncrease } }));
    return { default: { getRules }, getRules };
});

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
}));

// ---------------------------------------------------------------------------
// Helpers — speed row span is <b>Speed: </b><span>{n} ft.{suffix}</span>;
// AC row is <div class="clickable"><b>Armor Class: </b>{value}{badges}</div>
// mockPlayerStats base: Hill Dwarf, 25 ft walk, AC 18.
// ---------------------------------------------------------------------------
const renderSummary = (stats, buffs = []) => {
    getActiveBuffs.mockReturnValue(buffs);
    render(<CharSummary playerStats={stats} campaignName={mockCampaignName} exhaustionLevel={0} />);
};

const speedSpan = () => screen.getByText(/^\d+ ft\./);
const armorClassLine = () => screen.getByText(/^Armor Class:/).parentElement;

// ---------------------------------------------------------------------------
// Barbarian unarmored movement — the level-matching class_levels row (read BY
// LEVEL, #18 find idiom) adds a flat speed bonus when nothing armor-like is
// equipped.
// ---------------------------------------------------------------------------
describe('CharSummary - Barbarian Unarmored Movement', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getActiveBuffs.mockReturnValue([]);
    });

    const barbarian = (level, over = {}) => ({
        ...mockPlayerStats,
        level,
        class: {
            name: 'Barbarian',
            major: { name: 'Barbarian' },
            class_levels: [{ level: 1, class_specific: { unarmored_movement: 10 } }],
        },
        inventory: { equipped: [] },
        equipment: [],
        ...over,
    });

    it('adds the bonus from the row matching the character level to base speed for an unarmored Barbarian', () => {
        // level 2 with rows [lv1:35, lv2:10]: the level-matching row reads 10 →
        // 25+10=35; a hard-coded first-row read would render 60.
        const stats = barbarian(2);
        stats.class.class_levels = [
            { level: 1, class_specific: { unarmored_movement: 35 } },
            { level: 2, class_specific: { unarmored_movement: 10 } },
        ];
        renderSummary(stats);
        expect(speedSpan()).toHaveTextContent(/^35 ft\.$/);
    });

    it.each([
        { name: 'armor equipped', inventory: { equipped: ['Scale Mail'] }, equipment: [{ name: 'Scale Mail', equipment_category: 'Armor' }] },
        { name: 'shield equipped', inventory: { equipped: ['Shield'] }, equipment: [] },
    ])('blocks the bonus when $name — speed stays at base 25 ft', ({ inventory, equipment }) => {
        renderSummary(barbarian(1, { inventory, equipment }));
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
        expect(screen.queryByText(/35 ft/)).not.toBeInTheDocument();
    });

    it('keeps base speed for a non-Barbarian even when its data carries unarmored_movement', () => {
        const stats = barbarian(1);
        stats.class = { ...stats.class, name: 'Cleric', major: { name: 'Cleric' } };
        renderSummary(stats);
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
        expect(screen.queryByText(/35 ft/)).not.toBeInTheDocument();
    });

    // #18 loud gate + ruleset split: the 5e disk authors unarmored_movement on
    // every Barbarian row (20/20, explicit 0s), so an absent face is a corrupt
    // row — loud refusal + honest 0. The 2024 disk authors the field nowhere
    // (the ruleset has no Unarmored Movement for the class) — honest 0, silent.
    it('refuses loudly and keeps base speed when a 5e Barbarian row authors no unarmored_movement', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const stats = barbarian(5);
        stats.class.class_levels = [{ level: 5 }];
        renderSummary(stats);
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('unarmored_movement'))).toBe(true);
        errSpy.mockRestore();
    });

    it('stays silent for a 2024 Barbarian — the 2024 disk authors no unarmored movement for the class', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const stats = barbarian(5, { rules: '2024' });
        stats.class.class_levels = [{ level: 5 }];
        renderSummary(stats);
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('unarmored_movement'))).toBe(false);
        errSpy.mockRestore();
    });
});

// ---------------------------------------------------------------------------
// Monk unarmored movement — the only lane that consumes rulesFactory's
// classRules.getUnarmoredMovementIncrease for the Speed row.
// ---------------------------------------------------------------------------
describe('CharSummary - Monk Unarmored Movement (rulesFactory lane)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getActiveBuffs.mockReturnValue([]);
        rulesFactory.getRules().classRules.getUnarmoredMovementIncrease.mockReturnValue(10);
    });

    const monk = (over = {}) => ({
        ...mockPlayerStats,
        level: 5,
        class: { name: 'Monk', major: { name: 'Monk' } },
        inventory: { equipped: [] },
        equipment: [],
        ...over,
    });

    it('adds the class-rule bonus to an unarmored, unshielded Monk', () => {
        renderSummary(monk());
        expect(speedSpan()).toHaveTextContent(/^35 ft\.$/);
    });

    // One negative is enough here: the shield branch of the shared
    // computeHasArmorOrShield is proven by the Barbarian shield test above;
    // this guards the Monk branch's own `!hasArmorOrShield` check.
    it('applies no class-rule bonus when armored', () => {
        renderSummary(monk({
            inventory: { equipped: ['Scale Mail'] },
            equipment: [{ name: 'Scale Mail', equipment_category: 'Armor' }],
        }));
        expect(speedSpan()).toHaveTextContent(/^25 ft\.$/);
        expect(screen.queryByText(/35 ft/)).not.toBeInTheDocument();
    });
});

// ---------------------------------------------------------------------------
// Circle Forms AC override — 13 + WIS modifier while shape_shift/large_form
// is active for Circle of the Moon; every other case keeps base AC 18.
// ---------------------------------------------------------------------------
describe('CharSummary - Circle Forms AC Override', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getActiveBuffs.mockReturnValue([]);
    });

    const druid = (classInfo, over = {}) => ({
        ...mockPlayerStats,
        class: classInfo,
        inventory: { equipped: [] },
        equipment: [],
        ...over,
    });

    it.each([
        { name: 'subclass field identifies Moon Druid', class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, major: { name: 'Circle of the Moon' } }, abilities: [{ name: 'Wisdom', bonus: 3 }], buffs: [{ effect: 'shape_shift' }], expectedAC: 16 },
        { name: 'major field identifies Moon Druid when subclass is absent', class: { name: 'Druid', subclass: null, major: { name: 'Circle of the Moon' } }, abilities: [{ name: 'Wisdom', bonus: 3 }], buffs: [{ effect: 'shape_shift' }], expectedAC: 16 },
        { name: 'large_form triggers the override like shape_shift', class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, major: { name: 'Circle of the Moon' } }, abilities: [{ name: 'Wisdom', bonus: 3 }], buffs: [{ effect: 'large_form' }], expectedAC: 16 },
        { name: 'missing Wisdom scores the override at flat 13', class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, major: { name: 'Circle of the Moon' } }, abilities: [], buffs: [{ effect: 'shape_shift' }], expectedAC: 13 },
        { name: 'non-Moon Druid keeps base AC', class: { name: 'Druid', subclass: { name: 'Land' }, major: { name: 'Druid' } }, abilities: [{ name: 'Wisdom', bonus: 3 }], buffs: [{ effect: 'shape_shift' }], expectedAC: 18 },
        { name: 'Moon Druid out of beast form keeps base AC', class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, major: { name: 'Circle of the Moon' } }, abilities: [{ name: 'Wisdom', bonus: 3 }], buffs: [], expectedAC: 18 },
    ])('renders Armor Class $expectedAC when $name', ({ class: classInfo, abilities, buffs, expectedAC }) => {
        renderSummary(druid(classInfo, { abilities }), buffs);
        expect(armorClassLine()).toHaveTextContent(`Armor Class: ${expectedAC}`);
    });
});
