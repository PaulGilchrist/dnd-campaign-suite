// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — hub-leg end-to-end pins.
//
// Proves the ./triggerSpellsGz.js legs sit on the RIGHT chains of
// executeSpellCast and consume the cast BEFORE the generic damage/save
// paths (the pre-lane misclick this lane fixed: Guardian of Faith fired
// its 20-Radiant DEX save burst at CAST TIME through savePath; Faithful
// Hound rolled its 4d8 and Armor of Agathys its 5 Cold through
// noSavePath; True Seeing cast with zero effect).
//
// Mock strategy: ./triggerSpells.js keeps its exhaustive factory (the hub
// imports it); ./triggerSpellsGz.js stays REAL so the hub→leg wiring is
// exercised — mocking only the leaf's executeHandler import keeps every GZ
// handler module out of the graph. The rider-surface mocks below neuter
// post-cast effects so these pins assert ONLY chain placement.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const automationBarrel = vi.hoisted(() => ({ executeHandler: vi.fn(async () => null) }));
vi.mock('../../../../automation/index.js', () => automationBarrel);

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeValue: vi.fn(async () => {}),
  setRuntimeObject: vi.fn(async () => {}),
  deleteRuntimeKey: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
  getStore: vi.fn(() => new Map()),
}));

vi.mock('../../../combat/damageUtils.js', () => ({ getCombatContext: vi.fn(async () => null) }));
vi.mock('../../../../../services/encounters/combatData.js', () => ({ getCombatSummary: vi.fn(() => null), loadCombatSummary: vi.fn(async () => null), getCurrentCombatRound: vi.fn(() => 1) }));
vi.mock('../../../features/healingWordService.js', () => ({ triggerHealingWord: vi.fn(async () => null) }));
vi.mock('../../postCastHealService.js', () => ({ triggerPostCastSelfHeals: vi.fn(async () => null), triggerPostCastAllyHeals: vi.fn(async () => null) }));
vi.mock('../../../features/smiteOfProtectionService.js', () => ({ triggerSmiteOfProtection: vi.fn(async () => null) }));
vi.mock('../../../features/inspiringSmiteService.js', () => ({ triggerInspiringSmite: vi.fn(async () => null) }));
vi.mock('../../../features/primalCompanionSpellShareService.js', () => ({ triggerPrimalCompanionSpellShare: vi.fn(async () => null) }));
vi.mock('../../../features/wildMagicSurgeService.js', () => ({ triggerWildMagicSurge: vi.fn(async () => null) }));
vi.mock('../../postCastRiderService.js', () => ({ triggerBewitchingMagic: vi.fn(async () => null), triggerPostCastRiderSaves: vi.fn(async () => null), triggerSpellThief: vi.fn(async () => null), getEmpoweredEvocationFeatures: vi.fn(() => false), getEmpoweredEvocationIntMod: vi.fn(() => 0) }));
vi.mock('../../../features/confusionService.js', () => ({ triggerConfusion: vi.fn(async () => null) }));
vi.mock('../../../features/silenceService.js', () => ({ getSilenceSource: vi.fn(() => null), isCreatureInSilenceZone: vi.fn(() => false) }));
vi.mock('../../../features/friendsService.js', () => ({ endFriendsOnHostileAction: vi.fn() }));
vi.mock('../../../features/invisibilityService.js', () => ({ endInvisibilityOnHostileAction: vi.fn() }));
vi.mock('../../../combat/buffs/buffService.js', () => ({ isInnateSorceryActive: vi.fn(() => false) }));
vi.mock('../../../core/spellDamageUtils.js', () => ({ resolveSpellDamageWithTypes: vi.fn(() => null) }));
vi.mock('../../../../../services/combat/automation/automationService.js', () => ({ resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })), hasHealingMaximizationForTarget: vi.fn(() => false), hasRerollHealingOnes: vi.fn(() => false), markFortifiedHealthUsedIfGranted: vi.fn(), getEmpoweredEvocationFeatures: vi.fn(() => false), getEmpoweredEvocationIntMod: vi.fn(() => 0), evaluateAutoExpression: vi.fn(() => 0), resolveNumericExpression: vi.fn(() => 0) }));
vi.mock('../../../../dice/diceRoller.js', () => ({ rollExpression: vi.fn(() => null), rollExpressionMaximized: vi.fn(() => null), applyHealingRerollOnes: vi.fn(() => ({ displayRolls: [], originalRolls: [] })) }));
vi.mock('./blockChecks.js', () => ({ checkGlobeOfInvulnerability: vi.fn(() => null), checkForcecageBlocked: vi.fn(() => null), checkBlockedBySpellcastingBuff: vi.fn(() => null) }));
vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({ gateForcecageTeleportAttempt: vi.fn(async () => null) }));
vi.mock('./modalSpells.js', () => ({
  handlePowerWordHeal: vi.fn(async () => ({ handled: false })),
  handlePowerWordKill: vi.fn(async () => ({ handled: false })),
  handleMassSuggestion: vi.fn(() => ({ handled: false })),
  handleCalmEmotions: vi.fn(() => ({ handled: false })),
  handleHypnoticPatternEarly: vi.fn(() => ({ handled: false })),
  handleConfusionEarly: vi.fn(() => ({ handled: false })),
  handleShapechange: vi.fn(() => ({ handled: false })),
  handleConjureVolley: vi.fn(() => ({ handled: false })),
  handleSilence: vi.fn(() => ({ handled: false })),
  handleSleep: vi.fn(() => ({ handled: false })),
}));
vi.mock('./savePath.js', () => ({ handleSavePath: vi.fn(async () => null) }));
vi.mock('./noSavePath.js', () => ({ handleNoSavePath: vi.fn(async () => null) }));

import { executeSpellCast } from './index.js';
import { handleSavePath } from './savePath.js';
import { handleNoSavePath } from './noSavePath.js';

const CAMPAIGN = 'TestCampaign';

const playerStats = {
  name: 'Hero',
  level: 6,
  proficiency: 3,
  spellAbilities: { saveDc: 15, toHit: 8, modifier: 5 },
  automation: { passives: [] },
  abilities: [],
};

function services() {
  return {
    rollAttack: vi.fn(), rollDamage: vi.fn(), playerStats,
    getTargetInfo: async () => ({ name: 'Goblin' }),
    attackerPos: null, targetPos: null, featEffects: [],
    campaignName: CAMPAIGN, mapName: null, characters: [],
  };
}

// Each row is a disk row whose damage/dc/attack_type bytes are ZONE/TURN
// triggers, never cast bursts. `token` is the code-synthesized automation
// type the wired hub leg must dispatch (exact token shapes are unit-pinned
// in ./triggerSpellsGz.test.js; here we pin WHICH leg the hub wires, and
// that it consumes the cast before the generic damage/save paths).
const GZ_ROWS = [
  // 2024 row (damage ladder, no dc, attack_type melee) — pre-lane it
  // rolled a 5-Cold no-save attack at cast.
  { token: 'armor_of_agathys', spell: { name: 'Armor of Agathys', school: 'Abjuration', level: 1, casting_time: 'Bonus Action', duration: '1 hour', concentration: false, attack_type: 'melee', damage: { damage_type: 'Cold', damage_at_slot_level: { '1': '5' } } } },
  // both-ruleset row (damage + DEX dc) — pre-lane it fired the 20-Radiant
  // save burst against the armed target at cast.
  { token: 'guardian_of_faith', spell: { name: 'Guardian of Faith', school: 'Conjuration', level: 4, casting_time: '1 action', duration: '8 hours', concentration: false, damage: { damage_type: 'Radiant', damage_at_slot_level: { '4': '20' } }, dc: { dc_type: 'DEX', dc_success: 'half' } } },
  // 5e row (4d8 melee ladder) — pre-lane it rolled the bite at cast.
  { token: 'faithful_hound', spell: { name: 'Faithful Hound', school: 'Conjuration', level: 4, casting_time: '1 action', duration: '8 hours', concentration: false, attack_type: 'melee', damage: { damage_type: 'Piercing', damage_at_slot_level: { '4': '4d8' } } } },
  // no-formula row — reaches the NO-DAMAGE chain; pre-lane it cast with
  // zero effect beyond the cast log.
  { token: 'true_seeing', spell: { name: 'True Seeing', school: 'Divination', level: 6, casting_time: '1 action', duration: '1 hour', concentration: false } },
  // THEME 3 (owner ruling 2026-12-21 — Symbol build): the 2024 row (dc +
  // Necrotic ladder) — pre-lane the generic save path fired the bogus
  // 10d10 AOE save burst the moment the glyph was inscribed, long before
  // anything triggered it. The early leg consumes the cast → the arm-glyph
  // chooser lane (NEITHER row carries an automation block — the token is
  // code-synthesized, this file's standing law).
  { token: 'symbol', spell: { name: 'Symbol', school: 'Abjuration', level: 7, casting_time: '1 minute', duration: 'Until dispelled or triggered', concentration: false, dc: { dc_type: 'WIS', dc_success: 'none' }, damage: { damage_type: 'Necrotic', damage_at_slot_level: { '7': '10d10', '8': '10d10', '9': '10d10' } } } },
  // the 5e row (NO dc / NO damage — the glyphs live in the prose): pre-lane
  // it cast with zero effect beyond the cast log; the early leg consumes it
  // for BOTH editions at the one seam.
  { token: 'symbol', spell: { name: 'Symbol', school: 'Abjuration', level: 7, casting_time: '1 minute', duration: 'Until dispelled', concentration: false } },
];

describe('lane GZ hub legs (execution/index.js chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  for (const { token, spell } of GZ_ROWS) {
    it(`${spell.name} dispatches exactly ONE ${token} token through the hub — the generic damage/save paths never fire`, async () => {
      const pack = services();

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(automationBarrel.executeHandler).toHaveBeenCalledTimes(1);
      expect(automationBarrel.executeHandler.mock.calls[0][0].automation.type).toBe(token);
      expect(pack.rollAttack).not.toHaveBeenCalled();
      expect(handleSavePath).not.toHaveBeenCalled();
      expect(handleNoSavePath).not.toHaveBeenCalled();
    });
  }

  it('a non-GZ control (Fireball) is NOT consumed by the Gz legs — it still reaches noSavePath', async () => {
    const pack = services();
    const fireball = { name: 'Fireball', school: 'Evocation', level: 3, casting_time: '1 action', duration: 'Instantaneous', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } };

    await executeSpellCast(fireball, { slotLevel: 3 }, pack);

    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    expect(handleNoSavePath).toHaveBeenCalledTimes(1);
  });
});