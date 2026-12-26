// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * shapechangeHandler.test.js — lane map (pair: shapechangeService.test.js owns
 * ALL application/write semantics — cs stat swap, THP, concentration, expiry,
 * revert. The handler here is a PURE gate / payload-builder: reads
 * getCombatContext + runtime targetEffects/currentHitPoints + monsterUtils,
 * RETURNS popup payloads, performs ZERO writes — the no-write guard is pinned
 * in the chooser-payload test).
 *
 * Lanes covered:
 *  • Combat-context + caster-presence gates (refusal popups, nothing logged).
 *  • SP-103 form-change routing: an active self shapechange (targetEffect OR
 *    creature.shapechangeOriginal; string or array target) reopens the chooser
 *    UNPAID (formChange:true); polymorph-family effects refuse (the other
 *    spell keeps control) + log once; a stale _shapechangeFormChange request
 *    without transform state refuses + logs.
 *  • HP gate — target is ALWAYS the caster: player HP reads the runtime store
 *    (server-first, numeric-only), falling back to creature.currentHp →
 *    hit_points.current → 0 floor. Every ≤ 0 outcome refuses + ability_use log.
 *  • Chooser payload composition (exact bytes incl. spell/spellLevel
 *    pass-through and default maxCR 1) + metaCtx.characters-driven maxCR.
 *  • resolveShapechangeMaxCR rules table (RAW: creature form CR ≤ target's
 *    level if PC, else CR; default 1). Exported with NO external production
 *    caller (dead-API #1916) — kept as the CR-gate rules table.
 *
 * Live dispatch: modalSpells.js handleShapechange invokes handle DIRECTLY
 * (both rulesets; spell data carries no automation field, so live cast popups
 * have no spellSlotLevel — level rides on payload.spell). CharSpecialActions
 * "Shape-Shift:" rows and useSpellMetamagicGates tryUnpaidShapechangeRecast
 * fold into the same lane via metaCtx._shapechangeFormChange.
 * HANDLER_MAP['shapechange'] is registered-never-dispatched: no
 * features/spells data declares automation.type 'shapechange'.
 */

// ── Mocks BEFORE imports ───────────────────────────────────────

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

vi.mock('../../../npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: { getName: (fullName) => fullName || 'Unknown' },
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, resolveShapechangeMaxCR } from './shapechangeHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getMonsterData } from '../../../npcs/monsterUtils.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';

function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    ...overrides,
  };
}

// Cast-lane action (modalSpells builds name/spell/metaCtx; spellSlotLevel:9
// mirrors the paid lane — the unpaid form-change row sends null). MERGES overrides.
function makeAction(metaCtx = {}, overrides = {}) {
  return {
    name: 'Shapechange',
    spell: { name: 'Shapechange', level: 9 },
    spellSlotLevel: 9,
    metaCtx,
    ...overrides,
  };
}

function abilityLogCalls() {
  return vi.mocked(addEntry).mock.calls.filter((call) => call[1]?.type === 'ability_use');
}

// Target is always the caster (targetName = casterName): HP-shape variants attach
// to the caster creature, never to a decoy.
function casterCreature(hp = { currentHp: 10 }) {
  return { name: casterName, type: 'player', ...hp };
}

const baseCombatContext = {
  creatures: [
    { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7, traits: [] },
    casterCreature(),
  ],
};

function setupBaseMocks({ existingEffects = [], cs = baseCombatContext } = {}) {
  getCombatContext.mockResolvedValue(cs);
  getMonsterData.mockResolvedValue(null);
  getRuntimeValue.mockImplementation((key, subKey) => {
    if (key === 'campaign' && subKey === 'targetEffects') return existingEffects;
    return undefined;
  });
}

// ── Tests ──────────────────────────────────────────────────────

describe('shapechangeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupBaseMocks();
  });

  it('null / missing / empty creature list → same no-effect refusal, nothing logged', async () => {
    for (const cs of [null, {}, { creatures: [] }]) {
      getCombatContext.mockResolvedValue(cs);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Shapechange',
          description: 'No creatures in combat. Shapechange has no effect.',
        },
      });
    }
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('caster not found in combat → not-found popup, nothing logged', async () => {
    getCombatContext.mockResolvedValue({
      creatures: [{ name: 'OtherCreature', type: 'monster', currentHp: 5 }],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload).toEqual({
      type: 'automation_info',
      name: 'Shapechange',
      description: `${casterName} not found in combat. Shapechange has no effect.`,
    });
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('active shapechange self-effect reopens the chooser UNPAID — string or array target both match, nothing logged', async () => {
    setupBaseMocks({
      existingEffects: [{ target: casterName, effect: 'shapechange', source: casterName }],
    });

    const stringTarget = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(stringTarget.payload.type).toBe('shapechange_select');
    expect(stringTarget.payload.formChange).toBe(true);

    setupBaseMocks({
      existingEffects: [{ target: [casterName, 'extra'], effect: 'shapechange', source: 'OldCaster' }],
    });

    const arrayTarget = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(arrayTarget.payload.type).toBe('shapechange_select');
    expect(arrayTarget.payload.formChange).toBe(true);

    // confirmShapechangeTransform logs the shift — the opener stays silent.
    expect(abilityLogCalls().length).toBe(0);
  });

  it('shapechangeOriginal on the creature (no targetEffect) still routes form change', async () => {
    setupBaseMocks({
      cs: {
        creatures: [
          { name: 'Goblin', type: 'monster', currentHp: 5, maxHp: 7, traits: [] },
          casterCreature({ currentHp: 10, shapechangeOriginal: { maxHp: 10, ac: 12, speed: 30 } }),
        ],
      },
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.type).toBe('shapechange_select');
    expect(result.payload.formChange).toBe(true);
  });

  it('stale form-change request without transform state refuses unpaid and logs', async () => {
    const result = await handle(
      makeAction({ _shapechangeFormChange: true }),
      makePlayerStats(),
      campaignName,
      null
    );

    expect(result.payload).toEqual({
      type: 'automation_info',
      name: 'Shapechange',
      description: `${casterName} is not transformed. Shapechange the caster first.`,
    });
    const logs = abilityLogCalls();
    expect(logs.length).toBe(1);
    expect(logs[0][1].description).toContain('not transformed');
  });

  it('polymorph-family effects refuse (the other spell keeps control) and log once', async () => {
    setupBaseMocks({
      existingEffects: [
        { target: casterName, effect: 'polymorph', source: 'OldCaster' },
        { target: casterName, effect: 'true_polymorph', source: 'OldCaster' },
      ],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload).toEqual({
      type: 'automation_info',
      name: 'Shapechange',
      description: `${casterName} is already transformed.`,
    });
    const logs = abilityLogCalls();
    expect(logs.length).toBe(1);
    expect(logs[0][1].characterName).toBe(casterName);
    expect(logs[0][1].abilityName).toBe('Shapechange');
    expect(logs[0][1].description).toBe(
      `${casterName} casts Shapechange, but ${casterName} is already transformed.`
    );
  });

  it('shapechange effect on a DIFFERENT creature neither blocks nor formChange-flips', async () => {
    setupBaseMocks({
      existingEffects: [{ target: 'Goblin', effect: 'shapechange', source: 'OldCaster' }],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload.type).toBe('shapechange_select');
    expect(result.payload.formChange).toBeUndefined();
  });

  it('currentHp 0 → refusal + ability_use log', async () => {
    setupBaseMocks({ cs: { creatures: [casterCreature({ currentHp: 0 })] } });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.payload).toEqual({
      type: 'automation_info',
      name: 'Shapechange',
      description: 'Shapechange has no effect on a creature with 0 hit points.',
    });
    const logs = abilityLogCalls();
    expect(logs.length).toBe(1);
    expect(logs[0][1].description).toBe(
      `${casterName} casts Shapechange, but a creature with 0 hit points can't use Shapechange.`
    );
  });

  it('HP fallback chain: hit_points shape and field-less creatures both floor to 0 → refusal', async () => {
    setupBaseMocks({
      cs: { creatures: [casterCreature({ hit_points: { current: 0, max: 7 } })] },
    });

    const legacyShape = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(legacyShape.payload.description).toContain('0 hit points');

    setupBaseMocks({ cs: { creatures: [{ name: casterName, type: 'player' }] } });

    const fieldless = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(fieldless.payload.description).toContain('0 hit points');
  });

  it('runtime-store HP (server-first): numeric 0 refuses; non-number falls back to creature.currentHp', async () => {
    setupBaseMocks({ cs: { creatures: [casterCreature({ currentHp: 5 })] } });

    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === casterName && subKey === 'currentHitPoints') return 0;
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      return undefined;
    });

    const atZero = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(atZero.payload.description).toContain('0 hit points');

    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === casterName && subKey === 'currentHitPoints') return 'invalid';
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      return undefined;
    });

    const nonNumeric = await handle(makeAction(), makePlayerStats(), campaignName, null);
    expect(nonNumeric.payload.type).toBe('shapechange_select');
  });

  it('fresh cast chooser payload carries caster/self targeting, spell, slot level, default maxCR — zero writes', async () => {
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    // Exact bytes: no formChange key on a fresh cast (a flagless open).
    expect(result.payload).toEqual({
      type: 'shapechange_select',
      targetName: casterName,
      maxCR: 1,
      casterName,
      campaignName,
      spell: { name: 'Shapechange', level: 9 },
      spellLevel: 9,
    });
    // Pure gate: the handler must never write runtime state.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('characters from action.metaCtx drive maxCR via PC level', async () => {
    const characters = [{ name: casterName, computedStats: { level: 12 } }];

    const result = await handle(makeAction({ characters }), makePlayerStats(), campaignName, null);

    expect(result.payload.type).toBe('shapechange_select');
    expect(result.payload.maxCR).toBe(12);
  });
});

describe('shapechangeHandler.resolveShapechangeMaxCR (CR-gate rules table)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMonsterData.mockResolvedValue(null);
  });

  it('PC match: computedStats.level preferred over raw level, both fallbacks', async () => {
    expect(await resolveShapechangeMaxCR(casterName, campaignName, [
      { name: casterName, level: 3, computedStats: { level: 8 } },
    ])).toBe(8);
    expect(await resolveShapechangeMaxCR(casterName, campaignName, [
      { name: casterName, level: 5 },
    ])).toBe(5);
  });

  it('PC with missing/zero/non-number level never yields a level-derived CR', async () => {
    // non-number falls through to the monster lane…
    getMonsterData.mockResolvedValue({ challenge_rating: 2 });
    expect(await resolveShapechangeMaxCR(casterName, campaignName, [
      { name: casterName, computedStats: { level: 'unknown' } },
    ])).toBe(2);
    // …and with no monster data the floor is DEFAULT_MAX_CR (level 0 and absent).
    getMonsterData.mockResolvedValue(null);
    expect(await resolveShapechangeMaxCR(casterName, campaignName, [
      { name: casterName, computedStats: { level: 0 } },
    ])).toBe(1);
    expect(await resolveShapechangeMaxCR(casterName, campaignName, [
      { name: casterName },
    ])).toBe(1);
  });

  it('monster challenge_rating parse table: integer, fraction, unparseable → 0', async () => {
    getMonsterData.mockResolvedValue({ challenge_rating: 3 });
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, [])).toBe(3);
    getMonsterData.mockResolvedValue({ challenge_rating: '1/2' });
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, [])).toBe(0.5);
    getMonsterData.mockResolvedValue({ challenge_rating: 'invalid' });
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, [])).toBe(0);
  });

  it('missing monster/CR data defaults to 1; missing characters argument is tolerated', async () => {
    getMonsterData.mockResolvedValue(null);
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, null)).toBe(1);
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, undefined)).toBe(1);

    getMonsterData.mockResolvedValue({ name: 'Goblin', challenge_rating: null });
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, [])).toBe(1);
    getMonsterData.mockResolvedValue({ name: 'Goblin', challenge_rating: '' });
    expect(await resolveShapechangeMaxCR('Goblin', campaignName, [])).toBe(1);
  });
});