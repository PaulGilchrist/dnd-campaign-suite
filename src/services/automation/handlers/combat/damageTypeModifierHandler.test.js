// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// damageTypeModifierHandler — contract pins for the damage_type_modifier
// (Empowered Strikes, 2024) automation lane.
//
// Wiring facts (re-verified 2026-12-24):
// - handle is LIVE: registered as HANDLER_MAP.damage_type_modifier
//   (automation/index.js:418); the row data comes from
//   public/data/2024/classes.json. Its { modalName: 'damageTypeModifier' }
//   result has NO dispatch entry (MODAL_DISPATCH / CHOICE_MODAL_EVENTS /
//   modalMap), so the modal branch is dropped by every dispatcher
//   (CLA-384 pattern) — the live chooser is the pipeline's
//   _damageTypeModifier pause lane, covered by
//   useModalHandlers-damage.test.js and
//   attackRollDamageSteps-featureDamage.test.js. The dropped-chooser
//   wiring is reported, not fixed here.
// - applyDamageTypeChoice has NO production caller, but it is the sole
//   writer of the `empoweredStrikesDamageType` runtime key that
//   attackRollPostDamage.js:91 reads, so the bridge contract (both keys,
//   { round, activeCreature } latch shape) stays pinned here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

import * as combatData from '../../../../services/encounters/combatData.js';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyDamageTypeChoice } from './damageTypeModifierHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestFighter',
    level: 5,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Empowered Strikes',
    automation: {
      type: 'damage_type_modifier',
      ...automation,
    },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageTypeModifierHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    combatData.setCombatSummaryCache(null, campaignName);
  });

  describe('handle (live HANDLER_MAP lane)', () => {
    it('logs ability_use and resolves to the chooser modal even when the log write rejects', async () => {
      const action = makeAction({
        options: [
          { name: 'Thunder', damageType: 'Thunder' },
          { name: 'Lightning', damageType: 'Lightning' },
        ],
      });
      const ps = makePlayerStats();
      logService.addEntry.mockRejectedValueOnce(new Error('network'));

      const result = await handle(action, ps, campaignName, null);

      // Fire-and-forget log lane: a broken log service must never break the click.
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'TestFighter',
          abilityName: 'Empowered Strikes',
        }),
      );
      expect(result).toEqual({
        type: 'modal',
        modalName: 'damageTypeModifier',
        payload: {
          action,
          playerStats: ps,
          campaignName,
        },
      });
    });

    it.each([
      ['an empty options array', []],
      ['missing options', {}],
    ])('falls back to the automation_info popup for %s', async (_label, automation) => {
      const result = await handle(makeAction(automation), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      // The popup renderer shows payload.name + payload.description only.
      expect(result.payload).toMatchObject({
        type: 'automation_info',
        name: 'Empowered Strikes',
        automationType: 'damage_type_modifier',
      });
      expect(result.payload.description).toContain('Empowered Strikes');
    });
  });

  describe('applyDamageTypeChoice (dormant export — sole writer of the empoweredStrikesDamageType bridge key)', () => {
    it('returns null with zero side effects when the chosen name matches no option', async () => {
      const action = makeAction({
        options: [
          { name: 'Thunder', damageType: 'Thunder' },
          { name: 'Lightning', damageType: 'Lightning' },
        ],
      });

      const result = await applyDamageTypeChoice(action, makePlayerStats(), campaignName, 'Fire');

      expect(result).toBeNull();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['the combat summary cache', { round: 5 }, { round: 5, activeCreature: 'RogueNine' }],
      ['no combat summary (defaults to round 1)', null, { round: 1, activeCreature: 'RogueNine' }],
    ])('writes the bridge keys verbatim and logs the choice when reading %s', async (_label, cache, usedRound) => {
      const action = makeAction({ options: [{ name: 'Thunder', damageType: 'Thunder' }] });
      const ps = makePlayerStats({ name: 'RogueNine' });
      const otherCampaign = 'OtherCampaign';
      combatData.setCombatSummaryCache(cache, otherCampaign);

      const result = await applyDamageTypeChoice(action, ps, otherCampaign, 'Thunder');

      // attackRollPostDamage.js:91 reads exactly these keys — pin them verbatim.
      // W11(a) single-shape: the round latch rides the canonical
      // { round, activeCreature } record.
      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual([
        ['RogueNine', 'empoweredStrikesDamageType', 'Thunder', otherCampaign],
        ['RogueNine', '_Empowered_Strikes_usedRound', usedRound, otherCampaign],
      ]);
      expect(logService.addEntry).toHaveBeenCalledWith(
        otherCampaign,
        expect.objectContaining({
          type: 'ability_use',
          characterName: 'RogueNine',
          abilityName: 'Empowered Strikes',
          description: 'Empowered Strikes — damage type set to Thunder',
        }),
      );
      expect(result).toMatchObject({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Empowered Strikes',
          automationType: 'damage_type_modifier',
        },
      });
      expect(result.payload.description).toContain('Thunder');
    });
  });
});