// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// hold monster/monster-person TWIN lane, PRODUCER-side envelope builder (there is NO separate
// holdPersonService.js — grep-confirmed 2026-10-20: one service serves both twins, so this
// single lane owns BOTH name-gate halves; #1344 family verdict 'each charm service keeps its own
// copy' does not split here because the copies are ONE copy). This file is the ONLY lane that
// exercises the real triggerHoldMonster — every hook consumer (useComplexSpellHandlers.js:70/75,
// useSimpleSpellHandlers.js:332-333, triggerSpells.js:4) MOCKS the service, and the target
// resolution / save execution / paralysis live in holdMonsterHandler.test.js.
// 2026-12-19 Q13 item 1 pass (owner ruling — #756 B/D template): this file ALSO owns the
// turn-END repeat-save consumer pins (applyHoldTurnEnd — blindnessDeafnessService.test.js is
// the shape precedent: stateful store fake, strict argument pins, dice mock). The producer-side
// marker stamp (holdRepeatSave on the failed-save meta) is pinned in holdMonsterHandler.test.js;
// the seam registration runs harmlessly unseeded in the navigationHandlers lane.
// LOCAL chain copies, pin them mutually-distinguishable (#1348 method):
//   DC   : metaCtx.spellSaveDc || stats.spellAbilities.saveDc || 8+(proficiency || 2)  :9
//          NOTE the coercion quirk `|| 2` (charm family CLA-219 uses `|| 0`): prof=0 => DC 10,
//          a 4th data point for the prof-coercion family scan.
//   SLOT : metaCtx.slotLevel || spell.level  :10 — Class A B5-13: both-nullish is a
//          LOUD refusal (the retired `|| 5` tail fabricated the disk canon for a corrupt row).
// Disk canon BOTH rulesets (public/data/spells.json + public/data/2024/spells.json, read
// 2026-10-20): hold-monster level 5 (NOT 6 — steering guess corrected, disk decides), dc_type
// 'WIS', concentration true, duration 'up to 1 minute' => combat-scoped, no clock stamped here
// (the service stores no expiry; re-save cadence is the handler's). 2024 row carries
// automation { type: 'hold_monster', saveType: 'WIS' } — the service's hardcoded saveType 'WIS'
// is parity-verified (#1365 GOLD class); the disk level 5 rides spell.level (no fabricated default).
// hold-person twin is lv2 on disk yet routes through THIS service with the SAME hold_monster
// automation type by design (metamagic flow distinguishes twins ONLY via metaCtx key
// holdMonsterTargets vs holdPersonTargets) — so metaCtx identity-forwarding is pinned here.
// quirk-class scan: advantage-undefined-leak ABSENT (service never emits advantage), injury
// proxy ABSENT (handler's lane), refund-lie ABSENT (no runtime-store import, zero writes, so
// skipSync audit is N/A), :0-chains ABSENT, never-executed guards: none found — zero-clean
// beyond the golden pins below. UNGUARDED-DEREF-OUTSIDE-TRY (#1360/:1362 class) PRESENT:
// lines 6/9 deref spell.name and playerStats outside the try at :24 — undefined args throw
// TypeError to the caller (they do NOT return null). Pinned as-is below.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Consumer-lane collaborators (applyHoldTurnEnd). useRuntimeState/logService/
// savePrompt are ALSO imported by the handler module — loaded here for the
// HOLD_REPEAT_SAVE_MARKER constant — so every named export the handler pulls
// from a mocked module must ride the factory (savePrompt: buildSaveDc +
// createSaveListener).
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
    buildSaveDc: vi.fn(),
}));

import { executeHandler } from '../../automation/index.js';
import { triggerHoldMonster, applyHoldTurnEnd } from './holdMonsterService.js';
import { HOLD_REPEAT_SAVE_MARKER } from '../../automation/handlers/spells/holdMonsterHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';

const campaignName = 'TestCampaign';
const mapName = 'testMap';
// Distinguishable tiers: metaCtx 18 > card 15 > composed 8+3=11 > floor 8+2=10.
const playerStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
    proficiency: 4,
};

const okResult = { type: 'popup', payload: { type: 'automation_info' } };

describe('holdMonsterService.triggerHoldMonster', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Name gate for BOTH twins (one Set: 'hold monster','hold person') — one row per
    // distinguishable branch: each twin matching (the title-case 'Hold Monster' row
    // proves the toLowerCase fold), plural non-match (exact set, not prefix/substring),
    // trailing-space refusal (no-trim: 'Hold Monster ' does NOT match), a REAL disk
    // near-miss (Charm Person — public/data/spells.json), and the undefined-name
    // coercion leg (`(spell.name || '')`). All other near-miss strings hit the same
    // has() branch and add no mutation coverage.
    it.each([
        ['Hold Monster', true],
        ['hold person', true],
        ['hold monsters', false],
        ['Hold Monster ', false],
        ['Charm Person', false],
        [undefined, false],
    ])('gate %s executes=%s', async (name, executes) => {
        executeHandler.mockResolvedValue(okResult);

        const result = await triggerHoldMonster(
            { name, level: 5 },
            { holdMonsterTargets: ['Goblin A'] },
            playerStats,
            campaignName,
            mapName,
        );

        if (executes) {
            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, stats, campaign, map] = executeHandler.mock.calls[0];
            // Twin fold: hold person routes through the SAME hold_monster automation type.
            expect(action.automation).toEqual({ type: 'hold_monster', saveDc: 15, saveType: 'WIS' });
            expect([stats, campaign, map]).toEqual([playerStats, campaignName, mapName]);
            expect(result).toBe(okResult);
        } else {
            expect(result).toBeNull();
            expect(executeHandler).toHaveBeenCalledTimes(0);
        }
    });

    // DC chain tiers, mutually distinguishable (metaCtx 18 vs card 15) — the
    // book-true rungs. The retired `|| 8 + (proficiency || 2)` rung is struck
    // (Class A, gated item 2): a row without a cached saveDc is corrupt-only.
    it.each([
        ['metaCtx beats card', { spellSaveDc: 18 }, playerStats, 18],
        ['card beats nothing below it', {}, playerStats, 15],
        ['null metaCtx falls to card', null, playerStats, 15],
    ])('DC tier: %s', async (_label, metaCtx, stats, expectedDc) => {
        executeHandler.mockResolvedValue(okResult);

        await triggerHoldMonster({ name: 'Hold Monster', level: 5 }, metaCtx, stats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler.mock.calls[0][0].automation.saveDc).toBe(expectedDc);
    });

    it.each([
        ['corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', {}, { name: 'Wizard', proficiency: 3 }],
        ['corrupt row: no saveDc no prof — the retired `8 + 2` rung fabricated 10', {}, {}],
        ['corrupt row: prof=0 — the retired `|| 2` coercion fabricated 10', {}, { name: 'Zero', proficiency: 0 }],
    ])('DC tier: %s refuses a fabricated DC (Class A, gated item 2)', async (_label, metaCtx, stats) => {
        executeHandler.mockResolvedValue(okResult);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerHoldMonster({ name: 'Hold Monster', level: 5 }, metaCtx, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for hold monster');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalled();
        } finally {
            consoleSpy.mockRestore();
        }
    });

    // Slot chain (Class A B5-13): metaCtx > spell.level; both-nullish refuses loudly.
    it.each([
        ['metaCtx.slotLevel beats spell.level', { slotLevel: 7 }, { name: 'Hold Monster', level: 3 }, 7],
        ['spell.level fallback', {}, { name: 'Hold Monster', level: 3 }, 3],
    ])('slot tier: %s', async (_label, metaCtx, spell, expectedSlot) => {
        executeHandler.mockResolvedValue(okResult);

        await triggerHoldMonster(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler.mock.calls[0][0].spellSlotLevel).toBe(expectedSlot);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 5` tail fabricated the disk canon for a corrupt row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        executeHandler.mockResolvedValue(okResult);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(triggerHoldMonster({ name: 'Hold Monster' }, {}, playerStats, campaignName, mapName))
            .rejects.toThrow('slot level is required for hold monster');
        expect(consoleSpy).toHaveBeenCalledWith('[holdMonsterService] triggerHoldMonster: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // #1002 roster transport: metaCtx.characters rides through to executeHandler's
    // 5th arg — the holdMonsterHandler paralyzed immunity-gate input (the
    // handleStinkingCloud lane precedent, mirrored byte-shape). No roster → the
    // 5th arg stays undefined (never fabricated).
    it('threads metaCtx.characters to executeHandler as the 5th arg (cast-time immunity gate roster)', async () => {
        const roster = Object.freeze([{ name: 'Goblin', computedStats: { immunities: ['paralyzed'] } }]);
        executeHandler.mockResolvedValue(okResult);

        await triggerHoldMonster({ name: 'Hold Monster', level: 5 }, { spellSaveDc: 18, characters: roster }, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport.
        expect(executeHandler.mock.calls[0][4]).toBe(roster);

        // No-roster face: undefined 5th arg, never a fabricated empty roster.
        await triggerHoldMonster({ name: 'Hold Monster', level: 5 }, {}, playerStats, campaignName, mapName);
        expect(executeHandler).toHaveBeenCalledTimes(2);
        expect(executeHandler.mock.calls[1][4]).toBeUndefined();
    });

    it('builds the exact envelope and identity-forwards spell, metaCtx targets, and args', async () => {
        const spell = { name: 'Hold Monster', level: 5, school: 'Enchantment' };
        const metaCtx = { holdMonsterTargets: ['Goblin A', 'Goblin B'], slotLevel: 7, spellSaveDc: 18 };
        executeHandler.mockResolvedValue(okResult);

        const result = await triggerHoldMonster(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, stats, campaign, map] = executeHandler.mock.calls[0];
        expect(action).toEqual({
            name: 'Hold Monster',
            automation: { type: 'hold_monster', saveDc: 18, saveType: 'WIS' },
            spell,
            spellSlotLevel: 7,
            metaCtx,
        });
        // Identity: the handler must see the SAME metaCtx object so holdMonsterTargets /
        // holdPersonTargets (the ONLY twin discriminator from the metamagic flow) survive.
        expect(action.spell).toBe(spell);
        expect(action.metaCtx).toBe(metaCtx);
        expect(stats).toBe(playerStats);
        expect(campaign).toBe(campaignName);
        expect(map).toBe(mapName);
        expect(result).toBe(okResult);
    });

    it('returns handler null and swallows handler rejection with exact console.error', async () => {
        executeHandler.mockResolvedValue(null);
        await expect(
            triggerHoldMonster({ name: 'Hold Monster', level: 5 }, {}, playerStats, campaignName, mapName),
        ).resolves.toBeNull();

        const err = new Error('Handler failed');
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        executeHandler.mockRejectedValue(err);

        const result = await triggerHoldMonster(
            { name: 'Hold Monster', level: 5 },
            {},
            playerStats,
            campaignName,
            mapName,
        );

        expect(result).toBeNull();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith('[holdMonsterService] Failed to execute Hold Monster handler:', err);
        expect(errorSpy.mock.calls[0][1]).toBe(err);
    });

    // Golden pin, #1360/:1362 class: spell/playerStats are derefed OUTSIDE the try (:6/:9),
    // so undefined args THROW TypeError to the caller (they do not return null).
    it('undefined spell or playerStats throws TypeError to caller (unguarded deref outside try)', async () => {
        await expect(
            triggerHoldMonster(undefined, {}, playerStats, campaignName, mapName),
        ).rejects.toThrow(TypeError);

        await expect(
            triggerHoldMonster({ name: 'Hold Monster', level: 5 }, {}, undefined, campaignName, mapName),
        ).rejects.toThrow(TypeError);

        expect(executeHandler).toHaveBeenCalledTimes(0);
    });
});

// ── applyHoldTurnEnd — the turn-END repeat-save consumer (owner ruling
// 2026-12-19 Q13 item 1 — #756 B/D template; blindnessDeafnessService.test.js
// is the shape precedent). Stateful store fake: reads return structural
// clones, writes land in the store (reads-after-writes are honest) and are
// budget-recorded. The producer-side marker stamp is pinned in
// holdMonsterHandler.test.js; the exact save_result/arm/removed row bytes,
// the NPC-inline vs PC-queued shapes, the loud incomplete-marker refusal and
// the B/D-lane isolation own this block.
describe('holdMonsterService.applyHoldTurnEnd — Hold turn-END repeat save', () => {
    const CASTER = 'TestCaster';
    const T1 = 'Goblin';
    const PC = 'Elf Mage';

    let store, cs, currentRound, writes, logs, listenerSeeds;

    const jclone = (v) => JSON.parse(JSON.stringify(v));

    function seedTarget(name, bucket) {
        store[name] = jclone(bucket);
    }

    function markerMeta(overrides = {}) {
        return {
            dc: 15,
            ability: 'wis',
            [HOLD_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Hold Monster' },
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

    // ── Consumer discovery ──
    // Every nothing-to-adjudicate face early-returns handled:false BEFORE any combat
    // read, write, log or prompt. Three input shapes, one branch: (1) the pre-fix
    // producer shape — condition + {dc, ability} meta but NO marker (other paralyzed
    // sources — e.g. flesh-to-stone's meta stamp — stay out of this lane); (2) an
    // unseeded target — the navigationHandlers seam runs harmlessly (null store reads
    // take the `|| []` / `|| {}` legs); (3) a marker whose condition is not in the
    // bucket (wholesale-removal lanes stay clean).

    it.each([
        ['no holdRepeatSave marker (pre-fix producer shape)', { activeConditions: ['paralyzed'], activeConditionMeta: { paralyzed: { dc: 15, ability: 'wis' } } }],
        ['unseeded target (null store reads)', null],
        ['marker present but condition absent from the bucket', { activeConditions: [], activeConditionMeta: { paralyzed: markerMeta() } }],
    ])('handled:false with zero writes/logs/prompts: %s', async (_label, seed) => {
        if (seed) seedTarget(T1, seed);

        const result = await applyHoldTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(getCombatSummary).not.toHaveBeenCalled();
    });

    // ── NPC auto-inline leg ──

    it('NPC repeat consumes saveBonuses.wis; a FAILED repeat is write-inert with the exact save_result row', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 4 } }];
        seedTarget(T1, { activeConditions: ['paralyzed'], activeConditionMeta: { paralyzed: markerMeta() } });

        // rolled 9: 9 + WIS 4 = 13 < 15 fails.
        dice(0.4);
        const result = await applyHoldTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'paralyzed', source: CASTER, success: false, roll: 9, total: 13 }] });
        expect(writes).toHaveLength(0);
        expect(logs).toEqual([
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-hold-repeat',
                targetName: T1,
                saveDc: 15,
                saveType: 'wis',
                success: false,
                roll: 9,
                total: 13,
                saveBonus: 4,
                description: `${T1} failed its repeat Wisdom save (DC 15, rolled 9 + 4 = 13) — remains Paralyzed (Hold Monster lasts up to 1 minute — 10 rounds at 1 round = 6 seconds — and ends early if the caster loses concentration; a new combat or a rest ends it earlier).`,
                timestamp: expect.any(Number),
            },
        ]);
    });

    it('NPC repeat SUCCESS strips the condition AND its meta wholesale and logs the removal (canonical 3-letter saveBonuses key)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 9 } }];
        seedTarget(T1, {
            activeConditions: ['paralyzed', 'prone'],
            activeConditionMeta: { paralyzed: markerMeta(), prone: { dc: 10 } },
        });

        // rolled 6: 6 + wis 9 = 15 >= 15 succeeds (>= tie boundary; the
        // canonical 3-letter saveBonuses key is consumed — the B/D/family read).
        dice(0.25);
        const result = await applyHoldTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'paralyzed', source: CASTER, success: true, roll: 6, total: 15 }] });
        expect(tuples()).toEqual([
            [T1, 'activeConditions', ['prone']],
            [T1, 'activeConditionMeta', { prone: { dc: 10 } }],
        ]);
        expect(logs).toEqual([
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-hold-repeat',
                targetName: T1,
                saveDc: 15,
                saveType: 'wis',
                success: true,
                roll: 6,
                total: 15,
                saveBonus: 9,
                description: `${T1} succeeded on its repeat Wisdom save (DC 15, rolled 6 + 9 = 15) — Hold Monster ends.`,
                timestamp: expect.any(Number),
            },
            {
                type: 'condition',
                action: 'removed',
                characterName: T1,
                condition: 'Paralyzed',
                reason: 'Hold Monster ends (repeat save succeeded)',
                sourceName: CASTER,
                timestamp: expect.any(Number),
            },
        ]);
    });

    it('adjudicates ONLY the holdRepeatSave-marked condition (a B/D repeatSave-marked blinded meta in the same bucket stays out of this lane)', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 0 } }];
        seedTarget(T1, {
            activeConditions: ['paralyzed', 'blinded'],
            activeConditionMeta: {
                paralyzed: markerMeta(),
                blinded: { dc: 14, ability: 'CON', repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' } },
            },
        });

        dice(0.4); // rolled 9: 9 + 0 = 9 < 15 fails
        const result = await applyHoldTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: true, results: [{ condition: 'paralyzed', source: CASTER, success: false, roll: 9, total: 9 }] });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(1);
        expect(logs[0].type).toBe('save_result');
    });

    // ── Round latch (W-COND-OA #9a, owner ruling 2026-12-20 — "book wins
    // strictly") — the SHARED once-per-turn cadence latch the B6-4 manual-click
    // gate stamps (dispatchGatedRepeatSaveClick, _bdRepeatSave_<cond>_usedRound).
    // The pre-#9a RAW lane carried no latch: a failed mid-turn manual retry AND
    // the turn-end RAW repeat could BOTH fire in one turn.

    it('skips a marker the manual click already resolved THIS round (zero rolls/prompts/writes); a stale-round latch re-opens the cadence', async () => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 4 } }];
        seedTarget(T1, {
            activeConditions: ['paralyzed'],
            activeConditionMeta: { paralyzed: markerMeta() },
            _bdRepeatSave_paralyzed_usedRound: { round: currentRound, activeCreature: T1 },
        });

        const skipped = await applyHoldTurnEnd(campaignName, T1);
        expect(skipped).toEqual({ handled: false });
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();

        // Round 4 (latch stale): the cadence re-opens with zero cleanup pass.
        currentRound = 4;
        dice(0.4); // rolled 9: 9 + 4 = 13 < 15 fails
        const resolved = await applyHoldTurnEnd(campaignName, T1);
        expect(resolved).toEqual({ handled: true, results: [{ condition: 'paralyzed', source: CASTER, success: false, roll: 9, total: 13 }] });
    });

    // ── Corrupt round-latch FAIL-CLOSED (fixpass#849 census F4 Batch C guard,
    // the B/D adjudicateMarkedCondition mirror) ──
    // A corrupt stored latch resolves non-finite; the guard FAILS CLOSED (loud
    // console.error + the skip face, ZERO writes, no save, no rows, corrupt face
    // byte-untouched — never repaired). Three faces, three distinct coercion legs
    // into the same !Number.isFinite refusal: a non-record face (`.round`
    // undefined → NaN), a record with a non-numeric .round (Number('abc') → NaN),
    // and a record with an infinite .round. The jclone store fake flattens
    // NaN/Infinity on seed/read, so the corrupt faces are seeded RAW and served
    // RAW exactly as a corrupted store would present them.
    const CORRUPT_LATCH_FACES = [
        ['a raw number face', 3],
        ['a record with a non-numeric .round', { round: 'abc' }],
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
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 4 } }];
        seedTarget(T1, {
            activeConditions: ['paralyzed'],
            activeConditionMeta: { paralyzed: markerMeta() },
        });
        seedRawLatch(T1, '_bdRepeatSave_paralyzed_usedRound', corruptFace);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await applyHoldTurnEnd(campaignName, T1);

            expect(result).toEqual({ handled: false });
            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy).toHaveBeenCalledWith(
                '[holdMonsterService] Refusing repeat-save adjudication — stored round latch is not a finite number:',
                T1, '_bdRepeatSave_paralyzed_usedRound',
            );
            expect(writes).toHaveLength(0);
            expect(logs).toHaveLength(0);
            expect(createSaveListener).not.toHaveBeenCalled();
            // The corrupt face is byte-untouched (never repaired).
            expect(store[T1]._bdRepeatSave_paralyzed_usedRound).toBe(corruptFace);
        } finally {
            errorSpy.mockRestore();
        }
    });

    // ── PC queued-prompt leg ──

    it('PC repeat arms the exact queued prompt (suppressOutcomeLog family idiom) + the arm row, and a resolved success ends the spell (Hold Person twin naming)', async () => {
        cs.creatures = [{ name: PC, type: 'player' }];
        seedTarget(PC, {
            activeConditions: ['paralyzed'],
            activeConditionMeta: { paralyzed: markerMeta({ [HOLD_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Hold Person' } }) },
        });
        listenerSeeds.push({
            promptId: 'prompt-1',
            promise: Promise.resolve({ roll: 12, saveBonus: 2, success: true }),
        });

        const result = await applyHoldTurnEnd(campaignName, PC);

        expect(createSaveListener).toHaveBeenCalledTimes(1);
        expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
            targetName: PC,
            saveType: 'WIS',
            saveDc: 15,
            dcSuccess: 'none',
            sourceName: CASTER,
            condition: 'Hold Person (repeat save)',
            suppressOutcomeLog: true,
        });
        expect(result).toEqual({ handled: true, results: [{ condition: 'paralyzed', source: CASTER, success: true, roll: 12, total: 14 }] });
        expect(tuples()).toEqual([
            [PC, 'activeConditions', []],
            [PC, 'activeConditionMeta', {}],
        ]);
        expect(logs).toEqual([
            {
                type: 'ability_use',
                characterName: CASTER,
                abilityName: 'Hold Person',
                description: `${PC} repeats its Wisdom save (DC 15) at the end of its turn.`,
                promptId: 'prompt-1',
            },
            {
                type: 'save_result',
                characterName: CASTER,
                rollType: 'save-hold-repeat',
                targetName: PC,
                saveDc: 15,
                saveType: 'wis',
                success: true,
                roll: 12,
                total: 14,
                saveBonus: 2,
                description: `${PC} succeeded on its repeat Wisdom save (DC 15, rolled 12 + 2 = 14) — Hold Person ends.`,
                timestamp: expect.any(Number),
            },
            {
                type: 'condition',
                action: 'removed',
                characterName: PC,
                condition: 'Paralyzed',
                reason: 'Hold Person ends (repeat save succeeded)',
                sourceName: CASTER,
                timestamp: expect.any(Number),
            },
        ]);
    });

    // ── Producer data holes refuse loudly (no-fallbacks law) ──

    it.each([
        { label: 'no dc', meta: { ability: 'wis', [HOLD_REPEAT_SAVE_MARKER]: { source: CASTER, featureName: 'Hold Monster' } } },
        { label: 'no marker source', meta: { dc: 15, ability: 'wis', [HOLD_REPEAT_SAVE_MARKER]: { featureName: 'Hold Monster' } } },
        { label: 'no marker featureName', meta: { dc: 15, ability: 'wis', [HOLD_REPEAT_SAVE_MARKER]: { source: CASTER } } },
    ])('refuses LOUDLY a marker with $label (zero writes/logs/prompts)', async ({ meta }) => {
        cs.creatures = [{ name: T1, type: 'npc', saveBonuses: { wis: 4 } }];
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedTarget(T1, { activeConditions: ['paralyzed'], activeConditionMeta: { paralyzed: meta } });

        const result = await applyHoldTurnEnd(campaignName, T1);

        expect(result).toEqual({ handled: false });
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(writes).toHaveLength(0);
        expect(logs).toHaveLength(0);
        expect(createSaveListener).not.toHaveBeenCalled();
    });
});
