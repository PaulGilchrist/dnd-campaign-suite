// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  OWNER: CLA-219 fold TRANSPORT — the hub consumer lanes of the     */
/*  resolveMagicalAmbushInvisible result: hasInvisible and the        */
/*  metamagicHeighten fold (index.js :933). Three lanes + the resolver */
/*  discriminants:                                                  */
/*   - dedicated-handler chain (:391 handleCommand echo),            */
/*   - savePath opts (:1041-1043: stamped metaCtx + RAW hasInvisible */
/*     + real disk formula + threaded store reader),                 */
/*   - status-effects fallback rollDamage context (:305-318),        */
/*   - resolve discriminants (:144 passive_rule+magical_ambush AND   */
/*     :153 case-coerced invisible condition).                       */
/*                                                                     */
/*  Ownership reconciled — cited, NEVER re-grown here:                 */
/*   - ambush THROW family + SP-002 null-conditions degrade family:   */
/*     execution-early-resolutions.test.js (fix#126/#1495).           */
/*   - 3-arg ambush read census (campaignName arity, exact tuple):    */
/*     execution-early-resolutions.test.js (:452 census).             */
/*   - hostile cast side effects (Friends/Invisibility release at     */
/*     the cast seam, Friends gate casings): execution-early-         */
/*     resolutions.test.js (#1382).                                   */
/*   - cast log row content + count: index.castRowTargetName /        */
/*     attackLane-cast-row-count.                                     */
/*   - ruleset-aware lookupFullSpell URL routing:                     */
/*     noformula-modals:346 + aoeHealingSpecial.test.js;             */
/*     pinned once below on this file's both-ruleset arms only.       */
/*   - generic :710 envelope stamp + caller purity: earlyReturns-     */
/*     generic:445 / index.generic-metaCtx.                           */
/*   - CLA-134 finalFormula/featsOfChaosArmedAtCast semantics:        */
/*     aoeSpells.test.js:375 (presence at the savePath seam still    */
/*     pinned below).                                                 */
/*   - savePath-internal metamagicHeighten discrimination:            */
/*     savePath-aoe-meta / savePath-single-target (module-direct).    */
/*                                                                     */
/*  FIXTURE TRUTH: disk rows pulled programmatically from both ruleset */
/*  datasets; the Magical Ambush passive bytes come from               */
/*  public/data/2024/classes.json — zero fabricated spell shapes       */
/*  (the retired fixtures' 5:'5d10' PK tier does NOT exist on the 5e   */
/*  disk). resolveSpellDamageWithTypes runs REAL (pure) so formula     */
/*  routing is disk bytes: Command -> null formula (noDamage lane),    */
/*  Phantasmal Killer -> '4d10' (savePath lane), Telekinesis -> null   */
/*  (fallback lane). fetch is mocked to serve the same disk JSON —    */
/*  no network. psychicSpellsHandler + compelledDuelHandler +         */
/*  castingTimeUtils run REAL (pure guards).                          */
/*                                                                     */
/*  LAWS PINNED: (1) the fold stamps metamagicHeighten on every lane's */
/*  payload and the caller object is never mutated (fresh spread);     */
/*  (2) BOTH disk discriminants AND an invisible condition are         */
/*  required, case-coerced (:153 String().toLowerCase); (3) an         */
/*  explicit sorcerer Heightened metaCtx survives the fold OR while    */
/*  opts.hasInvisible stays resolution-only — the asymmetry is         */
/*  asserted, not hidden; (4) the fold adds ZERO store writes — the    */
/*  only write on a fold lane is the CLA-399 lastActionSpellCast stamp */
/*  (write censuses). NO-CLOCK: cast-seam instantaneous; the only      */
/*  invisibility removal is the endInvisibilityOnHostileAction service */
/*  call — zero duration bytes stored by this lane.                    */
/*                                                                     */
/*  QUIRK (reported, pinned, NOT fixed): runStatusEffectsFallback's    */
/*  `hasInvisible || metaCtx?.metamagicHeighten` (:314) is a           */
/*  tautological inline-dup (#1357/58 class) — :933 already folds      */
/*  hasInvisible into metaCtx.metamagicHeighten, so the first operand  */
/*  can never change the result.                                       */
/*                                                                     */
/*  KILL MATRIX: K1 fold removed at :933 -> every true arm fails;      */
/*  K2 :153 coercion/case dropped -> T2 'Invisible' arm fails;         */
/*  K3 :144 discriminants ('passive_rule'/'magical_ambush') flipped -> */
/*  T2 decoy arms fail; K4 :933 OR -> && / caller side dropped ->      */
/*  T3 explicit-heightened arm fails; K5 hasInvisible dropped from     */
/*  savePathOpts (:1043) -> T3 opts.hasInvisible fails; K6 fold        */
/*  mutates caller instead of spreading -> T1/T3 caller snapshots      */
/*  fail; K7 any new store write on a fold lane -> write censuses      */
/*  fail; K8 fake spell fixture (no status_effects / wrong damage      */
/*  bytes) -> disk-derived formula+payload pins fail loudly.           */
/*                                                                     */
/*  Campaign lockdown: test-campaign.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';
import classes2024 from '../../../../../../public/data/2024/classes.json';

/* ------------------------------------------------------------------ */
/*  Mocks — every dependency of execution/index.js. triggerSpells.js  */
/*  is mocked EXHAUSTIVELY against its real export list (48 handlers) */
/*  so no chain position can crash on an undefined hole. Runs REAL on  */
/*  purpose (pure guards): compelledDuelHandler (direct edge,         */
/*  SP-026), psychicSpellsHandler, castingTimeUtils, core/            */
/*  spellDamageUtils. The barrel carries ONLY executeHandler —        */
/*  checkCompelledDuelAttackExpiry is imported by index.js from the   */
/*  direct path, which stays unmocked here too.                       */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(() => Promise.resolve(null)),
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
}));

vi.mock('../../../features/confusionService.js', () => ({
  triggerConfusion: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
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
}));

vi.mock('./triggerSpells.js', () => {
  const names = [
    'handleRegenerate', 'handleSeeInvisibility', 'handleFleshToStone', 'handleHoldMonster',
    'handleBanishment', 'handleConfusion', 'handleMaze', 'handlePowerWordStun',
    'handleHypnoticPattern', 'handleSlow', 'handleBane', 'handleBless', 'handleBeaconOfHope',
    'handleMassSuggestion', 'handleSuggestion', 'handleCommand', 'handleOttoDance',
    'handleResilientSphere', 'handleBlur', 'handleExpeditiousRetreat', 'handleFriends',
    'handleCrownOfMadness', 'handleAnimalFriendship', 'handleDominateBeast',
    'handleDominateMonster', 'handleDominatePerson', 'handleRayOfEnfeeblement',
    'handleCompelledDuel', 'handleGlobeOfInvulnerability', 'handleForcecage',
    'handleStinkingCloud', 'handleSleetStorm', 'handleFaerieFire',
    'handleTashasHideousLaughter', 'handleImprisonment', 'handleHolyAura',
    'handleMassCureWounds', 'handleMassHealingWord', 'handlePrayerOfHealing',
    'handleFalseLife', 'handleRemoveCurse', 'handleHeroism', 'handleLongstrider',
    'handleSpareTheDying', 'handleEnhanceAbility', 'handleProtectionFromEnergy',
    'handleProtectionFromPoison', 'handleResistance', 'handleGenericAutomation',
  ];
  const mod = { SERVICE_HANDLED_SPELLS: [] };
  for (const n of names) mod[n] = vi.fn(async () => ({ handled: false }));
  return mod;
});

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

import { getRuntimeValue, setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { executeHandler } from '../../../../automation/index.js';
import { handleCommand } from './triggerSpells.js';
import { handleSavePath } from './savePath.js';
import { executeSpellCast } from './index.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'AasimarTest';

/* Disk truth: the Magical Ambush passive automation bytes, pulled
 * programmatically from the 2024 classes dataset (never hand-typed). */
function findAmbushAutomation(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.effect === 'magical_ambush') return node;
  for (const value of Object.values(node)) {
    const hit = findAmbushAutomation(value);
    if (hit) return hit;
  }
  return null;
}
const AMBUSH_AUTOMATION = findAmbushAutomation(classes2024);
const REAL_PASSIVE = [{ name: 'Magical Ambush', ...AMBUSH_AUTOMATION }];

function diskRow(name, rules) {
  const ds = rules === '2024' ? spells2024 : spells5e;
  const row = ds.find((s) => s.name === name);
  if (!row) throw new Error(`disk row missing: ${name} (${rules})`);
  return cloneDeep(row);
}

function ambushCaster(rules, passives) {
  return {
    name: CASTER,
    rules,
    proficiency: 6,
    spellAbilities: { saveDc: 14, modifier: 5, toHit: 11 },
    abilities: [{ name: 'Charisma', bonus: 5 }],
    automation: { passives },
  };
}

function baseOpts(playerStats) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: async () => ({ name: 'HexWarlock' }),
    attackerPos: null, targetPos: null, featEffects: {},
    campaignName: CAMPAIGN, mapName: null, characters: [],
  };
}

/* The fold adds ZERO store writes: the only write any fold lane may pay
 * is the CLA-399 lastActionSpellCast stamp (applyHostileCastSideEffects,
 * :84-86) — the exact write census per lane proves it. PP169/#398 Wave 19:
 * the cast-event record (executeSpellCast's campaign lastSpellCast stamp at
 * the central cast seam) is the second — and last — permitted write; the
 * census stays exact per lane, parameterized by the lane's spell name. */
const writeCensus = (spellName) => [
  [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
  ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName, round: 1 }), CAMPAIGN],
];

function ambushSetup(passives, conditions, rules = '2024') {
  getRuntimeValue.mockImplementation((who, key) =>
    (who === CASTER && key === 'activeConditions') ? conditions : undefined);
  return ambushCaster(rules, passives);
}

function consumeCommand() {
  handleCommand.mockImplementation(async ({ metaCtx }) => ({
    handled: true,
    result: { automationPopup: { type: 'modal', modalName: 'commandChoice', payload: { metaCtx } } },
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue(undefined);
  // clearAllMocks keeps implementations — neutralise the Command consumer
  // so pass-through lanes (fallback, savePath) are not hijacked.
  handleCommand.mockImplementation(async () => ({ handled: false }));
  // lookupFullSpell fetches the disk dataset — serve the same real
  // JSON so no test hits the network and fullSpell stays disk-truth.
  globalThis.fetch = vi.fn(async (url) => ({
    ok: true,
    json: async () => (url.includes('/2024/') ? spells2024 : spells5e),
  }));
});

describe('CLA-219 fold transport — dedicated Command handler lane (:391)', () => {
  it('stamps metamagicHeighten from invisible+disk-passive on both rulesets, echoes the fresh stamped metaCtx to handleCommand with the caller untouched, passes the lane popup through, and pays only the CLA-399 stamp write + the cast-event record', async () => {
    consumeCommand();

    const arms = [
      ['5e / invisible', '5e', ['invisible'], true],
      ['2024 / invisible', '2024', ['invisible'], true],
      ['2024 / visible control', '2024', [], false],
    ];

    for (const [label, rules, conditions, expected] of arms) {
      vi.clearAllMocks();
      const playerStats = ambushSetup(REAL_PASSIVE, conditions, rules);
      const caller = {};
      const spell = diskRow('Command', rules);

      const result = await executeSpellCast(spell, caller, baseOpts(playerStats));

      const [[captured]] = handleCommand.mock.calls;
      // :933 injects the key always — defined boolean, never absent.
      expect(captured.metaCtx, label).toEqual({ metamagicHeighten: expected });
      // Fresh object at :933 — caller snapshot untouched (K6).
      expect(captured.metaCtx, label).not.toBe(caller);
      expect(caller, label).toEqual({});
      // :391 -> passThrough; the lane's visible popup survives to the caller.
      expect(result.automationPopup.modalName, label).toBe('commandChoice');
      // Zero-extra-writes law: the CLA-399 stamp + the cast-event record are
      // the ONLY store writes.
      expect(setRuntimeValue.mock.calls, label).toEqual(writeCensus('Command'));
      // Ruleset disk routing on this file's both-ruleset arms (the shared
      // lookupFullSpell law is pinned in spellCastService.execute.test.js).
      expect(globalThis.fetch.mock.calls.map((c) => c[0]), label)
        .toEqual([rules === '2024' ? '/data/2024/spells.json' : '/data/spells.json']);
    }
  });
});

describe('CLA-219 resolve discriminants via the fold (resolveMagicalAmbushInvisible :144/:153)', () => {
  it('requires BOTH passive_rule+magical_ambush disk bytes AND an invisible condition — decoys false, lowercase and capitalised store rows both true, empty passives false', async () => {
    consumeCommand();
    const arms = [
      ['lowercase store row', REAL_PASSIVE, ['invisible'], true],
      ['capitalised store row coerced (:153)', REAL_PASSIVE, ['Invisible'], true],
      ['passive_rule, wrong effect', [{ name: 'Witch Bolt', ...AMBUSH_AUTOMATION, effect: 'wrong_effect' }], ['invisible'], false],
      ['magical_ambush, wrong type', [{ name: 'Magical Ambush', ...AMBUSH_AUTOMATION, type: 'wrong_type' }], ['invisible'], false],
      ['empty passives (non-throwing empty state)', [], ['invisible'], false],
    ];

    for (const [label, passives, conditions, expected] of arms) {
      vi.clearAllMocks();
      const playerStats = ambushSetup(passives, conditions);

      await executeSpellCast(diskRow('Command', '2024'), {}, baseOpts(playerStats));

      const [[captured]] = handleCommand.mock.calls;
      expect(captured.metaCtx, label).toEqual({ metamagicHeighten: expected });
    }
  });
});

describe('CLA-219 stamped metaCtx + hasInvisible ride savePath opts (:1041-1043)', () => {
  it('delivers the disk-resolved formula, both ambush carries, and the threaded store-reader identity to handleSavePath across invisible/visible/explicit-heightened arms', async () => {
    const arms = [
      ['2024 invisible', '2024', ['invisible'], undefined, true, true],
      ['5e visible control', '5e', [], undefined, false, false],
      ['2024 explicit sorcerer Heightened while visible', '2024', [], { metamagicHeighten: true }, true, false],
    ];

    for (const [label, rules, conditions, callerExtra, expectedMeta, expectedRaw] of arms) {
      vi.clearAllMocks();
      const playerStats = ambushSetup(REAL_PASSIVE, conditions, rules);
      const caller = { ...callerExtra };

      await executeSpellCast(diskRow('Phantasmal Killer', rules), caller, baseOpts(playerStats));

      const [[opts]] = handleSavePath.mock.calls;
      // Exact key-set at the damage seam: the :933 fold SURVIVES the CLA-134
      // fresh re-spread (:1038 adds finalFormula + featsOfChaosArmedAt —
      // semantics owned by aoeSpells.test.js:375, presence pinned here).
      expect(opts.metaCtx, label).toEqual({
        metamagicHeighten: expectedMeta,
        finalFormula: null,
        featsOfChaosArmedAtCast: false,
      });
      // Asymmetry pinned: the :933 OR keeps the explicit flag TRUE while the
      // resolution-only key stays FALSE for a visible caster (K4/K5).
      expect(opts.hasInvisible, label).toBe(expectedRaw);
      // Formula is REAL disk resolution bytes, not a mock default.
      expect(opts.formula, label).toBe('4d10');
      // The mocked store reader itself is threaded into the lane (:1042).
      expect(opts.getRuntimeValue, label).toBe(getRuntimeValue);
      expect(opts.campaignName, label).toBe(CAMPAIGN);
      // Caller untouched across the two spreads (:933 + :1038).
      expect(opts.metaCtx, label).not.toBe(caller);
      expect(caller, label).toEqual(callerExtra || {});
      expect(setRuntimeValue.mock.calls, label).toEqual(writeCensus('Phantasmal Killer'));
    }
  });
});

describe('CLA-219 fallback rollDamage context carries the stamp (runStatusEffectsFallback :305-318)', () => {
  it('routes an unhandled DC status-effect disk row (Telekinesis) through the fallback with the exact rollDamage payload — metamagicHeighten true, zero generic dispatch', async () => {
    const playerStats = ambushSetup(REAL_PASSIVE, ['invisible']);
    const spell = diskRow('Telekinesis', '2024');
    const opts = baseOpts(playerStats);

    await executeSpellCast(spell, {}, opts);

    expect(opts.rollDamage.mock.calls).toHaveLength(1);
    const [[payload]] = opts.rollDamage.mock.calls;
    expect(payload).toEqual({
      name: 'Telekinesis',
      formula: '0',
      total: 0,
      rolls: [],
      modifier: 0,
      context: {
        targetName: 'HexWarlock',
        attackerName: CASTER,
        // :314 spread + inline-dup (tautological post-:933 — see header
        // QUIRK): both feed the same folded value.
        metamagicHeighten: true,
        spellSchool: 'Transmutation',
        saveDc: 14,
        saveType: 'STR',
        dcSuccess: 'none',
        isCantrip: false,
        statusEffects: ['Restrained'],
      },
    });
    expect(setRuntimeValue.mock.calls).toEqual(writeCensus('Telekinesis'));
    // No automation.type on the disk row — the generic lane stays clean.
    expect(executeHandler.mock.calls).toEqual([]);
  });
});
