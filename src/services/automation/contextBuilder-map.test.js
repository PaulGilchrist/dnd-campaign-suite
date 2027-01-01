// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:29:54
// ── contextBuilder MAP lane: buildAttackContext with a mapName ─────────
// Owns the whole map lane of contextBuilder-map.js: sync delegation,
// map/NPC loading, target-position resolution, range + improved-illusion
// effective range, melee proximity, aura accumulation, and the FULL cover
// lane (computeCover → Sharpshooter ignore → half-cover grants →
// finalizeCover). Defensive Duelist + bait-and-switch NEVER ride the cover
// lane — both are independent AC bonuses that ride the sync lane's field
// channel (defensiveDuelistBonus/baitAndSwitchBonus) into
// computeEffectiveAc exactly once (the retired cover-channel max-merge
// DOUBLE-COUNTED both on every placed-map attack).
//
// (Historical: absorbed the bait-and-switch tests from the retired
// contextBuilder-cover.test.js; assertion-identical pairs ride it.each
// tables.)
//
// AURA-LANE GATING: the REAL buildAttackContextSync runs first and its own
// aura resolvers (contextBuilder-sync.js resolveAttackModeResolvers) PREEMPT
// the map lane's applyMapAuraMode whenever they set forcedMode. The sync
// lane's aura-util opts never carry mapData; the map lane's always do — so
// mapLaneAuraOnly() gates each aura mock on mapData and the aura rows below
// exercise the MAP lane's apply-model fold (adjudication 2026-12-27 item 1:
// FIRST MATCH WINS — auras APPLY; the old count-and-cancel tie was app-invented
// and is gone). Both lanes now share the sync lane's first-match-wins idiom.
//
// Lane notes (do not confuse these cover implementations):
// - common/damageRoll.js computeMapAwareContext is a separate, simpler
//   cover path tested in common/buildAttackContext-map.test.js — not here.
//
// Envelope honesty (#1181): loadNPCs is mocked but resolves the REAL wire
// envelope { npcs: [...] } (server GET /api/campaigns/:campaign/npcs,
// jsonEntityCrud.js:49 responseWrapper) — a bare-array mock hid the
// envelope-vs-array TypeError at contextBuilder-map.js applyMeleeProximity.
// The melee-proximity table test behavior-gates on the filtered threats, so
// the crash regresses as a missing forcedMode, not a mock-call failure.
// Teardown hygiene (#1181): this lane stubs NO global fetch (all transport
// is vi.mock'd above) — no afterEach vi.unstubAllGlobals pairing needed.
//
// Mock-call assertions survive ONLY where the argument IS the observable
// contract (position fed to computeCover, opts mode fed to aura utils,
// effective range fed to computeRangeEffect). Everything else asserts the
// final context; guards like "cover skipped on auto-miss" prove themselves
// by a live computeCover return that never reaches the context.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildAttackContext } from './contextBuilder.js';
// B3 (fixpass#1137): the Elemental Attunement reach grant — unit-tested directly
// (the integration cases above run non-EA characters, so the wiring stays inert
// there). S252 F1: the declared-maneuver reach leg (2014 Lunging Attack) — same
// pattern, plus the gridless consume leg pinned in the no-map-name describe.
import { applyElementalAttunementReach, applyDeclaredManeuverReach } from './contextBuilder-map.js';
import { getCombatContext, getTargetFromAttacker } from '../rules/combat/damageUtils.js';
import { buildBaseAttackContext } from './common/damageRoll.js';
import { loadMapData } from '../maps/mapsService.js';
import { loadNPCs } from '../npcs/npcsService.js';
import {
  computeRangeEffect,
  computeMeleeProximityEffect,
  getDistanceFeet,
  isHostileNPC,
  getNearestPlacedItem,
  rangeToFeet,
} from '../rules/combat/rangeValidation.js';
import { computeCover } from '../rules/combat/coverService.js';
import { isWithinRange } from '../rules/combat/rangeCheck.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getInnateSorceryBonus } from '../combat/buffs/buffService.js';
import { getWolfAdvantageAgainst } from '../combat/auras/wolfAuraUtils.js';
import { getDuplicityAdvantageAgainst } from '../combat/auras/duplicityAuraUtils.js';
import { getLionDisadvantageAgainst } from '../combat/auras/lionAuraUtils.js';
import { getCoronaSaveDisadvantage } from '../combat/auras/coronaAuraUtils.js';
import { hasAuraOfProtection } from '../combat/auras/auraOfProtection.js';
import { isActive, isAuraTarget } from './handlers/class-cleric-paladin/avengingAngelHandler.js';
import { mockStats, mockRangedAttack, makeCombatContext, makeMapData } from './contextBuilder-map.test-utils.js';

vi.mock('./common/damageRoll.js', () => ({ buildBaseAttackContext: vi.fn() }));
vi.mock('../rules/combat/damageUtils.js', () => ({ getCombatContext: vi.fn(), getTargetFromAttacker: vi.fn() }));
vi.mock('../maps/mapsService.js', () => ({ loadMapData: vi.fn() }));
vi.mock('../rules/combat/rangeValidation.js', () => ({
  computeRangeEffect: vi.fn(), computeMeleeProximityEffect: vi.fn(), getDistanceFeet: vi.fn(),
  isHostileNPC: vi.fn(), getNearestPlacedItem: vi.fn(), rangeToFeet: vi.fn(),
}));
vi.mock('../rules/combat/rangeCheck.js', () => ({ isWithinRange: vi.fn().mockResolvedValue(true) }));
// The real coverObstacleWalls rides along (contextBuilder-map calls it for the
// walls lane — settlement buildings synthesize into it); only computeCover is stubbed.
vi.mock('../rules/combat/coverService.js', async () => {
    const actual = await vi.importActual('../rules/combat/coverService.js');
    return { ...actual, computeCover: vi.fn() };
});
vi.mock('../npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()), useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(), getRuntimeValue: vi.fn(), setRuntimeValue: vi.fn(),
}));
vi.mock('../combat/buffs/buffService.js', () => ({ getInnateSorceryBonus: vi.fn() }));
vi.mock('../combat/auras/wolfAuraUtils.js', () => ({ getWolfAdvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/duplicityAuraUtils.js', () => ({ getDuplicityAdvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/lionAuraUtils.js', () => ({ getLionDisadvantageAgainst: vi.fn() }));
vi.mock('../combat/auras/coronaAuraUtils.js', () => ({ getCoronaSaveDisadvantage: vi.fn() }));
vi.mock('../combat/auras/auraOfProtection.js', async (importOriginal) => {
  // Partial mock: keep the REAL canonical getAuraRangeFromStats (pure — reads
  // playerStats.automation.passives; Aura Expansion → 30 ft, else 10 ft) so the
  // aura-range pins below exercise the single-source-of-truth resolver end-to-end,
  // while hasAuraOfProtection stays a controllable vi.fn for the aura-source gate.
  const actual = await importOriginal();
  return { ...actual, hasAuraOfProtection: vi.fn() };
});
vi.mock('./handlers/class-cleric-paladin/avengingAngelHandler.js', () => ({
  isActive: vi.fn(), isAuraTarget: vi.fn(), handle: vi.fn(),
}));

function setupDefaults() {
  buildBaseAttackContext.mockResolvedValue({ target: { name: 'Orc' }, targetName: 'Orc', resistanceNotice: null });
  loadMapData.mockResolvedValue(null);
  // Real wire envelope from GET /api/campaigns/:campaign/npcs (jsonEntityCrud.js:49) (#1181).
  loadNPCs.mockResolvedValue({ npcs: [] });
  rangeToFeet.mockImplementation((r) => (typeof r === 'number' ? r : 5));
  getRuntimeValue.mockReturnValue(undefined);
  setRuntimeValue.mockReturnValue(undefined);
  getInnateSorceryBonus.mockReturnValue({ spellAdvantage: false, saveDcBonus: 0 });
  hasAuraOfProtection.mockReturnValue(false);
  isActive.mockReturnValue(false);
  isAuraTarget.mockReturnValue(false);
  getWolfAdvantageAgainst.mockReturnValue({ advantage: false });
  getDuplicityAdvantageAgainst.mockReturnValue({ advantage: false });
  getLionDisadvantageAgainst.mockReturnValue({ disadvantage: false });
  getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
  getCombatContext.mockResolvedValue(null);
  getTargetFromAttacker.mockReturnValue(null);
  getDistanceFeet.mockReturnValue(5);
  computeRangeEffect.mockReturnValue({ mode: 'ok' });
  computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
  computeMeleeProximityEffect.mockReturnValue({ mode: 'ok' });
  getNearestPlacedItem.mockReturnValue(null);
  isHostileNPC.mockReturnValue(false);
}

// Full-lane fixture: attacker Fighter1 (1,1) on the map, target resolved via
// combat context + nearest placed item at (gridX, gridY).
function setupMapPathWithTarget(targetName, gridX, gridY) {
  loadMapData.mockResolvedValue(makeMapData([{ name: 'Fighter1', gridX: 1, gridY: 1 }]));
  getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', targetName, gridX, gridY));
  getTargetFromAttacker.mockReturnValue({ name: targetName, gridX, gridY });
  getNearestPlacedItem.mockReturnValue({ name: targetName, gridX, gridY });
  getDistanceFeet.mockReturnValue(50);
}

// The standard cover/aura/range stage: Fighter1 (1,1) firing at a placed
// Orc (10,10) so range, cover and proximity lanes all run.
function setupTargetOnMap(npc = { name: 'Orc', gridX: 10, gridY: 10 }) {
  setupMapPathWithTarget(npc.name, npc.gridX, npc.gridY);
  loadMapData.mockResolvedValue(makeMapData(
    [{ name: 'Fighter1', gridX: 1, gridY: 1 }],
    [npc],
  ));
}

// Route runtime lookups by "entity:key" (getRuntimeValue(entity, key, campaign)).
function mockRuntimeKeys(map) {
  getRuntimeValue.mockImplementation((entity, key) => map[`${entity}:${key}`]);
}

function statsWith(passives) {
  return { ...mockStats, automation: { passives } };
}

const SHARPSHOOTER = [{ type: 'passive_rule', effect: 'ignore_cover_ranged' }];

// S252 F1 declared-maneuver stamp (the disk-row shape the store consumes).
const DECLARED_STAMP = { maneuverName: 'Lunging Attack', dieValue: 4, reachFeet: 5, round: 1, timestamp: 1 };

function buildAttack(attack = mockRangedAttack, playerStats = mockStats, featRangeEffects) {
  return buildAttackContext({ attack, playerStats, campaignName: 'camp', mapName: 'test-map', conditionAttackMode: 'normal', featRangeEffects });
}

// Lane-isolation gate for the aura mocks (see header): the sync lane's aura
// util calls never carry mapData, the map lane's always do — so a mock gated
// on mapData fires ONLY inside the map lane's accumulateAuraCounts.
function mapLaneAuraOnly(utility, result) {
  utility.mockImplementation((opts) => (opts?.mapData ? result : { advantage: false, disadvantage: false }));
}

describe('contextBuilder: buildAttackContext (map-based)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaults();
  });

  describe('no map name — delegates to sync path', () => {
    it('returns the sync context untouched and loads no map data', async () => {
      for (const mapName of [null, undefined]) {
        const result = await buildAttackContext({ attack: mockRangedAttack, playerStats: mockStats, campaignName: 'camp', mapName, conditionAttackMode: 'normal', featRangeEffects: {} });
        expect(result.targetName).toBe('Orc');
      }
      expect(loadMapData).not.toHaveBeenCalled();
    });

    it('gridless MELEE attack consumes the declared-maneuver stamp (the damage clause is map-independent)', async () => {
      getRuntimeValue.mockImplementation((entity, key) => (key === 'declaredManeuver' ? DECLARED_STAMP : undefined));
      await buildAttackContext({ attack: { ...mockRangedAttack, weaponType: 'melee', range: 5 }, playerStats: mockStats, campaignName: 'camp', mapName: null, conditionAttackMode: 'normal', featRangeEffects: {} });
      expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', 'declaredManeuver', null, 'camp');
      expect(setRuntimeValue).toHaveBeenCalledWith('Fighter1', 'declaredManeuverDieValue', 4, 'camp');
      expect(loadMapData).not.toHaveBeenCalled();
    });
  });

  describe('map data loading', () => {
    it('fetches map and NPC data for the campaign when mapName is provided', async () => {
      loadMapData.mockResolvedValue(makeMapData([{ name: 'Fighter1', gridX: 1, gridY: 1 }]));
      await buildAttack();
      expect(loadMapData).toHaveBeenCalledWith('camp', 'test-map');
      expect(loadNPCs).toHaveBeenCalledWith('camp');
    });

    it('degrades to the sync base context on every missing-map / missing-target path', async () => {
      // Attacker absent from the map, null/players-less map data, a rejected
      // map load, and a rejected combat context all resolve to the sync base
      // context (the not-found/null cases return base directly; the rejections
      // ride buildAttackContext's outer .catch(() => basePromise)). The map
      // lane must never reach the cover stage on any of them.
      const cases = [
        ['attacker not on the map', () => loadMapData.mockResolvedValue(makeMapData([{ name: 'Other', gridX: 1, gridY: 1 }]))],
        ['null map data', () => loadMapData.mockResolvedValue(null)],
        ['map data without players', () => loadMapData.mockResolvedValue({})],
        ['map load rejects', () => loadMapData.mockRejectedValue(new Error('map load failed'))],
        ['combat context rejects', () => {
          loadMapData.mockResolvedValue(makeMapData([{ name: 'Fighter1', gridX: 1, gridY: 1 }]));
          getCombatContext.mockRejectedValue(new Error('combat context failed'));
        }],
      ];
      for (const [label, arrange] of cases) {
        arrange();
        const result = await buildAttack();
        expect(result.targetName, label).toBe('Orc');
        expect(computeCover, label).not.toHaveBeenCalled();
      }
    });
  });

  describe('range effects', () => {
    it('marks attack as auto miss when range effect returns miss', async () => {
      setupTargetOnMap();
      computeRangeEffect.mockReturnValue({ mode: 'miss', reason: 'Out of range' });
      const result = await buildAttack();
      expect(result.isAutoMiss).toBe(true);
      expect(result.rangeReason).toBe('Out of range');
      expect(result.forcedMode).toBeUndefined();
    });

    it('sets disadvantage when range effect returns disadvantage', async () => {
      setupTargetOnMap();
      computeRangeEffect.mockReturnValue({ mode: 'disadvantage', reason: 'Long range' });
      const result = await buildAttack();
      expect(result.forcedMode).toBe('disadvantage');
      expect(result.rangeReason).toBe('Long range');
    });

    // Owner ruling 2026-12-29 ("unplaced creature should be in range"): a token
    // present but WITHOUT finite coordinates is unplaced — the REAL getDistanceFeet
    // yields NaN for it (rangeValidation.js:17-20 nulls only on a MISSING position
    // object) and the REAL computeRangeEffect's `<=` comparisons turn NaN into a
    // bogus 'miss'/auto-miss (NaN <= x is false) = a fail-CLOSED attack rejection.
    // applyRangeEffect fails OPEN: distance is never measured and no range effect
    // applies (mirrors the universal isWithinRange rule pinned in
    // rangeCheck.theater-of-the-mind-rule.test.js and the identical measurable()
    // guard in damageRoll.js applyRangeDistanceCheck, pinned in
    // common/buildAttackContext-map.test.js). A placed↔placed pair genuinely
    // beyond range stays the one legitimate miss (the rows above).
    it('fails open on an unplaced attacker or target token — distance never measured, no auto-miss', async () => {
      const cases = [
        // Unplaced TARGET: coordinate-less map player → resolveTargetPosition
        // returns {gridX: undefined, gridY: undefined} (truthy) into applyRangeEffect.
        ['unplaced target token', () => {
          loadMapData.mockResolvedValue(makeMapData([
            { name: 'Fighter1', gridX: 1, gridY: 1 },
            { name: 'Orc' },
          ]));
          getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', 'Orc'));
          getTargetFromAttacker.mockReturnValue({ name: 'Orc' });
        }],
        // Unplaced ATTACKER: coordinate-less attacker token passes the
        // attacker-found gate (:43); the placed NPC target resolves via
        // nearest-item, so applyRangeEffect runs with an unmeasurable attacker.
        ['unplaced attacker token', () => {
          loadMapData.mockResolvedValue(makeMapData(
            [{ name: 'Fighter1' }],
            [{ type: 'npc', name: 'Orc', gridX: 10, gridY: 10 }],
          ));
          getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', 'Orc'));
          getTargetFromAttacker.mockReturnValue({ name: 'Orc' });
          getNearestPlacedItem.mockReturnValue({ name: 'Orc', gridX: 10, gridY: 10 });
        }],
      ];

      for (const [why, arrange] of cases) {
        arrange();
        // Reproduce the real NaN pair: getDistanceFeet → NaN for the present-but-
        // coordinate-less token, computeRangeEffect → 'miss' on NaN distance. The
        // guard must short-circuit BEFORE either runs.
        getDistanceFeet.mockReturnValue(NaN);
        computeRangeEffect.mockReturnValue({ mode: 'miss', reason: 'Out of range (NaN ft > 150 ft)' });

        const result = await buildAttack();

        expect(result.isAutoMiss, why).toBeUndefined();
        expect(result.rangeReason, why).toBeUndefined();
        expect(result.forcedMode, why).toBeUndefined();
      }
      // Neither case reaches any distance math (both faces short-circuit at the guard).
      expect(getDistanceFeet).not.toHaveBeenCalled();
      expect(computeRangeEffect).not.toHaveBeenCalled();
    });
  });

  describe('effective range fed to computeRangeEffect', () => {
    const ILLUSIONS = [{ type: 'improved_illusions' }];

    it.each([
      ['Illusion spell with range 10+ feet gets +60', { ...mockRangedAttack, damage: '1d4', damageType: 'Force', range: 120, school: 'Illusion' }, ILLUSIONS, {}, 180],
      ['non-Illusion spell gets no illusion bonus', { ...mockRangedAttack, school: 'Evocation' }, ILLUSIONS, {}, 150],
      ['Illusion spell under 10 feet gets no bonus', { ...mockRangedAttack, range: 5, school: 'Illusion' }, ILLUSIONS, {}, 5],
      ['feat spellRangeBonus stacks on improved illusions', { ...mockRangedAttack, damage: '1d4', damageType: 'Force', range: 120, school: 'Illusion' }, ILLUSIONS, { spellRangeBonus: 30 }, 210],
      ['spellRangeBonus applies to plain weapon attacks too', mockRangedAttack, [], { rangeMultiplier: 1, spellRangeBonus: 10 }, 160],
      // buildAttack forwards undefined (no default) — the source's
      // `featRangeEffects || {feat defaults}` branch must not crash.
      ['missing featRangeEffects falls back to the feat defaults', mockRangedAttack, [], undefined, 150],
    ])('%s', async (_label, attack, passives, featRangeEffects, expectedRange) => {
      setupTargetOnMap();
      await buildAttack(attack, statsWith(passives), featRangeEffects);
      expect(computeRangeEffect).toHaveBeenCalledWith(expectedRange, expect.any(Number), expect.any(Object));
    });
  });

  describe('cover calculations', () => {
    // ── Sharpshooter: ranged WEAPON attacks ignore half/three-quarters only ──

    it.each(['half', 'threeQuarter'])(
      'ignores %s cover for ranged weapon attacks with ignore_cover_ranged passive',
      async (level) => {
        setupTargetOnMap();
        computeCover.mockReturnValue({ level, acBonus: level === 'half' ? 2 : 5 });
        const result = await buildAttack(mockRangedAttack, statsWith(SHARPSHOOTER));
        expect(result.coverAcBonus).toBeUndefined();
        expect(result.isAutoMiss).toBeUndefined();
        expect(result.coverReason).toBe('Sharpshooter');
      },
    );

    it('does not ignore full cover for ranged weapon attacks with ignore_cover_ranged passive', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'full', acBonus: null });
      const result = await buildAttack(mockRangedAttack, statsWith(SHARPSHOOTER));
      expect(result.isAutoMiss).toBe(true);
      expect(result.coverReason).toBe('Target has full cover');
    });

    it('respects coverTypes metadata on the ignore_cover_ranged passive', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'threeQuarter', acBonus: 5 });
      const stats = statsWith([{ type: 'passive_rule', effect: 'ignore_cover_ranged', coverTypes: ['Half'] }]);
      const result = await buildAttack(mockRangedAttack, stats);
      expect(result.coverAcBonus).toBe(5);
      expect(result.coverLevel).toBe('threeQuarter');
    });

    // ── Baseline application and auto-miss / unresolved-position guards ──

    it('applies cover AC bonus when cover is not none and not full', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'half', acBonus: 2 });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBe(2);
      expect(result.coverLevel).toBe('half');
    });

    it('does not apply cover when attack is auto miss from range', async () => {
      setupTargetOnMap();
      computeRangeEffect.mockReturnValue({ mode: 'miss', reason: 'Out of range' });
      computeCover.mockReturnValue({ level: 'half', acBonus: 2 });
      const result = await buildAttack();
      expect(result.isAutoMiss).toBe(true);
      // A live half-cover return that never reaches the context proves the
      // cover lane was skipped (no mock-call assertion needed).
      expect(result.coverAcBonus).toBeUndefined();
    });

    it('does not apply cover when target position cannot be resolved', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'half', acBonus: 2 });
      // Branch 1: no combat context at all.
      getCombatContext.mockResolvedValue(null);
      expect((await buildAttack()).coverAcBonus).toBeUndefined();
      // Branch 2: combat context exists but no target from attacker.
      getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', 'Orc', 10, 10));
      getTargetFromAttacker.mockReturnValue(null);
      expect((await buildAttack()).coverAcBonus).toBeUndefined();
    });

    // ── Sharpshooter is ranged-WEAPON only: other attack shapes keep cover ──
    // One row per discriminator gate: melee weapon breaks the isRanged gate,
    // ranged spell breaks the !school gate.

    it.each([
      ['melee weapon', { ...mockRangedAttack, weaponType: 'melee', range: 5 }, 'half', 2],
      ['ranged spell', { name: 'Fire Bolt', damage: '4d10', damageType: 'Fire', hitBonus: 9, range: 120, school: 'Evocation' }, 'half', 2],
    ])('applies cover for %s attacks even when ignore_cover_ranged passive exists', async (_label, attack, level, acBonus) => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level, acBonus });
      const result = await buildAttack(attack, statsWith(SHARPSHOOTER));
      expect(result.coverAcBonus).toBe(acBonus);
      expect(result.coverLevel).toBe(level);
    });

    // ── Half-cover grants: Nature's Sanctuary / Bulwark of Force / Smite of Protection ──

    it.each([
      ["Nature's Sanctuary", 'half cover to listed creatures', () => mockRuntimeKeys({ 'Fighter1:naturesSanctuaryCreatures': ['Orc'] })],
      ['Bulwark of Force', 'half cover to its marked targets', () => mockRuntimeKeys({ 'Fighter1:bulwarkOfForceActive': true, 'Fighter1:bulwarkOfForceTargets': ['Orc'] })],
      ['Smite of Protection', 'half cover while attacker aura covers the target', () => { hasAuraOfProtection.mockReturnValue(true); mockRuntimeKeys({ 'Fighter1:smiteOfProtectionActive': true }); }],
    ])('%s grants %s', async (reason, _blurb, arrange) => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
      arrange();
      const result = await buildAttack();
      expect(result.coverAcBonus).toBe(2);
      expect(result.coverLevel).toBe('half');
      expect(result.coverReason).toBe(reason);
    });

    it('does not override real cover with a half-cover grant', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'half', acBonus: 2 });
      mockRuntimeKeys({ 'Fighter1:naturesSanctuaryCreatures': ['Orc'] });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBe(2);
      expect(result.coverLevel).toBe('half');
      expect(result.coverReason).toBeUndefined();
    });

    it('does not grant cover when the runtime keys do not match the target', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
      mockRuntimeKeys({
        'Fighter1:naturesSanctuaryCreatures': ['Troll'],
        'Fighter1:bulwarkOfForceActive': true,
        'Fighter1:bulwarkOfForceTargets': ['Troll'],
      });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBeUndefined();
      expect(result.coverLevel).toBeUndefined();
    });

    // ── Furniture cover names its source (backlog 2026-11-21 EEE) ──
    // computeCover stamps sourceLabel on the half/¾ furniture tiers
    // (rules/combat/coverService.js pins the label law); finalizeCover rides
    // it into coverReason so a barrel row is distinguishable from a grant row.

    it('names the covering furniture item in coverReason', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'half', acBonus: 2, sourceLabel: 'Barrel' });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBe(2);
      expect(result.coverLevel).toBe('half');
      expect(result.coverReason).toBe('Barrel');
    });

    // The cover channel stays COVER-ONLY: bait-and-switch is an independent AC
    // bonus (not a cover source) and rides context.baitAndSwitchBonus — the
    // sync lane's field channel, the single channel computeEffectiveAc folds
    // (hitResolution.js). The retired cover-channel max-merge DOUBLE-COUNTED
    // it on every placed-map attack (hit→miss verdict flip) and mislabeled it
    // "Cover" in the popup chip. This row is the re-introduction regression:
    // coverAcBonus keeps the physical cover, the field carries the bonus —
    // each exactly once.
    it('keeps the cover channel physical-only when bait-and-switch is active (the bonus rides its own field — never the cover channel)', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'half', acBonus: 2, sourceLabel: 'Barrel' });
      mockRuntimeKeys({ 'Orc:baitAndSwitchActive': true, 'Orc:baitAndSwitchBonus': 5 });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBe(2);
      expect(result.coverLevel).toBe('half');
      expect(result.coverReason).toBe('Barrel');
      expect(result.baitAndSwitchBonus).toBe(5);
    });

    // ── Defensive Duelist (2024): the DEFENDER's guarded acBonus rides the
    // FIELD channel exactly once — never the cover channel ──
    // (owner ruling 2026-12-29, test-maintain-bugs.md item 1 — the ROUTING
    // fix stands: the consumed bonus is the reaction lane's STORED acBonus
    // (the defender's validated PB — reactionBonusHandler.js handleAcBonus
    // :528-555), NOT a recompute from the attacker's playerStats.proficiency
    // (the builder carries only the ATTACKER's stats); the fixture's acBonus
    // (4) deliberately DIFFERS from the attacker's proficiency (mockStats =
    // 2), so a recompute regresses as a wrong number, not a passing
    // coincidence). The SECOND fold — the retired cover-channel max-merge —
    // DOUBLE-COUNTED the bonus on every placed-map attack (the sync lane's
    // defensiveDuelistBonus field already reaches computeEffectiveAc); the
    // cover channel stays cover-only.

    it.each([
      [{ level: 'none', acBonus: 0 }, undefined, undefined],
      [{ level: 'threeQuarter', acBonus: 5 }, 5, 'threeQuarter'],
    ])('Defensive Duelist rides the field channel once and leaves %s cover untouched', async (cover, expectedCoverAcBonus, expectedCoverLevel) => {
      setupTargetOnMap();
      computeCover.mockReturnValue(cover);
      mockRuntimeKeys({ 'Orc:activeBuffs': [{ effect: 'defensive_duelist', acBonus: 4 }] });
      const result = await buildAttack();
      expect(result.defensiveDuelistBonus).toBe(4);
      expect(result.coverAcBonus).toBe(expectedCoverAcBonus);
      expect(result.coverLevel).toBe(expectedCoverLevel);
    });

    it('adds no DD bonus for a corrupt buff with no acBonus — the rules-true absent face, never a PB recompute', async () => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
      mockRuntimeKeys({ 'Orc:activeBuffs': [{ effect: 'defensive_duelist' }] });
      const result = await buildAttack();
      expect(result.coverAcBonus).toBeUndefined();
      expect(result.coverLevel).toBeUndefined();
      expect(result.defensiveDuelistBonus).toBe(0);
    });

    // ── Bait and Switch (2024): rides the FIELD channel exactly once — the
    // cover channel keeps the physical cover tier (consolidated from the
    // retired contextBuilder-cover.test.js; the cover-channel max-merge was
    // retired as a DOUBLE-COUNT — the sync lane's baitAndSwitchBonus field
    // already reaches computeEffectiveAc) ──

    it.each([
      ['half', { level: 'half', acBonus: 2 }, 5, 2, 'half'],
      ['threeQuarter', { level: 'threeQuarter', acBonus: 5 }, 2, 5, 'threeQuarter'],
      ['none', { level: 'none', acBonus: 0 }, 5, undefined, undefined],
    ])('bait-and-switch rides the field channel once over %s cover (cover channel untouched)', async (_level, cover, storedBonus, expectedCoverAcBonus, expectedCoverLevel) => {
      setupTargetOnMap();
      computeCover.mockReturnValue(cover);
      mockRuntimeKeys({ 'Orc:baitAndSwitchActive': true, 'Orc:baitAndSwitchBonus': storedBonus });
      const result = await buildAttack();
      expect(result.baitAndSwitchBonus).toBe(storedBonus);
      expect(result.coverAcBonus).toBe(expectedCoverAcBonus);
      expect(result.coverLevel).toBe(expectedCoverLevel);
      // Furniture-less bonus faces carry no coverReason.
      expect(result.coverReason).toBeUndefined();
    });
  });

  // ── Smite of Protection aura RANGE: Aura Expansion → 30 ft, else 10 ft ──
  // bug-contextbuilder-map-aura-range-wrong-passive: checkInAuraOfProtection used
  // to compute `hasAuraOfProtection ? 30 : 10` — the WRONG passive (the 30-ft
  // radius belongs to Aura Expansion, paladin lv18) AND provably always 30 (the
  // aura-source gate already requires Aura of Protection), over-granting a base
  // paladin (Aura of Protection + Smite of Protection lv15, NO Aura Expansion lv18)
  // 30 ft of cover instead of the book's 10 ft. The lane now delegates to the
  // canonical getAuraRangeFromStats. The distance check itself is mocked (always
  // in range), so the range ARGUMENT fed to isWithinRange is the ONLY observable
  // seam for the 10-vs-30 decision — pin it for BOTH faces (strongest form).
  describe('Smite of Protection aura range (Aura Expansion → 30 ft, else 10 ft)', () => {
    it.each([
      ['base paladin — Aura of Protection, NO Aura Expansion', [{ name: 'Aura of Protection' }], 10],
      ['Aura Expansion paladin — Aura of Protection + Aura Expansion', [{ name: 'Aura of Protection' }, { name: 'Aura Expansion' }], 30],
    ])('%s → measures the %i ft aura', async (_label, passives, expectedRange) => {
      setupTargetOnMap();
      computeCover.mockReturnValue({ level: 'none', acBonus: 0 });
      hasAuraOfProtection.mockReturnValue(true);
      mockRuntimeKeys({ 'Fighter1:smiteOfProtectionActive': true });
      const result = await buildAttack(mockRangedAttack, statsWith(passives));
      expect(result.coverReason).toBe('Smite of Protection');
      expect(isWithinRange).toHaveBeenCalledWith('Fighter1', 'Orc', expectedRange);
    });
  });

  describe('melee proximity disadvantage', () => {
    // type:'npc' is required to reach the npcs lookup inside applyMeleeProximity (#1181).
    it('sets disadvantage when firing in melee range of hostile NPC', async () => {
      setupTargetOnMap({ type: 'npc', name: 'Orc', gridX: 10, gridY: 10 });
      isHostileNPC.mockReturnValue(true);
      computeMeleeProximityEffect.mockReturnValue({ mode: 'disadvantage', reason: 'Firing in melee' });
      const result = await buildAttack();
      expect(result.forcedMode).toBe('disadvantage');
      expect(result.rangeReason).toBe('Firing in melee');
    });

    it('skips melee proximity check when attack is auto miss', async () => {
      setupTargetOnMap({ type: 'npc', name: 'Orc', gridX: 10, gridY: 10 });
      isHostileNPC.mockReturnValue(true);
      computeRangeEffect.mockReturnValue({ mode: 'miss', reason: 'Out of range' });
      computeMeleeProximityEffect.mockReturnValue({ mode: 'disadvantage', reason: 'Firing in melee' });
      const result = await buildAttack();
      expect(result.isAutoMiss).toBe(true);
      // Had the proximity check run, _meleeDis would tip resolveMapMode to
      // disadvantage — forcedMode staying empty proves the skip.
      expect(result.forcedMode).toBeUndefined();
    });

    it('enriches placed NPCs from the npcs envelope and passes only hostile threats to the proximity check', async () => {
      loadMapData.mockResolvedValue(makeMapData(
        [{ name: 'Fighter1', gridX: 1, gridY: 1 }],
        [
          { type: 'npc', name: 'Friendly', gridX: 2, gridY: 2 },
          { type: 'npc', name: 'Hostile', gridX: 3, gridY: 3 },
        ],
      ));
      // ENVELOPE-FIXTURE pin (#1181): GET /api/campaigns/:campaign/npcs resolves
      // { npcs:[...] } (jsonEntityCrud.js:49) — the old bare-array mock hid the
      // npcs?.find TypeError in applyMeleeProximity (contextBuilder-map.js),
      // which now regresses as a missing forcedMode.
      loadNPCs.mockResolvedValue({
        npcs: [
          { name: 'Friendly', attitude: 'friendly' },
          { name: 'Hostile', attitude: 'negative' },
        ],
      });
      isHostileNPC.mockImplementation((npc) => npc.attitude === 'negative');
      // Behavior gate: disadvantage only when the threat list holds exactly
      // the hostile NPC at its map coordinates.
      computeMeleeProximityEffect.mockImplementation((_flag, _attacker, threats) =>
        threats.length === 1 && threats[0].name === 'Hostile' && threats[0].gridX === 3 && threats[0].gridY === 3
          ? { mode: 'disadvantage', reason: 'Firing in melee' }
          : { mode: 'ok' });
      const result = await buildAttack();
      expect(result.forcedMode).toBe('disadvantage');
      expect(result.rangeReason).toBe('Firing in melee');
    });
  });

  describe('target position resolution', () => {
    // Position precedence is only observable through the coordinates fed to
    // computeCover — that argument IS the seam contract here.
    it('resolves player target position from map players (not placed items)', async () => {
      loadMapData.mockResolvedValue(makeMapData(
        [{ name: 'Fighter1', gridX: 1, gridY: 1 }, { name: 'Orc', gridX: 12, gridY: 12 }],
      ));
      getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', 'Orc', 10, 10));
      getTargetFromAttacker.mockReturnValue({ name: 'Orc', gridX: 10, gridY: 10 });
      const result = await buildAttack();
      expect(result.targetName).toBe('Orc');
      expect(getNearestPlacedItem).not.toHaveBeenCalled();
      // Cover rides the map-player coords (12,12), not the combat-context coords.
      expect(computeCover).toHaveBeenCalledWith(
        { gridX: 1, gridY: 1 }, { gridX: 12, gridY: 12 }, expect.any(Set), [],
      );
    });

    it('resolves NPC target position from nearest placed item', async () => {
      loadMapData.mockResolvedValue(makeMapData(
        [{ name: 'Fighter1', gridX: 1, gridY: 1 }],
        [{ name: 'Orc', gridX: 11, gridY: 11, type: 'npc' }],
      ));
      getCombatContext.mockResolvedValue(makeCombatContext('Fighter1', 'Orc', 10, 10));
      getTargetFromAttacker.mockReturnValue({ name: 'Orc', gridX: 10, gridY: 10 });
      getNearestPlacedItem.mockReturnValue({ name: 'Orc', gridX: 11, gridY: 11 });
      const result = await buildAttack();
      expect(result.targetName).toBe('Orc');
      expect(getNearestPlacedItem).toHaveBeenCalledWith(
        expect.any(Array), 'Orc', expect.objectContaining({ gridX: 1, gridY: 1 }),
      );
      // Cover is computed from the placed-item position (11,11), not the combat-context coords.
      expect(computeCover).toHaveBeenCalledWith(
        { gridX: 1, gridY: 1 }, { gridX: 11, gridY: 11 }, expect.any(Set), expect.any(Array),
      );
    });
  });

  describe('aura effects with map data — target position resolved', () => {
    it('threads the resolved targetPos and mapData into the wolf aura check', async () => {
      setupTargetOnMap();
      getWolfAdvantageAgainst.mockImplementation((opts) => (opts.targetPos ? { advantage: true } : { advantage: false }));
      const result = await buildAttack();
      expect(result.forcedMode).toBe('advantage');
      expect(getWolfAdvantageAgainst).toHaveBeenCalledWith(
        expect.objectContaining({ targetPos: { gridX: 10, gridY: 10 }, targetName: 'Orc', mapData: expect.any(Object) }),
      );
    });

    it.each([
      ['duplicity aura advantage', () => mapLaneAuraOnly(getDuplicityAdvantageAgainst, { advantage: true }), 'advantage'],
      ['lion aura disadvantage', () => mapLaneAuraOnly(getLionDisadvantageAgainst, { disadvantage: true }), 'disadvantage'],
      // Apply-model (adjudication 2026-12-27 item 1 — sync-lane parity): auras
      // APPLY; the map lane's old count-and-cancel tie (wolf adv + lion dis → no
      // mode) was app-invented — the book has NO aura-cancel concept. First match
      // wins (sync-lane resolver order): the wolf advantage applies and the lion
      // does NOT cancel it.
      ['wolf advantage + lion disadvantage → wolf applies (no cancel)', () => {
        mapLaneAuraOnly(getWolfAdvantageAgainst, { advantage: true, source: 'WolfBarbarian' });
        mapLaneAuraOnly(getLionDisadvantageAgainst, { disadvantage: true });
      }, 'advantage'],
      // Strongest-form apply-model pin: two SAME-type auras → the effect applies
      // ONCE and does NOT cancel (no tie-out to no mode, no double-apply).
      ['wolf + duplicity both advantage → applies once (no cancel)', () => {
        mapLaneAuraOnly(getWolfAdvantageAgainst, { advantage: true, source: 'WolfBarbarian' });
        mapLaneAuraOnly(getDuplicityAdvantageAgainst, { advantage: true });
      }, 'advantage'],
    ])('map auras: %s', async (_label, arrange, expected) => {
      setupTargetOnMap();
      arrange();
      const result = await buildAttack();
      expect(result.forcedMode).toBe(expected);
    });

    it('threads the aura attribution reason (sync-lane effect-application idiom)', async () => {
      setupTargetOnMap();
      mapLaneAuraOnly(getWolfAdvantageAgainst, { advantage: true, source: 'WolfBarbarian' });
      const result = await buildAttack();
      expect(result.forcedMode).toBe('advantage');
      expect(result.advantageReason).toBe('Wolf rage aura — enemy of raging WolfBarbarian within 5 ft');
    });

    it('corona is NEVER counted into mapDis on the attack lane (save-only effect)', async () => {
      setupTargetOnMap();
      // bug-corona-save-disadv-applied-to-attack-roll: accumulateAuraCounts used
      // to tax the ATTACK roll when the weapon's own damageType matched the
      // corona buff's enemiesDisadvantageSaves. Corona rides the SAVE lane only
      // (handleNpcSaveDamage / handlePlayerSaveDamage / aoeService / DivineSparkModal).
      getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true, source: 'ElderPaladin' });
      const result = await buildAttack();
      expect(getCoronaSaveDisadvantage).not.toHaveBeenCalled();
      expect(result.forcedMode).toBeUndefined();
    });
  });

  describe('aura effects with map data — no target position', () => {
    it('falls back to the skipRangeCheck aura lane when target position is null', async () => {
      loadMapData.mockResolvedValue(makeMapData([{ name: 'Fighter1', gridX: 1, gridY: 1 }]));
      getCombatContext.mockResolvedValue(null);
      mapLaneAuraOnly(getWolfAdvantageAgainst, { advantage: true });
      const result = await buildAttack();
      expect(result.forcedMode).toBe('advantage');
      expect(getWolfAdvantageAgainst).toHaveBeenCalledWith(
        expect.objectContaining({ skipRangeCheck: true, targetName: 'Orc', mapData: expect.any(Object) }),
      );
    });
  });
});

// B3 (fixpass#1137) — Elemental Attunement REACH grant (PHB 2024 pp.106-107): "When you
// make an Unarmed Strike, your reach is 10 feet greater than normal." Unit-tested directly;
// the wiring into buildAttackContext is exercised by the integration cases above (they run
// non-EA characters, so the grant stays inert and the lane is byte-unchanged).
describe('applyElementalAttunementReach (B3 fixpass#1137)', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('adds +10 melee reach for an UNARMED strike while EA is active (and reads the flag)', () => {
        getRuntimeValue.mockReturnValue(true);
        const result = applyElementalAttunementReach({ meleeReachBonus: 0 }, { weaponType: 'unarmed' }, { name: 'TestMonk' }, 'test-campaign');
        expect(result.meleeReachBonus).toBe(10);
        expect(getRuntimeValue).toHaveBeenCalledWith('TestMonk', 'elementalAttunementActive', 'test-campaign');
    });

    it('never stacks over a larger existing reach grant (the app\'s max convention, not additive)', () => {
        getRuntimeValue.mockReturnValue(true);
        const result = applyElementalAttunementReach({ meleeReachBonus: 15 }, { weaponType: 'unarmed' }, { name: 'TestMonk' }, 'test-campaign');
        expect(result.meleeReachBonus).toBe(15);
    });

    it('is inert when EA is inactive (returns the same feats object)', () => {
        getRuntimeValue.mockReturnValue(false);
        const feats = { meleeReachBonus: 0 };
        expect(applyElementalAttunementReach(feats, { weaponType: 'unarmed' }, { name: 'TestMonk' }, 'test-campaign')).toBe(feats);
    });

    it('is inert for non-unarmed attacks and reads NO flag (weaponType gate is first)', () => {
        getRuntimeValue.mockReturnValue(true);
        const feats = { meleeReachBonus: 0 };
        expect(applyElementalAttunementReach(feats, { weaponType: 'melee' }, { name: 'TestMonk' }, 'test-campaign')).toBe(feats);
        expect(getRuntimeValue).not.toHaveBeenCalled();
    });
});

// S252 F1 — declared-maneuver reach (2014 PHB Lunging Attack declaration
// lane). Unit-tested directly (the EA pattern above); the consume leg is the
// REAL maneuverDeclaration.js leg over the mocked runtime store. The wiring
// into buildAttackContext rides the same one-line chain as the EA grant — the
// integration cases above run non-declaring characters, so it stays inert.
describe('applyDeclaredManeuverReach (S252 F1)', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    const mockDeclared = () => getRuntimeValue.mockImplementation((entity, key) =>
        key === 'declaredManeuver' ? DECLARED_STAMP : undefined);

    it('melee weapon attack + valid declaration: +5 composes into the feats and the stamp is consumed (die → sticky)', () => {
        mockDeclared();
        const result = applyDeclaredManeuverReach({ meleeReachBonus: 0 }, { weaponType: 'melee' }, { name: 'TestFighter' }, 'test-campaign');
        expect(result.meleeReachBonus).toBe(5);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'declaredManeuver', null, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'declaredManeuverDieValue', 4, 'test-campaign');
    });

    it('composes ADDITIVELY over an existing reach grant (book: "increase your reach ... by 5 feet" — an increment, not the EA set-value max convention)', () => {
        mockDeclared();
        const result = applyDeclaredManeuverReach({ meleeReachBonus: 10 }, { weaponType: 'melee' }, { name: 'TestFighter' }, 'test-campaign');
        expect(result.meleeReachBonus).toBe(15);
    });

    it('ranged attacks do NOT consume — the declaration persists for the melee weapon attack it was made for', () => {
        mockDeclared();
        const feats = { meleeReachBonus: 0 };
        expect(applyDeclaredManeuverReach(feats, { weaponType: 'ranged' }, { name: 'TestFighter' }, 'test-campaign')).toBe(feats);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('no declaration: inert (same feats object, zero writes)', () => {
        getRuntimeValue.mockReturnValue(undefined);
        const feats = { meleeReachBonus: 0 };
        expect(applyDeclaredManeuverReach(feats, { weaponType: 'melee' }, { name: 'TestFighter' }, 'test-campaign')).toBe(feats);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('unarmed strikes consume (a melee weapon attack — the fold discriminator)', () => {
        mockDeclared();
        const result = applyDeclaredManeuverReach({ meleeReachBonus: 0 }, { weaponType: 'unarmed' }, { name: 'TestFighter' }, 'test-campaign');
        expect(result.meleeReachBonus).toBe(5);
    });
});
