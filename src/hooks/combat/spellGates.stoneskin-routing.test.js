// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:23:13
// Stoneskin gate-key routing (S71/#1143 owner ruling 2026-12-22 #1→(a);
// S126/#1206). BOTH book-true disk names — 5e 'Stoneskin' and 2024
// 'Stone Skin' — normalize (whitespace-collapsed, spellGates.js
// normalizeGateKey) to the ONE canonical gate key 'stoneSkin'; the pre-fix
// 'stone skin' map key never matched the 5e one-word name and fell through
// to the generic lane (the live broken lane #1143 pinned here). The gate
// threads the DISK ROW onto the pending by IDENTITY — the confirm lane
// (handleStoneSkinConfirm, S13/#1089) reads pending.spell.automation?.
// duration off these same bytes ('Up to 1 hour' → 600 rounds).
// Owns: the gate-key matching faces for this lane — disk-name routing on
// BOTH rulesets + the normalization rule (matching is collapse, NEVER a
// two-name allowlist). Covered elsewhere, do NOT re-pin here: the
// corrupt-row range refusal (the shared refuseMissingGateRange face —
// stronger pin in spellGates.mageArmor.test.js), the no-target decline
// (the same getCsAndTargets-empty → false shape — pinned in the
// bless/bane/mageArmor/magicMissile gate tests), the confirm lane's
// threading contract (useCustomHandlers.stoneSkin.test.js +
// complex-handlers.test.js), the handler's duration guard
// (stoneSkinHandler.test.js), and the typeless-row decline mechanism
// (triggerSpells.test.js — both rows' automation is DURATION-ONLY with no
// `type` byte, which is what makes #1089's consumer-less
// protectionFromEnergy_target_selection popup unreachable from a
// fall-through). Data authority: the REAL disk rows —
// public/data/spells.json ('Stoneskin') + public/data/2024/spells.json
// ('Stone Skin'), imported below.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';
import spells2024 from '../../../public/data/2024/spells.json';

// Transitive-import guards for the module graph spellGates.js pulls in
// (house pattern twin of spellGates.bless.test.js — same sync picker-gate
// shape): spellGateHelpers reaches combatData + monsterUtils +
// useRuntimeState at import.
vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';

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
  const handled = tryGateSpell(spellName, CAMPAIGN, cfSetPending, {
    spell,
    playerStats: { name: 'DruidPC' },
    characters: [],
    setPopupHtml: vi.fn(),
  });
  const [pendingKey, pending] = cfSetPending.mock.calls[0] || [];
  return { handled, pendingKey, pending };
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
    // lane reads pending.spell.automation?.duration off this pending: the
    // byte the handler's duration guard validates and the buff row +
    // backstop clock consume.
    expect(pending.spell).toBe(row);
    expect(pending.spellName).toBe(diskName);
    expect(pending.spellLevel).toBe(4);
    expect(pending.range).toBe('Touch');
    expect(pending.spell.automation.duration).toBe(duration);
  });

  it('the matching is NORMALIZATION, not a two-name allowlist (case/whitespace variants route identically)', () => {
    for (const spelling of ['stoneskin', 'STONE SKIN', 'Stone  Skin']) {
      const { handled, pendingKey } = gate(spelling, STONESKIN_5E);
      expect(handled, spelling).toBe(true);
      expect(pendingKey, spelling).toBe('stoneSkin');
    }
  });
});