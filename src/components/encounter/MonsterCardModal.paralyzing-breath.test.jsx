// @maintained-by-ai 2026-12-13
// MA-0248 / MA-1469: Paralyzing Breath click-path enforcement for the Ancient
// Silver Dragon (DC 24, prose-derived 90-ft Cone) and its byte-twin Silver
// Dragon Wyrmling (authored '15-foot Cone' range, DC 13).
// Covered here (both rows via it.each — one law, two byte twins):
// • full-row data lock against monsters.json (Object.keys exact by name,
//   incl. absences — no recharge, no damage keys), dc_success 'none' authored
//   byte (its absence = 'half' default at resolveBlockSaveDcSuccess — the
//   half-damage leak this row must never inherit), staged_paralysis 1 minute,
//   ladder prose. DESIGNATED DATA-PIN OWNER: the picker suite reads only
//   props, never the disk row, and defers it here.
// • press arms the SaveAttackAoeModal picker with the exact stagedParalysis
//   contract — the #755 combat-scoped verdict { until: 'combat',
//   paralyzedMinutes: 1 } verbatim (the retired CLA-334 minutes×10 round
//   clock, paralyzedRounds:10, must never reappear: an extra round key fails
//   the exact toEqual — the producer's x10-fatality pin lives in this
//   assertion), zero inline save roll at press, and ungated re-arm (no
//   recharge authored, no recharge writes ever).
// Cite-skips (covered elsewhere, never re-anchored here):
// • failed-save ladder grant leg + picker copy + turn-END escalation clock:
//   SaveAttackAoeModal.staged-paralysis.test.jsx (picker routing, retired
//   transport refusals) + paralyzingBreathService.test.js (staging, ladder
//   walk, 1 minute ⇒ 10 rounds + until:combat marker).
// • until:'combat' sweep semantics: expirationQueue.test.js owns the real
//   queue (seam-class matrix, retired-shape tolerance); the initiative/rest
//   seam wiring is owned by zoneDurationClock.test.js (wrapper gates +
//   delegation) and createCreatureHandlers.test.jsx / restRules-* (callers).
// • extractConditionsFromSaveEffect truth tables: sibling extractor suites —
//   here the flat ['incapacitated','paralyzed'] spray rides the props byte
//   and is pinned only as the armed payload shape; with stagedParalysis non-null
//   the picker routes the fail leg to the staged service, so the flat spray
//   never governs the grant.
// • recharge arm/spend/refusal machinery: monsterRecharge.test.js — this row
//   authors NO recharge, so only the absence is pinned.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal, { stagedParalysisForAction } from './MonsterCardModal.jsx';
import { makeMonster, makeProps } from './MonsterCardModal.test-utils.js';
import monstersData from '../../../public/data/monsters.json';

const aoeProps = vi.hoisted(() => ({ current: null, onClose: null }));

vi.mock('../char-sheet/modals/shared/SaveAttackAoeModal.jsx', () => ({
  default: (props) => {
    aoeProps.current = props;
    aoeProps.onClose = props.onClose;
    return (
      <div className="sp-overlay cone-picker-stub">
        <div className="sp-body">{props.titleOverride}</div>
      </div>
    );
  },
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => {
  const _rollSavingThrow = vi.fn();
  const mockHook = vi.fn(() => ({
    popupHtml: null,
    setPopupHtml: vi.fn(),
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

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  extractDamageTypes: vi.fn(() => []),
  formatDamageTypes: vi.fn((types) => (types || []).join(', ') || ''),
  getTargetFromAttacker: vi.fn(() => null),
  getResistanceNotice: vi.fn(() => null),
  findCreatureByName: vi.fn(({ creatures }, name) => (creatures || []).find(c => c.name === name) || null),
  getCombatContext: vi.fn().mockResolvedValue(null),
}));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; return Promise.resolve(); }),
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    getAllStoreKeys: vi.fn(() => Object.keys(store)),
    useRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
  };
});

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
  getAllStoreKeys: runtime.getAllStoreKeys,
}));

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';

const rollSavingThrow = useLoggedDiceRoll._rollSavingThrow;

const CREATURES = [
  { name: 'Ancient Silver Dragon 1', type: 'npc', monsterType: 'dragon', targetName: 'ElderPaladin', currentHp: 468, maxHp: 468, ac: 22, conditions: [] },
  { name: 'ElderPaladin', type: 'player', currentHp: 224, maxHp: 224, conditions: [] },
];

const WYRMLING_CREATURES = [
  { name: 'Silver Dragon Wyrmling 1', type: 'npc', monsterType: 'dragon', targetName: 'Bandit 1', currentHp: 45, maxHp: 45, ac: 17, conditions: [] },
  { name: 'Bandit 1', type: 'npc', currentHp: 11, maxHp: 11, ac: 12, conditions: [] },
];

function monsterRow(index) {
  return monstersData.find(m => m.index === index);
}

function paralyzingBreathAction(index) {
  return monsterRow(index).actions.find(a => a.name === 'Paralyzing Breath');
}

function renderDragon(index, creatureName, creatures) {
  const m = makeMonster({ name: monsterRow(index).name, actions: monsterRow(index).actions });
  return render(<MonsterCardModal {...makeProps(m, { creatureName, creatures })} />);
}

function paralyzingBreathLink() {
  return Array.from(document.querySelectorAll('.mc-dice-link')).find(el => el.closest('div')?.textContent.includes('Paralyzing Breath')) || null;
}

// Every picker prop the staged-paralysis lane adjudicates, locked in one
// shot BY NAME — riders that must stay inert on this row appear as their
// inert bytes, so a wrongly-armed new rider on these rows fails here.
const PICKER_KEYS = [
  'action', 'playerStats', 'saveDc', 'saveType', 'dcSuccess', 'damage', 'damageType',
  'secondaryDamage', 'secondaryDamageType', 'range', 'rangeGateFt', 'titleOverride',
  'excludeNames', 'saveConditions', 'sleepStaging', 'stagedParalysis', 'stagedPetrify',
  'pushFeet', 'slowedClauses', 'weakeningBreath', 'acPenaltyClause', 'speedZeroClause',
  'speedReduceClause', 'bothOutcomesClause', 'zoneTe', 'zoneOnly', 'storeLastAttack',
];

function pickedPickerProps() {
  return Object.fromEntries(PICKER_KEYS.map(k => [k, aoeProps.current[k]]));
}

const LADDER_PROSE = [
  'First Failure: The target has the Incapacitated condition',
  'Second Failure: The target has the Paralyzed condition',
  'After 1 minute, it succeeds automatically',
];

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  aoeProps.current = null;
  aoeProps.onClose = null;
});

const ARMED_RIDERS_INERT = {
  damage: null,
  damageType: '',
  secondaryDamage: null,
  secondaryDamageType: null,
  saveConditions: ['incapacitated', 'paralyzed'],
  sleepStaging: null,
  stagedPetrify: null,
  pushFeet: null,
  slowedClauses: null,
  weakeningBreath: null,
  acPenaltyClause: null,
  speedZeroClause: null,
  speedReduceClause: null,
  bothOutcomesClause: null,
  zoneTe: null,
  zoneOnly: false,
  storeLastAttack: false,
};

const ANCIENT_ARMED = {
  action: paralyzingBreathAction('ancient-silver-dragon'),
  playerStats: { name: 'Ancient Silver Dragon 1' },
  saveDc: 24,
  saveType: 'Constitution',
  dcSuccess: 'none',
  range: 90,
  rangeGateFt: 90,
  titleOverride: '90-ft Cone (GM positions tokens; selection advisory)',
  excludeNames: ['Ancient Silver Dragon 1'],
  // #755 stored-shape pin: combat-scoped verdict, NO numeric round key — an
  // exact toEqual here is what keeps the retired paralyzedRounds:10 output
  // dead at the producer.
  stagedParalysis: { until: 'combat', paralyzedMinutes: 1 },
  ...ARMED_RIDERS_INERT,
};

const WYRMLING_ARMED = {
  action: paralyzingBreathAction('silver-dragon-wyrmling'),
  playerStats: { name: 'Silver Dragon Wyrmling 1' },
  saveDc: 13,
  saveType: 'Constitution',
  dcSuccess: 'none',
  range: 15,
  rangeGateFt: 15,
  titleOverride: '15-ft Cone (GM positions tokens; selection advisory)',
  excludeNames: ['Silver Dragon Wyrmling 1'],
  // #755 stored-shape pin (byte-twin): combat-scoped verdict, no numeric 10.
  stagedParalysis: { until: 'combat', paralyzedMinutes: 1 },
  ...ARMED_RIDERS_INERT,
};

describe('MA-0248/MA-1469 Paralyzing Breath rows', () => {
  it.each([
    ['ancient-silver-dragon', ['dc_success', 'description', 'name', 'save_dc', 'save_effect', 'save_type', 'staged_paralysis'], 24, undefined],
    ['silver-dragon-wyrmling', ['dc_success', 'description', 'name', 'range', 'save_dc', 'save_effect', 'save_type', 'staged_paralysis'], 13, '15-foot Cone'],
  ])('%s full-row data lock: Object.keys exact by name (no recharge, no damage keys), dc_success none byte, staged_paralysis 1 minute on DC %s CON, authored range %s, ladder prose', (index, expectedKeys, saveDc, range) => {
    const action = paralyzingBreathAction(index);
    expect(Object.keys(action).sort()).toEqual(expectedKeys);
    expect(action.save_dc).toBe(saveDc);
    expect(action.save_type).toBe('Constitution');
    // Authored byte — unauthored rows default dc_success to 'half' at
    // resolveBlockSaveDcSuccess; this row must never pay half-damage on a
    // save it has no damage for.
    expect(action.dc_success).toBe('none');
    expect(action.staged_paralysis).toEqual({ paralyzed_minutes: 1 });
    expect(action.range).toBe(range);
    for (const clause of LADDER_PROSE) {
      expect(action.save_effect).toContain(clause);
    }
  });

  it.each([
    ['ancient-silver-dragon', 'Ancient Silver Dragon 1', CREATURES, ANCIENT_ARMED],
    ['silver-dragon-wyrmling', 'Silver Dragon Wyrmling 1', WYRMLING_CREATURES, WYRMLING_ARMED],
  ])('%s press arms the exact picker contract without rolling inline; close + refire re-arms ungated with zero recharge writes', async (index, creatureName, creatures, armed) => {
    renderDragon(index, creatureName, creatures);
    const link = paralyzingBreathLink();
    expect(link).toBeTruthy();
    fireEvent.click(link);
    expect(rollSavingThrow).not.toHaveBeenCalled();
    await waitFor(() => expect(aoeProps.current).toBeTruthy());
    expect(pickedPickerProps()).toEqual(armed);
    // The word-list scan still yields both ladder words inside saveConditions;
    // with stagedParalysis armed the picker routes the fail leg to
    // paralyzingBreathService — pinned in
    // SaveAttackAoeModal.staged-paralysis.test.jsx — so the flat spray never
    // governs the grant.

    aoeProps.onClose();
    await waitFor(() => expect(document.querySelector('.cone-picker-stub')).toBeNull());

    fireEvent.click(paralyzingBreathLink());
    await waitFor(() => expect(document.querySelectorAll('.cone-picker-stub').length).toBe(1));
    expect(pickedPickerProps()).toEqual(armed);
    // ungated row: nothing ever arms or spends a recharge for it — the store
    // key is never written at all.
    expect(runtime.store[`${creatureName}.monsterRecharge`]).toBeUndefined();
    expect(rollSavingThrow).not.toHaveBeenCalled();
  });
});

// A15 no-fallback (B5-13 / charter Class A — the B6-8 #3 psionic-token family):
// the producer's lenient `|| 1` default is DELETED — a missing/invalid
// paralyzed_minutes rides the transport as NaN (or 0) and the SaveAttackAoeModal
// consumer's stagedAuthoredMinutes throws LOUD (pinned:
// SaveAttackAoeModal.staged-paralysis.test.jsx — 'refusing to fabricate a
// clock'). The `|| 1` silently laundered the corrupt face into the book-true
// 1, defeating that refusal; the sleep twin (sleepStagingForAction) has
// carried the no-default shape since the same law. Book-true disk rows
// (paralyzed_minutes: 1) are byte-identical — the armed-payload pins above
// prove the valid path end-to-end.
describe('stagedParalysisForAction — no-fallback transport (A15)', () => {
  it('transports a book-true disk row byte-identically (paralyzed_minutes: 1 → 1)', () => {
    expect(stagedParalysisForAction(null, { staged_paralysis: { paralyzed_minutes: 1 } }))
      .toEqual({ until: 'combat', paralyzedMinutes: 1 });
  });

  it.each([
    ['a missing paralyzed_minutes key', {}],
    ['a corrupt string face', { paralyzed_minutes: 'abc' }],
  ])('rides %s through as NaN — the consumer refuses loudly, the producer never fabricates a 1', (_label, staged) => {
    const verdict = stagedParalysisForAction(null, { staged_paralysis: staged });
    expect(verdict.until).toBe('combat');
    expect(Number.isNaN(verdict.paralyzedMinutes)).toBe(true);
  });

  it('rides a zero face through as 0 (the consumer refuses <1) — never laundered into a 1', () => {
    const verdict = stagedParalysisForAction(null, { staged_paralysis: { paralyzed_minutes: 0 } });
    expect(verdict.paralyzedMinutes).toBe(0);
  });

  it('stays inert on spell rows and clauseless rows (the existing gates)', () => {
    expect(stagedParalysisForAction({ dcSuccess: 'half' }, { staged_paralysis: { paralyzed_minutes: 1 } })).toBeNull();
    expect(stagedParalysisForAction(null, {})).toBeNull();
  });
});
