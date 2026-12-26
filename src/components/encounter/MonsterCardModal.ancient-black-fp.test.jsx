// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0163 regression: Ancient Black Dragon Frightful Presence (legendary_actions[2])
// previously authored only name/description — the header uses:3 gate (MA-0161) made
// the "Expend Legendary" chip live, but the row still spent a use into the
// resolveLegendaryRowMechanic console.error dead-end (no save_dc → no prompt, no
// condition, no te). Data fix mirrors the MA-0147 Adult White FP exact shape
// (objects, NOT booleans): save_effect (frightened) + dc_success:"none" +
// success_immunity + repeat_save. save_type follows the SPELL's dc_type (spells.json
// Fear dc_type WIS → Wisdom), matching Adult Black/Dracolich precedents; save_dc =
// authored Spellcasting save_dc 21.
// Lane canon (cited by name/key — line cites drift under maintenance):
// base numeric pins (save_dc 21 / Wisdom / cooldown clause) →
// monsterLegendaryUses.test.js numeric/advisory pin table
// ("ancient-black-dragon / Frightful Presence" row); generic legendary economy
// (exhaustion refusal, boundary latch, cooldown-stamp mechanic, spend-log
// bytes) → MonsterCardModal.legendary-uses.test.jsx +
// monsterLegendaryUses.test.js, and legendary-uses.test.jsx explicitly
// delegates THIS row's gated press here ("byte-locked (with their gated
// presses) by MonsterCardModal.adult-white-fp.test.jsx and
// MonsterCardModal.ancient-black-fp.test.jsx") — so the row-specific press
// spend + once-per-turn stamp are pinned by the modal test below; service
// arming + turn-end repeat-save + 24h immunity grant →
// frightfulPresenceService.test.js (its header cites this file for the
// disk-row shape); disk → arm end-to-end on the Dracolich twin row →
// hooks/combat/saveProcessing.frightful-presence.test.js; success_immunity
// parsing + no-fallback guard + row-click gate truth table →
// MonsterCardHelpers.gaze-immunity.test.js; usage formatting →
// MonsterCardHelpers.usage.test.js. This file keeps ONLY the seams pinned
// nowhere else: the disk row's full-service shape (dc_success none, zero
// damage, exact repeat_save/success_immunity objects, byte-key mirror to
// Adult White FP) and the modal click → gated press (1 use spent +
// once-per-turn cooldown stamp) + save-context forwarding of
// repeatSave/successImmunity.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import { extractConditionsFromSaveEffect, parseSuccessImmunity } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

vi.mock('../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [3, 3, 4], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 20, rolls: [3, 3, 4], modifier: 0 })),
}));
vi.mock('../../services/ui/sanitize.js', () => ({ sanitizeHtml: vi.fn((html) => String(html || '')) }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/ui/dataLoader.js', () => ({ loadSpells: vi.fn(() => Promise.resolve([])) }));
const ROLLERS = vi.hoisted(() => ({ rollSavingThrow: null }));
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  let _popupHtml = null;
  const _setPopupHtml = vi.fn((val) => { _popupHtml = val; });
  const rollSavingThrow = vi.fn();
  ROLLERS.rollSavingThrow = rollSavingThrow;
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
const ctx = vi.hoisted(() => ({ value: { round: 1, activeCreatureName: 'TestPC', creatures: [] } }));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((t) => (t || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn(({ creatures }, name) => (creatures || []).find(c => c.name === name) || null),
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

const ABD = monstersData.find(m => m.name === 'Ancient Black Dragon');
const FP = ABD.legendary_actions.find(a => a.name === 'Frightful Presence');
const WHITE_FP = monstersData.find(m => m.name === 'Adult White Dragon').legendary_actions.find(a => a.name === 'Frightful Presence');

const CREATURES = [
  { name: 'Ancient Black Dragon 1', type: 'npc', targetName: 'TestPC', currentHp: 367, maxHp: 367, ac: 22, conditions: [] },
  { name: 'TestPC', type: 'player', currentHp: 143, maxHp: 143, conditions: [] },
];

function fpSaveChip() {
  return Array.from(document.querySelectorAll('.mc-dice-link-save-clickable')).find(el => el.textContent.includes('DC 21 Wisdom')) || null;
}

describe('MA-0163 monsters.json data: Ancient Black Dragon FP row full-service shape', () => {
  it('FP row: DC 21 Wisdom + dc_success none + zero damage + frightened + exact MA-0147 service objects (byte-key mirror Adult White FP)', () => {
    expect(FP.save_dc).toBe(21);
    expect(FP.save_type).toBe('Wisdom');
    expect(FP.dc_success).toBe('none');
    expect(FP.damage_dice_primary == null).toBe(true);
    expect(extractConditionsFromSaveEffect(FP.save_effect)).toEqual(['frightened']);
    expect(FP.repeat_save).toEqual({ condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 });
    expect(FP.success_immunity).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 });
    expect(parseSuccessImmunity(FP)).toEqual({ effect: 'frightful_presence_immunity', duration: '24_hours', durationMinutes: 1440 });
    expect(Object.keys(FP)).toEqual(Object.keys(WHITE_FP));
  });
});

describe('MA-0163 MonsterCardModal FP save roll context', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
    ctx.value = { round: 1, activeCreatureName: 'TestPC', creatures: CREATURES };
    runtime.store['Ancient Black Dragon 1.monsterLegendaryUses'] = { max: 3, used: 0 };
  });

  it('legendary FP gated press spends 1 + stamps the once-per-turn cooldown, then opens WISDOM save at DC 21 with frightened conditions, dcSuccess none, repeatSave + successImmunity forwarded', async () => {
    const m = makeMonster({ ...ABD, name: 'Ancient Black Dragon' });
    render(<MonsterCardModal {...makeProps(m, { creatureName: 'Ancient Black Dragon 1', creatures: CREATURES })} />);
    const chip = fpSaveChip();
    expect(chip).toBeTruthy();
    fireEvent.click(chip);
    await waitFor(() => expect(ROLLERS.rollSavingThrow).toHaveBeenCalled());
    const call = ROLLERS.rollSavingThrow.mock.calls[0];
    expect(String(call[0]).toLowerCase()).toBe('wis');
    expect(call[2]).toMatchObject({
      saveDc: 21,
      saveType: 'Wisdom',
      dcSuccess: 'none',
      saveConditions: ['frightened'],
      autoDamageFormula: null,
      attackerName: 'Ancient Black Dragon 1',
      actionName: 'Frightful Presence',
      repeatSave: { condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 },
      successImmunity: { effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 },
    });
    // Row-specific gated press (delegated here by legendary-uses.test.jsx):
    // exactly 1 use spent + the row's "can't take this action again until the
    // start of its next turn" clause stamped as the once-per-turn cooldown —
    // the enforcement face the later-boundary refusal lane keys on.
    await waitFor(() => expect(runtime.store['Ancient Black Dragon 1.monsterLegendaryUses']).toEqual({ max: 3, used: 1 }));
    expect(runtime.store['Ancient Black Dragon 1.monsterLegendaryActionCooldowns']).toMatchObject({ frightful_presence: { round: 1, usedBefore: 0 } });
  });
});
