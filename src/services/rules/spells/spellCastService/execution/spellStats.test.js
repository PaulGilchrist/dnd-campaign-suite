// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  spellStats lane — the computeSpellStats PRODUCER face of           */
/*  execution/index.js:234-274 (+ innate read :945, stats call :949).  */
/*  There is no spellStats.js module; this file names the lane, the    */
/*  unit is index.js's stats block, pinned THROUGH executeSpellCast    */
/*  at its pass-through seams:                                         */
/*    :957  handleMassSuggestion(spell, spellSaveDc, ...) — every cast */
/*    :1064 handleNoSavePath({ spellToHit, ... }) — no-DC rows         */
/*    :601/:604 rollExpression('<expr + MOD>') via applyRolledHeal —  */
/*           spellCastingMod byte (Cure Wounds '1d8 + MOD' heal lane)  */
/*    :312  runStatusEffectsFallback context.saveDc — adjudication     */
/*           innate +1                                                 */
/*    :295-301 logGenericSpellCast — saveDC (pre-innate)               */
/*  Boundary (declared in spellCastService.execute.test.js:36 /        */
/*  spellCastService.test.js:40 — "computeSpellStats arithmetic …      */
/*  execution/spellStats.test.js"): outer lanes send STALE sentinels   */
/*  (toHit 99 / saveDc 13) and prove TRANSPORT of 9/17; this lane      */
/*  owns the arithmetic that produces them. savePath.js:107/:139       */
/*  innate +1 twins are owned by savePath-single-target /              */
/*  savePath-aoe-meta; the cached-saveDc verbatim arm (:243-245) is    */
/*  pinned at spellCastService.test.js:252 +                           */
/*  index.magicalAmbushTransport.test.js (CLA-219 fallback); metaCtx   */
/*  caller purity by index.generic-metaCtx.test.js; the psychic-       */
/*  inert components byte by spellCastService.psychic-optin.test.js.   */
/*                                                                     */
/*  #1473 pin: computeSpellStats makes spellSaveDc ALWAYS NUMERIC —    */
/*  computed arm :242 = 8 + prof (never a missing/undefined byte at    */
/*  any seam); cached arm :244 passes the authored DC through.         */
/*  #1492 pin: the innate +1 at :312 rides a numeric base today       */
/*  (17→18); the NaN-latent face lives at savePath.js:139, not here.  */
/*  #1501 CLA-212 pin: spell.spellCastingAbility stamp (producer      */
/*  lineage featBuffService.js:617) beats the spellAbilities default   */
/*  at :948 and recomputes toHit/DC/mod from the named ability row.    */
/*  #1500 pin: proficiency throw guard :238-241 (kills every          */
/*  8+prof arithmetic row dead if removed); :235 ?.||0 / :262 ||0.    */
/*  #1505 pin: metamagicHeighten arrives at :314 as an explicit        */
/*  `false` byte (never key-absent) for a plain-vanilla caster (:933   */
/*  fold).                                                             */
/*  fix#355(b) (#1496) FLIP: the MOD arm's silent fallthrough when a   */
/*  truthy cantripSpellAbility is ABSENT from abilities is retired —   */
/*  Row E console.errors the data hole and coalesces to                */
/*  spellAbilities.modifier (massHealUtils.js:10-:22 twin; MOD census  */
/*  4/6/0/0/7/+5 control — rows C/D share the 0 output BY DESIGN      */
/*  (distinct null-safety mutants), every other byte unique #1348).    */
/*                                                                     */
/*  Fixtures: REAL disk rows (drift-throw if a row disappears) +      */
/*  runtime PlayerStats shape (abilities:[{name,bonus}] as computed by */
/*  rulesFactory's PlayerStats; bonus = RAW floor((score-10)/2)).      */
/*  Mutually distinguishable #1348: massSuggestion-seam DC census      */
/*  15/17/10/14 (T1 rows 1-4) + 13 data-hole twin (T5), noSavePath     */
/*  spellToHit census 9/0/99 (T3 rows 1-3), MOD-byte census            */
/*  '1d8 + 4'/'1d8 + 6'/'1d8 + 0'/'1d8 + 0' (T4) + 7 hole / +5        */
/*  control (T5), adjudication-context saveDc census 18/17 (T6).      */
/*  Stale sentinels 99/13/6 differ from every computed value so       */
/*  swap-mutants die. NO-CLOCK: pure compute + inert seam captures;    */
/*  the only Date.now() lives in the addEntry log stamp (benign,       */
/*  never asserted). No timers, no clocks. Campaign lockdown: every    */
/*  cast is test-campaign.                                             */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

/* ------------------------------------------------------------------ */
/*  Mocks — every live dependency edge of execution/index.js except   */
/*  the pure stats/damage resolvers that run REAL (core/              */
/*  spellDamageUtils.js has zero imports — running it REAL keeps      */
/*  lane routing honest: Fireball→'8d6' damage path, Friends/Cure      */
/*  Wounds→formula null → no-damage path; #1468 no canned '1d8').     */
/*  Removed dead twins: ./spellResolution.js (no importer anywhere in  */
/*  this graph — savePath/modalSpells/triggerSpells are factory-mocked */
/*  so the real module never loads; barrel retired fix#301).            */
/*  psychicSpellsHandler,                                               */
/*  compelledDuelHandler and castingTimeUtils run REAL (tiny, pure —   */
/*  same as the earlyReturns lanes).                                   */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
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
/*  SUT import after mocks + mock/seam references                      */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

const { addEntry } = await import('../../../../ui/logService.js');
const { handleMassSuggestion } = await import('./modalSpells.js');
const { handleNoSavePath } = await import('./noSavePath.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');
const { isInnateSorceryActive } = await import('../../../../combat/buffs/buffService.js');

/* ------------------------------------------------------------------ */
/*  REAL disk rows with drift-throw (#1503/04: existence-first,      */
/*  fabrication-ban — every byte below comes from public/data)         */
/* ------------------------------------------------------------------ */

function diskRow(name, year = '5e') {
  const arr = year === '2024' ? spells2024 : spells5e;
  const row = arr.find(s => s.name === name);
  if (!row) throw new Error(`disk drift: '${name}' missing from ${year} spells.json`);
  return cloneDeep(row);
}

const CAMPAIGN = 'test-campaign'; // campaign lockdown

/* RAW structure pin: ability bonus = floor((score-10)/2) — the
 * runtime PlayerStats shape (rulesFactory), NOT the raw character
 * file shape ({name, baseScore}); disk character rows confirm every
 * ability name used here exists on real casters. */
function bonus(score) {
  return Math.floor((score - 10) / 2);
}

function makeAbilities(scores) {
  return Object.entries(scores).map(([name, score]) => ({ name, bonus: bonus(score) }));
}

/* Mutual distinguishability #1348 — the census:
 * W1 lvl10 prof+4: INT 20(+5) WIS 16(+3) CHA 18(+4)  → DCs 17/15/16, toHit 9, mod +4/+6
 * W2 lvl3  prof+2: INT 18(+4)                          → DCs 14/10, guards row
 * cached sentinels toHit 99 / saveDc 13 / modifier 6 differ from EVERY computed byte. */
function makeCaster(overrides = {}) {
  return {
    name: 'SpellStatsWizard',
    abilities: makeAbilities({ Strength: 8, Dexterity: 12, Constitution: 14, Intelligence: 20, Wisdom: 16, Charisma: 18 }),
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 99, saveDc: 13, modifier: 6 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

const W2 = () => makeCaster({
  name: 'SpellStatsWizardL3',
  abilities: makeAbilities({ Strength: 8, Dexterity: 12, Constitution: 14, Intelligence: 18, Wisdom: 12, Charisma: 12 }),
  proficiency: 2,
  level: 3,
  spellAbilities: { toHit: 99, modifier: 6 }, // no saveDc, no spellCastingAbility — :237 arm
});

function services(stats, overrides = {}) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: stats,
    getTargetInfo: async () => ({ name: 'Goblin' }),
    campaignName: CAMPAIGN,
    ...overrides,
  };
}

/* seam capture helpers — exact, not expect.any */
const massSuggestionDc = () => handleMassSuggestion.mock.calls.map(c => c[1]);
const spellLogs = () => addEntry.mock.calls.map(c => c[1]).filter(e => e.type === 'spell');
const spellLogEntry = (i = 0) => spellLogs()[i];

describe('executeSpellCast — computeSpellStats producer (index.js:234-274)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // keeps factory impls; re-stamp the two test-mutated ones
    isInnateSorceryActive.mockReturnValue(false);
  });

  it('recomputes spellSaveDc at every producer arm — the spell stamp beats the caster default (WIS 15 vs INT 17 at the :957 seam AND the cast log), a no-ability caster falls through the cached-absent arm to 8 + proficiency (10, always numeric), stale cached saveDc 13 never survives an ability recompute, and playerStats inputs are never mutated', async () => {
    const stats = makeCaster();
    const statsSnapshot = cloneDeep(stats);

    // Row 1: spell.spellCastingAbility stamp (featBuffService.js:617 lineage, #1501/#1478)
    const fb = diskRow('Fireball');
    fb.spellCastingAbility = 'Wisdom';
    await executeSpellCast(fb, { targetName: 'Goblin' }, services(stats));
    // #34(ii): the hub now forwards the App roster as the 5th arg (the
    // handleSleep idiom) — this caster supplies none, so it rides as undefined.
    expect(handleMassSuggestion).toHaveBeenCalledWith(fb, 15, stats, CAMPAIGN, undefined);
    const log1 = spellLogEntry();
    expect(log1.saveDC).toBe(15);
    expect(log1).toMatchObject({ type: 'spell', spellName: 'Fireball', spellLevel: 3, targetName: 'Goblin' });

    // Row 2: no spell stamp → spellAbilities.spellCastingAbility default → INT recompute.
    // Kills "cached saveDc 13 wins" (would be 13) and "spell stamp ignored" (would be 17 here, 13 there).
    await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(makeCaster()));
    expect(massSuggestionDc()[1]).toBe(17); // 8 + INT 5 + prof 4
    expect(spellLogEntry(1).saveDC).toBe(17);

    // Row 3 (#1473): W2 carries NO cached saveDc and NO spellCastingAbility anywhere →
    // the :237-242 computed arm; the DC is always numeric (never undefined at the seam).
    await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(W2()));
    expect(massSuggestionDc()[2]).toBe(10); // 8 + prof 2
    expect(spellLogEntry(2).saveDC).toBe(10);

    // Row 4: stamp WITHOUT a caster default (W2 has no spellAbilities.spellCastingAbility)
    // — kills a "stamp honoured only when the default exists" mutant; the arithmetic is
    // ruleset-invariant here (only lookupFullSpell's URL differs, owned elsewhere).
    const fb2024 = diskRow('Fireball', '2024');
    fb2024.spellCastingAbility = 'Intelligence';
    await executeSpellCast(fb2024, { targetName: 'Goblin' }, services(W2()));
    expect(massSuggestionDc()[3]).toBe(14); // 8 + INT 4 + prof 2

    // purity (#1479): the caller owns every input object — compute mutates none.
    // (metaCtx caller purity is owned by index.generic-metaCtx.test.js; the
    // psychic-inert components byte by spellCastService.psychic-optin.test.js.)
    expect(stats).toEqual(statsSnapshot);
  });

  it('throws and aborts the cast before the early chain and the cast log when saveDc and proficiency are both missing (:238-241 guard, #1500)', async () => {
    const stats = W2();
    stats.proficiency = null;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(
        executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(stats)),
      ).rejects.toThrow('playerStats.proficiency is required for spell save DC calculation');
      expect(spy.mock.calls.map(c => c[0])).toContain('[spellCast] executeSpellCast: playerStats.proficiency is missing');
      expect(handleMassSuggestion).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled(); // :951 log sits after :949 — guard aborts before any byte lands
    } finally {
      spy.mockRestore();
    }
  });

  it('derives handleNoSavePath.spellToHit from all three arms: recomputed INT row 5+4=9 beats the stale cached 99 (:249), a caster with null spellAbilities receives the 0 default (:235 ?.||0), and a caster with NO spellCastingAbility keeps its cached toHit verbatim', async () => {
    // Ledger #7 (SESSION 34): 'spellCastingMod' joined the no-save opts key set —
    // the hub threads the caster's spellcasting modifier so noSavePath can fold
    // the '+ MOD' token of the adjudicated damage rows into the resolved roll.
    const NO_DC_KEYS = ['campaignName', 'characters', 'getTargetInfo', 'mapName', 'metaCtx', 'playerStats', 'rollAttack', 'spellToHit', 'damageType', 'spell', 'spellCastingMod'].sort();

    // Row 1: REAL Fire Bolt row (no dc) → damage path → no-save seam.
    await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(makeCaster()));
    expect(handleNoSavePath).toHaveBeenCalledTimes(1);
    const opts = handleNoSavePath.mock.calls[0][0];
    expect(Object.keys(opts).sort()).toEqual(NO_DC_KEYS); // exact key-set, no fabricated keys
    expect(opts.spellToHit).toBe(9); // 5 + 4 — cached 99 killed
    expect(opts.damageType).toBe('Fire');

    // Row 2: spellAbilities null → toHit falls to the :235 0-default (the ?. at :235/:237
    // survives too — without it this cast would TypeError).
    handleNoSavePath.mockClear();
    const bare = makeCaster({ spellAbilities: null });
    await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(bare));
    expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(0);

    // Row 3: no spellCastingAbility anywhere (spellCalc.js:157-159 proves the shape —
    // class.spell_casting_ability absent) → the cached toHit rides verbatim (:235 init).
    const noAbility = makeCaster({ spellAbilities: { toHit: 99, saveDc: 13, modifier: 6 } });
    await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(noAbility));
    expect(handleNoSavePath.mock.calls[1][0].spellToHit).toBe(99);
  });

  it('resolves spellCastingMod for the heal MOD byte from the fallback arms :262-271: ability-row override 4 (not cached 6), cached modifier 6, undefined-modifier ||0, and null-spellAbilities init 0', async () => {
    const cw = () => diskRow('Cure Wounds'); // REAL row {1:'1d8 + MOD'}, no dc → generic-heal seam

    // Row A: spellAbilities default overridden to Charisma (+4) matched at :264-267 → 4,
    // kills cached-modifier-first (:262 would give 6).
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { spellCastingAbility: 'Charisma', toHit: 99, saveDc: 13, modifier: 6 },
    })));
    expect(rollExpression).toHaveBeenCalledWith('1d8 + 4');

    // Row B: no spellCastingAbility, cached modifier 6 → :262 arm.
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { toHit: 99, saveDc: 13, modifier: 6 },
    })));
    expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 6');

    // Row C: modifier absent → :262 ||0 swallows undefined to 0 ('1d8 + undefined' mutant dies).
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { toHit: 99, saveDc: 13 },
    })));
    expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 0');

    // Row D: spellAbilities null → :948 default absent (no stamp on the disk row
    // either) so :264 is skipped; :262 ?.modifier → undefined → ||0 → 0.
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({ spellAbilities: null })));
    expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 0');
  });

  it('FLIPPED #1496 (fix#355(b)) Row E: truthy cantripSpellAbility ABSENT from the abilities list is LOUD — console.error names the defect, the MOD coalesces to spellAbilities.modifier per the massHealUtils.js getSpellCastingMod twin (:10-:22, cached 7 here), never the silent 0 the pre-fix if/else-if shipped, and the tolerant DC twin keeps the cached saveDc byte-unchanged', async () => {
    // Data-hole shape (attackCalc2024.js:28-:35 findAbility law: absent row = data
    // hole, log loudly, never fabricate): the featBuffService.js:617-lineage spell
    // stamp / spellAbilities default still NAMES Charisma while the abilities row is
    // stripped (e.g. Admin clear). MOD census #1348: this row's 7 is unique —
    // rows A-D gave 4/6/0/0; silent-0 and ability-swap mutants both die.
    const cw = diskRow('Cure Wounds');
    cw.spellCastingAbility = 'Charisma'; // stamp survives while the row does not
    const holed = makeCaster({
      abilities: makeAbilities({ Strength: 8, Dexterity: 12, Constitution: 14, Intelligence: 20, Wisdom: 16 }), // NO Charisma row
      spellAbilities: { spellCastingAbility: 'Charisma', toHit: 99, saveDc: 13, modifier: 7 },
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await executeSpellCast(cw, { targetName: 'Goblin' }, services(holed));
      const loud = spy.mock.calls.map(c => String(c[0])).filter(t => t.includes("cantripSpellAbility 'Charisma'"));
      expect(loud, 'the absent-ability data hole must console.error').toHaveLength(1);
      expect(loud[0]).toContain('computeSpellStats');
      expect(loud[0]).toContain('absent from playerStats.abilities');
      expect(loud[0]).toContain('massHealUtils getSpellCastingMod twin');
      // Lawful default = twin fallback (massHealUtils.js:18-:21), NOT 0:
      expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 7');
      // The DC twin is tolerant by design (:246-252 keeps the spellAbilities-derived
      // byte when the named row is absent — no recompute, no throw):
      expect(massSuggestionDc()[0]).toBe(13);
      // Normal path unchanged (quiet control): named row PRESENT → ability.bonus wins,
      // zero console noise from the new third arm.
      spy.mockClear();
      await executeSpellCast(diskRow('Cure Wounds'), { targetName: 'Goblin' }, services(makeCaster({
        spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 99, saveDc: 13, modifier: 7 },
      })));
      expect(spy.mock.calls.map(c => String(c[0])).filter(t => t.includes('cantripSpellAbility'))).toHaveLength(0);
      expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 5'); // INT +5 row beats cached 7
    } finally {
      spy.mockRestore();
    }
  });

  it('reads innate sorcery at :945 for (name, campaign) and applies the +1 ONLY at the adjudication-context seam :312 — REAL Friends disk row: active 17→18, inactive stays 17, and every other byte of the zero-damage rollDamage envelope (pre-innate 17 at :957 and in the cast log, explicit metamagicHeighten:false #1505, lowercase disk status byte) is exact', async () => {
    const envelope = (saveDc) => ({
      name: 'Friends', formula: '0', total: 0, rolls: [], modifier: 0,
      context: {
        targetName: 'Goblin', attackerName: 'SpellStatsWizard',
        spellSchool: 'Enchantment', saveDc,
        saveType: 'WIS', dcSuccess: 'none',
        metamagicHeighten: false, isCantrip: false,
        statusEffects: ['charmed'], // REAL disk byte (lowercase)
      },
    });

    // Row 1: innate ACTIVE.
    isInnateSorceryActive.mockReturnValue(true);
    const rollDamage = vi.fn();
    await executeSpellCast(diskRow('Friends'), { targetName: 'Goblin' }, services(makeCaster(), { rollDamage }));
    expect(isInnateSorceryActive).toHaveBeenCalledWith('SpellStatsWizard', CAMPAIGN);
    expect(handleMassSuggestion.mock.calls[0][1]).toBe(17); // :957 carries the PRE-innate DC
    expect(spellLogEntry().saveDC).toBe(17);
    expect(spellLogEntry().concentration).toBe(true);
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0]).toEqual(envelope(18)); // #1492: +1 on a numeric base

    // Row 2: innate INACTIVE — kills the always-+1 mutant at :312.
    isInnateSorceryActive.mockReturnValue(false);
    const rollDamage2 = vi.fn();
    await executeSpellCast(diskRow('Friends'), { targetName: 'Goblin' }, services(makeCaster(), { rollDamage: rollDamage2 }));
    expect(rollDamage2.mock.calls[0][0]).toEqual(envelope(17));
  });

  // THEME 2.5 UNIFORMITY (spell-DC family): computeSpellStats reads the ONE trunk
  // proficiency the Ioun Stone folds +1 into — so the stone raises the spell save
  // DC by 1. Delta face: makeCaster INT 20 (+5) at proficiency 4 → DC 17; the
  // stone's fold (proficiency 5) → 18. (The producer census above already pins
  // DC = 8 + mod + proficiency across W1/W2; this is the stone-delta expression.)
  it('THEME 2.5 uniformity: +1 trunk proficiency (Ioun Stone) raises the spell save DC by 1', async () => {
    const base = makeCaster();
    const stoned = { ...base, proficiency: base.proficiency + 1 };
    await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(base));
    const baseDc = handleMassSuggestion.mock.calls.at(-1)[1];
    await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(stoned));
    const stonedDc = handleMassSuggestion.mock.calls.at(-1)[1];
    expect(baseDc).toBe(17);
    expect(stonedDc).toBe(baseDc + 1);
  });

  // THEME 2.6 (owner ruling 2026-12-21, item 2.6b): the cast-lane hook.
  // resolveSpellBonusModifiers folds bonuses.spell_attack_bonus /
  // bonuses.spell_save_dc_bonus into the DOMINANT cast lane's toHit / saveDc
  // (computeSpellStats is executeSpellCast's single stats choke point). Until
  // this hook those RAW claims had ZERO consumers (magicItemsRawBonusAudit.test.js
  // names this build as their regression backstop). The no-modifier face is the
  // byte-identical census rows above (fixtures carry NO inventory → fold 0).
  describe('THEME 2.6 cast-lane hook — magic-item spell_attack_bonus / spell_save_dc_bonus', () => {
    const withItems = (items) => ({ ...makeCaster(), inventory: { magicItems: items } })

    it('spell_attack_bonus +2 moves spellToHit up 2 in the dominant lane (Staff of Power face: 9 → 11)', async () => {
      const staff = { name: 'Staff of Power', bonuses: { spell_attack_bonus: 2 } }
      await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([staff])))
      // Fire Bolt (no DC) → no-save seam; INT 5 + prof 4 = 9, +2 item = 11.
      expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(11)
    })

    it('spell_save_dc_bonus +2 moves spellSaveDc up 2 in the dominant lane (Robe of the Archmagi face: 17 → 19)', async () => {
      const robe = { name: 'Robe of the Archmagi', bonuses: { spell_save_dc_bonus: 2 } }
      await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([robe])))
      // 8 + INT 5 + prof 4 = 17, +2 item = 19 — at BOTH the mass-suggestion seam and the cast log.
      expect(handleMassSuggestion.mock.calls[0][1]).toBe(19)
      expect(spellLogEntry().saveDC).toBe(19)
    })

    it('both halves stack from one inventory (Staff attack +2 AND Robe DC +2)', async () => {
      const staff = { name: 'Staff of Power', bonuses: { spell_attack_bonus: 2 } }
      const robe = { name: 'Robe of the Archmagi', bonuses: { spell_save_dc_bonus: 2 } }
      await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([staff, robe])))
      expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(11)
      await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([staff, robe])))
      expect(handleMassSuggestion.mock.calls.at(-1)[1]).toBe(19)
    })

    it('control — an item WITHOUT spell bonuses folds zero (byte-identical to the no-item census rows)', async () => {
      // Ioun Stone of Protection declares bonuses.ac_bonus only — the hook must
      // ignore it exactly like a non-declaring item (toHit 9 / DC 17 unchanged).
      const protection = { name: 'Ioun Stone of Protection', bonuses: { ac_bonus: 1 } }
      await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([protection])))
      expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(9)
      await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([protection])))
      expect(handleMassSuggestion.mock.calls.at(-1)[1]).toBe(17)
    })

    it('no-fallback — a non-numeric spell_save_dc_bonus is refused loudly with ZERO fold', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const corrupt = { name: 'Corrupt Rod', bonuses: { spell_save_dc_bonus: 'two' } }
        await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([corrupt])))
        expect(handleMassSuggestion.mock.calls[0][1]).toBe(17) // zero fold — the refused row contributes nothing
        expect(errorSpy.mock.calls.map(c => String(c[0])).filter(t => t.includes('non-numeric spell_save_dc_bonus'))).toHaveLength(1)
      } finally {
        errorSpy.mockRestore()
      }
    })
  });
});
