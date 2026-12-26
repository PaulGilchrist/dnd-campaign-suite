// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// blessService lane contract — two live lanes, one file, no duplication elsewhere:
// 1) triggerBlessSpell: gate + envelope forwarder. Live dispatch:
//    spellCastService/execution/triggerSpells.js handleBless (:148) spreads
//    { ...metaCtx, spellSaveDc } in, then DISCARDS the return; the live picker
//    is spellGates.gateBless (own lane). blessHandler.test.js owns the
//    executeHandler→handle popup side — this file mocks executeHandler and pins
//    only the envelope it receives. Bless has NO saving throw (disk row: no
//    save field, 2024 attack_type null) — the spellSaveDc sentinel is pinned
//    NOT-read (#1338 determination).
// 2) applyBlessEffect: SOLE owner of the apply-side writes. Called directly by
//    the metamagic confirm spec (useSimpleSpellHandlers.js:443), never via
//    blessHandler (blessHandler.test.js:9-12). One full-set write per cast via
//    writeTargetEffectsBucket (skipSync=true forwarded in the 5th position);
//    effect key from the targetEffectDefinitions registry (bless_bonus);
//    replace per target+source; duration 'concentration' mirrors the disk row
//    (concentration: true, #1290 boundary).
// Hook-side paid-slot forwarding (the bless confirm spec stamps
// `level: p.metaCtx?.slotLevel || p.spellLevel` — SP-011/#1340, CLOSED) is
// pinned in useSpellMetamagicFlow/useSimpleSpellHandlers.bless-bane-sp011
// .test.js; this file pins the service-side slotLevel precedence and the
// whole apply-side contract.
// Weapon-row gap #1238 verdict: blessService composes NO weapon rows (te write
// only) — gap does not live in this lane.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../public/data/spells.json';
import { getEffectDefinition } from '../../combat/conditions/targetEffectDefinitions.js';

vi.mock('../../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// useRuntimeState surface: writeTargetEffectsBucket (targetEffectsBucket.js)
// imports setRuntimeValue AND deleteRuntimeKey from this module — both must
// exist on the mock or the empty-bucket branch crashes the lane.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { executeHandler } from '../../../services/automation/index.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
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

    // The trailing-space case is a REAL 'bless ' row: it falsifies any
    // .trim() laundering of the gate (the pre-2026-12-24 fixture carried the
    // parenthetical text instead and tested nothing extra).
    it.each([
        ...NEAR_MISS_NAMES.map(n => [n]),
        ['bless '],
        [''],
        [undefined],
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
            // Exact envelope: no extra keys may leak in (e.g. a future
            // {...metaCtx} spread or a synthesized field — the retired
            // maxTargets tail, #1131 zero-consumer census).
            expect(executeHandler.mock.calls[0][0]).toEqual({
                name: 'Bless',
                automation: { type: 'bless', range: DISK_BLESS.range },
                spell: { ...spell, name },
                spellSlotLevel: DISK_BLESS.level,
            });
            expect(executeHandler.mock.calls[0][1]).toBe(PLAYER_STATS);
            expect(executeHandler.mock.calls[0][2]).toBe(CAMPAIGN_NAME);
            expect(executeHandler.mock.calls[0][3]).toBe(MAP_NAME);
            // The handler result passes through unchanged.
            expect(result).toEqual({ type: 'popup', payload: { forwarded: true } });
        }
    });

    // Service-side precedence contract; the hook-side paid-slot forwarding that
    // feeds metaCtx.slotLevel is pinned in the SP-011 lane (see header).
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

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero
    // dispatch (the retired `|| 1` tail fabricated a slot level).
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
        // automation.maxTargets no longer rides (blessHandler computes its own
        // RAW upcast ladder from the guarded slot level and never reads it).
        await triggerBlessSpell({ ...DISK_BLESS, range: '60 feet', automation: { maxTargets: 6 } }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
        expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'bless', range: '60 feet' });
        expect(executeHandler.mock.calls[0][0].automation).not.toHaveProperty('maxTargets');

        // Class A #1125: the retired `spell.range || '30 feet'` tail is
        // DELETED — it laundered a fabricated range BEFORE blessHandler's #1115
        // chain guard could see the corrupt row. A rangeless row dispatches
        // with automation.range ABSENT and the handler chain refuses loudly
        // (zero writes). Disk census: BOTH rulesets author top-level range
        // '30 feet' on the Bless row — the healthy lane is byte-identical.
        await triggerBlessSpell({ name: 'Bless', level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
        expect(executeHandler.mock.calls[1][0].automation).toEqual({ type: 'bless' });
        expect(executeHandler.mock.calls[1][0].automation.range).toBeUndefined();
        expect(executeHandler.mock.calls[1][0].automation).not.toHaveProperty('maxTargets');
    });

    // The resolve passthrough is pinned by the envelope test above; this pins
    // the catch branch: no rethrow, null result, exact console.error.
    it('on handler rejection returns null with the exact console.error', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const error = new Error('Handler failed');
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
        ['empty array', []],
        ['string', 'Goblin'],
        ['object', { name: 'Goblin' }],
    ])('rejects invalid targetNames (%s): null, zero reads, zero writes, zero logs', async (_label, targets) => {
        const result = await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targets);

        expect(result).toBeNull();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('one full-set write (skipSync pos 5): exact bless row + popup envelope', async () => {
        getRuntimeValue.mockReturnValue([]);

        const result = await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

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
            slotLevel: DISK_BLESS.level,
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

    // Distinguishing bytes on purpose: level 2 (not the disk 1) + 'Bonus
    // Action' (not the disk '1 action') — a fabricated slotLevel or a
    // resurrected `|| '1 action'` casting_time tail cannot pass these pins.
    it('logs the cast entry then the summary entry, both exact', async () => {
        getRuntimeValue.mockReturnValue([]);
        const targets = ['Goblin', 'Orc'];

        await applyBlessEffect({ ...DISK_BLESS, casting_time: 'Bonus Action', level: 2 }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targets);

        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN_NAME);
        expect(addEntry.mock.calls[1][0]).toBe(CAMPAIGN_NAME);
        const [castEntry, summaryEntry] = addEntry.mock.calls.map(c => c[1]);
        expect(castEntry).toEqual({
            type: 'spell',
            characterName: 'Cleric',
            targetName: 'Goblin',
            targets,
            spellName: 'Bless',
            spellLevel: 2,
            castingTime: 'Bonus Action',
            description: 'Cleric casts Bless on Goblin, Orc.',
            timestamp: expect.any(Number),
        });
        expect(summaryEntry).toEqual({
            type: 'spell',
            characterName: 'Cleric',
            targetName: 'Goblin',
            targets,
            spellName: 'Bless',
            spellLevel: 2,
            castingTime: 'Bonus Action',
            description: 'Bless cast: 2 creature(s) blessed.',
            timestamp: expect.any(Number),
        });
    });

    // Class A #1156: the retired `|| '1 action'` tails are DELETED — a row
    // WITHOUT casting_time (corrupt-only; BOTH rulesets' disk rows author it)
    // gets a loud guard + honest absence on BOTH log rows; the cast itself is
    // unaffected (the log field is display-only).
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
        ['nullish', null],
        ['string', 'corrupt'],
    ])('coerces non-array storedEffects (%s) to a fresh list holding only this cast', async (_label, stored) => {
        getRuntimeValue.mockReturnValue(stored);

        await applyBlessEffect({ ...DISK_BLESS }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin', 'Orc']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue.mock.calls[0][2]).toEqual([
            { target: 'Goblin', effect: BLESS_TE, source: 'Cleric', slotLevel: DISK_BLESS.level, duration: 'concentration' },
            { target: 'Orc', effect: BLESS_TE, source: 'Cleric', slotLevel: DISK_BLESS.level, duration: 'concentration' },
        ]);
    });

    // Class A B5-13 bare slot guard: spell.level nullish -> LOUD refusal, zero
    // reads/writes/logs (the retired `|| 1` tail fabricated slotLevel 1).
    // `== null` so a legal level 0 would flow through — never swallowed into
    // a fabrication.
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