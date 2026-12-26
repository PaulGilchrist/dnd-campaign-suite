// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-26
//
// Coverage ownership (CharSummary family delegation): popup CLICK wiring —
// user clicks in the summary that open detail popups. OWNED HERE (unique):
//   - Background span click → showBackgroundPopup(name, setPopupHtml, rules),
//     incl. the `rules || '5e'` fallback and '2024' passthrough (it.each).
//   - Armor Class row click → setPopupHtml with the exact
//     "Armor Class (<base>) = <formula>" string (showArmorClassFormulaPopup —
//     verified nowhere else in the family; BadgesAndAC owns only the AC number).
//
// NOT owned here (delegated — do not re-add):
//   - Background row presence/negatives, subtitle, stat list rows → CharSummary-Display.test.jsx
//   - Feat popup content (prereqs/benefits/desc formats) → CharSummary-Prerequisites.test.jsx
//   - AC totals & penalty badge arithmetic → CharSummary-BadgesAndAC.test.jsx
//   - Inspiration toggle → CharSummary-Remaining.test.jsx
//   - Ally modal confirm/cancel, short-rest button, window events
//     → CharSummary-Ally-Initiative / -Prerequisites / -EventHandlers.test.jsx
//
// Improvements (2026-11-26): 3 runs → 3 runs (no redundancy found; both lanes
//   verified unique by grep over all CharSummary-* siblings — only this file
//   asserts showBackgroundPopup calls or the 'Armor Class (<base>) =' string).
//   - AC popup STRENGTHENED: the header claimed it pinned base-vs-modified AC,
//     but with no modifiers the row also read 18, so a source that switched to
//     the computed total would still have passed. Now conditionEffects
//     { acPenalty: 2 } splits the values: row shows 16, popup must still quote
//     base 18 (CharSummary.jsx:676 reads playerStats.armorClass directly).
//   - renderSummary gains an extraProps slot for component props beyond stats.
//
// Improvements (2026-10-14): 4 runs → 3 runs
//   - it.each trimmed to the two cases pinning distinct rules branches: real
//     passthrough (2024) and `rules || '5e'` fallback (absent→5e).
//   - Unmocked DiceRollContext: tests render through the real Provider with a
//     setPopupHtml spy, so the popup callback is proven wired through real
//     context plumbing.
//   - Removed window.location fiddle; shared mockPlayerStats/mockCampaignName;
//     fireEvent.click + toHaveBeenCalledTimes(1) for double-fire regressions.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharSummary from './CharSummary.jsx';
import { DiceRollContext } from '../../../hooks/combat/DiceRollContext.js';
import { showBackgroundPopup } from '../../../hooks/combat/useActionPopup.js';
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
vi.mock('./CharConditions.jsx', () => ({ default: () => <div data-testid="char-conditions">Conditions</div> }));

vi.mock('../../../hooks/runtime/useTrackedResource.js', () => ({
    default: vi.fn(({ maxGetter }) => ({ current: maxGetter(), update: vi.fn() })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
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

beforeEach(() => {
    vi.clearAllMocks();
    getActiveBuffs.mockReturnValue([]);
});

// Render through the REAL DiceRollContext.Provider so the setPopupHtml spy
// flows to the component exactly as it does in the app. Returns the spy.
function renderSummary(statsOverride = {}, extraProps = {}) {
    const setPopupHtml = vi.fn();
    render(
        <DiceRollContext.Provider value={{ popupHtml: null, setPopupHtml }}>
            <CharSummary
                playerStats={{ ...mockPlayerStats, ...statsOverride }}
                campaignName={mockCampaignName}
                exhaustionLevel={0}
                {...extraProps}
            />
        </DiceRollContext.Provider>
    );
    return setPopupHtml;
}

// ---------------------------------------------------------------------------
// Background popup — clicking the background name opens its popup with the
// character's ruleset (defaults to 5e when unset).
// ---------------------------------------------------------------------------
describe('CharSummary - Background Popup', () => {
    it.each([
        ['2024 rules are passed through', { rules: '2024' }, '2024'],
        ['rules default to 5e when absent', { rules: undefined }, '5e'],
    ])('%s', (_case, statsOverride, expectedRules) => {
        const setPopupHtml = renderSummary({ ...statsOverride, background: 'Soldier' });

        fireEvent.click(screen.getByText('Soldier'));

        expect(showBackgroundPopup).toHaveBeenCalledTimes(1);
        // The popup callback handed to showBackgroundPopup must be the very
        // setPopupHtml from the surrounding context, not a stale/no-op copy.
        expect(showBackgroundPopup).toHaveBeenCalledWith('Soldier', setPopupHtml, expectedRules);
    });
});

// ---------------------------------------------------------------------------
// Armor Class formula popup — clicking the AC row shows the base-AC formula.
// ---------------------------------------------------------------------------
describe('CharSummary - Armor Class Formula Popup', () => {
    it('reports the BASE AC in the popup even while the row shows the modified total', () => {
        // acPenalty 2 makes the row display 16; the popup must still quote the
        // base armorClass field (18), so the two values are separable here —
        // a source that switched to the computed total would fail.
        const setPopupHtml = renderSummary(
            { armorClass: 18, armorClassFormula: '16 + 2 (shield)' },
            { conditionEffects: { acPenalty: 2 } }
        );

        const acRow = screen.getByText('Armor Class:').closest('.clickable');
        expect(acRow).toHaveTextContent(/^Armor Class: 16/);

        fireEvent.click(acRow);

        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith('Armor Class (18) = 16 + 2 (shield)');
    });
});
