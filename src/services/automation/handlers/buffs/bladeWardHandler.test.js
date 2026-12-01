// @maintained-by-ai 2026-10-15
// Blade Ward handler contract: activation/deactivation toggle, bane_penalty
// targetEffect registration (replace-in-place vs push), expiration, log,
// popup passthrough, and null/empty guards. Fully mocked and deterministic.
// G2 FACET 3 (owner ruling D3=B-then-A 2026-11-29): the lane is PER-RULESET —
// 5e disk row '1 round'/concentration:false ⇒ zero concentration writes, the
// clock IS the ender (house next-turn idiom rounds:2, class 1 NO marker);
// 2024 row 'Concentration, up to 1 minute'/true ⇒ concentration as today +
// {10,'combat'} fix#32-Hex backstop. The d20 subtraction math lives in
// d20RollComputation.subtract-die.test.js; dispatch routing in
// triggerSpells.test.js — none cover this lane.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // G2 drain-matrix legs drive the REAL clearExpirationEffects merged-write lane.
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './bladeWardHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
// G2 drain-matrix legs drive the REAL queue predicates (module unmocked here).
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';

// ── Constants & Helpers ────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestHero';

function makePlayerStats(overrides = {}) {
  return { name: PLAYER_NAME, ...overrides };
}

function makeAction(automation = {}) {
  return {
    name: 'Blade Ward',
    automation: { type: 'buff', ...automation },
  };
}

function setActive() {
  buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
}

function setToggledOff() {
  buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
}

// ── Tests ──────────────────────────────────────────────────────

describe('bladeWardHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('activation (wasActive false)', () => {
    it('toggles the buff, registers expiration, creates targetEffect, logs, and returns activation popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      const ps = makePlayerStats(); // rules absent ⇒ 5e host (rulesFactory.js:27 default)
      const action = makeAction({ duration: '1 minute' });

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        ps.name,
        action.name,
        { type: 'buff', duration: '1 minute', effect: 'blade_ward' },
        CAMPAIGN_NAME
      );
      // D3 (5e leg): the hold entry becomes the authored-'1 round' clock as
      // ENDER — house next-turn idiom rounds:2, class 1 (NO sweep marker), and
      // the FULL revert arm (buff + self-source bane_penalty te; an enemy-cast
      // Bane te carries a foreign source and is never matched).
      expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: ps.name, targetName: ps.name, effects: [
        { type: 'remove_active_buff', buffName: action.name },
        { type: 'remove_target_effect', effectKey: 'bane_penalty', source: ps.name, target: ps.name },
      ], campaignName: CAMPAIGN_NAME, rounds: 2 });
      expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.arrayContaining([
          expect.objectContaining({
            target: PLAYER_NAME,
            effect: 'bane_penalty',
            source: PLAYER_NAME,
            displayLabel: 'Blade Ward',
            // D3: 5e row is concentration FALSE — the te reflects the authored
            // '1 round' non-concentrating byte, no concentration flag.
            duration: '1 round',
          }),
        ]),
        CAMPAIGN_NAME,
        true
      );
      expect(runtimeState.setRuntimeValue.mock.calls.at(-1)[2][0]).not.toHaveProperty('concentration');
      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({
          type: 'automation',
          characterName: PLAYER_NAME,
          abilityName: 'Blade Ward',
          description: 'Blade Ward activated — attackers subtract 1d4 from attack rolls against you',
        })
      );
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Blade Ward',
          automationType: 'buff',
          description: 'Blade Ward activated — attackers subtract 1d4 from attack rolls against you',
          automation: action.automation,
        },
      });
    });

    it('replaces an existing bane_penalty from the same source in place, preserving unrelated effects', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([
        { target: PLAYER_NAME, effect: 'bane_penalty', source: PLAYER_NAME, displayLabel: 'stale' },
        { target: 'Other', effect: 'bless_bonus', source: PLAYER_NAME },
      ]);
      setActive();

      await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      const written = runtimeState.setRuntimeValue.mock.calls.at(-1)[2];
      // Replace-in-place: no stacking — exactly one bane_penalty for this source, list length unchanged.
      expect(written).toHaveLength(2);
      const own = written.filter(te => te.target === PLAYER_NAME && te.effect === 'bane_penalty' && te.source === PLAYER_NAME);
      expect(own).toHaveLength(1);
      // D3: rules-absent host defaults 5e ⇒ the authored non-concentrating
      // '1 round' byte, NOT the old blanket 'concentration' stamp.
      expect(own[0]).toEqual(expect.objectContaining({ displayLabel: 'Blade Ward', duration: '1 round' }));
      expect(written).toContainEqual(expect.objectContaining({ target: 'Other', effect: 'bless_bonus' }));
    });

    it('D3 5e caster: ZERO concentration semantics — rounds:2 ender clock, class-1 no marker at any seam, matures at +2', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      await handle(makeAction(), makePlayerStats({ rules: '5e' }), CAMPAIGN_NAME, null);

      const args = expirations.addExpiration.mock.calls[0][0];
      expect(args.rounds).toBe(2);
      expect(args).not.toHaveProperty('until'); // class 1: sub-minute, NO sweep marker
      // 5e: no concentration flag anywhere in the te write (zero concentration
      // writes — the pre-fix stamp was the data defect).
      const te = runtimeState.setRuntimeValue.mock.calls.at(-1)[2][0];
      expect(te).not.toHaveProperty('concentration');
      expect(te.duration).toBe('1 round');
      // Drain matrix: class-1 rows drain at NO sweep seam; maturity (+2, the
      // house 'until the end of your next turn' idiom) is the determinate clearer.
      const row = { target: PLAYER_NAME, effects: args.effects, appliedRound: 7, expiryRounds: 2, expireOnCreatureName: null };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(false);
      expect(processExpirationList([row], 8, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(processExpirationList([row], 9, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
      spy.mockRestore();
    });

    it('D3 2024 caster: concentration kept (te stamp as today) + {10,combat} backstop that drains at all three seams', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      await handle(makeAction(), makePlayerStats({ rules: '2024' }), CAMPAIGN_NAME, null);

      // Disk 2024 spells.json 'Concentration, up to 1 minute' c:true ⇒ canonical
      // parser {10,'combat'} — BACKSTOP only (concentrationService.js:289 stays
      // the primary ender); the arm clears buff AND self-source te on maturity.
      const args = expirations.addExpiration.mock.calls[0][0];
      expect(args).toEqual(expect.objectContaining({ rounds: 10, until: 'combat', effects: [
        { type: 'remove_active_buff', buffName: 'Blade Ward' },
        { type: 'remove_target_effect', effectKey: 'bane_penalty', source: PLAYER_NAME, target: PLAYER_NAME },
      ] }));
      const te = runtimeState.setRuntimeValue.mock.calls.at(-1)[2][0];
      expect(te.duration).toBe('concentration');
      const row = { target: PLAYER_NAME, effects: args.effects, appliedRound: 7, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 16, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(processExpirationList([row], 17, PLAYER_NAME, CAMPAIGN_NAME, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
      spy.mockRestore();
    });

    it('treats null or undefined storedEffects as empty when activating', async () => {
      setActive();
      for (const stored of [null, undefined]) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
          'campaign',
          'targetEffects',
          expect.arrayContaining([
            expect.objectContaining({ target: PLAYER_NAME, effect: 'bane_penalty' }),
          ]),
          CAMPAIGN_NAME,
          true
        );
      }
    });

    it('threads the action name through the log abilityName and both popup descriptions', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      const action = { ...makeAction(), name: 'Custom Blade Ward' };

      setActive();
      const on = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);
      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({ abilityName: 'Custom Blade Ward' })
      );
      expect(on.payload.description).toBe('Custom Blade Ward activated — attackers subtract 1d4 from attack rolls against you');

      setToggledOff();
      runtimeState.getRuntimeValue.mockReturnValue([
        { target: PLAYER_NAME, effect: 'bane_penalty', source: PLAYER_NAME },
      ]);
      const off = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);
      expect(off.payload.description).toBe('Custom Blade Ward expired');
    });

    it('passes automation.type to popup automationType and the full automation object through the popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      const action = { name: 'Blade Ward', automation: { type: 'custom_type', customField: 'customValue' } };
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.automationType).toBe('custom_type');
      expect(result.payload.automation).toEqual({ type: 'custom_type', customField: 'customValue' });
    });
  });

  describe('deactivation (wasActive true)', () => {
    it('toggles the buff, skips expiration, removes the targetEffect, and returns expired popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([
        { target: PLAYER_NAME, effect: 'bane_penalty', source: PLAYER_NAME, displayLabel: 'Blade Ward' },
      ]);
      setToggledOff();

      const ps = makePlayerStats();
      const action = makeAction();

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        ps.name,
        action.name,
        { type: 'buff', effect: 'blade_ward' },
        CAMPAIGN_NAME
      );
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // The ward te was the only row — drain-to-evict DELETEs the bucket.
      expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        CAMPAIGN_NAME
      );
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Blade Ward',
          automationType: 'buff',
          description: 'Blade Ward expired',
          automation: action.automation,
        },
      });
    });

    it('does not write targetEffects when no matching bane_penalty exists (empty, non-matching, null, undefined)', async () => {
      setToggledOff();
      for (const stored of [
        [],
        [{ target: 'Other', effect: 'bless_bonus', source: PLAYER_NAME }],
        null,
        undefined,
      ]) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      }
    });
  });

  describe('edge cases', () => {
    it('spreads an empty automation object but always stamps effect: blade_ward for toggleBuff', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      const action = { name: 'Blade Ward', automation: {} };
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        makePlayerStats().name,
        action.name,
        { effect: 'blade_ward' },
        CAMPAIGN_NAME
      );
      expect(result.payload.description).toContain('activated');
    });

    it('returns a failure popup with no side effects when playerStats is missing', async () => {
      const result = await handle(makeAction(), null, CAMPAIGN_NAME, null);

      expect(result).toEqual(expect.objectContaining({
        type: 'popup',
        payload: expect.objectContaining({
          type: 'automation_info',
          name: 'Blade Ward',
          description: 'Failed to execute Blade Ward',
        }),
      }));
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });
});
