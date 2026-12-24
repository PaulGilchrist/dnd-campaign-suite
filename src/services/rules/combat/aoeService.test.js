// @maintained-by-ai 2026-12-11
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── aoeService lane: area-target orchestration only ─────────────────
// Cite table (owners consulted, not re-driven here):
//   shape geometry / exact-cell hits .... SpellOverlay.test.js (hitTestOverlay mocked)
//   save prompt internals ............... conditionSaveService CANON #1005
//   corona util scoping (dmg-type/elist/
//   range gate/gridless leniency) ....... coronaAuraUtils.test.js sync-lane describe
//   post-save damage arithmetic ......... applyDamage.helpers.test.js #1182
//   evasion save-type matching .......... evasionUtils.test.js (hasEvasionForSave mocked)
//   ability-scoped te predicate ......... targetEffectDefinitions (real code runs here)
//   circle_of_power te predicate ........ circleOfPowerHandler.test.js
// This file's faces: merged players+placedItems selection output, per-NPC
// roll→compute→apply wiring with full-output goldens (#1160), te rider apply
// (NPC lane) vs never-consume (player lane) byte-distinct legs (#903),
// soulstitch zero-damage, prompt payload + guid allocation, degenerate honest
// refusals (#945), heightenTarget inert-byte leg (S270 — the leg was deleted),
// circle_of_power advantage leg, corona
// mapData-threading + damage-type threading into the sync lane (both faces).
// Old->new map: getAffectedCreatures 8→2; processAoeNpcs 15→9 (happy golden +
// fail/precedence/null folded; dcSuccess+evasion folded; multi+mixed folded;
// soulstitch 2→1; rider apply+consume 2→1; corona negs dropped→util owner).
// sendAoePlayerSaves 8→5 (param dupes folded into full-output golden).
// 2026-12-11 pass: processAoeNpcs 9→10 (dropped the CLA-063 sync-wiring dup —
// the range-regression test proves the OR + mapData threading and the util
// owner covers the fallback/type gates; added the circle_of_power advantage
// leg, the only uncovered modifier position); sendAoePlayerSaves 5→4 (rider +
// heighten + ability-scoped folds consolidated into one sequential test);
// corona damage-type-threading leg added to both faces; dead getStore mock
// dropped, deleteRuntimeKey (real import of targetEffectsBucket) added.

// ── Mocks BEFORE imports ────────────────────────────────────────────

vi.mock('../../../models/SpellOverlay.js', () => ({
  hitTestOverlay: vi.fn(),
}));

vi.mock('./applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
  computeDamageAfterEvasion: vi.fn(),
  applyDamageToTarget: vi.fn(),
  hasEvasionForSave: vi.fn(),
  normalizeSaveType: vi.fn(),
}));

vi.mock('../../combat/conditions/savePromptService.js', () => ({ sendSavePrompt: vi.fn() }));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: vi.fn() }
}));

// deleteRuntimeKey: real import of targetEffectsBucket (the drain-to-evict
// lane) — kept defined so an emptied-bucket path can never TypeError the mock.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

// Corona sync lane runs REAL (getCoronaSaveDisadvantageSync); its participant
// fallback hits this combat-summary cache — kept cold by default.
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCombatContext: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────────

import {
  getAffectedCreatures,
  processAoeNpcs,
  sendAoePlayerSaves,
} from './aoeService.js';

import { hitTestOverlay } from '../../../models/SpellOverlay.js';
import {
  rollSaveForCreature,
  computeDamageAfterEvasion,
  applyDamageToTarget,
  hasEvasionForSave,
  normalizeSaveType,
} from './applyDamage.js';
import { sendSavePrompt } from '../../combat/conditions/savePromptService.js';
import utils from '../../ui/utils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';

// ── Helpers ─────────────────────────────────────────────────────────

function makeCombatSummary(creatures) {
  return { round: 1, creatures };
}

function createNpcCreature(name, gridX = 1, gridY = 1) {
  return { name, type: 'npc', currentHp: 20, maxHp: 20, conditions: [], gridX, gridY };
}

function createPlayerCreature(name) {
  return { name, type: 'player' };
}

// Standard processAoeNpcs args — one fixture, per-test overrides.
function npcArgs(creature, overrides = {}) {
  return {
    combatSummary: makeCombatSummary([creature]),
    affected: [{ creature }],
    rawDamage: 6,
    damageType: 'Fire',
    saveDc: 15,
    saveType: 'dexterity',
    dcSuccess: 'half',
    campaignName: 'TestCampaign',
    attackerName: 'TestHero',
    characters: [],
    ...overrides,
  };
}

// Standard sendAoePlayerSaves args.
const PLAYER_SAVE_ARGS = {
  rawDamage: 8,
  damageType: 'Fire',
  saveDc: 15,
  saveType: 'dexterity',
  dcSuccess: 'half',
  campaignName: 'TestCampaign',
  spellName: 'Fireball',
  attackerName: 'Wizard',
  formula: '3d6',
};

// Determinism re-arm (#1057): every test starts from a cold store, neutral
// modifiers, identity save normalization — no sticky cross-test leakage.
beforeEach(() => {
  vi.resetAllMocks();
  normalizeSaveType.mockImplementation((t) => t);
  getRuntimeValue.mockReturnValue(null);
  getCombatSummary.mockReturnValue(null);
  hasEvasionForSave.mockReturnValue(false);
});

// ── getAffectedCreatures ────────────────────────────────────────────

describe('getAffectedCreatures', () => {
  it('returns [] when overlay or combat-summary creatures are missing', () => {
    expect(getAffectedCreatures(null, [], [], makeCombatSummary([]))).toEqual([]);
    expect(getAffectedCreatures({ shape: 'sphere' }, [], [], {})).toEqual([]);
  });

  it('selects combatants from the merged players + placedItems position maps — exact output, untracked/non-npc/unnamed never consulted', () => {
    const hero = createPlayerCreature('Hero');
    const ranger = createPlayerCreature('Ranger');
    const goblin = createNpcCreature('Goblin', 7, 8);
    const overlay = { shape: 'sphere' };
    hitTestOverlay.mockImplementation((_o, x, y) => (x === 3 && y === 4) || (x === 7 && y === 8));

    const result = getAffectedCreatures(
      overlay,
      [
        { name: 'Hero', gridX: 3, gridY: 4 },
        { name: 'Ranger', gridX: 5, gridY: 6 },
      ],
      [
        { type: 'npc', name: 'Goblin', gridX: 7, gridY: 8 },
        { type: 'wall', name: 'Wall', gridX: 9, gridY: 9 },
        { type: 'npc', gridX: 1, gridY: 1 },
      ],
      makeCombatSummary([hero, ranger, goblin, createNpcCreature('Ghost')])
    );

    // Hero + Goblin hit; Ranger misses on its own cell; Ghost (no position),
    // Wall (non-npc) and the unnamed npc item never reach the hit-test.
    expect(result).toEqual([
      { creature: hero, gridX: 3, gridY: 4 },
      { creature: goblin, gridX: 7, gridY: 8 },
    ]);
    expect(hitTestOverlay.mock.calls).toEqual([
      [overlay, 3, 4],
      [overlay, 5, 6],
      [overlay, 7, 8],
    ]);
  });
});

// ── processAoeNpcs ──────────────────────────────────────────────────

describe('processAoeNpcs', () => {
  it('returns [] when affected is empty or players-only, rolling nothing', async () => {
    const player = createPlayerCreature('Hero');
    expect(await processAoeNpcs(npcArgs(player, { affected: [], combatSummary: makeCombatSummary([]) }))).toEqual([]);
    expect(await processAoeNpcs(npcArgs(player))).toEqual([]);
    expect(rollSaveForCreature).not.toHaveBeenCalled();
    expect(applyDamageToTarget).not.toHaveBeenCalled();
  });

  it('happy-path NPC: full output tuple, exact roll/compute/apply wiring, cold modifiers', async () => {
    const npc = createNpcCreature('Orc');
    rollSaveForCreature.mockReturnValue({ success: true, roll: 18, bonus: 3 });
    computeDamageAfterEvasion.mockReturnValue(3);
    // fixpass#649: async contract — the engine is async (applyDamage.js:1286);
    // a sync mock hides the un-awaited shape (the census class).
    applyDamageToTarget.mockResolvedValue({ finalDamage: 3, newHp: 17, damageReduced: false });

    const args = npcArgs(npc);
    const result = await processAoeNpcs(args);

    expect(result).toEqual([{
      creatureName: 'Orc',
      // saveSuccess-unification ruling (Q14, 2026-12-19, #752 family): the row
      // carries the canonical saveResult string; the boolean key survives nowhere.
      saveResult: 'success',
      saveRoll: 18,
      saveBonus: 3,
      finalDamage: 3,
      newHp: 17,
      damageReduced: false,
      soulstitchProtected: false,
    }]);
    expect(result[0]).not.toHaveProperty('saveSuccess');
    // disadvantage=corona/te (cold), advantage=circleOfPower (cold store)
    expect(rollSaveForCreature).toHaveBeenCalledWith(npc, 'dexterity', 15, false, false);
    expect(computeDamageAfterEvasion).toHaveBeenCalledWith(6, true, 'half', false);
    expect(applyDamageToTarget).toHaveBeenCalledWith(args.combatSummary, 'Orc', 3, ['Fire'], {
      campaignName: 'TestCampaign',
      characters: [],
      ignoreResistance: false,
      attackerName: 'TestHero',
    });
  });

  // The advantage position of the roll wiring: circle_of_power te on the
  // target flips it true (predicate owner: circleOfPowerHandler.test.js; the
  // false leg is pinned cold by the happy-path golden above).
  it('circle_of_power te on the target grants save advantage', async () => {
    const goblin = createNpcCreature('Goblin');
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects')
        ? [{ target: 'Goblin', effect: 'circle_of_power' }]
        : null);
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });

    await processAoeNpcs(npcArgs(goblin));

    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, false, true);
  });

  it('failed save takes full damage; applyDamageToTarget result wins over compute, null apply is honest undefined', async () => {
    const goblin = createNpcCreature('Goblin');
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14, damageReduced: true });

    expect(await processAoeNpcs(npcArgs(goblin))).toEqual([{
      creatureName: 'Goblin',
      saveResult: 'failure',
      saveRoll: 5,
      saveBonus: 0,
      finalDamage: 6,
      newHp: 14,
      damageReduced: true,
      soulstitchProtected: false,
    }]);

    // resistance applied inside apply: its finalDamage/newHp override compute's
    const dragon = createNpcCreature('Dragon');
    rollSaveForCreature.mockReturnValue({ success: true, roll: 12, bonus: 1 });
    computeDamageAfterEvasion.mockReturnValue(5);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 2, newHp: 18 });
    const r2 = await processAoeNpcs(npcArgs(dragon, { rawDamage: 6 }));
    expect(r2[0].finalDamage).toBe(2);
    expect(r2[0].damageReduced).toBeUndefined();

    // null apply result → honest undefined across the board — no fabricated
    // pre-resistance fallback (the #613 null-refusal contract; fixpass#649)
    const golem = createNpcCreature('Golem');
    rollSaveForCreature.mockReturnValue({ success: true, roll: 20, bonus: 5 });
    computeDamageAfterEvasion.mockReturnValue(0);
    applyDamageToTarget.mockResolvedValue(null);
    const r3 = await processAoeNpcs(npcArgs(golem, { rawDamage: 10 }));
    expect(r3).toEqual([{
      creatureName: 'Golem',
      saveResult: 'success',
      saveRoll: 20,
      saveBonus: 5,
      finalDamage: undefined,
      newHp: undefined,
      damageReduced: undefined,
      soulstitchProtected: false,
    }]);
    // toEqual ignores undefined keys — pin the honest absence explicitly.
    expect(r3[0].finalDamage).toBeUndefined();

    expect(computeDamageAfterEvasion.mock.calls).toEqual([
      [6, false, 'half', false],
      [6, true, 'half', false],
      [10, true, 'half', false],
    ]);
  });

  it('dcSuccess policy and evasion flag flow through computeDamageAfterEvasion', async () => {
    const goblin = createNpcCreature('Goblin');
    rollSaveForCreature.mockReturnValue({ success: true, roll: 15, bonus: 2 });
    computeDamageAfterEvasion.mockReturnValue(0);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 20 });

    await processAoeNpcs(npcArgs(goblin, { rawDamage: 8, dcSuccess: 'half' }));
    await processAoeNpcs(npcArgs(goblin, { rawDamage: 10, dcSuccess: 'none' }));

    // evasion matches only when the lane forwards evasionEffects + normalized type
    const rogue = createNpcCreature('Rogue');
    rogue.evasionEffects = [{ saveType: 'DEX' }];
    hasEvasionForSave.mockReturnValue(true);
    await processAoeNpcs(npcArgs(rogue, { rawDamage: 6 }));

    expect(computeDamageAfterEvasion.mock.calls).toEqual([
      [8, true, 'half', false],
      [10, true, 'none', false],
      [6, true, 'half', true],
    ]);
    expect(hasEvasionForSave).toHaveBeenLastCalledWith([{ saveType: 'DEX' }], 'dexterity');
  });

  it('processes each NPC independently in affected order, skipping players', async () => {
    const goblin1 = createNpcCreature('Goblin 1');
    const hero = createPlayerCreature('Hero');
    const goblin2 = createNpcCreature('Goblin 2');

    rollSaveForCreature
      .mockReturnValueOnce({ success: true, roll: 15, bonus: 2 })
      .mockReturnValueOnce({ success: false, roll: 3, bonus: -1 });
    computeDamageAfterEvasion.mockReturnValueOnce(3).mockReturnValueOnce(8);
    applyDamageToTarget
      .mockResolvedValueOnce({ finalDamage: 3, newHp: 17, damageReduced: true })
      .mockResolvedValueOnce({ finalDamage: 8, newHp: 7 });

    const result = await processAoeNpcs(npcArgs(goblin1, {
      combatSummary: makeCombatSummary([goblin1, hero, goblin2]),
      affected: [{ creature: goblin1 }, { creature: hero }, { creature: goblin2 }],
      damageType: 'Cold',
      saveType: 'wisdom',
    }));

    expect(result).toEqual([
      { creatureName: 'Goblin 1', saveResult: 'success', saveRoll: 15, saveBonus: 2, finalDamage: 3, newHp: 17, damageReduced: true, soulstitchProtected: false },
      { creatureName: 'Goblin 2', saveResult: 'failure', saveRoll: 3, saveBonus: -1, finalDamage: 8, newHp: 7, damageReduced: undefined, soulstitchProtected: false },
    ]);
    expect(rollSaveForCreature.mock.calls.map(([c]) => c.name)).toEqual(['Goblin 1', 'Goblin 2']);
  });

  it('soulstitch: attacker-stored name list forces success at zero damage (compute skipped); unlisted targets take normal damage', async () => {
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    const ally = createNpcCreature('Ally');

    getRuntimeValue.mockImplementation((key) => (key === 'Nemesis' ? ['Ally'] : null));
    applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 20 });
    expect(await processAoeNpcs(npcArgs(ally, { attackerName: 'Nemesis' }))).toEqual([{
      creatureName: 'Ally',
      saveResult: 'success',
      saveRoll: 5,
      saveBonus: 0,
      finalDamage: 0,
      newHp: 20,
      damageReduced: undefined,
      soulstitchProtected: true,
    }]);
    expect(getRuntimeValue).toHaveBeenCalledWith('Nemesis', '_Nemesis_Soulstitch_Spells_active', 'TestCampaign');
    expect(computeDamageAfterEvasion).not.toHaveBeenCalled();

    getRuntimeValue.mockImplementation((key) => (key === 'Nemesis' ? ['OtherPerson'] : null));
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });
    const r2 = await processAoeNpcs(npcArgs(ally, { attackerName: 'Nemesis' }));
    expect(r2[0].soulstitchProtected).toBe(false);
    expect(r2[0].saveResult).toBe('failure');
    expect(r2[0].finalDamage).toBe(6);
  });

  it('te riders: disadvantage_on_next_save applies once and consumes (writing remaining te); ability_save_disadvantage (MA-1352) is save-type-scoped and never consumed', async () => {
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });

    // Byte-distinct decoy te survives the consume-write untouched.
    const decoy = { target: 'Someone Else', effect: 'slow' };
    const rider = { target: 'Goblin', effect: 'disadvantage_on_next_save' };
    const goblin = createNpcCreature('Goblin');
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects') ? [decoy, rider] : null);

    await processAoeNpcs(npcArgs(goblin));
    expect(rollSaveForCreature).toHaveBeenCalledWith(goblin, 'dexterity', 15, true, false);
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [decoy], 'TestCampaign');

    // Ability-scoped te: INT save pays, WIS save unaffected, store never rewritten.
    const intTe = { target: 'Goblin', effect: 'ability_save_disadvantage', ability: 'int', source: 'Psychic Gray Ooze 1' };
    getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects') ? [intTe] : null);
    setRuntimeValue.mockClear();

    await processAoeNpcs(npcArgs(goblin, { saveType: 'INT', damageType: 'Psychic' }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'INT', 15, true, false);

    await processAoeNpcs(npcArgs(goblin, { saveType: 'WIS', damageType: 'Psychic' }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'WIS', 15, false, false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // Regression lock (bug-corona-save-disadvantage-ignores-60ft-range.md): the
  // threaded mapData lets the sync corona lane MEASURE bearer↔victim distance —
  // a victim 65 ft from the bearer on the active map must NOT pay disadvantage,
  // while the in-range twin still does. Same positioned near pair on a
  // non-Fire/Radiant save pays NOTHING — the lane must thread damageType into
  // the util's CLA-063 type gate (util internals owned by
  // coronaAuraUtils.test.js; this pins aoeService's threading + the OR).
  it('corona sync lane: 65 ft victim NOT disadvantaged, 60 ft twin is, Cold saves never are', async () => {
    getCombatSummary.mockReturnValue(makeCombatSummary([createPlayerCreature('TestHero')]));
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'TestHero' && prop === 'activeBuffs') {
        return [{ effect: 'sunlight_aura', enemiesDisadvantageSaves: ['Fire', 'Radiant'], distance: '60 ft' }];
      }
      if (key === 'TestHero' && prop === 'coronaOfLightEnemies') return ['Goblin'];
      return null;
    });
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });

    const farMapData = {
      players: [{ name: 'TestHero', gridX: 5, gridY: 5 }],
      placedItems: [{ name: 'Goblin', type: 'npc', gridX: 18, gridY: 5 }],
    };
    await processAoeNpcs(npcArgs(createNpcCreature('Goblin'), { mapData: farMapData }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Goblin' }), 'dexterity', 15, false, false);

    const nearMapData = {
      players: [{ name: 'TestHero', gridX: 5, gridY: 5 }],
      placedItems: [{ name: 'Goblin', type: 'npc', gridX: 17, gridY: 5 }],
    };
    await processAoeNpcs(npcArgs(createNpcCreature('Goblin'), { mapData: nearMapData }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Goblin' }), 'dexterity', 15, true, false);

    await processAoeNpcs(npcArgs(createNpcCreature('Goblin'), { mapData: nearMapData, damageType: 'Cold' }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Goblin' }), 'dexterity', 15, false, false);
  });

  // S270 (B7-A #30 family, AoE-dice lane): the heightenTarget disadvantage leg
  // was DELETED — no production producer stamps heightenTarget into the AoE dice
  // context (the overlay door's metaCtx carries metamagicHeighten, a boolean).
  // A fixture-stamped byte must stay inert: no disadvantage from it, match or not.
  it('a heightenTarget byte in args is inert — never a disadvantage source (S270: leg deleted)', async () => {
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });

    const goblin = createNpcCreature('Goblin');
    await processAoeNpcs(npcArgs(goblin, { heightenTarget: 'Goblin' }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, false, false);

    await processAoeNpcs(npcArgs(goblin, { heightenTarget: 'Someone Else' }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, false, false);
  });

  // S287 (owner ruling 2026-12-23, Decision 1ii additive stamp): the Magical
  // Ambush cast-seam signal folds PER-CREATURE into the NPC save disadvantage —
  // the overlay-armed path no longer silently drops the rogue's subclass
  // feature. 2024 invisible mode: armed disadvantages EVERY creature; 2014
  // hidden mode: only the creatures the caster's hidden state covers. The fold
  // rides BEFORE the Restore Balance seam (CLA-295 cancels ANY disadvantage).
  it('S287: magicalAmbush signal folds per-creature — 2024 armed covers every NPC, 2014 hidden covers only the covered observers', async () => {
    const goblin = createNpcCreature('Goblin');
    rollSaveForCreature.mockReturnValue({ success: false, roll: 5, bonus: 0 });
    computeDamageAfterEvasion.mockReturnValue(6);
    applyDamageToTarget.mockResolvedValue({ finalDamage: 6, newHp: 14 });

    // 2024 invisible armed: every creature in the area is disadvantaged.
    await processAoeNpcs(npcArgs(goblin, { magicalAmbush: { mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] } }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, true, false);

    // 2024 not armed: the signal contributes nothing.
    await processAoeNpcs(npcArgs(goblin, { magicalAmbush: { mode: 'invisible', armed: false, hiddenFromAll: false, hiddenFrom: [] } }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, false, false);

    // 2014 hidden from the roller: disadvantaged.
    await processAoeNpcs(npcArgs(goblin, { magicalAmbush: { mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Goblin'] } }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, true, false);

    // 2014 hidden from ANOTHER observer only: the roller pays nothing.
    await processAoeNpcs(npcArgs(goblin, { magicalAmbush: { mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Wizard'] } }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, false, false);

    // 2014 hidden-from-all (the GM EffectAdder convention): covers every roller.
    await processAoeNpcs(npcArgs(goblin, { magicalAmbush: { mode: 'hidden', armed: true, hiddenFromAll: true, hiddenFrom: [] } }));
    expect(rollSaveForCreature).toHaveBeenLastCalledWith(goblin, 'dexterity', 15, true, false);

    // Mutant note: un-thread magicalAmbush from the processAoeNpcs fold (or
    // delete the ambushDisadvantagesCreature term) -> the true arms above RED.
  });
});

// ── sendAoePlayerSaves ──────────────────────────────────────────────

describe('sendAoePlayerSaves', () => {
  it('returns [] and sends no prompts when there are no player targets', () => {
    expect(sendAoePlayerSaves({ affected: [], ...PLAYER_SAVE_ARGS })).toEqual([]);
    expect(sendAoePlayerSaves({ affected: [{ creature: createNpcCreature('Goblin') }], ...PLAYER_SAVE_ARGS })).toEqual([]);
    expect(sendSavePrompt).not.toHaveBeenCalled();
  });

  it('one exact prompt per player in order — full pending tuples, guids consumed per player, NPCs skipped', () => {
    const hero = createPlayerCreature('Hero');
    const ranger = createPlayerCreature('Ranger');
    utils.guid.mockReturnValueOnce('guid-1').mockReturnValueOnce('guid-2');

    const results = sendAoePlayerSaves({
      affected: [{ creature: createNpcCreature('Goblin') }, { creature: hero }, { creature: ranger }],
      ...PLAYER_SAVE_ARGS,
    });

    expect(results).toEqual([
      { promptId: 'guid-1', targetName: 'Hero', creature: hero },
      { promptId: 'guid-2', targetName: 'Ranger', creature: ranger },
    ]);
    expect(utils.guid).toHaveBeenCalledTimes(2);
    expect(sendSavePrompt.mock.calls).toEqual([
      ['TestCampaign', {
        promptId: 'guid-1', targetName: 'Hero', saveType: 'dexterity', saveDc: 15,
        dcSuccess: 'half', damageFormula: '3d6', damageType: 'Fire',
        sourceName: 'Fireball', sourceAttackerName: 'Wizard', rawDamage: 8, disadvantage: false,
      }],
      ['TestCampaign', {
        promptId: 'guid-2', targetName: 'Ranger', saveType: 'dexterity', saveDc: 15,
        dcSuccess: 'half', damageFormula: '3d6', damageType: 'Fire',
        sourceName: 'Fireball', sourceAttackerName: 'Wizard', rawDamage: 8, disadvantage: false,
      }],
    ]);
  });

  it('CLA-063: prompt carries corona sunlight_aura disadvantage for a listed enemy vs Fire, never vs Cold', () => {
    const hero = createPlayerCreature('Hero');
    utils.guid.mockReturnValue('guid-coro');
    getCombatSummary.mockReturnValue(makeCombatSummary([createPlayerCreature('Wizard')]));
    getRuntimeValue.mockImplementation((key, prop) => {
      if (key === 'Wizard' && prop === 'activeBuffs') {
        return [{ effect: 'sunlight_aura', enemiesDisadvantageSaves: ['Fire', 'Radiant'] }];
      }
      if (key === 'Wizard' && prop === 'coronaOfLightEnemies') return ['Hero'];
      return null;
    });

    sendAoePlayerSaves({ affected: [{ creature: hero }], ...PLAYER_SAVE_ARGS });

    expect(sendSavePrompt).toHaveBeenNthCalledWith(1, 'TestCampaign', expect.objectContaining({
      targetName: 'Hero',
      damageType: 'Fire',
      disadvantage: true,
    }));

    // damageType threading: the same listed enemy vs a non-aura type pays nothing.
    sendAoePlayerSaves({ affected: [{ creature: hero }], ...PLAYER_SAVE_ARGS, damageType: 'Cold' });

    expect(sendSavePrompt).toHaveBeenLastCalledWith('TestCampaign', expect.objectContaining({
      targetName: 'Hero',
      damageType: 'Cold',
      disadvantage: false,
    }));
  });

  // Every disadvantage source on the player lane folds into the prompt
  // payload — and unlike the NPC lane (where the rider is consumed), NONE of
  // them are ever written back: the store stays read-only for the roller.
  // S270: the heightenTarget fold term was DELETED (B7-A #30 family) — the
  // fixture-stamped byte must stay inert, match AND non-match.
  it('prompt disadvantage folds rider te and ability-scoped te (MA-1352) — never consumed; heightenTarget byte inert (S270)', () => {
    const hero = createPlayerCreature('Hero');
    utils.guid.mockReturnValue('guid-fold');
    const seedTe = (rows) => getRuntimeValue.mockImplementation((key, prop) =>
      (key === 'campaign' && prop === 'targetEffects') ? rows : null);
    const promptDisadvantage = (overrides) => {
      sendAoePlayerSaves({ affected: [{ creature: hero }], ...PLAYER_SAVE_ARGS, ...overrides });
      return sendSavePrompt.mock.lastCall[1].disadvantage;
    };

    seedTe([{ target: 'Hero', effect: 'disadvantage_on_next_save' }]);
    expect(promptDisadvantage()).toBe(true);
    // The rider survives for the roller — player lane never writes the bucket.
    expect(setRuntimeValue).not.toHaveBeenCalled();

    seedTe(null);
    expect(promptDisadvantage({ heightenTarget: 'Hero' })).toBe(false);
    expect(promptDisadvantage({ heightenTarget: 'Someone Else' })).toBe(false);

    // Ability-scoped te (Psychic Gray Ooze 1): pays on the scoped ability only.
    seedTe([{ target: 'Hero', effect: 'ability_save_disadvantage', ability: 'int', source: 'Psychic Gray Ooze 1' }]);
    expect(promptDisadvantage({ saveType: 'INT' })).toBe(true);
    expect(promptDisadvantage({ saveType: 'DEX' })).toBe(false);

    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // S287 (owner ruling 2026-12-23, Decision 1ii additive stamp): the Magical
  // Ambush cast-seam signal folds per-creature into the PLAYER prompt's
  // disadvantage — the mirror of the NPC lane arm above. Never consumed (the
  // player lane stays read-only for the roller, same as every other source).
  it('S287: prompt disadvantage folds the magicalAmbush signal per-creature — 2024 armed covers every player, 2014 hidden covers the covered observers; never consumed', () => {
    const hero = createPlayerCreature('Hero');
    utils.guid.mockReturnValue('guid-ambush');
    const promptDisadvantage = (magicalAmbush) => {
      sendAoePlayerSaves({ affected: [{ creature: hero }], ...PLAYER_SAVE_ARGS, magicalAmbush });
      return sendSavePrompt.mock.lastCall[1].disadvantage;
    };

    expect(promptDisadvantage({ mode: 'invisible', armed: true, hiddenFromAll: false, hiddenFrom: [] })).toBe(true);
    expect(promptDisadvantage({ mode: 'invisible', armed: false, hiddenFromAll: false, hiddenFrom: [] })).toBe(false);
    expect(promptDisadvantage({ mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Hero'] })).toBe(true);
    expect(promptDisadvantage({ mode: 'hidden', armed: false, hiddenFromAll: false, hiddenFrom: ['Wizard'] })).toBe(false);
    expect(promptDisadvantage({ mode: 'hidden', armed: true, hiddenFromAll: true, hiddenFrom: [] })).toBe(true);
    expect(promptDisadvantage(null)).toBe(false);

    expect(setRuntimeValue).not.toHaveBeenCalled();
    // Mutant note: un-thread magicalAmbush from the sendAoePlayerSaves fold ->
    // the true arms above RED.
  });
});
