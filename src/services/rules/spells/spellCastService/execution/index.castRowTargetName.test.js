// @maintained-by-ai 2026-12-04
/* ------------------------------------------------------------------ */
/*  executeSpellCast canonical type:'spell' CAST ROW — targetName      */
/*  disclosure law (2026-12-04 run-AO CW disclosure improve).          */
/*                                                                     */
/*  logGenericSpellCast used to stamp ONLY the armed-target            */
/*  getTargetInfo() name, so a Cure-Wounds radio-picker commit (picker */
/*  truth rides metaCtx.targetName via runCureWounds → onExecute)      */
/*  landed a target-less row while the same commit's hp_change sibling */
/*  honestly named the healed creature. Fix shape: PICKER WINS — the   */
/*  exact precedence the effect resolvers already use (runGenericHeal-  */
/*  Path explicitTarget || getTargetInfo; castHex :718), so the row    */
/*  always matches who the spell actually resolved against.            */
/*                                                                     */
/*  Legs pinned: picker row carries metaCtx.targetName even when the   */
/*  armed target DIFFERS; armed getTargetInfo stamp survives with no  */
/*  picker target; neither picker nor armed → honest null; the 2024    */
/*  disk twin rides the same shared chokepoint (dual-ruleset law); the */
/*  hp_change sibling bytes stay untouched (AC: byte-unchanged).       */
/*                                                                     */
/*  Setup mirrors index.genericHealMonsterBoardRow.test.js byte-for-   */
/*  byte at the mock factories (only leaves mocked; the unit under     */
/*  test is ./index.js REAL). Campaign lockdown: 'test-campaign'.      */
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

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { getCombatContext } = await import('../../../combat/damageUtils.js');
const { applyHealingToTarget } = await import('../../../combat/applyHealing.js');
const { resolveHealingBonusesWithDetails, markFortifiedHealthUsedIfGranted } = await import('../../../../combat/automation/automationService.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');

const CAMPAIGN = 'test-campaign';
const CASTER = 'FixtureLandDruid';
const WOLF = 'Wolf';
const ARMED = 'Bandit';

function diskRow(list, name) {
  const row = list.find((s) => (s.name || '').toLowerCase() === name.toLowerCase());
  if (!row) throw new Error(`REAL disk row missing: ${name}`);
  return row;
}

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

function wolfBoard(currentHp = 5) {
  return {
    round: 1,
    creatures: [
      { name: CASTER, type: 'player', maxHp: 138, currentHp: 138 },
      { name: WOLF, type: 'npc', maxHp: 11, currentHp },
    ],
  };
}

// armedTarget === null models the no-armed-target face (Initiative combobox
// unset — getTargetInfo resolves nothing, exactly like the live picker cast).
function makeServices(caster, armedTarget = ARMED) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: caster,
    getTargetInfo: async () => (armedTarget ? { name: armedTarget } : null),
    attackerPos: null,
    targetPos: null,
    featEffects: {},
    campaignName: CAMPAIGN,
    mapName: null,
    characters: [{ name: CASTER, type: 'player', computedStats: { hitPoints: 138 } }],
  };
}

function monsterRuntimeReads() {
  return (_who, key) => {
    if (key === 'activeConditions' || key === 'targetEffects') return [];
    return undefined;
  };
}

function spellRows() {
  return addEntry.mock.calls.map(([campaign, entry]) => {
    expect(campaign).toBe(CAMPAIGN);
    return entry;
  }).filter((entry) => entry.type === 'spell');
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

describe('canonical cast row targetName: picker truth (metaCtx.targetName) wins, armed getTargetInfo is the honest fallback (run-AO CW disclosure)', () => {
  it('radio-picker Cure Wounds at the Wolf while a DIFFERENT target is armed: the spell row names the PICKED Wolf, matching the effect it resolved against (the target-less CW face is dead)', async () => {
    const result = await executeSpellCast(
      diskRow(spells5e, 'Cure Wounds'),
      { slotLevel: 1, targetName: WOLF },
      makeServices(casterStats('5e'), ARMED),
    );

    const rows = spellRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'spell', characterName: CASTER, targetName: WOLF,
      spellName: 'Cure Wounds', spellLevel: 1,
    });
    // row/effect agreement: the heal itself landed on the PICKED Wolf (the
    // picker-wins precedence logGenericSpellCast now mirrors, runGenericHealPath).
    expect(result).toMatchObject({ targetName: WOLF });
    expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
    expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), WOLF, 4, CAMPAIGN);
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('hp_change sibling rows stay byte-unchanged on the picker leg (AC: only the cast row gained its targetName)', async () => {
    await executeSpellCast(
      diskRow(spells5e, 'Cure Wounds'),
      { slotLevel: 1, targetName: WOLF },
      makeServices(casterStats('5e'), ARMED),
    );

    const hpChanges = addEntry.mock.calls.map(([, entry]) => entry).filter((e) => e.type === 'hp_change');
    expect(hpChanges).toHaveLength(1);
    const { timestamp, ...hpBytes } = hpChanges[0];
    expect(Number.isFinite(timestamp)).toBe(true);
    expect(hpBytes).toStrictEqual({
      type: 'hp_change', targetName: WOLF, delta: 4, currentHp: 9, maxHp: 11,
      isHealing: true, sourceName: CASTER, note: 'Cure Wounds', formula: '1d8 + 3', bonusDetails: undefined,
    });
  });

  it('armed-target leg with NO picker target still stamps honestly: the row carries the armed getTargetInfo name (no regression)', async () => {
    getCombatContext.mockResolvedValue({
      round: 1,
      creatures: [
        { name: CASTER, type: 'player', maxHp: 138, currentHp: 138 },
        { name: ARMED, type: 'npc', maxHp: 11, currentHp: 5 },
      ],
    });

    await executeSpellCast(
      diskRow(spells5e, 'Cure Wounds'),
      { slotLevel: 1 },
      makeServices(casterStats('5e'), ARMED),
    );

    const rows = spellRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'spell', spellName: 'Cure Wounds', targetName: ARMED });
    expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), ARMED, 4, CAMPAIGN);
    expect(consoleError).toHaveBeenCalledTimes(0);
  });

  it('neither picker nor armed target: the row stays honestly null (no fabricated target)', async () => {
    const result = await executeSpellCast(
      diskRow(spells5e, 'Cure Wounds'),
      { slotLevel: 1 },
      makeServices(casterStats('5e'), null),
    );

    const rows = spellRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'spell', spellName: 'Cure Wounds', targetName: null });
    // the heal path resolves no target: zero combat writes, zero hp_change rows.
    expect(result).toBeNull();
    expect(applyHealingToTarget).toHaveBeenCalledTimes(0);
    expect(addEntry.mock.calls.map(([, e]) => e.type)).toEqual(['spell']);
  });

  it('2024 disk Cure Wounds at the picker Wolf lands the same picker-named row (dual-ruleset twin — one shared chokepoint, both editions)', async () => {
    await executeSpellCast(
      diskRow(spells2024, 'Cure Wounds'),
      { slotLevel: 1, targetName: WOLF },
      makeServices(casterStats('2024'), ARMED),
    );

    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/data/2024/spells.json']);
    const rows = spellRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'spell', characterName: CASTER, targetName: WOLF,
      spellName: 'Cure Wounds', spellLevel: 1,
    });
    expect(consoleError).toHaveBeenCalledTimes(0);
  });
});
