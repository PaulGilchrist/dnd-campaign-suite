// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-0328 regression lane — Azer Pyromancer Spellcasting save-leg DC 15.
// Pre-fix the row authored only prose ("spell save DC 15") with no numeric
// save_dc/save_type, so the Fireball save-leg died at "DC Unknown — no
// success or failure" with saveResult:null and lv3 8d6 Fire abandoned while
// the 1/Day use was still spent. FIX bytes: save_dc 15 + save_type "Wisdom",
// mirroring the MA-0237 Ancient Red / MA-0318 Archpriest siblings. This file
// OWNS ONLY this row's Spellcasting bytes (full-row toEqual, re-verified
// against monsters.json) plus the one modal proof that the row is alive:
// three chips in authored order with the 1/Day counter on Fireball only, and
// the Fireball save-leg adjudicated at DC 15 / lv3 8d6 Fire with the spend
// ladder and spell-named exhausted-refusal zero side-effects. Separate
// Fireball-DB-pin test folded into the data lock (lv3 8d6 bytes restated
// once; e2e pins them through the seam). DC arithmetic restatement removed
// (row dc bytes pinned once); sibling field-shape cross-check removed —
// archpriest/archmage rows are owned at their own files (#773/#772). Generic
// lanes cited, not duplicated (identical spell-agnostic lane code): counter
// badge render + exhausted 1/Day spend + spell-named refusal wording + At
// Will repeat / null store → spellcasting.test.jsx (:276/:282-303/:318),
// upcast prose parser → MonsterCardHelpers spellCastLevelFromSpellcasting
// (owner ma1202-mummy-lord / barlgura). This is ONE monster, not two:
// "azer-pyromancer" is a single monsters.json index — the plain `azer` row
// carries no Spellcasting action, so no second lock/e2e is due here.
// Mock hygiene (ancient-red/archlich twin bisect): conditionEffects mock
// purged — live proof, this lane passes on the real module (armed-target
// save seam reads conditions straight from the mocked creature list);
// diceRoller/sanitize/damageUtils/rangeValidation/mapsService/abilityLookup
// stay purged (save seam rolls only through the fully mocked
// useLoggedDiceRoll hook; inert fetch in setup.js keeps the real
// getCombatContext harmless).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));

const pyromancer = monsters.find(m => m.index === 'azer-pyromancer');
const row = pyromancer.actions.find(a => a.name === 'Spellcasting');
const MONSTER_NAME = 'Azer Pyromancer 1';

const CHIP_NAMES = ['Elementalism', 'Mage Hand', 'Fireball'];

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Mage Hand + Fireball resolve in the REAL filtered 5e DB (findMonsterSpell
// is 5e-exact-first, Modal:1852). Elementalism is a 2024-only cantrip never
// pressed here — the 2024 branch serves the real DB so any fallback that DID
// fire stays honest bytes, never a fixture restatement.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((version) => Promise.resolve(version === '2024' ? spells2024 : spells5e.filter(s => CHIP_NAMES.includes(s.name)))),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const _rollSavingThrow = vi.fn();
  return {
    default: vi.fn(() => ({
      popupHtml: null,
      setPopupHtml: vi.fn(),
      rollAttack: vi.fn(),
      rollDamage: vi.fn(),
      rollAbilityCheck: vi.fn(),
      rollSavingThrow: _rollSavingThrow,
      rollSkillCheck: vi.fn(),
      rollInitiative: vi.fn(),
      quickRollPlayerSave: vi.fn(),
    })),
    _rollSavingThrow,
  };
});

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

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { addEntry } from '../../services/ui/logService.js';

const rollSavingThrow = useLoggedDiceRoll._rollSavingThrow;

function spellLinks() {
  return Array.from(document.querySelectorAll('.mc-dice-link-spell'));
}

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function abilityUseEntries(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && e.abilityName === name);
}

function refusals(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'automation blocked' && e.abilityName === name);
}

function renderPyromancer() {
  const m = makeMonster({ name: pyromancer.name, index: pyromancer.index, type: pyromancer.type, actions: [row] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: pyromancer.type, targetName: 'AberrantSorcerer', currentHp: pyromancer.hit_points, maxHp: pyromancer.hit_points, ac: pyromancer.armor_class, conditions: [] },
    { name: 'AberrantSorcerer', type: 'player', currentHp: 100, maxHp: 100, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock ────────────────────────────────────────────────────────────────

describe('MA-0328 monsters.json data lock: Azer Pyromancer Spellcasting row', () => {
  it('row byte-locked full-object (the MA-0328 save_dc 15 + Wisdom pair, <br>-separated tier headers, em-marked names, "1/Day:" single shared gate, no other keys); extractor exact-map harvests three chips in authored order gating Fireball only; Mage Hand + Fireball resolve in the 5e DB, Elementalism is 2024-only; Fireball lv3 base bytes 8d6 Fire DEX half — the exact adjudication the save-leg rides, read from the REAL spells.json the mock serves', () => {
    expect(row).toEqual({
      name: 'Spellcasting',
      description: 'The azer casts one of the following spells, requiring no Material components and using Wisdom as the spellcasting ability (spell save DC 15):<br><strong>At Will:</strong> <em>Elementalism</em>, <em>Mage Hand</em><br><strong>1/Day:</strong> <em>Fireball</em>',
      save_dc: 15,
      save_type: 'Wisdom',
    });
    expect(extractSpellNamesFromSpellcasting(row.description)).toEqual(CHIP_NAMES);
    expect(extractSpellcastingSpellUses(row.description)).toEqual({ Fireball: 1 });
    expect(spells5e.some(s => s.name === 'Mage Hand')).toBe(true);
    expect(spells5e.some(s => s.name === 'Elementalism')).toBe(false);
    expect(spells2024.some(s => s.name === 'Elementalism')).toBe(true);
    const fireball = spells5e.find(s => s.name === 'Fireball');
    expect(fireball.level).toBe(3);
    expect(fireball.damage.damage_at_slot_level['3']).toBe('8d6');
    expect(fireball.damage.damage_type).toBe('Fire');
    expect(fireball.dc.dc_type).toBe('DEX');
    expect(fireball.dc.dc_success).toBe('half');
  });
});

// ── Modal e2e: chips alive + adjudicated, spending Fireball save-leg ────────

describe('MA-0328 MonsterCardModal Azer Pyromancer Spellcasting chips + Fireball save-leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('three chips render in authored order with the (1/Day · 1 left) counter on Fireball only and bare At Will chips; Fireball press routes an adjudicated DEX save at DC 15 exactly once (row save_dc, lv3 8d6 Fire from the real DB, isSpellDamage, armed target — no more DC Unknown) and spends the 1/Day use with a remaining-today log; the second same-day press refuses spell-named with zero extra roll, spend or store write', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderPyromancer();

    // Full chip-text equality subsumes order, counter placement and the
    // bare At Will chips (generic counter-badge shape owned by
    // spellcasting.test.jsx:276 — here this row's parsed headers prove live).
    expect(spellLinks().map(el => el.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Elementalism', 'Mage Hand', 'Fireball (1/Day · 1 left)',
    ]);

    await act(async () => { fireEvent.click(linkByText('Fireball')); });
    await waitFor(() => expect(rollSavingThrow).toHaveBeenCalledTimes(1));
    const context = rollSavingThrow.mock.calls[0][2];
    expect(context.spellName).toBe('Fireball');
    expect(context.saveDc).toBe(15);
    expect(context.saveType).toBe('DEX');
    expect(context.dcSuccess).toBe('half');
    expect(context.autoDamageFormula).toBe('8d6');
    expect(context.autoDamageDamageType).toBe('Fire');
    expect(context.isSpellDamage).toBe(true);
    expect(context.targetName).toBe('AberrantSorcerer');

    await waitFor(() => expect(abilityUseEntries('Fireball').length).toBe(1));
    expect(abilityUseEntries('Fireball')[0].characterName).toBe(MONSTER_NAME);
    expect(abilityUseEntries('Fireball')[0].description).toMatch(/casts Fireball via Spellcasting/);
    expect(abilityUseEntries('Fireball')[0].description).toMatch(/1\/Day use spent — 0 remaining today/);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ Fireball: 1 });

    // Exhausted-refuse shape owned by spellcasting.test.jsx:282-303 — this
    // pins only that THIS row's parsed 1/Day header gates live.
    await act(async () => { fireEvent.click(linkByText('Fireball')); });
    await waitFor(() => expect(refusals('Fireball').length).toBe(1));
    expect(refusals('Fireball')[0].description).toMatch(/already cast Fireball today \(1\/Day\)/);
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(abilityUseEntries('Fireball').length).toBe(1);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ Fireball: 1 });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
