// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0260: Ancient White Dragon Freezing Burst canonical-data lane.
// This file owns two legs and nothing else:
//   1. Byte-pin of the authored Ancient row (data drift previously said
//      DC 17 / 5d6 with no Speed-0 clause): CON DC 20, canonical 4d6 Cold,
//      save_effect byte-carries "Speed is 0 until the end of the target's
//      next turn", so parseSpeedZeroClause arms { effect: 'speed_zero' }
//      (the ancient-row parse leg — MonsterCardHelpers.speed-zero.test.js
//      pins the parser contract + adult row only). The speed_zero registry
//      entry itself is pinned by its owner, targetEffectDefinitions.test.js
//      (#566 delegation precedent) — not re-asserted here.
//   2. Successful-save inertness of the speed_zero branch: with the clause
//      armed, a success pays ZERO damage and grants zero speed_zero
//      artifacts — the only test covering the !success half of the modal's
//      `!success && speedZeroClause` gate (the sibling speed-zero.test.jsx
//      pins the failed-save grant + null-clause legs).
// 2026-12-19 RAW correction (owner ruling — SRD 5.2.1: Freezing Burst's
// success face is the dragon's OWN cooldown clause, never half damage):
// the row now authors dc_success "none" (success pays ZERO — the picker's
// absent-field half default is gone) and save_effect carries the book's
// "Failure or Success: The dragon can't take this action again…" tail.
// Leg 2 flipped with it: success = exact zero damage.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import monstersData from '../../../../../public/data/monsters.json';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn((f) => (f ? { total: 7, rolls: [2, 5], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((f) => (f ? { total: 7, rolls: [], modifier: 0 } : null)),
}));
vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({ resolveScaling: vi.fn(() => null) }));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; }),
  };
});
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: runtime.getRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));
vi.mock('../../../../services/rules/combat/applyDamage.js', async () => {
  // REAL dc_success semantics mirrored from applyDamage.js computeDamageAfterSave
  // (:99-108): fail → full, success 'half' → floor-half, 'full' → full,
  // 'none'/anything-else → ZERO. The row now authors dc_success "none"
  // (RAW: success pays nothing), so the harness must pay zero too — the
  // old half-only mock leaked raw damage through the 'none' leg.
  const computeDamageAfterSave = (rawDamage, saveSuccess, dcSuccess) => {
    if (!saveSuccess) return rawDamage;
    if (dcSuccess === 'half') return Math.floor(rawDamage / 2);
    if (dcSuccess === 'full') return rawDamage;
    return 0;
  };
  return {
    resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
    applyDamageToTarget: vi.fn(),
    computeDamageAfterSave: vi.fn(computeDamageAfterSave),
    computeDamageAfterEvasion: vi.fn((rawDamage, saveSuccess, dcSuccess, evasionActive) => {
      if (evasionActive && dcSuccess === 'half') {
        if (saveSuccess) return 0;
        return Math.floor(rawDamage / 2);
      }
      return computeDamageAfterSave(rawDamage, saveSuccess, dcSuccess);
    }),
    computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
    hasEvasionForSave: vi.fn(() => false),
    normalizeSaveType: vi.fn((t) => t),
  };
});
vi.mock('../../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Ancient White Dragon 1', type: 'npc', currentHp: 546, maxHp: 546, saveBonuses: {}, resistances: [], immunities: ['Cold'] },
      { name: 'Thug 1', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: { con: 10 }, resistances: [], immunities: [] },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));
vi.mock('../../../../hooks/useAllySelection.js', () => ({ getAllyList: vi.fn(() => null) }));
vi.mock('../../../../services/automation/common/damageRollback.js', () => ({ storeSpellLastAttack: vi.fn(), addTargetResult: vi.fn() }));
vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
  isDistanceInRange: vi.fn(() => true),
}));
vi.mock('../../../../services/rules/features/sleepService.js', () => ({ stageSleepTargets: vi.fn() }));

const expirations = vi.hoisted(() => ({ current: [] }));
vi.mock('../../../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn((arg) => { expirations.current.push(arg); }),
}));

const seenTargets = vi.hoisted(() => ({ current: [] }));
vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenTargets, { descClass: 'sp-desc', noteClass: 'sp-note-copy' }) };
});

import { addEntry } from '../../../../services/ui/logService.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { parseSpeedZeroClause } from '../../../encounter/MonsterCardHelpers.js';

const ANCIENT = monstersData.find(m => m.index === 'ancient-white-dragon');
const BURST = ANCIENT.legendary_actions.find(a => a.name === 'Freezing Burst');

let randomSpy;
function spyRandom(seq) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[Math.min(i++, seq.length - 1)]);
}
afterEach(() => randomSpy?.mockRestore());

function renderBurst() {
  return render(
    <SaveAttackAoeModal
      action={BURST}
      playerStats={{ name: 'Ancient White Dragon 1' }}
      campaignName="test-campaign"
      range={30}
      damage={BURST.damage_dice_primary}
      damageType="Cold"
      saveType="Constitution"
      saveDc={BURST.save_dc}
      dcSuccess={BURST.dc_success}
      titleOverride="30-ft Radius (GM positions tokens; selection advisory)"
      excludeNames={['Ancient White Dragon 1']}
      saveConditions={[]}
      speedZeroClause={parseSpeedZeroClause(BURST.save_effect)}
      storeLastAttack={false}
      onClose={vi.fn()}
    />
  );
}

function logEntries() {
  return addEntry.mock.calls.map(c => c[1]);
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  seenTargets.current = [];
  expirations.current = [];
});

describe('MA-0260 Ancient White Freezing Burst canonical-data lane', () => {
  it('authored Ancient row: CON DC 20, 4d6 Cold (never 5d6), Speed-0 clause parses', () => {
    expect(BURST.damage_dice_primary).toBe('4d6');
    expect(BURST.save_dc).toBe(20);
    expect(BURST.save_type).toBe('Constitution');
    // RAW byte shape (2026-12-19 owner ruling): the failure leg keeps the
    // Speed-0 clause; the success leg is the dragon's OWN cooldown tail —
    // NO half-damage clause anywhere on the row, and dc_success "none"
    // (MA-0030 placement, immediately after save_type) is the canonical
    // zero-on-success byte the picker consumes. The byte-exact pin above
    // subsumes the 5d6/half drift negatives.
    expect(BURST.save_effect).toBe("Failure: 14 (4d6) Cold damage, and the target's Speed is 0 until the end of the target's next turn. Failure or Success: The dragon can't take this action again until the start of its next turn.");
    expect(BURST.dc_success).toBe('none');
    expect(BURST.description).toContain("can't take this action again until the start of its next turn");
    expect(parseSpeedZeroClause(BURST.save_effect)).toEqual({ effect: 'speed_zero' });
  });

  it('successful NPC CON save with the clause armed pays ZERO damage (dc_success none) and grants zero speed_zero artifacts', async () => {
    // Flat stream (#231): Thug 1 con:+10 vs DC 20 — every draw is a nat 20
    // (30 ≥ 20), so save-roll consumption order cannot flip the outcome.
    spyRandom([0.99, 0.99, 0.99, 0.99]);
    const { getByText } = renderBurst();
    await waitFor(() => expect(seenTargets.current).toHaveLength(1));
    fireEvent.click(getByText('Confirm'));

    // Positive leg first: the save flow provably ran — the target result
    // records the successful save with appliedDamage 0 (RAW: dc_success
    // 'none' pays NOTHING on success), so the absences below are the
    // zero-damage + !success gates, not a dead flow.
    await waitFor(() => expect(addTargetResult).toHaveBeenCalledWith(
      'test-campaign',
      expect.objectContaining({ targetName: 'Thug 1', saveResult: 'success', appliedDamage: 0 }),
    ));
    // RAW: a successful save takes NO damage — the damage applier never runs.
    expect(applyDamageToTarget).not.toHaveBeenCalled();

    expect((runtime.store['campaign.targetEffects'] || []).filter(t => t.effect === 'speed_zero')).toHaveLength(0);
    expect(runtime.store['Thug 1.activeConditions'] || []).toHaveLength(0);
    expect(expirations.current.filter(x => x.effects?.some(e => e.effectKey === 'speed_zero' || e.type === 'speed_zero'))).toHaveLength(0);
    expect(logEntries().filter(e => e.condition === 'Speed 0')).toHaveLength(0);
  });
});
