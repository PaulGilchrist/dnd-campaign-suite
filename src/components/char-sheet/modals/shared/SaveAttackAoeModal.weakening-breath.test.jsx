// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0102/MA-0212 lanes: Gold Dragon Weakening Breath picker — damageless STR
// cone. The picker seam owns: weakening-clause copy (never the MA-0090 "null
// null damage" / half-damage boilerplate), the RAW "isn't currently affected
// by this breath" exclusion (source-scoped via weakenedNamesFor), and per-NPC
// save adjudication on confirm — each failed save forwards grantWeakeningBreath
// with the honest roll + full-lowercase-key saveBonus + parsed die ('1d6' adult
// / MA-0212 '1d10' ancient, both action rows read from monsters.json), each
// successful save grants nothing, ZERO damage either way. Service internals
// (merged auto-success clock, save_result + condition logs) are pinned in
// weakeningBreathService.test.js; clause parsing in
// MonsterCardHelpers.weakening-breath.test.js; the PC prompt/listener seam for
// damageless rows is canon in SaveAttackAoeModal.repulsion-breath.test.js —
// this lane stays NPC-only (family recipe, [0.01,0.01,0.99,0.99] = 2 draws/NPC
// in target order, IEEE-accurate).
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import monstersData from '../../../../../public/data/monsters.json';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn((f) => (f ? { total: 10, rolls: [3, 3, 4], modifier: 0 } : null)),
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
// Attacker name is lane-swappable (Adult vs Ancient) so each render's eligible
// set is exactly the two NPCs — draw order stays pinned at 2 draws/NPC. STR
// saveBonuses are FULL lowercase keys ('strength'), as the component reads them:
// Thug 1 1+1=2 fails DC 21 and DC 24; Acolyte 2 20+4=24 succeeds on both
// (exact-at-DC on the ancient cone).
const combat = vi.hoisted(() => ({ attacker: 'Adult Gold Dragon 1' }));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: combat.attacker, type: 'npc', currentHp: 243, maxHp: 243, saveBonuses: {}, resistances: [], immunities: ['Fire'] },
      { name: 'Thug 1', type: 'npc', currentHp: 45, maxHp: 45, saveBonuses: { strength: 1 }, resistances: [], immunities: [] },
      { name: 'Acolyte 2', type: 'npc', currentHp: 33, maxHp: 33, saveBonuses: { strength: 4 }, resistances: [], immunities: [] },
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

const grants = vi.hoisted(() => ({ current: [] }));
vi.mock('../../../../services/rules/features/weakeningBreathService.js', () => ({
  grantWeakeningBreath: vi.fn(async (arg) => { grants.current.push(arg); }),
}));

const seenTargets = vi.hoisted(() => ({ current: [] }));
vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenTargets, { descClass: 'sp-desc', noteClass: 'sp-note-copy' }) };
});

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { parseWeakeningBreathClause } from '../../../encounter/MonsterCardHelpers.js';

const GOLD = monstersData.find(m => m.index === 'adult-gold-dragon');
const WEAKENING = GOLD.actions.find(a => a.name === 'Weakening Breath');

// MA-0212: Ancient Gold clause — same shape, DC 24, 1d10 subtract die.
// Read from disk (data authority), never hand-copied.
const ANCIENT_WEAKENING = monstersData
  .find(m => m.index === 'ancient-gold-dragon')
  .actions.find(a => a.name === 'Weakening Breath');

let randomSpy;
// Each NPC save consumes exactly two draws (raw1, raw2 — computeNpcSave);
// 0.01 → raw 1, 0.99 → raw 20. Target order: Thug 1, Acolyte 2.
function spyRandom(seq) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[Math.min(i++, seq.length - 1)]);
}
afterEach(() => randomSpy?.mockRestore());

function renderBreath({ attacker = 'Adult Gold Dragon 1', action = WEAKENING, saveDc = 21 } = {}) {
  combat.attacker = attacker;
  return render(
    <SaveAttackAoeModal
      action={action}
      playerStats={{ name: attacker }}
      campaignName="test-campaign"
      range={60}
      damage={null}
      damageType=""
      saveType="Strength"
      saveDc={saveDc}
      dcSuccess="none"
      titleOverride="60-ft Cone (GM positions tokens; selection advisory)"
      excludeNames={[attacker]}
      rangeGateFt={60}
      saveConditions={[]}
      weakeningBreath={parseWeakeningBreathClause(action.save_effect)}
      storeLastAttack={false}
      onClose={vi.fn()}
    />
  );
}

const saveRows = () => addTargetResult.mock.calls.map(c => c[1]);

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  seenTargets.current = [];
  grants.current = [];
  combat.attacker = 'Adult Gold Dragon 1';
});

describe('MA-0102 Adult Gold Weakening Breath picker', () => {
  it('RAW exclusion: creatures already carrying this dragon\'s weakening_breath te are excluded; same-effect te from another source never excludes', async () => {
    runtime.store['campaign.targetEffects'] = [
      { target: 'Thug 1', effect: 'weakening_breath', source: 'Adult Gold Dragon 1' },
      { target: 'Acolyte 2', effect: 'weakening_breath', source: 'Ancient Gold Dragon 9' },
    ];
    renderBreath();
    await waitFor(() => expect(seenTargets.current).toHaveLength(1));
    expect(seenTargets.current.map(t => t.name)).toEqual(['Acolyte 2']);
  });

});

// MA-0102/MA-0212: one parameterized test per clause covers the whole lane —
// picker copy (weakening clause + parsed per-monster die 1d6/1d10 + the derived
// 10-round math, never null/half-damage boilerplate), inertness until Confirm,
// then per-NPC save adjudication: the parsed die + clause's own DC + the
// combat-duration transport bytes must ride the grant call, and the success
// leg resolves exact-at-DC (24 vs DC 24 on the ancient cone).
describe.each([
  { label: 'Adult (1d6 @ DC 21)', attacker: 'Adult Gold Dragon 1', action: WEAKENING, saveDc: 21, die: '1d6' },
  { label: 'MA-0212 Ancient (1d10 @ DC 24, success exact-at-DC)', attacker: 'Ancient Gold Dragon 1', action: ANCIENT_WEAKENING, saveDc: 24, die: '1d10' },
])('weakening breath picker + confirm — $label', ({ attacker, action, saveDc, die }) => {
  it('picker states the clause with its parsed die and DC and stays inert until Confirm; failed STR save grants weakening_breath with honest roll/bonus; successful save grants nothing; zero damage', async () => {
    spyRandom([0.01, 0.01, 0.99, 0.99]);
    const { getByText } = renderBreath({ attacker, action, saveDc });
    await waitFor(() => expect(seenTargets.current).toHaveLength(2));
    expect(seenTargets.current.map(t => t.name)).toEqual(['Thug 1', 'Acolyte 2']);

    // Owner-law reversion (2026-11-29): the authored minute + its FINITE round
    // math ride the picker copy — 1 minute at 1 round = 6 seconds = 10 rounds
    // (derived, not the retired laundering-hardcoded constant), and the
    // sentinel-era "combat-scoped: swept by..." prose is gone.
    const copy = document.querySelector('.sp-note-copy').textContent;
    expect(copy).toMatch(new RegExp(`subtracts ${die} from its damage rolls`));
    expect(copy).toMatch(/auto-succeeds after 1 minute/i);
    expect(copy).toMatch(/lasts 10 rounds at 1 round = 6 seconds/i);
    expect(copy).not.toMatch(/combat-scoped: swept/i);
    expect(document.querySelector('.sp-desc').textContent).toContain('Strength');
    expect(document.querySelector('.sp-desc').textContent).toContain(`DC ${saveDc}`);
    expect(document.querySelector('.sp-overlay').textContent).not.toMatch(/null/i);
    expect(document.querySelector('.sp-overlay').textContent).not.toMatch(/half damage/i);

    // Inert until Confirm — no grant, no state write, no log, no damage.
    expect(grants.current).toHaveLength(0);
    expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();

    // Two draws per NPC save in target order: Thug 1 rolls 1 (+1, fails either
    // DC), Acolyte 2 rolls 20 (+4 = 24 — succeeds, exactly DC 24 on ancient).
    fireEvent.click(getByText('Confirm'));
    await waitFor(() => expect(addTargetResult).toHaveBeenCalledTimes(2));
    // FAIL leg — Thug 1: exactly one grant, full-lowercase 'strength' save
    // bonus consulted from the creature row, clause forwards its parsed die,
    // and the combat-duration transport { until: 'combat', autoSuccessMinutes }
    // rides VERBATIM from the parse (fix#23 threading — no rounds byte ever
    // leaves this seam; the service derives the finite count). Full-set pin:
    // a dropped marker byte fails here.
    expect(grants.current).toHaveLength(1);
    expect(grants.current[0]).toEqual({
        campaignName: 'test-campaign',
        attackerName: attacker,
        targetName: 'Thug 1',
        saveType: 'Strength',
        saveDc,
        roll: 1,
        saveBonus: 1,
        die,
        autoSuccessMinutes: 1,
        until: 'combat',
    });
    // SUCCESS leg — Acolyte 2: resolved as a success row, no grant.
    expect(saveRows()).toEqual([
      expect.objectContaining({ targetName: 'Thug 1', saveResult: 'failure', roll: 1, total: 2, appliedDamage: 0 }),
      expect.objectContaining({ targetName: 'Acolyte 2', saveResult: 'success', roll: 20, total: 24, appliedDamage: 0 }),
    ]);
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });
});
