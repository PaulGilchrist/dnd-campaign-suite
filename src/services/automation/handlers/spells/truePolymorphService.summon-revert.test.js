// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// truePolymorph HEXAD lane #1985 — .summon-revert (SIXTH lane). Subject: truePolymorphService.js.
// Seam map: truePolymorphHandleModes.test.js header (#1980–#1986).
//
// OWNERSHIP (pinned HERE only):
//   · summonCreatureFromObject — disk-row spawn shape (canonical stats, slot-
//     immutable AC/HP), no_monster/no_combat guards, minimal-row defaults
//     (authored hp 0 → 10, legacy keys ignored), the damage_* resistance/
//     immunity channel, summoned-te write + dedup + persist-order race law,
//     duplicate-name UNIFIQUATION pin (fixpass#411 — REAL
//     getNextUniqueMonsterName sibling idiom), saveBonuses via the FLEET
//     SHARED getMonsterSaveBonuses (fixpass#412 — the CLA-303 canonical
//     channel; the substring probe retired) + the phantom-proficiency
//     regression pin, concentration-registration wiring.
//   · confirmTruePolymorphTransform object_into_creature NO-target routing →
//     summon seam (LIVE entry via CharSheet.jsx), incl. initiative resolution
//     (concrete caster init + rollD20 fallback) and the slotLevel drop (arity).
//   · revertTruePolymorph — ALL revert lanes: refusal gate, summoned revert
//     (removal + te filter/EVICT + byte-intact caster concentration), object
//     revert (snapshot restore, bookkeeping strip, condition filter), and the
//     creature_to_creature delegation to revertPolymorph. Callers
//     (concentrationService, clearExpirationEffects families) mock
//     revertTruePolymorph — its state machine is pinned ONLY here.
//
// SHED to siblings (do NOT re-add): concentration DC MATH matrix (8+prof+CON,
//   14/12 contrast) → #1983 .apply (owns the shared addCasterConcentration
//   math); confirm application semantics (stat merge, tempHp, te stamp,
//   pendingExpirations) → #1983; applyObjectTransform + confirm guards →
//   #1986 .transforms.
//
// FLAGS (production NOT touched; all filed in .opencode/plans/test-maintain-bugs.md):
// 1. FIXED (2026-12-14, recast-snapshot-clobber family, handoff #3) — the apply
//    lanes now guard polymorphOriginal with the canonical animalShapesService
//    isFirstTransform idiom (#1983 flag 2), so the snapshot is ALWAYS the first
//    transform's; revertObjectTruePolymorph still restores whatever the snapshot
//    holds (correct revert behavior), but those bytes are now GUARANTEED to be
//    the TRUE original even after a recast. Consequence pinned in the
//    object-revert full-shape test + the new recast→object→revert full flow.
// 2. NAME COLLISION: FIXED (2026-12-17, fixpass#411) — the summon lane now
//    names via the REAL getNextUniqueMonsterName (createUndead/animateDead/
//    summonSpirit sibling idiom) BEFORE the cs push: first spawn 'Wolf 1'
//    (never plain 'Wolf'), collisions continue the series ('Wolf 2'). The
//    verbatim monster.name ship is gone; the former honest pin flipped.
// 3. revertSummoned/revertObject NEVER release caster concentration — the
//    persisted cs keeps caster.concentration byte-intact; release lives
//    upstream in concentrationService.
// 4. SAVE-PROBE substring quirk — FIXED (2026-12-17, fixpass#412): the
//    service's LOCAL probe (a special_abilities NAME merely CONTAINING an
//    ability substring → phantom +PB proficiency; 'Sprint' → phantom INT)
//    was a divergent re-implementation of the fleet's shared
//    getMonsterSaveBonuses (encounterToInitiative.js, CLA-303: saving_throws
//    wins → ability_score_modifiers fallback → 0; the 7 sibling spawn lanes
//    all import it). The local copy is GONE and the lane imports the shared
//    function; special_abilities is NEVER read (re-censused at the fix: 0 of
//    636 monsters.json rows carry it — rows expose `traits`), so the phantom
//    is structurally impossible. The run2#3424-removed synthetic pin is
//    RE-ADDED below in its strongest post-fix form.
//
// ARITY/MOCK NOTES: getRuntimeValue is really 2-arg — mocks depend on
// (key, subKey) ONLY. summonCreatureFromObject destructures NO slotLevel (the
// in-module caller passes one; it is silently dropped — pinned in the routing
// test). te writes go through the REAL writeTargetEffectsBucket (drain-to-evict
// producer law, 2026-12-01) onto the mocked setRuntimeValue/deleteRuntimeKey;
// the EVICT branch (filter empties the bucket → deleteRuntimeKey, never an
// empty POST) is reachable ONLY in the revert lanes pinned here — #1983/#1986
// declare it unreachable in theirs. Turn-based only: no timers in either
// subject function; resolveSummonInitiative's diceRoller fallback is pinned
// BOTH ways (rollD20 asserted UNREACHED with a concrete caster init; mocked
// exact face when the caster lacks one — the source routes through
// diceRoller, never raw Math.random, fixpass#448; sibling summonSpiritHandler
// .test.js pins the same fallback face via the rollD20 mock).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import monstersData from '../../../../../public/data/monsters.json' with { type: 'json' };

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

// Bare vi.fn — resolving behavior re-seeded every beforeEach (a rejecting-mock test
// below would otherwise leak past clearAllMocks, which keeps return values).
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn() },
}));

vi.mock('./truePolymorphHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('./polymorphService.js', () => ({
  revertPolymorph: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
  loadMonsters: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 1),
}));

import {
  summonCreatureFromObject,
  revertTruePolymorph,
  confirmTruePolymorphTransform,
  applyObjectTransform,
} from './truePolymorphService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary, setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { rollD20 } from '../../../dice/diceRoller.js';
import { revertPolymorph } from './polymorphService.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

// PROD-SHAPE playerStats: abilities is an ARRAY of named entries — the shape
// verified in test-campaign/*.json, annotated with `bonus` at runtime by
// abilityCalc. NEVER an object with .CON here.
function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    // Book-true fixture: the builder caches spellAbilities.saveDc for EVERY
    // spellcaster — the concentration stamp rides that cached DC verbatim
    // (SP-103 canonical; the retired invented 8+PB+CON formula is struck —
    // Class A, gated item 2).
    spellAbilities: { saveDc: 15 },
    abilities: [{ name: 'Constitution', baseScore: 14, bonus: 2 }],
    ...overrides,
  };
}

// Direct-call signature destructures NO slotLevel — arity-clean payload.
function summonArgs(overrides = {}) {
  return {
    monsterIndex: 'wolf',
    casterName,
    initiativeValue: 15,
    playerStats: makePlayerStats(),
    campaignName,
    ...overrides,
  };
}

describe('truePolymorphService.summonCreatureFromObject', () => {
  let cs;
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined);
    cs = { creatures: [{ name: casterName, type: 'player' }] };
    getCombatSummary.mockReturnValue(cs);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') return [];
      return undefined;
    });
  });

  it('spawns the DISK wolf row into combat with canonical slot-immutable stats, registers caster concentration, and logs the full summon sentence', async () => {
    const wolfRow = monstersData.find(m => m.index === 'wolf');
    loadMonsters.mockResolvedValue([wolfRow]);

    const result = await summonCreatureFromObject(summonArgs());

    // fixpass#411: the REAL getNextUniqueMonsterName names the FIRST spawn
    // 'Wolf 1' (2026-11-09 series law — never plain 'Wolf'); the board holds
    // only the caster, so no collision precedes the draw.
    expect(result).toEqual({ ok: true, creatureName: 'Wolf 1' });
    const wolf = cs.creatures.find(c => c.name === 'Wolf 1');
    const { actions, ...rest } = wolf;
    expect(rest).toEqual({
      name: 'Wolf 1',
      type: 'npc',
      monsterType: 'Beast',
      initiative: '14.9',
      targetName: null,
      ac: 12, // canonical monsters.json armor_class — no slot scaling
      resistances: [],
      immunities: [],
      concentration: null,
      maxHp: 11, // base HP — summon is slot-immutable
      currentHp: 11,
      saveBonuses: { str: 2, dex: 2, con: 1, int: -4, wis: 1, cha: -2 },
      monsterIndex: 'wolf',
      size: 'Medium',
      speed: { walk: '40 ft.' },
      summonedBy: casterName,
      summonSource: 'true_polymorph',
    });
    expect(actions).toBe(wolfRow.actions); // byte passthrough, no reshaping
    expect(cs.creatures.filter(c => c.name === 'Wolf 1')).toHaveLength(1);
    // Summon-lane concentration WIRING (the DC math matrix itself is #1983-owned):
    // SP-103 canonical — the cached spell-save DC (15) rides verbatim; the
    // retired invented 8+PB+CON formula (14) is struck (Class A, gated item 2).
    expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'True Polymorph', 15);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: casterName,
      abilityName: 'True Polymorph',
      description: `${casterName} transforms an object into Wolf 1. The creature is friendly to you and your companions.`,
    });
  });

  it.each([
    ['no_monster: index not on disk — short-circuits BEFORE any combat read', {
      monsterIndex: 'nonexistent',
      monsters: [{ index: 'other', name: 'Other' }],
      reason: 'no_monster',
      combatReadForbidden: true,
    }],
    ['no_combat: monster found but no combat summary — nothing persisted, no concentration', {
      monsterIndex: 'wolf',
      monsters: [{ index: 'wolf', name: 'Wolf' }],
      reason: 'no_combat',
      combatReadForbidden: false,
    }],
  ])('summon guard (%s)', async (_label, cfg) => {
    loadMonsters.mockResolvedValue(cfg.monsters);
    if (!cfg.combatReadForbidden) getCombatSummary.mockReturnValue(null);

    const result = await summonCreatureFromObject(summonArgs({ monsterIndex: cfg.monsterIndex }));

    expect(result).toEqual({ ok: false, reason: cfg.reason });
    expect(storage.set).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    if (cfg.combatReadForbidden) expect(getCombatSummary).not.toHaveBeenCalled();
  });

  it('applies defaults for a minimal monster (authored hp 0 → 10, retired legacy immunities ignored, speed/size/actions defaults)', async () => {
    // honest: `hit_points || 10` turns an authored 0-HP into 10; the retired
    // legacy `immunities` key is dead bytes — damage_immunities is the only
    // channel (no-legacy sweep 2026-11-16). This fixture IS the legacy-key proof.
    loadMonsters.mockResolvedValue([{
      index: 'empty',
      name: 'Empty',
      armor_class: 10,
      hit_points: 0,
      immunities: ['poison'],
      ability_scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      proficiency_bonus: 2,
    }]);

    const result = await summonCreatureFromObject(summonArgs({ monsterIndex: 'empty' }));

    expect(result).toEqual({ ok: true, creatureName: 'Empty 1' });
    const creature = cs.creatures.find(c => c.name === 'Empty 1');
    expect(creature.maxHp).toBe(10);
    expect(creature.currentHp).toBe(10);
    expect(creature.immunities).toEqual([]);
    expect(creature.resistances).toEqual([]);
    expect(creature.type).toBe('npc');
    expect(creature.monsterType).toBeUndefined();
    expect(creature.size).toBe('Medium');
    expect(creature.speed).toEqual({ walk: '30 ft.' });
    expect(creature.actions).toEqual([]);
  });

  it('fire-elemental: resistance/immunity lists ride the canonical damage_* keys — the channel proof (no legacy fallback)', async () => {
    // Post-sweep shape: the row's lists live ONLY on damage_immunities/
    // damage_resistances. The non-empty expectations below can ONLY arrive
    // through those keys — this test IS the channel proof. (Numeric stat
    // passthrough + actions byte-lock are already pinned by the wolf
    // full-shape test — not re-pinned here.)
    loadMonsters.mockResolvedValue([monstersData.find(m => m.index === 'fire-elemental')]);

    await summonCreatureFromObject(summonArgs({ monsterIndex: 'fire-elemental' }));

    const creature = cs.creatures.find(c => c.name === 'Fire Elemental 1');
    expect(creature.immunities).toEqual(['Fire', 'Poison']); // from damage_immunities
    expect(creature.resistances).toEqual(['Bludgeoning', 'Piercing', 'Slashing']); // from damage_resistances
    // saveBonuses via the FLEET SHARED getMonsterSaveBonuses (fixpass#412):
    // this row's saving_throws is {} → the canonical channel falls back to
    // ability_score_modifiers (== floor((score-10)/2) across all 636 disk
    // rows) — byte-identical to the retired local probe's output on this row.
    expect(creature.saveBonuses).toEqual({ str: 0, dex: 3, con: 3, int: -2, wis: 0, cha: -2 });
  });

  it('SAVE-PROBE regression (fixpass#412): ability letters inside special_abilities names pay NO phantom proficiency — saveBonuses ride the canonical channel only', async () => {
    // Pre-fix the service's local probe substring-matched ability letters in
    // special_abilities names ('Sprint' contains 'int', 'Contraption' 'con',
    // 'Wispy' 'wis' → phantom +PB to int/con/wis). Post-fix the lane uses the
    // fleet's shared getMonsterSaveBonuses, which NEVER reads special_abilities:
    // the phantom is structurally impossible, and the real channel still pays
    // (saving_throws wins; ability_score_modifiers fallback).
    loadMonsters.mockResolvedValue([{
      index: 'sprinter',
      name: 'Sprinter',
      ability_scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      ability_score_modifiers: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      proficiency_bonus: 2,
      special_abilities: [{ name: 'Sprint' }, { name: 'Contraption' }, { name: 'Wispy' }],
      saving_throws: { dex: { modifier: 6 } },
    }]);

    await summonCreatureFromObject(summonArgs({ monsterIndex: 'sprinter' }));

    const creature = cs.creatures.find(c => c.name === 'Sprinter 1');
    // The pre-fix probe would have paid { con: 2, int: 2, wis: 2 } phantoms
    // here; the six keys are the canonical channel's output ONLY.
    expect(creature.saveBonuses).toEqual({ str: 0, dex: 6, con: 0, int: 0, wis: 0, cha: 0 });
  });

  it('POSTs the exact summoned targetEffect AFTER the combat-summary persist (§6-#18 race law)', async () => {
    loadMonsters.mockResolvedValue([{ index: 'wolf', name: 'Wolf' }]);

    await summonCreatureFromObject(summonArgs());

    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [{ target: 'Wolf 1', source: casterName, effect: 'summoned', duration: 'concentration' }],
      campaignName,
      true,
    );
    // Sequential await (§6-#18): the cs persist must land BEFORE the te POST so a
    // racing combatSummary snapshot cannot resurrect a stale targetEffects list.
    expect(storage.set.mock.invocationCallOrder[0])
      .toBeLessThan(setRuntimeValue.mock.invocationCallOrder[0]);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
  });

  it('does not duplicate an existing summoned targetEffect (summon still lands, log still fires)', async () => {
    loadMonsters.mockResolvedValue([{ index: 'wolf', name: 'Wolf' }]);
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        // fixpass#411: the seed target is the UNIFIQUIFIED name the summon
        // draws ('Wolf 1' — no 'Wolf' row on the board), so the dedup probe
        // (te.target === creature.name) still matches.
        return [{ target: 'Wolf 1', source: casterName, effect: 'summoned', duration: 'concentration' }];
      }
      return undefined;
    });

    const result = await summonCreatureFromObject(summonArgs());

    expect(result.ok).toBe(true);
    const effectsCalls = setRuntimeValue.mock.calls.filter(call => call[1] === 'targetEffects');
    expect(effectsCalls).toHaveLength(0);
    expect(addEntry).toHaveBeenCalledTimes(1); // only the te write is skipped
  });

  it('UNIFIQUES A COLLIDING NAME — the REAL getNextUniqueMonsterName seam (fixpass#411; siblings suffix)', async () => {
    // fixpass#411 FIXED (was: ships monster.name verbatim → duplicate 'Wolf'
    // rows; honest-pinned pre-fix). Sibling idiom (createUndead/animateDead/
    // summonSpirit): name BEFORE the cs push. A pre-existing plain 'Wolf' on
    // the board makes the summon draw 'Wolf 1' (hasExact, maxNum 0); the
    // placed row survives untouched — the revert lane's filter-all-by-name
    // can no longer collateral-wipe it.
    cs.creatures.push({ name: 'Wolf', type: 'npc' });
    loadMonsters.mockResolvedValue([{ index: 'wolf', name: 'Wolf' }]);

    const result = await summonCreatureFromObject(summonArgs());

    expect(result).toEqual({ ok: true, creatureName: 'Wolf 1' });
    expect(cs.creatures.filter(c => c.name === 'Wolf')).toHaveLength(1); // the pre-existing row only
    expect(cs.creatures.find(c => c.name === 'Wolf 1')).toBeDefined();
  });

  it('object_into_creature with NO target routes through confirmTruePolymorphTransform to the summon seam', async () => {
    // LIVE entry (CharSheet.jsx). Caster init '15' → parseInt 15 → init '14.9';
    // the rollD20 fallback is asserted UNREACHED; the caller's slotLevel is
    // DROPPED (arity: summonCreatureFromObject does not destructure it) — the
    // wolf still gets canonical disk stats.
    const wolfRow = monstersData.find(m => m.index === 'wolf');
    cs.creatures[0].initiative = '15';
    loadMonsters.mockResolvedValue([wolfRow]);

    const result = await confirmTruePolymorphTransform({
      targetName: null,
      creature: wolfRow,
      casterName,
      spell: { name: 'True Polymorph', level: 9 },
      playerStats: makePlayerStats(),
      campaignName,
      mode: 'object_into_creature',
    });

    expect(result).toEqual({ ok: true, creatureName: 'Wolf 1' });
    expect(getCombatContext).not.toHaveBeenCalled(); // summon branch skips the cs-context lane
    const wolf = cs.creatures.find(c => c.name === 'Wolf 1');
    expect({ ac: wolf.ac, maxHp: wolf.maxHp, initiative: wolf.initiative })
      .toEqual({ ac: 12, maxHp: 11, initiative: '14.9' });
    expect(rollD20).not.toHaveBeenCalled(); // concrete caster init resolves without a roll
  });

  it('caster with NO concrete initiative takes the d20 fallback: rollD20 face + initiativeBonus, same −0.1 offset', async () => {
    // Mocked face 11 → 11 + bonus(3) = 14 → wolf lands at '13.9'.
    cs.creatures[0].initiative = '';
    cs.creatures[0].initiativeBonus = 3;
    loadMonsters.mockResolvedValue([{ index: 'wolf', name: 'Wolf' }]);
    rollD20.mockReturnValue(11);

    const result = await confirmTruePolymorphTransform({
      targetName: null,
      creature: { index: 'wolf' },
      casterName,
      spell: { name: 'True Polymorph', level: 9 },
      playerStats: makePlayerStats(),
      campaignName,
      mode: 'object_into_creature',
    });

    expect(result).toEqual({ ok: true, creatureName: 'Wolf 1' });
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(cs.creatures.find(c => c.name === 'Wolf 1').initiative).toBe('13.9');
  });
});

describe('truePolymorphService.revertTruePolymorph', () => {
  // Revert-lane object fixture factory: object-form shape unless overridden.
  function objectCreature(overrides = {}) {
    return {
      name: targetName,
      type: 'npc',
      polymorphSource: casterName,
      polymorphObject: { type: 'stone_block' },
      polymorphOriginal: { maxHp: 15 },
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined);
    getRuntimeValue.mockReturnValue([]);
  });

  it.each([
    ['no combat summary at all', null],
    ['combat summary without creatures', { creatures: null }],
    ['no creature matching the target', { creatures: [{ name: casterName, type: 'player' }] }],
    ['target with no polymorph fields', { creatures: [{ name: targetName, type: 'npc', maxHp: 15, ac: 13, speed: '30 ft.' }] }],
  ])('refusal gate (%s): returns false with a zero-write census', (_label, summary) => {
    getCombatSummary.mockReturnValue(summary);

    expect(revertTruePolymorph(targetName, campaignName)).toBe(false);
    expect(revertPolymorph).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(setCombatSummaryCache).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('summoned revert: exact removal persist with byte-intact caster concentration, exact te filter write, full-string log', () => {
    // flag 3: revert does NOT release concentration — the caster entry persists byte-intact.
    const conc = { id: 'conc-1', spell: 'True Polymorph', dc: 12, target: null };
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: targetName, type: 'npc', summonedBy: casterName, summonSource: 'true_polymorph' },
        { name: casterName, type: 'player', concentration: conc },
      ],
    });
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        return [
          { target: targetName, source: casterName, effect: 'summoned', duration: 'concentration' },
          { target: 'Other', source: 'Other', effect: 'hold_monster' },
        ];
      }
      return [];
    });

    const result = revertTruePolymorph(targetName, campaignName);

    expect(result).toBe(true);
    const storedCs = storage.set.mock.calls[0][1];
    expect(storage.set.mock.calls[0][0]).toBe('combatSummary');
    expect(storage.set.mock.calls[0][2]).toBe(campaignName);
    expect(storedCs.creatures).toEqual([
      { name: casterName, type: 'player', concentration: { id: 'conc-1', spell: 'True Polymorph', dc: 12, target: null } },
    ]);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(storedCs, campaignName);
    // Bucket decision table, leg 1: filter leaves rows → whole-bucket POST, never a DELETE.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [{ target: 'Other', source: 'Other', effect: 'hold_monster' }],
      campaignName,
      true,
    );
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
    // honest attribution: the fades-away log is keyed to the TARGET, not the caster.
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: targetName,
      abilityName: 'True Polymorph',
      description: `${targetName} fades away as the True Polymorph spell ends.`,
    });
    expect(revertPolymorph).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
  });

  it('summoned revert with no matching targetEffects performs ZERO bucket ops but still persists and logs', () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: targetName, type: 'npc', summonedBy: casterName, summonSource: 'true_polymorph' },
        { name: casterName, type: 'player' },
      ],
    });
    getRuntimeValue.mockReturnValue([]);

    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);
    // Bucket decision table, leg 2: nothing filtered → length guard, no write of any kind.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', expect.any(Object), campaignName);
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  it('summoned revert EVICTS the te bucket when the summoned row was the only one (drain-to-evict law: deleteRuntimeKey, never an empty POST)', () => {
    // Bucket decision table, leg 3: the filter empties the bucket → the canonical
    // writeTargetEffectsBucket evict branch DELETEs the key (producer law
    // 2026-12-01). Reachable ONLY in the revert lanes — #1983/#1986 lanes
    // always push a row and keep the bucket ≥1.
    getCombatSummary.mockReturnValue({
      creatures: [{ name: targetName, type: 'npc', summonedBy: casterName, summonSource: 'true_polymorph' }],
    });
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        return [{ target: targetName, source: casterName, effect: 'summoned', duration: 'concentration' }];
      }
      return [];
    });

    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', campaignName);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).toHaveBeenCalledTimes(1); // the removal itself still commits
  });

  it('summoned lane takes precedence over object fields when both are present', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{
        name: targetName,
        type: 'npc',
        summonedBy: casterName,
        summonSource: 'true_polymorph',
        polymorphSource: casterName,
        polymorphObject: { type: 'stone_block' },
        polymorphOriginal: { maxHp: 15, ac: 13, speed: '30 ft.' },
      }],
    });

    const result = revertTruePolymorph(targetName, campaignName);

    expect(result).toBe(true);
    const storedCs = storage.set.mock.calls[0][1];
    expect(storedCs.creatures).toEqual([]); // removed, not reverted-in-place
    expect(addEntry.mock.calls[0][1].description).toBe(`${targetName} fades away as the True Polymorph spell ends.`);
    expect(revertPolymorph).not.toHaveBeenCalled();
  });

  it('object revert: restores the snapshot verbatim (post-fix the snapshot is GUARANTEED first-transform — the apply-lane isFirstTransform guard — so this restores the TRUE original even after a recast), strips all four bookkeeping keys, currentHp untouched, filters the object_transform te past unrelated effects, persists and logs', () => {
    // revertObjectTruePolymorph copies the snapshot verbatim — restoration
    // strictly follows snapshot bytes, pinned by this single full-shape toEqual
    // on the whole reverted creature. The CAUSE of the old clobber (#1983 flag
    // 2 / handoff #3) is FIXED at the apply lanes, so those bytes are now
    // guaranteed to be the first transform's TRUE original; the end-to-end
    // recast→object→revert flow in the next test proves it.
    getCombatSummary.mockReturnValue({
      creatures: [{
        name: targetName,
        type: 'npc',
        maxHp: 34,
        currentHp: 8,
        ac: 11,
        speed: '40 ft.',
        polymorphSource: casterName,
        polymorphObject: { type: 'stone_block', icon: 'fa-cube' },
        objectType: 'stone_block',
        polymorphOriginal: { maxHp: 15, ac: 13, speed: '30 ft.' },
      }],
    });
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        return [
          { target: targetName, source: casterName, effect: 'object_transform', duration: 'concentration', objectType: 'stone_block' },
          { target: 'Other', source: 'Other', effect: 'hold_monster' },
        ];
      }
      return [];
    });

    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);

    // Full-shape: maxima restored from snapshot, currentHp untouched (only maxima
    // are restored), ALL polymorph bookkeeping keys gone in one assertion.
    expect(getCombatSummary(campaignName).creatures[0]).toEqual({
      name: targetName,
      type: 'npc',
      maxHp: 15,
      currentHp: 8,
      ac: 13,
      speed: '30 ft.',
    });
    expect(setRuntimeValue).toHaveBeenCalledTimes(1); // te filter wrote once; no condition key was present
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [{ target: 'Other', source: 'Other', effect: 'hold_monster' }],
      campaignName,
      true,
    );
    const storedCs = storage.set.mock.calls[0][1];
    expect(storage.set).toHaveBeenCalledWith('combatSummary', storedCs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(storedCs, campaignName);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: targetName,
      abilityName: 'True Polymorph',
      description: `${targetName} reverts to their normal form.`,
    });
    expect(revertPolymorph).not.toHaveBeenCalled();
  });

  it('recast into OBJECT form preserves the creature-form FIRST snapshot — revertTruePolymorph restores the TRUE original, not the intermediate beast form (flag 1 FIXED full flow)', async () => {
    // Full flow through the REAL apply lanes: goblin → bear via
    // confirmTruePolymorphTransform, then an object recast via
    // applyObjectTransform (canonical apply-side pins live in #1983/#1986 —
    // used HERE as the recast VEHICLE for the flag-1 regression). Pre-fix the
    // object leg clobbered polymorphOriginal with the BEAR's live stats
    // (34/11/40); the isFirstTransform guard keeps the goblin's true original
    // and the object revert lane restores it.
    const csRecast = {
      round: 7,
      creatures: [
        { name: targetName, type: 'npc', currentHp: 5, maxHp: 15, ac: 13, speed: '30 ft.' },
        { name: casterName, type: 'player' },
      ],
    };
    getCombatContext.mockResolvedValue(csRecast);
    getCombatSummary.mockReturnValue(csRecast);
    const bear = { name: 'Bear', index: 'bear', size: 'Large', hit_points: 34, armor_class: 11, speed: '40 ft.', challenge_rating: '1' };
    const tpSpell = { name: 'True Polymorph', level: 9 };

    // First transform (creature-form leg): the snapshot is the goblin's TRUE stats.
    await confirmTruePolymorphTransform({
      targetName,
      creature: bear,
      casterName,
      spell: tpSpell,
      playerStats: makePlayerStats(),
      campaignName,
      mode: 'creature_to_creature',
    });
    const creature = csRecast.creatures[0];
    expect(creature.polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });
    expect(creature.maxHp).toBe(34); // bear form live

    // Recast onto the already-transformed creature: object transform.
    await applyObjectTransform({
      targetName,
      objectType: 'stone_block',
      casterName,
      spell: tpSpell,
      campaignName,
      playerStats: makePlayerStats(),
    });
    // FIRST snapshot PRESERVED (exact toEqual) — the pre-fix clobber wrote the
    // intermediate bear form { maxHp: 34, ac: 11, speed: '40 ft.' } here.
    expect(creature.polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });
    // Current form values reflect the new (object) form; the object side borrows
    // no combat stats (#1986 contract) — the bear's stats ride until revert.
    expect(creature.polymorphObject).toEqual({ type: 'stone_block', icon: 'fa-cube' });
    expect(creature.objectType).toBe('stone_block');
    expect(creature.maxHp).toBe(34);

    // Revert (object lane): restores the TRUE original from the preserved snapshot.
    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);
    expect(creature.maxHp).toBe(15);
    expect(creature.ac).toBe(13);
    expect(creature.speed).toBe('30 ft.');
    expect(creature.currentHp).toBe(5); // currentHp untouched by revert
    expect(creature.polymorphSource).toBeUndefined();
    expect(creature.polymorphOriginal).toBeUndefined();
    expect(creature.polymorphObject).toBeUndefined();
    expect(creature.objectType).toBeUndefined();
  });

  it('partial snapshot: undefined keys leave maxHp/speed untouched', () => {
    getCombatSummary.mockReturnValue({
      creatures: [objectCreature({
        maxHp: 34,
        ac: 11,
        speed: '40 ft.',
        polymorphOriginal: { ac: 13 }, // ac ONLY
      })],
    });

    revertTruePolymorph(targetName, campaignName);

    const creature = getCombatSummary(campaignName).creatures[0];
    expect(creature.ac).toBe(13);
    expect(creature.maxHp).toBe(34); // untouched — snapshot had no maxHp
    expect(creature.speed).toBe('40 ft.'); // untouched
  });

  it.each([
    ['case-insensitive removal: "Incapacitated" dropped, "blinded" survives', ['Incapacitated', 'blinded'], ['blinded']],
    ['nothing to remove → zero condition writes', ['blinded'], null],
  ])('object revert conditions (%s)', (_label, conditions, expectedWrite) => {
    getCombatSummary.mockReturnValue({ creatures: [objectCreature()] });
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'activeConditions') return conditions;
      return [];
    });

    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);

    const condWrites = setRuntimeValue.mock.calls.filter(call => call[1] === 'activeConditions');
    if (expectedWrite) {
      expect(condWrites).toEqual([[targetName, 'activeConditions', expectedWrite, campaignName]]); // 4-arg, no skipSync
    } else {
      expect(condWrites).toHaveLength(0); // length guard: nothing filtered
    }
    // tempHp hygiene: object revert composes no tempHp (the creature_to_creature
    // THP subtraction lives in revertPolymorph, the delegated lane).
    expect(setRuntimeValue.mock.calls.filter(call =>
      call[1] === 'tempHp' || call[1] === 'polymorphTempHp')).toHaveLength(0);
  });

  it('creature_to_creature lane delegates to revertPolymorph with exact args and passes its result through', () => {
    getCombatSummary.mockReturnValue({
      creatures: [{
        name: targetName,
        type: 'npc',
        polymorphSource: casterName,
        polymorphOriginal: { maxHp: 15, ac: 13, speed: '30 ft.' },
      }],
    });
    // Delegation-only lane: the polymorphOriginal WITHOUT polymorphObject, so
    // the object lane is skipped. Return values set plainly (no *Once ordering).
    revertPolymorph.mockReturnValue(false);
    expect(revertTruePolymorph(targetName, campaignName)).toBe(false); // honest pass-through, not a swallowed true

    revertPolymorph.mockReturnValue(true);
    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);

    expect(revertPolymorph).toHaveBeenCalledWith(targetName, campaignName);
    expect(revertPolymorph).toHaveBeenCalledTimes(2);
    expect(storage.set).not.toHaveBeenCalled(); // delegation lane composes no local persist
  });

  it.each([
    ['summoned', { name: targetName, type: 'npc', summonedBy: casterName, summonSource: 'true_polymorph' }],
    ['object', objectCreature()],
  ])('%s revert survives a REJECTED addEntry log (the .catch guard)', (_label, creature) => {
    addEntry.mockReturnValue(Promise.reject(new Error('log down')));
    getCombatSummary.mockReturnValue({ creatures: [creature] });

    expect(revertTruePolymorph(targetName, campaignName)).toBe(true);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledTimes(1); // the revert itself still commits
  });
});