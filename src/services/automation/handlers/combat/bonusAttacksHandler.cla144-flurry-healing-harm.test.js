// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:58:59
// CLA-144: Flurry of Healing and Harm — both numeric halves were dead:
// (1) Hand of Healing rolled the unparseable literal '1d12 + WIS modifier + 7'
// (unresolved WIS token + double append) → heal 0; (2) Hand of Harm automation
// was searched in specialActions only (it files under reactions at
// casting_time '1 reaction') AND applyDamageToTarget was called un-awaited
// (Promise.finalDamage === 0), so the CON save never armed.
//
// Lane ownership (bonusAttacksHandler trio):
// - THIS file owns: heal-formula resolution (incl. no-row fallback), Hand of
//   Harm automation lookup (all three homes: specialActions / reactions /
//   built automation.reactions, pinned via one it.each), scaling/alsoInflicts
//   on save outcome (the fixpass#417 derive-once two-leg contract —
//   registered token → registry label vs unregistered token → raw — pinned
//   via one it.each), the awaited applyDamageToTarget read (finalDamage≠raw
//   divergence pinned inside the save-success test), the hasFlurryHealingHarm
//   feature gate, the Owner Q13 (2026-12-19) healer-frame fix (heal-target
//   max resolution: PC bucket leg / monster row leg / unresolvable refusal —
//   the old `|| playerStats` healer-frame tail), and is the SOLE writer pin
//   of the runtime key 'flurryHealingHarmUses' decrement (single 7→6 and
//   multi-strike 2→1→0 order — absorbed from the main file's embedded
//   describe('Flurry of Healing and Harm integration') so that block in
//   bonusAttacksHandler.test.js can be dropped without losing coverage).
//   The mid-flurry heal→harm lane switch stays in the main file.
// - cla143 sibling owns: unarmed-die selection (resolveFlurryWeaponStats) +
//   rolled-vs-applied honesty. turnStartEffects pins the key's turn-start SET;
//   this lane owns the in-flurry DECREMENT writes.
// Note: the source's per-strike 'could not be resolved' refusal branch
// (registerHandOfHarmSave) is DEAD CODE — isHandOfHarmStrike already requires
// a truthy handOfHarmAuto — and stays BYTE-IDENTICAL as the in-file template.
// The LIVE unresolvable-automation face now REFUSES CLEANLY per SESSION 10
// ruling #7 (A) (2026-12-15): zero application (no strikes/damage/saves/
// writes/riders) + the PP58 W13=A refusal row (byte-identical) + the
// automation_info refusal popup. Pinned below, alongside the live 0-damage
// refusal.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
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

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
  buildSaveDc: vi.fn(),
}));

import { applyFlurryOfBlows } from './bonusAttacksHandler.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { applyHealingDirectly } from '../../common/healingRoll.js';
import { createSaveListener, buildSaveDc } from '../../common/savePrompt.js';
import { endInvisibilityOnHostileAction } from '../../../rules/features/invisibilityService.js';

const campaignName = 'test-campaign';
const mapName = 'test-map';

const flurryAction = {
  name: 'Heightened Flurry of Blows',
  automation: {
    type: 'bonus_attacks',
    attacks: 3,
    attackType: 'unarmed_strike',
  },
};

// Raw classes.json Warrior of Mercy shapes (2024).
const handOfHealingAuto = {
  type: 'healing',
  healExpression: 'martial_arts_die + WIS modifier',
  action: 'bonus_action',
  resourceCost: 'focus_point',
  casting_time: '1 bonus action',
};

const handOfHarmAuto = {
  type: 'reaction_damage',
  trigger: 'creature_within_5ft_hits_on_attack_roll',
  damageExpression: '1d6',
  damageType: 'Necrotic',
  saveType: 'CON',
  saveDc: 'ability',
  scaling: { 11: '2d6', 17: '3d6' },
  resourceCost: 'focus_point',
  alsoInflicts: 'disadvantage_next_attack',
  casting_time: '1 reaction',
};

// lv20 2024 Mercy monk: martial_arts_die d12, WIS 24 → +7. Hand of Healing
// lands in bonusActions, Hand of Harm in reactions (NOT specialActions).
function makeMercyMonk(overrides = {}) {
  return {
    name: 'Disciplined_Monk',
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Wisdom', bonus: 7 }, { name: 'Constitution', bonus: 2 }],
    attacks: [
      { name: 'Unarmed Strike', type: 'Action', weaponType: 'unarmed', hitBonus: 11, damage: '1d12+5', damageType: 'Bludgeoning' },
    ],
    class: { name: 'Monk', class_levels: [{ level: 20, martial_arts_die: 12 }] },
    bonusActions: [{ name: 'Hand of Healing', automation: handOfHealingAuto }],
    reactions: [{ name: 'Hand of Harm', automation: handOfHarmAuto }],
    specialActions: [{ name: 'Flurry of Healing and Harm' }],
    automation: { actions: [], reactions: [] },
    ...overrides,
  };
}

function makeCombatSummary() {
  return {
    creatures: [
      { name: 'Bandit 1', currentHp: 80, maxHp: 80, ac: 12 },
      // Owner Q13 heal-target shape: a PC ally rides the cs row as a 1/1
      // placeholder (campaign-select re-seed — healingHandler.js
      // resolveTargetMaxHp comment); the player max is the runtime
      // 'hitPoints' bucket seeded by usesCounter below.
      { name: 'AasimarTest', type: 'player', currentHp: 25, maxHp: 1, ac: 15 },
    ],
  };
}

function usesCounter(n) {
  getRuntimeValue.mockImplementation((key, field, _cn) => {
    if (key === 'Disciplined_Monk' && field === 'flurryHealingHarmUses') return n;
    // Owner Q13: AasimarTest's PC max lives in the runtime 'hitPoints'
    // bucket (its cs row is the 1/1 placeholder) — the canonical PC leg.
    if (key === 'AasimarTest' && field === 'hitPoints') return 40;
    return null;
  });
}

// Every harm-lane test needs a numeric attack roll and a deterministic
// necrotic roll: '1d12+5' is the strike, anything else is the 3d6 harm dice.
function strikeAndHarmRolls() {
  rollExpression.mockImplementation(f => (f === '1d12+5' ? { total: 14, rolls: [9], modifier: 5 } : { total: 10, rolls: [4, 3, 3], modifier: 0 }));
}

function dispatchSaveResult(promptId, success) {
  window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, success, roll: 5, total: 7 } }));
}

describe('CLA-144 Hand of Healing — numeric formula resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCombatSummary());
    getTargetFromAttacker.mockReturnValue({ name: 'Bandit 1' });
    rollD20.mockReturnValue(18);
    // Heal-target frame (Owner Q13): AasimarTest at 25/40 — a 15 heal lands
    // exactly at the bucket cap (newHp 40).
    applyHealingDirectly.mockReturnValue({ newHp: 40, actualHeal: 15 });
    applyDamageToTarget.mockResolvedValue({ finalDamage: 15, newHp: 65 });
    usesCounter(7);
  });

  it('rolls a fully numeric heal formula (no literal WIS token) and applies heal > 0', async () => {
    rollExpression.mockImplementation(f => (/^\d+d\d+ [+-] \d+$/.test(f) ? { total: 15, rolls: [8], modifier: 7 } : null));

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // Exactly one roll, fully numeric — the original defect was the literal
    // '1d12 + WIS modifier + 7' (unresolved token + double append).
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('1d12 + 7');
    // Owner Q13 (PC leg): the 5th arg is the TARGET's own max — the runtime
    // 'hitPoints' bucket (40), never the healer's frame, never the 1/1
    // placeholder row.
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'AasimarTest', 15, campaignName, 40);
    const healRoll = addEntry.mock.calls.find(c => c[1].type === 'roll' && c[1].name === 'Hand of Healing');
    expect(healRoll[1].formula).toBe('1d12 + 7');
    expect(healRoll[1].total).toBe(15);
    const healHp = addEntry.mock.calls.find(c => c[1].type === 'hp_change' && c[1].isHealing === true);
    expect(healHp[1].delta).toBe(15);
    expect(healHp[1].note).toContain('Hand of Healing');
    // The hp_change row stamps the target's OWN ceiling (Owner Q13).
    expect(healHp[1].maxHp).toBe(40);
    // The ONLY runtime write is the single decrement.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'flurryHealingHarmUses', 6, campaignName);
  });

  // fixpass#383: negative-WIS sign-fold — LIVENESS LIVE ON THE SHIPPED FACE.
  // parseExpression strips whitespace BEFORE its ([+-]\d+)+ tail match
  // (diceRoller.js:82-87), so BOTH the shipped spaced default ('1d12 + -1')
  // and a no-space authored shape ('1d12+-1') hit the "+-" collision and roll
  // null → heal 0 + the null-branch console.error. The filed line's
  // "spaced default is safe" premise was FALSE — the parser is
  // whitespace-insensitive. The gates below roll through the REAL
  // parseExpression (vi.importActual), so a collision shape deterministically
  // rolls null here exactly as it would in production. Both authored shapes
  // ride the ONE fold regex (\s*\+\s*WIS modifier) — pinned as one it.each.
  it.each([
    { label: 'shipped spaced default', healExpression: 'martial_arts_die + WIS modifier', rawFold: '1d12 + -1' },
    { label: 'no-space authored shape', healExpression: 'martial_arts_die+WIS modifier', rawFold: '1d12+-1' },
  ])('negative-WIS monk, $label: the fold consumes the "+" — a rollable formula reaches rollExpression and the heal is non-zero', async ({ healExpression, rawFold }) => {
    const { parseExpression } = await vi.importActual('../../../dice/diceRoller.js');
    rollExpression.mockImplementation(f => {
      const parsed = parseExpression(f);
      return parsed ? { total: 8 + parsed.modifier, rolls: [8], modifier: parsed.modifier } : null;
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({
        abilities: [{ name: 'Wisdom', bonus: -1 }, { name: 'Constitution', bonus: 2 }],
        bonusActions: [{ name: 'Hand of Healing', automation: { ...handOfHealingAuto, healExpression } }],
      }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // The raw fold must NEVER reach the roll seam...
    expect(rollExpression).not.toHaveBeenCalledWith(rawFold);
    // ...the sign-aware fold delivers '1d12-1' — rollable (modifier -1).
    expect(rollExpression).toHaveBeenCalledWith('1d12-1');
    // The heal lands: die face 8 + modifier -1 = 7, non-zero.
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'AasimarTest', 7, campaignName, 40);
    const healRoll = addEntry.mock.calls.find(c => c[1].type === 'roll' && c[1].name === 'Hand of Healing');
    expect(healRoll[1].formula).toBe('1d12-1');
    expect(healRoll[1].total).toBe(7);
    // The null-face console.error never fires.
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // Absorbed from main bonusAttacksHandler.test.js integration block: the
  // per-strike threading of the uses counter (2→1→0, never re-read) is
  // pinned ONLY here — single-strike 7→6 above does not cover it.
  it('decrements flurryHealingHarmUses for each healing strike (2→1→0)', async () => {
    rollExpression.mockImplementation(f => (/^\d+d\d+ [+-] \d+$/.test(f) ? { total: 15, rolls: [8], modifier: 7 } : null));
    usesCounter(2);

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 2 }, numAttacks: 2, healingTarget: 'AasimarTest',
    });

    expect(applyHealingDirectly).toHaveBeenCalledTimes(2);
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'AasimarTest', 15, campaignName, 40);
    // Healing strikes never take the damage lane.
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    // The ONLY runtime writes are the threaded decrement, in strict order.
    expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'Disciplined_Monk', 'flurryHealingHarmUses', 1, campaignName);
    expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'Disciplined_Monk', 'flurryHealingHarmUses', 0, campaignName);
  });

  it('falls back to the canonical numeric formula when no Hand of Healing row exists', async () => {
    rollExpression.mockImplementation(f => (/^\d+d\d+ [+-] \d+$/.test(f) ? { total: 15, rolls: [8], modifier: 7 } : null));

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk({ bonusActions: [] }), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    expect(rollExpression).toHaveBeenCalledWith('1d12 + 7');
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'AasimarTest', 15, campaignName, 40);
  });

  // Owner Q13 (2026-12-19) healer-frame fix — monster leg: the target max
  // rides the combatSummary row (Bandit 1: 80). RAW (2024 PHB p.104,
  // Warrior of Mercy): Hand of Healing restores the TOUCHED CREATURE's Hit
  // Points — the ceiling is the target's own max, never the healer's frame
  // (the old `|| playerStats` tail fabricated it). Bandit 1 sits at full
  // (80/80), so the heal clamps to 0 against its own row max — this test also
  // carries the absorbed stamp-law pin (2026-11-14 MM, healingRoll.js:88):
  // a clamped rider logs its honest delta-0 row, NEVER stamps isHealing:true,
  // and the use still burns.
  it('heals a monster target against the combatSummary row max — clamped at the cap: honest delta-0/isHealing:false row, use still consumed', async () => {
    rollExpression.mockImplementation(f => (/^\d+d\d+ [+-] \d+$/.test(f) ? { total: 15, rolls: [8], modifier: 7 } : null));
    applyHealingDirectly.mockReturnValue({ newHp: 80, actualHeal: 0 });

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'Bandit 1',
    });

    // The 5th arg is the row max (80) — the canonical monster leg.
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'Bandit 1', 15, campaignName, 80);
    // The hp_change row stamps the target's own ceiling (80) + the honest
    // delta-0 / isHealing:false faces at the cap.
    const healHp = addEntry.mock.calls.find(c => c[1].type === 'hp_change' && String(c[1].note).includes('Hand of Healing'));
    expect(healHp[1].maxHp).toBe(80);
    expect(healHp[1].delta).toBe(0);
    expect(healHp[1].isHealing).toBe(false);
    // The clamped heal still consumes the use — the ONLY runtime write.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'flurryHealingHarmUses', 6, campaignName);
  });

  // Owner Q13 (2026-12-19) healer-frame fix — unresolvable face: a heal
  // target with neither a combatSummary row max nor a runtime 'hitPoints'
  // bucket REFUSES the heal leg loudly (massHeal fixpass#397 no-fabrication
  // law): zero application, no heal roll, no writes, the use NOT consumed.
  // The old code silently fabricated the healer's frame as the ceiling here.
  it('unresolvable heal-target max: refuses the heal leg loudly — zero application, use not consumed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    rollExpression.mockImplementation(f => (/^\d+d\d+ [+-] \d+$/.test(f) ? { total: 15, rolls: [8], modifier: 7 } : null));
    usesCounter(3);

    const result = await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'PhantomAlly',
    });

    // Loud refusal naming the defect.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unresolvable target maxHp'));
    // Zero application: no heal roll, no heal write, no hp_change row, no
    // uses decrement (nothing spent — the replaced strike applied nothing).
    expect(rollExpression).not.toHaveBeenCalled();
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry.mock.calls.filter(c => c[1].type === 'hp_change')).toHaveLength(0);
    // The strike still rolled/logged as an attack (the established
    // heal-strike design), but applied nothing.
    expect(result.payload.description).toContain('No damage');
    errSpy.mockRestore();
  });

  // No-fallback law (B5-13 / charter Class A — the automationExpressions
  // resolveMartialArtsDie template): the fabricated `|| 4` martial-arts-die
  // default in the heal-formula fold is retired — an absent or corrupt die
  // REFUSES the heal leg loudly (the Q13-shape above: zero application, no heal
  // roll, no writes, the use NOT consumed), never a silent fabricated 1d4 heal
  // laundered through `healResult?.total || 0`.
  it.each([
    // One row per guard clause (undefined / !isInteger / <= 0). The former
    // 'abc' row rode the SAME !isInteger clause as the fractional row
    // (Number('abc') is NaN — refused identically) and was dropped as
    // redundant (2026-12-24 trim).
    ['the die is absent', { level: 20 }],
    ['the die is 0', { level: 20, martial_arts_die: 0 }],
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
    // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
    // isFinite (the finite-and-positive contract admitted it before).
    ['the die is a FRACTIONAL 1.5', { level: 20, martial_arts_die: 1.5 }],
  ])('missing/corrupt martial-arts die (%s): refuses the heal leg loudly — zero application, use not consumed', async (_label, classLevelEntry) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({ class: { name: 'Monk', class_levels: [classLevelEntry] } }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // Loud refusal naming the defect.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('martial arts die is missing or corrupt'));
    // Zero application: no heal roll, no heal write, no hp_change row, no uses
    // decrement (nothing spent — the replaced strike applied nothing).
    expect(rollExpression).not.toHaveBeenCalled();
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry.mock.calls.filter(c => c[1].type === 'hp_change')).toHaveLength(0);
    // The strike still rolled/logged as an attack (the established heal-strike
    // design), but applied nothing.
    expect(result.payload.description).toContain('No damage');
    errSpy.mockRestore();
  });

  // No-fallback law (B5-13 / charter Class A — modifier-laundering census):
  // the `|| 0` tail in the heal-formula fold LAUNDERED a missing/corrupt
  // Wisdom row into a fabricated +0 ('1d12 + 0') that rolled into a resolving
  // heal write + hp_change row + uses decrement. The die face is validate-
  // first (dieRefusal above); the WIS face gets the SAME refusal shape — zero
  // application, no heal roll, no writes, the use NOT consumed. Rules-true
  // 0/negative WIS is finite and folds signed unchanged (the -1 sign-aware
  // fold leg is pinned above; the 0 face below pins the pass-through).
  it.each([
    ['missing Wisdom row', []],
    ['Wisdom row without bonus', [{ name: 'Wisdom' }]],
    ['non-numeric Wisdom bonus', [{ name: 'Wisdom', bonus: 'abc' }]],
  ])('missing/corrupt Wisdom modifier (%s): refuses the heal leg loudly — zero application, use not consumed', async (_label, abilities) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({ abilities }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // Loud refusal naming the defect.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Wisdom modifier is missing or corrupt'));
    // Zero application: no heal roll, no heal write, no hp_change row, no uses
    // decrement (nothing spent — the replaced strike applied nothing).
    expect(rollExpression).not.toHaveBeenCalled();
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry.mock.calls.filter(c => c[1].type === 'hp_change')).toHaveLength(0);
    // The strike still rolled/logged as an attack (the established heal-strike
    // design), but applied nothing.
    expect(result.payload.description).toContain('No damage');
    errSpy.mockRestore();
  });

  it('folds a rules-true 0 Wisdom modifier unchanged — the "1d12 + 0" formula rolls and the heal lands', async () => {
    rollExpression.mockReturnValue({ total: 12, rolls: [12], modifier: 0 });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({ abilities: [{ name: 'Wisdom', bonus: 0 }, { name: 'Constitution', bonus: 2 }] }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // String(0) folds byte-identically — the finite 0 rides the in-place
    // substitution (the sign-aware leg only fires for wisBonus < 0).
    expect(rollExpression).toHaveBeenCalledWith('1d12 + 0');
    expect(applyHealingDirectly).toHaveBeenCalledWith(expect.any(Object), 'AasimarTest', 12, campaignName, 40);
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // No-fallback law (charter Class A — fixpass#1054, the #1047 A13 roll-tail
  // shape): the `healResult?.total || 0` tail FABRICATED a heal 0 — it
  // console.error'd the null roll but CONTINUED: applyHealingDirectly(0) + a
  // delta-0 hp_change row + a rolls:[] roll row + the uses decrement —
  // fabricated writes for a roll that never happened. The null roll also
  // reached logFlurryStrikeRolls' `|| []`/`|| 0` tails through this leg's
  // damageResult.rollResult (the coupled face, fixed in the same dispatch).
  // The roll-null face now REFUSES the heal leg (the Q13-shape): loud
  // console.error, zero writes, use NOT consumed.
  it('corrupt heal formula (rollExpression null): refuses the heal leg loudly — zero writes, use not consumed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The authored healExpression is unparseable junk — the #945 null contract.
    rollExpression.mockReturnValue(null);
    usesCounter(3);

    const result = await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({
        bonusActions: [{ name: 'Hand of Healing', automation: { ...handOfHealingAuto, healExpression: 'garbage' } }],
      }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // Loud refusal naming the defect + the corrupt face.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('the heal roll returned no valid result'), expect.objectContaining({ healingTarget: 'AasimarTest', resolvedHealFormula: 'garbage' }));
    // Zero application: no heal write, no hp_change row, no uses decrement
    // (nothing spent — the replaced strike applied nothing).
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry.mock.calls.filter(c => c[1].type === 'hp_change')).toHaveLength(0);
    // The strike still rolled/logged as an attack (the established heal-strike
    // design), but applied nothing.
    expect(result.payload.description).toContain('No damage');
    errSpy.mockRestore();
  });

  // Absorbed from main bonusAttacksHandler.test.js integration block: the
  // hasFlurryHealingHarm gate is pinned ONLY here. Counter readability must
  // not matter — the gate is the specialActions row, not the uses value.
  it('does not apply Flurry of Healing and Harm when player lacks the feature', async () => {
    rollExpression.mockReturnValue({ total: 14, rolls: [9], modifier: 5 });

    const result = await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk({ specialActions: [] }), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1, healingTarget: 'AasimarTest',
    });

    // Plain unarmed-strike damage lane only: no heal, no harm save, zero writes.
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(result.handOfHarmSavePromises).toBeUndefined();
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
  });
});

describe('CLA-144 Hand of Harm — save arms from every automation home', () => {
  // The listener removes itself as its LAST act (after any awaited harm
  // application), so spying on removeEventListener gives every save-outcome
  // test an observable condition for vi.waitFor — no bare setTimeout flushes.
  // The save-armed it.each never dispatches a result, so afterEach also
  // detaches whatever listeners each test registered (leaked 'p1' listeners
  // would otherwise re-fire on later dispatches and inflate write censuses).
  let addListenerSpy;
  let removeListenerSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    addListenerSpy = vi.spyOn(window, 'addEventListener');
    removeListenerSpy = vi.spyOn(window, 'removeEventListener');
    getCombatSummary.mockReturnValue(makeCombatSummary());
    getTargetFromAttacker.mockReturnValue({ name: 'Bandit 1' });
    rollD20.mockReturnValue(18);
    // Realistic buildSaveDc stand-in: rows carry saveDc 'ability' (the mock
    // resolves the WIS DC to 21); the built reaction already carries 21.
    buildSaveDc.mockImplementation(auto => (typeof auto.saveDc === 'number' ? auto.saveDc : 21));
    createSaveListener.mockReturnValue({ promptId: 'p1', promise: Promise.resolve({ promptId: 'p1', success: false }) });
    usesCounter(0);
  });

  afterEach(() => {
    for (const [type, handler] of addListenerSpy.mock.calls) {
      if (type === 'save-result') window.removeEventListener('save-result', handler);
    }
    addListenerSpy.mockRestore();
    removeListenerSpy.mockRestore();
  });

  // CLA-144 defect 2: a specialActions-only lookup missed the reaction-filed
  // row and the save never armed. All three homes in resolveHandOfHarmAutomation
  // must arm the identical save.
  it.each([
    {
      home: 'the specialActions row (saveAbility stamped WIS for the monk)',
      monk: () => makeMercyMonk({
        reactions: [],
        specialActions: [
          { name: 'Flurry of Healing and Harm' },
          { name: 'Hand of Harm', automation: handOfHarmAuto },
        ],
      }),
      // fixpass#345: this branch now stamps WIS exactly like the reactions
      // branch — an 'ability' DC from a specialActions home resolves Wisdom.
      checkDcArg: arg => expect(arg).toMatchObject({ saveDc: 'ability', saveAbility: 'WIS' }),
    },
    {
      home: 'the reactions row (saveAbility stamped WIS for the monk)',
      monk: () => makeMercyMonk(),
      checkDcArg: arg => expect(arg).toMatchObject({ saveDc: 'ability', saveAbility: 'WIS' }),
    },
    {
      home: 'the built automation.reactions row (resolved DC + scaled dice)',
      monk: () => makeMercyMonk({
        reactions: [{ name: 'Hand of Harm' }],
        automation: { actions: [], reactions: [{ ...handOfHarmAuto, name: 'Hand of Harm', damageExpression: '3d6', saveDc: 21, saveAbility: 'WIS' }] },
      }),
      checkDcArg: arg => expect(arg).toMatchObject({ saveDc: 21 }),
    },
  ])('arms the CON save vs DC 21 on 3d6 when Hand of Harm resolves from $home', async ({ monk, checkDcArg }) => {
    strikeAndHarmRolls();
    applyDamageToTarget.mockResolvedValue({ finalDamage: 14, newHp: 66 });

    const result = await applyFlurryOfBlows({
      action: flurryAction, playerStats: monk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    checkDcArg(buildSaveDc.mock.calls[0][0]);
    expect(createSaveListener).toHaveBeenCalledTimes(1);
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
      targetName: 'Bandit 1',
      attackerName: 'Disciplined_Monk',
      saveType: 'CON',
      saveDc: 21,
      sourceName: 'Heightened Flurry of Blows',
      damageFormula: '3d6',
      damageType: 'Necrotic',
    });
    // The save promise is surfaced to the caller so the UI can await it.
    expect(result.handOfHarmSavePromises).toHaveLength(1);
  });

  // SESSION 10 ruling #7 (A) REFUSE CLEANLY (2026-12-15): the fourth lookup
  // outcome — the feature-holder whose Hand of Harm automation misses ALL
  // THREE homes — used to apply FULL flurry damage with NO CON save armed
  // (PP58/W13=A 2026-11-30 landed the row half; the 🗑 behavior carve-out is
  // now closed). The no-fallback doctrine forbids the degraded effect: the
  // whole Flurry of Healing and Harm usage refuses — zero application (no
  // rolls, no damage, no heal, no save, no runtime writes, no riders),
  // exactly one hand_of_harm_refused row (the PP58 row reused byte-
  // identically: token + reason) and the automation_info refusal popup per
  // the file's handle() idiom + armorOfAgathys MA-1215. Data-gated
  // reachability (Cat-2 latent): both disk rows exist in 2024 classes.json
  // (Flurry lv11 passive / Hand of Harm lv3) — the face is reachable via
  // legacy/edited character JSON missing the Hand of Harm row.
  it('unresolvable Hand of Harm automation: refuses cleanly — zero application, one W13=A refusal row, refusal popup', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    strikeAndHarmRolls();
    applyDamageToTarget.mockResolvedValue({ finalDamage: 14, newHp: 66 });

    const result = await applyFlurryOfBlows({
      action: flurryAction,
      // Flurry of Healing and Harm held; Hand of Harm absent from all three
      // homes (specialActions row, reactions row, built automation.reactions).
      playerStats: makeMercyMonk({ reactions: [] }),
      campaignName, _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    // The loud console face survives alongside the row (MA-1215 idiom).
    expect(errSpy).toHaveBeenCalled();
    // ZERO-application census: nothing rolls, nothing applies, nothing writes.
    expect(rollD20).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(applyHealingDirectly).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    expect(result.handOfHarmSavePromises).toBeUndefined();
    // The ONLY campaign-log row is the refusal — no attack/damage/hp/
    // ability_use rows.
    expect(addEntry).toHaveBeenCalledTimes(1);
    // Exactly one hand_of_harm_refused row — full census; the PP58 row is
    // reused byte-identically (token + reason), fired in setup BEFORE any
    // (here: zero) application.
    const refusals = addEntry.mock.calls.filter(c => c[1].automationType === 'hand_of_harm_refused');
    expect(refusals).toHaveLength(1);
    expect(refusals[0]).toEqual([campaignName, {
      type: 'automation',
      automationType: 'hand_of_harm_refused',
      reason: 'automation_unresolvable',
      characterName: 'Disciplined_Monk',
      abilityName: 'Hand of Harm',
      description: 'Hand of Harm refused: the automation could not be resolved — no Constitution save will be armed for this Flurry of Healing and Harm. Nothing spent.',
      timestamp: expect.any(Number),
    }]);
    // The refusal popup — the file's automation_info idiom, the
    // user-visible face of the refusal.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Heightened Flurry of Blows',
        description: 'Hand of Harm refused: the automation could not be resolved — Flurry of Healing and Harm is refused cleanly (no strikes, no damage, no Constitution save). Nothing spent.',
      },
    });
    errSpy.mockRestore();
  });

  // fixpass#417 derive-once contract pin — BOTH legs in one it.each: the
  // condition row DERIVES from the same token the te row commits (one
  // `inflicted` const feeding both consumers). A REGISTERED token logs its
  // REGISTRY LABEL ('disadvantage_next_attack' → 'Disadv On Next Attack Roll',
  // targetEffectDefinitions.js) — never the old hardcoded prose
  // 'Disadvantage on next attack roll', never the raw token. An UNREGISTERED
  // token logs its RAW value — the data truth (getEffectDefinition returns
  // undefined for unknown keys). Mirrors #416's two-leg contract in
  // reactionDamageHandler.test.js (the 'frightened' fixture token). The
  // registered row also carries the full failed-save damage-lane pins
  // (scaled 3d6, awaited apply, roll/hp rows, te commit).
  it.each([
    { label: 'a REGISTERED token derives the registry label', token: 'disadvantage_next_attack', expectedCondition: 'Disadv On Next Attack Roll' },
    { label: 'an UNREGISTERED token derives its raw value', token: 'frightened', expectedCondition: 'frightened' },
  ])('failed save: $label — harm applies, the te commits, the condition row logs honestly', async ({ token, expectedCondition }) => {
    strikeAndHarmRolls();
    applyDamageToTarget.mockResolvedValue({ finalDamage: 14, newHp: 66 });

    await applyFlurryOfBlows({
      action: flurryAction,
      playerStats: makeMercyMonk({
        reactions: [{ name: 'Hand of Harm', automation: { ...handOfHarmAuto, alsoInflicts: token } }],
      }),
      campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    dispatchSaveResult('p1', false);
    // Listener removes itself after any awaited harm application completes.
    await vi.waitFor(() => expect(removeListenerSpy).toHaveBeenCalledWith('save-result', expect.any(Function)));

    expect(rollExpression).toHaveBeenCalledWith('3d6');
    // Call 1 = the strike; call 2 = the awaited harm application.
    expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
    expect(applyDamageToTarget.mock.calls[1]).toEqual([
      expect.any(Object), 'Bandit 1', 10, ['Necrotic'],
      expect.objectContaining({ campaignName, attackerName: 'Disciplined_Monk' }),
    ]);
    const harmRoll = addEntry.mock.calls.find(c => c[1].type === 'roll' && c[1].name === 'Hand of Harm');
    expect(harmRoll[1].formula).toBe('3d6');
    expect(harmRoll[1].total).toBe(10);
    const harmHp = addEntry.mock.calls.find(c => c[1].type === 'hp_change' && String(c[1].note).includes('Hand of Harm'));
    expect(harmHp[1].delta).toBe(-14);
    expect(harmHp[1].currentHp).toBe(66);
    // The ONLY runtime write is the te row, carrying the same token.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue.mock.calls[0]).toEqual([
      'campaign', 'targetEffects',
      [expect.objectContaining({ target: 'Bandit 1', source: 'Heightened Flurry of Blows', option: token, effect: token, duration: 'until_used' })],
      campaignName,
    ]);
    // Full-row toEqual per this file's pin idiom: the condition row carries
    // the derived face — registry label for a registered token, the raw token
    // for an unregistered one.
    const condLog = addEntry.mock.calls.find(c => c[1].type === 'condition' && c[1].action === 'applied');
    expect(condLog[1]).toEqual({
      type: 'condition',
      characterName: 'Bandit 1',
      action: 'applied',
      condition: expectedCondition,
      reason: "Disciplined_Monk's Hand of Harm (Heightened Flurry of Blows, failed Constitution save)",
      timestamp: expect.any(Number),
    });
  });

  // Doubles as the awaited-applyDamageToTarget pin: the strike mocks
  // finalDamage 8 ≠ rolled 14, so an un-awaited Promise read would show
  // '0 damage' here (the original CLA-144 defect).
  it('successful save: no harm roll, no harm damage, zero writes', async () => {
    strikeAndHarmRolls();
    applyDamageToTarget.mockResolvedValue({ finalDamage: 8, newHp: 72 });
    createSaveListener.mockReturnValue({ promptId: 'p2', promise: Promise.resolve({ promptId: 'p2', success: true }) });

    const result = await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    // Awaited read: popup and hp row carry the finalDamage (8), not raw (14).
    expect(result.payload.description).toContain('8 damage');
    const hpChange = addEntry.mock.calls.find(c => c[1].type === 'hp_change' && c[1].targetName === 'Bandit 1');
    expect(hpChange[1].delta).toBe(-8);

    dispatchSaveResult('p2', true);
    // Success path does no async work — the self-removal flushes the listener.
    await vi.waitFor(() => expect(removeListenerSpy).toHaveBeenCalledWith('save-result', expect.any(Function)));

    expect(rollExpression).not.toHaveBeenCalledWith('3d6');
    // Only the strike's damage application happened.
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('0-damage strike: no save prompted, honest hand_of_harm_refused logged', async () => {
    strikeAndHarmRolls();
    applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 80 });

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    expect(createSaveListener).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    const refusal = addEntry.mock.calls.find(c => c[1].automationType === 'hand_of_harm_refused');
    expect(refusal).toBeDefined();
    expect(refusal[1].description).toContain('dealt 0 damage');
  });

  // No-fallback law (charter Class A — fixpass#1054, the #1047 A13 roll-tail
  // shape): the `damageResult2?.total || 0` tail FABRICATED a 0 necrotic roll
  // for an unparseable damageExpression, and the `<= 0` return made the
  // corrupt roll SILENT — zero faces, indistinguishable from a legal 0. The
  // roll-null face now refuses loudly with zero writes; the save still armed
  // (the save failure is a real player event), the harm damage leg stops.
  it('corrupt Hand of Harm damage formula (rollExpression null): refuses the harm leg loudly — no harm apply, no rows, no te commit', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // The strike rolls normally ('1d12+5'); the harm '3d6' rolls null (#945).
    rollExpression.mockImplementation(f => (f === '1d12+5' ? { total: 14, rolls: [9], modifier: 5 } : null));
    applyDamageToTarget.mockResolvedValue({ finalDamage: 14, newHp: 66 });

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    dispatchSaveResult('p1', false);
    // Listener removes itself after any awaited harm application completes.
    await vi.waitFor(() => expect(removeListenerSpy).toHaveBeenCalledWith('save-result', expect.any(Function)));

    // Loud refusal naming the defect + the corrupt formula.
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('the Hand of Harm roll returned no valid result'), '3d6', null);
    // The strike applied (1 call); the harm leg refused — no second apply.
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    // No harm roll row, no harm hp_change row, no alsoInflicts te commit.
    expect(addEntry.mock.calls.some(c => c[1].name === 'Hand of Harm')).toBe(false);
    expect(addEntry.mock.calls.some(c => c[1].type === 'hp_change' && String(c[1].note).includes('Hand of Harm'))).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });

  // No-fallback law (charter Class A — fixpass#1054, the #1047 A14 apply-tail
  // shape — the same guard applyFlurryAttackDamage carries): an INTERCEPTED
  // row carries no finalDamage (the applied amount rides damageDealt —
  // applyDamage.js:852); the old `harmApplyResult.finalDamage || 0`
  // fabricated a 0 outcome and the lane continued (roll row, hp_change row,
  // alsoInflicts te commit) against the engine's stop contract. The guard
  // refuses loudly before every row/write. (The #667-style damageDealt read is
  // a SEPARATE later dispatch — the #1051 intercept-blind extension.)
  it('Hand of Harm on an intercepted apply row (no finalDamage): refuses the harm leg loudly — no rows, no te commit', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    strikeAndHarmRolls();
    // The strike resolves normally; the harm apply lands on a Relentless
    // Endurance intercept row — no finalDamage face at all.
    applyDamageToTarget
      .mockResolvedValueOnce({ finalDamage: 14, newHp: 66 })
      .mockResolvedValueOnce({ newHp: 1, intercepted: true, damageDealt: 10, interceptedFeature: 'Relentless Endurance' });

    await applyFlurryOfBlows({
      action: flurryAction, playerStats: makeMercyMonk(), campaignName,
      _mapName: mapName, distribution: { 'Bandit 1': 1 }, numAttacks: 1,
    });

    dispatchSaveResult('p1', false);
    await vi.waitFor(() => expect(removeListenerSpy).toHaveBeenCalledWith('save-result', expect.any(Function)));

    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('applyDamageToTarget returned no damage result'), 'Bandit 1', 10, expect.objectContaining({ intercepted: true }));
    expect(addEntry.mock.calls.some(c => c[1].name === 'Hand of Harm')).toBe(false);
    expect(addEntry.mock.calls.some(c => c[1].type === 'hp_change' && String(c[1].note).includes('Hand of Harm'))).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
