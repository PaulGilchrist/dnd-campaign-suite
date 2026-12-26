// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Behavioral contract tests for holyNimbusHandler.handle:
//  - toggle OFF: buff removal, flag clear, elapsed-time clock cancel (SF3
//    identity filter), info popup copy.
//  - toggle ON: charge spend order, flag set, buff stamp, campaign log row,
//    info popup — with the authored disk duration byte carried UNHARDCODED
//    through every surface, PARAMETERIZED over both rule twins (5e
//    '1_minute' / 2024 '10_minutes'); absent byte is LOUD and stamps honestly.
//  - charge validation: exhaustion refusal (zero spend + W13=A refusal row),
//    validate-first NaN/Infinity gate (loud, zero writes, no refusal row),
//    finite-coercion faces untouched, authored-max fallback, B5-13 no-fallback
//    refusal when the class row authors no charges, authored 0 honored (?? not
//    ||), buff dedup.
//  - law clock: re-activation replaces the stale clock with cancel ordered
//    BEFORE arm; a byte yielding no clock is LOUD and arms nothing (MA-1215).
//  - log-service failure never blocks activation.
// Downstream consumers of holyNimbusActive (auraDamageService, expirations,
// SavePromptModal, savePromptUtils) own their own suites, and the until:
// 'combat' drain matrix lives in expirationQueue.test.js — this file pins the
// handler only. The corrupt-bucket matrix keeps two representative faces
// (NaN-coercing + Infinity): the remaining corruptions ('abc'-like strings,
// objects, literal NaN) all coerce through the same Number() leg and hit the
// same single guard branch.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './holyNimbusHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import * as expirations from '../../../rules/effects/expirations.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// The handler arms the law clock — barrel mocked so pins read raw
// addExpiration args (the same lane discipline as windWalkHandler.test.js).
vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

const campaignName = 'TestCampaign';

// Sibling idiom: a single-entry class_levels matched by level — the handler
// resolves via find(cl => cl.level === playerStats.level).
function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 1,
    class: { class_levels: [{ level: 1, channel_divinity: 2 }] },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Holy Nimbus',
    // Disk-row fixture: 5e classes.json holy_nimbus authors '1_minute'
    // (row prose 'For 1 minute' + SRD), the 2024 twin stays '10_minutes'.
    // The handler stamps/voices the byte it is given.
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

describe('holyNimbusHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('toggle behavior', () => {
    it('deactivates when already active: removes the buff, clears the flag, cancels the elapsed-time clock (SF3 filter), returns the info popup', async () => {
      const armed = [
        { target: 'TestCleric', effects: [{ type: 'remove_active_buff', buffName: 'Holy Nimbus' }, { type: 'clear_runtime_value', creatureName: 'TestCleric', key: 'holyNimbusActive' }], expiryRounds: 10, until: 'combat' },
        { target: 'TestCleric', effects: [{ type: 'remove_active_buff', buffName: 'Other Feature' }], expiryRounds: 5 },
      ];
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'holyNimbusActive') return true;
        if (key === 'activeBuffs') return [
          { name: 'Other Buff', effect: 'other' },
          { name: 'Holy Nimbus', effect: 'sunlight_aura' },
        ];
        if (key === 'pendingExpirations') return armed;
        return null;
      });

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
      // A manual toggle-off cancels the clock too — only the nimbus entry is
      // filtered; the unrelated entry stays. A stale clock maturing later
      // could otherwise clear the flag mid a future RE-USE window.
      const clockWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
      expect(clockWrites).toHaveLength(1);
      expect(clockWrites[0][2]).toStrictEqual([armed[1]]);
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    it('absent duration byte is LOUD — buff stamped with NO duration, copy carries no invented time-words, NO clock armed', async () => {
      mockActive(2);
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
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
        // MA-1215 never-fabricate: an absent byte must not arm a clock either.
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleError.mockRestore();
      }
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

  // The authored disk byte must flow UNHARDCODED through every surface —
  // popup copy, buff stamp, log copy and the derived law clock. One
  // parameterized contract for both twins (the retired defect hardcoded
  // '10_minutes' regardless of the row).
  describe.each([
    { byte: '1_minute', phrase: '1 minute', rounds: 10 },     // 5e classes.json row
    { byte: '10_minutes', phrase: '10 minutes', rounds: 100 }, // 2024 twin row
  ])('activation carries the disk duration byte "$byte" through every surface', ({ byte, phrase, rounds }) => {
    it('spends a charge, sets the flag, stamps the buff, logs the use, arms the law clock, returns the info popup', async () => {
      mockActive(2);

      const result = await handle(makeAction({ duration: byte }), makePlayerStats(), campaignName, null);

      // Popup copy voices the byte's own time-words (never invented, never stale).
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Holy Nimbus');
      expect(result.payload.automationType).toBe('holy_nimbus');
      expect(result.payload.description).toBe(
        `Holy Nimbus activated! Aura of Protection is imbued with holy power for ${phrase}.`,
      );
      expect(result.payload.automation).toEqual(makeAction({ duration: byte }).automation);

      // Charge spend precedes the flag set.
      expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestCleric', 'channelDivinityCharges', 1, campaignName);
      expect(setRuntimeValue).toHaveBeenNthCalledWith(2, 'TestCleric', 'holyNimbusActive', true, campaignName);

      // Buff stamp carries the disk byte verbatim.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestCleric',
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ name: 'Holy Nimbus', effect: 'sunlight_aura', duration: byte, distance: '10_ft' }),
        ]),
        campaignName,
      );

      // Campaign log row (AGENTS.md: every automation logs its trigger).
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestCleric',
        abilityName: 'Holy Nimbus',
        description: `TestCleric activated Holy Nimbus. Aura of Protection gains holy power for ${phrase}.`,
      }));

      // Law clock DERIVED off the byte via clauseDurationClock; the effects
      // legs are the EXACT inverse of the two runtime stamps above.
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCleric',
        targetName: 'TestCleric',
        effects: [
          { type: 'remove_active_buff', buffName: 'Holy Nimbus' },
          { type: 'clear_runtime_value', creatureName: 'TestCleric', key: 'holyNimbusActive' },
        ],
        campaignName,
        rounds,
        until: 'combat',
      });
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

    // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
    // `Number()` coercion turns a non-numeric bucket into NaN, `NaN <= 0` is
    // FALSE — pre-fix the gate PASSED and the spend wrote NaN into the runtime
    // store. Validate-first: loud console.error, the exhaustion popup, ZERO
    // writes, no refusal-log row (a corrupt store is NOT a W13=A exhaustion
    // row). Two representative faces cover the single guard branch: a
    // NaN-coercing value and a non-finite number.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
      mockActive(corrupt);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Holy Nimbus',
            automationType: 'holy_nimbus',
            description: 'No Channel Divinity charges remaining.',
            automation: makeAction().automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[holyNimbusHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
          'TestCleric', corrupt,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string bucket still decrements by exactly one, silently', async () => {
      // The guard checks FINITENESS, not typeof — '2' coerces finite and must
      // ride the historical path exactly (no over-refusal).
      mockActive('2');
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestCleric', 'channelDivinityCharges', 1, campaignName);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('uses the authored class max when nothing is stored yet', async () => {
      mockActive(null);
      // Distinctive max (3, not the fixture default 2): proves the level-matched
      // class row's authored value flows through — a level-mismatched find()
      // would miss the row entirely (null branch → max 0 → refusal, no write).
      const stats = makePlayerStats({ class: { class_levels: [{ level: 1, channel_divinity: 3 }] } });

      await handle(makeAction(), stats, campaignName, null);

      expect(setRuntimeValue).toHaveBeenNthCalledWith(1, 'TestCleric', 'channelDivinityCharges', 2, campaignName);
    });

    it('refuses loudly with zero writes when the class row authors NO channel_divinity charges (B5-13 no-fallback — never fabricate)', async () => {
      // The retired `?? 2` default FABRICATED 2 Channel Divinity uses on any
      // row that authors none (5e Paladin L1-2: Channel Divinity arrives at 3rd
      // level). Absent authorship is a corrupt row, not a grant: loud
      // console.error + max 0 → the exhaustion gate refuses, zero writes.
      mockActive(null);
      const stats = makePlayerStats({ class: { class_levels: [{ level: 1 }] } });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction(), stats, campaignName, null);

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining('authors no channel_divinity charges'),
          'TestCleric', 1,
        );
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // max 0 rides the exhaustion gate → W13=A refusal row, zero spend.
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          automationType: 'holy_nimbus_refused',
          reason: 'no_channel_divinity_charges',
        }));
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('respects an AUTHORED channel_divinity: 0 (?? not ||) — refuses with zero writes, never fabricates a grant', async () => {
      // The `||` falsy quirk is FIXED: authored 0 is no longer absent → max 0 →
      // refusal (a `||` chain would fabricate a positive default and spend it).
      mockActive(null);
      const stats = makePlayerStats({ class: { class_levels: [{ level: 1, channel_divinity: 0 }] } });

      const result = await handle(makeAction(), stats, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=A (owner ruling 2026-11-30): table-visible refusal row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        automationType: 'holy_nimbus_refused',
        reason: 'no_channel_divinity_charges',
      }));
    });
  });

  describe('campaign log', () => {
    it('still returns the popup and completes activation when the log service fails', async () => {
      mockActive(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        addEntry.mockRejectedValueOnce(new Error('Log service down'));

        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          'Holy Nimbus activated! Aura of Protection is imbued with holy power for 1 minute.',
        );
        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'holyNimbusActive', true, campaignName);
        expect(consoleErrorSpy).toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  // Law clock derived off the disk byte + the SF3 cancel legs. (The
  // until:'combat' drain matrix is pinned in expirationQueue.test.js — not
  // re-tested here.)
  describe('elapsed-time clock', () => {
    it('re-activation replaces the stale clock with exactly one fresh arm, cancel ordered BEFORE arm', async () => {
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
      expect(expirations.addExpiration.mock.calls[0][0].rounds).toBe(10);
      // SF3 ordering law: reversed, the identity filter would strip the FRESH
      // clock (same legs as the stale one) and the buff would stand clockless.
      const cancelOrder = setRuntimeValue.mock.invocationCallOrder[
        setRuntimeValue.mock.calls.findIndex(c => c[1] === 'pendingExpirations')
      ];
      expect(cancelOrder).toBeLessThan(expirations.addExpiration.mock.invocationCallOrder[0]);
    });

    it('MA-1215: a duration byte yielding no law clock is LOUD and arms NO clock', async () => {
      mockActive(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handle(makeAction({ duration: '2_rounds' }), makePlayerStats(), campaignName, null);

        // clauseDurationClock only converts ≥1-minute authored text; a
        // sub-minute/indefinite byte gets no fabricated clock.
        expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('yields no law clock'));
        expect(expirations.addExpiration).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });
});