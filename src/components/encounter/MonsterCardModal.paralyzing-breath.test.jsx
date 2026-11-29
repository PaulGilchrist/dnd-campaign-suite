// @maintained-by-ai 2026-11-28
// MA-0248 / MA-1469: Paralyzing Breath click-path enforcement for the Ancient
// Silver Dragon (DC 24, prose-derived 90-ft Cone) and its byte-twin Silver
// Dragon Wyrmling (authored '15-foot Cone' range, DC 13).
// Covered here (both rows via it.each — one law, two byte twins):
// • full-row data lock (Object.keys exact by name, incl. absences), dc_success
//   'none' authored byte (its absence = 'half' default at
//   resolveBlockSaveDcSuccess — the half-damage leak this row must never
//   inherit), staged_paralysis 1 minute, ladder prose;
// • press arms the SaveAttackAoeModal picker with the exact stagedParalysis
//   contract — the #755 combat-scoped verdict { until: 'combat',
//   paralyzedMinutes: 1 } verbatim (the retired CLA-334 minutes×10 round clock,
//   paralyzedRounds:10, must never reappear: an extra round key fails the
//   exact toEqual), zero inline save roll at press, and ungated re-arm (no
//   recharge authored, no recharge writes ever).
// • the until:'combat' sweeper seam (expirationQueue.js): the REAL
//   sweepCombatScopedExpirations drains marked entries at the combat boundary
//   and never touches unmarked clocks — this file is the designated owner
//   (expirationQueue.test.js header defers here; zoneDurationClock.test.js
//   mocks the sweeper and only wires the seams).
// Cite-skips (covered elsewhere, never re-anchored here):
// • failed-save ladder grant leg + picker copy (paralyzingBreathService
//   routing, DC-13 twin transport): SaveAttackAoeModal.staged-paralysis.test.jsx
// • extractConditionsFromSaveEffect truth tables: sibling extractor suites —
//   here the flat ['incapacitated','paralyzed'] spray rides the props byte and
//   is pinned only as the armed payload shape; with stagedParalysis non-null
//   the picker routes the fail leg to the staged service, so the flat spray
//   never governs the grant.
// • processExpirationList maturity (numeric clock matures at
//   appliedRound+expiryRounds; rounds:Infinity / until:'combat' never matures
//   at any round seam, incl. the retired rounds:10 contrast): OWNED by
//   expirationQueue.test.js (#1298 designed-immortal) and
//   expirations_expireStaleEffects.test.js (boundary table). The producer's
//   x10-fatality lives HERE instead — the exact-shape armed-contract toEqual.
// • recharge arm/spend/refusal machinery: monsterRecharge.test.js — this row
//   authors NO recharge, so only the absence is pinned.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MonsterCardModal from './MonsterCardModal.jsx';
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

// The sweep test drives the REAL expirationQueue; its clear side is recorded,
// not executed — the ladder's te/condition removal bytes belong to the service
// lanes.
const cleared = vi.hoisted(() => []);

vi.mock('../../services/rules/effects/clearExpirationEffects.js', () => ({
  clearExpirationEffects: (...args) => { cleared.push(args); },
  // §15 mock-surface: NB-1 (lane B 2026-11-29) added registerExpiryLegHandler
  // (FP service registers its immunity-grant leg at module init).
  registerExpiryLegHandler: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: runtime.useRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getRuntimeValue: runtime.getRuntimeValue,
  getAllStoreKeys: runtime.getAllStoreKeys,
}));

import * as useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { sweepCombatScopedExpirations } from '../../services/rules/effects/expirationQueue.js';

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
  cleared.length = 0;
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
    // resolveBlockSaveDcSuccess (MonsterCardModal.jsx:292); this row must
    // never pay half-damage on a save it has no damage for.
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
    // ungated row: nothing ever arms or spends a recharge for it
    expect(runtime.store[`${creatureName}.monsterRecharge`] == null).toBe(true);
    expect(rollSavingThrow).not.toHaveBeenCalled();
  });
});

/* ─#755 no-timers duration-owner adjudication (⚠ POLICY fix) ─────────────
 * The disk authors staged_paralysis.paralyzed_minutes:1 on both rows
 * (≥1 minute ⇒ COMBAT-SCOPED). The producer publishes ONLY the
 * { until: 'combat', paralyzedMinutes: 1 } verdict (pinned by the exact
 * armed-contract toEqual above — the retired CLA-334 paralyzedRounds:10
 * shape cannot slip through). Round-seam maturity semantics (finite clocks
 * mature at appliedRound+n; RETIRED-shape Infinity/null residues stay
 * silently retained) are owned by
 * expirationQueue.test.js and
 * expirations_expireStaleEffects.test.js. What only THIS lane executes is
 * the combat-boundary sweeper against the REAL expirationQueue:
 * sweepCombatScopedExpirations (expirationQueue.js:202) drains
 * until:'combat' entries at the combat boundaries (new initiative roll via
 * the initiative clearAllExpirationEffects/sweepNewCombatClocks lane,
 * short/long rest via sweepRestClocks — #1348 combat-end clear); entries
 * without the marker are NEVER touched (the filter at expirationQueue.js:214).
 * Downstream stamping of the FINITE escalation clock (authored 1 minute × 10
 * = 10 rounds at 1 round = 6 seconds) + the until:'combat' marker at the
 * escalation (SaveAttackAoeModal transport + paralyzingBreathService
 * .addExpiration) is
 * DONE (lane-1, 2026-11-29): the te/expiry `?? 10` numeric defaults are
 * deleted, so no vestigial producer-made clock survives downstream.
 */
describe('#755 until:combat sweeper seam (owned here)', () => {
  it('combat-end clear (#1348 seams): sweepCombatScopedExpirations drains until:combat entries at a new initiative roll; unmarked legacy clocks are never swept', () => {
    const caster = 'Ancient Silver Dragon 1';
    const effects = [{ type: 'condition', condition: 'paralyzed' }];
    // Canonical owner-law shape: FINITE count + marker — the sweep drains it
    // at the combat boundary, proving the marker still wins before maturity.
    const sweptEntry = { target: 'ElderPaladin', effects, appliedRound: 3, expiryRounds: 10, until: 'combat' };
    runtime.store[`${caster}.pendingExpirations`] = [sweptEntry];
    expect(sweepCombatScopedExpirations({ campaignName: 'test-campaign', ownerName: caster })).toBe(1);
    // The swept entry rides along as the 5th dispatch arg (clock-provenance
    // logging in the condition legs).
    expect(cleared).toEqual([[effects, 'ElderPaladin', caster, 'test-campaign', sweptEntry]]);
    expect(runtime.store[`${caster}.pendingExpirations`]).toEqual([]);
    // Legacy numeric-rounds entry WITHOUT the marker: sweep honors byte-parity
    // and never touches it (expirationQueue.js:214-215).
    runtime.store[`${caster}.pendingExpirations`] = [
      { target: 'Bandit 1', effects, appliedRound: 3, expiryRounds: 2 },
    ];
    cleared.length = 0;
    expect(sweepCombatScopedExpirations({ campaignName: 'test-campaign', ownerName: caster })).toBe(0);
    expect(cleared).toHaveLength(0);
    expect(runtime.store[`${caster}.pendingExpirations`]).toHaveLength(1);
  });
});
