// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
//
// Coverage ownership (CharSummary family delegation):
//   - Character name in the sheet header, and the delete-confirm leaf
//     contract (onDeleteCharacter fires ONLY when window.confirm is
//     accepted — accept AND cancel cases). Header action-button presence per
//     origin face is owned by CharSummary.VisitorButtonFace.test.jsx; the
//     cross-layer single-dialog count with the REAL useCharacterManagement
//     behind the leaf → CharSummary-DeleteConfirm.test.jsx (fix#36 queue:
//     hook-level guard removed, leaf is sole owner).
//   - Subtitle-row exact full-line grammar, both override faces in one
//     parameterized test (subrace/race-type/subclass absent → no
//     parentheticals; present → matched parens with the subclass type). The
//     fixture-derived grammar of the untouched default sheet is pinned by
//     CharSummary-FixtureContract.test.jsx; XP/milestone suffix content →
//     CharSummary-XPModes.test.jsx.
//   - One integration pin that CharSummary wires playerStats.imagePath +
//     campaignName + name into the REAL AvatarImage (every other sibling mocks
//     it). The AvatarImage URL-branch matrix (absolute, campaign prefix,
//     http(s) passthrough) and initial-fallback live in
//     src/components/common/AvatarImage.test.jsx — not restated here.
//     Modal open/close flow → CharSummary-Prerequisites.test.jsx.
//   - StatListsBlock row CONTENT: Senses joined list + all three sight-buff
//     wording branches (none / see_invisibility → 'See Invisibility' /
//     true_seeing → 'Truesight 120 ft. (True Seeing)' — the LANE GZ
//     subsumption wording) in one parameterized test; Proficiencies join
//     order with the 'N from: X' synthetic-entry filter; Languages +
//     Background plain rows in one render. One consolidated guard test proves
//     null/empty sources suppress the Senses/Proficiencies/Languages/
//     Background rows in a single render (tools are suppressed with the row
//     when proficiencies itself is empty). Absence of all empty-list rows on
//     the untouched fixture is pinned by CharSummary-FixtureContract.
//     test.jsx. Vulnerabilities row → CharSummary-OtherEffects.test.jsx;
//     background popup content on click → CharSummary-UI-Interactions.
//     test.jsx.
//   - Short rest button open/close flow is owned by CharSummary-Prerequisites
//     .test.jsx (which also asserts the modal is closed pre-click).
//
//   Trim notes (2026-11-26, 15 runs → 11): the header test's button-presence
//   loop duplicated VisitorButtonFace's GM-face assertions (kept only the
//   name, which FixtureContract delegates here); the five per-row absence
//   tests share one behavior — "empty optional rows render nothing" — and
//   were consolidated into one render.
//   Trim notes (2026-12-24, 11 tests → 8): the two subtitle faces and the
//   two senses cases are each ONE behavior parameterized over faces (the
//   senses parameterization also adds the previously unowned true_seeing →
//   "Truesight 120 ft. (True Seeing)" branch, CharSummary.jsx StatListsBlock);
//   Languages + Background are plain rows folded into one render. No
//   assertion weakened — every consolidated face keeps its exact full-row
//   .toBe pin.
//   Re-audit (2026-12-26): all 12 tests re-verified against every sibling —
//   each owns a unique face (name header; leaf accept/cancel gate; subtitle
//   grammar incl. the stray-")" regression; the only AvatarImage wiring pin;
//   all three senses branches; proficiencies filter; Languages/Background
//   rows; null/empty suppression incl. tools-only leak) with strongest-form
//   assertions. No test added, removed, or changed — file is at minimum
//   count for its ownership scope.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

// ---------------------------------------------------------------------------
// Mocks — minimal for this lane. AvatarImage intentionally NOT mocked (this
// file owns the CharSummary→AvatarImage wiring pin); AvatarModal is mocked to
// null so avatar clicks are inert while src construction stays real.
// ---------------------------------------------------------------------------
vi.mock('./CharGold.jsx', () => ({ default: () => <div data-testid="char-gold">Gold</div> }));
vi.mock('./CharHitPoints.jsx', () => ({ default: () => <div data-testid="char-hp">HP</div> }));
vi.mock('./CharClassFeatures.jsx', () => ({ default: () => <div data-testid="char-class-features">Class Features</div> }));
vi.mock('../char-feats/CharFeats.jsx', () => ({ default: () => <div data-testid="char-feats">Feats</div> }));
vi.mock('../../common/AvatarModal.jsx', () => ({ default: () => null }));
vi.mock('../LongRestButton.jsx', () => ({ default: () => <div data-testid="long-rest-btn">Long Rest</div> }));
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

vi.mock('../../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: (name) => ({ baseName: name }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function renderSummary(stats = mockPlayerStats, props = {}) {
    render(<CharSummary playerStats={stats} campaignName={mockCampaignName} exhaustionLevel={0} {...props} />);
}

// Full text of a "<b>Label: </b>value" row — pins order/separators, not just
// that the value text appears somewhere on the page.
function statRowText(label) {
    return screen.getByText(label).parentElement.textContent;
}

function subtitleText() {
    return screen.getByTestId('char-summary-text').textContent.replace(/\u00a0/g, ' ');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CharSummary - Display', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getActiveBuffs.mockReturnValue([]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // -------------------------------------------------------------------
    // Header — name (button faces → VisitorButtonFace; delete-confirm leaf
    // contract stays here per DeleteConfirm's ownership note)
    // -------------------------------------------------------------------
    describe('Header', () => {
        it('renders the character name', () => {
            renderSummary();
            expect(screen.getByText(mockPlayerStats.name)).toBeInTheDocument();
        });

        it.each`
            confirmed | description
            ${true}   | ${'accepted'}
            ${false}  | ${'cancelled'}
        `('deletes the character only when the confirm dialog is $description', ({ confirmed }) => {
            const onDeleteCharacter = vi.fn();
            vi.spyOn(window, 'confirm').mockReturnValue(confirmed);
            renderSummary(mockPlayerStats, { onDeleteCharacter });

            // Accessible-name query doubles as the pin that the Delete button
            // carries its named aria-label (2026-10-28-P canon).
            fireEvent.click(screen.getByRole('button', { name: `Delete "${mockPlayerStats.name}"` }));

            // Named-confirm canon: the dialog must identify WHICH character.
            expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining(mockPlayerStats.name));
            expect(onDeleteCharacter).toHaveBeenCalledTimes(confirmed ? 1 : 0);
            if (confirmed) {
                expect(onDeleteCharacter).toHaveBeenCalledWith(mockPlayerStats.name);
            }
        });
    });

    // -------------------------------------------------------------------
    // Subtitle row — exact full-line grammar, both override faces in one
    // parameterized test (the subclass-PRESENT face of the UNTOUCHED default
    // fixture stays owned by FixtureContract; these pins use explicit
    // override fixtures). Face 1 is the regression pin for the 2026-11-26
    // stray-")" defect (run2#1677, re-confirmed run2#1690-94, fixed
    // 2026-12-13): the subclass group is ONE conditional expression, so the
    // closing ')' can never render without its opener — a subclass-less
    // character gets no parenthetical at all. Face 2 pins the subclass-
    // present grammar unchanged (both parens, subclass type inside them).
    // (The XP levelSuffix legitimately adds "(milestone)" — XPModes owns
    // that content.)
    // -------------------------------------------------------------------
    describe('Subtitle', () => {
        it.each([
            {
                face: 'subrace, race type and subclass are absent — no parentheticals',
                stats: { ...mockPlayerStats, race: { name: 'Elf' }, class: { name: 'Wizard', subclass: null } },
                expected: 'Elf, Wizard, Level 5 (milestone), Lawful Good',
            },
            {
                face: 'race type and subclass are present — matched parenthetical with the subclass type inside',
                stats: {
                    ...mockPlayerStats,
                    race: { name: 'Elf', type: 'High Elf' },
                    class: { name: 'Wizard', subclass: { name: 'Evocation', type: 'Choice' } },
                },
                expected: 'Elf (high elf), Wizard (evocation-choice), Level 5 (milestone), Lawful Good',
            },
        ])('renders the exact full-line grammar when $face', ({ stats, expected }) => {
            renderSummary(stats);
            // Exact full-line grammar (strongest form) — order, separators and
            // paren matching, not just value presence.
            expect(subtitleText()).toBe(expected);
        });
    });

    // -------------------------------------------------------------------
    // Avatar Image — integration wiring of the real AvatarImage
    // (URL branch matrix + initial fallback → common/AvatarImage.test.jsx)
    // -------------------------------------------------------------------
    describe('Avatar Image', () => {
        it('wires name, imagePath and campaignName into a campaign-scoped img', () => {
            const stats = { ...mockPlayerStats, imagePath: '/images/character.png' };
            renderSummary(stats);
            const img = screen.getByRole('img', { name: mockPlayerStats.name });
            // Campaign-scoped prefix + original path (component string-concatenates,
            // so a leading-slash imagePath yields a tolerated extra '/').
            const src = img.getAttribute('src');
            expect(src).toMatch(new RegExp(`^campaigns/${mockCampaignName}/`));
            expect(src).toContain('images/character.png');
        });
    });

    // -------------------------------------------------------------------
    // Stat-list rows — content. Senses: joined list + the sight-buff append
    // in one parameterized test covering ALL THREE wording branches of
    // StatListsBlock (no buff → nothing appended; see_invisibility →
    // 'See Invisibility'; true_seeing → 'Truesight 120 ft. (True Seeing)' —
    // the LANE GZ subsumption wording from sightBuffs.js, previously unowned
    // by any sibling). Proficiencies: join order + synthetic-entry filter.
    // Languages/Background: plain rows, one render.
    // -------------------------------------------------------------------
    describe('Stat list rows', () => {
        it.each([
            {
                face: 'no sight buff is active — nothing appended',
                buffs: [],
                senses: [{ name: 'Blindsight', value: '60 ft' }, { name: 'Darkvision', value: '120 ft' }],
                expected: 'Senses: Blindsight 60 ft, Darkvision 120 ft',
            },
            {
                face: 'the see_invisibility buff is active — "See Invisibility" appended',
                buffs: [{ name: 'See Invisibility', effect: 'see_invisibility' }],
                senses: [{ name: 'Darkvision', value: '60 ft' }],
                expected: 'Senses: Darkvision 60 ft, See Invisibility',
            },
            {
                face: 'the true_seeing buff is active — truesight subsumes the wording',
                buffs: [{ name: 'True Seeing', effect: 'true_seeing' }],
                senses: [{ name: 'Darkvision', value: '60 ft' }],
                expected: 'Senses: Darkvision 60 ft, Truesight 120 ft. (True Seeing)',
            },
        ])('renders the joined senses row when $face', ({ buffs, senses, expected }) => {
            getActiveBuffs.mockReturnValue(buffs);
            renderSummary({ ...mockPlayerStats, senses });
            // Exact full-row text pins the join, the separators and the
            // append wording at once (the no-buff face's exact match also
            // proves no 'See Invisibility' leaks in).
            expect(statRowText('Senses:')).toBe(expected);
        });

        it('joins real proficiencies and tools in order, filtering out synthetic "N from: Source" entries', () => {
            const stats = {
                ...mockPlayerStats,
                proficiencies: ['10 from: Druid', 'Heavy Armor', 'Light Armor'],
                toolProficiencies: ["Blacksmith's Tools", "Thieves' Tools"],
            };
            renderSummary(stats);
            expect(statRowText('Proficiencies:')).toBe("Proficiencies: Heavy Armor, Light Armor, Blacksmith's Tools, Thieves' Tools");
            expect(screen.queryByText(/10 from:/)).not.toBeInTheDocument();
        });

        it('renders the Languages and Background rows from their values', () => {
            const stats = { ...mockPlayerStats, languages: ['Common', 'Dwarvish', 'Celestial'] };
            renderSummary(stats);
            expect(statRowText('Languages:')).toBe('Languages: Common, Dwarvish, Celestial');
            expect(statRowText('Background:')).toBe('Background: Soldier');
        });
    });

    // -------------------------------------------------------------------
    // Absence guards — one render, all optional rows fed empty/null data.
    // (Baseline absence on the untouched fixture → FixtureContract; here the
    // explicit null/empty sources: null lists, empty proficiency list even
    // when tools exist, empty-string background.)
    // -------------------------------------------------------------------
    it('renders none of the Senses/Proficiencies/Languages/Background rows when their data is empty or null', () => {
        renderSummary({
            ...mockPlayerStats,
            senses: null,
            proficiencies: [],
            toolProficiencies: ["Thieves' Tools"],
            languages: null,
            background: '',
        });
        for (const label of ['Senses:', 'Proficiencies:', 'Languages:', 'Background:']) {
            expect(screen.queryByText(label)).not.toBeInTheDocument();
        }
        // The tools themselves live inside the Proficiencies row — with the
        // row suppressed they must not leak elsewhere either.
        expect(screen.queryByText(/Thieves' Tools/)).not.toBeInTheDocument();
    });
});
