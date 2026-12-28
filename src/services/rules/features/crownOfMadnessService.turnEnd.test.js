// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:59:30
// S247 FACE 3 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"): the Crown of Madness turn-END
// repeat-WIS-save consumer (applyCrownOfMadnessTurnEnd — the #756 B/D template;
// holdMonsterService.test.js applyHoldTurnEnd block + blindnessDeafnessService
// .test.js are the shape precedents). BOTH books grant the charmed target an
// end-of-turn repeat WIS save that ENDS THE SPELL on a success: 2014 PHB "Also,
// the target can make a Wisdom saving throw at the end of each of its turns. On
// a success, the spell ends."; 2024 PHB "The target repeats the save at the end
// of each of its turns, ending the spell on itself on a success."
//
// Stateful store fake (the holdMonsterService.test.js method): reads return
// structural clones, writes land in the store (reads-after-writes are honest)
// and are budget-recorded. The producer-side marker stamp (crownRepeatSave on
// the failed-save charmed meta) is pinned in crownOfMadnessHandler.test.js; the
// exact save_result/arm/removed row bytes, the NPC-inline vs PC-queued shapes,
// the loud incomplete-marker refusal, the charm-lane isolation (the charm lane
// writes {dc, ability} with NO marker) and the SELF-CONTAINED marker (dc/ability
// ride ON the marker — a top-level charm-lane overwrite can never mis-roll the
// CoM repeat) own this block. The seam registration runs harmlessly unseeded in
// the navigationHandlers lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

// Consumer-lane collaborators (applyCrownOfMadnessTurnEnd). useRuntimeState /
// logService / savePrompt / combatData are ALSO imported by the handler module —
// loaded here for the CROWN_REPEAT_SAVE_MARKER constant — so every named export
// the handler pulls from a mocked module rides the factory (savePrompt:
// buildSaveDc + createSaveListener + createAutoResolvedSave).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
    buildSaveDc: vi.fn(),
    createAutoResolvedSave: vi.fn(),
}));

// The handler module's remaining collaborators (loaded real in the handler test;
// mocked here so the real-handler import for the constant stays side-effect free).
vi.mock('../../automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn(),
}));

vi.mock('../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/charmSpellUtils.js', () => ({
    rollNpcSave: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
    __esModule: true,
    default: { set: vi.fn() },
}));

import { applyCrownOfMadnessTurnEnd } from './crownOfMadnessService.js';
import { CROWN_REPEAT_SAVE_MARKER } from '../../automation/handlers/spells/crownOfMadnessHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';

const campaignName = 'TestCampaign';
const CASTER = 'TestCaster';
const T1 = 'Goblin';
const PC = 'Elf Mage';

describe('crownOfMadnessService.applyCrownOfMadnessTurnEnd — CoM turn-END repeat save', () => {
    let store, cs, writes, logs, listenerSeeds;

    const jclone = (v) => JSON.parse(JSON.stringify(v));

    function seedTarget(name, bucket) {
        store[name] = jclone(bucket);
    }

    // The SELF-CONTAINED marker: dc + ability ride ON the marker (NOT the meta
    // top level — the charmed slot is shared with the charm lane, whose spread
    // preserves the marker but overwrites a top-level dc/ability).
    function markerMeta(overrides = {}) {
        return {
            [CROWN_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Crown of Madness', dc: 15, ability: 'wis' },
            ...overrides,
        };
    }

    beforeEach(() => {
        vi.resetAllMocks();
        store = {};
        cs = { creatures: [], activeCreatureName: null };
        writes = [];
        logs = [];
        listenerSeeds = [];

        getRuntimeValue.mockImplementation((owner, key) => {
            const bucket = store[owner];
            return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
        });
        setRuntimeValue.mockImplementation((owner, key, value) => {
            if (!store[owner]) store[owner] = {};
            store[owner][key] = jclone(value);
            writes.push({ owner, key, value: jclone(value) });
            return Promise.resolve();
        });
        addEntry.mockImplementation((campaign, entry) => {
            if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on addEntry`);
            logs.push(jclone(entry));
            return Promise.resolve();
        });
        getCombatSummary.mockImplementation((campaign) => {
            if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCombatSummary`);
            return cs;
        });
        // Player legs must seed their prompt outcome explicitly — an unseeded
        // repeat-save prompt is a test bug, so THROW instead of hang.
        createSaveListener.mockImplementation(() => {
            const seed = listenerSeeds.shift();
            if (!seed) throw new Error('[test-fake] unexpected save prompt — seed createSaveListener first');
            return seed;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks(); // always release Math.random + console spies
    });

    const dice = (x) => vi.spyOn(Math, 'random').mockReturnValue(x); // roll = floor(x*20)+1

    // ── Consumer discovery ──

    it('returns handled:false with zero writes/logs/prompts when no crownRepeatSave marker exists — the charm-lane {dc, ability} meta (NO marker) stays out of this lane', async () => {
        // The charm-lane producer shape (charmSpellUtils.applyCharmFailure):
        // charmed + {dc, ability} meta, NO marker — the consumer must not
        // adjudicate (Charm Person/Monster repeats are NOT CoM repeats).
        seedTarget(T1, { activeConditions: ['charmed'], activeConditionMeta: { charmed: { dc: 14, ability: 'wis' } } });

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('guard rails: falsy campaign/target AND the unseeded store all return handled:false with zero side effects — the navigationHandlers seam runs harmlessly wherever it fires (no summary lookup, no writes, no prompts)', async () => {
        expect(await applyCrownOfMadnessTurnEnd(null, T1)).toEqual({ handled: false });
        expect(await applyCrownOfMadnessTurnEnd(campaignName, null)).toEqual({ handled: false });
        // unseeded store — null bucket reads default to empty conditions/meta
        expect(await applyCrownOfMadnessTurnEnd(campaignName, T1)).toEqual({ handled: false });

        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(getCombatSummary).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('returns handled:false when the marker exists but charmed is not in the bucket (wholesale-removal lanes stay clean)', async () => {
        seedTarget(T1, { activeConditions: [], activeConditionMeta: { charmed: markerMeta() } });

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
    });

    // ── NPC auto-roll inline ──

    it('NPC repeat-save SUCCESS: strips charmed + the charmed meta wholesale, stamps the attributed save_result success row + the condition-removed row (exact bytes)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 2 } }];
        seedTarget(T1, { activeConditions: ['charmed', 'frightened'], activeConditionMeta: { charmed: markerMeta() } });
        dice(0.7); // roll 15 + 2 bonus = 17 >= 15 → success

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'charmed', source: CASTER, success: true, roll: 15, total: 17 }] });
        // charmed stripped, frightened KEPT (the strip is condition-scoped).
        expect(store[T1].activeConditions).toEqual(['frightened']);
        // the charmed meta entry dies wholesale (the marker dies with the condition).
        expect(store[T1].activeConditionMeta).toEqual({});
        // one roll, one row — the attributed save_result row.
        const saveRow = logs.find(l => l.type === 'save_result');
        expect(saveRow).toMatchObject({
            type: 'save_result',
            characterName: CASTER,
            rollType: 'save-crown-of-madness-repeat',
            targetName: T1,
            saveDc: 15,
            saveType: 'wis',
            success: true,
            roll: 15,
            total: 17,
            saveBonus: 2,
            description: 'Goblin succeeded on its repeat Wisdom save (DC 15, rolled 15 + 2 = 17) — Crown of Madness ends.',
        });
        // the condition-removed row.
        const removedRow = logs.find(l => l.type === 'condition' && l.action === 'removed');
        expect(removedRow).toMatchObject({
            type: 'condition',
            action: 'removed',
            characterName: T1,
            condition: 'Charmed',
            reason: 'Crown of Madness ends (repeat save succeeded)',
            sourceName: CASTER,
        });
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    it('NPC repeat-save FAILURE: keeps charmed + the marker (the repeat is owed again next turn), stamps the failure row', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: {} }];
        seedTarget(T1, { activeConditions: ['charmed'], activeConditionMeta: { charmed: markerMeta() } });
        dice(0.65); // roll 14 + 0 bonus = 14 < 15 → failure

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'charmed', source: CASTER, success: false, roll: 14, total: 14 }] });
        // condition + marker both survive a failure.
        expect(store[T1].activeConditions).toEqual(['charmed']);
        expect(store[T1].activeConditionMeta.charmed[CROWN_REPEAT_SAVE_MARKER]).toMatchObject({ source: CASTER, dc: 15, ability: 'wis' });
        // ZERO writes on a failure (no strip).
        expect(writes).toHaveLength(0);
        const saveRow = logs.find(l => l.type === 'save_result');
        expect(saveRow).toMatchObject({ success: false, roll: 14, total: 14, saveBonus: 0 });
        expect(saveRow.description).toContain('failed its repeat Wisdom save (DC 15, rolled 14 + 0 = 14) — remains Charmed');
    });

    // ── PC queued prompt ──

    it('PC repeat save: queues a createSaveListener prompt (suppressOutcomeLog) — success strips, the lane stamps its OWN attributed row', async () => {
        cs.creatures = [{ name: PC, type: 'player' }];
        seedTarget(PC, { activeConditions: ['charmed'], activeConditionMeta: { charmed: markerMeta() } });
        listenerSeeds.push({ promptId: 'pc-repeat-prompt', promise: Promise.resolve({ success: true, roll: 18, saveBonus: 1 }) });

        const result = await applyCrownOfMadnessTurnEnd(campaignName, PC);

        expect(result).toEqual({ handled: true, results: [{ condition: 'charmed', source: CASTER, success: true, roll: 18, total: 19 }] });
        expect(createSaveListener).toHaveBeenCalledTimes(1);
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: PC,
            saveType: 'WIS',
            saveDc: 15,
            dcSuccess: 'none',
            sourceName: CASTER,
            condition: 'Crown of Madness (repeat save)',
            suppressOutcomeLog: true,
        });
        // the arm-time ability_use row chronicles the seam firing.
        expect(logs.find(l => l.type === 'ability_use')).toMatchObject({
            type: 'ability_use',
            characterName: CASTER,
            abilityName: 'Crown of Madness',
            description: 'Elf Mage repeats its Wisdom save (DC 15) at the end of its turn.',
            promptId: 'pc-repeat-prompt',
        });
        // the lane stamps its OWN attributed save_result row (the listener's
        // generic outcome row is suppressed — one roll, one row).
        expect(logs.find(l => l.type === 'save_result')).toMatchObject({
            type: 'save_result',
            characterName: CASTER,
            rollType: 'save-crown-of-madness-repeat',
            targetName: PC,
            saveDc: 15,
            saveType: 'wis',
            success: true,
            roll: 18,
            total: 19,
            saveBonus: 1,
            description: 'Elf Mage succeeded on its repeat Wisdom save (DC 15, rolled 18 + 1 = 19) — Crown of Madness ends.',
        });
        expect(store[PC].activeConditions).toEqual([]);
        expect(store[PC].activeConditionMeta).toEqual({});
    });

    // ── Self-contained marker (charm-lane-overwrite resilience) ──

    it('reads dc/ability from the MARKER, not the meta top level — a charm-lane {dc, ability} overwrite cannot mis-roll the CoM repeat', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 0 } }];
        // A later Charm Person overwrote the top-level dc/ability (its spread
        // PRESERVES the CoM marker): top-level dc 99 / ability 'con' are the
        // CHARM's envelope; the marker's own dc 15 / ability 'wis' are CoM's.
        seedTarget(T1, {
            activeConditions: ['charmed'],
            activeConditionMeta: {
                charmed: {
                    dc: 99,
                    ability: 'con',
                    [CROWN_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Crown of Madness', dc: 15, ability: 'wis' },
                },
            },
        });
        dice(0.7); // roll 15 + 0 = 15 >= 15 (the MARKER's dc) → success. A top-level dc 99 read would FAIL.

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result.handled).toBe(true);
        expect(result.results[0]).toMatchObject({ success: true, roll: 15, total: 15 });
        const saveRow = logs.find(l => l.type === 'save_result');
        expect(saveRow).toMatchObject({ saveDc: 15, saveType: 'wis' });
    });

    // ── Loud incomplete-marker refusal (no-fallbacks law) ──

    it.each([
        ['no dc', { source: CASTER, featureName: 'Crown of Madness', ability: 'wis' }],
        ['no source', { featureName: 'Crown of Madness', dc: 15, ability: 'wis' }],
        ['no featureName', { source: CASTER, dc: 15, ability: 'wis' }],
        ['no ability', { source: CASTER, featureName: 'Crown of Madness', dc: 15 }],
    ])('refuses LOUDLY on an incomplete marker (%s) — zero writes, zero rolls, console.error', async (_label, marker) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 2 } }];
        seedTarget(T1, { activeConditions: ['charmed'], activeConditionMeta: { charmed: { [CROWN_REPEAT_SAVE_MARKER]: marker } } });
        dice(0.7);

        const result = await applyCrownOfMadnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain('crownRepeatSave-marked "charmed" on Goblin carries an incomplete marker');
    });
});
