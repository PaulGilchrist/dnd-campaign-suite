// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// #1094 S18 — no-fallback pins for the monster spell-attack damage TYPE
// (Class A: the MA-0033 attack seam must NEVER invent a damage type).
// resolveSpellAttackPlan carried `spell.damage?.damage_type || 'Acid'` — a
// value-fabricating fallback on the game-value path: the literal flowed to
// executeMonsterSpellAttackCast → handleAttack → damage_type_primary
// (resistance resolution + the roll's damageType option) for any row missing
// an authored type. 'Acid' has no rules basis as a default. Disk census
// 2026-12-22 (#1094 S18): EVERY spell-attack row with a damage formula in
// BOTH spells.json (5e 11/11, 2024 44/44) authors damage.damage_type, and
// all six monster-castable spell-attack spells carry one — the guard is
// corrupt-only. The pins pair each corrupt face (missing key / empty-string
// damage_type → loud console.error refusal, 'automation blocked' log, ZERO
// runtime writes, NO fabricated 'Acid', no attack) with a same-lane
// byte-identity CONTROL (identical shape + authored type → the attack fires
// with the AUTHORED type and the 1/Day spend rides). Healthy cluster pins
// are cited, not re-driven here: spell-attack.test.jsx (real disk rows —
// Melf's Acid Arrow 'Acid', Witch Bolt 'Lightning', Ice Knife 'Piercing'),
// scorching-ray.test.jsx (real +8 brass row, 'Fire').
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';

// The real disk row the lane casts through (spell-attack.test.jsx /
// concentration-honest-absence.test.jsx recipe — every byte except the spell
// list stays the real adult-black row: save_dc 17 / save_type Charisma /
// spell_attack_bonus 9). The 1/Day Each tier makes the zero-spend proof
// load-bearing: a refused press must leak NO N/Day write.
const MONSTERS = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const ADULT_BLACK_ROW = MONSTERS.find(m => m.index === 'adult-black-dragon').actions.find(a => a.name === 'Spellcasting');

// #1094 S18 synth spell DB entries. The CORRUPT pair carries a damage
// formula with NO (or an EMPTY) damage_type — the retired `|| 'Acid'`
// fabrication faces. The CONTROL is the identical shape + an authored type.
const damageTypeSpells = vi.hoisted(() => {
  const base = { level: 1, range: '120 feet', attack_type: 'ranged' };
  return {
    missingType: { ...base, name: 'Missing Type Bolt', damage: { damage_at_slot_level: { 1: '2d10' } } },
    emptyType: { ...base, name: 'Empty Type Bolt', damage: { damage_type: '', damage_at_slot_level: { 1: '2d10' } } },
    healthy: { ...base, name: 'Healthy Type Bolt', damage: { damage_type: 'Fire', damage_at_slot_level: { 1: '2d10' } } },
  };
});

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Recipe (concentration-honest-absence.test.jsx): the mock serves the REAL
// spell DBs, plus the three #1094 S18 synth entries the lane needs.
vi.mock('../../services/ui/dataLoader.js', async () => {
  const { readFileSync: read } = await import('node:fs');
  const fiveE = JSON.parse(read('public/data/spells.json', 'utf8'));
  const y2024 = JSON.parse(read('public/data/2024/spells.json', 'utf8'));
  const synth = [damageTypeSpells.missingType, damageTypeSpells.emptyType, damageTypeSpells.healthy];
  return {
    loadSpells: vi.fn(version => Promise.resolve(version === '2024' ? [...y2024, ...synth] : [...fiveE, ...synth])),
  };
});

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const _popupHolder = { popupHtml: null };
  const _rollAttack = vi.fn();
  const _rollSavingThrow = vi.fn();
  const _setPopupHtml = vi.fn((val) => { _popupHolder.popupHtml = val; });

  const mockHook = vi.fn(() => ({
    popupHtml: _popupHolder.popupHtml,
    setPopupHtml: _setPopupHtml,
    rollAttack: _rollAttack,
    rollDamage: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: _rollSavingThrow,
    rollSkillCheck: vi.fn(),
    rollInitiative: vi.fn(),
    quickRollPlayerSave: vi.fn(),
  }));

  return { default: mockHook, _rollAttack, _rollSavingThrow, _setPopupHtml };
});

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ ...defaultConditionEffects })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => { store[`${characterKey}.${propertyName}`] = value; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
    useRuntimeValue: vi.fn((characterKey, propertyName) => store[`${characterKey}.${propertyName}`] ?? null),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
}));

import { addEntry } from '../../services/ui/logService.js';
import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

const rollAttack = useLoggedDiceRoll._rollAttack;
const rollSavingThrow = useLoggedDiceRoll._rollSavingThrow;
const setPopupHtml = useLoggedDiceRoll._setPopupHtml;

const MONSTER_NAME = 'Adult Black Dragon 1';

const ATTACK_ROW = {
  ...ADULT_BLACK_ROW,
  description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17, +9 to hit with spell attacks):<br><strong>1/Day Each:</strong> <em>Missing Type Bolt</em>, <em>Empty Type Bolt</em>, <em>Healthy Type Bolt</em>',
};

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function renderCaster() {
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', targetName: 'DivinationWizard', ac: 22 },
    { name: 'DivinationWizard', type: 'player', ac: 13 },
    { name: 'ElderPaladin', type: 'player', ac: 19 },
  ];
  const m = makeMonster({ name: 'Adult Black Dragon', actions: [ATTACK_ROW] });
  const props = makeProps(m, { creatureName: MONSTER_NAME, creatures });
  render(<MonsterCardModal {...props} />);
}

function press(spellName) {
  return act(async () => { fireEvent.click(linkByText(spellName)); });
}

function castEntry(abilityName) {
  return addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && e.abilityName === abilityName);
}

function blockedEntry(abilityName) {
  return addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'automation blocked' && e.abilityName === abilityName);
}

async function waitForBlocked(abilityName) {
  await waitFor(() => expect(blockedEntry(abilityName)).toBeDefined());
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
});

describe("#1094 S18 spell-attack damage_type — corrupt faces refuse loudly (no fabricated 'Acid', zero writes)", () => {
  // Class A no-fallback law (owner ruling B5-13): a corrupt row is refused
  // with a loud console.error naming the defect, an 'automation blocked' log
  // and the Spell Cast Refused popup — validation runs BEFORE the N/Day
  // spend, so the refusal leaks no charge and writes no fabricated
  // damage_type into the attack.
  it('MISSING damage_type key → refusal: loud console.error, Spell Cast Refused popup, automation-blocked log, NO rollAttack, NO cast log, ZERO runtime writes', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderCaster();
    expect(linkByText('Missing Type Bolt')).toBeTruthy();
    await press('Missing Type Bolt');
    await waitForBlocked('Missing Type Bolt');

    // zero attack write — the fabricated type never reaches the roll
    expect(rollAttack).not.toHaveBeenCalled();
    expect(rollSavingThrow).not.toHaveBeenCalled();
    // loud refusal naming the spell + the defect
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("[MonsterCardModal] Spell attack cast refused for 'Missing Type Bolt': no damage_type authored in spells.json")
    );
    // honest refusal popup
    const popup = setPopupHtml.mock.calls.map(c => String(c[0])).join('\n');
    expect(popup).toContain('Spell Cast Refused');
    expect(popup).toContain('no damage_type authored in spells.json');
    expect(popup).toContain('Nothing spent, no roll');
    // refusal log — honest reason, zero fabricated type
    expect(blockedEntry('Missing Type Bolt').description).toBe(
      'Adult Black Dragon 1 Missing Type Bolt spell attack refused — no damage_type authored in spells.json. Zero spend, no roll.'
    );
    expect(blockedEntry('Missing Type Bolt').description).not.toContain('Acid');
    // no ability_use cast log for the refused cast
    expect(castEntry('Missing Type Bolt')).toBeUndefined();
    // zero runtime writes — validation precedes the N/Day spend
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(Object.keys(runtime.store)).toHaveLength(0);
    consoleError.mockRestore();
  });

  it('EMPTY-STRING damage_type → same refusal (a falsy empty type was fabricated to \'Acid\' by the retired literal)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderCaster();
    expect(linkByText('Empty Type Bolt')).toBeTruthy();
    await press('Empty Type Bolt');
    await waitForBlocked('Empty Type Bolt');

    expect(rollAttack).not.toHaveBeenCalled();
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("[MonsterCardModal] Spell attack cast refused for 'Empty Type Bolt': no damage_type authored in spells.json")
    );
    expect(blockedEntry('Empty Type Bolt').description).toBe(
      'Adult Black Dragon 1 Empty Type Bolt spell attack refused — no damage_type authored in spells.json. Zero spend, no roll.'
    );
    expect(castEntry('Empty Type Bolt')).toBeUndefined();
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(Object.keys(runtime.store)).toHaveLength(0);
    consoleError.mockRestore();
  });
});

describe('#1094 S18 spell-attack damage_type — healthy-row control (byte-identity)', () => {
  // Same-lane control: the identical synth shape + an authored damage_type
  // proves the guard is byte-inert on healthy rows — the attack seam fires
  // with the AUTHORED type and the 1/Day spend rides exactly as before.
  it('CONTROL: authored damage_type → attack fires with the row\'s OWN type (+9, lv1 2d10 Fire), 1/Day spend rides, zero console errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderCaster();
    expect(linkByText('Healthy Type Bolt')).toBeTruthy();
    await press('Healthy Type Bolt');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const [name, bonus, options] = rollAttack.mock.calls[0];
    expect(name).toBe('Healthy Type Bolt');
    expect(bonus).toBe(9);
    expect(options.autoDamageFormula).toBe('2d10');
    expect(options.damageType).toBe('Fire');
    expect(options.isSpellDamage).toBe(true);
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();

    const entry = castEntry('Healthy Type Bolt');
    expect(entry.description).toBe(
      'Adult Black Dragon 1 casts Healthy Type Bolt via Spellcasting — level 1 ranged spell attack +9 vs DivinationWizard, formula 2d10. '
      + 'Delayed/miss-splash dice are GM-enforced for monsters.'
      + ' 1/Day use spent — 0 remaining today (resets at a long rest, GM-enforced for monsters).'
    );
    // the healthy 1/Day spend rides the runtime store (guard is byte-inert here)
    expect(runtime.store['Adult Black Dragon 1.monsterSpellUses']).toEqual({ 'Healthy Type Bolt': 1 });
    consoleError.mockRestore();
  });
});