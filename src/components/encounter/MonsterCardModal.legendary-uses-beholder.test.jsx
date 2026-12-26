// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0375 regression: Beholder legendary header was display-only prose
// ("Legendary Action Uses: 3 (4 in Lair)" with NO `uses` field) —
// legendaryHeaderAction() returned null and the card rendered the UNGATED
// branch (no counter, zero chips). Fix was DATA-only: header uses:3 arms
// the counter/spend economy; Chomp gets delegates_to:"Bite" (MA-0022 seam —
// Bite +8 / 3d6+3 Piercing verified live at the click ctx); Glare is the
// MA-0058/0270 eye_rays advisory row with row-authored honest copy (the Eye
// Rays multi-ray block is MA-0374 unparseable — advisory spend + "GM picks
// one eye ray" adjudication is the honest engine seam; MA-0164 silent-burn
// rule: every child row resolves a mechanic, proven live by the two
// effect-distinct clicks below).
//
// 2026-12-25 consolidation: the three data locks fused into ONE row-census
// test (same pure-data read path, beholder rows are absent from BOTH owner
// sweeps — verified); the render-only counter/chips test fused into the
// cold-start Chomp test (the counter + gated chips ARE the MA-0375 render
// proof, and cold start is the stronger seed). The exhausted (3/3) refusal
// clone was removed 2026-12-11: the canonical MA-0070 lane absorbs
// per-monster exhausted clones (the gate fires before chip-type dispatch).
//
// Cite-skipped generics (covered by owners — verified):
// - gate / spend / turn-latch / exhausted / refusal / regain units +
//   delegate resolution + advisory builder chrome + invisibility fallback
//   branch + lair-advisory contract:
//   src/services/encounters/monsterLegendaryUses.test.js
// - modal counter mount, delegated click, exhausted refusal, turn-latch
//   lanes: src/components/encounter/MonsterCardModal.legendary-uses.test.jsx
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';
import { legendaryHeaderAction, legendaryDelegateAction } from '../../services/encounters/monsterLegendaryUses.js';

vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: () => <div className="sp-overlay sphere-picker-stub" />,
}));

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [3, 3, 4], modifier: 0 })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({
  rollAttack: null, rollDamage: null, rollSavingThrow: null,
}));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollSavingThrow = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  ROLLERS.rollDamage = rollDamage;
  ROLLERS.rollSavingThrow = rollSavingThrow;
  return { default: vi.fn(() => ({
    get popupHtml() { return _popupHtml; },
    setPopupHtml: _setPopupHtml,
    rollAttack, rollDamage, rollAbilityCheck: vi.fn(),
    rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })), _setPopupHtml };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Thug 1', creatures: [] } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn((cs, name) => (cs?.creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn(() => Promise.resolve(ctx.value)),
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
import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
const setPopupHtml = useLoggedDiceRoll._setPopupHtml;

const CREATURES = [
  { name: 'Beholder 1', type: 'npc', monsterType: 'aberration', targetName: 'TestPC', currentHp: 136, maxHp: 136, ac: 17, conditions: [] },
  { name: 'Thug 1', type: 'npc', currentHp: 32, maxHp: 32, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const KEY = 'Beholder 1.monsterLegendaryUses';
const LATCH_KEY = 'Beholder 1._legendaryUses_usedRound';

const beholder = () => monstersData.find(m => m.name === 'Beholder');
const row = (name) => beholder().legendary_actions.find(a => a.name === name);

describe('MA-0375 monsters.json data: beholder legendary rows by-name locks', () => {
  it('header arms uses:3 + the Wave 9 lair sentence; Chomp delegates to the real Bite with no own mechanic; Glare is the eye_rays advisory row with honest GM copy', () => {
    const header = row('Legendary Action Uses: 3 (4 in Lair)');
    expect(header.uses).toBe(3);
    expect(legendaryHeaderAction(beholder())).toBe(header);
    expect(header.description).toBe("Immediately after another creature's turn, the beholder can expend a use to take one of the following actions. The beholder regains all expended uses at the start of each of its turns. In its lair the beholder has 4 uses.");

    const chomp = row('Chomp');
    expect(chomp.delegates_to).toBe('Bite');
    expect(chomp.attack_bonus).toBeUndefined();
    expect(chomp.save_dc).toBeUndefined();
    expect(chomp.advisory).toBeUndefined();
    expect(chomp.description).toBe('The beholder makes two Bite attacks.');
    expect(legendaryDelegateAction(beholder(), chomp)).toBe(beholder().actions.find(a => a.name === 'Bite'));

    const glare = row('Glare');
    expect(glare.advisory).toBe('eye_rays');
    expect(glare.attack_bonus).toBeUndefined();
    expect(glare.save_dc).toBeUndefined();
    expect(glare.damage_dice_primary).toBeUndefined();
    expect(glare.delegates_to).toBeUndefined();
    expect(glare.description).toBe('The beholder uses Eye Rays.');
    expect(glare.advisory_message).toBe('uses Eye Rays — GM picks one eye ray and adjudicates its save/damage. Canonical cost is 1 legendary use.');
  });
});

// Live seam: counter mounts, gated effect-distinct clicks run their honest
// lanes once. Exhausted refusal is owner-tested (canonical MA-0070 — see
// header TRIM note); own-turn + turn-latch refusals are service/template
// generics (cite-skipped header above).
describe('MA-0375 MonsterCardModal beholder gated legendary economy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Thug 1', creatures: CREATURES };
  });

  function renderBeholder() {
    const m = makeMonster({
      name: 'Beholder',
      actions: beholder().actions,
      legendary_actions: beholder().legendary_actions,
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Beholder 1', creatures: CREATURES })} />);
  }
  function beholderRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => r.textContent.startsWith(name));
  }

  it('cold start: header arms the (3 left) counter + both rows render gated chips; Chomp click spends 1 (creates uses + turn latch), rolls delegated +8 / 3d6+3 Piercing Bite, spend logged exactly once with honest remainder, zero console dead-end', async () => {
    renderBeholder();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runtime.store[KEY]).toBeUndefined();
    expect(document.querySelector('.mc-legendary-counter').textContent).toBe('(3 left)');
    for (const name of ['Chomp', 'Glare']) {
      const chip = beholderRow(name).querySelector('.mc-dice-link-legendary');
      expect(chip, name).not.toBe(null);
      expect(chip.textContent).toContain('Expend Legendary');
    }
    fireEvent.click(beholderRow('Chomp').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(runtime.store[LATCH_KEY]).toEqual({ round: 1, activeCreature: 'Thug 1' }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Chomp (Bite attack)');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(8);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('3d6 + 3');
    expect(options.damageType).toBe('Piercing');
    expect(options.targetName).toBe('TestPC');
    await waitFor(() => {
      const spends = addEntry.mock.calls.map(c => c[1]).filter(e =>
        e.type === 'ability_use' && /Beholder 1 expends a legendary use for Chomp/.test(String(e.description)));
      expect(spends.length).toBe(1);
      expect(spends[0].description).toMatch(/2 of 3 left/);
    });
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });

  it('Glare gated click spends 1 and lands the advisory record — byte-exact surviving row copy in popup + ability_use log (exactly once), never the invisibility fallback, zero rolls', async () => {
    renderBeholder();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(beholderRow('Glare').querySelector('.mc-dice-link-legendary'));
    await waitFor(() => expect(runtime.store[KEY]).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(setPopupHtml).toHaveBeenCalled());
    const html = String(setPopupHtml.mock.calls[0][0]);
    expect(html).toContain('Legendary Action — Glare');
    expect(html).toContain('GM picks one eye ray');
    // the row's own honest copy must win — never the MA-0058 invisibility fallback
    expect(html).not.toMatch(/invisibility/);
    await waitFor(() => {
      const records = addEntry.mock.calls.map(c => c[1]).filter(e =>
        e.type === 'ability_use' && /Beholder 1 legendary action Glare:/.test(String(e.description)));
      expect(records.length).toBe(1);
      expect(records[0].description).toBe('Beholder 1 legendary action Glare: Beholder 1 uses Eye Rays — GM picks one eye ray and adjudicates its save/damage. Canonical cost is 1 legendary use.');
    });
    expect(ROLLERS.rollAttack).not.toHaveBeenCalled();
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(ROLLERS.rollDamage).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
    errSpy.mockRestore();
  });
});
