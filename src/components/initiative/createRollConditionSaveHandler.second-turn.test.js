// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: createRollConditionSaveHandler.second-turn — locks the holder-remap fix
// (bug-secondturn-badge-click-synthetic-name). The (Second Turn) row card
// DISPLAYS the holder's conditions (CLA-360 buildDisplayCreature resolves via
// holderName), so the badge CLICK (condition-save reroll) on that card must
// resolve the save as the HOLDER. Rolling on the synthetic row lost the
// holder's save bonus (the character lookup matches no file), audited a
// creature with no character file, and removeCondition left the holder's
// condition fully in place while materializing a phantom {activeConditions:[]}
// change-data bucket. Same third-chokepoint law as the badge × remap
// (createAutoBreakConditionHandler.second-turn), openEffectAdder
// (Initiative.effectAdder-second-turn) and openAllyEditor (useAllyEditor).
// Owned here: the handleRollConditionSave remap BEFORE rollConditionSave /
// removeCondition / logConditionSave, the no-holderName fallback and the
// dangling-holderName refusal. NOT owned here: popup payload bytes, exact
// resolver args, spell cleanups and the no-remap control for real creatures
// — all owned by createRollConditionSaveHandler.test.jsx (its Alice click
// pins the exact non-remap face).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import storage from '../../services/ui/storage.js';
import { createRollConditionSaveHandler } from './createRollConditionSaveHandler.js';
import { rollConditionSave, removeCondition, buildConditionPopup } from '../../services/combat/conditions/conditionSaveService.js';
import { logConditionSave } from '../../services/encounters/combatLoggingService.js';

vi.mock('../../services/ui/storage.js', () => ({
    default: { set: vi.fn() },
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    rollConditionSave: vi.fn(),
    removeCondition: vi.fn(),
    buildConditionPopup: vi.fn(),
}));
vi.mock('../../services/automation/handlers/spells/mazeHandler.js', () => ({
    removeMazeEffect: vi.fn(),
}));
vi.mock('../../services/combat/conditions/slowEffects.js', () => ({
    removeSlowEffectsForTarget: vi.fn(() => true),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionSave: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
// Real structural semantics (mirrors thiefsReflexesService.isSecondTurnEntry) —
// same stub pinned in createAutoBreakConditionHandler.second-turn.test.js.
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    isSecondTurnEntry: vi.fn((creature) => !!creature?.secondTurn),
}));

const CAMPAIGN = 'test-campaign';
const HOLDER = 'Alice';
const ST_ROW = 'Alice (Second Turn)';
// F26 flip (owner ruling 2026-11-09 "no DC, no roll"): the fixture's dc is
// ORTHOGONAL to the remap law owned here, but the seam's validate-first dc
// gate refuses a dc-0 dispatch before any remap is observable — the fixture
// now carries a legal DC (was dc: 0, a pin on the pre-gate raw pass-through;
// the DC-0 auto-success face is owned by createRollConditionSaveHandler.test.jsx's F26 block).
const POISONED = { key: 'poisoned', label: 'Poisoned', dc: 12, ability: 'con' };

const makeSummary = () => ({ round: 1, creatures: [
    { name: HOLDER, type: 'player', initiative: '20', conditions: [{ key: 'poisoned', label: 'Poisoned' }] },
    { name: ST_ROW, type: 'player', initiative: '10', secondTurn: true, holderName: HOLDER, conditions: [{ key: 'poisoned', label: 'Poisoned' }] },
] });

const mount = (combatSummary) => {
    const setConditionPopup = vi.fn();
    const setCombatSummary = vi.fn();
    return {
        setConditionPopup,
        setCombatSummary,
        handle: createRollConditionSaveHandler({
            combatSummary,
            campaignName: CAMPAIGN,
            characters: [{ name: HOLDER, computedStats: {} }],
            campaignNpcs: [],
            mapName: 'test-map',
            setConditionPopup,
            setCombatSummary,
        }),
    };
};

beforeEach(() => {
    vi.clearAllMocks();
    rollConditionSave.mockResolvedValue({ roll: 12, success: true, bonus: 5, bonusDetail: '(+5 aura from ElderPaladin)', rolls: [12], starryDragonFloor: false });
    buildConditionPopup.mockReturnValue({ success: true });
});

describe('handleRollConditionSave (Second Turn) holder remap', () => {
    it('clicking via the (Second Turn) row remaps to the HOLDER at every chokepoint — resolver, state write and audit all carry the holder, never the synthetic name', async () => {
        const combatSummary = makeSummary();
        const { handle } = mount(combatSummary);

        await handle(ST_ROW, POISONED);

        // Resolver seam: the holder's board row — its save bonus resolves; the
        // synthetic row's character lookup matches no file.
        expect(rollConditionSave).toHaveBeenCalledTimes(1);
        const holderRow = combatSummary.creatures.find(c => c.name === HOLDER);
        expect(rollConditionSave.mock.calls[0][0]).toMatchObject({ creature: holderRow, campaignName: CAMPAIGN });
        expect(rollConditionSave.mock.calls[0][0].creature.name).toBe(HOLDER);
        // State-write lane: the holder's bucket is cleared, not a phantom
        // {activeConditions:[]} keyed '(Second Turn)'.
        expect(removeCondition).toHaveBeenCalledTimes(1);
        expect(removeCondition.mock.calls[0][0]).toMatchObject({ creatureName: HOLDER, campaignName: CAMPAIGN });
        // Audit truth: the condition-save row names the creature with a character file.
        expect(logConditionSave).toHaveBeenCalledTimes(1);
        expect(logConditionSave).toHaveBeenCalledWith(expect.objectContaining({ creatureName: HOLDER }));
    });

    it('a secondTurn row WITHOUT holderName falls back to its own name — the remap is holderName-conditional (no crash, no phantom lookup)', async () => {
        const combatSummary = { round: 1, creatures: [
            { name: 'Ghost (Second Turn)', type: 'player', secondTurn: true, conditions: [{ key: 'poisoned', label: 'Poisoned' }] },
        ] };
        const { handle } = mount(combatSummary);

        await handle('Ghost (Second Turn)', POISONED);

        expect(rollConditionSave).toHaveBeenCalledTimes(1);
        expect(rollConditionSave.mock.calls[0][0].creature.name).toBe('Ghost (Second Turn)');
        expect(removeCondition.mock.calls[0][0]).toMatchObject({ creatureName: 'Ghost (Second Turn)' });
        expect(logConditionSave).toHaveBeenCalledWith(expect.objectContaining({ creatureName: 'Ghost (Second Turn)' }));
    });

    it('a holderName naming no board row is an honest refusal — no roll, no removal, no audit, zero writes', async () => {
        // The remap's structural guard (if (!creature) return): a dangling
        // holderName must never roll, remove or audit against a creature
        // that is not on the board — the sibling lane's 'NonExistent'
        // control covers the pre-remap !row guard, this covers the remap
        // leg only.
        const combatSummary = { round: 1, creatures: [
            { name: ST_ROW, type: 'player', secondTurn: true, holderName: 'Vanished', conditions: [{ key: 'poisoned', label: 'Poisoned' }] },
        ] };
        const { handle, setConditionPopup, setCombatSummary } = mount(combatSummary);

        await handle(ST_ROW, POISONED);

        expect(rollConditionSave).not.toHaveBeenCalled();
        expect(removeCondition).not.toHaveBeenCalled();
        expect(logConditionSave).not.toHaveBeenCalled();
        expect(setConditionPopup).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
    });
});
