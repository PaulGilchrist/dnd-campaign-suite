// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1853 regression: Archlich legendary_actions[1] "Cast Cantrip" authored
// name+description only — the gated "Expend Legendary" chip spent a use then
// fall-through'd resolveLegendaryRowMechanic with console.error "no resolvable
// mechanic" (§46/§225 silent-burn). Fix is DATA-only, mirroring the MA-0621
// dracolich Sickening-Ray numeric-spellchild byte-shape: numeric legendary
// children render their OWN +N chip riding the shared header gate, and
// LegendarySpendLink self-suppresses on any numeric affordance. Fire Bolt is
// the ONLY spell ATTACK among the archlich's cantrips. Lane owns the
// cantrip-cast seam only — cited, not re-asserted: Fire Bolt source bytes
// (level-0 ranged, 4d10 at the level-17 rung) live in
// MonsterCardHelpers.s22-cantrip-character-ladder + ma1850-archlich-spellcasting;
// the generic numeric-spellchild press in pounce-dracolich (MA-0621);
// exhausted/refusal economy in legendary-uses (MA-0070); multi-spend in ma1883.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';

// diceRoller mock purged (bisect): rollExpression/rollExpressionDoubled fire only
// on handleDamage legs — this attack lane rolls through the mocked rollAttack;
// the real canRollExpression stays live for chip gating.
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({ rollAttack: null, rollDamage: null, rollSavingThrow: null }));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const rollAttack = vi.fn();
  const rollDamage = vi.fn();
  const rollSavingThrow = vi.fn();
  ROLLERS.rollAttack = rollAttack;
  ROLLERS.rollDamage = rollDamage;
  ROLLERS.rollSavingThrow = rollSavingThrow;
  return { default: vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
    rollAttack, rollDamage, rollAbilityCheck: vi.fn(),
    rollSavingThrow, rollSkillCheck: vi.fn(), rollInitiative: vi.fn(), quickRollPlayerSave: vi.fn(),
  })) };
});
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
  computeConditionEffects: vi.fn(() => ({ noAdvantageAgainst: false, targetDisadvantageCount: 0, riderSaveDisadvantage: false, riderAttackBonus: 0, riderCannotOpportunityAttack: false, speedZero: false })),
  combineAttackModes: vi.fn(() => 'normal'),
  CONDITIONS_THAT_CANNOT_ACT: new Set(['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']),
}));
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'Bandit 1', creatures: [] } }));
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
  rangeToFeet: vi.fn(() => 120),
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
  { name: 'Archlich 1', type: 'npc', monsterType: 'undead', targetName: 'Bandit 1', currentHp: 475, maxHp: 475, ac: 15, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, ac: 12, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 41, maxHp: 41, conditions: [], computedStats: {} },
];

const archlich = () => monstersData.find(m => m.name === 'Archlich');
const legendaryRows = () => archlich().legendary_actions;
const castCantripRow = () => legendaryRows()[1];

// MA-1853 data lock: the formerly inert cantrip row now authors the numeric
// spell-attack seam DIRECTLY (MA-0621 byte-shape), resolving "one Cantrip
// spell attack" as +14 / 4d10 Fire / 120 ft instead of burning the use. The
// numbers trace to Fire Bolt's spells.json bytes (level-20 ladder key "17") —
// that source lock lives in s22-cantrip-character-ladder, not restated here.
describe('MA-1853 monsters.json data: archlich Cast Cantrip legendary row', () => {
  it('row is the MA-0621 numeric-spellchild byte-shape, self-resolving — full identity (no delegates_to/advisory/save_dc/uses: the rows[0] header with uses 3 owns the economy, §165)', () => {
    expect(castCantripRow()).toEqual({
      name: 'Cast Cantrip',
      description: 'The archlich makes one Cantrip spell attack.',
      attack_bonus: 14,
      spell_attack_bonus: 14,
      range: '120 feet',
      damage_dice_primary: '4d10',
      damage_type_primary: 'Fire',
    });
    expect(legendaryRows()[0].uses).toBe(3);
    for (const child of legendaryRows().slice(1)) {
      expect(child.uses).toBeUndefined();
    }
  });
});

// MA-1853 live seam: the numeric row renders its OWN +14 chip riding the shared
// legendary gate (expend chip self-suppressed, MA-0676); a press spends ONE use
// then rolls the +14 / 4d10 Fire spell attack — no console.error silent burn.
describe('MA-1853 MonsterCardModal archlich Cast Cantrip resolves as a spell attack', () => {
  let errSpy;
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'Bandit 1', creatures: CREATURES };
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { errSpy.mockRestore(); });

  function renderArchlich(uses) {
    runtime.store['Archlich 1.monsterLegendaryUses'] = uses;
    const m = makeMonster({
      name: 'Archlich',
      actions: archlich().actions,
      legendary_actions: legendaryRows(),
    });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Archlich 1', creatures: CREATURES })} />);
  }
  function laRow(name) {
    return Array.from(document.querySelectorAll('.mc-action')).find(r => (r.querySelector('strong')?.textContent || '').startsWith(name));
  }

  it('row renders ONE +14 attack chip and NO Expend Legendary chip (LegendarySpendLink self-suppress); press spends ONE use then rolls +14 / 4d10 Fire spell attack — zero silent burn (§46/§225)', async () => {
    renderArchlich({ max: 3, used: 0 });
    const row = laRow('Cast Cantrip');
    expect(row).not.toBe(null);
    expect(row.querySelector('.mc-dice-link-legendary')).toBe(null);
    const chips = row.querySelectorAll('.mc-dice-link');
    expect(chips.length).toBe(1);
    expect(chips[0].textContent).toContain('+14');

    fireEvent.click(chips[0]);
    await waitFor(() => expect(runtime.store['Archlich 1.monsterLegendaryUses']).toEqual({ max: 3, used: 1 }));
    await waitFor(() => expect(ROLLERS.rollAttack).toHaveBeenCalled());
    expect(ROLLERS.rollAttack.mock.calls[0][0]).toBe('Cast Cantrip');
    expect(ROLLERS.rollAttack.mock.calls[0][1]).toBe(14);
    const options = ROLLERS.rollAttack.mock.calls[0][2];
    expect(options.autoDamageFormula).toBe('4d10');
    expect(options.damageType).toBe('Fire');
    expect(options.isSpellDamage).toBe(true);
    expect(options.targetName).toBe('Bandit 1');
    const spend = addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'ability_use' && /Cast Cantrip/.test(e.description));
    expect(spend).toBeTruthy();
    expect(spend.description).toMatch(/expends a legendary use for Cast Cantrip/);
    expect(spend.abilityName).toBe('Cast Cantrip');
    expect(ROLLERS.rollSavingThrow).not.toHaveBeenCalled();
    expect(errSpy.mock.calls.flat().some(a => /no resolvable mechanic/.test(String(a)))).toBe(false);
  });
});
