// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0501 Cockatrice Petrifying Bite + MA-0904 shared staged-petrify ladder
// (cockatricePetrifyService): the 1d4+1 Piercing damage rides the ATTACK HIT;
// the CON save (DC/label carried by the authored row's te) gates the ladder.
// First failure → Restrained + petrifying_bite_staged te; the turn-END seam
// repeats the save while Restrained — success sheds Restrained and retires
// the ladder, a second failure (repeat save OR fresh bite while staged)
// Petrifies ATOMICALLY (one activeConditions write, MA-0904: the old
// remove→apply POST pair raced out of order in live E2E — the stale "[]"
// landed after "[petrified]" and wiped the condition).
//
// CLASS-5 DURATION LAW (owner petrification ruling 2026-11-29; AGENTS.md
// Data Authority + INDETERMINATE DURATIONS): textbook petrification is "until
// cured" — the invented petrified_hours:24 disk bytes migrated to the
// `indefinite: true` te byte (the '24 hours' negative pins below are the
// regression locks). The victim arms NO expiration clock and NO sweep marker,
// survives every seam (new initiative roll, short rest, long rest), and is
// cleared ONLY by a manual GM action (Initiative badge break →
// conditionSaveService.removeCondition; lane proven in
// CreatureCard.badgeRemoval.test.jsx + saveResultHandlers.test.jsx) or a
// future stone-to-flesh cure lane.
//
// OWNERSHIP: the queue-side contract for unmarked entries ("indeterminate
// shapes survive EVERY seam") is owned by expirationQueue.test.js; picker
// wiring → SaveAttackAoeModal.staged-petrify.test.jsx; row transport/parse →
// MonsterCardModal.cockatrice-bite.test.jsx and
// MonsterCardModal.gorgon-breath.test.jsx (both cite this file for ladder
// adjudication); registry bytes → targetEffectDefinitions.test.js. None of
// that is duplicated here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

// The service NEVER imports expirationQueue (class 5 arms nothing) — this
// mock makes any future clock-arming call land on a spy the CLASS-5 pins
// below assert against.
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
// byte is the class-5 verdict — the second failure petrifies until cured,
// no hours byte exists anywhere on the transport).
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

// Class-5 transport shape (parseStagedPetrifyClause's verdict spread by the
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
        // the store array must not be mutated in place — one write, one POST.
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

        // CLASS 5 (owner ruling 2026-11-29): "until cured" arms NO queue
        // entry — no clock, no marker; a manual GM action is the only drain.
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
    // F25 census 2026-12-21 FLIP (no-fallbacks law): the retired `?? 11` was a
    // FABRICATION on this MULTI-monster lane — the staged_petrify rows author
    // per-monster statblock DCs (Cockatrice 11 / Cockatrice Regent 14 / Gorgon
    // 15); this suite's own MA-0904 pin states dc/label/source are CARRIED BY
    // THE TE, never hardcoded to the Cockatrice defaults. A dc-less te is a
    // data hole: REFUSE the repeat save LOUDLY, zero writes.
    it('F25 flip: a dc-less staged te is REFUSED LOUDLY — handled:false, ZERO writes/logs/clocks, condition + te byte-untouched, loud console.error naming the missing dc', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: 0 } }], // would roll-and-escalate at a NaN DC — proves the refusal short-circuits
        });
        const dcLess = makeStagedTe();
        delete dcLess.dc;
        seedRuntime([dcLess], ['restrained']);

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET); // NO dice — a refusal rolls nothing

        expect(result).toEqual({ handled: false });
        expect(getCombatSummary).not.toHaveBeenCalled(); // short-circuits BEFORE any roll machinery
        expect(condWrites()).toHaveLength(0);
        expect(teWrites()).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(logEntries()).toHaveLength(0);
        expect(err).toHaveBeenCalledWith(expect.stringContaining('[cockatricePetrifyService]'));
        expect(err.mock.calls.some(c => String(c[0]).includes('carries NO dc'))).toBe(true);
    });

    it('NPC auto-roll succeeds at the exact DC boundary (roll + con bonus === te dc): ladder retired, Restrained shed, no clock', async () => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: 0 } }],
        });
        seedRuntime([makeStagedTe()], ['restrained']);
        vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 seam: floor(0.5*20)+1 = nat 11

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

    // MA-0904: the SAME ladder consumer adjudicates picker-armed te (Gorgon
    // Petrifying Breath cone) — the two rows pin that dc/label/source are
    // carried by the te, never hardcoded to the Cockatrice defaults; the
    // class-5 verdict is universal. Picker wiring is owned by
    // SaveAttackAoeModal.staged-petrify.test.jsx.
    it.each([
        ['bite ladder — te default DC 11', { dc: 11, label: 'Petrifying Bite', source: caster, conBonus: 0, randomValue: 0, roll: 1, total: 1 }],
        ['Gorgon cone ladder — te-carried DC 15 + Petrifying Breath copy', { dc: 15, label: 'Petrifying Breath', source: 'Gorgon 1', conBonus: -19, randomValue: 0.5, roll: 11, total: -8 }],
    ])('NPC auto-roll fails (%s): second failure — ATOMIC Restrained→Petrified swap, CLASS 5 (no clock), exact copy', async (_label, cfg) => {
        getCombatSummary.mockReturnValue({
            creatures: [{ name: TARGET, type: 'npc', saveBonuses: { con: cfg.conBonus } }],
        });
        seedRuntime([makeStagedTe({ dc: cfg.dc, label: cfg.label, source: cfg.source })], ['restrained']);
        vi.spyOn(Math, 'random').mockReturnValue(cfg.randomValue);

        const result = await applyPetrifyingBiteTurnEnd(campaignName, TARGET);

        expect(result).toEqual({ handled: true, success: false, roll: cfg.roll, total: cfg.total });

        // ATOMIC swap (MA-0904): one authoritative activeConditions write.
        const condWrite = condWrites();
        expect(condWrite).toHaveLength(1);
        expect(condWrite[0][2]).toEqual(['petrified']);
        expect(condWrite[0][4]).toBe(false); // turn-END seam omits skipSync → broadcast

        // Drain-to-evict: the last ladder row retired → DELETE the key, never [].
        expect(teWrites()).toHaveLength(0);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);

        // CLASS 5 (owner ruling 2026-11-29): "until cured" arms NO clock, NO
        // sweep marker — only a manual GM action drains the state.
        expect(addExpiration).not.toHaveBeenCalled();

        const saveLog = logEntries().find(e => e.rollType === 'save-petrifying-repeat');
        expect(saveLog).toMatchObject({ saveType: 'CON', saveDc: cfg.dc, success: false });
        expect(saveLog.description).toContain(`DC ${cfg.dc}`);
        expect(saveLog.description).toContain('becomes Petrified (persists until cured, GM-enforced)');
        expect(saveLog.description).not.toContain('24 hours');

        const condLog = logEntries().find(e => e.type === 'condition' && e.action === 'applied');
        expect(condLog.condition).toBe('Petrified');
        expect(condLog.reason).toBe(`${cfg.label} (second failed save)`);
    });

    it('PC target repeats through the queued save prompt: exact CON/DC-11 envelope, result passthrough, failed prompt lands the class-5 escalation on the PC', async () => {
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

        // The failed prompt lands the same class-5 escalation as the NPC lane:
        // atomic Restrained→Petrified on the PC's OWN conditions + ladder
        // retired (drain-to-evict DELETE), no clock armed.
        const pcCondWrites = setRuntimeValue.mock.calls.filter(c => c[0] === 'AberrantSorcerer' && c[1] === 'activeConditions');
        expect(pcCondWrites).toHaveLength(1);
        expect(pcCondWrites[0][2]).toEqual(['petrified']);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it.each([
        ['no staged te at all', []],
        ['near-miss sibling ladder keys paralyzing_staged + eye_ray_petrifying (Silver Dragon / Beholder stay inert)', [makeStagedTe({ effect: 'paralyzing_staged' }), makeStagedTe({ effect: 'eye_ray_petrifying' })]],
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

// CLASS-5 REGRESSION (owner ruling 2026-11-29): petrification is "until
// cured" — the escalation arms NO expiration entry, so NO seam can drain it.
// Store-backed end-to-end: the te written by bite #1 must be discovered and
// retired by bite #2 (the staged→escalated composition is the regression),
// and the queue is never touched. The queue-side "unmarked entries survive
// every seam" contract is owned by expirationQueue.test.js.
describe('cockatrice class-5 petrification (2026-11-29 lane-B duration regression)', () => {
    it('full two-bite ladder walk arms NO expiration clock: stage 1 → escalation, zero queue calls', async () => {
        const store = { targetEffects: [], activeConditions: [] };
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') return store.targetEffects;
            if (name === TARGET && key === 'activeConditions') return store.activeConditions;
            return null;
        });
        setRuntimeValue.mockImplementation((name, key, value) => {
            if (name === 'campaign' && key === 'targetEffects') store.targetEffects = value;
            if (name === TARGET && key === 'activeConditions') store.activeConditions = value;
        });
        // Drain-to-evict mirror: deleting the te key reads back as an empty
        // bucket (every consumer guards with `|| []`).
        deleteRuntimeKey.mockImplementation((name, key) => {
            if (name === 'campaign' && key === 'targetEffects') store.targetEffects = [];
        });

        await stagePetrifyingBiteTargets({ campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11, options: STAGED_OPTIONS });
        expect(store.activeConditions).toEqual(['restrained']); // stage 1 landed
        expect(store.targetEffects).toHaveLength(1); // the ladder te bite #2 must discover

        await stagePetrifyingBiteTargets({ campaignName, casterName: caster, targetNames: [TARGET], saveDc: 11, options: STAGED_OPTIONS });

        // Second failure escalates — and arms NOTHING: no clock, no marker.
        expect(addExpiration).not.toHaveBeenCalled();
        expect(store.activeConditions).toEqual(['petrified']);
        expect(store.targetEffects).toEqual([]); // ladder te retired at escalation
    });
});