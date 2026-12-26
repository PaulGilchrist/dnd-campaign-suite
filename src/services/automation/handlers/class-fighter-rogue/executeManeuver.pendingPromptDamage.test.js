// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-012 lane — executeManeuver.js applyDamageBonusRider landing path with
// lastAttack SET (the ONLY place in this cluster that arms lastAttack through
// executeManeuver): hit-landing exact-call pin, the miss guard, the landed-
// guard it.each (bonus-action future-hit storage | no-target — both faces of
// the `actionType === 'attack_rider' && targetName` first-line guard), the
// damageType validate-first refusal chain (lastAttack →
// maneuver.automation?.damageType — the #1150[a]/#1164 disk read shape,
// fixpass#1165/S101; unresolvable = loud refusal, NEVER 'force' — S42/
// #1119), the automation.damageType read-shape pin (#1164 authored-fixture
// lesson), and the finalDamage=0 text suppression.
// NOT duplicated here: chooser/stash canon (executeManeuver.mn018), the
// utils-copy hit/miss (combatSuperiorityUtils.sweeping), RUNNER_STEPS texts
// (combatSuperiorityHandlerManeuver-attack — its lane never SETS lastAttack),
// and executeAttackRiderManeuver's own rider landing (combatSuperiorityAttackRider).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeManeuver } from './combatSuperiorityHandler.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { resolveTarget } from '../../common/targetResolver.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        { name: 'Menacing Attack', effect: 'frightened', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, dieExpression: 'superiority_die', actionType: 'attack_rider' },
        // fixpass#1165 (S101 — the #1164 authored-fixture lesson): a row that
        // authors damageType at the DISK shape (automation.damageType) — the
        // read-shape pin below is the only proof the nested read exists at
        // applyDamageBonusRider; every other fixture here is typeless (the
        // disk census authors none), so a revert to the retired top-level
        // read would pass all other pins silently.
        { name: 'Menacing Attack Authored', effect: 'frightened', trigger: 'weapon_attack_hit', damageBonus: true, dieExpression: 'superiority_die', actionType: 'attack_rider', automation: { damageType: 'necrotic' } },
        { name: 'Precision Attack', effect: 'attack_roll_bonus', trigger: 'attack_roll_miss', damageBonus: false, actionType: 'attack_rider' },
        { name: 'Lunging Attack', effect: 'dash_and_damage', damageBonus: true, actionType: 'bonus_action' },
    ]),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'monster' }] }),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4, newHp: 23 })),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4, rolls: [4] })),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue({ target: { name: 'Goblin' } }),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => (expr === 'superiority_die' ? 8 : expr)),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 10),
    createSaveListener: vi.fn(() => ({ promise: Promise.resolve({ success: false }) })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const makePlayerStats = () => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: -1 },
        { name: 'DEX', bonus: -1 },
    ],
    level: 5,
    rules: '2024',
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8-1', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
});

describe('executeManeuver — MN-012 pending-prompt rider die lands in damage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'BattleMasterManeuvers_selection') return ['Menacing Attack'];
            if (key === 'activeConditions') return [];
            if (key === 'lastAttack') return { hit: true, damageType: 'slashing', targetName: 'Goblin' };
            return undefined;
        });
    });

    // Byte-identity control (S42/#1119): a TYPED lastAttack rides the
    // validate-first chain UNCHANGED — the exact type flows into the damage
    // call AND the popup + log claims, and NO loud refusal fires on the
    // healthy face (the refusal is corrupt-only).
    it('applies the superiority die via awaited applyDamageToTarget on a hit attack_rider', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack'
        );

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        const call = applyDamageToTarget.mock.calls[0];
        expect(call[1]).toBe('Goblin');
        expect(call[2]).toBe(4);
        expect(call[3]).toEqual(['slashing']);
        expect(call[4].campaignName).toBe('test-campaign');
        expect(call[4].attackerName).toBe('TestFighter');
        expect(result.payload.description).toContain('Added 4 to the damage roll');
        expect(result.payload.description).toContain('Goblin takes 4 slashing damage');
        expect(result.logEntries[0].description).toContain('Added 4 to the damage roll');
        expect(errSpy).not.toHaveBeenCalled();

        errSpy.mockRestore();
    });

    it('does NOT apply die damage when last attack missed', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'lastAttack') return { hit: false, damageType: 'slashing' };
            return undefined;
        });

        await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack'
        );

        expect(applyDamageToTarget).not.toHaveBeenCalled();
    });

    // Both faces of the same first-line guard (actionType === 'attack_rider'
    // && targetName, executeManeuver.js:436): a bonus-action maneuver stores
    // its die for a FUTURE hit (never lands it now), and an unresolvable
    // target has nobody to land on. One parameterized pin covers both.
    it.each([
        { label: 'bonus-action maneuvers (future-hit storage)', maneuver: 'Lunging Attack', noTarget: false },
        { label: 'no target resolves (attack_rider with landed lastAttack)', maneuver: 'Menacing Attack', noTarget: true },
    ])('does NOT apply die damage for $label', async ({ maneuver, noTarget }) => {
        if (noTarget) resolveTarget.mockResolvedValueOnce(null);

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            maneuver
        );

        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(result.payload.description).toContain('Added 4 to the damage roll');
        expect(result.payload.description).not.toContain('takes');
    });

    // S42/#1119 (charter Class A — the #1098/#1106/#1112 attack-lane family,
    // MN-012): the retired `|| 'force'` tail was a SILENT fabrication on a
    // game-value path — it applied the die as ['force'] and claimed 'takes 4
    // force damage' in the popup AND the log row. A typeless lastAttack is
    // corrupt-only (the attack pipeline stamps damageType beside the roll;
    // maneuvers.json census: zero damageType rows). The validate-first chain
    // refuses LOUDLY: zero fabricated damage (applyDamageToTarget never
    // called), zero 'force' claims — and the maneuver's OTHER clauses still
    // run (console-only, no W13=A refusal row: the die is ALREADY SPENT at
    // handle time on this lane — 'frightened' ∉ PICKER_EFFECTS — so the
    // refusal row's hardcoded "Nothing spent." would be a false claim;
    // refusalLog.js keeps fabricate-ban guards console-only, the
    // runDamageReduction NaN-guard precedent of this very file).
    it('refuses loudly when neither lastAttack nor the maneuver row carries a damageType — no damage, no "force" claim, other clauses survive', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'lastAttack') return { hit: true };
            return undefined;
        });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            // Menacing Attack declares no damageType in this mock — the chain
            // finds nothing and the lane refuses (never fabricates 'force').
            'Menacing Attack'
        );

        // ZERO fabricated damage — the corrupt face never reaches the engine.
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        // LOUD refusal — one console.error naming the missing damageType.
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
        expect(String(errSpy.mock.calls[0][0])).toContain('Menacing Attack');
        // No 'force' claim anywhere — popup AND log row alike.
        expect(result.payload.description).not.toContain('force');
        expect(result.payload.description).not.toContain('takes');
        expect(result.logEntries[0].description).not.toContain('force');
        expect(result.logEntries[0].description).not.toContain('takes');
        // The maneuver's other clauses still land (mid-maneuver fragment lane).
        expect(result.payload.description).toContain('Added 4 to the damage roll');
        expect(result.payload.description).toContain('Frightened');
        errSpy.mockRestore();
    });

    // fixpass#1165 (S101 — the #1164 authored-fixture lesson): the read-shape
    // pin. A row that authors damageType at the DISK shape
    // (maneuver.automation.damageType) + a TYPELESS lastAttack hit row → the
    // nested read is the chain's resolver → the die lands as the authored
    // type instead of the loud refusal. Every other fixture in this file is
    // typeless (the disk census authors none), so a revert to the retired
    // top-level read (or a deletion of the leg) would pass all other pins
    // silently — this pin is the only proof the nested read exists at the
    // site (executeManeuver.js applyDamageBonusRider).
    it('resolves the maneuver automation.damageType leg when lastAttack is typeless (read-shape pin)', async () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (key === 'superiorityDice') return 4;
            if (key === 'BattleMasterManeuvers_selection') return ['Menacing Attack Authored'];
            if (key === 'lastAttack') return { hit: true, targetName: 'Goblin' };
            return undefined;
        });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack Authored'
        );

        // The nested leg resolved — the authored type flows into the engine.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget.mock.calls[0][3]).toEqual(['necrotic']);
        expect(result.payload.description).toContain('Goblin takes 4 necrotic damage');
        expect(result.logEntries[0].description).toContain('Goblin takes 4 necrotic damage');
        // No refusal fired — the belt carried the type.
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('suppresses the damage sentence when finalDamage is 0', async () => {
        applyDamageToTarget.mockReturnValueOnce({ finalDamage: 0, newHp: 27 });

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack'
        );

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(result.payload.description).toContain('Added 4 to the damage roll');
        expect(result.payload.description).not.toContain('takes');
    });

    // fixpass#669 (INTERCEPT-BLIND face class — the #667 template): the
    // pending-prompt rider on an INTERCEPTED row — the engine APPLIED the die
    // damage (resistance shrank 4 → 2), then a feature intercepted the
    // drop-to-0 (applyDamage.js:852 stamps damageDealt on EVERY intercept row;
    // the interceptors' spread leaves a DECOY finalDamage: 0). The retired
    // `applyResult && applyResult.finalDamage > 0` gate read the decoy and
    // dropped the sentence for damage that WAS applied — the dealt amount
    // belongs to the claim, in the popup AND the log row alike.
    it('claims the dealt damageDealt on an INTERCEPTED row — never the decoy finalDamage: 0', async () => {
        applyDamageToTarget.mockResolvedValueOnce({ newHp: 1, intercepted: true, finalDamage: 0, damageDealt: 2, oldHp: 12, interceptedFeature: 'Relentless Endurance' });

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack'
        );

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(result.payload.description).toContain('Goblin takes 2 slashing damage');
        expect(result.logEntries[0].description).toContain('Goblin takes 2 slashing damage');
    });

    // fixpass#669: the null-refusal leg of the same face — the honest-null
    // contract speaks loudly and the rider claims NO damage sentence.
    it('makes no damage claim on an engine refusal — loud null contract, no sentence', async () => {
        applyDamageToTarget.mockResolvedValueOnce(null);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeManeuver(
            { name: 'Combat Superiority', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack'
        );

        // The engine WAS called and refused; the rider claims nothing.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[resolveAppliedDamage] applyResult is null'));
        expect(result.payload.description).not.toContain('takes');
        expect(result.logEntries[0].description).not.toContain('takes');

        consoleSpy.mockRestore();
    });
});
