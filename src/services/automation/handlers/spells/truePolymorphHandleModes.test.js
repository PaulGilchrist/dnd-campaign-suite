// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// truePolymorph HEXAD lane #1980 — .handleModes: mode DISPATCH inside handle().
// Owns: which automation.mode routes to which popup builder + the exact payload
// shape each mode branch emits (the payload-shape table below is canonical HERE).
// Delegation seam only: maxCR VALUE sourcing is pinned at route level here; the
// CR-cap math itself is canonical in #1982 (.ResolveMaxCR) — character-level
// precedence, CR parsing and the (targetName, null) query shape are NOT re-pinned.
//
// Sibling lanes (do not re-pin their territory here): #1981 handler.test.js —
// gates/save-flow/ally-skip, gate OUTCOMES only, never builder payload shapes;
// #1982 resolveTruePolymorphMaxCR math; #1983 service.apply; #1985 summon-revert;
// #1986 transforms. (#1984 queries RETIRED — its service exports are gone.)
//
// Payload-shape table (handle() branches; handler.js line refs verified 2026-12-25):
//   mode absent/'creature_to_creature'/unrecognised + target → true_polymorph_select,
//     maxCR DELEGATED from resolveTruePolymorphMaxCR, mode LABELED
//     'creature_to_creature', no characters key (:232, :188-200)
//   'creature_to_object' + target → true_polymorph_object — NO mode key, no characters
//     (:174-186)
//   'object_into_creature' + target FOUND → buildModePopup branch: maxCR constant 9
//     (OBJECT_INTO_CREATURE_MAX_CR; resolveCreatureTargetMode early-returns at
//     :215-217 BEFORE the maxCR compute, so the delegated CR is never even
//     consulted), mode key, NO characters key (:157-171)
//   'object_into_creature' + NO target → buildObjectIntoCreaturePopup: targetName null,
//     maxCR 9, mode key, characters passthrough — the ONLY popup carrying characters
//     (:279-295)
//   guards (automation_info refusals: no creatures / no target non-object / no valid
//   target) — #1981 lane
//
// Flags (recorded at source):
//   • arity: real getRuntimeValue signature is 2-arg (characterKey, propertyName —
//     useRuntimeState.js:141); handler :26-27 passes a 3rd campaignName arg that is
//     silently ignored. Benign for the in-memory store; mocks here must NOT depend
//     on arg 3.
//   • no timers in either module — duration 'concentration' + expiryRounds Infinity
//     are combat-scoped per no-timers policy.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Import-isolation mocks only — every module below has side-effectful or
// network-backed real implementations. ui/utils.js is deliberately NOT mocked:
// it is a zero-import leaf whose getName is an identity function, so the real
// one runs (no over-mocking).
vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn((auto) => auto.saveDc || 15),
  createSaveListener: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(),
}));

vi.mock('../../../npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

import { handle } from './truePolymorphHandler.js';
import { createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { getMonsterData } from '../../../npcs/monsterUtils.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

const SPELL = { name: 'True Polymorph', level: 9 };

// handle() consumes only playerStats.name on these paths (buildSaveDc is mocked).
const playerStats = { name: casterName };

// Prod-shaped action: automation.mode comes from metaCtx.truePolymorphPath via
// applyTruePolymorph (service :52); handle() reads auto.mode with default
// creature_to_creature (:232). Keys kept explicit — no leaked fixture noise.
function makeAction({ mode, truePolymorphTarget = null, characters } = {}) {
  return {
    name: 'True Polymorph',
    automation: { type: 'true_polymorph', saveType: 'WIS', saveDc: 15, ...(mode ? { mode } : {}) },
    spell: SPELL,
    spellSlotLevel: 9,
    metaCtx: { truePolymorphTarget, ...(characters ? { characters } : {}) },
  };
}

const combatContext = {
  creatures: [
    { name: targetName, type: 'monster', currentHp: 5, maxHp: 7, traits: [] },
    { name: casterName, type: 'player' },
  ],
};

// Target is a non-ally monster whose save FAILS, so every test below reaches the
// mode-dispatch builders with the save flow (#1981's lane) out of the way.
function setupMocks() {
  getCombatContext.mockResolvedValue(combatContext);
  getAllyList.mockReturnValue([]);
  getMonsterData.mockResolvedValue({ name: targetName, challenge_rating: '1/8' });
  getRuntimeValue.mockReturnValue(null); // fresh cast: no targetEffects, no stored HP
  createSaveListener.mockReturnValue({
    promptId: 'tpolymorph-prompt',
    promise: Promise.resolve({ success: false }),
  });
}

describe('truePolymorphHandler.handle — mode dispatch (#1980 handleModes lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['mode absent → defaults at :232', undefined],
    ["mode 'creature_to_creature' (prod path value)", 'creature_to_creature'],
  ])('default branch (%s): true_polymorph_select with delegated maxCR', async (_label, mode) => {
    setupMocks();

    const result = await handle(
      makeAction({ mode, truePolymorphTarget: targetName }),
      playerStats,
      campaignName,
      null,
    );

    // maxCR 0.125 can ONLY come from the mocked bestiary CR '1/8' through the
    // delegation seam — nothing in the handler hard-codes it. CR math is #1982's.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'true_polymorph_select',
        targetName,
        maxCR: 0.125,
        casterName,
        campaignName,
        spell: SPELL,
        spellLevel: 9,
        mode: 'creature_to_creature',
      },
    });
  });

  it('creature_to_object: true_polymorph_object popup — no mode key, no characters', async () => {
    setupMocks();

    const result = await handle(
      makeAction({ mode: 'creature_to_object', truePolymorphTarget: targetName }),
      playerStats,
      campaignName,
      null,
    );

    // Exact-shape pin: the object popup carries neither mode, maxCR, nor characters
    // (toEqual fails on any extra defined key — the asymmetry is load-bearing).
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'true_polymorph_object',
        targetName,
        casterName,
        campaignName,
        spell: SPELL,
        spellLevel: 9,
      },
    });
  });

  it('object_into_creature with resolved target: constant maxCR 9 (delegated CR never consulted); NO characters key', async () => {
    setupMocks();

    const result = await handle(
      makeAction({
        mode: 'object_into_creature',
        truePolymorphTarget: targetName,
        characters: [{ name: 'PC1' }],
      }),
      playerStats,
      campaignName,
      null,
    );

    // resolveCreatureTargetMode early-returns at :215-217 BEFORE the maxCR compute,
    // so the bestiary is never queried and the CR≤9 cap comes from the
    // OBJECT_INTO_CREATURE_MAX_CR constant (:164), not from delegation.
    expect(getMonsterData).not.toHaveBeenCalled();
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'true_polymorph_select',
        targetName,
        maxCR: 9,
        casterName,
        campaignName,
        spell: SPELL,
        spellLevel: 9,
        mode: 'object_into_creature',
      },
    });
  });

  it('object_into_creature with NO target: null targetName + characters passthrough (prod path-select flow)', async () => {
    setupMocks();

    const characters = [{ name: 'PC1' }, { name: 'PC2' }];
    const result = await handle(
      makeAction({ mode: 'object_into_creature', characters }),
      playerStats,
      campaignName,
      null,
    );

    // The only popup shape that carries characters (see payload-shape table).
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'true_polymorph_select',
        targetName: null,
        maxCR: 9,
        casterName,
        campaignName,
        spell: SPELL,
        spellLevel: 9,
        mode: 'object_into_creature',
        characters,
      },
    });
  });
});