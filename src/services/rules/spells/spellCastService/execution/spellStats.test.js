// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:07:52
/* ------------------------------------------------------------------ */
/*  spellStats lane — the computeSpellStats PRODUCER face of           */
/*  execution/index.js (computeSpellStats + its resolveSpellBonus-     */
/*  Modifiers twin). There is no spellStats.js module; this file       */
/*  names the lane, the unit is index.js's stats block, pinned         */
/*  THROUGH executeSpellCast at its pass-through seams:                */
/*    handleMassSuggestion(spell, spellSaveDc, ...) — every cast DC   */
/*    handleNoSavePath({ spellToHit, spellCastingMod, ... }) — no-DC   */
/*           rows (exact opts key-set, no fabricated keys)             */
/*    rollExpression('<expr + MOD>') via applyRolledHeal — the        */
/*           spellCastingMod byte (Cure Wounds '1d8 + MOD' heal lane)  */
/*    runStatusEffectsFallback context.saveDc — adjudication innate    */
/*           +1 (isInnateSorceryActive(name, campaign) read at the     */
/*           executeSpellCast top)                                      */
/*    logGenericSpellCast — saveDC (pre-innate)                        */
/*  Boundary (declared in spellCastService.execute.test.js /           */
/*  spellCastService.test.js): outer lanes send STALE sentinels        */
/*  (toHit 99 / saveDc 13) and prove TRANSPORT; this lane owns the     */
/*  arithmetic that produces them. Cross-file owners (never re-grown   */
/*  here): savePath.js innate +1 twins → savePath-single-target /      */
/*  savePath-aoe-meta; cached-saveDc verbatim arm →                    */
/*  spellCastService.test.js + index.magicalAmbushTransport.test.js;   */
/*  metaCtx caller purity → index.generic-metaCtx.test.js; psychic-    */
/*  inert components byte → spellCastService.psychic-optin.test.js;    */
/*  THEME 2.5 Ioun Stone proficiency_bonus fold →                      */
/*  rules.getPlayerStats.test.js (this lane pins only the              */
/*  DC = 8 + mod + proficiency READ); the cantripSpellAbility-absent   */
/*  LOUD coalesce is delegated HERE by                                 */
/*  spellCastService.healingEdgeCases.test.js.                         */
/*                                                                     */
/*  Pins: #481 Class A (gated item 2) the spellSaveDc corrupt-row     */
/*  fabrication REFUSED — the cached builder DC + the book-true       */
/*  ability recompute (8 + ability mod + prof) are the ONLY lawful   */
/*  faces; a DC-less row → loud throw before any seam byte (the #1473 */
/*  "always numeric" 8+prof computed arm and the #1500 proficiency    */
/*  guard are RETIRED/subsumed — the DC guard subsumes it); #1492 the */
/*  innate +1 rides a numeric base (17→18) — the NaN-latent face lives */
/*  in savePath.js, not here; #1501/#1478 the spell.spellCastingAbility */
/*  stamp (featBuffService.js lineage) beats the spellAbilities        */
/*  default and recomputes toHit/DC/mod from the named ability row;    */
/*  #1505 metamagicHeighten arrives as an explicit `false` byte (applyCastSeamAmbush fold); #1496/fix#355(b) */
/*  FLIP: a truthy cantripSpellAbility ABSENT from abilities is LOUD    */
/*  (console.error names the defect) and coalesces to                  */
/*  spellAbilities.modifier per the massHealUtils getSpellCastingMod   */
/*  twin — never a silent 0; THEME 2.6 magic-item spell_attack_bonus / */
/*  spell_save_dc_bonus fold (magicItemsRawBonusAudit.test.js pins the */
/*  RAW data and names this build as their regression backstop).       */
/*                                                                     */
/*  Fixtures: REAL disk rows (drift-throw if a row disappears) +      */
/*  runtime PlayerStats shape (abilities:[{name,bonus}] as computed by */
/*  rulesFactory's PlayerStats; bonus = RAW floor((score-10)/2)).      */
/*  Mutually distinguishable #1348: massSuggestion-seam DC census      */
/*  15/17/14 (T1 rows 1-3 — the old 10 fabrication arm is REFUSED)     */
/*  + 13 data-hole twin (T5), noSavePath spellToHit census 9/refused/  */
/*  99 (T3 rows 1-3), MOD-byte census '1d8 + 4'/'1d8 + 6'/'1d8 + 0'/   */
/*  refused (T4) + 7 hole / +5 control (T5), adjudication-context      */
/*  saveDc census 18/17 (T6).                                          */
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
  spellAbilities: { toHit: 99, modifier: 6 }, // no saveDc, no spellCastingAbility — cached-absent arm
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

describe('executeSpellCast — computeSpellStats producer (the stats choke point)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); // keeps factory impls; re-stamp the two test-mutated ones
    isInnateSorceryActive.mockReturnValue(false);
  });

  it('recomputes spellSaveDc at every producer arm — the spell stamp beats the caster default (WIS 15 vs INT 17 at the massSuggestion seam AND the cast log), a stamp WITHOUT a cached saveDc rebuilds book-true (8 + ability mod + prof — the only lawful rebuild), stale cached saveDc 13 never survives an ability recompute, and playerStats inputs are never mutated', async () => {
    const stats = makeCaster();
    const statsSnapshot = cloneDeep(stats);

    // Row 1: spell.spellCastingAbility stamp (featBuffService.js stamp lineage, #1501/#1478)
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

    // Row 3: stamp WITHOUT a cached saveDc OR a caster default (W2 carries NEITHER
    // spellAbilities.saveDc NOR spellAbilities.spellCastingAbility) — the stamp's
    // ability row is the book-true rebuild (8 + INT 4 + prof 2); kills a "stamp
    // honoured only when a cached DC/default exists" mutant AND the retired
    // `8 + proficiency` fabrication (Class A gated item 2 — the old corrupt arm
    // shipped DC 10 here; the DC-less-no-stamp refusal is pinned in the throw test
    // below). The arithmetic is ruleset-invariant (only lookupFullSpell's URL
    // differs, owned elsewhere).
    const fb2024 = diskRow('Fireball', '2024');
    fb2024.spellCastingAbility = 'Intelligence';
    await executeSpellCast(fb2024, { targetName: 'Goblin' }, services(W2()));
    expect(massSuggestionDc()[2]).toBe(14); // 8 + INT 4 + prof 2

    // purity (#1479): the caller owns every input object — compute mutates none.
    // (metaCtx caller purity is owned by index.generic-metaCtx.test.js; the
    // psychic-inert components byte by spellCastService.psychic-optin.test.js.)
    expect(stats).toEqual(statsSnapshot);
  });

  it('throws and aborts the cast before the early chain and the cast log when NO DC face resolves — no cached saveDc AND no book-true recompute (the retired 8+proficiency fabrication refused; the #1500 proficiency guard is subsumed — proficiency presence is irrelevant)', async () => {
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `8 + proficiency` corrupt-row tail DROPPED the spellcasting-ability
    // modifier — #1473's "always numeric" contract fabricated the lower DC
    // (DC 10 for W2). The cached builder DC + the book-true ability recompute
    // are the only lawful faces; neither resolving = corrupt row → loud refusal.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Shape 1: W2 — no cached saveDc, no spellCastingAbility anywhere, and
      // proficiency nulled (the OLD guard's fixture: it threw here; the new
      // guard refuses on the ABSENT DC — proficiency irrelevant).
      const stats1 = W2();
      stats1.proficiency = null;
      await expect(
        executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(stats1)),
      ).rejects.toThrow('spell save DC is required for spell casting');
      // Shape 2: W2 with proficiency PRESENT — the old `8 + proficiency` tail
      // FABRICATED DC 10 (8 + prof 2) here; now refused, zero downstream bytes.
      await expect(
        executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(W2())),
      ).rejects.toThrow('spell save DC is required for spell casting');
      expect(spy.mock.calls.map(c => c[0])).toContain('[spellCast] executeSpellCast: spell save DC is missing (no cached builder DC, no book-true ability recompute) — refusing to fabricate a DC (corrupt character row):');
      expect(handleMassSuggestion).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled(); // the cast log sits after the stats call — the guard aborts before any byte lands
    } finally {
      spy.mockRestore();
    }
  });

  it('derives handleNoSavePath.spellToHit from the surviving arms: recomputed INT row 5+4=9 beats the stale cached 99, a caster with null spellAbilities is REFUSED loudly before the seam (the corrupt row never reaches it), and a caster with NO spellCastingAbility keeps its cached toHit verbatim', async () => {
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

    // Row 2: spellAbilities null → the corrupt row is REFUSED loudly (Class A
    // gated item 2: no cached DC + no book-true recompute → throw before any
    // seam byte; the old shape cast on with the fabricated toHit-0 default).
    // The ?. guard still executes without TypeError — the rejection carries the
    // DC-guard message, never a TypeError.
    handleNoSavePath.mockClear();
    const bare = makeCaster({ spellAbilities: null });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(bare)))
        .rejects.toThrow('spell save DC is required for spell casting');
    } finally {
      spy.mockRestore();
    }
    expect(handleNoSavePath).not.toHaveBeenCalled();

    // Row 3: no spellCastingAbility anywhere (spellCalc.js only sets the key when
    // class.spell_casting_ability exists) → the cached toHit rides verbatim.
    // (Row 2 refuses before the seam, so this cast is the FIRST no-save call.)
    const noAbility = makeCaster({ spellAbilities: { toHit: 99, saveDc: 13, modifier: 6 } });
    await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(noAbility));
    expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(99);
  });

  it('resolves spellCastingMod for the heal MOD byte from the fallback arms: ability-row override 4 (not cached 6), cached modifier 6, undefined-modifier ||0, and null-spellAbilities REFUSED loudly (the corrupt row never reaches the heal seam)', async () => {
    const cw = () => diskRow('Cure Wounds'); // REAL row {1:'1d8 + MOD'}, no dc → generic-heal seam

    // Row A: spellAbilities default overridden to Charisma (+4) matched at the
    // ability arm → 4, kills cached-modifier-first (would give 6).
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { spellCastingAbility: 'Charisma', toHit: 99, saveDc: 13, modifier: 6 },
    })));
    expect(rollExpression).toHaveBeenCalledWith('1d8 + 4');

    // Row B: no spellCastingAbility, cached modifier 6 → the cached-modifier arm.
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { toHit: 99, saveDc: 13, modifier: 6 },
    })));
    expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 6');

    // Row C: modifier absent → the ||0 swallows undefined to 0 ('1d8 + undefined' mutant dies).
    await executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({
      spellAbilities: { toHit: 99, saveDc: 13 },
    })));
    expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 0');

    // Row D: spellAbilities null → the corrupt row is REFUSED loudly (Class A
    // gated item 2: no cached DC + no book-true recompute → the cast never
    // reaches the heal seam — no MOD byte, no '1d8 + 0' from a null container;
    // the ||0 MOD face stays pinned by Row C, where a cached DC proves the row
    // lawful). The old shape cast on with the fabricated init-0 byte.
    const callsBeforeD = rollExpression.mock.calls.length;
    const spyD = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(executeSpellCast(cw(), { targetName: 'Goblin' }, services(makeCaster({ spellAbilities: null }))))
        .rejects.toThrow('spell save DC is required for spell casting');
    } finally {
      spyD.mockRestore();
    }
    expect(rollExpression.mock.calls).toHaveLength(callsBeforeD); // the refused cast rolls NOTHING
  });

  it('FLIPPED #1496 (fix#355(b)) Row E: truthy cantripSpellAbility ABSENT from the abilities list is LOUD — console.error names the defect, the MOD coalesces to spellAbilities.modifier per the massHealUtils getSpellCastingMod twin (cached 7 here), never the silent 0 the pre-fix if/else-if shipped, and the tolerant DC twin keeps the cached saveDc byte-unchanged', async () => {
    // Data-hole shape (attackCalc2024.js findAbility law: absent row = data
    // hole, log loudly, never fabricate): the featBuffService.js-lineage spell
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
      // Lawful default = twin fallback (massHealUtils.js getSpellCastingMod), NOT 0:
      expect(rollExpression).toHaveBeenLastCalledWith('1d8 + 7');
      // The DC twin is tolerant by design (the cached-absent arm keeps the
      // spellAbilities-derived byte when the named row is absent — no recompute, no throw):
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

  it('reads innate sorcery at the cast top for (name, campaign) and applies the +1 ONLY at the runStatusEffectsFallback seam — REAL Friends disk row: active 17→18, inactive stays 17, and every other byte of the zero-damage rollDamage envelope (pre-innate 17 at the massSuggestion seam and in the cast log, explicit metamagicHeighten:false #1505, lowercase disk status byte) is exact', async () => {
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
    expect(handleMassSuggestion.mock.calls[0][1]).toBe(17); // the massSuggestion seam carries the PRE-innate DC
    expect(spellLogEntry().saveDC).toBe(17);
    expect(spellLogEntry().concentration).toBe(true);
    expect(rollDamage).toHaveBeenCalledTimes(1);
    expect(rollDamage.mock.calls[0][0]).toEqual(envelope(18)); // #1492: +1 on a numeric base

    // Row 2: innate INACTIVE — kills the always-+1 mutant at the fallback seam.
    isInnateSorceryActive.mockReturnValue(false);
    const rollDamage2 = vi.fn();
    await executeSpellCast(diskRow('Friends'), { targetName: 'Goblin' }, services(makeCaster(), { rollDamage: rollDamage2 }));
    expect(rollDamage2.mock.calls[0][0]).toEqual(envelope(17));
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

    it('declared halves fold into the dominant lane and STACK from one inventory (Staff attack +2 → toHit 11, Robe DC +2 → saveDc 19 at the seam AND the log); an item WITHOUT spell bonuses folds zero', async () => {
      const staff = { name: 'Staff of Power', bonuses: { spell_attack_bonus: 2 } }
      const robe = { name: 'Robe of the Archmagi', bonuses: { spell_save_dc_bonus: 2 } }
      // Fire Bolt (no DC) → no-save seam; INT 5 + prof 4 = 9, +2 item = 11.
      await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([staff, robe])))
      expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(11)
      // Fireball → massSuggestion seam + cast log; 8 + INT 5 + prof 4 = 17, +2 item = 19.
      await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([staff, robe])))
      expect(handleMassSuggestion.mock.calls.at(-1)[1]).toBe(19)
      expect(spellLogs().at(-1).saveDC).toBe(19)
      // Control — Ioun Stone of Protection declares bonuses.ac_bonus only: the hook
      // must ignore it exactly like a non-declaring item (toHit 9 / DC 17 unchanged,
      // byte-identical to the no-item census rows).
      const protection = { name: 'Ioun Stone of Protection', bonuses: { ac_bonus: 1 } }
      await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([protection])))
      expect(handleNoSavePath.mock.calls[1][0].spellToHit).toBe(9)
      await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([protection])))
      expect(handleMassSuggestion.mock.calls.at(-1)[1]).toBe(17)
    })

    it('no-fallback — a non-numeric spell_attack_bonus / spell_save_dc_bonus is refused loudly with ZERO fold (each key)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        const corruptAttack = { name: 'Corrupt Rod', bonuses: { spell_attack_bonus: 'two' } }
        await executeSpellCast(diskRow('Fire Bolt'), { targetName: 'Goblin' }, services(withItems([corruptAttack])))
        expect(handleNoSavePath.mock.calls[0][0].spellToHit).toBe(9) // zero fold — the refused row contributes nothing
        expect(errorSpy.mock.calls.map(c => String(c[0])).filter(t => t.includes('non-numeric spell_attack_bonus'))).toHaveLength(1)

        errorSpy.mockClear()
        const corruptDc = { name: 'Corrupt Rod', bonuses: { spell_save_dc_bonus: 'two' } }
        await executeSpellCast(diskRow('Fireball'), { targetName: 'Goblin' }, services(withItems([corruptDc])))
        expect(handleMassSuggestion.mock.calls.at(-1)[1]).toBe(17) // zero fold
        expect(errorSpy.mock.calls.map(c => String(c[0])).filter(t => t.includes('non-numeric spell_save_dc_bonus'))).toHaveLength(1)
      } finally {
        errorSpy.mockRestore()
      }
    })
  });
});
