// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic contract tests for the Encouraging Song buff handler: pure async
// logic with all side-effecting dependencies (runtime store, log, combat context)
// mocked. Stable behaviour — no churn expected as the app evolves.
// NOTE (W13=A fleet pattern, fixed): the exhaustion refusal popups log exactly
// one `<feature-slug>_refused` campaign row (logFeatureRefusal, reason
// no_uses_remaining) alongside the popup — the census below pins the row fields;
// game-state writes stay zero on refusal, and the non-refusal legs still log nothing.
// 2026-12-24 trim: the NaN-GATE gate is pinned ONCE across both legs (the
// celestialRevelationHandler fence-S precedent) on two faces — 'abc' (the fleet's
// canonical NaN-coercion face) and Infinity (the face an isNaN-based guard would
// wrongly pass); the object/NaN-literal faces rode the identical Number()→NaN
// path and were dropped. Added the log-outage tolerance pin (fleet idiom) and
// single-row log censuses on the commit/skip legs.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve(undefined)),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatContext: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, confirmEncouragingSong, skipEncouragingSong } from './encouragingSongHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

const EXHAUSTED_DESCRIPTION =
  'Encouraging Song has been used and cannot be used again until a short or long rest.';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Bard',
    proficiency: 3,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Encouraging Song',
    automation: {
      type: 'heroic_inspiration_buff',
      usesMax: 1,
      ...automation,
    },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('encouragingSongHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── handle: target selection modal ─────────────────────────

  describe('handle: target selection modal', () => {
    it('returns the full modal payload: derived maxTargets plus normalized creature targets, consuming nothing pre-confirm', async () => {
      combatData.getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Bard' }, // missing type/hp → defaults filled
          { name: 'Ally2', type: 'player', currentHp: 10, maxHp: 20 },
          { name: 'Enemy1', type: 'creature', currentHp: 8, maxHp: 12 },
        ],
      });

      const action = makeAction();
      const ps = makePlayerStats();
      const result = await handle(action, ps, campaignName);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'encouragingSongTarget',
        payload: {
          action,
          playerStats: ps,
          campaignName,
          creatureTargets: [
            { name: 'Bard', type: 'player', currentHp: 0, maxHp: 0 },
            { name: 'Ally2', type: 'player', currentHp: 10, maxHp: 20 },
            { name: 'Enemy1', type: 'creature', currentHp: 8, maxHp: 12 },
          ],
          maxTargets: 3, // proficiency bonus
        },
      });
      // handle() must not consume resources or log before confirmation
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('returns an empty creature-target list for an empty creature list or missing combat context', async () => {
      combatData.getCombatContext.mockResolvedValue({ creatures: [] });

      let result = await handle(makeAction(), makePlayerStats(), campaignName);
      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets).toEqual([]);

      combatData.getCombatContext.mockResolvedValue(null);

      result = await handle(makeAction(), makePlayerStats(), campaignName);
      expect(result.type).toBe('modal');
      expect(result.payload.creatureTargets).toEqual([]);
    });
  });

  // ── uses gating and resource keys ──────────────────────────

  describe('uses gating and resource keys', () => {
    it.each([
      ['handle (before the modal opens)', (action, ps) => handle(action, ps, campaignName)],
      ['confirm (re-check at commit)', (action, ps) => confirmEncouragingSong(action, ps, campaignName, ['Ally1'])],
    ])('%s: with no uses remaining, returns the exhausted popup (no automationType key), writes nothing, and logs the fleet refusal row', async (_label, invoke) => {
      runtimeState.getRuntimeValue.mockReturnValue(0);

      const action = makeAction();
      const result = await invoke(action, makePlayerStats());

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Encouraging Song',
          description: EXHAUSTED_DESCRIPTION,
          automation: action.automation,
        },
      });
      // Zero-write census holds (no latch, no grant); the refusal now logs
      // exactly ONE fleet row — W13=A logFeatureRefusal, every player-facing
      // refusal leaves a log row (same no_uses_remaining token as the sibling
      // tracked-uses gates; why mirrors the popup's short-or-long-rest copy).
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(combatData.getCombatContext).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'encouraging_song_refused',
        reason: 'no_uses_remaining',
        characterName: 'Bard',
        abilityName: 'Encouraging Song',
        description: 'Encouraging Song refused: no uses remaining (recharges on a Short or Long Rest). Nothing spent.',
        timestamp: expect.any(Number),
      });
    });

    it('treats usesMax 0 as unlimited in handle (still reads the derived key, opens the modal, writes nothing)', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(0);
      combatData.getCombatContext.mockResolvedValue({ creatures: [] });

      const result = await handle(makeAction({ usesMax: 0 }), makePlayerStats(), campaignName);

      expect(result.type).toBe('modal');
      expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Bard', 'encouragingSongUses');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('skips the uses read and decrement in confirm when usesMax is 0, and phrases a single grant as "1 ally"', async () => {
      const result = await confirmEncouragingSong(
        makeAction({ usesMax: 0 }), makePlayerStats(), campaignName, ['Ally1']);

      expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
      // Only the inspiration grant — no uses latch written for an unlimited feature.
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['Ally1', 'hasInspiration', true, campaignName],
      ]);
      expect(result.payload.description).toBe(
        'Encouraging Song: Granted Heroic Inspiration to 1 ally (Ally1).');
    });

    it('routes a custom resourceKey through handle (read-only) and confirm (read + decrement)', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);
      combatData.getCombatContext.mockResolvedValue({ creatures: [] });

      const action = makeAction({ resourceKey: 'customSongUses' });
      const ps = makePlayerStats();

      await handle(action, ps, campaignName);
      expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Bard', 'customSongUses');
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();

      await confirmEncouragingSong(action, ps, campaignName, ['Ally1']);
      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['Bard', 'customSongUses', 0, campaignName],
        ['Ally1', 'hasInspiration', true, campaignName],
      ]);
    });
  });

  // ── NaN-GATE corrupt stored bucket (fixpass#842 FENCE B lanes 2-3) ──

  // Both legs share readEncouragingSongUses (ONE canonical guard shape per
  // file), so the gate is pinned ONCE across both legs — the
  // celestialRevelationHandler fence-S precedent. A corrupt stored bucket
  // coerces through Number(), `NaN <= 0` is FALSE — pre-fix the zero gate
  // PASSED and the confirm spend wrote NaN−1 (counter back to "full" =
  // infinite uses). TWO-operand guard (default leg = the automation-data
  // fallback auto.usesMax ?? 0, not provably finite): a PRESENT non-finite
  // bucket is refused — defect-naming popup, ZERO writes, NO refusal row
  // (developer guard — a corrupt store is NOT an exhaustion face).
  // Finiteness, not typeof/isNaN. The handle leg's guard is scoped to the
  // tracked-uses gate's domain (maxUses > 0) — the unlimited face is inert.
  // The unset baseline leg is pinned below. Two faces survive the 2026-12-24
  // trim: 'abc' is the fleet's canonical NaN-coercion face; Infinity is the
  // face an isNaN-based guard would WRONGLY pass (isNaN(Infinity) === false
  // → Infinity−1 = infinite uses). An object and a literal NaN ride the
  // IDENTICAL Number()→NaN path as 'abc' — zero extra branch coverage.
  const CORRUPT_FACES = [
    ['a non-numeric string', 'abc'],
    ['an infinite number', Infinity],
  ];

  const corruptRefusalPopup = (action) => ({
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: 'Encouraging Song',
      description: 'Encouraging Song could not be used — its stored encouragingSongUses counter is invalid. Nothing was spent.',
      automation: action.automation,
    },
  });

  it.each(CORRUPT_FACES)('corrupt bucket (%s): BOTH legs refuse before any spend — defect popup, loud console.error, zero writes, no refusal row', async (_label, stored) => {
    runtimeState.getRuntimeValue.mockReturnValue(stored);
    const action = makeAction();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const fromHandle = await handle(action, makePlayerStats(), campaignName);
      const fromConfirm = await confirmEncouragingSong(action, makePlayerStats(), campaignName, ['Ally1']);

      for (const result of [fromHandle, fromConfirm]) {
        expect(result).toEqual(corruptRefusalPopup(action));
      }
      // One loud console.error per leg, naming the defect and the bucket.
      expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[encouragingSongHandler] Refusing Encouraging Song uses gate — stored encouragingSongUses is not a finite number:',
        'Bard',
        stored,
      );
      // Fail-closed whole-commit refusal on both legs: no uses spend, no
      // hasInspiration latches, combat never consulted, no log row.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(combatData.getCombatContext).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('confirm: an unset bucket keeps the rules-true maxUses baseline (?? default → spends to 0, grants)', async () => {
    runtimeState.getRuntimeValue.mockReturnValue(null);

    const result = await confirmEncouragingSong(makeAction(), makePlayerStats(), campaignName, ['Ally1']);

    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Bard', 'encouragingSongUses', 0, campaignName],
      ['Ally1', 'hasInspiration', true, campaignName],
    ]);
    expect(result.payload.description).toBe(
      'Encouraging Song: Granted Heroic Inspiration to 1 ally (Ally1).');
  });

  // ── confirmEncouragingSong ─────────────────────────────────

  describe('confirmEncouragingSong', () => {
    it('decrements uses, grants inspiration in target order, returns the full popup, and logs the exact entry', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);

      const action = makeAction();
      const result = await confirmEncouragingSong(action, makePlayerStats(), campaignName, ['Ally1', 'Ally2']);

      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['Bard', 'encouragingSongUses', 0, campaignName],
        ['Ally1', 'hasInspiration', true, campaignName],
        ['Ally2', 'hasInspiration', true, campaignName],
      ]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Encouraging Song',
          automationType: 'heroic_inspiration_buff',
          description: 'Encouraging Song: Granted Heroic Inspiration to 2 allies (Ally1, Ally2).',
          automation: action.automation,
        },
      });
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Encouraging Song',
        description: 'Bard used Encouraging Song to grant Heroic Inspiration to 2 allies: Ally1, Ally2.',
        timestamp: expect.any(Number),
      });
    });

    it('caps grants at proficiency bonus: first three targets latched, later ones untouched', async () => {
      runtimeState.getRuntimeValue.mockReturnValue(1);

      const result = await confirmEncouragingSong(
        makeAction(), makePlayerStats(), campaignName, ['Ally1', 'Ally2', 'Ally3', 'Ally4', 'Ally5']);

      expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
        ['Bard', 'encouragingSongUses', 0, campaignName],
        ['Ally1', 'hasInspiration', true, campaignName],
        ['Ally2', 'hasInspiration', true, campaignName],
        ['Ally3', 'hasInspiration', true, campaignName],
      ]);
      expect(result.payload.description).toBe(
        'Encouraging Song: Granted Heroic Inspiration to 3 allies (Ally1, Ally2, Ally3).');
    });

    it.each([
      ['empty array', []],
      ['undefined', undefined],
    ])('a confirm with %s selected targets spends nothing and grants nothing', async (_label, selected) => {
      runtimeState.getRuntimeValue.mockReturnValue(1);

      const result = await confirmEncouragingSong(makeAction(), makePlayerStats(), campaignName, selected);

      // Owner ruling 2026-12-17: the uses latch stamps ONLY on a non-empty
      // target slice (FT-046 idiom) — a zero-target confirm is free. The
      // confirm event still logs its ability_use row (sibling
      // confirmBolsteringPerformance logs unconditionally with the
      // 'no targets selected' tail); the write census proves nothing spent.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Encouraging Song',
        description: 'Bard used Encouraging Song to grant Heroic Inspiration to 0 allies: no targets selected.',
        timestamp: expect.any(Number),
      });
      expect(result.payload.description).toBe(
        'Encouraging Song: Granted Heroic Inspiration to 0 allies (no targets selected).');
    });

    it('a rejected log row never breaks the commit — the spend, the grants, and the popup still complete', async () => {
      // Fleet idiom (log-outage tolerance): the confirm leg's addEntry().catch
      // swallows a log failure so a dead log service cannot roll back a spent
      // use or an un-granted inspiration — the failure lands in console.error.
      runtimeState.getRuntimeValue.mockReturnValue(1);
      logService.addEntry.mockRejectedValue(new Error('log down'));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await confirmEncouragingSong(makeAction(), makePlayerStats(), campaignName, ['Ally1']);

        expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
          ['Bard', 'encouragingSongUses', 0, campaignName],
          ['Ally1', 'hasInspiration', true, campaignName],
        ]);
        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe(
          'Encouraging Song: Granted Heroic Inspiration to 1 ally (Ally1).');
        expect(consoleErrorSpy).toHaveBeenCalledWith('[encouragingSongHandler] Error:', expect.any(Error));
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  // ── skipEncouragingSong ────────────────────────────────────

  describe('skipEncouragingSong', () => {
    it('logs the skip with the exact entry, returns the full info popup, and consumes nothing', async () => {
      const action = makeAction();

      const result = await skipEncouragingSong(action, makePlayerStats(), campaignName);

      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Encouraging Song',
        description: 'Bard skipped using Encouraging Song.',
        timestamp: expect.any(Number),
      });
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Encouraging Song',
          automationType: 'heroic_inspiration_buff',
          description: 'Encouraging Song: No allies selected.',
          automation: action.automation,
        },
      });
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });
});
