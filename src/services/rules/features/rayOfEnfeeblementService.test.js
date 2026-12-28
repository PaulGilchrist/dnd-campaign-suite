// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
import { triggerRayOfEnfeeblement } from './rayOfEnfeeblementService.js';
import { executeHandler } from '../../automation/index.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Forwarder lane. Sole production caller: triggerSpells.js:319
//   triggerRayOfEnfeeblement(spell, { ...metaCtx, spellSaveDc, targetName: rayTarget?.name }, playerStats, campaignName, mapName)
// Consumer of the envelope: automation/handlers/spells/rayOfEnfeeblementHandler.js (saveDc + targetName).
// Zero runtime-store writes here (no skipSync audit needed); zero dice rolled here.
const diskRow = (data) => data.find((s) => s.index === 'ray-of-enfeeblement');
const disk5e = diskRow(spells5e);
const disk2024 = diskRow(spells2024);

const campaignName = 'TestCampaign';
const mapName = 'testMap';
const playerStats = {
    name: 'Wizard',
    spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Intelligence', toHit: 9 },
    proficiency: 4,
};

describe('rayOfEnfeeblementService.triggerRayOfEnfeeblement', () => {
    let consoleSpy;

    beforeEach(() => {
        // vitest-4: clearAllMocks RETAINS implementations — reset then explicitly re-seed.
        vi.resetAllMocks();
        executeHandler.mockResolvedValue(undefined);
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    it('builds the exact envelope (name pinned to both-ruleset disk canon) and forwards it once with identity args, inputs unpolluted', async () => {
        const spell = { name: disk5e.name, level: disk5e.level };
        const metaCtx = { targetName: 'Goblin', spellSaveDc: 17 };
        const inputsBefore = cloneDeep({ spell, metaCtx, playerStats });

        await triggerRayOfEnfeeblement(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, statsArg, campArg, mapArg] = executeHandler.mock.calls[0];
        expect(Object.keys(action)).toEqual(['name', 'spell', 'automation']);
        // Chokepoint inline-dup drift pin: hardcoded action.name vs BOTH disks.
        expect(disk5e.name).toBe(disk2024.name);
        expect(disk5e.level).toBe(disk2024.level);
        expect(action.name).toBe(disk5e.name);
        expect(action.spell).toBe(spell);
        expect(Object.keys(action.automation)).toEqual(['type', 'saveDc', 'targetName']);
        expect(action.automation).toEqual({ type: 'ray_of_enfeeblement', saveDc: 17, targetName: 'Goblin' });
        expect(statsArg).toBe(playerStats);
        expect(campArg).toBe(campaignName);
        expect(mapArg).toBe(mapName);
        expect({ spell, metaCtx, playerStats }).toEqual(inputsBefore);
    });

    it.each([['undefined', undefined], ['0 (:0-swallow)', 0]])(
        'saveDc falls through metaCtx.spellSaveDc=%s to playerStats.spellAbilities.saveDc',
        async (_label, spellSaveDc) => {
            await triggerRayOfEnfeeblement({ name: disk5e.name, level: disk5e.level }, { spellSaveDc, targetName: 'Goblin' }, playerStats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'ray_of_enfeeblement', saveDc: 15, targetName: 'Goblin' });
        }
    );

    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` rung FABRICATED a DC on a corrupt row — the
    // builder caches spellAbilities.saveDc for EVERY spellcaster, so absence
    // (or a corrupt 0) is corrupt-only → loud refusal, ZERO dispatch.
    it.each([
        ['no saveDc, proficiency 4 — the retired rung fabricated 12', { spellAbilities: {}, proficiency: 4 }],
        ['saveDc 0 swallowed, proficiency 7 — the retired rung fabricated 15', { spellAbilities: { saveDc: 0 }, proficiency: 7 }],
        ['spellAbilities absent, proficiency 0 swallowed to default 2 — the retired rung fabricated 10', { proficiency: 0 }],
    ])('saveDc corrupt row: %s refuses a fabricated DC (Class A, gated item 2)', async (_label, stats) => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerRayOfEnfeeblement({ name: disk5e.name, level: disk5e.level }, { targetName: 'Goblin' }, stats, campaignName, mapName))
                .rejects.toThrow('spell save DC is required for ray of enfeeblement');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(consoleSpy).toHaveBeenCalled();
        } finally {
            consoleSpy.mockRestore();
        }
    });

    it("defaults targetName to 'Unknown' on the production caller's live shape (rayTarget?.name -> undefined)", async () => {
        await triggerRayOfEnfeeblement({ name: disk5e.name, level: disk5e.level }, { spellSaveDc: undefined, targetName: undefined }, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'ray_of_enfeeblement', saveDc: 15, targetName: 'Unknown' });
    });

    it('logs the exact prefix and re-throws the identical Error when executeHandler rejects', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);

        await expect(triggerRayOfEnfeeblement({ name: disk5e.name, level: disk5e.level }, { targetName: 'Goblin' }, playerStats, campaignName, mapName)).rejects.toBe(err);

        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[rayOfEnfeeblement] Trigger failed:', err);
    });

    it('throws TypeError OUTSIDE the try when playerStats is undefined: executeHandler and console.error untouched (try-boundary pin)', async () => {
        await expect(triggerRayOfEnfeeblement({ name: disk5e.name, level: disk5e.level }, { targetName: 'Goblin' }, undefined, campaignName, mapName)).rejects.toBeInstanceOf(TypeError);

        expect(executeHandler).toHaveBeenCalledTimes(0);
        expect(consoleSpy).toHaveBeenCalledTimes(0);
    });
});
