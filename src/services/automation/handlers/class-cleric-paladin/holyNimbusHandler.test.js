// @maintained-by-ai 2026-10-15
// Deterministic contract tests for holyNimbusHandler.handle: toggle on/off runtime
// writes (exact order), Channel Divinity charge spend and max-charge fallback, buff
// dedup, popup payload copy, campaign log, and log-failure resilience.
// Downstream consumers of holyNimbusActive (auraDamageService, expirations,
// SavePromptModal, savePromptUtils) own their own suites — this file pins the handler only.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './holyNimbusHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { entryDrainsAtSweepSeam } from '../../../rules/effects/expirationQueue.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// WW2 P3: the handler now arms the law clock — barrel mocked so pins read raw
// addExpiration args (the same lane discipline as windWalkHandler.test.js).
vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 5,
    proficiency: 3,
    class: { class_levels: [{ level: 5, channel_divinity: 2 }] },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Holy Nimbus',
    // BATCH-D (lane G12d, G12c-1=A): fixture quotes the DISK row bytes —
    // 5e classes.json holy_nimbus author '1_minute' (cold-disk flip this
    // change: row prose 'For 1 minute' + SRD), the 2024 twin stays
    // '10_minutes'. The handler stamps/voices the byte it is given.
    automation: { type: 'holy_nimbus', duration: '1_minute', ...automation },
  };
}

function mockActive(remainingCharges, existingBuffs = []) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'holyNimbusActive') return false;
    if (key === 'channelDivinityCharges') return remainingCharges;
    if (key === 'activeBuffs') return existingBuffs;
    return null;
  });
}

function mockInactive(existingBuffs = []) {
  getRuntimeValue.mockImplementation((name, key) => {
    if (key === 'holyNimbusActive') return true;
    if (key === 'activeBuffs') return existingBuffs;
    return null;
  });
}

describe('holyNimbusHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('toggle behavior', () => {
    it('deactivates when already active: removes buff, sets holyNimbusActive false, returns info popup', async () => {
      mockInactive([
        { name: 'Other Buff', effect: 'other' },
        { name: 'Holy Nimbus', effect: 'sunlight_aura' },
      ]);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('Holy Nimbus ended.');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        [{ name: 'Other Buff', effect: 'other' }],
        campaignName,
      );
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'holyNimbusActive',
        false,
        campaignName,
      );
    });

    it('activates when inactive: spends one charge, sets holyNimbusActive true, adds buff, returns info popup', async () => {
      mockActive(2);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Holy Nimbus');
      expect(result.payload.automationType).toBe('holy_nimbus');
      expect(result.payload.description).toBe(
        'Holy Nimbus activated! Aura of Protection is imbued with holy power for 1 minute.',
      );
      expect(result.payload.automation).toEqual(makeAction().automation);
      expect(setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        'TestCleric',
        'channelDivinityCharges',
        1,
        campaignName,
      );
      expect(setRuntimeValue).toHaveBeenNthCalledWith(
        2,
        'TestCleric',
        'holyNimbusActive',
        true,
        campaignName,
      );
      // BATCH-D (G12c-1=A): the stamp is the DISK byte, not a hardcoded
      // '10_minutes' — the 5e row now authors '1_minute'.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            name: 'Holy Nimbus',
            effect: 'sunlight_aura',
            duration: '1_minute',
            distance: '10_ft',
          }),
        ]),
        campaignName,
      );
    });

    it('BATCH-D byte-flip leg: a 2024-twin fixture byte (10_minutes) stamps and voices 10 minutes', async () => {
      mockActive(2);

      const result = await handle(makeAction({ duration: '10_minutes' }), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toBe(
        'Holy Nimbus activated! Aura of Protection is imbued with holy power for 10 minutes.',
      );
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ duration: '10_minutes' }),
        ]),
        campaignName,
      );
    });

    it('absent duration byte is LOUD — buff stamped with NO duration, copy carries no invented time-words', async () => {
      mockActive(2);
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction({ duration: undefined }), makePlayerStats(), campaignName, null);

      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Missing disk automation.duration byte'));
      expect(result.payload.description).toBe(
        'Holy Nimbus activated! Aura of Protection is imbued with holy power.',
      );
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ duration: undefined }),
        ]),
        campaignName,
      );
      consoleError.mockRestore();
    });

    it('does not duplicate the buff when a stale Holy Nimbus buff is still listed (flag off)', async () => {
      mockActive(2, [
        { name: 'Other Buff', effect: 'other' },
        { name: 'Holy Nimbus', effect: 'sunlight_aura', duration: '10_minutes', distance: '10_ft' },
      ]);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Exact array: pins that the stale buff is neither duplicated nor replaced.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        [
          { name: 'Other Buff', effect: 'other' },
          { name: 'Holy Nimbus', effect: 'sunlight_aura', duration: '10_minutes', distance: '10_ft' },
        ],
        campaignName,
      );
    });
  });

  describe('charge validation', () => {
    it('returns error popup when charges are zero', async () => {
      mockActive(0);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'holy_nimbus_refused',
        reason: 'no_channel_divinity_charges',
        characterName: 'TestCleric',
        abilityName: 'Holy Nimbus',
        description: 'Holy Nimbus refused: no Channel Divinity charges remaining. Nothing spent.',
      }));
    });

    it('falls back to class max charges when nothing is stored yet', async () => {
      mockActive(null);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(setRuntimeValue).toHaveBeenNthCalledWith(
        1,
        'TestCleric',
        'channelDivinityCharges',
        1,
        campaignName,
      );
    });
  });

  describe('campaign log', () => {
    it('logs an ability_use entry on activation', async () => {
      mockActive(2);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestCleric',
        abilityName: 'Holy Nimbus',
        description: 'TestCleric activated Holy Nimbus. Aura of Protection gains holy power for 1 minute.',
      }));
    });

    it('still returns the popup and activates when the log service fails', async () => {
      mockActive(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockReturnValue();

      addEntry.mockRejectedValueOnce(new Error('Log service down'));

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(
        'Holy Nimbus activated! Aura of Protection is imbued with holy power for 1 minute.',
      );
      expect(consoleErrorSpy).toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });
  });

  // LANE WW2 PRE-ITEM P3 (owner dispatch 2026-11-30): law clock DERIVED off
  // the disk byte, drain matrix, and the SF3 cancel legs.
  describe('elapsed-time clock (WW2 P3)', () => {
    it('arms the 5e clock from the disk byte: raw args {rounds:10, until:combat} + exact-inverse legs', async () => {
      mockActive(2);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration.mock.calls[0]).toStrictEqual([{
        attackerName: 'TestCleric',
        targetName: 'TestCleric',
        effects: [
          { type: 'remove_active_buff', buffName: 'Holy Nimbus' },
          { type: 'clear_runtime_value', creatureName: 'TestCleric', key: 'holyNimbusActive' },
        ],
        campaignName,
        rounds: 10,
        until: 'combat',
      }]);
    });

    it("2024 twin byte '10_minutes' derives the SAME route: {rounds:100, until:'combat'}", async () => {
      mockActive(2);

      await handle(makeAction({ duration: '10_minutes' }), makePlayerStats(), campaignName, null);

      expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(100);
      expect(expirations.addExpiration.mock.calls[0][0].until).toBe('combat');
    });

    it("drain matrix: the armed 'combat' class drains at short rest, long rest AND a new initiative roll", () => {
      const entry = { until: 'combat', expiryRounds: 10 };
      expect(entryDrainsAtSweepSeam(entry, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'longRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'newCombat')).toBe(true);
    });

    it('toggle-off still cancels the clock (SF3 filter on the character store)', async () => {
      const armed = [
        { target: 'TestCleric', effects: [{ type: 'remove_active_buff', buffName: 'Holy Nimbus' }, { type: 'clear_runtime_value', creatureName: 'TestCleric', key: 'holyNimbusActive' }], expiryRounds: 10, until: 'combat' },
        { target: 'TestCleric', effects: [{ type: 'remove_active_buff', buffName: 'Other Feature' }], expiryRounds: 5 },
      ];
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'holyNimbusActive') return true;
        if (key === 'activeBuffs') return [];
        if (key === 'pendingExpirations') return armed;
        return null;
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const clockWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
      expect(clockWrites).toHaveLength(1);
      expect(clockWrites[0][2]).toStrictEqual([armed[1]]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('re-activation cancels the stale clock BEFORE arming the fresh one', async () => {
      const stale = [{ target: 'TestCleric', effects: [{ type: 'remove_active_buff', buffName: 'Holy Nimbus' }], expiryRounds: 3 }];
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'holyNimbusActive') return false;
        if (key === 'channelDivinityCharges') return 1;
        if (key === 'activeBuffs') return [];
        if (key === 'pendingExpirations') return stale;
        return null;
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      const clockWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
      expect(clockWrites).toHaveLength(1);
      expect(clockWrites[0][2]).toStrictEqual([]);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });

    it('MA-1215: a duration byte yielding no law clock is LOUD and arms NO clock', async () => {
      mockActive(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await handle(makeAction({ duration: '2_rounds' }), makePlayerStats(), campaignName, null);

      // clauseDurationClock only converts ≥1-minute authored text; a
      // sub-minute/indefinite byte gets no fabricated clock.
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('yields no law clock'));
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });
});
