// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-0318 regression lane — Archpriest Spellcasting save-leg DC 17.
// Pre-fix the row authored only prose ("spell save DC 17") with no numeric
// save_dc/save_type, so the Flame Strike save-leg died at "DC Unknown — no
// success or failure" with saveResult:null and lv6 damage abandoned. FIX
// bytes: save_dc 17 + save_type "Wisdom" (8 + WIS +5 + PB +4 = 17, CR 12).
// This file OWNS ONLY this row's Spellcasting bytes (full-row toEqual,
// re-verified against monsters.json — the archpriest has no innate/divine
// sibling row, Spellcasting is its sole spell lane) plus the one modal proof
// that the row is alive: six chips in authored order with the 1/Day counter
// on the four gated spells only, and the Flame Strike save-leg adjudicated
// at DC 17 / lv6 "4d6 plus 5d6" Fire with the spend ladder and spell-named
// exhausted-refusal. DC arithmetic restatement removed (row dc bytes pinned
// once). Generic lanes cited, not duplicated (identical spell-agnostic lane
// code): counter badge render + 1/Day spend + spell-named refusal + At Will
// repeat → spellcasting.test.jsx "MonsterCardModal - Spellcasting per-spell
// cast links (MA-0003)", upcast prose parser → MonsterCardHelpers
// spellCastLevelFromSpellcasting (owner ma1202-mummy-lord / barlgura),
// Scorching Ray spell-attack seam → scorching-ray.test.jsx.
// Mock hygiene (spellcasting-twin bisect, ancient-red precedent):
// conditionEffects mock purged — live proof, this lane passes on the real
// module (armed-target save seam reads conditions straight from the mocked
// creature list).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));

const archpriest = monsters.find(m => m.index === 'archpriest');
const row = archpriest.actions.find(a => a.name === 'Spellcasting');
const MONSTER_NAME = 'Archpriest 1';

const CHIP_NAMES = ['Light', 'Thaumaturgy', 'Flame Strike', 'Greater Restoration', 'Raise Dead', 'Zone of Truth'];

// ── Mocks (bisected: diceRoller/sanitize/damageUtils/rangeValidation/
// mapsService/abilityLookup/conditionEffects purged — save seam rolls only
// through the fully mocked useLoggedDiceRoll hook) ──────────────────────────

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// findMonsterSpell is 5e-exact-first (Modal:1852); all six chips resolve in
// the REAL 5e DB (pinned below), so the 2024 fallback is UNREACHABLE for this
// caster — served empty-honest (barlgura/unicorn/archlich/ancient-red
// precedent), never a fixture restatement.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((version) => Promise.resolve(version === '2024' ? [] : spells5e.filter(s => CHIP_NAMES.includes(s.name)))),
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

function renderArchpriest() {
  const m = makeMonster({ name: archpriest.name, index: archpriest.index, type: archpriest.type, actions: [row] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: archpriest.type, targetName: 'AberrantSorcerer', currentHp: archpriest.hit_points, maxHp: archpriest.hit_points, ac: archpriest.armor_class, conditions: [] },
    { name: 'AberrantSorcerer', type: 'player', currentHp: 100, maxHp: 100, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock ────────────────────────────────────────────────────────────────

describe('MA-0318 monsters.json data lock: Archpriest Spellcasting row', () => {
  it('row byte-locked full-object (the MA-0318 save_dc 17 + Wisdom pair, <br>-separated tier headers, em-marked names, upcast parenthetical OUTSIDE the <em>, no other keys); extractor exact-map harvests six chips in authored order gating the four 1/Day spells only; all six resolve EXACT in the 5e DB (2024 fallback unreachable); Flame Strike lv6 upcast bytes "4d6 plus 5d6" Fire DEX half — the exact adjudication the save-leg rides, read from the REAL spells.json the mock serves', () => {
    expect(row).toEqual({
      name: 'Spellcasting',
      description: 'The archpriest casts one of the following spells, requiring no Material components and using Wisdom as the spellcasting ability (spell save DC 17):<br><strong>At Will:</strong> <em>Light</em>, <em>Thaumaturgy</em><br><strong>1/Day Each:</strong> <em>Flame Strike</em> (level 6 version), <em>Greater Restoration</em>, <em>Raise Dead</em>, <em>Zone of Truth</em>',
      save_dc: 17,
      save_type: 'Wisdom',
    });
    expect(extractSpellNamesFromSpellcasting(row.description)).toEqual(CHIP_NAMES);
    expect(extractSpellcastingSpellUses(row.description)).toEqual({ 'Flame Strike': 1, 'Greater Restoration': 1, 'Raise Dead': 1, 'Zone of Truth': 1 });
    CHIP_NAMES.forEach(n => expect(spells5e.some(s => s.name === n)).toBe(true));
    const flameStrike = spells5e.find(s => s.name === 'Flame Strike');
    expect(flameStrike.level).toBe(5);
    expect(flameStrike.damage.damage_at_slot_level['6']).toBe('4d6 plus 5d6');
    expect(flameStrike.damage.damage_type).toBe('Fire');
    expect(flameStrike.dc.dc_type).toBe('DEX');
    expect(flameStrike.dc.dc_success).toBe('half');
  });
});

// ── Modal e2e: chips alive + adjudicated, spending Flame Strike save-leg ────

describe('MA-0318 MonsterCardModal Archpriest Spellcasting chips + Flame Strike save-leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('six chips render in authored order with (1/Day · 1 left) counters on the four gated spells only and bare At Will chips; Flame Strike press routes an adjudicated DEX save at DC 17 exactly once (row save_dc, lv6 "4d6 plus 5d6" Fire from the real DB, isSpellDamage, armed target — no more DC Unknown) and spends the 1/Day use with a remaining-today log; the second same-day press refuses spell-named with zero extra roll, spend or store write', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderArchpriest();

    // Full chip-text equality subsumes order, counter placement and the
    // bare At Will chips (generic counter-badge shape owned by
    // spellcasting.test.jsx — here this row's parsed headers prove live).
    expect(spellLinks().map(el => el.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Light', 'Thaumaturgy',
      'Flame Strike (1/Day · 1 left)', 'Greater Restoration (1/Day · 1 left)',
      'Raise Dead (1/Day · 1 left)', 'Zone of Truth (1/Day · 1 left)',
    ]);

    await act(async () => { fireEvent.click(linkByText('Flame Strike')); });
    await waitFor(() => expect(rollSavingThrow).toHaveBeenCalledTimes(1));
    const context = rollSavingThrow.mock.calls[0][2];
    expect(context.spellName).toBe('Flame Strike');
    expect(context.saveDc).toBe(17);
    expect(context.saveType).toBe('DEX');
    expect(context.dcSuccess).toBe('half');
    expect(context.autoDamageFormula).toBe('4d6 plus 5d6');
    expect(context.autoDamageDamageType).toBe('Fire');
    expect(context.isSpellDamage).toBe(true);
    expect(context.targetName).toBe('AberrantSorcerer');

    await waitFor(() => expect(abilityUseEntries('Flame Strike').length).toBe(1));
    expect(abilityUseEntries('Flame Strike')[0].characterName).toBe(MONSTER_NAME);
    expect(abilityUseEntries('Flame Strike')[0].description).toMatch(/casts Flame Strike via Spellcasting/);
    expect(abilityUseEntries('Flame Strike')[0].description).toMatch(/1\/Day use spent — 0 remaining today/);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Flame Strike': 1 });

    // Exhausted-refuse shape owned by spellcasting.test.jsx — this pins only
    // that THIS row's parsed 1/Day Each header gates Flame Strike live.
    await act(async () => { fireEvent.click(linkByText('Flame Strike')); });
    await waitFor(() => expect(refusals('Flame Strike').length).toBe(1));
    expect(refusals('Flame Strike')[0].description).toMatch(/already cast Flame Strike today \(1\/Day\)/);
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(abilityUseEntries('Flame Strike').length).toBe(1);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Flame Strike': 1 });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
