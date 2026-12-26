// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Contract suite for aidHandler (handle popup + applyAid writes). Pins popup
// payload shape, per-target runtime-store writes, buff composition (append /
// dedupe / authored duration), expiration DELEGATION (finite rounds + derived
// sweep class), hp_change log payloads, the SP-127 upcast-slot lane, and the
// Class A validate-first refusals (missing expression / non-positive amount /
// missing slot / missing duration — never fabricated).
// Drain/maturity semantics are owned by expirationQueue.test.js; the
// remove_aid_buff revert leg by clearAllExpirationEffects_additional.test.js;
// the paid-slot stamp into applyAidEffect by
// useSpellMetamagicFlow.sp127-aid-upcast-slot.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

// Mocked to keep mapsService out of the module graph (rangeCheck.js imports
// it); the double mirrors the real parser for the range strings used here.
vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn((r) => {
    if (typeof r === 'number') return r;
    const m = String(r).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 30;
  }),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyAid } from './aidHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'TestMap';
const DISK_EXPR = '5 + ((spellSlotLevel - 2) * 5)';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCleric',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Wisdom', bonus: 2 }],
    ...overrides,
  };
}

// Neutral honest row: the default fixture authors BOTH disk fields the disk aid
// rows carry (duration '8 hours', hpMaxIncreaseExpression) in BOTH rulesets, so
// the Class A refusals are exercised by corrupt fixtures below — never by an
// accidental duration-less/expression-less default that the retired
// `|| '8 hours'` / `|| '5'` fabrication tails used to launder.
function makeAction(automation = {}, spell = {}) {
  return {
    name: 'Aid',
    automation: { type: 'aid', ...automation },
    spell: {
      level: 2,
      duration: '8 hours',
      automation: { hpMaxIncreaseExpression: DISK_EXPR },
      ...spell,
    },
    spellSlotLevel: 2,
  };
}

function makeCombatContext(creatures) {
  return { creatures };
}

// ── Tests ──────────────────────────────────────────────────────

describe('aidHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    evaluateAutoExpression.mockReturnValue(5);
  });

  // ── handle ──────────────────────────────────────────────────

  describe('handle', () => {
    it('returns automation_info popup when no combat context', async () => {
      getCombatContext.mockResolvedValue(null);

      const result = await handle(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No combat context found');
      expect(addExpiration).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns aid_target_selection popup with creature list', async () => {
      getCombatContext.mockResolvedValue(
        makeCombatContext([
          { name: 'TestCleric', type: 'player' },
          { name: 'Ally1', type: 'player' },
          { name: 'Ally2', type: 'monster' },
        ]),
      );

      const result = await handle(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('aid_target_selection');
      expect(result.payload.creatureTargets).toEqual(['TestCleric', 'Ally1', 'Ally2']);
      expect(result.payload.name).toBe('Aid');
      expect(result.payload.maxTargets).toBe(3);
      expect(result.payload.duration).toBe('8 hours');
      // No resolver positions ⇒ the field is null, not undefined.
      expect(result.payload.attackerPos).toBeNull();
    });

    it('resolves range from automation, spell, or default 30 feet', async () => {
      getCombatContext.mockResolvedValue(
        makeCombatContext([{ name: 'Ally', type: 'player' }]),
      );

      let result = await handle(
        makeAction({ range: '90 feet' }),
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.range).toBe('90 feet');
      expect(result.payload.rangeFt).toBe(90);

      result = await handle(
        makeAction({}, { range: '60 feet' }),
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.range).toBe('60 feet');
      expect(result.payload.rangeFt).toBe(60);

      result = await handle(
        makeAction({}, {}),
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.range).toBe('30 feet');
      expect(result.payload.rangeFt).toBe(30);
    });

    it('includes attackerPos resolved for the caster on the given map', async () => {
      getCombatContext.mockResolvedValue(
        makeCombatContext([{ name: 'Ally', type: 'player' }]),
      );
      resolveMapPositions.mockResolvedValue({ attackerPos: { x: 1, y: 2 } });

      const result = await handle(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
      );

      expect(resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestCleric');
      expect(result.payload.attackerPos).toEqual({ x: 1, y: 2 });
    });

    it('computes hpIncrease from the disk expression: custom expression at the base slot, the paid slot (SP-127), then the spell level', async () => {
      getCombatContext.mockResolvedValue(
        makeCombatContext([{ name: 'Ally', type: 'player' }]),
      );

      // Custom expression on spell.automation wins, evaluated at the base slot.
      evaluateAutoExpression.mockReturnValue(10);
      let result = await handle(
        {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 2, duration: '8 hours', automation: { hpMaxIncreaseExpression: '2d6+3' } },
        },
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.hpIncrease).toBe(10);
      expect(evaluateAutoExpression).toHaveBeenCalledWith(
        '2d6+3',
        expect.anything(),
        expect.anything(),
        expect.anything(),
        2,
      );

      // The disk expression evaluated at the PAID slot (SP-127).
      evaluateAutoExpression.mockReturnValue(7);
      result = await handle(
        {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 2, duration: '8 hours', automation: { hpMaxIncreaseExpression: DISK_EXPR } },
          spellSlotLevel: 4,
        },
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.hpIncrease).toBe(7);
      expect(evaluateAutoExpression).toHaveBeenCalledWith(
        DISK_EXPR,
        expect.anything(),
        expect.anything(),
        expect.anything(),
        4,
      );

      // No paid slot ⇒ the spell's own level.
      evaluateAutoExpression.mockReturnValue(5);
      result = await handle(
        {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 3, duration: '8 hours', automation: { hpMaxIncreaseExpression: DISK_EXPR } },
        },
        makePlayerStats(),
        campaignName,
        mapName,
      );
      expect(result.payload.hpIncrease).toBe(5);
      expect(evaluateAutoExpression).toHaveBeenCalledWith(
        DISK_EXPR,
        expect.anything(),
        expect.anything(),
        expect.anything(),
        3,
      );
    });

    // No-fallback law (charter Class A — #1077 slot/expression family, #1072-fu1
    // handler-side slot family, #1062 duration face): the retired fabrication
    // tails (`|| '5'` expression, `|| 2` slot, `: 5` non-positive amount,
    // `|| '8 hours'` duration) laundered corrupt rows into the target-selection
    // popup and (via applyAid) the runtime writes. handle() validates FIRST:
    // loud console.error + honest refusal (null, or — at the POST-spend
    // duration face, where a "Nothing spent." W13=A row would be a FALSE claim
    // per #1119/#1157/#1163 doctrine — a popup carrying NO spend claim), ZERO
    // writes, before ANY map/combat work.
    it.each([
      {
        label: 'row without the disk hpMaxIncreaseExpression (never fabricated 5)',
        action: {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 2, duration: '8 hours' },
          spellSlotLevel: 2,
        },
        errorText: 'hpMaxIncreaseExpression',
        refusal: null,
        evaluateNotCalled: true,
      },
      {
        label: 'non-positive expression resolution (never fabricated 5)',
        action: makeAction(),
        evaluateReturn: 0,
        errorText: 'did not resolve to a positive',
        refusal: null,
      },
      {
        label: 'slotless row (never fabricated 2)',
        action: {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { duration: '8 hours', automation: { hpMaxIncreaseExpression: DISK_EXPR } },
        },
        errorText: 'no slot level resolves',
        refusal: null,
      },
      {
        label: 'missing-duration spell before target selection (never fabricated 8 hours)',
        action: { name: 'Aid', automation: { type: 'aid' }, spell: { level: 2 }, spellSlotLevel: 2 },
        errorText: 'carries no duration',
        refusal: 'popup',
      },
    ])('Class A refusal — $label', async ({ action, evaluateReturn, errorText, refusal, evaluateNotCalled }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        if (evaluateReturn !== undefined) evaluateAutoExpression.mockReturnValue(evaluateReturn);

        const result = await handle(action, makePlayerStats(), campaignName, mapName);

        if (refusal === null) {
          expect(result).toBeNull();
        } else {
          expect(result.type).toBe('popup');
          expect(result.payload.type).toBe('automation_info');
          expect(result.payload.description).toContain('— zero writes.');
        }
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain(errorText);
        if (evaluateNotCalled) expect(evaluateAutoExpression).not.toHaveBeenCalled();
        // Validate-first: refused before ANY map/combat work or writes.
        expect(resolveMapPositions).not.toHaveBeenCalled();
        expect(getCombatContext).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  // ── applyAid ────────────────────────────────────────────────

  describe('applyAid', () => {
    it('returns null and performs no side effects when targetNames is empty', async () => {
      const result = await applyAid(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
        [],
      );
      expect(result).toBeNull();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
    });

    it('applies Aid to every target: HP-max + current-HP writes, expiration delegation, hp_change log, summary', async () => {
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'aidHpMaxIncrease') return 0;
        if (key === 'currentHitPoints') return 10;
        if (key === 'activeBuffs') return [];
        return null;
      });

      const result = await applyAid(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
        ['Ally1', 'Ally2'],
      );

      // Per-target writes, in target order (exact arrays pin count + order),
      // and the current-HP sum lands VERBATIM (10 + 5 = 15 — no cap owed: max
      // rises equally, fixpass#619 / #566 heroesFeastHandler contract shape).
      expect(setRuntimeValue.mock.calls.filter((c) => c[1] === 'aidHpMaxIncrease')).toEqual([
        ['Ally1', 'aidHpMaxIncrease', 5, campaignName],
        ['Ally2', 'aidHpMaxIncrease', 5, campaignName],
      ]);
      expect(setRuntimeValue.mock.calls.filter((c) => c[1] === 'currentHitPoints')).toEqual([
        ['Ally1', 'currentHitPoints', 15, campaignName],
        ['Ally2', 'currentHitPoints', 15, campaignName],
      ]);

      // Delegation pin — the expirations module owns its internals; the
      // handler contract is the finite round count + derived sweep class:
      // disk '8 hours' ⇒ 4,800 rounds ⇒ 'rest' (a short or long rest sweeps
      // the bump early, an initiative roll never does; or count maturity —
      // whichever seam hits first). Drain/maturity semantics:
      // expirationQueue.test.js; the remove_aid_buff revert leg:
      // clearAllExpirationEffects_additional.test.js.
      expect(addExpiration).toHaveBeenCalledTimes(2);
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCleric',
        targetName: 'Ally1',
        effects: [{ type: 'remove_aid_buff', buffName: 'Aid', hpKey: 'aidHpMaxIncrease' }],
        campaignName,
        rounds: 4800,
        until: 'rest',
      });

      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(addEntry).toHaveBeenNthCalledWith(1, campaignName, {
        type: 'hp_change',
        targetName: 'Ally1',
        delta: 5,
        isHealing: true,
        sourceName: 'TestCleric',
        note: 'Aid (+5 HP max)',
      });
      expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
        type: 'hp_change',
        targetName: 'Ally2',
        delta: 5,
        isHealing: true,
        sourceName: 'TestCleric',
        note: 'Aid (+5 HP max)',
      });

      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe('2 target(s) gained +5 HP maximum from Aid.');
    });

    it('stacks aidHpMaxIncrease and currentHitPoints onto an existing bump', async () => {
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'aidHpMaxIncrease') return 10;
        if (key === 'currentHitPoints') return 10;
        if (key === 'activeBuffs') return [];
        return null;
      });

      await applyAid(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
        ['Ally1'],
      );

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Ally1',
        'aidHpMaxIncrease',
        15,
        campaignName,
      );
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Ally1',
        'currentHitPoints',
        15,
        campaignName,
      );
    });

    it('skips the currentHitPoints update when storedCurrentHp is null', async () => {
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'aidHpMaxIncrease') return 0;
        if (key === 'currentHitPoints') return null;
        if (key === 'activeBuffs') return [];
        return null;
      });

      await applyAid(
        makeAction(),
        makePlayerStats(),
        campaignName,
        mapName,
        ['Ally1'],
      );

      const hpCalls = setRuntimeValue.mock.calls.filter(
        (c) => c[1] === 'currentHitPoints',
      );
      expect(hpCalls).toHaveLength(0);
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'Ally1',
        'aidHpMaxIncrease',
        5,
        campaignName,
      );
    });

    it.each([
      {
        label: 'appends Aid alongside existing buffs with the 8-hour duration',
        activeBuffs: [{ name: 'Shield' }],
        spell: { duration: '8 hours' },
        expectedWrite: [
          { name: 'Shield' },
          { name: 'Aid', effect: 'aid_hp_increase', duration: '8 hours', sourceCharacter: 'TestCleric' },
        ],
      },
      {
        label: 'uses the spell duration when one is authored',
        activeBuffs: [],
        spell: { duration: '1 hour' },
        expectedWrite: [
          { name: 'Aid', effect: 'aid_hp_increase', duration: '1 hour', sourceCharacter: 'TestCleric' },
        ],
      },
      {
        label: 'does not duplicate Aid when it is already present',
        activeBuffs: [{ name: 'Aid' }],
        spell: {},
        expectedWrite: null,
      },
    ])('activeBuffs — $label', async ({ activeBuffs, spell, expectedWrite }) => {
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'aidHpMaxIncrease') return 0;
        if (key === 'currentHitPoints') return 10;
        if (key === 'activeBuffs') return activeBuffs;
        return null;
      });

      await applyAid(makeAction({}, spell), makePlayerStats(), campaignName, mapName, ['Ally1']);

      const buffsCall = setRuntimeValue.mock.calls.find(
        (c) => c[0] === 'Ally1' && c[1] === 'activeBuffs',
      );
      if (expectedWrite === null) {
        expect(buffsCall).toBeUndefined();
      } else {
        expect(buffsCall?.[2]).toEqual(expectedWrite);
      }
    });

    it('SP-127: lv3 upcast resolves the paid slot — expression gets slot 3, +10 stacks and heals', async () => {
      getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'aidHpMaxIncrease') return 5;
        if (key === 'currentHitPoints') return 60;
        if (key === 'activeBuffs') return [];
        return null;
      });
      evaluateAutoExpression.mockImplementation((expr, _ps, _prof, _lvl, slotLevel) =>
        (/spellSlotLevel/.test(expr) ? 5 + (slotLevel - 2) * 5 : 5));

      const action = {
        name: 'Aid',
        automation: { type: 'aid' },
        spell: {
          level: 2,
          duration: '8 hours',
          automation: { hpMaxIncreaseExpression: DISK_EXPR },
        },
        spellSlotLevel: 3,
      };

      const result = await applyAid(action, makePlayerStats(), campaignName, mapName, ['War_Cleric']);

      expect(evaluateAutoExpression).toHaveBeenCalledWith(
        DISK_EXPR,
        expect.anything(),
        expect.anything(),
        2,
        3,
      );
      expect(setRuntimeValue).toHaveBeenCalledWith('War_Cleric', 'aidHpMaxIncrease', 15, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('War_Cleric', 'currentHitPoints', 70, campaignName);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'hp_change',
        targetName: 'War_Cleric',
        delta: 10,
        note: 'Aid (+10 HP max)',
      }));
      expect(result.payload.description).toBe('1 target(s) gained +10 HP maximum from Aid.');
    });

    // No-fallback law (charter Class A — #1077 slot/expression family, #1062
    // duration face): applyAid validates FIRST (slot, then expression, then
    // duration) — a corrupt row refuses loudly (console-only per the B3-1/A5
    // family shape: null, or at the POST-spend duration face a popup carrying
    // NO spend claim, since the confirm lane pays BEFORE applyFn and a
    // "Nothing spent." W13=A row would be a FALSE claim — #1119/#1157/#1163
    // doctrine) with ZERO writes: no HP-max bump, no current-HP bump, no
    // expiration, no buff row, no log row. The retired `|| 2` / `|| '5'` /
    // `: 5` / `|| '8 hours'` tails fabricated all of them into the writes.
    it.each([
      {
        label: 'slotless row (never fabricated 2)',
        action: {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { duration: '8 hours', automation: { hpMaxIncreaseExpression: DISK_EXPR } },
        },
        errorText: 'no slot level resolves',
        refusal: null,
      },
      {
        label: 'row without the disk expression (never fabricated 5)',
        action: {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 2, duration: '8 hours' },
          spellSlotLevel: 2,
        },
        errorText: 'hpMaxIncreaseExpression',
        refusal: null,
        evaluateNotCalled: true,
      },
      {
        label: 'missing-duration spell (never fabricated 8 hours)',
        action: {
          name: 'Aid',
          automation: { type: 'aid' },
          spell: { level: 2, automation: { hpMaxIncreaseExpression: DISK_EXPR } },
          spellSlotLevel: 2,
        },
        errorText: 'carries no duration',
        refusal: 'popup',
      },
    ])('Class A refusal — $label', async ({ action, errorText, refusal, evaluateNotCalled }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyAid(action, makePlayerStats(), campaignName, mapName, ['Ally1']);

        if (refusal === null) {
          expect(result).toBeNull();
        } else {
          expect(result.type).toBe('popup');
          expect(result.payload.type).toBe('automation_info');
          expect(result.payload.description).toContain('— zero writes.');
        }
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy.mock.calls[0][0]).toContain(errorText);
        if (evaluateNotCalled) expect(evaluateAutoExpression).not.toHaveBeenCalled();
        // Zero writes on every refusal face.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });
  });
});