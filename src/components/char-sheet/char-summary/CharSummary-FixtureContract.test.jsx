// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// CharSummary-FixtureContract — render-lane counterpart of the contract suite
// embedded in CharSummary.test-mocks.test.jsx. That fixture module must stay
// free of vi.mock (consumers import it), so the render-level pins for the
// shared fixture live here with the standard family mock harness.
//
// Owned here (fixture-validity via full <CharSummary> render):
//   - The untouched mockPlayerStats drives one clean default render — descriptor
//     grammar, AC row, Speed row, proficiency/initiative rows all exactly from
//     fixture values; empty stat lists and the all-off absence baseline for
//     every default-suppressible badge spec absent. Consumers that render the
//     fixture unchanged hardcode this baseline.
//     (Name header → CharSummary-Display.test.jsx; subtitle fallbacks and
//     null-list guards → same file; both render this same fixture.)
//   - The fact that the milestone checkbox NEVER rewrites the handed-in
//     playerStats (handleXpModeToggle produces a fresh object — owner ruling
//     2026-12-18): prop-immutability is pinned only here, with a one-line
//     modal-closes liveness guard so an unwired checkbox cannot make the
//     immutability assertions vacuous. The toggle's
//     runtime-store write and the modal's "Current:" display are pinned in
//     CharSummary-XPModes.test.jsx (its milestone→experience toggle row
//     asserts the identical setRuntimeValue call) — not restated here.
//
// Audit note (2026-12-25 re-maintain): all three tests re-verified as sole
// owners — the clean AC baseline is delegated HERE by CharSummary-BuffEffects,
// the fixture-derived subtitle grammar is delegated HERE by
// CharSummary-Display (whose pins use override fixtures), the untouched-fixture
// empty-row absence baseline is delegated HERE by CharSummary-Display (whose
// guard uses explicit null/empty sources), and the off-badge absence loop has
// no other owner (only Sanctuary/Inner Radiance negatives exist elsewhere).
// No tests added/removed/consolidated; 3 is the floor for these contracts.
//
// NOT owned here (delegated):
//   - Calc lane + shape guards ......... CharSummary.test-mocks.test.jsx
//   - Exhaustion/condition/fly speed ... CharSummary-SpeedCalculations.test.jsx
//   - XP modal math, mode toggles ...... CharSummary-XPModes.test.jsx
//   - AC totals & badge noise .......... CharSummary-BadgesAndAC.test.jsx
//   - Starry Form / Sanctuary badges .. CharSummary-Badges.test.jsx
//   - Vulnerabilities row content ...... CharSummary-OtherEffects.test.jsx

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

// Standard family harness (same set as CharSummary-Movement.test.jsx).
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
// Helpers — expected strings are DERIVED from fixture fields (never restated
// literals) so fixture edits flow through, while production grammar drift
// fails loudly.
// ---------------------------------------------------------------------------
const renderFixture = (stats = mockPlayerStats) =>
    render(<CharSummary playerStats={stats} campaignName={mockCampaignName} exhaustionLevel={0} />);

const speedSpan = () => screen.getByText(/^\d+ ft\./);
const armorClassLine = () => screen.getByText(/^Armor Class:/).parentElement;

const BASE_SPEED = mockPlayerStats.race.subrace.speed;
const XP_SUFFIX = mockPlayerStats.xpMode === 'experience'
    ? `(${mockPlayerStats.xp.toLocaleString()} XP)`
    : '(milestone)';

beforeEach(() => {
    vi.clearAllMocks();
    getActiveBuffs.mockReturnValue([]);
});

// ---------------------------------------------------------------------------
// The untouched fixture drives a full, clean default render — every consumer
// that renders mockPlayerStats unchanged relies on this baseline. One render,
// exact-value assertions: any production grammar or default-flag drift fails
// loudly on the named row.
// ---------------------------------------------------------------------------
describe('untouched fixture renders the default sheet', () => {
    it('renders descriptor, AC, Speed, proficiency and initiative rows exactly from the fixture values', () => {
        renderFixture();

        expect(screen.getByTestId('char-summary-text')).toHaveTextContent(
            `${mockPlayerStats.race.subrace.name} (${mockPlayerStats.race.type.toLowerCase()}), ` +
            `${mockPlayerStats.class.name} (${mockPlayerStats.class.subclass.name.toLowerCase()}-${mockPlayerStats.class.subclass.type.toLowerCase()}), ` +
            `Level ${mockPlayerStats.level} ${XP_SUFFIX}, ${mockPlayerStats.alignment}`
        );
        // AC is exactly the fixture armorClass — no buff/penalty noise on the default fixture.
        expect(armorClassLine().textContent.replace(/\s+/g, ' ').trim())
            .toBe(`Armor Class: ${mockPlayerStats.armorClass}`);
        // Baseline Speed span carries no suffix noise (buff/suffix lanes are siblings' own).
        expect(speedSpan().textContent).toBe(`${BASE_SPEED} ft.`);
        // Signed-formatted rows, not substring matches (initiative "+2", not any "2").
        // Proficiency's <b> parent is the whole column, so pin the exact row prefix;
        // Initiative's <b> sits in its own span, so the span text is exact.
        expect(screen.getByText(/^Proficiency:/).parentElement.textContent)
            .toMatch(new RegExp(`^Proficiency:\\s*\\+${mockPlayerStats.proficiency}(?!\\d)`));
        expect(screen.getByText(/^Initiative:/).parentElement.textContent)
            .toBe(`Initiative: +${mockPlayerStats.initiative}`);
    });

    it('omits every empty stat-list row and every all-off toggle badge', () => {
        renderFixture();

        for (const label of ['Vulnerabilities:', 'Senses:', 'Proficiencies:', 'Languages:', 'Resistances:', 'Immunities:']) {
            expect(screen.queryByText(label), `${label} row on an empty fixture list`).not.toBeInTheDocument();
        }
        // All-off absence baseline for every default-suppressible badge spec
        // (SUMMARY_BADGE_SPECS + ContextFeatureBadges). 'Sanctuary' targeted
        // negatives live in CharSummary-Badges; "Heroes' Feast" gated negative
        // in CharSummary-BuffResistances — left to those stronger owners.
        // 'Inner Radiance' tuple-as-gate source bug (useSyncedState [value,
        // setter] stored undestructured at CharSummary.jsx:649) FIXED 2026-12-02
        // — re-added here per the instruction left by the 2026-11-26 exclusion.
        const offBadges = [
            'Wild Shape', 'Starry Form', 'Aura of Life', 'Circle of Power',
            'Majesty', 'Wrath of the Sea', 'Reckless Attack', 'Barkskin',
            'Hunter\'s Mark', 'Death Ward', 'Inner Radiance',
            'Large Form', 'Tremorsense',
        ];
        for (const badge of offBadges) {
            expect(screen.queryByText(new RegExp(badge)), `${badge} badge with default off flags`).not.toBeInTheDocument();
        }
    });
});

// ---------------------------------------------------------------------------
// XP-mode immutability guard — owner ruling 2026-12-18: handleXpModeToggle
// produces a FRESH object with the changed xpMode and must NEVER rewrite the
// handed-in playerStats prop in place (the old contract mutated it, forcing
// every consumer to spread-copy). This pin hands in a copy and fails loudly
// on ANY in-place rewrite of it or of the shared fixture, at any depth.
// (Modal open/contents, suffix-switching and the store write for the same
// toggle → CharSummary-XPModes.)
// ---------------------------------------------------------------------------
describe('milestone toggle cannot poison the handed-in playerStats', () => {
    it('toggling the milestone checkbox leaves the handed-in copy and the shared fixture untouched', () => {
        const copy = { ...mockPlayerStats };
        const pristine = JSON.parse(JSON.stringify(copy));
        renderFixture(copy);

        // Opening via the milestone suffix; the checkbox query below throws if
        // the modal never opened, so no separate "Current:" pin is needed here.
        fireEvent.click(screen.getByText(XP_SUFFIX));
        fireEvent.click(screen.getByRole('checkbox', { name: /milestone leveling/i }));

        // Liveness guard (not a behavior restatement): handleXpModeToggle closes
        // the modal (CharSummary.jsx setShowXpModal(false)), so the modal's
        // absence proves the handler actually ran. Without it an unwired
        // checkbox would make the immutability assertions below vacuously pass.
        // The toggle's store-write pin lives in CharSummary-XPModes.
        expect(screen.queryByText('Experience Points')).not.toBeInTheDocument();

        // Exact deep-equality against the pre-render snapshot — the old
        // mutation pin asserted copy.xpMode === 'experience' at this spot.
        expect(copy).toEqual(pristine);
        expect(mockPlayerStats).toEqual(pristine);
    });
});
