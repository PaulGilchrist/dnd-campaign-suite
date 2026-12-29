// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:45:42
// Deterministic contract pins for the Wild Shape activate/cleanup orchestrator.
// External services are mocked; the pure targetEffectsBucket and archdruid
// helpers run for real. No timers, dice, DOM, or wall-clock logic.
// Update only when the wildShapeCreatureBuilder.js contract genuinely changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(),
}));

vi.mock('../../../encounters/encounterToInitiative.js', () => ({
    getMonsterSaveBonuses: vi.fn(),
}));

import { activateWildShape, cleanupWildShape } from './wildShapeCreatureBuilder.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import storage from '../../../ui/storage.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { setTempHp } from '../buffs/tempHpService.js';
import { addEntry } from '../../../ui/logService.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses } from '../../../encounters/encounterToInitiative.js';

const campaignName = 'TestCampaign';

const giantSpider = { index: 'giant-spider', name: 'Giant Spider', challenge_rating: 1, armor_class: 11 };

const druidStats = {
    name: 'Maribelle',
    level: 2,
    class: { major: { name: 'Druid' }, class_levels: [{ level: 2, wild_shape: 2 }] },
};

const moonDruidStats = {
    name: 'Maribelle',
    level: 4,
    class: { major: { name: 'Circle of the Moon' }, class_levels: [{ level: 4, wild_shape: 2 }] },
    abilities: [{ name: 'Wisdom', bonus: 3 }],
};

const level14MoonDruidStats = {
    name: 'Maribelle',
    level: 14,
    class: { major: { name: 'Circle of the Moon' }, class_levels: [{ level: 14, wild_shape: 4 }] },
    abilities: [{ name: 'Wisdom', bonus: 4 }],
};

const LUNAR_FORM_ACTION = {
    name: 'Lunar Form',
    damage_dice_primary: '2d10',
    damage_type_primary: 'Radiant',
    description: 'Once per turn on a hit with a Wild Shape form attack, you can deal an extra 2d10 Radiant damage to the target.',
};

function mockRuntimeForActivate() {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') return [];
        return undefined;
    });
}

describe('wildShapeCreatureBuilder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntimeForActivate();
        setTempHp.mockImplementation(() => {});
        addEntry.mockResolvedValue(undefined);
        loadMonsters.mockResolvedValue([]);
        getMonsterSaveBonuses.mockReturnValue({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 });
    });

    describe('activateWildShape', () => {
        it('marks the druid player creature, drops stale beast cards, replaces the stale wild_shape row, decrements uses, and persists the activation', async () => {
            const cs = {
                creatures: [
                    { name: 'Giant Spider', type: 'npc', wildShapeSource: 'Maribelle' },
                    { name: 'Maribelle', type: 'player', initiative: '20', saveBonuses: { str: 1, dex: 2, con: 0, int: 3, wis: 4, cha: 1 } },
                ],
            };
            getCombatContext.mockResolvedValue(cs);
            // A hydrated runtime store hands back the SAME array reference each
            // read, and may already hold a stale wild_shape row for this druid.
            // The write must keep other rows, replace the stale one, and be a NEW
            // array — an in-place push makes the valuesEqual a===b dirty-check
            // skip the POST (CLA-391, playbook 44d).
            const storedEffects = [
                { target: 'Other', source: 'Other', effect: 'other_effect' },
                { target: 'Maribelle', source: 'Maribelle', effect: 'wild_shape', beastName: 'Rat' },
            ];
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'targetEffects') return storedEffects;
                return undefined;
            });

            const result = await activateWildShape('Maribelle', giantSpider, druidStats, campaignName);

            expect(cs.creatures).toHaveLength(1);
            expect(cs.creatures[0].name).toBe('Maribelle');
            expect(cs.creatures[0].type).toBe('player');
            expect(cs.creatures[0].wildShapeSource).toBe('Maribelle');
            expect(cs.creatures[0].beastIndex).toBe('giant-spider');
            expect(cs.creatures[0].beastName).toBe('Giant Spider');
            // non-Moon druids get no bestial save retrofit even when saveBonuses exist
            expect(cs.creatures[0].wildShapeConSaveBonus).toBeUndefined();
            expect(cs.creatures[0].saving_throws).toBeUndefined();
            expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
            expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'activeConditions', [], campaignName);
            const teWrite = setRuntimeValue.mock.calls.find(c => c[0] === 'campaign' && c[1] === 'targetEffects');
            expect(teWrite).toBeDefined();
            expect(teWrite[2]).not.toBe(storedEffects);
            expect(teWrite[2]).toEqual([
                { target: 'Other', source: 'Other', effect: 'other_effect' },
                { target: 'Maribelle', source: 'Maribelle', effect: 'wild_shape', beastName: 'Giant Spider' },
            ]);
            // finite lv20-below druid: stored bucket absent → defaults to the
            // class wild_shape max (2) and decrements to 1
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'wildShapeUses', 1, campaignName);
            expect(setTempHp).toHaveBeenCalledWith('Maribelle', 2, campaignName);
            // Ruling 4.5 conversion (2026-12-21): the form's temp-HP grant rides
            // the dedicated temp_hp row class (W-LOGFAMILY digest #7) — sibling
            // of the ability_use activation row (spendAndLogWildShapeUse), no
            // context lost. Full-shape strongest pin.
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'temp_hp',
                targetName: 'Maribelle',
                amount: 2,
                sourceName: 'Wild Shape',
                description: 'Maribelle assumes beast form and gains 2 temporary hit points from Wild Shape.',
                timestamp: expect.any(Number),
            });
            expect(setRuntimeValue).not.toHaveBeenCalledWith('Maribelle', 'circleFormsAC', expect.any(Number), campaignName);
            expect(result).toEqual({ name: 'Giant Spider', index: 'giant-spider' });
        });

        it.each([
            { beastAC: 11, expectedAC: 16 }, // 13 + wis 3 beats the beast's AC
            { beastAC: 18, expectedAC: 18 }, // the beast's AC beats 13 + wis 3
        ])('sets Circle of the Moon circleFormsAC to max(beast AC, 13 + wis mod) and 3x-level temp HP', async ({ beastAC, expectedAC }) => {
            const beast = { index: 'giant-spider', name: 'Giant Spider', challenge_rating: 1, armor_class: beastAC };
            const cs = { creatures: [{ name: 'Maribelle', type: 'player', initiative: '20' }] };
            getCombatContext.mockResolvedValue(cs);

            await activateWildShape('Maribelle', beast, moonDruidStats, campaignName);

            expect(setTempHp).toHaveBeenCalledWith('Maribelle', 12, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'circleFormsAC', expectedAC, campaignName);
        });

        it('replaces the druid saving throws with the beast retrofits for Circle of the Moon', async () => {
            const wolf = { index: 'wolf', name: 'Wolf', challenge_rating: 1 / 8, armor_class: 13 };
            const cs = { creatures: [{ name: 'Maribelle', type: 'player', initiative: '20', saveBonuses: { str: 1, dex: 2, con: 0, int: 3, wis: 4, cha: 1 }, saving_throws: { str: { modifier: 2 }, dex: { modifier: 1 }, con: { modifier: 0 }, int: { modifier: 3 }, wis: { modifier: 4 }, cha: { modifier: 1 } } }] };
            getCombatContext.mockResolvedValue(cs);
            loadMonsters.mockResolvedValue([wolf]);
            getMonsterSaveBonuses.mockReturnValue({ str: 2, dex: 1, con: 4, int: 0, wis: 0, cha: 0 });

            await activateWildShape('Maribelle', wolf, moonDruidStats, campaignName);

            expect(cs.creatures[0].wildShapeConSaveBonus).toBe(7);
            expect(cs.creatures[0].saving_throws).toEqual({
                str: { modifier: 2 },
                dex: { modifier: 1 },
                con: { modifier: 7 },
                int: { modifier: 0 },
                wis: { modifier: 0 },
                cha: { modifier: 0 },
            });
        });

        // Class A (modifier-laundering family) regression: the retired `wis?.bonus ?? 0`
        // tail launders a missing/corrupt Wisdom row — a MISSING row FABRICATES the
        // 13-floor circleFormsAC override (a verdict-feeding AC write) and a NON-NUMERIC
        // bonus folds NaN into it + the CON-save retrofit. The validate-first guard in
        // applyCircleOfTheMoon forfeits ALL THREE wisMod-driven writes LOUDLY: the base
        // beast form rides (the activation itself is untouched — the guard sits at the
        // Moon adjustment seam). Zero writes for the face, no refusal-log row. Rules-true
        // 0/negative WIS is finite and folds unchanged (the healthy Moon tests above own
        // those faces). The wolf + con-4 save bonuses make the retrofit REACHABLE — the
        // healthy face would write con 4+3=7, so the absent retrofit pins the guard.
        it.each([
            ['missing Wisdom row', []],
            ['non-numeric Wisdom bonus', [{ name: 'Wisdom', bonus: 'abc' }]],
        ])('forfeits the Circle of the Moon adjustments with %s: loud refusal, no fabricated circleFormsAC / CON retrofit, base form rides', async (_label, abilities) => {
            const wolf = { index: 'wolf', name: 'Wolf', challenge_rating: 1 / 8, armor_class: 13 };
            const cs = { creatures: [{ name: 'Maribelle', type: 'player', initiative: '20' }] };
            getCombatContext.mockResolvedValue(cs);
            loadMonsters.mockResolvedValue([wolf]);
            getMonsterSaveBonuses.mockReturnValue({ str: 2, dex: 1, con: 4, int: 0, wis: 0, cha: 0 });
            const corruptMoonStats = { ...moonDruidStats, abilities };
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await activateWildShape('Maribelle', wolf, corruptMoonStats, campaignName);

            // Base activation rides: the form + temp HP + result are byte-identical.
            expect(result).toEqual({ name: 'Wolf', index: 'wolf' });
            expect(setTempHp).toHaveBeenCalledWith('Maribelle', 12, campaignName);
            // The face's writes are ZERO: no circleFormsAC override (the effective-AC
            // lane falls back to the beast's base AC), no CON-save retrofit.
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'circleFormsAC')).toHaveLength(0);
            expect(cs.creatures[0].wildShapeConSaveBonus).toBeUndefined();
            expect(cs.creatures[0].saving_throws).toBeUndefined();
            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleSpy.mock.calls[0][0])).toContain('[wildShapeCreatureBuilder] Circle of the Moon adjustments forfeited');
            consoleSpy.mockRestore();
        });

        it('falls back to an empty combat summary when combat context is missing', async () => {
            getCombatContext.mockResolvedValue(null);

            const result = await activateWildShape('Maribelle', giantSpider, druidStats, campaignName);

            expect(result).toEqual({ name: 'Giant Spider', index: 'giant-spider' });
            expect(storage.set).toHaveBeenCalledWith('combatSummary', { creatures: [] }, campaignName);
            expect(setTempHp).toHaveBeenCalledWith('Maribelle', 2, campaignName);
        });

        it.each([
            { stats: moonDruidStats, expectedAction: undefined },
            { stats: level14MoonDruidStats, expectedAction: LUNAR_FORM_ACTION },
        ])('gates lunarFormAction on Moon Druid level 14', async ({ stats, expectedAction }) => {
            const wolf = { index: 'wolf', name: 'Wolf', challenge_rating: 1 / 8, armor_class: 13 };
            const cs = { creatures: [{ name: 'Maribelle', type: 'player', initiative: '20' }] };
            getCombatContext.mockResolvedValue(cs);
            loadMonsters.mockResolvedValue([wolf]);

            await activateWildShape('Maribelle', wolf, stats, campaignName);

            expect(cs.creatures[0].lunarFormAction).toEqual(expectedAction);
        });

        it('refuses the Wild Shape spend on a corrupt wildShapeUses bucket — no NaN−1 write, loud console.error, no activation log (FENCE M lane 9)', async () => {
            // fixpass#842 census NaN-GATE TIER-2 FENCE M lane 9: the spend is
            // UNGATED (no zero gate at all) — a corrupt 'abc' bucket coerces
            // to NaN through Number() and the write would land NaN−1 = NaN
            // (every later `<= 0` / `< cost` comparison FALSE = infinite
            // uses). The validate-first guard (the wildShapeUses family idiom
            // — naturesSanctuary/wrathOfTheSea/oceanicGift twins) refuses the
            // spend: loud console.error, ZERO writes to wildShapeUses, and no
            // activation log for a refused spend (developer guard — a corrupt
            // store is NOT a uses-exhausted row). The activation itself is
            // untouched (the guard sits at the spend choke point).
            const cs = { creatures: [{ name: 'Maribelle', type: 'player' }] };
            getCombatContext.mockResolvedValue(cs);
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'targetEffects') return [];
                if (name === 'Maribelle' && key === 'wildShapeUses') return 'abc';
                return undefined;
            });
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await activateWildShape('Maribelle', giantSpider, druidStats, campaignName);

            expect(consoleSpy).toHaveBeenCalledTimes(1);
            expect(consoleSpy).toHaveBeenCalledWith(
                '[wildShapeCreatureBuilder] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:',
                'Maribelle',
            );
            // Exact-zero-write census on the uses key: no wildShapeUses write
            // of any kind (the NaN−1 face is dead).
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'wildShapeUses')).toHaveLength(0);
            // No activation log for a refused spend (the corrupt face is
            // console-only — no log rows at all).
            expect(addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use')).toHaveLength(0);

            consoleSpy.mockRestore();
        });

        it('CLA-013: skips the decrement AND notes "none consumed" for 5e lv20 Archdruid', async () => {
            const cs = { creatures: [{ name: 'Maribelle', type: 'player' }] };
            getCombatContext.mockResolvedValue(cs);
            const unlimitedStats = {
                name: 'Maribelle',
                level: 20,
                rules: '5e',
                class: { major: { name: 'Druid' }, class_levels: [{ level: 20, features: [{ name: 'Archdruid' }] }] },
            };

            await activateWildShape('Maribelle', giantSpider, unlimitedStats, campaignName);

            expect(setRuntimeValue).not.toHaveBeenCalledWith('Maribelle', 'wildShapeUses', expect.any(Number), campaignName);
            const log = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use');
            expect(log.description).toContain('unlimited uses (Archdruid), none consumed');
        });

        it('keeps the byte-identical consume + log for 2024 lv20 hosts (finite wild_shape: 4)', async () => {
            const cs = { creatures: [{ name: 'Maribelle', type: 'player' }] };
            getCombatContext.mockResolvedValue(cs);
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'targetEffects') return [];
                if (name === 'Maribelle' && key === 'wildShapeUses') return 4;
                return undefined;
            });
            const stats2024 = {
                name: 'Maribelle',
                level: 20,
                rules: '2024',
                class: { major: { name: 'Druid' }, class_levels: [{ level: 20, wild_shape: 4, features: [{ name: 'Archdruid' }] }] },
            };

            await activateWildShape('Maribelle', giantSpider, stats2024, campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'wildShapeUses', 3, campaignName);
            const log = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use');
            expect(log.description).toBe('Maribelle activated Wild Shape as Giant Spider (CR 1).');
        });

        it('skips the save retrofit and lunarFormAction when no monsters loaded', async () => {
            const cs = { creatures: [{ name: 'Maribelle', type: 'player', initiative: '20' }] };
            getCombatContext.mockResolvedValue(cs);
            // beforeEach default: loadMonsters resolves [] — bestiary lookup misses early.

            await activateWildShape('Maribelle', giantSpider, level14MoonDruidStats, campaignName);

            // no con-save retrofit, no lunar form...
            expect(cs.creatures[0].lunarFormAction).toBeUndefined();
            expect(cs.creatures[0].wildShapeConSaveBonus).toBeUndefined();
            expect(cs.creatures[0].saving_throws).toBeUndefined();
            // ...but circleFormsAC is written before the lookup (max(beast AC 11, 13 + 4))
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'circleFormsAC', 17, campaignName);
        });

        it('does not crash when the druid is not on the initiative board', async () => {
            getCombatContext.mockResolvedValue({ creatures: [] });
            loadMonsters.mockResolvedValue([{ index: 'wolf', name: 'Wolf', challenge_rating: 1 / 8, armor_class: 13 }]);

            const result = await activateWildShape('Maribelle', { index: 'wolf', name: 'Wolf', challenge_rating: 1 / 8, armor_class: 13 }, moonDruidStats, campaignName);

            expect(result).toEqual({ name: 'Wolf', index: 'wolf' });
            // circleFormsAC still lands (written before the board lookup), no retrofit exists to write
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'circleFormsAC', 16, campaignName);
        });
    });

    describe('cleanupWildShape', () => {
        it('clears every wild shape marker, moon retrofit key, and leftover beast card, and evicts the te row', () => {
            const cs = {
                creatures: [
                    { name: 'Giant Spider', type: 'npc', wildShapeSource: 'Maribelle' },
                    { name: 'Maribelle', type: 'player', wildShapeSource: 'Maribelle', beastIndex: 'giant-spider', beastName: 'Giant Spider', wildShapeConSaveBonus: 7, saving_throws: { con: { modifier: 7 } }, lunarFormAction: LUNAR_FORM_ACTION },
                ],
            };
            getCombatSummary.mockReturnValue(cs);
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'targetEffects') {
                    return [{ target: 'Maribelle', source: 'Maribelle', effect: 'wild_shape', beastName: 'Giant Spider' }];
                }
                if (name === 'Maribelle' && key === 'activeBuffs') {
                    return [{ name: 'Wild Shape', effect: 'shape_shift' }];
                }
                return undefined;
            });

            cleanupWildShape('Maribelle', campaignName);

            expect(cs.creatures).toHaveLength(1);
            expect(cs.creatures[0].name).toBe('Maribelle');
            expect(cs.creatures[0].wildShapeSource).toBeUndefined();
            expect(cs.creatures[0].beastIndex).toBeUndefined();
            expect(cs.creatures[0].beastName).toBeUndefined();
            expect(cs.creatures[0].wildShapeConSaveBonus).toBeUndefined();
            expect(cs.creatures[0].saving_throws).toBeUndefined();
            expect(cs.creatures[0].lunarFormAction).toBeUndefined();
            expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
            expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
            // drained bucket is evicted via deleteRuntimeKey, never an [] ghost POST
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'activeBuffs', [], campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'tempHp', 0, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'circleFormsAC', null, campaignName);
        });

        it('does not rewrite the targetEffects bucket when this druid has no wild_shape row', () => {
            getCombatSummary.mockReturnValue({ creatures: [{ name: 'Maribelle', type: 'player' }] });
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'targetEffects') {
                    return [{ target: 'Maribelle', source: 'Other', effect: 'other_effect' }];
                }
                return undefined;
            });

            cleanupWildShape('Maribelle', campaignName);

            const teWrites = setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign' && c[1] === 'targetEffects');
            expect(teWrites).toHaveLength(0);
        });

        it('still resets runtime keys when there is no combat summary', () => {
            getCombatSummary.mockReturnValue(null);

            cleanupWildShape('Maribelle', campaignName);

            expect(storage.set).not.toHaveBeenCalled();
            expect(setCombatSummaryCache).not.toHaveBeenCalled();
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'tempHp', 0, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('Maribelle', 'circleFormsAC', null, campaignName);
        });
    });
});