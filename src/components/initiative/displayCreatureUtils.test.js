// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:29:01
// Behavioral coverage for displayCreatureUtils.js:
//  1. buildRuntimeConditions — maps the runtime activeConditions bucket to
//     badge rows, merging activeConditionMeta dc/ability and combatSummary-row
//     labels; crash-proof against malformed rows (2026-11-10 GB incident: one
//     object entry — key.charAt is not a function — froze the ENTIRE
//     Initiative view to zero cards in every tab; the label path now defends
//     via String(), so a stray entry renders a sanitized label and the board
//     keeps rendering).
//  2. buildPlayerDisplayFields hpPending settle gate (2026-11-16 XB) — while
//     BOTH the runtime hitPoints bucket and the roster character's own
//     hitPoints are absent (an SSE-replayed board paints before the
//     rules-engine enrichment resolves) the `?? 0` fallback is fabricated, so
//     the row is flagged hpPending and CreatureHp can disable the HP input
//     instead of showing a misleading live 0. Data-derived flip, never a
//     timer. Adjacent coverage lives elsewhere and is NOT duplicated here:
//     CreatureHp.test.jsx owns the component's consumption of the flag, and
//     createCreatureHandlers.hp-zero-fresh-bucket.test.js owns the
//     fresh-bucket AT-MAX face of resolvePlayerHpTruth ({hitPoints:max}, no
//     currentHitPoints → hpPending false).
//  3. buildPlayerDisplayFields warding-bond AC fold (fixpass#739) — the
//     initiative card's AC display mirrors getWardingBondAcBonus
//     (loggedDiceRollUtils.js) exactly: MAX single-bond acBonus (owner
//     ruling 2026-12-18, gated addendum 11: "They do not sum or take
//     first. The highest AC is used from any single warding bond."), truthy
//     gate preserved (zero/caster-side shapes stay hidden), negatives
//     compare honestly. Was: first-truthy .find (display/roll divergence).
//     The shield-of-faith flat +2 fold (parity: getShieldOfFaithAcBonus is
//     also a flat 2) composes ADDITIVELY on top of the bond MAX.
//  4. buildDisplayCreature CLA-360 lookup lane — a (Second Turn) twin row
//     resolves its runtime state (conditions, HP) against holderName, never
//     the phantom suffixed key: the display face of the same holder law the
//     effect-adder and save-handler lanes pin on the write side.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
}));

import { buildRuntimeConditions, buildDisplayCreature, buildPlayerDisplayFields } from './displayCreatureUtils.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

const LOOKUP = 'ElderPaladin';

function stubRuntime(buckets) {
    getRuntimeValue.mockImplementation((name, key) => buckets[key] ?? null);
}

beforeEach(() => {
    getRuntimeValue.mockReset();
});

describe('buildRuntimeConditions — well-formed rows', () => {
    it('maps bare string keys to capitalized labels with stable ids; speed_zero keeps its special label', () => {
        stubRuntime({ activeConditions: ['poisoned', 'prone', 'speed_zero'] });
        const result = buildRuntimeConditions({ name: LOOKUP }, LOOKUP);
        expect(result).toEqual([
            { id: 'runtime-poisoned-0', key: 'poisoned', label: 'Poisoned', dc: 0, ability: 'con' },
            { id: 'runtime-prone-1', key: 'prone', label: 'Prone', dc: 0, ability: 'con' },
            { id: 'runtime-speed_zero-2', key: 'speed_zero', label: 'Speed 0', dc: 0, ability: 'con' },
        ]);
    });

    it('meta dc/ability rides the row; a matching combatSummary condition supplies label/dc/ability; meta wins dc/ability when both answer', () => {
        stubRuntime({
            activeConditions: ['poisoned', 'frightened', 'blinded'],
            activeConditionMeta: { poisoned: { dc: 13, ability: 'con' }, blinded: { dc: 15, ability: 'dex' } },
        });
        const creature = {
            name: LOOKUP,
            conditions: [
                { key: 'FRIGHTENED', label: 'Frightened (source)', dc: 11, ability: 'wis' },
                { key: 'blinded', label: 'Blinded (source)', dc: 12, ability: 'con' },
            ],
        };
        const [poisoned, frightened, blinded] = buildRuntimeConditions(creature, LOOKUP);
        expect(poisoned).toMatchObject({ label: 'Poisoned', dc: 13, ability: 'con' });
        expect(frightened).toMatchObject({ label: 'Frightened (source)', dc: 11, ability: 'wis' });
        // Both sources present: the label always comes from combatSummary
        // (meta never supplies one); dc/ability resolve meta-first (?? chain).
        expect(blinded).toMatchObject({ label: 'Blinded (source)', dc: 15, ability: 'dex' });
    });
});

describe('buildRuntimeConditions — malformed rows (crash-proof face)', () => {
    it('renders sanitized labels for non-string entries (number, object) and keeps mapping the rest', () => {
        stubRuntime({ activeConditions: ['poisoned', 7, { key: 'x', name: 'Prone' }, 'stunned'] });
        let result;
        expect(() => { result = buildRuntimeConditions({ name: LOOKUP }, LOOKUP); }).not.toThrow();
        expect(result).toHaveLength(4);
        expect(result[0].label).toBe('Poisoned');
        expect(result[1].label).toBe('7');
        // The GB incident entry: a sanitized non-empty string, never a crash.
        expect(typeof result[2].label).toBe('string');
        expect(result[2].label.length).toBeGreaterThan(0);
        expect(result[3].label).toBe('Stunned');
    });

    it('treats a non-array activeConditions value as empty (never throws)', () => {
        stubRuntime({ activeConditions: { 0: 'poisoned' } });
        expect(buildRuntimeConditions({ name: LOOKUP }, LOOKUP)).toEqual([]);
    });
});

describe('buildDisplayCreature — CLA-360 holderName lookup lane', () => {
    it('a (Second Turn) twin resolves conditions and HP against its HOLDER\'s bucket; the phantom suffixed key reads nothing', () => {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name !== 'Alice') return null; // the phantom '(Second Turn)' key holds nothing
            if (key === 'activeConditions') return ['poisoned'];
            if (key === 'hitPoints') return 12;
            return null;
        });
        const twin = buildDisplayCreature(
            { name: 'Alice (Second Turn)', type: 'player', secondTurn: true, holderName: 'Alice', currentHp: 1, maxHp: 1 },
            [],
        );
        expect(twin.conditions.map((c) => c.label)).toEqual(['Poisoned']);
        // The holder's bucket beats the row's stale 1/1 placeholder.
        expect(twin).toMatchObject({ maxHp: 12, currentHp: 12, hpPending: false });
    });
});

describe('buildPlayerDisplayFields — hpPending fresh-mount settle flag', () => {
    const row = { name: LOOKUP, type: 'player' };

    it('pending while neither the runtime hitPoints bucket nor roster stats carry a max', () => {
        stubRuntime({});
        const fields = buildPlayerDisplayFields(row, LOOKUP, []);
        // The fabricated 0 fallback still rides the object — the gate consumes
        // the flag, not the number.
        expect(fields).toMatchObject({ currentHp: 0, maxHp: 0, hpPending: true });
    });

    it('settles when the roster character arrives with its own hitPoints', () => {
        stubRuntime({});
        const characters = [{ name: LOOKUP, hitPoints: 143 }];
        const fields = buildPlayerDisplayFields(row, LOOKUP, characters);
        expect(fields).toMatchObject({ currentHp: 143, maxHp: 143, hpPending: false });
    });

    it('settles on the runtime bucket — the currentHitPoints mirror flows, and a 0-valued max is data, not a gap', () => {
        // Mirror-distinct values: currentHp must come from currentHitPoints (15),
        // not the bucket max (20). The 1/1 creation-bake placeholder (pitfall 37)
        // is the same lane with equal values.
        stubRuntime({ hitPoints: 20, currentHitPoints: 15 });
        expect(buildPlayerDisplayFields(row, LOOKUP, [])).toMatchObject({ currentHp: 15, maxHp: 20, hpPending: false });
        // A baked 0 max settles enabled with an honest 0/0 — the gate tests
        // `== null`, never falsy.
        stubRuntime({ hitPoints: 0 });
        expect(buildPlayerDisplayFields(row, LOOKUP, [])).toMatchObject({ currentHp: 0, maxHp: 0, hpPending: false });
    });

    it('buildDisplayCreature stamps hpPending only on player rows — monster rows ride their own HP', () => {
        stubRuntime({});
        const goblin = buildDisplayCreature({ name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 7 }, []);
        expect(goblin.hpPending).toBeUndefined();
        expect(goblin.currentHp).toBe(5);
        const pc = buildDisplayCreature(row, []);
        expect(pc.hpPending).toBe(true);
    });
});

describe('buildPlayerDisplayFields — warding bond AC fold (MAX single bond)', () => {
    const row = { name: LOOKUP, type: 'player' };
    const characters = [{ name: LOOKUP, computedStats: { armorClass: 16 } }];

    // fixpass#739 (owner ruling 2026-12-18, gated addendum 11, verbatim):
    // "They do not sum or take first. The highest AC is used from any single
    // warding bond." The card's AC display mirrors getWardingBondAcBonus
    // (loggedDiceRollUtils.js) exactly — MAX single bond, truthy gate
    // preserved, Number||0 coercion per row, negatives compare honestly.
    it('takes the HIGHEST single bond across concurrent bonds (MAX — not first, not sum, not last)', () => {
        // Three bonds with the max in the MIDDLE: first=18, sum=23, last=17 —
        // a first/sum/last reader returns those instead of the ruling's 20.
        stubRuntime({
            activeBuffs: [
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 2, sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 4, sourceCharacter: 'Elder_Paladin' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 1, sourceCharacter: 'Wizard' },
            ],
        });
        expect(buildPlayerDisplayFields(row, LOOKUP, characters).ac).toBe(20);
    });

    it('negative bonds compare honestly: the highest of {-2, -1} is -1 → AC 15', () => {
        stubRuntime({
            activeBuffs: [
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: -2, sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: -1, sourceCharacter: 'Elder_Paladin' },
            ],
        });
        expect(buildPlayerDisplayFields(row, LOOKUP, characters).ac).toBe(15);
    });

    it('folds nothing from a saveBonus-less bond, a zero acBonus, or a non-array bucket', () => {
        // Caster-side bond shape (wardingBondHandler stamps acBonus only on
        // the target) and a dialled 0 both stay hidden — the truthy gate.
        stubRuntime({
            activeBuffs: [
                { effect: 'warding_bond', sourceCharacter: 'Divine_Cleric', bondTarget: LOOKUP },
                { effect: 'warding_bond', acBonus: 0, sourceCharacter: 'Elder_Paladin' },
            ],
        });
        expect(buildPlayerDisplayFields(row, LOOKUP, characters).ac).toBe(16);
        // Non-array bucket never throws (defensive shape guard).
        stubRuntime({ activeBuffs: 'nonsense' });
        expect(buildPlayerDisplayFields(row, LOOKUP, characters).ac).toBe(16);
    });
});

describe('buildPlayerDisplayFields — shield of faith fold', () => {
    const row = { name: LOOKUP, type: 'player' };
    const characters = [{ name: LOOKUP, computedStats: { armorClass: 16 } }];

    it('folds the spell\'s flat +2 additively on top of the warding-bond MAX (16 + 2 + 4 = 22)', () => {
        // Shield of Faith is a flat +2 on BOTH lanes — the display fold here
        // mirrors getShieldOfFaithAcBonus (loggedDiceRollUtils.js:55-58, also
        // a flat 2) — and the two folds compose additively, never replacing.
        stubRuntime({
            activeBuffs: [
                { name: 'Shield of Faith', effect: 'shield_of_faith', sourceCharacter: 'Divine_Cleric' },
                { name: 'Warding Bond', effect: 'warding_bond', acBonus: 4, sourceCharacter: 'Elder_Paladin' },
            ],
        });
        expect(buildPlayerDisplayFields(row, LOOKUP, characters).ac).toBe(22);
    });
});
