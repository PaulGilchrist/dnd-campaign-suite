// @maintained-by-ai 2026-11-29
// MA-0068: Adult Brass Dragon Sleep Breath picker behavior — sleepStaging
// arms the SP-107 staging seams on a failed save (first fail = Incapacitated
// staged, NOT Unconscious; zero damage; roll + condition-applied logs).
// Lane-1 (2026-11-29): the transport is the #755 combat-scoped verdict
// { until: 'combat', unconsciousMinutes } (×10 recipe deleted); an absent
// sentinel byte throws LOUD at the picker copy — never a fabricated
// ?? 100-round backstop. Damageless picker copy never prints "half damage"
// / "null null damage". Save-success seam: roll logged, nothing staged.
// Data byte-pins and the turn-END ladder live in MonsterCardModal.sleep-
// breath / sleepService tests.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 0, rolls: [], modifier: 0 })),
  rollExpressionMaximized: vi.fn(() => ({ total: 0, rolls: [], modifier: 0 })),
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

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Adult Brass Dragon 1', type: 'npc', currentHp: 172, maxHp: 172, saveBonuses: {}, resistances: [], immunities: [] },
      // saveBonuses uses the full-lowercase key the modal reads
      // (saveType.toLowerCase() === 'constitution'), so the +2 really lands.
      { name: 'Thug 1', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: { constitution: 2 }, resistances: [], immunities: [] },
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

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
  isDistanceInRange: vi.fn(() => true),
}));

vi.mock('../../../../services/rules/features/sleepService.js', () => ({
  stageSleepTargets: vi.fn(() => Promise.resolve([])),
  SLEEP_TE_EFFECT: 'sleep_staged',
}));

const seenPicker = vi.hoisted(() => ({ current: null }));

vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenPicker, { capturePicker: true, noteClass: 'sp-note', listWrapper: true, dataName: true, confirmFromParam: true }) };
});

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { stageSleepTargets } from '../../../../services/rules/features/sleepService.js';

const ACTION = { name: 'Sleep Breath', save_dc: 18, save_type: 'Constitution', recharge: '5-6', dc_success: 'none' };

let randomSpy;
beforeEach(() => {
  vi.clearAllMocks();
  seenPicker.current = null;
  // Thug 1 constitution +2, nat 2 → total 4 < DC 18 fails.
  randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.05);
});
afterEach(() => randomSpy.mockRestore());

function renderSleepCone() {
  return render(
    <SaveAttackAoeModal
      action={ACTION}
      playerStats={{ name: 'Adult Brass Dragon 1' }}
      campaignName="test-campaign"
      damage={null}
      damageType=""
      saveType="Constitution"
      saveDc={18}
      dcSuccess="none"
      titleOverride="60-ft Cone (GM positions tokens; selection advisory)"
      excludeNames={['Adult Brass Dragon 1']}
      rangeGateFt={60}
      storeLastAttack={false}
      saveConditions={['incapacitated', 'unconscious']}
      sleepStaging={{ until: 'combat', unconsciousMinutes: 10 }}
      onClose={vi.fn()}
    />
  );
}

const loggedEntries = () => addEntry.mock.calls.map(c => c[1]);
const saveRollLogs = () => loggedEntries().filter(e => e.rollType === 'save');
const conditionLogs = () => loggedEntries().filter(e => e.type === 'condition' && e.action === 'applied');

describe('MA-0068 Sleep Breath staged picker', () => {
  // This lane OWNS the damageless 'Saved — takes no damage' prefix face
  // (per fix#2058 pin-discipline: staged-petrify and staged-paralysis shed
  // their re-pins to here) and the never-half-damage/never-null picker
  // discipline. The (rolled … + … = … vs DC) equation suffix belongs to
  // results-face-equation and is not re-pinned here.
  it('picker copy states the staged sleep ladder, never half-damage/null-damage, inert until Confirm', () => {
    renderSleepCone();
    expect(seenPicker.current.note).toContain('Incapacitated until the end of its next turn');
    expect(seenPicker.current.note).toContain('Unconscious for 10 minutes');
    expect(seenPicker.current.note).toContain('ends if the target takes damage');
    expect(seenPicker.current.note.toLowerCase()).not.toContain('half damage');
    expect(seenPicker.current.note).not.toContain('null');
    // Caster excluded; advisory lane stages nothing before Confirm.
    expect(seenPicker.current.targets.map(t => t.name)).toEqual(['Thug 1']);
    expect(stageSleepTargets).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });

  it('failed NPC save stages Incapacitated once via sleepService (CON +2 pinned, no concentration, combat-scoped transport) — no damage, no Unconscious grant', async () => {
    const { getByText, container } = renderSleepCone();
    await waitFor(() => expect(seenPicker.current.targets.map(t => t.name)).toEqual(['Thug 1']));
    fireEvent.click(getByText('Confirm'));

    await waitFor(() => expect(stageSleepTargets).toHaveBeenCalledWith(
      'test-campaign', 'Adult Brass Dragon 1', ['Thug 1'], 18,
      { saveType: 'Constitution', concentrate: false, label: 'Sleep Breath', logLabel: 'Sleep Breath', unconsciousMinutes: 10, until: 'combat' },
    ));
    expect(stageSleepTargets).toHaveBeenCalledTimes(1);
    expect(applyDamageToTarget).not.toHaveBeenCalled();

    // Honest single roll log: nat 2 + constitution +2 = 4 < DC 18 fails.
    const rollLogs = saveRollLogs();
    expect(rollLogs).toHaveLength(1);
    expect(rollLogs[0]).toMatchObject({ targetName: 'Thug 1', saveResult: 'failure', saveDc: 18, rolls: [2], bonus: 2 });

    // One condition grant only (the MA-0063 one-shot spray is superseded):
    // Incapacitated with the repeat-save ladder prose, authored 10 minutes.
    const conds = conditionLogs();
    expect(conds).toHaveLength(1);
    expect(conds[0]).toMatchObject({ condition: 'Incapacitated', characterName: 'Thug 1' });
    expect(conds[0].description).toContain('until the end of its next turn');
    expect(conds[0].description).toContain('repeats the save');
    expect(conds[0].description).toContain('Unconscious for 10 minutes');
    // Staged lane never grants Unconscious directly (turn-END owns escalation).
    expect(conds.some(e => e.condition === 'Unconscious')).toBe(false);

    // Result row reads the staged ladder — no null-damage text.
    await waitFor(() => expect(container.textContent).toContain('Incapacitated until the end of its next turn, then repeats the save'));
    expect(container.textContent).not.toContain('null null');
  });

  it('successful save logs one roll, prints the Saved row without leak of staged-fail copy, and stages nothing', async () => {
    randomSpy.mockReturnValue(0.99); // nat 20 + CON +2 = 22 ≥ DC 18
    const { getByText, container } = renderSleepCone();
    await waitFor(() => expect(seenPicker.current.targets.map(t => t.name)).toEqual(['Thug 1']));
    fireEvent.click(getByText('Confirm'));

    // Positive legs first: exactly one honest success roll log, and this
    // lane's owned damageless 'Saved — takes no damage' prefix face.
    await waitFor(() => expect(saveRollLogs()).toHaveLength(1));
    expect(saveRollLogs()[0]).toMatchObject({ targetName: 'Thug 1', saveResult: 'success', saveDc: 18, rolls: [20], bonus: 2 });
    await waitFor(() => expect(container.textContent).toContain('Saved — takes no damage'));

    // Then the absences: nothing staged, no grants, no damage, and the
    // Saved row never carries the staged-fail ladder copy.
    expect(stageSleepTargets).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    expect(conditionLogs()).toHaveLength(0);
    expect(container.textContent).not.toContain('Incapacitated until the end of its next turn');
  });

  // Lane-1 no-fallbacks transport guard. The RETIRED transport shape (the
  // ×10 recipe's { unconsciousRounds: 100 } byte, i.e. no combat-scoped
  // sentinel) must throw LOUD at the picker copy — the pre-fix code silently
  // fell back to `?? 100`/`?? 10` and re-fabricated a finite backstop clock.
  it.each([
    ['absent sentinel bytes (retired ×10 transport)', { unconsciousRounds: 100 }],
    ['sentinel present but minutes absent', { until: 'combat' }],
    ['sentinel present but minutes not a positive finite number', { until: 'combat', unconsciousMinutes: 'ten' }],
  ])('armed sleepStaging %s throws LOUD instead of fabricating a clock', (_label, sleepStaging) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(
        <SaveAttackAoeModal
          action={ACTION}
          playerStats={{ name: 'Adult Brass Dragon 1' }}
          campaignName="test-campaign"
          damage={null}
          damageType=""
          saveType="Constitution"
          saveDc={18}
          dcSuccess="none"
          rangeGateFt={60}
          storeLastAttack={false}
          sleepStaging={sleepStaging}
          onClose={vi.fn()}
        />
      )).toThrow(/unconsciousMinutes/);
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('refusing to fabricate a clock'), expect.anything());
      expect(stageSleepTargets).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });
});
