// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Last-write note 2026-12-29 (census tails (a)/(b) — superiorHunterDefenseHandler
// applied-damage base fix: the 2014 halve base, the 2024 trigger gate, and every
// "(Last damage taken: ...)" claim face moved from the RAW primaryDamage to the
// record's canonical applied face — findLastAttack totalDamage, actualDamage-
// first. PIN FLIPS: the resisted-hit heal test (raw-base 5 → applied-base 3) and
// the dominant-type popup number pins (raw leg → totalDamage). NEW faces:
// immunity hits both editions (2024 refusal / 5e legal-use-zero-heal) + the 2024
// resisted-hit applied claim):
// Last-write note 2026-12-29 (follow-on, owner ruling — two-leg applied-stamp
// fix: NEW pin that a two-leg hit halves the COMBINED applied damage 10 + 5 = 15
// → heal 7; the writer-side combined stamp lives in
// handlePlainDamage.secondaryDamage.test.js):
// Behavioral contract for superiorHunterDefenseHandler, organized by rule face:
// trigger-gate refusals (spend nothing), the CLA-371 hit gate + reaction latch,
// the 2024 resistance lane (B2-9(a)) incl. the CLA-345 merged buff+expiration
// write, and the 5e retroactive-halving lane. Shared row mechanics are pinned in
// their own suites (common/refusalLog.test.js owns the fleet refusal-row byte
// shape; common/oncePerTurn.test.js owns the latch stamp) — refusal rows here pin
// only the handler-specific part: the machine reason token, the <slug>_refused
// type, and the honest lowercased clause. Mocks are stable module seams.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './superiorHunterDefenseHandler.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => Promise.resolve({ actualHeal: 0, oldHp: 0, newHp: 0 })),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit faces can pin call args + the double-burn count WITHOUT replacing the
// real latch — the passthrough keeps the armedRuntime store simulation (the
// CLA-371 write→read race) and the setRuntimeValue latch-order pins intact.
// clearAllMocks-safe: vi.fn(impl) restores the original implementation.
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

const { getRuntimeValue, setRuntimeValue, setRuntimeObject } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { applyHealingToTarget } = await import('../../../rules/combat/applyHealing.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { getCurrentCombatRound } = await import('../../../encounters/combatData.js');

function makePlayerStats(overrides = {}) {
    return {
        name: 'Test Ranger',
        level: 15,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: "Superior Hunter's Defense",
        automation: {
            type: 'superior_hunter_defense',
            casting_time: '1 reaction',
            ...overrides.automation,
        },
        ...overrides,
    };
}

const NO_ATTACK_RECORD = {
    attackEvent: null,
    attackerName: null,
    targetName: null,
    primaryDamage: 0,
    secondaryDamage: 0,
    totalDamage: 0,
    damageTypes: [],
};

describe('superiorHunterDefenseHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks clears calls but NOT implementations — restore the
        // factory defaults so mockResolvedValue/mockReturnValue set by one
        // test cannot leak into the next (a leaked null made the
        // no-actualHeal test pass vacuously).
        getCombatContext.mockResolvedValue({});
        getCurrentCombatRound.mockReturnValue(1);
        addEntry.mockResolvedValue(undefined);
    });

    describe('trigger gates — a refusal spends nothing', () => {
        // S253: both no-event gates are genuine rule refusals (Face-D — BEFORE
        // any spend or latch stamp), so each keeps the fleet logFeatureRefusal
        // row + popup by design. The 2024 copy names the missing DAMAGE record
        // (the 2024 trigger is damage-based); one blocker, one token.
        it.each([
            { label: '5e (rules absent)', rules: undefined, popup: 'No recent attack found', clause: 'no recent attack found' },
            { label: '2024', rules: '2024', popup: 'No recent damage found', clause: 'no recent damage found' },
        ])('no last-attack record → edition-honest refusal popup + fleet refusal row ($label)', async ({ rules, popup, clause }) => {
            damageRollback.findLastAttack.mockResolvedValue(NO_ATTACK_RECORD);

            const result = await handle(makeAction(), makePlayerStats({ rules }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Superior Hunter's Defense");
            expect(result.payload.description).toContain(popup);
            expect(result.resolved).toBeUndefined(); // refusal — not a committed use
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // Zero-burn guard: trigger-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                reason: 'no_recent_attack',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
                description: expect.stringContaining(clause),
            }));
        });

        it('last attack targeted someone else → refusal with the not_target_of_last_attack token', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', damageApplied: true, primaryDamage: 10 },
                attackerName: 'Goblin',
                targetName: 'Other Player',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('did not target you');
            expect(result.payload.description).toContain('can only be used shortly after taking damage');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // Zero-burn guard: trigger-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                reason: 'not_target_of_last_attack',
                description: expect.stringContaining('the last attack did not target you'),
            }));
        });

        // B2-9(a) (owner ruling 2026-12-20): the 2024 trigger is "When you take
        // damage" — a damage-less event is not a trigger. Refuse BEFORE any spend.
        it('2024: a damage-less event is not a trigger — refusal before any spend', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'save', saveResult: 'success', targetName: 'Test Ranger', saveConditions: [] },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('triggers only when you take damage');
            expect(result.payload.description).toContain('dealt you no damage');
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(result.resolved).toBeUndefined();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                description: expect.stringContaining('dealt you no damage'),
            }));
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            // Zero-burn guard: trigger-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        // Census tail (b) 2026-12-29: "When you take damage" — an immunity /
        // full-resistance hit (raw roll 12, APPLIED 0) is NOT a trigger. The
        // gate measures the record's canonical applied face (totalDamage,
        // actualDamage-first), never the raw legs the old primary+secondary sum
        // measured. MUTANT: revert the gate to raw primary+secondary → this
        // reddens (the gate would fire on an event that dealt nothing).
        it('2024: immunity hit (raw 12, applied 0) — zero damage taken is not a trigger; refusal, no spend', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamageType: 'fire', hit: true, damageApplied: false, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,   // RAW roll — pre-resistance
                secondaryDamage: 0,
                totalDamage: 0,      // APPLIED — the engine stamped actualDamage 0 (immunity floor)
                damageTypes: ['fire'],
                primaryDamageType: 'fire',
                secondaryDamageType: null,
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('triggers only when you take damage');
            expect(result.payload.description).toContain('dealt you no damage');
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(result.resolved).toBeUndefined();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                description: expect.stringContaining('dealt you no damage'),
            }));
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            // Zero-burn guard: trigger-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        // fixpass#1142 (S80 face [b]) FLIP — the old pin blessed the
        // `|| 'untyped'` fabrication (resistanceTypes: ['untyped'] + popup
        // copy). 'untyped' is a DISPLAY-only token, ZERO 'untyped' resistances
        // exist in public/data, and typeless damage never resolves through
        // resistance matching — a resistanceTypes: ['untyped'] buff could
        // NEVER halve anything. MUTANT: revert the tail → this reddens.
        it('2024: typeless record → loud pre-spend refusal; no untyped buff ever written', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Skeleton',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: [],
            });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            // The meaningless resistanceTypes: ['untyped'] write is GONE, and
            // the latch is NOT stamped (refusals do not charge).
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // Zero-burn guard: trigger-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no damage type');
            expect(result.payload.description).not.toContain('untyped');
            // W13=A refusal row: machine reason + honest Nothing spent.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                reason: 'no_damage_type',
                description: expect.stringContaining('Nothing spent.'),
            }));
            expect(errSpy).toHaveBeenCalled();
            errSpy.mockRestore();
        });
    });

    describe('CLA-371 hit gate + latch serialization', () => {
        const uncannyAction = () => ({
            name: 'Uncanny Dodge',
            automation: { type: 'superior_hunter_defense', casting_time: '1 reaction' },
        });

        const hitAttack = (primaryDamage) => ({
            attackEvent: { damageType: 'Bludgeoning', primaryDamageType: 'Bludgeoning', hit: true, damageApplied: true, targetName: 'Test Ranger' },
            attackerName: 'Thug 1',
            targetName: 'Test Ranger',
            primaryDamage,
            secondaryDamage: 0,
            totalDamage: primaryDamage,
            damageTypes: ['Bludgeoning'],
            primaryDamageType: 'Bludgeoning',
            secondaryDamageType: null,
        });

        // Simulates the live runtime store so a second same-turn click reads
        // the latch value the first click stamped (the write→read race of CLA-371).
        async function armedRuntime(round) {
            const store = { _Superior_Hunters_Defense_usedRound: null, activeBuffs: [], pendingExpirations: [] };
            getRuntimeValue.mockImplementation((name, key) => store[key] ?? null);
            setRuntimeValue.mockImplementation((name, key, value) => { store[key] = value; });
            setRuntimeObject.mockImplementation((name, obj) => { Object.assign(store, obj); });
            getCombatContext.mockResolvedValue({ round, creatures: [{ name: 'Thug 1' }, { name: 'Test Ranger' }], activeCreatureName: 'Thug 1' });
            return store;
        }

        // CLA-371: RAW 2014 trigger requires a HIT. Both miss faces refuse
        // BEFORE any spend (no heal, no latch stamp, no ability_use). Case 1
        // pins the rules-absent → '5e' default; case 2 pins the explicit
        // '5e' string takes the same lane with the zero-damage copy variant.
        it.each([
            {
                label: 'missed attack (hit: false, rules absent → 5e)',
                rules: undefined,
                record: {
                    attackEvent: { damageType: 'piercing', primaryDamageType: 'Piercing', hit: false, damageApplied: false, targetName: 'Test Ranger' },
                    attackerName: 'Thug 1',
                    targetName: 'Test Ranger',
                    primaryDamage: 0,
                    secondaryDamage: 0,
                    totalDamage: 0,
                    damageTypes: ['Piercing'],
                    primaryDamageType: 'Piercing',
                    secondaryDamageType: null,
                },
                phrase: 'the last attack missed you',
            },
            {
                label: 'hit that dealt zero damage (explicit rules: "5e")',
                rules: '5e',
                record: {
                    attackEvent: { damageType: 'fire', primaryDamageType: 'Fire', hit: true, damageApplied: false, primaryDamage: 0, targetName: 'Test Ranger' },
                    attackerName: 'Goblin',
                    targetName: 'Test Ranger',
                    primaryDamage: 0,
                    secondaryDamage: 0,
                    totalDamage: 0,
                    damageTypes: ['fire'],
                    primaryDamageType: 'Fire',
                    secondaryDamageType: null,
                },
                phrase: 'the last attack dealt you no damage',
            },
        ])('5e: $label → miss refusal, no heal/buff/latch/ability_use', async ({ rules, record, phrase }) => {
            const store = await armedRuntime(1);
            damageRollback.findLastAttack.mockResolvedValue(record);

            const result = await handle(makeAction(), makePlayerStats({ rules }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('triggers only when an attack hits you');
            expect(result.payload.description).toContain(phrase);
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(result.resolved).toBeUndefined();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                characterName: 'Test Ranger',
                description: expect.stringContaining(phrase),
            }));
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({ type: 'ability_use' }));
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(store._Superior_Hunters_Defense_usedRound).toBeNull();
            // Zero-burn guard: the hit-gate refusals never stamp the latch.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('on a HIT: halves exactly once and stamps the latch BEFORE any spend', async () => {
            await armedRuntime(1);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            const playerStats = makePlayerStats();
            const result = await handle(makeAction(), playerStats, 'test-campaign');

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 3, 'test-campaign');
            expect(result.payload.description).toContain('Retroactively healed for 3 HP');

            const abilityUseLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
            expect(abilityUseLogs).toHaveLength(1);

            const latchOrder = setRuntimeValue.mock.invocationCallOrder;
            const latchIdx = setRuntimeValue.mock.calls.findIndex(c => c[1] === '_Superior_Hunters_Defense_usedRound');
            expect(latchIdx).toBeGreaterThanOrEqual(0);
            // B2-9(a): the 5e lane grants halving ONLY — no resistance buff, so
            // NO setRuntimeObject write at all (the merged buff+expiration POST
            // is a 2024-lane artifact, pinned in the CLA-345 describe below).
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(latchOrder[latchIdx]).toBeLessThan(applyHealingToTarget.mock.invocationCallOrder[0]);
            // Family-doctrine latch pins (Class C #478 shape): the commit face
            // burns the latch exactly once with the canonical
            // (featureName, fixed latch key, holder, campaign) args.
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith("Superior Hunter's Defense", '_Superior_Hunters_Defense_usedRound', playerStats, 'test-campaign');
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('second same-turn click after a HIT spend is refused (no double-spend)', async () => {
            const store = await armedRuntime(1);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            await handle(uncannyAction(), makePlayerStats(), 'test-campaign');
            const second = await handle(uncannyAction(), makePlayerStats(), 'test-campaign');

            expect(store._Superior_Hunters_Defense_usedRound).toEqual({ round: 1, activeCreature: 'Test Ranger' });
            expect(second.payload.description).toContain('already used Uncanny Dodge this round');
            // first click: hp_change + ability_use; second click: refusal only
            expect(addEntry).toHaveBeenCalledTimes(3);
            // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet
            // idiom): the latch row's automationType follows the
            // <feature-slug>_refused law (Uncanny Dodge → uncanny_dodge_refused)
            // instead of a retired hardcode; the machine reason token pins the
            // latch face.
            expect(addEntry.mock.calls.filter(c => c[1]?.reason === 'already_used_this_round')).toHaveLength(1);
            expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'uncanny_dodge_refused')).toHaveLength(1);
            expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'superior_hunters_defense_refused')).toHaveLength(0);
            const abilityUseLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
            expect(abilityUseLogs).toHaveLength(1);
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            // B2-9(a): 5e lane — no resistance buff write on either click.
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // latch stamped once (first click) — the refusal re-click does not re-stamp
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === '_Superior_Hunters_Defense_usedRound')).toHaveLength(1);
            // Family-doctrine double-burn guard (Class C latch-count family): the
            // first click burns the latch once; the same-round refusal re-click
            // must NOT re-burn it (the latch check refuses before the stamp).
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('re-arms next round: hit + cleared latch spends again and stamps the fresh-context round', async () => {
            const store = await armedRuntime(3);
            store._Superior_Hunters_Defense_usedRound = { round: 2, activeCreature: 'Test Ranger' };
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            const result = await handle(uncannyAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain("halved the attack's Bludgeoning damage");
            expect(store._Superior_Hunters_Defense_usedRound).toEqual({ round: 3, activeCreature: 'Test Ranger' });
            // CLA-345 pin: latch round comes from the FRESH getCombatContext (3), not the stale latch (2)
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Test Ranger',
                '_Superior_Hunters_Defense_usedRound',
                { round: 3, activeCreature: 'Test Ranger' },
                'test-campaign'
            );
        });
    });

    describe('2024 lane — resistance grant (B2-9(a))', () => {
        // B2-9(a) lane split (owner ruling 2026-12-20): the resistance buff +
        // merged expiration are 2024-lane artifacts — the 2024 text grants
        // RESISTANCE ("give yourself Resistance ... until the end of the
        // current turn"); the 2014 text grants HALVING only (pinned in the 5e
        // lane describe below; rules absent → '5e').
        it('applies the resistance buff (null stored buffs → fresh array) and returns the committed-use popup', async () => {
            // null stored activeBuffs is the fresh-store face — treated as [].
            getRuntimeValue.mockReturnValue(null);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', damageApplied: true, primaryDamage: 15, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 15,
                secondaryDamage: 0,
                totalDamage: 15,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Resistance to fire damage');
            expect(result.payload.description).toContain('15 fire');
            expect(result.resolved).toBe(true); // committed use — charges the reaction

            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({
                            name: "Superior Hunter's Defense",
                            effect: 'damage_resistance',
                            duration: 'until_end_of_current_turn',
                            resistanceTypes: ['fire'],
                        }),
                    ]),
                }),
                'test-campaign'
            );

            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
            }));
        });

        it('manages existing buffs correctly when adding the resistance buff', async () => {
            // Preserve existing buffs and replace existing Superior Hunter Defense
            const existingBuffs = [
                { name: 'Shield', effect: 'ac_bonus', resistanceTypes: [] },
                { name: "Superior Hunter's Defense", effect: 'damage_resistance', resistanceTypes: ['cold'] },
            ];
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return existingBuffs;
                return null;
            });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'acid', primaryDamage: 8, targetName: 'Test Ranger' },
                attackerName: 'Ooze',
                targetName: 'Test Ranger',
                primaryDamage: 8,
                secondaryDamage: 0,
                totalDamage: 8,
                damageTypes: ['acid'],
            });

            await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            const buffsArg = setRuntimeObject.mock.calls.find(c => c[1]?.activeBuffs)[1].activeBuffs;

            // Shield preserved
            expect(buffsArg).toEqual(expect.arrayContaining([
                expect.objectContaining({ name: 'Shield' }),
            ]));

            // Only one Superior Hunter Defense buff (replaced, not duplicated)
            const shdBuffs = buffsArg.filter(b => b.name === "Superior Hunter's Defense");
            expect(shdBuffs).toHaveLength(1);
            expect(shdBuffs[0].resistanceTypes).toEqual(['acid']);
        });

        // resolveDominantDamageType: the dominant type rides the grant —
        // secondary wins on ties (secondaryDamage >= primaryDamage), primary
        // wins outright. Census tail 2026-12-29 (PIN FLIP): the popup's
        // "(Last damage taken: ...)" number rides the record's canonical
        // applied face (totalDamage — the fixtures stamp the applied total as
        // the raw sum), never the dominant RAW leg the old popup quoted.
        it.each([
            { label: 'secondary exceeds primary', primaryType: 'Slashing', secondaryType: 'Necrotic', primaryDamage: 11, secondaryDamage: 17, type: 'Necrotic' },
            { label: 'primary exceeds secondary', primaryType: 'Slashing', secondaryType: 'Necrotic', primaryDamage: 17, secondaryDamage: 11, type: 'Slashing' },
            { label: 'equal amounts tie-break to secondary', primaryType: 'Fire', secondaryType: 'Cold', primaryDamage: 10, secondaryDamage: 10, type: 'Cold' },
        ])('2024: grants resistance to the dominant damage type — $label', async ({ primaryType, secondaryType, primaryDamage, secondaryDamage, type }) => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: primaryType, primaryDamageType: primaryType, secondaryDamageType: secondaryType, primaryDamage, secondaryDamage, targetName: 'Test Ranger' },
                attackerName: 'Death Knight',
                targetName: 'Test Ranger',
                primaryDamage,
                secondaryDamage,
                totalDamage: primaryDamage + secondaryDamage,
                damageTypes: [primaryType],
                primaryDamageType: primaryType,
                secondaryDamageType: secondaryType,
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain(`Resistance to ${type} damage`);
            expect(result.payload.description).toContain(`${primaryDamage + secondaryDamage} ${type}`);
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ resistanceTypes: [type.toLowerCase()] }),
                    ]),
                }),
                'test-campaign'
            );
        });

        // A SAVE event carrying damage — the 2024 "when you take damage"
        // trigger accepts ANY damage source (no attack-roll/hit requirement).
        it('2024: a SAVE event with damage triggers the resistance — resistance ONLY (no heal, no hp_change)', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'save', saveResult: 'failure', targetName: 'Test Ranger', saveConditions: [] },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['fire'],
                primaryDamageType: 'fire',
                secondaryDamageType: null,
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to fire damage');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ effect: 'damage_resistance', resistanceTypes: ['fire'] }),
                    ]),
                }),
                'test-campaign'
            );
            // The 2024 text grants resistance only — no retroactive heal.
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({ type: 'hp_change' }));
        });

        // Census tail (b) 2026-12-29: a RESISTED hit (raw roll 12, APPLIED 6)
        // DOES take damage → the trigger fires; the popup claims the applied 6,
        // never the raw 12 (Class D: "(Last damage taken: ...)" states what was
        // ACTUALLY taken). MUTANT: revert the claim face to raw → reddens.
        it('2024: a RESISTED hit (raw 12, applied 6) fires the gate and claims the applied number', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamageType: 'fire', hit: true, damageApplied: true, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,  // RAW roll — pre-resistance
                secondaryDamage: 0,
                totalDamage: 6,     // APPLIED — fire resistance halved it
                damageTypes: ['fire'],
                primaryDamageType: 'fire',
                secondaryDamageType: null,
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to fire damage');
            expect(result.payload.description).toContain('(Last damage taken: 6 fire)');
            expect(result.payload.description).not.toContain('12');
            expect(result.resolved).toBe(true); // committed use — charges the reaction
        });
    });

    describe('CLA-345 reaction latch + buff expiration (2024 lane)', () => {
        it('merges the buff and a 1-round-clock remove_active_buff expiration into ONE setRuntimeObject write', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return [];
                if (key === 'pendingExpirations') return [{ target: 'Other', effects: [], appliedRound: 1, expiryRounds: 4, expireOnCreatureName: null }];
                return undefined;
            });
            getCurrentCombatRound.mockReturnValue(2);
            getCombatContext.mockResolvedValue({
                round: 2,
                activeCreatureName: 'Thug 1',
                creatures: [{ name: 'Thug 1' }, { name: 'Thug 2' }, { name: 'Test Ranger' }],
            });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Bludgeoning', primaryDamageType: 'Bludgeoning', targetName: 'Test Ranger' },
                attackerName: 'Thug 1',
                targetName: 'Test Ranger',
                primaryDamage: 6,
                secondaryDamage: 0,
                totalDamage: 6,
                damageTypes: ['Bludgeoning'],
                primaryDamageType: 'Bludgeoning',
                secondaryDamageType: null,
            });

            // B2-9(a): the merged buff+expiration write is the 2024 effect —
            // the 2024 text grants resistance only (no heal).
            await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            // §39/MA-0809: buff + expiration must land in ONE merged POST or the
            // /changes/<Name> replace-route drops pendingExpirations (CLA-345).
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const merged = setRuntimeObject.mock.calls[0][1];
            expect(setRuntimeObject).toHaveBeenCalledWith('Test Ranger', expect.anything(), 'test-campaign');
            expect(merged.activeBuffs).toEqual([
                expect.objectContaining({
                    name: "Superior Hunter's Defense",
                    effect: 'damage_resistance',
                    duration: 'until_end_of_current_turn',
                    resistanceTypes: ['bludgeoning'],
                }),
            ]);
            // byte-shape identical to expirationQueue.js addExpiration entries
            expect(merged.pendingExpirations).toEqual([
                { target: 'Other', effects: [], appliedRound: 1, expiryRounds: 4, expireOnCreatureName: null },
                {
                    target: 'Test Ranger',
                    effects: [{ type: 'remove_active_buff', buffName: "Superior Hunter's Defense" }],
                    appliedRound: 2,
                    expiryRounds: 1,
                    expireOnCreatureName: null,
                },
            ]);
            expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
            // no separate un-awaited activeBuffs write racing the merged POST
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs')).toHaveLength(0);
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations')).toHaveLength(0);
        });
    });

    describe('5e lane — retroactive halving (B2-9(a))', () => {
        // fixpass#1142 (S80 face [b]): the 5e halving leg is TYPE-BLIND — a
        // typeless record proceeds (unlike the 2024 resistance grant) and every
        // claim surface carries NO type word (honest absence; the heal-log note
        // is the Class D face: same row class → same claims).
        it('5e typeless record: halves and proceeds — claims carry no type word', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 2, oldHp: 10, newHp: 12 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Skeleton',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign'); // rules absent → '5e'

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 2, 'test-campaign');
            expect(result.payload.description).toContain("halved the attack's damage");
            expect(result.payload.description).not.toContain('untyped');
            const notes = addEntry.mock.calls.map(c => c[1]?.note).filter(Boolean);
            expect(notes.join(' ')).toContain('from 5 damage halved');
            expect(notes.join(' ')).not.toContain('untyped');
        });

        // Census tail (a) flip 2026-12-29 (PIN FLIP — the old pin blessed the
        // RAW-base heal: floor(raw primary/2)): one fixture distinguishing
        // every damage number. The record's raw legs are primary 10 + secondary
        // 5, but the engine's applied face (actualDamage → findLastAttack
        // totalDamage, actualDamage-first) is 7 — the 2014 halve base is the
        // damage the attack DEALT ("halve the attack's damage against you" —
        // 2014 PHB/SRD 5.1). Heal = floor(7/2) = 3: never floor(raw primary
        // 10/2) = 5 (the old fabricated base that fully negated a resisted
        // attack) and never half the raw sum 15 = 7. The popup, heal text, and
        // hp_change note all quote the applied 7; the HP context falls back to
        // computedStats. MUTANT: revert the base to raw → this reddens.
        it('halves the damage ACTUALLY TAKEN: the heal rides the record\'s APPLIED totalDamage (7 → 3), not the raw legs (10/5); hp_change falls back to computedStats', async () => {
            getRuntimeValue.mockImplementation((name, key) => (key === 'activeBuffs' ? [] : undefined));
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 10, newHp: 13 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Slashing', primaryDamageType: 'Slashing', secondaryDamageType: null, primaryDamage: 10, secondaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Orc',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 5,
                totalDamage: 7, // APPLIED — the engine stamped actualDamage 7 (post-resistance)
                damageTypes: ['Slashing'],
                primaryDamageType: 'Slashing',
                secondaryDamageType: null,
            });

            const playerStats = makePlayerStats({ computedStats: { currentHp: 10, maxHp: 20 } });
            const result = await handle(makeAction(), playerStats, 'test-campaign');

            // Heal = half the APPLIED 7 → 3 (floor), not half the raw primary
            // 10 (5) and not half the raw sum 15 (7).
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 3, 'test-campaign');
            expect(result.payload.description).toContain('7 Slashing');
            expect(result.payload.description).toContain('Retroactively healed for 3 HP');
            expect(result.resolved).toBe(true); // committed use — charges the reaction
            // The heal log row carries HP from the computedStats fallback and
            // quotes the applied base (Class D: claim what was taken).
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'hp_change',
                delta: 3,
                currentHp: 10,
                maxHp: 20,
                isHealing: true,
                note: expect.stringContaining('3 HP from 7 Slashing damage halved'),
            }));
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('Retroactively healed for 3 HP'),
            }));
        });

        // Census tail (a) 2026-12-29: the 2014 trigger is HIT-based — an
        // immunity hit (raw roll 12, APPLIED 0) still fires it: a LEGAL use
        // (latch + ability_use land, the reaction is spent) that halves ZERO
        // damage — NO heal write, NO hp_change row. The old raw base fabricated
        // a floor(12/2) = 6 HP heal from an attack that dealt nothing.
        // MUTANT: revert the base to raw → the heal write reddens this.
        it('5e: immunity hit (raw 12, applied 0) — legal use, ZERO heal write, no hp_change row', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamageType: 'fire', hit: true, damageApplied: false, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,   // RAW roll — pre-resistance
                secondaryDamage: 0,
                totalDamage: 0,      // APPLIED — the engine stamped actualDamage 0 (immunity floor)
                damageTypes: ['fire'],
                primaryDamageType: 'fire',
                secondaryDamageType: null,
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            // Legal use — the attack hit, the trigger fired, the reaction spent.
            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).toContain('(Last damage taken: 0 fire)');
            expect(result.payload.description).not.toContain('healed');
            expect(result.resolved).toBe(true);
            expect(setRuntimeValue).toHaveBeenCalledWith('Test Ranger', '_Superior_Hunters_Defense_usedRound', { round: 1, activeCreature: 'Test Ranger' }, 'test-campaign');
            // ZERO heal: the chokepoint is never entered, no hp_change row.
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({ type: 'hp_change' }));
            // The ability_use row lands (the use is legal) with no heal claim.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining("halving the attack's fire damage against you."),
            }));
        });

        // Census two-leg pin 2026-12-29 (owner ruling — writer stamps the
        // COMBINED applied total): a two-leg hit's record face carries applied
        // 10 + 5 = 15 (the engine's totalDamageDealt), so the 2014 halve base
        // is the combined 15 → heal floor(15/2) = 7 — never the pre-fix
        // primary-leg-only 10 → 5 undercount. MUTANT: revert the writer stamp
        // to the primary leg → the record face reads 10 → heal 5 → RED.
        it('5e: a TWO-LEG hit halves the COMBINED applied damage (10 + 5 → heal 7, popup claims 15)', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 7, oldHp: 8, newHp: 15 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Slashing', primaryDamageType: 'Slashing', secondaryDamageType: 'Necrotic', primaryDamage: 10, secondaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Orc',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 5,
                totalDamage: 15, // COMBINED applied (10 + 5) — the writer's canonical face
                damageTypes: ['Slashing'],
                primaryDamageType: 'Slashing',
                secondaryDamageType: 'Necrotic',
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 7, 'test-campaign');
            expect(result.payload.description).toContain('(Last damage taken: 15 Slashing)');
            expect(result.payload.description).toContain('Retroactively healed for 7 HP');
            expect(result.resolved).toBe(true);
        });

        it('handles when combat context is null', async () => {
            getRuntimeValue.mockReturnValue([]);
            getCombatContext.mockResolvedValueOnce(null);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 12, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).not.toContain('healed');
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
            }));
        });

        it('handles healResult with no actualHeal property', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ oldHp: 10, newHp: 10 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            // cs defaults to {} (truthy) so the heal runs and the
            // healResult?.actualHeal ?? 0 fallback is genuinely exercised.
            expect(applyHealingToTarget).toHaveBeenCalled();
            expect(result.payload.description).not.toContain('healed');
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'hp_change',
            }));
        });

        it('handles addEntry rejection for heal logging without breaking', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 5, oldHp: 10, newHp: 15 });
            addEntry.mockImplementation(() => Promise.reject(new Error('log error')));
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Fire Elemental',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).toContain('Retroactively healed for 5 HP');
        });

        it('uses custom action name when provided', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: ['fire'],
            });

            const customAction = makeAction({ name: 'Custom Feature Name' });
            const result = await handle(customAction, makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.name).toBe('Custom Feature Name');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ name: 'Custom Feature Name' }),
                    ]),
                }),
                'test-campaign'
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                abilityName: 'Custom Feature Name',
            }));
        });
    });
});