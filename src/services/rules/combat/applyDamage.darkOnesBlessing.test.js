// @maintained-by-ai 2026-12-11
// LANE — Dark One's Blessing damage-trigger CONSUMER seam: applyDamage.js reaches
// checkDarkOnesBlessing (darkOnesBlessingService.js) after HP lands. This lane owns
// the kill-trigger gating, the THP grant tuples, and the log bytes. The rider NEVER
// touches finalDamage — it consumes it only as a guard operand. Not a reroll, not a reducer.
// Producer anchors (darkOnesBlessingService.js):
//   resolveFiendBlessingFeature   dual-ruleset patron names — 'Fiend Patron' (2024 disk)
//                                 OR 'Fiend' (5e disk), subclass OR major (fix#221);
//                                 specialActions PRIMARY read; automation truthiness
//   findBlessingInBonusActions    5e-shape fallback carrier (disk casting_time routes
//                                 the row there); absent bonusActions tolerated
//                                 (legacy), present-non-array loud throw
//   resolveWarlockLevel           computed.level ONLY — #1188 deleted the dead
//                                 class_levels find/ternary (both arms were
//                                 numerically identical, so the slot was unobservable)
//   grantDarkOnesBlessing         amount = Math.max(1, CHA mod + warlock level);
//                                 retain write Math.max(existingTempHp, amount);
//                                 ability_use log, description pinned byte-exact
//   checkDarkOnesBlessing         guard wasAlive && isNowUnconscious && finalDamage > 0
// Guard-reach census (#1035): each T2 leg kills exactly ONE guard clause/operand —
// patron names, feature-not-found on either carrier, the bonusActions name filter,
// automation:null, the ally block, wasAlive, isNowUnconscious. The finalDamage>0
// operand is DEFENSIVELY REDUNDANT (wasAlive+isNowUnconscious imply damage landed) —
// no observable leg can kill it alone; the immune leg is kept as its zero-damage byte
// pin, not an operand falsifier (#1188 verdict: KEEP, not delete).
// Rider-active-vs-inactive legs are byte-distinct (#1022): active legs census exact
// writes + exact log bytes (campaign argument included); inactive legs census ZERO
// tempHp writes AND ZERO blessing logs while damage bytes still land on the target.
// Consume-vs-retain (#1183): the feature has no resource per the rules (unlimited
// kills) — T3 pins repeat grants; no consumed stamp exists to decoy.
// Dup map — cited owners, never re-driven here:
//   resistance/immunity halving CANON → applyDamage.helpers.test.js
//   generic activeBuffs merge + Arcane Ward consume → applyDamage.buffs.test.js
//   aura-granted resistances → applyDamage.auraWarding.test.js
//   attacker-condition riders → applyDamage.attackerConditions.test.js
//   compelled duel guard-leg shape → applyDamage.compelledDuel.test.js
//   Dark One's OWN LUCK (different feature) → darkOnesLuckHandler(.integration).test.js
//   darkOnesLuckUses tracking → trackedResources(.Additional).test.js
//   automation INFO row producer → automationInfoBuilder/temp.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

// tashasLaughterHandler: live via sleepService -> automation/index.js in this lane's
// graph (verified transitively) — kept, same as the buffs/warding-bond lanes.
vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

// No rangeValidation mock in this lane: getDistanceFeet is reachable only via the
// silence-buff path (activeBuffs stubbed empty here); it IS load-bearing in
// applyDamage.tempHpAbsorb.test.js.

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { getAllyList } from '../../../hooks/useAllySelection.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'TestCampaign';
const BLESSING = "Dark One's Blessing";

function makeCreature(name, hp, extra = {}) {
  return { name, type: 'monster', maxHp: hp, currentHp: hp, resistances: [], immunities: [], ...extra };
}

// Fixture shape matches the producer census (automationInfoBuilder/temp.js): the
// service reads subclass name, specialActions[].automation truthiness, the Charisma
// bonus, and computed.level — NOT class_levels (#1188 deleted the dead find;
// omitClassLevels pins the legacy-save shape). bonusActions is the OPTIONAL 5e-shape
// carrier (fix#221); default stays undefined = legacy shape.
function makeFiendWarlock(name, chaBonus, level, { patron = 'Fiend Patron', classLevels, specialActions, bonusActions, omitClassLevels = false } = {}) {
  return {
    name,
    computedStats: {
      level,
      class: { name: 'Warlock', subclass: { name: patron }, ...(omitClassLevels ? {} : { class_levels: classLevels ?? [{ level }] }) },
      abilities: [{ name: 'Charisma', bonus: chaBonus }],
      specialActions: specialActions ?? [{ name: BLESSING, automation: { type: 'dark_ones_blessing' } }],
      ...(bonusActions !== undefined ? { bonusActions } : {}),
    },
  };
}

// Keyed stub (#1137/#1057): answers `${name}.${key}` so warlock THP NEVER leaks onto
// the target's absorbWithTempHp read in applyDamage.js — a warlock's existing THP
// must never land on the Goblin's absorb (the old positional stub did exactly that).
function stubStore(overrides = {}) {
  getRuntimeValue.mockImplementation((name, key) => {
    const keyed = overrides[`${name}.${key}`];
    if (keyed !== undefined) return keyed;
    if (key === 'activeConditions' || key === 'activeBuffs') return [];
    return undefined;
  });
}

function tempHpWrites() {
  return setRuntimeValue.mock.calls
    .filter((c) => c[1] === 'tempHp')
    .map((c) => [c[0], c[2], c[3]]);
}

// Census carries the campaign argument (c[0]) so a wrong-campaign log route fails too.
function blessingLogs() {
  return addEntry.mock.calls
    .filter((c) => c[1]?.abilityName === BLESSING)
    .map((c) => [c[0], c[1]]);
}

function logEntry(charName, amount, victimName) {
  return {
    type: 'ability_use',
    characterName: charName,
    abilityName: BLESSING,
    description: `${charName} gained ${amount} temporary hit points from Dark One's Blessing when ${victimName} was reduced to 0 HP.`,
    timestamp: expect.any(Number),
  };
}

function applyTo(target, raw, damageTypes, warlocks) {
  const combatSummary = { round: 1, creatures: [target] };
  return applyDamageToTarget(combatSummary, target.name, raw, damageTypes, {
    campaignName: CAMPAIGN,
    characters: warlocks,
    ignoreResistance: false,
    attackerName: null,
    suppressHpLog: false,
  });
}

describe('Dark One\'s Blessing — rider ACTIVE (grant + log census)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    {
      title: 'full fiend: CHA mod +3 + warlock level 5 -> 8 THP',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      overrides: {}, allyList: [],
      expectedWrite: ['FiendWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'clamp: CHA mod -5 + level 1 -> Math.max(1, -4) writes minimum 1 (never skips)',
      warlock: () => makeFiendWarlock('LowStatWarlock', -5, 1),
      overrides: {}, allyList: [],
      expectedWrite: ['LowStatWarlock', 1, CAMPAIGN], logAmount: 1,
    },
    {
      title: 'level counts computed.level, not the class_levels slot: slot 3 vs level 5 -> grants 3+5=8 (the #1188 ternary arms were numerically identical — the slot value was never observable)',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5, { classLevels: [{ level: 3 }] }),
      overrides: {}, allyList: [],
      expectedWrite: ['FiendWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'legacy save without class_levels -> grants 8 (the pre-#1188 chain THREW mid-kill after HP landed; behavior delta pinned)',
      warlock: () => makeFiendWarlock('LegacyWarlock', 3, 5, { omitClassLevels: true }),
      overrides: {}, allyList: [],
      expectedWrite: ['LegacyWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'unrelated name on ally list -> still grants (ally guard matches the victim only)',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      overrides: {}, allyList: ['FriendlyGiant'],
      expectedWrite: ['FiendWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'retain-high: existing 9 vs amount 8 -> writes 9 (Math.max, never downgrades) but logs the offered 8',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      overrides: { 'FiendWarlock.tempHp': 9 }, allyList: [],
      expectedWrite: ['FiendWarlock', 9, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'upgrade: existing 3 vs amount 8 -> writes 8 (never keeps the lower buffer)',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      overrides: { 'FiendWarlock.tempHp': 3 }, allyList: [],
      expectedWrite: ['FiendWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: '5e shape: subclass "Fiend" + blessing in bonusActions (casting_time carrier) -> grants 3+5=8 (dual patron names + carrier #2; pre-fix#221 silently declined at BOTH the name guard and the specialActions-only read)',
      warlock: () => makeFiendWarlock('Fi5eWarlock', 3, 5, {
        patron: 'Fiend',
        specialActions: [],
        bonusActions: [{ name: BLESSING, automation: { type: 'temp_hp_buff', buffExpression: 'cha_modifier + warlock level', trigger: 'reduce_creature_to_0_hp', casting_time: '1 bonus action' } }],
      }),
      overrides: {}, allyList: [],
      expectedWrite: ['Fi5eWarlock', 8, CAMPAIGN], logAmount: 8,
    },
  ])('$title', async ({ warlock, overrides, allyList, expectedWrite, logAmount }) => {
    getAllyList.mockReturnValue(allyList);
    stubStore(overrides);
    const goblin = makeCreature('Goblin', 5);
    const warlockChar = warlock();

    await applyTo(goblin, 10, ['Slashing'], [warlockChar, { name: 'Goblin', computedStats: { resistances: [], immunities: [] } }]);

    expect(goblin.currentHp).toBe(0); // damage itself is unaffected by the rider
    expect(tempHpWrites()).toEqual([expectedWrite]); // full write census, campaign-keyed
    expect(blessingLogs()).toEqual([[CAMPAIGN, logEntry(expectedWrite[0], logAmount, 'Goblin')]]); // exact bytes incl. campaign route
  });
});

describe('Dark One\'s Blessing — guard falsifiers (rider INACTIVE, byte-distinct)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  // Each leg kills exactly ONE guard clause/operand: removing that clause makes the
  // zero-census below fail. Damage bytes still land — only the rider is absent.
  it.each([
    {
      title: 'non-Fiend patron with the full feature row -> no grant (patron guard)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('OtherWarlock', 3, 5, { patron: 'Great Old One Patron' }),
      raw: 10, types: ['Slashing'], allyList: [], expectedHp: 0,
    },
    {
      title: 'non-blessing decoy row on specialActions, no bonusActions -> no grant (primary-carrier name-path miss + feature-not-found)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('NoBlessingWarlock', 3, 5, {
        specialActions: [{ name: "Dark One's Own Luck", automation: { type: 'dark_ones_luck', diceExpression: '1d10' } }],
      }),
      raw: 10, types: ['Slashing'], allyList: [], expectedHp: 0,
    },
    {
      title: '5e-shape falsifier: subclass "Fiend" but blessing on NEITHER carrier -> no grant (bonusActions name-path miss)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('Fi5eNoRow', 3, 5, {
        patron: 'Fiend',
        specialActions: [],
        bonusActions: [{ name: "Dark One's Own Luck", automation: { type: 'dark_ones_luck', diceExpression: '1d10' } }],
      }),
      raw: 10, types: ['Slashing'], allyList: [], expectedHp: 0,
    },
    {
      title: 'feature row with automation null -> no grant (automation truthiness)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('NoAutomationWarlock', 3, 5, { specialActions: [{ name: BLESSING, automation: null }] }),
      raw: 10, types: ['Slashing'], allyList: [], expectedHp: 0,
    },
    {
      title: 'target survives the hit -> no grant (isNowUnconscious operand)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      raw: 2, types: ['Slashing'], allyList: [], expectedHp: 3,
    },
    {
      title: 'victim already at 0 HP -> no grant (wasAlive operand)',
      target: () => { const g = makeCreature('Goblin', 5); g.currentHp = 0; return g; },
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      raw: 10, types: ['Slashing'], allyList: [], expectedHp: 0,
    },
    {
      title: 'immune victim -> finalDamage 0, victim untouched -> no grant (zero-damage byte pin for the defensively-redundant finalDamage>0 operand; halving math CANON lives in applyDamage.helpers.test.js)',
      target: () => makeCreature('Skeleton', 10, { immunities: ['necrotic'] }),
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      raw: 15, types: ['Necrotic'], allyList: [], expectedHp: 10,
    },
    {
      title: 'victim named on the warlock\'s ally list -> no grant (ally guard)',
      target: () => makeCreature('Goblin', 5),
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5),
      raw: 10, types: ['Slashing'], allyList: ['Goblin'], expectedHp: 0,
    },
  ])('$title', async ({ target, warlock, raw, types, allyList, expectedHp }) => {
    getAllyList.mockReturnValue(allyList);
    stubStore();
    const victim = target();

    const result = await applyTo(victim, raw, types, [warlock(), { name: victim.name, computedStats: { resistances: [], immunities: [] } }]);

    expect(tempHpWrites()).toEqual([]);
    expect(blessingLogs()).toEqual([]);
    expect(victim.currentHp).toBe(expectedHp); // damage bytes intact, rider absent
    expect(result.newHp).toBe(expectedHp);
  });

  it('#1188 label pin: non-array specialActions rejects with the specialActions-bytes message (the old characterAdvancement lie must never return), write-free', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { specialActions: 'not-an-array' });
    await expect(applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock])).rejects.toThrow('specialActions must be an array');
    expect(tempHpWrites()).toEqual([]); // refusal is loud AND write-free
  });

  it('fix#221 carrier-shape pin: blessing absent from specialActions and bonusActions non-array rejects with the bonusActions-bytes message (symmetric loud gate), write-free', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('Fi5eWarlock', 3, 5, { patron: 'Fiend', specialActions: [], bonusActions: 'not-an-array' });
    await expect(applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock])).rejects.toThrow('bonusActions must be an array');
    expect(tempHpWrites()).toEqual([]); // refusal is loud AND write-free
  });
});

describe('Dark One\'s Blessing — loop + unlimited retain', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('grants each Fiend warlock their own amount, and keeps granting on later kills (no resource consumed)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock1 = makeFiendWarlock('FiendWarlock1', 3, 5); // 3 + 5 = 8
    const warlock2 = makeFiendWarlock('FiendWarlock2', 0, 4); // 0 + 4 = 4

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock1, warlock2]);
    expect(tempHpWrites()).toEqual([
      ['FiendWarlock1', 8, CAMPAIGN],
      ['FiendWarlock2', 4, CAMPAIGN],
    ]); // per-character math, loop census
    expect(blessingLogs()).toEqual([
      [CAMPAIGN, logEntry('FiendWarlock1', 8, 'Goblin')],
      [CAMPAIGN, logEntry('FiendWarlock2', 4, 'Goblin')],
    ]);

    // Retain census (#1183, inverse): the blessing is unlimited — a second kill
    // re-triggers both grants with identical bytes (stub keeps existing 0; a
    // consumed-stamped mutant would drop this census to 2 writes / 2 logs).
    await applyTo(makeCreature('Skeleton', 2), 10, ['Slashing'], [warlock1, warlock2]);
    expect(tempHpWrites()).toEqual([
      ['FiendWarlock1', 8, CAMPAIGN],
      ['FiendWarlock2', 4, CAMPAIGN],
      ['FiendWarlock1', 8, CAMPAIGN],
      ['FiendWarlock2', 4, CAMPAIGN],
    ]);
    expect(blessingLogs()).toEqual([
      [CAMPAIGN, logEntry('FiendWarlock1', 8, 'Goblin')],
      [CAMPAIGN, logEntry('FiendWarlock2', 4, 'Goblin')],
      [CAMPAIGN, logEntry('FiendWarlock1', 8, 'Skeleton')],
      [CAMPAIGN, logEntry('FiendWarlock2', 4, 'Skeleton')],
    ]); // exact bytes per kill, campaign-routed
  });
});