// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0590: Demilich Howl emanation picker — CON DC 19, 20d6 Psychic, half on
// save. The DATA-marked save_effect ("Failure or Success: The target has the
// Frightened condition …") arms parseBothOutcomesClause, so SUCCESSFUL saves
// must land the Frightened activeCondition (+ {dc, ability, source} meta) via
// the MA-0303 grantBothOutcomesClause seam with ONE rounds:2 clock + named
// Frightened condition log — the former fail-only picker seam left successes
// with half damage and NO condition. FAILED saves keep the MA-0063 fail legs
// byte-identical (Frightened via saveConditions + full damage). Both victims
// adjudicated in one picker pass (the former single-target degrade never
// reached the picker at all).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import monstersData from '../../../../../public/data/monsters.json';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn((f) => (f ? { total: 10, rolls: [], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((f) => (f ? { total: 10, rolls: [], modifier: 0 } : null)),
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
vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));
vi.mock('../../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));

const summaryCfg = vi.hoisted(() => ({ b1Con: -19, b2Con: 19 }));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Demilich 1', type: 'npc', currentHp: 180, maxHp: 180, saveBonuses: {}, resistances: [], immunities: ['Charmed', 'Exhaustion', 'Frightened'] },
      { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, saveBonuses: { constitution: summaryCfg.b1Con }, resistances: [], immunities: [] },
      { name: 'Bandit 2', type: 'npc', currentHp: 999, maxHp: 999, saveBonuses: { constitution: summaryCfg.b2Con }, resistances: [], immunities: [] },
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

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { parseBothOutcomesClause, extractConditionsFromSaveEffect } from '../../../encounter/MonsterCardHelpers.js';

const HOWL = monstersData.find(m => m.index === 'demilich').actions.find(a => a.name === 'Howl');

let randomSpy;
function spyRandom(seq) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[Math.min(i++, seq.length - 1)]);
}
afterEach(() => randomSpy?.mockRestore());

function renderHowl({ bothOutcomesClause = parseBothOutcomesClause(HOWL.save_effect), saveConditions = extractConditionsFromSaveEffect(HOWL.save_effect) } = {}) {
  return render(
    <SaveAttackAoeModal
      action={HOWL}
      playerStats={{ name: 'Demilich 1' }}
      campaignName="test-campaign"
      range={30}
      damage="20d6"
      damageType="Psychic"
      saveType="Constitution"
      saveDc={19}
      dcSuccess="half"
      titleOverride="30-ft Radius (GM positions tokens; selection advisory)"
      excludeNames={['Demilich 1']}
      rangeGateFt={30}
      saveConditions={saveConditions}
      bothOutcomesClause={bothOutcomesClause}
      conditionDurationNote="until the start of the demilich's next turn (GM-enforced)"
      storeLastAttack={false}
      onClose={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  seenTargets.current = [];
  expirations.current = [];
  summaryCfg.b1Con = -19;
  summaryCfg.b2Con = 19;
});

describe('MA-0590 Demilich Howl emanation picker', () => {
  it('both victims adjudicate: FAIL pays full 20d6 + Frightened (fail leg), SUCCESS pays half + Frightened (both-outcomes success leg)', async () => {
    spyRandom([0.01, 0.99]);
    const { getByText } = renderHowl();
    await waitFor(() => expect(seenTargets.current.length).toBe(2));
    fireEvent.click(getByText('Confirm'));
    // Completeness gate: the grants land AFTER their rows' awaited damage
    // legs (beguiling-song sequencing), so wait for every observable
    // artifact — both damage rows, both condition logs, the success clock —
    // before pinning presences AND absences below.
    await waitFor(() => {
      const done = addEntry.mock.calls.map(c => c[1]);
      expect(done.some(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 1' && e.saveResult === 'failure')).toBe(true);
      expect(done.some(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 2' && e.saveResult === 'success')).toBe(true);
      expect(done.some(e => e.type === 'condition' && e.characterName === 'Bandit 1')).toBe(true);
      expect(done.some(e => e.type === 'condition' && e.characterName === 'Bandit 2')).toBe(true);
      expect(expirations.current.some(e => e.targetName === 'Bandit 2')).toBe(true);
    });

    const logs = addEntry.mock.calls.map(c => c[1]);

    // FAIL (Bandit 1, con -19): full damage via MA-0063 fail legs + Frightened grant.
    expect(runtime.store['Bandit 1.activeConditions']).toEqual(['frightened']);
    expect(runtime.store['Bandit 1.activeConditionMeta'].frightened).toMatchObject({ dc: 19, ability: 'con', source: 'Demilich 1' });
    expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Bandit 1', 10, expect.anything(), expect.anything());
    const failRow = logs.find(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 1' && e.saveResult === 'failure' && e.finalDamage === 10);
    expect(failRow).toBeTruthy();
    expect(logs.some(l => l.type === 'condition' && l.characterName === 'Bandit 1' && l.condition === 'Frightened' && /failed the Constitution save \(DC 19\)/.test(l.description))).toBe(true);

    // SUCCESS (Bandit 2, con +19): half damage AND Frightened via the success-leg grant.
    expect(runtime.store['Bandit 2.activeConditions']).toEqual(['frightened']);
    expect(runtime.store['Bandit 2.activeConditionMeta'].frightened).toMatchObject({ dc: 19, ability: 'con', source: 'Demilich 1' });
    expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Bandit 2', 5, expect.anything(), expect.anything());
    const halfRow = logs.find(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 2' && e.saveResult === 'success' && e.finalDamage === 5);
    expect(halfRow).toBeTruthy();
    // Count-pinned (sibling crackling-wave shape): exactly ONE success-leg
    // condition log — a double grant would slip past a find() probe.
    const successCondLogs = logs.filter(l => l.type === 'condition' && l.characterName === 'Bandit 2' && l.condition === 'Frightened');
    expect(successCondLogs).toHaveLength(1);
    expect(successCondLogs[0].description).toMatch(/succeeded the Constitution save \(DC 19\) in Demilich 1's Howl — Frightened/);
    expect(successCondLogs[0].description).toMatch(/Failure or Success clause/);

    // ONE expiry clock per success victim (no te on this row — condition only).
    const successClocks = expirations.current.filter(e => e.targetName === 'Bandit 2');
    expect(successClocks).toHaveLength(1);
    expect(successClocks[0]).toMatchObject({ attackerName: 'Demilich 1', rounds: 2 });
    expect(successClocks[0].effects).toEqual([{ type: 'condition', condition: 'frightened' }]);
    expect(expirations.current.filter(e => e.targetName === 'Bandit 1')).toHaveLength(0);
  });

  // saveConditions stay DEFAULT ([frightened], extracted from the real Howl row):
  // only the clause is disarmed. Nulling both would not isolate the gate — a
  // broken success-branch condition could also hide behind the empty list and
  // the fail leg would lose its MA-0063 grant, making every assertion vacuous.
  it('guardrail: bothOutcomesClause null with saveConditions intact — clause gates ONLY the success-leg grant (fail leg byte-inert: Frightened + full damage; success: half damage, NO condition/clock/log)', async () => {
    spyRandom([0.99, 0.99]); // nat 20 each: Bandit 1 fails (20-19<19, full dmg), Bandit 2 succeeds (half)
    const { getByText } = renderHowl({ bothOutcomesClause: null });
    await waitFor(() => expect(seenTargets.current.length).toBe(2));
    fireEvent.click(getByText('Confirm'));
    // Completeness gate: wait for both damage rows and Bandit 1's fail-leg
    // condition log (grants land after the awaited damage legs) before
    // pinning the success-leg absences.
    await waitFor(() => {
      const done = addEntry.mock.calls.map(c => c[1]);
      expect(done.some(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 1' && e.saveResult === 'failure' && e.finalDamage === 10)).toBe(true);
      expect(done.some(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 2' && e.saveResult === 'success' && e.finalDamage === 5)).toBe(true);
      expect(done.some(e => e.type === 'condition' && e.characterName === 'Bandit 1')).toBe(true);
    });

    // FAIL leg untouched by the clause (MA-0063): full damage + Frightened land.
    expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Bandit 1', 10, expect.anything(), expect.anything());
    expect(runtime.store['Bandit 1.activeConditions']).toEqual(['frightened']);

    // SUCCESS leg disarmed: half damage still pays, but no grant of any kind.
    expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Bandit 2', 5, expect.anything(), expect.anything());
    expect(addEntry.mock.calls.map(c => c[1]).filter(e => e.rollType === 'save-damage' && e.targetName === 'Bandit 2' && e.saveResult === 'success' && e.finalDamage === 5)).toHaveLength(1);
    expect(runtime.store['Bandit 2.activeConditions']).toBeUndefined();
    expect(runtime.store['Bandit 2.activeConditionMeta']).toBeUndefined();

    // The only condition log is Bandit 1's fail leg; no clocks fire at all.
    const condLogs = addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'condition');
    expect(condLogs.map(l => l.characterName)).toEqual(['Bandit 1']);
    expect(expirations.current).toHaveLength(0);
  });
});
