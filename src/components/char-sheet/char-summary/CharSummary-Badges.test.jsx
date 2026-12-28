// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:30:11
//
// Coverage ownership: the three SUMMARY_BADGE_SPECS badges driven by runtime combat state
// that no other CharSummary-* sibling asserts:
//   - Starry Form constellation badge (starryFormBadge reads activeBuffs runtime value;
//     this is the ONLY file asserting the `Starry Form - <constellation>` label and the
//     per-constellation tooltip benefit ternary). Default-off render (null activeBuffs)
//     is pinned by CharSummary-FixtureContract.test.jsx — negatives here cover the
//     name-match and constellation-presence guards only.
//   - Nature's Sanctuary info badge (computeSanctuaryInfo creatures loop; the ONLY file
//     asserting the plain 'Sanctuary' summary-badge label). Each negative below guards
//     one distinct continue-clause of the loop: non-player caster, inactive sanctuary,
//     player missing from the creatures list.
//   - Barkskin summary badge (the CreatureBadge label + tooltip — B5-7 follow-on #2's
//     edition-pair pins: the concentration/duration claim follows the CASTER's ruleset
//     through the same roster signal as the AC floor, never an edition-blind
//     'Concentration, up to 1 hour', which is FALSE for 2024 casters).
//
// NOT owned here (delegated to siblings — do not re-add):
//   - AC badges / acPenalty paths → CharSummary-BadgesAndAC.test.jsx
//   - Haste / Shield / Barkskin AC-ROW attribution badges → CharSummary-BuffEffects.test.jsx
//     (the Barkskin SUMMARY badge's own label+tooltip is owned HERE — different surface)
//   - Starry Form *resistance row* (getActiveBuffs → Resistances line,
//     a different code path) and Aura of Life / Heroes' Feast badges → CharSummary-BuffResistances.test.jsx
//   - Cover badges incl. "+2 Cover: Nature's Sanctuary" (computed from the `characters`
//     prop — now passed here for the barkskin caster roster; cover-badge assertions
//     are not re-added here) → CharSummary-Cover.test.jsx
//   - Wrath of the Sea + Stormborn badge gates → CharSummary-AdditionalCoverage.test.jsx
//     (their default-off badge-ABSENCE cell also lives in CharSummary-FixtureContract.test.jsx)

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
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

// Rules/attack stubs are required transitively by charSummaryCalc during render.
vi.mock('../../../services/rules/rulesFactory.js', () => ({
    default: {
        getRules: vi.fn(() => ({ classRules: { getUnarmoredMovementIncrease: vi.fn(() => 0) } })),
    },
    getRules: vi.fn(() => ({ classRules: { getUnarmoredMovementIncrease: vi.fn(() => 0) } })),
}));

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({ creatures: [] })),
}));

vi.mock('../../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
}));

vi.mock('../../../services/automation/handlers/buffs/auraOfLifeHandler.js', () => ({
    isAuraOfLifeActive: vi.fn(() => false),
    handle: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
    handle: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/deathWardHandler.js', () => ({
    isDeathWardActive: vi.fn(() => false),
    handle: vi.fn(),
}));

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks preserves implementations — re-pin inert defaults so
    // per-test overrides never leak across cases.
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getCombatSummary).mockReturnValue({ creatures: [] });
});

/** Route getRuntimeValue lookups through a `${name}.${key}` → value fixture. */
function mockRuntime(lookups = {}) {
    vi.mocked(getRuntimeValue).mockImplementation((name, key) => lookups[`${name}.${key}`] ?? null);
}

function renderSummary(characters) {
    render(<CharSummary playerStats={mockPlayerStats} campaignName={mockCampaignName} exhaustionLevel={0} characters={characters} />);
}

// ---------------------------------------------------------------------------
// Starry Form constellation badge (activeBuffs runtime value → SUMMARY_BADGE_SPECS)
// ---------------------------------------------------------------------------
describe('CharSummary — Starry Form constellation badge', () => {
    it.each([
        ['Archer', 'Luminous Arrow'],
        ['Chalice', 'Healing spells'],
        ['Dragon', 'Concentration checks'],
    ])('renders buff badge for the %s constellation with its benefit in the tooltip', (constellation, expectedBenefit) => {
        mockRuntime({ 'Thorin.activeBuffs': [{ name: 'Starry Form', constellation }] });

        renderSummary();

        // getByText already fails loudly if the badge is missing.
        const badge = screen.getByText(`Starry Form - ${constellation}`);
        expect(badge).toHaveClass('creature-badge', 'effect-buff');
        expect(badge).toHaveAttribute('title', expect.stringContaining(constellation));
        // The common resistance clause is the badge's core mechanic — pin it so
        // dropping it from the tooltip fails even though the benefit fragment holds.
        expect(badge).toHaveAttribute('title', expect.stringContaining('Resistance to Bludgeoning, Piercing, and Slashing damage'));
        expect(badge).toHaveAttribute('title', expect.stringContaining(expectedBenefit));
    });

    // Default-off render (null activeBuffs) is pinned by CharSummary-FixtureContract;
    // these two guard the distinct clauses of `find(b => b.name === 'Starry Form' && b.constellation)`.
    it.each([
        ['buff has no constellation', [{ name: 'Starry Form' }]],
        ['a different buff carries the constellation', [{ name: 'Haste', constellation: 'Archer' }]],
    ])('does not render the badge when %s', (_description, activeBuffs) => {
        mockRuntime({ 'Thorin.activeBuffs': activeBuffs });

        renderSummary();

        expect(screen.queryAllByText(/Starry Form/)).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// Nature's Sanctuary info badge (computeSanctuaryInfo creatures loop)
// ---------------------------------------------------------------------------
describe('CharSummary — Nature\'s Sanctuary info badge', () => {
    function mockDruidSanctuary({ active = true, creatures = ['Thorin'], resistance = 'Cold' } = {}) {
        vi.mocked(getCombatSummary).mockReturnValue({
            creatures: [
                { name: 'Druid1', type: 'player' },
                { name: 'Thorin', type: 'player' },
            ],
        });
        mockRuntime({
            'Druid1.naturesSanctuaryActive': active,
            'Druid1.naturesSanctuaryCreatures': creatures,
            'Druid1.naturesSanctuaryResistance': resistance,
        });
    }

    it.each`
        resistance      | expectedTooltipFragment
        ${'Cold'}       | ${'Cold resistance'}
        ${null}         | ${'None resistance'}
    `('attributes protection to the druid and $expectedTooltipFragment in the tooltip', ({ resistance, expectedTooltipFragment }) => {
        mockDruidSanctuary({ resistance });

        renderSummary();

        // getByText already fails loudly if the badge is missing.
        const badge = screen.getByText('Sanctuary');
        expect(badge).toHaveClass('creature-badge', 'effect-buff');
        // The half-cover claim is the badge's core mechanic — pin it so the
        // tooltip cannot lose the protection effect while keeping the attribution.
        expect(badge).toHaveAttribute('title', expect.stringContaining('Half Cover (AC +2)'));
        expect(badge).toHaveAttribute('title', expect.stringContaining('Protected by Druid1'));
        expect(badge).toHaveAttribute('title', expect.stringContaining(expectedTooltipFragment));
    });

    it.each([
        ['sanctuary is inactive', () => mockDruidSanctuary({ active: false })],
        ['player is not in the sanctuary creatures list', () => mockDruidSanctuary({ creatures: ['SomeoneElse'] })],
        ['the sanctuary caster is not a player', () => {
            vi.mocked(getCombatSummary).mockReturnValue({ creatures: [{ name: 'Druid1', type: 'monster' }] });
            mockRuntime({
                'Druid1.naturesSanctuaryActive': true,
                'Druid1.naturesSanctuaryCreatures': ['Thorin'],
            });
        }],
    ])('does not render the Sanctuary badge when %s', (_description, setup) => {
        setup();

        renderSummary();

        expect(screen.queryByText('Sanctuary')).not.toBeInTheDocument();
    });
});

// ---------------------------------------------------------------------------
// Barkskin summary badge (SUMMARY_BADGE_SPECS CreatureBadge) — B5-7
// follow-on #2. The concentration/duration claim follows the CASTER's
// ruleset through the same roster signal as the AC floor
// (buff.sourceCharacter → characters → rules; charSummaryCalc.js
// resolveBarkskinBadgeCopy). The two barkskin disk rows diverge: 5e
// {concentration:true, 'Up to 1 hour'} vs 2024
// {concentration:false, '1 hour'} — the edition-blind claim
// 'Concentration, up to 1 hour' is FALSE for 2024 casters.
// ---------------------------------------------------------------------------
describe('CharSummary — Barkskin summary badge (edition-pair tooltip)', () => {
    it.each([
        {
            name: "a 5e caster keeps the 'Concentration, up to 1 hour' claim (5e disk row: concentration:true, 'Up to 1 hour')",
            buff: { name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Caster5e' },
            characters: [{ name: 'Caster5e', rules: '5e' }],
            expectedLabel: 'Barkskin (floor 16)',
            expectedTooltip: "Barkskin: AC can't be less than 16. Concentration, up to 1 hour.",
        },
        {
            name: "a 2024 caster claims NO concentration (2024 disk row: concentration:false, duration '1 hour')",
            buff: { name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'Caster2024' },
            characters: [{ name: 'Caster2024', rules: '2024' }],
            expectedLabel: 'Barkskin (floor 17)',
            expectedTooltip: "Barkskin: AC can't be less than 17. Lasts 1 hour.",
        },
        {
            name: "a rules-absent caster resolves to the 5e arm (rulesFactory rules || '5e' canonical, mirroring barkskinAcFloor)",
            buff: { name: 'Barkskin', effect: 'barkskin', sourceCharacter: 'CasterNoRules' },
            characters: [{ name: 'CasterNoRules' }],
            expectedLabel: 'Barkskin (floor 16)',
            expectedTooltip: "Barkskin: AC can't be less than 16. Concentration, up to 1 hour.",
        },
    ])('$name', ({ buff, characters, expectedLabel, expectedTooltip }) => {
        mockRuntime({ 'Thorin.activeBuffs': [buff] });

        renderSummary(characters);

        const badge = screen.getByText(expectedLabel);
        expect(badge).toHaveClass('creature-badge', 'effect-buff');
        // Exact title pin: the byte-exact tooltip IS the contract — a stray
        // concentration claim or duration drift fails the equality itself, so
        // the 2024 arm's missing 'Concentration' needs no separate negative.
        expect(badge).toHaveAttribute('title', expectedTooltip);
    });
});
