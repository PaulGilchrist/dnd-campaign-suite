// Wind Walk badge popup wiring (backlog 2026-11-30 run B): CharSummary's
// ContextFeatureBadges press lane must route the {type:'popup'} that
// pressWindWalkRevert RETURNS into the sheet popup host (spell-lane
// setPopupHtml pattern via DiceRollContext) — previously the return value was
// discarded and a mid-revert re-press produced zero on-sheet feedback.
// These pins run the REAL windWalkService against a functional runtime mock so
// the exact refusal/arm payloads (not fabricated shapes) are asserted.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import CharSummary from './CharSummary.jsx';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getCurrentCombatRound } from '../../../services/encounters/combatData.js';
import { DiceRollContext } from '../../../hooks/combat/DiceRollContext.js';
import { mockPlayerStats, mockCampaignName } from './CharSummary.test-mocks.test.jsx';

vi.mock('./CharGold.jsx', () => ({ default: () => <div data-testid="char-gold">Gold</div> }));
vi.mock('./CharHitPoints.jsx', () => ({ default: () => <div data-testid="char-hp">HP</div> }));
vi.mock('./CharClassFeatures.jsx', () => ({ default: () => <div data-testid="char-class-features">Class Features</div> }));
vi.mock('../char-feats/CharFeats.jsx', () => ({ default: () => <div data-testid="char-feats">Feats</div> }));
vi.mock('../../common/AvatarImage.jsx', () => ({ default: () => <div data-testid="avatar-image">Avatar</div> }));
vi.mock('../../common/AvatarModal.jsx', () => ({ default: () => null }));
vi.mock('../LongRestButton.jsx', () => ({ default: () => <div data-testid="long-rest-btn">Long Rest</div> }));
vi.mock('../ShortRestButton.jsx', () => ({ default: () => <div data-testid="short-rest-btn">Short Rest</div> }));
vi.mock('../ShortRestModal.jsx', () => ({ default: () => <div data-testid="short-rest-modal">Short Rest Modal</div> }));
vi.mock('./CharConditions.jsx', () => ({ default: () => <div data-testid="char-conditions">Conditions</div> }));

vi.mock('../../../hooks/runtime/useTrackedResource.js', () => ({
    default: vi.fn(({ maxGetter }) => ({ current: maxGetter(), update: vi.fn() })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn(),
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
    getCurrentCombatRound: vi.fn(() => 5),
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

const CASTER = 'Druid Alice';

// Cast-stamped anchor exactly as windWalkHandler writes it from the 5e disk
// row (conditionWhileReverting 'incapacitated').
function makeAnchor(overrides = {}) {
    return {
        phase: 'gaseous',
        direction: null,
        target: mockPlayerStats.name,
        source: CASTER,
        duration: '8 hours',
        flySpeed: 300,
        hover: false,
        resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
        condition: 'incapacitated',
        revertRounds: 10,
        restriction: 'dash_or_revert',
        descent: '60ft_per_round_10_rounds',
        ...overrides,
    };
}

/** Functional in-memory runtime: getRuntimeValue/setRuntimeValue/
 *  setRuntimeObject behave like the runtime buckets so the REAL
 *  windWalkService press lane composes its multi-leg writes. */
function useFunctionalStore(lookups = {}) {
    const stores = { ...lookups };
    vi.mocked(getRuntimeValue).mockImplementation((name, key) => stores[`${name}.${key}`] ?? null);
    vi.mocked(setRuntimeValue).mockImplementation((name, key, value) => {
        stores[`${name}.${key}`] = value;
    });
    vi.mocked(setRuntimeObject).mockImplementation((name, updates) => {
        for (const [key, value] of Object.entries(updates)) stores[`${name}.${key}`] = value;
    });
    return stores;
}

const refusalRows = () =>
    addEntry.mock.calls.filter(([, row]) => row.automationType === 'wind_walk_refused');

function renderWithPopupHost(spy) {
    render(
        <DiceRollContext.Provider value={{ popupHtml: null, setPopupHtml: spy, _isShared: false }}>
            <CharSummary playerStats={mockPlayerStats} campaignName={mockCampaignName} exhaustionLevel={0} />
        </DiceRollContext.Provider>
    );
    return screen.getByRole('button', { name: /Wind Walk/ });
}

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks preserves implementations — re-pin inert defaults.
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(getCurrentCombatRound).mockReturnValue(5);
});

describe('CharSummary — Wind Walk badge revert popup wiring', () => {
    it('mid-revert re-press renders the refusal payload the service returns on the sheet popup host', () => {
        useFunctionalStore({ 'Thorin.windWalkForm': makeAnchor({ phase: 'reverting', direction: 'to_normal' }) });
        const setPopupHtml = vi.fn();
        const badge = renderWithPopupHost(setPopupHtml);
        expect(badge).toHaveTextContent('Wind Walk — Reverting to Normal…');

        fireEvent.click(badge);

        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Wind Walk',
            description: expect.stringContaining('Nothing spent.'),
        });
        expect(setPopupHtml.mock.calls[0][0].description).toContain('already underway');
    });

    it('a refused re-press still writes exactly ONE wind_walk_refused log row (wiring adds no duplicate)', () => {
        useFunctionalStore({ 'Thorin.windWalkForm': makeAnchor({ phase: 'reverting', direction: 'to_cloud' }) });
        const setPopupHtml = vi.fn();
        const badge = renderWithPopupHost(setPopupHtml);

        fireEvent.click(badge);

        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][1]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'wind_walk_refused',
            reason: 'revert_already_in_progress',
            characterName: 'Thorin',
        }));
        // No re-arm: the refusal arm wrote nothing to the target bucket.
        expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    it('press while gaseous (NOT mid-revert): arms the revert machine and shows the arm popup, no refusal row', () => {
        const stores = useFunctionalStore({
            'Thorin.windWalkForm': makeAnchor(),
            'campaign.targetEffects': [],
            'Thorin.activeConditions': [],
        });
        const setPopupHtml = vi.fn();
        const badge = renderWithPopupHost(setPopupHtml);

        fireEvent.click(badge);

        // Anchor armed exactly as before the wiring (reverting / to_normal).
        expect(stores['Thorin.windWalkForm'].phase).toBe('reverting');
        expect(stores['Thorin.windWalkForm'].direction).toBe('to_normal');
        // The popup shown is the ARM success copy, never a refusal.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Wind Walk',
            description: expect.stringContaining('begins the 1-minute transformation'),
        });
        expect(setPopupHtml.mock.calls[0][0].description).not.toContain('refused');
        expect(refusalRows()).toHaveLength(0);
        expect(addEntry).toHaveBeenCalledWith(mockCampaignName, expect.objectContaining({
            type: 'ability_use',
            abilityName: 'Wind Walk',
            description: expect.stringContaining('begins to revert to its normal form'),
        }));
    });

    it('no popup host subscription needed when badge absent: no anchor renders no Wind Walk badge at all', () => {
        useFunctionalStore({});
        const setPopupHtml = vi.fn();
        render(
            <DiceRollContext.Provider value={{ popupHtml: null, setPopupHtml, _isShared: false }}>
                <CharSummary playerStats={mockPlayerStats} campaignName={mockCampaignName} exhaustionLevel={0} />
            </DiceRollContext.Provider>
        );

        expect(screen.queryByRole('button', { name: /Wind Walk/ })).not.toBeInTheDocument();
        expect(setPopupHtml).not.toHaveBeenCalled();
    });
});
