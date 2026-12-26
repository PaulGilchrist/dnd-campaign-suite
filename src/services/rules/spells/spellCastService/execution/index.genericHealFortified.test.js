// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  executeSpellCast GENERIC-HEAL lane — gate :718 (heal_at_slot_level */
/*  -> runGenericHealPath :1019), FT-012 latch :960-961, rider-pair   */
/*  split (:722 flag 'pair' -> merge defers :1116/:1122).             */
/*                                                                     */
/*  Unit under test is ./index.js REAL: resolveGenericHeal,            */
/*  runGenericHealPath, applyRolledHeal, applyMaxHeal,                 */
/*  resolveHealExpression, resolveTargetHpBounds, applyHealToCombat.   */
/*  Only leaves are mocked: dice, automationService bonus oracle,      */
/*  rider services, trigger/modal arms, log, runtime store, fetch      */
/*  (URL-aware stub — deterministic catalog resolution).               */
/*                                                                     */
/*  DISK-LIVE rows: 5e/2024 Cure Wounds, 5e Healing Word, 2024         */
/*  Resurrection {7:'max'} — automation undefined on disk, so the      */
/*  :1397 handleGenericAutomation miss is real and these rows reach    */
/*  the :718 gate with disk bytes.                                     */
/*                                                                     */
/*  MOCK AUTHENTICITY: index.js:27 imports markFortifiedHealthUsedIf-  */
/*  Granted and calls it at :961 — ALIVE, not a fake mock key. Bonus   */
/*  FOLDING adjudication is owned by automationPassives.fortified-     */
/*  Health.test.js; this lane owns the hub tuple/identity/gate only.   */
/*  NO-CLOCK: the latch stamp is a bare forward; no duration bytes.    */
/*                                                                     */
/*  OWNERSHIP (do NOT re-add duplicates — re-verified 2026-12-25):     */
/*   - this file: dice-branch fold bytes + FT-012 latch identity and   */
/*     >0 gate (full-HP row), maximize/reroll-ones seams, Healing-Word */
/*     double-fire kill (dedicated word service stays silent for a     */
/*     laddered word), fix#126 target-owned maxHp law (loud warn +     */
/*     loud-skip refusal face), Starry Chalice modal precedence.       */
/*   - spellCastService.heal.test.js:260/:296/:311/:365 — flat-heal    */
/*     golden, null-context degradation, target short-circuit (guard   */
/*     kill), spread/multiTarget merge.                                */
/*   - aoeSpells.test.js:336 — applyMaxHeal branch (REAL 2024 Resur-   */
/*     rection, 7-key envelope, no dice) + :388 highestBelow ladder.   */
/*   - index.genericHealMonsterBoardRow.test.js — tier-3 board law,    */
/*     zero-bonus envelope/log bytes, 2024 CW twin, monster delta-0.   */
/*   - spellCastService.healingEdgeCases.test.js — slot guard, level   */
/*     fallback, ladder edges, latch-with-[] details.                  */
/*   - execution-post-cast-lanes.cla389.test.js:490 — rider pair       */
/*     single-fire + exact tuples, surge precedence, metaCtx purity.   */
/*   - earlyReturns-noDamage-healing.test.js — :540/:654 chain         */
/*     intercepts, retired heal legs, heal/damage-lane inert census.   */
/*   - index.castRowTargetName.test.js — cast-row targetName faces.    */
/*                                                                     */
/*  Campaign lockdown: 'test-campaign' only.                            */
/* ------------------------------------------------------------------ */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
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
  getCombatContext: vi.fn(() => Promise.resolve({ round: 3 })),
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
  handleMassSuggestion: vi.fn(() => ({ handled: false })),
  handleSuggestion: vi.fn(() => ({ handled: false })),
  handleCommand: vi.fn(() => ({ handled: false })),
  handleOttoDance: vi.fn(() => ({ handled: false })),
  handleResilientSphere: vi.fn(() => ({ handled: false })),
  handleBlur: vi.fn(() => ({ handled: false })),
  handleExpeditiousRetreat: vi.fn(() => ({ handled: false })),
  handleFriends: vi.fn(() => ({ handled: false })),
  handleCrownOfMadness: vi.fn(() => ({ handled: false })),
  handleAnimalFriendship: vi.fn(() => ({ handled: false })),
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

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const { triggerPostCastSelfHeals, triggerPostCastAllyHeals } = await import('../../../../rules/spells/postCastHealService.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { getCombatContext } = await import('../../../combat/damageUtils.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { resolveHealingBonusesWithDetails, hasHealingMaximizationForTarget, hasRerollHealingOnes, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } = await import('../../../../dice/diceRoller.js');

const CAMPAIGN = 'test-campaign';
const CASTER = 'Wild_Sage_Druid';
const TARGET = 'Disciplined_Monk';
const COMBAT_CTX = { round: 3 };
const SURGE_POPUP = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Wild Magic Surge' } } };

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

// 2024 Epic Boon Fortified Health host (FT-012): the passive OWNER lives on
// the target; folding/ownership adjudication is automationPassives' unit —
// here it only has to travel inside the forwarded tuple.
function targetStats() {
  return {
    name: TARGET,
    abilities: [{ name: 'Constitution', bonus: 2 }],
    proficiency: 6,
    automation: {
      passives: [{
        type: 'passive_rule',
        effect: 'fortified_health',
        name: 'Fortified Health',
        amount: 40,
        alsoSelfHealing: { extraHealingExpression: 'CON modifier', oncePerTurn: true },
      }],
    },
    hitPoints: 183,
    level: 20,
  };
}

function casterStats(rules = '5e') {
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

function makeServices(caster, characters) {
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
    characters,
  };
}

function runtimeReads({ maxHp = 183, currentHp = 100 } = {}) {
  return (_who, key) => {
    if (key === 'activeConditions' || key === 'targetEffects') return [];
    if (key === 'hitPoints') return maxHp;
    if (key === 'currentHitPoints') return currentHp;
    return undefined;
  };
}

// Strips the nondeterministic timestamp but pins its presence; every log
// call must be scoped to CAMPAIGN.
function loggedEntries() {
  return addEntry.mock.calls.map(([campaign, entry]) => {
    expect(campaign).toBe(CAMPAIGN);
    expect(Number.isFinite(entry.timestamp)).toBe(true);
    const rest = { ...entry };
    delete rest.timestamp;
    return rest;
  });
}

const FORTIFIED = [{ name: 'Fortified Health', amount: 2 }];

const diceEnvelope = (formula, rolls, healAmount, rawTotal, bonusHeal, bonusDetails) => ({
  targetName: TARGET,
  healAmount,
  formula,
  rolls,
  rawTotal,
  bonusHeal,
  bonusDetails,
  healingRerollOriginalRolls: null,
  healingRerollDisplayRolls: rolls,
});

let consoleError;

beforeEach(() => {
  vi.clearAllMocks();
  // URL-aware fetch stub: REAL lookupFullSpell resolves both catalog tiers
  // deterministically (no live :80 dependency).
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
  })));
  consoleError = vi.spyOn(console, 'error');
  getRuntimeValue.mockImplementation(runtimeReads());
  resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 2, details: FORTIFIED.slice() });
  rollExpression.mockReturnValue({ total: 5, rolls: [5] });
  rollExpressionMaximized.mockReturnValue({ total: 8, rolls: [8] });
  applyHealingRerollOnes.mockReturnValue({ displayRolls: [5], originalRolls: [5] });
  hasHealingMaximizationForTarget.mockReturnValue(false);
  hasRerollHealingOnes.mockReturnValue(false);
  getCombatContext.mockResolvedValue(COMBAT_CTX);
  triggerWildMagicSurge.mockResolvedValue(null);
  triggerPostCastAllyHeals.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllGlobals();
  consoleError.mockRestore();
});

describe('executeSpellCast generic-heal lane (:718 gate) — dice-branch bytes: FT-012 fold + latch, clamp, maximize, reroll seams', () => {
  // rows: dice branch 'plain' | 'maximized' | 'reroll'. The 'max' branch
  // (applyMaxHeal) is owned by aoeSpells.test.js:336; the zero-bonus face
  // by index.genericHealMonsterBoardRow.test.js — not duplicated here.
  const consumeRows = [
    {
      name: '5e disk Cure Wounds slot 1 folds Fortified +2 onto the rolled heal — envelope, hp_log fold bytes, latch identity, write tuple',
      spell: diskRow(spells5e, 'Cure Wounds'), rules: '5e', slotLevel: 1, dice: 'plain',
      roll: { total: 5, rolls: [5] },
      anchor: true,
      envelope: diceEnvelope('1d8 + 3', [5], 7, 7, 2, FORTIFIED),
      hpLog: { type: 'hp_change', targetName: TARGET, delta: 7, currentHp: 107, maxHp: 183, isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3 + (2 Fortified Health)', bonusDetails: FORTIFIED },
    },
    {
      name: 'target at full HP: heal clamps to 0 — combat write AND its context fetch skipped (:834), delta-0 log STILL emitted (:933), latch NOT stamped (:960 >0 gate)',
      spell: diskRow(spells5e, 'Cure Wounds'), rules: '5e', slotLevel: 1, dice: 'plain',
      roll: { total: 5, rolls: [5] }, currentHp: 183, landed: false,
      envelope: diceEnvelope('1d8 + 3', [5], 0, 7, 2, FORTIFIED),
      hpLog: { type: 'hp_change', targetName: TARGET, delta: 0, currentHp: 183, maxHp: 183, isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3 + (2 Fortified Health)', bonusDetails: FORTIFIED },
    },
    {
      name: 'maximize seam (:911-:913): maximized dice only, plain roll inert, reroll suppressed by the !maximize guard (:916)',
      spell: diskRow(spells5e, 'Cure Wounds'), rules: '5e', slotLevel: 1, dice: 'maximized',
      maximize: true, rerollArmed: true,
      envelope: diceEnvelope('1d8 + 3', [8], 10, 10, 2, FORTIFIED),
      hpLog: { type: 'hp_change', targetName: TARGET, delta: 10, currentHp: 110, maxHp: 183, isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3 + (2 Fortified Health)', bonusDetails: FORTIFIED },
    },
    {
      name: 'reroll-ones seam (:916-:920) is display-only — healAmount/rawTotal keep the ORIGINAL total; the reroll pair rides the envelope',
      spell: diskRow(spells5e, 'Cure Wounds'), rules: '5e', slotLevel: 1, dice: 'reroll',
      rerollArmed: true, rerollReturn: { displayRolls: [6], originalRolls: [5] },
      envelope: { targetName: TARGET, healAmount: 7, formula: '1d8 + 3', rolls: [6], rawTotal: 7, bonusHeal: 2, bonusDetails: FORTIFIED, healingRerollOriginalRolls: [5], healingRerollDisplayRolls: [6] },
      hpLog: { type: 'hp_change', targetName: TARGET, delta: 7, currentHp: 107, maxHp: 183, isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3 + (2 Fortified Health)', bonusDetails: FORTIFIED },
    },
  ];

  for (const row of consumeRows) {
    it(row.name, async () => {
      if (row.currentHp != null) getRuntimeValue.mockImplementation(runtimeReads({ currentHp: row.currentHp }));
      if (row.maximize) hasHealingMaximizationForTarget.mockReturnValue(true);
      if (row.rerollArmed) hasRerollHealingOnes.mockReturnValue(true);
      if (row.rerollReturn) applyHealingRerollOnes.mockReturnValue(row.rerollReturn);
      if (row.roll) rollExpression.mockReturnValue(row.roll);

      const caster = casterStats(row.rules);
      const computed = targetStats();
      const services = makeServices(caster, [{ name: TARGET, type: 'player', computedStats: computed }]);
      const spellSnap = cloneDeep(row.spell);

      const result = await executeSpellCast(row.spell, { slotLevel: row.slotLevel, targetName: TARGET }, services);

      // Exact envelope key-set per branch: the dice branch always carries the
      // reroll pair; the heal/clamp/fold bytes are the branch proof.
      expect(result).toStrictEqual(row.envelope);

      // Two logs: cast row (bytes owned by siblings) + hp_change with the
      // folded formula.
      const entries = loggedEntries();
      expect(entries).toHaveLength(2);
      expect(entries[1]).toStrictEqual(row.hpLog);

      // dice seam bytes per branch
      expect(rollExpression).toHaveBeenCalledTimes(row.dice === 'plain' || row.dice === 'reroll' ? 1 : 0);
      expect(rollExpressionMaximized).toHaveBeenCalledTimes(row.dice === 'maximized' ? 1 : 0);
      expect(applyHealingRerollOnes).toHaveBeenCalledTimes(row.dice === 'reroll' ? 1 : 0);
      if (row.dice === 'reroll') expect(applyHealingRerollOnes).toHaveBeenCalledWith([5], row.envelope.formula);

      // combat write + context fetch (the write side fetches its own summary;
      // a clamped-to-zero heal fetches nothing — :834 early return)
      const landed = row.landed !== false;
      expect(getCombatContext).toHaveBeenCalledTimes(landed ? 1 : 0);
      expect(applyHealingToTarget).toHaveBeenCalledTimes(landed ? 1 : 0);
      if (landed) expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, row.envelope.healAmount, CAMPAIGN);

      // FT-012 latch: stamp iff healAmount > 0 (:960).
      expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledTimes(row.envelope.healAmount > 0 ? 1 : 0);

      // anchor row: the fold tuple against the REAL signature, and the latch
      // forwarding the rolled-in details + the OWNER's computedStats by
      // identity (:953/:961 — the caster's own stats never stand in).
      if (row.anchor) {
        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledTimes(1);
        expect(resolveHealingBonusesWithDetails).toHaveBeenCalledWith(caster, { prof: 6, level: 20, slotLevel: row.slotLevel, campaignName: CAMPAIGN, targetStats: computed });
        const call = markFortifiedHealthUsedIfGranted.mock.calls[0];
        expect(call[0]).toBe(resolveHealingBonusesWithDetails.mock.results[0].value.details);
        expect(call[1]).toBe(caster);
        expect(call[2]).toBe(computed);
        expect(call[3]).toBe(CAMPAIGN);
      }

      expect(consoleError).toHaveBeenCalledTimes(0);
      // purity: the shared disk row is untouched by the cast
      expect(row.spell).toEqual(spellSnap);
    });
  }

  it('5e disk Healing Word is consumed generically at the :718 gate — the dedicated Healing-Word service never double-fires it', async () => {
    // The hub owns every spell carrying heal_at_slot_level; a laddered
    // Healing Word must heal ONCE through the generic lane, with the
    // dedicated word service staying silent (the hub's special-case
    // word-service fire is gone — census #1470; triggerHealingWord now
    // lives in the metamagic hook lane only).
    const caster = casterStats('5e');
    const services = makeServices(caster, [{ name: TARGET, type: 'player', computedStats: targetStats() }]);
    rollExpression.mockReturnValue({ total: 3, rolls: [3] });

    const result = await executeSpellCast(diskRow(spells5e, 'Healing Word'), { slotLevel: 1, targetName: TARGET }, services);

    expect(triggerHealingWord).toHaveBeenCalledTimes(0);
    expect(result).toStrictEqual(diceEnvelope('1d4 + 3', [3], 5, 5, 2, FORTIFIED));
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, 5, CAMPAIGN);
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledTimes(1);
  });

  // fixpass#394 (PP159 faces 1+2) — the applyRolledHeal MOD guard: computeSpellStats
  // :519-523 yields undefined for a bonus-less ability row (the RAW stored shape;
  // its loud arm only covers an ABSENT row) or NaN for a corrupt ability input,
  // and a MOD-bearing expression String()s both into '1d8 + undefined' /
  // '1d8 + NaN' → parseExpression NULL → the :921 `if (!result) return null`
  // silent skip (slot paid, heal gone, zero log). The validate-first guard
  // refuses LOUDLY: null result, NO roll, NO combat write, NO hp_change row,
  // console.error naming the defect (console-only family law — deliberately the
  // null refusal shape, NOT the healSkipped marker, which would stamp a W13=A
  // refusal row the family law forbids on corrupt faces).
  it('refuses an unresolvable casting mod loudly — bonus-less (undefined) and NaN, no roll, no silent skip (PP159)', async () => {
    consoleError.mockImplementation(() => {}); // suppress the refusal noise; the spy still records
    for (const bonus of [undefined, NaN]) {
      rollExpression.mockClear();
      rollExpressionMaximized.mockClear();
      applyHealingToTarget.mockClear();
      addEntry.mockClear();
      consoleError.mockClear();
      const caster = { ...casterStats('5e'), abilities: [{ name: 'Wisdom', bonus }] };
      const services = makeServices(caster, [{ name: TARGET, type: 'player', computedStats: targetStats() }]);

      const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: TARGET }, services);

      expect(result).toBeNull();
      expect(rollExpression).not.toHaveBeenCalled();
      expect(rollExpressionMaximized).not.toHaveBeenCalled();
      expect(applyHealingToTarget).not.toHaveBeenCalled();
      expect(loggedEntries().filter((e) => e.type === 'hp_change')).toHaveLength(0);
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('spellCastingMod is not a finite number'));
    }
  });
});

describe('executeSpellCast generic-heal lane guards and payload precedence', () => {
  it('fix#126 LAW (:811-:831): player target with unstamped runtime hitPoints resolves maxHp from its OWN snapshot 183 — never the CASTER pool 138 (fix#103 twin); heal lands against 183', async () => {
    // Retired defect (#1484): the tail `|| playerStats.hitPoints` clamped
    // the ally at the caster's 138. Resolution order now: own runtime row
    // (unstamped here -> LOUD warn byte), own characters snapshot
    // (computedStats.hitPoints 183), caster value structurally unreachable.
    // Explicit impl: 'hitPoints' key returns undefined (a default would
    // resurrect a 183 here).
    getRuntimeValue.mockImplementation((_who, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return [];
      if (key === 'currentHitPoints') return 100;
      return undefined;
    });
    rollExpression.mockReturnValue({ total: 60, rolls: [60] });
    const caster = casterStats('5e');
    const computed = targetStats();
    const services = makeServices(caster, [{ name: TARGET, type: 'player', computedStats: computed }]);

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: TARGET }, services);

    // headroom 183-100=83 > roll+bonus 62 -> NOTHING truncated (the #1484 38-cap is dead)
    expect(result).toStrictEqual(diceEnvelope('1d8 + 3', [60], 62, 62, 2, FORTIFIED));
    const healLog = loggedEntries()[1];
    expect(healLog).toStrictEqual({ type: 'hp_change', targetName: TARGET, delta: 62, currentHp: 162, maxHp: 183, isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3 + (2 Fortified Health)', bonusDetails: FORTIFIED });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, 62, CAMPAIGN);
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledTimes(1);
    expect(markFortifiedHealthUsedIfGranted.mock.calls[0][2]).toBe(computed);
    // unstamped-runtime is LOUD even when the fallback lawfully resolves (fix#113 family)
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toContain(`player target ${TARGET} has unstamped runtime 'hitPoints'`);
    // reads stay the target-owned pair — the caster store is never consulted
    expect(getRuntimeValue.mock.calls.filter((c) => c[1] === 'hitPoints')).toEqual([[TARGET, 'hitPoints']]);
  });

  it('fix#126 loud-skip (:825/:926) + refusal face (:1052-:1080): target with NO own resolvable maxHp (runtime unstamped, no snapshot, combatSummary lookup finds no row) -> console.error skip, zero combat write, zero heal log, zero latch, an honest in-game refusal (cure_wounds_refused row + popup that outranks the surge), and the paid cast still runs its rider pair once', async () => {
    // auraOfVitality/prayer loud-skip family (#1393 verdict): unresolvable
    // stays unresolvable — the caster's 138 never stands in. characters:[]
    // removes the snapshot AND the player classification, so the lane
    // consults the board (tier 3, bug-heal-spells-never-heal-board-monsters)
    // — the mocked {round:3} context carries no creatures, so the skip
    // stands and gains the refusal face.
    getRuntimeValue.mockImplementation((_who, key) => {
      if (key === 'activeConditions' || key === 'targetEffects') return [];
      if (key === 'currentHitPoints') return 100;
      return undefined;
    });
    rollExpression.mockReturnValue({ total: 60, rolls: [60] });
    triggerWildMagicSurge.mockResolvedValue(SURGE_POPUP);
    const caster = casterStats('5e');
    const services = makeServices(caster, []);

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: TARGET }, services);

    // loud-skip -> refusal envelope (hasVisibleCastPayload true — it outranks
    // the surge popup: the paid cast shows its failure in-game, never
    // console-only)
    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Cure Wounds',
          description: `Cure Wounds could not heal ${TARGET} — the target's Hit Points maximum is unresolvable. The spell slot was expended; no healing applied.`,
        },
      },
    });
    // displayed roll is harmless memory (diceRoller is pure): one roll, NO writes
    expect(rollExpression).toHaveBeenCalledTimes(1);
    // tier-3 board lookup happened (mocked context holds no creatures row for TARGET)
    expect(getCombatContext).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledTimes(0);
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledTimes(0);
    // TWO logs — the generic cast row + the cure_wounds_refused row; the
    // hp_change row is never written
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(loggedEntries()[1]).toStrictEqual({
      type: 'automation',
      automationType: 'cure_wounds_refused',
      reason: 'unresolved_target_max_hp',
      characterName: CASTER,
      abilityName: 'Cure Wounds',
      spellName: 'Cure Wounds',
      targetName: TARGET,
      description: `Cure Wounds refused: could not resolve ${TARGET}'s Hit Points maximum (no runtime row, roster snapshot, or combatSummary row) — spell slot expended. No healing.`,
    });
    // skip byte once; bounds read stops at the unresolved 'hitPoints' tuple
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toContain(`Skipping heal of ${TARGET}: unresolved target maxHp`);
    expect(getRuntimeValue.mock.calls.filter((c) => c[0] === TARGET && c[1] !== 'activeConditions')).toEqual([
      [TARGET, 'hitPoints'],
    ]);
    // the paid cast keeps its rider pair (fix#121(b) 'pair' ownership)
    expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1);
    expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1);
  });

  it('Starry Chalice needsModal (:1043-:1050) REPLACES the envelope with the modal — yet the landed heal write and the FT-012 latch already happened inside (:930/:961)', async () => {
    const caster = casterStats('5e');
    const services = makeServices(caster, [{ name: TARGET, type: 'player', computedStats: targetStats() }]);
    triggerPostCastAllyHeals.mockResolvedValue({ needsModal: true, amount: 20 });
    triggerWildMagicSurge.mockResolvedValue(SURGE_POPUP);

    const result = await executeSpellCast(diskRow(spells5e, 'Cure Wounds'), { slotLevel: 1, targetName: TARGET }, services);

    // modal envelope exact bytes; pending chalice runtime is unset -> caster fallback (:1048)
    expect(result).toStrictEqual({
      type: 'modal',
      modalName: 'starryChaliceHeal',
      payload: { casterName: CASTER, campaignName: CAMPAIGN, amount: 20, targetNames: [CASTER] },
    });
    // the underlying Cure Wounds heal still landed and latched (the visible
    // modal outranks the surge popup at the hub)
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(COMBAT_CTX, TARGET, 7, CAMPAIGN);
    expect(markFortifiedHealthUsedIfGranted).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalledTimes(0);
  });
});
