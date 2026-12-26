// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// ── webAreaSaveHandler.handle — ZONE PERSISTENCE (quintet #1993 .zone) ──
// The handle() lane of the webAreaSave QUINTET owns the zone artifacts the
// spell leaves in the runtime store (SP-126: pre-fix handler produced NONE
// of these — no `_web_<caster>` tracking, no `web` zone te, and two racing
// condition expirations). Cast orchestration: webAreaSaveHandler.test.js
// (main); recurring processWebAreaSave lane: .areaSave; guards: .edgeCases;
// log-rejection legs: .errors.
// Pinned here:
//   • `_web_<caster>` tracking-store write (handle → setRuntimeValue, 4-arg,
//     campaignName last): whitespace→underscore key transform (the recurring
//     reader re-derives the identical key — read side pinned in .areaSave)
//     plus saveDc/saveType/radius/mapName/duration pass-through. The
//     consumer processWebAreaSave reads this store every turn start via
//     expireStaleEffects Phase 5. The `timestamp` field is write-metadata,
//     not a game clock — excluded (#1974 stinkingCloud precedent).
//   • `web` zone te stamped for EVERY selected target, fail AND success legs
//     (stampWebZoneEffects — area membership, not save outcome), written
//     through the canonical writeTargetEffectsBucket lane.
//   • Expiration queue arming (OWNER DURATION LAW, AGENTS.md): 'Concentration,
//     up to 1 hour' is authored ≥1 HOUR ⇒ FINITE 600 rounds (1 round = 6 s) +
//     universal-ladder marker until:'rest' (parseWebDurationExpiry →
//     clauseDurationRounds/clauseDurationClock → addExpiration): ONE merged
//     zone entry (tracking-key clear + web te removal) and ONE Restrained
//     condition entry per FAILED target — no racing double writes, nothing
//     on the success leg. The generic queue/sweep consumer contract (maturity
//     arithmetic, seam-class ladder) is pinned in
//     src/services/rules/effects/expirationQueue.test.js; the 'web' registry
//     definition in targetEffectDefinitions.test.js (golden census).
//   • End-to-end loop: the armed clocks SURVIVE a new initiative roll (an
//     hour-scale 'rest' class must NEVER drain at the board-clear seam) and
//     drain at a short rest, running the armed clear effects — the tracking
//     key this handler wrote goes out as null, closing the loop.
// No timers in lane or subject; saves resolve via captured createSaveListener
// promises. addExpiration / sweepCombatScopedExpirations / clearExpiration-
// Effects / areaSpellUtils run UNMOCKED against the mocked useRuntimeState +
// concentrationService + storage.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // The end-to-end loop leg drives the REAL clearExpirationEffects, whose
  // merged condition-strip leg writes via setRuntimeObject.
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../combat/automation/automationImmunities.js', () => ({
  playerIsImmuneToCondition: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn().mockReturnValue(1),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn().mockResolvedValue({}),
}));

import { handle } from './webAreaSaveHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import { sweepCombatScopedExpirations } from '../../../rules/effects/expirationQueue.js';

const KEY = 'pendingExpirations'; // exported KEY in turnStartEffects.js
const campaignName = 'test-campaign';

function makePlayerStats(name = 'TestCaster') {
  return { name, level: 20, proficiency: 6, spellAbilities: { saveDc: 19 } };
}

function makeAction(automation = {}) {
  return {
    name: 'Web',
    spell: { name: 'Web', level: 2, duration: 'Concentration, up to 1 hour' },
    automation: { type: 'web_area_save', saveType: 'DEX', saveDc: 19, ...automation },
    metaCtx: { targets: ['Zombie 1', 'Thug 1'] },
  };
}

const cs = {
  creatures: [
    { name: 'TestCaster', type: 'player' },
    { name: 'Zombie 1', type: 'monster' },
    { name: 'Thug 1', type: 'monster' },
  ],
};

// true-target fails, others succeed; default: every save fails.
function stubFailingDex(listenerIndexFail = () => true) {
  savePrompt.createSaveListener.mockImplementation((_campaign, cfg) => ({
    promptId: `p-${cfg.targetName}`,
    promise: Promise.resolve(
      listenerIndexFail(cfg.targetName)
        ? { success: false, roll: 5, total: 3 }
        : { success: true, roll: 14, total: 14 }
    ),
  }));
}

const keyWrites = () =>
  useRuntimeState.setRuntimeValue.mock.calls
    .filter(c => c[0] === 'TestCaster' && c[1] === KEY)
    .map(c => c[2]);

describe('webAreaSaveHandler.handle — SP-126 zone persistence (#1993)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // preserves factory mockReturnValue(1) above
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(cs);
    savePrompt.buildSaveDc.mockReturnValue(19);
    combatData.getCombatSummary.mockReturnValue({});
    stubFailingDex();
  });

  it('writes the _web_<caster> tracking key — full payload, whitespace caster names underscore-keyed', async () => {
    // The whitespace caster exercises the key transform (\s+ → _) the
    // recurring reader re-derives identically; the payload assertion covers
    // the saveDc/saveType/radius/mapName/duration pass-through.
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Fred Flint', type: 'player' },
        { name: 'Zombie 1', type: 'monster' },
      ],
    });

    await handle(
      { ...makeAction(), metaCtx: { targets: ['Zombie 1'] } },
      makePlayerStats('Fred Flint'),
      campaignName,
      null,
    );

    // 4-arg arity, campaignName last. mapName is pass-through of handle's
    // 4th arg — the cast lane never calls isWithinRange; the recurring lane
    // consumes it (.areaSave).
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Fred Flint',
      '_web_Fred_Flint',
      expect.objectContaining({
        caster: 'Fred Flint',
        saveDc: 19,
        saveType: 'DEX',
        radius: 20, // 20-foot cube
        mapName: null,
        campaignName,
        duration: 'Concentration, up to 1 hour',
      }),
      campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Fred Flint',
      '_web_Fred Flint',
      expect.anything(),
      campaignName,
    );
  });

  it('stamps the web zone te for EVERY selected target — fail AND success legs', async () => {
    stubFailingDex(target => target === 'Zombie 1'); // mixed outcomes

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // stampWebZoneEffects runs once BEFORE the save loop — te is area
    // membership, not save outcome: the saved Thug 1 carries the same zone
    // te as failed Zombie 1. getRuntimeValue mocked null → store starts
    // empty → strict table in cs.creatures order (resolveSelectedSpellTargets
    // filters cs).
    const teWrite = useRuntimeState.setRuntimeValue.mock.calls.find(
      c => c[0] === 'campaign' && c[1] === 'targetEffects' && Array.isArray(c[2]),
    );
    expect(teWrite).toBeDefined();
    expect(teWrite[3]).toBe(campaignName); // canonical bucket write, no skipSync
    expect(teWrite[2]).toEqual([
      { target: 'Zombie 1', effect: 'web', source: 'TestCaster', dc: 19, duration: 'concentration' },
      { target: 'Thug 1', effect: 'web', source: 'TestCaster', dc: 19, duration: 'concentration' },
    ]);
  });

  it('arms ONE merged zone expiration + ONE Restrained expiration per FAILED target — finite 600 + until:rest, no racing double writes', async () => {
    stubFailingDex(target => target === 'Zombie 1'); // mixed outcomes

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // OWNER DURATION LAW: 'Concentration, up to 1 hour' is authored ≥1 HOUR
    // ⇒ FINITE 1×600 rounds (1 round = 6 s) + universal-ladder class
    // until:'rest' (≥1h <24h drains at a short OR long rest ONLY — the
    // 2026-10 rounds:Infinity sentinel is retired). getRuntimeValue mocked
    // null → each addExpiration write carries its entry alone.
    const zoneEntry = {
      target: 'TestCaster',
      effects: [
        { type: 'clear_runtime_value', creatureName: 'TestCaster', key: '_web_TestCaster' },
        { type: 'remove_target_effect', effectKey: 'web', source: 'TestCaster' },
      ],
      appliedRound: 1, // getCurrentCombatRound mocked → 1
      expiryRounds: 600,
      expireOnCreatureName: null,
      until: 'rest',
    };
    const restrainedEntry = {
      target: 'Zombie 1',
      effects: [{ type: 'condition', condition: 'restrained' }],
      appliedRound: 1,
      expiryRounds: 600,
      expireOnCreatureName: null,
      until: 'rest',
    };
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestCaster', KEY, [zoneEntry], campaignName,
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestCaster', KEY, [restrainedEntry], campaignName,
    );
    // Full queue accounting: zone clock (pre-loop) + ONE restrained clock for
    // the failed target = exactly TWO writes — the pre-fix racing second zone
    // write or any success-leg expiration would show up here.
    expect(keyWrites()).toHaveLength(2);
  });

  it('the armed clocks survive a new initiative roll and drain at a short rest — the tracking key clear closes the loop', async () => {
    await handle(
      { ...makeAction(), metaCtx: { targets: ['Zombie 1'] } },
      makePlayerStats(),
      campaignName,
      null,
    );
    const armed = keyWrites().flat();
    expect(armed).toHaveLength(2); // zone clock + ONE restrained clock

    // Serve the armed rows from the store so the sweeper sees them.
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) =>
      (name === 'TestCaster' && key === KEY ? armed : null));

    // Lane C universal ladder: a NEW INITIATIVE ROLL / board clear must NEVER
    // drain an hour-scale 'rest' class — the entries survive untouched.
    expect(sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster' })).toBe(0);

    // A short rest drains BOTH at once, running the armed clear effects: the
    // tracking key this handler wrote goes out as null and the queue is
    // rewritten empty — no waiting for the 600-round maturity (whichever seam
    // hits first wins).
    expect(sweepCombatScopedExpirations({ campaignName, ownerName: 'TestCaster', seam: 'shortRest' })).toBe(2);
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'TestCaster', '_web_TestCaster', null, campaignName,
    );
    const queueWrites = useRuntimeState.setRuntimeValue.mock.calls.filter(
      c => c[0] === 'TestCaster' && c[1] === KEY);
    expect(queueWrites.at(-1)[2]).toEqual([]);
  });
});