// Phase 6 flight (owner ruling 2026-12-31): the sheet's altitude listing
// beside the Speed line — the character's CURRENT token altitude on the
// active map, read on mount / active-map change (the map doc is not a runtime
// bucket; the 2D board's badge is the live face). OWNED here: the listing
// appears only for an airborne row (the ground band / absent map / absent row
// all render nothing — no fabrication), and the read is the ONE getAltitudeFt
// reader. The field law itself is pinned in services/maps/tokenAltitude.test.js.
import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';
import { loadMapData } from '../../../services/maps/mapsService.js';

// Standard family harness (same set as CharSummary-FixtureContract.test.jsx).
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

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(() => Promise.resolve({})),
}));

const renderSheet = (activeMapName = 'qa-map') =>
    render(
        <CharSummary
            playerStats={mockPlayerStats}
            campaignName={mockCampaignName}
            exhaustionLevel={0}
            activeMapName={activeMapName}
        />,
    );

const settle = async () => { await act(async () => {}); };

describe('CharSummary — altitude listing beside Speed (Phase 6 flight)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('an airborne token row lists "· ↑N ft" on the Speed line', async () => {
        loadMapData.mockResolvedValue({
            players: [{ name: mockPlayerStats.name, gridX: 1, gridY: 1, altitudeFt: 20 }],
        });
        renderSheet();
        expect(await screen.findByText(/· ↑20 ft/)).toBeInTheDocument();
        expect(loadMapData).toHaveBeenCalledWith(mockCampaignName, 'qa-map');
    });

    it('a ground row lists nothing (no chip, no fabrication)', async () => {
        loadMapData.mockResolvedValue({
            players: [{ name: mockPlayerStats.name, gridX: 1, gridY: 1 }],
        });
        renderSheet();
        await settle();
        expect(screen.queryByText(/· ↑/)).toBeNull();
    });

    it('no active map reads nothing at all (the effect never fetches)', async () => {
        renderSheet(null);
        await settle();
        expect(loadMapData).not.toHaveBeenCalled();
        expect(screen.queryByText(/· ↑/)).toBeNull();
    });

    it('a junk altitudeFt reads as the ground band (getAltitudeFt is the one reader)', async () => {
        loadMapData.mockResolvedValue({
            players: [{ name: mockPlayerStats.name, gridX: 1, gridY: 1, altitudeFt: '20' }],
        });
        renderSheet();
        await settle();
        expect(screen.queryByText(/· ↑/)).toBeNull();
    });
});
