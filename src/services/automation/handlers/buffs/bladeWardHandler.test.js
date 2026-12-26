// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Blade Ward handler contract (G2 FACET 3, owner ruling D3=B-then-A 2026-11-29):
// the activation/deactivation toggle is PER-RULESET —
//   • 5e host (rules absent/'5e'): disk row '1 round'/concentration:false ⇒
//     ZERO concentration semantics — the handler arms the house next-turn
//     ender clock {rounds:2} with NO sweep marker (the clock IS the ender)
//     and stamps the authored non-concentrating '1 round' byte on the
//     self-source bane_penalty te.
//   • 2024 caster: disk row 'Concentration, up to 1 minute'/true ⇒ the te
//     keeps the 'concentration' stamp and the handler adds the {10,'combat'}
//     fix#32-Hex backstop clock (concentrationService stays the primary ender).
// Both clocks carry the FULL revert arm (buff + self-source te). Also pinned:
// replace-in-place te write (enemy-cast Bane rows are never matched), the
// drain-to-evict bucket DELETE on manual deactivation, action name/automation
// passthrough (nothing hardcoded), and the null-playerStats guard.
// Covered ELSEWHERE (not duplicated here): the armed clocks' parser derivation
// and drain/seam behavior → concentrationBackstopDrainMatrix.test.js (Blade
// Ward 5e class-1 no-seam doctrine + 2024 rounds:10 backstop, all-seam
// drains, maturity); d20 subtraction math → d20RollComputation.subtract-die.
// test.js; dispatch routing → triggerSpells.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// targetEffectsBucket.js stays REAL — the deactivation test pins its
// drain-to-evict DELETE lane, not a mock stand-in.
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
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

// ── Constants & Helpers ────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestHero';
// The only real Blade Ward automation row (public/data/2024/spells.json;
// the 5e disk has NO Blade Ward row — automation is null there).
const DISK_AUTOMATION = { type: 'blade_ward' };

const makePlayerStats = (overrides = {}) => ({ name: PLAYER_NAME, ...overrides });
const makeAction = (automation = DISK_AUTOMATION) => ({ name: 'Blade Ward', automation });
const setActive = () => buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
const setToggledOff = () => buffToggle.toggleBuff.mockReturnValue({ wasActive: true });

// Both clocks carry the full revert arm — the buff AND the self-source
// bane_penalty te (an enemy-cast Bane te carries a foreign source and is
// never matched).
const REVERT_ARMS = [
  { type: 'remove_active_buff', buffName: 'Blade Ward' },
  { type: 'remove_target_effect', effectKey: 'bane_penalty', source: PLAYER_NAME, target: PLAYER_NAME },
];

// ── Tests ──────────────────────────────────────────────────────

describe('bladeWardHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('activation (wasActive false)', () => {
    it('5e host (rules absent): arms the rounds:2 ender clock, writes a non-concentrating "1 round" te, logs, and returns the activation popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      const ps = makePlayerStats(); // rules absent ⇒ 5e host ('rules || 5e')
      const action = makeAction();

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      // The action's automation is spread wholesale and always stamped with
      // the blade_ward effect toggleBuff keys the buff row on.
      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        ps.name,
        action.name,
        { ...DISK_AUTOMATION, effect: 'blade_ward' },
        CAMPAIGN_NAME
      );
      // D3 5e leg: the clock IS the ender — rounds:2 is the house "until the
      // end of your next turn" idiom, a sub-minute class-1 clock with no
      // sweep marker (the exact-shape match pins the absence of `until`).
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: ps.name,
        targetName: ps.name,
        effects: REVERT_ARMS,
        campaignName: CAMPAIGN_NAME,
        rounds: 2,
      });
      // The te rides the authored non-concentrating '1 round' byte — the
      // pre-fix blanket 'concentration' stamp was FALSE for this disk row.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        expect.arrayContaining([
          expect.objectContaining({
            target: PLAYER_NAME,
            effect: 'bane_penalty',
            source: PLAYER_NAME,
            displayLabel: 'Blade Ward',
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
          automationType: 'blade_ward',
          description: 'Blade Ward activated — attackers subtract 1d4 from attack rolls against you',
          automation: action.automation,
        },
      });
    });

    it('2024 caster: arms the {rounds:10, until:"combat"} concentration backstop and stamps the te "concentration"', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();

      await handle(makeAction(), makePlayerStats({ rules: '2024' }), CAMPAIGN_NAME, null);

      // Disk 2024 'Concentration, up to 1 minute' ⇒ canonical parser
      // {10,'combat'} — BACKSTOP only (concentrationService.js:289 stays the
      // primary ender). Derivation + drain/seam behavior are pinned by
      // concentrationBackstopDrainMatrix.test.js; this leg pins only that the
      // handler passes the parsed clock through and keeps the te stamp.
      expect(expirations.addExpiration).toHaveBeenCalledWith(
        expect.objectContaining({ rounds: 10, until: 'combat', effects: REVERT_ARMS })
      );
      expect(runtimeState.setRuntimeValue.mock.calls.at(-1)[2][0]).toEqual(
        expect.objectContaining({ duration: 'concentration' })
      );
    });

    it('replaces the self-source bane_penalty in place — enemy-cast Bane and unrelated rows survive untouched', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([
        { target: PLAYER_NAME, effect: 'bane_penalty', source: PLAYER_NAME, displayLabel: 'stale' },
        { target: PLAYER_NAME, effect: 'bane_penalty', source: 'Goblin Warlock', displayLabel: 'Bane' },
        { target: 'Other', effect: 'bless_bonus', source: PLAYER_NAME },
      ]);
      setActive();

      await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      const written = runtimeState.setRuntimeValue.mock.calls.at(-1)[2];
      // Replace-in-place: no stacking — exactly one self-source bane_penalty,
      // refreshed to the fresh Blade Ward row; the foreign-source Bane and
      // the unrelated bless row are never matched and survive byte-identical.
      expect(written).toHaveLength(3);
      const own = written.filter(te => te.target === PLAYER_NAME && te.effect === 'bane_penalty' && te.source === PLAYER_NAME);
      expect(own).toHaveLength(1);
      expect(own[0]).toEqual(expect.objectContaining({ displayLabel: 'Blade Ward' }));
      expect(written).toContainEqual(expect.objectContaining({ source: 'Goblin Warlock', displayLabel: 'Bane' }));
      expect(written).toContainEqual(expect.objectContaining({ target: 'Other', effect: 'bless_bonus' }));
    });

    it('treats null or undefined storedEffects as empty when activating (fresh-campaign first cast)', async () => {
      setActive();
      for (const stored of [null, undefined]) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);
        // The absent bucket key reads as empty — exactly one fresh te row,
        // no crash and no spread of a non-array.
        expect(runtimeState.setRuntimeValue.mock.calls.at(-1)[2]).toEqual([
          expect.objectContaining({ target: PLAYER_NAME, effect: 'bane_penalty' }),
        ]);
      }
    });

    it('threads the action name and automation through the log and popup — nothing hardcoded', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([]);
      setActive();
      const automation = { type: 'custom_type', customField: 'customValue' };

      const result = await handle({ name: 'Custom Ward', automation }, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({ abilityName: 'Custom Ward' })
      );
      expect(result.payload).toEqual(expect.objectContaining({
        name: 'Custom Ward',
        automationType: 'custom_type',
        description: 'Custom Ward activated — attackers subtract 1d4 from attack rolls against you',
        automation,
      }));
    });
  });

  describe('deactivation (wasActive true)', () => {
    it('toggles the buff off, skips expiration, drain-to-evicts the emptied te bucket, and returns the expired popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue([
        { target: PLAYER_NAME, effect: 'bane_penalty', source: PLAYER_NAME, displayLabel: 'Blade Ward' },
      ]);
      setToggledOff();

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
        PLAYER_NAME,
        'Blade Ward',
        { ...DISK_AUTOMATION, effect: 'blade_ward' },
        CAMPAIGN_NAME
      );
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // The ward te was the only row — the bucket lane DELETEs the key
      // outright rather than persisting an emptied [] ghost (producer law),
      // and writes nothing through setRuntimeValue.
      expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN_NAME);
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Blade Ward',
          automationType: 'blade_ward',
          description: 'Blade Ward expired',
          automation: DISK_AUTOMATION,
        },
      });
    });

    it('writes nothing when no self-source bane_penalty matches (empty, foreign-source, null, undefined)', async () => {
      setToggledOff();
      for (const stored of [
        [],
        [{ target: PLAYER_NAME, effect: 'bane_penalty', source: 'Goblin Warlock' }],
        null,
        undefined,
      ]) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);
        // Nothing matched ⇒ the filter changed nothing ⇒ no bucket write and
        // no evict DELETE (a foreign-source Bane row must survive a re-cast).
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(runtimeState.deleteRuntimeKey).not.toHaveBeenCalled();
      }
    });
  });

  describe('guards', () => {
    it('returns a failure popup with zero side effects when playerStats is missing', async () => {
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
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });
});
