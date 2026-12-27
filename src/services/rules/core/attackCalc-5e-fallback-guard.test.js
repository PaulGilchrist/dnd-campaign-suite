// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:43:37
// F20 (fixpass#965, Class A — no-fallback law B5-13): the 5e fallback
// unarmed lane's Strength read. The former bare `strength?.bonus || 0`
// (getAttacks, attacks.length === 0 lane) fabricated a plausible +0 row on
// an absent/corrupt Strength row — absent row, undefined/NaN bonus, or a
// junk string all flowed into buildFallbackUnarmedAttacks as 0 or passed
// junk through (`1d4abc` + a string hitBonus). The landed guard validates
// the bonus BEFORE building the row: the honest contract is an ability row
// carrying a FINITE NUMERIC bonus (abilityCalc.js:22 producer contract:
// Math.floor((totalScore - 10) / 2) — always number), checked with the
// NON-COERCING Number.isFinite — Number()/`|| 0` would launder
// null/''/[]/false to 0, the exact silent-fallback hole this face exists to
// close (the MA-die faces' Number-normalization rides their `> 0` floor,
// which happens to refuse those shapes; the bonus lane has no floor, so the
// raw isFinite check is the strictest form here — a numeric string is
// corrupt, not recoverable: the producer never emits one). On
// absent/corrupt: loud console.error + ZERO fallback rows (the #1243/#950
// family idiom — the same refusal shape pushMartialArtsBenefits landed in
// fixpass#950/#953). Latent face: the producer always emits the row
// (disk-unreachable today) — the guard is the family law, not a
// reachability bet.
//
// Lane mocks: ZERO — the no-weapon Fighter path touches no runtime/SSE seam
// (buildRangedAttacks :292 / buildThrownShortSwordAttacks :354 /
// buildMeleeAttacks :530 all early-return on the empty loadout; the F17
// Face 1 gate pin already proves the empty-loadout console.error count is
// exactly the guard's own). Mirrors attackCalc-5e-martial-arts-gate.test.js
// 's zero-mock surface.
//
// 2024 twin state (report-only): attackCalc2024.js:805-808 keeps the SAME
// unguarded `str?.bonus || 0` shape in its fallback lane — family-extension
// candidate, out of fixpass#965's fence (reported, not fixed here).
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc.js';

// Producer-contract rows (abilityCalc.js:22 — bonus is always a number).
const DEX = { name: 'Dexterity', bonus: 2 };
const WIS = { name: 'Wisdom', bonus: 1 };

// Weapon catalog for the mirror-face test only (fixture shape copied from
// the sibling lane owner, attackCalc-5e-martial-arts-gate.test.js).
const CLUB = { name: 'Club', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Light', 'Monk'] };

// No weapons equipped → the attacks.length === 0 fallback lane is the only
// row builder that runs. Fighter: the MA gate never opens (canUseMartialArts
// reads class + equipment only), so the MA block stays out of the way.
// PB at lv5 = floor((5-1)/4+2) = 3.
const char = (abilities, over = {}) => ({
    name: 'Guard',
    level: 5,
    proficiency: 3, // THEME 2.5 unification: trunk PB (level 5 → 3)
    abilities,
    inventory: { equipped: [] },
    class: { name: 'Fighter', fightingStyles: [] },
    activeBuffs: [],
    ...over,
});

const F20_REFUSAL = [
    'Strength row missing',
    'refusing the fallback unarmed rows',
    'F20',
];

// The corrupt vocabulary of the former `|| 0` face — every row here built a
// junk-or-fabricated fallback row pre-guard: `1d4+0` from a fabricated 0
// (undefined/null/NaN/'') and `1d4abc` + a STRING hitBonus from the junk
// passthrough. '3' and Infinity join the table on the strict contract: the
// producer never emits them, so a string/Infinity bonus is corrupt, not
// recoverable data (Number('3') would launder it; Number.isFinite refuses).
const CORRUPT_ROWS = [
    { label: 'bonus undefined', row: { name: 'Strength', bonus: undefined } },
    { label: 'bonus key absent', row: { name: 'Strength' } },
    { label: 'bonus null (Number()/|| would launder to 0)', row: { name: 'Strength', bonus: null } },
    { label: 'bonus empty string (Number() launders to 0)', row: { name: 'Strength', bonus: '' } },
    { label: 'bonus NaN (|| 0 fabricated 0)', row: { name: 'Strength', bonus: NaN } },
    { label: 'bonus Infinity (|| passed it through)', row: { name: 'Strength', bonus: Infinity } },
    { label: 'bonus non-numeric string (junk passthrough)', row: { name: 'Strength', bonus: 'abc' } },
    { label: 'numeric string (corrupt, not recoverable)', row: { name: 'Strength', bonus: '3' } },
];

// ---------------------------------------------------------------------------
// Refusal faces — zero fabricated rows + exactly ONE loud refusal (the
// family count convention: inline consumer validation, no getter hop —
// attackCalc-5e-martial-arts-gate.test.js's count pins).
// ---------------------------------------------------------------------------

describe('F20 fallback Strength guard — absent/corrupt faces refuse loudly (Class A)', () => {
    it('absent Strength row → zero rows + one loud refusal', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks([], [], char([DEX]));

        // The former `strength?.bonus || 0` fabricated `1d4+0` here...
        expect(result).toHaveLength(0);
        expect(errSpy).toHaveBeenCalledTimes(1);
        const log = String(errSpy.mock.calls[0][0]);
        for (const face of F20_REFUSAL) expect(log).toContain(face);
        errSpy.mockRestore();
    });

    it.each(CORRUPT_ROWS)('corrupt Strength row ($label) → zero rows + one loud refusal', ({ row }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks([], [], char([row, DEX]));

        expect(result).toHaveLength(0);
        expect(errSpy).toHaveBeenCalledTimes(1);
        const log = String(errSpy.mock.calls[0][0]);
        for (const face of F20_REFUSAL) expect(log).toContain(face);
        errSpy.mockRestore();
    });

    it('Two-Weapon Fighting refuses the WHOLE fallback lane (Action + Bonus Action)', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks([], [], char([DEX], {
            class: { name: 'Fighter', fightingStyles: ['Two-Weapon Fighting'] },
        }));

        // The former face built TWO fabricated rows here (Action + Bonus
        // Action) — the refusal covers the whole builder call, not just the
        // Action row, and still logs exactly once.
        expect(result).toHaveLength(0);
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('F20');
        errSpy.mockRestore();
    });

    it('refusal does not leak past the lane — Starry Form still appends', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks([], [], char([DEX, WIS], {
            activeBuffs: [{ name: 'Starry Form', constellation: 'Archer' }],
        }));

        // The guard refuses ONLY the fallback lane; the Archer append after
        // it is untouched (lv5 → 1d8, WIS +1). One loud refusal total.
        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Starry Form: Luminous Arrow');
        expect(result[0].damage).toBe('1d8+1');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('F20');
        errSpy.mockRestore();
    });
});

// ---------------------------------------------------------------------------
// Regression — valid Strength rows build byte-intact through the guard
// (behavior-neutral), and a LEGITIMATE +0 is real data, not corruption: the
// guard checks FINITE, never truthy (the falsifier a naive `!bonus` guard
// would fail — `0 || 0` was already fine under the old shape). Plus the
// MIRROR face: corrupt STR with a weapon equipped must never reach the
// guard at all — the refusal fires ONLY when the fallback lane is about to
// consume the Strength row, never on a healthy weapon lane.
// ---------------------------------------------------------------------------

describe('F20 fallback Strength guard — valid rows byte-intact (behavior-neutral)', () => {
    it.each([
        { label: '+3', bonus: 3, damage: '1d4+3', hitBonus: 6 },
        { label: '0 (legitimate zero)', bonus: 0, damage: '1d4+0', hitBonus: 3 },
        { label: '-1', bonus: -1, damage: '1d4-1', hitBonus: 2 },
    ])('Strength $label → fallback row bytes intact, zero console.error', ({ bonus, damage, hitBonus }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const result = getAttacks([], [], char([{ name: 'Strength', bonus }, DEX]));

        expect(result).toHaveLength(1);
        const row = result[0];
        expect(row.name).toBe('Unarmed Strike');
        expect(row.damage).toBe(damage);
        expect(row.damageFormula).toBe(`Damage Formula = Unarmed Strike (1d4) + Strength Bonus (${bonus})`);
        expect(row.hitBonus).toBe(hitBonus);
        expect(row.hitBonusFormula).toBe(`To Hit Bonus Formula = Strength Bonus (${bonus}) + Proficiency (3)`);
        expect(row.range).toBe(5);
        expect(row.weaponType).toBe('unarmed');
        expect(row.type).toBe('Action');
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it('corrupt STR never reaches the guard when the lane is unreachable — Club equipped, zero console.error', () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        // Mirror face of the lane-scope contract: the guard lives inside the
        // attacks.length === 0 lane. A hoisted or getter-level validation
        // regression would log F20 here for a healthy weapon-lane character;
        // the refusal belongs ONLY to the fallback lane that consumes STR.
        const result = getAttacks([CLUB], [], char([{ name: 'Strength', bonus: 'abc' }, DEX], {
            inventory: { equipped: ['Club'] },
        }));

        expect(result).toHaveLength(1);
        expect(result[0].name).toBe('Club');
        expect(errSpy).not.toHaveBeenCalled();
        errSpy.mockRestore();
    });
});