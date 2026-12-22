// @maintained-by-ai 2026-12-14
//
// ── HEALER-FEAT TEND-TO LANE — healingHandler.js handleFlatHeal healer_kit face ──
// SUBJECT of this file: the 5e Healer feat's benefit-2 tend heal — the flat
// lane's 'healer_kit' face (public/data/feats.json: type 'healing',
// healExpression '1d6 + 4 + healer_kit', uses:null → handleFlatHeal dispatch).
// Production caller: src/services/automation/index.js `healing:` →
// handleHealing → handle() → handleFlatHeal.
//
// Owner formula ruling 2026-12-14: the heal computes 1d6 + 4 + the TARGET's
// maximum number of Hit Dice — the disk expression's 'healer_kit' token
// resolves through automationExpressions.js's optional extraTokens binding
// (the resolver's ONLY target-derived token) to the addend:
//   - self: playerStats.level (5e law: one Hit Die per level, PHB ch.8/9)
//   - monster row: combatSummary row monsterIndex → monsters.json hit_dice
//     leading die count (all 636 disk rows are 'Nd…'-shaped)
//   - PC: character-file level via fetchTargetCharacterData
// Unresolvable → no binding → the token survives verbatim → the lane's
// existing roll-null console.error refusal (never a fabricated 0).
//
// Benefit-2 per-creature rest latch ("The creature can't regain hit points
// from this feat again until it finishes a short or long rest") — the SP-091
// Prayer-of-Healing idiom: the latch lives on the TARGET's own runtime store
// (HEALER_KIT_TENDED_KEY 'healerKitTended'); the gate refuses BEFORE any roll
// (log row + popup, zero side effects); the stamp lands on every completed
// tend (the lane's spend-on-zero law). The rest-side clearance is pinned by
// restRules.healer-kit-tend-latch.test.js (both seams).
//
// Sibling suites on this module (do NOT duplicate their lanes):
//   healingHandler.targeted.test.js → handleUsesHealing / handleUsesExpression /
//         handleFlatHeal general faces — its refusal family carries the
//         healer_kit MISSING-HD-SOURCE face (no board row, no character file)
//   healingHandler.battleMedic.test.js → the 2024 feat's handleHealersKit kit
//         seam ('ally_hit_die + proficiency_bonus' — a DIFFERENT, already-
//         resolvable lane; never touched here)
//   healingHandler.test.js / .secondWind / .tacticalShift / .monk /
//         .handOfHealing.* / .touchTargetLiveHp → self/monk lanes
//
// Deterministic: all seams mocked, no timers, inert fetch from setup (the PC
// face re-stubs it per-test; beforeEach restores the default).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, rollExpression: vi.fn(), rollExpressionMaximized: vi.fn() }
});

vi.mock('../../../character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../common/healingRoll.js', () => ({
  applyHealingDirectly: vi.fn(),
  logHealingToSSE: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  resolveHealingBonusesWithDetails: vi.fn(),
  markFortifiedHealthUsed: vi.fn(),
  hasHealingMaximization: vi.fn(),
  hasHealingMaximizationForTarget: vi.fn(),
  hasRerollHealingOnes: vi.fn(),
  hasTacticalShift: vi.fn(() => false),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/restRules.js', () => ({
  getHitDieSize: vi.fn(),
  computeHitDieRecovery: vi.fn(),
}));

// The tend face reads the live combatSummary cache for the target row
// (monsterIndex leg + max-HP row leg); mocked so each face seeds its own board.
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

// The monster face resolves hit_dice through the cached monsters.json loader.
vi.mock('../../../ui/dataLoader.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, loadMonsters: vi.fn() }
});

// The latch refusal writes its campaign-log row through logFeatureRefusal →
// addEntry; mocked so the refusal row is assertable.
vi.mock('../../../ui/logService.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, addEntry: vi.fn(() => Promise.resolve({})) }
});

// ── Imports ────────────────────────────────────────────────────

import { handle } from './healingHandler.js';
import { HEALER_KIT_TENDED_KEY } from './healingHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as dataLoader from '../../../ui/dataLoader.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHealer',
    level: 5,
    proficiency: 3,
    currentHitPoints: 10,
    maxHitPoints: 20,
    hitPoints: 20,
    abilities: [{ name: 'Constitution', bonus: 2 }],
    ...overrides,
  };
}

// The 5e Healer feat's disk automation block (public/data/feats.json:266-273).
function makeHealerAction(overrides = {}) {
  return {
    name: 'Healer',
    automation: {
      type: 'healing',
      healExpression: '1d6 + 4 + healer_kit',
      action: 'action',
      uses: null,
      recharge: 'short_rest',
      casting_time: '1 action',
      ...overrides,
    },
  };
}

// Key-based bucket mock (the battleMedic/targeted idiom): the tend face reads
// 'healerKitTended' (latch gate), 'currentHitPoints' (the apply fixture's
// target-HP truth) and 'hitPoints' (resolveTargetMaxHp's bucket leg).
function runtimeBuckets(buckets) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => buckets[name]?.[key]);
}

// Clamp-faithful apply fixture (the targeted.test.js mirror): max from the 5th
// targetMaxHp argument (falling back to playerStats.hitPoints), current from
// the target's currentHitPoints bucket — actualHeal/description/SSE rows
// compute per fixture.
function installClampFixture() {
  healingRoll.applyHealingDirectly.mockImplementation((ps, targetName, amount, _campaign, targetMaxHp) => {
    const maxHp = targetMaxHp ?? ps.hitPoints;
    const stored = runtimeState.getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = stored != null && stored !== '' ? Number(stored) : maxHp;
    const newHp = Math.min(maxHp, currentHp + amount);
    return { newHp, maxHp, actualHeal: newHp - currentHp };
  });
}

// Default inert character-fetch (setup.js shape): ok + {} — fetchTargetCharacterData
// returns {} (no level), so the PC leg stays honestly unresolvable unless a test
// re-stubs fetch with a level-carrying character file.
function stubCharacterFetch(body) {
  const spy = vi.fn(() => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(body),
  }));
  vi.stubGlobal('fetch', spy);
  return spy;
}

// ── Tests ──────────────────────────────────────────────────────

describe('healingHandler healer-feat tend lane (handleFlatHeal healer_kit face)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    diceRoller.rollExpressionMaximized.mockReturnValue({ total: 8, rolls: [8], modifier: 0 });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    automationService.hasHealingMaximizationForTarget.mockReturnValue(false);
    automationService.hasRerollHealingOnes.mockReturnValue(false);
    combatData.getCombatSummary.mockReturnValue(null);
    dataLoader.loadMonsters.mockResolvedValue([]);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Ally' } });
    installClampFixture();
    stubCharacterFetch({});
  });

  // ── The addend resolution faces (owner formula ruling) ──────────

  it('monster target: healer_kit resolves to the hit_dice leading die count — exact formula, heal, SSE row, and latch stamp', async () => {
    // monsters.json shape: hit_dice '2d8 + 2' → the max-Hit-Dice COUNT is 2
    // (the leading integer; the '+ 2' CON bonus is not a die count).
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Goblin', type: 'npc', monsterIndex: 'goblin', maxHp: 7 }],
    });
    dataLoader.loadMonsters.mockResolvedValue([{ index: 'goblin', name: 'Goblin', hit_dice: '2d8 + 2' }]);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    runtimeBuckets({ Goblin: { currentHitPoints: 2 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    // The token resolved INSIDE the rolled formula: the roller receives
    // '1d6 + 4 + 2' — the owner's ruling shape (1d6 + 4 + target max HD).
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6 + 4 + 2');
    expect(dataLoader.loadMonsters).toHaveBeenCalledTimes(1);
    // Monster row leg: the row max (7) is the 5th clamp argument.
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'Goblin', 5, campaignName, 7],
    ]);
    expect(healingRoll.logHealingToSSE.mock.calls).toEqual([[campaignName, {
      targetName: 'Goblin',
      sourceName: 'Healer',
      actualHeal: 5,
      newHp: 7,
      maxHp: 7,
      rollInfo: '1d6 + 4 + 2=5 (5)',
      maximize: false,
      healingName: 'Healer',
      bonusDetails: [],
    }]]);
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Healer',
        automationType: 'healing',
        description: 'Healer: 1d6 + 4 + 2=5 (5) — Regained 5 HP',
      },
    });
    // The latch stamp (benefit 2): the tended creature's own store.
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Goblin', HEALER_KIT_TENDED_KEY, true, campaignName],
    ]);
  });

  it('PC target on a live board (player row, no monsterIndex): the addend is the character-file level', async () => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Ally', type: 'player' }],
    });
    const fetchSpy = stubCharacterFetch({ name: 'Ally', level: 7 });
    runtimeBuckets({ Ally: { hitPoints: 30, currentHitPoints: 10 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    // 5e law: a PC's maximum Hit Dice count equals its level (one Hit Die per
    // level) — the character file is the level's source (the same idiom
    // resolveTargetHitDieSize uses).
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6 + 4 + 7');
    // Player row: resolveTargetMaxHp falls to the bucket 'hitPoints' leg (30).
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'Ally', 5, campaignName, 30],
    ]);
    expect(result.payload.description).toBe('Healer: 1d6 + 4 + 7=5 (5) — Regained 5 HP');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Ally', HEALER_KIT_TENDED_KEY, true, campaignName],
    ]);
  });

  it('PC target out of combat (no board row): the addend is still the character-file level', async () => {
    combatData.getCombatSummary.mockReturnValue(null);
    stubCharacterFetch({ name: 'Ally', level: 4 });
    runtimeBuckets({ Ally: { hitPoints: 30, currentHitPoints: 10 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6 + 4 + 4');
    expect(result.payload.description).toBe('Healer: 1d6 + 4 + 4=5 (5) — Regained 5 HP');
  });

  it('self target: the addend is playerStats.level — no character fetch, no board read', async () => {
    targetResolver.resolveTarget.mockResolvedValue(null); // silent self-default (lane quirk)
    const fetchSpy = stubCharacterFetch({});
    runtimeBuckets({ TestHealer: { currentHitPoints: 10 } });

    const ps = makePlayerStats({ level: 9 });
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6 + 4 + 9');
    // The self leg reads playerStats.level directly — the character fetch
    // (the PC-leg idiom) must NOT fire for the healer's own name.
    expect(fetchSpy).not.toHaveBeenCalled();
    // resolveTargetMaxHp: no row, no bucket max → the explicit undefined 5th
    // argument (healingRoll's SELF-law fallback governs).
    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'TestHealer', 5, campaignName, undefined],
    ]);
    expect(result.payload.description).toBe('Healer: 1d6 + 4 + 9=5 (5) — Regained 5 HP');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['TestHealer', HEALER_KIT_TENDED_KEY, true, campaignName],
    ]);
  });

  // fixpass#1084 (owner ruling 2026-12-22): the spell-scoped Disciple of Life
  // bonus is stripped from the tend (resolveFeatureHealBonuses) — the mocked
  // +2 is gone. The rollInfo's '+ 2' is the healer_kit target addend (the
  // goblin's 2 Hit Dice), NOT a bonus — it stands.
  it('strips the spell-scoped Disciple of Life bonus from the tend amount', async () => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Goblin', type: 'npc', monsterIndex: 'goblin', maxHp: 20 }],
    });
    dataLoader.loadMonsters.mockResolvedValue([{ index: 'goblin', hit_dice: '2d8' }]);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Goblin' } });
    automationService.resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: [{ name: 'Disciple of Life', amount: 2 }] });
    runtimeBuckets({ Goblin: { currentHitPoints: 5 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(healingRoll.applyHealingDirectly.mock.calls).toEqual([
      [ps, 'Goblin', 5, campaignName, 20],
    ]);
    expect(result.payload.description).toBe('Healer: 1d6 + 4 + 2=5 (5) — Regained 5 HP');
  });

  // ── Unresolvable-HD refusal faces (loud, never a fabricated 0) ──

  it.each([
    { case: 'empty hit_dice', hitDice: '' },
    { case: 'hit_dice without a leading die count', hitDice: 'd8' },
  ])('monster row with unparseable hit_dice ($case): loud refusal, zero side effects', async ({ hitDice }) => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Weird', type: 'npc', monsterIndex: 'weird', maxHp: 9 }],
    });
    dataLoader.loadMonsters.mockResolvedValue([{ index: 'weird', hit_dice: hitDice }]);
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Weird' } });
    runtimeBuckets({ Weird: { currentHitPoints: 1 } });
    // The real roller returns null for the verbatim '1d6 + 4 + healer_kit'
    // (probe-verified 2026-12-14) — the mock mirrors that contract.
    diceRoller.rollExpression.mockReturnValue(null);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(result).toBeNull();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('[healingHandler] Healer: rollExpression returned null for resolved expression "1d6 + 4 + healer_kit"'),
    );
    expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
    expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('custom-NPC row (no monsterIndex) and no character file: loud refusal — the addend is never guessed', async () => {
    // npcCombatService.buildNPCCreature rows carry neither monsterIndex nor a
    // hit-die face; the inert fetch yields {} (no level) — unresolvable.
    combatData.getCombatSummary.mockReturnValue({
      creatures: [{ name: 'Custom NPC', type: 'npc', maxHp: 9 }],
    });
    targetResolver.resolveTarget.mockResolvedValue({ target: { name: 'Custom NPC' } });
    runtimeBuckets({ 'Custom NPC': { currentHitPoints: 1 } });
    diceRoller.rollExpression.mockReturnValue(null);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(result).toBeNull();
    // The monster leg never fires (no index → no monsters.json lookup); the
    // PC leg tried and found no level.
    expect(dataLoader.loadMonsters).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('[healingHandler] Healer: rollExpression returned null'),
    );
    expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  // ── Benefit-2 per-creature rest latch ───────────────────────────

  it('a latched target refuses the tend BEFORE any roll — refusal log row + popup, zero side effects, no re-stamp', async () => {
    runtimeBuckets({ Ally: { healerKitTended: true, hitPoints: 30, currentHitPoints: 5 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith('Ally', HEALER_KIT_TENDED_KEY, campaignName);
    // The disk text verbatim as the human face.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Healer',
        automationType: 'healing',
        description: "Ally can't regain hit points from this feat again until it finishes a short or long rest.",
      },
    });
    // Playbook §5 refusal row (the gateTrackedUses exemplar): logged, zero spend.
    expect(logService.addEntry.mock.calls).toEqual([[campaignName, {
      type: 'automation',
      automationType: 'healer_refused',
      reason: 'healer_kit_latched',
      characterName: 'Ally',
      abilityName: 'Healer',
      description: "Healer refused: Ally can't regain hit points from this feat again until it finishes a short or long rest. Nothing spent.",
      timestamp: expect.any(Number),
    }]]);
    // Zero-side-effect refusal: the gate precedes the HD resolution entirely.
    expect(dataLoader.loadMonsters).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(healingRoll.applyHealingDirectly).not.toHaveBeenCalled();
    expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  it('the latch is token-scoped: a latched target still receives a tokenless flat heal, unstamped', async () => {
    runtimeBuckets({ Ally: { healerKitTended: true, hitPoints: 30, currentHitPoints: 5 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction({ healExpression: '1d8' }), ps, campaignName, null);

    // The gate keys on the 'healer_kit' token only — another flat heal is untouched.
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
    expect(healingRoll.applyHealingDirectly).toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    // No stamp: the tend latch belongs to the healer_kit face alone.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(result.payload.description).toContain('Regained 5 HP');
  });

  it('a zero-delta tend (target at full HP) still stamps the latch — the lane\'s spend-on-zero law', async () => {
    runtimeBuckets({ Ally: { hitPoints: 30, currentHitPoints: 30 } });

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(result.payload.description).toContain('Already at full HP');
    expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
      ['Ally', HEALER_KIT_TENDED_KEY, true, campaignName],
    ]);
  });

  it('a refused tend (unresolvable expression) does NOT stamp — zero latch mutation on refusal', async () => {
    combatData.getCombatSummary.mockReturnValue(null);
    runtimeBuckets({ Ally: { hitPoints: 30, currentHitPoints: 5 } });
    // Inert fetch {} → no level → unresolvable; roller null (real contract).
    diceRoller.rollExpression.mockReturnValue(null);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const ps = makePlayerStats();
    const result = await handle(makeHealerAction(), ps, campaignName, null);

    expect(result).toBeNull();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});