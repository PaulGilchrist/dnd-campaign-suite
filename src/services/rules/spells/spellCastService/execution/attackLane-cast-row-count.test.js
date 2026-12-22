// @maintained-by-ai 2026-12-03
// ONE `spell` chronicle row per attack-spell commit (improve
// attack-spell-double-cast-row, 2026-12-03). Run AI's backlog witness: a
// sorcerer attack-spell commit stacked TWO `spell` rows — a compact chooser
// "actor line" (useMetamagicHandler / useActionSpellMetamagic confirm+skip,
// producers DELETED there) plus the canonical full-description row written
// here by logGenericSpellCast (:276-:295, called at :871). This lane pins the
// HUB half of the final shape: through the REAL executeSpellCast, the lane
// payload a sorcerer chooser hand-off ships (and the wizard row-click shape,
// identical downstream) lands EXACTLY ONE addEntry call — the canonical
// `type:'spell'` row carrying the chronicle-critical disclosure (what was
// cast, at what level, at what cost: spellName/spellLevel/castingTime/
// targetName/damageType/damageFormula/saveDC/concentration + the full
// description), and returns NO popup payload — the commit's visible seam
// stays the roll pipeline's staged result popup (Done law), nothing stacked.
// The chooser half (zero rows written by the hooks) is pinned by
// useSpellMetamagicFlow/metamagic-handler.psionic.test.js,
// useSpellMetamagicFlow.spellConfirm.test.js and
// useActionSpellMetamagic.{skip,confirm}.test.js.
// Harness mirrors execution-post-cast-lanes.cla389.test.js: every direct
// import of execution/index.js mocked at its REAL path (sibling factories
// byte-shaped); fetch stub serves the REAL disk rows (both rulesets).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => []),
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

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  gateForcecageTeleportAttempt: vi.fn(() => Promise.resolve(null)),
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

vi.mock('../../../core/spellDamageUtils.js', () => ({
  resolveSpellDamageWithTypes: vi.fn(() => ({ formula: '3d8', primaryType: 'Fire' })),
  // REAL noSavePath lane reads the slot rung through this twin seam.
  resolveSpellDamageAtLevel: vi.fn(() => '3d8'),
  // Ledger #7 (SESSION 34): the REAL noSavePath folds the '+ MOD' token through
  // this seam; these fixtures are MOD-less ('3d8'), so the fold is a pass-through.
  resolveDamageModToken: vi.fn((expr) => expr),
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
  // REAL noSavePath lane reads (the attack path runs unwrapped on purpose):
  isMagicMissile: (spell) => spell.name === 'Magic Missile',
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

vi.mock('./triggerSpellsGz.js', () => ({
  handleTrueSeeing: vi.fn(() => Promise.resolve({ handled: false })),
  handleArmorOfAgathys: vi.fn(() => Promise.resolve({ handled: false })),
  handleGuardianOfFaith: vi.fn(() => Promise.resolve({ handled: false })),
  handleFaithfulHound: vi.fn(() => Promise.resolve({ handled: false })),
  handleSymbol: vi.fn(() => Promise.resolve({ handled: false })),
  // LANE GZ family extension (ledger #4): the cast-burst fence leg is SYNC
  // (pure consumption) — the factory mirrors the production surface exactly.
  handleCastBurstFence: vi.fn(() => ({ handled: false })),
}));

vi.mock('./savePath.js', () => ({
  handleSavePath: vi.fn(() => Promise.resolve(null)),
}));

// The REAL no-save attack lane runs (integration-lane law, playbook §534):
// an attack-spell commit must reach rollAttack through the real module.
vi.mock('./noSavePath.js', async () => {
  const actual = await vi.importActual('./noSavePath.js');
  return { ...actual };
});

vi.mock('../../../features/spiritualWeaponService.js', () => ({
  activateSpiritualWeaponForce: vi.fn(() => Promise.resolve()),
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

const { addEntry } = await import('../../../../ui/logService.js');
const { resolveSpellDamageWithTypes } = await import('../../../core/spellDamageUtils.js');

const CAMPAIGN = 'test-campaign';

function diskRow(spells, name) {
  const row = spells.find(s => s.name === name);
  if (!row) throw new Error(`disk row missing: ${name}`);
  return row;
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 20,
    rules: '2024',
    ...overrides,
  };
}

async function castAttackSpell(spell, playerStats = makePlayerStats()) {
  const rollAttack = vi.fn();
  const result = await executeSpellCast(spell, {}, {
    rollAttack,
    rollDamage: vi.fn(),
    playerStats,
    getTargetInfo: async () => ({ name: 'ElderPaladin' }),
    campaignName: CAMPAIGN,
    mapName: null,
    characters: [],
  });
  return { result, rollAttack };
}

describe('executeSpellCast attack-spell lane — exactly ONE `spell` chronicle row per commit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined);
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '3d8', primaryType: 'Fire' });
    vi.stubGlobal('fetch', vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/2024/') ? spells2024 : spells5e),
    })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Chromatic Orb (REAL 2024 disk row, no dc, ranged spell attack): ONE type:spell addEntry with the canonical disclosure bytes, rollAttack reached, NO popup payload returned', async () => {
    const spell = diskRow(spells2024, 'Chromatic Orb');
    const { result, rollAttack } = await castAttackSpell(spell);

    // Row-count law: the hub writes exactly one log row per commit — the
    // canonical cast row. The deleted chooser duplicate used to stack on top
    // of THIS row; any new producer here lights this census up.
    expect(addEntry.mock.calls.length).toBe(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);

    const { timestamp, description, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toEqual({
      type: 'spell',
      characterName: 'TestCaster',
      targetName: 'ElderPaladin',
      spellName: 'Chromatic Orb',
      spellLevel: 1,
      castingTime: 'Action',
      damageType: 'Fire',
      damageFormula: '3d8',
      saveDC: null,
      concentration: false,
    });
    // The full description rides the canonical chronicle row (byte-shape the
    // wizard/save/heal/zone lanes keep byte-identical, criterion 4).
    expect(description).toContain('You hurl an orb of energy');

    // Attack lane entered for real: rollAttack is the commit's result-popup
    // seam (staged Done chain), and the hub itself returns NO payload — no
    // popup stacks on top of that seam.
    expect(rollAttack).toHaveBeenCalledTimes(1);
    expect(result ?? null).toBeNull();
  });

  it('Fire Bolt cantrip rung payload ({level: 17, baseLevel: 0}): still exactly ONE type:spell row (the current canonical shape, spellLevel 17 byte kept)', async () => {
    // Lane payload per playbook §534: damage auto-level stamps the caster's
    // progression rung into spell.level with baseLevel: 0 as the marker.
    const fb = diskRow(spells2024, 'Fire Bolt');
    resolveSpellDamageWithTypes.mockReturnValue({ formula: '4d10', primaryType: 'Fire' });
    const { result, rollAttack } = await castAttackSpell({ ...fb, level: 17, baseLevel: 0 });

    expect(addEntry.mock.calls.length).toBe(1);
    const [, entry] = addEntry.mock.calls[0];
    expect(entry.type).toBe('spell');
    expect(entry.spellName).toBe('Fire Bolt');
    expect(entry.spellLevel).toBe(17);
    expect(entry.castingTime).toBe('Action');
    expect(entry.damageFormula).toBe('4d10');
    expect(rollAttack).toHaveBeenCalledTimes(1);
    expect(result ?? null).toBeNull();
  });

  it('5e-rules attack spell (REAL 5e disk row): same single-row census (dual-ruleset twin, one shared producer)', async () => {
    const spell = diskRow(spells5e, 'Chromatic Orb') ?? diskRow(spells5e, 'Fire Bolt');
    const { result } = await castAttackSpell(spell, makePlayerStats({ rules: '5e' }));
    expect(addEntry.mock.calls.length).toBe(1);
    expect(addEntry.mock.calls[0][1].type).toBe('spell');
    expect(result ?? null).toBeNull();
  });
});
