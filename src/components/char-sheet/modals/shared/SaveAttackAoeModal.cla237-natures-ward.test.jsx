// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// CLA-237 regression: Nature's Ward (2024 Druid, Circle of the Land lv10)
// resistance was ignored on the PC save-damage prompt lane — persisted
// combatSummary player entries are minimal CLA-119 stubs (no automation/
// computedStats), so applyPlayerSaveDamage / applySecondaryPromptDamage must
// forward the FULL-STAT characters prop (the monster-attack/quick-roll seam
// twin, useLoggedDiceRollSaves.js charactersRef lane) to applyDamageToTarget,
// and the no-fallback law demands a loud console.error when the prop is
// missing on either leg.
//
// Scope: the MODAL forwarding contract only — both prompt legs + the
// missing-prop loud guard. Owned elsewhere: the actual resistance halving at
// the applyDamage choke point (applyDamage.natures-ward.test.js) and the
// single-apply / no-secondary MA-0563 isolation shape
// (SaveAttackAoeModal.damage-resolution.test.jsx).
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  // Formula-aware so the secondary leg (2d6→7) can't masquerade as the
  // primary (10d6→41) in apply-call assertions.
  rollExpression: vi.fn((formula) => (formula === '2d6'
    ? { total: 7, rolls: [2, 5], modifier: 0, formula }
    : { total: 41, rolls: [6, 6, 6, 5, 5, 4, 3, 2, 1, 3], modifier: 0, formula: '10d6' })),
  rollExpressionMaximized: vi.fn(() => ({ total: 60, rolls: [], modifier: 0, formula: '10d6', maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

// Mock surface = exactly the modal's named imports. Bodies stay minimal: only
// the failed-save branch is exercised here (all prompts fail); evasion/resist
// arithmetic is owned by applyDamage.helpers.test.js and evasionUtils.test.js.
vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn((cs, name, dmg) => ({ finalDamage: dmg, newHp: 143 - dmg })),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => {
    if (!success) return raw;
    return dcSuccess === 'half' ? Math.floor(raw / 2) : 0;
  }),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage, typeDetails: [] })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => String(t || '').toUpperCase().slice(0, 3)),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// CLA-119 shape: persisted cs player entries are minimal stubs — no
// automation, no computedStats.
const CS_STUB = { name: 'Wild_Sage_Druid', type: 'player', currentHp: 143, maxHp: 143, saveBonuses: {}, resistances: [], immunities: [] };

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    round: 1,
    creatures: [CS_STUB, { name: 'Bandit 1', type: 'npc', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 }, resistances: [], immunities: [] }],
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

vi.mock('../../../../hooks/combat/handlers/handleOverchannelSelfDamage.js', () => ({
  handleOverchannelSelfDamage: vi.fn(async () => {}),
}));

vi.mock('../../../../hooks/combat/loggedDiceRollUtils.js', () => ({
  hasSoulstitchProtection: vi.fn(() => false),
  clearSoulstitchStamp: vi.fn(),
}));

vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createInteractivePickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createInteractivePickerModal() };
});

// ── Re-import mocked modules ──

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';

const LAND_PASSIVE = {
  type: 'land_resistance',
  conditionImmunity: 'poisoned',
  landMappings: { arid: 'Fire', polar: 'Cold', temperate: 'Lightning', tropical: 'Poison' },
};

// Full-stat character as the sheet/charactersRef lane supplies it: automation
// with the land_resistance passive is what the CLA-336 fold consumes.
const FULL_STAT_DRUID = {
  name: 'Wild_Sage_Druid',
  campaignName: 'test-campaign',
  computedStats: {
    resistances: ['Lightning'],
    immunities: ['Poisoned'],
    evasionEffects: [],
    automation: { passives: [LAND_PASSIVE] },
  },
  automation: { passives: [LAND_PASSIVE] },
};

const caster = { name: 'Wild_Sage_Druid', level: 20 };

const baseProps = {
  action: { name: 'Lightning Bolt', automation: {} },
  playerStats: caster,
  characters: [FULL_STAT_DRUID],
  campaignName: 'test-campaign',
  damage: '10d6',
  damageType: 'Lightning',
  saveType: 'Dexterity',
  saveDc: 17,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

// Every scenario here is dual-pool: secondaryDamage rides the prompt, so a
// failed save produces exactly TWO self-targeted apply legs.
const DUAL_PROPS = { secondaryDamage: '2d6', secondaryDamageType: 'Necrotic' };

function selectAndConfirm(name) {
  const input = screen.getByText(name).closest('label').querySelector('input[type="checkbox"]');
  fireEvent.click(input);
  fireEvent.click(screen.getByRole('button', { name: /Lightning Bolt \(1\)/ }));
}

function dispatchSaveResult(detail) {
  const promptId = sendSavePrompt.mock.calls[0][1].promptId;
  window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId, ...detail } }));
}

const failedSaveDetail = {
  targetName: 'Wild_Sage_Druid',
  success: false,
  roll: 8,
  rawRolls: [8],
  mode: 'normal',
  saveBonus: -1,
  saveType: 'Dexterity',
  saveDc: 17,
  dcSuccess: 'half',
  rawDamage: 41,
  total: 7,
};

const selfApplies = () => applyDamageToTarget.mock.calls.filter(c => c[1] === 'Wild_Sage_Druid');

// Renders, picks the druid, fails the save, and waits until the FULL dual-leg
// set has landed — never resolving on the first apply while the secondary leg
// is still in flight.
async function castFailOnSelf(props = {}) {
  await act(async () => {
    render(<SaveAttackAoeModal {...baseProps} {...props} />);
  });
  await act(async () => {
    selectAndConfirm('Wild_Sage_Druid');
  });
  await act(async () => {
    dispatchSaveResult(failedSaveDetail);
  });
  await waitFor(() => {
    expect(selfApplies()).toHaveLength(2);
  });
}

// CLA-237 regression lock: the resolved character in the forwarded characters
// array must carry the land_resistance passive (full stats, not cs stub).
const carriesLandResistance = (characters) => {
  const resolved = characters?.find(c => c.name === 'Wild_Sage_Druid');
  const passives = resolved?.computedStats?.automation?.passives || resolved?.automation?.passives || [];
  return passives.some(p => p.type === 'land_resistance');
};

describe('SaveAttackAoeModal — CLA-237 Nature\'s Ward save-damage lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('failed-save dual-pool PC lanes forward FULL-STAT characters (automation.passives visible) on BOTH legs, each paying its own pool', async () => {
    await castFailOnSelf(DUAL_PROPS);

    const applied = selfApplies();
    expect(applied).toHaveLength(2);
    const primary = applied.find(c => c[3][0] === 'Lightning');
    const secondary = applied.find(c => c[3][0] === 'Necrotic');
    // Each leg pays its OWN rolled pool (10d6→41, 2d6→7 — never a replayed
    // primary), and raw damage passes through the evasion/save adjudication
    // uncut for the resistance fold to halve inside applyDamageToTarget.
    expect(primary[2]).toBe(41);
    expect(secondary[2]).toBe(7);
    // Both legs resolve defenses (ignoreResistance false) — distinguishes the
    // PC prompt lanes from the NPC secondary apply, which force-ignores them.
    expect(primary[4].ignoreResistance).toBe(false);
    expect(secondary[4].ignoreResistance).toBe(false);
    expect(carriesLandResistance(primary[4].characters)).toBe(true);
    expect(carriesLandResistance(secondary[4].characters)).toBe(true);
    // HP still rides the minimal cs player stub — the defense-vs-HP split the
    // CLA-237 fix preserves (cs entry unchanged as the first apply arg).
    expect(primary[0].creatures.some(c => c.type === 'player' && !c.automation)).toBe(true);
  });

  it('missing full-stat characters prop is loud on BOTH prompt legs, never silently forwards cs stubs', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await castFailOnSelf({ ...DUAL_PROPS, characters: undefined });

      const applied = selfApplies();
      expect(applied).toHaveLength(2);
      // Both legs degrade to an EMPTY defense set (never the automation-less stubs).
      for (const call of applied) {
        expect(call[4].characters).toEqual([]);
      }
      // One loud guard per leg: the primary lane's own message and the
      // secondary twin — removing either guard reddens one of these.
      const cla237 = errSpy.mock.calls.map(c => String(c[0])).filter(m => m.includes('CLA-237'));
      expect(cla237.some(m => !m.includes('secondary'))).toBe(true);
      expect(cla237.some(m => m.includes('secondary'))).toBe(true);
    } finally {
      errSpy.mockRestore();
    }
  });
});
