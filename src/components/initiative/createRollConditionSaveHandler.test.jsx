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
 *    fixpass#1279 (S251 F2): the Ray cleanup serves BOTH faces — the 2024
 *    debuff te and the 2014 half-damage te share the book's end-of-turn
 *    semantics (success ends the spell); the audit copy is per-face (the 2014
 *    failure log carries the 2014 rider copy, never the 2024 -1d8/Disadvantage
 *    text).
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
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
// 4.1 (#952 scope addition): the escape lane's condition claims derive from
// the te's own `conditions` stamp, so the escape-lane fixtures stamp what
// the spell lanes stamp — 5e Otto's ['speed_zero'], 2024 Otto's / Confusion
// ['charmed','speed_zero'], Tasha's ['prone','incapacitated'] (both its
// producers — spell handler + cast modal — stamp the same 2 keys). Effects
// whose escape text never reads the stamp (maze / ray / forcecage legs) omit it.
function teFor(effect, target = 'Alice', source = 'Goblin', dc = 15, conditions) {
    const te = { target, effect, source, dc };
    if (conditions !== undefined) te.conditions = conditions;
    return [te];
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
        // F26: the fixtures carry a legal dc so the STRUCTURAL branches stay
        // the tested face — the seam's own dc gate (hasRollableSaveDc, owner
        // ruling 2026-11-09 "no DC, no roll") runs ahead of these guards and
        // would refuse a dc-less row before it ever reached them.
        await createHandler({ combatSummary: null })('Alice', { key: 'blinded', label: 'Blinded', dc: 12, ability: 'con' });
        await createHandler()('NonExistent', { key: 'blinded', label: 'Blinded', dc: 12, ability: 'con' });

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
    // F26 (owner ruling 2026-11-09 "no DC, no roll"): the chokepoint's own
    // validate-first dc gate — mirrors #968's resolveTeSaveDc contract
    // (loud console.error naming the seam + the offending condition, honest
    // refusal, zero writes). The badge edges gate dc-less dispatch today
    // (#952 click gate + #968 builder normalizer); this pins the seam itself.
    // ------------------------------------------------------------------
    describe('F26 dc gate — no DC, no roll at the seam', () => {
        let errSpy;
        beforeEach(() => {
            errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        });
        afterEach(() => {
            errSpy.mockRestore();
        });

        it.each([
            ['no dc key at all', {}],
            ['dc: undefined', { dc: undefined }],
            ['dc: null (the live protection_from_poison te shape)', { dc: null }],
            ['dc: 0 (the DC-0 auto-success face)', { dc: 0 }],
            ['dc: "" (blank string)', { dc: '' }],
            ['dc: "abc" (corrupt string)', { dc: 'abc' }],
            ['dc: true (corrupt boolean)', { dc: true }],
            ['dc: -5 (negative — also an auto-success face)', { dc: -5 }],
        ])('refuses %s — loud error, no roll, zero writes', async (_face, dcFace) => {
            const condition = { key: 'blinded', label: 'Blinded', ability: 'con', ...dcFace };

            await createHandler()('Alice', condition);

            // The loud face: names the seam + the offending condition key.
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy.mock.calls[0][0]).toContain('createRollConditionSaveHandler');
            expect(errSpy.mock.calls[0][0]).toContain('blinded');
            // Zero writes / zero claims: the roll never runs, nothing is
            // removed, no popup, no audit row, no persistence, no runtime
            // bucket touched.
            expect(rollConditionSave).not.toHaveBeenCalled();
            expect(removeCondition).not.toHaveBeenCalled();
            expect(buildConditionPopup).not.toHaveBeenCalled();
            expect(mockSetConditionPopup).not.toHaveBeenCalled();
            expect(logConditionSave).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
        });

        it.each([
            ['numeric dc (the spell/te lanes)', 15],
            ['string dc (the EffectAdder conditions lane)', '15'],
        ])('control: %s passes the gate and the save resolves', async (_face, dc) => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());

            await createHandler()('Alice', { key: 'blinded', label: 'Blinded', dc, ability: 'con' });

            expect(errSpy).not.toHaveBeenCalled();
            expect(rollConditionSave).toHaveBeenCalledTimes(1);
            expect(rollConditionSave.mock.calls[0][0].condition).toMatchObject({ dc });
        });
    });

    // ------------------------------------------------------------------
    // Inline spell cleanups on successful saves. One shared shape: find the
    // matching targetEffect → remove the spell's conditions → drain the
    // bucket → log save_result + condition-removed. Tasha's routes TWO input
    // keys ('prone' AND 'incapacitated') to the one cleanup, so it gets a row.
    // ------------------------------------------------------------------
    describe("spell cleanups (Otto's / Tasha's / Confusion)", () => {
        // 4.1 (owner ruling 2026-12-21, #952 scope addition; Tasha's twin
        // fixpass#963): the Otto's, Tasha's and Confusion escape
        // texts/rows DERIVE from the te's conditions stamp — each row stamps
        // what its spell lane stamps and pins the exact description bytes.
        // The 5e face stamps ['speed_zero'] and may never claim Charmed (own
        // negative test below); the 2024 face stamps ['charmed','speed_zero']
        // and claims both truthfully. Tasha's has no edition divergence —
        // both producers stamp ['prone','incapacitated'] and claim both.
        it.each([
            {
                name: "Otto's Irresistible Dance — 2024 face (saving Charmed): removes speed_zero, evicts the emptied targetEffects key, logs both entries",
                save: { key: 'charmed', label: 'Charmed', dc: 15, ability: 'wis' },
                effect: 'ottos_irresistible_dance',
                teConditions: ['charmed', 'speed_zero'],
                rollType: 'save-ottos-dance',
                removed: [{ key: 'speed_zero' }],
                removedLog: 'Charmed, Speed 0',
                description: "Alice succeeded on WIS save against Otto's Irresistible Dance. The spell ends; Charmed and Speed 0 removed.",
            },
            {
                name: "Otto's Irresistible Dance — 5e face (saving Speed 0): the ['speed_zero'] stamp enumerates ONLY Speed 0",
                save: { key: 'speed_zero', label: 'Speed 0', dc: 15, ability: 'wis' },
                effect: 'ottos_irresistible_dance',
                teConditions: ['speed_zero'],
                rollType: 'save-ottos-dance',
                removed: [{ key: 'speed_zero' }],
                removedLog: 'Speed 0',
                description: "Alice succeeded on WIS save against Otto's Irresistible Dance. The spell ends; Speed 0 removed.",
            },
            {
                name: "Tasha's Hideous Laughter (saving Prone): removes prone + incapacitated, evicts the emptied targetEffects key, logs both",
                save: { key: 'prone', label: 'Prone', dc: 10, ability: 'wis' },
                effect: 'tashas_hideous_laughter',
                teConditions: ['prone', 'incapacitated'],
                rollType: 'save-tashas-laughter',
                removed: [{ key: 'prone' }, { key: 'incapacitated' }],
                removedLog: 'Prone, Incapacitated',
                description: "Alice succeeded on WIS save against Tasha's Hideous Laughter. The spell ends; Prone and Incapacitated removed.",
            },
            {
                name: "Tasha's cleanup also routes when incapacitated (not prone) is the condition saved",
                save: { key: 'incapacitated', label: 'Incapacitated', dc: 10, ability: 'wis' },
                effect: 'tashas_hideous_laughter',
                teConditions: ['prone', 'incapacitated'],
                rollType: 'save-tashas-laughter',
                removed: [{ key: 'prone' }, { key: 'incapacitated' }],
                removedLog: 'Prone, Incapacitated',
                description: "Alice succeeded on WIS save against Tasha's Hideous Laughter. The spell ends; Prone and Incapacitated removed.",
            },
            {
                name: 'Confusion (saving Confused): removes incapacitated + speed_zero, evicts the emptied targetEffects key, logs both',
                save: { key: 'confused', label: 'Confused', dc: 15, ability: 'wis' },
                effect: 'confusion',
                teConditions: ['incapacitated', 'speed_zero'],
                rollType: 'save-confusion',
                removed: [{ key: 'incapacitated' }, { key: 'speed_zero' }],
                removedLog: 'Incapacitated, Speed 0',
                description: 'Alice succeeded on WIS save against Confusion. The spell ends; Incapacitated and Speed 0 removed.',
            },
        ])('$name', async ({ save, effect, teConditions, rollType, removed, removedLog, description }) => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub(teFor(effect, 'Alice', 'Goblin', save.dc, teConditions)));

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
                    ...(description ? { description } : {}),
                })
            );
            expect(addEntry).toHaveBeenCalledWith(
                'test-campaign', expect.objectContaining({ type: 'condition', action: 'removed', condition: removedLog })
            );
        });

        // 4.1 negative face (strongest form): the 5e stamp's escape footprint
        // carries NO Charmed claim ANYWHERE — every logged row serialized.
        it("4.1: the 5e Otto's escape claims no Charmed anywhere — every log row scanned, the condition row reads 'Speed 0'", async () => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub(teFor('ottos_irresistible_dance', 'Alice', 'Goblin', 15, ['speed_zero'])));

            await createHandler()('Alice', { key: 'speed_zero', label: 'Speed 0', dc: 15, ability: 'wis' });

            const entries = addEntry.mock.calls.map(([, entry]) => entry);
            expect(entries).toHaveLength(2); // save_result + the derived condition row
            expect(entries[0]).toMatchObject({
                type: 'save_result', rollType: 'save-ottos-dance', success: true,
                description: "Alice succeeded on WIS save against Otto's Irresistible Dance. The spell ends; Speed 0 removed.",
            });
            expect(entries[1]).toMatchObject({ type: 'condition', action: 'removed', condition: 'Speed 0' });
            // The lie family, killed at the root: no 'charmed' string in ANY
            // field of ANY escape row (description/reason/note/condition).
            expect(JSON.stringify(entries)).not.toMatch(/charmed/i);
        });

        // 4.1 negative face: a confusion te stamped WITHOUT conditions
        // (Demogorgon Confusing Gaze — registerTargetEffect shape; the 1d10
        // behavior is GM-enforced) ends the spell claiming NO conditions:
        // save_result only, zero condition rows, zero Charmed/Speed claims.
        it('4.1: an unstamped confusion te (Demogorgon shape) claims no conditions — save_result only, no condition row', async () => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub([{ target: 'Alice', effect: 'confusion', source: 'Goblin' }]));

            await createHandler()('Alice', { key: 'confused', label: 'Confused', dc: 15, ability: 'wis' });

            const entries = addEntry.mock.calls.map(([, entry]) => entry);
            expect(entries).toHaveLength(1);
            expect(entries[0]).toMatchObject({
                type: 'save_result', rollType: 'save-confusion', success: true,
                description: 'Alice succeeded on WIS save against Confusion. The spell ends.',
            });
            expect(JSON.stringify(entries)).not.toMatch(/charmed|speed 0/i);
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        });

        // 4.3 negative face (strongest form): the STAMPED confusion escape
        // footprint carries NO Charmed claim ANYWHERE — every logged row
        // serialized. A confused creature is NOT charmed (owner ruling 4.3);
        // the escape removes the conditions the re-model actually stamped.
        it('4.3: the stamped confusion escape claims no Charmed anywhere — every log row scanned, the condition row reads "Incapacitated, Speed 0"', async () => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub(teFor('confusion', 'Alice', 'Goblin', 15, ['incapacitated', 'speed_zero'])));

            await createHandler()('Alice', { key: 'confused', label: 'Confused', dc: 15, ability: 'wis' });

            const entries = addEntry.mock.calls.map(([, entry]) => entry);
            expect(entries).toHaveLength(2); // save_result + the derived condition row
            expect(entries[0]).toMatchObject({
                type: 'save_result', rollType: 'save-confusion', success: true,
                description: 'Alice succeeded on WIS save against Confusion. The spell ends; Incapacitated and Speed 0 removed.',
            });
            expect(entries[1]).toMatchObject({ type: 'condition', action: 'removed', condition: 'Incapacitated, Speed 0' });
            // The lie family, killed at the root: no 'charmed' string in ANY
            // field of ANY escape row (description/reason/note/condition).
            expect(JSON.stringify(entries)).not.toMatch(/charmed/i);
        });

        // 4.1 negative face (Tasha's twin of the Demogorgon shape): a tashas
        // te stamped WITHOUT conditions ends the spell claiming NO conditions —
        // save_result only, zero condition rows, no Prone/Incapacitated claim
        // in ANY field.
        it('4.1: an unstamped Tasha\'s te claims no conditions — save_result only, no condition row', async () => {
            rollConditionSave.mockResolvedValue(makeSuccessRoll());
            getRuntimeValue.mockImplementation(teStub([{ target: 'Alice', effect: 'tashas_hideous_laughter', source: 'Goblin' }]));

            await createHandler()('Alice', { key: 'prone', label: 'Prone', dc: 10, ability: 'wis' });

            const entries = addEntry.mock.calls.map(([, entry]) => entry);
            expect(entries).toHaveLength(1);
            expect(entries[0]).toMatchObject({
                type: 'save_result', rollType: 'save-tashas-laughter', success: true,
                description: "Alice succeeded on WIS save against Tasha's Hideous Laughter. The spell ends.",
            });
            expect(JSON.stringify(entries)).not.toMatch(/prone|incapacitated/i);
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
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

    // fixpass#1279 (S251 F2): the 2014 attack face's repeat-save lane — the
    // SAME book semantics as the 2024 face above ("On a success, the spell
    // ends." — PHB p.269), the te key selects the face + its rider copy.
    it('Ray of Enfeeblement 2014 half-damage success: evicts the te, breaks caster concentration, logs the 2014 face copy; unrelated caster concentration survives rerun', async () => {
        rollConditionSave.mockResolvedValue(makeSuccessRoll());
        getRuntimeValue.mockImplementation(teStub(teFor('ray_of_enfeeble_half_damage', 'Alice', 'Merlin', 17)));
        mockCombatSummary.creatures.push({ name: 'Merlin', type: 'player', concentration: { spell: 'Ray of Enfeeblement', dc: 17 } });

        await createHandler()('Alice', { key: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', dc: 17, ability: 'con' });

        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        const merlin = mockCombatSummary.creatures.find(c => c.name === 'Merlin');
        expect(merlin.concentration).toBeNull();
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'save_result', characterName: 'Merlin', rollType: 'save-ray-of-enfeeblement',
                targetName: 'Alice', saveDc: 17, saveType: 'CON', success: true,
                description: 'Alice succeeded on CON save against Ray of Enfeeblement. The spell ends; the half-damage effect is removed.',
            })
        );
        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'condition', action: 'removed', condition: 'Ray of Enfeeblement (half damage)',
                note: expect.stringContaining('save ends'),
            })
        );

        // Identity gate: a caster concentrating something else is untouched.
        merlin.concentration = { spell: 'Hex', dc: 13 };
        await createHandler()('Alice', { key: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', dc: 17, ability: 'con' });
        expect(merlin.concentration.spell).toBe('Hex');
    });

    it('Ray of Enfeeblement 2014 half-damage failure: logs "kept" with the 2014 rider copy — never the 2024 -1d8/Disadvantage text', async () => {
        rollConditionSave.mockResolvedValue(makeFailureRoll());
        getRuntimeValue.mockImplementation(teStub(teFor('ray_of_enfeeble_half_damage', 'Alice', 'Merlin', 17)));

        await createHandler()('Alice', { key: 'ray_of_enfeeble_half_damage', label: 'Enfeeblement (Half Damage)', dc: 17, ability: 'con' });

        expect(addEntry).toHaveBeenCalledWith(
            'test-campaign', expect.objectContaining({
                type: 'condition', action: 'kept', characterName: 'Alice',
                condition: 'Ray of Enfeeblement (half damage)',
                note: 'Alice failed the CON repeat save; Enfeeblement continues (the target deals only half damage with weapon attacks that use Strength).',
            })
        );
        // Falsifier (#1276 F2): the 2024 rider text never leaks onto the 2014 face.
        const keptNote = addEntry.mock.calls.map(([, e]) => e).find(e => e?.action === 'kept')?.note;
        expect(keptNote).not.toContain('-1d8');
        expect(keptNote).not.toContain('Disadvantage');
        // The failed save keeps the effect — nothing evicted.
        expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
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
        // the SP-109 test owns it. fixpass#1279 S251 F2: the 2014 half-damage
        // key joins the routed-key list — its no-te early return is pinned here.)
        for (const key of ['charmed', 'prone', 'incapacitated', 'confused', 'ray_of_enfeeble_debuff', 'ray_of_enfeeble_half_damage']) {
            await handler('Alice', { key, label: 'Anything', dc: 10, ability: 'wis' });
        }
        expect(removeMazeEffect).not.toHaveBeenCalled();
        expect(removeSlowEffectsForTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        // Only the main-flow removal, once per save — no cleanup-side removals.
        expect(removeCondition).toHaveBeenCalledTimes(6);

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