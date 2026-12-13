// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  fix#355 audit remainder — the lanes ONLY this file owns:          */
/*                                                                     */
/*  1. CLASS-S SHIELD ROUTING (fix#132 end-to-end): disk rows whose    */
/*     name sits in SERVICE_HANDLED_SPELLS (the REAL gate's shield     */
/*     set) are declined at the generic arm, keeping their dedicated   */
/*     runNoDamagePath arm the live home — pinned here against a       */
/*     BYTE-FAITHFUL replica of the real gate, because every sibling   */
/*     mocks that gate away: earlyReturns-noDamage.test.js owns chain  */
/*     positions/exact tuples/deleted-twin landmines with the generic  */
/*     arm MOCKED-declined, and earlyReturns-generic.test.js owns the  */
/*     REAL-gate consumed/declined disk census but never asserts arm   */
/*     dispatch. This lane is the only end-to-end proof that a         */
/*     shielded disk row (automation PRESENT, name shielded) reaches   */
/*     its arm with zero generic consumption.                          */
/*                                                                     */
/*  2. REAL-PRODUCER HUB LANES: handleConjureVolley + handleSilence    */
/*     execute REAL bytes through executeSpellCast (PARTIAL modal      */
/*     mock keeps them real; every other early name stays a declined   */
/*     mock — their REAL bytes belong to earlyReturns-modal.test.js).  */
/*     The base chain mocks both producers, and                        */
/*     modalSpells.silenceSize.test.js owns handleSilence's range/     */
/*     size parsing unit-level only. Conjure Volley is 2024-disk-only  */
/*     (the 5e absence is asserted as disk-drift honesty).             */
/*                                                                     */
/*  3. healRidersRun STAMP CHAIN (fix#355(c) verdict: chain INTACT —  */
/*     the ONLY idempotency mechanism for generic-heal self/ally       */
/*     rider double-fire), one cast per ownership class:               */
/*       - generic heal (heal_at_slot_level gate) fires the PAIR       */
/*         inside runGenericHealPath and flags 'pair' -> merged block  */
/*         defers BOTH legs;                                           */
/*       - Mass Cure Wounds 5e (auto ABSENT) rides the mass-chain      */
/*         forwarder leg, which flags 'self' (its service owns the     */
/*         SELF leg) -> merged block defers SELF only;                 */
/*       - mass heals consumed at the generic arm inside               */
/*         MASS_HEAL_CONFIRM_AUTOMATION_TYPES (mass_healing_word,      */
/*         prayer_of_healing, mass_cure_wounds) are flagged 'self'     */
/*         the same way;                                               */
/*       - Mass Heal (mass_heal) is DIFFERENT code and correctly       */
/*         UNFLAGGED: massHealHandler.js carries ZERO rider imports    */
/*         (byte-proof below — the handler never runs in this lane     */
/*         because executeHandler is mocked, so the scan is the only   */
/*         possible proof the exclusion is by-design, not oversight);  */
/*       - the flag is PER-CALL: asserted in each flagged cast that    */
/*         healRidersRun is NEVER read from the runtime store.         */
/*                                                                     */
/*  Cross-file owners (do NOT re-own here): chain positions + exact    */
/*     envelopes + deleted-twin landmines + lightweight-route arm      */
/*     dispatch — earlyReturns-noDamage.test.js; heal-family arms +    */
/*     lightweight heal rows — earlyReturns-noDamage-healing.test.js;  */
/*     REAL-gate consumption census (every disk row both rulesets) —   */
/*     earlyReturns-generic.test.js; gate truth table — triggerSpells  */
/*     .test.js; handleSilence parsing — modalSpells.silenceSize.      */
/*     test.js. SpellSaveDc arithmetic — spellStats.test.js.           */
/*                                                                     */
/*  Fixtures: REAL disk bytes both rulesets (#1455 fabrication ban);   */
/*  fetch stubbed to the same JSON. handleGenericAutomation runs as a  */
/*  BYTE-FAITHFUL replica of the real triggerSpells.js gate (shield    */
/*  set verbatim; the REAL set's behavior is owned by the generic      */
/*  census's exact declined lists). Campaign: test-campaign.          */
/*  NO-CLOCK: pure dispatch pins; zero timers.                         */
/* ------------------------------------------------------------------ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ */
/*  Mocks — complete factory block (spellStats.test.js form), with     */
/*  THREE deliberate deviations: combatData serves a real-shaped       */
/*  summary for the REAL silence producer; ./modalSpells.js is PARTIAL */
/*  (conjure volley + silence REAL); ./triggerSpells.js is a BYTE-     */
/*  FAITHFUL replica of the real generic gate, everything else counted */
/*  decline.                                                            */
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
  triggerPostCastAllyHeals: vi.fn(() => Promise.resolve(null)),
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
  triggerSoulstitchSpells: vi.fn(() => Promise.resolve()),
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

vi.mock('../../../combat/buffs/buffService.js', () => ({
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

// REAL producer boundary for shapechange internals (earlyReturns-modal :193 precedent).
vi.mock('../../../../automation/handlers/spells/shapechangeHandler.js', () => ({
  handle: vi.fn(() => Promise.resolve(null)),
}));

// PARTIAL modalSpells: REAL handleConjureVolley + REAL handleSilence
// (the fix#355(a) producer-byte closure); every other early name stays a
// declined mock — their REAL producer bytes are owned by the sibling lanes
// named in earlyReturns-modal.test.js:17-:28.
vi.mock('./modalSpells.js', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    handlePowerWordHeal: vi.fn(() => Promise.resolve({ handled: false })),
    handlePowerWordKill: vi.fn(() => Promise.resolve({ handled: false })),
    handleMassSuggestion: vi.fn(() => ({ handled: false })),
    handleCalmEmotions: vi.fn(() => ({ handled: false })),
    handleHypnoticPatternEarly: vi.fn(() => ({ handled: false })),
    handleConfusionEarly: vi.fn(() => ({ handled: false })),
    handleShapechange: vi.fn(() => ({ handled: false })),
    handleSleep: vi.fn(() => ({ handled: false })),
  };
});

// Byte-faithful replica of the real handleGenericAutomation gate in
// triggerSpells.js + the verbatim SERVICE_HANDLED_SPELLS set (the REAL
// set's behavior is pinned by earlyReturns-generic.test.js's exact
// consumed/declined disk census). All other exports: counted decline.
const SERVICE_HANDLED_SPELLS = new Set([
  "otto's irresistible dance", 'irresistible dance',
  "otiluke's resilient sphere", 'resilient sphere',
  'blur',
  'expeditious retreat',
  'friends',
  'crown of madness',
  'animal friendship',
  'dominate beast',
  'dominate monster',
  'dominate person',
  "tasha's hideous laughter", // the bare-'hideous laughter' dual literal was RETIRED with the 5e disk-row rename (2026-11-19) — mirrored here
  'ray of enfeeblement',
  'hex',
  'command',
  'regenerate', // fix#132 shield byte (ledger fix#211 family)
]);

vi.mock('./triggerSpells.js', () => {
  const make = () => vi.fn(() => Promise.resolve({ handled: false }));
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
    'handleTashasHideousLaughter', 'handleImprisonment', 'handleHeroism', 'handleHolyAura',
    'handleLongstrider', 'handleSpareTheDying', 'handleEnhanceAbility',
    'handleMassCureWounds', 'handleMassHealingWord', 'handlePrayerOfHealing',
    'handleFalseLife', 'handleRemoveCurse', 'handleProtectionFromEnergy',
    'handleProtectionFromPoison', 'handleResistance',
  ];
  const out = {};
  for (const n of names) out[n] = make();
  // MIRRORS the real handleGenericAutomation gate + envelope (triggerSpells.js).
  out.handleGenericAutomation = vi.fn(async ({ spell, executeHandler, playerStats, campaignName, mapName, characters, metaCtx }) => {
    const spellNameLower = (spell.name || '').toLowerCase();
    if (spell.automation?.type && !spell.automation?.effects?.fail && !spell.automation?.effects?.success && !SERVICE_HANDLED_SPELLS.has(spellNameLower)) {
      const action = {
        name: spell.name,
        spell: spell,
        automation: spell.automation,
        metaCtx: { ...metaCtx },
      };
      const handlerResult = await executeHandler(action, playerStats, campaignName, mapName, characters);
      if (handlerResult) {
        return { handled: true, result: { automationPopup: handlerResult } };
      }
      return { handled: true };
    }
    return { handled: false };
  });
  return out;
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

// Silence REAL producer consumes the summary — serve the combat shape.
vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [{ name: 'Goblin' }], players: [] })),
}));

/* ------------------------------------------------------------------ */
/*  SUT + seams                                                        */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

const { executeHandler } = await import('../../../../automation/index.js');
const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { triggerPostCastSelfHeals, triggerPostCastAllyHeals } = await import('../../../../rules/spells/postCastHealService.js');
const { triggerWildMagicSurge } = await import('../../../features/wildMagicSurgeService.js');
const { triggerHealingWord } = await import('../../../features/healingWordService.js');
const modal = await import('./modalSpells.js');
const ts = await import('./triggerSpells.js');

const CAMPAIGN = 'test-campaign'; // campaign lockdown

// disk-drift honesty: diskRow throws when a name is absent from a ruleset
// (e.g. Conjure Volley has NO 5e row) — the fixtures can never silently
// fabricate a disk shape.
function diskRow(name, year = '5e') {
  const arr = year === '2024' ? spells2024 : spells5e;
  const row = arr.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: '${name}' missing from ${year} spells.json`);
  return cloneDeep(row);
}

function makeCaster() {
  return {
    name: 'ArmCensusCaster',
    abilities: [
      { name: 'Strength', bonus: -1 }, { name: 'Dexterity', bonus: 1 },
      { name: 'Constitution', bonus: 2 }, { name: 'Intelligence', bonus: 5 },
      { name: 'Wisdom', bonus: 3 }, { name: 'Charisma', bonus: 4 },
    ],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 99, saveDc: 17, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
  };
}

function services() {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: makeCaster(),
    getTargetInfo: async () => ({ name: 'Goblin' }),
    campaignName: CAMPAIGN,
    mapName: 'test-map',
    characters: [],
  };
}

// Generic-consumption marker: the EXACT replica envelope shape (the real
// gate's 4-key action, key order) — early name-gated executeHandler
// consumers (heroism-style, no metaCtx key) never match it.
const genericDispatches = () => executeHandler.mock.calls.filter(([a]) =>
  a && Object.keys(a).join('|') === 'name|spell|automation|metaCtx');

// Mock-cross-talk law (#1440 family): every arm mock is name-BLIND at this
// boundary, so each cast must decline-all first, then arm EXACTLY the one
// under test. handleGenericAutomation keeps its faithful replica impl.
const declineAll = () => {
  for (const [k, fn] of Object.entries(ts)) {
    if (k !== 'handleGenericAutomation' && typeof fn?.mockResolvedValue === 'function') fn.mockResolvedValue({ handled: false });
  }
};
const arm = (key, result = undefined) => {
  declineAll();
  ts[key].mockResolvedValue({ handled: true, result });
};

beforeEach(() => {
  vi.clearAllMocks(); // clears calls/results but KEEPS per-test mockResolvedValues ->
  // re-arm every counted decline mock to its factory default so an arm armed in one
  // test cannot hijack a later test's chain (mock-cross-talk is a lane defect, #1440).
  for (const [k, fn] of Object.entries(ts)) {
    if (k !== 'handleGenericAutomation' && typeof fn?.mockResolvedValue === 'function') fn.mockResolvedValue({ handled: false });
  }
  for (const fn of Object.values(modal)) {
    if (typeof fn?.mockResolvedValue === 'function') fn.mockResolvedValue({ handled: false });
  }
  triggerWildMagicSurge.mockResolvedValue(null);
  triggerPostCastAllyHeals.mockResolvedValue(null);
  executeHandler.mockResolvedValue(undefined);
  globalThis.fetch = vi.fn(async (url) => ({
    ok: true,
    json: async () => (url.includes('/2024/') ? spells2024 : spells5e),
  }));
});

/* ------------------------------------------------------------------ */
/*  fix#355(a) — class S: the REAL gate's shield keeps shielded       */
/*  disk bytes on the dedicated arm (fix#132 end-to-end).             */
/* ------------------------------------------------------------------ */

describe('fix#355(a) class S — SERVICE_HANDLED shield keeps disk bytes on the dedicated arm', () => {
  // Every row carries automation.type on disk (the generic gate WOULD consume
  // it) but the name is shielded, so the gate declines and the arm is the
  // live home. The base chain pins arm dispatch with the gate MOCKED away;
  // the generic census pins the REAL gate's declined lists without asserting
  // arm dispatch — only this replica-gate lane proves the composition.
  const SHIELDED_ROWS = [
    { name: 'Regenerate', year: '5e', arm: 'handleRegenerate', auto: 'healing_start_of_turn' },
    { name: 'Regenerate', year: '2024', arm: 'handleRegenerate', auto: 'healing_start_of_turn' },
    { name: 'Irresistible Dance', year: '5e', arm: 'handleOttoDance', auto: 'ottos_dance' },
    { name: "Otto's Irresistible Dance", year: '2024', arm: 'handleOttoDance', auto: 'ottos_dance' },
  ];

  it.each(SHIELDED_ROWS)('$name ($year): disk automation.type "$auto" + shielded name -> arm fires once, generic dispatch ZERO', async ({ name, year, arm: armKey, auto }) => {
    arm(armKey);
    const row = diskRow(name, year);
    expect(row.automation?.type, 'shield premise: the row carries automation the unshielded gate would consume').toBe(auto);
    await executeSpellCast(cloneDeep(row), { targetName: 'Goblin' }, services());
    expect(ts[armKey], `${name} ${year} arm dispatch`).toHaveBeenCalledTimes(1);
    expect(genericDispatches(), `${name} ${year} shielded name must NOT hit the generic gate`).toHaveLength(0);
  });
});

describe('fix#355(a) class D — REAL producer hub lanes: the hub executes the producer REAL bytes (the base chain mocks both)', () => {
  it('Conjure Volley REAL producer bytes (2024-disk-only, auto ABSENT): the arm fires and its popup carries the VERBATIM disk description bytes — closing the base chain REPORTED no-real-producer gap (its Conjure Volley arm is a mock)', async () => {
    // disk-absence honesty: the 5e disk has NO Conjure Volley row (census
    // 2026-10-24: diskRow throws disk drift below) — arm is live 2024-disk.
    declineAll(); // REAL modalSpells producers run; every counted arm declines
    expect(() => diskRow('Conjure Volley', '5e')).toThrow(/disk drift/);
    const row = diskRow('Conjure Volley', '2024');
    expect(row.automation).toBeFalsy(); // D premise: no automation.type to hijack
    const result = await executeSpellCast(cloneDeep(row), { targetName: 'Goblin' }, services());
    expect(modal.handleConjureVolley).toBeDefined(); // REAL (partial mock keeps it)
    expect(genericDispatches()).toHaveLength(0);
    expect(result.automationPopup).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Conjure Volley',
        description: row.description.join(' '), // disk bytes verbatim through fullSpell
      },
    });
  });

  it('Silence REAL producer bytes (auto ABSENT BOTH rulesets): the arm intercepts its disk range/aoe bytes and the chain CONSUMES — every downstream fallback (healing-word fire, protection/curse/resistance chain) stays un-dispatched', async () => {
    declineAll();
    for (const year of ['5e', '2024']) {
      const row = diskRow('Silence', year);
      expect(row.automation?.type).toBeUndefined(); // D premise
      executeHandler.mockClear(); triggerHealingWord.mockClear();
      ts.handleRemoveCurse.mockClear(); ts.handleResistance.mockClear();
      const result = await executeSpellCast(cloneDeep(row), { targetName: 'Goblin' }, services());
      expect(genericDispatches(), `${year}: nothing generic for auto-ABSENT`).toHaveLength(0);
      // consumption proof: downstream of runNoDamagePath never runs (the chain
      // returned handled at the Silence leg — REAL handleSilence produced the
      // silenceTargetSelection modal INTO the consumed value):
      expect(triggerHealingWord, `${year}: consumed BEFORE the healing-word fallback`).not.toHaveBeenCalled();
      expect(ts.handleRemoveCurse).not.toHaveBeenCalled();
      expect(ts.handleResistance).not.toHaveBeenCalled();
      // The CLA-389 merge surfaces the REAL producer's picker modal as the
      // lane payload (hasVisibleCastPayload: value.modalName under automationPopup).
      expect(result?.automationPopup?.modalName, `${year}: REAL handleSilence picker survives the merge`).toBe('silenceTargetSelection');
    }
  });
});

/* ------------------------------------------------------------------ */
/*  fix#355(c) — stamp-chain audit pins (producer flag -> consumer    */
/*  defer), one cast per ownership class.                              */
/* ------------------------------------------------------------------ */

describe('fix#355(c) healRidersRun stamp-chain — the ONLY idempotency mechanism, audited intact and now pinned', () => {
  const flagStoreReads = () => getRuntimeValue.mock.calls.map(c => c[1]);

  it('generic heal (Cure Wounds disk, auto ABSENT -> heal_at_slot_level gate): runGenericHealPath fires the rider PAIR once and flags healRidersRun:"pair" — the merged block defers BOTH legs (each rider: exactly ONE call total); the flag is per-call, never read from the store', async () => {
    declineAll();
    const row = diskRow('Cure Wounds');
    expect(row.heal_at_slot_level).toBeTruthy();
    await executeSpellCast(cloneDeep(row), { slotLevel: 1, targetName: 'Goblin' }, services());
    expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1); // runGenericHealPath producer only
    expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1); // runGenericHealPath producer only
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);    // merged block still runs
    expect(flagStoreReads(), 'the flag must never enter the runtime store').not.toContain('healRidersRun');
  });

  it("Mass Cure Wounds 5e disk (auto ABSENT -> mass-chain forwarder leg): fires no rider at the host producer lane but flags healRidersRun:'self' (massCureWoundsService.js owns the SELF leg) — the merged block defers SELF, ALLY fires once; flag never persisted", async () => {
    const row = diskRow('Mass Cure Wounds', '5e');
    expect(row.automation?.type).toBeUndefined(); // D premise: the generic arm cannot consume it
    arm('handleMassCureWounds');
    await executeSpellCast(cloneDeep(row), { slotLevel: 5, targetName: 'Goblin' }, services());
    expect(ts.handleMassCureWounds).toHaveBeenCalledTimes(1);
    expect(triggerPostCastSelfHeals).not.toHaveBeenCalled(); // deferred by the 'self' flag
    expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1); // ally leg ungated
    expect(triggerWildMagicSurge).toHaveBeenCalledTimes(1);
    expect(flagStoreReads(), 'the flag must never enter the runtime store').not.toContain('healRidersRun');
  });

  it("Mass Healing Word (auto mass_healing_word, both rulesets) and Mass Cure Wounds 2024 (auto mass_cure_wounds) + Prayer of Healing (auto prayer_of_healing): the generic arm consumes and flags healRidersRun:'self' for MASS_HEAL_CONFIRM_AUTOMATION_TYPES (massHealUtils confirmFn owns the SELF rider) — merged block defers SELF, ALLY fires ONCE", async () => {
    declineAll();
    for (const [name, year] of [['Mass Healing Word', '5e'], ['Mass Healing Word', '2024'], ['Mass Cure Wounds', '2024'], ['Prayer of Healing', '5e']]) {
      executeHandler.mockClear(); triggerPostCastSelfHeals.mockClear(); triggerPostCastAllyHeals.mockClear();
      const row = diskRow(name, year);
      expect(row.automation?.type, `${name} ${year} premise`).toBeTruthy();
      await executeSpellCast(cloneDeep(row), { slotLevel: row.level, targetName: 'Goblin' }, services());
      expect(genericDispatches(), `${name} ${year}`).toHaveLength(1);
      expect(triggerPostCastSelfHeals, `${name} ${year}: self rider deferred by the 'self' flag`).not.toHaveBeenCalled();
      expect(triggerPostCastAllyHeals, `${name} ${year}: ally leg stays live`).toHaveBeenCalledTimes(1);
      expect(flagStoreReads(), `${name} ${year}: flag never persisted`).not.toContain('healRidersRun');
    }
  });

  it('MASS HEAL (auto mass_heal) is DIFFERENT CODE and correctly UNFLAGGED: massHealHandler.js carries ZERO rider imports (byte-proof — the handler never runs in this lane, executeHandler is mocked, so the scan is the only possible proof) — the generic arm consumes without a flag and the merged block fires the PAIR exactly once (one self + one ally), pinning the MASS_HEAL_CONFIRM_AUTOMATION_TYPES exclusion as by-design, not an oversight', async () => {
    const handlerSrc = fs.readFileSync(path.resolve(HERE, '../../../../automation/handlers/healing/massHealHandler.js'), 'utf8');
    expect(handlerSrc).not.toContain('triggerPostCastSelfHeals');
    expect(handlerSrc).not.toContain('triggerPostCastAllyHeals');
    declineAll();
    await executeSpellCast(diskRow('Mass Heal'), { slotLevel: 9, targetName: 'Goblin' }, services());
    expect(genericDispatches()).toHaveLength(1);
    expect(triggerPostCastSelfHeals).toHaveBeenCalledTimes(1); // ungated in the merged block
    expect(triggerPostCastAllyHeals).toHaveBeenCalledTimes(1); // ungated in the merged block
  });
});
