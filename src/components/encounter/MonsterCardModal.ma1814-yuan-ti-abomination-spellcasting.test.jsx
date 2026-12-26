// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// MA-1814 data lock: Yuan-ti Abomination Spellcasting rode the MA-0421 /
// MA-1742 markup-gap family — plain-text spell names (zero affordances, row
// inert) while the save_dc 15 + save_type Wisdom pair sat byte-present and
// header-swallowed (§89/§532 fork). DATA-MARKUP fix mirrors the MA-1742
// YOCHLOL INLINE byte-shape: <strong> tier headers + <em> per spell name,
// "; " tier delimiters preserved, NO <br> (original prose was inline —
// adding <br> breaks stripTags byte-equality, §MA-1742 pitfall). "(snakes
// only)" stays OUTSIDE the <em> (§158 unresolvable-name guard), so the
// harvested "Animal Friendship" resolves vs the spell DBs. "At Will:"/"3/Day:"
// headers end ":" → the fake-chip guard skips them; "3/Day:" matches the
// uses-header regex, binding Suggestion maxUses 3. Both spells carry
// structured dc WIS / dc_success "none" with zero damage: the UNGATED At Will
// AF rides the live save seam (rollSavingThrow DC 15 WIS); the GATED
// Suggestion never rolls — it logs the record lane carrying the row DC bytes
// plus its Concentration (Up to 8 hours) tail. This gate+none pairing is the
// abomination-specific fork the e2e below pins.
// COVERAGE SHAPE (spellcasting-twin canonical, per the yochlol/barlgura
// recipe): ONE full-row monsters.json byte-lock (complete-object toEqual with
// the extractor exact-map + uses-map and both-DB §158 membership folded in,
// plus the spell-side shapes the lanes ride) + ONE modal e2e (full chip-text
// equality with the (3/Day · 3 left) counter on Suggestion only, the AF
// cast-recast LIVE save seam with exact context bytes and zero refusals, and
// the Suggestion spend ladder: exact record-log + store bytes per tier, the
// gated lane never rolling, exhausted fourth press refused spell-named with
// zero extra spend or store write). Generic lanes cited, not duplicated:
// counter badge render → spellcasting.test.jsx "renders per-day uses counter
// on limited spells only"; exhausted spend + spell-named refusal shape →
// "spends the 1/Day use on cast and refuses a second same-day cast with a
// spell-named refusal log"; At Will null monsterSpellUses store → "At Will
// spells stay advisory record-only — no spend, no refusal, ungated". Sibling
// action rows (Multiattack/Bite/Constrict/Poison Spray) are not this lane's
// Spellcasting bytes — their plain-prose scope check and unrelated DC pairs
// were pruned with the MA-1742 recipe (full-row toEqual already locks the
// one row the chips are built from). DC arithmetic restatement removed (row
// save_dc byte pinned once).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const allSpells = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));
const realSpells = (names) => allSpells.filter(s => names.includes(s.name));

const YT_SPELLS = ['Animal Friendship', 'Suggestion'];
const MONSTER_NAME = 'Yuan-ti Abomination 1';

// Exact byte-lock: two <strong> headers + two <em> names, "(snakes only)"
// OUTSIDE the <em>, "; " tier delimiter byte-kept, inline (no <br>/\n).
const YT_FIXED_BYTES = 'The yuan-ti casts one of the following spells, requiring no Material components and using Wisdom as the spellcasting ability (spell save DC 15): <strong>At Will:</strong> <em>Animal Friendship</em> (snakes only); <strong>3/Day:</strong> <em>Suggestion</em>';

const yuanTi = monsters.find(m => m.index === 'yuan-ti-abomination');
const row = yuanTi.actions.find(a => a.name === 'Spellcasting');

// ── Mocks (mirror MonsterCardModal.ma1742-yochlol-spellcasting.test.jsx;
// diceRoller mock purged — the save seam rolls only through the fully
// mocked useLoggedDiceRoll hook) ─────────────────────────────────────────────

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((version) => Promise.resolve(version === '2024' ? spells2024 : realSpells(YT_SPELLS))),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _rollAttack = vi.fn();
  const _rollDamage = vi.fn();
  const _rollAbilityCheck = vi.fn();
  const _rollSavingThrow = vi.fn();
  const _rollSkillCheck = vi.fn();
  const _rollInitiative = vi.fn();
  const _quickRollPlayerSave = vi.fn();
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });

  const mockHook = vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack: _rollAttack,
    rollDamage: _rollDamage,
    rollAbilityCheck: _rollAbilityCheck,
    rollSavingThrow: _rollSavingThrow,
    rollSkillCheck: _rollSkillCheck,
    rollInitiative: _rollInitiative,
    quickRollPlayerSave: _quickRollPlayerSave,
  }));

  return {
    default: mockHook,
    _rollSavingThrow,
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
  findCreatureByName: vi.fn(({ creatures } = {}, name) => (creatures || []).find(c => c.name === name) || null),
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
    key: (characterKey, propertyName) => `${characterKey}.${propertyName}`,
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
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'automation blocked' && (name == null || e.abilityName === name));
}

function renderYuanTi() {
  const m = makeMonster({ name: yuanTi.name, index: 'yuan-ti-abomination', type: 'monstrosity', actions: [row] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: 'monstrosity', targetName: 'Bandit 1', currentHp: yuanTi.hit_points, maxHp: yuanTi.hit_points, conditions: [] },
    { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock ────────────────────────────────────────────────────────────────

describe('MA-1814 monsters.json data lock: Yuan-ti Abomination Spellcasting row', () => {
  it('row byte-locked full-object (numeric save_dc 15 + save_type Wisdom pair kept byte-untouched §89, "(snakes only)" OUTSIDE the <em>, "; " tier delimiter, no other keys); extractor exact-map harvests both names in authored order gating Suggestion only — headers and "(snakes only)" never enter the harvest (no fake chips §161/§648); both names resolve in BOTH spell DBs (§158 trap INACTIVE) as dc WIS / dc_success "none" / damage-free — Suggestion concentrating "Up to 8 hours" (the tail its record log prints) and Animal Friendship not (the ungated cast that rides the save seam)', () => {
    expect(row).toEqual({
      name: 'Spellcasting',
      description: YT_FIXED_BYTES,
      save_dc: 15,
      save_type: 'Wisdom',
    });
    expect(extractSpellNamesFromSpellcasting(row.description)).toEqual(YT_SPELLS);
    expect(extractSpellcastingSpellUses(row.description)).toEqual({ Suggestion: 3 });
    YT_SPELLS.forEach(n => {
      expect(allSpells.some(s => s.name === n)).toBe(true);
      expect(spells2024.some(s => s.name === n)).toBe(true);
    });
    const suggestion = allSpells.find(s => s.name === 'Suggestion');
    const animalFriendship = allSpells.find(s => s.name === 'Animal Friendship');
    for (const s of [suggestion, animalFriendship]) {
      expect(s.dc.dc_type).toBe('WIS');
      expect(s.dc.dc_success).toBe('none');
      expect(s.damage ?? null).toBeNull();
    }
    expect(suggestion.concentration).toBe(true);
    expect(suggestion.duration).toBe('Up to 8 hours');
    expect(animalFriendship.concentration).toBe(false);
  });
});

// ── Modal e2e: chips + both cast lanes + spend ladder ───────────────────────

describe('MA-1814 MonsterCardModal Yuan-ti Abomination Spellcasting chips', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    runtime.setRuntimeValue.mockImplementation((characterKey, propertyName, value) => { runtime.store[`${characterKey}.${propertyName}`] = value; return Promise.resolve(); });
    runtime.getRuntimeValue.mockImplementation((characterKey, propertyName) => runtime.store[`${characterKey}.${propertyName}`] ?? null);
    runtime.useRuntimeValue.mockImplementation((characterKey, propertyName) => runtime.store[`${characterKey}.${propertyName}`] ?? null);
  });

  it('renders two chips in authored order with the (3/Day · 3 left) counter on Suggestion only and the At Will chip bare (the zero-chip inert row is gone); Animal Friendship cast-recast LIVE-routes the enforced WIS save at row DC 15 with dc_success none — "(snakes only)" never blocks resolution — zero refusals; Suggestion spends 3→0 over three casts, each logging exact record-lane bytes carrying the row DC 15 WIS and its Concentration tail plus the decrementing 3/Day counter, the gated lane never rolling; fourth same-day press refuses spell-named with zero extra spend or store write', async () => {
    renderYuanTi();
    expect(spellLinks().map(el => el.textContent.split('(')[0].trim())).toEqual(YT_SPELLS);
    expect(linkByText('Suggestion').textContent).toContain('(3/Day · 3 left)');
    expect(linkByText('Animal Friendship').textContent).not.toMatch(/\/Day/);

    // At Will AF: repeats ungated, each press riding the live save seam.
    // ability_use lands only after the save resolves (mock never resolves);
    // this lane's affordance proof is the save seam itself, and its null
    // monsterSpellUses store is owned by spellcasting.test.jsx "At Will
    // spells stay advisory record-only — no spend, no refusal, ungated".
    for (let i = 0; i < 2; i++) {
      await act(async () => { fireEvent.click(linkByText('Animal Friendship')); });
      await waitFor(() => expect(rollSavingThrow).toHaveBeenCalledTimes(i + 1));
    }
    const context = rollSavingThrow.mock.calls[0][2];
    expect(context.spellName).toBe('Animal Friendship');
    expect(context.saveDc).toBe(15);
    expect(context.saveType).toBe('WIS');
    expect(context.dcSuccess).toBe('none');
    expect(refusals()).toHaveLength(0);

    // Gated Suggestion: record lane logs the DC bytes, never rolls.
    for (let i = 0; i < 3; i++) {
      await act(async () => { fireEvent.click(linkByText('Suggestion')); });
    }
    await waitFor(() => expect(abilityUseEntries('Suggestion').length).toBe(3));
    expect(abilityUseEntries('Suggestion').map(e => e.description)).toEqual(
      [2, 1, 0].map(remaining => `Yuan-ti Abomination 1 casts Suggestion via Spellcasting (spell save DC 15, WIS). Concentration (Up to 8 hours). 3/Day use spent — ${remaining} remaining today (resets at a long rest, GM-enforced for monsters). Spell effect is recorded; GM-enforced for monsters.`)
    );
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ Suggestion: 3 });
    expect(rollSavingThrow).toHaveBeenCalledTimes(2);

    await act(async () => { fireEvent.click(linkByText('Suggestion')); });
    await waitFor(() => expect(refusals('Suggestion').length).toBe(1));
    expect(refusals('Suggestion')[0].description).toBe(
      'Yuan-ti Abomination 1 has already cast Suggestion today (3/Day) — Suggestion refused. Uses reset at a long rest; GM-enforced for monsters.'
    );
    expect(abilityUseEntries('Suggestion').length).toBe(3);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`]).toEqual({ Suggestion: 3 });
    expect(rollSavingThrow).toHaveBeenCalledTimes(2);
  });
});
