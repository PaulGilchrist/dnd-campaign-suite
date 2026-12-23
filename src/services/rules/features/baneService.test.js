// @maintained-by-ai 2026-10-21
// Bane base lane: trigger spell-envelope construction + save-prompt wiring for
// applyBaneEffect. buildSaveDc stays MOCKED here as the isolation boundary — the
// composed caster DC producer, explicit-numeric merge order, and lv2 wrapper level
// are owned by baneService.sp011-save-dc.test.js (real buildSaveDc lane, disk-canonical
// Bane row + maxTargets ladder owned by spellGates.bane.test.js). Sentinel 42 pins
// pass-through IDENTITY only (#1334): whatever buildSaveDc returned must reach every
// prompt and log — never re-derive the value here. Falsy-fallback is unique to this
// lane (only reachable with buildSaveDc stubbed). Live dispatch: triggerSpells.handleBane.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerBaneSpell, applyBaneEffect } from './baneService.js';

vi.mock('../../../services/automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
    buildSaveDc: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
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

describe('triggerBaneSpell', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each(['Bless', 'Banishment'])(
        'ignores non-Bane spells (%s): null, handler never reached',
        async (name) => {
            const result = await triggerBaneSpell({ name, level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);
            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
        }
    );

    // Class A #1131 (S46): the synthesized maxTargets field is retired (census:
    // zero consumers — baneHandler computes its own RAW upcast ladder from the
    // guarded slot level and never reads automation.maxTargets; the target-
    // selection popup is vestigial; triggerSpells.js discards the service
    // return). The envelope carries ONLY type + range; a row's
    // automation.maxTargets no longer rides.
    it.each([
        ['standard spell', makeSpell(), {
            name: 'Bane',
            automation: { type: 'bane', range: '30 feet' },
            spellSlotLevel: 1,
        }],
        ['automation.maxTargets no longer rides the envelope (#1131 retire)', makeSpell({
            range: '60 feet',
            automation: { type: 'bane', maxTargets: 6 },
        }), {
            name: 'Bane',
            automation: { type: 'bane', range: '60 feet' },
            spellSlotLevel: 1,
        }],
    ])('builds the exact executeHandler envelope: %s', async (_label, spell, expectedAction) => {
        const handlerResult = { type: 'popup', payload: { marker: 'passthrough' } };
        executeHandler.mockResolvedValue(handlerResult);

        const result = await triggerBaneSpell(spell, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(executeHandler).toHaveBeenCalledWith(
            { ...expectedAction, spell },
            PLAYER_STATS,
            CAMPAIGN_NAME,
            MAP_NAME,
        );
        expect(executeHandler.mock.calls[0][0].automation).not.toHaveProperty('maxTargets');
        expect(result).toBe(handlerResult);
    });

    // Class A #1125 (S53 — the #1111 upstream-masker twin): the retired
    // `spell.range || '30 feet'` tail is DELETED — it laundered a fabricated
    // range onto the automation leg BEFORE baneHandler's #1115 chain guard
    // could see the corrupt row. The service forwards the disk row's face
    // honestly; a rangeless row dispatches with automation.range ABSENT and the
    // handler chain refuses loudly (zero writes). Disk census: BOTH rulesets
    // author top-level range '30 feet' on the Bane row (no automation block) —
    // the healthy lane is byte-identical.
    it('forwards an honest absent range for a rangeless row (the fabricated 30-feet tail is DELETED)', async () => {
        executeHandler.mockResolvedValue(null);

        await triggerBaneSpell({ name: 'Bane', level: 1 }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        const action = executeHandler.mock.calls[0][0];
        expect(action.automation).toEqual({ type: 'bane' });
        expect(action.automation).not.toHaveProperty('maxTargets');
        expect(action.automation.range).toBeUndefined();
        expect(action.spellSlotLevel).toBe(1);
        expect(action.spell).toEqual({ name: 'Bane', level: 1 });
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
        expect(consoleSpy).toHaveBeenCalled();
        consoleSpy.mockRestore();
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
        ['null', null],
        ['undefined', undefined],
        ['empty array', []],
        ['non-array string', 'not-an-array'],
    ])('returns null for invalid targetNames (%s) with zero side effects', async (_label, targetNames) => {
        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, targetNames);

        expect(result).toBeNull();
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('forwards the buildSaveDc sentinel into every prompt config and cast log (once-per-cast DC, one prompt per target)', async () => {
        // Sentinel pin (#1334): stub returns 42 (not derivable from PLAYER_STATS —
        // caster DC is 13); asserts the SAME value reaches both targets' prompts and
        // logs. Composition of the real DC is the sp011 twin's producer lane.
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

    it.each([
        ['caster spellAbilities.saveDc when buildSaveDc returns falsy', PLAYER_STATS, 13],
        ['8 + proficiency when spellAbilities is absent', { name: 'Bard', proficiency: 3 }, 11],
    ])('falls back to %s', async (_label, stats, expectedDc) => {
        buildSaveDc.mockReturnValue(null);

        await applyBaneEffect(makeSpell(), stats, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(createSaveListener).toHaveBeenCalledWith(
            CAMPAIGN_NAME,
            expect.objectContaining({ saveDc: expectedDc }),
        );
    });

    it('failed save: writes the exact concentration te (skipSync) and logs the -1d4 automation', async () => {
        const result = await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [{ target: 'Goblin', effect: 'bane_penalty', source: 'Bard', slotLevel: 1, duration: 'concentration' }],
            CAMPAIGN_NAME,
            true,
        );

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
            promise: Promise.resolve({ success: true, roll: 12, total: 12 }),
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
                config.targetName === 'Goblin' ? FAILED_SAVE : { success: true, roll: 12, total: 12 }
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

    it('logs save verdict passthrough (roll, total, dc, success) for the target', async () => {
        buildSaveDc.mockReturnValue(null);
        // SP-011: with buildSaveDc stubbed falsy the caster save-DC lane must bake
        // PLAYER_STATS.spellAbilities.saveDc (13) into the save log — never DC 10/11.
        await applyBaneEffect(makeSpell(), PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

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
    });

    // Class A #1151 (S67): the retired `|| '1 action'` tail is DELETED — the
    // healthy row flows the disk casting_time verbatim; the corrupt face (no
    // casting_time — corrupt-only per the disk census: both rulesets author it)
    // gets HONEST ABSENCE + the loud guard. The old pin mirrored the tail
    // (`spell.casting_time || '1 action'`) and blessed the fabrication.
    it('casting_time flows through verbatim; slotLevel flows from the real spell.level (no ||1 fabrication — #1067)', async () => {
        await applyBaneEffect({ name: 'Bane', level: 1, casting_time: 'Bonus Action', range: '30 feet' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        const castLog = addEntry.mock.calls.find(c => c[1]?.type === 'spell' && c[1]?.targetName);
        expect(castLog[1].spellLevel).toBe(1);
        expect(castLog[1].castingTime).toBe('Bonus Action');

        const teWrite = setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
        expect(teWrite[2][0].slotLevel).toBe(1);
    });

    it('corrupt row (no casting_time): cast + summary rows omit castingTime (honest absence) + loud guard; the cast still applies', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

        const result = await applyBaneEffect({ name: 'Bane', level: 1, range: '30 feet' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']);

        expect(consoleSpy).toHaveBeenCalledWith('[baneService] applyBaneEffect: spell row carries no casting_time — cast + summary log rows omit castingTime (honest absence; no fabricated "1 action").');
        const spellLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'spell');
        // per-target cast row + summary row — both carry the honest absence.
        expect(spellLogs.length).toBe(2);
        for (const [, entry] of spellLogs) {
            expect(entry.castingTime).toBeUndefined();
        }
        // The cast itself is unaffected: the penalty effect still lands.
        const teWrite = setRuntimeValue.mock.calls.find(c => c[1] === 'targetEffects');
        expect(teWrite[2][0].effect).toBe('bane_penalty');
        expect(result.payload.description).toBe('1 of 1 target(s) affected by Bane.');
        consoleSpy.mockRestore();
    });

    // Class A B5-13 bare slot guard (#1067): spell.level nullish -> LOUD refusal,
    // zero prompts/logs/writes (the retired `|| 1` tail fabricated a slot level for
    // a level-less row and stamped it into the te write + cast logs). `== null` so a
    // legal level 0 would flow through — never swallowed into a fabrication.
    it('throws (and logs exact prefix) when spell level is missing — zero side effects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(applyBaneEffect({ name: 'Bane' }, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME, ['Goblin']))
            .rejects.toThrow('spell level is required for bane');
        expect(consoleSpy).toHaveBeenCalledWith('[baneService] applyBaneEffect: spell level is missing');
        expect(createSaveListener).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        consoleSpy.mockRestore();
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
        expect(consoleSpy).toHaveBeenCalled();
        consoleSpy.mockRestore();
    });
});
