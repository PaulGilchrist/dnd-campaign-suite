// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  executeSpellCast HEALING-LADDER EDGES — the arms                  */
/*  index.genericHealFortified.test.js declares out-of-span at its     */
/*  heal gate (heal_at_slot_level -> runGenericHealPath): the          */
/*  resolveGenericHeal slot guard + spell.level fallback (index.js     */
/*  :640-:644), resolveHealExpression (:485-:491) below-min /          */
/*  highestBelow / null-expression edges, and runGenericHealPath's     */
/*  rider behavior on a null heal.                                      */
/*                                                                     */
/*  Unit under test is ./index.js REAL; sibling modules (trigger /     */
/*  modal / helpers / blockChecks / save / noSave / damageCalc) and    */
/*  leaves (dice, bonus oracle, riders, log, store, combat ctx) are    */
/*  mocked — fortified-lane architecture — so every byte asserted here */
/*  is index.js's own.                                                  */
/*                                                                     */
/*  OWNERSHIP (cite, do not re-grow): generic-heal lane bytes, FT-012  */
/*  latch, clamps, 'max' branch, rider merges —                        */
/*  index.genericHealFortified.test.js; highestBelow ABOVE ladder max  */
/*  — aoeSpells.test.js (REAL 2024 Goodberry at slot 2);               */
/*  cantripSpellAbility-absent LOUD coalesce — spellStats.test.js      */
/*  Row E (this file's former row 4 was that duplicate — removed).     */
/*                                                                     */
/*  FIXTURE INTEGRITY: REAL disk rows (spells.json, both catalogs      */
/*  existence-censused at load) drive rows 1-2 and the below-min arm   */
/*  of row 3. Row 3's synthetic gap-ladder probe is REQUIRED: no disk  */
/*  heal ladder is sparse (byte-verified at load below), so disk bytes */
/*  alone cannot reach highestBelow. The probe does not impersonate    */
/*  ("Probe Gap-Ladder Heal" is not a disk spell) and its disk MISS is */
/*  pinned live as the provenance console tuple. Campaign lockdown:    */
/*  "test-campaign" only. fetch is URL-aware: serves both REAL         */
/*  catalogs by URL substring.                                         */
/*                                                                     */
/*  NO-CLOCK POLICY: every spell here is instantaneous; Date.now()     */
/*  appears only as log timestamps (benign category).                  */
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

// index.js imports only the three trigger fns below; the empowered-evocation
// getters belong to damageCalculation.js, which is mocked wholesale here.
vi.mock('../../../../rules/spells/postCastRiderService.js', () => ({
  triggerBewitchingMagic: vi.fn(() => Promise.resolve()),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve()),
  triggerSpellThief: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/handlers/spells/sanctuaryHandler.js', () => ({
  endSanctuary: vi.fn(),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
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

// Path must match index.js's own import depth (../../../../ — four levels),
// otherwise the mock registers against a nonexistent module and the REAL
// buffService silently runs (its activeBuffs store read leaks into censuses).
vi.mock('../../../../combat/buffs/buffService.js', () => ({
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

// Landmine dice: constant expressions are answered byte-faithfully (a disk/
// edge literal total equals its text); every other expression THROWS — no
// fabricated naturals, no silent queue fallback.
vi.mock('../../../../dice/diceRoller.js', () => {
  const landmine = (name) => vi.fn((expr) => {
    throw new Error(`unexpected ${name}(${String(expr)}) in healing-edge lane`);
  });
  return {
    rollExpression: landmine('rollExpression'),
    rollExpressionMaximized: landmine('rollExpressionMaximized'),
    applyHealingRerollOnes: landmine('applyHealingRerollOnes'),
  };
});

vi.mock('./helpers.js', () => ({
  refundSpellBreakerSlot: vi.fn(),
  applyHexEffects: vi.fn(),
  applyPowerWordHealToTarget: vi.fn(),
  applyPowerWordKillToTarget: vi.fn(),
  triggerArcaneWard: vi.fn(() => Promise.resolve()),
  triggerDispelMagic: vi.fn(() => Promise.resolve()),
  triggerExpertDivination: vi.fn(() => Promise.resolve(null)),
  applyRegenerateSpell: vi.fn(),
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
  handleConjureVolley: vi.fn(() => ({ handled: false })),
  handleSilence: vi.fn(() => ({ handled: false })),
  handleSleep: vi.fn(() => ({ handled: false })),
  handleColorSpray: vi.fn(() => ({ handled: false })),
}));

// Exactly the names index.js imports from ./triggerSpells.js — nothing more.
vi.mock('./triggerSpells.js', () => ({
  handleRegenerate: vi.fn(() => Promise.resolve({ handled: false })),
  handleSeeInvisibility: vi.fn(() => Promise.resolve({ handled: false })),
  handleFleshToStone: vi.fn(() => Promise.resolve({ handled: false })),
  handleHoldMonster: vi.fn(() => Promise.resolve({ handled: false })),
  handleBanishment: vi.fn(() => Promise.resolve({ handled: false })),
  handleMaze: vi.fn(() => Promise.resolve({ handled: false })),
  handlePowerWordStun: vi.fn(() => Promise.resolve({ handled: false })),
  handleSlow: vi.fn(() => Promise.resolve({ handled: false })),
  handleBane: vi.fn(() => Promise.resolve({ handled: false })),
  handleBless: vi.fn(() => Promise.resolve({ handled: false })),
  handleBeaconOfHope: vi.fn(() => Promise.resolve({ handled: false })),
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
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const { triggerPostCastSelfHeals, triggerPostCastAllyHeals } = await import('../../../../rules/spells/postCastHealService.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { getCombatContext } = await import('../../../combat/damageUtils.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { resolveHealingBonusesWithDetails, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { computeRange } = await import('./damageCalculation.js');
const { handleSavePath } = await import('./savePath.js');
const { handleNoSavePath } = await import('./noSavePath.js');

const CAMPAIGN = 'test-campaign';
const CASTER = 'Healing_Edge_Cleric';
const TARGET = 'Healing_Edge_Target';
const COMBAT_CTX = { round: 3 };

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

// Existence census at load: every disk byte this file leans on.
const DISK_HEAL = diskRow(spells5e, 'Heal');
if (DISK_HEAL.level !== 6 || DISK_HEAL.heal_at_slot_level['6'] !== '70') {
  throw new Error('disk bytes moved: Heal must stay level 6 with {6:"70"}');
}
// Byte-verified fixture premise (header): no disk heal ladder is sparse, so
// highestBelow requires the synthetic probe in row 3.
for (const s of [...spells5e, ...spells2024]) {
  const h = s.heal_at_slot_level;
  if (!h) continue;
  const ks = Object.keys(h).map(Number).sort((a, b) => a - b);
  if (ks.some((k, i) => i > 0 && k !== ks[i - 1] + 1)) {
    throw new Error(`fixture premise broken: ${s.name} now has a SPARSE heal ladder — row 3 may switch to disk bytes`);
  }
}

function casterStats(overrides = {}) {
  return {
    name: CASTER,
    rules: '5e',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 3 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 15,
    ...overrides,
  };
}

function makeServices(caster) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: caster,
    getTargetInfo: async () => ({ name: TARGET }),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: 'testMap',
    characters: [{ name: TARGET, type: 'player' }],
  };
}

function runtimeReads({ maxHp = 100, currentHp = 20 } = {}) {
  return (_who, key) => {
    if (key === 'activeConditions' || key === 'targetEffects') return [];
    if (key === 'hitPoints') return maxHp;
    if (key === 'currentHitPoints') return currentHp;
    return undefined;
  };
}

// Strips the nondeterministic timestamp but pins presence + campaign scope.
function loggedEntries() {
  return addEntry.mock.calls.map(([campaign, entry]) => {
    expect(campaign).toBe(CAMPAIGN);
    expect(Number.isFinite(entry.timestamp)).toBe(true);
    const rest = { ...entry };
    delete rest.timestamp;
    return rest;
  });
}

function expectAscending(mocks) {
  const orders = mocks.map((m) => m.mock.invocationCallOrder[0]);
  expect(orders).toEqual([...orders].sort((a, b) => a - b));
  expect(new Set(orders).size).toBe(orders.length);
}

const castLogOf = (spell, spellLevel) => ({
  type: 'spell',
  characterName: CASTER,
  targetName: TARGET,
  spellName: spell.name,
  spellLevel,
  castingTime: spell.casting_time,
  damageType: null,
  damageFormula: null,
  saveDC: null,
  concentration: !!spell.concentration,
  description: (spell.description || []).join(' ') || null,
});

const diceEnvelope = (formula, rolls, healAmount, rawTotal) => ({
  targetName: TARGET,
  healAmount,
  formula,
  rolls,
  rawTotal,
  bonusHeal: 0,
  bonusDetails: [],
  healingRerollOriginalRolls: null,
  healingRerollDisplayRolls: rolls,
});

const hpLogOf = (spell, { delta, currentHp, maxHp, formula }) => ({
  type: 'hp_change',
  targetName: TARGET,
  delta,
  currentHp,
  maxHp,
  isHealing: true,
  sourceName: CASTER,
  note: spell.name,
  formula,
  bonusDetails: undefined,
});

let consoleError;

beforeEach(() => {
  vi.clearAllMocks();
  // URL-aware fetch stub: REAL lookupFullSpell resolves both catalogs from
  // the same imported disk bytes.
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
  })));
  consoleError = vi.spyOn(console, 'error');
  getRuntimeValue.mockImplementation(runtimeReads());
  getCombatContext.mockResolvedValue(COMBAT_CTX);
  rollExpression.mockImplementation((expr) => {
    const m = /^(\d+)$/.exec(String(expr));
    if (m) return { total: Number(m[1]), rolls: [Number(m[1])] };
    throw new Error(`unpinned rollExpression(${String(expr)})`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  consoleError.mockRestore();
});

describe('executeSpellCast heal-ladder edges — the arms index.genericHealFortified declares out-of-span', () => {
  it('resolveGenericHeal slot guard: disk-Heal probe with level:null + slotLevel:null rejects with the exact guard message, stamps the exact loud console tuple, pays ONLY the pre-throw census, and every heal/post-cast collaborator stays at zero', async () => {
    // Provenance: every REAL disk heal row carries an integer level, so the
    // double-null guard arm is only reachable via a disk-derived null-level
    // clone (non-impersonating input edge: the name still resolves on disk).
    const probe = { ...DISK_HEAL, level: null };
    const services = makeServices(casterStats());

    const err = await executeSpellCast(probe, { slotLevel: null, targetName: TARGET }, services).catch((e) => e);

    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('slot level is required for healing spell');
    expect(consoleError.mock.calls).toEqual([
      ['[spellCast] executeSpellCast: slot level is missing (metaCtx.slotLevel and spell.level) for healing spell'],
    ]);
    // Paid before the throw: the forcecage-gate + antimagic targetEffects
    // reads, the hostile Battle-Magic stamp (disk Heal is '1 action'), and
    // exactly the generic cast log — spellLevel spell.level || 0 lands the
    // probe null as 0. (S287: the magical-ambush activeConditions read is
    // GONE — the resolver gates its reads on the magical_ambush passive and
    // this caster carries none.) endSanctuaryOnCast is post-cast and never
    // happens because the throw outruns the post-cast merge.
    expect(getRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects'],
      ['campaign', 'targetEffects'],
    ]);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
      // PP169/#398 Wave 19: the cast-event record — executeSpellCast stamps
      // the campaign lastSpellCast at the central cast seam, before the
      // heal-path slot-guard throw below.
      ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName: 'Heal', round: 1 }), CAMPAIGN],
    ]);
    expect(loggedEntries()).toEqual([castLogOf(probe, 0)]);
    // Zero after the throw: bonus oracle, dice, HP bounds, combat producer,
    // latch, the path riders (the throw precedes runGenericHealPath's tail),
    // healing word, and every post-cast rider/merge byte.
    expect(resolveHealingBonusesWithDetails).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionMaximized).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    expect(markFortifiedHealthUsedIfGranted).not.toHaveBeenCalled();
    expect(triggerHealingWord).not.toHaveBeenCalled();
    expect(triggerPostCastSelfHeals).not.toHaveBeenCalled();
    expect(triggerPostCastAllyHeals).not.toHaveBeenCalled();
    expect(triggerWildMagicSurge).not.toHaveBeenCalled();
    expect(computeRange).not.toHaveBeenCalled();
    expect(handleSavePath).not.toHaveBeenCalled();
    expect(handleNoSavePath).not.toHaveBeenCalled();
    expect(services.rollAttack).not.toHaveBeenCalled();
    expect(services.rollDamage).not.toHaveBeenCalled();
  });

  it('slotLevel fallback (metaCtx.slotLevel || spell.level): disk Heal {6:"70"} with slotLevel null AND falsy-0 both resolve to spell.level 6 — rolls byte-faithful "70" through the full exact write/log/order census', async () => {
    for (const slotArm of [null, 0]) {
      vi.clearAllMocks();
      getRuntimeValue.mockImplementation(runtimeReads());
      const services = makeServices(casterStats());

      const result = await executeSpellCast(DISK_HEAL, { slotLevel: slotArm, targetName: TARGET }, services);

      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('70');
      expect(rollExpressionMaximized).not.toHaveBeenCalled();
      expect(resolveHealingBonusesWithDetails).toHaveBeenCalledWith(
        services.playerStats,
        { prof: 4, level: 15, slotLevel: 6, campaignName: CAMPAIGN, targetStats: services.characters[0] },
      );
      // gap = 100 - 20 = 80; heal 70 lands unclamped at 90.
      expect(result).toStrictEqual(diceEnvelope('70', [70], 70, 70));
      expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
      expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, 70, CAMPAIGN);
      expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledWith([], services.playerStats, services.characters[0], CAMPAIGN);
      expect(loggedEntries()).toEqual([
        castLogOf(DISK_HEAL, 6),
        hpLogOf(DISK_HEAL, { delta: 70, currentHp: 90, maxHp: 100, formula: '70' }),
      ]);
      // The generic-heal gate returns handled before the healing-word trigger
      // ever fires — and the 2-arg target store reads inside
      // resolveTargetHpBounds are pinned by the exact call sequence below.
      expect(triggerHealingWord).not.toHaveBeenCalled();
      expect(getRuntimeValue.mock.calls).toEqual([
        ['campaign', 'targetEffects'],
        ['campaign', 'targetEffects'],
        [TARGET, 'hitPoints'],
        [TARGET, 'currentHitPoints'],
        ['campaign', 'targetEffects'],
      ]);
      // PP169/#398 Wave 19: the cast-event record (campaign lastSpellCast)
      // rides the census after the CLA-399 action stamp.
      expect(setRuntimeValue.mock.calls).toEqual([
        [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
        ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName: 'Heal', round: 1 }), CAMPAIGN],
      ]);
      expectAscending([rollExpression, getCombatContext, applyHealingToTarget, markFortifiedHealthUsedIfGranted]);
    }
  });

  it('resolveHealExpression edges: disk Heal below ladder minimum (slot 5 < 6) returns null with riders still running once, and a synthetic gap-ladder probe at slot 7 takes the HIGHEST tier at or below ("70", not "55")', async () => {
    const services = makeServices(casterStats());

    // Arm 1 — null-expression on REAL disk bytes: no oracle, no dice, no HP
    // read for the target, no combat write, no log beyond the cast, no latch,
    // no healing-word — yet the self+ally riders fire exactly once inside
    // runGenericHealPath (healRidersRun:'pair' — the post-cast merge defers
    // both) and the lane value stays null.
    const nullResult = await executeSpellCast(DISK_HEAL, { slotLevel: 5, targetName: TARGET }, services);
    expect(nullResult).toBe(null);
    expect(resolveHealingBonusesWithDetails).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(applyHealingToTarget).not.toHaveBeenCalled();
    expect(markFortifiedHealthUsedIfGranted).not.toHaveBeenCalled();
    expect(triggerHealingWord).not.toHaveBeenCalled();
    expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1);
    expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1);
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);
    expect(loggedEntries()).toEqual([castLogOf(DISK_HEAL, 6)]);
    expect(getRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects'],
      ['campaign', 'targetEffects'],
      ['campaign', 'targetEffects'],
    ]);

    // Arm 2 — synthetic probe, provenance in the header: required because
    // every disk heal ladder is contiguous (load-time byte census above), so
    // highestBelow is disk-unreachable. Non-impersonating name; its disk MISS
    // is itself pinned as the provenance tuple.
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation(runtimeReads({ maxHp: 100, currentHp: 45 }));
    const probe = {
      name: 'Probe Gap-Ladder Heal', level: 6, school: 'Evocation',
      casting_time: '1 action', components: ['V', 'S'], range: 'touch',
      heal_at_slot_level: { 5: '55', 6: '70', 8: '90' },
    };

    const result = await executeSpellCast(probe, { slotLevel: 7, targetName: TARGET }, services);

    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('70');
    // gap = 100 - 45 = 55 -> the 70-byte heal clamps to 55 (edge byte here;
    // the clamp machinery is owned by the fortified sibling).
    expect(result).toStrictEqual(diceEnvelope('70', [70], 55, 70));
    expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, 55, CAMPAIGN);
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledWith([], services.playerStats, services.characters[0], CAMPAIGN);
    expect(loggedEntries()).toEqual([
      castLogOf(probe, 6),
      hpLogOf(probe, { delta: 55, currentHp: 100, maxHp: 100, formula: '70' }),
    ]);
    expect(consoleError.mock.calls).toEqual([
      ['[spellCast] Spell not found in spells.json:', probe.name],
    ]);
  });
});
