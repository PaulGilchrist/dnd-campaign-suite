// @maintained-by-ai 2026-12-11
// truePolymorph lane #1986 — .transforms (FINAL lane, closes the family).
// Subject: truePolymorphService.js. Seam map: truePolymorphHandleModes.test.js header.
//
// OWNERSHIP:
//   · applyObjectTransform — FULL canonical authority for the OBJECT side:
//     no_target zero-write guard, object-form stamp with UNTOUCHED combat
//     stats (objects borrow no form stats — the creature-side swap is #1983's),
//     forward incapacitated append + its case-sensitivity quirk, three-key te
//     cleanup (superset of #1983's two-key stampTruePolymorphEffect),
//     concentration delegation, cs persist by identity, full-string log +
//     addEntry rejection-resilience, icon table.
//   · confirmTruePolymorphTransform — guards + unpinned deltas ONLY. #1983
//     (.apply) canonically owns application semantics (stat merge, tempHp,
//     te stamp table, conc DC, pendingExpirations, log); #1985 (.summon-revert)
//     owns summon-spawn + all revert lanes.
//
// SHED LEDGER (canonical owners elsewhere — do NOT re-add here):
//   · summon routing + random-initiative spawn → #1985 'object_into_creature
//     with NO target routes through confirmTruePolymorphTransform to the
//     summon seam'.
//   · confirm stat merge / tempHp policy / recast snapshot clobber → #1983
//     'in-place MERGE, not replace...' + 'PIN: recast-overwrites-first-snapshot...'.
//   · confirm te stamp strict table (passes an EXPLICIT mode) → #1983
//     'targetEffects stamp: exact strict table...'.
//   · concentration DC math (14 on array abilities / +0 contrast) → #1983
//     'FIXED abilities-ARRAY...' + 'concentration DC contrast...'.
//   · pendingExpirations finite clock → #1983 'pendingExpirations: owner-law
//     FINITE clock...'.
//   · confirm log entry → #1983 'logs the transformation with the exact
//     composed save_result entry...'.
//
// FLAGS (production NOT touched; pinned honest):
//   1. ICON DRIFT (source bug, report-only): the service table writes
//      bronze_statue → 'fa-statue' — NOT in FA Free (icons.yml has no
//      `statue:` key; all sibling icons present). CreatureCard.jsx renders
//      the STORED icon (creature.polymorphObject.icon) → glyph-missing avatar
//      in prod. The modal's own selection chip was fixed to 'fa-monument'
//      (valid), but the SERVICE table never followed. Pinned as shipped.
//   2. INPUT DRIFT: ObjectTransformModal rewrites 'other' →
//      customType.trim() || 'Stone Block' BEFORE calling, so the service's
//      `other: 'fa-circle'` key is direct-call-only; arbitrary custom strings
//      are PROD-REACHABLE unknowns that hit the `|| 'fa-circle'` fallback.
//   3. CASE-SENSITIVITY SPLIT: the forward incap check is case-SENSITIVE
//      includes('incapacitated') while #1985's object revert strips
//      case-INSENSITIVELY — a stored 'Incapacitated' suppresses nothing
//      forward and yields a duplicate append. Pinned honest.
//
// LIVENESS: applyObjectTransform + confirmTruePolymorphTransform LIVE via the
// CharSheet.jsx transform confirm handlers (object side defaults target to
// CASTER = self-transform; confirm passes mode with the same
// 'creature_to_creature' upstream default). getRuntimeValue is really 2-arg —
// mocks depend on (key, subKey) ONLY. te writes go through the REAL
// writeTargetEffectsBucket (drain-to-evict producer law, 2026-12-01) onto the
// mocked setRuntimeValue/deleteRuntimeKey; the evict branch is unreachable in
// these lanes (the pushed row always keeps the bucket ≥1). Turn-based: no
// timers in this lane; the addEntry .catch is a network-rejection guard.
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { get: vi.fn(), set: vi.fn(() => Promise.resolve()) },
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

import {
  confirmTruePolymorphTransform,
  applyObjectTransform,
} from './truePolymorphService.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../../hooks/runtime/useRuntimeState.js';
import { setCombatSummaryCache } from '../../../encounters/combatData.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { addEntry } from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';
import { loadMonsters } from '../../../ui/dataLoader.js';

const campaignName = 'TestCampaign';
const casterName = 'TestCaster';
const targetName = 'Goblin';

const SPELL = { name: 'True Polymorph', level: 9 };

const BEAR = {
  name: 'Bear', index: 'bear', size: 'Large',
  hit_points: 34, armor_class: 11, speed: '40 ft.', challenge_rating: '1',
};

// PROD ARRAY abilities shape (runtime PlayerStats fidelity: abilityCalc
// annotates each entry with `bonus`): CON bonus 2 counts via getAbilityModifier
// → DC = 8 + 4 + 2 = 14.
function makePlayerStats(overrides = {}) {
  return {
    name: casterName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Constitution', baseScore: 14, bonus: 2 }],
    spellAbilities: { saveDc: 15 },
    ...overrides,
  };
}

function makeTarget(overrides = {}) {
  return {
    name: targetName, type: 'monster',
    currentHp: 5, maxHp: 15, ac: 13, speed: '30 ft.',
    ...overrides,
  };
}

function objectArgs(overrides = {}) {
  return {
    targetName,
    objectType: 'stone_block',
    casterName,
    spell: SPELL,
    campaignName,
    playerStats: makePlayerStats(),
    ...overrides,
  };
}

function defaultRuntimeImpl() {
  getRuntimeValue.mockImplementation((key, subKey) => {
    if (key === 'campaign' && subKey === 'targetEffects') return [];
    if (key === targetName && subKey === 'activeConditions') return [];
    return undefined;
  });
}

function callsFor(subKey) {
  return vi.mocked(setRuntimeValue).mock.calls.filter(call => call[1] === subKey);
}

describe('truePolymorphService.confirmTruePolymorphTransform — guards + unpinned deltas (#1986)', () => {
  // Stat-swap / tempHp / persist / te-table / conc-DC / pendingExpirations / log
  // are CANONICAL IN #1983 (.apply) — see SHED LEDGER in the header; not re-run here.

  beforeEach(() => {
    vi.clearAllMocks();
    defaultRuntimeImpl();
  });

  it('no_target: exact refusal + ZERO writes + summon seam untouched — only pin family-wide', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCombatContext.mockResolvedValue({ creatures: [{ name: casterName, type: 'player' }] });

    const result = await confirmTruePolymorphTransform({
      targetName: 'Missing',
      creature: BEAR,
      casterName,
      spell: SPELL,
      playerStats: makePlayerStats(),
      campaignName,
    });

    expect(result).toEqual({ ok: false, reason: 'no_target' });
    expect(errorSpy).toHaveBeenCalledWith('[truePolymorphService] Target Missing not found in combat.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    // no summon-branch leak: non-summon confirm must never reach the dataLoader
    expect(loadMonsters).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('te stamp mode fallback: no mode key → "creature_to_creature" (only family-wide pin; #1983 passes an explicit mode, CharSheet supplies the same default upstream)', async () => {
    const cs = { creatures: [makeTarget(), { name: casterName, type: 'player' }] };
    getCombatContext.mockResolvedValue(cs);

    // No mode key passed at all.
    const result = await confirmTruePolymorphTransform({
      targetName,
      creature: BEAR,
      casterName,
      spell: SPELL,
      playerStats: makePlayerStats(),
      campaignName,
    });

    expect(result).toEqual({ ok: true });
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [{
        target: targetName,
        source: casterName,
        effect: 'true_polymorph',
        duration: 'concentration',
        beastName: 'Bear',
        mode: 'creature_to_creature',
      }],
      campaignName,
      true,
    );
  });

  it('applyCreatureForm defaults: snapshot ?? falls back to FORM stats when the combat creature lacks maxHp/ac; a form missing hit_points/armor_class resolves to 0/10 and THP follows', async () => {
    // Phase A: combat creature missing maxHp AND ac — snapshot must fall back to the FORM's.
    const csA = { creatures: [{ name: targetName, type: 'monster', currentHp: 5, speed: '30 ft.' }, { name: casterName, type: 'player' }] };
    getCombatContext.mockResolvedValue(csA);

    await confirmTruePolymorphTransform({
      targetName,
      creature: BEAR,
      casterName,
      spell: SPELL,
      playerStats: makePlayerStats(),
      campaignName,
    });

    expect(csA.creatures[0].maxHp).toBe(34);
    expect(csA.creatures[0].ac).toBe(11);
    expect(csA.creatures[0].polymorphOriginal).toEqual({ maxHp: 34, ac: 11, speed: '30 ft.' });

    // Phase B (fresh summary): form with NO hit_points and NO armor_class →
    // documented defaults 0 / 10; THP policy follows the resolved hp.
    const csB = { creatures: [{ name: targetName, type: 'monster', currentHp: 5, speed: '30 ft.' }, { name: casterName, type: 'player' }] };
    getCombatContext.mockResolvedValue(csB);

    await confirmTruePolymorphTransform({
      targetName,
      creature: { name: 'Bear', index: 'bear', size: 'Large', speed: '40 ft.', challenge_rating: '1' },
      casterName,
      spell: SPELL,
      playerStats: makePlayerStats(),
      campaignName,
    });

    expect(csB.creatures[0].maxHp).toBe(0);
    expect(csB.creatures[0].ac).toBe(10);
    expect(csB.creatures[0].polymorphBeast.hitPoints).toBe(0);
    expect(csB.creatures[0].polymorphBeast.armorClass).toBe(10);
    expect(callsFor('tempHp').at(-1)[2]).toBe(0);
    expect(callsFor('polymorphTempHp').at(-1)[2]).toBe(0);
  });
});

describe('truePolymorphService.applyObjectTransform — canonical object side (#1986)', () => {
  let cs;

  beforeEach(() => {
    vi.clearAllMocks();
    cs = { creatures: [makeTarget(), { name: casterName, type: 'player' }] };
    getCombatContext.mockResolvedValue(cs);
    defaultRuntimeImpl();
  });

  it('no_target: exact refusal + ZERO writes (guard fires before icon table and any stamp)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCombatContext.mockResolvedValue({ creatures: [{ name: casterName, type: 'player' }] });

    const result = await applyObjectTransform(objectArgs({ targetName: 'Missing' }));

    expect(result).toEqual({ ok: false, reason: 'no_target' });
    expect(errorSpy).toHaveBeenCalledWith('[truePolymorphService] Target Missing not found in combat for object transform.');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('happy path: exact object stamp, combat stats UNTOUCHED (object side borrows no form stats), no creature-form keys, incapacitated appended, concentration delegated, cs persisted BY IDENTITY, te written not evicted', async () => {
    const result = await applyObjectTransform(objectArgs());

    expect(result).toEqual({ ok: true });
    const creature = cs.creatures[0];
    expect(creature.polymorphSource).toBe(casterName);
    expect(creature.polymorphOriginal).toEqual({ maxHp: 15, ac: 13, speed: '30 ft.' });
    expect(creature.polymorphObject).toEqual({ type: 'stone_block', icon: 'fa-cube' });
    expect(creature.objectType).toBe('stone_block');

    // no-side-effect guard: creature-form keys are NEVER written object-side.
    expect(creature.maxHp).toBe(15);
    expect(creature.ac).toBe(13);
    expect(creature.speed).toBe('30 ft.');
    expect(creature.polymorphBeast).toBeUndefined();
    expect(creature.beastName).toBeUndefined();
    expect(callsFor('tempHp')).toHaveLength(0);
    expect(callsFor('polymorphTempHp')).toHaveLength(0);
    expect(callsFor('pendingExpirations')).toHaveLength(0); // owner-law clock is confirm-side only (#1983)

    // Forward incapacitated append: exact single 4-arg write (no skipSync).
    expect(setRuntimeValue).toHaveBeenCalledWith(
      targetName,
      'activeConditions',
      ['incapacitated'],
      campaignName,
    );
    expect(callsFor('activeConditions')).toHaveLength(1);

    // Concentration delegation: exact DC 14 on prod array abilities (math
    // canonical in #1983; this pins the object lane's wiring + spell.name).
    expect(addConcentration).toHaveBeenCalledWith(cs, casterName, 'True Polymorph', 14);

    // cs persist by identity + cache; te bucket written via setRuntimeValue
    // (never the drain-to-evict DELETE lane — the pushed row keeps it ≥1).
    expect(storage.set).toHaveBeenCalledWith('combatSummary', cs, campaignName);
    expect(setCombatSummaryCache).toHaveBeenCalledWith(cs, campaignName);
    expect(deleteRuntimeKey).not.toHaveBeenCalled();
  });

  it('PIN: incapacitated suppression is CASE-SENSITIVE — lowercase present → zero writes; stored "Incapacitated" does NOT suppress, duplicate appended (case-split flag)', async () => {
    // Phase A: exact lowercase hit → no condition write at all.
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'activeConditions') return ['incapacitated'];
      return undefined;
    });
    await applyObjectTransform(objectArgs());
    expect(callsFor('activeConditions')).toHaveLength(0);

    // Phase B: revert strips case-INSENSITIVELY (#1985) but the forward
    // includes() is case-sensitive — mixed-case store yields a duplicate append.
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === targetName && subKey === 'activeConditions') return ['Incapacitated'];
      return undefined;
    });
    await applyObjectTransform(objectArgs());
    expect(setRuntimeValue).toHaveBeenCalledWith(
      targetName,
      'activeConditions',
      ['Incapacitated', 'incapacitated'],
      campaignName,
    );
  });

  it('te strict table: object-side cleanup removes ALL THREE polymorph keys (array-target matched by first element), unrelated kept, new object_transform row last, skipSync=true', async () => {
    getRuntimeValue.mockImplementation((key, subKey) => {
      if (key === 'campaign' && subKey === 'targetEffects') {
        return [
          { target: [targetName], effect: 'polymorph', source: 'OldCaster' },
          { target: targetName, effect: 'object_transform', source: 'OldCaster' },
          { target: targetName, effect: 'true_polymorph', source: 'OldCaster' },
          { target: 'Other', effect: 'hold_monster', source: 'Other' },
        ];
      }
      return undefined;
    });

    await applyObjectTransform(objectArgs({ objectType: 'wooden_crate' }));

    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign',
      'targetEffects',
      [
        { target: 'Other', effect: 'hold_monster', source: 'Other' },
        {
          target: targetName,
          source: casterName,
          effect: 'object_transform',
          duration: 'concentration',
          objectType: 'wooden_crate',
        },
      ],
      campaignName,
      true,
    );
  });

  it('caster absent from combat: object transform still lands ok:true, concentration skipped, main cs persist still fires', async () => {
    const csNoCaster = { creatures: [makeTarget()] };
    getCombatContext.mockResolvedValue(csNoCaster);

    const result = await applyObjectTransform(objectArgs());

    expect(result).toEqual({ ok: true });
    expect(csNoCaster.creatures[0].polymorphObject).toEqual({ type: 'stone_block', icon: 'fa-cube' });
    expect(addConcentration).not.toHaveBeenCalled();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', csNoCaster, campaignName);
  });

  it('logs the transformation — full composed save_result entry, grammar bug "an stone_block" pinned honest; addEntry rejection cannot break the transform', async () => {
    const result = await applyObjectTransform(objectArgs());

    expect(result).toEqual({ ok: true });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: casterName,
      rollType: 'save-polymorph',
      targetName,
      saveDc: 0,
      saveType: 'WIS',
      success: false,
      description: "Goblin is transformed into an stone_block by TestCaster's True Polymorph.",
    });

    // Network-rejection hygiene (not a game timer): logged, swallowed, flow stays ok.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new Error('log down');
    addEntry.mockRejectedValueOnce(boom);

    await expect(applyObjectTransform(objectArgs())).resolves.toEqual({ ok: true });
    expect(errorSpy).toHaveBeenCalledWith('[truePolymorphService:log-error]', boom);
    errorSpy.mockRestore();
  });

  it('icon table strict: all 7 UI enums byte-exact (bronze_statue "fa-statue" glyph-missing pinned as shipped) + direct-call-only "other" + PROD-REACHABLE modal unknown defaults to fa-circle', async () => {
    // CreatureCard.jsx renders the STORED icon (creature.polymorphObject.icon);
    // the modal's own selection chip uses 'fa-monument' for bronze_statue, but
    // the SERVICE table still writes 'fa-statue' — NOT in FA Free (flag 1,
    // glyph-missing avatar in prod, pinned as shipped).
    const TABLE = [
      ['stone_block', 'fa-cube'],
      ['iron_chain', 'fa-link'],
      ['wooden_crate', 'fa-box'],
      ['iron_bars', 'fa-grip-lines'],
      ['glass_vial', 'fa-flask'],
      ['leather_book', 'fa-book'],
      ['bronze_statue', 'fa-statue'],
      ['other', 'fa-circle'], // direct-call only: the modal rewrites 'other' before the call
    ];
    for (const [objectType, icon] of TABLE) {
      await applyObjectTransform(objectArgs({ objectType }));
      expect(cs.creatures[0].polymorphObject, objectType).toEqual({ type: objectType, icon });
    }

    // Modal prod output — custom text lands as a table MISS (the
    // `|| 'fa-circle'` fallback branch), never the 'other' key.
    await applyObjectTransform(objectArgs({ objectType: 'Stone Block' }));
    expect(cs.creatures[0].polymorphObject).toEqual({ type: 'Stone Block', icon: 'fa-circle' });
  });
});