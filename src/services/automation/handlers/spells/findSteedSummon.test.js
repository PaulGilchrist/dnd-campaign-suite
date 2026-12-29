// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:45:05
// CLA-130 defect(b) lane — Find Steed cast must produce a combatant tracker card +
// a `summons` log row + a `Summoned (source)` te — never a silent log-only cast.
// Lane mechanics are owned by siblings (read-only here): summonSpiritHandler.test.js
// (modal dispatch + pre-choice zero-write, SP-015/SP-114 AC/HP ladder math — incl.
// real draconic/fey blocks, SP-005 unpaid refusal + multi-cast uniqueness,
// summonName=typeLabel census), cla138-no-concentration.test.js (Instantaneous /
// unparseable no-Conc clock legs). This file owns the Find Steed DATA bytes routed
// through that lane:
//   2024 → single-variant Otherworldly Steed, auto-summon: AC 12 + slot, HP 20 +
//          10/lv above 2 (automation.baseLevel/hpPerLevelAbove + block flag).
//   5e   → six-form chooser, statistics of the chosen form verbatim (scale:false).
// TRIM LOG (#IMPROVE-AND-TRIM 2026-12-11, 6→3 titles):
//   - removed 'slot ladder pays out (lv5 AC 17/HP 50)': the ladder data bytes are
//     pinned by the 2024 routing test (baseLevel 2 / hpPerLevelAbove 10 / scales
//     flag); the ladder MATH is pinned end-to-end by sibling SP-015 (synthetic) +
//     SP-038/047 (real blocks); the cast-label shape by the cast test + sibling.
//   - removed '5e chooser e2e' (same call the sibling's own trim log made for the
//     Fey chooser): every leg is composition-covered — modal dispatch + zero-write
//     (sibling T1), confirm-spawn mechanics (sibling), scale:false verbatim
//     (sibling SP-114), Instantaneous zero clock (cla138 + cast test), no-duration
//     marker (Instantaneous claim — run2#1972), summonName=typeLabel (sibling census),
//     variant data (5e routing test).
//   - removed 'unpaid-slot refusal': sibling SP-005 $-matrix pins the refusal
//     branch exhaustively with STRONGER zero-write pins (getCombatSummary and
//     loadMonsters never called); handle() converges on the same performSummon
//     guard, so a Find Steed restatement added no branch.
// What remains is unique: the disk `auto.noConcentration` disjunct (no other test
// drives that branch — cla138 rides the _noConcentrationChoice stamp), the
// Instantaneous zero-clock on real disk data (fix#351(b): the fabricated `|| 10`
// despawn clock is deleted — these pins guard it from resurrection), and the
// CLA-130(b) full-cast census (combatant + te-once + summons log, exact payload).
// RE-MAINTAIN (#IMPROVE-AND-TRIM 2026-12-25): re-verified all three tests against
// disk + siblings — no further trims. Test 1's ladder bytes are NOT subsumed by
// the slot-2 cast test (HP 20+10×(2−2) is ladder-insensitive at slot 2); test 2
// is the ONLY disk pin of the 5e row (cla130-faithful-steed uses hand-typed
// fixtures); sibling coverage claims (SP-005 refusal, multi-cast uniqueness,
// SP-015/038/047 ladder math, cla138 clock legs) re-confirmed present.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells2024 from '../../../../../public/data/2024/spells.json' with { type: 'json' };
import spells5e from '../../../../../public/data/spells.json' with { type: 'json' };
import realMonsters from '../../../../../public/data/monsters.json' with { type: 'json' };

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
    __esModule: true,
    default: { get: vi.fn(), set: vi.fn() },
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../buffs/tempHpService.js', () => ({
    setTempHpOnKey: vi.fn(),
}));

vi.mock('../../../encounters/encounterToInitiative.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        getMonsterSaveBonuses: vi.fn(() => ({ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 })),
    };
});

import { handle } from './summonSpiritHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

const CAMPAIGN = 'test-campaign';

const findSteed2024 = spells2024.find(s => s.index === 'find-steed');
const findSteed5e = spells5e.find(s => s.index === 'find-steed');

function paladinStats() {
    return {
        name: 'ElderPaladin',
        level: 20,
        proficiency: 6,
        // No-legacy fixture migration (modifier-laundering family): the retired
        // `|| 0` tail fabricated a 0 on the ABSENT Wisdom row — the sibling
        // WIS-face conversion's validate-first gate now refuses the summon, so
        // the fixture carries the rule-true row. The steed's disk rows author
        // NO "WIS modifier" token, so the value is unobservable in this lane
        // (the pre-conversion laundering produced 0 — the rule-true 0 is
        // byte-identical).
        abilities: [{ name: 'Charisma', bonus: 4 }, { name: 'Wisdom', bonus: 0 }],
        spellAbilities: { toHit: 11, saveDc: 19, modifier: 5 },
    };
}

function actionFor(spellRow, overrides = {}) {
    return {
        name: 'Find Steed',
        automation: spellRow.automation,
        spell: { ...spellRow },
        ...overrides,
    };
}

describe('CLA-130 Find Steed summon lane (defect b)', () => {
    let store;
    let combatSummary;

    beforeEach(() => {
        vi.clearAllMocks();
        store = { targetEffects: [] };
        getRuntimeValue.mockImplementation((_entity, key) => (key in store ? store[key] : null));
        setRuntimeValue.mockImplementation((_entity, key, value) => { store[key] = value; });
        combatSummary = {
            creatures: [{ name: 'ElderPaladin', initiative: '15', initiativeBonus: 3 }],
        };
        getCombatSummary.mockReturnValue(combatSummary);
        loadMonsters.mockResolvedValue(realMonsters);
    });

    describe('data routing (both rulesets)', () => {
        it('2024 Find Steed routes single-variant to the real Otherworldly Steed block', () => {
            const auto = findSteed2024.automation;
            expect(auto.type).toBe('summon_spirit');
            expect(auto.typeLabel).toBe('Otherworldly Steed');
            expect(auto.variants).toHaveLength(1);
            // Ladder data consumed by the lane at cast time (AC flag lives on the block).
            expect(auto.baseLevel).toBe(2);
            expect(auto.hpPerLevelAbove).toBe(10);
            expect(auto.noConcentration).toBe(true);
            // RAW duration policy byte: Instantaneous, non-Concentration.
            expect(findSteed2024.duration).toBe('Instantaneous');
            expect(findSteed2024.concentration).toBeFalsy();

            const steed = realMonsters.find(m => m.index === auto.variants[0].monsterIndex);
            expect(steed, 'monsters.json missing otherworldly-steed').toBeTruthy();
            expect(steed.armor_class).toBe(12);
            expect(steed.armor_class_scales_with_slot).toBe(true); // "AC 12 + spell level"
            expect(steed.hit_points).toBe(20);
            expect(steed.ability_scores.int).toBe(6); // intelligent mount
            const hooves = steed.actions.find(a => a.name === 'Hooves');
            expect(hooves.attack_bonus).toBeNull(); // caster spell-attack fold at spawn
            expect(hooves.damage_dice_primary).toBe('1d8+4');
        });

        it('5e Find Steed routes six RAW forms through the chooser, un-scaled, real blocks', () => {
            const auto = findSteed5e.automation;
            expect(auto.type).toBe('summon_spirit');
            expect(auto.scale).toBe(false); // statistics of the chosen form
            expect(auto.noConcentration).toBe(true);
            expect(findSteed5e.duration).toBe('Instantaneous');
            expect(findSteed5e.concentration).toBeFalsy();
            expect(auto.variants.map(v => v.name))
                .toEqual(['Warhorse', 'Riding Horse', 'Mastiff', 'Pony', 'Camel', 'Elk']);
            // Every variant resolves to a REAL monsters.json block — no roster stubs.
            for (const v of auto.variants) {
                expect(realMonsters.find(m => m.index === v.monsterIndex),
                    `monsters.json missing ${v.monsterIndex}`).toBeTruthy();
            }
        });
    });

    describe('cast lane (CLA-130 defect b regression)', () => {
        it('2024 cast auto-summons the Otherworldly Steed — combatant + te + summons log, never log-only', async () => {
            const action = actionFor(findSteed2024, { metaCtx: { slotLevel: 2 } });

            const result = await handle(action, paladinStats(), CAMPAIGN);

            // Auto-summon: single variant bypasses the chooser and spawns immediately.
            // SP-005 unique-name-first: every summon carries a numeric suffix ('Name 1').
            expect(result).toMatchObject({
                type: 'popup',
                payload: {
                    automationType: 'summon_spirit',
                    description: 'ElderPaladin casts Find Steed, summoning Otherworldly Steed. It acts right after ElderPaladin.',
                },
            });

            const steed = combatSummary.creatures.find(c => c.name === 'Otherworldly Steed 1');
            expect(steed, 'CLA-130(b): summon must spawn a combatant, not just log').toBeTruthy();
            expect(steed.ac).toBe(14);              // block AC 12 + slot 2
            expect(steed.maxHp).toBe(20);           // base 20 + 10×(2−2)
            expect(steed.currentHp).toBe(20);
            expect(steed.initiative).toBe('14.9');  // caster 15 − 0.1…
            expect(combatSummary.creatures.map(c => c.name))
                .toEqual(['ElderPaladin', 'Otherworldly Steed 1']); // …and sorted right after
            expect(steed.summonedBy).toBe('ElderPaladin');
            expect(steed.summonSource).toBe('spell');
            expect(steed.monsterIndex).toBe('otherworldly-steed');
            // Caster-fold lane: null attack_bonus backfills spell attack +11.
            expect(steed.actions.find(a => a.name === 'Hooves').attack_bonus).toBe(11);

            // te written exactly once, exact payload. run2#1972: the disk stamp
            // is 'Instantaneous' ⇒ the marker claims NO duration (key omitted) —
            // the pre-fix '1_minute' literal was a hardcode regardless of the
            // stamp (zero duration consumers either way).
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [{
                target: 'Otherworldly Steed 1',
                source: 'ElderPaladin',
                effect: 'summoned',
                summonSource: 'spell',
            }], CAMPAIGN);

            // Non-Concentration RAW (disk auto.noConcentration — the only test
            // driving that disjunct): addConcentration must never fire, the steed
            // survives a Long Rest. Disk duration 'Instantaneous' (both rulesets)
            // ends the spell as cast — the steed persists until dismissed, so NO
            // expiry clock may be armed (fix#351(b): the fabricated `|| 10`
            // despawn clock is deleted; these pins guard it from resurrection).
            expect(addConcentration).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();

            // summons log: exact payload, zero noise.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
            expect(addEntry.mock.calls[0][1]).toEqual({
                type: 'summons',
                characterName: 'ElderPaladin',
                summonName: 'Otherworldly Steed',
                description: 'ElderPaladin casts Find Steed (slot level 2), summoning Otherworldly Steed (20/20 HP).',
                summonedCreatures: ['Otherworldly Steed 1'],
                timestamp: expect.any(Number),
            });
        });
    });
});