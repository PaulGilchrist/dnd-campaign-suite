// @maintained-by-ai 2026-12-04
/* ------------------------------------------------------------------ */
/*  executeSpellCast GENERIC-HEAL lane — MONSTER combatSummary-row     */
/*  law (resolveTargetHpBounds tier 3).                                */
/*                                                                     */
/*  Regression pin for bug-heal-spells-never-heal-board-monsters:      */
/*  a picker-targeted (metaCtx.targetName) heal at an EB-joined board  */
/*  monster used to build a NAME-ONLY target; the bounds resolver read */
/*  only runtime 'hitPoints' buckets (never stamped for monsters —     */
/*  CLA-303: monster HP truth is the cs row) and the PC roster         */
/*  snapshot, loud-skipping CONSOLE-ONLY while the slot stayed paid    */
/*  and the canonical spell row logged. Now the non-player target      */
/*  resolves against its OWN board row (the tier this docblock always  */
/*  promised, mirroring hpModifier.js modifyHitPoints' non-player      */
/*  branch), clamping and landing honestly (the runtime-bucket CONTROL */
/*  face from the bug report).                                         */
/*                                                                     */
/*  Setup mirrors index.genericHealFortified.test.js byte-for-byte at  */
/*  the mock factories (only leaves mocked; the unit under test is     */
/*  ./index.js REAL). Campaign lockdown: 'test-campaign' only.         */
/* ------------------------------------------------------------------ */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
  checkCompelledDuelAttackExpiry: vi.fn(),
}));

vi.mock('../../../features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../rules/spells/postCastHealService.js', () => ({
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve()),
  triggerPostCastAllyHeals: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../features/smiteOfProtectionService.js', () => ({
  triggerSmiteOfProtection: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/inspiringSmiteService.js', () => ({
  triggerInspiringSmite: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/primalCompanionSpellShareService.js', () => ({
  triggerPrimalCompanionSpellShare: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../features/wildMagicSurgeService.js', () => ({
  triggerWildMagicSurge: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../rules/spells/postCastRiderService.js', () => ({
  triggerBewitchingMagic: vi.fn(() => Promise.resolve()),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve()),
  triggerSpellThief: vi.fn(() => Promise.resolve()),
  triggerSculptSpells: vi.fn(() => Promise.resolve()),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../../../automation/handlers/spells/sanctuaryHandler.js', () => ({
  endSanctuary: vi.fn(),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../features/silenceService.js', () => ({
  getSilenceSource: vi.fn(() => null),
  isCreatureInSilenceZone: vi.fn(() => false),
}));

vi.mock('../../../features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
}));

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(() => ({ formula: null, primaryType: null })),
}));

vi.mock('../../../features/confusionService.js', () => ({
  triggerConfusion: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(() => Promise.resolve()),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
  applyHealingRerollOnes: vi.fn(() => ({ displayRolls: [5], originalRolls: [5] })),
}));

vi.mock('./helpers.js', () => ({
  refundSpellBreakerSlot: vi.fn(),
  applyHexEffects: vi.fn(),
  applyPowerWordHealToTarget: vi.fn(),
  applyPowerWordKillToTarget: vi.fn(),
  triggerArcaneWard: vi.fn(() => Promise.resolve()),
  triggerDispelMagic: vi.fn(() => Promise.resolve()),
  triggerExpertDivination: vi.fn(() => Promise.resolve(null)),
  applyRegenerateSpell: vi.fn(),
  executeMagicMissile: vi.fn(() => Promise.resolve()),
}));

vi.mock('./blockChecks.js', () => ({
  checkGlobeOfInvulnerability: vi.fn(() => Promise.resolve(null)),
  checkForcecageBlocked: vi.fn(() => Promise.resolve(null)),
  checkBlockedBySpellcastingBuff: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./modalSpells.js', () => ({
  handlePowerWordHeal: vi.fn(() => Promise.resolve({ handled: false })),
  handlePowerWordKill: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassSuggestion: vi.fn(() => ({ handled: false })),
  handleCalmEmotions: vi.fn(() => ({ handled: false })),
  handleHypnoticPatternEarly: vi.fn(() => ({ handled: false })),
  handleConfusionEarly: vi.fn(() => ({ handled: false })),
  handleShapechange: vi.fn(() => ({ handled: false })),
  handleFear: vi.fn(() => ({ handled: false })),
  handleConjureVolley: vi.fn(() => ({ handled: false })),
  handleSilence: vi.fn(() => ({ handled: false })),
  handleSleep: vi.fn(() => ({ handled: false })),
  handleColorSpray: vi.fn(() => ({ handled: false })),
}));

vi.mock('./triggerSpells.js', () => ({
  handleRegenerate: vi.fn(() => Promise.resolve({ handled: false })),
  handleSeeInvisibility: vi.fn(() => Promise.resolve({ handled: false })),
  handleFleshToStone: vi.fn(() => Promise.resolve({ handled: false })),
  handleHoldMonster: vi.fn(() => Promise.resolve({ handled: false })),
  handleBanishment: vi.fn(() => Promise.resolve({ handled: false })),
  handleConfusion: vi.fn(() => Promise.resolve({ handled: false })),
  handleMaze: vi.fn(() => Promise.resolve({ handled: false })),
  handlePowerWordStun: vi.fn(() => Promise.resolve({ handled: false })),
  handleHypnoticPattern: vi.fn(() => Promise.resolve({ handled: false })),
  handleSlow: vi.fn(() => Promise.resolve({ handled: false })),
  handleBane: vi.fn(() => Promise.resolve({ handled: false })),
  handleBless: vi.fn(() => Promise.resolve({ handled: false })),
  handleBeaconOfHope: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassSuggestion: vi.fn(() => Promise.resolve({ handled: false })),
  handleSuggestion: vi.fn(() => Promise.resolve({ handled: false })),
  handleCommand: vi.fn(() => Promise.resolve({ handled: false })),
  handleOttoDance: vi.fn(() => Promise.resolve({ handled: false })),
  handleResilientSphere: vi.fn(() => Promise.resolve({ handled: false })),
  handleBlur: vi.fn(() => Promise.resolve({ handled: false })),
  handleExpeditiousRetreat: vi.fn(() => Promise.resolve({ handled: false })),
  handleFriends: vi.fn(() => Promise.resolve({ handled: false })),
  handleCrownOfMadness: vi.fn(() => Promise.resolve({ handled: false })),
  handleAnimalFriendship: vi.fn(() => Promise.resolve({ handled: false })),
  handleDominateBeast: vi.fn(() => Promise.resolve({ handled: false })),
  handleDominateMonster: vi.fn(() => Promise.resolve({ handled: false })),
  handleDominatePerson: vi.fn(() => Promise.resolve({ handled: false })),
  handleRayOfEnfeeblement: vi.fn(() => Promise.resolve({ handled: false })),
  handleCompelledDuel: vi.fn(() => Promise.resolve({ handled: false })),
  handleGlobeOfInvulnerability: vi.fn(() => Promise.resolve({ handled: false })),
  handleForcecage: vi.fn(() => Promise.resolve({ handled: false })),
  handleStinkingCloud: vi.fn(() => Promise.resolve({ handled: false })),
  handleSleetStorm: vi.fn(() => Promise.resolve({ handled: false })),
  handleFaerieFire: vi.fn(() => Promise.resolve({ handled: false })),
  handleTashasHideousLaughter: vi.fn(() => Promise.resolve({ handled: false })),
  handleImprisonment: vi.fn(() => Promise.resolve({ handled: false })),
  handleHeroism: vi.fn(() => Promise.resolve({ handled: false })),
  handleHolyAura: vi.fn(() => Promise.resolve({ handled: false })),
  handleLongstrider: vi.fn(() => Promise.resolve({ handled: false })),
  handleSpareTheDying: vi.fn(() => Promise.resolve({ handled: false })),
  handleEnhanceAbility: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassCureWounds: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassHealingWord: vi.fn(() => Promise.resolve({ handled: false })),
  handlePrayerOfHealing: vi.fn(() => Promise.resolve({ handled: false })),
  handleFalseLife: vi.fn(() => Promise.resolve({ handled: false })),
  handleRemoveCurse: vi.fn(() => Promise.resolve({ handled: false })),
  handleProtectionFromEnergy: vi.fn(() => Promise.resolve({ handled: false })),
  handleProtectionFromPoison: vi.fn(() => Promise.resolve({ handled: false })),
  handleResistance: vi.fn(() => Promise.resolve({ handled: false })),
  handleGenericAutomation: vi.fn(() => Promise.resolve({ handled: false })),
}));

vi.mock('./savePath.js', () => ({
  handleSavePath: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./noSavePath.js', () => ({
  handleNoSavePath: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('./damageCalculation.js', () => ({
  computeRange: vi.fn(() => ({})),
  computeEmpoweredEvocation: vi.fn(() => ({ empEvocFormula: null })),
  computeBlessedStrikes: vi.fn((_, formula) => formula),
  computeRadiantSoul: vi.fn((_, __, ___, ____, formula) => formula),
  computeOverchannel: vi.fn(() => ({ overchannelFormula: null, overchannelActive: false, overchannelUseCount: 0 })),
}));

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

import { executeSpellCast } from './index.js';

const { getRuntimeValue, setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { getCombatContext } = await import('../../../combat/damageUtils.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { resolveHealingBonusesWithDetails, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');
// The gate's board source (SSE-synced cache — the picker's own source) + the
// post-cast rider seam (the 5e refusal precedes the rider block):
const { getCombatSummary } = await import('../../../../../services/encounters/combatData.js');
const { triggerPostCastSelfHeals } = await import('../../../../rules/spells/postCastHealService.js');

const CAMPAIGN = 'test-campaign';
const CASTER = 'FixtureLandDruid';
const WOLF = 'Wolf';

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

// 2024 lv20 Druid shape (bug repro fixture class: Cure Wounds is natively
// known — zero rig). spellAbilities.modifier 3 resolves '1d8 + MOD' → '1d8 + 3'.
function casterStats(rules) {
  return {
    name: CASTER,
    rules,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    proficiency: 6,
    spellAbilities: { spellCastingAbility: 'Wisdom', toHit: 9, saveDc: 17, modifier: 3 },
    automation: { passives: [] },
    hitPoints: 138,
    level: 20,
  };
}

// The EB-joined board: Wolf is a type:'npc' combatSummary row (real live bytes:
// maxHp 11) thinned to currentHp 5 by the whole-array cs POST repro rig. The PC
// roster snapshot carries the caster ONLY — monsters are never in it.
function wolfBoard(currentHp = 5) {
  return {
    round: 1,
    creatures: [
      { name: CASTER, type: 'player', maxHp: 138, currentHp: 138 },
      { name: WOLF, type: 'npc', maxHp: 11, currentHp },
    ],
  };
}

function makeServices(caster) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: caster,
    getTargetInfo: async () => ({ name: WOLF }),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: null,
    characters: [{ name: CASTER, type: 'player', computedStats: { hitPoints: 138 } }],
  };
}

// Monster HP truth is the cs row: NO runtime 'hitPoints'/'currentHitPoints'
// bucket is ever stamped for monsters by any production lane (the bug's face).
function monsterRuntimeReads() {
  return (_who, key) => {
    if (key === 'activeConditions' || key === 'targetEffects') return [];
    return undefined;
  };
}

function loggedEntries() {
  return addEntry.mock.calls.map(([campaign, entry]) => {
    expect(campaign).toBe(CAMPAIGN);
    expect(Number.isFinite(entry.timestamp)).toBe(true);
    const rest = { ...entry };
    delete rest.timestamp;
    return rest;
  });
}

let consoleError;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
  })));
  consoleError = vi.spyOn(console, 'error');
  getRuntimeValue.mockImplementation(monsterRuntimeReads());
  resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
  markFortifiedHealthUsedIfGranted.mockResolvedValue(undefined);
  rollExpression.mockReturnValue({ total: 4, rolls: [4] });
  getCombatContext.mockResolvedValue(wolfBoard());
  applyHealingToTarget.mockReturnValue({ actualHeal: 4, oldHp: 5, newHp: 9, maxHp: 11 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  consoleError.mockRestore();
});

describe('generic-heal lane monster law: picker-targeted heal resolves against the target\'s OWN combatSummary row (bug-heal-spells-never-heal-board-monsters)', () => {
  it('5e Cure Wounds at an EB-joined Wolf (no runtime bucket, rosterless npc): heal LANDS clamped to its own row headroom — combat write + hp_change row, zero console noise (the console-only loud-skip face is dead)', async () => {
    const board = wolfBoard(5);
    getCombatContext.mockResolvedValue(board);

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: WOLF }, makeServices(casterStats('5e')));

    // roll 4 + bonus 0 into headroom 11-5=6 -> full 4 lands
    expect(result).toStrictEqual({
      targetName: WOLF, healAmount: 4, formula: '1d8 + 3', rolls: [4], rawTotal: 4,
      bonusHeal: 0, bonusDetails: [], healingRerollOriginalRolls: null, healingRerollDisplayRolls: [4],
    });
    // ONE board read, threaded to the write side (no double fetch); the clamped
    // heal commits to the canonical monster-HP store against the row's own law.
    expect(getCombatContext).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(board, WOLF, 4, CAMPAIGN);
    const entries = loggedEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0].type).toBe('spell');
    expect(entries[1]).toStrictEqual({
      type: 'hp_change', targetName: WOLF, delta: 4, currentHp: 9, maxHp: 11,
      isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3', bonusDetails: undefined,
    });
    // bounds reads: the runtime pair first (both unstamped for monsters), THEN the
    // board tier — currentHp resolves from the row (5), NOT the silent full-HP arm.
    expect(getRuntimeValue.mock.calls.filter((c) => c[0] === WOLF)).toEqual([
      [WOLF, 'hitPoints'],
      [WOLF, 'currentHitPoints'],
    ]);
    // the healed monster's store is untouched (the cs write is the choke's job);
    // the only runtime write on the lane is the caster's lastActionSpellCast stamp
    expect(setRuntimeValue.mock.calls.filter((c) => c[0] === WOLF)).toEqual([]);
    // the landed heal still forwards the FT-012 latch tuple (zero details — the
    // real service judges; targetStats undefined: the monster is rosterless)
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledWith([], expect.anything(), undefined, CAMPAIGN);
    // the loud-skip byte never fires now that the row resolves, and no player
    // unstamped warning leaks onto a monster target
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('big roll clamps at the row headroom: roll 20 against 5/11 Wolf heals exactly 6 (hp_change currentHp 11 = row maxHp — never past its own ceiling)', async () => {
    rollExpression.mockReturnValue({ total: 20, rolls: [20] });

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: WOLF }, makeServices(casterStats('5e')));

    expect(result.healAmount).toBe(6);
    expect(result.rawTotal).toBe(20);
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), WOLF, 6, CAMPAIGN);
    const hpLog = loggedEntries()[1];
    expect(hpLog).toMatchObject({ type: 'hp_change', targetName: WOLF, delta: 6, currentHp: 11, maxHp: 11 });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('2024 disk Cure Wounds ({1:"2d8 + MOD"}) at the same Wolf lands through the shared lane (dual-ruleset twin — one chokepoint, both editions)', async () => {
    const result = await executeSpellCast(diskRow(spells2024, 'Cure Wounds'), { slotLevel: 1, targetName: WOLF }, makeServices(casterStats('2024')));

    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/data/2024/spells.json']);
    expect(rollExpression).toHaveBeenCalledWith('2d8 + 3');
    expect(result).toMatchObject({ targetName: WOLF, healAmount: 4, formula: '2d8 + 3' });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    const hpLog = loggedEntries()[1];
    expect(hpLog).toMatchObject({ type: 'hp_change', targetName: WOLF, delta: 4, currentHp: 9, maxHp: 11, note: 'Cure Wounds' });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('row at full headroom (currentHp 11): clamps to a delta-0 heal — family-consistent zero log, no combat write, no skip face', async () => {
    getCombatContext.mockResolvedValue(wolfBoard(11));
    applyHealingToTarget.mockClear();

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: WOLF }, makeServices(casterStats('5e')));

    expect(result).toMatchObject({ targetName: WOLF, healAmount: 0, rawTotal: 4 });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(0);
    const entries = loggedEntries();
    expect(entries[1]).toMatchObject({ type: 'hp_change', targetName: WOLF, delta: 0, currentHp: 11, maxHp: 11 });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  // fixpass#393 regression (PP158 census face 4) — the #387 probe AS CONTRACT
  // (#388 model, massCureWoundsService.test.js:388): the positive-mod pins
  // above pin the BUILT string against the mocked roller; this pins the
  // ROLLABILITY contract through the REAL parser (vi.importActual past this
  // file's diceRoller mock). RNG is page-stubbed (0.5 → d8=5); parse +
  // arithmetic are the live diceRoller. The pre-fix face is pinned NULL — the
  // whole-lane silent no-op's cause: '1d8 + -1' strips to '1d8+-1', whose '+-'
  // can never match the ([+-]\d+)+ tail (diceRoller.js:82-87) → the :599 roll
  // NULLs → :607 `if (!result) return null` (slot paid, heal gone, zero log).
  // Disk truth: the Cure Wounds rows carry spellCastingAbility null on BOTH
  // disks, so the caster's declared Wisdom row is the live mod source.
  it('negative-mod cast rolls the sign-aware formula through the REAL parser: heal lands clamped-free, formula carries the fold', async () => {
    const { rollExpression: realRollExpression } = await vi.importActual('../../../../dice/diceRoller.js');
    expect(realRollExpression('1d8 + -1')).toBeNull(); // the pre-fix concat — unrollable (the defect)
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // d8 → 5 deterministically
    rollExpression.mockImplementation(realRollExpression);
    const negativeCaster = {
      ...casterStats('5e'),
      abilities: [{ name: 'Wisdom', bonus: -1 }],
      spellAbilities: { spellCastingAbility: 'Wisdom', toHit: 9, saveDc: 17, modifier: -1 },
    };

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: WOLF }, makeServices(negativeCaster));

    expect(rollExpression).toHaveBeenCalledWith('1d8 - 1');
    expect(result).toMatchObject({ targetName: WOLF, healAmount: 4, formula: '1d8 - 1', rawTotal: 4 });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), WOLF, 4, CAMPAIGN);
    const hpLog = loggedEntries()[1];
    expect(hpLog).toMatchObject({ type: 'hp_change', targetName: WOLF, delta: 4, currentHp: 9, maxHp: 11 });
    expect(consoleError).toHaveBeenCalledTimes(0);
    randomSpy.mockRestore();
  });

  // W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the ONE
  // shared rules-aware gate (undeadConstructExclusion.js — #796 origin) heads
  // the generic-heal path. The 5e 'Cure Wounds' row carries "This spell has no
  // effect on undead or constructs"; the gate reads the SSE-synced board cache
  // (the picker's own source — zero extra fetches, the lane's "no double
  // fetch" law) and refuses BEFORE dice/bounds/writes/riders with the lane's
  // paid-cast refusal face (W13=A refuse-must-log law, the healSkipped twin:
  // a paid cast can never be silent). The 2024 row carries NO clause (SRD
  // 5.2.1 / PHB 2024 p.296) — the gate is inert and the heal lands.
  const zombieBoard = {
    round: 1,
    creatures: [
      { name: CASTER, type: 'player', maxHp: 138, currentHp: 138 },
      { name: 'Zombie', type: 'npc', monsterType: 'Undead', maxHp: 22, currentHp: 5 },
    ],
  };

  it('5e Cure Wounds at an undead board row: REFUSED with the paid-cast face — cure_wounds_refused row + popup, zero dice/writes/latch/riders, zero board fetches (Q13 item (4))', async () => {
    getCombatContext.mockResolvedValue(zombieBoard);
    getCombatSummary.mockReturnValue(zombieBoard);

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: 'Zombie' }, makeServices(casterStats('5e')));

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Cure Wounds',
          description: 'Cure Wounds has no effect on Zombie — undead and constructs are immune. The spell slot was expended; no healing applied.',
        },
      },
    });
    // the excluded target is NOT a candidate at all (the factory selection
    // law): the gate precedes dice, bounds, the combat write, the latch, and
    // the post-cast rider block — and the bounds board fetch never happens.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    expect(markFortifiedHealthUsedIfGranted).not.toHaveBeenCalled();
    expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();
    // TWO logs — the generic cast row + the cure_wounds_refused row; the
    // hp_change row is never written
    const entries = loggedEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0].type).toBe('spell');
    expect(entries[1]).toStrictEqual({
      type: 'automation',
      automationType: 'cure_wounds_refused',
      reason: 'undead_or_construct_target',
      characterName: CASTER,
      abilityName: 'Cure Wounds',
      spellName: 'Cure Wounds',
      targetName: 'Zombie',
      description: 'Cure Wounds refused: Zombie is an undead or construct — this spell has no effect on them. Spell slot expended. No healing.',
    });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('2024 disk Cure Wounds at an undead board row: HEALS — the gate is inert (2024 RAW removed the clause; SRD 5.2.1 / PHB 2024 p.296)', async () => {
    getCombatContext.mockResolvedValue(zombieBoard);
    getCombatSummary.mockReturnValue(zombieBoard);

    const result = await executeSpellCast(diskRow(spells2024, 'Cure Wounds'), { slotLevel: 1, targetName: 'Zombie' }, makeServices(casterStats('2024')));

    // the 5e-only gate adds NO cache probe for a 2024 caster — the single
    // getCombatSummary call is the PRE-EXISTING lastSpellCast round stamp
    // (stampSpellCastEvent, every cast); a leaking gate would make it two.
    expect(getCombatSummary).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('2d8 + 3');
    expect(result).toMatchObject({ targetName: 'Zombie', healAmount: 4, formula: '2d8 + 3' });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(zombieBoard, 'Zombie', 4, CAMPAIGN);
    const hpLog = loggedEntries()[1];
    expect(hpLog).toMatchObject({ type: 'hp_change', targetName: 'Zombie', delta: 4, currentHp: 9, maxHp: 22, note: 'Cure Wounds' });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });
});
