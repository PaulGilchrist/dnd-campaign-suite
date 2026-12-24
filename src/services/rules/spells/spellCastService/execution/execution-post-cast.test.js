// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  executeSpellCast post-cast TAIL lane (execution/index.js).        */
/*  Owned here:                                                         */
/*   - the DIRECT runPostCastTriggers tail reached when the save lane   */
/*     DECLINES (dc spell) or the no-save lane runs (CLA-200): every    */
/*     rider single-fire, the feats-of-chaos ARMED-true stamp (CLA-134, */
/*     false face lives in cla389), and the surge result surfaced BY    */
/*     IDENTITY on the direct return.                                   */
/*   - the fence-consumed tail-survival pin (ledger #4 family — #1014's */
/*     smite-rider rows): the early-chain fence suppresses ONLY the     */
/*     burst lane; the cast event + the post-cast tail STAND (riders    */
/*     single-fire; the consumed-lane undefined face).                  */
/*   - endSanctuaryOnCast filter — sole owner of the POSITIVE           */
/*     sanctuary face (every other file pins times(0) only).            */
/*   - auto-miss dc-gate FALSE branch (no-dc spell skips the save       */
/*     lane; the dc auto-miss face + roll bytes: cla389).               */
/*   - runDispelMagicFallback dispatch + case-insensitive name gate.    */
/*   - rider self-catch console census (the UNGUARDED applyHexEffects   */
/*     throw leg RETIRED with the deleted dead :747-749 post-cast call  */
/*     — castHex is the sole hex dispatcher per CLA-389).                */
/*  SPLIT (not re-pinned here): execution-post-cast-lanes.cla389 owns   */
/*  runPostCastTriggersMerged, the full rider TUPLE census + dispatch   */
/*  order + caller-metaCtx purity; execution-early-resolutions owns     */
/*  lastActionSpellCast/endFriends/endInvisibility + the cast-log       */
/*  key-set; the savePath / noSavePath files own their lane internals; */
/*  compelledDuelExpiry owns the duel hook; the 'Spell not found'       */
/*  lookup-miss console byte: earlyReturns-modal.test.js.               */
/*  NO-CLOCK POLICY: zero timers; riders stamp only at the cast seam.   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — every direct import of execution/index.js, at REAL path    */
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

vi.mock('../../../../automation/handlers/spells/compelledDuelHandler.js', () => ({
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

vi.mock('../../../features/inspiringSmiteService.js' , () => ({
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
}));

vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(),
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
/*  Mock references                                                    */
/* ------------------------------------------------------------------ */

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { endSanctuary } = await import('../../../../automation/handlers/spells/sanctuaryHandler.js');
const { triggerPostCastSelfHeals, triggerPostCastAllyHeals } = await import('../../../../rules/spells/postCastHealService.js');
const { triggerSmiteOfProtection } = await import('../../../features/smiteOfProtectionService.js');
const { triggerInspiringSmite } = await import('../../../features/inspiringSmiteService.js');
const { triggerPrimalCompanionSpellShare } = await import('../../../features/primalCompanionSpellShareService.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { triggerBewitchingMagic, triggerPostCastRiderSaves, triggerSpellThief } = await import('../../../../rules/spells/postCastRiderService.js');
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const { triggerExpertDivination, triggerArcaneWard, triggerDispelMagic } = await import('./helpers.js');
const { handleSavePath: mockHandleSavePath } = await import('./savePath.js');
const { handleNoSavePath: mockHandleNoSavePath } = await import('./noSavePath.js');
const { resolveSpellDamageWithTypes } = await import('../../../core/spellDamageUtils.js');
const { computeRange } = await import('./damageCalculation.js');

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk bytes both rulesets via URL-aware fetch       */
/*  stub; campaign locked to 'test-campaign'.                          */
/* ------------------------------------------------------------------ */

function diskRow(spells, name) {
  const row = spells.find(s => s.name === name);
  if (!row) throw new Error(`disk row missing: ${name}`);
  return row;
}

const fireball5e = diskRow(spells5e, 'Fireball');
const smite2024 = diskRow(spells2024, 'Divine Smite');
// CLA-200 re-vehicle (fixpass #1022): Divine Smite was the original no-dc
// vehicle, but #1014 fenced the 2024 smite-rider rows at the early chain —
// the no-save lane no longer dispatches on it (the fence-behavior pin below
// owns that end state). Guiding Bolt is the replacement: a 2024 no-dc disk
// row with a genuine attack_type stamp that STILL flows the no-save lane.
const guidingBolt2024 = diskRow(spells2024, 'Guiding Bolt');
const dispel5e = diskRow(spells5e, 'Dispel Magic');

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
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
    ...overrides,
  };
}

// The eleven post-cast riders runPostCastTriggers dispatches. Tuple shapes +
// dispatch order are owned by cla389; this file owns SINGLE-FIRE on the tail.
// (applyHexEffects retired from this census — its post-cast call was a
// structurally dead no-op, deleted; castHex is the sole hex dispatcher.)
const TAIL_RIDERS = [
  triggerPostCastRiderSaves, triggerPostCastSelfHeals,
  triggerPostCastAllyHeals, triggerSmiteOfProtection, triggerInspiringSmite,
  triggerPrimalCompanionSpellShare, triggerSpellThief, triggerWildMagicSurge,
  triggerBewitchingMagic, triggerExpertDivination, triggerArcaneWard,
];

describe('executeSpellCast post-cast tail lane — direct runPostCastTriggers, sanctuary, dispel dispatch (merges owned by .cla389)', () => {
  let consoleError;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })));
    getRuntimeValue.mockReturnValue([]);
    addEntry.mockResolvedValue(undefined);
    mockHandleSavePath.mockResolvedValue(null);
    mockHandleNoSavePath.mockResolvedValue(null);
    computeRange.mockReturnValue({});
    triggerWildMagicSurge.mockResolvedValue(null);
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '8d6', primaryType: 'Fire' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    consoleError.mockRestore();
  });

  /* ---------------------------------------------------------------- */
  /*  :771-era TAIL — dc spell whose save lane DECLINES falls through  */
  /*  to the direct tail: rider single-fire, armed-true stamp, and     */
  /*  the surge result surfaced by identity on the direct return.      */
  /* ---------------------------------------------------------------- */

  it('dc spell with declined save path: tail fires every rider once with the stamped metaCtx (feats-of-chaos ARMED flows in), surge null -> result null, surge popup -> surfaced by identity', async () => {
    const spell = { ...fireball5e };
    const playerStats = makePlayerStats();
    const metaCtxIn = { targetName: 'Goblin' };
    // CLA-134 stamp: feats-of-chaos armed -> true flows into every tail tuple.
    getRuntimeValue.mockImplementation((_name, key) =>
      key === 'featsOfChaosActive' ? true : []);

    const cast = () => executeSpellCast(spell, metaCtxIn, {
      rollAttack: vi.fn(), rollDamage: vi.fn(), playerStats,
      getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
      campaignName: 'test-campaign',
    });

    // Cast A — surge gate declines (null): clean tail, null exit.
    const result = await cast();

    expect(result).toBeNull();
    // lane dispatch: the dc save lane ran once and declined -> tail (not merge).
    expect(mockHandleSavePath).toHaveBeenCalledTimes(1);
    const [opts] = mockHandleSavePath.mock.calls[0];
    expect(opts.spell).toBe(spell);
    expect(opts.playerStats).toBe(playerStats);
    expect(opts.campaignName).toBe('test-campaign');
    expect(opts.spellSaveDc).toBe(17);
    expect(opts.formula).toBe('8d6');
    expect(mockHandleNoSavePath).toHaveBeenCalledTimes(0); // dc/no-dc mutually exclusive

    // rider SINGLE-FIRE census (tuples/order: cla389 owns the exact shapes).
    for (const rider of TAIL_RIDERS) {
      expect(rider).toHaveBeenCalledTimes(1);
    }
    // CLA-134 armed-true stamp reaches the tail tuple (false face: cla389).
    expect(triggerWildMagicSurge).toHaveBeenCalledWith(spell, {
      targetName: 'Goblin', metamagicHeighten: false,
      finalFormula: null, featsOfChaosArmedAtCast: true,
    }, playerStats, 'test-campaign', undefined);
    // lanes not mine: no no-damage dispatch (formula present), no dispel.
    expect(triggerHealingWord).toHaveBeenCalledTimes(0);
    expect(triggerDispelMagic).toHaveBeenCalledTimes(0);
    // caller-data purity: the inert psychic config never mutates the spell row.
    expect(spell.components).toStrictEqual(fireball5e.components);

    // Cast B — the DIRECT tail returns the surge result by identity (the
    // merged-lane hasVisibleCastPayload precedence: cla389 :759 face).
    const popup = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Wild Magic Surge' } } };
    triggerWildMagicSurge.mockResolvedValueOnce(popup);
    expect(await cast()).toBe(popup);
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(2);
  });

  /* ---------------------------------------------------------------- */
  /*  PP18 owner ruling: the Share Spells success popup return renders  */
  /*  through the hub's awaited-trigger channel (the wmsResult twin).   */
  /*  Refusal faces (null) stay silent — C-face STOP, no row, no log.   */
  /* ---------------------------------------------------------------- */

  it('PP18 Share Spells: null refusal stays silent, a popup return surfaces by identity on the direct tail, and the surge keeps precedence on a shared cast', async () => {
    const spell = { ...fireball5e };
    const playerStats = makePlayerStats();
    const cast = () => executeSpellCast(spell, { targetName: 'Goblin' }, {
      rollAttack: vi.fn(), rollDamage: vi.fn(), playerStats,
      getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
      campaignName: 'test-campaign',
    });
    getRuntimeValue.mockReturnValue([]);

    // Refusal face (C-face STOP): the service returns null — no popup, no
    // console byte, the paid cast still resolves null.
    triggerPrimalCompanionSpellShare.mockResolvedValue(null);
    expect(await cast()).toBeNull();
    expect(consoleError).toHaveBeenCalledTimes(0);

    // Success face: the popup return rides the awaited-trigger channel and
    // surfaces on the direct return by identity (same seam as the surge).
    const sharePopup = { type: 'popup', payload: { type: 'automation_info', name: 'Share Spells', description: 'Pass Without Trace shared with Primal Companion (Wolf).' } };
    triggerPrimalCompanionSpellShare.mockResolvedValueOnce(sharePopup);
    expect(await cast()).toBe(sharePopup);

    // Shared cast: the surge keeps precedence — assigned after share
    // (last-assignment-wins in the hub's triggerResult chain).
    const surgePopup = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Wild Magic Surge' } } };
    triggerPrimalCompanionSpellShare.mockResolvedValueOnce(sharePopup);
    triggerWildMagicSurge.mockResolvedValueOnce(surgePopup);
    expect(await cast()).toBe(surgePopup);
  });

  /* ---------------------------------------------------------------- */
  /*  CLA-200: a no-dc disk spell routes to the no-save lane, then     */
  /*  FALLS THROUGH to the tail — pre-fix the post-cast gates were     */
  /*  structurally unreachable on these casts. Vehicle: Guiding Bolt   */
  /*  (2024 no-dc disk row) — the original Divine Smite vehicle was    */
  /*  #1014-fenced at the early chain (the fence-behavior pin below    */
  /*  keeps that row's coverage alive).                                */
  /* ---------------------------------------------------------------- */

  it('CLA-200 no-dc Guiding Bolt (2024 disk bytes): no-save lane dispatch, then tail riders all fire once, result null', async () => {
    const spell = { ...guidingBolt2024 };
    const playerStats = makePlayerStats({ rules: '2024' });
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '4d6', primaryType: 'Radiant' });

    const result = await executeSpellCast(
      spell,
      { targetName: 'Goblin', slotLevel: 1 },
      {
        rollAttack: vi.fn(),
        rollDamage: vi.fn(),
        playerStats,
        getTargetInfo: async () => ({ name: 'Goblin' }),
        campaignName: 'test-campaign',
      },
    );

    expect(result).toBeNull();
    expect(mockHandleSavePath).toHaveBeenCalledTimes(0); // disk dc:null -> no-save branch
    expect(mockHandleNoSavePath).toHaveBeenCalledTimes(1);
    const [noSaveOpts] = mockHandleNoSavePath.mock.calls[0];
    expect(noSaveOpts.spell).toBe(spell);
    expect(noSaveOpts.damageType).toBe('Radiant');
    // the CLA-200 bug face: the tail is REACHED — every rider fired once.
    for (const rider of TAIL_RIDERS) {
      expect(rider).toHaveBeenCalledTimes(1);
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Ledger #4 / #1014 fence-behavior pin: the 2024 smite-rider rows  */
  /*  are consumed at the EARLY chain — the fabricated cast burst dies  */
  /*  — but the ruling's principle holds: the cast EVENT, its payment  */
  /*  (upstream, pay-early law — zero slot charges inside the hub),    */
  /*  and the post-cast TAIL STAND. The return face is the documented  */
  /*  consumed-lane swallow (undefined — index.js:95-98); every        */
  /*  production caller treats it exactly like the direct tail's null  */
  /*  (falsy / optional-chaining faces — caller grep, fixpass #1022).  */
  /* ---------------------------------------------------------------- */

  it('fenced smite-rider row (Divine Smite, 2024 disk bytes — #1014): consumed at the early chain (no lane dispatch), but the cast event + the tail STAND — every rider fires once, consumed-lane undefined face', async () => {
    const spell = { ...smite2024 };
    const playerStats = makePlayerStats({ rules: '2024' });

    const result = await executeSpellCast(
      spell,
      { targetName: 'Goblin', slotLevel: 1 },
      {
        rollAttack: vi.fn(),
        rollDamage: vi.fn(),
        playerStats,
        getTargetInfo: async () => ({ name: 'Goblin' }),
        campaignName: 'test-campaign',
      },
    );

    // The fence consumes BEFORE the generic lanes — neither the save nor the
    // no-save lane dispatches (the fabricated cast-time burst dies; the
    // chain-placement census lives in execution.laneGz.test.js — this file
    // owns the TAIL consequence).
    expect(mockHandleSavePath).toHaveBeenCalledTimes(0);
    expect(mockHandleNoSavePath).toHaveBeenCalledTimes(0);
    // The cast EVENT stands: the generic cast log ran BEFORE the early chain
    // (logGenericSpellCast — the key-set census lives in
    // execution-early-resolutions; this pin proves the fence never skips
    // the seam).
    expect(addEntry).toHaveBeenCalledTimes(1);
    // The TAIL stands: the merged lane (index.js:1229) runs the post-cast
    // block exactly once on a fence-consumed cast — every rider
    // single-fires (the ruling's "the post-cast tail stands" principle).
    for (const rider of TAIL_RIDERS) {
      expect(rider).toHaveBeenCalledTimes(1);
    }
    // The consumed-lane return face: passThrough { value: undefined } rides
    // the merged lane (no surge) — the documented swallow convention.
    expect(result).toBeUndefined();
  });

  /* ---------------------------------------------------------------- */
  /*  Auto-miss dc-gate FALSE branch (merge census + dc auto-miss:     */
  /*  cla389; duel hook: compelledDuelExpiry.test.js).                 */
  /* ---------------------------------------------------------------- */

  it('auto-miss without dc: zero-damage roll, save lane skipped by the dc gate, merged post-cast block still runs (slot paid), result null', async () => {
    const spell = { ...guidingBolt2024 }; // no dc on disk -> gate declines the save lane
    const playerStats = makePlayerStats({ rules: '2024' });
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '4d6', primaryType: 'Radiant' });
    computeRange.mockReturnValue({ isAutoMiss: true, rangeReason: 'out of range' });
    const rollDamage = vi.fn();

    const result = await executeSpellCast(
      spell,
      { targetName: 'Goblin', slotLevel: 1 },
      {
        rollAttack: vi.fn(),
        rollDamage,
        playerStats,
        getTargetInfo: async () => ({ name: 'Goblin' }),
        campaignName: 'test-campaign',
      },
    );

    expect(result).toBeNull();
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage).toHaveBeenCalledWith({
      name: 'Guiding Bolt',
      formula: '4d6',
      total: 0,
      rolls: [],
      modifier: 0,
      context: expect.objectContaining({
        targetName: 'Goblin',
        attackerName: 'TestWizard',
        slotLevel: 1,
        isAutoMiss: true,
        rangeReason: 'out of range',
      }),
    });
    expect(mockHandleSavePath).toHaveBeenCalledTimes(0); // no dc on disk -> gate declines
    expect(mockHandleNoSavePath).toHaveBeenCalledTimes(0); // auto-miss returns before the dc gate
    // slot-paid proof: the merged post-cast block ran its gate once.
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);
  });

  /* ---------------------------------------------------------------- */
  /*  endSanctuaryOnCast — filter + caster-lookup loop (sole owner of  */
  /*  the positive sanctuary face).                                    */
  /* ---------------------------------------------------------------- */

  it('ends Sanctuary once per matching effect with the exact 4-tuple (source must be a roster character); wrong target/source/effect rows, empty and undefined targetEffects contribute nothing', async () => {
    const cast = () => executeSpellCast(
      { ...fireball5e },
      { targetName: 'Goblin' },
      {
        rollAttack: vi.fn(),
        rollDamage: vi.fn(),
        playerStats: makePlayerStats(),
        getTargetInfo: async () => ({ name: 'Goblin' }),
        campaignName: 'test-campaign',
        characters: [{ name: 'Cleric' }, { name: 'Druid' }],
      },
    );
    const sanctuaryRows = (rows) => getRuntimeValue.mockImplementation(
      (_name, key) => (key === 'targetEffects' ? rows : []));

    // Filter census: only the right-target/right-source row fires; the source
    // absent from the roster, the wrong target and the wrong effect rows
    // contribute zero.
    sanctuaryRows([
      { effect: 'sanctuary', target: 'TestWizard', source: 'Cleric' },        // HIT
      { effect: 'sanctuary', target: 'TestWizard', source: 'UnknownCaster' }, // source not in roster
      { effect: 'sanctuary', target: 'OtherGuy', source: 'Cleric' },          // wrong target
      { effect: 'bless', target: 'TestWizard', source: 'Druid' },             // wrong effect
    ]);
    expect(await cast()).toBeNull();
    expect(endSanctuary).toHaveBeenCalledTimes(1);
    expect(endSanctuary.mock.calls).toEqual([
      ['Cleric', 'TestWizard', 'test-campaign', 'TestWizard cast a spell, ending Sanctuary.'],
    ]);

    // Loop multiplicity: two armed casters -> two exact calls, source order.
    endSanctuary.mockClear();
    sanctuaryRows([
      { effect: 'sanctuary', target: 'TestWizard', source: 'Cleric' },
      { effect: 'sanctuary', target: 'TestWizard', source: 'Druid' },
    ]);
    await cast();
    expect(endSanctuary).toHaveBeenCalledTimes(2);
    expect(endSanctuary.mock.calls).toEqual([
      ['Cleric', 'TestWizard', 'test-campaign', 'TestWizard cast a spell, ending Sanctuary.'],
      ['Druid', 'TestWizard', 'test-campaign', 'TestWizard cast a spell, ending Sanctuary.'],
    ]);

    // No-op states: empty array and undefined targetEffects end nothing, and
    // the cast itself completes normally (generic cast log ran).
    endSanctuary.mockClear();
    addEntry.mockClear();
    sanctuaryRows([]);
    expect(await cast()).toBeNull();
    expect(endSanctuary).toHaveBeenCalledTimes(0);
    expect(addEntry).toHaveBeenCalledTimes(1);

    addEntry.mockClear();
    getRuntimeValue.mockReturnValue(undefined); // || [] guard feeds the filter
    expect(await cast()).toBeNull();
    expect(endSanctuary).toHaveBeenCalledTimes(0);
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  /* ---------------------------------------------------------------- */
  /*  Dispel dispatch into runDispelMagicFallback + case-insensitive   */
  /*  name gate (helper body: helpers-dispelMagic.test.js; the         */
  /*  lookup-miss console byte: earlyReturns-modal.test.js).           */
  /* ---------------------------------------------------------------- */

  it('Dispel Magic declines the whole no-damage chain and dispatches once with the exact stamped tuple — the name gate is case-insensitive — then rides the no-save tail to a null exit', async () => {
    for (const name of ['Dispel Magic', 'dispel magic']) {
      vi.clearAllMocks();
      getRuntimeValue.mockReturnValue([]);
      addEntry.mockResolvedValue(undefined);
      mockHandleSavePath.mockResolvedValue(null);
      mockHandleNoSavePath.mockResolvedValue(null);
      computeRange.mockReturnValue({});
      triggerWildMagicSurge.mockResolvedValue(null);
      resolveSpellDamageWithTypes.mockReturnValue({ formula: null, primaryType: null });

      const spell = { ...dispel5e, name };
      const playerStats = makePlayerStats();
      const result = await executeSpellCast(
        spell,
        { targetName: 'Goblin', slotLevel: 2 },
        {
          rollAttack: vi.fn(),
          rollDamage: vi.fn(),
          playerStats,
          getTargetInfo: async () => ({ name: 'Goblin' }),
          campaignName: 'test-campaign',
        },
      );

      expect(triggerDispelMagic).toHaveBeenCalledTimes(1);
      expect(triggerDispelMagic).toHaveBeenCalledWith(
        { targetName: 'Goblin', slotLevel: 2, metamagicHeighten: false },
        spell,
        playerStats,
        'test-campaign',
        undefined,
      );
      expect(mockHandleSavePath).toHaveBeenCalledTimes(0); // disk dc:null
      expect(mockHandleNoSavePath).toHaveBeenCalledTimes(1);
      expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1); // tail ran; result null -> gate declined
      expect(result).toBeNull();
    }
  });

  /* ---------------------------------------------------------------- */
  /*  Rider self-catch bytes (the golden UNGUARDED applyHexEffects     */
  /*  throw leg retired — its post-cast call was dead code, deleted).  */
  /* ---------------------------------------------------------------- */

  it('each rejecting tail rider self-catches with its exact console byte and the paid cast still resolves null', async () => {
    const rows = [
      [triggerPostCastRiderSaves, '[spellCast] Post-cast rider save failed:'],
      [triggerPostCastSelfHeals, '[spellCast] Post-cast self-heal failed:'],
      [triggerPostCastAllyHeals, '[spellCast] Post-cast ally-heal failed:'],
      [triggerSmiteOfProtection, '[spellCast] Smite of Protection trigger failed:'],
      [triggerInspiringSmite, '[spellCast] Inspiring Smite trigger failed:'],
      [triggerPrimalCompanionSpellShare, '[spellCast] Primal companion spell share failed:'],
      [triggerSpellThief, '[spellCast] Spell Thief failed:'],
      [triggerWildMagicSurge, '[spellCast] Wild Magic Surge trigger failed:'],
      [triggerBewitchingMagic, '[spellCast] Bewitching Magic trigger failed:'],
      [triggerExpertDivination, '[spellCast] Expert Divination trigger failed:'],
      [triggerArcaneWard, '[spellCast] Arcane Ward trigger failed:'],
    ];

    const cast = () => executeSpellCast(
      { ...fireball5e },
      { targetName: 'Goblin' },
      {
        rollAttack: vi.fn(),
        rollDamage: vi.fn(),
        playerStats: makePlayerStats(),
        getTargetInfo: async () => ({ name: 'Goblin' }),
        campaignName: 'test-campaign',
      },
    );

    for (const [failing, prefix] of rows) {
      vi.clearAllMocks();
      getRuntimeValue.mockReturnValue([]);
      addEntry.mockResolvedValue(undefined);
      computeRange.mockReturnValue({});
      mockHandleSavePath.mockResolvedValue(null);
      resolveSpellDamageWithTypes.mockReturnValue({ formula: '8d6', primaryType: 'Fire' });
      for (const [mock] of rows) mock.mockResolvedValue(undefined);
      const err = new Error(`${prefix} boom`);
      failing.mockRejectedValue(err);

      const result = await cast();
      expect(result).toBeNull(); // rejections NEVER abort the paid cast
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledWith(prefix, err);
      // the block ran to completion: every other rider still fired exactly once
      // (surge awaited even on its own reject row -> caught, triggerResult null).
      for (const [mock] of rows) {
        if (mock !== failing) expect(mock).toHaveBeenCalledTimes(1);
      }
      expect(endSanctuary).toHaveBeenCalledTimes(0);
    }
  });
});
