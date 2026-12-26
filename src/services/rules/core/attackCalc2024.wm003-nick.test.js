// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// WM-003/WM-008 seam owner: canonical weapon→mastery recognition at row level through
// the REAL collectWeaponMastery kind gate (unmocked) inside getAttacks'
// resolveOffHandActionType. One two-leg matrix; BOTH legs arm the same Nick latch
// (round 1 === current round 1), so the WM-008 chosen-bucket contents are the only
// variable:
// - Full bucket: the Nick off-hand row promotes to 'Action' while the Vex off-hand
//   row under the SAME latch stays 'Bonus Action' — promotion follows the row's own
//   mastery, never the latch alone.
// - Bucket excluding the Nick weapon: WM-008 nulls baseMastery, so the Dagger row
//   stays 'Bonus Action' even though its raw equipment row says Nick and the latch
//   is armed — the bucket, not the latch, refuses.
// Lane splits (cited by describe name — sibling line numbers drift):
// - _Nick_UsedRound latch EXECUTION faces (promoted / stale-round / no-campaignName
//   falsifiers) → attackCalc2024-nick-dual-wielder.test.js "Nick off-hand latch faces".
// - Sheet recompute subscription on the latch → CharSheet.wm003-nick-recompute.test.jsx
// - collectWeaponMastery return envelopes (unit level) → automationPassives.wm008-kindgate.test.js
// - Pure no-campaign light-melee seam → attackCalc2024-light-melee.test.js
// Fixtures transcribed from public/data/equipment.json (re-verified 2026-12-24):
// Scimitar and Dagger Nick, Shortsword Vex; all Light Melee. The 1d6 main-hand tie
// resolves to Scimitar (pickHighestDamageWeapon strict >, first name wins), leaving
// both the Nick Dagger and the Vex Shortsword as off-hand rows. Only combatData and
// the runtime store are mocked (family canon #1235); current round is fixed at 1 and
// every runtime read is key-routed with explicit nulls.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getAttacks } from './attackCalc2024.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    getCurrentCombatRound: vi.fn(() => 1),
}));

const EQUIPMENT = [
    { name: 'Scimitar', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Slashing' }, range: { normal: 5 }, properties: ['Finesse', 'Light', 'Monk'], mastery: 'Nick' },
    { name: 'Shortsword', equipment_category: 'Weapon', weapon_category: 'Martial', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Finesse', 'Light', 'Monk'], mastery: 'Vex' },
    { name: 'Dagger', equipment_category: 'Weapon', weapon_category: 'Simple', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Finesse', 'Light', 'Thrown', 'Monk'], mastery: 'Nick' },
];

const playerStats = () => ({
    name: 'EvasiveFighter',
    campaignName: 'test-campaign',
    rules: '2024',
    level: 5,
    proficiency: 3, // THEME 2.5: trunk PB for level 5 (getAttacks reads playerStats.proficiency)
    abilities: [
        { name: 'Strength', bonus: 2 },
        { name: 'Dexterity', bonus: 2 },
    ],
    inventory: { equipped: ['Scimitar', 'Shortsword', 'Dagger'] },
    equipment: EQUIPMENT,
    automation: { passives: [{ type: 'weapon_kind_mastery', name: 'Weapon Mastery', meleeOnly: false }], bonusActions: [] },
});

// Key-routed runtime store: only the WM-008 kind bucket and the Nick latch answer;
// every other read is explicitly null.
const storeRoute = (chosenWeapons, nickUsedRound) => (name, key) => {
    if (key === '_Weapon_Kind_Mastery_chosenWeapons') return chosenWeapons;
    if (key === '_Nick_UsedRound') return nickUsedRound;
    return null;
};

// The two off-hand rows as readable "name: type (mastery)" triples — the display
// mastery stays raw on the row, so promotion is decided solely by gate + latch.
// A missing row fails the toEqual, so this can never pass vacuously.
const offHandRows = attacks =>
    attacks
        .filter(a => ['Shortsword', 'Dagger'].includes(a.name))
        .map(a => `${a.name}: ${a.type} (${a.mastery})`);

describe('attackCalc2024 WM-003 — kind-gate mastery recognition for off-hand rows', () => {
    let getRuntimeValue;

    beforeEach(async () => {
        vi.clearAllMocks();
        getRuntimeValue = (await import('../../../hooks/runtime/useRuntimeState.js')).getRuntimeValue;
        getRuntimeValue.mockImplementation(storeRoute(null, null));
    });

    it.each([
        {
            label: 'full bucket: Nick off-hand row promotes to Action under the armed latch while the Vex off-hand row stays Bonus Action — promotion follows each row weapon\'s own mastery, not the latch alone',
            chosenWeapons: ['Scimitar', 'Shortsword', 'Dagger'],
            rows: ['Shortsword: Bonus Action (Vex)', 'Dagger: Action (Nick)'],
        },
        {
            label: 'bucket falsifier: Nick weapon outside the chosen bucket stays Bonus Action even with the latch armed — the bucket, not the latch, refuses',
            chosenWeapons: ['Shortsword'],
            rows: ['Shortsword: Bonus Action (Vex)', 'Dagger: Bonus Action (Nick)'],
        },
    ])('$label', ({ chosenWeapons, rows }) => {
        getRuntimeValue.mockImplementation(storeRoute(chosenWeapons, { round: 1, activeCreature: 'EvasiveFighter' }));

        expect(offHandRows(getAttacks(EQUIPMENT, [], playerStats()))).toEqual(rows);
    });
});