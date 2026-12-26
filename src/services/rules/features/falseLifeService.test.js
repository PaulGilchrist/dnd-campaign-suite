// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// AUDITED 2026-12-24 — falseLife lane: minimal behavioral suite (guard table, exact envelope + slot chain, error passthrough). Expression selection owned by falseLifeHandler (own lane); hub routing covered by spellCastService/execution/aoeHealingSpecial.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerFalseLife } from './falseLifeService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => {
    return { executeHandler: vi.fn() };
});

describe('falseLifeService.triggerFalseLife', () => {
    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    const playerStats = { name: 'Wizard', proficiency: 4 };
    let errorSpy;

    beforeEach(() => {
        vi.resetAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    // One truthy near-miss row (equality reject) + one falsy-name row
    // (`(spell.name || '')` coercion must not throw on undefined). {} covers
    // the falsy branch for undefined/null/'' alike — same code path.
    it.each([
        ['real-disk near-miss Fire Bolt', { name: 'Fire Bolt', level: 0 }],
        ['missing name (falsy coercion must not throw)', {}],
    ])('returns null without touching executeHandler for %s', async (_label, spell) => {
        const result = await triggerFalseLife(spell, {}, playerStats, campaignName, mapName);
        expect(result).toBeNull();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // Spell levels mirror the disk rows (public/data*/spells.json: False Life
    // is level 1 on both editions). Each row pins a distinct slot-resolution
    // edge: slotLevel wins · non-zero fallback + lowercase match · zero
    // preserved (no `|| 1` fabrication) + UPPERCASE match.
    it.each([
        ['metaCtx.slotLevel wins over spell.level', { slotLevel: 5 }, { name: 'False Life', level: 1 }, 5],
        ['null metaCtx falls back to spell.level (and matches lowercase)', null, { name: 'false life', level: 1 }, 1],
        ['synthetic spell.level 0 flows as the real 0 (and matches UPPERCASE)', {}, { name: 'FALSE LIFE', level: 0 }, 0],
    ])('builds exact envelope and forwards args verbatim — %s', async (_label, metaCtx, spell, expectedSlot) => {
        const handlerResult = { type: 'popup', payload: { type: 'automation_info', description: 'Gained temp HP' } };
        executeHandler.mockResolvedValue(handlerResult);

        const result = await triggerFalseLife(spell, metaCtx, playerStats, campaignName, mapName);

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, stats, campaign, map] = executeHandler.mock.calls[0];
        expect(action).toEqual({
            name: 'False Life',
            // Class A #1099 (orchestrator adjudication 2026-12-22): the automation
            // block carries ONLY the routing type — the retired hardcoded
            // tempHpExpression synthesis ('2d4+4', the 2024 value fabricated for
            // BOTH editions) is removed; falseLifeHandler resolves temp HP
            // validate-first from the disk heal ladder (complete 1-9 ladders on
            // both editions) or an authored face, and refuses loudly on a
            // ladder-gap row. toEqual is exhaustive: any re-added expression face
            // fails here.
            automation: { type: 'false_life' },
            spell,
            spellSlotLevel: expectedSlot,
        });
        // spell forwarded by reference so falseLifeHandler re-derives slot expression from disk heal_at_slot_level
        expect(action.spell).toBe(spell);
        expect(stats).toBe(playerStats);
        expect(campaign).toBe(campaignName);
        expect(map).toBe(mapName);
        expect(result).toBe(handlerResult); // handler result returned verbatim
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 1` tail fabricated a slot level for a corrupt row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        await expect(triggerFalseLife({ name: 'False Life' }, {}, playerStats, campaignName, mapName))
            .rejects.toThrow('slot level is required for false life');
        expect(errorSpy).toHaveBeenCalledWith('[falseLifeService] triggerFalseLife: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // Class A #1099: the handler's honest refusal for a ladder-gap row (null —
    // loud console.error at the handler) passes through verbatim: the service
    // never fabricates a substitute result, and adds no noise of its own.
    it('forwards the handler null refusal verbatim — no fabricated substitute on the refusal face', async () => {
        executeHandler.mockResolvedValue(null);

        const result = await triggerFalseLife({ name: 'False Life', level: 1 }, {}, playerStats, campaignName, mapName);

        expect(result).toBeNull();
        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('logs exact [falseLife] prefix with the identical Error and returns null when executeHandler rejects', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);

        const result = await triggerFalseLife({ name: 'False Life', level: 1 }, {}, playerStats, campaignName, mapName);

        expect(result).toBeNull();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith('[falseLife] Failed to execute False Life handler:', err);
    });
});
