// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0031: monster cone rows reuse the PC-spell AoE area picker — each
// picked creature rolls its OWN save at DC 18; fail = full, success = half
// (existing per-target math untouched); attacker excluded via excludeNames;
// advisory isWithinRange 30-ft coverage gate filters candidates (this file is
// the only lane that gates PARTIALLY). The gate mock answers TRUE for the
// attacker, so the Yeti's absence from the picker can only be excludeNames
// doing the work (not the gate), and only at the row's authored 30 ft — a
// dropped or mis-sized gate empties the picker (non-vacuous, same trick as
// the line lane). No spell-origin lastAttack stamped. Line-shape twin of
// this math lives in SaveAttackAoeModal.monster-line.
// Mock note: getCombatSummary returns a STABLE object — production returns
// the cached Map value (combatData.js:81). A per-call fresh object churns
// the eligibleTargets memo (:2526-2528), re-runs the useRangeAllowedSet
// effect (:1539-1545) on every render via setRangeAllowed's new-Set state,
// and makes the exact-call-list pin a timing race.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 40, rolls: [4, 5, 8, 6, 7, 2, 8, 1, 5, 3, 9, 2], modifier: 0 })),
  rollExpressionMaximized: vi.fn(() => ({ total: 40, rolls: [], modifier: 0 })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => null),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Stable summary identity across renders (mirrors the production cached
// getCombatSummary) — see the mock note in the file header.
const { SUMMARY } = vi.hoisted(() => ({
  SUMMARY: {
    creatures: [
      { name: 'Abominable Yeti 1', type: 'npc', currentHp: 137, maxHp: 137, saveBonuses: {}, resistances: [], immunities: [] },
      { name: 'Thug 1', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: { con: 2 }, resistances: [], immunities: [] },
      { name: 'Thug 2', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: { con: 2 }, resistances: [], immunities: [] },
    ],
  },
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => SUMMARY),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(),
}));

// Advisory coverage gate: true for everyone EXCEPT Thug 2 (out of the 30-ft
// coverage) and only at the row's authored 30 ft. The Yeti passing the gate
// is what makes its absence from the picker proof of excludeNames; the ft
// check makes a dropped/mis-sized gate empty the picker (non-vacuous).
const { coneGate } = vi.hoisted(() => ({
  coneGate: async (_src, name, ft) => ft === 30 && name !== 'Thug 2',
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(coneGate),
  isDistanceInRange: vi.fn(() => true),
}));

const seenTargets = vi.hoisted(() => ({ current: [] }));

vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenTargets, { listWrapper: true, dataName: true }) };
});

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { storeSpellLastAttack } from '../../../../services/automation/common/damageRollback.js';
import { isWithinRange } from '../../../../services/rules/combat/rangeCheck.js';

const ACTION = { name: 'Cold Breath (Recharge 6)', save_dc: 18, save_type: 'Constitution', recharge: '6', damage_dice_primary: '10d8', damage_type_primary: 'Cold' };

let randomSpy;
beforeEach(() => {
  vi.clearAllMocks();
  seenTargets.current = [];
  // Re-baseline the gate every test: clearAllMocks keeps mockImplementation
  // set by a previous test (the confirm test's open-gate override must not
  // bleed forward).
  isWithinRange.mockImplementation(coneGate);
  // Two draws consumed per NPC save (raw1, raw2). Thug 1 nat 2 (+2 CON = 4,
  // fails DC 18); Thug 2 nat 20 (+2 = 22, succeeds).
  let i = 0;
  const seq = [0.05, 0.05, 0.95, 0.95];
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[Math.min(i++, seq.length - 1)]);
});
afterEach(() => randomSpy.mockRestore());

function renderMonsterCone() {
  return render(
    <SaveAttackAoeModal
      action={ACTION}
      playerStats={{ name: 'Abominable Yeti 1' }}
      campaignName="test-campaign"
      damage="10d8"
      damageType="Cold"
      saveType="Constitution"
      saveDc={18}
      dcSuccess="half"
      titleOverride="30-ft Cone (GM positions tokens; selection advisory)"
      excludeNames={['Abominable Yeti 1']}
      rangeGateFt={30}
      storeLastAttack={false}
      onClose={vi.fn()}
    />
  );
}

describe('MA-0031 area picker as monster cone save', () => {
  it('cone candidates: title shown, attacker excluded, out-of-coverage creature range-gated out; inert until confirm', async () => {
    renderMonsterCone();
    // Only Thug 1: Yeti is the attacker (excludeNames — it PASSES the gate
    // mock, so its absence can only be the exclusion), Thug 2 fails the
    // 30-ft advisory isWithinRange gate despite being in the encounter.
    await waitFor(() => expect(seenTargets.current.map(t => t.name)).toEqual(['Thug 1']));
    // Exact wiring: one 30-ft query per candidate from the attacker, in
    // picker order — the attacker is never queried (exclusion runs before
    // gating) and Thug 2 IS queried (its absence is the gate's false answer,
    // not a skipped query).
    expect(isWithinRange.mock.calls).toEqual([
      ['Abominable Yeti 1', 'Thug 1', 30],
      ['Abominable Yeti 1', 'Thug 2', 30],
    ]);
    expect(document.querySelector('.sp-header').textContent).toContain('30-ft Cone (GM positions tokens; selection advisory)');
    // Browsing the picker rolls, logs and damages nothing.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('confirm 2 picks → each rolls its OWN save at DC 18: fail full 40, success half 20, per-target logs, no spell lastAttack', async () => {
    // Coverage gate opens → both Thugs eligible; one save each, own outcome.
    isWithinRange.mockImplementation(async () => true);
    const { getByText } = renderMonsterCone();
    await waitFor(() => expect(seenTargets.current.map(t => t.name)).toEqual(['Thug 1', 'Thug 2']));
    fireEvent.click(getByText('Confirm'));
    await waitFor(() => expect(applyDamageToTarget).toHaveBeenCalledTimes(2));
    expect(storeSpellLastAttack).not.toHaveBeenCalled();
    const byTarget = Object.fromEntries(applyDamageToTarget.mock.calls.map(c => [c[1], c[2]]));
    expect(byTarget['Thug 1']).toBe(40); // nat 2 + 2 = 4 < 18 → full 40 Cold
    expect(byTarget['Thug 2']).toBe(20); // nat 20 + 2 = 22 ≥ 18 → floor-half
    const logs = addEntry.mock.calls.map(c => c[1]).filter(e => e.rollType === 'save-damage');
    expect(logs).toHaveLength(2);
    expect(logs.map(l => [l.targetName, l.saveDc, l.saveResult, l.saveRoll, l.finalDamage].join(':')).sort()).toEqual([
      'Thug 1:18:failure:2:40',
      'Thug 2:18:success:20:20',
    ]);
    expect(logs.map(l => l.characterName)).toEqual(['Abominable Yeti 1', 'Abominable Yeti 1']);
  });
});
