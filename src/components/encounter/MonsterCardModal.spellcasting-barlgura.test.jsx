// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-0362 regression: Barlgura Spellcasting save-leg — the row was prose-only
// ("spell save DC 13" with no numeric save_dc/save_type), so Phantasmal Killer
// prompted "DC Unknown", saveResult null, zero damage, Frightened never landed,
// use spent anyway. Fix = DATA save_dc 13 + save_type "Wisdom" (MA-0318/0328
// shape) AND DATA spells.json PK lv6 upcast dice ("(level 6 version)" upcast =
// 6d10) AND the MA-0362 damage-leg condition source (spellDamageLegFailCondition
// → the spell text's "on a failed save … becomes frightened" rides saveConditions
// to the MV-27 applyFailedSaveConditions leg; dc_success none = zero on success).
// COVERAGE SHAPE (spellcasting-twin canonical): ONE full-row monsters.json
// byte-lock (complete-object toEqual, extractor exact-map + uses-map folded in,
// 5e-DB membership for all four chips, PK lv6-upcast/dc bytes, and the
// "(level 6 version)" → slot 6 → 6d10 resolve the modal rides) + ONE
// spellDamageLegFailCondition truth table + ONE modal e2e (full chip-text
// equality with per-tier counters, adjudicated PK save-leg context, exact
// spend-ladder ability_use log bytes + characterName, exhausted-refusal zero
// side-effects + zero-extra-spend count pin, no-save utilities and Entangle
// staying advisory while spending).
// This file OWNS spellDamageLegFailCondition (cited by the MA-0362 cite-skip in
// MonsterCardHelpers.damageless-spell-save-leg.test.jsx), the "(level 6
// version)" upcast resolve (spellCastLevelFromSpellcasting ownership shared
// with ma1202-mummy-lord; cited by spell-attack.test.jsx), and the spell-side
// dc_type precedence on the advisory log (Entangle STR beats the row's authored
// Wisdom — cited by the ma1150-merfolk-wavebender header).
// Entangle REMAINS advisory BY DESIGN: zone carve-out (area_of_effect cube 20,
// MA-0003/CLA-325 — no zone-consumer engine, MA-0348 report precedent).
// Generic lanes cited, not duplicated (stale line cites retargeted to describe
// refs): exhausted 1/Day spend + spell-named refusal → spellcasting.test.jsx
// "spends the 1/Day use on cast and refuses a second same-day cast with a
// spell-named refusal log"; 2/Day spend×2 + third refusal → "Awaken spends
// 2/Day with a SINGLE ability_use log per spend, refuses the 3rd cast"; At Will
// advisory → "At Will spells stay advisory record-only — no spend, no refusal,
// ungated"; counter badge bytes → ability-save-uses.test.jsx "fresh row renders
// (2/Day · 2 left)"; MA-0049 refusal popup/log builder bytes →
// MonsterCardHelpers.usage.test.js "MA-0049 no-target refusal — MonsterCardModal
// re-export lane"; modal unarmed-save press guard → ma1150-merfolk-wavebender
// "MA-1150 Control Water no-target guard (defect 2)" — the spell-agnostic
// unarmed PK press leg REMOVED here (guard code is spell-agnostic; refusal
// bytes owned by usage.test.js). DC arithmetic removed — row save_dc byte
// pinned once.
// Mock hygiene (azer/archlich twin bisect): conditionEffects mock purged —
// live proof, this lane passes on the real module (armed-target save seam reads
// conditions straight from the mocked creature list); diceRoller/sanitize/
// damageUtils/rangeValidation/mapsService/abilityLookup stay purged (save seam
// rolls only through the fully mocked useLoggedDiceRoll hook; inert fetch in
// setup.js keeps the real getCombatContext harmless).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses, spellCastLevelFromSpellcasting, spellDamageFormulaAtLevel, spellDamageLegFailCondition, spellHasDamage } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));

const barlgura = monsters.find(m => m.index === 'barlgura');
const row = barlgura.actions.find(a => a.name === 'Spellcasting');
const MONSTER_NAME = 'Barlgura 1';

// Authored chip order from the row's <em>-marked names (resolvable-name guard).
const CHIP_NAMES = ['Disguise Self', 'Invisibility', 'Entangle', 'Phantasmal Killer'];

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Real 5e spells.json bytes filtered to this row's chips (no fixture
// restatement); barlgura is a 5e caster so the 2024 branch stays empty-honest.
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

// ── Re-import mocked modules ────────────────────────────────────────────────

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { addEntry } from '../../services/ui/logService.js';

const rollSavingThrow = useLoggedDiceRoll._rollSavingThrow;

function spellLinks() {
  return Array.from(document.querySelectorAll('.mc-dice-link-spell'));
}

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function entriesOf(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.abilityName === name);
}

function refusals(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'automation blocked' && e.abilityName === name);
}

function renderBarlgura() {
  const m = makeMonster({ ...barlgura, actions: [row] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: barlgura.type, targetName: 'AberrantSorcerer', currentHp: barlgura.hit_points, maxHp: barlgura.hit_points, ac: barlgura.armor_class, conditions: [] },
    { name: 'AberrantSorcerer', type: 'player', currentHp: 100, maxHp: 100, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock ────────────────────────────────────────────────────────────────

describe('MA-0362 monsters.json data lock: Barlgura Spellcasting row', () => {
  it('row byte-locked full-object (the MA-0362 save_dc 13 + save_type "Wisdom" pair, prose DC + tier headers intact, no other keys); extractor exact-map harvests four chips in authored order with the 2/Day + 1/Day gates; all four chips resolve in the REAL 5e DB the mock serves; PK carries canonical lv6 upcast dice 6d10 + dc WIS / dc_success none + frightened clause, and the row\'s "(level 6 version)" resolves to slot 6 → 6d10 (never 4d10 base)', () => {
    expect(row).toEqual({
      name: 'Spellcasting',
      description: 'The barlgura casts one of the following spells, requiring no Material components and using Wisdom as the spellcasting ability (spell save DC 13):<br><strong>2/Day Each:</strong> <em>Disguise Self</em>, <em>Invisibility</em> (self only)<br><strong>1/Day Each:</strong> <em>Entangle</em>, <em>Phantasmal Killer</em> (level 6 version)',
      save_dc: 13,
      save_type: 'Wisdom',
    });
    expect(extractSpellNamesFromSpellcasting(row.description)).toEqual(CHIP_NAMES);
    expect(extractSpellcastingSpellUses(row.description)).toEqual({ 'Disguise Self': 2, Invisibility: 2, Entangle: 1, 'Phantasmal Killer': 1 });
    CHIP_NAMES.forEach(name => expect(spells5e.some(s => s.name === name)).toBe(true));
    const pk = spells5e.find(s => s.index === 'phantasmal-killer');
    expect(pk.damage.damage_at_slot_level['4']).toBe('4d10');
    expect(pk.damage.damage_at_slot_level['6']).toBe('6d10');
    expect(pk.dc).toEqual({ dc_type: 'WIS', dc_success: 'none' });
    expect(pk.description.join(' ')).toMatch(/must make a wisdom saving throw\. On a failed save, the target becomes frightened/);
    expect(spellCastLevelFromSpellcasting(row.description, 'Phantasmal Killer', pk)).toBe(6);
    expect(spellDamageFormulaAtLevel(pk, 6)).toBe('6d10');
  });
});

// ── Damage-leg condition owner (this file is the spellDamageLegFailCondition
// owner per the MA-0362 cite-skip in damageless-spell-save-leg.test.jsx) ─────

describe('MA-0362 spellDamageLegFailCondition — Frightened sourced from the spell text', () => {
  it('PK damage leg arms frightened (clause ability agrees with dc_type WIS); no dc_type / mismatched ability / no failed-save clause never arms', () => {
    const pk = spells5e.find(s => s.index === 'phantasmal-killer');
    expect(spellHasDamage(pk)).toBe(true);
    expect(spellDamageLegFailCondition(pk)).toBe('frightened');
    expect(spellDamageLegFailCondition(null)).toBeNull();
    expect(spellDamageLegFailCondition({ dc: null, description: ['On a failed save, the target becomes frightened.'] })).toBeNull();
    expect(spellDamageLegFailCondition({ dc: { dc_type: 'CON' }, description: ['The target must make a wisdom saving throw. On a failed save, the target becomes frightened.'] })).toBeNull();
    expect(spellDamageLegFailCondition({ dc: { dc_type: 'STR' }, description: ['The target must succeed on a strength saving throw or take 2d6 damage.'] })).toBeNull();
  });
});

// ── Modal e2e ────────────────────────────────────────────────────────────────

describe('MA-0362 Barlgura Spellcasting chips + adjudicated PK save-leg (DC 13, no "DC Unknown")', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('four chips render in authored order with per-tier counters; PK press routes an adjudicated WIS save at DC 13 with full lv6 dice 6d10 + frightened fail-leg + dc_success none and spends the 1/Day use with exact log bytes; second press refuses spell-named with zero extra roll/spend/store write; no-save Disguise Self/Invisibility and zone-Entangle stay advisory on the same row while spending, Entangle\'s log printing spell-side STR over the row\'s authored Wisdom', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBarlgura();

    // Full chip-text equality subsumes order, counter placement and tier
    // gating (generic badge shape owned by ability-save-uses.test.jsx "fresh
    // row renders (2/Day · 2 left)" — here this row's parsed headers prove
    // live).
    expect(spellLinks().map(el => el.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Disguise Self (2/Day · 2 left)',
      'Invisibility (2/Day · 2 left)',
      'Entangle (1/Day · 1 left)',
      'Phantasmal Killer (1/Day · 1 left)',
    ]);

    await act(async () => { fireEvent.click(linkByText('Phantasmal Killer')); });
    await waitFor(() => expect(rollSavingThrow).toHaveBeenCalledTimes(1));
    const [abbr, , context] = rollSavingThrow.mock.calls[0];
    expect(abbr).toBe('WIS');
    expect(context.spellName).toBe('Phantasmal Killer');
    expect(context.saveDc).toBe(13);
    expect(context.saveType).toBe('WIS');
    expect(context.dcSuccess).toBe('none');
    expect(context.autoDamageFormula).toBe('6d10');
    expect(context.autoDamageDamageType).toBe('Psychic');
    expect(context.saveConditions).toEqual(['frightened']);
    expect(context.conditionDurationNote).toBe("for the spell's duration — Concentration, Up to 1 minute (GM-enforced)");
    expect(context.isSpellDamage).toBe(true);
    expect(context.targetName).toBe('AberrantSorcerer');

    await waitFor(() => expect(entriesOf('Phantasmal Killer').filter(e => e.type === 'ability_use').length).toBe(1));
    const spend = entriesOf('Phantasmal Killer').find(e => e.type === 'ability_use');
    expect(spend.characterName).toBe(MONSTER_NAME);
    expect(spend.description).toBe('Barlgura 1 casts Phantasmal Killer via Spellcasting. 1/Day use spent — 0 remaining today (resets at a long rest, GM-enforced for monsters).');
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Phantasmal Killer': 1 });

    // Exhausted-refuse shape owner spellcasting.test.jsx "spends the 1/Day use
    // on cast and refuses a second same-day cast…" — this pins only that THIS
    // row's parsed "1/Day Each:" header gates live, zero side-effects.
    await act(async () => { fireEvent.click(linkByText('Phantasmal Killer')); });
    await waitFor(() => expect(refusals('Phantasmal Killer').length).toBe(1));
    expect(refusals('Phantasmal Killer')[0].description).toMatch(/already cast Phantasmal Killer today \(1\/Day\)/);
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(entriesOf('Phantasmal Killer').filter(e => e.type === 'ability_use').length).toBe(1);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Phantasmal Killer': 1 });

    // Negative guard (#775 pattern): no-save utility spells on THIS row must
    // not ride the save leg. 2/Day spend×2 + third-refuse shape owner
    // spellcasting.test.jsx "Awaken spends 2/Day with a SINGLE ability_use log
    // per spend, refuses the 3rd cast". Invisibility's advisory log rides the
    // real DB concentration bytes.
    await act(async () => { fireEvent.click(linkByText('Disguise Self')); });
    await act(async () => { fireEvent.click(linkByText('Invisibility')); });
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(entriesOf('Disguise Self').find(e => e.type === 'ability_use').description).toBe('Barlgura 1 casts Disguise Self via Spellcasting (spell save DC 13, Wisdom). 2/Day use spent — 1 remaining today (resets at a long rest, GM-enforced for monsters). Spell effect is recorded; GM-enforced for monsters.');
    expect(entriesOf('Invisibility').find(e => e.type === 'ability_use').description).toBe('Barlgura 1 casts Invisibility via Spellcasting (spell save DC 13, Wisdom). Concentration (Up to 1 hour). 2/Day use spent — 1 remaining today (resets at a long rest, GM-enforced for monsters). Spell effect is recorded; GM-enforced for monsters.');
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Phantasmal Killer': 1, 'Disguise Self': 1, Invisibility: 1 });

    // Entangle stays advisory BY DESIGN (zone carve-out MA-0003/CLA-325) and
    // owns the spell-side dc_type precedence: its STR beats the row's authored
    // Wisdom on the advisory log (cited by the ma1150 header); exhausted-refire
    // refusal shape is the same 1/Day gate already proven on PK above.
    await act(async () => { fireEvent.click(linkByText('Entangle')); });
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(entriesOf('Entangle').find(e => e.type === 'ability_use').description).toBe('Barlgura 1 casts Entangle via Spellcasting (spell save DC 13, STR). Concentration (Up to 1 minute). 1/Day use spent — 0 remaining today (resets at a long rest, GM-enforced for monsters). Spell effect is recorded; GM-enforced for monsters.');
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Phantasmal Killer': 1, 'Disguise Self': 1, Invisibility: 1, Entangle: 1 });

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
