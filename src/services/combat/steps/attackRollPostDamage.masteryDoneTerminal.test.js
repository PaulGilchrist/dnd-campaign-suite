// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: masteryDone terminal-marker END-TO-END FIRING through the real 24-step chain
// (buildAttackRollDamageSteps) and the real single-path runner (actionPipeline createPipeline).
//
// Ownership split (cited, not re-pinned here):
//   wiring bytes (name/subscribe/emit/order, toppleMastery as sole 'mastery:done'
//   emitter) .......... attackRollDamageSteps.test.js golden census
//   runner mechanics (chaining, condition relay, ctx data merge, no-subscriber break)
//                     .. actionPipeline.test.js
//   THIS lane ......... INTEGRATION: real conditions + real wiring + real runner reach the
//   marker exactly once and stamp ctx._pipelineComplete — on both paths: t1 mastery-armed
//   (whole mastery tail fires, toppleMastery strictly before the marker) and t2 minimal
//   ctx (every mastery condition false → the runner relays each emit → marker still fires).
//   The historical 'cleave:check' subscription defect (unreachable in the single-path
//   runner — steps.find routed the event to cleaveMastery and never returned) can never
//   silently return: either the census bytes fail, or both runs here stop short of the marker.
//
// Method: bare imports, zero module mocks. Handlers are record-only spies returning inert
// { data: {} } — this lane owns FIRING POINT, not handler behavior (behavior lanes:
// -cleaveMastery/-tacticalMaster/-toppleMastery, cleaveOncePerTurn). The real masteryDone
// handler runs with the live ctx (pure marker: { data: { _pipelineComplete: true } }, merged
// onto ctx by the runner), so the stamp is honest. Campaign: test-campaign only.

import { describe, it, expect, vi } from 'vitest';
import { createPipeline } from '../actionPipeline.js';
import { buildAttackRollDamageSteps } from './attackRollDamageSteps.js';

// Assemble the REAL 24-step chain through the REAL runner; every handler is a spy that
// records its invocation and returns an inert { data: {} } (no modal → chain runs to end).
function runRealChain(ctx) {
  const spies = {};
  const order = [];
  const pipeline = createPipeline();
  for (const step of buildAttackRollDamageSteps()) {
    spies[step.name] = vi.fn(async () => {
      order.push(step.name);
      return step.name === 'masteryDone' ? step.handler(ctx) : { data: {} };
    });
    pipeline.step({ ...step, handler: spies[step.name] });
  }
  const resumeRef = { current: null };
  return { spies, order, run: () => pipeline.run('housekeeping:do', ctx, resumeRef) };
}

const MASTERY_TAIL = [
  'stalkersFlurryPostDamage',
  'cleaveMastery',
  'tacticalMaster',
  'toppleMastery',
  'masteryDone',
];

describe('masteryDone terminal marker — end-to-end through the real chain: fires once, strictly after mastery', () => {
  it('t1 mastery-armed OA: whole mastery tail fires in order — toppleMastery before the marker; marker fires exactly once and stamps _pipelineComplete', async () => {
    const ctx = {
      campaignName: 'test-campaign',
      attack: { name: 'Greataxe', weaponType: 'melee', damage: '1d12' },
      playerStats: { name: 'Testinator', automation: { passives: [], actions: [] } },
      setSecondaryTargetModal: () => {},
      hit: true,
    };
    const { spies, order, run } = runRealChain(ctx);

    await run();

    // Exact tail sequence: stalkersFlurry → cleave → tactical → topple → marker. The
    // order array IS the call sequence (the runner awaits each handler before the next),
    // so it pins toppleMastery resolving strictly before masteryDone.
    expect(order.slice(-MASTERY_TAIL.length)).toEqual(MASTERY_TAIL);
    expect(spies.masteryDone).toHaveBeenCalledTimes(1);
    expect(ctx._pipelineComplete).toBe(true);
  });

  it('t2 minimal non-mastery ctx: every mastery condition false → tail relays, marker still fires exactly once and stamps _pipelineComplete', async () => {
    const ctx = {
      campaignName: 'test-campaign',
      playerStats: {},
    };
    const { order, run } = runRealChain(ctx);

    await run();

    // Exact firing path (subsumes the not-called/exactly-once pins: the order array
    // records EVERY handler invocation): these five real steps fire, the whole mastery
    // tail relays (condition-false → runner jumps to its emit), marker closes the chain.
    expect(order).toEqual(['housekeeping', 'buildContext', 'targetEffects', 'superiorityDieBonuses', 'featureRiders', 'masteryDone']);
    expect(ctx._pipelineComplete).toBe(true);
  });
});
