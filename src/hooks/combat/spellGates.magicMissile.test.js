// @maintained-by-ai 2026-12-10
// SP-075: gateMagicMissile must arm the Distribute pending at the EFFECTIVE slot
// level (CLA-312: upcastLevel || level || 1 — SpellDetailPopup onCast carries the
// chosen level on spell.upcastLevel while spell.level stays 1), with the dart
// total derived from the canonical disk damage_at_slot_level rows
// (deriveMagicMissileDarts), and the auto-hit contract from the real spells.json
// row (per-dart 1d4+1 Force, no save armed). This file pins the tryGateSpell
// pending payload contract + the effective-level wiring + the empty-combat
// fallthrough. Owned elsewhere: the 1–9 dart matrix on both ruleset disks +
// loud data-hole throws (spellDamageUtils.magicMissileDarts.test.js), gate
// registration / producer keys (spellGates.host-audit.test.js), hook-level gate
// wiring (useSpellMetamagicFlow.gate.test.js — no Magic Missile leg post-trim;
// registration is pinned by host-audit and the gate payload by this lane), slot
// payment on confirm (useSpellMetamagicFlow.sp075-magicMissile-upcast.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../public/data/spells.json';

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';

const CAMPAIGN = 'test-campaign';
const MM = spells5e.find(s => s.name === 'Magic Missile');
const CREATURE_NAMES = ['DivinationWizard', 'Goblin A', 'Goblin B'];

function gate(spell) {
  const cfSetPending = vi.fn();
  const handled = tryGateSpell('Magic Missile', CAMPAIGN, cfSetPending, { spell });
  return { handled, pending: cfSetPending.mock.calls.find(c => c[0] === 'magicMissile')?.[1] };
}

describe('SP-075 gateMagicMissile — effective-slot dart total + pending payload contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'DivinationWizard', type: 'player' },
        { name: 'Goblin A', type: 'monster' },
        { name: 'Goblin B', type: 'monster' },
      ],
    });
  });

  it('lv1 baseline: 3 darts of 1d4+1, every cs creature offered, spell threaded, no save armed', () => {
    const spell = { ...MM };
    const { handled, pending } = gate(spell);

    expect(handled).toBe(true);
    expect(pending.totalMissiles).toBe(3);
    // Disk damage_at_slot_level['1'] is the AGGREGATE '3d4 + 3' (2026-12-06
    // data fix); the pending arms the per-dart decomposition the Distribute
    // popup renders ("Each missile deals").
    expect(pending.missileDamage).toBe('1d4 + 1');
    expect(pending.creatureTargets).toEqual(CREATURE_NAMES);
    // Threading contract: the confirm lane pays the slot off pending.spell.
    expect(pending.spell).toBe(spell);
    // Auto-hit model: no save is armed on the pending state.
    expect(pending.spellSaveDc).toBeUndefined();
  });

  it.each([
    { label: 'upcastLevel 2 with spell.level 1 (popup selection — the SP-075 regression)', spell: { isUpcast: true, upcastLevel: 2 }, darts: 4 },
    { label: 'upcastLevel 9 (top slot)', spell: { isUpcast: true, upcastLevel: 9 }, darts: 11 },
    { label: 'level 3, no upcastLevel (legacy shape)', spell: { level: 3 }, darts: 5 },
  ])('effective slot level — $label: $darts darts', ({ spell: extra, darts }) => {
    const spell = { ...MM, ...extra };
    const { handled, pending } = gate(spell);

    expect(handled).toBe(true);
    expect(pending.totalMissiles).toBe(darts);
    // The whole spell (upcastLevel included) rides the pending for the confirm lane.
    expect(pending.spell).toBe(spell);
  });

  it('no combat targets: gate returns false with no pending (generic-path fallthrough)', () => {
    getCombatSummary.mockReturnValue({ creatures: [] });

    const { handled, pending } = gate({ ...MM });

    expect(handled).toBe(false);
    expect(pending).toBeUndefined();
  });
});