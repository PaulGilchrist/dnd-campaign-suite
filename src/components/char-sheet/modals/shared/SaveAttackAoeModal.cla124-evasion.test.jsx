// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// CLA-124/CLA-125 evasion lane for the caster-AoE prompt path (SaveAttackAoeModal).
// This lane pins the MODAL WIRING only: characters+prompt-detail are threaded
// into resolveAoESaveEvasion, the fold reaches the apply seam (0-on-success /
// floor-half-on-fail), and every adjudicated evasion save emits one
// rollType:'evasion' ledger entry plus save-damage note attribution (both
// outcomes). The eligibility GATES themselves (save-type match, Incapacitated
// exemption, stamp/CoP sources, stub-shape inertness) are owned by
// evasionUtils.test.js; the fold arithmetic by applyDamage.helpers.test.js —
// not re-driven here: the fold helpers run REAL (only the apply and
// defense-resolution seams are stubbed), so no business logic is mirrored.
// Persisted combatSummary entries are MINIMAL STUBS with no computedStats
// (CLA-119 family — the old stub read made the fold inert), which the mocked
// combatData.js reproduces so the characters-prop read is what produces the
// fold.
// Family lanes live elsewhere: ac-penalty, blocking-effects, circle-of-power,
// cla120-empowered-evocation, damage-resolution, soulstitch, creature-selection.
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 35, rolls: [5, 5, 4, 3, 3, 2, 6, 1, 6], modifier: 0, formula: '8d6' })),
  rollExpressionMaximized: vi.fn(() => ({ total: 48, rolls: [], modifier: 0, formula: '8d6', maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
  evaluateAutoExpression: vi.fn(),
  resolveNumericExpression: vi.fn(),
}));

const runtimeRef = { activeConditions: [] };
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => {
    if (name === 'campaign') return [];
    if (key === 'activeConditions') return runtimeRef.activeConditions;
    return null;
  }),
  setRuntimeValue: vi.fn(),
  setRuntimeBatch: vi.fn(),
  setRuntimeObject: vi.fn(),
  getStore: vi.fn(() => ({})),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
  clearFleshToStonePrompt: vi.fn(),
}));

// The fold helpers (computeDamageAfterEvasion, hasEvasionForSave,
// normalizeSaveType, computeDamageAfterResistancesWithDetails) run REAL —
// the arithmetic is owned by applyDamage.helpers.test.js and this lane must
// not mirror it. Only the APPLY seam (state mutation + disk/log side effects)
// and the defense-resolution seam (owned by applyDamage.saveLaneDefenses.test.js)
// are stubbed.
vi.mock('../../../../services/rules/combat/applyDamage.js', async (importActual) => ({
  ...(await importActual()),
  applyDamageToTarget: vi.fn((cs, name, dmg) => ({ finalDamage: dmg, newHp: 100 - dmg })),
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// CLA-124 real-data shape: persisted player entries are MINIMAL STUBS — no
// computedStats, ever.
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Disciplined_Monk', type: 'player', currentHp: 183, maxHp: 183 },
      { name: 'DwarfTest', type: 'player', currentHp: 120, maxHp: 120 },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// persistAndNotify is LIVE on every prompt resolution (no disk writes in tests);
// renderTargetList only renders via AreaEffectTargetModalBase, which this lane
// never mounts (caster has no 'overlay-' targetName) — export kept purely to
// satisfy the module-scope named import.
vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
  renderTargetList: vi.fn(() => null),
  persistAndNotify: vi.fn(),
}));

vi.mock('../../../../hooks/combat/handlers/handleOverchannelSelfDamage.js', () => ({
  handleOverchannelSelfDamage: vi.fn(async () => {}),
}));

vi.mock('../../../../hooks/combat/loggedDiceRollUtils.js', () => ({
  getGuardianProtectionAcBonus: vi.fn(() => 0),
  hasSoulstitchProtection: vi.fn(() => false),
  clearSoulstitchStamp: vi.fn(),
}));

vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createInteractivePickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createInteractivePickerModal({ dataName: true }) };
});

// ── Re-import mocked modules ──

import { addEntry } from '../../../../services/ui/logService.js';
import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';

const wizardCaster = { name: 'DivinationWizard', level: 20, automation: { actions: [], passives: [] } };

const EVASION = [{ source: 'Evasion', saveType: 'DEX', shareable: false, shareRange: 0 }];
const fullCharacters = [
  { name: 'Disciplined_Monk', type: 'player', computedStats: { evasionEffects: EVASION } },
  { name: 'DwarfTest', type: 'player', computedStats: { evasionEffects: [] } },
];

const baseProps = {
  action: { name: 'Fireball', automation: {} },
  playerStats: wizardCaster,
  campaignName: 'test-campaign',
  range: 150,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 19,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

async function castOn(targetName, characters = fullCharacters) {
  await act(async () => {
    render(<SaveAttackAoeModal {...baseProps} characters={characters} />);
  });
  await act(async () => {
    fireEvent.click(document.querySelector(`input[data-name="${targetName}"]`));
    fireEvent.click(screen.getByRole('button', { name: /Fireball \(1\)/ }));
  });
  expect(sendSavePrompt).toHaveBeenCalledTimes(1);
}

async function rollAndSubmit(detail) {
  const promptId = sendSavePrompt.mock.calls[0][1].promptId;
  await act(async () => {
    window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, ...detail } }));
  });
  await waitFor(() => {
    expect(addEntry.mock.calls.length).toBeGreaterThan(0);
  });
}

// One adjudicated DEX save against Fireball (dcSuccess 'half', 35 raw damage)
// as reported back by the prompt roller; `extra` overrides the outcome fields.
const saveDetail = (targetName, extra = {}) => ({
  targetName,
  success: true,
  roll: 19,
  rawRolls: [19],
  mode: 'normal',
  saveBonus: 7,
  saveType: 'DEX',
  saveDc: 19,
  dcSuccess: 'half',
  rawDamage: 35,
  total: 26,
  ...extra,
});

const logs = (filterFn) => addEntry.mock.calls.map(c => c[1]).filter(e => e && filterFn(e));
const appliedTo = (name) => applyDamageToTarget.mock.calls.filter(c => c[1] === name).map(c => c[2]);
const evasionLogs = (name) => logs(e => e.rollType === 'evasion' && e.targetName === name);
const saveDamageLog = (name, total) => logs(e => e.rollType === 'save-damage' && e.targetName === name).find(e => e.total === total);

describe('SaveAttackAoeModal — CLA-124/CLA-125 evasion fold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeRef.activeConditions = [];
  });

  // The two eligibility SOURCES reach the same modal outcome: the characters
  // prop's computedStats.evasionEffects, or the prompt roller's
  // detail.evasionActive alone (roller authority — it already answered from
  // full stats). Both must fold success to 0 with Evasion attribution.
  it.each([
    ['characters prop carries computedStats.evasionEffects', 'Disciplined_Monk', fullCharacters, {}],
    ['detail.evasionActive is authoritative even when characters show no evasion', 'DwarfTest', fullCharacters, { evasionActive: true }],
  ])('success folds to 0 via %s: evasion ledger + save-damage note both attribute Evasion', async (_label, target, characters, extra) => {
    await castOn(target, characters);
    await rollAndSubmit(saveDetail(target, extra));

    expect(appliedTo(target)).toHaveLength(0);
    const ledger = evasionLogs(target);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ name: 'Evasion', saveResult: 'success', dcSuccess: 'half', finalDamage: 0 });
    const damageLog = saveDamageLog(target, 35);
    expect(damageLog.finalDamage).toBe(0);
    expect(damageLog.note).toBe('Evasion');
  });

  it('evasion FAIL pays floor(raw/2) and logs rollType:evasion failure (no zero-on-save note)', async () => {
    await castOn('Disciplined_Monk');
    await rollAndSubmit(saveDetail('Disciplined_Monk', { success: false, roll: 7, rawRolls: [7], total: 14 }));

    expect(appliedTo('Disciplined_Monk')).toEqual([17]);
    const ledger = evasionLogs('Disciplined_Monk');
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ name: 'Evasion', saveResult: 'failure', finalDamage: 17 });
    // Zero-attribution is success-only: the failure save-damage row records
    // the floor-half finalDamage with NO 'Evasion' note.
    const damageLog = saveDamageLog('Disciplined_Monk', 35);
    expect(damageLog.finalDamage).toBe(17);
    expect(damageLog.note).toBeUndefined();
  });

  // CLA-125 Incapacitated exemption at the modal seam: the target HAS evasion
  // effects (Disciplined_Monk) but the runtime condition suppresses them, so a
  // success pays normal HALF instead of folding to 0. The stub-shape / missing-
  // computedStats gate itself is unit-owned by evasionUtils.test.js ("missing
  // computedStats → inert, no crash"); every test here already renders the
  // mocked minimal-stub combatSummary, so no separate control row is needed.
  it('Incapacitated evasion holder is exempt: success pays normal HALF, no evasion ledger', async () => {
    runtimeRef.activeConditions = ['Incapacitated'];
    await castOn('Disciplined_Monk', fullCharacters);
    await rollAndSubmit(saveDetail('Disciplined_Monk'));

    expect(appliedTo('Disciplined_Monk')).toEqual([17]);
    expect(evasionLogs('Disciplined_Monk')).toHaveLength(0);
    expect(logs(e => e.rollType === 'save-damage' && e.targetName === 'Disciplined_Monk' && e.note)).toHaveLength(0);
  });
});
