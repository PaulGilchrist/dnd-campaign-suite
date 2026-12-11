// @maintained-by-ai 2026-12-11
/**
 * createRollConditionSaveHandler lane — initiative seam for CONDITION saves.
 * (Concentration saves are owned by the createConcentrationHandlers.* trio —
 * #833-#835 — distinct lane; the (Second Turn) holder-remap law is owned by
 * createRollConditionSaveHandler.second-turn.test.js.)
 *
 * Owned contract (verified here):
 *  - resolver seam rollConditionSave called ONCE with exact args; dice come
 *    from that seam, never a clock (turn-based mandate — adjudication prompts
 *    wait indefinitely).
 *  - success: removeCondition with the original condition + the inline spell
 *    cleanups' exact payloads (Otto's / Tasha's / Confusion / Maze / Ray /
 *    Slow). The last-row targetEffects drain evicts the campaign key; logs
 *    carry exact rollType/saveDc/saveType (SP-080 maze-escape strings incl.).
 *  - failure: nothing removed; ray-of-enfeeblement logs "kept"; caster Maze
 *    concentration held.
 *  - dispatch: a cleanup fires ONLY for a routed key WITH its matching
 *    targetEffect; keys dispatch case-insensitively; the retired forcecaged
 *    reroll seam (owner ruling W17=A — the book grants no repeat save) stays
 *    retired.
 *  - popup + combat-log exact bytes, incl. multi-roll advantage passthrough
 *    (CLA-209).
 *  - persistence identity (#825): storage.set writes the LIVE combatSummary
 *    reference; setCombatSummary receives a cloneDeep CLONE (not the same).
 *  - resilience: a logService.addEntry rejection never gates cleanup/popup.
 *
 * Cited elsewhere — not duplicated here:
 *  - rollConditionSave resolution internals: conditionSaveService.test.js.
 *  - cast-side save lanes for Otto's/Tasha's/Confusion/Ray: their handler
 *    test files (different seam, different log descriptions).
 *  - slow target-effect strip internals: slowEffects.test.js / slowHandler.test.js.
 *  - mazeHandler internals (handle + removeMazeEffect): mazeHandler.test.js.
 *  - popup render internals: condition popup component lane (we pin only the
 *    payload bytes).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRollConditionSaveHandler } from './createRollConditionSaveHandler.js';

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
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

import storage from '../../services/ui/storage.js';
import { rollConditionSave, removeCondition, buildConditionPopup } from '../../services/combat/conditions/conditionSaveService.js';
import { removeMazeEffect } from '../../services/automation/handlers/spells/mazeHandler.js';
import { removeSlowEffectsForTarget } from '../../services/combat/conditions/slowEffects.js';
import { logConditionSave } from '../../services/encounters/combatLoggingService.js';
import { addEntry } from '../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../hooks/runtime/useRuntimeState.js';

function makeSuccessRoll(overrides = {}) {
    return {
        roll: 15, success: true, bonus: 2, bonusDetail: '', rolls: [15], starryDragonFloor: false,
        ...overrides,
    };
}

function makeFailureRoll(overrides = {}) {
    return {
        roll: 3, success: false, bonus: 2, bonusDetail: '', rolls: [3], starryDragonFloor: false,
        ...overrides,
    };
}

// Single-target-effect fixture: removeTargetEffect's filter drains the bucket
// to zero → writeTargetEffectsBucket evicts the key (deleteRuntimeKey).
function teFor(effect, target = 'Alice', source = 'Goblin', dc = 15) {
    return [{ target, effect, source, dc }];
}

// getRuntimeValue stub serving one targetEffects bucket and nothing else.
function teStub(effects) {
    return (key, prop) => (key === 'campaign' && prop === 'targetEffects' ? effects : null);
}

describe('createRollConditionSaveHandler', () => {
    let mockCombatSummary;
    let mockCharacters;
    let mockCampaignNpcs;
    let mockSetConditionPopup;
    let mockSetCombatSummary;

    beforeEach(() => {
        vi.clearAllMocks();
        // Re-asserted every test so a previous test's te-serving implementation
        // can never leak into the next.
        getRuntimeValue.mockImplementation(() => null);
        buildConditionPopup.mockReturnValue({ success: true });

        mockCombatSummary = {
            round: 1,
            creatures: [
                { name: 'Alice', type: 'player' },
                { name: 'Goblin', type: 'npc' },
            ],
        };
        mockCharacters = [
            { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20 } },
        ];
        mockCampaignNpcs = [];
        mockSetConditionPopup = vi.fn();
        mockSetCombatSummary = vi.fn();
    });

    function createHandler(overrides = {}) {
        return createRollConditionSaveHandler({
            combatSummary: mockCombatSummary,
            campaignName: 'test-campaign',
            characters: mockCharacters,
            campaignNpcs: mockCampaignNpcs,
            mapName: 'test-map',
            setConditionPopup: mockSetConditionPopup,
            setCombatSummary: mockSetCombatSummary,
            ...overrides,
        });
    }

    // ------------------------------------------------------------------
    // Core flow: early returns, success/fail branches, popup/log bytes
    // ------------------------------------------------------------------
    it('does nothing when combatSummary is missing or the creature is unknown', async () => {
        await createHandler({ combatSummary: null })('Alice', { key: 'blinded', label: 'Blinded' });
        await createHandler()('NonExistent', { key: 'blinded', label: 'Blinded' });

        expect(rollConditionSave).not.toHaveBeenCalled();
        expect(mockSetConditionPopup).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
    });

    it('success: resolves save once with exact args, removes condition, persists summary by identity, emits exact popup + log bytes', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll({ roll: 15, bonus: 3, bonusDetail: '(+3 proficiency)' }));
        const condition = { key: 'blinded', label: 'Blinded', dc: 12, ability: 'con' };

        await createHandler()('Alice', condition);

        expect(rollConditionSave).toHaveBeenCalledTimes(1);
        expect(rollConditionSave).toHaveBeenCalledWith({
            creature: { name: 'Alice', type: 'player' },
            condition,
            characters: mockCharacters,
            campaignNpcs: mockCampaignNpcs,
            campaignName: 'test-campaign',
            mapName: 'test-map',
            getName: expect.any(Function),
        });
        expect(removeCondition).toHaveBeenCalledTimes(1);
        expect(removeCondition).toHaveBeenCalledWith({
            combatSummary: mockCombatSummary, creatureName: 'Alice', condition,
            getRuntimeValue: expect.any(Function), setRuntimeValue: expect.any(Function), campaignName: 'test-campaign',
        });
        // SP-109 negative side: non-slow conditions never strip slow effects here.
        expect(removeSlowEffectsForTarget).not.toHaveBeenCalled();

        // Persistence identity (#825): storage gets the live object, UI gets a fresh clone.
        expect(storage.set).toHaveBeenCalledWith('combatSummary', mockCombatSummary, 'test-campaign');
        expect(storage.set.mock.calls[0][1]).toBe(mockCombatSummary);
        expect(mockSetCombatSummary).toHaveBeenCalledTimes(1);
        const uiSummary = mockSetCombatSummary.mock.calls[0][0];
        expect(uiSummary).not.toBe(mockCombatSummary);
        expect(uiSummary).toEqual(mockCombatSummary);

        expect(buildConditionPopup).toHaveBeenCalledWith({
            roll: 15, bonus: 3, bonusDetail: '(+3 proficiency)', abilityLabel: 'Constitution', conditionLabel: 'Blinded', dc: 12, success: true, rolls: [15], advantage: false, starryDragonFloor: false,
        });
        expect(mockSetConditionPopup).toHaveBeenCalledWith({ success: true });
        expect(logConditionSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: 15, bonus: 3, bonusDetail: '(+3 proficiency)',
            conditionLabel: 'Blinded', abilityLabel: 'Constitution', dc: 12, success: true,
        });
    });

    it('failed save: removes nothing and logs no condition entries, still persists summary, popup + log carry success:false', async () => {
        rollConditionSave.mockResolvedValue(makeFailureRoll());
        const condition = { key: 'blinded', label: 'Blinded', dc: 10, ability: 'con' };

        await createHandler()('Alice', condition);

        expect(removeCondition).not.toHaveBeenCalled();
        expect(removeSlowEffectsForTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(storage.set).toHaveBeenCalledWith('combatSummary', mockCombatSummary, 'test-campaign');
        expect(mockSetCombatSummary).toHaveBeenCalledTimes(1);
        expect(buildConditionPopup).toHaveBeenCalledWith({
            roll: 3, bonus: 2, bonusDetail: '', abilityLabel: 'Constitution', conditionLabel: 'Blinded', dc: 10, success: false, rolls: [3], advantage: false, starryDragonFloor: false,
        });
        expect(logConditionSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: 3, bonus: 2, bonusDetail: '',
            conditionLabel: 'Blinded', abilityLabel: 'Constitution', dc: 10, success: false,
        });
    });

    it('multi-roll advantage + starryDragonFloor pass through to popup and log as dice array (CLA-209)', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll({ roll: 15, bonus: 2, rolls: [5, 15], starryDragonFloor: true }));

        await createHandler()('Alice', { key: 'blinded', label: 'Blinded', dc: 12, ability: 'con' });

        expect(buildConditionPopup).toHaveBeenCalledWith({
            roll: 15, bonus: 2, bonusDetail: '', abilityLabel: 'Constitution', conditionLabel: 'Blinded', dc: 12, success: true, rolls: [5, 15], advantage: true, starryDragonFloor: true,
        });
        expect(logConditionSave).toHaveBeenCalledWith({
            campaignName: 'test-campaign', creatureName: 'Alice', roll: [5, 15], bonus: 2, bonusDetail: '',
            conditionLabel: 'Blinded', abilityLabel: 'Constitution', dc: 12, success: true,
        });
    });

    // ------------------------------------------------------------------
    // Inline spell cleanups on successful saves. One shared shape: find the
    // matching targetEffect → remove the spell's conditions → drain the
    // bucket → log save_result + condition-removed. Tasha's routes TWO input
    // keys ('prone' AND 'incapacitated') to the one cleanup, so it gets a row.
    // ------------------------------------------------------------------
    describe("spell cleanups (Otto's / Tasha's / Confusion)", () => {
        it.each([
            {
                name: "Otto's Irresistible Dance (saving Charmed): removes speed_zero, evicts the emptied targetEffects key, logs both entries",
                save: { key: 'charmed', label: 'Charmed', dc: 15, ability: 'wis' },
                effect: 'ottos_irresistible_dance',
                rollType: 'save-ottos-dance',
                removed: [{ key: 'speed_zero' }],
                removedLog: 'Charmed, Speed 0',
            },
            {
                name: "Tasha's Hideous Laughter (saving Prone): removes prone + incapacitated, evicts the emptied targetEffects key, logs both",
                save: { key: 'prone', label: 'Prone', dc: 10, ability: 'wis' },
                effect: 'tashas_hideous_laughter',
                rollType: 'save-tashas-laughter',
                removed: [{ key: 'prone' }, { key: 'incapacitated' }],
                removedLog: 'Prone, Incapacitated',
            },
            {
                name: "Tasha's cleanup also routes when incapacitated (not prone) is the condition saved",
                save: { key: 'incapacitated', label: 'Incapacitated', dc: 10, ability: 'wis' },
                effect: 'tashas_hideous_laughter',
                rollType: 'save-tashas-laughter',
                removed: [{ key: 'prone' }, { key: 'incapacitated' }],
                removedLog: 'Prone, Incapacitated',
            },
            {
                name: 'Confusion (saving Confused): removes charmed + speed_zero, evicts the emptied targetEffects key, logs both',
                save: { key: 'confused', label: 'Confused', dc: 15, ability: 'wis' },
                effect: 'confusion',
                rollType: 'save-confusion',
                removed: [{ key: 'charmed' }, { key: 'speed_zero' }],
                removedLog: 'Charmed, Speed 0',
            },
        ])('$name', async ({ save, effect, rollType, removed, removedLog }) => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub(teFor(effect)));

            await createHandler()('Alice', save);

            for (const condition of removed) {
                expect(removeCondition).toHaveBeenCalledWith({
                    combatSummary: mockCombatSummary, creatureName: 'Alice', condition,
                    getRuntimeValue: expect.any(Function), setRuntimeValue: expect.any(Function), campaignName: 'test-campaign',
                });
            }
            // Fixture holds the matching te alone → the drain evicts the key.
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
            expect(addEntry).toHaveBeenCalledWith(
                'test-campaign', expect.objectContaining({
                    type: 'save_result', characterName: 'Goblin', rollType,
                    targetName: 'Alice', saveDc: save.dc, saveType: 'WIS', success: true,
                })
            );
            expect(addEntry).toHaveBeenCalledWith(
                'test-campaign', expect.objectContaining({ type: 'condition', action: 'removed', condition: removedLog })
            );
        });
    });

    // ------------------------------------------------------------------
    // Maze escape (SP-080 canon — this lane is the sole live escape-CHECK
    // seam; the dead handleEscape twins were retired 2026-11-29, owner
    // ruling Q6). Escape ENDS the spell: the caster's Maze concentration
    // breaks with the exact release log, and an unrelated caster
    // concentration is never touched.
    // ------------------------------------------------------------------
    it('Maze escape success: clears mazeData + activeConditions, breaks caster Maze concentration with exact SP-080 strings, holds unrelated concentration on rerun', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll({ roll: 18, bonus: 5 }));
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') return teFor('maze', 'Alice', 'Goblin', 20);
            if (key === 'Alice' && prop === 'activeConditions') return ['incapacitated', 'blinded'];
            return null;
        });
        const goblin = mockCombatSummary.creatures.find(c => c.name === 'Goblin');
        goblin.concentration = { spell: 'Maze', dc: 19 };

        await createHandler()('Alice', { key: 'incapacitated', label: 'Incapacitated', dc: 20, ability: 'int' });

        expect(removeMazeEffect).toHaveBeenCalledWith('Alice', 'Goblin', 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'mazeData', null, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Alice', 'activeConditions', ['blinded'], 'test-campaign');
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'save_result', characterName: 'Goblin', rollType: 'save-maze-escape',
                targetName: 'Alice', saveDc: 20, saveType: 'INT', success: true,
                description: 'Alice used its Study action and succeeded on the INT (Investigation) check (18 + 5 = 23 vs DC 20) and escaped the Maze.',
            })
        );
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({ type: 'condition', action: 'removed', condition: 'Incapacitated' })
        );
        // SP-080: escape ends the spell — the caster's Maze concentration breaks
        // with exactly one release log carrying the exact W10-flip description.
        expect(goblin.concentration).toBeNull();
        const releaseLogs = () => addEntry.mock.calls.map(([, e]) => e).filter(e => e?.automationType === 'maze_concentration_released');
        expect(releaseLogs()).toHaveLength(1);
        expect(releaseLogs()[0]).toMatchObject({ type: 'automation', characterName: 'Goblin', abilityName: 'Maze' });
        expect(releaseLogs()[0].description).toBe("Goblin's concentration on Maze ends — Alice escaped the Maze with its Study action.");

        // Identity gate: an unrelated caster concentration survives an escape
        // cleanup, and the rerun emits no second release log.
        goblin.concentration = { spell: 'Hex', dc: 13 };
        await createHandler()('Alice', { key: 'incapacitated', label: 'Incapacitated', dc: 20, ability: 'int' });
        expect(goblin.concentration.spell).toBe('Hex');
        expect(releaseLogs()).toHaveLength(1);
    });

    it('Ray of Enfeeblement success: evicts the emptied targetEffects key, breaks caster concentration, logs save-ends; unrelated caster concentration survives rerun', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll());
        getRuntimeValue.mockImplementation(teStub(teFor('ray_of_enfeeble_debuff', 'Alice', 'Merlin', 17)));
        mockCombatSummary.creatures.push({ name: 'Merlin', type: 'player', concentration: { spell: 'Ray of Enfeeblement', dc: 17 } });

        await createHandler()('Alice', { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: 17, ability: 'con' });

        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        const merlin = mockCombatSummary.creatures.find(c => c.name === 'Merlin');
        expect(merlin.concentration).toBeNull();
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'save_result', characterName: 'Merlin', rollType: 'save-ray-of-enfeeblement',
                targetName: 'Alice', saveDc: 17, saveType: 'CON', success: true,
            })
        );
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'condition', action: 'removed', condition: 'Ray of Enfeeblement debuff',
                note: expect.stringContaining('save ends'),
            })
        );

        // Identity gate: a caster concentrating something else is untouched.
        merlin.concentration = { spell: 'Hex', dc: 13 };
        await createHandler()('Alice', { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: 17, ability: 'con' });
        expect(merlin.concentration.spell).toBe('Hex');
    });

    it('SP-109 slow success: strips its own target effects and logs removal', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll());

        await createHandler()('Goblin', { key: 'slow', label: 'Slow', dc: 17, ability: 'wis' });

        expect(removeCondition).toHaveBeenCalledTimes(1);
        expect(removeSlowEffectsForTarget).toHaveBeenCalledWith('Goblin', 'test-campaign');
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({ type: 'condition', action: 'removed', characterName: 'Goblin', condition: 'Slow effects' }),
        );
    });

    // ------------------------------------------------------------------
    // Dispatch matrix: which keys route to which cleanup, and when.
    // Negative legs run first (they assert global not-called invariants);
    // the positive case-insensitive anchor runs last.
    // ------------------------------------------------------------------
    it('cleanup fires only for a routed key WITH its matching targetEffect; keys dispatch case-insensitively; the retired forcecaged seam stays retired', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll());
        const handler = createHandler();

        // Leg 1: routed keys, NO targetEffects in store → every cleanup guard
        // exits early; only the main-flow removal runs, once per save.
        // ('slow' is deliberately absent — handleSlowSuccess has no te guard;
        // the SP-109 test owns it.)
        for (const key of ['charmed', 'prone', 'incapacitated', 'confused', 'ray_of_enfeeble_debuff']) {
            await handler('Alice', { key, label: 'Anything', dc: 10, ability: 'wis' });
        }
        expect(removeMazeEffect).not.toHaveBeenCalled();
        expect(removeSlowEffectsForTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        // Only the main-flow removal, once per save — no cleanup-side removals.
        expect(removeCondition).toHaveBeenCalledTimes(5);

        // Leg 2: matching targetEffect, unrelated condition key → no cleanup.
        getRuntimeValue.mockImplementation(teStub(teFor('maze')));
        await handler('Alice', { key: 'poisoned', label: 'Poisoned', dc: 15, ability: 'con' });
        expect(removeMazeEffect).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();

        // Leg 3: W17=A regression pin — the forcecaged reroll seam was retired
        // with the app-invented handleForcecageSuccess (the book grants no
        // repeat save). Even with its targetEffect present, a forcecaged-key
        // save fires no cleanup and emits no escape telemetry.
        getRuntimeValue.mockImplementation(teStub(teFor('forcecage')));
        await handler('Alice', { key: 'forcecaged', label: 'Forcecaged', dc: 15, ability: 'cha' });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();

        // Leg 4: case-insensitive dispatch — 'CHARMED' still routes to Otto's
        // cleanup (positive anchor for the matrix).
        getRuntimeValue.mockImplementation(teStub(teFor('ottos_irresistible_dance')));
        await handler('Alice', { key: 'CHARMED', label: 'Charmed', dc: 15, ability: 'wis' });
        expect(removeCondition).toHaveBeenCalledWith({
            combatSummary: mockCombatSummary, creatureName: 'Alice', condition: { key: 'speed_zero' },
            getRuntimeValue: expect.any(Function), setRuntimeValue: expect.any(Function), campaignName: 'test-campaign',
        });
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({ rollType: 'save-ottos-dance', success: true })
        );
    });

    it('failed saves keep their effects: slow te intact, ray logs "kept", caster Maze concentration held', async () => {
        rollConditionSave.mockResolvedValue(makeFailureRoll());
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [
                    ...teFor('ray_of_enfeeble_debuff', 'Alice', 'Merlin', 17),
                    ...teFor('maze', 'Alice', 'Goblin', 20),
                ];
            }
            return null;
        });
        const goblin = mockCombatSummary.creatures.find(c => c.name === 'Goblin');
        goblin.concentration = { spell: 'Maze', dc: 19 };
        const handler = createHandler();

        await handler('Goblin', { key: 'slow', label: 'Slow', dc: 17, ability: 'wis' });
        expect(removeSlowEffectsForTarget).not.toHaveBeenCalled();

        await handler('Alice', { key: 'ray_of_enfeeble_debuff', label: 'Enfeeblement', dc: 17, ability: 'con' });
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'condition', action: 'kept', characterName: 'Alice',
                condition: 'Ray of Enfeeblement debuff', note: expect.stringContaining('continues'),
            })
        );
        expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');

        await handler('Alice', { key: 'incapacitated', label: 'Incapacitated', dc: 20, ability: 'int' });
        expect(removeMazeEffect).not.toHaveBeenCalled();
        expect(goblin.concentration.spell).toBe('Maze');
        expect(addEntry).not.toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({ automationType: 'maze_concentration_released' })
        );
    });

    // ------------------------------------------------------------------
    // Error handling: the single logEntry catch makes log failure
    // seam-independent — cleanup, persistence and popup all still complete.
    // ------------------------------------------------------------------
    it('does not throw when logService.addEntry rejects — cleanup and popup still complete', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll());
        getRuntimeValue.mockImplementation(teStub(teFor('ottos_irresistible_dance')));
        addEntry.mockRejectedValue(new Error('log failure'));

        await expect(createHandler()('Alice', { key: 'charmed', label: 'Charmed', dc: 15, ability: 'wis' }))
            .resolves.toBeUndefined();

        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        expect(storage.set).toHaveBeenCalledWith('combatSummary', mockCombatSummary, 'test-campaign');
        expect(mockSetConditionPopup).toHaveBeenCalledWith({ success: true });
    });
});