// @maintained-by-ai 2026-11-29
// MA-0501: Cockatrice Petrifying Bite staging (cockatricePetrifyService,
// MA-0248 paralyzingBreathService ladder shape): the 1d4+1 Piercing damage
// rides the ATTACK HIT (dc_success:"full"); the CON save (DC 11, disk canon
// monsters.json Petrifying Bite row save_dc) gates only the ladder. First
// failed save → Restrained + petrifying_bite_staged te; turn-END seam
// repeats the CON save while Restrained — success sheds Restrained and
// retires the ladder, a second failure (repeat save OR fresh bite while
// Restrained) Petrifies. OWNER PETRIFICATION RULING (lane B, 2026-11-29;
// AGENTS.md Data Authority + INDETERMINATE DURATIONS): textbook petrification
// is "until cured" — the invented petrified_hours:24 disk bytes migrated to
// staged_petrify.indefinite:true, and the victim is CLASS 5: NO expiration
// clock, NO sweep marker, drained by NO seam (survives a new initiative
// roll, a short rest AND a long rest) — cleared ONLY by a manual GM action
// (Initiative badge break: createAutoBreakConditionHandler →
// conditionSaveService.removeCondition; the GM-only lane proven by
// CreatureCard.badgeRemoval.test.jsx + saveResultHandlers.test.jsx:214
// ['petrified'] writes) or a future stone-to-flesh cure lane. The
// fix#33-era 14,400-round + until:'combat' legs and the fix#29-era
// "never tick at 9999, drains at the sweep" legs are FLIPPED here to the
// class-5 posture (never tick, never sweep), same pins count, none deleted.
// All four production call sites (saveProcessing, handleNpcSaveDamage,
// SaveAttackAoeModal picker, navigationHandlers turn-END) omit skipSync →
// every write is pinned skipSync:false (SSE must broadcast).
//
// OWNERSHIP: this file owns the service ladder legs (cited by
// MonsterCardModal.cockatrice-regent-bite.test.jsx:12 and
// MonsterCardModal.gorgon-breath.test.jsx:11 — the dc15 'Petrifying Breath'
// + class-5 legs below preserve that citation). Picker wiring
// lives in SaveAttackAoeModal.staged-petrify.test.jsx (which re-runs this
// real service end-to-end), row transport in
// MonsterCardModal.cockatrice-bite.test.jsx, registry bytes in
// targetEffectDefinitions.test.js — not duplicated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    // Reached by the class-5 queue regression below (a real-queue drain pass
    // would strip conditions through the merged-write API, :62).
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    // Read by the class-5 queue regression below (the real queue would anchor
    // appliedRound at the current round IF a clock were ever armed — it is
    // not, and that is the pin).
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import { addEntry } from '../../ui/logService.js';
import {
    stagePetrifyingBiteTargets,
    applyPetrifyingBiteTurnEnd,
    PETRIFYING_BITE_STAGED_TE,
} from './cockatricePetrifyService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';

const campaignName = 'test-campaign';
const caster = 'Cockatrice 1';
const TARGET = 'Bandit 1';

// Byte mirror of stageEffect()'s authored envelope (disk-driven values:
// dc/label ride the call from the monsters.json row; the `indefinite: true`
// byte is the lane-B class-5 verdict — the second failure petrifies until
// cured, no hours byte exists anywhere on the transport).
function makeStagedTe(overrides = {}) {
    return {
        target: TARGET,
        effect: PETRIFYING_BITE_STAGED_TE,
        source: caster,
        condition: 'restrained',
        stage: 'restrained',
        dc: 11,
        saveType: 'CON',
        duration: 'ladder_until_second_failure',
        label: 'Petrifying Bite',
        indefinite: true,
        ...overrides,
    };
}

// Lane-B transport shape (parseStagedPetrifyClause's verdict spread by the
// save seams): { indefinite: true } + saveType/label — no petrifiedHours.
const STAGED_OPTIONS = { indefinite: true, saveType: 'CON', label: 'Petrifying Bite' };

function seedRuntime(teEffects, activeConditions) {
    getRuntimeValue.mockImplementation((target, key) => {
        if (target === 'campaign' && key === 'targetEffects') return teEffects;
        if (target === TARGET && key === 'activeConditions') return activeConditions;
        return null;
    });
}

const condWrites = () => setRuntimeValue.mock.calls.filter(c => c[0] === TARGET && c[1] === 'activeConditions');
const teWrites = () => setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects');
const logEntries = () => addEntry.mock.calls.map(c => c[1]);

beforeEach(() => {
    vi.clearAllMocks();
    // Explicit re-seed: kill every undefined-mock default branch.
    getRuntimeValue.mockReturnValue(null);
    getCombatSummary.mockReturnValue(null);
});

afterEach(() => {
    vi.restoreAllMocks(); // always release Math.random spies
});

describe('MA-0501 cockatricePetrifyService staging (failed rider-save leg)', () => {
    it('first failed bite: Restrained ONLY + exact staged te envelope (class-5 indefinite byte) + ladder-armed log, zero clocks', async () => {
        seedRuntime([], undefined);

        const staged = await stagePetrifyingBiteTargets({
            campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11,
            options: STAGED_OPTIONS,
        });

        expect(staged).toEqual([TARGET]);

        const condWrite = condWrites();
        expect(condWrite).toHaveLength(1);
        expect(condWrite[0][2]).toEqual(['restrained']);
        expect(condWrite[0][3]).toBe(campaignName);
        expect(condWrite[0][4]).toBe(false); // caller-omitted skipSync → broadcast

        const teWrite = teWrites();
        expect(teWrite).toHaveLength(1);
        expect(teWrite[0][2]).toEqual([makeStagedTe()]);

        const condLog = logEntries().find(e => e.type === 'condition' && e.action === 'applied');
        expect(condLog).toMatchObject({
            characterName: TARGET,
            condition: 'Restrained',
            reason: 'Petrifying Bite (failed save)',
            sourceName: caster,
        });
        expect(condLog.note).toContain('second failure Petrifies');
        // Lane-B copy law: the ladder must never promise an auto-end.
        expect(condLog.note).toContain('persists until cured (GM-enforced)');
        expect(condLog.note).not.toContain('24 hours');
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('re-fire bite on a Restrained-staged target: second failure — ATOMIC Restrained→Petrified swap, ladder te retired, CLASS 5: NO clock armed', async () => {
        // Unrelated te alongside the ladder te must survive the splice, and
        // the store array must not be mutated in place (MA-0904: the old
        // remove→apply POST pair raced out of order in live E2E — one write).
        const unrelatedTe = { target: 'Bandit 2', effect: 'frightened', source: 'Hobgoblin 1' };
        const tes = [unrelatedTe, makeStagedTe()];
        seedRuntime(tes, ['restrained']);

        const staged = await stagePetrifyingBiteTargets({
            campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11,
            options: STAGED_OPTIONS,
        });

        expect(staged).toEqual([TARGET]);

        const condWrite = condWrites();
        expect(condWrite).toHaveLength(1);
        expect(condWrite[0][2]).toEqual(['petrified']);

        const teWrite = teWrites();
        expect(teWrite[0][2]).toEqual([unrelatedTe]);
        expect(teWrite[0][2]).not.toBe(tes); // copy, not store mutation

        // CLASS 5 (lane B ruling 2026-11-29): "until cured" arms NO queue
        // entry — no clock, no marker; a manual GM action is the only drain.
        // (Replaces the fix#33-era 14,400-round + until:'combat' pin and the
        // interim fix#40-B 14,400 + until:'longRest' posture, both
        // superseded by the textbook "until cured" finding.)
        expect(addExpiration).not.toHaveBeenCalled();

        const condLog = logEntries().find(e => e.type === 'condition' && e.action === 'applied');
        expect(condLog.condition).toBe('Petrified');
        expect(condLog.reason).toBe('Petrifying Bite (second failed save)');
        expect(condLog.note).toContain('persists until cured');
        expect(condLog.note).toContain('no initiative roll, short rest, or long rest ends it');
        expect(condLog.note).not.toContain('24 hours');
        expect(condLog.note).not.toContain('ends it earlier');
    });

    it('already-Petrified target is skipped even with a stale ladder te: no re-escalation, no clock, no logs', async () => {
        seedRuntime([makeStagedTe()], ['petrified']);

        const staged = await stagePetrifyingBiteTargets({
            campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11,
            options: STAGED_OPTIONS,
        });

        expect(staged).toEqual([]);
        expect(condWrites()).toHaveLength(0);
        expect(teWrites()[0][2]).toEqual([makeStagedTe()]); // untouched
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('MA-0501 turn-END repeat-save repeater', () => {
    it('NPC auto-roll succeeds at the exact DC boundary (roll + con bonus === te dc): ladder retired, Restrained shed, no clock', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: 0 } }],
        });
        seedRuntime([makeStagedTe()], ['restrained']);
        vi.spyOn(Math, 'random').mockReturnValue(0.5); // 1d4-style seam → nat 11

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET);

        expect(result).toEqual({ handled: true, success: true, roll: 11, total: 11 });

        const saveLog = logEntries().find(e => e.rollType === 'save-petrifying-repeat');
        expect(saveLog).toMatchObject({ saveType: 'CON', saveDc: 11, roll: 11, total: 11, success: true });

        expect(teWrites()).toHaveLength(0); // ladder fully retired → drain-to-evict DELETEs the key
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(condWrites()[0][2]).toEqual([]); // Restrained shed
        expect(addExpiration).not.toHaveBeenCalled();

        const removeLog = logEntries().find(e => e.type === 'condition' && e.action === 'removed');
        expect(removeLog.condition).toBe('Restrained');
        expect(removeLog.reason).toBe('Petrifying Bite ends (repeat save succeeded)');
    });

    it('NPC auto-roll fails: second failure — atomic Petrified swap, CLASS 5 (no clock), exact save/condition log copy', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: 0 } }],
        });
        seedRuntime([makeStagedTe()], ['restrained']);
        vi.spyOn(Math, 'random').mockReturnValue(0); // nat 1

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET);

        expect(result).toEqual({ handled: true, success: false, roll: 1, total: 1 });

        const condWrite = condWrites();
        expect(condWrite).toHaveLength(1);
        expect(condWrite[0][2]).toEqual(['petrified']);
        expect(condWrite[0][4]).toBe(false); // turn-END seam omits skipSync → broadcast

        expect(teWrites()).toHaveLength(0); // drain-to-evict: last row retired → DELETE, never []
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);

        // CLASS 5: no clock, no marker — see the escalation pin above.
        expect(addExpiration).not.toHaveBeenCalled();

        const saveLog = logEntries().find(e => e.rollType === 'save-petrifying-repeat');
        expect(saveLog.description).toContain('becomes Petrified (persists until cured, GM-enforced)');
        expect(saveLog.description).not.toContain('24 hours');

        const condLog = logEntries().find(e => e.type === 'condition' && e.action === 'applied');
        expect(condLog.condition).toBe('Petrified');
        expect(condLog.reason).toBe('Petrifying Bite (second failed save)');
    });

    it('PC target repeats through the queued save prompt: exact CON/DC-11 envelope, result passthrough', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: 'AberrantSorcerer', type: 'player', saveBonuses: { con: -1 } }],
        });
        getRuntimeValue.mockImplementation((target, key) => {
            if (target === 'campaign' && key === 'targetEffects') return [makeStagedTe({ target: 'AberrantSorcerer' })];
            if (target === 'AberrantSorcerer' && key === 'activeConditions') return ['restrained'];
            return null;
        });
        createSaveListener.mockReturnValue({
            promptId: 'petrify-repeat',
            promise: Promise.resolve({ success: false, roll: 3, saveBonus: -1, total: 2 }),
        });

        const result = await applyPetrifyingBiteTurnEnd(campaignName, 'AberrantSorcerer');

        expect(createSaveListener).toHaveBeenCalledTimes(1);
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: 'AberrantSorcerer',
            saveType: 'CON',
            saveDc: 11,
            dcSuccess: 'none',
            sourceName: caster,
            condition: 'Petrifying Bite (repeat save)',
        });
        expect(result).toEqual({ handled: true, success: false, roll: 3, total: 2 });
    });

    it.each([
        ['no staged te at all', []],
        ['near-miss sibling ladder key paralyzing_staged (Silver Dragon stays inert)', [makeStagedTe({ effect: 'paralyzing_staged' })]],
        ['near-miss sibling ladder key eye_ray_petrifying (Beholder stays inert)', [makeStagedTe({ effect: 'eye_ray_petrifying' })]],
        ['own te but Petrified stage (class-5 hold — never re-rolled, never swept; manual GM break only)', [makeStagedTe({ stage: 'petrified', condition: 'petrified' })]],
        ['own te belonging to another target', [makeStagedTe({ target: 'Other' })]],
    ])('turn-END stays fully inert (%s): handled:false, zero writes/logs/clocks/prompts', async (_label, tes) => {
        seedRuntime(tes, ['restrained']);

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET);

        expect(result).toEqual({ handled: false });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(createSaveListener).not.toHaveBeenCalled();
    });
});

// MA-0904: the SAME ladder consumer adjudicates picker-armed te (Gorgon
// Petrifying Breath cone). Picker wiring is owned by
// SaveAttackAoeModal.staged-petrify.test.jsx; this leg pins the cited
// parametrisation — dc/label are carried by the te, not hardcoded to the
// Cockatrice defaults; the class-5 verdict is universal.
describe('MA-0904 picker-armed Gorgon cone ladder (shared MA-0501 ladder)', () => {
    it('turn-END repeat save uses the te-carried DC 15 and Petrifying Breath copy: fail escalates to Petrified CLASS 5 (no clock)', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: -19 } }],
        });
        seedRuntime([makeStagedTe({ dc: 15, label: 'Petrifying Breath', source: 'Gorgon 1' })], ['restrained']);
        vi.spyOn(Math, 'random').mockReturnValue(0.5); // nat 11 + (-19) = -8 < 15

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET);

        expect(result).toEqual({ handled: true, success: false, roll: 11, total: -8 });

        const saveLog = logEntries().find(e => e.rollType === 'save-petrifying-repeat');
        expect(saveLog).toMatchObject({ saveDc: 15, success: false });
        expect(saveLog.description).toContain('DC 15');
        expect(saveLog.description).toContain('persists until cured');
        expect(saveLog.description).not.toContain('24 hours');

        // CLASS 5 (lane B ruling 2026-11-29): the cone ladder escalates with
        // NO clock armed — same posture as the bite.
        expect(addExpiration).not.toHaveBeenCalled();

        const condLog = logEntries().find(e => e.type === 'condition' && e.action === 'applied');
        expect(condLog.condition).toBe('Petrified');
        expect(condLog.reason).toBe('Petrifying Breath (second failed save)');
    });
});

// CLASS-5 REGRESSION (lane B ruling 2026-11-29, replaces the fix#33-era
// owner-law finite-clock regression): a Petrified victim arms NO expiration
// entry — no clock, no marker. Run the REAL expirationQueue consumer over the
// escalations: nothing is ever registered, and no seam — round tick, new
// initiative roll, short rest, OR long rest — can drain a state the queue
// never held. "Never tick, never sweep"; the only drain is a manual GM action
// (Initiative badge break lane, cited in the header) or a future cure spell.
describe('cockatrice class-5 petrification (2026-11-29 lane-B duration regression)', () => {
    it('escalation registers NO queue entry; the victim survives round ticks and every sweep seam', async () => {
        vi.clearAllMocks();
        const queue = await vi.importActual('../effects/expirationQueue.js');

        // Store-backed so the two bites actually walk the ladder
        // (stage 1 → second failure escalates class-5).
        const store = { targetEffects: [], activeConditions: [], pendingExpirations: null };
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return store.targetEffects;
            if (name === TARGET && key === 'activeConditions') return store.activeConditions;
            if (name === caster && key === 'pendingExpirations') return store.pendingExpirations;
            return null;
        });
        setRuntimeValue.mockImplementation((name, key, value) => {
            if (name === 'campaign' && key === 'targetEffects') store.targetEffects = value;
            if (name === TARGET && key === 'activeConditions') store.activeConditions = value;
            if (name === caster && key === 'pendingExpirations') store.pendingExpirations = value;
        });
        // Drain-to-evict mirror: deleting the te key reads back as an empty
        // bucket (every consumer guards with `|| []`).
        deleteRuntimeKey.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') store.targetEffects = [];
        });

        const options = { indefinite: true, saveType: 'CON', label: 'Petrifying Bite' };
        await stagePetrifyingBiteTargets({ campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11, options });
        expect(addExpiration).not.toHaveBeenCalled(); // stage 1 never clocks
        await stagePetrifyingBiteTargets({ campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11, options });

        // The escalation itself arms nothing — no clock, no marker (the
        // fix#33-era args.rounds:14400 / args.until:'combat' pins are
        // superseded; no marker class ever owns this state).
        expect(addExpiration).not.toHaveBeenCalled();
        expect(store.pendingExpirations).toBeNull(); // the queue was never touched
        expect(store.activeConditions).toEqual(['petrified']);
        expect(store.targetEffects).toEqual([]); // ladder te retired at escalation

        // Real-queue drain passes stay inert at EVERY seam: round-seam
        // processing (class-agnostic counts) and all three sweep classes
        // (expirationQueue SWEEP_CLASS_SEAMS — an unregistered/unmarked entry
        // drains nowhere by construction).
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(queue.processExpirationList(store.pendingExpirations, 9999, caster, campaignName, TARGET))
            .toEqual({ processed: [], expiredCount: 0, changed: false });
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: caster, seam: 'newCombat' })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: caster, seam: 'shortRest' })).toBe(0);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: caster, seam: 'longRest' })).toBe(0);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();

        // State survives all seams — only the manual GM break lane clears it.
        expect(store.activeConditions).toEqual(['petrified']);
        expect(store.pendingExpirations).toBeNull();
    });
});
