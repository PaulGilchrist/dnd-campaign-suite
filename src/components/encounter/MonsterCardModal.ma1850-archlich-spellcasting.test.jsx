// @maintained-by-ai 2026-11-28
// MA-1850 data lock: Archlich Spellcasting rode the MA-0421/MA-0611/MA-0619
// twin markup-gap template. Pre-fix the WHOLE description was plain text —
// extractors returned []/{} → SpellCastLinks null → ZERO .mc-dice-link-spell
// chips, nothing castable on the row. DATA fix: house-style
// <strong>Tier:</strong> <em>Spell</em> INLINE (yochlol MA-1742 byte-shape,
// no <br>); cosmetic "Mage Hand,Mage Armor" missing space fixed in the same
// pass. Row already carried save_dc 22 + save_type "Intelligence" (§89).
// Phantasmagoria is ABSENT from BOTH spells.json indexes (MA-0599 junk-log
// lane) — it stays PLAIN TEXT: emphasis marks resolvable names only, no fake
// chip; the byte-lock below pins its unmarked form directly. Blade Ward joined
// the 5e index (spell-data completeness pass, 2026-11-19) — casts resolve
// 5e-exact-first; the §207 fallback lane is cited history.
// This file OWNS ONLY: this row's Spellcasting bytes (full-row toEqual,
// re-verified against monsters.json) and the modal proof that the marked row
// is alive — sixteen bare chips in authored order, At-Will casts repeating
// with the row's DC 22 + save axis stamped on the log, and the Fire Bolt
// spell-attack cantrip refusing honestly on the cantrip-ladder gap.
// Cite-skip owners (NOT restated here): Fire Bolt legendary-cast lane →
// ma1853-archlich-cast-cantrip; Dread Word DC 22 chip lane →
// ma1855-archlich-dread-word; 1/Day spend + spell-named refusal bytes →
// spellcasting.test.jsx 'spends the 1/Day use on cast…' (this row authors NO
// gates — uses map {}, no spend cascade exists here); Lightning Bolt half/8d6
// save routing → spellcasting.test.jsx 'casting Lightning Bolt routes a
// spell-attributed save…'; generic header/name/uses parser truth → same file's
// 'MonsterCardHelpers spellcasting extraction' + 'extractSpellcastingSpellUses'
// describes; monsterSpellAttackBonus prose-seam authoring → spell-attack.test
// .jsx and scorching-ray.test.jsx (the "+14" bytes live in the row lock here).
// Mock hygiene (unicorn ma1634 twin bisect): sanitize, conditionEffects,
// damageUtils, rangeValidation, mapsService, abilityLookup purged — the
// advisory record-only lane rolls nothing.
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));

const archlich = monsters.find(m => m.index === 'archlich');
const archlichRow = archlich.actions.find(a => a.name === 'Spellcasting');

const CHIP_NAMES = [
  'Blade Ward', 'Fire Bolt', 'Mage Hand', 'Mage Armor',
  'Counterspell', 'Dispel Magic', 'Fly', 'Hold Monster', 'Lightning Bolt', 'Shield',
  'Mind Blank', 'Power Word Stun', 'Dominate Monster', 'Meteor Swarm', 'Time Stop', 'Wish',
];

// Pre-fix plain baseline: identical stripped text, names unmarked, typo fixed.
const PRE_FIX_DESCRIPTION = 'The archlich is a 20th-level spellcaster. Its spellcasting ability is Intelligence (spell save DC 22, +14 to hit with spell attacks). It has the following Wizard spells prepared: Cantrips (at will): Blade Ward, Fire Bolt, Mage Hand, Mage Armor. 1st-7th level (at will): Counterspell, Dispel Magic, Fly, Hold Monster, Lightning Bolt, Phantasmagoria, Shield. 8th-9th level (3 slots total per spell level): Mind Blank, Power Word Stun, Dominate Monster, Meteor Swarm, Time Stop, Wish.';
const stripTags = (d) => d.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '');

const MONSTER_NAME = 'Archlich 1';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// findMonsterSpell is 5e-exact-first (Modal); all sixteen names resolve in the
// 5e index (pinned below), so the 2024 fallback is UNREACHABLE for this
// caster — served empty-honest (barlgura/unicorn precedent), never a fixture
// restatement.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((ruleset) => Promise.resolve(ruleset === '2024' ? [] : spells5e.filter(s => CHIP_NAMES.includes(s.name)))),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: vi.fn(),
    rollSkillCheck: vi.fn(),
    rollInitiative: vi.fn(),
    quickRollPlayerSave: vi.fn(),
  })),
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

function spellLinks() {
  return Array.from(document.querySelectorAll('.mc-dice-link-spell'));
}

function linkByText(text) {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.textContent.includes(text)) || null;
}

function abilityUseEntries(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'ability_use' && e.abilityName === name);
}

function refusalEntries(name) {
  return addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'automation blocked' && e.abilityName === name);
}

function renderArchlich() {
  const m = makeMonster({ name: 'Archlich', actions: [archlichRow] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: 'undead', targetName: 'Bandit', ac: 15, currentHp: 475, maxHp: 475, conditions: [] },
    { name: 'Bandit', type: 'player', ac: 12, currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock: archlich Spellcasting row (full-object, monsters.json bytes) ──

describe('MA-1850 monsters.json data lock: Archlich Spellcasting row', () => {
  it('row byte-locked full-object (house-style inline <strong>/<em> markup, Phantasmagoria plain, save_dc 22 + Intelligence pair, no other keys); stripped text equals the pre-fix baseline (markup-only fix, typo repaired); extractor harvests exactly the sixteen marked names in authored order with ZERO gates; all sixteen resolve EXACT in the 5e DB and Phantasmagoria is absent from BOTH indexes', () => {
    expect(archlichRow).toEqual({
      name: 'Spellcasting',
      description: 'The archlich is a 20th-level spellcaster. Its spellcasting ability is Intelligence (spell save DC 22, +14 to hit with spell attacks). It has the following Wizard spells prepared: <strong>Cantrips (at will):</strong> <em>Blade Ward</em>, <em>Fire Bolt</em>, <em>Mage Hand</em>, <em>Mage Armor</em>. <strong>1st-7th level (at will):</strong> <em>Counterspell</em>, <em>Dispel Magic</em>, <em>Fly</em>, <em>Hold Monster</em>, <em>Lightning Bolt</em>, Phantasmagoria, <em>Shield</em>. <strong>8th-9th level (3 slots total per spell level):</strong> <em>Mind Blank</em>, <em>Power Word Stun</em>, <em>Dominate Monster</em>, <em>Meteor Swarm</em>, <em>Time Stop</em>, <em>Wish</em>.',
      save_dc: 22,
      save_type: 'Intelligence',
    });
    expect(stripTags(archlichRow.description)).toBe(PRE_FIX_DESCRIPTION);
    expect(extractSpellNamesFromSpellcasting(archlichRow.description)).toEqual(CHIP_NAMES);
    expect(extractSpellcastingSpellUses(archlichRow.description)).toEqual({});
    CHIP_NAMES.forEach(n => expect(spells5e.some(s => s.name === n)).toBe(true));
    expect(spells5e.some(s => s.name === 'Phantasmagoria')).toBe(false);
    expect(spells2024.some(s => s.name === 'Phantasmagoria')).toBe(false);
  });
});

// ── Modal e2e: the marked row is alive — chips, ungated casts, honest refusal ─

describe('MA-1850 MonsterCardModal Archlich Spellcasting chips', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('sixteen bare chips render in authored order (exact-name match subsumes the no-/Day-counter check); At-Will Fly repeats ungated stamping row DC 22 with zero uses-store writes; Hold Monster records DC 22 WIS (§336 row-local axis); Fire Bolt routes the spell-attack seam and refuses honestly pre-spend on the cantrip-ladder data gap — Spellcasting-row lane, legendary-cast lane owned by ma1853', async () => {
    renderArchlich();
    expect(spellLinks().map(el => el.textContent.trim())).toEqual(CHIP_NAMES);

    await act(async () => { fireEvent.click(linkByText('Fly')); });
    await waitFor(() => expect(abilityUseEntries('Fly').length).toBe(1));
    expect(abilityUseEntries('Fly')[0].description).toMatch(/spell save DC 22/);
    await act(async () => { fireEvent.click(linkByText('Fly')); });
    await waitFor(() => expect(abilityUseEntries('Fly').length).toBe(2));
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();

    await act(async () => { fireEvent.click(linkByText('Hold Monster')); });
    await waitFor(() => expect(abilityUseEntries('Hold Monster').length).toBe(1));
    expect(abilityUseEntries('Hold Monster')[0].description).toMatch(/spell save DC 22, WIS/);

    await act(async () => { fireEvent.click(linkByText('Fire Bolt')); });
    await waitFor(() => expect(refusalEntries('Fire Bolt').length).toBe(1));
    expect(refusalEntries('Fire Bolt')[0].description).toMatch(/no damage formula in spells\.json/);
    expect(refusalEntries('Fire Bolt')[0].description).toMatch(/Zero spend/);
    expect(abilityUseEntries('Fire Bolt').length).toBe(0);
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();
    expect(refusalEntries('Fly').length + refusalEntries('Hold Monster').length).toBe(0);
  });
});
