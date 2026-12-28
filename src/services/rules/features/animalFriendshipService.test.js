// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// animalFriendshipService lane — triggerAnimalFriendship is the cast seam invoked by
// spellCastService execution/triggerSpells.js handleAnimalFriendship (metaCtx carries
// targetNames + spellSaveDc + slotLevel). Lane ownership: the picker-side beast
// listing (incl. its death gate) belongs to hooks/combat/spellGates.animalFriendship.test.js;
// dispatch internals belong to automation/handlers/spells/animalFriendshipHandler.test.js;
// confirm-runner paid-slot threading belongs to
// hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.animalFriendship.test.js.
// This suite owns only the service's public contract: name gate, Beast auto-selection,
// saveDc/slotLevel resolution, handler pass-through, and the refusal/error popups.
// Mock surface = service's real import set 1:1 (automation/index, damageUtils,
// monsterUtils). Deterministic: all deps mocked, no timers.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells from '../../../../public/data/spells.json';
import { triggerAnimalFriendship } from './animalFriendshipService.js';
import { executeHandler } from '../../automation/index.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

// Disk canon — name/level/DC come from spells.json, never transcribed.
const AF = spells.find(s => s.name === 'Animal Friendship');

const NO_TARGETS_POPUP = {
    type: 'popup',
    payload: {
        type: 'automation_info',
        name: 'Animal Friendship',
        description: 'No Beast targets available for Animal Friendship.',
    },
};

describe('triggerAnimalFriendship', () => {
    const campaignName = 'test-campaign';
    const mapName = 'testMap';
    const stats = {
        name: 'Druid',
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Wisdom' },
        proficiency: 4,
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    const call = (spell = AF, metaCtx = { targetNames: ['Wolf'] }, s = stats) =>
        triggerAnimalFriendship(spell, metaCtx, s, campaignName, mapName);

    // Name gate, one case per distinct branch: a falsy name (covers the
    // `|| ''` null-safety) and a near-miss containing both 'animal' and
    // 'friend' — any equality loosening (prefix/substring/case) reddens it.
    it.each([null, 'Animal Friends'])(
        'returns null and dispatches nothing for non-matching spell name %s',
        async (name) => {
            const result = await call({ ...AF, name });

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
            expect(getCombatContext).not.toHaveBeenCalled();
        }
    );

    // Mixed case is the strongest single case: reddens an exact-match-only
    // gate, a toUpperCase normalization, and any case-sensitive comparison.
    it('gate matches the name case-insensitively and returns the handler result verbatim', async () => {
        const sentinel = { type: 'popup', payload: { handled: true } };
        executeHandler.mockResolvedValue(sentinel);

        const result = await call({ ...AF, name: 'aNiMaL fRiEnDshIp' });

        expect(result).toBe(sentinel);
        expect(executeHandler).toHaveBeenCalledTimes(1);
    });

    it('auto-selects only Beasts and dispatches the full composed action', async () => {
        getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Wolf', type: 'npc' },
                { name: 'Goblin', type: 'npc' },
                { name: 'Druid', type: 'player' },
            ],
        });
        getMonsterData.mockImplementation(async (name) => {
            if (name === 'Wolf') return { type: 'Beast' };
            if (name === 'Goblin') return { type: 'Humanoid' };
            return null;
        });
        const sentinel = { type: 'popup', payload: { handled: true } };
        executeHandler.mockResolvedValue(sentinel);

        const result = await call(AF, { targetNames: [] });

        expect(result).toBe(sentinel);
        expect(getCombatContext).toHaveBeenCalledWith(campaignName);
        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler).toHaveBeenCalledWith(
            {
                name: 'Animal Friendship',
                automation: {
                    type: 'animal_friendship',
                    saveDc: stats.spellAbilities.saveDc,
                    targetNames: ['Wolf'],
                },
                spell: AF,
                spellSlotLevel: AF.level,
            },
            stats,
            campaignName,
            mapName,
        );
        // Players short-circuit before the bestiary; only npc creatures are looked up.
        expect(getMonsterData).toHaveBeenCalledWith('Wolf', null);
        expect(getMonsterData).toHaveBeenCalledWith('Goblin', null);
        expect(getMonsterData).not.toHaveBeenCalledWith('Druid', null);
    });

    it('passes explicit targetNames straight through without consulting combat context', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await call(AF, { targetNames: ['Wolf', 'Hawk'] });

        expect(getCombatContext).not.toHaveBeenCalled();
        expect(getMonsterData).not.toHaveBeenCalled();
        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({ targetNames: ['Wolf', 'Hawk'] }),
            }),
            stats,
            campaignName,
            mapName,
        );
    });

    it.each([
        {
            label: 'metaCtx spellSaveDc and slotLevel override stats and spell.level',
            spell: AF,
            metaCtx: { targetNames: ['Wolf'], spellSaveDc: 18, slotLevel: 3 },
            s: stats,
            saveDc: 18,
            slotLevel: 3,
        },
        {
            label: 'card tier: saveDc = spellAbilities.saveDc, slotLevel from the spell disk level',
            spell: AF,
            metaCtx: { targetNames: ['Wolf'] },
            s: stats,
            saveDc: 15,
            slotLevel: AF.level,
        },
    ])('resolves saveDc/slotLevel priority — $label', async ({ spell, metaCtx, s, saveDc, slotLevel }) => {
        executeHandler.mockResolvedValue({ type: 'popup' });

        await call(spell, metaCtx, s);

        expect(executeHandler).toHaveBeenCalledWith(
            expect.objectContaining({
                automation: expect.objectContaining({ saveDc }),
                spellSlotLevel: slotLevel,
            }),
            s,
            campaignName,
            mapName,
        );
    });

    it('refuses a fabricated DC on a corrupt row — the retired `|| 8 + (proficiency || 2)` rung is struck (Class A, gated item 2)', async () => {
        executeHandler.mockResolvedValue({ type: 'popup' });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // The retired rung FABRICATED saveDc 12 (8 + proficiency 4) on a row
            // without a cached saveDc — the builder caches saveDc for EVERY
            // spellcaster, so absence is corrupt-only → loud refusal, ZERO dispatch.
            await expect(call(AF, { targetNames: ['Wolf'] }, { name: 'Druid', proficiency: 4 }))
                .rejects.toThrow('spell save DC is required for animal friendship');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 1` tail fabricated a slot level for a level-less row).
    it('throws when slot level is absent everywhere, logging the missing-slot defect', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(call({ name: 'Animal Friendship' })).rejects.toThrow('slot level is required for animal friendship');
            expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('slot level is missing'));
            expect(executeHandler).not.toHaveBeenCalled();
        } finally {
            consoleSpy.mockRestore();
        }
    });

    it.each([
        {
            label: 'null combat context',
            context: null,
            monsters: {},
        },
        {
            label: 'only non-Beast npcs (known Humanoid, unknown Giant)',
            context: { creatures: [{ name: 'Goblin', type: 'npc' }, { name: 'Ogre', type: 'npc' }] },
            monsters: { Goblin: { type: 'Humanoid' } },
        },
    ])('returns the no-targets popup and never dispatches — $label', async ({ context, monsters }) => {
        getCombatContext.mockResolvedValue(context);
        getMonsterData.mockImplementation(async (name) => monsters[name] ?? null);

        const result = await call(AF, { targetNames: null });

        expect(result).toEqual(NO_TARGETS_POPUP);
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // Bestiary outage: an unresolvable creature degrades to NOT a Beast (a failed
    // lookup never fabricates a target) and the degradation is logged loudly.
    it('bestiary lookup failure defaults to not a Beast: no-targets popup, loud warning, never dispatches', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        getCombatContext.mockResolvedValue({ creatures: [{ name: 'Wolf', type: 'npc' }] });
        getMonsterData.mockRejectedValue(new Error('bestiary unavailable'));

        try {
            const result = await call(AF, { targetNames: null });

            expect(result).toEqual(NO_TARGETS_POPUP);
            expect(executeHandler).not.toHaveBeenCalled();
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('Monster data unavailable'),
                expect.any(Error),
            );
        } finally {
            warnSpy.mockRestore();
        }
    });

    it('returns the exact error popup when the handler throws, logging the failure', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        executeHandler.mockRejectedValue(new Error('Handler failed'));

        try {
            const result = await call();

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Animal Friendship',
                    description: 'Failed to execute Animal Friendship.',
                },
            });
            expect(consoleSpy).toHaveBeenCalledWith(
                expect.stringContaining('Failed to execute Animal Friendship'),
                expect.any(Error),
            );
        } finally {
            consoleSpy.mockRestore();
        }
    });
});