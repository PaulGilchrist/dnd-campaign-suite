// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// Bane base lane: trigger-spell envelope construction + save-prompt wiring for
// applyBaneEffect. buildSaveDc stays MOCKED here as the isolation boundary — the
// composed caster DC producer, explicit-numeric merge order, and lv2 wrapper level
// are owned by baneService.sp011-save-dc.test.js (real buildSaveDc lane; the
// maxTargets ladder is owned by spellGates.bane.test.js + baneHandler.test.js;
// the runner/hook lanes mock both service exports). Sentinel 42 pins pass-through
// IDENTITY only (#1334): whatever buildSaveDc returned must reach every prompt and
// log — never re-derive the value here. Falsy-fallback is unique to this lane
// (only reachable with buildSaveDc stubbed). Live dispatch: triggerSpells.handleBane.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerBaneSpell, applyBaneEffect } from './baneService.js';

vi.mock('../../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
    buildSaveDc: vi.fn(),
}));

// deleteRuntimeKey completes the useRuntimeState surface that
// targetEffectsBucket.js (unmocked) imports, so an emptied-bucket write fails as
// a clean assertion instead of a TypeError.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { executeHandler } from '../../../services/automation/index.js';
import { createSaveListener, buildSaveDc } from '../../../services/automation/common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const MAP_NAME = 'testMap';

const PLAYER_STATS = {
    name: 'Bard',
    spellAbilities: { modifier: 3, saveDc: 13 },
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    computedStats: { saveBonuses: { CHA: 3 } },
};

const makeSpell = (overrides = {}) => ({
    name: 'Bane',
    level: 1,
    casting_time: '1 action',
    range: '30 feet',
    automation: { type: 'bane', maxTargets: 3 },
    ...overrides,
});

const FAILED_SAVE = { success: false, roll: 2, total: 2 };
const SUCCESSFUL_SAVE = { success: true, roll: 12, total: 12 };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('triggerBaneSpell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('ignores non-Bane spells: null, handler never reached', async () => {
        const result = await triggerBaneSpell({ name: 'Bless', level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
        expect(result).toBeNull();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // The envelope carries ONLY type + range: the synthesized maxTargets field is
    // retired (#1131 — baneHandler computes its own RAW upcast ladder from the
    // guarded slot level and never reads automation.maxTargets), so a row's
    // automation.maxTargets does NOT ride the envelope. The exact deep-equality
    // pin below is what proves the strip (input automation carries maxTargets: 3).
    it('builds the exact executeHandler envelope (maxTargets stripped from automation)', async () => {
        const handlerResult = { type: 'popup', payload: { marker: 'passthrough' } };
        executeHandler.mockResolvedValue(handlerResult);

        const spell = makeSpell();
        const result = await triggerBaneSpell(spell, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(executeHandler).toHaveBeenCalledWith(
            { name: 'Bane', automation: { type: 'bane', range: '30 feet' }, spell, spellSlotLevel: 1 },
            PLAYER_STATS,
            CAMPAIGN_NAME,
            MAP_NAME,
        );
        expect(result).toBe(handlerResult);
    });

    // Class A #1125 (S53 — the #1111 upstream-masker twin): the retired
    // `spell.range || '30 feet'` tail is DELETED — it laundered a fabricated range
    // onto the automation leg BEFORE baneHandler's #1115 chain guard could see the
    // corrupt row. A rangeless row dispatches with automation.range ABSENT and the
    // handler chain refuses loudly (zero writes); the service forwards the disk
    // row's face honestly.
    it('forwards an honest absent range for a rangeless row (no fabricated 30-feet)', async () => {
        executeHandler.mockResolvedValue(null);

        await triggerBaneSpell({ name: 'Bane', level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'bane' });
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 1` tail fabricated a slot level for a level-less row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(triggerBaneSpell({ name: 'Bane' }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME))
            .rejects.toThrow('slot level is required for bane');
        expect(consoleSpy).toHaveBeenCalledWith('[baneService] triggerBaneSpell: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('metaCtx.slotLevel takes precedence over spell.level', async () => {
        executeHandler.mockResolvedValue(null);
        await triggerBaneSpell(makeSpell({ level: 1 }), { slotLevel: 3 }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({ spellSlotLevel: 3 }),
            PLAYER_STATS,
            CAMPAIGN_NAME,
            MAP_NAME,
        );
    });

    it('returns null (not throws) when executeHandler rejects', async () => {
        executeHandler.mockRejectedValue(new Error('Handler failed'));
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

        const result = await triggerBaneSpell(makeSpell(), {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('[baneSpell] Failed to execute Bane handler:', expect.any(Error));
    });
});

describe('applyBaneEffect', () => {
    beforeEach(() => {
        vi.clearAllMocks(); // clears calls/results only — re-seed implementations explicitly below
        addEntry.mockImplementation(() => Promise.resolve());
        getRuntimeValue.mockReturnValue([]);
        // undefined buildSaveDc → caster save-DC fallback lane (13) by default, so no
        // sentinel/stub value set by one test can leak into another if order changes.
        buildSaveDc.mockReturnValue(undefined);
        createSaveListener.mockReturnValue({
            promise: Promise.resolve(FAILED_SAVE),
            promptId: 'test-prompt-id',
        });
    });

    it.each([
        ['empty array', []],
        ['non-array string', 'not-an-array'],
    ])('returns null for invalid targetNames (%s) with zero side effects', async (_label, targetNames) => {
        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targetNames);

        expect(result).toBeNull();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Sentinel pin (#1334): stub returns 42 (not derivable from PLAYER_STATS —
    // caster DC is 13); asserts the SAME value reaches both targets' prompts and
    // logs, and that the DC is composed ONCE per cast. Composition of the real DC
    // is the sp011 twin's producer lane.
    it('forwards the buildSaveDc sentinel into every prompt config and cast log (once-per-cast DC, one prompt per target)', async () => {
        buildSaveDc.mockReturnValue(42);

        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin', 'Orc']);

        expect(buildSaveDc).toHaveBeenCalledTimes(1);

        const configs = createSaveListener.mock.calls.map(c => c[1]);
        expect(configs).toEqual([
            { targetName: 'Goblin', saveType: 'CHA', saveDc: 42, dcSuccess: 'none', advantage: false, disadvantage: false },
            { targetName: 'Orc', saveType: 'CHA', saveDc: 42, dcSuccess: 'none', advantage: false, disadvantage: false },
        ]);
        expect(createSaveListener.mock.calls.map(c => c[0])).toEqual([CAMPAIGN_NAME, CAMPAIGN_NAME]);

        const castLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'spell' && c[1]?.promptId);
        expect(castLogs.map(c => c[1].description)).toEqual([
            'Bard casts Bane on Goblin (DC 42 CHA save).',
            'Bard casts Bane on Orc (DC 42 CHA save).',
        ]);
        expect(castLogs.every(c => c[1].promptId === 'test-prompt-id')).toBe(true);

        expect(result.payload.description).toBe('2 of 2 target(s) affected by Bane.');
    });

    it('falls back to caster spellAbilities.saveDc when buildSaveDc returns falsy', async () => {
        buildSaveDc.mockReturnValue(null);

        await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(createSaveListener).toHaveBeenCalledWith(
            CAMPAIGN_NAME,
            expect.objectContaining({ saveDc: 13 }),
        );
    });

    it('refuses a fabricated DC on a corrupt row — the retired `|| 8 + (proficiency || 2)` rung is struck (Class A, gated item 2)', async () => {
        buildSaveDc.mockReturnValue(null);
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // The retired rung FABRICATED 11 (8 + proficiency 3) on a row without
            // a cached saveDc — the builder caches saveDc for EVERY spellcaster,
            // so absence is corrupt-only → loud refusal, ZERO save-listener writes.
            await expect(applyBaneEffect(makeSpell(), { name: 'Bard', proficiency: 3 }, CAMPAIGN_NAME, MAP_NAME, ['Goblin']))
                .rejects.toThrow('spell save DC is required for bane');
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    // One test pins the whole observable output of a failed save: the exact
    // concentration te write (skipSync), the save-verdict passthrough row
    // (roll/total/dc/success), the -1d4 automation log, and the popup.
    it('failed save: exact te (skipSync) + verdict log + automation log + popup', async () => {
        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [{ target: 'Goblin', effect: 'bane_penalty', source: 'Bard', slotLevel: 1, duration: 'concentration' }],
            CAMPAIGN_NAME,
            true,
        );

        const saves = addEntry.mock.calls.filter(c => c[1]?.type === 'save_result');
        expect(saves).toHaveLength(1);
        expect(saves[0][1]).toMatchObject({
            targetName: 'Goblin',
            saveType: 'CHA',
            saveDc: PLAYER_STATS.spellAbilities.saveDc,
            success: false,
            roll: 2,
            total: 2,
        });

        const autoLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'automation');
        expect(autoLogs).toHaveLength(1);
        expect(autoLogs[0][1].description).toContain('Goblin fails CHA save against Bane');
        expect(autoLogs[0][1].description).toContain('-1d4 penalty');

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Bane',
                description: '1 of 1 target(s) affected by Bane.',
            },
        });
    });

    it('save success: no effect write, no automation log, zero affected', async () => {
        createSaveListener.mockReturnValue({
            promise: Promise.resolve(SUCCESSFUL_SAVE),
            promptId: 'test-prompt-id',
        });

        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry.mock.calls.filter(c => c[1]?.type === 'automation')).toHaveLength(0);
        expect(result.payload.description).toBe('0 of 1 target(s) affected by Bane.');
    });

    it('mixed saves: only the failed target gets a te; summary log and popup agree on the split', async () => {
        createSaveListener.mockImplementation((campaign, config) => ({
            promise: Promise.resolve(
                config.targetName === 'Goblin' ? FAILED_SAVE : SUCCESSFUL_SAVE
            ),
            promptId: 'test-prompt-id',
        }));

        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin', 'Orc']);

        const teWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
        expect(teWrites).toHaveLength(1);
        expect(teWrites[0][2]).toEqual([
            { target: 'Goblin', effect: 'bane_penalty', source: 'Bard', slotLevel: 1, duration: 'concentration' },
        ]);

        const summary = addEntry.mock.calls.find(c => c[1]?.targets);
        expect(summary[1].targets).toEqual(['Goblin', 'Orc']);
        expect(summary[1].description).toContain('1 target(s) affected, 1 succeeded');

        expect(result.payload.description).toBe('1 of 2 target(s) affected by Bane.');
    });

    it('re-cast replaces the same-source te in place and preserves unrelated effects', async () => {
        getRuntimeValue.mockReturnValue([
            { target: 'Goblin', effect: 'bane_penalty', source: 'Bard', slotLevel: 1, duration: 'concentration' },
            { target: 'Goblin', effect: 'bless_bonus', source: 'Bard', slotLevel: 1 },
            { target: 'Goblin', effect: 'bane_penalty', source: 'OldCaster', slotLevel: 1, duration: 'concentration' },
        ]);

        await applyBaneEffect(makeSpell({ level: 2 }), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        // Exact array: same-source te replaced at its index (lv2), everything else untouched.
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [
                { target: 'Goblin', effect: 'bane_penalty', source: 'Bard', slotLevel: 2, duration: 'concentration' },
                { target: 'Goblin', effect: 'bless_bonus', source: 'Bard', slotLevel: 1 },
                { target: 'Goblin', effect: 'bane_penalty', source: 'OldCaster', slotLevel: 1, duration: 'concentration' },
            ],
            CAMPAIGN_NAME,
            true,
        );
    });

    // Class A #1151 (S67): the retired `|| '1 action'` tails are DELETED — one
    // guarded const feeds BOTH the per-target cast row and the summary row, so a
    // healthy row's casting_time flows verbatim into both (no fabrication).
    it('casting_time flows verbatim into cast + summary log rows (healthy row)', async () => {
        await applyBaneEffect({ name: 'Bane', level: 1, casting_time: 'Bonus Action', range: '30 feet' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        const spellLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'spell');
        expect(spellLogs).toHaveLength(2); // per-target cast row + summary row
        for (const [, entry] of spellLogs) {
            expect(entry.castingTime).toBe('Bonus Action');
        }
    });

    // ...the corrupt counterpart: a row WITHOUT casting_time (corrupt-only per the
    // disk census — both rulesets author it) gets HONEST ABSENCE + the loud guard;
    // the cast itself is unaffected.
    it('corrupt row (no casting_time): cast + summary rows omit castingTime (honest absence) + loud guard; the cast still applies', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

        const result = await applyBaneEffect({ name: 'Bane', level: 1, range: '30 feet' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(consoleSpy).toHaveBeenCalledWith('[baneService] applyBaneEffect: spell row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action").');
        const spellLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'spell');
        expect(spellLogs).toHaveLength(2);
        for (const [, entry] of spellLogs) {
            expect(entry.castingTime).toBeUndefined();
        }
        // The cast itself is unaffected: the penalty effect still lands.
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([expect.objectContaining({ target: 'Goblin', effect: 'bane_penalty' })]),
            CAMPAIGN_NAME,
            true,
        );
        expect(result.payload.description).toBe('1 of 1 target(s) affected by Bane.');
    });

    // Class A B5-13 bare slot guard (#1067): spell.level nullish -> LOUD refusal,
    // zero prompts/logs/writes (the retired `|| 1` tail fabricated a slot level and
    // stamped it into the te write + cast logs). `== null` so a legal level 0 flows
    // through — never swallowed into a fabrication.
    it('throws (and logs exact prefix) when spell level is missing — zero side effects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(applyBaneEffect({ name: 'Bane' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']))
            .rejects.toThrow('spell level is required for bane');
        expect(consoleSpy).toHaveBeenCalledWith('[baneService] applyBaneEffect: spell level is missing');
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('survives log-backend rejections: effect still applied, result returned, error surfaced', async () => {
        addEntry.mockImplementation(() => Promise.reject(new Error('Log failed')));
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);
        await Promise.resolve(); // flush fire-and-forget rejections

        expect(result.payload.description).toBe('1 of 1 target(s) affected by Bane.');
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([
                expect.objectContaining({ target: 'Goblin', effect: 'bane_penalty' }),
            ]),
            CAMPAIGN_NAME,
            true,
        );
        expect(consoleSpy).toHaveBeenCalledWith('[baneSpell] Error logging cast:', expect.any(Error));
    });
});
