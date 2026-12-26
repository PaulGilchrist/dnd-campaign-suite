// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE GZ (GX4=C owner ruling 2026-11-30) — hub-leg CHAIN-PLACEMENT pins.
//
// Division of labor with ./triggerSpellsGz.test.js, which owns the UNIT
// contract of every leg (synthesized token shapes, the full fence roster
// names, the edition-qualified (name, edition) decisions, the loud
// no-fallback refusals): THIS file pins WHERE the legs sit inside
// executeSpellCast — the GZ token legs and the cast-burst fence consume the
// cast BEFORE the generic damage/save paths (the pre-lane misclick this lane
// fixed: Guardian of Faith fired its 20-Radiant DEX save burst at CAST TIME
// through savePath; Faithful Hound rolled its 4d8 and Armor of Agathys its
// 5 Cold through noSavePath; True Seeing cast with zero effect), and the
// fence's edition discriminator (playerStats.rules, fixpass #1011) is
// honestly threaded from the hub. One representative row per hub leg /
// per fence SEAM CLASS is enough — the roster itself is unit-pinned.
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
  handleColorSpray: vi.fn(() => ({ handled: false })),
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

function servicesWithRules(rules) {
  const pack = services();
  pack.playerStats = { ...playerStats, rules };
  return pack;
}

// ── The GZ token legs: one row per hub leg — each leg is a DIFFERENT hub
// step (index.js: the no-damage chain for True Seeing; the early chain for
// Armor of Agathys / Guardian of Faith / Faithful Hound / Symbol), so each
// row pins a distinct wiring. Each row's damage/dc/attack_type bytes are
// ZONE/TURN triggers, never cast bursts; `token` is the code-synthesized
// automation type the wired hub leg must dispatch (exact token/argument
// shapes are unit-pinned in ./triggerSpellsGz.test.js). Symbol's 5e twin is
// deliberately absent: same name gate, same leg, same token — the 2024
// dc+damage row below is the stronger superset (it also pins the dc-gate
// bypass the pre-lane bug fired).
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

  it('NEGATIVE control: a non-roster damage row is consumed by NO early leg (token legs or fence) — it still reaches noSavePath', async () => {
    const pack = services();
    const fireball = { name: 'Fireball', school: 'Evocation', level: 3, casting_time: '1 action', duration: 'Instantaneous', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } };

    await executeSpellCast(fireball, { slotLevel: 3 }, pack);

    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    expect(handleNoSavePath).toHaveBeenCalledTimes(1);
  });
});

// ── The cast-burst fence (owner ruling 2026-12-21 ledger #4 + fixpass
// #1009 dc-gate seam + #1011 edition-qualified roster + #1014 smite-rider
// roster): ONE hub step (index.js: handleCastBurstFence) covering every
// roster row, placed BEFORE the generic save/no-save paths. The full roster
// names and the (name, edition) decisions are unit-pinned in
// ./triggerSpellsGz.test.js; here ONE row per SEAM CLASS proves the hub
// wiring, plus the edition-qualified rows prove the hub honestly threads
// playerStats.rules (the fixpass #1011 discriminator). Every row's
// damage/dc/attack_type bytes are a ZONE/AURA/WARD/RIDER trigger payload
// (or an artifact) — NEVER a cast burst; pre-fence each fabricated a real
// attack roll or save + damage at cast (#966 census / #1010 trace). PURE
// consumption: no row carries an automation block and nothing is dispatched.
// The fence class backstop (the noSavePath F4 loud refusal) is pinned with
// the REAL Spike Growth disk row in ./noSavePath.test.js.
const FENCED_ROWS = [
  // no-dc zone row — the noSavePath seam class (pre-lane: fabricated attack
  // roll + 2d4 at cast; GM-adjudicated zone, zero in-app cast-time damage).
  { label: 'Spike Growth (no-dc zone row — the noSavePath seam class)', rules: null, spell: { name: 'Spike Growth', school: 'Transmutation', level: 2, casting_time: '1 action', duration: 'Up to 10 minutes', concentration: true, damage: { damage_type: 'Piercing', damage_at_slot_level: { '2': '2d4' } } } },
  // dc-bearing row — the dc-gate seam class (fixpass #1009: pre-lane the hub
  // dc gate routed a bogus cast-time WIS save + 3d8; the book pins NO
  // cast-time save — 2024 PHB "only once per turn", SAC 19 decisive).
  { label: 'Spirit Guardians (dc-bearing — the dc-gate seam class)', rules: null, spell: { name: 'Spirit Guardians', school: 'Conjuration', level: 3, casting_time: '1 action', duration: 'Concentration, up to 10 minutes', concentration: true, dc: { dc_type: 'WIS', dc_success: 'half' }, damage: { damage_type: 'Radiant or Necrotic', damage_at_slot_level: { '3': '3d8' } }, area_of_effect: { shape: 'emanation', size: '15-foot' } } },
  // attack_type-stamped row — the attack-lane seam class (fixpass #1014:
  // the ratified delivery-attack stamp passed the F4 guard and fabricated
  // a d20 + 2d8 at cast; the book pins the rider on the caster's SEPARATE
  // weapon hit — PHB 2024 p.265).
  { label: 'Divine Smite (attack_type-stamped — the attack-lane seam class)', rules: null, spell: { name: 'Divine Smite', school: 'Evocation', level: 1, casting_time: 'Bonus Action', duration: 'Instantaneous', concentration: false, attack_type: 'melee', damage: { damage_type: 'Radiant', damage_at_slot_level: { '1': '2d8', '2': '3d8', '3': '4d8' } } } },
  // edition-qualified fence, 5e direction (fixpass #1011: the 5e row's
  // entry/turn-based book text pins NO cast-time save; the 2024 twin stays
  // as-is — see the LEFT control below).
  { label: 'Cloudkill (5e-qualified fence)', rules: '5e', spell: { name: 'Cloudkill', school: 'Conjuration', level: 5, casting_time: '1 action', duration: 'Up to 10 minutes', concentration: true, damage: { damage_type: 'Poison', damage_at_slot_level: { '5': '5d8' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { type: 'sphere', size: 20 } } },
  // edition-qualified fence, 2024 direction — a 2024-only disk row (start/
  // end-turn-based book text, no cast-time save); proves the hub threads an
  // honest '2024' read (a refusal face would NOT consume, so this row fails
  // loudly if the threading breaks).
  { label: 'Hunger of Hadar (2024-qualified fence — the 2024 direction)', rules: '2024', spell: { name: 'Hunger of Hadar', school: 'Conjuration', level: 3, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Cold or Acid', damage_at_slot_level: { '3': '2d6' } }, dc: { dc_type: 'DEX', dc_success: 'none' }, area_of_effect: { shape: 'sphere', size: '20-foot-radius' }, status_effects: ['Blinded'] } },
];

describe('lane GZ cast-burst fence (ledger #4 / #1009 / #1011 / #1014 — chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  for (const { label, rules, spell } of FENCED_ROWS) {
    it(`${label} is consumed by the fence — the generic damage/save paths, the attack roll and ANY token dispatch never fire`, async () => {
      const pack = rules ? servicesWithRules(rules) : services();

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(handleSavePath).not.toHaveBeenCalled();
      expect(handleNoSavePath).not.toHaveBeenCalled();
      expect(pack.rollAttack).not.toHaveBeenCalled();
      expect(pack.rollDamage).not.toHaveBeenCalled();
      expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    });
  }

  it('the fence is EDITION-AWARE at the hub, not name-gated: Cloudkill (2024) DECLINES — the cast STILL routes its save through handleSavePath (the fence never over-consumes; the 2024 side stays exactly as-is pending owner adjudication)', async () => {
    const pack = servicesWithRules('2024');
    const spell = { name: 'Cloudkill', school: 'Conjuration', level: 5, casting_time: 'Action', duration: 'Concentration, up to 10 minutes', concentration: true, damage: { damage_type: 'Poison', damage_at_slot_level: { '5': '8d8' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { shape: 'sphere', size: '20-foot-radius' } };

    await executeSpellCast({ ...spell }, { slotLevel: 5 }, pack);

    expect(handleSavePath).toHaveBeenCalledTimes(1);
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
  });
});