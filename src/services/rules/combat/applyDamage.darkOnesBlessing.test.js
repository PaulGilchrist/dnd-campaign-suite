// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:59:37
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
//                                 temp_hp + ability_use log rows (ruling 4.5
//                                 composite split), description pinned byte-exact
//   checkDarkOnesBlessing         guard wasAlive && isNowUnconscious && finalDamage > 0
//                                 + attackerName==null no-killer no-op + KILLER-ONLY
//                                 gate (attackerName === warlock name) + 2024-ONLY
//                                 10-ft proximity gate (isWithinRange warlock→victim)
// KILLER-ONLY gate, disk-cited (owner bug-fix): the 5e row (public/data/classes.json
// :12415) grants "When YOU reduce a hostile creature to 0 hit points..." — killer-
// only; the 2024 row (public/data/2024/classes.json:12415) ADDS "Also gain this
// benefit if someone else reduces an enemy within 10 feet of you to 0 Hit Points"
// (automation carries "range": "10_ft", :12420). Pre-fix the service ignored the
// call site's attackerName entirely and granted EVERY Fiend-warlock in the party on
// ANY kill. Per-row ruleset: charStats.rules ('2024' vs default '5e' — rulesFactory
// .js:27/41 idiom; roster rows carry the character JSON's top-level rules, App.jsx
// :963). Distance seam: isWithinRange (rangeCheck.js — the app's single distance
// law) with the 2026-12-29 FAIL-OPEN law: unplaced/unmeasurable faces resolve
// TRUE (Theater of the Mind); only a genuinely-placed pair beyond 10 ft returns
// false (pinned by rangeCheck.theater-of-the-mind-rule.test.js). attackerName null (the lane
// default) = no attributable killer → whole loop no-ops. The victim's
// player-vs-NPC type is NOT consulted (the call site's isPlayer param was dead and
// is dropped): hostility is the per-warlock ally list inside grantDarkOnesBlessing
// (5e "hostile creature", 2024 "enemy"), and the killer's player status is implicit
// — the loop walks the PLAYER roster, so an NPC attacker can never match a warlock.
// Guard-reach census (#1035): each T2 leg kills exactly ONE guard clause/operand —
// patron names, feature-not-found on either carrier, the bonusActions name filter,
// automation:null, the ally block, wasAlive, isNowUnconscious. The finalDamage>0
// operand is DEFENSIVELY REDUNDANT (wasAlive+isNowUnconscious imply damage landed) —
// no observable leg can kill it alone; the immune leg is kept as its zero-damage byte
// pin, not an operand falsifier (#1188 verdict: KEEP, not delete).
// Rider-active-vs-inactive legs are byte-distinct (#1022): active legs census exact
// writes + exact log bytes (campaign argument included) for BOTH row classes;
// inactive legs census ZERO tempHp writes AND ZERO blessing rows of either class
// (ability_use + temp_hp sibling) while damage bytes still land on the target.
// Consume-vs-retain (#1183): the feature has no resource per the rules (unlimited
// kills) — T3 pins KILLER-ONLY repeat grants (each kill credits its OWN killer;
// the non-killer warlock gets NOTHING); no consumed stamp exists to decoy.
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

// CLA-337 recipe rangeCheck mock (giantAncestry-stormsThunder.range.test.js): the
// 2024 proximity gate's distance seam is mocked wholesale — default TRUE (the
// gridless-lentient face), per-leg mockResolvedValueOnce(false) pins the strict
// out-of-proximity face, and the killer/5e/null legs pin isWithinRange NOT
// consulted. rangeValidation stays UNmocked: getDistanceFeet is reachable only via
// the silence-buff path (activeBuffs stubbed empty here); it IS load-bearing in
// applyDamage.tempHpAbsorb.test.js.
vi.mock('./rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
  isWithinRangeOf: vi.fn(async () => true),
  isDistanceInRange: vi.fn(() => true),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { getAllyList } from '../../../hooks/useAllySelection.js';
import { addEntry } from '../../ui/logService.js';
import { isWithinRange } from './rangeCheck.js';

const CAMPAIGN = 'TestCampaign';
const BLESSING = "Dark One's Blessing";

function makeCreature(name, hp, extra = {}) {
  return { name, type: 'monster', maxHp: hp, currentHp: hp, resistances: [], immunities: [], ...extra };
}

// Fixture shape matches the producer census (automationInfoBuilder/temp.js): the
// service reads the patron name from class.subclass (5e shape) OR class.major
// (2024 shape — 2024 sheets store majors under class.major, AGENTS.md gotcha),
// specialActions[].automation truthiness, the Charisma bonus, and computed.level —
// NOT class_levels (#1188 deleted the dead find; the slot-3-vs-level-5 leg pins
// the value source). bonusActions is the OPTIONAL 5e-shape carrier (fix#221);
// default stays undefined (absent is tolerated). Row-level `rules` mirrors the
// real roster rows (character JSON top-level field, App.jsx:963 spread; '5e'
// default = rulesFactory.js:27 idiom) — the killer/proximity gate discriminates
// on it per character.
function makeFiendWarlock(name, chaBonus, level, { patron = 'Fiend Patron', major = false, classLevels, specialActions, bonusActions, rules = '5e' } = {}) {
  return {
    name,
    rules,
    computedStats: {
      level,
      class: { name: 'Warlock', ...(major ? { major: { name: patron } } : { subclass: { name: patron } }), class_levels: classLevels ?? [{ level }] },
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

// Zero-census check across BOTH blessing row classes (the ability_use row AND the
// temp_hp sibling row, ruling 4.5 composite split) — an INACTIVE leg must leak
// neither. blessingLogs() (ability_use-only) stays the exact-bytes pin for the
// ACTIVE legs, where the temp_hp sibling is pinned positively by shape instead.
function blessingRows() {
  return addEntry.mock.calls.filter((c) => c[1]?.abilityName === BLESSING || c[1]?.sourceName === BLESSING);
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

// attackerName defaults to null = the no-attributable-killer face (the service
// no-ops the whole grant loop there); every grant leg passes its OWN killer.
function applyTo(target, raw, damageTypes, warlocks, attackerName = null) {
  const combatSummary = { round: 1, creatures: [target] };
  return applyDamageToTarget(combatSummary, target.name, raw, damageTypes, {
    campaignName: CAMPAIGN,
    characters: warlocks,
    ignoreResistance: false,
    attackerName,
    suppressHpLog: false,
  });
}

describe('Dark One\'s Blessing — rider ACTIVE: KILLER face (grant + log census)', () => {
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
        bonusActions: [{ name: BLESSING, automation: { type: 'temp_hp_buff', buffExpression: 'CHA modifier + warlock level', casting_time: '1 bonus action' } }],
      }),
      overrides: {}, allyList: [],
      expectedWrite: ['Fi5eWarlock', 8, CAMPAIGN], logAmount: 8,
    },
    {
      title: 'major carrier (2024 shape): patron "Fiend Patron" on class.major with NO subclass -> grants 3+5=8 (the dual-carrier patron read; 2024 sheets store majors under class.major)',
      warlock: () => makeFiendWarlock('FiendMajorWarlock', 3, 5, { major: true }),
      overrides: {}, allyList: [],
      expectedWrite: ['FiendMajorWarlock', 8, CAMPAIGN], logAmount: 8,
    },
  ])('$title', async ({ warlock, overrides, allyList, expectedWrite, logAmount }) => {
    getAllyList.mockReturnValue(allyList);
    stubStore(overrides);
    const goblin = makeCreature('Goblin', 5);
    const warlockChar = warlock();

    // KILLER face: the warlock IS the attackerName — the killer-only gate admits.
    await applyTo(goblin, 10, ['Slashing'], [warlockChar, { name: 'Goblin', computedStats: { resistances: [], immunities: [] } }], warlockChar.name);

    expect(goblin.currentHp).toBe(0); // damage itself is unaffected by the rider
    expect(tempHpWrites()).toEqual([expectedWrite]); // full write census, campaign-keyed
    expect(blessingLogs()).toEqual([[CAMPAIGN, logEntry(expectedWrite[0], logAmount, 'Goblin')]]); // exact bytes incl. campaign route
    // Ruling 4.5 conversion (2026-12-21 — composite split): the kill-grant now
    // ALSO rides the dedicated temp_hp row class (W-LOGFAMILY digest #7) as a
    // sibling of the ability_use row — no context lost. Full-shape pin; the
    // row claims the OFFERED amount (same semantics as the ability_use row's
    // "logs the offered" retained-high leg above).
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'temp_hp',
      targetName: expectedWrite[0],
      amount: logAmount,
      sourceName: BLESSING,
      description: `${expectedWrite[0]} gained ${logAmount} temporary hit points from Dark One's Blessing when Goblin was reduced to 0 HP.`,
      timestamp: expect.any(Number),
    });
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
      title: 'non-blessing decoy row on specialActions, no bonusActions -> no grant (specialActions name filter actually filters + absent bonusActions tolerated, NOT thrown)',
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
    const warlockChar = warlock();

    // The warlock IS the attacker (killer gate admitted) so each leg falsifies
    // exactly ONE intended guard clause — the killer gate is never the blocker.
    const result = await applyTo(victim, raw, types, [warlockChar, { name: victim.name, computedStats: { resistances: [], immunities: [] } }], warlockChar.name);

    expect(tempHpWrites()).toEqual([]);
    expect(blessingRows()).toEqual([]);
    expect(victim.currentHp).toBe(expectedHp); // damage bytes intact, rider absent
    expect(result.newHp).toBe(expectedHp);
  });

  // Carrier-shape loud gates: the throws live INSIDE grantDarkOnesBlessing, so the
  // killer gate must admit for the refusal to be reachable. #1188 label pin (the old
  // characterAdvancement lie must never return) + fix#221 symmetric bonusActions gate.
  it.each([
    {
      title: 'non-array specialActions rejects with the specialActions-bytes message, write-free (#1188 label pin)',
      warlock: () => makeFiendWarlock('FiendWarlock', 3, 5, { specialActions: 'not-an-array' }),
      message: 'specialActions must be an array',
    },
    {
      title: 'blessing absent from specialActions and bonusActions non-array rejects with the bonusActions-bytes message, write-free (fix#221 symmetric loud gate)',
      warlock: () => makeFiendWarlock('Fi5eWarlock', 3, 5, { patron: 'Fiend', specialActions: [], bonusActions: 'not-an-array' }),
      message: 'bonusActions must be an array',
    },
  ])('$title', async ({ warlock, message }) => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlockChar = warlock();
    await expect(applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlockChar], warlockChar.name)).rejects.toThrow(message);
    expect(tempHpWrites()).toEqual([]); // refusal is loud AND write-free
  });
});

// Class A (modifier-laundering family) regression: the retired `?.bonus || 0` tail
// launders a corrupt/missing Charisma row into a fabricated 0 CHA term — the
// kill-grant (amount = max(1, 0 + level)) would write a fabricated tempHp buffer +
// both log rows. The blessing is a KILL-RIDER (the damage already landed), so the
// validate-first guard forfeits ONLY the grant: loud console.error, ZERO writes (no
// tempHp write, no temp_hp/ability_use rows), NO refusal-log row. The kill rides —
// damage bytes intact. Rules-true 0/negative CHA is finite and rides the clamp
// unchanged (the ACTIVE + falsifier tests own those faces: rule-true 0 at the loop
// census, -5 at the clamp leg).
describe('Dark One\'s Blessing — corrupt Charisma row: grant forfeited, loud, kill rides', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    {
      title: 'missing Charisma row -> no grant (the kill rides)',
      warlock: () => {
        const w = makeFiendWarlock('NoChaWarlock', 3, 5);
        w.computedStats.abilities = [];
        return w;
      },
    },
    {
      title: 'non-numeric Charisma bonus -> no grant (the kill rides)',
      warlock: () => makeFiendWarlock('CorruptChaWarlock', 'abc', 5),
    },
  ])('$title', async ({ warlock }) => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlockChar = warlock();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const victim = makeCreature('Goblin', 5);
      await applyTo(victim, 10, ['Slashing'], [warlockChar, { name: victim.name, computedStats: { resistances: [], immunities: [] } }], warlockChar.name);

      expect(victim.currentHp).toBe(0); // the kill rides — damage bytes intact, rider absent
      expect(tempHpWrites()).toEqual([]); // ZERO temp-HP writes — the fabricated level+0 buffer never lands
      expect(blessingRows()).toEqual([]); // no temp_hp sibling row, no ability_use row
      // Exactly ONE darkOnesBlessing console.error — the forfeit (the .some()-tolerant
      // count keeps unrelated lane noise from masking it; the message bytes are pinned).
      const forfeitCalls = errSpy.mock.calls.filter(c => String(c[0]).includes('[darkOnesBlessing]'));
      expect(forfeitCalls).toHaveLength(1);
      expect(String(forfeitCalls[0][0])).toContain('[darkOnesBlessing] Temp HP grant forfeited — Charisma modifier is missing or corrupt');
    } finally {
      errSpy.mockRestore();
    }
  });
});

// Class A (no-fallback law) regression — the LEVEL face of the kill-grant family:
// resolveWarlockLevel returns computed.level BARE, and the grant amount
// (Math.max(1, CHA + level)) commits it to the tempHp buffer + both log rows. The
// census proved level CAN be missing in practice (the UPLOAD lane persists
// level-less characters with no level validation) — a missing/null level NaNs the
// amount (a NaN tempHp buffer committed). Like the CHA face, this is a KILL-RIDER
// (the damage already landed), so the validate-first guard forfeits ONLY the grant:
// loud console.error, ZERO writes (no tempHp write, no temp_hp/ability_use rows),
// NO refusal-log row. The kill rides — damage bytes intact. Rules-true finite levels
// ride the clamp unchanged (the ACTIVE + falsifier tests own those faces).
describe('Dark One\'s Blessing — corrupt level row: grant forfeited, loud, kill rides', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    {
      title: 'missing level -> no grant (the kill rides)',
      warlock: () => makeFiendWarlock('NoLevelWarlock', 3, undefined),
    },
    {
      title: 'null level -> no grant (the kill rides)',
      warlock: () => makeFiendWarlock('NullLevelWarlock', 3, null),
    },
    {
      title: 'non-numeric level -> no grant (the kill rides)',
      warlock: () => makeFiendWarlock('CorruptLevelWarlock', 3, 'abc'),
    },
  ])('$title', async ({ warlock }) => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlockChar = warlock();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const victim = makeCreature('Goblin', 5);
      await applyTo(victim, 10, ['Slashing'], [warlockChar, { name: victim.name, computedStats: { resistances: [], immunities: [] } }], warlockChar.name);

      expect(victim.currentHp).toBe(0); // the kill rides — damage bytes intact, rider absent
      expect(tempHpWrites()).toEqual([]); // ZERO temp-HP writes — the NaN/fabricated amount never lands
      expect(blessingRows()).toEqual([]); // no temp_hp sibling row, no ability_use row
      // Exactly ONE darkOnesBlessing console.error — the forfeit (the .some()-tolerant
      // count keeps unrelated lane noise from masking it; the message bytes are pinned).
      const forfeitCalls = errSpy.mock.calls.filter(c => String(c[0]).includes('[darkOnesBlessing]'));
      expect(forfeitCalls).toHaveLength(1);
      expect(String(forfeitCalls[0][0])).toContain('[darkOnesBlessing] Temp HP grant forfeited — warlock level is missing or corrupt');
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('Dark One\'s Blessing — loop + unlimited retain: KILLER-ONLY census (T3 flipped)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  // T3 HONESTLY PINNED the pre-fix all-warlock-grant semantics (every Fiend
  // warlock in the party granted on ANY kill). Flipped to the disk law: the
  // grant fires ONLY for the warlock whose name IS the attackerName; the
  // non-killer warlock gets NOTHING (no write, no log). Unlimited-retain is
  // preserved across the flip: each later kill credits ITS OWN killer.
  it('grants ONLY the killer warlock their own amount; the non-killer warlock gets NOTHING; later kills follow their own killer (no resource consumed)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock1 = makeFiendWarlock('FiendWarlock1', 3, 5); // 3 + 5 = 8
    const warlock2 = makeFiendWarlock('FiendWarlock2', 0, 4); // 0 + 4 = 4

    // Kill 1 — FiendWarlock1 deals the killing blow.
    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock1, warlock2], 'FiendWarlock1');
    expect(tempHpWrites()).toEqual([
      ['FiendWarlock1', 8, CAMPAIGN],
    ]); // killer-only write census: warlock2 gets NOTHING
    expect(blessingLogs()).toEqual([
      [CAMPAIGN, logEntry('FiendWarlock1', 8, 'Goblin')],
    ]);

    // Retain census (#1183, inverse): the blessing is unlimited — a second kill
    // re-triggers for ITS killer with identical bytes (a consumed-stamped mutant
    // would drop this census to 1 write / 1 log total).
    await applyTo(makeCreature('Skeleton', 2), 10, ['Slashing'], [warlock1, warlock2], 'FiendWarlock2');
    expect(tempHpWrites()).toEqual([
      ['FiendWarlock1', 8, CAMPAIGN],
      ['FiendWarlock2', 4, CAMPAIGN],
    ]);
    expect(blessingLogs()).toEqual([
      [CAMPAIGN, logEntry('FiendWarlock1', 8, 'Goblin')],
      [CAMPAIGN, logEntry('FiendWarlock2', 4, 'Skeleton')],
    ]); // exact bytes per kill, campaign-routed — killer follows the deed
  });
});

describe('Dark One\'s Blessing — killer-only gate + 2024 proximity clause (per-ruleset)', () => {
  // Deterministic range-face control: clearAllMocks alone does not guarantee the
  // once-queue drains across tests; reset + re-default pins every leg to the
  // gridless-lentient TRUE face unless the leg opts out with
  // mockResolvedValueOnce(false) (CLA-337 lane idiom).
  beforeEach(() => {
    vi.clearAllMocks();
    isWithinRange.mockReset();
    isWithinRange.mockImplementation(async () => true);
  });
  afterEach(() => vi.restoreAllMocks());

  const victimDummy = { name: 'Goblin', computedStats: { resistances: [], immunities: [] } };

  it('5e: NON-killer warlock gets NOTHING and isWithinRange is NEVER consulted (the 5e disk row has no proximity clause — killer-only)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5); // rules default '5e'

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], 'FighterAlly');

    expect(tempHpWrites()).toEqual([]); // the non-killer warlock gets NOTHING
    expect(blessingRows()).toEqual([]);
    expect(isWithinRange).not.toHaveBeenCalled(); // the killer-only face never measures distance
  });

  it('2024 killer face: the warlock IS the attacker -> grants; distance NOT consulted (the own-kill clause carries no range requirement)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], 'FiendWarlock');

    expect(tempHpWrites()).toEqual([['FiendWarlock', 8, CAMPAIGN]]);
    expect(blessingLogs()).toEqual([[CAMPAIGN, logEntry('FiendWarlock', 8, 'Goblin')]]);
    expect(isWithinRange).not.toHaveBeenCalled();
  });

  it('2024 proximity face: SOMEONE ELSE kills within 10 ft -> grants; the warlock→victim name pair + 10 ft are pinned (CLA-337 idiom)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], 'FighterAlly');

    expect(isWithinRange).toHaveBeenCalledWith('FiendWarlock', 'Goblin', 10);
    expect(tempHpWrites()).toEqual([['FiendWarlock', 8, CAMPAIGN]]);
    expect(blessingLogs()).toEqual([[CAMPAIGN, logEntry('FiendWarlock', 8, 'Goblin')]]);
  });

  it('2024 proximity face OUT of range -> no grant, no log (the strict mapped-rig face: isWithinRange false)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    isWithinRange.mockResolvedValueOnce(false);
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], 'FighterAlly');

    expect(isWithinRange).toHaveBeenCalledWith('FiendWarlock', 'Goblin', 10);
    expect(tempHpWrites()).toEqual([]);
    expect(blessingRows()).toEqual([]);
  });

  it('2024 proximity face respects the ally guard: victim on the warlock\'s ally list -> no grant even in proximity (2024 disk: "an enemy")', async () => {
    getAllyList.mockReturnValue(['Goblin']);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], 'FighterAlly');

    expect(isWithinRange).toHaveBeenCalledWith('FiendWarlock', 'Goblin', 10); // distance gate ran...
    expect(tempHpWrites()).toEqual([]); // ...but the ally guard (hostility) still blocks the grant
    expect(blessingRows()).toEqual([]);
  });

  it('mixed ruleset party: someone else kills in proximity -> ONLY the 2024 warlock grants (per-row rules discrimination; the 5e row never reaches the distance seam)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock5e = makeFiendWarlock('Warlock5e', 3, 5);
    const warlock2024 = makeFiendWarlock('Warlock2024', 0, 4, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock5e, warlock2024, victimDummy], 'FighterAlly');

    expect(isWithinRange).toHaveBeenCalledTimes(1);
    expect(isWithinRange).toHaveBeenCalledWith('Warlock2024', 'Goblin', 10);
    expect(tempHpWrites()).toEqual([['Warlock2024', 4, CAMPAIGN]]); // 0 + 4 = 4 — the 5e warlock gets NOTHING
    expect(blessingLogs()).toEqual([[CAMPAIGN, logEntry('Warlock2024', 4, 'Goblin')]]);
  });

  it('null attackerName -> NO grant for anyone, proximity NEVER consulted (no attributable killer: neither disk clause can fire)', async () => {
    getAllyList.mockReturnValue([]);
    stubStore();
    const warlock = makeFiendWarlock('FiendWarlock', 3, 5, { rules: '2024' });

    await applyTo(makeCreature('Goblin', 5), 10, ['Slashing'], [warlock, victimDummy], null);

    expect(isWithinRange).not.toHaveBeenCalled();
    expect(tempHpWrites()).toEqual([]);
    expect(blessingRows()).toEqual([]);
  });
});