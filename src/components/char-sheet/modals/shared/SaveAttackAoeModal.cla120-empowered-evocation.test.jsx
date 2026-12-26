// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-120: Empowered Evocation save-AoE one-roll model — the picker stamps the
// FIRST selected target at cast and folds the signed INT adder onto THAT
// target's damage roll exactly once per cast (RAW: one damage roll per spell);
// every other target rolls dice-only (CLA-279 shape). The fold is SIGNED
// (fix#1468(a)): a negative INT renders ' - N' (diceRoller parses [+-]\d+
// segments only — '+-N' never rolls). The cast stamp is consumed (null) once
// the stamped target's damage lands; intMod 0/absent is byte-inert (no write).
// Family split: the per-cast PAYLOAD carriage (dice-only damage + gated scalar,
// gate/deny table) is pinned by savePath-aoe-empowered-evocation.test.js, which
// delegates THIS per-target fold/stamp lane here — not re-grown upstream.
import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn(() => ({ total: 10, rolls: [7, 3], modifier: 0 })),
  rollExpressionMaximized: vi.fn(() => ({ total: 10, rolls: [10], modifier: 0, maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
  resolveScaling: vi.fn(() => ({})),
}));

// Runtime store stand-in: the CLA-120 cast stamp lives here; reads are live so
// stamp/consume ordering is observable through runtimeRef.
const runtimeRef = { eePending: undefined };
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => {
    if (key === 'pendingEmpoweredEvocationTarget') return runtimeRef.eePending;
    if (name === 'campaign') return [];
    return null;
  }),
  setRuntimeValue: vi.fn((name, key, value) => {
    if (key === 'pendingEmpoweredEvocationTarget') runtimeRef.eePending = value;
  }),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
  applyDamageToTarget: vi.fn(() => ({ finalDamage: 10, newHp: 0 })),
  computeDamageAfterSave: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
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
      { name: 'NPC 1', type: 'npc', currentHp: 15, maxHp: 15, saveBonuses: { dex: -1 }, resistances: [], immunities: [] },
      { name: 'NPC 2', type: 'npc', currentHp: 15, maxHp: 15, saveBonuses: { dex: -1 }, resistances: [], immunities: [] },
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

// Base never renders on this picker lane (no overlay- target), but its
// persistAndNotify util runs unconditionally after every cast — keep mocked.
vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
  renderTargetList: vi.fn(() => null),
  persistAndNotify: vi.fn(),
}));

vi.mock('../../../../hooks/combat/handlers/handleOverchannelSelfDamage.js', () => ({
  handleOverchannelSelfDamage: vi.fn(),
}));

vi.mock('./CreatureSelectionModal.jsx', () => {
  const { useState, useCallback } = require('react');
  function MockCreatureSelectionModal({ targets, confirmLabel, onConfirm, onSkip }) {
    const [selected, setSelected] = useState([]);
    const toggle = useCallback((name) => {
      setSelected(prev => prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]);
    }, []);
    return (
      <div className="sp-overlay">
        {targets.map(t => (
          <label key={t.name} className="secondary-target-row">
            <input type="checkbox" data-name={t.name} checked={selected.includes(t.name)} onChange={() => toggle(t.name)} />
            {t.name}
          </label>
        ))}
        <button className="sp-roll-btn" type="button" onClick={() => onConfirm(selected)}>{confirmLabel} ({selected.length})</button>
        <button className="sp-dismiss-btn" type="button" onClick={onSkip}>Skip</button>
      </div>
    );
  }
  return { default: MockCreatureSelectionModal };
});

const runtime = await import('../../../../hooks/runtime/useRuntimeState.js');
const diceRoller = await import('../../../../services/dice/diceRoller.js');
const logService = await import('../../../../services/ui/logService.js');

// CLA-120 adder arrives via the empoweredEvocationIntMod prop — the modal
// never re-detects the passive, so no automation payload is needed here.
const mockPlayerStats = { name: 'DivinationWizard' };

const baseProps = {
  action: { name: 'Fireball', automation: {} },
  playerStats: mockPlayerStats,
  campaignName: 'test-campaign',
  range: 150,
  damage: '8d6',
  damageType: 'Fire',
  saveType: 'DEX',
  saveDc: 19,
  dcSuccess: 'half',
  onClose: vi.fn(),
};

async function confirmTargets(names) {
  for (const n of names) {
    fireEvent.click(document.querySelector(`input[data-name="${n}"]`));
  }
  await act(async () => {
    fireEvent.click(document.querySelector('.sp-roll-btn'));
  });
}

function damageLogEntries() {
  return logService.addEntry.mock.calls
    .map(c => (c[1]?.rollType === 'save-damage' ? c[1] : c[0]?.rollType === 'save-damage' ? c[0] : null))
    .filter(Boolean);
}

// One table, three rows (savePath-aoe-empowered-evocation.test.js T2 pattern):
// the signed fold on the stamped first target (+N, -N) and the byte-inert
// non-holder control (0). `fold` null = no INT term anywhere.
const rows = [
  { label: 'holder +5', intMod: 5, fold: '8d6 + 5 [Empowered Evocation]' },
  { label: 'holder -5 (fix#1468(a) signed fold)', intMod: -5, fold: '8d6 - 5 [Empowered Evocation]' },
  { label: 'non-holder intMod 0', intMod: 0, fold: null },
];

describe('SaveAttackAoeModal — CLA-120 Empowered Evocation one-roll-per-cast', () => {
  it('folds the signed INT adder onto the stamped FIRST target exactly once per cast, consumes the cast stamp; every other target rolls dice-only', async () => {
    for (const { label, intMod, fold } of rows) {
      // Per-row reset: mock call history AND the runtime stamp — each row is
      // a fresh cast (clearAllMocks keeps the factory implementations).
      vi.clearAllMocks();
      runtimeRef.eePending = undefined;

      const { unmount } = render(<SaveAttackAoeModal {...baseProps} empoweredEvocationIntMod={intMod} />);
      await confirmTargets(['NPC 1', 'NPC 2']);

      // Dice level: exactly one roll per target — the folded formula rolls AT
      // MOST ONCE per cast, never per target (the original CLA-120 bug shape).
      expect(diceRoller.rollExpression, label).toHaveBeenCalledTimes(2);
      if (fold) {
        expect(diceRoller.rollExpression.mock.calls.filter(c => c[0] === fold), label).toHaveLength(1);
        expect(diceRoller.rollExpression, label).toHaveBeenCalledWith('8d6');
      } else {
        expect(diceRoller.rollExpression.mock.calls.map(c => c[0]), label).toEqual(['8d6', '8d6']);
      }

      // Log level: one save-damage row per target in selection order; the
      // folded formula belongs to the stamped first target only.
      expect(damageLogEntries().map(e => [e.targetName, e.formula]), label).toEqual(
        fold
          ? [['NPC 1', fold], ['NPC 2', '8d6']]
          : [['NPC 1', '8d6'], ['NPC 2', '8d6']],
      );

      // Stamp lifecycle: cast stamps the first selected target, application
      // consumes it (null). Value-independent filter — a null/undefined write
      // on the control row would still fail (expect.anything() would not).
      const stampWrites = runtime.setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingEmpoweredEvocationTarget');
      if (fold) {
        expect(stampWrites, label).toEqual([
          ['DivinationWizard', 'pendingEmpoweredEvocationTarget', 'NPC 1', 'test-campaign'],
          ['DivinationWizard', 'pendingEmpoweredEvocationTarget', null, 'test-campaign'],
        ]);
        expect(runtimeRef.eePending, label).toBeNull(); // consumed after the stamped roll landed
      } else {
        expect(stampWrites, label).toHaveLength(0);
        expect(runtimeRef.eePending, label).toBeUndefined();
      }

      unmount();
    }
  });
});