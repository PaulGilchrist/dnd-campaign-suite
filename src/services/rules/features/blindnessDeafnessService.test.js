// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Blindness/Deafness turn-END repeat-save ladder (owner ruling 2026-12-18 —
// backlog :511/:518 "LANE GAP … OUT OF SCOPE" marker SUPERSEDED). This file
// owns the SERVICE legs of the blindnessDeafnessService.js contract:
//   • the turn-END consumer (applyBlindnessDeafnessTurnEnd — registered at
//     navigationHandlers.applyOutgoingTurnEndPasses beside
//     applyParalyzingBreathTurnEnd): the two discovery no-ops (unmarked
//     bucket / orphan marker), NPC auto-inline vs PC queued-prompt shapes,
//     the exact save_result/arm/removed row bytes, the round-latch skip (one
//     repeat per turn, shared with the manual gate), the loud refusal of an
//     incomplete marker/clock, the fail-closed corrupt-latch guard, and the
//     multi-marker walk;
//   • the marker predicate (hasRepeatSaveMarker) the click faces render-gate on;
//   • the manual-click gate (dispatchGatedRepeatSaveClick): refused outside the
//     creature's own active turn, the dispatch→latch→refusal→re-open lifecycle,
//     the caller-supplied featureName in the refusal row, the validate-first
//     no-feature-name refusal, and the fail-closed corrupt-latch guard.
// Owned ELSEWHERE, not duplicated here: the CAST lane (marker stamp + the kept
// 10-round until:'combat' backstop clock) — BlindnessDeafnessModal.handlers.test.jsx;
// the click-face render-gating (inert span vs button) and integration-level
// refusal rows — CreatureCard.repeatSaveGate.test.jsx /
// ConditionEffectBadges.repeatSaveGate.test.jsx /
// CharConditions.repeatSaveGate.test.jsx (all three run the REAL service with
// loose matchers; the exact row/latch pins live HERE per their delegation
// headers). The seam registration (navigationHandlers.js:312) belongs to the
// navigationHandlers lane (the consumer runs harmlessly unseeded there —
// getRuntimeValue ⇒ null ⇒ handled:false, zero writes).
// paralyzingBreathService.test.js is the shape precedent (stateful store fake,
// strict argument pins, dice mock); the suppressOutcomeLog idiom is the
// repeatSaveService/savePrompt.js turn-END-family law (one roll, one row).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

import {
    applyBlindnessDeafnessTurnEnd,
    hasRepeatSaveMarker,
    dispatchGatedRepeatSaveClick,
    BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER,
} from './blindnessDeafnessService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';

const campaignName = 'test-campaign';
const CASTER = 'Witch1';
const T1 = 'Goblin1';
const PC = 'Elf Mage';

// ── Stateful runtime store fake (paralyzingBreathService.test.js shape) ────
// Reads return structural clones; writes land in the store so reads-after-
// writes are honest, and every write is budget-recorded. The B/D lane writes
// THREE key shapes on the target bucket (activeConditions array,
// activeConditionMeta object, the per-condition round latch number), so the
// fake is key-permissive but write-censusing — the exact-tuple pins below own
// the shape.
let store, cs, currentRound, writes, logs, listenerSeeds;

const jclone = (v) => JSON.parse(JSON.stringify(v));

function seedTarget(name, bucket) {
    store[name] = jclone(bucket);
}

function markerMeta(overrides = {}) {
    return {
        dc: 14,
        ability: 'CON',
        [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Blindness/Deafness' },
        ...overrides,
    };
}

beforeEach(() => {
    vi.resetAllMocks();
    store = {};
    cs = { creatures: [], activeCreatureName: null };
    currentRound = 3;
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
    getCurrentCombatRound.mockImplementation((campaign) => {
        if (campaign !== campaignName) throw new Error(`[test-fake] unexpected campaign "${campaign}" on getCurrentCombatRound`);
        return currentRound;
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
const tuples = () => writes.map(w => [w.owner, w.key, w.value]);

describe('Blindness/Deafness turn-END repeat-save ladder (owner ruling 2026-12-18)', () => {
    // ── Consumer discovery (the two no-op shapes, one face) ──

    // A bucket WITHOUT the marker must not adjudicate (other blinded/deafened
    // sources — e.g. lair_sand_cloud's meta stamp — stay out of this lane),
    // and an ORPHAN marker (the condition stripped wholesale, the
    // removal-lane shape) must stay clean too.
    it.each([
        ['unmarked condition bucket', { activeConditions: ['blinded'], activeConditionMeta: { blinded: { dc: 14, ability: 'CON' } } }],
        ['orphan marker (condition stripped wholesale)', { activeConditions: [], activeConditionMeta: { blinded: markerMeta() } }],
    ])('discovery no-op — %s: handled:false, zero writes/logs/prompts', async (_label, bucket) => {
        seedTarget(T1, bucket);

        const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();
    });

    // ── NPC auto-inline leg ──

    it('NPC repeat consumes saveBonuses.con not wis; a FAILED repeat is write-inert with the exact save_result row', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4, wis: 9 } }];
        seedTarget(T1, { activeConditions: ['blinded'], activeConditionMeta: { blinded: markerMeta() } });

        // rolled 9: 9 + CON 4 = 13 < 14 fails (a WIS-consuming bug would hit
        // 9 + 9 = 18 and falsely END here).
        dice(0.4);
        const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'blinded', source: CASTER, success: false, roll: 9, total: 13 }] });
        expect(writes).toHaveLength(0);
        expect(logs).toEqual([
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-blindness-deafness-repeat',
                targetName: T1,
                saveDc: 14,
                saveType: 'CON',
                success: false,
                roll: 9,
                total: 13,
                saveBonus: 4,
                description: `${T1} failed its repeat Constitution save (DC 14, rolled 9 + 4 = 13) — remains Blinded (the spell lasts 1 minute — 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
                timestamp: expect.any(Number),
            },
        ]);
    });

    it('NPC repeat SUCCESS strips the condition AND its meta wholesale and logs the removal', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4 } }];
        seedTarget(T1, {
            activeConditions: ['blinded', 'prone'],
            activeConditionMeta: { blinded: markerMeta(), prone: { dc: 10 } },
        });

        // rolled 15: 15 + 4 = 19 >= 14 succeeds (>= tie boundary: 10 + 4 = 14
        // would also succeed — the strip is keyed to the marker's condition).
        dice(0.7);
        const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'blinded', source: CASTER, success: true, roll: 15, total: 19 }] });
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['prone']],
            [T1, 'activeConditionMeta', { prone: { dc: 10 } }],
        ]);
        expect(logs).toEqual([
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-blindness-deafness-repeat',
                targetName: T1,
                saveDc: 14,
                saveType: 'CON',
                success: true,
                roll: 15,
                total: 19,
                saveBonus: 4,
                description: `${T1} succeeded on its repeat Constitution save (DC 14, rolled 15 + 4 = 19) — Blindness/Deafness ends.`,
                timestamp: expect.any(Number),
            },
            {
                type: 'condition',
                action: 'removed',
                characterName: T1,
                condition: 'Blinded',
                reason: 'Blindness/Deafness ends (repeat save succeeded)',
                sourceName: CASTER,
                timestamp: expect.any(Number),
            },
        ]);
    });

    it('both blinded and deafened markers adjudicate at the SAME seam (two casts, two results)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 0 } }];
        seedTarget(T1, {
            activeConditions: ['blinded', 'deafened'],
            activeConditionMeta: {
                blinded: markerMeta(),
                deafened: markerMeta({ dc: 15, [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { source: 'Witch2', featureName: 'Blindness/Deafness' } }),
            },
        });

        dice(0.7); // rolled 15: 15 + 0 = 15 >= 14 succeeds; 15 + 0 = 15 >= 15 succeeds (tie)
        const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

        expect(result).toEqual({
            handled: true,
            results: [
                { condition: 'blinded', source: CASTER, success: true, roll: 15, total: 15 },
                { condition: 'deafened', source: 'Witch2', success: true, roll: 15, total: 15 },
            ],
        });
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['deafened']],
            [T1, 'activeConditionMeta', { deafened: markerMeta({ dc: 15, [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { source: 'Witch2', featureName: 'Blindness/Deafness' } }) }],
            [T1, 'activeConditions', []],
            [T1, 'activeConditionMeta', {}],
        ]);
    });

    // ── PC queued-prompt leg ──

    it('PC repeat arms the exact queued prompt (suppressOutcomeLog family idiom) + the arm row, and a resolved success ends the spell', async () => {
        cs.creatures = [{ name: PC, type: 'player' }];
        seedTarget(PC, { activeConditions: ['deafened'], activeConditionMeta: { deafened: markerMeta() } });
        listenerSeeds.push({
            promptId: 'prompt-1',
            promise: Promise.resolve({ roll: 12, saveBonus: 2, success: true }),
        });

        const result = await applyBlindnessDeafnessTurnEnd(campaignName, PC);

        expect(createSaveListener).toHaveBeenCalledTimes(1);
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: PC,
            saveType: 'CON',
            saveDc: 14,
            dcSuccess: 'none',
            sourceName: CASTER,
            condition: 'Blindness/Deafness (repeat save)',
            suppressOutcomeLog: true,
        });
        expect(result).toEqual({ handled: true, results: [{ condition: 'deafened', source: CASTER, success: true, roll: 12, total: 14 }] });
        expect(tuples()).toEqual([
            [PC, 'activeConditions', []],
            [PC, 'activeConditionMeta', {}],
        ]);
        expect(logs).toEqual([
            {
                type: 'ability_use',
                characterName: CASTER,
                abilityName: 'Blindness/Deafness',
                description: `${PC} repeats its Constitution save (DC 14) at the end of its turn.`,
                promptId: 'prompt-1',
            },
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-blindness-deafness-repeat',
                targetName: PC,
                saveDc: 14,
                saveType: 'CON',
                success: true,
                roll: 12,
                total: 14,
                saveBonus: 2,
                description: `${PC} succeeded on its repeat Constitution save (DC 14, rolled 12 + 2 = 14) — Blindness/Deafness ends.`,
                timestamp: expect.any(Number),
            },
            {
                type: 'condition',
                action: 'removed',
                characterName: PC,
                condition: 'Deafened',
                reason: 'Blindness/Deafness ends (repeat save succeeded)',
                sourceName: CASTER,
                timestamp: expect.any(Number),
            },
        ]);
    });

    // ── Round latch (once-per-turn cadence, shared with the manual gate) ──

    it('skips a marker the manual click already resolved THIS round (zero rolls/prompts/writes); a stale-round latch re-opens the cadence', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4 } }];
        seedTarget(T1, {
            activeConditions: ['blinded'],
            activeConditionMeta: { blinded: markerMeta() },
            _bdRepeatSave_blinded_usedRound: { round: currentRound, activeCreature: T1 },
        });

        const skipped = await applyBlindnessDeafnessTurnEnd(campaignName, T1);
        expect(skipped).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();

        // Round 4 (latch stale): the cadence re-opens with zero cleanup pass.
        currentRound = 4;
        dice(0.4); // rolled 9: 9 + 4 = 13 < 14 fails
        const resolved = await applyBlindnessDeafnessTurnEnd(campaignName, T1);
        expect(resolved).toEqual({ handled: true, results: [{ condition: 'blinded', source: CASTER, success: false, roll: 9, total: 13 }] });
    });

    // ── Corrupt round-latch FAIL-CLOSED (fixpass#849 census F4 — ROUND-LATCH
    // FAMILY FIX WAVE BATCH C) ──
    // The turn-END consumer's old `?.round === currentRound` read FAILED OPEN
    // on a corrupt stored latch — the seam RE-ADJUDICATED a save the manual
    // click had already resolved (an extra save). The guard FAILS CLOSED:
    // loud console.error + the skip face, ZERO writes, no save, no rows,
    // corrupt face byte-untouched. The three faces below are the guard's
    // EQUIVALENCE CLASSES — every other corrupt shape (a raw number face,
    // { round: 'abc' }) resolves to the SAME non-finite guard input (NaN via
    // the .round access) as a face kept here, so one representative each is
    // pinned: a non-record face (the .round access on a primitive), NaN (the
    // typeof/isNaN-guard discriminator — typeof NaN === 'number'), and
    // Infinity (the isNaN-only-guard discriminator; the source guard is
    // "Finiteness, not typeof"). NOTE: the jclone store fake flattens
    // NaN/Infinity on seed/read, so the corrupt faces are seeded RAW and
    // served RAW (bypassing the clone) exactly as a corrupted store would
    // present them.
    const CORRUPT_LATCH_FACES = [
        ['a non-numeric string face', 'round-3'],
        ['a record with a NaN .round', { round: NaN }],
        ['a record with an infinite .round', { round: Infinity }],
    ];

    function seedRawLatch(owner, latchKey, corruptFace) {
        store[owner] = store[owner] || {};
        store[owner][latchKey] = corruptFace; // RAW — seedTarget's jclone would flatten NaN/Infinity
        getRuntimeValue.mockImplementation((o, key) => {
            if (o === owner && key === latchKey) return store[o][key];
            const bucket = store[o];
            return bucket && bucket[key] !== undefined ? jclone(bucket[key]) : null;
        });
    }

    it.each(CORRUPT_LATCH_FACES)('corrupt turn-end latch (%s): refuses loudly, no save, zero writes', async (_label, corruptFace) => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4 } }];
        seedTarget(T1, {
            activeConditions: ['blinded'],
            activeConditionMeta: { blinded: markerMeta() },
        });
        seedRawLatch(T1, '_bdRepeatSave_blinded_usedRound', corruptFace);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

            expect(result).toEqual({ handled: false });
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                '[blindnessDeafnessService] Refusing repeat-save adjudication — stored round latch is not a finite number:',
                T1, '_bdRepeatSave_blinded_usedRound',
            );
            expect(writes).toHaveLength(0);
            expect(logs).toHaveLength(0);
            expect(createSaveListener).not.toHaveBeenCalled();
            // The corrupt face is byte-untouched (never repaired).
            expect(store[T1]._bdRepeatSave_blinded_usedRound).toBe(corruptFace);
        } finally {
            errorSpy.mockRestore();
        }
    });

    // ── Producer data holes refuse loudly (no-fallbacks law) ──

    it('refuses LOUDLY and skips a marker whose clock/meta lacks the dc or the marker lacks provenance', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { con: 4 } }];
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedTarget(T1, {
            activeConditions: ['blinded', 'deafened'],
            activeConditionMeta: {
                blinded: { ability: 'CON', [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Blindness/Deafness' } }, // no dc
                deafened: { dc: 14, ability: 'CON', [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { featureName: 'Blindness/Deafness' } }, // no source
            },
        });

        const result = await applyBlindnessDeafnessTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(errorSpy).toHaveBeenCalledTimes(2);
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
    });

    // ── hasRepeatSaveMarker (the click faces' render-gate predicate) ──

    it('hasRepeatSaveMarker keys on the marker with a case-insensitive condition lookup and rejects non-object meta', () => {
        expect(hasRepeatSaveMarker({ blinded: { dc: 14, repeatSave: { source: CASTER, featureName: 'Blindness/Deafness' } } }, 'blinded')).toBe(true);
        expect(hasRepeatSaveMarker({ blinded: { dc: 14, repeatSave: { source: CASTER, featureName: 'Blindness/Deafness' } } }, 'Blinded')).toBe(true);
        expect(hasRepeatSaveMarker({ blinded: { dc: 14, ability: 'CON' } }, 'blinded')).toBe(false);
        expect(hasRepeatSaveMarker({}, 'blinded')).toBe(false);
        expect(hasRepeatSaveMarker(null, 'blinded')).toBe(false);
        expect(hasRepeatSaveMarker(undefined, 'blinded')).toBe(false);
        expect(hasRepeatSaveMarker({ blinded: 'repeatSave' }, 'blinded')).toBe(false);
    });

    // ── dispatchGatedRepeatSaveClick (the manual gate) ──

    it('refuses the manual click OUTSIDE the creature\'s own active turn: no dispatch, no latch write, one honest refusal row', () => {
        cs.activeCreatureName = 'Someone Else';
        const dispatch = vi.fn();

        const dispatched = dispatchGatedRepeatSaveClick({ creatureName: T1, conditionKey: 'blinded', campaignName, featureName: 'Blindness/Deafness', dispatch });

        expect(dispatched).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
        expect(writes).toHaveLength(0);
        expect(logs).toEqual([
            {
                type: 'automation',
                automationType: 'repeat_save_click_refused',
                characterName: T1,
                description: `Blindness/Deafness repeat-save click refused — the repeat save belongs to ${T1}'s own turn — the badge is only clickable while that creature is the active combatant.`,
                timestamp: expect.any(Number),
            },
        ]);
    });

    it('inside the active turn: the first click dispatches and stamps the canonical round latch; a second click the SAME round is refused with one honest row (zero extra writes); the next round re-opens the cadence', () => {
        cs.activeCreatureName = T1;
        const dispatch = vi.fn();
        const click = () => dispatchGatedRepeatSaveClick({ creatureName: T1, conditionKey: 'blinded', campaignName, featureName: 'Blindness/Deafness', dispatch });

        // First click: the gated dispatch runs and stamps the latch, no row.
        expect(click()).toBe(true);
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(tuples()).toEqual([[T1, '_bdRepeatSave_blinded_usedRound', { round: currentRound, activeCreature: T1 }]]);
        expect(logs).toHaveLength(0);

        // Second click, same round: the CONSUMED latch refuses — no dispatch,
        // zero extra writes, exactly one honest refusal row.
        expect(click()).toBe(false);
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(writes).toHaveLength(1);
        expect(logs).toEqual([
            {
                type: 'automation',
                automationType: 'repeat_save_click_refused',
                characterName: T1,
                description: `Blindness/Deafness repeat-save click refused — ${T1} already repeated this save this turn (round ${currentRound}) — RAW grants one repeat at the end of each of its turns.`,
                timestamp: expect.any(Number),
            },
        ]);

        // Round 4: the latch self-disarms — the cadence re-opens, zero cleanup.
        currentRound = 4;
        expect(click()).toBe(true);
        expect(dispatch).toHaveBeenCalledTimes(2);
        expect(writes.at(-1)).toEqual({ owner: T1, key: '_bdRepeatSave_blinded_usedRound', value: { round: 4, activeCreature: T1 } });
    });

    // AUTO-WAVE C10 (refusal-row honesty — B6-4 follow-on #1): the refusal
    // row names the feature the CALLER says was refused — the callers derive
    // featureName from the marker that gated the click (B/D 'repeatSave' or
    // Hold 'holdRepeatSave', both { source, featureName }). Pre-fix the row
    // hardcoded 'Blindness/Deafness', so a Hold retry refusal named the
    // WRONG spell. This pin IS the regression — do not flip back/re-add.
    it('names the caller-supplied feature in the refusal row (a Hold retry refusal names Hold Monster)', () => {
        cs.activeCreatureName = T1;
        store[T1] = { _bdRepeatSave_blinded_usedRound: { round: currentRound, activeCreature: T1 } };
        const dispatch = vi.fn();

        const refused = dispatchGatedRepeatSaveClick({ creatureName: T1, conditionKey: 'blinded', campaignName, featureName: 'Hold Monster', dispatch });

        expect(refused).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
        expect(writes).toHaveLength(0);
        expect(logs).toEqual([
            {
                type: 'automation',
                automationType: 'repeat_save_click_refused',
                characterName: T1,
                description: `Hold Monster repeat-save click refused — ${T1} already repeated this save this turn (round ${currentRound}) — RAW grants one repeat at the end of each of its turns.`,
                timestamp: expect.any(Number),
            },
        ]);
    });

    // The validate-first face (no-fallbacks law, charter Class A): an
    // incomplete marker (no featureName) is a producer data hole — the row
    // cannot honestly name a feature, so the click is refused LOUDLY: zero
    // writes, no row, no dispatch, never a fabricated name.
    it.each([
        ['missing', undefined],
        ['blank', '   '],
    ])('refuses the click LOUDLY with a %s feature name — no honest row is possible, zero writes', (_label, featureName) => {
        cs.activeCreatureName = T1;
        const dispatch = vi.fn();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const dispatched = dispatchGatedRepeatSaveClick({ creatureName: T1, conditionKey: 'blinded', campaignName, featureName, dispatch });

            expect(dispatched).toBe(false);
            expect(dispatch).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                '[blindnessDeafnessService] Refusing repeat-save click — no feature name supplied to name the refusal row (incomplete marker?):',
                T1, 'blinded',
            );
            expect(writes).toHaveLength(0);
            expect(logs).toHaveLength(0);
        } finally {
            errorSpy.mockRestore();
        }
    });

    // fixpass#849 census F4 — ROUND-LATCH FAMILY FIX WAVE BATCH C: the click
    // gate's old `?.round === currentRound` read FAILED OPEN on a corrupt
    // stored latch — the click was ADMITTED, dispatch() ran, and the repeat
    // save re-adjudicated (an extra save). The guard FAILS CLOSED: loud
    // console.error + return-false, dispatch() never runs, ZERO writes (NO
    // latch stamp — the corrupt face is never repaired), NO
    // repeat_save_click_refused row (a corrupt store is NOT an
    // already-repeated row). Faces = the same equivalence classes as the
    // turn-END family above.
    it.each(CORRUPT_LATCH_FACES)('corrupt click latch (%s): refuses the click, no dispatch, zero writes, no refusal row', (_label, corruptFace) => {
        cs.activeCreatureName = T1;
        seedTarget(T1, { activeConditions: ['blinded'], activeConditionMeta: { blinded: markerMeta() } });
        seedRawLatch(T1, '_bdRepeatSave_blinded_usedRound', corruptFace);
        const dispatch = vi.fn();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const dispatched = dispatchGatedRepeatSaveClick({ creatureName: T1, conditionKey: 'blinded', campaignName, featureName: 'Blindness/Deafness', dispatch });

            expect(dispatched).toBe(false);
            expect(dispatch).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                '[blindnessDeafnessService] Refusing repeat-save click — stored round latch is not a finite number:',
                T1, '_bdRepeatSave_blinded_usedRound',
            );
            expect(writes).toHaveLength(0); // NO latch stamp
            expect(logs).toHaveLength(0);   // NO repeat_save_click_refused row
            // The corrupt face is byte-untouched (never repaired).
            expect(store[T1]._bdRepeatSave_blinded_usedRound).toBe(corruptFace);
        } finally {
            errorSpy.mockRestore();
        }
    });
});
