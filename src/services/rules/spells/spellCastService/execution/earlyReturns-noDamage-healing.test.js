// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  noDamage-chain HEAL/special face of executeSpellCast (index.js)   */
/*                                                                     */
/*  Anchors are CHAIN STRUCTURE, not line numbers (line refs rot):     */
/*   - first-chain tail arms: Heroism (passThrough), Holy Aura        */
/*     (swallow — the span's ONLY swallow arm), Longstrider           */
/*     (passThrough), Spare the Dying (passThrough), Enhance Ability */
/*     (passThrough).                                                  */
/*   - mass-heal swallow chain: Mass Cure Wounds, False Life —         */
/*     consumed BEFORE the generic-heal gate (heal_at_slot_level). The */
/*     retired Mass Healing Word / Prayer of Healing legs (fix#121(c)  */
/*     — both disk rows carry automation.type on BOTH rulesets and are */
/*     consumed at the early generic-automation arm) stay mocked as    */
/*     zero-dispatch landmines on EVERY row below, alongside the mock  */
/*     of the deleted structurally dead Healing-Word execution leg.    */
/*   - tail arm: Remove Curse (passThrough — fix#358 forwards its     */
/*     popup; the inline dispel fallback stays name-gated). The        */
/*     Protection From Energy + Protection from Poison + Resistance    */
/*     tail legs were DELETED (#1266 F6 / fixpass#1278 Class C family */
/*     extension — dead twins: disk rows consumed at the generic arm, */
/*     lightweight shape a no-op) and stay times(0) landmines on      */
/*     every row below.                                                */
/*   - rider seam: every lane here exits via runPostCastTriggersMerged */
/*     — riders RUN post-payment on this face (the FULL merged rider   */
/*     block is owned by execution-post-cast-lanes.cla389.test.js).    */
/*                                                                     */
/*  Hijack disposition (disk facts verified against BOTH public/data   */
/*  catalogs): SERVICE_HANDLED_SPELLS contains NO heal-family names,   */
/*  so the early generic-automation arm consumes every REAL disk row    */
/*  carrying automation.type — Holy Aura + Heroism (both rulesets),    */
/*  Mass Cure Wounds (2024), Spare the Dying + Enhance Ability (2024), */
/*  both Protections, Remove Curse, Resistance (both rulesets), and    */
/*  Mass Healing Word / Prayer of Healing. The surviving dedicated     */
/*  arms are reachable in production ONLY via automation-free          */
/*  lightweight payloads (the useActionSpellMetamagic.js:163 second-   */
/*  caller shape {name, level, baseLevel}); the retired Protections +  */
/*  Resistance legs never are (buffs — CharActions.jsx gating, see     */
/*  RETIRED_TAIL_LEGS below). Rows below use REAL disk rows where      */
/*  disk automation is null (Mass Cure Wounds 5e, False Life both,     */
/*  Longstrider both, Spare the Dying 5e, Enhance Ability 5e) and      */
/*  documented lightweight rows otherwise.                             */
/*                                                                     */
/*  The hub chain is NAME-BLIND (name gates live inside the REAL       */
/*  triggerSpells handlers — owned by triggerSpells*.test.js), so each */
/*  row pins an ARM's existence/position/tuple/envelope, not a name's  */
/*  routing. The no-damage chain never reads playerStats.rules, so     */
/*  one ruleset row pins the hub lane per arm; ruleset-dependent       */
/*  behavior (lookup URL selection, disk automation presence) is       */
/*  owned by aoeHealingSpecial.test.js + the arm-reachability census.  */
/*                                                                     */
/*  Cross-file owners (do NOT re-own here): forwarder contracts +      */
/*  disk-hijack census — aoeHealingSpecial.test.js; generic-           */
/*  automation consumption census — earlyReturns-generic.test.js;      */
/*  arm reachability + healRidersRun stamp chain —                     */
/*  earlyReturns-noDamage.arm-reachability.census.test.js; base first  */
/*  chain — earlyReturns-noDamage.test.js; full rider block —          */
/*  execution-post-cast-lanes.cla389.test.js.                          */
/*                                                                     */
/*  Kill-matrix: M1 arm removed -> lane falls to the next arm /       */
/*  generic-heal gate / damage lane: before/after counts + the         */
/*  inert-lane assertions catch; M2 chain reorder -> invocationCall-   */
/*  Order ascension fails; M3 swallow<->passThrough swap -> undefined  */
/*  vs popup-identity envelope flips; M4 CLA-389 merge skip -> the     */
/*  surge-called-exactly-once pin fails; M5 short-circuit removal ->   */
/*  nextArms-count assertions fail. Disk name bytes are pinned via     */
/*  diskRow() for the rulesets the rows use.                           */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  Mocks — all dependencies of execution/index.js                     */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((_playerName, _key, _campaignName) => undefined),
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
  getCombatContext: vi.fn(() => null),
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

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}));

// Null formula is the premise of the whole no-damage lane — set once,
// deterministically, in resetAllMocks and here.
vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(() => null),
}));

vi.mock('../../../features/confusionService.js', () => ({
  triggerConfusion: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [5] })),
  rollExpressionMaximized: vi.fn(() => ({ total: 8, rolls: [8] })),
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

// triggerSpellsGz.js is deliberately NOT mocked: its four handlers are
// pure name gates that decline every row below (owner design — see the
// index.js LANE GZ comment; the GZ lane is owned by execution.laneGz).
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

/* ------------------------------------------------------------------ */
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

/* ------------------------------------------------------------------ */
/*  Mock references (asserted seams)                                   */
/* ------------------------------------------------------------------ */

const { resolveSpellDamageWithTypes } = await import('../../../core/spellDamageUtils.js');
const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { executeHandler } = await import('../../../../automation/index.js');
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');
const { resolveHealingBonusesWithDetails, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { computeRange } = await import('./damageCalculation.js');
const { handleSavePath } = await import('./savePath.js');
const { handleNoSavePath } = await import('./noSavePath.js');
const { triggerDispelMagic } = await import('./helpers.js');
const {
  handleMassCureWounds: mockMassCureWounds,
  handleMassHealingWord: mockMassHealingWord,
  handlePrayerOfHealing: mockPrayerOfHealing,
  handleFalseLife: mockFalseLife,
  handleRemoveCurse: mockRemoveCurse,
  handleProtectionFromEnergy: mockProtectionFromEnergy,
  handleProtectionFromPoison: mockProtectionFromPoison,
  handleResistance: mockResistance,
  handleHeroism: mockHeroism,
  handleHolyAura: mockHolyAura,
  handleLongstrider: mockLongstrider,
  handleSpareTheDying: mockSpareTheDying,
  handleEnhanceAbility: mockEnhanceAbility,
  handleGenericAutomation: mockGenericAutomation,
} = await import('./triggerSpells.js');

/* ------------------------------------------------------------------ */
/*  Test-data — REAL disk bytes + documented lightweight rows mirroring */
/*  the useActionSpellMetamagic.js:163 second-caller shape for the      */
/*  generic-automation-hijacked names.                                  */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

function lightweight(row) {
  return { name: row.name, level: row.level, baseLevel: 0 };
}

function makePlayerStats(rules = '5e') {
  return {
    name: 'TestWizard',
    rules,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      toHit: 9,
      saveDc: 17,
      modifier: 5,
    },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
  };
}

function makeServices(playerStats) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: async () => ({ name: 'TestWizard' }),
    campaignName: CAMPAIGN,
  };
}

// The metaCtx every downstream tuple must carry after the hub's
// metamagicHeighten fold (exact key set).
const stampedMeta = (slotLevel) => ({ targetName: 'TestWizard', slotLevel, metamagicHeighten: false });

const LANE_POPUP = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'lane' } } };

function expectAscending(mocks) {
  const orders = mocks.map((m) => m.mock.invocationCallOrder[0]);
  expect(orders).toEqual([...orders].sort((a, b) => a - b));
  expect(new Set(orders).size).toBe(orders.length);
}

const FIRST_TAIL = [mockHeroism, mockHolyAura, mockLongstrider, mockSpareTheDying, mockEnhanceAbility];
// fix#121(c) (#1463, FIXED): the mass-heal chain shed its Mass Healing Word /
// Prayer of Healing legs — disk rows carry automation.type on both rulesets and
// are consumed EARLIER at the generic-automation arm; the only shape that ever
// reached the legs (lightweight {name, level, baseLevel}) carries no heal
// ladder, so the forwarded services resolved null and produced nothing
// (massHealingWordService.js, prayerOfHealingService.js). LIVE chain arms:
// massCure + falseLife. The retired legs stay mocked as landmines — pinned
// times(0) by runRow below.
const MASS_ARMS = [mockMassCureWounds, mockFalseLife];
const RETIRED_HEAL_LEGS = [mockMassHealingWord, mockPrayerOfHealing];
// fixpass#1273 (#1266 F6, Class E): the Resistance tail leg is DELETED — a
// dead twin of the fix#121(c) retired heal legs above. Disk rows carry
// automation.type on BOTH rulesets (5e resistance_save_bonus / 2024
// damage_reduction) and 'resistance' is NOT in SERVICE_HANDLED_SPELLS, so
// the early generic-automation arm consumes every REAL row; the only shape
// that ever reached the leg (lightweight {name, level, baseLevel}) carries
// no automation, and executeHandler dispatches by automation.type
// (resolveHandler -> HANDLER_MAP[auto.type]) — {} resolves no handler, so
// the forwarder produced nothing. The buff also never reaches the
// lightweight producer in production (CharActions.jsx handleActionSpell-
// DamageClick gates resolveSpellDamage on resolvedDamage || isSpellAtk&&
// saveDc — Resistance has neither). The leg stays mocked as a landmine —
// pinned times(0) by runRow below.
// fixpass#1278 (#1273 F6 family note, Class C family extension): the
// Protection From Energy + Protection from Poison tail legs are DELETED —
// IDENTICAL dead twins of the Resistance leg (same `automation ?? {}`
// no-op; all four disk rows — both Protections × both rulesets — carry
// automation.type with NO effects, the names are NOT in SERVICE_HANDLED_
// SPELLS, so the early generic arm consumes every REAL row; both are
// Touch buffs with no damage/saveDc/attack_type, so the CharActions
// lightweight gate above never reaches them either). They join the
// landmine below. LIVE tail arm: Remove Curse only.
const RETIRED_TAIL_LEGS = [mockResistance, mockProtectionFromEnergy, mockProtectionFromPoison];
const TAIL_ARMS = [mockRemoveCurse];
// Lanes that every handled no-damage arm must bypass (the generic-heal gate,
// the save/damage tails).
const HEAL_LANE_INERT = [rollExpression, resolveHealingBonusesWithDetails, applyHealingToTarget, markFortifiedHealthUsedIfGranted];
const DAMAGE_LANE_INERT = [computeRange, handleSavePath, handleNoSavePath];

let consoleError;

function resetAllMocks() {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue([]);
  resolveSpellDamageWithTypes.mockReturnValue(null);
  for (const arm of [...FIRST_TAIL, ...MASS_ARMS, ...TAIL_ARMS, mockGenericAutomation]) {
    arm.mockResolvedValue({ handled: false });
  }
  triggerWildMagicSurge.mockResolvedValue(null);
  triggerHealingWord.mockResolvedValue(undefined);
}

async function runRow(row) {
  const playerStats = makePlayerStats(row.rules);
  const services = makeServices(playerStats);
  const metaCtx = { targetName: 'TestWizard', slotLevel: row.spell.level };
  const puritySnapshot = { ...row.spell };
  if (row.lane === 'passThrough') {
    row.arm.mockResolvedValueOnce({ handled: true, result: LANE_POPUP });
  } else {
    row.arm.mockResolvedValueOnce({ handled: true });
  }

  const result = await executeSpellCast(row.spell, metaCtx, services);

  // Envelope: swallow lanes resolve undefined; passThrough lanes forward the
  // handler result VERBATIM and the CLA-389 merge keeps them ahead of the
  // surge popup.
  if (row.lane === 'passThrough') {
    expect(result).toBe(LANE_POPUP);
  } else {
    expect(result).toBeUndefined();
  }

  // The intercepting arm ran exactly once with the exact positional/object
  // tuple against REAL signatures (triggerSpells.js).
  expect(row.arm).toHaveBeenCalledTimes(1);
  expect(row.arm).toHaveBeenCalledWith(...row.tuple(row.spell, stampedMeta(row.spell.level), playerStats));

  // The early generic-automation arm dispatched and missed (payloads here are
  // automation-free or disk automation-null — hijack census owned by
  // earlyReturns-generic.test.js).
  expect(mockGenericAutomation).toHaveBeenCalledTimes(1);

  for (const m of row.before) expect(m).toHaveBeenCalledTimes(1);
  for (const m of row.after) expect(m).toHaveBeenCalledTimes(0);
  // fix#121(c) landmine: the retired mass-heal hub legs never dispatch, from any row.
  for (const m of RETIRED_HEAL_LEGS) expect(m).toHaveBeenCalledTimes(0);
  // #1266 F6 landmine: the retired Resistance tail leg never dispatches, from any row.
  for (const m of RETIRED_TAIL_LEGS) expect(m).toHaveBeenCalledTimes(0);
  expectAscending(row.order);

  // Healing-Word landmine: the structurally dead execution leg is deleted —
  // its mock never dispatches, from any row.
  expect(triggerHealingWord).toHaveBeenCalledTimes(0);

  for (const m of [...HEAL_LANE_INERT, ...DAMAGE_LANE_INERT]) expect(m).toHaveBeenCalledTimes(0);
  expect(services.rollDamage).toHaveBeenCalledTimes(0);

  // CLA-389 seam: the post-cast rider block runs exactly once, AFTER the
  // lane intercept (this segment sits before the merged post-cast block,
  // unlike the generic-automation bypass).
  expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);

  // Golden-path purity: healthy lane emits no console.error, no caller
  // payload mutation.
  expect(consoleError).toHaveBeenCalledTimes(0);
  expect(row.spell).toEqual(puritySnapshot);
}

describe('executeSpellCast — noDamage mass-heal chain: swallow arms consume before the generic-heal gate and resolve undefined; riders run post-payment', () => {
  beforeEach(resetAllMocks);
  beforeEach(() => {
    // URL-aware fetch stub: REAL lookupFullSpell resolves both catalog
    // tiers deterministically (no live :80 dependency).
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })));
    consoleError = vi.spyOn(console, 'error');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    consoleError.mockRestore();
  });

  const posHeal = (spell, meta, stats) => [spell, meta, stats, CAMPAIGN, undefined];

  const rows = [
    // REAL 5e disk row: automation null on disk, so the generic-automation
    // arm misses for real and the massCure arm intercepts LIVE; row carries
    // heal_at_slot_level 5-9, so it has teeth against the generic-heal-gate
    // leak (M5).
    {
      spell: diskRow(spells5e, 'Mass Cure Wounds'), lane: 'swallow', arm: mockMassCureWounds, tuple: posHeal,
      before: FIRST_TAIL,
      after: [mockMassHealingWord, mockPrayerOfHealing, mockFalseLife, ...TAIL_ARMS],
      order: [mockGenericAutomation, ...FIRST_TAIL, mockMassCureWounds, triggerWildMagicSurge],

    },
    // REAL disk bytes, automation null on BOTH rulesets (verified): the LIVE
    // disk intercept at the chain's second position. The hub chain never
    // reads rules, so one ruleset row pins the lane — the 2024 disk facts
    // are owned by the arm-reachability census.
    {
      spell: diskRow(spells5e, 'False Life'), lane: 'swallow', arm: mockFalseLife, tuple: posHeal,
      before: [...FIRST_TAIL, mockMassCureWounds],
      after: [...TAIL_ARMS],
      order: [mockGenericAutomation, mockMassCureWounds, mockFalseLife, triggerWildMagicSurge],

    },
  ];

  for (const row of rows) {
    it(`mass-heal swallow — ${row.rules ?? '5e'} "${row.spell.name}" intercepts at its chain position, skips the generic-heal gate, resolves undefined, riders run post-payment`, async () => {
      await runRow(row);
    });
  }

  // fix#121(c) fall-through census (#1463) — the retired legs stay silent and
  // the heal-family names produce nothing on the lightweight shape (same zero
  // the retired legs produced: the services refused without a heal ladder).
  // Disk bytes are consumed at the early generic-automation arm — census owned
  // by aoeHealingSpecial.test.js + earlyReturns-generic.test.js. Both retired
  // names share one name-blind hub path, so one test pins both.
  it('fix#121(c) — lightweight "Mass Healing Word" / "Prayer of Healing" miss the trimmed mass chain and the ladder-less generic-heal gate, reach the no-save tail, produce zero heals, and run merged post-cast riders once', async () => {
    for (const [name, slotLevel] of [['Mass Healing Word', 3], ['Prayer of Healing', 2]]) {
      resetAllMocks();
      const services = makeServices(makePlayerStats());

      const result = await executeSpellCast(lightweight(diskRow(spells5e, name)), { slotLevel }, services);

      for (const m of RETIRED_HEAL_LEGS) expect(m).toHaveBeenCalledTimes(0); // spans deleted — never dispatch
      expect(mockMassCureWounds).toHaveBeenCalledTimes(1); // name-missed, chain passed
      expect(mockFalseLife).toHaveBeenCalledTimes(1); // name-missed — chain no longer short-circuits at the retired positions
      expect(mockGenericAutomation).toHaveBeenCalledTimes(1); // declined here (mocked); REAL disk bytes ARE consumed there (#1463 hijack)
      for (const m of FIRST_TAIL) expect(m).toHaveBeenCalledTimes(1); // declined first-chain arms
      expect(triggerHealingWord).toHaveBeenCalledTimes(0); // deleted-leg landmine: the dead execution leg never fires
      for (const m of TAIL_ARMS) expect(m).toHaveBeenCalledTimes(1); // declined tail
      for (const m of HEAL_LANE_INERT) expect(m).toHaveBeenCalledTimes(0); // zero heal production — no ladder on the lightweight envelope
      expect(handleSavePath).toHaveBeenCalledTimes(0); // lightweight carries no dc
      expect(handleNoSavePath).toHaveBeenCalledTimes(1); // no-dc damage tail (inert mocked consumer)
      expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1); // one merge, tail
      expect(result).toBeNull();
      expect(consoleError).toHaveBeenCalledTimes(0);
    }
  });
});

describe('executeSpellCast — noDamage first-chain tail: each heal-family arm intercepts at its chain position; passThrough arms forward the lane popup verbatim and outrank the surge, the Holy Aura swallow resolves undefined', () => {
  beforeEach(resetAllMocks);
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })));
    consoleError = vi.spyOn(console, 'error');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    consoleError.mockRestore();
  });

  const objTuple = (keys) => (spell, meta, stats) => [{
    ...(keys.includes('metaCtx') ? { metaCtx: meta } : {}),
    spell,
    playerStats: stats,
    campaignName: CAMPAIGN,
    mapName: undefined,
    characters: undefined,
    executeHandler,
  }];
  const posBuff = (spell, _meta, stats) => [spell, stats, CAMPAIGN, undefined, executeHandler];
  const posMeta = (spell, meta, stats) => [spell, meta, stats, CAMPAIGN, undefined];

  const ALL_DOWNSTREAM = [...MASS_ARMS, ...TAIL_ARMS];

  const rows = [
    // Heroism stores automation.type='heroism' on BOTH rulesets -> the
    // generic-automation arm consumes disk-byte casts (census-owned); the
    // arm is reachable only via the documented lightweight shape.
    {
      spell: lightweight(diskRow(spells5e, 'Heroism')), lane: 'passThrough', arm: mockHeroism, tuple: objTuple([]),
      before: [],
      after: [mockHolyAura, mockLongstrider, mockSpareTheDying, mockEnhanceAbility, ...ALL_DOWNSTREAM],
      order: [mockGenericAutomation, mockHeroism, triggerWildMagicSurge],

    },
    // Holy Aura stores automation.type='holy_aura' on BOTH rulesets -> same
    // hijack; lightweight-only arm. The span's ONLY swallow arm — its
    // undefined envelope + metaCtx tuple are the unique pin (a swallow<->
    // passThrough swap here was previously invisible to the whole suite;
    // the sibling files left this gap REPORTED, it is closed here).
    {
      spell: lightweight(diskRow(spells5e, 'Holy Aura')), lane: 'swallow', arm: mockHolyAura, tuple: posMeta,
      before: [mockHeroism],
      after: [mockLongstrider, mockSpareTheDying, mockEnhanceAbility, ...ALL_DOWNSTREAM],
      order: [mockGenericAutomation, mockHeroism, mockHolyAura, triggerWildMagicSurge],

    },
    // REAL disk row, automation null on BOTH rulesets -> LIVE disk intercept
    // (the rules-blind hub chain needs only one ruleset row).
    {
      spell: diskRow(spells5e, 'Longstrider'), lane: 'passThrough', arm: mockLongstrider, tuple: posBuff,
      before: [mockHeroism, mockHolyAura],
      after: [mockSpareTheDying, mockEnhanceAbility, ...ALL_DOWNSTREAM],
      order: [mockHeroism, mockHolyAura, mockLongstrider, triggerWildMagicSurge],

    },
    // Spare the Dying automation-null 5e only (2024 hijacked — census-owned).
    {
      spell: diskRow(spells5e, 'Spare the Dying'), lane: 'passThrough', arm: mockSpareTheDying, tuple: objTuple([]),
      before: [mockHeroism, mockHolyAura, mockLongstrider],
      after: [mockEnhanceAbility, ...ALL_DOWNSTREAM],
      order: [mockHeroism, mockHolyAura, mockLongstrider, mockSpareTheDying, triggerWildMagicSurge],

    },
    // Enhance Ability automation-null 5e only (2024 hijacked — census-owned).
    {
      spell: diskRow(spells5e, 'Enhance Ability'), lane: 'passThrough', arm: mockEnhanceAbility, tuple: objTuple(['metaCtx']),
      before: [mockHeroism, mockHolyAura, mockLongstrider, mockSpareTheDying],
      after: [...ALL_DOWNSTREAM],
      order: [mockHeroism, mockHolyAura, mockLongstrider, mockSpareTheDying, mockEnhanceAbility, triggerWildMagicSurge],

    },
  ];

  for (const row of rows) {
    it(`first-chain tail — ${row.rules ?? '5e'} "${row.spell.name}" (${row.lane}) intercepts at its chain position, ${row.lane === 'passThrough' ? 'forwards the lane popup verbatim and outranks the surge' : 'resolves undefined (swallow)'}, never reaches the mass-heal chain or the generic-heal gate`, async () => {
      await runRow(row);
    });
  }
});

describe('executeSpellCast — noDamage tail arm: Remove Curse FORWARDS its popup (fix#358); none reaches the damage lane', () => {
  beforeEach(resetAllMocks);
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })));
    consoleError = vi.spyOn(console, 'error');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    consoleError.mockRestore();
  });

  const posHeal = (spell, meta, stats) => [spell, meta, stats, CAMPAIGN, undefined];

  // fixpass#1278 (Class C, #1273 F6 family): the Protection From Energy +
  // Protection from Poison tail rows are DELETED with their legs — the
  // retired mocks stay pinned times(0) by the RETIRED_TAIL_LEGS landmine
  // in runRow (factory keys kept, so re-adding a leg trips it). Remove
  // Curse is the LIVE tail arm.
  const rows = [
    {
      spell: lightweight(diskRow(spells5e, 'Remove Curse')), lane: 'passThrough', arm: mockRemoveCurse, tuple: posHeal, // fix#358 (#1459): the remove-curse leg FORWARDS the handler result — pre-fix this lane swallowed undefined (the bare { handled:true } half of the DOUBLE-DISCARD)
      before: [mockGenericAutomation, ...FIRST_TAIL, ...MASS_ARMS],
      after: [mockResistance],
      order: [...MASS_ARMS, mockRemoveCurse, triggerWildMagicSurge],

      extra: () => {
        // REAL inline dispel-name gate (local function, not mocked): the
        // dispel fallback runs but its name gate declines "Remove Curse",
        // so triggerDispelMagic stays untouched.
        expect(triggerDispelMagic).toHaveBeenCalledTimes(0);
      },
    },
  ];

  for (const row of rows) {
    it(`tail lane — lightweight "${row.spell.name}" intercepts at its chain position, ${row.lane === 'passThrough' ? 'forwards its popup verbatim' : 'swallows undefined'}, short-circuits ${row.after.length ? `and skips [${row.after.length} later arm(s)]` : 'as the final arm'}`, async () => {
      await runRow(row);
      if (row.extra) row.extra();
    });
  }
});