import { describe, it, expect } from 'vitest';
import {
    CHEST_LOOT_CURRENCY_KEYS,
    emptyChestLoot,
    normalizeChestLoot,
    isChestLootEmpty,
    buildChestAwardPlan,
} from './chestLoot.js';

describe('chestLoot — emptyChestLoot', () => {
    it('is the canonical zeroed contents', () => {
        expect(emptyChestLoot()).toEqual({
            items: [],
            currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
        });
    });
});

describe('chestLoot — normalizeChestLoot', () => {
    it('returns null for absent loot (absence IS the empty chest)', () => {
        expect(normalizeChestLoot(undefined)).toBeNull();
        expect(normalizeChestLoot(null)).toBeNull();
    });

    it('passes a canonical object through with trimmed names', () => {
        const out = normalizeChestLoot({
            items: [{ name: '  Longsword +1 ', quantity: 1, description: '' }],
            currency: { pp: 0, gp: 250, sp: 0, cp: 0 },
        });
        expect(out).toEqual({
            items: [{ name: 'Longsword +1', quantity: 1, description: '' }],
            currency: { pp: 0, gp: 250, sp: 0, cp: 0 },
        });
    });

    it('defaults a missing quantity to 1 and a missing description to empty', () => {
        const out = normalizeChestLoot({ items: [{ name: 'Rope of Climbing' }] });
        expect(out.items).toEqual([{ name: 'Rope of Climbing', quantity: 1, description: '' }]);
        expect(out.currency).toEqual({ pp: 0, gp: 0, sp: 0, cp: 0 });
    });

    it('defaults absent items/currency keys to the canonical empties', () => {
        expect(normalizeChestLoot({})).toEqual(emptyChestLoot());
        expect(normalizeChestLoot({ currency: { gp: 10 } }).items).toEqual([]);
        expect(normalizeChestLoot({ items: [] }).currency).toEqual({ pp: 0, gp: 0, sp: 0, cp: 0 });
    });

    it('accepts numeric-string coins and whole-number quantities (typed inputs)', () => {
        const out = normalizeChestLoot({
            items: [{ name: 'Torch', quantity: '20' }],
            currency: { gp: '75' },
        });
        expect(out.items[0].quantity).toBe(20);
        expect(out.currency.gp).toBe(75);
    });

    it('ignores unknown keys on the loot object and on item rows', () => {
        const out = normalizeChestLoot({
            items: [{ name: 'Shield', note: 'open record' }],
            extra: true,
        });
        expect(out.items).toEqual([{ name: 'Shield', quantity: 1, description: '' }]);
        expect(out.extra).toBeUndefined();
    });

    it('throws loudly on malformed shapes — never repairs, never drops', () => {
        expect(() => normalizeChestLoot('gold')).toThrow(/must be an object/);
        expect(() => normalizeChestLoot([])).toThrow(/must be an object/);
        expect(() => normalizeChestLoot({ items: 'two swords' })).toThrow(/"items" must be a list/);
        expect(() => normalizeChestLoot({ items: ['Gold'] })).toThrow(/item 1 must be an object/);
        expect(() => normalizeChestLoot({ items: [{ name: '   ' }] })).toThrow(/item 1 needs a non-empty name/);
        expect(() => normalizeChestLoot({ items: [{ name: 'A', quantity: 0 }] })).toThrow(/quantity must be a whole number >= 1/);
        expect(() => normalizeChestLoot({ items: [{ name: 'A', quantity: 1.5 }] })).toThrow(/quantity must be a whole number >= 1/);
        expect(() => normalizeChestLoot({ items: [{ name: 'A', quantity: 'many' }] })).toThrow(/quantity must be a whole number >= 1/);
        expect(() => normalizeChestLoot({ items: [{ name: 'A', quantity: -2 }] })).toThrow(/item 1/);
        expect(() => normalizeChestLoot({ items: [{ name: 'ok' }, { name: '' }] })).toThrow(/item 2 needs a non-empty name/);
        expect(() => normalizeChestLoot({ currency: 5 })).toThrow(/"currency" must be an object/);
        expect(() => normalizeChestLoot({ currency: { gp: -1 } })).toThrow(/"gp" must be a non-negative whole number/);
        expect(() => normalizeChestLoot({ currency: { gp: 1.5 } })).toThrow(/non-negative whole number/);
    });
});

describe('chestLoot — isChestLootEmpty', () => {
    it('null loot is empty', () => {
        expect(isChestLootEmpty(null)).toBe(true);
        expect(isChestLootEmpty(normalizeChestLoot(null))).toBe(true);
    });

    it('zeroed contents are empty', () => {
        expect(isChestLootEmpty(emptyChestLoot())).toBe(true);
        expect(isChestLootEmpty({ items: [], currency: { pp: 0, gp: 0, sp: 0, cp: 0 } })).toBe(true);
    });

    it('any item row OR any coin makes it non-empty', () => {
        expect(isChestLootEmpty({ items: [{ name: 'A' }], currency: { pp: 0, gp: 0, sp: 0, cp: 0 } })).toBe(false);
        expect(isChestLootEmpty({ items: [], currency: { pp: 0, gp: 1, sp: 0, cp: 0 } })).toBe(false);
    });
});

describe('chestLoot — buildChestAwardPlan', () => {
    it('builds one add-intent per row (server mints ids — the client never fabricates one)', () => {
        const plan = buildChestAwardPlan({
            items: [
                { name: 'Longsword +1', quantity: 1, description: 'fine whetstone' },
                { name: 'Potion of Healing', quantity: 2 },
            ],
            currency: { gp: 250 },
        });
        expect(plan.itemIntents).toEqual([
            { action: 'add', item: { name: 'Longsword +1', quantity: 1, description: 'fine whetstone' } },
            { action: 'add', item: { name: 'Potion of Healing', quantity: 2, description: '' } },
        ]);
        expect(plan.currency).toEqual({ pp: 0, gp: 250, sp: 0, cp: 0 });
    });

    it('formats item log lines with quantity + description', () => {
        const plan = buildChestAwardPlan({
            items: [
                { name: 'Longsword +1' },
                { name: 'Potion of Healing', quantity: 2, description: 'restores 2d4+2' },
            ],
        });
        expect(plan.itemLogLines).toEqual([
            'Longsword +1',
            '2× Potion of Healing — restores 2d4+2',
        ]);
    });

    it('currency null + no deposit line when there is no coin', () => {
        const plan = buildChestAwardPlan({ items: [{ name: 'Ring of Protection' }] });
        expect(plan.currency).toBeNull();
        expect(plan.currencyLogLine).toBeNull();
    });

    it('currency deposit line names every positive coin', () => {
        const plan = buildChestAwardPlan({ items: [], currency: { pp: 1, gp: 250, sp: 0, cp: 30 } });
        expect(plan.itemLogLines).toEqual([]);
        expect(plan.currencyLogLine).toBe('Chest loot deposited to party inventory: 1 pp, 250 gp, 30 cp');
    });

    it('covers every currency key in the contract', () => {
        expect(CHEST_LOOT_CURRENCY_KEYS).toEqual(['pp', 'gp', 'sp', 'cp']);
    });

    it('refuses an empty chest loudly (the disabled button is UX; this is the law)', () => {
        expect(() => buildChestAwardPlan(null)).toThrow(/empty/);
        expect(() => buildChestAwardPlan(emptyChestLoot())).toThrow(/this chest is empty/);
        expect(() => buildChestAwardPlan({ items: [], currency: { gp: 0 } })).toThrow(/this chest is empty/);
    });

    it('refuses malformed loot loudly with zero plan output', () => {
        expect(() => buildChestAwardPlan({ items: [{ name: '' }] })).toThrow(/non-empty name/);
    });
});
