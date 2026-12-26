// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1802/MA-1803 young-silver-dragon fog lane — the SILVER modal seam ONLY.
// The two disk rows are ADVISORY dicts {name, advisory:"fog_cloud",
// description} sharing one advisory key (consumers key by action.name —
// MA-1779); each press goes through the CLA-325 advisory record: ability_use
// "casts fog cloud" log + GM-enforced popup — NO picker, NO save, NO damage,
// NO zone. Silver fog carries NO zone block, so bronze MA-1766's zoneOnly
// picker lane and white MA-1807's save-picker lane are NOT twins (different
// affordance branches in resolveLairRow, pinned in their own files).
// OWNERS cited-skipped (by describe/function, not line numbers):
// - data classification/affordance + per-row B4-5 stamp counts + advisory log
//   naming for EVERY monsters.json row (incl. these two):
//   monsterLairActions.test.js whole-DB census;
// - generic modal seam — chip-vs-static render branches, chip title format,
//   role/tabindex affordance chrome, advisory press → real addEntry wiring,
//   cannot-act gate: MonsterCardModal.lair-actions.test.jsx;
// - popup/log builder generic copy bytes (initiative-20 note, description
//   format): monsterLairActions.test.js advisory contract describes.
// This file pins only what none of those reach: the two REAL-disk chips render
// as named chips (the historical MA-1802/1803 regression: inert static spans),
// each press lands its OWN abilityName record + the "Lair Action — {name}"
// popup prefix, and the B4-5 lastSpellCast cast-event stamp flows through the
// REAL module import as the ONLY runtime write (advisory arms no zone/te).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';

const aoeProps = vi.hoisted(() => ({ current: null }));

vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: (props) => {
    aoeProps.current = props;
    return <div className="sp-overlay young-silver-fog-picker-stub"><div className="sp-body">{props.titleOverride}</div></div>;
  },
}));

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 0, rolls: [], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 0, rolls: [], modifier: 0 })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({ rollSavingThrow: null, setPopupHtml: null }));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollSavingThrow = vi.fn();
  ROLLERS.rollSavingThrow = rollSavingThrow;
  ROLLERS.setPopupHtml = _setPopupHtml;
  return { default: vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack: vi.fn(), rollDamage: vi.fn(), rollAbilityCheck: vi.fn(),
    rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })), _setPopupHtml };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn((cs, name) => (cs?.creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(() => Promise.resolve({ round: 1, activeCreatureName: 'Bandit 1', creatures: [] })),
}));
vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(() => ({ mode: 'normal', reason: '' })),
  getDistanceFeet: vi.fn(() => null),
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn(() => 30),
}));
vi.mock('../../services/maps/mapsService.js', () => ({ loadMapData: vi.fn().mockResolvedValue(null) }));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    useRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
  };
});
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
}));

import { addEntry } from '../../services/ui/logService.js';

const CREATURES = [
  { name: 'Young Silver Dragon 1', type: 'npc', monsterType: 'dragon', targetName: 'Bandit 1', currentHp: 168, maxHp: 168, ac: 17, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 733, maxHp: 733, ac: 12, conditions: [] },
];

function renderDragon() {
  const dragon = monstersData.find(m => m.index === 'young-silver-dragon');
  const m = makeMonster({ name: 'Young Silver Dragon', lair_actions: dragon.lair_actions });
  return render(<MonsterCardModal {...makeProps(m, { creatureName: 'Young Silver Dragon 1', creatures: CREATURES })} />);
}

function lairChips() {
  return Array.from(document.querySelectorAll('.mc-dice-link-lair'));
}

function lairRows() {
  const title = Array.from(document.querySelectorAll('h5.mc-section-title')).find(h => h.textContent.includes('Lair Actions'));
  return Array.from(title.nextElementSibling.querySelectorAll('.mc-action'));
}

// Per-chip table: both rows share advisory key "fog_cloud" and byte-identical
// disk prose — only the NAME differs; each press must land its OWN record.
const FOG_CHIPS = [
  { i: 0, name: 'Fog Cloud' },
  { i: 1, name: 'Rolling Fog' },
];

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  aoeProps.current = null;
});

describe('MA-1802/MA-1803 young-silver-dragon fog advisory lair lane lock', () => {
  it('lair block renders TWO named advisory chips "Fog Cloud" + "Rolling Fog" — zero static prose rows, zero DC text', () => {
    renderDragon();
    // Chip text equality carries the whole census: both names present (the
    // MA-1802/1803 regression was inert prose rows), and a save-shaped chip
    // would render "DC ..." text instead. Generic chip chrome (title format,
    // role/tabindex) is pinned for the same branch in lair-actions.test.jsx.
    const chips = lairChips();
    expect(chips.map(c => c.textContent.trim())).toEqual(['Fog Cloud', 'Rolling Fog']);
    const rows = lairRows();
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.querySelectorAll('.mc-dice-link-lair').length)).toEqual([1, 1]);
  });

  it('BOTH chips press as CLA-325 advisory records: one ability_use "casts fog cloud" log per press (each naming THIS chip) + popup, NO picker/save, and the B4-5 cast-event stamp is the ONLY runtime write', async () => {
    renderDragon();
    for (const { i, name } of FOG_CHIPS) {
      aoeProps.current = null;
      const logsBefore = addEntry.mock.calls.length;
      const popupsBefore = ROLLERS.setPopupHtml.mock.calls.length;
      fireEvent.click(lairChips()[i]);
      await waitFor(() => expect(addEntry.mock.calls.length, `chip ${i} logged nothing`).toBe(logsBefore + 1));
      const entry = addEntry.mock.calls[logsBefore][1];
      expect(entry.type).toBe('ability_use');
      expect(entry.characterName).toBe('Young Silver Dragon 1');
      expect(entry.abilityName, `chip ${i} abilityName`).toBe(name);
      // The advisory key "fog_cloud" must derive the spell-name cast claim in
      // BOTH records, and a save-less row must claim no save DC (the
      // initiative-20/GM-enforced note bytes are owned by the
      // monsterLairActions.test.js census for every advisory row).
      expect(entry.description).toMatch(/casts fog cloud/i);
      expect(entry.description).not.toMatch(/save DC/i);
      expect(ROLLERS.setPopupHtml.mock.calls.length, `chip ${i} popup`).toBe(popupsBefore + 1);
      const html = String(ROLLERS.setPopupHtml.mock.calls[popupsBefore][0]);
      expect(html).toMatch(new RegExp(`Lair Action — ${name}`));
      expect(html).toMatch(/casts fog cloud/i);
      expect(aoeProps.current, `chip ${i} opened a picker`).toBeNull();
      // B4-5 (2026-12-20): the campaign cast-event record (#789 shape — the
      // creature_within_5ft_casts_spell gate's second leg; the lair-action
      // cast was invisible to it pre-fix) is the ONLY runtime write on the
      // advisory lane, and it flows through the REAL module import (the modal
      // passes no deps override — the service-file census only proves the
      // deps-spy path). The advisory still arms no zone/te state.
      expect(Object.keys(runtime.store), `chip ${i} store keys`).toEqual(['campaign.lastSpellCast']);
      expect(runtime.store['campaign.lastSpellCast'], `chip ${i} cast-event record`).toEqual({
        casterName: 'Young Silver Dragon 1', spellName: 'fog cloud', round: 1, timestamp: expect.any(Number),
      });
    }
    expect(ROLLERS.rollSavingThrow).toHaveBeenCalledTimes(0);
  });
});
