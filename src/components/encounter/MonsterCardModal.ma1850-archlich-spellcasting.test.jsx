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
// spell-attack cantrip RESOLVING through the attack seam on the S22
// character-level ladder (fixpass #1097: the pre-fix honest refusal on the
// cantrip-ladder gap MIGRATED with the fix — no-legacy, the gap is closed).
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
// advisory record-only lane rolls nothing. S22 (fixpass #1097): the Fire Bolt
// leg now ROLLS through the attack seam, so rollAttack is hoisted for capture
// (ma1853 ROLLERS precedent); the real spatial/condition/resistance modules
// are neutral for this row pair (mapName null → neutral spatial state; Bandit
// carries no resistances; rangeToFeet('120 feet') → 120).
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

const ROLLERS = vi.hoisted(() => ({ rollAttack: null }));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const rollAttack = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  return {
    default: vi.fn(() => ({
      popupHtml: null,
      setPopupHtml: vi.fn(),
      rollAttack,
      rollDamage: vi.fn(),
      rollAbilityCheck: vi.fn(),
      rollSavingThrow: vi.fn(),
      rollSkillCheck: vi.fn(),
      rollInitiative: vi.fn(),
      quickRollPlayerSave: vi.fn(),
    })),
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

  it('sixteen bare chips render in authored order (exact-name match subsumes the no-/Day-counter check); At-Will Fly repeats ungated stamping row DC 22 with zero uses-store writes; Hold Monster records DC 22 WIS (§336 row-local axis); Fire Bolt routes the spell-attack seam and resolves on the S22 character-level ladder base rung (+14 / 1d10 Fire, zero refusal, zero spend) — Spellcasting-row lane, legendary-cast lane owned by ma1853', async () => {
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

    // S22 (fixpass #1097): the cantrip-ladder gap is CLOSED — Fire Bolt
    // resolves through the attack seam on the character ladder's base rung
    // (a clauseless cantrip casts at its level-1 rung; the "(level N
    // version)" convention arms higher rungs — the scaled-rung end-to-end
    // face is pinned in the describe below).
    await act(async () => { fireEvent.click(linkByText('Fire Bolt')); });
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(refusalEntries('Fire Bolt').length).toBe(0);
    expect(abilityUseEntries('Fire Bolt').length).toBe(1);
    expect(abilityUseEntries('Fire Bolt')[0].description).toMatch(/level 0 ranged spell attack \+14 vs Bandit, formula 1d10/);
    const fireBoltRoll = ROLLERS.rollAttack.mock.calls.find(c => c[0] === 'Fire Bolt');
    expect(fireBoltRoll[1]).toBe(14);
    expect(fireBoltRoll[2].autoDamageFormula).toBe('1d10');
    expect(fireBoltRoll[2].damageType).toBe('Fire');
    expect(fireBoltRoll[2].isSpellDamage).toBe(true);
    expect(fireBoltRoll[2].targetName).toBe('Bandit');
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();
    expect(refusalEntries('Fly').length + refusalEntries('Hold Monster').length).toBe(0);
  });
});

// ── S22 scaled-rung end-to-end (fixpass #1097) ─────────────────────────────
// The "(level N version)" authored-upcast convention (MA-0087) reads the
// CHARACTER ladder: a cantrip row authored with a version clause resolves at
// its book rung through the same attack seam — the only in-lane mechanism by
// which a GM arms a higher cantrip tier (the app has no monster caster-level
// source; the MA-1853 legendary lane authors its own dice instead).

const SCALED_CANTRIP_ROW = {
  name: 'Spellcasting',
  description: 'The apprentice casts one cantrip. <strong>Cantrips (at will):</strong> <em>Fire Bolt</em> (level 5 version).',
  save_dc: 13,
  save_type: 'Intelligence',
  spell_attack_bonus: 7,
};

describe('S22 scaled-rung end-to-end (fixpass #1097)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('Fire Bolt (level 5 version) resolves 2d10 through the attack seam — the character-ladder rung the slot ladder never carried', async () => {
    const m = makeMonster({ name: 'Cantrip Apprentice', actions: [SCALED_CANTRIP_ROW] });
    const creatures = [
      { name: 'Cantrip Apprentice 1', type: 'npc', monsterType: 'humanoid', targetName: 'Bandit', ac: 12, currentHp: 9, maxHp: 9, conditions: [] },
      { name: 'Bandit', type: 'player', ac: 12, currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
    ];
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Cantrip Apprentice 1', creatures })} />);
    await act(async () => { fireEvent.click(linkByText('Fire Bolt')); });
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(refusalEntries('Fire Bolt').length).toBe(0);
    const roll = ROLLERS.rollAttack.mock.calls.find(c => c[0] === 'Fire Bolt');
    expect(roll[1]).toBe(7);
    expect(roll[2].autoDamageFormula).toBe('2d10');
    expect(roll[2].damageType).toBe('Fire');
    expect(roll[2].isSpellDamage).toBe(true);
    expect(roll[2].targetName).toBe('Bandit');
    const cast = abilityUseEntries('Fire Bolt')[0];
    expect(cast.description).toMatch(/level 5 ranged spell attack \+7 vs Bandit, formula 2d10/);
  });
});
