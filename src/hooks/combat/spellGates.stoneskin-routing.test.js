// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 01:18:43
// Stoneskin gate-key routing (S71/#1143 owner ruling 2026-12-22 #1→(a);
// S126/#1206). BOTH book-true disk names — 5e 'Stoneskin' and 2024
// 'Stone Skin' — normalize (whitespace-collapsed, spellGates.js
// normalizeGateKey) to the ONE canonical gate key 'stoneSkin'. Both rows
// carry the SAME DURATION-ONLY TYPELESS automation shape, so
// handleGenericAutomation's type gate (`spell.automation?.type && ...`)
// declines them and the protectionFromEnergyHandler dead-end (#1089's
// mis-route finding: the consumer-less protectionFromEnergy_target_selection
// popup) is structurally unreachable from either row.
// Owns: the gate-key matching faces for this lane + the validate-first
// corrupt-row refusal + the no-target decline. The confirm lane's threading
// contract (pending.spell.automation?.duration → applyStoneSkinHandler,
// S13/#1089) is pinned in useCustomHandlers.stoneSkin.test.js +
// complex-handlers.test.js; the handler's duration guard in
// stoneSkinHandler.test.js. Data authority: the REAL disk rows —
// public/data/spells.json ('Stoneskin') + public/data/2024/spells.json
// ('Stone Skin'), imported below.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';

// Transitive-import guards for the module graph spellGates.js pulls in
// (spellGateHelpers/useAllySelection reach combatData, monsterUtils,
// useRuntimeState, deathSaveRules); addEntry is the refusal-path write.
vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../../services/combat/conditions/deathSaveRules.js', () => ({
  isStable: vi.fn(() => false),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';

const STONESKIN_5E = spells5e.find(s => s.name === 'Stoneskin');
const STONESKIN_2024 = spells2024.find(s => s.name === 'Stone Skin');

function makeCs() {
  return {
    creatures: [
      { name: 'DruidPC', type: 'player' },
      { name: 'Goblin 1', type: 'npc' },
    ],
  };
}

function gate(spellName, spell) {
  const cfSetPending = vi.fn();
  const setPopupHtml = vi.fn();
  const handled = tryGateSpell(spellName, CAMPAIGN, cfSetPending, {
    spell,
    playerStats: { name: 'DruidPC' },
    characters: [],
    setPopupHtml,
  });
  const [pendingKey, pending] = cfSetPending.mock.calls[0] || [];
  return { handled, pendingKey, pending, setPopupHtml };
}

describe('Stoneskin gate-key routing — both rulesets, one canonical key', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCs());
  });

  it.each([
    { diskName: 'Stoneskin', row: STONESKIN_5E, duration: 'Up to 1 hour' },
    { diskName: 'Stone Skin', row: STONESKIN_2024, duration: 'Concentration, up to 1 hour' },
  ])('$diskName routes to the ONE canonical stoneSkin key with the disk row threaded', ({ diskName, row, duration }) => {
    const { handled, pendingKey, pending } = gate(diskName, row);

    expect(handled).toBe(true);
    expect(pendingKey).toBe('stoneSkin');
    // The disk row itself is threaded (identity, not a copy) — the confirm
    // lane (handleStoneSkinConfirm) reads pending.spell.automation?.duration
    // off this pending: the byte the handler's duration guard validates and
    // the buff row + backstop clock consume ('Up to 1 hour' → 600 rounds).
    expect(pending.spell).toBe(row);
    expect(pending.spellName).toBe(diskName);
    expect(pending.spellLevel).toBe(4);
    expect(pending.range).toBe('Touch');
    expect(pending.spell.automation.duration).toBe(duration);

    // DURATION-ONLY TYPELESS shape, identical for both rows (#1143/#1206):
    // handleGenericAutomation's type gate (triggerSpells.js
    // `spell.automation?.type && ...`) DECLINES the row, so even a no-target
    // fall-through can NEVER dispatch it to protectionFromEnergyHandler →
    // the consumer-less protectionFromEnergy_target_selection popup (#1089)
    // is unreachable by construction. duration is the ONLY field (no dead
    // fields) — the one byte the handler consumes through the confirm lane.
    expect(row.automation.type).toBeUndefined();
    expect(Object.keys(row.automation)).toEqual(['duration']);
  });

  it('the matching is NORMALIZATION, not a two-name allowlist (case/whitespace variants route identically)', () => {
    for (const spelling of ['stoneskin', 'STONE SKIN', 'Stone  Skin']) {
      const { handled, pendingKey } = gate(spelling, STONESKIN_5E);
      expect(handled, spelling).toBe(true);
      expect(pendingKey, spelling).toBe('stoneSkin');
    }
  });

  it('a corrupt row (no range) refuses loudly at the gate — no pending, refusal popup only, NO row (W13-A console-only)', () => {
    const corrupt = { ...STONESKIN_5E };
    delete corrupt.range;
    const { handled, pendingKey, setPopupHtml } = gate('Stoneskin', corrupt);

    // Validate-first face: handled = refused, never a fall-through to the
    // slot-spending generic lane (the picker never opens, so no slot reached).
    expect(handled).toBe(true);
    expect(pendingKey).toBeUndefined();
    expect(setPopupHtml).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'automation_info' })
    );
    // W13-A (refusalLog.js:7-8): a corrupt row range is NOT a rules refusal
    // row — the shared refuseMissingGateRange is console-only for EVERY gate
    // (owner ruling 2026-12-29; the 'range_missing' machine token retired
    // with the row).
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('an empty board declines honestly (handled:false — the fall-through shape is unchanged)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });
    const { handled, pendingKey } = gate('Stoneskin', STONESKIN_5E);
    expect(handled).toBe(false);
    expect(pendingKey).toBeUndefined();
  });
});
