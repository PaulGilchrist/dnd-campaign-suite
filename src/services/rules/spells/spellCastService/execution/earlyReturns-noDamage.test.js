// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  BASE noDamage first-chain lane — the triggerSpells arm census of  */
/*  executeSpellCast's runNoDamagePath (execution/index.js).          */
/*                                                                     */
/*  Anchors are CHAIN STRUCTURE, not line numbers (line refs rot):    */
/*   - CHAIN below is the noDamage chain's 34 triggerSpells arms in   */
/*     exact order (Regenerate ... Imprisonment). The chain also      */
/*     carries one LANE GZ leg (True Seeing, ./triggerSpellsGz.js)   */
/*     between See Invisibility and Flesh to Stone — deliberately     */
/*     NOT mocked here: the GZ handlers are pure name gates that      */
/*     decline every row below, and the GZ lane is owned by           */
/*     execution.laneGz.test.js. The healing-span tail (Heroism ...   */
/*     Enhance Ability) and everything past it is owned by            */
/*     earlyReturns-noDamage-healing.test.js and stays DOWNSTREAM-    */
/*     inert for every row here.                                      */
/*   - Envelope law: passThrough arms forward the handler's `result`  */
/*     VERBATIM (the CLA-389 merge keeps it ahead of the surge);      */
/*     swallow arms resolve undefined. Each row pins its arm's lane,  */
/*     so a swallow<->passThrough swap flips the envelope assertion.  */
/*                                                                     */
/*  Route census: rows carry REAL disk bytes (both rulesets — #1455   */
/*  fabrication ban) or the documented lightweight second-caller      */
/*  shape {name, level, baseLevel} (useActionSpellMetamagic.js) —     */
/*  the ONLY production route to the automation/SERVICE-hijacked      */
/*  arms. Which names are hijacked on which ruleset (reachability     */
/*  classes S/D/H) is owned by earlyReturns-noDamage.arm-             */
/*  reachability.census.test.js; this lane pins arm existence/        */
/*  position/tuple/envelope, not a name's production routing. The     */
/*  hub chain is NAME-BLIND (the name gates live inside the REAL      */
/*  triggerSpells handlers, owned by triggerSpells*.test.js).          */
/*                                                                     */
/*  fix#296 (#1473) deleted chain twins — Fear, Confusion, Hypnotic   */
/*  Pattern, Mass Suggestion — stay mocked as ZERO-DISPATCH LANDMINES */
/*  on EVERY row plus the fall-through test: the hub no longer        */
/*  dispatches them from the chain, and any resurrection flips the    */
/*  pins red. The same-named EARLY gates (modalSpells.js handle-      */
/*  Fear/handleConfusionEarly/handleHypnoticPatternEarly/            */
/*  handleMassSuggestion) are ALIVE on the early chain and owned by   */
/*  earlyReturns-modal.test.js; the triggerSpells forwarders stay     */
/*  byte-stable for other callers (fix#109).                          */
/*                                                                     */
/*  Cross-file owners (do NOT re-own here): healing-span tail +       */
/*  mass-heal chain + tail arms — earlyReturns-noDamage-healing;      */
/*  reachability + REAL producer bytes + healRidersRun stamp chain —   */
/*  arm-reachability.census; early-chain wiring/consumption —          */
/*  earlyReturns-modal + earlyReturns-generic; GZ legs —               */
/*  execution.laneGz; full post-cast rider block — execution-post-    */
/*  cast-lanes.cla389. Cited-by: seeInvisibilityService.test.js cites */
/*  this file's See Invisibility swallow pin (row kept below).         */
/*                                                                     */
/*  Kill-matrix: M1 arm removed -> next arm intercepts, before/after  */
/*  counts + envelope flip catch; M2 reorder -> invocationCallOrder   */
/*  ascension + before-count fail; M3 swallow<->passThrough swap ->   */
/*  undefined vs LANE_POPUP identity flips; M4 CLA-389 merge skipped  */
/*  -> surge-times-1 fails; M5 short-circuit removed -> after-count   */
/*  >0 fails (heal/damage lanes would also wake).                     */
/*  NO-CLOCK: nothing here advances on wall-clock time; no timers.    */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  Mocks — all dependencies of execution/index.js (complete factories,*/
/*  #1440: every named import of index.js present).                   */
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
// deterministically, here and in resetAllMocks.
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
  // Deleted-chain-twin tripwire (fix#296): the hub must never dispatch this
  // from the noDamage chain — zero-dispatch landmine (see DELETED_TWINS).
  handleFear: vi.fn(() => ({ handled: false })),
  handleConjureVolley: vi.fn(() => ({ handled: false })),
  handleSilence: vi.fn(() => ({ handled: false })),
  handleSleep: vi.fn(() => ({ handled: false })),
  handleColorSpray: vi.fn(() => ({ handled: false })),
}));

// triggerSpellsGz.js is deliberately NOT mocked: its four handlers are
// pure name gates that decline every row below (owner design — the GZ
// lane is owned by execution.laneGz.test.js). The deleted-twin names
// (handleConfusion/handleHypnoticPattern/handleMassSuggestion) stay in
// this factory as ZERO-dispatch landmines — the hub no longer imports
// or dispatches them from the chain; any resurrection flips the pins.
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
  handleHolyAura: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassCureWounds: vi.fn(() => Promise.resolve({ handled: false })),
  handleMassHealingWord: vi.fn(() => Promise.resolve({ handled: false })),
  handlePrayerOfHealing: vi.fn(() => Promise.resolve({ handled: false })),
  handleFalseLife: vi.fn(() => Promise.resolve({ handled: false })),
  handleRemoveCurse: vi.fn(() => Promise.resolve({ handled: false })),
  handleHeroism: vi.fn(() => Promise.resolve({ handled: false })),
  handleLongstrider: vi.fn(() => Promise.resolve({ handled: false })),
  handleSpareTheDying: vi.fn(() => Promise.resolve({ handled: false })),
  handleEnhanceAbility: vi.fn(() => Promise.resolve({ handled: false })),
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
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { resolveHealingBonusesWithDetails, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { computeRange } = await import('./damageCalculation.js');
const { handleSavePath } = await import('./savePath.js');
const { handleNoSavePath } = await import('./noSavePath.js');
const { applyRegenerateSpell } = await import('./helpers.js');
const { checkGlobeOfInvulnerability, checkForcecageBlocked, checkBlockedBySpellcastingBuff } = await import('./blockChecks.js');
const { getCombatSummary: mockCombatSummary } = await import('../../../../../services/encounters/combatData.js');
const {
  handleFear: mockFear,
  handleConjureVolley: mockConjureVolley,
  handleSilence: mockSilence,
} = await import('./modalSpells.js');
const ts = await import('./triggerSpells.js');

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk bytes + documented lightweight route         */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';
const SAVE_DC = 17;

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

// Lightweight second-caller shape, verbatim mirror of
// useActionSpellMetamagic.js ({name, level, baseLevel}) — the ONLY
// production route to every generic-automation-hijacked dedicated arm.
function lightweight(row) {
  return { name: row.name, level: row.level ?? 0, baseLevel: 0 };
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
      saveDc: SAVE_DC,
      modifier: 5,
    },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
  };
}

// The hub-stamped metaCtx every downstream tuple must carry (exact key set).
const stampedMeta = (metaCtx) => ({ ...metaCtx, metamagicHeighten: false });

const LANE_POPUP = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'lane-base' } } };

/* Chain census: the noDamage chain's 34 triggerSpells arms in EXACT order
 * (the LANE GZ True Seeing leg sits between See Invisibility and Flesh to
 * Stone — deliberately unmocked/uncounted, owned by execution.laneGz).
 * shape keys: posRegen(handleRegenerate: spell,getTargetInfo,
 * applyRegenerateSpell,playerStats,campaign) pos4(spell,metaCtx,playerStats,
 * campaign,mapName) obj({spell,metaCtx,spellSaveDc,playerStats,campaign,
 * mapName}) objG(obj + getTargetInfo) cv(handleConjureVolley:
 * (spell,fullSpell)) sil(handleSilence: special, see runCast).
 * 'pass' = passThrough, 'sw' = swallow. sync = non-Promise thunk. */
const CHAIN = [
  { mock: ts.handleRegenerate, lane: 'pass', shape: 'posRegen' },
  { mock: mockConjureVolley, lane: 'pass', shape: 'cv', sync: true },
  { mock: ts.handleSeeInvisibility, lane: 'sw', shape: 'pos4' },
  { mock: ts.handleFleshToStone, lane: 'sw', shape: 'obj' },
  { mock: ts.handleHoldMonster, lane: 'sw', shape: 'obj' },
  { mock: ts.handleBanishment, lane: 'sw', shape: 'obj' },
  { mock: ts.handleMaze, lane: 'sw', shape: 'obj' },
  { mock: ts.handlePowerWordStun, lane: 'pass', shape: 'obj' },
  { mock: ts.handleSlow, lane: 'sw', shape: 'obj' },
  { mock: ts.handleBane, lane: 'sw', shape: 'obj' },
  { mock: ts.handleBless, lane: 'sw', shape: 'obj' },
  { mock: ts.handleBeaconOfHope, lane: 'sw', shape: 'obj' },
  { mock: ts.handleSuggestion, lane: 'sw', shape: 'obj' },
  { mock: ts.handleCommand, lane: 'pass', shape: 'objG' },
  { mock: ts.handleOttoDance, lane: 'sw', shape: 'obj' },
  { mock: ts.handleResilientSphere, lane: 'sw', shape: 'obj' },
  { mock: ts.handleBlur, lane: 'sw', shape: 'pos4' },
  { mock: ts.handleExpeditiousRetreat, lane: 'sw', shape: 'pos4' },
  { mock: ts.handleFriends, lane: 'pass', shape: 'objG' },
  { mock: ts.handleCrownOfMadness, lane: 'pass', shape: 'objG' },
  { mock: ts.handleAnimalFriendship, lane: 'pass', shape: 'obj' },
  { mock: ts.handleDominateBeast, lane: 'pass', shape: 'objG' },
  { mock: ts.handleDominateMonster, lane: 'pass', shape: 'objG' },
  { mock: ts.handleDominatePerson, lane: 'pass', shape: 'objG' },
  { mock: ts.handleRayOfEnfeeblement, lane: 'sw', shape: 'objG' },
  { mock: ts.handleCompelledDuel, lane: 'pass', shape: 'objG' },
  { mock: ts.handleGlobeOfInvulnerability, lane: 'pass', shape: 'pos4' },
  { mock: ts.handleForcecage, lane: 'pass', shape: 'pos4' },
  { mock: mockSilence, lane: 'pass', shape: 'sil', sync: true },
  { mock: ts.handleStinkingCloud, lane: 'sw', shape: 'obj' },
  { mock: ts.handleSleetStorm, lane: 'sw', shape: 'obj' },
  { mock: ts.handleFaerieFire, lane: 'pass', shape: 'obj' },
  { mock: ts.handleTashasHideousLaughter, lane: 'pass', shape: 'obj' },
  { mock: ts.handleImprisonment, lane: 'pass', shape: 'obj' },
];

const ARMS = CHAIN.map((c) => c.mock);
const GENERIC = ts.handleGenericAutomation;
// Healing-lane span arms (Heroism ... Enhance Ability + the mass-heal chain +
// the tail) — must stay UNTOUCHED here (owned by earlyReturns-noDamage-healing).
const DOWNSTREAM = [
  ts.handleHeroism, ts.handleHolyAura, ts.handleLongstrider, ts.handleSpareTheDying, ts.handleEnhanceAbility,
  ts.handleMassCureWounds, ts.handleMassHealingWord, ts.handlePrayerOfHealing, ts.handleFalseLife,
  ts.handleProtectionFromEnergy, ts.handleProtectionFromPoison, ts.handleRemoveCurse, ts.handleResistance,
];
// fix#296 deleted chain twins — ZERO-dispatch landmines on EVERY row (the
// healing file's retired-leg pattern): the hub never dispatches them from
// the chain; any resurrection flips every pin red.
const DELETED_TWINS = [mockFear, ts.handleConfusion, ts.handleHypnoticPattern, ts.handleMassSuggestion];
const INERT = [
  rollExpression, rollExpressionMaximized, resolveHealingBonusesWithDetails, applyHealingToTarget,
  markFortifiedHealthUsedIfGranted, computeRange, handleSavePath, handleNoSavePath,
  executeHandler, triggerHealingWord,
];

const SHAPES = {
  posRegen: (spell, _meta, stats, svc) => [spell, svc.getTargetInfo, applyRegenerateSpell, stats, CAMPAIGN],
  pos4: (spell, meta, stats) => [spell, meta, stats, CAMPAIGN, undefined],
  // #1002: the obj/objG call objects now carry the hub's `characters` roster key —
  // the base lane (no roster in services) pins characters: undefined (toEqual's
  // undefined tolerance keeps the UNWIRED arms' key-absent faces green); the
  // transport lane below drives the wired arms with a real roster (same reference).
  obj: (spell, meta, stats, svc) => [{ spell, metaCtx: meta, spellSaveDc: SAVE_DC, playerStats: stats, campaignName: CAMPAIGN, mapName: undefined, characters: svc.characters }],
  objG: (spell, meta, stats, svc) => [{ spell, metaCtx: meta, spellSaveDc: SAVE_DC, getTargetInfo: svc.getTargetInfo, playerStats: stats, campaignName: CAMPAIGN, mapName: undefined, characters: svc.characters }],
  // handleConjureVolley receives (spell, fullSpell); disk-full Conjure Volley
  // (aoe set, automation null) skips the lookup -> fullSpell IS spell.
  cv: (spell) => [spell, spell],
};

function resetAllMocks() {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue([]);
  resolveSpellDamageWithTypes.mockReturnValue(null);
  for (const c of CHAIN) {
    if (c.sync) c.mock.mockReturnValue({ handled: false });
    else c.mock.mockResolvedValue({ handled: false });
  }
  for (const arm of [...DOWNSTREAM, GENERIC]) arm.mockResolvedValue({ handled: false });
  for (const twin of DELETED_TWINS) twin.mockResolvedValue({ handled: false });
  triggerWildMagicSurge.mockResolvedValue(null);
  triggerHealingWord.mockResolvedValue(undefined);
}

let consoleError;

async function runCast(row) {
  resetAllMocks();
  const list = row.rules === '2024' ? spells2024 : spells5e;
  const disk = diskRow(list, row.name);
  const spell = row.kind === 'light' ? lightweight(disk) : { ...disk };
  const stats = makePlayerStats(row.rules);
  const metaCtx = { targetName: 'Goblin' };
  const meta = stampedMeta(metaCtx);
  const services = {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: stats,
    getTargetInfo: async () => ({ name: 'Goblin' }),
    campaignName: CAMPAIGN,
    // #1002 transport lane: rows may carry a roster; the base lane's undefined
    // is byte-equivalent to today's absent key at every executeSpellCast seam.
    characters: row.characters,
  };
  const { mock: arm, lane, shape, sync } = CHAIN[row.i];

  const once = lane === 'pass' ? { handled: true, result: LANE_POPUP } : { handled: true };
  if (sync) arm.mockReturnValueOnce(once);
  else arm.mockResolvedValueOnce(once);

  const purity = { ...spell };
  const result = await executeSpellCast(spell, metaCtx, services);

  // Envelope semantics: passThrough forwards the handler result VERBATIM
  // (the merge keeps it ahead of the surge), swallow resolves undefined.
  if (lane === 'pass') expect(result).toBe(LANE_POPUP);
  else expect(result).toBeUndefined();

  // Exact dispatch tuple against REAL index.js call sites.
  expect(arm).toHaveBeenCalledTimes(1);
  if (shape === 'sil') {
    // handleSilence receives a fresh arrow wrapper for getCombatSummary —
    // identity comparison is impossible; verify exact key set, references,
    // and that the wrapper DELEGATES to the combatData mock with the campaign
    // name.
    const [arg] = arm.mock.lastCall;
    expect(Object.keys(arg).sort()).toEqual(['campaignName', 'getCombatSummary', 'metaCtx', 'playerStats', 'spell']);
    expect(arg.spell).toBe(spell);
    expect(arg.metaCtx).toEqual(meta);
    expect(arg.playerStats).toBe(stats);
    expect(arg.campaignName).toBe(CAMPAIGN);
    // PP169/#398 Wave 19: the cast seam's cast-event stamp reads the cached
    // board once (executeSpellCast's lastSpellCast round source) — the arm's
    // wrapper itself is still never invoked by the dispatch.
    expect(mockCombatSummary).toHaveBeenCalledTimes(1);
    expect(arg.getCombatSummary(CAMPAIGN)).toBeNull();
    expect(mockCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
  } else {
    expect(arm).toHaveBeenCalledWith(...SHAPES[shape](spell, meta, stats, services));
    if (row.characters && (shape === 'obj' || shape === 'objG')) {
      // #1002: the roster rides BY REFERENCE into the arm's call object — no clone,
      // no fabrication (the service leg forwards it to executeHandler's 5th arg).
      const [arg] = arm.mock.lastCall;
      expect(arg.characters).toBe(row.characters);
    }
  }

  // Full first-chain census: every earlier arm ran declined, every later
  // arm is short-circuited; the deleted-twin landmines never dispatch.
  CHAIN.forEach((c, j) => {
    expect(c.mock).toHaveBeenCalledTimes(j <= row.i ? 1 : 0);
  });
  for (const twin of DELETED_TWINS) expect(twin).toHaveBeenCalledTimes(0);

  // The generic-automation arm ran declined BEFORE this chain (early chain),
  // and the whole heal/damage span stayed inert.
  expect(GENERIC).toHaveBeenCalledTimes(1);
  for (const arm2 of DOWNSTREAM) expect(arm2).toHaveBeenCalledTimes(0);
  for (const m of INERT) expect(m).toHaveBeenCalledTimes(0);
  expect(services.rollDamage).toHaveBeenCalledTimes(0);
  expect(services.rollAttack).toHaveBeenCalledTimes(0);

  // Block checks ran declined pre-chain.
  expect(checkBlockedBySpellcastingBuff).toHaveBeenCalledTimes(1);
  expect(checkGlobeOfInvulnerability).toHaveBeenCalledTimes(1);
  expect(checkForcecageBlocked).toHaveBeenCalledTimes(1);

  // CLA-389 seam: post-cast riders run exactly once, AFTER the intercept —
  // intercept position proof.
  expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);
  const orders = [GENERIC, ...ARMS.slice(0, row.i + 1), triggerWildMagicSurge].map((m) => m.mock.invocationCallOrder[0]);
  expect(orders).toEqual([...orders].sort((a, b) => a - b));
  expect(new Set(orders).size).toBe(orders.length);

  // Golden-path purity: no console noise, no caller-payload mutation
  // (#1360 unguarded-deref guard; metaCtx stays the caller's own bytes).
  expect(consoleError).toHaveBeenCalledTimes(0);
  expect(spell).toEqual(purity);
  expect(metaCtx).toEqual({ targetName: 'Goblin' });
}

/* ------------------------------------------------------------------ */
/*  Lanes                                                            */
/* ------------------------------------------------------------------ */

describe('executeSpellCast noDamage base chain — lightweight route: hijacked names intercept their dedicated arm at its exact position, envelope exact, later arms/heal/damage lanes inert, riders merge once', () => {
  beforeEach(() => {
    // URL-aware fetch stub: REAL lookupFullSpell resolves both catalog tiers
    // deterministically (no live :80 dependency).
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

  const lightRows = [
    { i: 0, name: 'Regenerate', kind: 'light', label: 'first arm passThrough — the posRegen tuple is the only one carrying getTargetInfo + applyRegenerateSpell' },
    { i: 2, name: 'See Invisibility', kind: 'light', label: 'swallow (cited-by seeInvisibilityService.test.js)' },
    { i: 3, name: 'Flesh to Stone', kind: 'light', label: 'swallow' },
    { i: 11, name: 'Beacon of Hope', kind: 'light', label: 'swallow' },
    { i: 12, name: 'Suggestion', kind: 'light', label: 'swallow — the early mass-suggestion gate is owned by earlyReturns-modal; the deleted chain twin stays a landmine' },
    { i: 26, name: 'Globe of Invulnerability', kind: 'light', label: 'passThrough (blockChecks owns the inbound block face)' },
    { i: 27, name: 'Forcecage', kind: 'light', label: 'passThrough (blockChecks owns the inbound block face)' },
  ];

  for (const r of lightRows) {
    it(`lightweight "${r.name}" (${r.label}) intercepts at CHAIN[${r.i}], envelope exact, later arms/heal/damage lanes inert, riders merge once`, async () => {
      await runCast(r);
    });
  }
});

describe('executeSpellCast noDamage base chain — LIVE disk route: automation-null disk rows reach their dedicated arm; the generic-automation arm declines for real', () => {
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

  const diskRows = [
    { i: 1, name: 'Conjure Volley', rules: '2024', kind: 'disk', label: 'SYNC arm, (spell, fullSpell) SAME-identity tuple — disk aoe set + automation null skips the lookup' },
    { i: 4, name: 'Hold Monster', kind: 'disk', label: 'swallow — dual-name arm in the REAL handler (triggerSpells.js); the hub chain is name-blind' },
    { i: 5, name: 'Banishment', kind: 'disk', label: 'swallow' },
    { i: 6, name: 'Maze', kind: 'disk', label: 'swallow' },
    { i: 7, name: 'Power Word Stun', kind: 'disk', label: 'passThrough' },
    { i: 9, name: 'Bane', kind: 'disk', label: 'swallow' },
    { i: 10, name: 'Bless', kind: 'disk', label: 'swallow' },
    { i: 13, name: 'Command', kind: 'disk', label: 'passThrough command-choice modal envelope' },
    { i: 14, name: "Otto's Irresistible Dance", rules: '2024', kind: 'disk', label: 'swallow (SERVICE-shielded at the generic arm)' },
    { i: 15, name: "Otiluke's Resilient Sphere", rules: '2024', kind: 'disk', label: 'swallow (SERVICE-shielded at the generic arm)' },
    { i: 16, name: 'Blur', kind: 'disk', label: 'swallow pos4' },
    { i: 17, name: 'Expeditious Retreat', kind: 'disk', label: 'swallow pos4' },
    { i: 18, name: 'Friends', kind: 'disk', label: 'passThrough' },
    { i: 19, name: 'Crown of Madness', rules: '2024', kind: 'disk', label: 'passThrough (SERVICE-shielded; row exists on BOTH disks since #1264 — 2024 bytes are the control)' },
    { i: 19, name: 'Crown of Madness', kind: 'disk', label: 'passThrough — #1271 5e falsifier: the #1264-authored 5e row (real bytes) intercepts the SAME arm; SERVICE-shielded' },
    { i: 20, name: 'Animal Friendship', kind: 'disk', label: 'passThrough' },
    { i: 21, name: 'Dominate Beast', kind: 'disk', label: 'passThrough' },
    { i: 22, name: 'Dominate Monster', kind: 'disk', label: 'passThrough (save_only automation declined at the generic arm)' },
    { i: 23, name: 'Dominate Person', kind: 'disk', label: 'passThrough' },
    { i: 24, name: 'Ray of Enfeeblement', kind: 'disk', label: 'swallow (only swallow among the dominate-family arms)' },
    { i: 25, name: 'Compelled Duel', kind: 'disk', label: 'passThrough' },
    { i: 28, name: 'Silence', kind: 'disk', label: 'SYNC arm with injected getCombatSummary wrapper — delegation verified' },
    { i: 29, name: 'Stinking Cloud', kind: 'disk', label: 'swallow' },
    { i: 30, name: 'Sleet Storm', kind: 'disk', label: 'swallow' },
    { i: 31, name: 'Faerie Fire', kind: 'disk', label: 'passThrough' },
    { i: 32, name: "Tasha's Hideous Laughter", rules: '2024', kind: 'disk', label: 'passThrough forwards the handler result VERBATIM' },
    { i: 33, name: 'Imprisonment', kind: 'disk', label: 'passThrough (2024 disk hijacked at the generic arm — census-owned)' },
  ];

  for (const r of diskRows) {
    it(`${r.rules ?? '5e'} disk bytes "${r.name}" (${r.label}) intercept at CHAIN[${r.i}], full-census decline before, zero after`, async () => {
      await runCast(r);
    });
  }
});

// #1002 (fixpass — Class C transport wiring): the HUB leg of the characters
// roster transport. Every wired noDamage arm receives the hub's roster as the
// `characters` key on its call object — BY REFERENCE (runCast asserts the
// identity) — so the wrapper spreads it into the service metaCtx and the
// service forwards it to executeHandler's 5th arg (the handler immunity-gate
// input; per-dispatch service legs pinned in the *Service.test.js lanes, the
// wrapper spread leg in triggerSpells.transport.test.js, the confusion early
// leg in earlyReturns-modal.test.js). Stinking Cloud is the LIT precedent arm
// (handleStinkingCloud :371 idiom) — its row proves the lane end-to-end.
describe('executeSpellCast noDamage base chain — #1002 characters transport: wired arms receive the hub roster by reference at their exact chain position', () => {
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

  const ROSTER = Object.freeze([{ name: 'Goblin' }, { name: 'TestWizard', computedStats: { immunities: ['charmed'] } }]);

  const transportRows = [
    { i: 4, name: 'Hold Monster', kind: 'disk', label: 'holdMonsterHandler paralyzed gate (5e disk — the 2024 row is generic-arm consumed)' },
    { i: 12, name: 'Suggestion', kind: 'light', label: 'suggestionHandler charmed gate (lightweight route — the disk row is generic-arm consumed)' },
    { i: 13, name: 'Command', kind: 'disk', label: 'commandHandler grovel-prone gate (payload metaCtx carries the roster)' },
    { i: 14, name: "Otto's Irresistible Dance", rules: '2024', kind: 'disk', label: 'ottosDanceHandler charmed gate (SERVICE-shielded at the generic arm)' },
    { i: 18, name: 'Friends', kind: 'disk', label: 'friendsHandler charmed gate' },
    { i: 21, name: 'Dominate Beast', kind: 'disk', label: 'dominateHandler charmed gate' },
    { i: 22, name: 'Dominate Monster', kind: 'disk', label: 'dominateHandler charmed gate (save_only automation declined at the generic arm)' },
    { i: 23, name: 'Dominate Person', kind: 'disk', label: 'dominateHandler charmed gate' },
    { i: 29, name: 'Stinking Cloud', kind: 'disk', label: 'the LIT precedent arm — the roster was ALREADY threaded (handleStinkingCloud :371 idiom)' },
    { i: 30, name: 'Sleet Storm', kind: 'disk', label: 'sleetStormHandler cast-time Prone immunity gate (#34(iii) service-lane threading — handleStinkingCloud sibling arm)' },
  ];

  for (const r of transportRows) {
    it(`${r.rules ?? '5e'} "${r.name}" (${r.label}) — CHAIN[${r.i}] call object carries the roster BY REFERENCE, full census intact`, async () => {
      await runCast({ ...r, characters: ROSTER });
    });
  }
});

describe('executeSpellCast noDamage base chain — deleted-twin fall-through: a dc-bearing name no arm handles runs the FULL chain declined, lands on the save seam; the fix#296 twins never dispatch', () => {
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

  it('lightweight "Fear" falls through all 34 arms unhandled — every arm ran once declined, the dc-bearing save seam runs (lookup merged the disk dc), riders merge once, resolves null; fear/confusion/hypnotic/mass-suggestion twins stay ZERO', async () => {
    // fix#296 (#1473): the :279-era handleFear hub arm is DELETED — the host
    // no longer dispatches it. Lightweight Fear ({name, level, baseLevel})
    // carries no spell.dc for the early modal gate, and disk-full Fear is
    // consumed at the generic-automation arm, so NO byte-honest production
    // envelope reaches a fear chain arm (#1455 fabrication ban). The route
    // home modalSpells.handleFear stays byte-stable (owner constraint); this
    // cast pins the fall-through face for a deleted twin name.
    resetAllMocks();
    const spell = lightweight(diskRow(spells5e, 'Fear'));
    const stats = makePlayerStats();
    const metaCtx = { targetName: 'Goblin' };
    const services = { rollAttack: vi.fn(), rollDamage: vi.fn(), playerStats: stats, getTargetInfo: async () => ({ name: 'Goblin' }), campaignName: CAMPAIGN };

    const result = await executeSpellCast(spell, metaCtx, services);

    // Full fall-through census: EVERY arm of the chain ran once and declined.
    for (const c of CHAIN) expect(c.mock).toHaveBeenCalledTimes(1);
    // Deleted-twin landmines: zero dispatch even for their own historical
    // names (any resurrection of a hub dispatch flips these red).
    for (const twin of DELETED_TWINS) expect(twin).toHaveBeenCalledTimes(0);

    // Unhandled fall-through (runNoDamagePath tail): the dc-bearing save
    // seam — lookupFullSpell merged the disk dc into the lightweight
    // envelope, so handleSavePath runs and the no-save path never does.
    // Deleted-leg landmine: the dead Healing-Word execution leg never fires.
    expect(triggerHealingWord).toHaveBeenCalledTimes(0);
    expect(handleSavePath).toHaveBeenCalledTimes(1);
    expect(handleNoSavePath).toHaveBeenCalledTimes(0);
    expect(computeRange).toHaveBeenCalledTimes(1);

    // The fall-through still pays its post-cast riders exactly once.
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);

    expect(result).toBeNull(); // unhandled: the merged post-cast block resolves the null surge
    expect(consoleError).toHaveBeenCalledTimes(0);
  });
});