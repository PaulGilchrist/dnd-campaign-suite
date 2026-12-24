// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* OWNER MAP — execution/index.js pre-chain lane (#1382/#1458/#1461/ */
/* #1462/#1470/#1474/#1495). OWNED HERE: ambush DEGRADE family        */
/* (fix#126 — resolveMagicalAmbushContext pure-throw guards,          */
/* resolveMagicalAmbushContextOrDegrade hub catch, single hub call;    */
/* S287: the ruleset discriminant routes the legs — 2024 reads         */
/* activeConditions, 2014 reads the hidden state), SP-002 null-        */
/* activeConditions CONTINUE (:145-152, proven tolerance-not-catch     */
/* via console absence), lastActionSpell-                              */
/* Cast casings (:84-86) + endFriends/endInvisibility transport        */
/* (:76-80) (#1382), cast-log bytes (logGenericSpellCast :283-303),   */
/* Hunter's Mark/Hex consumption exits + CLA-389 single-write         */
/* (runMarkedTargetSpell :869-877, castHex :722-732 as the SOLE hex   */
/* writer — the dead :747-749 post-cast call is deleted).             */
/* FOLDED OUT (owners cited, never re-grown): silence popup/log bytes */
/* + no-V guard -> ../spellCastService.noformula-modals.test.js      */
/* (SP-106 silence verbal-component gate describe); corrupt */
/* activeConditions ABORT bytes -> featureTriggers.test.js:400 +      */
/* spellCastService.test.js:408 slim fold row; modal arms + the       */
/* confusion-await Promise quirk (:954-1001, :966-975) ->             */
/* earlyReturns-modal (#1471); :985 generic bypass ->                 */
/* earlyReturns-generic (#1470); hub gate order ->                    */
/* execution-block-checks (#1474); CLA-219 :933 fold ->               */
/* index.magicalAmbushTransport; CLA-134 stamp -> aoeSpells:375;      */
/* applyHexEffects writes / CLA-107 -> spellCastService.hexEffects.   */
/* FIXTURE TRUTH: lightweight payloads (#1472) — area_of_effect makes */
/* needsLookup false (:215) so fetch NEVER fires; fullSpell === spell. */
/* normalizeCastingTime + psychicSpellsHandler run REAL (pure guards). */
/* No clocks. Campaign lockdown: test-campaign. Kill matrix: guard     */
/* removed -> throw row; SP-002 null-tolerance removed -> console-     */
/* absence row; == null -> corrupt-row absent-here (parent owns bytes); */
/* normalize skipped -> 'Action' arm; === inverted -> Friends arm;     */
/* includes('action') -> '1 reaction' arm; Hex generic-log skip and   */
/* castHex sole-write removed -> addEntry/applyHexEffects censuses.    */

/* Mocks — every dependency of execution/index.js. The barrel edge is */
/* mocked at the REAL import path (compelledDuelHandler, index.js:7 — */
/* SP-026); the triggerSpells table is exhaustive against index.js's  */
/* import list — the early chain (:954-1001) invokes every handle* on */
/* each pass-through cast, so a missing export would crash the lane.  */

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
  checkCompelledDuelAttackExpiry: vi.fn(() => null),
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

/* ------------------------------------------------------------------ */
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

/* ------------------------------------------------------------------ */
/*  Mock references                                                    */
/* ------------------------------------------------------------------ */

const { getRuntimeValue, setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { endFriendsOnHostileAction } = await import('../../../features/friendsService.js');
const { endInvisibilityOnHostileAction } = await import('../../../features/invisibilityService.js');
const { isInnateSorceryActive } = await import('../../../../combat/buffs/buffService.js');
const { resolveSpellDamageWithTypes } = await import('../../../core/spellDamageUtils.js');
const { getSilenceSource, isCreatureInSilenceZone } = await import('../../../features/silenceService.js');
const { applyHexEffects } = await import('./helpers.js');
const { handleSavePath } = await import('./savePath.js');
const { checkCompelledDuelAttackExpiry } = await import('../../../../automation/handlers/spells/compelledDuelHandler.js');

/* ------------------------------------------------------------------ */
/*  Fixtures — lightweight payloads (#1472 form). area_of_effect is  */
/*  present so lookupFullSpell's needsLookup (:215) is FALSE and no  */
/*  fetch fires; fullSpell stays the spell itself (identity).        */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';
const HOSTILE_TUPLE = ['TestWizard', CAMPAIGN];
const STAMP_TUPLE = ['TestWizard', 'lastActionSpellCast', 1, CAMPAIGN];
// PP169/#398 Wave 19: the cast-event record — executeSpellCast stamps the
// campaign lastSpellCast at the central cast seam for EVERY cast (orthogonal
// to the CLA-399 casing gate below; this lane's fixture cast is Fireball).
const CAST_EVENT_TUPLE = ['campaign', 'lastSpellCast', expect.objectContaining({ casterName: 'TestWizard', spellName: 'Fireball', round: 1 }), CAMPAIGN];

function makeSpell(overrides = {}) {
  return {
    name: 'Fireball',
    level: 3,
    school: 'Evocation',
    casting_time: '1 action',
    components: ['V', 'S'],
    range: '150 feet',
    area_of_effect: { type: 'sphere', size: 20 },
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

const rollAttack = vi.fn();
const rollDamage = vi.fn();

function runCast(spell, playerStats = makePlayerStats(), metaCtx = { targetName: 'Goblin' }) {
  return executeSpellCast(spell, metaCtx, {
    rollAttack,
    rollDamage,
    playerStats,
    getTargetInfo: async () => ({ name: 'Goblin' }),
    campaignName: CAMPAIGN,
  });
}

/* Exact refusal bytes (index.js checkSilenceBlock :181-197) — identity
   of the exit point is pinned here; the silence lane's own ownership of
   these bytes lives in ../spellCastService.noformula-modals.test.js (SP-106). */
const SILENCE_POPUP = {
  automationPopup: {
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: 'Silence',
      description: 'Fireball cannot be cast — TestWizard is inside a Silence zone and Verbal spell components are impossible there.',
    },
  },
};

function withoutTimestamp(campaign, entry) {
  const { timestamp, ...rest } = entry;
  expect(Number.isInteger(timestamp)).toBe(true);
  return [campaign, rest];
}

/* ------------------------------------------------------------------ */
/*  beforeEach — reset all mock implementations to safe defaults     */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — early resolutions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue([]);
    setRuntimeValue.mockResolvedValue(undefined);
    addEntry.mockResolvedValue(undefined);
    isInnateSorceryActive.mockReturnValue(false);
    getSilenceSource.mockReturnValue(null);
    isCreatureInSilenceZone.mockReturnValue(false);
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '1d8', primaryType: 'Fire' });
  });

  /* ---------------------------------------------------------------- */
  /*  Magical-ambush resolution — fix#126 DEGRADE family (#1495)    */
  /* ---------------------------------------------------------------- */

  describe('magical-ambush passives guard', () => {
    it('fix#126 (#1495): passives-missing throw self-catches at the hub — cast CONTINUES degraded to metamagicHeighten:false, loud console pair, silence gate still reaches the cast', async () => {
      // Pre-fix capture (#1495, pinned green pre-fix): executeSpellCast REJECTED
      // WHOLE with 'playerStats.automation.passives is required…' — the paid slot
      // burned and every post-cast rider (surge/heals/marks, the fix#121(a)/
      // CLA-389 merges) was structurally unreachable. fix#126 mirrors
      // the fix#119 confusion-await self-catch law (:966-975): guard throws stay
      // LOUD inside the resolver (resolveMagicalAmbushInvisible :138-154, pure,
      // exported contract intact) and the single hub caller (:928 →
      // resolveMagicalAmbushOrDegrade :167-174) degrades to the zero-bonus shape.
      const arms = [
        ['passives: null', makePlayerStats({ automation: { passives: null } })],
        ['passives key absent', makePlayerStats({ automation: {} })],
      ];
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        for (const [label, playerStats] of arms) {
          vi.clearAllMocks();
          getRuntimeValue.mockReturnValue([]);
          // Exit at the silence gate so the continue is observable without
          // walking the damage chain — the SP-002 test below uses the same
          // next gate.
          getSilenceSource.mockReturnValue('SilenceCaster');
          isCreatureInSilenceZone.mockReturnValue(true);

          const result = await runCast(makeSpell(), playerStats);

          // No rejection: the cast reached the silence gate and returned its refusal.
          expect(result, label).toStrictEqual(SILENCE_POPUP);
          // Guard byte (:141) then hub catch byte (:171) — exact order, nothing else.
          expect(spy.mock.calls.map(c => c[0]), label).toEqual([
            '[spellCast] magicalAmbush check: playerStats.automation.passives is missing',
            '[spellCast] Magical Ambush resolution failed:',
          ]);
          // The resolver died BEFORE its caster read (:147): exactly one hub
          // read per remaining gate — W19=A adds the teleport-gate te read
          // (cages empty short-circuit) ahead of the antimagic read.
          expect(getRuntimeValue.mock.calls, label).toEqual([['campaign', 'targetEffects'], ['campaign', 'targetEffects']]);
          expect(getSilenceSource.mock.calls, label).toEqual([['TestWizard', CAMPAIGN]]);
          // Silence refusal precedes payment: cast log/hostile side effects still zero.
          expect(addEntry.mock.calls, label).toHaveLength(1);
          expect(setRuntimeValue.mock.calls, label).toEqual([]);
          expect(endFriendsOnHostileAction.mock.calls, label).toEqual([]);
          expect(endInvisibilityOnHostileAction.mock.calls, label).toEqual([]);
          spy.mockClear();
        }
      } finally {
        spy.mockRestore();
      }
    });
  });

  /* ---------------------------------------------------------------- */
  /*  SP-002 — null caster activeConditions continues (:145-152)     */
  /* ---------------------------------------------------------------- */

  describe('SP-002 null caster activeConditions', () => {
    it('SP-002: a Magical-Ambush caster with null activeConditions TOLERATES the empty state — the resolver reads it, finds no invisible, and the cast continues with NO fix#126 degrade catch', async () => {
      // The caster carries the real magical_ambush passive so the resolver
      // actually evaluates casterConditions.some(...) (:153) against the
      // null-derived []. If the null-tolerance byte (:152) were removed, the
      // .some would throw and the hub catch would console.error the degrade
      // pair — the absence of ANY console.error below proves TOLERANCE, not
      // catch-and-continue. (An empty-passives fixture could not tell the
      // two apart: magicalAmbush false short-circuits the .some.)
      // S287 migration (strongest form): the null-conditions tolerance is the
      // 2024 leg's contract — the S287 ruleset discriminant reads conditions
      // ONLY for rules === '2024'. The fixture names its ruleset so the pin
      // exercises the leg that owns the read (the 2014 leg's census is the
      // sibling arm below).
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        getRuntimeValue.mockImplementation((_character, key) => (
          key === 'activeConditions' ? null : []
        ));
        // Exit at the silence gate so the continue is observable without
        // walking the damage chain (chain arms owned by earlyReturns-* lanes).
        getSilenceSource.mockReturnValue('SilenceCaster');
        isCreatureInSilenceZone.mockReturnValue(true);

        const playerStats = makePlayerStats({
          rules: '2024',
          automation: { passives: [{ type: 'passive_rule', effect: 'magical_ambush' }] },
        });
        const result = await runCast(makeSpell(), playerStats);

        // A pre-chain abort would have rejected; instead the cast reached the
        // silence gate and returned its refusal (the refusal bytes themselves
        // are owned by noformula-modals SP-106 — the identity of the exit
        // point is all this lane needs).
        expect(result).toStrictEqual(SILENCE_POPUP);
        // Exact read census: teleport gate + antimagic (empty cages
        // short-circuit), then the SP-002 3-arg activeConditions read.
        // Dropping the read or its campaignName argument fails this census.
        expect(getRuntimeValue.mock.calls).toEqual([
          ['campaign', 'targetEffects'],
          ['campaign', 'targetEffects'],
          ['TestWizard', 'activeConditions', CAMPAIGN],
        ]);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('S287: the 2014 leg NEVER reads activeConditions — a null-conditions caster routes to the hidden-state read (the discriminant\'s other face, tolerance by absence)', async () => {
      // The S287 ruleset discriminant (owner ruling 2026-12-23, Decision 2):
      // 2014 keys the per-observer hidden STATE, so the resolver reads the
      // campaign targetEffects bucket (3-arg resolver idiom) and NEVER the
      // caster's activeConditions — a null conditions key is tolerated by
      // absence (no read, no throw, no degrade catch). The armed bytes are
      // pinned in index.magicalAmbushTransport; this arm pins the leg's READ
      // census + the tolerance-by-absence face.
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        getRuntimeValue.mockImplementation((_character, key) => {
          if (key === 'activeConditions') return null;
          if (key === 'targetEffects') return [{ target: 'TestWizard', effect: 'hidden' }];
          return [];
        });
        getSilenceSource.mockReturnValue('SilenceCaster');
        isCreatureInSilenceZone.mockReturnValue(true);

        const playerStats = makePlayerStats({
          rules: '5e',
          automation: { passives: [{ type: 'passive_rule', effect: 'magical_ambush' }] },
        });
        const result = await runCast(makeSpell(), playerStats);

        expect(result).toStrictEqual(SILENCE_POPUP);
        // Exact read census: teleport gate + antimagic (2-arg), then the
        // hidden-state read (3-arg) — and NO activeConditions read anywhere.
        expect(getRuntimeValue.mock.calls).toEqual([
          ['campaign', 'targetEffects'],
          ['campaign', 'targetEffects'],
          ['campaign', 'targetEffects', CAMPAIGN],
        ]);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });
  });

  /* ---------------------------------------------------------------- */
  /*  lastActionSpellCast casing table (#1382, index.js:84-86        */
  /*  CLA-399 via the REAL normalizeCastingTime)                      */
  /* ---------------------------------------------------------------- */

  describe('lastActionSpellCast', () => {
    it('arms exactly for 5e "1 action" and 2024 "Action" casings and never for any other casting_time — full setRuntimeValue census per arm', async () => {
      const arms = [
        ['1 action', true],
        ['Action', true], // CLA-399: 2024 casing via REAL normalizeCastingTime
        ['Bonus Action', false], // CLA-399 negative
        ['1 bonus action', false],
        ['1 reaction', false], // kills an includes('action') shortcut at :84
      ];

      for (const [castingTime, armsFlag] of arms) {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue([]);

        const result = await runCast(makeSpell({ casting_time: castingTime }));

        // Every arm traverses the hostile lane to its null exit at the
        // post-cast tail.
        expect(result, castingTime).toBeNull();
        if (armsFlag) {
          expect(setRuntimeValue.mock.calls, castingTime).toEqual([STAMP_TUPLE, CAST_EVENT_TUPLE]);
        } else {
          // Full census: ANY spurious stamp (wrong casing or extra call) fails —
          // the cast-event record (PP169/#398 Wave 19) is the one lawful write
          // on every arm, orthogonal to the CLA-399 gate under test.
          expect(setRuntimeValue.mock.calls, castingTime).toEqual([CAST_EVENT_TUPLE]);
          // Positive trail proves :76-80 executed — the skip is the :84 gate,
          // not an aborted lane (which would make the negative vacuous).
          expect(endFriendsOnHostileAction.mock.calls, castingTime).toEqual([HOSTILE_TUPLE]);
          expect(endInvisibilityOnHostileAction.mock.calls, castingTime).toEqual([HOSTILE_TUPLE]);
        }
      }
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Hostile cast side effects (:76-87 applyHostileCastSideEffects) */
  /*  — Friends/Invisibility transport (#1382) + the Friends gate    */
  /* ---------------------------------------------------------------- */

  describe('hostile cast side effects', () => {
    it('ends Friends and Invisibility exactly once each on any hostile cast, yet never ends Friends for the Friends spell in any casing — Invisibility still ends', async () => {
      const arms = [
        ['Fireball', true],
        ['Friends', false],
        ['friends', false], // :77 lowercase name-gate
        ['FRIENDS', false],
      ];

      for (const [name, endsFriends] of arms) {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue([]);

        const result = await runCast(makeSpell({ name }));

        expect(result, name).toBeNull();
        expect(endFriendsOnHostileAction.mock.calls, name).toEqual(endsFriends ? [HOSTILE_TUPLE] : []);
        // Invisibility ends on EVERY cast — the Friends gate spares only Friends.
        expect(endInvisibilityOnHostileAction.mock.calls, name).toEqual([HOSTILE_TUPLE]);
      }
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Generic cast log (logGenericSpellCast :283-303) — full key-set */
  /* ---------------------------------------------------------------- */

  describe('spell cast log', () => {
    it('writes exactly one generic spell-log entry with the full key-set, resolved target and computed saveDC', async () => {
      await runCast(makeSpell());

      expect(addEntry.mock.calls.length).toBe(1);
      const [logCampaign, entryRest] = withoutTimestamp(...addEntry.mock.calls[0]);
      expect(logCampaign).toBe(CAMPAIGN);
      expect(entryRest).toEqual({
        type: 'spell',
        characterName: 'TestWizard',
        targetName: 'Goblin',
        spellName: 'Fireball',
        spellLevel: 3,
        castingTime: '1 action',
        damageType: 'Fire',
        damageFormula: '1d8',
        saveDC: 17,
        concentration: false,
        description: null,
      });
    });
  });

  /* ---------------------------------------------------------------- */
  /*  Hunter's Mark / Hex consumption (runMarkedTargetSpell :1022,   */
  /*  CLA-389 single-write — castHex is the sole hex writer)          */
  /* ---------------------------------------------------------------- */

  describe('Hunter\'s Mark / Hex', () => {
    it('consumes Hunter\'s Mark at the marked-target gate: undefined exit, its own generic log, zero hex writes', async () => {
      const result = await runCast(makeSpell({ name: 'Hunter\'s Mark' }));

      expect(result).toBeUndefined();
      // Consumed by runMarkedTargetSpell (:1022) BEFORE the duel-expiry
      // (:1028) and save-path (:1052) seams — the damage path never runs.
      expect(checkCompelledDuelAttackExpiry.mock.calls).toEqual([]);
      expect(handleSavePath.mock.calls).toEqual([]);
      // CLA-389: marked-target spells write no hex in the post-cast lane —
      // Hunter's Mark is consumed by runMarkedTargetSpell and the post-cast
      // block dispatches no applyHexEffects at all (the dead call is deleted).
      expect(applyHexEffects.mock.calls).toEqual([]);
      // The generic log RAN for Hunter's Mark (only Hex is skipped at :285);
      // the full key-set shape is pinned by the spell-cast-log test above.
      expect(addEntry.mock.calls).toHaveLength(1);
      expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
      expect(addEntry.mock.calls[0][1]).toMatchObject({ type: 'spell', spellName: 'Hunter\'s Mark' });
    });

    it('Hex exit is owned by castHex: undefined result, ONE applyHexEffects call with the threaded ability, and a single hex-shaped log — generic log skipped, base vs Eldritch bytes', async () => {
      const arms = [
        ['Hex', undefined, 'ability check disadvantage'],
        ['Hex with Eldritch Hex', [{ name: 'Eldritch Hex', type: 'conditional_disadvantage' }],
          'ability check disadvantage + saving throw disadvantage'],
      ];

      for (const [label, passives, effectsApplied] of arms) {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue([]);

        const spell = makeSpell({ name: 'Hex' });
        const playerStats = makePlayerStats(passives ? { automation: { passives } } : {});
        // Production shape: the chooser lane threads hexAbility in metaCtx
        // (:723) — no CLA-107 drop and no console noise here. (The CLA-107
        // console byte + zero-effect store legs are owned by
        // spellCastService.hexEffects.test.js.)
        const result = await runCast(spell, playerStats, { targetName: 'Goblin', hexAbility: 'DEX' });

        expect(result, label).toBeUndefined();
        // Single-write census: castHex (:728) is the ONLY hex write — the
        // post-cast lane dispatches no applyHexEffects (dead call deleted).
        expect(applyHexEffects.mock.calls, label).toEqual([
          [spell, playerStats, CAMPAIGN, 'Goblin', 'DEX'],
        ]);
        // Consumed before the duel-expiry (:1028) and save-path (:1052).
        expect(checkCompelledDuelAttackExpiry.mock.calls, label).toEqual([]);
        expect(handleSavePath.mock.calls, label).toEqual([]);
        // Exactly ONE log: castHex's own entry — the generic log (:285) is
        // skipped for Hex. withoutTimestamp asserts the row's stamp is an
        // integer (this lane's frozen-clock idiom, sibling :536) and the
        // rest-shape proves the generic keys are absent.
        expect(addEntry.mock.calls.length, label).toBe(1);
        const [logCampaign, hexEntry] = withoutTimestamp(...addEntry.mock.calls[0]);
        expect(logCampaign, label).toBe(CAMPAIGN);
        expect(hexEntry, label).toEqual({
          type: 'spell',
          characterName: 'TestWizard',
          targetName: 'Goblin',
          spellName: 'Hex',
          spellLevel: 1,
          castingTime: '1 bonus action',
          hexAbility: 'DEX',
          effectsApplied,
        });
      }
    });
  });
});