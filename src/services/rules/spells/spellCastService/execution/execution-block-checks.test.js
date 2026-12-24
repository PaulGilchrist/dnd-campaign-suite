// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  HUB block-check integration lane (execution/index.js)              */
/*                                                                     */
/*  runCastBlockChecks (:892-917) REAL gate order:                     */
/*   1. checkBlockedBySpellcastingBuff(spell, playerStats, campaign)  */
/*      — short-circuits BEFORE getTargetInfo resolves (:893-894).    */
/*   1b. gateForcecageTeleportAttempt(spell, playerStats, campaign)   */
/*      (W19=A :896-903) — after buff, before target resolve/globe.   */
/*   2. globeTargetName = (await getTargetInfo())?.name || null (:905) */
/*   3. blockers array, first truthy returns (:907-915):              */
/*      a. checkGlobeOfInvulnerability(spell, target, stats, camp)    */
/*      b. checkForcecageBlocked(spell, target, stats, camp)          */
/*      c. checkAntimagicField(spell, stats, target, camp) (:113-136) */
/*         — INLINE in index.js (not a blockChecks export), so its    */
/*         hub payload/log bytes are owned HERE.                      */
/*   4. null -> executeSpellCast continues (:921-922); refusal bubbles */
/*      the gate object IDENTICAL.                                    */
/*                                                                     */
/*  Boundary reconciliation (do not duplicate):                       */
/*   - blockChecks.test.js: module-direct gate internals (globe/      */
/*     forcecage/buff payload bytes, barrier order).                  */
/*   - forcecageHandler.teleport-gate.test.js: teleport-gate internals.*/
/*   - blockChecks.protection-cues.test.js: picker-warning mirrors    */
/*     (getWardEffectKeys/getCastBlockReason) — never log, never hub. */
/*   - execution-early-resolutions.test.js: silence-gate exit bytes.  */
/*   - HERE: gates MOCKED to pin hub->gate invocation tuples, exact   */
/*     invocationCallOrder, three-state short-circuit (block / pass / */
/*     never-reached), identical-object bubbling, and the inline      */
/*     antimagic caster/target/precedence bytes (:113-136).           */
/*                                                                     */
/*  Kill matrix: gate reordered, short-circuit skipped, refusal        */
/*  swallowed or cloned (identity), gate tuple wrong, wrong-arity      */
/*  store read, target branch firing with null target, caster/target   */
/*  precedence flipped, continuation halting at the block return.     */
/*  No clocks: all gates instantaneous; stored durations owned         */
/*  elsewhere.                                                         */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — every hub import (index.js:1-40) stubbed so no real        */
/*  service or disk lane loads; castingTimeUtils stays REAL (pure).    */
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

// index.js:6 imports this DIRECT edge (barrel mock does not cover it).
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

vi.mock('../../../features/inspiringSmiteService.js'
  , () => ({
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

// index.js:20 direct edge — never reached on any block/refusal row.
vi.mock('../../../../automation/handlers/class-warlock/psychicSpellsHandler.js', () => ({
  getPsychicSpellsConfig: vi.fn(() => null),
}));

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(() => ({ formula: '1d8', primaryType: 'Fire' })),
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

// W19=A (owner ruling 2026-11-30): index.js:28 direct edge — the teleport-attempt
// gate's internals are owned by forcecageHandler.teleport-gate.test.js; the hub
// call is mocked here so every pre-W19 block-lane byte (store-read census, gate
// order, refusal bubbling) stays pinned, plus the gate's own position pin below.
vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(() => Promise.resolve(null)),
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
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

/* ------------------------------------------------------------------ */
/*  Mock references                                                    */
/* ------------------------------------------------------------------ */

const { getRuntimeValue, setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { getSilenceSource, isCreatureInSilenceZone } = await import('../../../features/silenceService.js');
const { endFriendsOnHostileAction } = await import('../../../features/friendsService.js');
const { endInvisibilityOnHostileAction } = await import('../../../features/invisibilityService.js');
const { checkBlockedBySpellcastingBuff: mockBuffGate, checkGlobeOfInvulnerability: mockGlobeGate, checkForcecageBlocked: mockForcecageGate } = await import('./blockChecks.js');
const { gateForcecageTeleportAttempt: mockTeleportGate } = await import('../../../../automation/handlers/spells/forcecageHandler.js');

/* ------------------------------------------------------------------ */
/*  Test-data factories (lightweight payloads matching REAL hub       */
/*  field reads: te.effect/te.target per                       */
/*  src/services/combat/conditions/targetEffectDefinitions.js:636)   */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    school: 'Evocation',
    casting_time: '1 action',
    components: ['V', 'S'],
    range: '150 feet',
    damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '8d6' } },
    dc: { dc_type: 'dex', dc_success: 'half' },
    ...overrides,
  };
}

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

function makeOpts(playerStats = makePlayerStats()) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin' })),
    campaignName: CAMPAIGN,
  };
}

const orderOf = (fn) => fn.mock.invocationCallOrder[0];

/* ------------------------------------------------------------------ */
/*  beforeEach — reset EVERY gate to explicit pass-through so no       */
/*  mockResolvedValue leaks across rows (vi.clearAllMocks keeps        */
/*  implementations).                                                    */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — hub block-gate integration (runCastBlockChecks, index.js:892-922)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBuffGate.mockResolvedValue(null);
    mockTeleportGate.mockResolvedValue(null);
    mockGlobeGate.mockResolvedValue(null);
    mockForcecageGate.mockResolvedValue(null);
    getRuntimeValue.mockReturnValue([]);
    getSilenceSource.mockReturnValue(null);
    isCreatureInSilenceZone.mockReturnValue(false);
  });

  /* Gate 1 first: buff refusal bubbles identical, nothing after runs. */
  it('returns the buff-gate refusal object untouched and never resolves the target, reads the antimagic store, checks silence, logs or rolls', async () => {
    const spell = makeSpell();
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    const blockResult = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Wild Shape', description: 'Fireball cannot be cast while TestWizard is under Wild Shape — no Spellcasting is allowed.' } } };
    mockBuffGate.mockResolvedValue(blockResult);

    const result = await executeSpellCast(spell, {}, opts);

    expect(result).toBe(blockResult);
    expect(mockBuffGate).toHaveBeenCalledTimes(1);
    expect(mockBuffGate).toHaveBeenCalledWith(spell, playerStats, CAMPAIGN);
    expect(opts.getTargetInfo).not.toHaveBeenCalled();
    // W19=A: the teleport-attempt gate sits between buff and globe — the buff
    // refusal short-circuits before it is ever consulted.
    expect(mockTeleportGate).not.toHaveBeenCalled();
    expect(mockGlobeGate).not.toHaveBeenCalled();
    expect(mockForcecageGate).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(getSilenceSource).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  /* Barriers lane (subsumes the old globe-row + forcecage-row pair): the
     W19=A teleport gate sits between the buff short-circuit and target
     resolution; both barrier gates receive the resolved target name; a
     forcecage refusal bubbles identical and short-circuits the inline
     antimagic gate — its store read never happens. The globe tuple and the
     globe<forcecage order are pinned by the prefix this refusal walks. */
  it('refuses at the forcecage gate: prefix order buff → teleport → target → globe → forcecage, both barriers get the resolved target name, and the antimagic store is never read', async () => {
    const spell = makeSpell();
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    const blockResult = { automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Forcecage', description: 'Fireball is blocked' } } };
    mockForcecageGate.mockResolvedValue(blockResult);

    const result = await executeSpellCast(spell, {}, opts);

    // Refusal bubbles IDENTICAL — no clone, no wrap.
    expect(result).toBe(blockResult);
    // W19=A hub position pin: the teleport gate runs after the buff
    // short-circuit and BEFORE target resolution — a won teleport save must
    // reach the barrier check with the cage te already removed.
    expect(orderOf(mockBuffGate)).toBeLessThan(orderOf(mockTeleportGate));
    expect(orderOf(mockTeleportGate)).toBeLessThan(orderOf(opts.getTargetInfo));
    expect(mockTeleportGate).toHaveBeenCalledWith(spell, playerStats, CAMPAIGN);
    // Target resolved exactly once; both barrier gates receive it.
    expect(opts.getTargetInfo).toHaveBeenCalledTimes(1);
    expect(mockGlobeGate).toHaveBeenCalledTimes(1);
    expect(mockGlobeGate).toHaveBeenCalledWith(spell, 'Goblin', playerStats, CAMPAIGN);
    expect(mockForcecageGate).toHaveBeenCalledTimes(1);
    expect(mockForcecageGate).toHaveBeenCalledWith(spell, 'Goblin', playerStats, CAMPAIGN);
    expect(orderOf(mockGlobeGate)).toBeLessThan(orderOf(mockForcecageGate));
    // The blockers loop short-circuits at forcecage: the inline antimagic
    // gate never ran, so the campaign store was never read.
    expect(getRuntimeValue).not.toHaveBeenCalled();
    // And nothing past the block phase ran: no silence lookup, no logs, no
    // side effects, no dice.
    expect(getSilenceSource).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  /* Inline antimagic hub bytes (index.js:113-136): the gate is INLINE in
     index.js (not a blockChecks export), so its popup/log bytes, single
     store read, caster/target precedence, and third-gate position are
     owned HERE. Three arms: caster branch, target branch (a non-matching
     store row is ignored), and caster precedence over a same-store target
     match listed FIRST (precedence is not array order). */
  const amfPopup = (description) => ({
    automationPopup: { type: 'popup', payload: { type: 'automation_info', name: 'Antimagic Field', description } },
  });

  it.each([
    {
      label: 'caster branch',
      rows: [{ effect: 'antimagic_field', target: 'TestWizard', source: 'Sorcerer' }],
      popup: 'Fireball is blocked by Antimagic Field affecting TestWizard.',
      log: 'Fireball blocked — caster is within Antimagic Field.',
    },
    {
      label: 'target branch (a non-matching store row is ignored)',
      rows: [
        { effect: 'antimagic_field', target: 'Nobody', source: 'Druid' },
        { effect: 'antimagic_field', target: 'Goblin', source: 'Cleric' },
      ],
      popup: 'Fireball is blocked by Antimagic Field protecting Goblin.',
      log: 'Fireball blocked — Goblin is within Antimagic Field.',
    },
    {
      label: 'caster precedence over a same-store target match',
      rows: [
        { effect: 'antimagic_field', target: 'Goblin', source: 'Cleric' },
        { effect: 'antimagic_field', target: 'TestWizard', source: 'Sorcerer' },
      ],
      popup: 'Fireball is blocked by Antimagic Field affecting TestWizard.',
      log: 'Fireball blocked — caster is within Antimagic Field.',
    },
  ])('antimagic inline gate: $label — exact popup and refusal log bytes, one campaign store read, third-gate position', async ({ rows, popup, log }) => {
    const spell = makeSpell();
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects' ? rows : []));

    const result = await executeSpellCast(spell, {}, opts);

    expect(result).toEqual(amfPopup(popup));
    // The campaign store is read exactly once — the (campaign, targetEffects) pair.
    expect(getRuntimeValue.mock.calls).toEqual([['campaign', 'targetEffects']]);
    // One refusal log, attributed to the CASTER even on the target branch.
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [logCampaign, entry] = addEntry.mock.calls[0];
    expect(logCampaign).toBe(CAMPAIGN);
    expect(typeof entry.timestamp).toBe('number');
    expect({ ...entry, timestamp: undefined }).toEqual({
      type: 'automation',
      creatureName: 'TestWizard',
      name: 'Antimagic Field',
      description: log,
      timestamp: undefined,
    });
    // Third-gate position: both barrier gates passed (null) before the AMF log.
    expect(mockGlobeGate).toHaveBeenCalledTimes(1);
    expect(mockForcecageGate).toHaveBeenCalledTimes(1);
    expect(orderOf(mockForcecageGate)).toBeLessThan(orderOf(addEntry));
    // Nothing past the block phase ran.
    expect(getSilenceSource).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  /* Three-state "pass": all gates null -> hub continues and exits at the */
  /* silence gate (:935), proving null is not a block (:922).             */
  it('continues past four passing block gates and exits at the Silence gate before the cast log, hostile side effects, trigger chain or dice', async () => {
    const spell = makeSpell();
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') {
        return [{ effect: 'faerie_fire', target: 'Goblin', source: 'Druid' }];
      }
      return [];
    });
    getSilenceSource.mockReturnValue('SilenceCaster');
    isCreatureInSilenceZone.mockReturnValue(true);

    const result = await executeSpellCast(spell, {}, opts);

    // Exited via the Silence gate — payload bytes owned by
    // execution-early-resolutions.test.js (SILENCE_POPUP); only identity of
    // the exit point pinned here.
    expect(result.automationPopup.type).toBe('popup');
    expect(result.automationPopup.payload.name).toBe('Silence');
    // Full hub gate order: buff -> getTargetInfo -> globe -> forcecage ->
    // antimagic store read -> silence lookup. (S287: the magical-ambush read
    // is GONE from this census — the resolver gates its reads on the
    // magical_ambush passive, and this caster carries none.)
    expect(orderOf(mockBuffGate)).toBeLessThan(orderOf(opts.getTargetInfo));
    expect(orderOf(opts.getTargetInfo)).toBeLessThan(orderOf(mockGlobeGate));
    expect(orderOf(mockGlobeGate)).toBeLessThan(orderOf(mockForcecageGate));
    expect(getRuntimeValue.mock.calls).toEqual([
      ['campaign', 'targetEffects'],
    ]);
    expect(getSilenceSource).toHaveBeenCalledTimes(1);
    expect(orderOf(mockForcecageGate)).toBeLessThan(orderOf(getSilenceSource));
    // Only the silence gate's own refusal log fired (:181 — payload bytes
    // owned by execution-early-resolutions.test.js); nothing past the
    // silence return (:936) ran: no cast log (:951), no side effects, no
    // chain, no dice.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
    expect(addEntry.mock.calls[0][1].name).toBe('Silence');
    expect(addEntry.mock.calls[0][1].creatureName).toBe('TestWizard');
    expect(endFriendsOnHostileAction).not.toHaveBeenCalled();
    expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  /* ------------------------------------------------------------------ */
  /*  S300 (owner ruling B, 2026-12-23 — the S286 fork): Antimagic Field  */
  /*  suppresses "Spells and other MAGICAL effects" ONLY. A feature attack */
  /*  is NOT a spell (category law S243/#1275); whether the field reaches  */
  /*  it is decided by the DATA-DRIVEN magical label threaded on the       */
  /*  envelope (`_featureMagical`, from the feature's automation.magical). */
  /*  The gate consults it ONLY when a field is in play. Parity is pinned  */
  /*  in BOTH directions (magical blocked / non-magical passes), plus the  */
  /*  validate-first honest refusal (no valid label + field) and the inert */
  /*  label face (no valid label + NO field → the consult never runs).     */
  /* ------------------------------------------------------------------ */

  // The census's only disk resident: Wrath of the Sea (2024 Circle of the
  // Sea), labelled automation.magical:false — a NON-magical feature attack.
  // The hub-level envelope here is the production lane shape plus the fields
  // the early-exit pins read (components for the Silence gate); the AMF gate
  // itself reads only name / _isFeatureAttack / _featureMagical.
  const AMF_ON_CASTER = [{ effect: 'antimagic_field', target: 'TestWizard', source: 'Sorcerer' }];
  const amfOnTargetRows = [{ effect: 'antimagic_field', target: 'Goblin', source: 'Cleric' }];

  function makeFeatureAttack(overrides = {}) {
    return makeSpell({ name: 'Wrath of the Sea', level: 0, _isFeatureAttack: true, ...overrides });
  }

  const amfLogs = () => addEntry.mock.calls.filter(([, e]) => e.name === 'Antimagic Field');

  it('S300 parity (caster branch): a MAGICAL feature attack IS blocked by AMF — exact name-neutral popup/log bytes, one store read, nothing past the block phase', async () => {
    const spell = makeFeatureAttack({ _featureMagical: true });
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects' ? AMF_ON_CASTER : []));

    const result = await executeSpellCast(spell, {}, opts);

    // The magical feature attack is blocked exactly as a spell is — the
    // name-neutral popup/log bytes are UNCHANGED (S286 census: the text was
    // already name-neutral; the defect was the block decision, now corrected).
    expect(result).toEqual(amfPopup('Wrath of the Sea is blocked by Antimagic Field affecting TestWizard.'));
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
    const [, entry] = addEntry.mock.calls[0];
    expect({ ...entry, timestamp: undefined }).toEqual({
      type: 'automation',
      creatureName: 'TestWizard',
      name: 'Antimagic Field',
      description: 'Wrath of the Sea blocked — caster is within Antimagic Field.',
      timestamp: undefined,
    });
    expect(getRuntimeValue.mock.calls).toEqual([['campaign', 'targetEffects']]);
    // Nothing past the block phase ran.
    expect(getSilenceSource).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  it('S300 parity (caster branch): a NON-magical feature attack is NOT blocked by AMF — it passes through unblocked (THE FIX; the pre-fix gate swallowed it)', async () => {
    const spell = makeFeatureAttack({ _featureMagical: false });
    const playerStats = makePlayerStats();
    const opts = makeOpts(playerStats);
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects' ? AMF_ON_CASTER : []));
    // Exit the cast at the Silence gate so the pin proves the AMF gate returned
    // null (the cast PROCEEDED past it) without depending on the full
    // post-block machinery.
    getSilenceSource.mockReturnValue('SilenceCaster');
    isCreatureInSilenceZone.mockReturnValue(true);

    const result = await executeSpellCast(spell, {}, opts);

    // The AMF gate did NOT block: the cast proceeded and exited at the Silence
    // gate. No AMF popup, no AMF log — name-neutral (nothing honest to
    // disclose about a field that does not reach a non-magical effect).
    expect(result.automationPopup.payload.name).toBe('Silence');
    expect(amfLogs()).toHaveLength(0);
  });

  it('S300 parity (target branch): a magical feature attack IS blocked protecting the target; a non-magical one passes', async () => {
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects' ? amfOnTargetRows : []));

    // magical → blocked on the target branch (exact popup bytes).
    const magical = makeFeatureAttack({ _featureMagical: true });
    const rMagical = await executeSpellCast(magical, {}, makeOpts());
    expect(rMagical).toEqual(amfPopup('Wrath of the Sea is blocked by Antimagic Field protecting Goblin.'));
    expect(amfLogs()).toHaveLength(1);

    // non-magical → passes (exits at the Silence gate, no AMF log).
    addEntry.mockClear();
    getSilenceSource.mockReturnValue('SilenceCaster');
    isCreatureInSilenceZone.mockReturnValue(true);
    const nonMagical = makeFeatureAttack({ _featureMagical: false });
    const rNon = await executeSpellCast(nonMagical, {}, makeOpts());
    expect(rNon.automationPopup.payload.name).toBe('Silence');
    expect(amfLogs()).toHaveLength(0);
  });

  it('S300 validate-first: a feature attack with NO valid magical classification + a field in play refuses LOUDLY + honestly (true-reason popup, never a fabricated magical verdict)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const spell = makeFeatureAttack(); // no _featureMagical — the defect
      const playerStats = makePlayerStats();
      const opts = makeOpts(playerStats);
      getRuntimeValue.mockImplementation((key, prop) =>
        (key === 'campaign' && prop === 'targetEffects' ? AMF_ON_CASTER : []));

      const result = await executeSpellCast(spell, {}, opts);

      // LOUD: console.error names the defect.
      expect(errorSpy.mock.calls.some(c => String(c[0]).includes('no valid magical classification'))).toBe(true);
      // HONEST refusal: the popup states the TRUE reason (a data defect), never
      // a fabricated magical verdict — no "blocked by Antimagic Field" claim.
      expect(result.automationPopup.payload.name).toBe('Antimagic Field');
      expect(result.automationPopup.payload.description).toContain('cannot be consulted');
      expect(result.automationPopup.payload.description).toContain('no valid magical classification');
      expect(result.automationPopup.payload.description).not.toContain('is blocked by Antimagic Field');
      // The refusal is logged (every automation logs), stating the true reason.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry.mock.calls[0][1].description).toContain('cannot be consulted');
      // Nothing past the block phase ran.
      expect(getSilenceSource).not.toHaveBeenCalled();
      expect(opts.rollAttack).not.toHaveBeenCalled();
      expect(opts.rollDamage).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('S300 inert label: a feature attack with NO valid magical classification passes when NO field is in play (the consult is gated — the magical question never arises)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const spell = makeFeatureAttack(); // no _featureMagical — but no AMF either
      const playerStats = makePlayerStats();
      const opts = makeOpts(playerStats);
      getRuntimeValue.mockReturnValue([]); // no active effects
      getSilenceSource.mockReturnValue('SilenceCaster');
      isCreatureInSilenceZone.mockReturnValue(true);

      const result = await executeSpellCast(spell, {}, opts);

      // No field in play → the consult never runs → the missing label is inert
      // (NOT a refusal, NOT a console.error). The cast exits at the Silence gate.
      expect(result.automationPopup.payload.name).toBe('Silence');
      expect(errorSpy.mock.calls.some(c => String(c[0]).includes('no valid magical classification'))).toBe(false);
      expect(amfLogs()).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
