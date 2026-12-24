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

// ── LANE GZ family extension (owner ruling 2026-12-21 — ORCHESTRATOR
// ADJUDICATION LEDGER #4, DECIDED (a)): the cast-time-burst fence. Every row
// below is a #966 census row whose damage bytes are a ZONE/AURA/WARD/RIDER
// trigger payload (or an artifact), NEVER a cast burst — pre-lane each
// fabricated a REAL attack roll (d20 + spellToHit vs AC, the row's formula
// on hit) through the noSavePath rollAttack seam (#966 census: 15
// seam-reaching rows, 8× 5e + 10× 2024, ZERO save rows; Magic Missile ×2 +
// Power Word Kill 2024 consume upstream and are deliberately absent). The
// leg consumes the cast BEFORE the generic save/no-save paths — PURE
// consumption: no roster row carries an automation block and no downstream
// handler exists (ledger-time census), so NOTHING is dispatched. Zone rows
// with no engine subsystem end at ZERO in-app cast-time damage
// (GM-adjudicated — the Spirit Guardians/#946 documented honest state).
// Rows are disk-faithful shapes as of the LEDGER census. MID-FLIGHT NOTE:
// the concurrent #1005 data batch stripped Branding Smite's and Telepathic
// Bond's damage objects while this fix was in flight — those two rows no
// longer reach the seam on disk, but the fence covers the row CLASS (the
// leg consumes the names book-true either way; the noSavePath F4 guard is
// the class backstop — noSavePath.test.js pins the stripped-shape refusal
// face synthetically). The rows stay in the roster pins on purpose.
const FENCE_ROWS = [
  // (b) F7 family — zone rows with no engine subsystem (GM-adjudicated):
  { name: 'Spike Growth', school: 'Transmutation', level: 2, casting_time: '1 action', duration: 'Up to 10 minutes', concentration: true, damage: { damage_type: 'Piercing', damage_at_slot_level: { '2': '2d4' } } },
  { name: 'Cloud of Daggers', school: 'Conjuration', level: 2, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Slashing', damage_at_slot_level: { '2': '4d4' } } },
  // (c)-shaped — book-true resolutions belong to OTHER clusters:
  { name: 'Branding Smite', school: 'Evocation', level: 2, casting_time: '1 bonus action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Radiant' } },
  { name: 'Telepathic Bond', school: 'Divination', level: 5, casting_time: '1 action', duration: '1 hour', concentration: false, damage: { damage_type: 'Psychic' } },
  { name: 'Meld into Stone', school: 'Transmutation', level: 3, casting_time: 'Action or Ritual', duration: '8 hours', concentration: false, damage: { damage_type: 'Force', damage_at_slot_level: { '3': '6d6' } } },
  { name: 'Dimension Door', school: 'Conjuration', level: 4, casting_time: '1 action', duration: 'Instantaneous', concentration: false, damage: { damage_type: 'Force', damage_at_slot_level: { '4': '4d6' } } },
  // clean (c) — aura/ward/buff/rider rows:
  { name: "Crusader's Mantle", school: 'Evocation', level: 3, casting_time: '1 bonus action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Radiant', damage_at_slot_level: { '3': '1d4' } } },
  { name: 'Divine Favor', school: 'Evocation', level: 1, casting_time: '1 bonus action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Radiant', damage_at_slot_level: { '1': '1d4' } } },
  { name: 'Fire Shield', school: 'Evocation', level: 4, casting_time: '1 action', duration: '10 minutes', concentration: false, damage: { damage_type: 'Fire', damage_at_slot_level: { '4': '2d8' } } },
  { name: 'Elemental Weapon', school: 'Transmutation', level: 3, casting_time: 'Action', duration: 'Concentration, up to 1 hour', concentration: true, damage: { damage_type: 'Acid, Cold, Fire, Lightning, or Thunder', damage_at_slot_level: { '3': '1d4' } } },
  { name: 'Forbiddance', school: 'Abjuration', level: 6, casting_time: '10 minutes or Ritual', duration: '1 day', concentration: false, damage: { damage_type: 'Radiant or Necrotic', damage_at_slot_level: { '6': '5d10' } } },
  { name: 'Conjure Minor Elementals', school: 'Conjuration', level: 4, casting_time: 'Action', duration: 'Concentration, up to 10 minutes', concentration: true, damage: { damage_type: 'Acid, Cold, Fire, or Lightning', damage_at_slot_level: { '4': '2d8' } } },
];

describe('lane GZ cast-burst fence (ledger #4 — chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  for (const spell of FENCE_ROWS) {
    it(`${spell.name} is consumed by the fence — the generic damage/save paths, the attack roll and ANY token dispatch never fire`, async () => {
      const pack = services();

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(handleSavePath).not.toHaveBeenCalled();
      expect(handleNoSavePath).not.toHaveBeenCalled();
      expect(pack.rollAttack).not.toHaveBeenCalled();
      // PURE consumption — no synthesized automation token (the rows carry
      // no automation block and no downstream handler exists).
      expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    });
  }

  it('the fence fences the ROSTER, not the class at the hub — an UNFENCED damage-only row still reaches noSavePath, where the F4 seam guard (same ruling) refuses it loudly', async () => {
    const pack = services();
    const unfenced = { name: 'Test Zone Experiment', school: 'Evocation', level: 2, casting_time: '1 action', duration: 'Instantaneous', damage: { damage_type: 'Fire', damage_at_slot_level: { '2': '2d6' } } };

    await executeSpellCast(unfenced, { slotLevel: 2 }, pack);

    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    expect(handleNoSavePath).toHaveBeenCalledTimes(1);
    expect(pack.rollAttack).not.toHaveBeenCalled(); // the mocked lane never rolls; the REAL lane refuses at the F4 guard (noSavePath.test.js pins the refusal face)
  });
});

// ── LANE GZ DC-GATE SEAM EXTENSION (fixpass #1009 — Class C follow-on to
// ledger #4, ORCHESTRATOR-DECIDED): the DC-BEARING zone row that routes a
// CAST-TIME SAVE through the hub dc gate (`spell.dc || fullSpell.dc` →
// handleSavePath — the #946 packet's asymmetry question). SPIRIT GUARDIANS
// (the 2024 twin: dc{WIS,half} + damage + area_of_effect emanation, NO
// automation) is the SOLE clean member — the book pins NO cast-time save
// (2024 PHB "whenever the Emanation enters a creature's space and whenever a
// creature enters the Emanation or ends its turn there... only once per turn"
// — web-verified) and SAC 19 is decisive (#946: "does not deal damage
// immediately upon being cast"). The fence leg consumes the cast BEFORE the dc
// gate, so the bogus cast-time WIS save + damage never route. The 5e twin
// (NO dc) never reaches the dc gate, so its end state is unchanged. Cloudkill /
// Moonbeam are STOP+REPORT (the 2024 twins diverge — Moonbeam 2024 pins a
// book-true cast-time save; see ./triggerSpellsGz.js roster comment) and stay
// ABSENT from the roster.
describe('lane GZ dc-gate fence (fixpass #1009 — chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  it('Spirit Guardians (2024 dc+damage+emanation shape) is consumed by the fence — the dc gate (handleSavePath) NEVER fires the cast-time save', async () => {
    const pack = services();
    const spell = { name: 'Spirit Guardians', school: 'Conjuration', level: 3, casting_time: '1 action', duration: 'Concentration, up to 10 minutes', concentration: true, dc: { dc_type: 'WIS', dc_success: 'half' }, damage: { damage_type: 'Radiant or Necrotic', damage_at_slot_level: { '3': '3d8' } }, area_of_effect: { shape: 'emanation', size: '15-foot' } };

    await executeSpellCast({ ...spell }, { slotLevel: 3 }, pack);

    // PURE consumption BEFORE the dc gate — the bogus cast-time save never routes,
    // no attack roll, no fabricated damage, no token dispatch.
    expect(handleSavePath).not.toHaveBeenCalled();
    expect(handleNoSavePath).not.toHaveBeenCalled();
    expect(pack.rollAttack).not.toHaveBeenCalled();
    expect(pack.rollDamage).not.toHaveBeenCalled();
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
  });

  it('NEGATIVE control: a genuine dc-bearing save row (non-roster) still reaches handleSavePath — the dc-gate fence never over-consumes', async () => {
    const pack = services();
    const spell = { name: 'Test Zone Save', school: 'Evocation', level: 3, casting_time: '1 action', duration: 'Instantaneous', dc: { dc_type: 'DEX', dc_success: 'half' }, damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } }, area_of_effect: { shape: 'sphere', size: '20-foot-radius' } };

    await executeSpellCast({ ...spell }, { slotLevel: 3 }, pack);

    expect(handleSavePath).toHaveBeenCalledTimes(1);
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
  });
});

// ── LANE GZ EDITION-AWARE FENCE EXTENSION (fixpass #1011 — Class C follow-on
// to #1009's STOP+REPORT, ORCHESTRATOR-DECIDED): hub-level chain placement of
// the EDITION-QUALIFIED roster. The hub's fence point threads the caster's
// playerStats (the edition discriminator — playerStats.rules, the same field
// lookupFullSpell reads for the data path); the leg consumes ONLY on the
// editions whose book text pins NO cast-time save (verbatim quotes in the
// ./triggerSpellsGz.js roster comment). FENCED rows: the dc gate (the bogus
// cast-time save route) NEVER fires — no save prompt, no damage, no
// fabricated roll rows. NEGATIVE TWINS (the left-and-recorded 2024 rows): the
// fence declines and the cast STILL routes its save through handleSavePath —
// Moonbeam 2024's book-true cast-time save keeps working; Cloudkill/Evard's/
// Blade Barrier 2024 stay exactly as-is. Row shapes are disk-faithful (the
// 5e Flaming Sphere row carries NO area_of_effect — the reported data gap —
// and the 2024 Evard's/Hunger of Hadar rows carry their disk status_effects).
function servicesWithRules(rules) {
  const pack = services();
  pack.playerStats = { ...playerStats, rules };
  return pack;
}

const FENCED_1011_ROWS = [
  { label: 'Cloudkill (5e)', rules: '5e', spell: { name: 'Cloudkill', school: 'Conjuration', level: 5, casting_time: '1 action', duration: 'Up to 10 minutes', concentration: true, damage: { damage_type: 'Poison', damage_at_slot_level: { '5': '5d8' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { type: 'sphere', size: 20 } } },
  { label: 'Moonbeam (5e)', rules: '5e', spell: { name: 'Moonbeam', school: 'Evocation', level: 2, casting_time: '1 action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Radiant', damage_at_slot_level: { '2': '2d10' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { type: 'cylinder', size: 5 } } },
  { label: "Evard's Black Tentacles (5e)", rules: '5e', spell: { name: "Evard's Black Tentacles", school: 'Conjuration', level: 4, casting_time: '1 action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Bludgeoning', damage_at_slot_level: { '4': '3d6' } }, dc: { dc_type: 'DEX', dc_success: 'none' }, area_of_effect: { type: 'cube', size: 20 } } },
  { label: 'Blade Barrier (5e)', rules: '5e', spell: { name: 'Blade Barrier', school: 'Evocation', level: 6, casting_time: '1 action', duration: 'Up to 10 minutes', concentration: true, damage: { damage_type: 'Slashing', damage_at_slot_level: { '6': '6d10' } }, dc: { dc_type: 'DEX', dc_success: 'half' }, area_of_effect: { type: 'line', size: 100 } } },
  { label: 'Flaming Sphere (5e — the no-area_of_effect disk gap)', rules: '5e', spell: { name: 'Flaming Sphere', school: 'Conjuration', level: 2, casting_time: '1 action', duration: 'Up to 1 minute', concentration: true, damage: { damage_type: 'Fire', damage_at_slot_level: { '2': '2d6' } }, dc: { dc_type: 'DEX', dc_success: 'half' } } },
  { label: 'Flaming Sphere (2024 — no divergence, both editions fenced)', rules: '2024', spell: { name: 'Flaming Sphere', school: 'Conjuration', level: 2, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Fire', damage_at_slot_level: { '2': '2d6' } }, dc: { dc_type: 'DEX', dc_success: 'half' }, area_of_effect: { shape: 'sphere', size: '5-foot-diameter' } } },
  { label: 'Hunger of Hadar (2024-only disk row)', rules: '2024', spell: { name: 'Hunger of Hadar', school: 'Conjuration', level: 3, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Cold or Acid', damage_at_slot_level: { '3': '2d6' } }, dc: { dc_type: 'DEX', dc_success: 'none' }, area_of_effect: { shape: 'sphere', size: '20-foot-radius' }, status_effects: ['Blinded'] } },
];

const LEFT_1011_ROWS = [
  { label: 'Cloudkill (2024 — ambiguous "must ALSO make this save" phrasing)', rules: '2024', spell: { name: 'Cloudkill', school: 'Conjuration', level: 5, casting_time: 'Action', duration: 'Concentration, up to 10 minutes', concentration: true, damage: { damage_type: 'Poison', damage_at_slot_level: { '5': '8d8' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { shape: 'sphere', size: '20-foot-radius' } } },
  { label: 'Moonbeam (2024 — BOOK-TRUE cast-time save)', rules: '2024', spell: { name: 'Moonbeam', school: 'Evocation', level: 2, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Radiant', damage_at_slot_level: { '2': '2d10' } }, dc: { dc_type: 'CON', dc_success: 'half' }, area_of_effect: { shape: 'cylinder', size: '5-foot-radius, 40-foot-high' } } },
  { label: "Evard's Black Tentacles (2024 — ambiguous phrasing)", rules: '2024', spell: { name: "Evard's Black Tentacles", school: 'Conjuration', level: 4, casting_time: 'Action', duration: 'Concentration, up to 1 minute', concentration: true, damage: { damage_type: 'Bludgeoning', damage_at_slot_level: { '4': '3d6' } }, dc: { dc_type: 'STR', dc_success: 'none' }, area_of_effect: { shape: 'square', size: '20-foot' }, status_effects: ['Restrained'] } },
  { label: 'Blade Barrier (2024 — ambiguous phrasing)', rules: '2024', spell: { name: 'Blade Barrier', school: 'Evocation', level: 6, casting_time: 'Action', duration: 'Concentration, up to 10 minutes', concentration: true, damage: { damage_type: 'Force', damage_at_slot_level: { '6': '6d10' } }, dc: { dc_type: 'DEX', dc_success: 'half' }, area_of_effect: { shape: 'wall', size: '100 feet long, 20 feet high, 5 feet thick' } } },
];

describe('lane GZ edition-aware fence (fixpass #1011 — chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  for (const { label, rules, spell } of FENCED_1011_ROWS) {
    it(`${label} is consumed by the fence — the dc gate (handleSavePath) NEVER fires the bogus cast-time save; no damage, no fabricated roll rows, no token dispatch`, async () => {
      const pack = servicesWithRules(rules);

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(handleSavePath).not.toHaveBeenCalled();
      expect(handleNoSavePath).not.toHaveBeenCalled();
      expect(pack.rollAttack).not.toHaveBeenCalled();
      expect(pack.rollDamage).not.toHaveBeenCalled();
      expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    });
  }

  for (const { label, rules, spell } of LEFT_1011_ROWS) {
    it(`${label} stays exactly as-is — the fence declines and the cast STILL routes its save through handleSavePath (the fence never over-consumes)`, async () => {
      const pack = servicesWithRules(rules);

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(handleSavePath).toHaveBeenCalledTimes(1);
      expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    });
  }
});

// ── SMITE-RIDER ROSTER EXTENSION (fixpass #1014 — Class C family extension of
// ledger #4; #1010's REPORT-1 option (a)): hub-level chain placement for the
// two 2024 smite-rider rows. DISK-FAITHFUL shapes as of #1014: both rows
// carry the ledger #1 RATIFIED attack_type 'melee' delivery-attack stamp
// (the STAMPS STAY — the display reader depends on it), NO dc and NO
// automation block, so pre-fence each reached noSavePath where the stamp
// PASSED the F4 guard and FABRICATED a real attack roll (d20 + spellToHit vs
// AC) + 2d8/2d6 at cast (#1010's trace — the live bogus burst). The book pins
// NO cast-time attack for either (SRD 5.2.1 / PHB 2024 p.265/p.316: Bonus
// Action taken immediately after hitting with a Melee weapon or an Unarmed
// Strike; the rider damage rides the caster's SEPARATE weapon hit —
// GM-adjudicated per #1's documented convention, the rider lane unmodeled).
// The fence consumes the cast BEFORE the generic paths: no save prompt, no
// attack roll, no damage, no fabricated roll rows, no token dispatch.
// UNQUALIFIED roster entries (the #1004 shape): NO 5e row carries either
// name, so the edition-agnostic gate is safe without a discriminator read
// (the default services() playerStats carries no rules field — these pins
// prove consumption on exactly that face).
const SMITE_RIDER_1014_ROWS = [
  { name: 'Divine Smite', school: 'Evocation', level: 1, casting_time: 'Bonus Action', duration: 'Instantaneous', concentration: false, attack_type: 'melee', damage: { damage_type: 'Radiant', damage_at_slot_level: { '1': '2d8', '2': '3d8', '3': '4d8' } } },
  { name: 'Shining Smite', school: 'Transmutation', level: 2, casting_time: 'Bonus Action', duration: 'Concentration, up to 1 minute', concentration: true, attack_type: 'melee', damage: { damage_type: 'Radiant', damage_at_slot_level: { '2': '2d6', '3': '3d6' } }, area_of_effect: { shape: 'emanation', size: '5-foot' } },
];

describe('lane GZ smite-rider fence (fixpass #1014 — chain placement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    automationBarrel.executeHandler.mockResolvedValue(null);
  });

  for (const spell of SMITE_RIDER_1014_ROWS) {
    it(`${spell.name} (2024 disk shape — the ratified attack_type stamp present) is consumed by the fence — the fabricated cast burst dies: no save prompt, no attack roll, no damage, no token dispatch`, async () => {
      const pack = services();

      await executeSpellCast({ ...spell }, { slotLevel: spell.level }, pack);

      expect(handleSavePath).not.toHaveBeenCalled();
      expect(handleNoSavePath).not.toHaveBeenCalled();
      expect(pack.rollAttack).not.toHaveBeenCalled();
      expect(pack.rollDamage).not.toHaveBeenCalled();
      expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
    });
  }

  it('NEGATIVE control: a genuine spell-attack row (non-roster lookalike, attack_type melee + damage) still reaches noSavePath — the smite-rider fence never over-consumes', async () => {
    const pack = services();
    const genuine = { name: 'Test Smite Experiment', school: 'Evocation', level: 1, casting_time: '1 bonus action', duration: 'Instantaneous', concentration: false, attack_type: 'melee', damage: { damage_type: 'Radiant', damage_at_slot_level: { '1': '2d8' } } };

    await executeSpellCast(genuine, { slotLevel: 1 }, pack);

    expect(handleNoSavePath).toHaveBeenCalledTimes(1);
    expect(automationBarrel.executeHandler).not.toHaveBeenCalled();
  });
});