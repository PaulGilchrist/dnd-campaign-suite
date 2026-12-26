// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SP-112 lane: owns ONLY the spell/weapon DISCRIMINATOR of buildWeaponHitBonusesStep —
// isSpellAttackContext (attackRollBonuses.js; early-return at the top of the
// buildWeaponHitBonusesStep handler):
// ctx.autoDamageSchool || attack.weaponType==='spell' || attack.attackType==='spell' ||
// attack.school || attack.isWeaponAttack===false; true ⇒ { data: pass-through } BEFORE
// collectWeaponHitBonuses / getCurrentCombatRound / any store read / roll / stamp / log.
// The bug: a Spiritual Weapon SPELL attack collected the weapon-only Divine Strike rider
// (stray "+2d8 [radiant]" on force damage) and opened the damage-type modal.
//
// Rider-family split (#1022/#1023/#1024/#936 census):
//   attackRollDamageSteps-automationBonuses.test.js — CANON for this same step
//     (steps[11]): both-trigger acceptance, oncePerTurn same-round skip, uses-depleted,
//     option-skip, upgraded-suppress, ' or ' modal-on-weapon fire, usedRound stamp CALL
//     bytes, condition — never re-driven here (modal CANON = the "'radiant or
//     necrotic' opens damageTypeChoice modal" test, stamp CANON = the oncePerTurn
//     stamps arm, in that file).
//   attackRollDamageSteps-weaponHitBonuses.test.js — positive-option legs.
//   attackRollBonuses-lunarForm.test.js — round-re-arm falsifier (only lane with
//     storedRound !== round); this file never pins round bytes, only spell/weapon routing.
//   brutalStrike #1022 / celestial #1023 — their own rider lanes.
// Spell gate legs here are this file's UNIQUE ownership (cited by the siblings).
//
// Fixture note: the Divine Strike rider is a synthetic loader-shaped stand-in — the disk
// classes.json 'Divine Strike' rows are prose-only (no automation array to weld bytes to)
// and the real options/' or ' modal shape is CANON in the fold; single damage type here
// keeps the append lane modal-free. oncePerTurn stays so the usedRound gate read and the
// spell-leg "no _Divine_Strike_usedRound stamp possible" pins are live behavior.
//
// CANON strict fakes (#2205, mirroring lunarForm/cla048): getRuntimeValue/setRuntimeValue/
// getCurrentCombatRound/rollExpression are argument-keyed STATEFUL fakes that THROW on
// unknown owner/key/campaign/expression — a stray stamp, decoy roll (near-miss 4d6 or
// passives-scope 1d12), or clock write detonates the handler itself, replacing filter-style
// negatives. Arity verified against the real signatures (useRuntimeState.js):
// setRuntimeValue is (owner,key,value,campaign) so writes are campaign-policed;
// getRuntimeValue is (owner,key) only — the step's 3rd campaignName arg
// (weaponHitChoiceSkips / weaponHitBonusSpent reads) is ignored by
// production, so reads police owner/key and the call bytes pin all three observed args as
// documentation of that quirk. Never-called collaborators (evaluateAutoExpression,
// getActiveBuffs, resolveDiceExpression) are throw-on-call fakes. No wall-clock (#app);
// full-object pins (#1007); RNG stubbed exact (#872); kill-matrix decoys co-located at
// actions[0] + passives so find()/[0]/passives-scope mutants die (#948); honest titles.
//
// old->new map: old t1 (armed+unarmed fire legs) + old t3 (#948 near-miss falsifier) →
// consolidated into t1 — the near-miss 'spell_attack_hit' rider now sits BEFORE the live
// rider in the shared fixture (positional decoy) and a passives-scope decoy joined; t1
// gained exact gate-read call bytes (old t1 left the option/usedRound reads unpoliced).
// Old t2 (five isolated spell-flag legs) kept as t2, strengthened with zero-READ pins
// (possible only under the strict keyed store). Stamp/modal/round-bytes shed to fold +
// lunar cites above. 3 tests → 2.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildWeaponHitBonusesStep } from './attackRollBonuses.js';

vi.mock('../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));
vi.mock('../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => {
        throw new Error('spellDiscriminator lane must not evaluate auto-expressions — dice-only rider');
    }),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(() => {
        throw new Error('spellDiscriminator lane must not read buffs — buff riders are sibling-owned');
    }),
}));
vi.mock('../automation/automationExpressions.js', () => ({
    resolveDiceExpression: vi.fn(() => {
        throw new Error('spellDiscriminator lane passes raw damageExpression to rollExpression — no token resolution');
    }),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}));

import { rollExpression } from '../../dice/diceRoller.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const OWNER = 'Divine_Cleric';
const CAMPAIGN = 'test-campaign';

// The weapon-only rider under discrimination (synthetic; see header fixture note).
const divineStrike = {
    name: 'Divine Strike',
    type: 'damage_bonus',
    trigger: 'weapon_attack_hit',
    damageExpression: '2d8',
    damageType: 'Radiant',
    oncePerTurn: true,
};

// Positional decoy (#948): 'spell_attack_hit' near-misses the collected
// 'weapon_attack_hit' by shape and carries a spell flavour + distinguishable
// 4d6 [force]. Sits at actions[0] so find()/[0] selection mutants either roll
// '4d6' (strict dice fake detonates) or append wrong bytes.
const spellFlavoured = {
    name: 'Spiritual Blessing',
    type: 'damage_bonus',
    trigger: 'spell_attack_hit',
    damageExpression: '4d6',
    damageType: 'Force',
};

// Passives-scope decoy: collectWeaponHitBonuses scans ACTIONS only. A mutant
// unioning passives detonates on this rider's unlisted option-key read or '1d12' roll.
const passiveDecoy = {
    name: 'Passive-Only Rider',
    type: 'damage_bonus',
    trigger: 'weapon_attack_hit',
    damageExpression: '1d12',
    damageType: 'Thunder',
};

// The ONLY store keys this step's whb path may touch: the option read
// (weaponHitChoiceSkips, fires even option-free) and the oncePerTurn latch read
// (weaponHitBonusSpent). Anything else — stamps on spell legs, other riders' keys — throws.
const STORE_KEYS = ['_Divine_Strike_option', '_Divine_Strike_usedRound'];

let store; // key → value; re-initialized every leg (leak-free)

function makeCtx(overrides = {}) {
    return {
        campaignName: CAMPAIGN,
        playerStats: {
            name: OWNER,
            automation: { actions: [spellFlavoured, divineStrike], passives: [passiveDecoy] },
        },
        attack: { name: 'Mace', weaponType: 'weapon', damageType: 'Bludgeoning' },
        formula: '1d8 + 3',
        total: 7,
        rolls: [4],
        ...overrides,
    };
}

function resetSeam() {
    vi.clearAllMocks();
    store = Object.create(null);

    // Strict dice: only the live rider's '2d8' is rollable; a decoy expression
    // reaching the dice means a selection/scope mutant.
    rollExpression.mockImplementation((expr) => {
        if (expr !== '2d8') {
            throw new Error(`spellDiscriminator lane may roll only '2d8', got "${expr}" — decoy riders must never collect`);
        }
        return { total: 8, rolls: [5, 3], modifier: 0 };
    });
    // Real arity is (owner, key) — the step's 3rd campaignName arg is ignored by
    // production, so reads police owner/key only (quirk documented in call bytes).
    getRuntimeValue.mockImplementation((owner, key) => {
        if (owner !== OWNER) throw new Error(`spellDiscriminator read unknown owner "${owner}"`);
        if (!STORE_KEYS.includes(key)) throw new Error(`spellDiscriminator read unknown key "${key}"`);
        return key in store ? store[key] : null;
    });
    // Real arity is (owner, key, value, campaign) — writes are campaign-policed.
    setRuntimeValue.mockImplementation((owner, key, value, campaign) => {
        if (owner !== OWNER) throw new Error(`spellDiscriminator stamped unknown owner "${owner}"`);
        if (!STORE_KEYS.includes(key)) throw new Error(`spellDiscriminator stamped unknown key "${key}" — spell legs must stamp no '_Divine_Strike_usedRound'`);
        if (campaign !== CAMPAIGN) throw new Error(`spellDiscriminator stamped campaign "${campaign}" — expected "${CAMPAIGN}"`);
        store[key] = value;
    });
    getCurrentCombatRound.mockImplementation((campaign) => {
        if (campaign !== CAMPAIGN) throw new Error(`spellDiscriminator read round for campaign "${campaign}"`);
        return 1;
    });
}

describe('SP-112: weaponHitBonuses spell/weapon discriminator (isSpellAttackContext)', () => {
    let step;

    beforeEach(() => {
        step = buildWeaponHitBonusesStep();
        resetSeam();
    });

    it('fires the rider with exact appended bytes on WEAPON legs — armed mace and unarmed strike — with near-miss and passives decoys co-located (#903/#932/#948)', async () => {
        // Hand-derived once (#815): mock roll = {total:8, rolls:[5,3]};
        // append = ' + 2d8 [radiant]' (damageType lowercased). The unarmed leg
        // falsifies a positive-weaponType gate (only spell FLAGS gate).
        const legs = [
            { label: 'mace', ctx: makeCtx(), expected: { formula: '1d8 + 3 + 2d8 [radiant]', total: 15, rolls: [4, 5, 3] } },
            { label: 'unarmed', ctx: makeCtx({ attack: { name: 'Unarmed Strike', weaponType: 'unarmed', damageType: 'Bludgeoning' }, formula: '1d4 + 5', total: 8, rolls: [3] }), expected: { formula: '1d4 + 5 + 2d8 [radiant]', total: 16, rolls: [3, 5, 3] } },
        ];
        for (const { label, ctx, expected } of legs) {
            resetSeam();
            const result = await step.handler(ctx);
            // Full-object pin (#1007): no modal key; the near-miss 4d6 [force] and the
            // passives 1d12 bytes never rode into the output.
            expect(result, label).toEqual({ data: expected });

            // Both gate reads, in order, exact bytes. The 3rd arg is passed by the step
            // but ignored by the real 2-param getRuntimeValue (quirk pinned as observed
            // bytes, not as campaign isolation).
            expect(getRuntimeValue, label).toHaveBeenCalledTimes(2);
            expect(getRuntimeValue, label).toHaveBeenNthCalledWith(1, OWNER, '_Divine_Strike_option', CAMPAIGN);
            expect(getRuntimeValue, label).toHaveBeenNthCalledWith(2, OWNER, '_Divine_Strike_usedRound', CAMPAIGN);

            // The rider rolls exactly once, on its own expression (#786). usedRound
            // stamp-call bytes are fold CANON (automationBonuses oncePerTurn stamps arm) — the
            // strict stateful store proves here the ONLY write that happened is it.
            expect(rollExpression, label).toHaveBeenCalledTimes(1);
            expect(rollExpression, label).toHaveBeenCalledWith('2d8');
            expect(store, label).toEqual({ _Divine_Strike_usedRound: { round: 1, activeCreature: OWNER } });

            // This step never logs — weapon riders' log lane lives elsewhere.
            expect(addEntry, label).not.toHaveBeenCalled();
        }
    });

    it('routes a SPELL attack to exact pass-through bytes via each of its five flags, in isolation — zero dice, zero store, zero round, zero log', async () => {
        const spellAttack = { name: 'Spiritual Weapon', damageType: 'Force' };
        const base = { formula: '1d8 + 3', total: 7, rolls: [4] };
        const variants = [
            { label: 'ctx.autoDamageSchool', ctx: { autoDamageSchool: 'Evocation', attack: spellAttack } },
            { label: 'attack.attackType spell', ctx: { attack: { ...spellAttack, attackType: 'spell' } } },
            { label: 'attack.weaponType spell', ctx: { attack: { ...spellAttack, weaponType: 'spell' } } },
            { label: 'attack.school', ctx: { attack: { ...spellAttack, school: 'Evocation' } } },
            { label: 'attack.isWeaponAttack false', ctx: { attack: { ...spellAttack, isWeaponAttack: false } } },
        ];
        for (const { label, ctx } of variants) {
            resetSeam();
            const result = await step.handler(makeCtx(ctx));
            // No rider appended, no modal opened — byte-exact pass-through even though
            // the armed Divine Strike rider sits right there in actions.
            expect(result, label).toEqual({ data: base });
            // Discriminated BEFORE any collection/round/store work: the gate short-
            // circuits at the top of the step handler, so not even the option READ fires —
            // zero dice, zero reads, zero stamps (no '_Divine_Strike_usedRound'
            // possible), zero round fetches, zero logs.
            expect(rollExpression, label).not.toHaveBeenCalled();
            expect(getRuntimeValue, label).not.toHaveBeenCalled();
            expect(setRuntimeValue, label).not.toHaveBeenCalled();
            expect(getCurrentCombatRound, label).not.toHaveBeenCalled();
            expect(addEntry, label).not.toHaveBeenCalled();
        }
    });
});
