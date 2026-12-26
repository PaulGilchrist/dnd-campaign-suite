// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * LIVE-ROW lane: the real 2024 Crusher "Push" disk row
 * (public/data/2024/feats.json) fired end-to-end through the REAL production
 * chain — featBuffService.computeFeatBuffs → rules.js addFeatFeatures row
 * shape → collectAutomationFromFeatures (buildAttackInfo/attack_rider +
 * routeAttackRider) → crusher.handler. No hand-built options anywhere: the
 * options envelope is whatever the synthesizer produces FROM THE DISK ROW.
 *
 * WHY THIS LANE EXISTS (run2#3474, test-maintain-bugs.md:301): the row
 * originally authored a bare `effect:'push', distance:'5 ft',
 * sizeLimit:'one_size_larger'` with NO options/effects array.
 * resolveAttackRiderOptions (automationInfoBuilder/attack.js) synthesizes
 * options only from `options` arrays, the reduce_speed/push_or_prone
 * defaults, or `effects` arrays → a bare `effect:'push'` collected
 * `options: []` → the options gate in applyCrusherRiderMove
 * (`!crusherFeat.options?.length`) REFUSED → the real feat's push NEVER
 * fired. The removed seam fixture (useAttackDamageResolution.feats.test.js,
 * shed in 22142c4ba) masked this with a hand-built options array — that
 * shape must NOT come back. Owner ruling 2026-12-14 "8: A": DATA-side fix —
 * the row authors the effects array matching the working Charge Attack push
 * entry's exact field names (option/distance/sizeLimit); the synthesizer
 * stays narrow, no code change. These pins drive the LIVE row so the dead
 * face can never return unnoticed; the book-rule bytes (5 ft, one size
 * larger) ride through the end-to-end handler test below.
 *
 * Production naming fact (test-maintain-backlog.md:1655): the benefit row
 * parses through parse2024OtherBenefit's GENERIC branch (type 'utility' —
 * NOT the Tavern Brawler `includes('Push') && type === 'action'` branch),
 * so the collected passive carries the BENEFIT name 'Push' — latch
 * `_Push_usedRound`, te source 'Push'.
 *
 * Lane ownership: the parse lane (utility passthrough, TB name probes) is
 * owned by featBuffService.computeFeatBuffs.2024.test.js; the handler
 * internals (condition gates, latch cycle, corrupt-latch fail-closed,
 * enhanced-critical leg) by crusher.test.js. This file owns ONLY the
 * live-row chain: disk row → parse → collector synthesis → handler fire.
 *
 * Mock audit: the same five I/O seams as crusher.test.js (runtime store,
 * damageUtils, combatData, logService, expirations). The parse/collector/
 * builder/router chain is REAL (pure data transforms, no mocks).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks (step I/O seams only — the data chain stays real) ───────

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// Faithful to useRuntimeState.js (crusher.test.js shape + deleteRuntimeKey
// for writeTargetEffectsBucket's empty-bucket branch, never taken here).
const runtimeStore = {};
const runtimeWrites = [];
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (characterKey, propertyName) =>
    runtimeStore[`${characterKey}:${propertyName}`] ?? null,
  setRuntimeValue: (characterKey, propertyName, value, campaignName) => {
    runtimeWrites.push([characterKey, propertyName, value, campaignName]);
    runtimeStore[`${characterKey}:${propertyName}`] = value;
  },
  deleteRuntimeKey: (characterKey, propertyName) => {
    delete runtimeStore[`${characterKey}:${propertyName}`];
  },
}));

// ── Real chain imports ────────────────────────────────────────────

import feats2024 from '../../../../../public/data/2024/feats.json';
import { computeFeatBuffs } from '../../../character/featBuffService.js';
import { collectAutomationFromFeatures } from '../../automation/automationCollector.js';
import { crusher } from './crusher.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

// ── Fixtures ──────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const ATTACKER = 'Barbarian1';
const ROUND = 3;
const PREV = { formula: '1d8+5', total: 9 };

// The LIVE disk row (same bytes the server serves at /data/2024/feats.json
// and loadFeatData fetches for 2024 characters).
const CRUSHER_FEAT = feats2024.find(f => f.name === 'Crusher');

// The collected passive envelope the production chain yields from the disk
// row: computeFeatBuffs (per-feat parse, as computeAllFeatBuffs runs it for
// rules '2024') → the rules.js addFeatFeatures allFeatures row shape → the
// real collector.
function collectLiveCrusherPassives() {
  const { features } = computeFeatBuffs(CRUSHER_FEAT, '2024');
  const pushFeature = features.find(f => f.name === 'Push');
  const allFeaturesRow = {
    name: pushFeature.name,
    description: pushFeature.description || '',
    type: pushFeature.type || 'passive',
    source: 'feat',
    automation: pushFeature.automation,
    featName: pushFeature.featName,
  };
  const { passives } = collectAutomationFromFeatures([allFeaturesRow], { name: ATTACKER, level: 5 });
  return passives.find(a => a.type === 'attack_rider' && a.trigger === 'bludgeoning_damage_hit');
}

function makeCtx(passives) {
  return {
    campaignName: CAMPAIGN,
    playerStats: { name: ATTACKER, automation: { passives } },
    attack: { damageType: 'bludgeoning' },
  };
}

function writtenEffects() {
  return (runtimeWrites.filter(w => w[1] === 'targetEffects').slice(-1)[0] || [])[2] || [];
}

// ── Tests ─────────────────────────────────────────────────────────

describe('crusher live 2024 disk row (run2#3474)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    runtimeWrites.length = 0;
    getCombatContext.mockResolvedValue({ creatures: [] });
    getTargetFromAttacker.mockReturnValue({ name: 'Goblin' });
    getCurrentCombatRound.mockReturnValue(ROUND);
  });

  it('the live row parses through the generic branch (passive named "Push") and the real collector synthesizes the Push 5 ft option — the dead-face pin (pre-fix: options [] refused at the options gate)', () => {
    // parse2024OtherBenefit: the row's benefit type is 'utility', so the
    // Tavern Brawler `includes('Push') && type === 'action'` probe cannot
    // fire and the GENERIC branch wins — the BENEFIT name 'Push' reaches the
    // collector (it drives the _Push_usedRound latch key and te source).
    // If this ever flips, the find below and the e2e latch pin both fail loudly.
    const { features } = computeFeatBuffs(CRUSHER_FEAT, '2024');
    expect(features.find(f => f.name === 'Push')).toBeDefined();

    // routeAttackRider: a truthy trigger lands the rider in the passives
    // bucket applyCrusherRiderMove scans, and the live effects array yields
    // the recognized option envelope (name defaulted from the parsed
    // distance; sizeLimit carried through). Pre-fix this array was [] — the
    // dead face: the options gate refused and the real feat's push never fired.
    const passive = collectLiveCrusherPassives();
    expect(passive).toBeDefined();
    expect(passive).toMatchObject({
      type: 'attack_rider',
      name: 'Push',
      effect: 'push',
      trigger: 'bludgeoning_damage_hit',
      oncePerTurn: true,
    });
    expect(passive.options).toEqual([
      { name: 'Push 5 ft', effect: 'push', value: 5, sizeLimit: 'one_size_larger' },
    ]);
  });

  it('the live row fires end-to-end: the options gate passes and the handler writes the exact push targetEffect + round latch, logging nothing', async () => {
    const passive = collectLiveCrusherPassives();
    const ctx = makeCtx([passive]);
    expect(crusher.condition(ctx)).toBe(true);

    const result = await crusher.handler(ctx, PREV);
    expect(result).toEqual({ data: PREV }); // the rider never reforges prevData

    // Exactly two writes: the push targetEffect and the round latch.
    expect(runtimeWrites).toHaveLength(2);
    expect(writtenEffects()).toEqual([
      {
        target: 'Goblin',
        source: 'Push',
        option: 'Push 5 ft',
        effect: 'push',
        value: 5,
        sizeLimit: 'one_size_larger',
        noOpportunityAttacks: false,
        duration: 'until_start_of_next_turn',
      },
    ]);
    expect(runtimeWrites.find(w => w[1] === '_Push_usedRound')).toEqual(
      [ATTACKER, '_Push_usedRound', { round: ROUND, activeCreature: ATTACKER }, CAMPAIGN]
    );
    // The move leg logs nothing and schedules no expiration (both belong to
    // the enhanced-critical leg, owned by crusher.test.js).
    expect(addEntry).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
  });
});