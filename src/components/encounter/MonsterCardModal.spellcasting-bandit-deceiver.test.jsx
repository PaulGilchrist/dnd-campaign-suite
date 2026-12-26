// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0348 regression lane — Bandit Deceiver Spellcasting, damageless-save lift.
// Pre-fix Hold Person was damageless, so handleSpellCast routed it advisory:
// use spent, no save prompt, Paralyzed never landed. Fix = DATA save_dc 14 +
// save_type "Intelligence" AND a routing lift (spellDamagelessSaveCondition
// inside routesToSave, MonsterCardModal.jsx:945/:3175): damageless
// single-target spells with a resolvable dc_type + "must succeed … or be
// <condition>" text route through executeMonsterSaveSpellCast — the condition
// rides saveConditions to the MA-0017 applyFailedSaveConditions leg. Zone
// saves stay advisory (CLA-325); no-dc At Will utility spells stay advisory
// (this file's Disguise Self leg is the row-specific negative guard for the
// lift predicate); unarmed presses refuse with zero spend via the MA-0049
// guard (refuseUnarmedMonsterSaveCast rides the lifted routesToSave,
// MonsterCardModal.jsx:946/:3185 — this file OWNS that lifted-route guard
// rider; the plain save-route guard is ma1150-merfolk-wavebender's "MA-1150
// Control Water no-target guard (defect 2)").
// This file covers exactly two things: the full-row monsters.json byte-lock
// (incl. the Hold Person routing premises the lifted leg adjudicates) and the
// modal proof that the row is alive. Hold-Person-DB-pin test folded into the
// data lock (level/concentration/duration-note bytes and the paralyzed-clause
// regex restated at their helper owner
// MonsterCardHelpers.damageless-spell-save-leg.test.js:88-104); the modal
// conditionDurationNote pin shed to that owner too — the e2e still proves
// WIS/none/paralyzed ride the seam. DC arithmetic removed — row save_dc byte
// pinned once (MA-0318/0328 shape). Generic lanes cited, not duplicated
// (spell-agnostic lane code): counter badge shape spellcasting.test.jsx:276,
// exhausted 1/Day spend + spell-named refusal wording spellcasting.test.jsx
// :282-303, At Will repeat/null store spellcasting.test.jsx:318, zone-save
// advisory (Gust of Wind — NOT on this row) spellcasting.test.jsx:196,
// no-target refusal builder bytes MonsterCardHelpers.usage.test.js:42
// ("MA-0049 no-target refusal — MonsterCardModal re-export lane"). "(level 4
// version)" upcast parse owned by the upcast-parser lanes (ma1202/barlgura).
// Mock hygiene (azer-pyromancer/archpriest twin bisect): conditionEffects
// mock purged — live proof, this lane passes on the real module (armed-target
// save seam reads conditions straight from the mocked creature list);
// diceRoller/sanitize/damageUtils/rangeValidation/mapsService/abilityLookup
// stay purged (save seam rolls only through the fully mocked useLoggedDiceRoll
// hook; inert fetch in setup.js keeps the real getCombatContext harmless).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));

const bandit = monsters.find(m => m.index === 'bandit-deceiver');
const row = bandit.actions.find(a => a.name === 'Spellcasting');
const MONSTER_NAME = 'Bandit Deceiver 1';

// Authored chip order from the row's <em>-marked names (exhaustiveness pin).
const CHIP_NAMES = ['Disguise Self', 'Mage Hand', 'Minor Illusion', 'Hold Person', 'Mage Armor', 'Major Image'];

// ── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Real 5e spells.json bytes filtered to this row's chips (no fixture
// restatement — the data lock proves all six resolve in the 5e DB); bandit is
// a 5e-first caster so the 2024 branch is unreachable and stays empty-honest.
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

function abilityUseEntries(name) {
  return entriesOf(name).filter(e => e.type === 'ability_use');
}

function refusals(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'automation blocked' && e.abilityName === name);
}

function renderBandit({ armed = true } = {}) {
  const m = makeMonster({ name: bandit.name, index: bandit.index, type: bandit.type, actions: [row] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: bandit.type, targetName: armed ? 'AberrantSorcerer' : null, currentHp: bandit.hit_points, maxHp: bandit.hit_points, ac: bandit.armor_class, conditions: [] },
    { name: 'AberrantSorcerer', type: 'player', currentHp: 100, maxHp: 100, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock ─────────────────────────────────────────────────────────────────

describe('MA-0348 monsters.json data lock: Bandit Deceiver Spellcasting row', () => {
  it('row byte-locked full-object (the MA-0348 save_dc 14 + Intelligence pair, <br>-separated tier headers, em-marked names, "1/Day Each:" gate over Hold Person / Mage Armor / Major Image, At Will tier ungated, no other keys); extractor exact-map harvests six chips in authored order gating the trio only; all six resolve in the REAL 5e DB and Hold Person carries the damageless WIS/none no-AoE premises the lifted save-leg adjudicates', () => {
    expect(row).toEqual({
      name: 'Spellcasting',
      description: 'The bandit casts one of the following spells, using Intelligence as the spellcasting ability (spell save DC 14):<br><strong>At Will:</strong> <em>Disguise Self</em>, <em>Mage Hand</em>, <em>Minor Illusion</em><br><strong>1/Day Each:</strong> <em>Hold Person</em> (level 4 version), <em>Mage Armor</em> (included in AC), <em>Major Image</em>',
      save_dc: 14,
      save_type: 'Intelligence',
    });
    expect(extractSpellNamesFromSpellcasting(row.description)).toEqual(CHIP_NAMES);
    expect(extractSpellcastingSpellUses(row.description)).toEqual({ 'Hold Person': 1, 'Mage Armor': 1, 'Major Image': 1 });
    expect(CHIP_NAMES.every(name => spells5e.some(s => s.name === name))).toBe(true);
    const holdPerson = spells5e.find(s => s.index === 'hold-person');
    expect(holdPerson.damage).toBeFalsy();
    expect(holdPerson.dc).toEqual({ dc_type: 'WIS', dc_success: 'none' });
    expect(holdPerson.area_of_effect).toBeFalsy();
  });
});

// ── Modal: chips + lifted save-leg press ────────────────────────────────────

describe('MA-0348 MonsterCardModal Bandit Deceiver Spellcasting — lifted Hold Person save-leg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('six chips render in authored order with the (1/Day · 1 left) counter on the trio only and bare At Will chips; Hold Person press routes an adjudicated WIS save at DC 14 exactly once (row save_dc, damageless autoDamageFormula null, saveConditions paralyzed — the MA-0348 fix; note/regex bytes owned at the helper truth table) and spends the use with a remaining-today log; the second same-day press refuses spell-named with zero extra roll, spend or store write; and no-dc At Will Disguise Self on the same row stays advisory + stamps the B4-5 cast-event record (the save-lane face stamps NONE — it is visible to the gate via the lastAttack leg)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBandit();

    // Full chip-text equality subsumes order, counter placement and the bare
    // At Will chips (generic badge shape owned by spellcasting.test.jsx:276 —
    // here this row's parsed tier headers prove live).
    expect(spellLinks().map(el => el.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Disguise Self',
      'Mage Hand',
      'Minor Illusion',
      'Hold Person (1/Day · 1 left)',
      'Mage Armor (1/Day · 1 left)',
      'Major Image (1/Day · 1 left)',
    ]);

    await act(async () => { fireEvent.click(linkByText('Hold Person')); });
    await waitFor(() => expect(rollSavingThrow).toHaveBeenCalledTimes(1));
    const [abbr, , context] = rollSavingThrow.mock.calls[0];
    expect(abbr).toBe('WIS');
    expect(context.spellName).toBe('Hold Person');
    expect(context.saveDc).toBe(14);
    expect(context.saveType).toBe('WIS');
    expect(context.dcSuccess).toBe('none');
    expect(context.autoDamageFormula).toBeNull();
    expect(context.saveConditions).toEqual(['paralyzed']);
    expect(context.isSpellDamage).toBe(true);
    expect(context.targetName).toBe('AberrantSorcerer');

    await waitFor(() => expect(abilityUseEntries('Hold Person').length).toBe(1));
    expect(abilityUseEntries('Hold Person')[0].characterName).toBe(MONSTER_NAME);
    expect(abilityUseEntries('Hold Person')[0].description).toMatch(/casts Hold Person via Spellcasting\./);
    expect(abilityUseEntries('Hold Person')[0].description).toMatch(/1\/Day use spent — 0 remaining today/);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Hold Person': 1 });
    // B4-5: the SAVE-lane cast stamps NO cast-event record — it is visible to
    // the creature_within_5ft_casts_spell gate via the lastAttack leg (CLA-324
    // monster spell stamps); the stamp extends the UTILITY/advisory seams only.
    expect(runtime.store['campaign.lastSpellCast'] ?? null).toBeNull();

    // Exhausted-refuse shape owned by spellcasting.test.jsx:282-303 — this
    // pins only that THIS row's parsed "1/Day Each:" header gates live.
    await act(async () => { fireEvent.click(linkByText('Hold Person')); });
    await waitFor(() => expect(refusals('Hold Person').length).toBe(1));
    expect(refusals('Hold Person')[0].description).toMatch(/already cast Hold Person today \(1\/Day\)/);
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(abilityUseEntries('Hold Person').length).toBe(1);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Hold Person': 1 });
    // B4-5: the refusal face stamps NOTHING (proceeding-face principle).
    expect(runtime.store['campaign.lastSpellCast'] ?? null).toBeNull();

    // Negative guard for the MA-0348 lift predicate: a no-dc, no-condition
    // At Will spell on THIS row must not ride the save leg (ungated repeat
    // lane owner spellcasting.test.jsx:318).
    await act(async () => { fireEvent.click(linkByText('Disguise Self')); });
    await waitFor(() => expect(abilityUseEntries('Disguise Self').length).toBe(1));
    expect(rollSavingThrow).toHaveBeenCalledTimes(1);
    expect(abilityUseEntries('Disguise Self')[0].description).toMatch(/Spell effect is recorded; GM-enforced for monsters\./);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ 'Hold Person': 1 });
    // B4-5: the CLA-325 advisory face IS a monster utility cast — it stamps
    // the campaign cast-event record (#789 shape; cold board cache → round 1).
    expect(runtime.store['campaign.lastSpellCast']).toEqual({
      casterName: MONSTER_NAME, spellName: 'Disguise Self', round: 1, timestamp: expect.any(Number),
    });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('unarmed press of the lifted damageless Hold Person refuses via MA-0049 before any spend — no save prompt, zero ledger burn (the lifted-route guard rider this file owns; plain-route bytes at usage.test.js:42, sibling route owner ma1150 no-target-guard describe)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderBandit({ armed: false });
    await act(async () => { fireEvent.click(linkByText('Hold Person')); });
    await waitFor(() => expect(entriesOf('Hold Person').some(e => e.type === 'automation' && e.automationType === 'hold_person_refused')).toBe(true));

    const refusal = entriesOf('Hold Person').find(e => e.automationType === 'hold_person_refused');
    expect(refusal.description).toMatch(/refused \(no target\)/);
    expect(refusal.description).toMatch(/Zero spend, no save prompt\./);
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(abilityUseEntries('Hold Person')).toHaveLength(0);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();
    // B4-5: the MA-0049 refusal face stamps NOTHING (proceeding-face principle).
    expect(runtime.store['campaign.lastSpellCast'] ?? null).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
