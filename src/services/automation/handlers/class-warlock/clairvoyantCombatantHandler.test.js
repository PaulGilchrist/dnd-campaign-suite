// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — behavioral contract of clairvoyantCombatantHandler.handle():
// uses/pact-recharge gating with exact popup strings, the corrupt-counter validate-first
// guard (defect-naming popup, zero writes, pact arm dead), the modal payload shape, and
// CLA-053 delegation of saveDc through buildSaveDc. buildSaveDc's internal arithmetic
// ('ability' math, refusal sentinel) is owned by ../../common/savePrompt.test.js — here we
// pin only the delegation. pactMagicUtils has no dedicated suite; its seam is pinned by the
// pact-slot test below plus the hurl-through-hell / beguiling-defenses handler tests.
// Pure behaviour behind mock boundaries; turn-based only, no timers, no network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { handle } from './clairvoyantCombatantHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

const campaignName = 'test-campaign';
const playerName = 'TestWarlock';

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    spellAbilities: {
      spell_slots_level_1: 2,
      spell_slots_level_2: 0,
      spell_slots_level_3: 0,
      spell_slots_level_4: 0,
      spell_slots_level_5: 0,
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Clairvoyant Combatant',
    automation: { type: 'clairvoyant_combatant', saveType: 'WIS', saveDc: 15, uses: 1, ...automation },
  };
}

// The real store reads absent keys as null (useRuntimeState.js getRuntimeValue),
// so that is the canonical unset shape pinned below.
function mockRuntimeValues(uses, target, slotOverrides = {}) {
  getRuntimeValue.mockImplementation((_playerName, key) => {
    if (key === 'clairvoyantCombatantUses') return uses;
    if (key === 'awakenedMindTarget') return target;
    if (key in slotOverrides) return slotOverrides[key];
    return null;
  });
}

describe('clairvoyantCombatantHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('early return: cannot use', () => {
    it.each([
      {
        label: 'plain exhaustion',
        uses: 1,
        action: () => makeAction({ pactMagicRecharge: false }),
        expectedName: 'Clairvoyant Combatant',
        expectedDescription:
          'Clairvoyant Combatant: No uses remaining. Recharges on a Short or Long Rest.',
      },
      {
        label: 'Pact Magic recharge declared but the slot is spent',
        uses: 1,
        slotOverrides: { spell_slots_level_1: 0 },
        action: () => makeAction({ pactMagicRecharge: true }),
        expectedName: 'Clairvoyant Combatant',
        expectedDescription:
          'Clairvoyant Combatant: No uses remaining. Recharges on a Short or Long Rest, or expend a Pact Magic spell slot to use Clairvoyant Combatant. No Pact Magic slots available.',
      },
      {
        label: 'a custom feature name composes into the reason',
        uses: 1,
        action: () => ({
          name: 'My Clairvoyance',
          automation: { type: 'clairvoyant_combatant', saveType: 'WIS', saveDc: 15, uses: 1 },
        }),
        expectedName: 'My Clairvoyance',
        expectedDescription:
          'My Clairvoyance: No uses remaining. Recharges on a Short or Long Rest.',
      },
    ])('refuses with the exact reason — $label', async ({ uses, slotOverrides, action, expectedName, expectedDescription }) => {
      mockRuntimeValues(uses, 'AwakenedTarget', slotOverrides);

      const result = await handle(action(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe(expectedName);
      expect(result.payload.description).toBe(expectedDescription);
    });

    it('returns info popup requesting Awakened Mind bond when no awakenedMindTarget is stored', async () => {
      mockRuntimeValues(0, null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe(
        'Clairvoyant Combatant requires an active Awakened Mind bond. Activate Awakened Mind first to form a telepathic bond with a creature.'
      );
    });
  });

  // Corrupt uses bucket (validate-first, NaN-GATE TIER-2 (c) — census lane 3, the
  // mirror of the hurlThroughHellHandler pin): a corrupt stored bucket coerces to
  // NaN/Infinity, which failed BOTH the uses and pact arms pre-guard, so the old
  // code refused with a FABRICATED exhaustion (or slot-exhaustion) popup over a
  // corrupt counter. The guard fails closed at the entry read: defect-naming
  // popup, loud console.error, ZERO writes — and because it precedes the pact arm,
  // the slot key is never even consulted. Two cases cover the whole guard domain:
  // a non-numeric coercion (→ NaN) and a finite typeof but non-finite number.
  it.each([
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ])('refuses a corrupt uses bucket (%s) at the entry gate — no modal, no slot read, no writes', async (_label, uses) => {
    // Strongest face: pactMagicRecharge declared AND a slot the stats say exists.
    // Without the guard this case would open the MODAL (the pact arm would pass);
    // the assertable faces are the defect popup + the dead pact arm.
    mockRuntimeValues(uses, 'AwakenedTarget', { spell_slots_level_3: 2 });

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const action = makeAction({ pactMagicRecharge: true });
      const result = await handle(
        action,
        makePlayerStats({
          spellAbilities: {
            spell_slots_level_1: 0,
            spell_slots_level_2: 0,
            spell_slots_level_3: 2,
            spell_slots_level_4: 0,
            spell_slots_level_5: 0,
          },
        }),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Clairvoyant Combatant');
      expect(result.payload.description).toBe(
        'Clairvoyant Combatant could not be used — its stored clairvoyantCombatantUses counter is invalid. Nothing was spent.'
      );
      expect(result.payload.automation).toBe(action.automation);
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[clairvoyantCombatant] Refusing uses gate — stored clairvoyantCombatantUses bucket is not a finite number:',
        playerName, uses,
      );
      // The pact arm never runs on a corrupt counter: no slot key consulted, and
      // nothing is written over the corrupt bucket.
      expect(getRuntimeValue).not.toHaveBeenCalledWith(playerName, 'spell_slots_level_3', campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  describe('modal return', () => {
    it.each([
      ['a stored zero counter', 0],
      ['an unset key (the store reads absent keys as null)', null],
    ])('opens the confirmation modal with the rules-true 0 baseline — %s', async (_label, storedUses) => {
      // The unset leg is the `?? 0` default the guard must never refuse: a
      // genuinely absent key is the finite 0, so `0 < 1` opens the modal.
      mockRuntimeValues(storedUses, 'AwakenedTarget');

      const action = makeAction();
      const playerStats = makePlayerStats();
      const result = await handle(action, playerStats, campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('clairvoyantCombatant');
      expect(result.payload.action).toBe(action);
      expect(result.payload.playerStats).toBe(playerStats);
      expect(result.payload.campaignName).toBe(campaignName);
      expect(result.payload.targetName).toBe('AwakenedTarget');
      expect(result.payload.saveType).toBe('WIS');
      expect(result.payload.saveDc).toBe(15);
      expect(result.payload.currentUses).toBe(0);
      expect(result.payload.maxUses).toBe(1);
      expect(result.payload.pactMagicRecharge).toBe(false);
      expect(result.payload.pactSlotLevel).toBe(1);
      expect(result.payload.pactSlotsAvailable).toBe(false);
    });

    it('opens via Pact Magic recharge at the HIGHEST available slot level when uses are exhausted', async () => {
      // A lower non-zero slot (level 1) sits beside the highest (level 3) so
      // "highest" is discriminated from "first non-zero".
      mockRuntimeValues(1, 'AwakenedTarget');

      const result = await handle(
        makeAction({ pactMagicRecharge: true }),
        makePlayerStats({
          spellAbilities: {
            spell_slots_level_1: 1,
            spell_slots_level_2: 0,
            spell_slots_level_3: 2,
            spell_slots_level_4: 0,
            spell_slots_level_5: 0,
          },
        }),
        campaignName,
        null,
      );

      expect(result.type).toBe('modal');
      expect(result.payload.pactSlotLevel).toBe(3);
      expect(result.payload.pactSlotsAvailable).toBe(true);
      expect(result.payload.pactMagicRecharge).toBe(true);
    });

    it('falls back to WIS saveType when auto.saveType is not provided', async () => {
      mockRuntimeValues(0, 'AwakenedTarget');

      const result = await handle(
        { automation: { type: 'clairvoyant_combatant', saveDc: 14 } },
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.payload.saveType).toBe('WIS');
    });
  });

  describe('save DC delegation (CLA-053)', () => {
    it('routes the shipped saveDc:"ability" + saveAbility:"CHA" token through buildSaveDc and returns a NUMBER, never the string "ability"', async () => {
      mockRuntimeValues(0, 'AwakenedTarget');

      // The shipped Great Old One lv6 row shape (2024/classes.json). The exact
      // DC (8 + CHA 3 + proficiency 4) discriminates the saveAbility CHA read
      // from the retired saveType-WIS fallback; the arithmetic itself is pinned
      // in savePrompt.test.js.
      const result = await handle(
        { automation: { type: 'clairvoyant_combatant', saveType: 'WIS', saveDc: 'ability', saveAbility: 'CHA', duration: '1_minute', pactMagicRecharge: true, uses: 1 } },
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(typeof result.payload.saveDc).toBe('number');
      expect(result.payload.saveDc).toBe(8 + 3 + 4);
    });
  });
});
