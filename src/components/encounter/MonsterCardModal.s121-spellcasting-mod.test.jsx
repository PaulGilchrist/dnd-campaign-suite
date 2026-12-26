// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// S121 (owner ruling item 30=A, 2026-12-22, fixpass #1203) — monsterSpellcastingMod
// derives from the Spellcasting row's AUTHORED face, never a WIS hardcode. The
// retired hardcode read ability_score_modifiers.wis for EVERY monster: an
// INT-casting monster's Counterspell check (MA-0013) read WIS in production —
// the Arcanaloth's INT +5 check read as WIS +3 (the helper tests inject
// deps.spellAbilityMod directly, so the derivation was test-injected only).
// Book (multi-source): SRD 5.1 Counterspell — "make an ability check using
// your spellcasting ability" (the counter's OWN casting ability; modifier
// only, no PB); one named ability drives save DC + spell attack (MM
// convention — full citation in the MonsterCardModal.jsx derivation comment).
// B5-13: no silent default — a row with no derivable face refuses loudly at
// the press (console.error + popup + counterspell_refused row; zero spend).
//
// Ownership: THIS file owns the derivation (monsterSpellcastingAbility/Mod),
// the modal→resolver wiring (deps.spellAbilityMod), and the no-face refusal
// face. Siblings own: the helper's CLA-322 check arithmetic (gated-reaction
// 'MA-0013 Counterspell registry + pure check'); per-monster reaction disk
// locks (ma0300/ma0305/ma0314/ma1120); the corrupt-level boundary lane
// (s186-level-tails); bone-naga's spellcasting lane (ma0421).
//
// Pins (queue line, strongest form):
//  1. Face table — every face source authored on disk: prose canonical
//     ("using X as the spellcasting ability"), the no-"the" variant
//     (Planetar), the "ability is X" form (Archlich), the structured field
//     (Bone Naga, census 37 of 110 rows). INT casters read INT, not the
//     retired WIS hardcode; the WIS caster is the control where the
//     hardcode was right.
//  2. Structured face beats conflicting prose (precedence is defined).
//  3. Honest absence (B5-13) — no row / no face / unknown name / missing
//     modifier key ⇒ null (never 0, never a WIS default); a derived face
//     with modifier 0 is an honest value, not a refusal.
//  4. Wiring falsifier — a derivable-face monster's Counterspell press hands
//     the resolver deps.spellAbilityMod === the INT modifier, never WIS.
//  5. Missing-face refusal — the press refuses loudly: resolver never runs,
//     zero spend, counterspell_refused row + popup + console.error.
//
// Trimmed 2026-12-26: wiring falsifier dropped the derived
// toBe(ARCANALOTH.ability_score_modifiers.int) leg — the falsifier number
// toBe(5) is the stronger pin (a disk edit reddens it; the derived read
// passes regardless). Absence table gained one row: corrupt non-numeric
// modifier (the Number.isFinite branch) — same it.each, no new test.
import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal, { monsterSpellcastingAbility, monsterSpellcastingMod } from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';
import { MONSTER_REACTION_USES_KEY } from './MonsterCardHelpers.js';
import monsters from '../../../public/data/monsters.json';

// ── Mocks (spellcasting.test.jsx harness shape) ─────────────────────────────

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 8, rolls: [3, 5], modifier: 2 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 16, rolls: [3, 5], modifier: 2 })),
}));

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  // No spell resolves — the Spellcasting rows render without spell chips;
  // this file pins the reaction lane, not the cast lane.
  loadSpells: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  return {
    default: vi.fn(() => ({
      get popupHtml() { return _popupHtml; },
      setPopupHtml: vi.fn((val) => { _popupHtml = val; }),
      rollAttack: vi.fn(),
      rollDamage: vi.fn(),
      rollAbilityCheck: vi.fn(),
      rollSavingThrow: vi.fn(),
      rollSkillCheck: vi.fn(),
      rollInitiative: vi.fn(),
      quickRollPlayerSave: vi.fn(),
    })),
    _getPopupHtml: () => _popupHtml,
  };
});

vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ ...defaultConditionEffects })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((types) => (types || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn(({ creatures }, name) => (creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn((r) => (typeof r === 'number' ? r : 30)),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../services/shared/abilityLookup.js', () => ({
  getAbilitySaveModifier: vi.fn(() => 0),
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
  setRuntimeObject: vi.fn(() => Promise.resolve()),
}));

// The resolver is SPIED (not run) — the pins assert the value the modal hands
// it and whether the press reached it at all.
const { resolveMonsterGatedReactionSpy } = vi.hoisted(() => ({
  resolveMonsterGatedReactionSpy: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./MonsterCardHelpers.js', async (importActual) => {
  const actual = await importActual();
  return {
    ...actual,
    resolveMonsterGatedReaction: (...args) => resolveMonsterGatedReactionSpy(...args),
  };
});

// ── Re-import mocked modules ────────────────────────────────────────────────

import { addEntry } from '../../services/ui/logService.js';
import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

// ── Disk rows (the census sources) ──────────────────────────────────────────

const ARCANALOTH = monsters.find(m => m.index === 'arcanaloth');
const ABERRANT_CULTIST = monsters.find(m => m.index === 'aberrant-cultist');
const ARCHMAGE = monsters.find(m => m.index === 'archmage');
const ARCH_HAG = monsters.find(m => m.index === 'arch-hag');
const PLANETAR = monsters.find(m => m.index === 'planetar');
const ARCHLICH = monsters.find(m => m.index === 'archlich');
const BONE_NAGA = monsters.find(m => m.index === 'bone-naga');
const COUNTERSPELL_ROW = ABERRANT_CULTIST.reactions.find(a => a?.automation?.effect === 'counterspell');

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

// ── 1+2: the derivation itself ──────────────────────────────────────────────

describe('S121 monsterSpellcastingAbility/Mod — derive from the row AUTHORED face', () => {
  // Every face source authored on disk, one row each. The assertion pair IS
  // the behavior: the named ability key (a WIS hardcode or a parse miss
  // reddens it) and the modifier looked up under THAT key (a wrong-key
  // lookup reddens it). Falsifier numbers live in the labels — the
  // production bug was the Arcanaloth's INT +5 reading as WIS +3.
  const faces = [
    ['Arcanaloth — prose "using Intelligence as the spellcasting ability": INT +5, NOT the retired WIS +3 hardcode', ARCANALOTH, 'int'],
    ['Archmage — prose canonical: INT +5, not WIS +2', ARCHMAGE, 'int'],
    ['Aberrant Cultist — prose canonical WIS +4 (the hardcode was right HERE only)', ABERRANT_CULTIST, 'wis'],
    ['Arch-hag — prose canonical CHA +7 (the hardcode read WIS +4)', ARCH_HAG, 'cha'],
    ['Planetar — prose variant "using X as spellcasting ability" (no "the"): CHA +7', PLANETAR, 'cha'],
    ['Archlich — prose form "Its spellcasting ability is X": INT +10', ARCHLICH, 'int'],
    ['Bone Naga — structured spellcasting_ability field (census: 37 of 110 rows): INT +3', BONE_NAGA, 'int'],
  ];
  it.each(faces)('%s', (_label, monster, expectedAbility) => {
    expect(monsterSpellcastingAbility(monster)).toBe(expectedAbility);
    expect(monsterSpellcastingMod(monster)).toBe(monster.ability_score_modifiers[expectedAbility]);
  });

  it('structured spellcasting_ability beats conflicting prose (no dataset conflict exists; precedence is defined)', () => {
    const m = makeMonster({
      actions: [{ name: 'Spellcasting', spellcasting_ability: 'Intelligence', description: 'using Wisdom as the spellcasting ability' }],
    });
    expect(monsterSpellcastingAbility(m)).toBe('int');
  });
});

// ── 3: honest absence ───────────────────────────────────────────────────────

describe('S121 monsterSpellcastingAbility/Mod — honest absence (B5-13, never a silent default)', () => {
  // One row per absence branch of the derivation: each yields null (never a
  // WIS default, never 0) — except a derived modifier 0, which is an honest
  // authored value (toBe pins it against null, the two failure shapes).
  const absences = [
    ['no Spellcasting row at all (a Tarrasque-like brute)', makeMonster({ name: 'Tarrasque-like brute' }), null, null],
    ['Spellcasting row with no authored face', makeMonster({ actions: [{ name: 'Spellcasting', description: 'The creature casts one of the following spells.' }] }), null, null],
    ['unknown face name — toAbbr must not fabricate a key', makeMonster({ actions: [{ name: 'Spellcasting', description: 'using Frobnication as the spellcasting ability' }] }), null, null],
    ['face authored but the modifier key missing', makeMonster({ ability_score_modifiers: { str: 2 }, actions: [{ name: 'Spellcasting', spellcasting_ability: 'Intelligence' }] }), 'int', null],
    ['face authored but the modifier corrupt (non-numeric)', makeMonster({ ability_score_modifiers: { int: 'banana' }, actions: [{ name: 'Spellcasting', spellcasting_ability: 'Intelligence' }] }), 'int', null],
    ['a derived face with modifier 0 is an honest value, not a refusal', makeMonster({ ability_score_modifiers: { wis: 0 }, actions: [{ name: 'Spellcasting', spellcasting_ability: 'Wisdom' }] }), 'wis', 0],
  ];
  it.each(absences)('%s', (_label, monster, expectedAbility, expectedMod) => {
    expect(monsterSpellcastingAbility(monster)).toBe(expectedAbility);
    expect(monsterSpellcastingMod(monster)).toBe(expectedMod);
  });
});

// ── 4+5: the press lane (wiring) ────────────────────────────────────────────

describe('S121 Counterspell press — the mod the production check reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('wiring falsifier: a derivable-face monster presses Counterspell → the resolver receives the INT mod, not WIS', async () => {
    const props = makeProps(ARCANALOTH, {
      creatureName: 'Arcanaloth 1',
      creatures: [{ name: 'Arcanaloth 1', type: 'npc' }],
    });
    render(<MonsterCardModal {...props} />);
    const chip = linkByText('Counterspell');
    expect(chip).toBeTruthy();
    await act(async () => { fireEvent.click(chip); });
    expect(resolveMonsterGatedReactionSpy).toHaveBeenCalledTimes(1);
    const call = resolveMonsterGatedReactionSpy.mock.calls[0][0];
    // Falsifier numbers: the Arcanaloth's INT +5 is what the retired WIS +3
    // hardcode used to hand the resolver.
    expect(call.deps.spellAbilityMod).toBe(5);
    expect(call.deps.spellAbilityMod).not.toBe(ARCANALOTH.ability_score_modifiers.wis);
  });

  it('missing-face refusal: press refuses loudly — resolver never runs, zero spend, audit row + popup', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const faceless = makeMonster({
      name: 'Faceless Counter',
      actions: [{ name: 'Spellcasting', description: 'The creature casts one of the following spells.' }],
      reactions: [COUNTERSPELL_ROW],
    });
    const props = makeProps(faceless, {
      creatureName: 'Faceless Counter 1',
      creatures: [{ name: 'Faceless Counter 1', type: 'npc' }],
    });
    render(<MonsterCardModal {...props} />);
    const chip = linkByText('Counterspell');
    expect(chip).toBeTruthy();
    await act(async () => { fireEvent.click(chip); });

    // Honest refusal: the resolver never runs, nothing is spent.
    expect(resolveMonsterGatedReactionSpy).not.toHaveBeenCalled();
    expect(runtime.store[`Faceless Counter 1.${MONSTER_REACTION_USES_KEY}`]).toBeUndefined();
    // Loud + honest: console.error, a counterspell_refused audit row (the
    // helper's stamp family), and the GM-facing popup.
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Counterspell refused'));
    expect(addEntry).toHaveBeenCalledTimes(1);
    const entry = addEntry.mock.calls[0][1];
    expect(entry).toMatchObject({
      type: 'automation',
      characterName: 'Faceless Counter 1',
      automationType: 'counterspell_refused',
      name: 'Counterspell',
    });
    expect(entry.description).toMatch(/no_casting_face/);
    expect(entry.description).toMatch(/Zero spend, no roll/);
    expect(useLoggedDiceRoll._getPopupHtml()).toContain('Counterspell Refused');
    consoleSpy.mockRestore();
  });
});
