// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0558 data lock: Death Cultist Spellcasting rode the MA-0524/0532
// markup-gap twin template. Pre-fix ONLY the tier header carried <strong>;
// Speak with Dead/Thaumaturgy were plain text — extractSpellNamesFromSpellcasting
// returned [] → SpellCastLinks null → zero chips, and the orphaned
// spell_save_dc 14 never reached the advisory cast log (row-level save_dc
// absent; MA-0532 Spellcasting-row fork). DATA fix: <em> on each spell name
// + trailing numeric save_dc 14 + save_type Wisdom; headers byte-kept,
// strip-tags byte-equality proves markup-only diff.
// Trimmed 2026-12-24: 5→2, twin-shape of ma0532's 5→2 (#652/ma0576/ma0619/
// bullywug #2090 precedent): the three data-lock its fold into ONE (strip-tags
// full-text + BY-name extraction + exact {} gate map + save_dc/save_type pair +
// DC-arith tied to the field, ma1958 shape); the chip-render test merges into
// the cast e2e as its opening fingerprint. Drops: spell_save_dc/
// spellcasting_ability echoes — UNREAD on this lane (isUtilitySpellCastRow
// short-circuits on the name "Spellcasting", MonsterCardHelpers.js:501;
// isSpellOriginAction only feeds attack-chip options, MonsterCardModal.jsx:1780;
// monsterSpellcastingAbility only feeds the Counterspell lane this monster
// lacks — ma0532/ma0536/ma0860 precedent); /spell save DC 14/ regex (strip-tags
// full-text pins the prose); per-chip /Day negative (class owned at
// spellcasting.test.jsx:275 ungated-spell leg). Dead mocks purged by empirical
// bisect (ma0532/bullywug precedent, same lanes): damageUtils, rangeValidation,
// mapsService, abilityLookup. dataLoader mock switched to the FULL disk tables
// (ma0532/ma0619 pattern) — the old subset pinned findMonsterSpell's
// 2024-fallback shape instead of production 5e-first resolution.
// Cite-skip owners: chip render + per-day counters spellcasting.test.jsx
// :184/:275 (MA-0003/MA-0012); gated spend/refusal wording :281/:317/:518
// (MA-0276) + usage.test.js:16-38 (#571); advisory no-save-roll class
// ma0524:222 (Sleep); damageless advisory + row-DC log → ma1959-orcus-wand-
// spellcasting (file-level cite). Distinct here: the full At Will two-spell
// row — exact toEqual gate map {} subsumes the ungated/At Will negatives
// (#653), the DC 14 + Wisdom pair is this row's orphaned fork fix (seam e2e
// only, per ticket claim), and zero save rolls across BOTH damageless spells
// + an ungated repeat cast (Speak with Dead ×2) in one lane is row-specific
// (asserted inline in the cast e2e).
import { readFileSync } from 'node:fs';
import { render, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps, defaultConditionEffects } from './MonsterCardModal.test-utils.js';
import { extractSpellNamesFromSpellcasting, extractSpellcastingSpellUses } from './MonsterCardHelpers.js';

const monsters = JSON.parse(readFileSync('public/data/monsters.json', 'utf8'));
const spells5e = JSON.parse(readFileSync('public/data/spells.json', 'utf8'));
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));

const dc = monsters.find(m => m.index === 'death-cultist');
const dcRow = dc.actions.find(a => a.name === 'Spellcasting');

const REAL_SPELLS = ['Speak with Dead', 'Thaumaturgy'];

// Pre-fix description fingerprint (git HEAD, monsters.json) — markup-only diff
// proof: strip every tag from the FIXED row and it equals this byte-for-byte.
const DC_PLAIN_ORIGINAL = 'The cultist casts one of the following spells, using Wisdom as the spellcasting ability (spell save DC 14):\nAt Will: Speak with Dead, Thaumaturgy';
const stripTags = (d) => d.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '');

const MONSTER_NAME = 'Death Cultist 1';

vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// dataLoader LIVE: render suspends until loadSpells resolves — full disk tables
// so findMonsterSpell resolves 5e-first exactly as in production.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn((ruleset) => Promise.resolve(ruleset === '2024' ? spells2024 : spells5e)),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _rollSavingThrow = vi.fn();

  const mockHook = vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: vi.fn((val) => { _popupHtml = val; }),
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    rollAbilityCheck: vi.fn(),
    rollSavingThrow: _rollSavingThrow,
    rollSkillCheck: vi.fn(),
    rollInitiative: vi.fn(),
    quickRollPlayerSave: vi.fn(),
  }));

  return { default: mockHook, _rollSavingThrow };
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

function renderCultist() {
  const m = makeMonster({ name: 'Death Cultist', actions: [dcRow] });
  const creatures = [
    { name: MONSTER_NAME, type: 'npc', monsterType: 'humanoid', targetName: 'Bandit', ac: 17, currentHp: 127, maxHp: 127, conditions: [] },
    { name: 'Bandit', type: 'player', ac: 12, currentHp: 11, maxHp: 11, conditions: [], computedStats: {} },
  ];
  render(<MonsterCardModal {...makeProps(m, { creatureName: MONSTER_NAME, creatures })} />);
}

// ── Data lock: death-cultist Spellcasting row (fork fix + markup-only proof) ──

describe('MA-0558 monsters.json data lock: Death Cultist Spellcasting row', () => {
  it('em-marked At Will row: strip-tags equals pre-fix bytes, both BY-name spells extract ungated (exact {} gate map subsumes the negatives, #653), and the row-level save_dc 14 + save_type Wisdom pair the advisory seam reads is present (8 + WIS +3 + PB +3 = 14)', () => {
    expect(stripTags(dcRow.description)).toBe(DC_PLAIN_ORIGINAL);
    expect(extractSpellNamesFromSpellcasting(dcRow.description)).toEqual(REAL_SPELLS);
    expect(extractSpellcastingSpellUses(dcRow.description)).toEqual({});
    expect(dcRow.save_dc).toBe(14);
    expect(dcRow.save_type).toBe('Wisdom');
    expect(8 + dc.ability_score_modifiers.wis + dc.proficiency_bonus).toBe(dcRow.save_dc);
  });
});

// ── Modal: two chips live + ungated advisory cast e2e (the MA-0558 fork fix) ──

describe('MA-0558 MonsterCardModal Death Cultist Spellcasting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  });

  it('two spell chips render from the marked row (zero-chip inert row is gone) and ungated advisory casts — Thaumaturgy once + Speak with Dead twice — log row DC 14 Wisdom with zero save rolls on both damageless spells and zero uses spent', async () => {
    renderCultist();
    expect(spellLinks().map(el => el.textContent.split('(')[0].trim())).toEqual(REAL_SPELLS);

    await act(async () => { fireEvent.click(linkByText('Thaumaturgy')); });
    await waitFor(() => expect(abilityUseEntries('Thaumaturgy').length).toBe(1));
    await act(async () => { fireEvent.click(linkByText('Speak with Dead')); });
    await waitFor(() => expect(abilityUseEntries('Speak with Dead').length).toBe(1));
    await act(async () => { fireEvent.click(linkByText('Speak with Dead')); });
    await waitFor(() => expect(abilityUseEntries('Speak with Dead').length).toBe(2));

    expect(abilityUseEntries('Thaumaturgy')[0].description).toMatch(/casts Thaumaturgy via Spellcasting \(spell save DC 14, Wisdom\)/);
    expect(abilityUseEntries('Thaumaturgy')[0].characterName).toBe(MONSTER_NAME);
    expect(abilityUseEntries('Speak with Dead')[1].description).toMatch(/\(spell save DC 14, Wisdom\)/);
    expect(rollSavingThrow).not.toHaveBeenCalled();
    expect(runtime.store[`${MONSTER_NAME}.monsterSpellUses`] ?? null).toBeNull();
  });
});