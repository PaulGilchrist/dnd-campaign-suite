// S121 (owner ruling item 30=A, 2026-12-22, fixpass #1203) — monsterSpellcastingMod
// derive-from-row. The retired hardcode read ability_score_modifiers.wis for
// EVERY monster: an INT-casting monster's Counterspell check (MA-0013) read
// WIS in production — the Arcanaloth's INT +5 check read as WIS +3 (the INT
// face was test-injected only; the helper tests inject deps.spellAbilityMod
// directly). The derivation now reads the row's AUTHORED casting face: the
// Spellcasting master row's structured `spellcasting_ability`, else its prose
// ("using X as the spellcasting ability" / "Its spellcasting ability is X").
//
// Book (multi-source): SRD 5.1 Counterspell — "make an ability check using
// your spellcasting ability. The DC equals 10 + the spell's level" (the
// counter's OWN spellcasting ability; ability modifier only, no PB); SRD 5.1
// Spellcasting Ability — spell save DC = 8 + PB + ability modifier, spell
// attack = PB + ability modifier (one named ability drives both); MM stat-block
// convention — "Its spellcasting ability is Intelligence (spell save DC 18,
// +10 to hit with spell attacks)" = 8+5+5 / 5+5. The app's reaction rows defer
// to the same face: "using the same spellcasting ability as Spellcasting".
//
// B5-13: no silent WIS default — a row with no derivable face refuses loudly
// (console.error + honest popup + counterspell_refused audit row; zero spend,
// no roll, the resolver never runs). A derived face with modifier 0 still
// rolls +0 — an honest authored value, not a fabrication.
//
// Pins (queue line, strongest form):
//  1. Production falsifier — INT casters read INT, NOT WIS (Arcanaloth disk
//     row +5 int, not +3 wis; Archmage +5 int, not +2 wis); WIS caster
//     unchanged (Aberrant Cultist +4); CHA caster reads CHA (Arch-hag +7).
//  2. Face sources — structured field beats prose; both prose forms parse
//     (Planetar's "as spellcasting ability" variant; Archlich's "ability is
//     X" form); Bone Naga structured face.
//  3. Honest absence — no Spellcasting row / no face / unknown face name /
//     missing modifier key ⇒ null (never 0, never a WIS default).
//  4. Wiring falsifier — a derivable-face monster's Counterspell press hands
//     the resolver deps.spellAbilityMod === the INT modifier (the value the
//     production check reads), never the WIS modifier.
//  5. Missing-face refusal face — the press refuses loudly: resolver never
//     runs, zero spend, counterspell_refused row + popup + console.error.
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

// ── 1+2+3: the derivation itself ────────────────────────────────────────────

describe('S121 monsterSpellcastingAbility/Mod — derive from the row AUTHORED face', () => {
  it('PRODUCTION FALSIFIER: the INT-casting Arcanaloth reads INT +5, NOT its WIS +3', () => {
    expect(monsterSpellcastingAbility(ARCANALOTH)).toBe('int');
    const mod = monsterSpellcastingMod(ARCANALOTH);
    expect(mod).toBe(ARCANALOTH.ability_score_modifiers.int);
    expect(mod).not.toBe(ARCANALOTH.ability_score_modifiers.wis);
    expect(mod).toBe(5);
  });

  it('Archmage (INT prose caster) reads INT +5, not WIS +2', () => {
    expect(monsterSpellcastingAbility(ARCHMAGE)).toBe('int');
    expect(monsterSpellcastingMod(ARCHMAGE)).toBe(ARCHMAGE.ability_score_modifiers.int);
    expect(monsterSpellcastingMod(ARCHMAGE)).not.toBe(ARCHMAGE.ability_score_modifiers.wis);
  });

  it('WIS caster unchanged: Aberrant Cultist reads WIS +4 (the hardcode was right HERE only)', () => {
    expect(monsterSpellcastingAbility(ABERRANT_CULTIST)).toBe('wis');
    expect(monsterSpellcastingMod(ABERRANT_CULTIST)).toBe(ABERRANT_CULTIST.ability_score_modifiers.wis);
    expect(monsterSpellcastingMod(ABERRANT_CULTIST)).toBe(4);
  });

  it('CHA caster reads CHA: Arch-hag +7', () => {
    expect(monsterSpellcastingAbility(ARCH_HAG)).toBe('cha');
    expect(monsterSpellcastingMod(ARCH_HAG)).toBe(ARCH_HAG.ability_score_modifiers.cha);
    expect(monsterSpellcastingMod(ARCH_HAG)).toBe(7);
  });

  it('prose variant "using X as spellcasting ability" (no "the") parses: Planetar CHA', () => {
    expect(monsterSpellcastingAbility(PLANETAR)).toBe('cha');
    expect(monsterSpellcastingMod(PLANETAR)).toBe(PLANETAR.ability_score_modifiers.cha);
  });

  it('prose form "Its spellcasting ability is X" parses: Archlich INT', () => {
    expect(monsterSpellcastingAbility(ARCHLICH)).toBe('int');
    expect(monsterSpellcastingMod(ARCHLICH)).toBe(ARCHLICH.ability_score_modifiers.int);
    expect(monsterSpellcastingMod(ARCHLICH)).toBe(10);
  });

  it('structured spellcasting_ability field reads: Bone Naga INT (census: 37 of 110 rows)', () => {
    expect(BONE_NAGA.actions.find(a => /^spellcasting$/i.test(a.name)).spellcasting_ability).toBe('Intelligence');
    expect(monsterSpellcastingAbility(BONE_NAGA)).toBe('int');
    expect(monsterSpellcastingMod(BONE_NAGA)).toBe(BONE_NAGA.ability_score_modifiers.int);
  });

  it('structured face beats conflicting prose (no dataset conflict exists; precedence is defined)', () => {
    const m = makeMonster({
      actions: [{ name: 'Spellcasting', spellcasting_ability: 'Intelligence', description: 'using Wisdom as the spellcasting ability' }],
    });
    expect(monsterSpellcastingAbility(m)).toBe('int');
  });
});

describe('S121 monsterSpellcastingAbility/Mod — honest absence (B5-13, never a silent default)', () => {
  it('no Spellcasting row ⇒ null (never a WIS default, never 0)', () => {
    const m = makeMonster({ name: 'Tarrasque-like brute' });
    expect(monsterSpellcastingAbility(m)).toBeNull();
    expect(monsterSpellcastingMod(m)).toBeNull();
  });

  it('Spellcasting row with no authored face ⇒ null', () => {
    const m = makeMonster({
      actions: [{ name: 'Spellcasting', description: 'The creature casts one of the following spells.' }],
    });
    expect(monsterSpellcastingAbility(m)).toBeNull();
    expect(monsterSpellcastingMod(m)).toBeNull();
  });

  it('unknown face name ⇒ null (toAbbr must not fabricate a key)', () => {
    const m = makeMonster({
      actions: [{ name: 'Spellcasting', description: 'using Frobnication as the spellcasting ability' }],
    });
    expect(monsterSpellcastingAbility(m)).toBeNull();
    expect(monsterSpellcastingMod(m)).toBeNull();
  });

  it('face authored but the modifier key missing ⇒ null', () => {
    const m = makeMonster({
      ability_score_modifiers: { str: 2 },
      actions: [{ name: 'Spellcasting', spellcasting_ability: 'Intelligence' }],
    });
    expect(monsterSpellcastingAbility(m)).toBe('int');
    expect(monsterSpellcastingMod(m)).toBeNull();
  });

  it('a derived face with modifier 0 is an honest value, not a refusal', () => {
    const m = makeMonster({
      ability_score_modifiers: { wis: 0 },
      actions: [{ name: 'Spellcasting', spellcasting_ability: 'Wisdom' }],
    });
    expect(monsterSpellcastingMod(m)).toBe(0);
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
    expect(call.deps.spellAbilityMod).toBe(ARCANALOTH.ability_score_modifiers.int);
    expect(call.deps.spellAbilityMod).not.toBe(ARCANALOTH.ability_score_modifiers.wis);
    expect(call.deps.spellAbilityMod).toBe(5);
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