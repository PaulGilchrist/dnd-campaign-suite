// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  OWNER (sole lane): the MOCK-BOUNDARY face of executeSpellCast's    */
/*  forward into the generic automation lane — exactly what index.js   */
/*  hands handleGenericAutomation (the :1397 leg) when the trigger-    */
/*  Spells gate is mocked wholesale, so the hub envelope is visible    */
/*  ONLY here. Pinned contract: the exact single-object 7-key envelope */
/*  {spell, executeHandler, playerStats, campaignName, mapName,        */
/*  characters, metaCtx} at arity 1 (the arity-5 tuple is the SECOND   */
/*  crossing inside the REAL handler — owned by earlyReturns-generic), */
/*  by-reference spell/stats/roster/executeHandler threading, and the  */
/*  applyCastSeamAmbush fold (index.js:328) composition: FRESH         */
/*  metaCtx, caller keys verbatim (heighten byte preserved), caller    */
/*  purity, and the undefined-caller guard arm shipping the stamp-only  */
/*  {metamagicHeighten:false}.                                         */
/*                                                                     */
/*  SPLIT-TABLE RECONCILIATION (owners cited, never re-grown):         */
/*   - consumed/declined census, save-lane bypass, verbatim popup and  */
/*     bare-{handled:true} → undefined resolutions through the REAL    */
/*     join, and reference threading of spell.automation/playerStats/  */
/*     roster: earlyReturns-generic. The former mock-boundary falsy-   */
/*     byte table was REMOVED as a mock artifact: the real             */
/*     handleGenericAutomation (triggerSpells.js:468-484) can only     */
/*     return {handled:false}, {handled:true, result:{automationPopup}}*/
/*     or bare {handled:true} — raw falsy result bytes never reach     */
/*     the hub in production, and both realistic outcomes are pinned   */
/*     by the real-join suite.                                         */
/*   - fold stamp on the REAL envelope + ambush discriminants:         */
/*     earlyReturns-generic + index.magicalAmbushTransport             */
/*   - handler-internal fold (second crossing): triggerSpells.metaCtx  */
/*   - early-chain leg names/order before the generic leg:             */
/*     earlyReturns-modal                                              */
/*   - deferChooserSlotPayment is a SPELL-level flag (never a metaCtx  */
/*     key) — rides implicitly via the by-reference env.spell pin.     */
/*                                                                     */
/*  Mock completeness: every import of index.js mocked EXCEPT justified */
/*  REAL carries (psychicSpellsHandler config, normalizeCastingTime,   */
/*  resolveSpellDamageWithTypes, hiddenStateService, triggerSpellsGz + */
/*  compelledDuelHandler — pure readers or legs unreachable once the  */
/*  generic arm consumes). The './triggerSpells.js' mock factory stays */
/*  BYTE-IDENTICAL to the other hub tests (index.js:37-40 convention). */
/*  Fixtures: REAL disk rows BOTH rulesets; synthetic non-impersonating */
/*  caster; campaign lockdown 'test-campaign'. No timers — forwarding  */
/*  is instantaneous; exactly-one forward pinned per cast.             */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

const diskRow5e = spells5e.find(s => s.name === 'Prismatic Spray');
const diskRow2024 = spells2024.find(s => s.name === 'Burning Hands');
if (!diskRow5e) throw new Error('disk drift: 5e Prismatic Spray row missing from public/data/spells.json');
if (!diskRow2024) throw new Error('disk drift: 2024 Burning Hands row missing from public/data/2024/spells.json');

/* ------------------------------------------------------------------ */
/*  Mocks — every mockable import of execution/index.js                */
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

/* ------------------------------------------------------------------ */
/*  SUT import after mocks (index.js hub REAL)                         */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { executeHandler } = await import('../../../../automation/index.js');
const { handleGenericAutomation: mockGenericAutomation } = await import('./triggerSpells.js');

/* ------------------------------------------------------------------ */
/*  Test-data factories (synthetic caster — non-impersonating)         */
/* ------------------------------------------------------------------ */

function makePlayerStats(rules) {
  return {
    name: 'TestWizard',
    rules,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    proficiency: 6,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 3 },
    automation: { passives: [] },
    hitPoints: 82,
    level: 20,
  };
}

function makeOpts(playerStats) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: async () => ({ name: 'Zombie 1' }),
    campaignName: 'test-campaign',
    mapName: 'test-map',
    characters: [],
  };
}

/* ------------------------------------------------------------------ */

describe('executeSpellCast — generic-lane forward: mock-boundary envelope + applyCastSeamAmbush fold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue([]);
    mockGenericAutomation.mockResolvedValue({ handled: true });
  });

  it('hands handleGenericAutomation exactly one 7-key envelope — spell/stats/roster/executeHandler by reference, metaCtx a FRESH fold of the caller keys (heighten byte preserved, caller untouched) — and an undefined caller metaCtx receives the stamp-only {metamagicHeighten:false}', async () => {
    // Arm 1 — rich caller metaCtx on a real 5e disk row: the exact envelope
    // key set at arity 1, by-reference threading, and the hub fold semantics.
    const spell = cloneDeep(diskRow5e);
    const opts = makeOpts(makePlayerStats('5e'));
    const callerMetaCtx = { selectedTargets: ['Zombie 1', 'Zombie 2'], slotLevel: 3, metamagicHeighten: true, targetName: 'Zombie 1' };

    await executeSpellCast(spell, callerMetaCtx, opts);

    expect(mockGenericAutomation).toHaveBeenCalledTimes(1);
    const callArgs = mockGenericAutomation.mock.calls[0];
    expect(callArgs).toHaveLength(1); // single envelope object — the arity-5 tuple is the SECOND crossing (real-handler join owns it)
    const [env] = callArgs;
    expect(env).toStrictEqual({
      spell,
      executeHandler,
      playerStats: opts.playerStats,
      campaignName: 'test-campaign',
      mapName: 'test-map',
      characters: opts.characters,
      metaCtx: { selectedTargets: callerMetaCtx.selectedTargets, slotLevel: 3, metamagicHeighten: true, targetName: 'Zombie 1' },
    }); // exact key set — no fabricated keys; post-forward stamps (finalFormula, featsOfChaosArmedAtCast) ride a LATER fold and cannot appear here
    expect(env.spell).toBe(spell); // spell-level flags (e.g. _deferChooserSlotPayment) ride by reference — never cloned
    expect(env.playerStats).toBe(opts.playerStats);
    expect(env.characters).toBe(opts.characters);
    expect(env.executeHandler).toBe(executeHandler); // chokepoint threading: the same barrel fn reference
    expect(env.metaCtx).not.toBe(callerMetaCtx); // applyCastSeamAmbush rebuilds a FRESH metaCtx (CLA-219 caller purity)
    expect(env.metaCtx.selectedTargets).toBe(callerMetaCtx.selectedTargets); // shallow fold — inner array shared by reference
    expect(callerMetaCtx).toStrictEqual({ selectedTargets: ['Zombie 1', 'Zombie 2'], slotLevel: 3, metamagicHeighten: true, targetName: 'Zombie 1' }); // caller object never mutated

    // Arm 2 — undefined caller metaCtx: the fold's optional-chain guard ships
    // the stamp-only zero shape (no caller keys, no magicalAmbush signal).
    await executeSpellCast(cloneDeep(diskRow2024), undefined, makeOpts(makePlayerStats('2024')));
    expect(mockGenericAutomation).toHaveBeenCalledTimes(2);
    const [env2] = mockGenericAutomation.mock.calls[1];
    expect(env2.metaCtx).toStrictEqual({ metamagicHeighten: false });
  });
});