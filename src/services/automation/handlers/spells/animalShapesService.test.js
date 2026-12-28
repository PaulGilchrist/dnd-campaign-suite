// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
//
// LANE: animalShapesService.js mutation lane (#1860 — second of animalShapes trio,
// handler lane closed, spellData closes next). This lane owns the service's storage
// writes: confirm-transform targetEffects MERGE pins (same-target replace incl.
// array-target normalisation, other-target/other-effect preservation, skipSync=true)
// — distinct from the handler's read-only already-transformed guard. Also owns
// pendingExpirations filter+push exact arrays (apply + revert sides), THP grant /
// remainder via setRuntimeObject only (never setRuntimeValue), polymorphOriginal
// capture-once, and combatSummary persistence. All deps mocked; deterministic.
//
// TRIO MAP:
// - animalShapesHandler.test.js: dispatch entry, read-only guard, popup composition.
// - animalShapesSpellData.test.js: spells.json automation.type data pin — AND the
//   ONLY pinner of the disk rows' dual-ruleset flags (5e concentration:true /
//   2024 concentration:false). The CONC legs bind those flags to the engine
//   conditional via the caster's `rules` field; they never re-pin the rows.
// Consumers (different seams, not dupes): clearExpirationEffects*.test.js and
// CreatureCard*.test.js / CreatureBadge consumers mock this service and own their seam.
//
// TRIM HISTORY (consolidations):
// - three revert-side pendingExpirations-filter tests (one literal duplicate pair +
//   one discriminating variant) → one exact-array pin + one no-write guard (the
//   filtered.length===expirations.length early-return was previously unpinned).
// - three apply-side expiration tests (add-existing-filter) → one exact-array pin.
// - weak "should set animal_shapes targetEffect" (Array.isArray only) → exact merge pin.
// - two THP revert tests that both asserted tempHp:0 (non-discriminating) →
//   remainder(7) / clamp(0) / no-grant(no-write) triple.
// - shared mutable creature fixture → per-test factory (no cross-test bleed).
// - 2026-12-11 pass (31 → 26 tests):
//   • three owner-law queue legs (count maturity / anchor / sweep-marker) → ONE
//     end-to-end leg over the REAL expirationQueue with the producer's actual
//     entry (the generic ladder itself is pinned in expirationQueue.test.js;
//     only the producer→queue wiring stays here).
//   • disk-anchor conc test REMOVED — its row re-pins duplicated
//     animalShapesSpellData.test.js:71-83 (violating this file's own lane law)
//     and its engine legs duplicated the 5e-face / 2024-face tests.
//   • "first transform captures TRUE original + THP once" REMOVED — the apply
//     full-write-contract test rides the same path (apply delegates to confirm)
//     and the re-form test's first half.
//   • "re-form keeps ORIGINAL cast stamp" REMOVED — the already-armed guard is
//     the same path pinned by multi-target ONE-per-CAST + never-clobbers.
//   • break-path leg trimmed of stat-restore + sibling-arm isolation
//     assertions (pinned in the revert describe and
//     clearExpirationEffects_additional_types.test.js).
// - 2026-12-25 pass (29 → 26 tests):
//   • null-map + empty-map no_targets guards → ONE parameterized it.each.
//   • "5e face arms exactly once" ABSORBED into the full-write-contract test
//     (same apply→confirm path; the caster now rides the combat state and the
//     one-persist + arm assertions join the write contract).
//   • "5e multi-target ONE-per-CAST" ABSORBED into the apply-side aggregation
//     test (same two-target cast, + one-arm assertion).
//   • getAnimalShapesCaster found/null pair → one test with both faces.
//   • 2024-face byte-identical test dropped its expirations/targetEffects
//     re-pins (already exact-pinned by the apply-side pendingExpirations and
//     confirm-side targetEffects-merge tests); face-equality + zero-arm kept.
//
// CONC LANE (added 2026-11-29, owner ruling Q10→OPTION A): the dual-ruleset
// concentration arming/revert and the break-path through the REAL
// clearExpirationEffects dispatcher ride the bottom describes. The trio's disk
// BY-name row anchors (5e concentration:true / 2024 concentration:false) stay
// in animalShapesSpellData.test.js:71-83 — the CONC legs bind those DISK flags
// to the engine CONDITIONAL, they do not re-pin the rows.

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

// The canonical helper is captured, not executed — the fake MIRRORS its write
// shape (concentrationService.js:111-120) so the empty-slot guard and the
// multi-target exactly-once leg see what the real helper would leave behind.
// clearExpirationEffects.js (imported REAL for the break-path leg) reads the
// other three names off this module — provided to keep the lane's module graph
// closed; the 'animal_shapes' dispatch arm never invokes them.
vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

// clearExpirationEffects.js siblings other than animalShapesService (REAL):
// stubbed so only the animal_shapes revert arm can fire in the break-path leg.
vi.mock('../../../ui/utils.js', () => ({
  default: { getName: vi.fn((v) => String(v)) },
}));
vi.mock('./polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('./truePolymorphService.js', () => ({ revertTruePolymorph: vi.fn() }));
vi.mock('./shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
vi.mock('../../../combat/summons/summonedCreatureService.js', () => ({ removeSummonedCreatures: vi.fn() }));

import { getRuntimeValue, setRuntimeValue, setRuntimeObject, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { clearExpirationEffects } from '../../../rules/effects/clearExpirationEffects.js';
import { processExpirationList, sweepCombatScopedExpirations } from '../../../rules/effects/expirationQueue.js';
import { applyAnimalShapes, revertAnimalShapes, getActiveAnimalShapes, getAnimalShapesCaster, confirmAnimalShapesTransform } from './animalShapesService.js';

const campaignName = 'TestCampaign';
const casterName = 'Druid1';
const targetName = 'Rogue1';
const spell = { name: 'Animal Shapes', level: 8 };

const beast = {
  name: 'Wolf',
  index: 'wolf',
  size: 'Large',
  hit_points: 13,
  armor_class: 11,
  speed: { walk: 40 },
  challenge_rating: '1/4',
  actions: [{ name: 'Bite' }],
};

function makeCreature(overrides = {}) {
  return { name: targetName, type: 'player', maxHp: 10, ac: 14, speed: { walk: 30 }, currentHp: 8, ...overrides };
}

const makeCaster = (concentration = null) => ({ name: casterName, type: 'player', concentration });
const casterStats5e = { name: casterName, rules: '5e', proficiency: 3, spellAbilities: { saveDc: 15 } };

// Router over the service's runtime reads — replaces positional mock chains.
function mockState({ creatures = [makeCreature()], targetEffects = [], pendingExpirations = [], tempHp = 0, animalShapesTempHp = 0 } = {}) {
  const cs = { creatures };
  getCombatContext.mockResolvedValue(cs);
  getCombatSummary.mockReturnValue(cs);
  getRuntimeValue.mockImplementation((key, subKey) => {
    if (key === 'campaign' && subKey === 'targetEffects') return targetEffects;
    if (key === casterName && subKey === 'pendingExpirations') return pendingExpirations;
    if (key === targetName && subKey === 'tempHp') return tempHp;
    if (key === targetName && subKey === 'animalShapesTempHp') return animalShapesTempHp;
    return undefined;
  });
  return cs;
}

beforeEach(() => {
  getRuntimeValue.mockReset();
  setRuntimeValue.mockReset();
  setRuntimeObject.mockReset();
  getCombatSummary.mockReset();
  getCombatContext.mockReset();
  setCombatSummaryCache.mockReset();
  addEntry.mockReset().mockResolvedValue();
  storage.set.mockReset().mockResolvedValue(undefined);
  // Mirror of the canonical helper's write (concentrationService.js:111-120):
  // find the creature, stamp {id, spell: trimmed, dc, target}. Keeps the
  // empty-slot guard and the multi-target exactly-once leg seeing what the
  // REAL helper leaves behind.
  addConcentration.mockReset().mockImplementation((combatSummary, creatureName, spellName, dc, target = null) => {
    const concCreature = combatSummary.creatures.find(c => c.name === creatureName);
    if (!concCreature) return;
    concCreature.concentration = {
      id: `test-conc-${addConcentration.mock.calls.length}`,
      spell: spellName.trim(),
      dc,
      target,
    };
  });
});

describe('animalShapesService', () => {
  describe('applyAnimalShapes', () => {
    it.each([
      ['null targetBeastMap', null],
      ['empty targetBeastMap', {}],
    ])('should return {ok:false, reason:"no_targets"} for %s before any combat read, nothing written', async (_label, targetBeastMap) => {
      const result = await applyAnimalShapes({ targetBeastMap, casterName, spell, campaignName });
      expect(result).toEqual({ ok: false, reason: 'no_targets' });
      expect(getCombatContext).not.toHaveBeenCalled();
      expect(setRuntimeObject).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('should transform a target with the chosen beast (full write contract — the 5e face also arms concentration in the SAME persist)', async () => {
      const creature = makeCreature();
      const caster = makeCaster();
      const cs = mockState({ creatures: [caster, creature] });
      const result = await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: casterStats5e, campaignName });

      expect(result.ok).toBe(true);
      expect(result.results).toEqual([{ ok: true }]);
      expect(creature.polymorphOriginal).toEqual({ maxHp: 10, ac: 14, speed: { walk: 30 } });
      expect(creature.maxHp).toBe(13);
      expect(creature.ac).toBe(11);
      expect(creature.speed).toEqual({ walk: 40 });
      expect(creature.animalShapesSource).toBe(casterName);
      expect(creature.beastName).toBe('Wolf');
      expect(creature.animalShapesBeast).toEqual({
        name: 'Wolf', index: 'wolf', size: 'Large', hitPoints: 13, armorClass: 11, speed: { walk: 40 }, challengeRating: '1/4',
      });
      expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 13, animalShapesTempHp: 13 }, campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'tempHp', expect.anything(), campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'animalShapesTempHp', expect.anything(), campaignName);
      // 5e face: concentration arms exactly once through the canonical helper,
      // riding the SAME single combatSummary persist as the transform.
      expect(addConcentration).toHaveBeenCalledTimes(1);
      expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'Animal Shapes', 15);
      expect(caster.concentration).toMatchObject({ spell: 'Animal Shapes', dc: 15, target: null });
      expect(storage.set).toHaveBeenCalledTimes(1);
      expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
      expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-animal-shapes',
        targetName,
        saveDc: 0,
        saveType: 'WIS',
        success: false,
        description: `${targetName} is transformed into Wolf (CR 1/4) by ${casterName}'s Animal Shapes.`,
      });
    });

    // B3-3 (fixpass#830 follow-on; owner ruling "return an honest failure when
    // nothing was attempted"): the pre-fix contract let skipped targets vanish
    // from the ledger — an all-skipped cast left results EMPTY and
    // [].every(...) vacuously returned true → {ok:true} over nothing attempted.
    // Skips now land as honest per-target refusals; the host's refuse copy
    // (CharSheet.jsx:312-319) already surfaces the aggregate.
    it('B3-3: every target skipped → honest {ok:false} with one per-target refusal per cause (no_target / no_beast), nothing written', async () => {
      mockState({ creatures: [{ name: 'OtherTarget', type: 'player' }] });
      const result = await applyAnimalShapes({
        targetBeastMap: { [targetName]: beast, 'OtherTarget': null },
        casterName,
        spell,
        campaignName,
      });
      expect(result.ok).toBe(false);
      expect(result.results).toEqual([
        { ok: false, reason: 'no_target' }, // Rogue1 not in combat
        { ok: false, reason: 'no_beast' },  // OtherTarget in combat, no beast selected
      ]);
      expect(setRuntimeObject).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('B3-3: partial skip — the found target still transforms, the skipped one lands as a refusal, the aggregate refuses {ok:false}', async () => {
      const creature = makeCreature();
      mockState({ creatures: [creature] });
      const result = await applyAnimalShapes({
        targetBeastMap: { [targetName]: beast, 'GhostAlly': beast },
        casterName,
        spell,
        campaignName,
      });
      expect(result.ok).toBe(false);
      expect(result.results).toEqual([{ ok: true }, { ok: false, reason: 'no_target' }]);
      expect(creature.beastName).toBe('Wolf');
    });

    it('should transform every target in the map (apply-side aggregation; 5e concentration is ONE-per-CAST across the whole cast)', async () => {
      const c1 = makeCreature();
      const c2 = makeCreature({ name: 'Rogue2', maxHp: 12, ac: 13 });
      const caster = makeCaster();
      const bat = { ...beast, index: 'bat', name: 'Bat', hit_points: 1, armor_class: 12 };
      mockState({ creatures: [c1, c2, caster] });
      const result = await applyAnimalShapes({
        targetBeastMap: { [targetName]: beast, 'Rogue2': bat },
        casterName,
        spell,
        playerStats: casterStats5e,
        campaignName,
      });
      expect(result).toEqual({ ok: true, results: [{ ok: true }, { ok: true }] });
      expect(c1.beastName).toBe('Wolf');
      expect(c1.maxHp).toBe(13);
      expect(c2.beastName).toBe('Bat');
      expect(c2.maxHp).toBe(1);
      expect(c2.ac).toBe(12);
      expect(setRuntimeObject).toHaveBeenCalledWith('Rogue2', { tempHp: 1, animalShapesTempHp: 1 }, campaignName);
      // ONE concentration covers ALL targets (RAW): two transforms, exactly one arm.
      expect(addConcentration).toHaveBeenCalledTimes(1);
      expect(caster.concentration).toMatchObject({ spell: 'Animal Shapes' });
    });

    it('writes pendingExpirations exactly: drops stale same-target animal_shapes, preserves others, appends exact owner-law finite clock (24h ⇒ 14400 + until:longRest day-scale class, never the retired Infinity sentinel)', async () => {
      const creature = makeCreature();
      const staleExp = { target: targetName, effects: [{ type: 'animal_shapes' }], appliedRound: 1, expiryRounds: 14400, expireOnCreatureName: targetName, until: 'combat' };
      const otherAnimalExp = { target: 'OtherTarget', effects: [{ type: 'animal_shapes' }], appliedRound: 2, expiryRounds: 3, expireOnCreatureName: 'OtherTarget' };
      const sameTargetHasteExp = { target: targetName, effects: [{ type: 'haste' }], appliedRound: 1, expiryRounds: 5, expireOnCreatureName: targetName };
      mockState({ creatures: [creature], pendingExpirations: [staleExp, otherAnimalExp, sameTargetHasteExp] });

      await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, campaignName });

      expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [
        otherAnimalExp,
        sameTargetHasteExp,
        { target: targetName, effects: [{ type: 'animal_shapes' }], appliedRound: 1, expiryRounds: 14400, expireOnCreatureName: targetName, until: 'longRest' },
      ], campaignName);
    });
  });

  // OWNER DURATION LAW (2026-11-29 + fix#40 producer flip): animal shapes arms
  // the authored 24-hour backstop as a FINITE 14,400-round count (1 round = 6
  // seconds) + the DAY-SCALE sweep marker until:'longRest' (AGENTS.md names
  // Animal Shapes in the ≥24-hour class — cleared ONLY by a long rest, count
  // maturity, or a manual GM action; NEVER a new initiative roll or a short
  // rest), and keeps the expireOnCreatureName(target) anchor for death-revert.
  // The retired Infinity sentinel is never emitted. These legs drive the REAL
  // queue (expirationQueue.js:222-234 SWEEP_CLASS_SEAMS).
  describe('owner-law finite clock (24h ⇒ 14400 + until:longRest day-scale, anchor kept)', () => {
    async function armClock() {
      mockState({ creatures: [makeCreature()] });
      await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, campaignName });
      return setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations').at(-1)[2];
    }

    function storeBacked(armed) {
      getRuntimeValue.mockImplementation((name, key) =>
        (name === casterName && key === 'pendingExpirations' ? armed : []));
    }

    it('the armed entry rides the REAL queue end-to-end: newCombat/shortRest sweeps never touch it, longRest drains it early, the creature anchor drains it at the anchor turn, and the 14400 count matures exactly at appliedRound+14400 (entry shape pinned exactly in the apply-side test above; generic ladder pinned in expirationQueue.test.js)', async () => {
      const armed = await armClock();
      storeBacked(armed);

      // Day-scale class (≥24h — AGENTS.md names Animal Shapes): the
      // combat-scoped seams must NOT drain it; only the longRest seam does,
      // long before the count matures (expirationQueue.js SWEEP_CLASS_SEAMS).
      expect(sweepCombatScopedExpirations({ campaignName, ownerName: casterName, seam: 'newCombat' })).toBe(0);
      expect(sweepCombatScopedExpirations({ campaignName, ownerName: casterName, seam: 'shortRest' })).toBe(0);
      expect(sweepCombatScopedExpirations({ campaignName, ownerName: casterName, seam: 'longRest' })).toBe(1);
      expect(setRuntimeValue).toHaveBeenLastCalledWith(casterName, 'pendingExpirations', [], campaignName);

      // Anchor leg: the target's own turn (currentRound > appliedRound) drains
      // the entry even though the count is far from mature — never a
      // wall-clock.
      expect(processExpirationList(armed, 2, casterName, campaignName, targetName))
        .toEqual({ processed: [], expiredCount: 1, changed: true });

      // Count ladder: retained through appliedRound+14399, exact maturity at
      // appliedRound+14400 (activeName kept off the anchor so only the COUNT
      // can expire it here). processExpirationList is non-mutating, so all
      // legs above ride the same armed array.
      expect(processExpirationList(armed, 14400, casterName, campaignName, 'Nobody'))
        .toEqual({ processed: armed, expiredCount: 0, changed: false });
      expect(processExpirationList(armed, 14401, casterName, campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
    });
  });

  describe('confirmAnimalShapesTransform', () => {
    it('should return error when creature not found in combat, writing nothing', async () => {
      mockState({ creatures: [{ name: 'OtherTarget', type: 'player' }] });
      const result = await confirmAnimalShapesTransform({ targetName, beast, casterName, spell, campaignName });
      expect(result).toEqual({ ok: false, reason: 'no_target' });
      expect(setRuntimeObject).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('targetEffects MERGE exact: replaces same-target animal_shapes (incl. array-target), preserves other effects and other targets, skipSync=true', async () => {
      const creature = makeCreature();
      const sameTargetArrayTarget = { effect: 'animal_shapes', target: [targetName], source: 'OldCaster' };
      const sameTargetHaste = { effect: 'haste', target: targetName, source: 'Sorc1' };
      const otherTargetAnimal = { effect: 'animal_shapes', target: 'OldTarget', source: 'OldCaster' };
      mockState({ creatures: [creature], targetEffects: [sameTargetArrayTarget, sameTargetHaste, otherTargetAnimal] });

      await confirmAnimalShapesTransform({ targetName, beast, casterName, spell, campaignName });

      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
        sameTargetHaste,
        otherTargetAnimal,
        { target: targetName, source: casterName, effect: 'animal_shapes', duration: '24hours', beastName: 'Wolf' },
      ], campaignName, true);
    });

    it('re-form keeps TRUE polymorphOriginal and does NOT re-grant THP', async () => {
      const fresh = makeCreature({ maxHp: 50, ac: 18, speed: { walk: 30 }, currentHp: 45 });
      mockState({ creatures: [fresh] });
      await confirmAnimalShapesTransform({ targetName, beast, casterName, spell, campaignName });
      expect(fresh.polymorphOriginal).toEqual({ maxHp: 50, ac: 18, speed: { walk: 30 } });
      expect(fresh.maxHp).toBe(13);

      setRuntimeObject.mockClear();
      const biggerBeast = { ...beast, index: 'polar-bear', name: 'Polar Bear', hit_points: 42, armor_class: 12 };
      await confirmAnimalShapesTransform({ targetName, beast: biggerBeast, casterName, spell, campaignName });

      expect(fresh.polymorphOriginal).toEqual({ maxHp: 50, ac: 18, speed: { walk: 30 } });
      expect(fresh.maxHp).toBe(42);
      expect(fresh.ac).toBe(12);
      const tempHpWrites = setRuntimeObject.mock.calls.filter(call => 'tempHp' in (call[1] || {}));
      expect(tempHpWrites).toHaveLength(0);
    });
  });

  describe('revertAnimalShapes', () => {
    it('restores original stats, clears beast fields, persists summary, returns true, logs full revert', () => {
      const creature = makeCreature({
        polymorphOriginal: { maxHp: 10, ac: 14, speed: { walk: 30 } },
        animalShapesSource: casterName,
        animalShapesBeast: { name: 'Wolf' },
        beastName: 'Wolf',
        maxHp: 13,
        ac: 11,
        speed: { walk: 40 },
      });
      mockState({ creatures: [creature] });

      const result = revertAnimalShapes(targetName, campaignName);

      expect(result).toBe(true);
      expect(creature.maxHp).toBe(10);
      expect(creature.ac).toBe(14);
      expect(creature.speed).toEqual({ walk: 30 });
      expect(creature.animalShapesSource).toBeUndefined();
      expect(creature.animalShapesBeast).toBeUndefined();
      expect(creature.beastName).toBeUndefined();
      expect(creature.polymorphOriginal).toBeUndefined();
      expect(storage.set).toHaveBeenCalledWith('combatSummary', { creatures: [creature] }, campaignName);
      expect(setCombatSummaryCache).toHaveBeenCalledWith({ creatures: [creature] }, campaignName);
      expect(setRuntimeObject).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: 'Animal Shapes',
        description: `${targetName} reverts to their normal form.`,
      });
    });

    it('THP revert: grants remainder to other sources, clamps at zero, stays silent without a grant', () => {
      const creature = makeCreature({
        polymorphOriginal: { maxHp: 10, ac: 14, speed: { walk: 30 } },
        animalShapesSource: casterName,
        beastName: 'Wolf',
        maxHp: 13,
        ac: 11,
        speed: { walk: 40 },
      });
      mockState({ creatures: [creature], tempHp: 20, animalShapesTempHp: 13 });
      revertAnimalShapes(targetName, campaignName);
      expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 7, animalShapesTempHp: 0 }, campaignName);
      expect(setRuntimeValue).not.toHaveBeenCalledWith(targetName, 'tempHp', expect.anything(), campaignName);

      // stored below granted -> clamped at 0
      setRuntimeObject.mockClear();
      mockState({ creatures: [creature], tempHp: 5, animalShapesTempHp: 13 });
      revertAnimalShapes(targetName, campaignName);
      expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 0, animalShapesTempHp: 0 }, campaignName);

      // no animal-shapes grant -> no THP write at all
      setRuntimeObject.mockClear();
      mockState({ creatures: [creature], tempHp: 5, animalShapesTempHp: 0 });
      revertAnimalShapes(targetName, campaignName);
      expect(setRuntimeObject).not.toHaveBeenCalled();
    });

    it('returns false and writes nothing when creature was never transformed', () => {
      mockState({ creatures: [makeCreature()] });

      const result = revertAnimalShapes(targetName, campaignName);

      expect(result).toBe(false);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(setRuntimeObject).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      // Honest-copy law (owner ruling Q14 2026-12-19 — shapechangeService
      // twin): the reversion claim is gated on `changed`; a never-transformed
      // face emits no "reverts to their normal form" row.
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('missing polymorphOriginal snapshot wipes NOTHING — all three restores are undefined-guarded (current stats kept)', () => {
      // Owner ruling Q14 2026-12-19 twin of the polymorphService guard pin:
      // pre-fix the unguarded maxHp/ac assigns wiped these to undefined on a
      // missing/partial snapshot; the truePolymorphService
      // revertObjectTruePolymorph idiom now keeps the current values.
      const creature = makeCreature({
        maxHp: 13, ac: 11, speed: { walk: 40 },
        animalShapesSource: casterName,
        beastName: 'Wolf',
      });
      mockState({ creatures: [creature] });

      const result = revertAnimalShapes(targetName, campaignName);

      expect(result).toBe(true);
      expect(creature.maxHp).toBe(13); // snapshot absent → current value kept, never undefined
      expect(creature.ac).toBe(11);
      expect(creature.speed).toEqual({ walk: 40 });
    });

    it('finds caster from targetEffect when creature lacks animalShapesSource and still removes the effect', () => {
      const creature = makeCreature({ maxHp: 13, ac: 11, speed: { walk: 40 } });
      const animalShapesTe = { effect: 'animal_shapes', target: targetName, source: casterName };
      const hasteTe = { effect: 'haste', target: targetName, source: 'Sorc1' };
      mockState({ creatures: [creature], targetEffects: [animalShapesTe, hasteTe] });

      const result = revertAnimalShapes(targetName, campaignName);

      expect(result).toBe(false); // creature never marked transformed — stats untouched
      expect(creature.maxHp).toBe(13);
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [hasteTe], campaignName, true);
    });

    it('pendingExpirations revert exact: drops same-target animal_shapes entry, preserves unrelated entries', () => {
      const creature = makeCreature({
        polymorphOriginal: { maxHp: 10, ac: 14, speed: { walk: 30 } },
        animalShapesSource: casterName,
        beastName: 'Wolf',
        maxHp: 13,
        ac: 11,
        speed: { walk: 40 },
      });
      const staleExp = { target: targetName, effects: [{ type: 'animal_shapes' }, { type: 'haste' }], appliedRound: 1, expiryRounds: 5, expireOnCreatureName: targetName };
      const sameTargetOtherExp = { target: targetName, effects: [{ type: 'bless' }], appliedRound: 1, expiryRounds: 2, expireOnCreatureName: targetName };
      const otherExp = { target: 'OtherTarget', effects: [{ type: 'polymorph' }], appliedRound: 1, expiryRounds: 3, expireOnCreatureName: 'OtherTarget' };
      mockState({ creatures: [creature], pendingExpirations: [staleExp, sameTargetOtherExp, otherExp] });

      revertAnimalShapes(targetName, campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [sameTargetOtherExp, otherExp], campaignName);
    });

    it('does not write pendingExpirations when nothing matches (early-return guard)', () => {
      const creature = makeCreature({
        polymorphOriginal: { maxHp: 10, ac: 14, speed: { walk: 30 } },
        animalShapesSource: casterName,
        beastName: 'Wolf',
      });
      const sameTargetHasteExp = { target: targetName, effects: [{ type: 'haste' }], appliedRound: 1, expiryRounds: 5, expireOnCreatureName: targetName };
      const otherAnimalExp = { target: 'OtherTarget', effects: [{ type: 'animal_shapes' }], appliedRound: 1, expiryRounds: 14400, expireOnCreatureName: 'OtherTarget', until: 'combat' };
      mockState({ creatures: [creature], pendingExpirations: [sameTargetHasteExp, otherAnimalExp] });

      revertAnimalShapes(targetName, campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('getActiveAnimalShapes', () => {
    it('should return only animal_shapes effects, exactly', () => {
      const mine = { effect: 'animal_shapes', target: targetName };
      const barbarian = { effect: 'animal_shapes', target: 'Barbarian' };
      getRuntimeValue.mockReturnValue([
        { effect: 'polymorph', target: 'Goblin' },
        mine,
        { effect: 'haste', target: 'Wizard' },
        barbarian,
      ]);

      expect(getActiveAnimalShapes(campaignName)).toEqual([mine, barbarian]);
    });
  });

  describe('getAnimalShapesCaster', () => {
    it('should return the source of the animal_shapes effect (normalising array targets), and null when none targets the creature', () => {
      getRuntimeValue.mockReturnValue([
        { effect: 'polymorph', target: targetName, source: 'OtherCaster' },
        { effect: 'animal_shapes', target: [targetName], source: casterName },
      ]);
      expect(getAnimalShapesCaster(targetName, campaignName)).toBe(casterName);

      getRuntimeValue.mockReturnValue([
        { effect: 'polymorph', target: targetName, source: 'OtherCaster' },
        { effect: 'animal_shapes', target: 'Other', source: casterName },
      ]);
      expect(getAnimalShapesCaster(targetName, campaignName)).toBeNull();
    });
  });

  // ══ CONC LANE — DUAL-RULESET CONCENTRATION (owner ruling 2026-11-29,
  // Q10→OPTION A, superseding the L4-2 "no machinery armed" note) ══════
  // TEXTBOOK LAW BY-name (full disk rows anchored in
  // animalShapesSpellData.test.js:71-83 — the legs below BIND the disk flags
  // to the engine conditional per face, they do not re-pin the rows):
  //  5e   spells.json Animal Shapes — "duration": "Up to 24 hours", "concentration": true
  //  2024 spells.json Animal Shapes — "duration": "24 hours",          "concentration": false
  // Dispatch is on the CASTING character's rules field via the canonical
  // reader is2024 (rules-helpers.js:13). The helper/DC idiom is the shapechange
  // twin stampShapechangeConcentration (shapechangeService.js:45-54, SP-103).
  // The 2024 face stays byte-identical to fix#34: no arming anywhere (the
  // generic prepareSpellCast lane is inert there too — its row says
  // concentration:false), clock + anchor + long-rest sweep are its enders.
  describe('dual-ruleset concentration (owner ruling 2026-11-29 Q10→OPTION A)', () => {
    const caster = makeCaster;
    const stats5e = casterStats5e;
    const stats2024 = { name: casterName, rules: '2024', proficiency: 3, spellAbilities: { saveDc: 16 } };
    const transformedCreature = (overrides = {}) => makeCreature({
      animalShapesSource: casterName,
      polymorphOriginal: { maxHp: 10, ac: 14, speed: { walk: 30 } },
      beastName: 'Wolf',
      maxHp: 13,
      ac: 11,
      speed: { walk: 40 },
      ...overrides,
    });

    it('refuses to stamp a fabricated concentration DC when the caster has no saveDc — loud, ZERO stamp (Class A, gated item 2; SP-103 shapechange twin)', async () => {
      // The retired `|| 8 + (proficiency || 2)` tail FABRICATED 12 (prof 4) /
      // 10 (the `|| 2` floor) on rows without a cached saveDc. The builder
      // caches spellAbilities.saveDc for EVERY spellcaster — absence is
      // corrupt-only → loud refusal, ZERO stamp.
      mockState({ creatures: [caster(), makeCreature()] });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: { rules: '5e', proficiency: 4 }, campaignName });
        expect(addConcentration).not.toHaveBeenCalled();

        mockState({ creatures: [caster(), makeCreature()] });
        await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: { rules: '5e' }, campaignName });
        expect(addConcentration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('never clobbers a held concentration — replace (break + purge) is the prepareSpellCast seam; a foreign stamp stays reference-identical', async () => {
      const held = { spell: 'Bless', dc: 11 };
      const c = { ...caster(), concentration: held };
      mockState({ creatures: [c, makeCreature()] });
      const result = await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: stats5e, campaignName });
      expect(result.ok).toBe(true);
      expect(addConcentration).not.toHaveBeenCalled();
      expect(c.concentration).toBe(held);
    });

    it('skips concentration entirely when the caster is not in combat, still transforming (shapechange precedent)', async () => {
      mockState({ creatures: [makeCreature()] });
      const result = await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: stats5e, campaignName });
      expect(result.ok).toBe(true);
      expect(addConcentration).not.toHaveBeenCalled();
    });

    it('2024 face — ZERO arming and byte-identical write contract vs the 5e face (clock/te/THP/persist unsplit)', async () => {
      const c5 = caster();
      mockState({ creatures: [c5, makeCreature()] });
      await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: stats5e, campaignName });
      const snap = () => ({
        expirations: setRuntimeValue.mock.calls.filter(x => x[1] === 'pendingExpirations').at(-1)[2],
        targetEffects: setRuntimeValue.mock.calls.filter(x => x[1] === 'targetEffects').at(-1)[2],
        objectWrites: setRuntimeObject.mock.calls.map(x => [x[0], JSON.stringify(x[1]), x[2]]),
        persist: storage.set.mock.calls.map(x => [x[0], x[2]]),
      });
      const face5e = snap();

      setRuntimeValue.mockClear();
      setRuntimeObject.mockClear();
      storage.set.mockClear();
      addConcentration.mockClear();
      const c24 = caster();
      mockState({ creatures: [c24, makeCreature()] });
      await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: stats2024, campaignName });
      const face2024 = snap();

      expect(addConcentration).not.toHaveBeenCalled();
      expect(c24.concentration).toBeNull();
      // The ONLY face difference is the concentration stamp — everything the
      // spell stores is shared: finite 14400 + until:'longRest' + anchor clock
      // (owner duration law), te '24hours', THP grant, one persist. The exact
      // array contents are pinned by the apply-side pendingExpirations test and
      // the confirm-side targetEffects-merge test — not re-pinned here.
      expect(face2024).toEqual(face5e);
    });

    it('BREAK PATH (5e): the armed entry rides the SHARED clearExpirationEffects arm (the verbatim clearPendingExpirations call) — the REAL dispatcher reverts the REAL creature through revertAnimalShapes, te bucket evicted on empty, clock + THP purged, concentration slot untouched', async () => {
      const c = caster();
      const creature = makeCreature();
      mockState({ creatures: [c, creature] });
      await applyAnimalShapes({ targetBeastMap: { [targetName]: beast }, casterName, spell, playerStats: stats5e, campaignName });
      expect(c.concentration).toMatchObject({ spell: 'Animal Shapes' });
      const entry = setRuntimeValue.mock.calls.filter(x => x[1] === 'pendingExpirations').at(-1)[2][0];
      const armedTes = setRuntimeValue.mock.calls.filter(x => x[1] === 'targetEffects').at(-1)[2];

      // Break-seam order (createConcentrationHandlers.js:106-115): breakConcentration
      // nulls the slot FIRST, then cleanupConcentrationEffects drains the caster's
      // pendingExpirations through clearExpirationEffects (concentrationService.js:289-296).
      c.concentration = null;
      getRuntimeValue.mockImplementation((key, subKey) => {
        if (key === 'campaign' && subKey === 'targetEffects') return armedTes;
        if (key === casterName && subKey === 'pendingExpirations') return [entry];
        if (key === targetName && subKey === 'tempHp') return 13;
        if (key === targetName && subKey === 'animalShapesTempHp') return 13;
        return undefined;
      });
      setRuntimeValue.mockClear();
      setRuntimeObject.mockClear();

      clearExpirationEffects(entry.effects, entry.target, casterName, campaignName, entry);

      expect(creature.maxHp).toBe(10);
      expect(creature.animalShapesSource).toBeUndefined();
      expect(creature.beastName).toBeUndefined();
      expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith(casterName, 'pendingExpirations', [], campaignName);
      expect(setRuntimeObject).toHaveBeenCalledWith(targetName, { tempHp: 0, animalShapesTempHp: 0 }, campaignName);
      // The break-driven revert never rewrites the slot (already null at this
      // seam — the stamp-clear arm below is the maturity/manual-revert case).
      expect(c.concentration).toBeNull();
    });

    it('maturity/manual revert clears the caster Animal Shapes stamp it ends (SP-103 twin) — only with the caster\'s LAST target reverted, never a foreign spell\'s', () => {
      // (a) last target of that caster reverts → stamp dies with the spell.
      const c = { ...caster(), concentration: { id: 'x', spell: 'Animal Shapes', dc: 15, target: null } };
      mockState({
        creatures: [c, transformedCreature()],
        targetEffects: [{ target: targetName, source: casterName, effect: 'animal_shapes', duration: '24hours' }],
      });
      setRuntimeValue.mockClear();
      storage.set.mockClear();
      expect(revertAnimalShapes(targetName, campaignName)).toBe(true);
      expect(c.concentration).toBeNull();
      expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.objectContaining({ creatures: [c, expect.objectContaining({ name: targetName })] }), campaignName);

      // (b) another target still shaped under the SAME caster → ONE concentration
      // covers all targets (RAW): the stamp survives a partial revert.
      const c2 = { ...caster(), concentration: { spell: 'Animal Shapes', dc: 15 } };
      mockState({
        creatures: [c2, transformedCreature()],
        targetEffects: [
          { target: targetName, source: casterName, effect: 'animal_shapes', duration: '24hours' },
          { target: 'Rogue2', source: casterName, effect: 'animal_shapes', duration: '24hours' },
        ],
      });
      expect(revertAnimalShapes(targetName, campaignName)).toBe(true);
      expect(c2.concentration).toEqual({ spell: 'Animal Shapes', dc: 15 });

      // (c) a different spell's concentration is never touched by an animal-shapes revert.
      const c3 = { ...caster(), concentration: { spell: 'Bless', dc: 11 } };
      mockState({
        creatures: [c3, transformedCreature()],
        targetEffects: [{ target: targetName, source: casterName, effect: 'animal_shapes', duration: '24hours' }],
      });
      expect(revertAnimalShapes(targetName, campaignName)).toBe(true);
      expect(c3.concentration).toEqual({ spell: 'Bless', dc: 11 });
    });
  });
});
