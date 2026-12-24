// @maintained-by-ai 2026-12-03
/* ------------------------------------------------------------------ */
/*  Cantrip-lane → Globe-gate INTEGRATION pin                          */
/*  (bug-globe-of-invulnerability-lets-cantrips-through)               */
/*                                                                     */
/*  The unit lane (blockChecks.test.js G1) pins the PURE gate against  */
/*  hand-trimmed payloads. The face that escaped: every live cantrip   */
/*  cast lane delivers the damage-auto-level shape — the producer      */
/*  sites (SpellDetailPopup.jsx handleCast :508, useSpellMetamagicGates*/
/*  resolveCantripAutoLevel + queueSorceryMetamagic/handleNonSorcerer  */
/*  Cast, prepareSpellCast cantrip branch) stamp the caster's damage-  */
/*  progression RUNG into spell.level (17 for a lv20 caster) and carry */
/*  baseLevel: 0 as the cantrip marker. The gate's old                */
/*  spell.level ?? baseLevel ?? 1 read 17 — and 17 <= 5 is false, so   */
/*  Fire Bolt/Ray of Frost rolled attack + damage + hp_change through  */
/*  an active globe_barrier while Magic Missile (level 1, no rung      */
/*  stamp) blocked honestly. HERE the hub runs the REAL gate against   */
/*  the lane's exact payload derived from REAL disk bytes.             */
/*                                                                     */
/*  Boundary (do not duplicate): execution-block-checks.test.js owns   */
/*  the hub chain with gates MOCKED; blockChecks.test.js owns the gate */
/*  internals byte-for-byte. This lane owns only the lane→gate shape   */
/*  contract end-to-end: executeSpellCast real-chain refusal, exact    */
/*  (level 0) row/popup bytes, zero rolls, disk-threshold consult on   */
/*  the caster's ruleset (both rulesets share this one gate), and the  */
/*  no-over-block control (unprotected target continues past the       */
/*  block chain and exits at the Silence gate).                        */
/* ------------------------------------------------------------------ */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/* ------------------------------------------------------------------ */
/*  Mocks — copied from execution-block-checks.test.js EXCEPT          */
/*  './blockChecks.js', which stays REAL (that is the whole point).    */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((_playerName, _key, _campaignName) => undefined),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// The real gate's disk-threshold read (#1466): Globe row bytes mirror
// public/data/spells.json + public/data/2024/spells.json automation blocks.
vi.mock('../../../../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(async () => [
    { name: 'Globe of Invulnerability', level: 6, automation: { type: 'globe_of_invulnerability', duration: 'Concentration, up to 1 minute', auraRange: 10, maxBlockedSpellLevel: 5 } },
  ]),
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
  triggerPostCastSelfHeals: vi.fn(() => Promise.resolve({})),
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

vi.mock('../../../../automation/handlers/class-warlock/psychicSpellsHandler.js', () => ({
  getPsychicSpellsConfig: vi.fn(() => null),
}));

// getActiveBuffs feeds the REAL checkBlockedBySpellcastingBuff pre-gate (empty).
vi.mock('../../../../combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(() => ({ formula: '4d10', primaryType: 'Fire' })),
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

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../automation/handlers/spells/mazeHandler.js', () => ({
  isMazeBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/banishmentHandler.js', () => ({
  isBanishmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/imprisonmentHandler.js', () => ({
  isImprisonmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/windWalkService.js', () => ({
  isWindWalkReverting: vi.fn(() => false),
}));

vi.mock('../../../../automation/common/refusalLog.js', () => ({
  logFeatureRefusal: vi.fn(),
  featureSlug: vi.fn((name) => String(name || 'action')),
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

vi.mock('./triggerSpells.js', () => {
  const declined = () => vi.fn(() => Promise.resolve({ handled: false }));
  return {
    handleRegenerate: declined(),
    handleSeeInvisibility: declined(),
    handleFleshToStone: declined(),
    handleHoldMonster: declined(),
    handleBanishment: declined(),
    handleConfusion: declined(),
    handleMaze: declined(),
    handlePowerWordStun: declined(),
    handleHypnoticPattern: declined(),
    handleSlow: declined(),
    handleBane: declined(),
    handleBless: declined(),
    handleBeaconOfHope: declined(),
    handleMassSuggestion: declined(),
    handleSuggestion: declined(),
    handleCommand: declined(),
    handleOttoDance: declined(),
    handleResilientSphere: declined(),
    handleBlur: declined(),
    handleExpeditiousRetreat: declined(),
    handleFriends: declined(),
    handleCrownOfMadness: declined(),
    handleAnimalFriendship: declined(),
    handleDominateBeast: declined(),
    handleDominateMonster: declined(),
    handleDominatePerson: declined(),
    handleRayOfEnfeeblement: declined(),
    handleCompelledDuel: declined(),
    handleGlobeOfInvulnerability: declined(),
    handleForcecage: declined(),
    handleStinkingCloud: declined(),
    handleSleetStorm: declined(),
    handleFaerieFire: declined(),
    handleTashasHideousLaughter: declined(),
    handleImprisonment: declined(),
    handleHeroism: declined(),
    handleHolyAura: declined(),
    handleLongstrider: declined(),
    handleSpareTheDying: declined(),
    handleEnhanceAbility: declined(),
    handleMassCureWounds: declined(),
    handleMassHealingWord: declined(),
    handlePrayerOfHealing: declined(),
    handleFalseLife: declined(),
    handleRemoveCurse: declined(),
    handleProtectionFromEnergy: declined(),
    handleProtectionFromPoison: declined(),
    handleResistance: declined(),
    handleGenericAutomation: declined(),
  };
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

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

/* ------------------------------------------------------------------ */
/*  SUT import after mocks                                             */
/* ------------------------------------------------------------------ */

import { executeSpellCast } from './index.js';

const { getRuntimeValue, setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { loadSpells } = await import('../../../../ui/dataLoader.js');
const { getSilenceSource, isCreatureInSilenceZone } = await import('../../../features/silenceService.js');

/* ------------------------------------------------------------------ */
/*  Live lane payload builders — derived from REAL disk bytes so the   */
/*  pin rots LOUDLY if the cantrip's authored data shape moves.        */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';
const CASTER = { name: 'AberrantSorcerer', rules: '2024', level: 20 };
const GLOBE_SOURCE = 'DivinationWizard';
const PROTECTED = 'HexWarlock';

const disk2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));

// Mirrors the producers' rung pick (resolveCantripAutoLevel /
// SpellDetailPopup.cantripAutoLevel): charDmg table first, else slotDmg;
// highest key ≤ caster level.
function cantripAutoLevel(diskRow, casterLevel) {
  const charDmg = diskRow.damage?.damage_at_character_level;
  const slotDmg = diskRow.damage?.damage_at_slot_level;
  const dmgObj = (charDmg && Object.keys(charDmg).length) ? charDmg : (slotDmg && Object.keys(slotDmg).length) ? slotDmg : null;
  if (!dmgObj) return null;
  const levels = Object.keys(dmgObj).map(Number).sort((a, b) => a - b);
  const applicable = levels.filter(l => l <= casterLevel);
  return applicable.length ? Math.max(...applicable) : null;
}

// The EXACT object handleCast → gateMetamagic → (queueSorceryMetamagic →
// prepareSpellCast) → onExecute → executeSpellCast receives for a lv20
// caster's Fire Bolt / Ray of Frost press.
function cantripLaneSpell(name) {
  const diskRow = disk2024.find(s => s?.name === name);
  expect(diskRow, `${name} absent from 2024 disk`).toBeTruthy();
  expect(diskRow.level).toBe(0);
  const rung = cantripAutoLevel(diskRow, CASTER.level);
  expect(rung, `${name} disk row lost its damage-progression table`).toBeTruthy();
  expect(rung).toBeGreaterThan(5); // pre-fix this rung defeated the gate
  return { ...diskRow, level: rung, baseLevel: 0 };
}

function globeTeRows(target = PROTECTED) {
  // globeOfInvulnerabilityHandler.js te bytes — the live rows cast at :21:31.
  return [{ target, effect: 'globe_barrier', source: GLOBE_SOURCE, duration: 'globe_duration' }];
}

function makeOpts(caster = CASTER, targetName = PROTECTED) {
  return {
    rollAttack: vi.fn(),
    rollDamage: vi.fn(),
    playerStats: {
      name: caster.name,
      rules: caster.rules,
      level: caster.level,
      abilities: [{ name: 'Charisma', bonus: 5 }],
      proficiency: 6,
      spellAbilities: { spellCastingAbility: 'Charisma', toHit: 11, saveDc: 19, modifier: 5 },
      automation: { passives: [] },
    },
    getTargetInfo: vi.fn(async () => ({ name: targetName })),
    campaignName: CAMPAIGN,
  };
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('executeSpellCast — cantrip cast lane vs REAL Globe gate (live-shape integration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSpells.mockImplementation(async () => [
      { name: 'Globe of Invulnerability', level: 6, automation: { type: 'globe_of_invulnerability', duration: 'Concentration, up to 1 minute', auraRange: 10, maxBlockedSpellLevel: 5 } },
    ]);
    getSilenceSource.mockReturnValue(null);
    isCreatureInSilenceZone.mockReturnValue(false);
  });

  it('blocks Fire Bolt auto-level lane payload (level: 17 damage rung, baseLevel: 0) at the globe target with the exact (level 0) row + popup, consulting the disk threshold on the caster ruleset, and rolls NOTHING', async () => {
    const spell = cantripLaneSpell('Fire Bolt');
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return globeTeRows();
      return [];
    });
    const opts = makeOpts();

    const result = await executeSpellCast(spell, {}, opts);

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Globe of Invulnerability',
          description: 'Fire Bolt (level 0) is blocked by Globe of Invulnerability protecting HexWarlock.',
        },
      },
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [logCampaign, entry] = addEntry.mock.calls[0];
    expect(logCampaign).toBe(CAMPAIGN);
    expect({ ...entry, timestamp: undefined }).toEqual({
      type: 'automation',
      creatureName: GLOBE_SOURCE,
      name: 'Globe of Invulnerability',
      description: 'Fire Bolt (level 0) from AberrantSorcerer blocked — target is protected by Globe of Invulnerability.',
      timestamp: undefined,
    });
    expect(typeof entry.timestamp).toBe('number');
    // Threshold consulted from disk on the caster's ruleset (2024 Globe row).
    expect(loadSpells).toHaveBeenCalledTimes(1);
    expect(loadSpells).toHaveBeenCalledWith('2024');
    // The refusal short-circuits the whole hub: only the gate's own store read
    // ran, and zero dice.
    expect(getRuntimeValue.mock.calls).toEqual([['campaign', 'targetEffects']]);
    expect(getSilenceSource).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  it('blocks the Ray of Frost lane payload identically and obeys a MUTATED 5e disk threshold (rung 17 > 2 still passes the gate)', async () => {
    const spell = cantripLaneSpell('Ray of Frost');
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return globeTeRows();
      return [];
    });
    const opts = makeOpts();

    const result = await executeSpellCast(spell, {}, opts);

    expect(result.automationPopup.payload.description).toBe('Ray of Frost (level 0) is blocked by Globe of Invulnerability protecting HexWarlock.');
    expect(addEntry.mock.calls[0][1].description).toBe('Ray of Frost (level 0) from AberrantSorcerer blocked — target is protected by Globe of Invulnerability.');
    expect(loadSpells).toHaveBeenCalledWith('2024');
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();

    // Disk authority: threshold 2 — a level-0 cantrip is still ≤ 2 and blocks.
    loadSpells.mockImplementation(async () => [
      { name: 'Globe of Invulnerability', level: 6, automation: { type: 'globe_of_invulnerability', duration: 'Concentration, up to 1 minute', auraRange: 10, maxBlockedSpellLevel: 2 } },
    ]);
    const opts5e = makeOpts({ name: 'AberrantSorcerer', rules: '5e', level: 20 });
    const result5e = await executeSpellCast({ ...spell, level: 17, baseLevel: 0 }, {}, opts5e);
    expect(result5e.automationPopup.payload.description).toBe('Ray of Frost (level 0) is blocked by Globe of Invulnerability protecting HexWarlock.');
    expect(loadSpells).toHaveBeenLastCalledWith('5e');
  });

  it('control: the leveled Magic Missile payload (live sheet cast at level 1) still blocks with the (level 1) bytes — the fix does not retarget the leveled lane', async () => {
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return globeTeRows();
      return [];
    });
    const opts = makeOpts();

    const result = await executeSpellCast({ name: 'Magic Missile', level: 1, baseLevel: undefined, casting_time: '1 action', components: ['V', 'S'] }, {}, opts);

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Globe of Invulnerability',
          description: 'Magic Missile (level 1) is blocked by Globe of Invulnerability protecting HexWarlock.',
        },
      },
    });
    expect(addEntry.mock.calls[0][1].description).toBe('Magic Missile (level 1) from AberrantSorcerer blocked — target is protected by Globe of Invulnerability.');
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });

  it('no over-blocking: the identical Fire Bolt rung payload against an UNPROTECTED target passes the whole block chain and the hub continues (exits at the armed Silence gate, still zero rolls)', async () => {
    const spell = cantripLaneSpell('Fire Bolt');
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'campaign' && prop === 'targetEffects') return globeTeRows('Nobody');
      return [];
    });
    getSilenceSource.mockReturnValue('SilenceCaster');
    isCreatureInSilenceZone.mockReturnValue(true);
    const opts = makeOpts();

    const result = await executeSpellCast(spell, {}, opts);

    // The Globe gate returned null — the hub ran PAST the block chain and died
    // at the Silence gate (its payload bytes are owned elsewhere; only the
    // exit point proves the cantrip was NOT over-blocked).
    expect(result.automationPopup.payload.name).toBe('Silence');
    expect(result.automationPopup.payload.name).not.toBe('Globe of Invulnerability');
    expect(addEntry.mock.calls.every(([, e]) => e.name !== 'Globe of Invulnerability')).toBe(true);
    expect(opts.rollAttack).not.toHaveBeenCalled();
    expect(opts.rollDamage).not.toHaveBeenCalled();
  });
});
