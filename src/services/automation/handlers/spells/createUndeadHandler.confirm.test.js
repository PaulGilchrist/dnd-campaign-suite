// @maintained-by-ai 2026-12-13
/**
 * createUndead TRIO lane #1898 (confirm main) — shares createUndeadHandler.js with
 * createUndeadHandler.test.js (#1899 handle) and createUndeadHandler.confirm.storage.test.js
 * (confirm.storage — its header carries the full trio seam map).
 *
 * THIS LANE owns the confirm-side LIVE wiring:
 *  - guard refusals (missing caster, negative count, combat-summary load failure,
 *    ghoul-data load failure) as exact full-shape popups, each pinned as a
 *    no-side-effect guard (no combat read / no spawn / no persistence). Refusals
 *    carry NO logEntries key — the full-shape pin catches any leak.
 *  - count normalization (ghoulCount || 1): missing/0/null summon exactly one ghoul;
 *    only NEGATIVE counts refuse (pairs with the guard table above).
 *  - unique naming THROUGH the loop on the live summary (the loop feeds its own
 *    growing creatures array; the REAL getNextUniqueMonsterName surfaces a stale
 *    feed as duplicate names — no mock introspection needed), one shared
 *    caster-resolved initiative across the loop, and per-spawn saveBonuses wiring.
 *  - monster defaults / resistances / immunities || -chain mapping.
 *  - summoned-targetEffects dedupe via live-array seeding (a same target+source+
 *    'summoned' row is kept once, never re-appended).
 *  - initiative: random-fallback roll when the caster's own roll is unset, and
 *    descending sort (blank/missing initiative sorts as zero).
 *
 * Shed to siblings — do NOT re-absorb here:
 *  - exact persisted row shape (full-row toEqual against the REAL
 *    getMonsterSaveBonuses output), popup payload composition, detached-clone
 *    storage write, te write-seam content/arity, CustomEvent, log strings,
 *    metadata write → confirm.storage lane.
 *  - handle() dispatch + slot resolution → createUndeadHandler.test.js.
 *
 * Mock strategy: getMonsterSaveBonuses is a SENTINEL (output keyed by
 * monster.index) — its six-key input semantics belong to encounterToInitiative.test.js;
 * this lane pins only that each spawn's wiring reads the right monster.
 * getNextUniqueMonsterName is the REAL pure helper via importOriginal (since the
 * 2026-11-09 series-renumbering law the first spawn is 'Ghoul 1', never plain 'Ghoul').
 *
 * Honesty: handler NEVER clamps ghoulCount to maxTargets (unclamped table pinned on
 * the storage lane). Deterministic: every seam mocked, no timers (summon persistence
 * is combat-scoped), strict pins per house style.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
    __esModule: true,
    default: {
        get: vi.fn(),
        set: vi.fn(),
    },
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(),
}));

vi.mock('../../../encounters/encounterToInitiative.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        // Sentinel, not a mirror of the real helper (its semantics are owned by
        // encounterToInitiative.test.js): output keyed by monster.index proves
        // per-spawn wiring reads the right monster without re-testing the helper.
        getMonsterSaveBonuses: vi.fn((monster) => ({ wiredFrom: monster.index })),
    };
});

import { confirmCreateUndead } from './createUndeadHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import storage from '../../../ui/storage.js';
import { getMonsterSaveBonuses } from '../../../encounters/encounterToInitiative.js';

describe('createUndeadHandler - confirmCreateUndead', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps implementations — force te-reader back to empty
        // so a prior test's mockImplementation cannot leak.
        getRuntimeValue.mockReturnValue(undefined);
    });

    const mockPlayerStats = {
        name: 'TestCaster',
        level: 5,
        proficiency: 3,
        abilities: [{ name: 'Charisma', bonus: 3 }],
    };
    const mockCampaignName = 'test-campaign';

    const mockGhoul = {
        index: 'ghoul',
        name: 'Ghoul',
        type: 'Undead',
        armor_class: 12,
        hit_points: 22,
        damage_resistances: [],
        damage_immunities: [],
        immunities: ['Poison'],
    };

    // makeAction MERGES automation overrides (never replaces wholesale).
    function makeAction(overrides = {}) {
        return {
            name: 'Create Undead',
            ...overrides,
            automation: { type: 'create_undead', ...overrides.automation },
        };
    }

    // Arm a fresh combat summary and hand back the LIVE object the handler
    // mutates in place (the persisted-clone contract lives on the storage lane).
    function armSummary(creatures = [{ name: 'TestCaster', initiative: '15', initiativeBonus: 3 }]) {
        const summary = { creatures };
        getCombatSummary.mockReturnValue(summary);
        return summary;
    }

    // ── guard refusals (no side effects) ──────────────────────────

    describe('guard refusals', () => {
        // Pre-combat guards: refuse before ANY combat read, monster load or write.
        it.each([
            { label: 'caster data is missing', stats: null, ghoulCount: 1,
              description: 'Failed to load caster data.' },
            { label: 'count is negative', stats: mockPlayerStats, ghoulCount: -1,
              description: 'No undead created.' },
        ])('refuses when $label with an exact refusal popup and zero spend', async ({ stats, ghoulCount, description }) => {
            const action = makeAction();

            const result = await confirmCreateUndead(action, stats, mockCampaignName, { ghoulCount });

            // full shape: refusals carry no logEntries key
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Create Undead',
                    description,
                    automation: action.automation,
                },
            });
            expect(getCombatSummary).not.toHaveBeenCalled();
            expect(loadMonsters).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it.each([
            { label: 'null', value: null },
            { label: 'undefined', value: undefined },
        ])('refuses when combat summary is $label, before loading monsters', async ({ value }) => {
            getCombatSummary.mockReturnValue(value);

            const result = await confirmCreateUndead(
                makeAction(),
                mockPlayerStats,
                mockCampaignName,
                { ghoulCount: 1 },
            );

            expect(result.payload.description).toBe('Failed to load combat summary.');
            expect(loadMonsters).not.toHaveBeenCalled();
            expect(storage.set).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it.each([
            { label: 'the monster list is empty', monsters: [] },
            { label: 'ghoul is missing (wrong index)', monsters: [{ index: 'zombie' }] },
        ])('refuses when $label, spawning nothing', async ({ monsters }) => {
            const summary = armSummary();
            loadMonsters.mockResolvedValue(monsters);

            const result = await confirmCreateUndead(
                makeAction(),
                mockPlayerStats,
                mockCampaignName,
                { ghoulCount: 1 },
            );

            expect(result.payload.description).toBe('Failed to load ghoul monster data.');
            expect(summary.creatures).toHaveLength(1);
            expect(storage.set).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    // ── count normalization (ghoulCount || 1) ──────────────────────

    it.each([
        { label: 'missing', payload: {} },
        { label: 'zero', payload: { ghoulCount: 0 } },
        { label: 'null', payload: { ghoulCount: null } },
    ])('summons exactly one ghoul when count is $label (0 normalizes; only negatives refuse)', async ({ payload }) => {
        loadMonsters.mockResolvedValue([mockGhoul]);
        const summary = armSummary();

        const result = await confirmCreateUndead(
            makeAction(),
            mockPlayerStats,
            mockCampaignName,
            payload,
        );

        expect(result.type).toBe('popup');
        expect(summary.creatures.filter(c => c.monsterIndex === 'ghoul').map(c => c.name))
            .toEqual(['Ghoul 1']);
    });

    // ── live spawn wiring ─────────────────────────────────────────

    it('loops summons into the live summary: unique names, shared initiative, per-spawn save wiring', async () => {
        loadMonsters.mockResolvedValue([mockGhoul]);
        const summary = armSummary();

        await confirmCreateUndead(
            makeAction(),
            mockPlayerStats,
            mockCampaignName,
            { ghoulCount: 3 },
        );

        // REAL naming helper on a growing-array feed: a stale (non-growing)
        // snapshot would repeat 'Ghoul 1'.
        const ghouls = summary.creatures.filter(c => c.monsterIndex === 'ghoul');
        expect(ghouls.map(c => c.name)).toEqual(['Ghoul 1', 'Ghoul 2', 'Ghoul 3']);
        // ONE caster-resolved initiative (15; the +3 bonus is ignored once the
        // caster's own roll is set) offset by -0.1 onto every ghoul.
        expect(ghouls.map(c => c.initiative)).toEqual(['14.9', '14.9', '14.9']);
        // Sentinel keyed by monster.index: each spawn's saveBonuses wiring read
        // the ghoul (landing of the output is pinned on the storage lane).
        expect(getMonsterSaveBonuses.mock.calls.map(c => c[0].index)).toEqual(['ghoul', 'ghoul', 'ghoul']);
    });

    it('maps monster defaults, resistances and immunities through the || -chain', async () => {
        const table = [
            { label: 'missing fields fall back to defaults', monster: { index: 'ghoul' },
              expectFields: { ac: 10, maxHp: 10, currentHp: 10, monsterType: 'Undead', resistances: [], immunities: [] } },
            { label: 'damage_resistances ride through', monster: { ...mockGhoul, damage_resistances: ['bludgeoning', 'piercing'] },
              expectFields: { resistances: ['bludgeoning', 'piercing'] } },
            { label: 'damage_immunities ride through', monster: { ...mockGhoul, damage_immunities: ['cold'] },
              expectFields: { immunities: ['cold'] } },
            { label: 'retired legacy immunities key is ignored (no-legacy sweep)', monster: { ...mockGhoul, damage_immunities: undefined, immunities: ['poison'] },
              expectFields: { immunities: [] } },
        ];

        for (const { label, monster, expectFields } of table) {
            const summary = armSummary();
            loadMonsters.mockResolvedValue([monster]);

            await confirmCreateUndead(
                makeAction(),
                mockPlayerStats,
                mockCampaignName,
                { ghoulCount: 1 },
            );

            expect(summary.creatures.find(c => c.monsterIndex === 'ghoul'), label).toMatchObject(expectFields);
        }
    });

    // ── summoned target-effects dedupe (live array) ────────────────

    it('does not duplicate a live summoned effect for the same target and source', async () => {
        loadMonsters.mockResolvedValue([mockGhoul]);
        armSummary();

        const liveEffects = [
            { target: 'Ghoul 1', source: 'TestCaster', effect: 'summoned' },
        ];
        getRuntimeValue.mockImplementation((_entity, key) =>
            key === 'targetEffects' ? liveEffects : undefined);

        await confirmCreateUndead(
            makeAction(),
            mockPlayerStats,
            mockCampaignName,
            { ghoulCount: 2 },
        );

        // Seeded Ghoul 1 te is kept once; only the new name is appended. The
        // write-seam content/arity contract lives on the storage lane
        // (targetEffectsBucket normalizes rows before posting).
        expect(liveEffects).toEqual([
            { target: 'Ghoul 1', source: 'TestCaster', effect: 'summoned' },
            { target: 'Ghoul 2', source: 'TestCaster', effect: 'summoned' },
        ]);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    });

    // ── initiative: fallback roll, sort ────────────────────────────

    describe('initiative handling', () => {
        beforeEach(() => {
            loadMonsters.mockResolvedValue([mockGhoul]);
        });

        it.each([
            { label: 'an empty string', initiative: '', initiativeBonus: 3, expected: '13.9' },
            { label: 'undefined', initiative: undefined, initiativeBonus: 5, expected: '15.9' },
        ])('rolls d20 + bonus when caster initiative is $label, offset by 0.1', async ({ initiative, initiativeBonus, expected }) => {
            const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
            try {
                // floor(0.5 * 20) + 1 = 11, then + bonus, then - 0.1 per ghoul.
                const summary = armSummary([{ name: 'TestCaster', initiative, initiativeBonus }]);

                await confirmCreateUndead(
                    makeAction(),
                    mockPlayerStats,
                    mockCampaignName,
                    { ghoulCount: 1 },
                );

                expect(summary.creatures.find(c => c.monsterIndex === 'ghoul').initiative).toBe(expected);
            } finally {
                randomSpy.mockRestore();
            }
        });

        it.each([
            { label: 'numeric initiative', goblin: { name: 'Goblin', initiative: '5' } },
            { label: 'missing initiative sorts as zero', goblin: { name: 'Goblin' } },
        ])('sorts creatures by initiative descending — $label', async ({ goblin }) => {
            // '5' pins NUMERIC compare (a lexicographic compare would sort the
            // goblin above the ghoul); the missing row pins the undefined→0
            // guard (Number(undefined) is NaN and would corrupt the sort).
            const summary = armSummary([
                { name: 'TestCaster', initiative: '15', initiativeBonus: 0 },
                goblin,
            ]);

            await confirmCreateUndead(
                makeAction(),
                mockPlayerStats,
                mockCampaignName,
                { ghoulCount: 1 },
            );

            expect(summary.creatures.map(c => c.name)).toEqual(['TestCaster', 'Ghoul 1', 'Goblin']);
        });
    });
});