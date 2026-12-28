// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:12:33
/* ------------------------------------------------------------------ */
/*  OWNER: CLA-219 fold TRANSPORT + S287 DISCRIMINANT/SIGNAL — the    */
/*  hub consumer lanes of the cast-seam ambush resolution: the armed  */
/*  boolean, the metamagicHeighten fold, and the S287 additive        */
/*  magicalAmbush signal. Three lanes + the resolver discriminants:   */
/*   - T1 dedicated-handler chain (handleCommand echo lane): the FULL */
/*     S287 ruleset discriminant matrix (2024 condition / 2014 hidden */
/*     state + disk decoys + case coercion + honest absence) WITH the */
/*     lane transport (popup pass-through, caller purity, write       */
/*     census, ruleset fetch routing);                                 */
/*   - T2 savePath opts (stamped metaCtx + RAW hasInvisible + real    */
/*     disk formula + threaded store reader);                         */
/*   - T3 status-effects fallback rollDamage context.                 */
/*   - resolve discriminants: S287 (owner ruling 2026-12-23,          */
/*     Decision 2 "model it") — 2024 keys the Invisible CONDITION;    */
/*     2014 keys the per-observer HIDDEN state (hiddenStateService    */
/*     te rows, "hidden from a creature" — 2014 PHB). The pre-S287    */
/*     invisible-for-both law MIGRATED to this per-ruleset face.      */
/*                                                                     */
/*  Ownership reconciled — cited, NEVER re-grown here:                 */
/*   - ambush THROW family + SP-002 null-conditions degrade family:   */
/*     execution-early-resolutions.test.js (fix#126/#1495).           */
/*   - 3-arg ambush read census (campaignName arity, exact tuple):    */
/*     execution-early-resolutions.test.js.                           */
/*   - hostile cast side effects (Friends/Invisibility release at     */
/*     the cast seam, Friends gate casings): execution-early-         */
/*     resolutions.test.js (#1382).                                   */
/*   - cast log row content + count: index.castRowTargetName /        */
/*     attackLane-cast-row-count.                                     */
/*   - ruleset-aware lookupFullSpell URL routing:                     */
/*     noformula-modals + aoeHealingSpecial.test.js; pinned once      */
/*     below on T1's both-ruleset arms only.                          */
/*   - generic envelope stamp + caller purity: earlyReturns-generic / */
/*     index.generic-metaCtx.                                         */
/*   - CLA-134 finalFormula/featsOfChaosArmedAtCast semantics:        */
/*     aoeSpells.test.js (presence at the savePath seam still         */
/*     pinned on T2).                                                 */
/*   - savePath-internal metamagicHeighten discrimination:            */
/*     savePath-aoe-meta / savePath-single-target (module-direct).    */
/*   - fallback rollDamage envelope shape, NO-passive face (innate    */
/*     +1 rung, explicit metamagicHeighten:false #1505):              */
/*     spellStats.test.js.                                            */
/*   - hidden-state store shape + the area-lane signal fold:          */
/*     hiddenStateService.test.js (S287).                             */
/*                                                                     */
/*  FIXTURE TRUTH: disk rows pulled programmatically from both ruleset */
/*  datasets; the Magical Ambush passive bytes come from               */
/*  public/data/2024/classes.json — zero fabricated spell shapes      */
/*  (the retired fixtures' 5:'5d10' PK tier does NOT exist on the 5e  */
/*  disk). resolveSpellDamageWithTypes runs REAL (pure) so formula     */
/*  routing is disk bytes: Command -> null formula (noDamage lane),    */
/*  Phantasmal Killer -> '4d10' (savePath lane), Telekinesis -> null   */
/*  (fallback lane). fetch is mocked to serve the same disk JSON —    */
/*  no network. psychicSpellsHandler + compelledDuelHandler +         */
/*  castingTimeUtils run REAL (pure guards).                          */
/*                                                                     */
/*  LAWS PINNED: (1) the fold stamps metamagicHeighten on every lane's */
/*  payload and the caller object is never mutated (fresh spread);    */
/*  (2) BOTH disk discriminants AND the RULESET KEY are required —    */
/*     2024: the case-coerced invisible condition (String().          */
/*     toLowerCase); 2014: the hidden-from-target per-observer state  */
/*     (the Invisible condition alone NO LONGER arms a 2014 caster —  */
/*     the migrated invisible-for-both law); (3) an explicit          */
/*     sorcerer Heightened metaCtx survives the fold OR while         */
/*     opts.hasInvisible stays resolution-only — the asymmetry is      */
/*     asserted, not hidden; (4) the fold adds ZERO store writes —    */
/*     the only writes on a fold lane are the CLA-399 lastActionSpell */
/*     Cast stamp + the central lastSpellCast cast-event record       */
/*     (exact write censuses per lane); (5) S287 ADDITIVE SIGNAL —    */
/*     the magicalAmbush cast-seam signal rides metaCtx beside the    */
/*     fold (exact bytes per arm) and the key is ABSENT for a caster  */
/*     without the passive (honest absence — one canonical shape,     */
/*     never a fabricated null). NO-CLOCK: cast-seam instantaneous;   */
/*     the hidden state carries NO clock (class 5 — hiddenState-      */
/*     Service); the only invisibility removal is the                 */
/*     endInvisibilityOnHostileAction service call — zero duration    */
/*     bytes stored by this lane.                                     */
/*                                                                     */
/*  QUIRK (reported, pinned, NOT fixed): runStatusEffectsFallback's   */
/*  `hasInvisible || metaCtx?.metamagicHeighten` is a tautological    */
/*  inline-dup (#1357/58 class) — the chokepoint already folds        */
/*  hasInvisible into metaCtx.metamagicHeighten, so the first         */
/*  operand can never change the result.                              */
/*                                                                     */
/*  KILL MATRIX: K1 fold removed -> every true arm fails (T1/T2);     */
/*  K2 case coercion dropped -> T1 'capitalised' arm fails; K3 disk   */
/*  discriminants ('passive_rule'/'magical_ambush') flipped -> T1     */
/*  decoy arms fail; K4 fold OR -> && / caller side dropped -> T2     */
/*  explicit-heightened arm fails; K5 hasInvisible dropped from       */
/*  savePathOpts -> T2 opts.hasInvisible fails; K6 fold mutates       */
/*  caller instead of spreading -> T1/T2 caller snapshots fail; K7    */
/*  any new store write on a fold lane -> write censuses fail; K8     */
/*  fake spell fixture (no status_effects / wrong damage bytes) ->    */
/*  disk-derived formula+payload pins fail loudly; K9 S287 ruleset    */
/*  discriminant flipped (2024 leg keyed hidden / 2014 leg keyed      */
/*  invisible) -> the per-ruleset arms fail; K10 the additive signal  */
/*  stamp removed -> every signal arm + the absence arms fail.        */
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
/*  is mocked EXACTLY against its real export list (41 handlers +     */
/*  SERVICE_HANDLED_SPELLS; the 8 dead names an earlier pass carried  */
/*  are gone — index.js is the only importer and never imports them)  */
/*  so no chain position can crash on an undefined hole. Unmocked on   */
/*  purpose (pure guards / real logic): compelledDuelHandler (direct   */
/*  edge, SP-026), psychicSpellsHandler, castingTimeUtils, core/       */
/*  spellDamageUtils, hiddenStateService (the S287 2014 resolver leg). */
/*  The barrel carries ONLY executeHandler — checkCompelledDuelAttack */
/*  Expiry is imported by index.js from the direct path, which stays   */
/*  unmocked here too.                                                 */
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
  handleColorSpray: vi.fn(() => ({ handled: false })),
}));

/* Exact census vs triggerSpells.js's real `export {` block (41 names). */
vi.mock('./triggerSpells.js', () => {
  const names = [
    'handleRegenerate', 'handleSeeInvisibility', 'handleFleshToStone', 'handleHoldMonster',
    'handleBanishment', 'handleMaze', 'handlePowerWordStun', 'handleSlow', 'handleBane',
    'handleBless', 'handleBeaconOfHope', 'handleSuggestion', 'handleCommand', 'handleOttoDance',
    'handleResilientSphere', 'handleBlur', 'handleExpeditiousRetreat', 'handleFriends',
    'handleCrownOfMadness', 'handleAnimalFriendship', 'handleDominateBeast',
    'handleDominateMonster', 'handleDominatePerson', 'handleRayOfEnfeeblement',
    'handleCompelledDuel', 'handleGlobeOfInvulnerability', 'handleForcecage',
    'handleStinkingCloud', 'handleSleetStorm', 'handleFaerieFire', 'handleTashasHideousLaughter',
    'handleImprisonment', 'handleHolyAura', 'handleMassCureWounds', 'handleFalseLife',
    'handleRemoveCurse', 'handleHeroism', 'handleLongstrider', 'handleSpareTheDying',
    'handleEnhanceAbility', 'handleGenericAutomation',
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

/* The fold adds ZERO store writes: the only writes any fold lane may pay
 * are the CLA-399 lastActionSpellCast stamp (applyHostileCastSideEffects)
 * and the PP169/#398 central lastSpellCast cast-event record (executeSpellCast's
 * campaign stamp at the cast seam) — the census stays exact per lane,
 * parameterized by the lane's spell name. */
const writeCensus = (spellName) => [
  [CASTER, 'lastActionSpellCast', 1, CAMPAIGN],
  ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: CASTER, spellName, round: 1 }), CAMPAIGN],
];

/* S287 signal builders — the exact additive-stamp bytes the chokepoint
 * rides beside the fold (mode/armed/hiddenFromAll/hiddenFrom). The 2014
 * hidden rows seed the campaign targetEffects bucket (the hidden te shape:
 * observers absent = hidden from ALL — the GM EffectAdder convention; a
 * non-empty list narrows per observer). */
const invisibleSignal = (armed) => ({ mode: 'invisible', armed, hiddenFromAll: false, hiddenFrom: [] });
const hiddenSignal = (armed, hiddenFromAll = false, hiddenFrom = []) => ({ mode: 'hidden', armed, hiddenFromAll, hiddenFrom });
const hiddenTeRow = (observers) => observers === undefined
  ? { target: CASTER, effect: 'hidden' }
  : { target: CASTER, effect: 'hidden', observers };

function ambushSetup(passives, conditions, rules = '2024', targetEffects = null) {
  getRuntimeValue.mockImplementation((who, key) => {
    if (who === CASTER && key === 'activeConditions') return conditions;
    if (who === 'campaign' && key === 'targetEffects') return targetEffects;
    return undefined;
  });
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

describe('CLA-219 fold transport — dedicated Command handler lane (handleCommand echo)', () => {
  it('carries the full S287 discriminant matrix — 2024 Invisible condition (case-coerced) / 2014 per-observer hidden state (condition alone inert), disk decoys and empty passives as honest signal ABSENCE — plus the lane transport: fresh stamped metaCtx to handleCommand, caller untouched, popup passed through, only the two permitted writes, ruleset-correct spellbook fetch', async () => {
    consumeCommand();

    /* The whole matrix on ONE lane, one assertion family. S287 (owner
     * ruling 2026-12-23, Decision 2): the pre-S287 invisible-for-both law
     * MIGRATED to the per-ruleset discriminant — 2024 keys the Invisible
     * CONDITION; 2014 keys the hidden-from-target STATE (the Invisible
     * condition alone no longer arms a 2014 caster). Target = 'HexWarlock'
     * (baseOpts). Decoy arms pin BOTH disk discriminants (type/effect) and
     * the honest-absence law: no passive -> NO magicalAmbush key at all
     * (toStrictEqual: absent, never a fabricated null/undefined). */
    const arms = [
      // 2024 leg — the Invisible CONDITION (unchanged law).
      ['2024 / invisible condition', REAL_PASSIVE, '2024', ['invisible'], null,
        { metamagicHeighten: true, magicalAmbush: invisibleSignal(true) }],
      ['2024 / capitalised store row coerced (String().toLowerCase)', REAL_PASSIVE, '2024', ['Invisible'], null,
        { metamagicHeighten: true, magicalAmbush: invisibleSignal(true) }],
      ['2024 / visible control', REAL_PASSIVE, '2024', [], null,
        { metamagicHeighten: false, magicalAmbush: invisibleSignal(false) }],
      // 2024 does NOT key the 2014 hidden state — a hidden te without the
      // condition is inert for 2024 (the discriminant's other face).
      ['2024 / hidden te only, no condition', REAL_PASSIVE, '2024', [], [hiddenTeRow(['HexWarlock'])],
        { metamagicHeighten: false, magicalAmbush: invisibleSignal(false) }],
      // Disk discriminants — BOTH passive_rule AND magical_ambush required.
      ['2024 / passive_rule, wrong effect', [{ name: 'Witch Bolt', ...AMBUSH_AUTOMATION, effect: 'wrong_effect' }], '2024', ['invisible'], null,
        { metamagicHeighten: false }],
      ['2024 / magical_ambush, wrong type', [{ name: 'Magical Ambush', ...AMBUSH_AUTOMATION, type: 'wrong_type' }], '2024', ['invisible'], null,
        { metamagicHeighten: false }],
      ['2024 / empty passives (non-throwing empty state)', [], '2024', ['invisible'], null,
        { metamagicHeighten: false }],
      // 2014 leg — the hidden state (the migrated face).
      ['5e / invisible condition only (pre-S287 law migrated)', REAL_PASSIVE, '5e', ['invisible'], null,
        { metamagicHeighten: false, magicalAmbush: hiddenSignal(false) }],
      ['5e / hidden from target', REAL_PASSIVE, '5e', [], [hiddenTeRow(['HexWarlock'])],
        { metamagicHeighten: true, magicalAmbush: hiddenSignal(true, false, ['HexWarlock']) }],
      ['5e / hidden from all (GM EffectAdder convention)', REAL_PASSIVE, '5e', [], [hiddenTeRow()],
        { metamagicHeighten: true, magicalAmbush: hiddenSignal(true, true) }],
      ['5e / hidden from another observer only', REAL_PASSIVE, '5e', [], [hiddenTeRow(['Goblin'])],
        { metamagicHeighten: false, magicalAmbush: hiddenSignal(false, false, ['Goblin']) }],
      ['5e / visible control', REAL_PASSIVE, '5e', [], null,
        { metamagicHeighten: false, magicalAmbush: hiddenSignal(false) }],
    ];

    for (const [label, passives, rules, conditions, targetEffects, expectedMetaCtx] of arms) {
      vi.clearAllMocks();
      const playerStats = ambushSetup(passives, conditions, rules, targetEffects);
      const caller = {};
      const spell = diskRow('Command', rules);

      const result = await executeSpellCast(spell, caller, baseOpts(playerStats));

      const [[captured]] = handleCommand.mock.calls;
      // The chokepoint injects the fold key always — defined boolean, never
      // absent — and the S287 signal beside it (exact bytes per arm; the
      // absence arms pin the key GONE, toStrictEqual).
      expect(captured.metaCtx, label).toStrictEqual(expectedMetaCtx);
      // Fresh object at the chokepoint — caller snapshot untouched (K6).
      expect(captured.metaCtx, label).not.toBe(caller);
      expect(caller, label).toEqual({});
      // The lane's visible popup survives to the caller.
      expect(result.automationPopup.modalName, label).toBe('commandChoice');
      // Zero-extra-writes law: the CLA-399 stamp + the cast-event record are
      // the ONLY store writes (the hidden-state read is a READ — the census
      // stays exact).
      expect(setRuntimeValue.mock.calls, label).toEqual(writeCensus('Command'));
      // Ruleset disk routing on this file's both-ruleset arms (the shared
      // lookupFullSpell law is pinned in spellCastService.execute.test.js).
      expect(globalThis.fetch.mock.calls.map((c) => c[0]), label)
        .toEqual([rules === '2024' ? '/data/2024/spells.json' : '/data/spells.json']);
    }
  });
});

describe('CLA-219 stamped metaCtx + hasInvisible ride savePath opts', () => {
  it('delivers the disk-resolved formula, both ambush carries, and the threaded store-reader identity to handleSavePath across invisible/visible/explicit-heightened/hidden arms', async () => {
    const arms = [
      // label, rules, conditions, targetEffects, callerExtra, expectedMeta, expectedRaw, expectedSignal
      ['2024 invisible', '2024', ['invisible'], null, undefined, true, true, invisibleSignal(true)],
      ['5e visible control', '5e', [], null, undefined, false, false, hiddenSignal(false)],
      ['2024 explicit sorcerer Heightened while visible', '2024', [], null, { metamagicHeighten: true }, true, false, invisibleSignal(false)],
      // S287: the 2014 hidden-from-target arm — the fold fires from the hidden
      // STATE (the migrated face), and the signal carries the per-observer data.
      ['5e hidden from target', '5e', [], [hiddenTeRow(['HexWarlock'])], undefined, true, true, hiddenSignal(true, false, ['HexWarlock'])],
    ];

    for (const [label, rules, conditions, targetEffects, callerExtra, expectedMeta, expectedRaw, expectedSignal] of arms) {
      vi.clearAllMocks();
      const playerStats = ambushSetup(REAL_PASSIVE, conditions, rules, targetEffects);
      const caller = { ...callerExtra };

      await executeSpellCast(diskRow('Phantasmal Killer', rules), caller, baseOpts(playerStats));

      const [[opts]] = handleSavePath.mock.calls;
      // Exact key-set at the damage seam: the fold SURVIVES the CLA-134
      // fresh re-spread (which adds finalFormula + featsOfChaosArmedAt —
      // semantics owned by aoeSpells.test.js, presence pinned here), and
      // the S287 additive signal rides beside it.
      expect(opts.metaCtx, label).toEqual({
        metamagicHeighten: expectedMeta,
        magicalAmbush: expectedSignal,
        finalFormula: null,
        featsOfChaosArmedAtCast: false,
      });
      // Asymmetry pinned: the fold OR keeps the explicit flag TRUE while the
      // resolution-only key stays FALSE for a visible caster (K4/K5).
      expect(opts.hasInvisible, label).toBe(expectedRaw);
      // Formula is REAL disk resolution bytes, not a mock default.
      expect(opts.formula, label).toBe('4d10');
      // The mocked store reader itself is threaded into the lane.
      expect(opts.getRuntimeValue, label).toBe(getRuntimeValue);
      expect(opts.campaignName, label).toBe(CAMPAIGN);
      // Caller untouched across the spreads (fold + signal + CLA-134).
      expect(opts.metaCtx, label).not.toBe(caller);
      expect(caller, label).toEqual(callerExtra || {});
      expect(setRuntimeValue.mock.calls, label).toEqual(writeCensus('Phantasmal Killer'));
    }
  });
});

describe('CLA-219 fallback rollDamage context carries the stamp (runStatusEffectsFallback)', () => {
  it('routes an unhandled DC status-effect disk row (Telekinesis) through the fallback with the exact rollDamage payload — metamagicHeighten true, the S287 signal rides the metaCtx spread, zero generic dispatch', async () => {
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
        // spread + inline-dup (tautological post-fold — see header QUIRK):
        // both feed the same folded value.
        metamagicHeighten: true,
        // S287: the additive signal rides the ...metaCtx spread into the
        // fallback context (the status-effects lane is single-target — it
        // consumes the folded flag; the signal rides for shape honesty).
        magicalAmbush: invisibleSignal(true),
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
