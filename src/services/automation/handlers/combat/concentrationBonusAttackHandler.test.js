// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-356 regression: Telekinetic Master (Psi Warrior lv18) concentration bonus attack.
// The row was popup-only (no attack resolved). It must now: gate on LIVE cs concentration
// (refuse + log, spend nothing when absent), latch once per turn, arm the current target,
// roll a real weapon attack through applyDamageToTarget, log attack/damage/hp_change +
// ability_use, stamp lastAttack, and refuse re-clicks the same round.
// Seam map: concentration STATE canon (establish/clear) lives in spellPreparationService +
// useInitiativeEffects.concentrationClearing.test.js — this lane only READS live cs
// concentration as a gate and owns the once-per-turn latch (LATCH_KEY) + attack seam.
// Row SHAPE construction: automationInfoBuilder/attack.test.js; slot surfacing:
// spellCalc2024-telekinetic-master.test.js; router categorization:
// automationCollector.types.test.js. applyDamage/hp_change: delegated pin only.
// fixpass#1027 (ledger #14b, charter Class A — no-fallback law): the
// resolveMeleeWeapon fabrication faces (the '1d4+0'/'Bludgeoning'/'weapon'
// no-weapon return + the per-field ||/?? tails) and the `|| 'Telekinesis'`
// concentrationSpell tail are DELETED — corrupt/missing faces refuse loudly
// (console.error) with ZERO state writes (pinned below).
// fixpass#1047 (the A13/A14 roll-tail family residual triage): the
// `rollResult?.total || 0` + `applyResult?.finalDamage || 0` tails are
// DELETED — the dice-roller's null contract (unparseable formula ⇒ null,
// "junk fails honestly to null" #945) and applyDamageToTarget's null
// refusal contract (fixpass#395) are no longer laundered into fabricated
// 0-damage outcomes. The damage roll now runs BEFORE the lastAttack stamp
// (A13 roll-before-spend invariant): a corrupt formula refuses with ZERO
// writes; a refused apply refuses before the log rows and the latch.
// The :183 `cs.round ?? 1` round-default face is a PINNED INTENTIONAL
// CONTRACT (the canonical getCurrentCombatRound helper, combatData.js:111-115,
// returns exactly that default) — NOT fixed, per the Class A contract exclusion.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/utils.js', () => ({
    DEBUG_FORCE_CRIT: false,
}));

import { handle } from './concentrationBonusAttackHandler.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';

function makeAction(overrides = {}) {
    return {
        name: 'Telekinetic Master',
        automation: {
            type: 'concentration_bonus_attack',
            trigger: 'each_turn',
            action: 'bonus_action',
            weaponAttack: true,
            concentrationSpell: 'Telekinesis',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'EvasiveFighter',
        attacks: [{ name: 'Scimitar', hitBonus: 9, damage: '1d6+3', damageType: 'Slashing', attackType: 'melee' }],
        ...overrides,
    };
}

function csWithConcentration(spell, round = 1) {
    return {
        round,
        creatures: [
            { name: 'EvasiveFighter', type: 'player', targetName: 'Thug 1', concentration: spell ? { spell, dc: 17 } : null },
            { name: 'Thug 1', type: 'monster', ac: 11, currentHp: 32, maxHp: 32 },
        ],
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
    rollExpressionDoubled.mockReturnValue({ total: 12, rolls: [6, 6, 3] });
    rollExpression.mockReturnValue({ total: 8, rolls: [5, 3] });
});

describe('concentrationBonusAttackHandler — CLA-356', () => {
    it('resolves a real weapon attack when concentrating on Telekinesis', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).toHaveBeenCalled();
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Thug 1', 8, ['Slashing'], { campaignName, characters: expect.any(Array), ignoreResistance: false, attackerName: 'EvasiveFighter' });
        // once-per-turn latch stamped on the player.
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, campaignName);
        // ability_use log records the applied attack bonus result.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'EvasiveFighter',
            abilityName: 'Telekinetic Master',
        }));
        // lastAttack stamped BEFORE applyDamage so the rider merge keeps the attack seam.
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({
            attackerName: 'EvasiveFighter',
            targetName: 'Thug 1',
            d20: 15,
            total: 24,
            hit: true,
            isCrit: false,
            targetAc: 11,
            rollType: 'attack',
        }), campaignName);
        expect(result.payload.description).toMatch(/HIT/);
        expect(result.payload.description).toMatch(/15\+9=24 vs AC 11/);
        // Applied damage > 0 ends the attacker's invisibility (hostile action).
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('EvasiveFighter', campaignName);
    });

    it('rolls a crit with doubled damage dice on a natural 20', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(20);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 12 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollExpressionDoubled).toHaveBeenCalledWith('1d6+3');
        expect(rollExpression).not.toHaveBeenCalled();
        // raw doubled total routes through applyDamageToTarget.
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Thug 1', 12, ['Slashing'], { campaignName, characters: expect.any(Array), ignoreResistance: false, attackerName: 'EvasiveFighter' });
        expect(result.payload.description).toMatch(/CRITICAL HIT/);
        expect(result.payload.description).toMatch(/20\+9=29 vs AC 11/);
    });

    it('refuses (spends nothing, no attack roll) when not concentrating', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration(null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'concentration_bonus_attack_refused',
        }));
        expect(result.payload.description).toMatch(/not concentrating/i);
    });

    it('refuses a second activation in the same round (once-per-turn latch)', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        getRuntimeValue.mockImplementation((name, key) => (key === '_Telekinetic_Master_attack_usedRound' ? { round: 1, activeCreature: 'EvasiveFighter' } : null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            automationType: 'concentration_bonus_attack_refused',
        }));
        expect(result.payload.description).toMatch(/already made/i);
    });

    it('re-arms on a new round — a prior-round latch does not stick', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis', 2));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8 });
        // Latch from last round survives; only round >= current blocks.
        getRuntimeValue.mockImplementation((name, key) => (key === '_Telekinetic_Master_attack_usedRound' ? { round: 1, activeCreature: 'EvasiveFighter' } : null));

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).toHaveBeenCalled();
        expect(result.payload.description).toMatch(/HIT/);
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', { round: 2, activeCreature: 'EvasiveFighter' }, campaignName);
    });

    it('refuses with no armed target and stamps no latch', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.payload.description).toMatch(/No target selected/i);
    });

    it('logs a miss without applying damage', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 18, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(5); // 5+9=14 < 18

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, campaignName);
        expect(result.payload.description).toMatch(/MISS/);
    });

    // fixpass⚠#312 (PP39 tri-state + PP48 legal-0, the #310 family template):
    // player rows on the combat summary carry NO ac (setupCreatures stamps none —
    // the character record is the player-AC source, and this lane has no
    // fallback), so the armed target row's nullish ac is legitimately reachable.
    // The handler must render the honest unconfirmed face — never fabricate AC 10.
    it('renders an unconfirmed face when the target row carries no ac — no verdict, no damage, no fabricated AC', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'AllyMage', type: 'player', currentHp: 20, maxHp: 20 });
        rollD20.mockReturnValue(15);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        // Unconfirmed hit ⇒ no damage rolls and no damage applied (null-exact gate).
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
        expect(rollExpressionDoubled).not.toHaveBeenCalled();
        // lastAttack transports the honest nulls — never a fabricated AC 10.
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({
            hit: null,
            targetAc: null,
        }), campaignName);
        // The attack-roll log carries the nulls too (logService renders no AC
        // clause and no verdict for a null targetAc/hit).
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'roll',
            rollType: 'attack',
            hit: null,
            targetAc: null,
        }));
        // Display: the repo's null faces ('N/A' + '—'), never a verdict claim.
        expect(result.payload.description).toMatch(/N\/A/);
        expect(result.payload.description).toMatch(/vs AC —/);
        expect(result.payload.description).not.toMatch(/vs AC 10/);
        // The bonus action was still spent — the once-per-turn latch stamps.
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, campaignName);
    });

    // fixpass#312 (PP48 legal-0 guard against over-correction): a legal ac: 0
    // stays 0 — a confirmed HIT against AC 0, never an '—' unconfirmed face.
    it('preserves a legal ac: 0 as a confirmed hit', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 0, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15); // 15+9=24 >= 0
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(applyDamageToTarget).toHaveBeenCalled();
        expect(result.payload.description).toMatch(/HIT/);
        expect(result.payload.description).toMatch(/vs AC 0/);
    });

    it('returns a no-combat popup when combat context is missing', async () => {
        getCombatContext.mockResolvedValue(null);

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(rollD20).not.toHaveBeenCalled();
        expect(result.payload.description).toMatch(/No combat context/);
    });

    // ── Class A fabrication faces (fixpass#1027, ledger #14b — no-fallback law) ───
    // The resolveMeleeWeapon `!weapon` fabrication return ('1d4+0' Bludgeoning
    // 'weapon') and the `|| 'Telekinesis'` concentrationSpell tail are DELETED:
    // corrupt/missing faces refuse loudly (console.error) with ZERO state writes.

    it('refuses a row without concentrationSpell before any roll or write — the fabricated Telekinesis gate is gone', async () => {
        // The old `|| 'Telekinesis'` tail would have PASSED this gate (the player
        // concentrates on Telekinesis) and resolved a real attack — the fabricated
        // spell name laundered a corrupt row. Strongest flip: the exact scenario
        // the fabrication used to pass now refuses.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // A full row with concentrationSpell ABSENT — the corrupt-row face
            // (makeAction replaces .automation wholesale via its overrides spread).
            const corruptAction = makeAction({
                automation: {
                    type: 'concentration_bonus_attack',
                    trigger: 'each_turn',
                    action: 'bonus_action',
                    weaponAttack: true,
                },
            });
            const result = await handle(corruptAction, makePlayerStats(), campaignName);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[concentrationBonusAttackHandler] Refusing — automation row carries no concentrationSpell:',
                'Telekinetic Master',
                expect.objectContaining({ type: 'concentration_bonus_attack' }),
            );
            expect(rollD20).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'concentration_bonus_attack_refused',
            }));
            expect(result.type).toBe('popup');
            expect(result.payload.description).toMatch(/no concentration spell/i);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('refuses when playerStats.attacks carries no weapon row — no fabricated 1d4+0 strike, zero writes', async () => {
        // A missing attacks array is the strongest corrupt face: it exercises both
        // the Array.isArray normalization AND the !weapon refusal leg in one row.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats({ attacks: undefined }), campaignName);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[concentrationBonusAttackHandler] Refusing — playerStats.attacks carries no weapon row:',
                'EvasiveFighter',
                undefined,
            );
            expect(rollD20).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'concentration_bonus_attack_refused',
            }));
            expect(result.type).toBe('popup');
            expect(result.payload.description).toMatch(/no usable weapon attack/i);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('refuses a weapon row with corrupt fields — no fabricated 1d4+0/Bludgeoning, zero writes', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // A row missing damage/damageType/attackType: the old per-field `||`
            // faces fabricated '1d4+0' + 'Bludgeoning' + 'melee' and rolled them.
            const stats = makePlayerStats({ attacks: [{ name: 'Scimitar', hitBonus: 9 }] });
            const result = await handle(makeAction(), stats, campaignName);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[concentrationBonusAttackHandler] Refusing — weapon row carries corrupt fields (needs finite hitBonus + non-empty damage/damageType/name/weaponType):',
                'EvasiveFighter',
                expect.objectContaining({ name: 'Scimitar', hitBonus: 9 }),
            );
            expect(rollD20).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(result.payload.description).toMatch(/no usable weapon attack/i);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    // PP48 legal-0 guard against over-correction: a legal hitBonus: 0 is finite —
    // it rides the validate-first guard untouched (never a refusal, never remapped).
    it('preserves a legal hitBonus: 0 — finite zero rides the guard', async () => {
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15); // 15+0=15 >= 11
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8 });

        const stats = makePlayerStats({
            attacks: [{ name: 'Scimitar', hitBonus: 0, damage: '1d6+3', damageType: 'Slashing', attackType: 'melee' }],
        });
        const result = await handle(makeAction(), stats, campaignName);

        expect(applyDamageToTarget).toHaveBeenCalled();
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', expect.objectContaining({
            bonus: 0,
            total: 15,
            hit: true,
        }), campaignName);
        expect(result.payload.description).toMatch(/15\+0=15 vs AC 11/);
    });

    // ── A13/A14 roll-tail residual faces (fixpass#1047 — no-fallback law) ───
    // The `rollResult?.total || 0` + `applyResult?.finalDamage || 0` tails are
    // DELETED: the dice-roller's null contract (unparseable formula ⇒ null) and
    // applyDamageToTarget's null refusal contract are no longer laundered into a
    // fabricated 0-damage outcome. The damage roll runs BEFORE the lastAttack
    // stamp (A13 roll-before-spend), so a corrupt formula refuses with ZERO writes.

    it('refuses a corrupt damage formula before ANY write — the fabricated 0-damage roll is gone, zero writes', async () => {
        // The dice-roller contract: an unparseable formula returns null ("junk
        // fails honestly to null" #945). The old `|| 0` tail fabricated
        // rawDamage 0 → applied 0, logged "total: 0" and claimed "0 Slashing
        // damage" in the popup — a roll that never happened. Strongest flip: the
        // exact scenario the fabrication launders now refuses with zero writes.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15); // 15+9=24 >= 11 — a confirmed hit reaches the roll
        rollExpression.mockReturnValue(null); // the corrupt-formula face
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            // A non-empty but UNPARSEABLE damage formula passes #1027's
            // resolveMeleeWeapon non-empty gate and reaches the roller as null.
            const stats = makePlayerStats({
                attacks: [{ name: 'Scimitar', hitBonus: 9, damage: 'not-a-dice-formula', damageType: 'Slashing', attackType: 'melee' }],
            });
            const result = await handle(makeAction(), stats, campaignName);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[concentrationBonusAttackHandler] Refusing — damage roll returned no valid result (unparseable damage formula):',
                'not-a-dice-formula',
                null,
            );
            // ZERO writes: the roll precedes the lastAttack stamp — nothing is stamped.
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            // No damage log row (the fabricated "total: 0" row is gone).
            expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ rollType: 'damage' }));
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'concentration_bonus_attack_refused',
            }));
            expect(result.type).toBe('popup');
            expect(result.payload.description).toMatch(/damage roll could not be resolved/i);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('preserves a legal 0 roll total — finite zero rides the roll guard (no over-correction)', async () => {
        // PP48 legal-0 guard: a legal total: 0 (e.g. '1d4-4' rolling a 4) is
        // finite — it rides the validate-first guard untouched, never a refusal.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        rollExpression.mockReturnValue({ total: 0, rolls: [4] });
        applyDamageToTarget.mockResolvedValue({ finalDamage: 0 });

        const stats = makePlayerStats({
            attacks: [{ name: 'Scimitar', hitBonus: 9, damage: '1d4-4', damageType: 'Slashing', attackType: 'melee' }],
        });
        const result = await handle(makeAction(), stats, campaignName);

        // The legal 0 rode through to applyDamage (not refused, not remapped).
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Thug 1', 0, ['Slashing'], { campaignName, characters: expect.any(Array), ignoreResistance: false, attackerName: 'EvasiveFighter' });
        expect(result.payload.description).toMatch(/HIT/);
    });

    it('refuses when applyDamageToTarget refuses (null) — the laundered 0-damage outcome is gone, no latch, no damage row', async () => {
        // applyDamageToTarget's null is its documented REFUSAL contract (entry
        // refusals + the fixpass#395 HP-leg stop). The old `|| 0` tail laundered
        // it into finalDamage 0 and the lane CONTINUED (damage row, ability_use,
        // latch) against the stop contract. Strongest flip: the refusal now stops
        // the lane — no latch spend, no damage/ability rows.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        applyDamageToTarget.mockResolvedValue(null); // the refusal-contract face
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[concentrationBonusAttackHandler] Refusing — applyDamageToTarget returned no damage result (its null is the documented refusal contract — no HP write, no hp_change):',
                'Thug 1',
                8, // the legal rawDamage that was rolled before the refusal
                null,
            );
            // No damage log row and no ability_use row — the lane stopped.
            expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ rollType: 'damage' }));
            expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ type: 'ability_use' }));
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'concentration_bonus_attack_refused',
            }));
            // No latch spend — the once-per-turn latch is NOT stamped on refusal.
            expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', expect.anything(), campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toMatch(/damage could not be applied/i);
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('preserves a legal 0 finalDamage (immunity/absorb) — finite zero rides the apply guard', async () => {
        // PP48 legal-0 guard on the apply tail: a legal finalDamage: 0 (target
        // immune / fully absorbed) is finite — it rides through, never a refusal.
        getCombatContext.mockResolvedValue(csWithConcentration('Telekinesis'));
        getTargetFromAttacker.mockReturnValue({ name: 'Thug 1', ac: 11, currentHp: 32, maxHp: 32 });
        rollD20.mockReturnValue(15);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 0 });

        const result = await handle(makeAction(), makePlayerStats(), campaignName);

        expect(result.payload.description).toMatch(/HIT/);
        // The damage row still logs (a real roll happened), with finalDamage 0.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            rollType: 'damage',
            finalDamage: 0,
        }));
        // Zero damage applied — no hostile-action invisibility break.
        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
        // Not a refusal — the latch stamps (the attack resolved, damage was 0).
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', '_Telekinetic_Master_attack_usedRound', { round: 1, activeCreature: 'EvasiveFighter' }, campaignName);
    });
});
