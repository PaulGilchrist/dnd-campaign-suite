// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  EARLY-MODAL CHAIN LANE — index.js :955-:977 dispatch/consume      */
/*                                                                     */
/*  Unit under test: executeSpellCast's early-trigger chain (          */
/*  index.js:954-1001) for the modal/popup names ONLY — the arms,     */
/*  their exact dispatch envelopes, and the :1002-:1008 consumption    */
/*  shape. earlyReturns-generic.test.js (#1470) owns :984-:990 REAL    */
/*  generic consumption + the :1002-:1008 bypass census; its           */
/*  ownership map cites this lane for the per-arm envelopes + per-arm  */
/*  post-cast-block-once, and spellCastService.special.test.js cites   */
/*  it as the MOCKED-producer hub face ("MOCKS the producer ... pins   */
/*  only the hub dispatch envelope + consumption").                    */
/*                                                                     */
/*  REAL-vs-mock producer split (de-mock per #1350/#1470; producers    */
/*  whose exact payload bytes another lane already pins stay MOCKED    */
/*  here so this lane can own the hub dispatch tuple + consumption):   */
/*   - handlePowerWordHeal/Kill   MOCKED — REAL producer bytes owned   */
/*     by modalSpells.powerWordSpread.test.js (#CLA-392).              */
/*   - handleMassSuggestion       MOCKED — REAL producer bytes owned   */
/*     by modalSpells.massSuggestion-pay-at-confirm.test.js (#1386). */
/*   - handleHypnoticPatternEarly MOCKED — spellCastService.special    */
/*     lane runs the REAL producer (exact payload bytes, innate-       */
/*     sorcery +1, riders-never) and defers the hub face here —        */
/*     reconciled: this lane pins the :959 dispatch envelope +         */
/*     consumption + intercept order, NOT payload internals.           */
/*   - handleColorSpray          MOCKED — REAL producer bytes owned   */
/*     by modalSpells.colorSpray.test.js (S291). This lane pins the   */
/*     S292 hub wire: the 5e row REACHES the producer leg and is      */
/*     consumed there (the noSavePath no-op is RETIRED), NOT payload  */
/*     internals.                                                      */
/*   - handleCalmEmotions / handleConfusionEarly / handleShapechange / */
/*     handleSleep  REAL — no sibling lane executes these producers;   */
/*     their external edges (shapechangeHandler.handle, confusion-     */
/*     Service.triggerConfusion) are the mock boundaries, owned by     */
/*     shapechangeHandler.test.js / confusionService.test.js.          */
/*                                                                     */
/*  :966 Confusion arm (fix#121(d), #1458; was the Promise-shape double-unwrap quirk): */
/*  handleConfusionEarly returns { handled: true, result: <async-IIFE Promise> }        */
/*  (modalSpells.js:153-164); the RETIRED arm read r.result?.result — a Promise has no   */
/*  .result, so the read was undefined EVERY time and the IIFE ran detached/untracked.   */
/*  The arm is now ASYNC: it awaits the Promise (effect lands before the lane resolves)  */
/*  and console.errors loudly on rejection (fix#116 await family + fix#9 loud-fail       */
/*  family). Swallow contract preserved: :1002 consumes { value: undefined } and         */
/*  executeSpellCast resolves undefined. triggerConfusion fires with the exact wrapped   */
/*  tuple — now tracked, never floating. Post-cast riders run once via the fix#121(a)    */
/*  merge.                                                                              */
/*                                                                     */
/*  Intercept-before-generic proof (#1463 dead-span contrast): the     */
/*  disk rows for Mass Suggestion/Hypnotic Pattern/Sleep carry          */
/*  automation.type with no effects.fail/success and are NOT in         */
/*  SERVICE_HANDLED_SPELLS (triggerSpells.js:42-65) — absent a :957/   */
/*  :959/:977 intercept they would be hijacked at :984. Every consumed  */
/*  row pins handleGenericAutomation + executeHandler never called, and  */
/*  fix#121(a): consumed casts run the post-cast rider block exactly     */
/*  once through the :1008 merge (#1455 bypass retired).                 */
/*  Case-gate split (#1457 trail): early-arm gates lowercase            */
/*  (modalSpells.js:46/74/100/127/154/167) while the disk lookup is     */
/*  EXACT-case (index.js:222) — pinned on the calm arm.                  */
/*  NO-CLOCK: every modal here persists until answered; nothing         */
/*  auto-dismisses, no timers exist or are asserted-on.                 */
/*  Fixtures are REAL disk rows (5e + 2024 PWH), fetch stubbed to the   */
/*  same JSON (#1455/57/58/63/64/68 fabricated-shape ban); the one      */
/*  uppercase Calm-Emotions probe is a deliberate case-variant edge     */
/*  fixture, not a fabricated disk shape. Campaign 'test-campaign'.     */
/*  The chain continues past the modal legs with the generic arm        */
/*  (:984-:990, owned by earlyReturns-generic.test.js) and the LANE GZ  */
/*  zone/buff arms (:998-:1000, owned by execution.laneGz.test.js) —    */
/*  out of scope here; every modal leg consumes before both.            */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  Mocks — all dependencies of execution/index.js except the four   */
/*  REAL early producers of ./modalSpells.js (partial mock below).   */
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

vi.mock('../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

vi.mock('../../../core/spellDamageUtils.js', () => ({
  // REAL disk modal rows are damage-less — the mock must not fabricate a
  // formula (#1468). The early chain runs before the no-damage branch.
  resolveSpellDamageWithTypes: vi.fn(() => ({ formula: null, primaryType: null })),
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

// Boundary of the REAL shapechange producer; internals owned by
// automation/handlers/spells/shapechangeHandler.test.js (#1440 real-promise).
vi.mock('../../../../automation/handlers/spells/shapechangeHandler.js', () => ({
  handle: vi.fn(() => Promise.resolve(null)),
}));

// PARTIAL mock: the four producers no sibling lane runs stay REAL; the
// five whose exact bytes are pinned elsewhere stay mocked (header map).
vi.mock('./modalSpells.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    handlePowerWordHeal: vi.fn(async () => ({ handled: false })),
    handlePowerWordKill: vi.fn(async () => ({ handled: false })),
    handleMassSuggestion: vi.fn(() => ({ handled: false })),
    handleHypnoticPatternEarly: vi.fn(() => ({ handled: false })),
    handleColorSpray: vi.fn(() => ({ handled: false })),
  };
});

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
/*  Mock references (identity-pinned)                                */
/* ------------------------------------------------------------------ */

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { executeHandler } = await import('../../../../automation/index.js');
const { triggerConfusion } = await import('../../../features/confusionService.js');
const { handle: shapechangeHandle } = await import('../../../../automation/handlers/spells/shapechangeHandler.js');
const { handleSavePath } = await import('./savePath.js');
const { handleNoSavePath } = await import('./noSavePath.js');
const {
  handlePowerWordHeal: mockPwh,
  handlePowerWordKill: mockPwk,
  handleMassSuggestion: mockMassSuggestion,
  handleHypnoticPatternEarly: mockHypnoticEarly,
  handleColorSpray: mockColorSpray,
} = await import('./modalSpells.js');
const { handleGenericAutomation: mockGeneric } = await import('./triggerSpells.js');
const {
  triggerWildMagicSurge,
} = await import('../../../features/wildMagicSurgeService.js');
const {
  triggerPostCastRiderSaves,
  triggerBewitchingMagic,
  triggerSpellThief,
  triggerSculptSpells,
} = await import('../../../../rules/spells/postCastRiderService.js');
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const { triggerPostCastSelfHeals, triggerPostCastAllyHeals } = await import('../../../../rules/spells/postCastHealService.js');
const { applyPowerWordHealToTarget, applyPowerWordKillToTarget } = await import('./helpers.js');

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk rows only (#1455/57/58 fabricated-shape ban) */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';

function diskRow(name, rules = '5e') {
  const src = rules === '2024' ? spells2024 : spells5e;
  const row = src.find((s) => s.name === name);
  if (!row) throw new Error(`disk row missing: ${name} (${rules})`);
  return row;
}

const playerStats = {
  name: 'TestWizard',
  abilities: [{ name: 'Intelligence', bonus: 5 }],
  proficiency: 4,
  spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
  automation: { passives: [] },
  hitPoints: 100,
  level: 10,
};
const playerStats2024 = { ...playerStats, rules: '2024' };

const getTargetInfo = vi.fn(async () => ({ name: 'Goblin' }));
const rollAttack = vi.fn();
const rollDamage = vi.fn();
const characters = [{ name: 'Goblin' }];

function makeOpts(extra = {}) {
  return {
    rollAttack,
    rollDamage,
    playerStats,
    getTargetInfo,
    campaignName: CAMPAIGN,
    mapName: 'grid-1',
    characters,
    ...extra,
  };
}

// fix#121(a) (#1455): consumed early-chain casts now thread the post-cast rider
// block exactly once through the :1008 merge (surge + riderSaves + bewitching +
// thief + heal pair riders via their name gates inside the mocked service). The
// damage/save paths, the :984 generic arm and the healing-word fire remain
// unreachable — the cast was consumed at :1002. Self/ally heal riders fire once
// at :757/:762 unless the producer flagged healRidersRun (:988 mass-heal types
// — none here).
function expectNoPostCastOrPaths() {
  expect(handleSavePath).not.toHaveBeenCalled();
  expect(handleNoSavePath).not.toHaveBeenCalled();
  expect(mockGeneric).not.toHaveBeenCalled();
  expect(executeHandler).not.toHaveBeenCalled();
  expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);
  expect(triggerPostCastRiderSaves).toHaveBeenCalledTimes(1);
  expect(triggerBewitchingMagic).toHaveBeenCalledTimes(1);
  expect(triggerSpellThief).toHaveBeenCalledTimes(1);
  expect(triggerSculptSpells).not.toHaveBeenCalled();
  expect(triggerHealingWord).not.toHaveBeenCalled();
  expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1);
  expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1);
  expect(rollAttack).not.toHaveBeenCalled();
  expect(rollDamage).not.toHaveBeenCalled();
}

/* ------------------------------------------------------------------ */
/*  beforeEach — re-arm every mock to declined/default               */
/* ------------------------------------------------------------------ */

describe('executeSpellCast early-modal chain (:955-:977) — exact dispatch envelopes, :1002 consumption, :966 awaited-confusion arm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue([]);
    // lookupFullSpell (index.js:213) fetches the disk dataset — serve the
    // same real JSON so fullSpell stays disk-truth and no test hits the
    // network (same stub as earlyReturns-generic #1470).
    globalThis.fetch = vi.fn(async (url) => ({
      ok: true,
      json: async () => (url.includes('/2024/') ? spells2024 : spells5e),
    }));
    mockPwh.mockResolvedValue({ handled: false });
    mockPwk.mockResolvedValue({ handled: false });
    mockMassSuggestion.mockReturnValue({ handled: false });
    mockHypnoticEarly.mockReturnValue({ handled: false });
    mockColorSpray.mockReturnValue({ handled: false });
    triggerConfusion.mockResolvedValue(undefined);
    shapechangeHandle.mockResolvedValue(null);
  });

  /* ---------------------------------------------------------------- */
  /*  :955/:956 — Power Word Heal/Kill. The REAL producers return   */
  /*  { handled: true } with NO result key (modalSpells.js:24/:40 — */
  /*  bytes pinned REAL by powerWordSpread.test.js), so passThrough */
  /*  yields { value: undefined } and the cast resolves undefined.  */
  /*  Mock arms return the producers' exact bytes — no fabricated   */
  /*  result payloads.                                              */
  /* ---------------------------------------------------------------- */

  it('consumes Power Word Heal/Power Word Kill at :955/:956 — exact inject-helper tuple, resolves undefined (no result key exists), later arms and riders never run', async () => {
    for (const row of [
      // :956 hit — the :955 heal arm ran first and DECLINED
      { name: 'Power Word Kill', rules: '5e', mock: mockPwk, earlierDeclined: mockPwh },
      // :955 hit — the :956 kill arm never runs at all
      { name: 'Power Word Heal', rules: '2024', mock: mockPwh, laterNever: mockPwk },
    ]) {
      vi.clearAllMocks();
      const envelope = diskRow(row.name, row.rules);
      const apply = row.rules === '2024' ? applyPowerWordHealToTarget : applyPowerWordKillToTarget;
      const ctx = { slotLevel: 9 };
      row.mock.mockResolvedValue({ handled: true }); // exact producer shape

      const result = await executeSpellCast(envelope, ctx, makeOpts({
        playerStats: row.rules === '2024' ? playerStats2024 : playerStats,
      }));

      expect(result).toBeUndefined(); // :1002 consumption of absent result
      expect(row.mock).toHaveBeenCalledTimes(1);
      const arg = row.mock.mock.calls[0][0];
      expect(arg).toEqual({
        spell: envelope,
        metaCtx: { ...ctx, metamagicHeighten: false }, // CLA-219 chokepoint :933
        getTargetInfo,
        playerStats: row.rules === '2024' ? playerStats2024 : playerStats,
        campaignName: CAMPAIGN,
        [row.rules === '2024' ? 'applyPowerWordHealToTarget' : 'applyPowerWordKillToTarget']: apply,
      });
      const applyKey = row.rules === '2024' ? 'applyPowerWordHealToTarget' : 'applyPowerWordKillToTarget';
      // toEqual above pins the exact defined-key set; these two pin the
      // caller-injected identities (picker + helpers.js apply helper) by ref.
      expect(arg.getTargetInfo).toBe(getTargetInfo);
      expect(arg[applyKey]).toBe(apply); // injected helper identity (:955/:956 pass the helpers from helpers.js)
      // chain stops at the hit arm; hijack-proof: :984/generic never runs (#1463 contrast)
      for (const later of [mockMassSuggestion, mockHypnoticEarly, triggerConfusion, shapechangeHandle]) {
        expect(later).not.toHaveBeenCalled();
      }
      if (row.laterNever) expect(row.laterNever).not.toHaveBeenCalled(); // hit at :955
      if (row.earlierDeclined) {
        // :955 ran BEFORE :956 caught it — exact declined arm order proof
        expect(row.earlierDeclined).toHaveBeenCalledTimes(1);
        expect(row.earlierDeclined.mock.invocationCallOrder[0]).toBeLessThan(row.mock.mock.invocationCallOrder[0]);
      }
      expectNoPostCastOrPaths();
    }
  });

  /* ---------------------------------------------------------------- */
  /*  :957 — Mass Suggestion (producer MOCKED; payload bytes owned   */
  /*  by pay-at-confirm lane #1386). Positional dispatch tuple.     */
  /* ---------------------------------------------------------------- */

  it('intercepts Mass Suggestion at :957 with its positional tuple before the :984 generic hijack and passes the popup envelope through untouched', async () => {
    const envelope = diskRow('Mass Suggestion');
    const popup = {
      type: 'modal',
      modalName: 'massSuggestion',
      payload: { saveType: 'WIS', saveDc: 17, deferSlotPayment: false },
    };
    mockMassSuggestion.mockReturnValue({ handled: true, result: { automationPopup: popup } });

    const result = await executeSpellCast(envelope, { slotLevel: 6 }, makeOpts());

    expect(result).toEqual({ automationPopup: popup });
    expect(result.automationPopup).toBe(popup); // byte-untouched pass-through identity (:91 passThrough)
    // POSITIONAL arity-5 — not an object envelope (index.js:957); the
    // toHaveBeenCalledWith tuple pins arity + values in one assertion.
    // #34(ii): the 5th arg is the hub's characters roster (the handleSleep
    // idiom) — same-reference transport into the modal payload.
    expect(mockMassSuggestion).toHaveBeenCalledWith(envelope, 17, playerStats, CAMPAIGN, characters);
    // arms before ran-declined, arms after never ran
    expect(mockPwh).toHaveBeenCalledTimes(1);
    expect(mockPwk).toHaveBeenCalledTimes(1);
    expect(mockHypnoticEarly).not.toHaveBeenCalled();
    expect(triggerConfusion).not.toHaveBeenCalled();
    expect(shapechangeHandle).not.toHaveBeenCalled();
    expectNoPostCastOrPaths();
  });

  /* ---------------------------------------------------------------- */
  /*  :958 — Calm Emotions. REAL producer (sole hub face): exact     */
  /*  disk-shaped payload bytes at the hub + lowercase gate vs       */
  /*  exact-case disk lookup (#1457 trail, gate :74 vs lookup :222). */
  /* ---------------------------------------------------------------- */

  it('opens the exact Calm Emotions modal from the REAL producer via :958 and still opens it for an uppercase cast the exact-case disk lookup misses (lowercase gate :74 vs lookup :222)', async () => {
    const envelope = diskRow('Calm Emotions');

    const result = await executeSpellCast(envelope, { slotLevel: 2 }, makeOpts());

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'calmEmotions',
        payload: {
          action: { name: 'Calm Emotions', automation: { type: 'calm_emotions' } },
          playerStats,
          campaignName: CAMPAIGN,
          saveType: 'CHA',
          saveDc: 17,
          activeOverlay: null,
          metamagicCareful: false,
          metamagicHeighten: false, // CLA-219 coercion at :933
        },
      },
    });
    expect(result.automationPopup.payload.playerStats).toBe(playerStats);
    expect(mockHypnoticEarly).not.toHaveBeenCalled(); // :959+ never reached
    expect(triggerConfusion).not.toHaveBeenCalled();
    expectNoPostCastOrPaths();

    // Case-gate twin: 'CALM EMOTIONS' misses the EXACT-case disk lookup
    // (:226 console.errors) but the lowercase producer gate (:74) still
    // opens the same modal off the envelope — gates normalize, lookup doesn't.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.clearAllMocks();
    const upper = { name: 'CALM EMOTIONS', level: 2, casting_time: '1 action', components: ['V', 'S'], dc: { dc_type: 'cha', dc_success: 'none' } };

    const upperRes = await executeSpellCast(upper, { slotLevel: 2 }, makeOpts());

    expect(upperRes.automationPopup).toEqual({
      type: 'modal',
      modalName: 'calmEmotions',
      payload: {
        action: { name: 'Calm Emotions', automation: { type: 'calm_emotions' } },
        playerStats,
        campaignName: CAMPAIGN,
        saveType: 'CHA',
        saveDc: 17,
        activeOverlay: null,
        metamagicCareful: false,
        metamagicHeighten: false,
      },
    });
    expect(errSpy).toHaveBeenCalledWith('[spellCast] Spell not found in spells.json:', 'CALM EMOTIONS');
    errSpy.mockRestore();
  });

  /* ---------------------------------------------------------------- */
  /*  :959 — Hypnotic Pattern early (producer MOCKED per folded-     */
  /*  owner note in spellCastService.special.test.js, which pins the */
  /*  REAL bytes + #35 roster transport + innate-sorcery +1 +        */
  /*  riders-never). Face here: the hub dispatch envelope,           */
  /*  consumption, and intercept order.                              */
  /* ---------------------------------------------------------------- */

  it('dispatches Hypnotic Pattern to :959 with the exact object envelope (innateSorceryActive flag included), consumes its popup, and beats the would-be :984 automation hijack', async () => {
    const envelope = diskRow('Hypnotic Pattern');
    const ctx = { slotLevel: 3 };
    const popup = {
      type: 'modal',
      modalName: 'hypnoticPattern',
      payload: { saveType: 'WIS', saveDc: 17, activeOverlay: null },
    };
    mockHypnoticEarly.mockReturnValue({ handled: true, result: { automationPopup: popup } });

    const result = await executeSpellCast(envelope, ctx, makeOpts());

    expect(result).toEqual({ automationPopup: popup });
    expect(result.automationPopup).toBe(popup);
    expect(mockHypnoticEarly).toHaveBeenCalledTimes(1);
    const arg = mockHypnoticEarly.mock.calls[0][0];
    expect(mockHypnoticEarly.mock.calls[0].length).toBe(1); // single object envelope, not positional
    expect(arg).toEqual({
      fullSpell: { ...envelope, index: undefined }, // merged copy at :224 — disk bytes, index explicitly undefined
      spellSaveDc: 17,
      playerStats,
      campaignName: CAMPAIGN,
      metaCtx: { ...ctx, metamagicHeighten: false },
      innateSorceryActive: false, // threaded from isInnateSorceryActive (:945)
      characters, // #35 roster transport — the hub's roster rides into the producer
    });
    expect(arg.fullSpell).not.toBe(envelope); // disk merge happened at :224 (fresh object)
    expect(arg.characters).toBe(characters); // same-reference roster transport (the modal's immunity-gate input)
    // disk row carries automation.type 'hypnotic_pattern' and is NOT in
    // SERVICE_HANDLED_SPELLS — :959 intercept beats :984 (#1463 contrast)
    expect(triggerConfusion).not.toHaveBeenCalled(); // :966 not reached
    expect(shapechangeHandle).not.toHaveBeenCalled();
    expectNoPostCastOrPaths();
  });

  /* ---------------------------------------------------------------- */
  /*  :966 — Confusion early. fix#121(d): awaited-IIFE arm (detached  */
  /*  double-unwrap retired), OWNED HERE (#1470 disposition). REAL    */
  /*  producer.                                                       */
  /* ---------------------------------------------------------------- */

  it('consumes Confusion at :966 resolving UNDEFINED — fix#121(d): the arm AWAITS the awaited-IIFE Promise (detached-read retired), triggerConfusion fires once with the exact wrapped tuple, a rejection fails loudly, and the consumed cast still skips :976+save/damage lanes while riders run once post-payment', async () => {
    const envelope = diskRow('Confusion');
    const ctx = { slotLevel: 4 };

    const result = await executeSpellCast(envelope, ctx, makeOpts());

    // fix#121(d): handleConfusionEarly still returns { handled: true,
    // result: <async-IIFE Promise> } (modalSpells.js:153-164), but the hub
    // arm now AWAITS it inside runTriggerChain — the effect is TRACKED and
    // landed before the lane resolves (fix#116 family). Swallow contract
    // preserved: the consumed lane resolves undefined.
    expect(result).toBeUndefined();
    expect(triggerConfusion).toHaveBeenCalledTimes(1);
    const [sArg, mArg, pArg, cArg, mpArg] = triggerConfusion.mock.calls[0];
    expect(sArg).toBe(envelope); // arm passes `spell` (modalSpells.js:158); this AoE row skips the lookup (index.js:215-216) so fullSpell === spell
    // #1002: the folded metaCtx now ALSO carries the hub's characters roster (the
    // handleStinkingCloud :371 transport idiom) — same-reference into the service.
    expect(mArg).toEqual({ ...ctx, metamagicHeighten: false, spellSaveDc: 17, characters });
    expect(mArg).not.toBe(ctx); // fresh wrapper ({ ...metaCtx, spellSaveDc, characters }) — purity
    expect(mArg.characters).toBe(characters); // same-reference roster transport (the immunity-gate input)
    expect(ctx.spellSaveDc).toBeUndefined();
    expect(ctx.characters).toBeUndefined(); // caller purity: the hub never stamps characters onto the caller's metaCtx
    expect(pArg).toBe(playerStats);
    expect(cArg).toBe(CAMPAIGN);
    expect(mpArg).toBe('grid-1');
    // consumed DESPITE undefined: { value: undefined } is a truthy outcome at :1002 —
    // later arms and the damage/save lanes never run; fix#121(a): the
    // post-cast rider block DOES run, exactly once, before the return.
    expect(shapechangeHandle).not.toHaveBeenCalled(); // :976 unreachable
    expectNoPostCastOrPaths();

    // loud-fail arm (fix#9 family): a rejecting triggerConfusion must console.error
    // the exact hub bytes instead of surfacing as an unhandled rejection.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('confusion-boom');
    triggerConfusion.mockRejectedValueOnce(boom);
    const rejResult = await executeSpellCast(envelope, ctx, makeOpts());
    expect(rejResult).toBeUndefined(); // consumed lane stays swallow-shaped
    expect(triggerConfusion).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenCalledWith('[spellCast] Confusion early trigger failed:', boom);
    errSpy.mockRestore();
  });

  /* ---------------------------------------------------------------- */
  /*  :976 — Shapechange. REAL producer (sole hub face); boundary     */
  /*  shapechangeHandler.handle stays mocked (internals owned by its */
  /*  own lane). Two consumption faces: popup pass-through identity    */
  /*  and null-popup — consumed at :1002 yet resolves null.           */
  /* ---------------------------------------------------------------- */

  it('routes Shapechange through :976 with the exact action tuple and forwards the awaited popup identity; a null-resolving popup still consumes the cast (:1002) and resolves null', async () => {
    const envelope = diskRow('Shapechange');
    const ctx = { slotLevel: 9 };
    const popup = { type: 'popup', payload: { type: 'shapechange_select' } };
    shapechangeHandle.mockResolvedValueOnce(popup);

    const result = await executeSpellCast(envelope, ctx, makeOpts());

    expect(result).toEqual({ automationPopup: popup });
    expect(result.automationPopup).toBe(popup); // awaited-IIFE flattening through :91/:1008
    expect(shapechangeHandle).toHaveBeenCalledTimes(1);
    const [action, pStats, cName, mName, chars] = shapechangeHandle.mock.calls[0];
    expect(shapechangeHandle.mock.calls[0].length).toBe(5);
    expect(action).toEqual({
      name: 'Shapechange',
      spell: { ...envelope, index: undefined }, // merged fullSpell at :224 (index undefined by design)
      automation: { type: 'shapechange' },
      metaCtx: { ...ctx, metamagicHeighten: false, characters }, // characters folded at modalSpells.js:172
    });
    expect(action.metaCtx.characters).toBe(characters);
    expect(pStats).toBe(playerStats);
    expect(cName).toBe(CAMPAIGN);
    expect(mName).toBe('grid-1');
    expect(chars).toBe(characters);
    // name-only gate: disk row has NO dc yet arm fires — asymmetry vs
    // :958/:959/:966/:977 which all require fullSpell.dc
    expect(mockGeneric).not.toHaveBeenCalled();
    expect(executeHandler).not.toHaveBeenCalled();

    // null-popup consume-vs-discard (#1458 canon): the arm's passThrough
    // yields { value: <Promise resolving null> }; :1002 returns it anyway —
    // the cast is CONSUMED, resolvers downstream still never run.
    vi.clearAllMocks();
    shapechangeHandle.mockResolvedValue(null);

    const nullRes = await executeSpellCast(envelope, ctx, makeOpts());

    expect(nullRes).toBeNull();
    expect(shapechangeHandle).toHaveBeenCalledTimes(1);
    expect(mockGeneric).not.toHaveBeenCalled();
    expect(executeHandler).not.toHaveBeenCalled();
    expectNoPostCastOrPaths();
  });

  /* ---------------------------------------------------------------- */
  /*  :977 — Sleep. REAL producer (sole hub face, last modal leg):    */
  /*  exact payload bytes incl. fullSpell threading + the proven     */
  /*  :955->:976 arm order via invocationCallOrder; the disk row     */
  /*  would be generic-hijacked at :984 without this intercept.     */
  /*  #1257 (S223c) migrated the pin 5e→2024: the 5e Sleep row's    */
  /*  dc+automation were a verbatim copy of the 2024 block (2014    */
  /*  PHB p.276: HP-pool model, NO save — and the copied block      */
  /*  contradicted the row's own 90-feet/1-minute/no-concentration  */
  /*  fields) and were removed markers-only. The 2024 row (dc WIS   */
  /*  — the book-true 2024 save model: save → Incapacitated →       */
  /*  repeat → Unconscious, verified vs SRD 5.2 mirrors) arms this  */
   /*  modal's SAVE face; S247 FACE 2 (owner ruling 2026-12-23) made  */
   /*  handleSleep serve BOTH faces — the 5e no-dc row now REACHES    */
   /*  the arm with the hpPool payload (pinned below; the decline is  */
   /*  RETIRED).                                                      */
  /* ---------------------------------------------------------------- */

  it('reaches the final modal arm for Sleep at :977 in exact arm order (:955-:976 all ran declined), emits the exact modal bytes with the unmerged fullSpell identity, and never reaches the generic hijack', async () => {
    const envelope = diskRow('Sleep', '2024');
    const ctx = { slotLevel: 1 };

    const result = await executeSpellCast(envelope, ctx, makeOpts({ playerStats: playerStats2024 }));

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'sleep',
        payload: {
          action: { name: 'Sleep', automation: { type: 'sleep' } },
          spell: envelope,
          playerStats: playerStats2024,
          campaignName: CAMPAIGN,
          saveType: 'WIS',
          saveDc: 17,
          characters,
          metamagicCareful: false,
          metamagicHeighten: false, // CLA-219 :933 coercion
        },
      },
    });
    // AoE disk row skips the lookup entirely (index.js:215-216) — the
    // payload's spell IS the cast envelope, same reference.
    expect(result.automationPopup.payload.spell).toBe(envelope);
    expect(result.automationPopup.payload.characters).toBe(characters);
    // the four MOCKED earlier arms ran declined in exact source order; the
    // REAL earlier producers also declined — CalmEmotions is fully real (the
    // sleep-modal result below proves it), while Confusion/Shapechange are
    // pinned not-called below via their mocked external edges.
    const order = [mockPwh, mockPwk, mockMassSuggestion, mockHypnoticEarly].map((m) => m.mock.invocationCallOrder[0]);
    expect(order).toHaveLength(4);
    expect([...order].sort((a, b) => a - b)).toEqual(order); // :955 < :956 < :957 < :959
    expect(triggerConfusion).not.toHaveBeenCalled(); // :966 producer declined by name
    expect(shapechangeHandle).not.toHaveBeenCalled(); // :976 producer declined by name
    // disk sleep row (2024 — #1257 migration): automation.type 'sleep',
    // name NOT in SERVICE_HANDLED_SPELLS (triggerSpells.js:42-65) —
    // :977 intercept beats :984 (#1463 contrast)
    expectNoPostCastOrPaths();
  });

  it('S247 FACE 2 (owner ruling 2026-12-23 — "all book written rules to be honestly implemented"): the 5e Sleep row (no dc — 2014 PHB p.276 HP-pool model, NO save; #1257 removed the fabricated save block markers-only) REACHES the sleep modal arm with the hpPool payload — the GM-adjudicated stopgap is RETIRED; no save fields ride the payload, no handler dispatch at cast time, no save path', async () => {
    const envelope = diskRow('Sleep'); // 5e default — the row carries neither face
    expect(envelope.dc).toBeUndefined();
    expect(envelope.automation).toBeUndefined();

    const result = await executeSpellCast(envelope, { slotLevel: 1 }, makeOpts());

    // The 5e HP-pool face: handleSleep's no-dc branch intercepts the row (the
    // modal arm now serves BOTH Sleep faces — 2024 save via dc, 5e HP-pool via
    // the hpPool discriminator). The modal collects the 20-foot-sphere candidates;
    // resolveSleepHpPoolSpell resolves the pool on confirm (NOT a handler dispatch
    // at cast time — the 5e row has no automation).
    expect(result?.automationPopup?.modalName).toBe('sleep');
    expect(result.automationPopup.payload.hpPool).toBe(true);
    expect(result.automationPopup.payload.saveDc).toBeUndefined();
    expect(result.automationPopup.payload.saveType).toBeUndefined();
    expect(executeHandler).not.toHaveBeenCalled();
    expect(handleSavePath).not.toHaveBeenCalled();
  });

  /* ---------------------------------------------------------------- */
  /*  S292 — Color Spray hub wire (producer MOCKED; payload bytes   */
  /*  owned by modalSpells.colorSpray.test.js, S291). The 5e row     */
  /*  (no dc — #1264 stripped the fabricated save block) now REACHES */
  /*  the handleColorSpray leg and is consumed THERE — the pre-S292 */
  /*  noSavePath no-op (#946's GM-adjudicated honest state) is      */
  /*  RETIRED. This face pins the hub dispatch tuple + consumption, */
  /*  NOT the producer's payload internals or the 2024 dc-decline   */
  /*  (producer logic — S291's lane; the 2024 save face keeps its   */
  /*  landed save-path lane).                                       */
  /* ---------------------------------------------------------------- */

  it('S292 (owner ruling 2026-12-23 — "all book written rules to be honestly implemented"): the 5e Color Spray row (no dc — 2014 PHB p.222 HP-pool model, NO save; #1264 removed the fabricated save block markers-only) REACHES the handleColorSpray producer leg and is consumed there — the pre-S292 noSavePath no-op is RETIRED; the hub tuple carries NO save fields, no generic dispatch, no save/no-save path', async () => {
    const envelope = diskRow('Color Spray'); // 5e default — the row carries neither face
    expect(envelope.dc).toBeUndefined();
    expect(envelope.automation).toBeUndefined();
    const popup = {
      type: 'modal',
      modalName: 'colorSpray',
      payload: { action: { name: 'Color Spray' } },
    };
    mockColorSpray.mockReturnValue({ handled: true, result: { automationPopup: popup } });

    const result = await executeSpellCast(envelope, { slotLevel: 1 }, makeOpts());

    // The hub consumed the cast at the Color Spray leg: the popup envelope
    // passes through untouched (byte-identity, passThrough).
    expect(result).toEqual({ automationPopup: popup });
    expect(result.automationPopup).toBe(popup);
    // The hub dispatch tuple: ONE object envelope { fullSpell, playerStats,
    // campaignName } — no spellSaveDc/metaCtx/characters ride the 5e face
    // (5e Color Spray has no save; ColorSprayModal is single-face). The AoE
    // row skips the disk lookup (index.js:326-327) — fullSpell IS the cast
    // envelope (same reference), the Sleep-pin identity law above.
    expect(mockColorSpray).toHaveBeenCalledTimes(1);
    expect(mockColorSpray.mock.calls[0].length).toBe(1); // single object envelope, not positional
    expect(mockColorSpray.mock.calls[0][0].fullSpell).toBe(envelope);
    expect(mockColorSpray.mock.calls[0][0].playerStats).toBe(playerStats);
    expect(mockColorSpray.mock.calls[0][0].campaignName).toBe(CAMPAIGN);
    expect(Object.keys(mockColorSpray.mock.calls[0][0]).sort()).toEqual(['campaignName', 'fullSpell', 'playerStats']);
    // Every arm BEFORE the Color Spray leg ran-declined: the four MOCKED
    // producers called (declined), the REAL ones declined by name — their
    // external edges pinned not-called.
    expect(mockPwh).toHaveBeenCalledTimes(1);
    expect(mockPwk).toHaveBeenCalledTimes(1);
    expect(mockMassSuggestion).toHaveBeenCalledTimes(1);
    expect(mockHypnoticEarly).toHaveBeenCalledTimes(1);
    expect(triggerConfusion).not.toHaveBeenCalled();
    expect(shapechangeHandle).not.toHaveBeenCalled();
    // Consumed at the leg — the generic arm and BOTH save/no-save paths
    // never ran (the noSavePath no-op is unreachable from this row), and
    // the post-cast rider block ran exactly once (:1008 merge).
    expectNoPostCastOrPaths();
  });
});
