// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0035 monster LINE breath row — modal-side wiring pin ONLY. This file is
// the sole green owner of the rangeGateFt → isWithinRange ft-argument wiring:
// the gate mock answers true ONLY at the row's authored 60 ft, so a dropped
// or mis-sized gate empties the candidate list (non-vacuous). Everything else
// about the line lane is owned elsewhere and NOT re-pinned here: row→picker
// payload (rangeGateFt=60 / excludeNames / exact title string /
// storeLastAttack=false) by MonsterCardModal.line-breath.test.jsx; title
// rendering + attacker exclusion + inert-until-confirm browsing by
// monster-cone.test.jsx (the modal does NOT branch on line-vs-cone —
// SaveAttackAoeModal.jsx useRangeAllowedSet :1537-1545 consumes rangeGateFt
// uniformly); confirm-time adjudication (own save each, fail=full/success=
// half, per-target logs, no spell lastAttack) by monster-cone.test.jsx.
// Mock note: getCombatSummary returns a STABLE object — production returns
// the cached Map value (combatData.js:81). A per-call fresh object churns
// the eligibleTargets memo (:2526-2528), re-runs the useRangeAllowedSet
// effect (:1539-1545) on every render via setRangeAllowed's new-Set state,
// and makes the exact-call-list pin a timing race.
import { render, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 54, rolls: [7, 2, 3, 7, 6, 5, 7, 2, 1, 6, 3, 5], modifier: 0 })),
  rollExpressionMaximized: vi.fn(() => ({ total: 54, rolls: [], modifier: 0 })),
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
      { name: 'Adult Black Dragon 1', type: 'npc', currentHp: 195, maxHp: 195, saveBonuses: {}, resistances: [], immunities: [] },
      { name: 'Thug 1', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: {}, resistances: [], immunities: [] },
      { name: 'Thug 2', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: {}, resistances: [], immunities: [] },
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

// Line-geometry-specific gate: candidates survive ONLY when the modal asks
// isWithinRange at the row's authored 60-ft line length. Dropping the gate
// (never called) or mis-sizing it empties the picker → non-vacuous pin.
vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async (_src, _name, ft) => ft === 60),
  isDistanceInRange: vi.fn(() => true),
}));

const seenTargets = vi.hoisted(() => ({ current: [] }));

vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenTargets) };
});

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { isWithinRange } from '../../../../services/rules/combat/rangeCheck.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';

const ACTION = { name: 'Acid Breath (Recharge 5-6)', save_dc: 18, save_type: 'Dexterity', recharge: '5-6', damage_dice_primary: '12d8', damage_type_primary: 'Acid' };

beforeEach(() => {
  vi.clearAllMocks();
  seenTargets.current = [];
});

function renderMonsterLine() {
  return render(
    <SaveAttackAoeModal
      action={ACTION}
      playerStats={{ name: 'Adult Black Dragon 1' }}
      campaignName="test-campaign"
      damage="12d8"
      damageType="Acid"
      saveType="Dexterity"
      saveDc={18}
      dcSuccess="half"
      titleOverride="60-ft Line (GM positions tokens; selection advisory)"
      excludeNames={['Adult Black Dragon 1']}
      rangeGateFt={60}
      storeLastAttack={false}
      onClose={vi.fn()}
    />
  );
}

describe('MA-0035 area picker as monster line save', () => {
  it('range gate wired at the row authored 60 ft: one 60-ft query per candidate from the attacker, attacker excluded, browsing inert', async () => {
    renderMonsterLine();
    // Survivors prove the 60-ft line gate fired at exactly the authored range:
    // a dropped or mis-sized gate empties this list (the mock answers true ONLY
    // at 60 ft).
    await waitFor(() => expect(seenTargets.current.map(t => t.name)).toEqual(['Thug 1', 'Thug 2']));
    // Exact call list: one 60-ft query per survivor from the attacker, in
    // picker order — pins count, arguments, and the attacker-exclusion (the
    // dragon is never queried) in a single assertion. Deterministic because
    // the summary mock is identity-stable (one effect run per mount).
    expect(isWithinRange.mock.calls).toEqual([
      ['Adult Black Dragon 1', 'Thug 1', 60],
      ['Adult Black Dragon 1', 'Thug 2', 60],
    ]);
    // Browsing the picker rolls, prompts, logs and damages nothing.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(sendSavePrompt).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });
});
