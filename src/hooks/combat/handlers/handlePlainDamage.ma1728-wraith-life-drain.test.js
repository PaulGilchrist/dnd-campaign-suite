// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// MA-1728: Wraith "Life Drain" HP-max-drain rider — wraith-row twin of the
// MA-1489 Specter lane. MA-1728 authored hit_hp_max_reduce:{equal_to:"damage"}
// on wraith.actions[0] (previously byte-inert, key ABSENT), arming the LIVE
// attack-hit-path drain seam (parseHitHpMaxReduce → buildHitConditionClause
// .hpMaxReduce → handlePlainDamage.maybeApplyHitClause → applyHitHpMaxReduce
// → hpMaxReduceService.applyHpMaxReduce) on THIS row.
// THIS FILE OWNS ONLY THE WRAITH-ROW DATA CONTRACT (disk fingerprint + key
// placement + parser arm + sibling-row inertness). Everything downstream is
// cite-skipped, never re-pinned here: the live HIT-lane consumer behavior
// (maxHp drop, currentHp clamp, te ledger, grant log, NO clock, *HitPoints
// variants, accumulation, PC routing, death clamp, zero state, W22=A) lives
// in handlePlainDamage.ma1489-life-drain.test.js — the wraith row yields a
// BYTE-IDENTICAL clause to the specter row (same name/rider/no conditions),
// so a wraith live run is a same-path duplicate; the shared drain core is
// unit-covered by the MA-1547 save-path suite; parser positive/negative
// truth tables by MonsterCardHelpers.ma1645-nightbringer-bite-drain.test.js
// (:56-65) and the specter clause shape at :90; secondary-pool scoping +
// attacker regain by MA-1645; the Create Specter summon lane by
// monsterSummon.test.js (MA-1729).
import { describe, it, expect } from 'vitest';
import { parseHitHpMaxReduce } from '../../../components/encounter/MonsterCardHelpers.js';
import monsters from '../../../../public/data/monsters.json';

const WRAITH = monsters.find(m => m.index === 'wraith');
const LIFE_DRAIN = WRAITH.actions[0];
const CREATE_SPECTER = WRAITH.actions[1];

describe('MA-1728 Wraith Life Drain hp_max_reduce row contract', () => {
    it('pins wraith.actions[0] verbatim (rider armed, key placement pinned); Create Specter sibling stays rider-free', () => {
        // BY-name disk lock for the wraith row only (#387), verbatim full-row
        // toEqual fetched from public/data/monsters.json — key order is not
        // covered by toEqual, pinned below (MA-1718 wight precedent).
        expect(LIFE_DRAIN).toEqual({
            name: 'Life Drain',
            description: 'Melee Attack Roll: +6, reach 5 ft. Hit: 21 (4d8 + 3) Necrotic damage. If the target is a creature, its Hit Point maximum decreases by an amount equal to the damage taken.',
            attack_bonus: 6,
            reach: '5 ft.',
            damage_dice_primary: '4d8 + 3',
            damage_type_primary: 'Necrotic',
            hit_hp_max_reduce: { equal_to: 'damage' },
        });
        const keys = Object.keys(LIFE_DRAIN);
        expect(keys.indexOf('hit_hp_max_reduce')).toBe(keys.indexOf('damage_type_primary') + 1);

        // Parser arm on THIS row — the MA-1728 data change's first link.
        // Positive/negative truth tables are owned by MonsterCardHelpers
        // .ma1645-nightbringer-bite-drain (:56-65); not re-litigated here.
        expect(parseHitHpMaxReduce(LIFE_DRAIN)).toEqual({ equalTo: 'damage' });

        // Per-row wording discipline: the summon sibling row never authors
        // the drain rider.
        expect(CREATE_SPECTER.hit_hp_max_reduce).toBeUndefined();
    });
});
