// @maintained-by-ai 2026-10-17
/**
 * hypnoticPatternShake.test.js — shake-it-free lane (SECOND of the hypnoticPattern PAIR,
 * per the #1925 seam map in hypnoticPatternHandler.test.js).
 *
 * Subject: the SEPARATE module hypnoticPatternShake.js — handle(), registered in
 * services/automation/index.js as hypnotic_pattern_shake.
 *
 * YOU (this file) own:
 * - shake action press: handle() target selection (hypno-preference, range filter,
 *   modalName 'hypnoticPatternShake'), range/featureName parsing, payload tables.
 *
 * (2026-11-29 dead-purge: the handleConfirm export + its 'trio removal / refusal /
 * log-composition' suites were DEAD-DELETED. Pre-cut proof: no
 * 'hypnotic_pattern_shake_confirm' registration or import in automation/index.js at
 * cut bytes, no UI dispatch site app-wide; HypnoticPatternShakeModal.handleShake
 * re-runs handle() and logs the ability_use itself without removing the trio (the
 * known §70 "shake awake" advisory residual, corroborated by the GM-enforced note in
 * hooks/combat/saveProcessing.js:865). The trio producer remains
 * hypnoticPatternHandler.js (main lane #1925).)
 *
 * Production liveness (grepped 2026-10-16, incl. dynamic dispatch):
 * - handle(): LIVE — char-sheet row → executeHandler → HANDLER_MAP →
 *   useCharActionsAutomation.js:352 routes the modal → HypnoticPatternShakeModal
 *   (CharActionModals.SecondaryModals.jsx:480).
 * - Wake-on-damage break lives in service/applyDamage lanes
 *   (breakHypnoticPatternOnDamage) — note only, not tested here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

import { handle } from './hypnoticPatternShake.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { resolveMapPositions } from '../../common/targetResolver.js';

const campaignName = 'TestCampaign';
const mapName = 'test-map';

function makePlayerStats(overrides = {}) {
  return { name: 'TestCaster', ...overrides };
}

// makeAction MERGES overrides onto the defaults (intentional — lane convention).
const DEFAULT_AUTOMATION = { type: 'hypnotic_pattern_shake', range: '5 ft' };

function makeAction(automation = {}, name = 'Shake Out Stupor') {
  return {
    name,
    automation: { ...DEFAULT_AUTOMATION, ...automation },
  };
}

// handle() consumes ONLY combatSummary.creatures — players/placedItems
// on the summary are inert for this module, so fixtures stay creatures-only.
function ctxOf(creatures) {
  return { creatures };
}

const CASTER = { name: 'TestCaster', gridX: 5, gridY: 10 };

function baseCtx() {
  return ctxOf([
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7 },
    { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 22 },
    CASTER,
  ]);
}

function mockNoMap() {
  getCombatContext.mockResolvedValue(baseCtx());
  resolveMapPositions.mockResolvedValue(null);
}

// Strict payload tables: exact-key pins over the own-composed modal/popup shapes.
// extra MERGES onto the defaults (same convention as makeAction).
function expectShakeModal(result, extra = {}) {
  expect(result.type).toBe('modal');
  expect(result.modalName).toBe('hypnoticPatternShake');
  expect(result.payload).toEqual({
    attackerName: 'TestCaster',
    campaignName,
    targets: ['Goblin', 'Orc'],
    rangeFeet: 5,
    featureName: 'Shake Out Stupor',
    automation: DEFAULT_AUTOMATION,
    ...extra,
  });
}

function expectShakePopup(result, description, extra = {}) {
  expect(result.type).toBe('popup');
  expect(result.payload).toEqual({
    type: 'automation_info',
    name: 'Shake Out Stupor',
    description,
    ...extra,
  });
}

describe('hypnoticPatternShake', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  describe('handle — shake action press', () => {
    describe('combat context validation', () => {
      it('returns exact automation_info popup when no combat context exists', async () => {
        getCombatContext.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakePopup(result, 'No combat context found.', { automation: DEFAULT_AUTOMATION });
      });

      it('returns no-eligible-targets popup when combat context has no creatures', async () => {
        getCombatContext.mockResolvedValue({ creatures: [] });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakePopup(result, 'No eligible targets within range.', { automation: DEFAULT_AUTOMATION });
      });

      it('does not resolve map positions when no map is supplied', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(resolveMapPositions).not.toHaveBeenCalled();
      });
    });

    describe('target selection — no map', () => {
      it('skips caster and returns all other creatures with exact modal payload', async () => {
        mockNoMap();
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakeModal(result, { targets: ['Goblin', 'Orc'] });
      });

      it('returns no-eligible-targets popup when only caster exists', async () => {
        getCombatContext.mockResolvedValue(ctxOf([CASTER]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakePopup(result, 'No eligible targets within range.', { automation: DEFAULT_AUTOMATION });
      });

      it('prefers hypno-targets (charmed) over eligible targets', async () => {
        getCombatContext.mockResolvedValue(ctxOf([
          { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
          { name: 'Orc', type: 'monster', conditions: [{ key: 'frightened' }] },
          CASTER,
        ]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakeModal(result, { targets: ['Goblin'] });
        // Monster hypno-detection reads c.conditions, never the runtime store.
        expect(getRuntimeValue).not.toHaveBeenCalled();
      });

      it('falls back to eligible targets when no hypno-targets exist', async () => {
        getCombatContext.mockResolvedValue(ctxOf([
          { name: 'Goblin', type: 'monster', conditions: [] },
          { name: 'Orc', type: 'monster', conditions: [{ key: 'frightened' }] },
          CASTER,
        ]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expectShakeModal(result, { targets: ['Goblin', 'Orc'] });
      });
    });

    describe('target selection — with map', () => {
      it('resolves positions for the caster with exact args', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(resolveMapPositions).toHaveBeenCalledTimes(1);
        expect(resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestCaster');
      });

      it('range-filters every non-caster creature through isWithinRange at parsed feet', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        isWithinRange.mockImplementation(async (_, target) => target === 'Goblin');
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expect(isWithinRange.mock.calls.map(c => [c[0], c[1], c[2]])).toEqual([
          ['TestCaster', 'Goblin', 5],
          ['TestCaster', 'Orc', 5],
        ]);
        expectShakeModal(result, { targets: ['Goblin'] });
      });

      it('keeps every creature when all are in range', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        isWithinRange.mockResolvedValue(true);
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expectShakeModal(result, { targets: ['Goblin', 'Orc'] });
      });

      it('hypno-targets bypass the range filter (production quirk)', async () => {
        getCombatContext.mockResolvedValue(ctxOf([
          { name: 'Goblin', type: 'monster', conditions: [{ key: 'charmed' }] },
          { name: 'Orc', type: 'monster', conditions: [{ key: 'incapacitated' }] },
          CASTER,
        ]));
        // Nothing is in range — yet both hypnotized creatures still surface: the hypno
        // filter runs over ALL creatures without a range check (even though the modal
        // copy tells the player the target "must be within 5 feet"). Honest pin.
        isWithinRange.mockResolvedValue(false);
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expectShakeModal(result, { targets: ['Goblin', 'Orc'] });
      });

      it('returns no-eligible-targets popup when nothing is in range and none are hypnotized', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        isWithinRange.mockResolvedValue(false);
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);
        expectShakePopup(result, 'No eligible targets within range.', { automation: DEFAULT_AUTOMATION });
      });
    });

    describe('range and featureName parsing', () => {
      it('parses rangeFeet from the automation string and feeds it to isWithinRange', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        isWithinRange.mockResolvedValue(true);
        resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });
        const result = await handle(makeAction({ range: '10 ft' }), makePlayerStats(), campaignName, mapName);
        expectShakeModal(result, {
          targets: ['Goblin', 'Orc'],
          rangeFeet: 10,
          automation: { type: 'hypnotic_pattern_shake', range: '10 ft' },
        });
        expect(isWithinRange).toHaveBeenCalledWith('TestCaster', 'Goblin', 10);
      });

      it('defaults rangeFeet to 5 when automation has no range', async () => {
        getCombatContext.mockResolvedValue(baseCtx());
        const action = { name: 'Shake Out Stupor', automation: { type: 'hypnotic_pattern_shake' } };
        const result = await handle(action, makePlayerStats(), campaignName, null);
        expect(result.payload.rangeFeet).toBe(5);
      });

      it('uses action.name as featureName', async () => {
        mockNoMap();
        const result = await handle(makeAction({}, 'Custom Shake'), makePlayerStats(), campaignName, null);
        expect(result.payload.featureName).toBe('Custom Shake');
      });

      it('defaults featureName to Shake Out Stupor when action has no name', async () => {
        mockNoMap();
        const result = await handle({ automation: DEFAULT_AUTOMATION }, makePlayerStats(), campaignName, null);
        expect(result.payload.featureName).toBe('Shake Out Stupor');
      });
    });

    describe('hypno-target detection — player creatures (runtime store)', () => {
      const playerAllyCtx = () => ctxOf([
        { name: 'AllyPlayer', type: 'player' },
        { name: 'Orc', type: 'monster' },
        CASTER,
      ]);

      it('selects a charmed player and pins the exact store key', async () => {
        getCombatContext.mockResolvedValue(playerAllyCtx());
        resolveMapPositions.mockResolvedValue(null);
        getRuntimeValue.mockReturnValue(['charmed']);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(getRuntimeValue).toHaveBeenCalledWith('AllyPlayer', 'activeConditions', campaignName);
        expect(result.payload.targets).toEqual(['AllyPlayer']);
      });

      it('selects a player with incapacitated', async () => {
        getCombatContext.mockResolvedValue(playerAllyCtx());
        resolveMapPositions.mockResolvedValue(null);
        getRuntimeValue.mockReturnValue(['incapacitated', 'poisoned']);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['AllyPlayer']);
      });

      it('does not hypno-select a player without charmed/incapacitated (falls back to eligible)', async () => {
        getCombatContext.mockResolvedValue(playerAllyCtx());
        resolveMapPositions.mockResolvedValue(null);
        getRuntimeValue.mockReturnValue(['frightened', 'poisoned']);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['AllyPlayer', 'Orc']);
      });
    });

    describe('hypno-target detection — monster creatures (conditions array)', () => {
      const monsterBase = (conditions) => ctxOf([
        { name: 'Goblin', type: 'monster', conditions },
        { name: 'Orc', type: 'monster', conditions: [{ key: 'frightened' }] },
        CASTER,
      ]);

      it('identifies monsters with charmed condition from conditions array', async () => {
        getCombatContext.mockResolvedValue(monsterBase([{ key: 'charmed' }]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['Goblin']);
      });

      it('identifies monsters with incapacitated condition from conditions array', async () => {
        getCombatContext.mockResolvedValue(monsterBase([{ key: 'incapacitated' }]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['Goblin']);
      });

      it('handles case-insensitive condition matching', async () => {
        getCombatContext.mockResolvedValue(ctxOf([
          { name: 'Goblin', type: 'monster', conditions: [{ key: 'CHARMED' }] },
          { name: 'Orc', type: 'monster', conditions: [{ key: 'Incapacitated' }] },
          CASTER,
        ]));
        resolveMapPositions.mockResolvedValue(null);
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['Goblin', 'Orc']);
      });

      it('string conditions do not match because the monster branch reads cond.key', async () => {
        getCombatContext.mockResolvedValue(monsterBase(['charmed']));
        resolveMapPositions.mockResolvedValue(null);
        // String(undefined).toLowerCase() === 'undefined' → no hypno match →
        // fallback to eligible lists both creatures. Honest quirk pin.
        const result = await handle(makeAction(), makePlayerStats(), campaignName, null);
        expect(result.payload.targets).toEqual(['Goblin', 'Orc']);
      });
    });
  });
});
