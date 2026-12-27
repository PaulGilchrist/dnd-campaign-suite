// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:57:43
//
// Coverage ownership: the Inner Radiance SUMMARY_BADGE_SPECS gate
// (CharSummary.jsx — 'innerRadiance' spec) is driven SOLELY by the
// useSyncedState('innerRadianceActive') scalar, threaded through
// SummaryBadges via badgeCtx. This file owns the two explicit stored-flag
// faces of the gate:
//   - false (explicitly stored off) → badge absent. The gate is a plain
//     truthiness check, so null/undefined collapse into this one falsy
//     branch — the null/default face is the all-off absence baseline owned
//     by CharSummary-FixtureContract.test.jsx and is NOT restated here.
//   - true (stored on) → badge ON with the buff class + aura tooltip.
//
// REGRESSION PIN (bug-charsummary-inner-radiance-badge-always-on):
// CharSummary.jsx used to store the whole useSyncedState [value, setter]
// TUPLE (no destructure) into innerRadianceActive, and an array is always
// truthy — the badge rendered on EVERY character sheet regardless of the
// stored flag. The off face below fails loudly if the tuple-as-gate
// regresses: the family mock returns the [defaultValue, setter] tuple for
// every key, so a re-introduced undestructured assignment makes
// innerRadianceActive truthy at `false` and the badge renders.
//
// NOT owned here (delegated):
//   - All-off absence baseline for every default-suppressible badge spec
//     (incl. the 'Inner Radiance' null/default face)
//     → CharSummary-FixtureContract.test.jsx
//   - The write-side activation contract (celestialRevelationHandler's
//     setRuntimeValue(name, 'innerRadianceActive', true))
//     → celestialRevelationHandler.test.js

import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { useSyncedState } from '../../../hooks/runtime/useSyncedState.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

// Standard family harness (same set as CharSummary-Badges.test.jsx).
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

// Default family behaviour: every key answers its defaultValue (null flags →
// every toggle badge off). The tuple shape is load-bearing for the pin above.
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

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks preserves implementations — re-pin the tuple-shaped
    // default so per-test overrides never leak across cases.
    vi.mocked(useSyncedState).mockImplementation((_name, _key, defaultValue) => [defaultValue, vi.fn()]);
});

/** Route the 'innerRadianceActive' useSyncedState lookup to `value`; every
 *  other key keeps its defaultValue (all sibling badges stay off). */
function mockInnerRadianceFlag(value) {
    vi.mocked(useSyncedState).mockImplementation((name, key, defaultValue) =>
        key === 'innerRadianceActive' ? [value, vi.fn()] : [defaultValue, vi.fn()]
    );
}

function renderSummary() {
    render(<CharSummary playerStats={mockPlayerStats} campaignName={mockCampaignName} exhaustionLevel={0} />);
}

describe('CharSummary — Inner Radiance badge gate', () => {
    it('does not render the badge when the stored flag is false', () => {
        mockInnerRadianceFlag(false);

        renderSummary();

        expect(screen.queryByText('Inner Radiance')).not.toBeInTheDocument();
    });

    it('renders the buff badge with the Celestial Revelation aura tooltip when the stored flag is true', () => {
        mockInnerRadianceFlag(true);

        renderSummary();

        const badge = screen.getByText('Inner Radiance');
        expect(badge).toHaveClass('creature-badge', 'effect-buff');
        expect(badge).toHaveAttribute(
            'title',
            'Inner Radiance: Bright Light 10 ft, Dim Light 10 ft more. At the end of each of your turns, each creature within 10 feet takes Radiant damage equal to your Proficiency Bonus.'
        );
    });
});
