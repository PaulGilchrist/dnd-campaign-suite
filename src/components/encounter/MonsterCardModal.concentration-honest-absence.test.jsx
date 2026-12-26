// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-22
// #1093 S17 — honest-absence pins for the monster spell-cast log
// CONCENTRATION note, BOTH faces (Class C/D family extension of #1087).
// #1087 (owner adjudication 2026-12-22) retired the copy-only advisory
// `spell.duration || 'up to 1 minute'` fabrication in
// monsterUtilitySpellCast.buildUtilitySpellCastLog — the row now states ONLY
// the row's OWN duration and a concentration row WITHOUT one omits the note
// entirely. This file pins the identical adjudicated shape on the two
// identical fabrications in MonsterCardModal's handleSpellCast lane:
//   * buildMonsterSpellCastLog — the CLA-325 advisory cast face,
//   * resolveSpellAttackPlan's castLog — the MA-0033 attack-seam face.
// Disk census 2026-12-22: NO spell in either spells.json ships
// concentration WITHOUT a duration, so the absence face is only reachable
// through the synth DB entries below — served ALONGSIDE the real spells.json
// bytes (the spell-attack.test.jsx real-bytes recipe). Each face pairs its
// absence pin with a same-lane byte-identity CONTROL (identical synth row +
// spell shape + an authored duration → the note MUST render), mirroring
// #1087's file structure (healthy VERBATIM pin + absence describe, strongest
// form: full-description assertion + banned-claim guards). Cluster-wide
// healthy pins are cited, not re-driven here: attack seam →
// spell-attack.test.jsx "attack-seam cast log — concentration face" (real
// 2024 Witch Bolt bytes); advisory face → spellcasting-barlgura
// (Invisibility/Entangle), ma1742-yochlol (Gaseous Form), ma1814/ma1818/
// ma1827/ma1830/ma1834 (Suggestion).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';

// The real disk row both lanes cast through (spell-attack.test.jsx
// WITCH_BOLT_ROW recipe — every byte except the At Will list stays the real
// adult-black row: save_dc 17 / save_type Charisma / spell_attack_bonus 9).
const MONSTERS = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const ADULT_BLACK_ROW = MONSTERS.find(m => m.index === 'adult-black-dragon').actions.find(a => a.name === 'Spellcasting');

// #1093 S17 synth spell DB entries. The ABSENCE pair carries
// concentration:true with NO duration — the retired
// `|| 'up to 1 minute'` fabrication face. The PRESENCE pair is the identical
// shape + an authored duration — the same-lane byte-identity control.
const honestSpells = vi.hoisted(() => {
  const absenceAttack = {
    name: 'Honest Absence Bolt',
    level: 1,
    range: '60 feet',
    concentration: true, // NO duration — the honest-absence face
    attack_type: 'ranged',
    damage: { damage_type: 'Lightning', damage_at_slot_level: { 1: '2d12' } },
  };
  const absenceUtility = {
    name: 'Honest Absence Aura',
    level: 1,
    range: 'Self',
    concentration: true, // NO duration — the honest-absence face
    // no damage / no dc / no attack_type → CLA-325 advisory route
  };
  return {
    absenceAttack,
    absenceUtility,
    presenceAttack: { ...absenceAttack, name: 'Honest Presence Bolt', duration: 'Up to 10 minutes' },
    presenceUtility: { ...absenceUtility, name: 'Honest Presence Aura', duration: 'Up to 10 minutes' },
  };
});

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Recipe (spell-attack.test.jsx): the mock serves the REAL spell DBs, plus
// the four #1093 S17 synth entries the honest-absence lane needs.
vi.mock('../../services/ui/dataLoader.js', async () => {
  const { readFileSync: read } = await import('node:fs');
  const fiveE = JSON.parse(read('public/data/spells.json', 'utf8'));
  const y2024 = JSON.parse(read('public/data/2024/spells.json', 'utf8'));
  const synth = [honestSpells.absenceAttack, honestSpells.absenceUtility, honestSpells.presenceAttack, honestSpells.presenceUtility];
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

const MONSTER_NAME = 'Adult Black Dragon 1';

// Synth At Will rows (WITCH_BOLT_ROW recipe — real adult-black bytes,
// retargeted list only): "At Will:" carries no N/Day tier → ungated, no
// usesNote, zero monsterSpellUses write.
const ATTACK_ROW = {
  ...ADULT_BLACK_ROW,
  description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17, +9 to hit with spell attacks):<br><strong>At Will:</strong> <em>Honest Absence Bolt</em>, <em>Honest Presence Bolt</em>',
};
const UTILITY_ROW = {
  ...ADULT_BLACK_ROW,
  description: 'The dragon casts one of the following spells, requiring no Material components and using Charisma as the spellcasting ability (spell save DC 17):<br><strong>At Will:</strong> <em>Honest Absence Aura</em>, <em>Honest Presence Aura</em>',
};

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function renderCaster(castingRow) {
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', targetName: 'DivinationWizard', ac: 22 },
    { name: 'DivinationWizard', type: 'player', ac: 13 },
    { name: 'ElderPaladin', type: 'player', ac: 19 },
  ];
  const m = makeMonster({ name: 'Adult Black Dragon', actions: [castingRow] });
  const props = makeProps(m, { creatureName: MONSTER_NAME, creatures });
  render(<MonsterCardModal {...props} />);
}

function press(spellName) {
  return act(async () => { fireEvent.click(linkByText(spellName)); });
}

function castEntry(abilityName) {
  return addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && e.abilityName === abilityName);
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
});

describe('#1093 S17 concentration note — advisory face (buildMonsterSpellCastLog)', () => {
  it('CONTROL: duration present → the note renders from the spell OWN duration (healthy output byte-identical)', async () => {
    renderCaster(UTILITY_ROW);
    expect(linkByText('Honest Presence Aura')).toBeTruthy();
    await press('Honest Presence Aura');

    await waitFor(() => expect(castEntry('Honest Presence Aura')).toBeDefined());
    expect(castEntry('Honest Presence Aura').description).toBe(
      'Adult Black Dragon 1 casts Honest Presence Aura via Spellcasting (spell save DC 17, Charisma). '
      + 'Concentration (Up to 10 minutes). Spell effect is recorded; GM-enforced for monsters.'
    );
  });

  // Class D log honesty (owner adjudication chain #1087 → #1093 S17): the
  // log row states ONLY the spell's OWN duration. A concentration spell
  // WITHOUT a duration omits the note ENTIRELY (honest absence — never the
  // fabricated "Concentration (up to 1 minute)"). The surrounding honest
  // copy stays byte-intact; the strongest form pins the FULL description
  // plus both banned-claim guards.
  it('ABSENCE: concentration:true + duration absent → note omitted, zero fabricated duration, rest of the advisory unchanged', async () => {
    renderCaster(UTILITY_ROW);
    expect(linkByText('Honest Absence Aura')).toBeTruthy();
    await press('Honest Absence Aura');

    await waitFor(() => expect(castEntry('Honest Absence Aura')).toBeDefined());
    const entry = castEntry('Honest Absence Aura');
    expect(entry).toMatchObject({ type: 'ability_use', characterName: MONSTER_NAME, abilityName: 'Honest Absence Aura' });
    expect(entry.description).not.toContain('Concentration');
    expect(entry.description).not.toContain('up to 1 minute');
    expect(entry.description).toBe(
      'Adult Black Dragon 1 casts Honest Absence Aura via Spellcasting (spell save DC 17, Charisma). '
      + 'Spell effect is recorded; GM-enforced for monsters.'
    );
  });
});

describe('#1093 S17 concentration note — attack-seam face (resolveSpellAttackPlan castLog)', () => {
  it('CONTROL: duration present → the note renders from the spell OWN duration, attack seam unchanged (+9, lv1 2d12 Lightning)', async () => {
    renderCaster(ATTACK_ROW);
    expect(linkByText('Honest Presence Bolt')).toBeTruthy();
    await press('Honest Presence Bolt');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    expect(castEntry('Honest Presence Bolt').description).toBe(
      'Adult Black Dragon 1 casts Honest Presence Bolt via Spellcasting — level 1 ranged spell attack +9 vs DivinationWizard, formula 2d12. '
      + 'Concentration (Up to 10 minutes). Delayed/miss-splash dice are GM-enforced for monsters.'
    );
  });

  // Same adjudicated shape as the advisory face — the same row class gets the
  // same honest stamps/claims (Class D).
  it('ABSENCE: concentration:true + duration absent → note omitted, zero fabricated duration, attack seam unchanged', async () => {
    renderCaster(ATTACK_ROW);
    expect(linkByText('Honest Absence Bolt')).toBeTruthy();
    await press('Honest Absence Bolt');

    await waitFor(() => expect(rollAttack).toHaveBeenCalledTimes(1));
    const entry = castEntry('Honest Absence Bolt');
    expect(entry).toMatchObject({ type: 'ability_use', characterName: MONSTER_NAME, abilityName: 'Honest Absence Bolt' });
    expect(entry.description).not.toContain('Concentration');
    expect(entry.description).not.toContain('up to 1 minute');
    expect(entry.description).toBe(
      'Adult Black Dragon 1 casts Honest Absence Bolt via Spellcasting — level 1 ranged spell attack +9 vs DivinationWizard, formula 2d12. '
      + 'Delayed/miss-splash dice are GM-enforced for monsters.'
    );
  });
});