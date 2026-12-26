// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Wind Walk badge popup wiring (backlog 2026-11-30 run B): CharSummary's
// badge-press lane must route the {type:'popup'} that pressWindWalkRevert
// RETURNS into the sheet popup host (spell-lane setPopupHtml pattern via
// DiceRollContext) — previously the return value was discarded and a
// mid-revert re-press produced zero on-sheet feedback. The press mechanics
// themselves (anchor arm, clock bytes, condition legs, log rows) are owned by
// windWalkService.test.js; this file pins ONLY the component wiring: both
// popup return paths (refusal + arm) reach the host, the refused press adds
// no duplicate log row or re-arm write, and no anchor renders no badge.
// These pins run the REAL windWalkService against a functional runtime mock
// so the exact refusal/arm payloads (not fabricated shapes) are asserted.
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
    it('mid-revert re-press: the refusal payload reaches the sheet popup host, with exactly ONE refusal row and no re-arm write', () => {
        useFunctionalStore({ 'Thorin.windWalkForm': makeAnchor({ phase: 'reverting', direction: 'to_normal' }) });
        const setPopupHtml = vi.fn();
        const badge = renderWithPopupHost(setPopupHtml);
        expect(badge).toHaveTextContent('Wind Walk — Reverting to Normal…');

        fireEvent.click(badge);

        // The wiring-unique pin: the service's refusal popup is NOT discarded
        // but rendered on the sheet popup host.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Wind Walk',
            description: expect.stringContaining('Nothing spent.'),
        });
        // The press logged the refusal exactly once (the wiring adds no
        // duplicate row) and wrote nothing to the target bucket.
        const rows = refusalRows();
        expect(rows).toHaveLength(1);
        expect(rows[0][1]).toEqual(expect.objectContaining({
            type: 'automation',
            automationType: 'wind_walk_refused',
            reason: 'revert_already_in_progress',
            characterName: 'Thorin',
        }));
        expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    it('press while gaseous: the arm-success popup rides the same wiring on the revert-affordance badge', () => {
        useFunctionalStore({
            'Thorin.windWalkForm': makeAnchor(),
            'campaign.targetEffects': [],
            'Thorin.activeConditions': [],
        });
        const setPopupHtml = vi.fn();
        const badge = renderWithPopupHost(setPopupHtml);
        expect(badge).toHaveTextContent('Wind Walk — Revert (1 min)');

        fireEvent.click(badge);

        // Arm-path return ALSO rides the popup wiring (never a refusal copy);
        // the anchor/clock/log mechanics it triggers are pinned in
        // windWalkService.test.js, so only the host routing is asserted here.
        expect(setPopupHtml).toHaveBeenCalledTimes(1);
        expect(setPopupHtml).toHaveBeenCalledWith({
            type: 'automation_info',
            name: 'Wind Walk',
            description: expect.stringContaining('begins the 1-minute transformation'),
        });
    });

    it('no anchor: no Wind Walk badge renders at all', () => {
        useFunctionalStore({});
        render(
            <DiceRollContext.Provider value={{ popupHtml: null, setPopupHtml: vi.fn(), _isShared: false }}>
                <CharSummary playerStats={mockPlayerStats} campaignName={mockCampaignName} exhaustionLevel={0} />
            </DiceRollContext.Provider>
        );

        expect(screen.queryByRole('button', { name: /Wind Walk/ })).not.toBeInTheDocument();
    });
});