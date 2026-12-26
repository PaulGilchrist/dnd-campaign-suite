// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-013: Parry reaction economy latch + server-fresh heal read-modify-write
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { executeReactionManeuver } from './executeActionManeuvers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => [
        // S227 (#1261): the row authors its ability source — modifierAbility
        // rides the disk shape (2024/maneuvers.json Parry: ["STR","DEX"]).
        { name: 'Parry', description: 'When another creature damages you with a melee attack roll, you can use your Reaction and expend one Superiority Die to reduce the damage by the die + STR or DEX mod.', actionType: 'reaction', trigger: 'melee_damage_taken', effect: 'damage_reduction', dieExpression: 'superiority_die', modifierAbility: ['STR', 'DEX'] },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'EvasiveFighter' }, { name: 'Wight 1' }], round: 1, activeCreatureName: 'Wight 1' }),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 4 }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 12),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

const makePlayerStats = () => ({
    name: 'EvasiveFighter',
    level: 18,
    rules: '2024',
    abilities: [{ name: 'Strength', bonus: 2 }, { name: 'Dexterity', bonus: 4 }],
    automation: { passives: [] },
});

// Qualifying trigger: Wight 1 melee hit damaging EvasiveFighter (damageApplied:true).
const hitTrigger = {
    // #803 rollType gate (ruling 2026-12-19 :1119): Parry is an attack-only lane,
    // so the canonical trigger fixture is an attack record.
    attackEvent: { rollType: 'attack', attackerName: 'Wight 1', targetName: 'EvasiveFighter', hit: true, damageApplied: true, weaponType: 'melee', d20: 16, bonus: 4, total: 20, primaryDamage: 8 },
    attackerName: 'Wight 1',
    targetName: 'EvasiveFighter',
    totalDamage: 8,
};

function mockKeys(extra = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key in extra) return extra[key];
        if (key === 'superiorityDice') return 6;
        if (key === 'hitPoints') return 112;
        if (key === 'currentHitPoints') return 89;
        return null;
    });
}

function stubServerHp(entry) {
    vi.stubGlobal('fetch', vi.fn(async () => ({
        ok: true,
        json: async () => ({ EvasiveFighter: entry }),
    })));
}

describe('executeReactionManeuver — MN-013 Parry reaction economy', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        findLastAttack.mockResolvedValue({ ...hitTrigger });
        getCombatContext.mockResolvedValue({ creatures: [], round: 1, activeCreatureName: 'Wight 1' });
        mockKeys();
        stubServerHp({ currentHitPoints: 89, hitPoints: 112 });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('accepted parry: die spent, _Parry_usedRound latched, server-fresh HP restored, hit marked parryResolved, ability_use logged', async () => {
        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.type).toBe('popup');
        // d12 rolled 4 + DEX 4 (the row authors modifierAbility ["STR","DEX"];
        // best listed wins — S227 row-driven resolution) = 8 reduction.
        expect(result.payload.description).toContain('Damage reduced by 8 (4 + 4 from STR/DEX modifier).');
        expect(result.payload.description).toContain('HP restored: 89 → 97.');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', 5, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Parry_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'currentHitPoints', 97, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({ parryResolved: true, parriedBy: 'EvasiveFighter' }), 'test-campaign');
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].description).toContain('Used Parry as a reaction.');
        // Ledger #21 Design I — a committed use charges the reaction.
        expect(result.resolved).toBe(true);
    });

    // ── S227 (#1261) — the ability source is the ROW's modifierAbility ──────
    // Falsifier pair on a STR-heavy character (STR +5 / DEX +1): the DEX-only
    // row (the 2014 PHB face — "your Dexterity modifier") must resolve DEX —
    // the retired hardcoded max(STR,DEX) would have paid STR +5 here, a rules
    // violation shipped as code; the ["STR","DEX"] row (the 2024 "your
    // choice" face) must pay the BEST listed modifier — not first, not last,
    // not worst.
    const makeStrHeavyStats = () => ({
        ...makePlayerStats(),
        abilities: [{ name: 'Strength', bonus: 5 }, { name: 'Dexterity', bonus: 1 }],
    });

    it.each([
        { label: 'a DEX-only row (2014 face) resolves DEX — never the hardcoded max', modifierAbility: ['DEX'], reduction: 'Damage reduced by 5 (4 + 1 from DEX modifier).', healedHp: 94 },
        { label: 'a ["STR","DEX"] row (2024 face) resolves the BEST listed modifier', modifierAbility: ['STR', 'DEX'], reduction: 'Damage reduced by 9 (4 + 5 from STR/DEX modifier).', healedHp: 98 },
    ])('row-driven ability source: $label', async ({ modifierAbility, reduction, healedHp }) => {
        const loader = await import('../../../ui/dataLoader.js');
        loader.loadManeuvers.mockResolvedValueOnce([
            { name: 'Parry', description: 'row.', actionType: 'reaction', trigger: 'melee_damage_taken', effect: 'damage_reduction', dieExpression: 'superiority_die', modifierAbility },
        ]);

        const result = await executeReactionManeuver({ name: 'Parry' }, makeStrHeavyStats(), 'test-campaign', 'Parry');

        // d12 rolled 4; the row's authored source decides the modifier (and the
        // healed HP — 94 here vs 98 the retired max-hardcode would have paid).
        expect(result.payload.description).toContain(reduction);
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'currentHitPoints', healedHp, 'test-campaign');
    });

    // Corrupt-row refusals (B5-13 / charter Class A): a row that authors no
    // valid modifierAbility is refused BEFORE any store read, roll, spend, or
    // stamp — loud console.error, defect-naming popup, ZERO writes, NO
    // logEntries (a corrupt row is NOT a usage-refusal row). One case per
    // resolveManeuverModifierAbility guard branch: non-array (incl. absent),
    // empty, non-string entry, unknown code.
    it.each([
        ['no modifierAbility at all', undefined],
        ['an empty array', []],
        ['a non-string entry', [42]],
        ['a non-ability code', ['FOO']],
    ])('corrupt row (%s): refuses loudly with zero writes, no roll, and no refusal row', async (_label, modifierAbility) => {
        const loader = await import('../../../ui/dataLoader.js');
        loader.loadManeuvers.mockResolvedValueOnce([
            { name: 'Parry', description: 'corrupt.', actionType: 'reaction', trigger: 'melee_damage_taken', effect: 'damage_reduction', dieExpression: 'superiority_die', ...(modifierAbility !== undefined ? { modifierAbility } : {}) },
        ]);
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('authors no valid modifier ability');
            expect(result.payload.description).toContain('Nothing spent.');
            expect(result.logEntries).toBeUndefined();
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing Parry — the maneuver row authors no valid modifierAbility (never fabricate the ability source):',
                'Parry', modifierAbility,
            );
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): a corrupt HP bucket coerces to
    // NaN through Number(), and the write gate `newHp !== currentHp` is TRUE
    // for NaN (NaN !== NaN) — Math.min with a NaN argument RETURNS NaN into
    // currentHitPoints. applyManeuverDamageReduction's guard skips the heal
    // loudly: the parry's other clauses (die, latch, parryResolved) are
    // unaffected, ZERO HP writes. Finiteness, not typeof: one non-numeric
    // coercion case ('abc' → NaN) and one numeric non-finite case (Infinity).
    it.each([
        ['a non-numeric string', 'abc'],
        ['an infinite number', Infinity],
    ])('skips the heal with zero HP writes when the server-fresh currentHitPoints is %s', async (_label, hp) => {
        stubServerHp({ currentHitPoints: hp, hitPoints: 112 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

            expect(result.payload.description).toContain('Damage reduced by 8 (4 + 4 from STR/DEX modifier).');
            expect(result.payload.description).not.toContain('HP restored');
            // The heal skip is the ONLY affected clause — the die was still paid.
            expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', 5, 'test-campaign');
            expect(setRuntimeValue.mock.calls.filter(([, key]) => key === 'currentHitPoints')).toEqual([]);
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Skipping damage-reduction heal — stored hitPoints/currentHitPoints are not finite numbers:',
                'EvasiveFighter',
            );
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('second press in the SAME round refuses zero-spend with parry_refused (already_used_this_round)', async () => {
        mockKeys({ _Parry_usedRound: { round: 1, activeCreature: 'EvasiveFighter' } });

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('already used Parry this round');
        expect(result.logEntries[0]).toMatchObject({ type: 'automation', automationType: 'parry_refused', reason: 'already_used_this_round' });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16): a corrupt stored _Parry_usedRound
    // resolves to a non-finite round, `non-finite === currentRound` is FALSE
    // and the round latch FAILS OPEN (same-round re-use — a DECISION leak, not
    // a NaN write). The guard FAILS CLOSED: loud console.error, defect-naming
    // popup WITHOUT logEntries (a corrupt store is NOT an
    // already_used_this_round row), ZERO writes, no roll. Two shapes: a
    // non-record face (no .round) and a record carrying a non-finite round —
    // the "finiteness, not typeof" pin (a typeof guard would miss Infinity).
    it.each([
        ['a non-record face', 'abc'],
        ['a record with a non-finite round', { round: Infinity }],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        mockKeys({ _Parry_usedRound: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(result.logEntries).toBeUndefined();
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing Parry — stored round latch is not a finite number:',
                'EvasiveFighter', '_Parry_usedRound',
            );
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // ── Trigger-validity family — ONE refusal face for every non-qualifying
    // lastAttack (parryTriggerRefusal's compound predicate: an attack record —
    // #803 rollType 'attack', fail-closed on a missing rollType — targeting
    // the holder, hit, damage applied). Each case isolates ONE disjunct with
    // the OTHER fields at qualifying values, so a dropped check fails exactly
    // one case.
    it.each([
        ['no attack record at all', { attackEvent: null, attackerName: null, targetName: null, totalDamage: 0 }],
        ['a save stamp (#803 rollType gate)', { ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, rollType: 'save' } }],
        ['a missing rollType (fail-closed)', { ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, rollType: undefined } }],
        ['the holder was not the target', { ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, targetName: 'HexWarlock' }, targetName: 'HexWarlock' }],
        ['an attack that missed', { ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, hit: false, damageApplied: false } }],
        ['damage not yet applied', { ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, damageApplied: false } }],
    ])('refuses a %s lastAttack — parry_refused (no_qualifying_hit), no roll, zero writes', async (_label, lastAttack) => {
        findLastAttack.mockResolvedValue(lastAttack);

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.payload.description).toContain('No pending hit is damaging you');
        expect(result.logEntries[0]).toMatchObject({ type: 'automation', automationType: 'parry_refused', reason: 'no_qualifying_hit' });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses an already-parried triggering hit (parryResolved identity)', async () => {
        findLastAttack.mockResolvedValue({ ...hitTrigger, attackEvent: { ...hitTrigger.attackEvent, parryResolved: true } });

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.payload.description).toContain('already parried that attack');
        expect(result.logEntries[0]).toMatchObject({ automationType: 'parry_refused', reason: 'already_parry_this_attack' });
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('re-arms on the next round (latch cleared at round wrap)', async () => {
        getCombatContext.mockResolvedValue({ creatures: [], round: 2, activeCreatureName: 'Wight 1' });
        mockKeys({ _Parry_usedRound: { round: 1, activeCreature: 'EvasiveFighter' } });

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.type).toBe('popup');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Parry_usedRound', { round: 2, activeCreature: 'EvasiveFighter' }, 'test-campaign');
    });

    it('exhaustion refusal rides the canonical no-dice popup and consults no trigger data', async () => {
        mockKeys({ superiorityDice: 0 });

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        // Full-shape string contract lives in combatSuperiorityUtils.test.js
        // (buildNoDiceRemainingPopup canonical pin) — here pin the consumer
        // wiring only: correct popup for the correct maneuver, dice gate
        // fires BEFORE trigger consultation, zero spend. S258: the pool-0
        // press gate carries the fleet exhaustion row — automationType follows
        // the maneuver name (parry_refused); token REUSED from the
        // confirm-spend twin (no_dice_remaining).
        expect(result.payload.name).toBe('Parry');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(findLastAttack).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'parry_refused',
            reason: 'no_dice_remaining',
            characterName: 'EvasiveFighter',
            abilityName: 'Parry',
            description: 'Parry refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });

    it('heal read-modify-write rides SERVER-FRESH change-data HP, not the stale local store', async () => {
        // Local store is stale at 108 (pre-hit); server truth is 89 post-hit.
        mockKeys({ currentHitPoints: 108 });
        stubServerHp({ currentHitPoints: 89, hitPoints: 112 });

        const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

        expect(result.payload.description).toContain('HP restored: 89 → 97.');
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', 'currentHitPoints', 97, 'test-campaign');
        expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/campaigns/test-campaign/change-data'));
    });

    it('heal falls back to the local store with a logged error when the server read fails', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
        try {
            const result = await executeReactionManeuver({ name: 'Parry' }, makePlayerStats(), 'test-campaign', 'Parry');

            expect(result.payload.description).toContain('HP restored: 89 → 97.');
            expect(errSpy).toHaveBeenCalledWith('[MN-013 Parry] server-fresh HP read failed:', expect.any(Error));
        } finally {
            errSpy.mockRestore();
        }
    });

    it('unknown reaction effect spends nothing', async () => {
        const loader = await import('../../../ui/dataLoader.js');
        loader.loadManeuvers.mockResolvedValueOnce([
            { name: 'Mystery', actionType: 'reaction', effect: 'no_such_effect' },
        ]);

        const result = await executeReactionManeuver({ name: 'Mystery' }, makePlayerStats(), 'test-campaign', 'Mystery');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('no reaction executor');
        expect(result.logEntries[0]).toMatchObject({ automationType: 'parry_refused', reason: 'no_executor' });
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});