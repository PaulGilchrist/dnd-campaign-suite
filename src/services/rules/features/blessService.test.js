// @maintained-by-ai 2026-10-21
// blessService lane contract — two live lanes, one file, no duplication elsewhere:
// 1) triggerBlessSpell: gate + envelope forwarder. Live dispatch:
//    spellCastService/execution/triggerSpells.js handleBless (:153) spreads
//    { ...metaCtx, spellSaveDc } in, then DISCARDS the return (:155-156);
//    the live picker is spellGates.gateBless (own lane). blessHandler.test.js
//    owns the executeHandler→handle popup side — this file mocks executeHandler
//    and pins only the envelope it receives. Bless has NO saving throw
//    (disk row: no save field, 2024 attack_type null) — the spellSaveDc
//    sentinel is pinned NOT-read (#1338 determination).
// 2) applyBlessEffect: SOLE owner of the apply-side writes. Called directly by
//    useSimpleSpellHandlers.js:288 (metamagic confirm), never via blessHandler
//    (blessHandler.test.js:5-8). One full-set write per cast, skipSync=true in
//    the 5th position; effect key from the targetEffectDefinitions registry
//    (:699 bless_bonus); replace per target+source; duration 'concentration'
//    mirrors the disk row (concentration: true, #1290 boundary).
// Live cross-lane note (reported, not fixed here): the bane spec
// (useSimpleSpellHandlers.js:287) forwards the paid slot as level: per SP-011;
// the bless spec (:288) does not, so metamagic-upcast bless stamps slotLevel 1
// in this lane's row — the trigger lane's metaCtx.slotLevel precedence below
// pins the seam awaiting that wiring fix.
// Weapon-row gap #1238 verdict: blessService composes NO weapon rows (te write
// only) — gap does not live in this lane.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import { getEffectDefinition } from '../../combat/conditions/targetEffectDefinitions.js';

vi.mock('../../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { executeHandler } from '../../../services/automation/index.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';
import { triggerBlessSpell, applyBlessEffect } from './blessService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const MAP_NAME = 'testMap';

// Disk-derived fixtures — never hand-transcribed (#1339).
const DISK_BLESS = spells5e.find(s => s.name === 'Bless');
const BLESS_TE = getEffectDefinition('bless_bonus').effect;
const NEAR_MISS_NAMES = spells5e
    .map(s => s.name)
    .filter(n => /bless|bane|blade/i.test(n) && n !== 'Bless');

const PLAYER_STATS = { name: 'Cleric' };

describe('triggerBlessSpell — gate + envelope forwarder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ...NEAR_MISS_NAMES.map(n => [n]),
        ['bless (trailing space)'],
        [''],
        [undefined],
        [null],
    ])('spell name %j does not open the gate — null, zero dispatch', async (name) => {
        const result = await triggerBlessSpell({ name }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(result).toBeNull();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('matches the gate case-insensitively and forwards the exact envelope positionally', async () => {
        executeHandler.mockResolvedValue({ type: 'popup', payload: { forwarded: true } });
        const spell = { ...DISK_BLESS };

        for (const name of ['BLESS', 'bless', 'BlEsS']) {
            executeHandler.mockClear();
            const result = await triggerBlessSpell({ ...spell, name }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            // Exact envelope: no extra keys may leak in (e.g. a future {...metaCtx} spread).
            // Class A #1131: the synthesized maxTargets field is retired — the
            // envelope carries ONLY type + range (zero-consumer census on the
            // service source).
            expect(executeHandler.mock.calls[0][0]).toEqual({
                name: 'Bless',
                automation: { type: 'bless', range: DISK_BLESS.range },
                spell: { ...spell, name },
                spellSlotLevel: DISK_BLESS.level,
            });
            expect(executeHandler.mock.calls[0][1]).toBe(PLAYER_STATS);
            expect(executeHandler.mock.calls[0][2]).toBe(CAMPAIGN_NAME);
            expect(executeHandler.mock.calls[0][3]).toBe(MAP_NAME);
            expect(result).toEqual({ type: 'popup', payload: { forwarded: true } });
        }
    });

    it.each([
        ['metaCtx.slotLevel outranks spell.level (paid-slot upcast)', { slotLevel: 4 }, { ...DISK_BLESS, level: 2 }, 4],
        ['spell.level used when metaCtx.slotLevel absent', {}, { ...DISK_BLESS, level: 2 }, 2],
    ])('slotLevel precedence: %s', async (_label, metaCtx, spell, expected) => {
        executeHandler.mockResolvedValue(null);

        await triggerBlessSpell(spell, { spellSaveDc: 99, ...metaCtx }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        const action = executeHandler.mock.calls[0][0];
        expect(action.spellSlotLevel).toBe(expected);
        // Bless has no save — the triggerSpells-spread spellSaveDc must NOT
        // reach the envelope (#1338 determination).
        expect(action).not.toHaveProperty('spellSaveDc');
        expect(action.automation).not.toHaveProperty('saveDc');
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 1` tail fabricated a slot level for a level-less row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(triggerBlessSpell({ name: 'Bless' }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME))
            .rejects.toThrow('slot level is required for bless');
        expect(consoleSpy).toHaveBeenCalledWith('[blessService] triggerBlessSpell: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('forwards spell.range honestly; the synthesized maxTargets field is GONE (#1131 census: zero consumers)', async () => {
        executeHandler.mockResolvedValue(null);

        // A hand-built row carrying an automation block (the disk rows author
        // none): the envelope forwards ONLY type + range — the row's
        // automation.maxTargets no longer rides (the field is retired dead:
        // blessHandler computes its own RAW upcast ladder from the guarded
        // slot level and never reads it, the target-selection popup is
        // vestigial, and triggerSpells.js discards the service return).
        await triggerBlessSpell({ ...DISK_BLESS, range: '60 feet', automation: { maxTargets: 6 } }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
        expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'bless', range: '60 feet' });
        expect(executeHandler.mock.calls[0][0].automation).not.toHaveProperty('maxTargets');

        // Class A #1125 (S53 — the #1111 upstream-masker twin): the retired
        // `spell.range || '30 feet'` tail is DELETED — it laundered a fabricated
        // range onto the automation leg BEFORE blessHandler's #1115 chain guard
        // could see the corrupt row. The service forwards the disk row's face
        // honestly; a rangeless row dispatches with automation.range ABSENT and
        // the handler chain refuses loudly (zero writes). Disk census: BOTH
        // rulesets author top-level range '30 feet' on the Bless row (no
        // automation block) — the healthy lane is byte-identical.
        await triggerBlessSpell({ name: 'Bless', level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
        expect(executeHandler.mock.calls[1][0].automation).toEqual({ type: 'bless' });
        expect(executeHandler.mock.calls[1][0].automation.range).toBeUndefined();
        expect(executeHandler.mock.calls[1][0].automation).not.toHaveProperty('maxTargets');
    });

    it('returns the handler result unchanged; on throw returns null with the exact console.error', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const error = new Error('Handler failed');

        const forwarded = { type: 'popup', payload: { name: 'Bless' } };
        executeHandler.mockResolvedValue(forwarded);
        await expect(triggerBlessSpell({ ...DISK_BLESS }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME))
            .resolves.toBe(forwarded);

        executeHandler.mockRejectedValue(error);
        const result = await triggerBlessSpell({ ...DISK_BLESS }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('[blessSpell] Failed to execute Bless handler:', error);
        consoleSpy.mockRestore();
    });
});

describe('applyBlessEffect — apply-side targetEffects writer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ['null', null],
        ['undefined', undefined],
        ['empty array', []],
        ['string', 'Goblin'],
        ['number', 5],
        ['object', { name: 'Goblin' }],
    ])('rejects invalid targetNames (%s): null, zero reads, zero writes, zero logs', async (_label, targets) => {
        const result = await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targets);

        expect(result).toBeNull();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        ['disk level', { ...DISK_BLESS }, DISK_BLESS.level],
        // #1156: the hand-built row carries casting_time — the production
        // confirm envelope stamps it (the bane spec's shape), so this fixture
        // mirrors the real wrapper; the corrupt (casting_time-less) face has
        // its own dedicated test below.
        ['explicit level on a hand-built row (paid-slot wrapper shape — #1067: the level-less row now refuses instead of defaulting)', { name: 'Bless', level: 2, casting_time: '1 action' }, 2],
    ])('one full-set write (skipSync pos 5): %s — exact bless row and popup envelope', async (_label, spell, expectedSlot) => {
        getRuntimeValue.mockReturnValue([]);

        const result = await applyBlessEffect(spell, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        const [scope, key, effects, campaign, skipSync] = setRuntimeValue.mock.calls[0];
        expect(scope).toBe('campaign');
        expect(key).toBe('targetEffects');
        expect(campaign).toBe(CAMPAIGN_NAME);
        expect(skipSync).toBe(true);
        expect(effects).toEqual([{
            target: 'Goblin',
            effect: BLESS_TE,
            source: 'Cleric',
            slotLevel: expectedSlot,
            duration: 'concentration',
        }]);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Bless',
                description: '1 of 1 target(s) blessed by Bless.',
            },
        });
    });

    it('replaces own bless row in place, upgrades the paid slot, scopes one row per target, preserves all others by identity', async () => {
        const existing = [
            { target: 'Goblin', effect: BLESS_TE, source: 'Cleric', slotLevel: 1, duration: 'concentration' },      // own row — replace idx 0
            { target: 'Goblin', effect: BLESS_TE, source: 'OtherCleric', slotLevel: 1, duration: 'concentration' },  // other caster — keep
            { target: 'Orc', effect: BLESS_TE, source: 'Cleric', slotLevel: 1, duration: 'concentration' },           // not re-targeted — keep
            { target: 'Goblin', effect: 'bane_penalty', source: 'Hag', slotLevel: 1 },                                 // unrelated effect — keep
        ];
        getRuntimeValue.mockReturnValue(existing);

        const result = await applyBlessEffect({ ...DISK_BLESS, level: 3 }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin', 'Skeleton']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        const effects = setRuntimeValue.mock.calls[0][2];
        expect(effects).toEqual([
            { target: 'Goblin', effect: BLESS_TE, source: 'Cleric', slotLevel: 3, duration: 'concentration' },
            existing[1],
            existing[2],
            existing[3],
            { target: 'Skeleton', effect: BLESS_TE, source: 'Cleric', slotLevel: 3, duration: 'concentration' },
        ]);
        // Untouched rows are carried by reference, and each target holds exactly one own bless row.
        expect(effects[1]).toBe(existing[1]);
        expect(effects.filter(te => te.effect === BLESS_TE && te.source === 'Cleric' && te.target === 'Goblin')).toHaveLength(1);
        expect(result.payload.description).toBe('2 of 2 target(s) blessed by Bless.');
    });

    // Class A #1156 (S90): the old third it.each case — a hand-built
    // level-1 row with NO casting_time expecting the tail's fabricated
    // '1 action' — is RETIRED. It blessed the `|| '1 action'` tail (the
    // #1151 PENDING-FIX load-bearing fabrication); the corrupt face now gets
    // honest absence + the loud guard, pinned in the dedicated test below.
    it.each([
        ['explicit casting_time passthrough', { ...DISK_BLESS, casting_time: 'Bonus Action', level: 2 }, 'Bonus Action', 2],
        ['5e disk row (level + casting_time from disk)', { ...DISK_BLESS }, '1 action', 1],
    ])('logs the cast entry then the summary entry, both exact: %s', async (_label, spell, expectedCastingTime, expectedLevel) => {
        getRuntimeValue.mockReturnValue([]);
        const targets = ['Goblin', 'Orc'];

        await applyBlessEffect(spell, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targets);

        expect(addEntry).toHaveBeenCalledTimes(2);
        const [castEntry, summaryEntry] = addEntry.mock.calls.map(c => c[1]);
        expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN_NAME);
        expect(addEntry.mock.calls[1][0]).toBe(CAMPAIGN_NAME);
        expect(castEntry).toEqual({
            type: 'spell',
            characterName: 'Cleric',
            targetName: 'Goblin',
            targets,
            spellName: 'Bless',
            spellLevel: expectedLevel,
            castingTime: expectedCastingTime,
            description: 'Cleric casts Bless on Goblin, Orc.',
            timestamp: expect.any(Number),
        });
        expect(summaryEntry).toEqual({
            type: 'spell',
            characterName: 'Cleric',
            targetName: 'Goblin',
            targets,
            spellName: 'Bless',
            spellLevel: expectedLevel,
            castingTime: expectedCastingTime,
            description: 'Bless cast: 2 creature(s) blessed.',
            timestamp: expect.any(Number),
        });
        // Targets reach the log verbatim, special characters included.
        expect(castEntry.targets).toBe(targets);
    });

    // Class A #1156 (S90 — the #1151[b] bane-shape corrupt-row twin): the
    // retired tails fabricated '1 action' on a casting_time-less row (and, on
    // the 2024 ruleset, on EVERY healthy cast via the unblessed envelope —
    // closed by the #1156 envelope stamp). A row WITHOUT casting_time is now
    // corrupt-only (disk census: BOTH rulesets author it): loud guard + honest
    // absence on BOTH log rows; the cast itself proceeds.
    it('corrupt row (no casting_time): cast + summary rows omit castingTime (honest absence) + loud guard; the cast still applies', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        getRuntimeValue.mockReturnValue([]);

        const result = await applyBlessEffect({ name: 'Bless', level: 1 }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(consoleSpy).toHaveBeenCalledWith('[blessService] applyBlessEffect: spell row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action").');
        const spellLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'spell');
        // cast row + summary row — both carry the honest absence.
        expect(spellLogs.length).toBe(2);
        for (const [, entry] of spellLogs) {
            expect(entry.castingTime).toBeUndefined();
        }
        // The cast itself is unaffected: the bless effect still lands at the
        // real slot level, and the popup envelope is intact.
        const teWrite = setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
        expect(teWrite[2][0].effect).toBe(BLESS_TE);
        expect(teWrite[2][0].slotLevel).toBe(1);
        expect(result.payload.description).toBe('1 of 1 target(s) blessed by Bless.');
        consoleSpy.mockRestore();
    });

    it.each([
        ['null', null],
        ['undefined', undefined],
        ['string', 'corrupt'],
        ['object', { 0: 'corrupt' }],
    ])('coerces non-array storedEffects (%s) to a fresh list holding only this cast', async (_label, stored) => {
        getRuntimeValue.mockReturnValue(stored);

        await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin', 'Orc']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue.mock.calls[0][2]).toEqual([
            { target: 'Goblin', effect: BLESS_TE, source: 'Cleric', slotLevel: DISK_BLESS.level, duration: 'concentration' },
            { target: 'Orc', effect: BLESS_TE, source: 'Cleric', slotLevel: DISK_BLESS.level, duration: 'concentration' },
        ]);
    });

    // Class A B5-13 bare slot guard (#1067): spell.level nullish -> LOUD refusal,
    // zero reads/writes/logs (the retired `|| 1` tail fabricated slotLevel 1 for a
    // level-less row and stamped it into the te write + cast logs). `== null` so a
    // legal level 0 would flow through — never swallowed into a fabrication.
    it('throws (and logs exact prefix) when spell level is missing — zero side effects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        await expect(applyBlessEffect({ name: 'Bless' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']))
            .rejects.toThrow('spell level is required for bless');
        expect(consoleSpy).toHaveBeenCalledWith('[blessService] applyBlessEffect: spell level is missing');
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        consoleSpy.mockRestore();
    });

    it('swallows log rejections: cast still writes state, returns popup, and both catches console.error', async () => {
        getRuntimeValue.mockReturnValue([]);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const error = new Error('Log failed');
        addEntry.mockRejectedValue(error);

        const result = await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(result.payload.description).toBe('1 of 1 target(s) blessed by Bless.');
        for (let i = 0; i < 5; i++) await Promise.resolve(); // flush the two .catch microtasks
        expect(consoleSpy).toHaveBeenNthCalledWith(1, '[blessSpell] Error logging cast:', error);
        expect(consoleSpy).toHaveBeenNthCalledWith(2, '[blessSpell] Error logging summary:', error);
        consoleSpy.mockRestore();
    });
});
