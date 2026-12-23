// @maintained-by-ai 2026-11-28
// Lane: ROUTING DECISIONS of buildPipelineForAction (index.js) ONLY — which builder is
// assembled for which action shape, and the no-write pin for the removed SSE
// milestone lane.
// Step internals are CITED, never re-pinned here: attack census lives in
// attackRollDamageSteps.test.js (#1039 template), observer bodies in observers.test.js.
// (The spell-lane census lane directSpellDamageSteps-structure.test.js was deleted
// 2026-12-22 WITH the dead spell lane — S72/#1149, record in index.js:37-57.)
//
// Mock discipline (#744/#786): the step-builder and the log-observer factory are
// inert spies returning a distinguishable sentinel lane (two chained steps, unique
// recorder names). No real step body ever executes here; routing is falsifiable because
// the RIGHT spy must be called once (zero args — builders take none, exact-bytes #993),
// the WRONG spies never, and the executed recorder must byte-equal the lane's sentinel
// sequence (pins which pipeline was assembled #1022 + step registration count/order).
//
// SSE milestone observers (sseObservers.js + POST /pipeline-event) were REMOVED
// 2026-11-18: the wildcard change-data POST route (mounted before the dedicated
// pipeline-events router) swallowed every milestone POST and persisted a readerless
// `pipeline-event` ghost bucket that re-hydrated on every connect; the intended
// pipeline-<campaign>-<key> SSE lane never fired and nothing read it. The pin below
// keeps the write lane dead: a full chain run must issue ZERO fetches.
//
// Routing table census (every reachable branch of selectStepBuilders):
//   attack : type==='weapon_attack' | weaponType | (damage|damageExpression|hasDamage
//            when not spell) — attack wins precedence even when spellType also present
//   none   : no damage, no weapon flags (and degenerate undefined action) → zero
//            steps, log observers still registered. ALSO every spell-flagged raw
//            shape (type==='spell' | spellType | autoDamageSchool, with or without
//            damage): the direct-spell lane was DELETED 2026-12-22 (S72/#1149, owner
//            ruling — production-dead on two bars: never assembled [buildNormalizedAttack
//            stamps weaponType unconditionally → the attack lane always wins] and never
//            run ['spell:do' had no emitter; both production run() sites start
//            'housekeeping:do']). The four former spell-arm shapes are pinned below as
//            zero-step rows; isAttackRollAction's spell guards keep spell-flavored
//            damage OUT of the attack lane (they fall to zero steps, not attack steps).
//   generic: REMOVED (fix #1063/#1064, verified dead-by-removal here). buildGenericSteps
//            was aspirational-from-birth: wired in the same commit that added it
//            (9447923a2) yet unreachable at every predicate since — :39 claims ALL bare
//            damage (damage/damageExpression/hasDamage rows above are permanent ABSORPTION
//            pins of the generic lane's former target shapes), :45 captured every
//            spell-flagged escape, so the old :47 arm was the empty set; and its chain
//            started at 'generic:do', never run by production callers ('housekeeping:do'
//            only). Builder file genericSteps.js + lane golden genericSteps.test.js
//            (#1063) removed with it; the lane's roll contract is absorbed verbatim by
//            attackRollDamageCalc.js:62-67 (the spell-lane twin of that absorption was
//            deleted with the spell lane, S72/#1149). The genericBuilder spy/mock is
//            removed with the module — re-adding a generic lane requires re-adding a
//            routed producer plus fresh falsifiable rows here, not a resurrected empty arm.
//
// old→new map (old 9 tests → new 2):
//   :5-11 toHaveProperty smoke + :13-16/:18-21/:23-26/:75-81 expect(run).toBeDefined()
//   (assert nothing about registration #1048) + :28-31/:83-90/:92-98 (toBeDefined proves
//   nothing) → routing table test below (each old weapon-shape fixture is a distinct
//   falsifiable row) + the zero-fetch pin for the removed SSE lane below.
//   :33-36 spell fixture → spell row of the routing table.
//   :38-47 'spell pipeline includes featureRiders step' weak toContain + one lessThan →
//   REMOVED per applied rec #1048: strictly subsumed by the golden census in
//   directSpellDamageSteps-structure.test.js (exact ordered [name, subscribe, emit] for
//   all 6 spell steps, spellFeatureRiders idx 3 before spellOverchannel idx 4) — that
//   file was deleted 2026-12-22 with the spell lane itself (S72/#1149).
//   :67-73 'runs through weapon damage steps without error' → REMOVED: it executed REAL
//   step bodies (illegal here #744); the sentinel-chain run below proves wiring instead.
//   2026-11-28 pass: audit confirms 12 routing rows map 1:1 to selectStepBuilders
//   branches (no drop); zero-fetch test's observer pin upgraded from
//   toHaveBeenCalledWith(ctx, expect.anything(), …) to the full literal call list
//   (both steps, exact (ctx, result, event) bytes) — registration now proven LIVE,
//   not just invoked.
//   2026-12-22 pass (S72/#1149): the direct-spell lane was DELETED (owner ruling,
//   Class E — production-dead: never assembled + never run; full record in index.js
//   and .opencode/plans/fixpass-1149-spell-lane-dead-code-delete.md). The four
//   spell routing rows are NOT deleted-to-pass — they are the falsifiers of the
//   removal: each former spell shape now assembles ZERO steps (rows flipped to 'none'
//   below, exact same action bytes), and the spellBuilder spy/mock went with the
//   module. Re-adding a spell lane requires re-adding a routed producer plus fresh
//   falsifiable rows here.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const S = vi.hoisted(() => {
  const executed = [];
  const lane = (prefix) => [
    {
      name: `${prefix}-1`,
      subscribe: 'chain:start',
      emit: 'chain:mid',
      handler: vi.fn(() => { executed.push(`${prefix}-1`); return { data: {} }; }),
    },
    {
      name: `${prefix}-2`,
      subscribe: 'chain:mid',
      emit: 'chain:end',
      handler: vi.fn(() => { executed.push(`${prefix}-2`); return { data: {} }; }),
    },
  ];
  const logObserverHandler = vi.fn();
  return {
    executed,
    attackBuilder: vi.fn(() => lane('attack')),
    logObserverHandler,
    createObservers: vi.fn(() => [{ event: '*', handler: logObserverHandler }]),
  };
});

import { buildPipelineForAction } from './index.js';

vi.mock('./attackRollDamageSteps.js', () => ({ buildAttackRollDamageSteps: S.attackBuilder }));
vi.mock('./observers.js', () => ({ createObservers: S.createObservers }));

const BUILDERS = {
  attack: S.attackBuilder,
};

// Distinguishable fixtures (#1022): each row pins ONE router branch, verbatim.
const ROUTING_ROWS = [
  ['weapon_attack type alone (no damage) → attack', { name: 'Greataxe', type: 'weapon_attack' }, 'attack'],
  ['weaponType alone (no damage) → attack', { name: 'Longsword', weaponType: 'one-handed' }, 'attack'],
  ['bare damage → attack', { name: 'Greataxe', damage: '1d12' }, 'attack'],
  ['damageExpression → attack', { name: 'Shortsword', damageExpression: '1d6+3' }, 'attack'],
  ['hasDamage flag → attack', { name: 'Unarmed Strike', hasDamage: true }, 'attack'],
  ['weapon+spell flags → attack wins precedence', { name: 'Shadow Blade', weaponType: 'longsword', spellType: 'spell' }, 'attack'],
  // S72/#1149 removal falsifiers — the four former spell-arm shapes, same action bytes,
  // now ZERO steps (the spell lane is gone; the attack-lane spell guards keep
  // spell-flavored damage out of the attack lane).
  ['type spell (no damage) → no builder, no steps', { name: 'Magic Missile', type: 'spell' }, 'none'],
  ['spellType alone (no damage) → no builder, no steps', { name: 'Fireball', spellType: 'spell' }, 'none'],
  ['autoDamageSchool alone (no damage) → no builder, no steps', { name: 'Sacred Flame', autoDamageSchool: 'radiant' }, 'none'],
  ['spell damage stays out of attack lane → no builder, no steps', { name: 'Green-Flame Blade', damage: '2d8', autoDamageSchool: 'fire' }, 'none'],
  ['non-damage action → no builder, no steps', { name: 'Dash' }, 'none'],
  ['degenerate undefined action → no builder, no steps', undefined, 'none'],
];

function reArm() {
  // determinism re-arm (#1057): mockClear() wipes call history but preserves the
  // sentinel implementations (clearAllMocks would destroy the builder factory).
  [
    S.attackBuilder,
    S.createObservers,
    S.logObserverHandler,
  ].forEach((spy) => spy.mockClear());
  S.executed.length = 0;
}

beforeEach(reArm);

describe('buildPipelineForAction — router: which pipeline is assembled', () => {
  it('routes every action shape to exactly one builder and registers its steps in order (full routing table)', async () => {
    for (const [label, action, lane] of ROUTING_ROWS) {
      reArm();

      const pipeline = buildPipelineForAction(action, {});
      await pipeline.run('chain:start', {}, { current: null });

      for (const [name, spy] of Object.entries(BUILDERS)) {
        if (name === lane) {
          expect(spy, label).toHaveBeenCalledTimes(1);
          expect(spy.mock.calls[0], label).toEqual([]); // builders take zero args — exact bytes
        } else {
          expect(spy, `${label} (wrong builder ${name})`).not.toHaveBeenCalled();
        }
      }
      // Which pipeline ran, proven by executed sentinel identity; [] pins zero-step assembly.
      expect(S.executed, label).toEqual(lane === 'none' ? [] : [`${lane}-1`, `${lane}-2`]);
    }
  });
});

describe('buildPipelineForAction — removed SSE milestone write lane stays dead', () => {
  const ATTACK = { name: 'Greataxe', damage: '1d12' };

  it('a full chain run issues ZERO fetches even with campaignName present, and log observers still register', async () => {
    // 2026-11-18 ghost-key eviction (pipeline-event backlog): the SSE observers used
    // to POST every pipeline event to /api/campaigns/<c>/pipeline-event — swallowed
    // by the change-data wildcard into a readerless `pipeline-event` bucket that
    // lingered across resolved chains and re-hydrated on every connect. Nothing may
    // write that lane again; log rows still ride observers.js (registration pinned).
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const ctx = { attack: ATTACK, setPopupHtml: vi.fn() };
      const pipeline = buildPipelineForAction(ATTACK, { name: 'Gimli', campaignName: 'test-campaign' });
      await pipeline.run('chain:start', ctx, { current: null });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(S.createObservers).toHaveBeenCalledTimes(1);
      expect(S.createObservers.mock.calls[0]).toEqual([]);
      // Full-literal registration tripwire: the handler is live on the assembled
      // pipeline, firing once per executed step with (ctx, result, triggeringEvent).
      // ctx is byte-unchanged (each sentinel returns empty data), so the whole call
      // list is pinned — reordering/dropping steps or unwiring observers breaks it.
      expect(S.logObserverHandler.mock.calls).toEqual([
        [ctx, { data: {} }, 'chain:start'],
        [ctx, { data: {} }, 'chain:mid'],
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
