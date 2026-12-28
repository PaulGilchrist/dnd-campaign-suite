// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// MA-0033 + MA-0245 dragon spell-attack lanes.
// MA-0033: Adult Black Dragon Spellcasting — Melf's Acid Arrow (level 3
// version) is a RANGED SPELL ATTACK (+9), not a save spell. The per-spell
// chip must resolve through the attack seam: d20+9 vs the armed target, lv3
// upcast 5d4 from the authored "(level 3 version)" prose, spell-named log,
// isSpellDamage marker — never a block-save prompt or "Half damage"
// boilerplate. Melf's/Witch Bolt exist ONLY in 2024 spells.json, so this is
// also the 5e-first → 2024-fallback lookup face (findMonsterSpell).
// MA-0245: Ancient Silver Dragon — 5e Ice Knife carries attack_type ranged
// AND a DEX dc; the attack seam must win the routing and the +15 bonus must
// resolve from row prose (no spell_attack_bonus field), lv2 "1d10 plus 2d6".
// This file also OWNS the healthy (duration-present) face of the
// attack-seam cast log ("Concentration (duration)" from the spell DB) —
// sole healthy pin cluster-wide; the #1093 S17 honest-absence sibling
// (concentration WITHOUT duration) + its same-lane controls live in
// MonsterCardModal.concentration-honest-absence.test.jsx.
// loadSpells mock serves REAL spells.json bytes (both dirs) and the modal
// lanes render the REAL disk casting rows — no hand-derived fixtures.
// Cross-file owners (not re-pinned here): isSpellAttackSpell true bytes +
// authored spell_attack_bonus law — scorching-ray.test.jsx "MA-0065 disk
// data" and ma0452-bullywug "authors the casting seams"; save-route
// negatives — spellcasting.test.jsx disk-lock its; spellCastLevelFromSpellcasting
// + upcast formula — MonsterCardHelpers.ma1202 "(level 7 version) … MA-0033
// upcast lane" and spellcasting-barlgura "(level 6 version) resolves to slot
// 6"; prose-bonus resolution — this file's Ancient Silver +15 pin (the
// authored spell_attack_bonus law → scorching-ray.test.jsx); Fire Bolt
// cantrip ladder — ma1850-archlich "Spellcasting-row lane" (#1097 migrated
// the pre-fix honest refusal: Fire Bolt now RESOLVES through the attack seam
// on the S22 character-level ladder — MonsterCardHelpers.s22-
// cantrip-character-ladder.test.js documents the resolved lane); generic
// press template, At-Will ungating, and
// no-armed-target refusal — scorching-ray.test.jsx modal lanes.
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';

// The two disk rows these lanes cast through (MA-0033 / MA-0245 byte-lock
// targets AND the rows the modal renders — one copy, straight from disk).
const MONSTERS = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const ADULT_BLACK_ROW = MONSTERS.find(m => m.index === 'adult-black-dragon').actions.find(a => a.name === 'Spellcasting');
const SILVER_ROW = MONSTERS.find(m => m.index === 'ancient-silver-dragon').actions.find(a => a.name === 'Spellcasting');

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Recipe: the mock serves the REAL spell DBs, not hand-derived arrays — the
// MA-0245 regression (Ice Knife attack_type vs its DEX dc trap) is only
// behavioral if the modal reads the actual bytes, and Melf/Witch Bolt 2024
// fallthrough exercises the real 5e-first lookup.
vi.mock('../../services/ui/dataLoader.js', async () => {
  const { readFileSync: read } = await import('node:fs');
  const fiveE = JSON.parse(read('public/data/spells.json', 'utf8'));
  const y2024 = JSON.parse(read('public/data/2024/spells.json', 'utf8'));
  return {
    loadSpells: vi.fn(version => Promise.resolve(version === '2024' ? y2024 : fiveE)),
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
const SILVER_NAME = 'Ancient Silver Dragon 1';

// Synth row (no disk monster casts Witch Bolt — this only retargets the At
// Will list; every other byte, including spell_attack_bonus 9, stays the
// real adult-black row) exercising the concentration-note face below.
const WITCH_BOLT_ROW = {
  ...ADULT_BLACK_ROW,
  description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17, +9 to hit with spell attacks):<br><strong>At Will:</strong> <em>Witch Bolt</em>',
};

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function renderCaster(creatureName, targetName, castingRow, monsterName = 'Dragon') {
  const creatures = [
    { name: creatureName, type: 'npc', targetName, ac: 22 },
    { name: 'DivinationWizard', type: 'player', ac: 13 },
    { name: 'ElderPaladin', type: 'player', ac: 19 },
  ];
  const m = makeMonster({ name: monsterName, actions: [castingRow] });
  const props = makeProps(m, { creatureName, creatures });
  render(<MonsterCardModal {...props} />);
}

function press(spellName) {
  return act(async () => { fireEvent.click(linkByText(spellName)); });
}

function castEntry(abilityName) {
  return addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && e.abilityName === abilityName);
}

function refusalPopupSeen() {
  return setPopupHtml.mock.calls.map(c => String(c[0])).some(p => /Refused|DC Unknown|half damage/i.test(p));
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
});

describe('disk bytes arm both dragon attack seams', () => {
  it('adult-black row is the verbatim +9/spell_attack_bonus/level-3 row; ancient-silver row is the verbatim +15 prose-only row (save_dc 23 = 8+7+8 Cha, no spell_attack_bonus field); Ice Knife 5e authors attack_type ranged alongside its DEX dc trap (slot-2 1d10 plus 2d6) with the 2024 sibling agreeing; Melf\'s Acid Arrow and Witch Bolt exist only in 2024 spells.json', () => {
    expect(ADULT_BLACK_ROW).toEqual({
      name: 'Spellcasting',
      description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17, +9 to hit with spell attacks):<br><strong>At Will:</strong> <em>Detect Magic</em>, <em>Fear</em>, <strong>Melf\'s Acid Arrow</strong> (level 3 version)<br><strong>1/Day Each:</strong> <em>Speak with Dead</em>, <em>Vitriolic Sphere</em>',
      save_dc: 17,
      save_type: 'Charisma',
      spell_attack_bonus: 9,
    });

    const silver = MONSTERS.find(m => m.index === 'ancient-silver-dragon');
    expect(SILVER_ROW).toEqual({
      name: 'Spellcasting',
      description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 23, +15 to hit with spell attacks):<br><strong>At Will:</strong> <em>Detect Magic</em>, <em>Hold Monster</em>, <em>Ice Knife</em> (level 2 version), <em>Shapechange</em> (Beast or Humanoid form only, no Temporary Hit Points gained from the spell, and no <strong>Concentration</strong> or <strong>Temporary Hit Points</strong> required to maintain the spell)<br><strong>1/Day Each:</strong> <em>Control Weather</em>, <em>Ice Storm</em> (level 7 version), <em>Teleport</em>, <em>Zone of Truth</em>',
      save_dc: 23,
      save_type: 'Charisma',
    });
    expect(SILVER_ROW).not.toHaveProperty('spell_attack_bonus'); // why +15 must resolve from prose
    expect(8 + silver.proficiency_bonus + silver.ability_score_modifiers.cha).toBe(23);

    const fiveE = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
    const y2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));
    const ik = fiveE.find(s => s.name === 'Ice Knife');
    expect(ik.level).toBe(1);
    expect(ik.attack_type).toBe('ranged'); // the MA-0245 fix
    expect(ik.damage.damage_type).toBe('Piercing');
    expect(ik.damage.damage_at_slot_level[2]).toBe('1d10 plus 2d6');
    expect(ik.dc).toEqual({ dc_type: 'DEX', dc_success: 'none' }); // the DEX dc still rides alongside attack_type (the MA-0245 routing trap); dc_success is the honest save-or-damage 'none' (2024 sibling shape)
    expect(y2024.find(s => s.name === 'Ice Knife').attack_type).toBe('ranged');
    expect(fiveE.some(s => s.name === 'Melf\'s Acid Arrow')).toBe(false);
    expect(fiveE.some(s => s.name === 'Witch Bolt')).toBe(false);
    expect(y2024.find(s => s.name === 'Melf\'s Acid Arrow').attack_type).toBe('ranged');
    expect(y2024.find(s => s.name === 'Witch Bolt').concentration).toBe(true);
  });
});

describe('MA-0033 modal — Melf\'s Acid Arrow casts as an upcast spell attack, not a save', () => {
  it('pressing the real disk row routes the lv3 upcast through the attack seam exactly once (+9 authored bonus, 5d4 Acid, isSpellDamage, saveDc null), logs the exact spell-named level-3 cast, spends no save prompt, zero popups, zero console errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderCaster(MONSTER_NAME, 'DivinationWizard', ADULT_BLACK_ROW, 'Adult Black Dragon');
    expect(linkByText('Melf\'s Acid Arrow')).toBeTruthy();
    await press('Melf\'s Acid Arrow');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const [name, bonus, options] = rollAttack.mock.calls[0];
    expect(name).toBe('Melf\'s Acid Arrow');
    expect(bonus).toBe(9);
    expect(options.autoDamageFormula).toBe('5d4');
    expect(options.damageType).toBe('Acid');
    expect(options.targetName).toBe('DivinationWizard');
    expect(options.attackerName).toBe(MONSTER_NAME);
    expect(options.isSpellDamage).toBe(true);
    expect(options.saveDc).toBeNull();
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(refusalPopupSeen()).toBe(false);

    const entry = castEntry('Melf\'s Acid Arrow');
    expect(entry.characterName).toBe(MONSTER_NAME);
    expect(entry.description).toBe(
      "Adult Black Dragon 1 casts Melf's Acid Arrow via Spellcasting — level 3 ranged spell attack +9 vs DivinationWizard, formula 5d4. Delayed/miss-splash dice are GM-enforced for monsters."
    );
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('attack-seam cast log — concentration face (owned here)', () => {
  it('a concentration: true attack spell (real 2024 Witch Bolt bytes, lv1 2d12 Lightning) records "Concentration (Concentration, up to 1 minute)" in its cast log', async () => {
    renderCaster(MONSTER_NAME, 'DivinationWizard', WITCH_BOLT_ROW, 'Adult Black Dragon');
    expect(linkByText('Witch Bolt')).toBeTruthy();
    await press('Witch Bolt');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const [name, bonus, options] = rollAttack.mock.calls[0];
    expect(name).toBe('Witch Bolt');
    expect(bonus).toBe(9);
    expect(options.autoDamageFormula).toBe('2d12');
    expect(options.damageType).toBe('Lightning');
    expect(rollSavingThrow).not.toHaveBeenCalled();

    const entry = castEntry('Witch Bolt');
    expect(entry.description).toBe(
      'Adult Black Dragon 1 casts Witch Bolt via Spellcasting — level 1 ranged spell attack +9 vs DivinationWizard, formula 2d12. Concentration (Concentration, up to 1 minute). Delayed/miss-splash dice are GM-enforced for monsters.'
    );
  });
});

// fixpass#1098 FACE [c] (melee synth control): no disk monster Spellcasting
// row casts a melee attack_type damage spell (census 2026-12-22 — the only
// melee attack_type spell in any Spellcasting row is Plane Shift, which
// carries no damage), so the row-sourced attack_type
// interpolation in the cast log gets a synth row (WITCH_BOLT_ROW pattern —
// real 5e Inflict Wounds bytes: melee/Necrotic/3d10@lv1, no dc) against the
// real adult-black row's authored +9. The ranged byte-identity controls are
// the three disk pins above (all still log "ranged spell attack" unchanged).
const INFLICT_ROW = {
  ...ADULT_BLACK_ROW,
  description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17, +9 to hit with spell attacks):<br><strong>At Will:</strong> <em>Inflict Wounds</em>',
};

describe('attack-seam cast log — melee attack_type face (fixpass#1098 FACE [c], owned here)', () => {
  it('a melee attack_type spell (real 5e Inflict Wounds bytes, lv1 3d10 Necrotic) logs "melee spell attack" — the row-sourced attack_type, never the hard-coded "ranged"', async () => {
    renderCaster(MONSTER_NAME, 'DivinationWizard', INFLICT_ROW, 'Adult Black Dragon');
    expect(linkByText('Inflict Wounds')).toBeTruthy();
    await press('Inflict Wounds');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const [name, bonus, options] = rollAttack.mock.calls[0];
    expect(name).toBe('Inflict Wounds');
    expect(bonus).toBe(9);
    expect(options.autoDamageFormula).toBe('3d10');
    expect(options.damageType).toBe('Necrotic');
    expect(rollSavingThrow).not.toHaveBeenCalled();

    const entry = castEntry('Inflict Wounds');
    expect(entry.description).toBe(
      'Adult Black Dragon 1 casts Inflict Wounds via Spellcasting — level 1 melee spell attack +9 vs DivinationWizard, formula 3d10. Delayed/miss-splash dice are GM-enforced for monsters.'
    );
  });
});

describe('MA-0245 modal — Ice Knife casts spell attack +15 lv2, never the DC-Unknown save path', () => {
  it('5e-first press on the real disk row routes through the attack seam exactly once (+15 from prose, real-bytes lv2 1d10 plus 2d6 Piercing, isSpellDamage) despite the spell DEX dc, logs the exact level-2 cast with no refusal/DC-Unknown popup, zero console errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderCaster(SILVER_NAME, 'ElderPaladin', SILVER_ROW, 'Ancient Silver Dragon');
    expect(linkByText('Ice Knife')).toBeTruthy();
    await press('Ice Knife');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const [name, bonus, options] = rollAttack.mock.calls[0];
    expect(name).toBe('Ice Knife');
    expect(bonus).toBe(15);
    expect(options.autoDamageFormula).toBe('1d10 plus 2d6');
    expect(options.damageType).toBe('Piercing');
    expect(options.targetName).toBe('ElderPaladin');
    expect(options.attackerName).toBe(SILVER_NAME);
    expect(options.isSpellDamage).toBe(true);
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(refusalPopupSeen()).toBe(false);

    const entry = castEntry('Ice Knife');
    expect(entry.characterName).toBe(SILVER_NAME);
    expect(entry.description).toBe(
      'Ancient Silver Dragon 1 casts Ice Knife via Spellcasting — level 2 ranged spell attack +15 vs ElderPaladin, formula 1d10 plus 2d6. Delayed/miss-splash dice are GM-enforced for monsters.'
    );
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
