// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// Longstrider handler: pure, fully-mocked automation handler. Tests pin exact popup
// payloads, activeBuffs stamps, expiration payloads, and campaign log entries
// (AGENTS.md requires logging on every automation). Deterministic contract — no churn.
// Scope note: sweep-class drain behavior (600/'rest' class×seam matrix) is canonically
// owned by rules/effects/expirationQueue.test.js + concentrationBackstopDrainMatrix.
// test.js — this file pins only the handler's exact armed-row args, not the queue
// semantics of the class it derives.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(() => 5),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, applyLongstrider } from './longstriderHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as rangeValidation from '../../../rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logPoster from '../../../ui/logService.js';

// ── Constants & Helpers ──────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

function makePlayerStats(overrides = {}) {
  return {
    name: PLAYER_NAME,
    speed: 30,
    ...overrides,
  };
}

function makeAction(overrides = {}) {
  return {
    name: 'Longstrider',
    spell: {
      name: 'Longstrider',
      range: 'Touch',
      duration: '1 hour',
      ...overrides.spell,
    },
    ...overrides,
  };
}

function makeCombatContext(creatureNames = []) {
  return {
    creatures: creatureNames.map((name) => ({ name })),
  };
}

function buffWriteCalls() {
  return runtimeState.setRuntimeValue.mock.calls.filter((call) => call[1] === 'activeBuffs');
}

// ── Tests ────────────────────────────────────────────────────────

describe('longstriderHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle', () => {
    // Disk-default row ('Touch'/'1 hour') + override row ('30 feet'/'10
    // minutes'): the picker carries the row's authored range/duration VERBATIM
    // through rangeToFeet — the handler authors no range of its own (the
    // retired `|| 'Touch'` tail is deleted; corrupt rows refuse loudly below).
    it.each([
      { label: 'disk-default row', spell: { range: 'Touch', duration: '1 hour' }, rangeFt: 5 },
      { label: 'override row', spell: { range: '30 feet', duration: '10 minutes' }, rangeFt: 30, once: true },
    ])('returns the full longstrider_target_selection popup for a combat context ($label)', async ({ spell, rangeFt, once }) => {
      damageUtils.getCombatContext.mockResolvedValue(makeCombatContext(['Ally1', 'Ally2', PLAYER_NAME]));
      if (once) rangeValidation.rangeToFeet.mockReturnValueOnce(rangeFt);

      const result = await handle(makeAction({ spell }), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith(spell.range);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'longstrider_target_selection',
          name: 'Longstrider',
          creatureTargets: ['Ally1', 'Ally2', PLAYER_NAME],
          range: spell.range,
          rangeFt,
          duration: spell.duration,
          attackerPos: null,
        },
      });
    });

    it('returns automation_info popup when no combat context', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Longstrider',
          description: 'No combat context found. Cannot apply Longstrider.',
        },
      });
    });

    // Class A #1078 → S98/#1163 (FLIPPED pin — the retired `|| '1 hour'` tail
    // fabricated the duration for exactly these rows): a duration-less row
    // refuses LOUD with the honest popup (NO spend claim — POST-spend site:
    // the W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine); the picker never carries a fabricated
    // duration. Strongest form: addEntry NOT called. One row suffices: an
    // absent spell object coerces to {} at the `action.spell || {}` gate —
    // the identical path (the absent-shape face is pinned on the apply side).
    it('refuses with zero writes when the spell row carries no duration', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'Longstrider', spell: {} };
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Longstrider',
          description: "Longstrider refused: the spell row's duration could not be resolved — zero writes.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[longstriderHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the refusal popup + loud console.error (the
    // disk rows author 'Touch' on BOTH rulesets, so this face only ever fired
    // on corrupt rows). Class C W13-A alignment (owner ruling 2026-12-29):
    // developer data-hole guard — console-only, NO longstrider_refused row
    // (the 'range_missing' machine token retired with the row). Healthy
    // control: the picker tests above pin the authored range riding verbatim.
    it('refuses with zero writes when the spell row carries no range', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'Longstrider', spell: { duration: '1 hour' } };
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Longstrider',
          description: "Longstrider refused: the spell row's range could not be resolved. Nothing spent.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[longstriderHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
      // refusal row — console-only, NO longstrider_refused row (owner ruling
      // 2026-12-29; the 'range_missing' machine token retired with the row).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('includes attackerPos resolved from mapName', async () => {
      damageUtils.getCombatContext.mockResolvedValue(makeCombatContext(['Ally1']));
      targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map');

      expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        'test-map',
        PLAYER_NAME
      );
      expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
    });
  });

  describe('applyLongstrider', () => {
    // Full-contract test: a null activeBuffs store exercises the `|| []`
    // uninitialized coercion, and the '10 minutes' spell duration proves the
    // stamp carries the row's duration verbatim (never a hardcoded default —
    // the retired `|| '1 hour'` tail is deleted). The healthy `[]` path with
    // the disk-default '1 hour' stamp is pinned by the mixed-list test below.
    it('stamps speed_boost from a null store carrying the spell duration verbatim, arms the 600/\'rest\' expiration, logs, and returns the exact info popup', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(null);

      const action = makeAction({ spell: { duration: '10 minutes' } });
      const result = await applyLongstrider(action, makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

      // Exact full-array write: the null guard produced a fresh array.
      expect(buffWriteCalls()).toEqual([
        ['Ally1', 'activeBuffs', [
          {
            name: 'Longstrider',
            effect: 'speed_boost',
            speedBonus: 10,
            duration: '10 minutes',
            sourceCharacter: PLAYER_NAME,
          },
        ], CAMPAIGN_NAME],
      ]);

      // LANE G1 (owner ruling D4=A 2026-11-29): disk '1 hour' c:false ⇒ the armed
      // row is a FINITE 600-round clock with the DERIVED until:'rest' class (a short
      // or long rest sweeps the +10-ft buff early, an initiative roll never does; or
      // the count matures — whichever seam hits first). Pre-fix: a no-rounds/no-until
      // ghost hold — the speed boost stood forever. This file pins only the handler's
      // exact armed-row args; the 600/'rest' class×seam drain matrix is canonically
      // owned by rules/effects/expirationQueue.test.js and
      // concentrationBackstopDrainMatrix.test.js.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: 'Ally1',
        effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'Longstrider',
        description: `${PLAYER_NAME} cast Longstrider on Ally1. Speed increased by 10 feet.`,
      });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Longstrider',
          description: 'Ally1 gained +10 feet speed from Longstrider.',
        },
      });
    });

    it('mixed list: skips target with existing Longstrider, stamps, expires, and logs every target', async () => {
      runtimeState.getRuntimeValue.mockImplementation((targetName, key) => {
        if (key === 'activeBuffs' && targetName === 'Ally1') {
          return [{ name: 'Longstrider', effect: 'speed_boost', speedBonus: 10 }];
        }
        return [];
      });

      const action = makeAction({ name: 'MyCustomLongstrider' });
      const result = await applyLongstrider(action, makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1', 'Ally2']);

      // No write for the skipped target; exact stamp for the fresh one.
      const writes = buffWriteCalls();
      expect(writes).toHaveLength(1);
      expect(writes[0]).toEqual(['Ally2', 'activeBuffs', [
        {
          name: 'Longstrider',
          effect: 'speed_boost',
          speedBonus: 10,
          duration: '1 hour',
          sourceCharacter: PLAYER_NAME,
        },
      ], CAMPAIGN_NAME]);

      // Expiration and log fire for every target, even the skipped one.
      expect(expirations.addExpiration).toHaveBeenCalledTimes(2);
      expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Ally1' }));
      expect(expirations.addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: 'Ally2' }));
      expect(logPoster.addEntry).toHaveBeenCalledTimes(2);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'MyCustomLongstrider',
          description: 'Ally1, Ally2 gained +10 feet speed from MyCustomLongstrider.',
        },
      });
    });

    it('returns null and causes no side effects for empty, null, undefined, or non-array target list', async () => {
      const action = makeAction();
      for (const targets of [[], null, undefined, 'Ally1']) {
        expect(await applyLongstrider(action, makePlayerStats(), CAMPAIGN_NAME, null, targets)).toBeNull();
      }

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
    });

    // Class A #1078 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired
    // `|| '1 hour'` tail launders the fabrication into the buff row).
    it('refuses with zero writes when the spell row carries no duration', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyLongstrider({ name: 'Longstrider' }, makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

      expect(result.payload.description).toBe("Longstrider refused: the spell row's duration could not be resolved — zero writes.");
      expect(errSpy).toHaveBeenCalledWith(
        '[longstriderHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        undefined,
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays BEFORE applyFn): the false
      // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
      // refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });
});

// ─── S73 clock-replace-on-stamp (fixpass #1139 — owner ruling 2026-12-22 #4→(a)) ───
// The skip-if-exists lingering-clock hazard: the buff is consumed EARLY (manual
// removal) and its clock entry rides on in the caster's store; a re-cast arms a
// SECOND clock and the older one matures first — stripping the fresh buff. The
// fix: drop the (buff, target) entry BEFORE arming (the foresight re-grant-
// hygiene shape). This lane arms its clock on EVERY cast (the buff stamp is the
// skip-if-exists face), so the drop rides the arm unconditionally — one live
// clock per (buff, target) at all times, never a stacked twin (the
// tricksterBlessingClock 6.6(2) doctrine). Ruling pins: re-grant after early
// consumption → exactly ONE live clock; FULL duration (600/'rest'); foreign
// (other buff name) AND sibling-target clocks survive byte-identical; no
// lingering entry ⇒ zero-write no-op (idempotent).
describe('longstriderHandler S73 clock-replace-on-stamp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-grant after early consumption: the lingering (buff, target) clock is dropped BEFORE the fresh arm — ONE live clock, sibling-target + foreign-buff clocks survive byte-identical', async () => {
    // Early-consumed state: the buff row is GONE (manual removal), but the
    // first cast's clock still rides the caster's pendingExpirations.
    const OLD_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
    const SIBLING_CLOCK = { target: 'Ally2', effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 2, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
    const FOREIGN_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Bless' }], appliedRound: 1, expiryRounds: 100, until: 'combat', expireOnCreatureName: null };
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'pendingExpirations' && name === PLAYER_NAME) return [OLD_CLOCK, SIBLING_CLOCK, FOREIGN_CLOCK];
      return []; // fresh grant — the buff was consumed early
    });

    await applyLongstrider(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

    // The drop leg: OLD_CLOCK gone (same buff + same target); the sibling
    // target's live clock and the foreign buff-name clock survive
    // byte-identical in ONE kept-list write on the caster store.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      PLAYER_NAME, 'pendingExpirations', [SIBLING_CLOCK, FOREIGN_CLOCK], CAMPAIGN_NAME);
    // The fresh arm: exactly ONE addExpiration carrying the FULL duration
    // (owner law: '1 hour' ⇒ 600 rounds + 'rest' ladder class).
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: PLAYER_NAME,
      targetName: 'Ally1',
      effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }],
      campaignName: CAMPAIGN_NAME,
      rounds: 600,
      until: 'rest',
    });
  });

  it('buff ALIVE re-cast (per-cast arm lane): the live clock is re-anchored via drop-then-arm — still exactly ONE clock, no buff rewrite, never a stacked twin', async () => {
    const LIVE_CLOCK = { target: 'Ally1', effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 1, expiryRounds: 600, until: 'rest', expireOnCreatureName: null };
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'pendingExpirations' && name === PLAYER_NAME) return [LIVE_CLOCK];
      if (key === 'activeBuffs' && name === 'Ally1') return [{ name: 'Longstrider', effect: 'speed_boost', speedBonus: 10 }];
      return [];
    });

    await applyLongstrider(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

    // The old clock is dropped (kept list empty) and the fresh one arms —
    // ONE clock survives the re-cast, anchored at the fresh arm.
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      PLAYER_NAME, 'pendingExpirations', [], CAMPAIGN_NAME);
    expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    // The skip-if-exists buff face is untouched: no buff rewrite.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Ally1', 'activeBuffs', expect.any(Array), CAMPAIGN_NAME);
  });

  it('no lingering entry ⇒ the drop leg is a zero-write no-op and the arm proceeds (idempotent)', async () => {
    for (const stored of [[], null, undefined]) {
      vi.clearAllMocks();
      runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'pendingExpirations' && name === PLAYER_NAME) return stored;
        return [];
      });

      await applyLongstrider(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null, ['Ally1']);

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        PLAYER_NAME, 'pendingExpirations', expect.any(Array), CAMPAIGN_NAME);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    }
  });
});
