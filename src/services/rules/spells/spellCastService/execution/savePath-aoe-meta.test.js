// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  SUT + collaborators — savePath.js AoE lane (handleSavePath →      */
/*  handleAoE). Mocks mirror the real import graph:                   */
/*    diceRoller           → bare spies: the AoE lane never rolls at  */
/*      cast time, so an accidental roll is CAUGHT (not.toHaveBeenCalled), */
/*      not absorbed by a stubbed total.                              */
/*    postCastRiderService → graph-required exports (soulstitch + EE  */
/*      selectors), inert for this lane.                              */
/*    damageUtils          → getCombatContext stubbed null: the        */
/*      overlay/fetch seams are OWNED by savePath-aoe-damage; here     */
/*      overlayTargetId(null) → null and no fetch ever fires.         */
/*    useRuntimeState      → transitive load-safety only.             */
/*    rangeValidation / damageCalculation / spellOverlayService →     */
/*      REAL (pure or inert leaves for this lane).                    */
/*  THIS FILE owns: gate routing between the aoeCondition /           */
/*  saveAttackAoe arms by damage+fail shape (savePath.js:194, with    */
/*  the :169 '0'/falsy guards and the :171 `|| '0'` formula), the     */
/*  dc_success VALUE map + ?? precedence (:83-86), the strict-boolean */
/*  metamagicHeighten/metamagicCareful fold (:112/:143), innate-      */
/*  sorcery +1 on the damage arm (:139), and invocation purity.       */
/*  Neighbours (cited, not re-grown): ladder/range/saveType/payload   */
/*  key-set/overlay seams → savePath-aoe-damage; condition-popup      */
/*  schema, condition-arm +1 and the armed heighten fold →            */
/*  savePath-aoe-condition; overchannel → savePath-aoe-overchannel;   */
/*  CLA-120 → savePath-aoe-empowered-evocation; roll lane →           */
/*  savePath-single-target.                                           */
/*  Disk rows below are verbatim from public/data/spells.json (5e)    */
/*  and public/data/2024/spells.json (2024). Rows labelled SYNTHETIC  */
/*  are documented probes for shapes absent from both disks — they    */
/*  never impersonate a real spell name.                              */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSoulstitchSpells: vi.fn(() => Promise.resolve()),
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

const { handleSavePath } = await import('./savePath.js');
const { rollExpression } = await import('../../../../dice/diceRoller.js');

/* ------------------------------------------------------------------ */
/*  DISK ROWS — verbatim (payload-relevant bytes) from disk.          */
/*  Arms of Hadar (2024) is the only disk row in either ruleset       */
/*  shipping BOTH a damage ladder AND automation fail — the           */
/*  damage-vs-condition keystone. Synthetic probes below (labels say  */
/*  SYNTHETIC) cover shapes no disk row carries: literal '0'/''       */
/*  ladder bytes, fail: [], numeric dc_success.                       */
/* ------------------------------------------------------------------ */

const DISK_ICE_KNIFE_5E = {
  name: 'Ice Knife',
  level: 1,
  school: 'Conjuration',
  range: '60 feet',
  duration: 'Instantaneous',
  concentration: false,
  casting_time: '1 action',
  damage: {
    damage_type: 'Piercing',
    damage_at_slot_level: {
      1: '1d10 plus 1d6',
      2: '1d10 plus 2d6',
      3: '1d10 plus 3d6',
      4: '1d10 plus 4d6',
      5: '1d10 plus 5d6',
      6: '1d10 plus 6d6',
      7: '1d10 plus 7d6',
      8: '1d10 plus 8d6',
      9: '1d10 plus 9d6',
    },
  },
  dc: { dc_type: 'DEX', dc_success: '1d10' },
  area_of_effect: { type: 'cylinder', size: 5 },
};

const DISK_ARMS_OF_HADAR_2024 = {
  name: 'Arms of Hadar',
  level: 1,
  school: 'Conjuration',
  range: 'Self',
  duration: 'Instantaneous',
  concentration: false,
  casting_time: 'Action',
  damage: {
    damage_type: 'Necrotic',
    damage_at_slot_level: {
      2: '3d6', 3: '4d6', 4: '5d6', 5: '6d6', 6: '7d6',
      7: '8d6', 8: '9d6', 9: '10d6',
    },
  },
  dc: { dc_type: 'STR', dc_success: 'none' },
  area_of_effect: { shape: 'emanation', size: '10-foot' },
  status_effects: [],
  automation: {
    type: 'save_only',
    saveType: 'STR',
    effects: { fail: [{ type: 'restrained', condition: 'restrained' }] },
  },
};

const DISK_FAERIE_FIRE_5E = {
  name: 'Faerie Fire',
  level: 1,
  school: 'Evocation',
  range: '60 feet',
  duration: 'Up to 1 minute',
  concentration: true,
  casting_time: '1 action',
  dc: { dc_type: 'DEX', dc_success: 'none' },
  area_of_effect: { type: 'cube', size: 20 },
};

// Cast-row mirror (what execution/index.js threads beside fullSpell):
// level/dc/range ride so the spell rungs are exercised.
function castMirror(row, overrides = {}) {
  return {
    name: row.name,
    level: row.level,
    school: row.school,
    range: row.range,
    dc: row.dc,
    ...overrides,
  };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 9, saveDc: 17, modifier: 5 },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

function makeSavePathArgs(overrides = {}) {
  return {
    spell: DISK_ICE_KNIFE_5E,
    fullSpell: DISK_ICE_KNIFE_5E,
    metaCtx: {},
    playerStats: makePlayerStats(),
    campaignName: 'test-campaign',
    mapName: null,
    getRuntimeValue: vi.fn(),
    innateSorceryActive: false,
    effectiveDamageType: 'Piercing',
    spellSaveDc: 17,
    overchannelActive: false,
    overchannelUseCount: 0,
    hasInvisible: false,
    ...overrides,
  };
}

describe('savePath.js — handleAoE gate routing + saveAttackAoe metadata bytes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('routes the gate by damage-and-fail shape to the correct arm — disk Arms of Hadar (damage wins over fail), disk Faerie Fire (no automation, "0" carried), and synthetic zero/blank/fail-empty probes', async () => {
    const SYNTH_FAIL = [{ type: 'stunned', condition: 'stunned' }]; // canonical conditionUtils key
    const rows = [
      {
        label: 'REAL 2024 Arms of Hadar: hasDamage + non-empty fail → saveAttackAoe (fail array is NOT routed); firstKey rescue byte 3d6 (disk ladder has no slot-1); Self range collapses to null via REAL rangeToFeet',
        args: makeSavePathArgs({
          fullSpell: DISK_ARMS_OF_HADAR_2024,
          spell: castMirror(DISK_ARMS_OF_HADAR_2024),
          effectiveDamageType: 'Necrotic',
        }),
        modal: 'saveAttackAoe', damage: '3d6', range: null, saveType: 'STR', dcSuccess: 'none',
      },
      {
        // SYNTHETIC PROBE: no disk row carries a literal '0' ladder byte. '0'
        // passes the truthy check (:52 returns it) and routes condition-only
        // ONLY via the !=='0' guard (:169).
        label: 'SYNTHETIC ladder ["0"] + canonical fail → aoeCondition',
        args: makeSavePathArgs({
          fullSpell: {
            name: 'Zero Ladder Probe', level: 1, school: 'Transmutation', range: '90 feet',
            duration: 'Concentration, up to 1 minute',
            damage: { damage_at_slot_level: { 1: '0' } },
            dc: { dc_type: 'CON', dc_success: 'none' },
            area_of_effect: { type: 'sphere', size: 20 },
            automation: { type: 'save_only', saveType: 'CON', effects: { fail: SYNTH_FAIL } },
          },
          spell: castMirror({ name: 'Zero Ladder Probe', level: 1, school: 'Transmutation', range: '90 feet', dc: { dc_type: 'CON', dc_success: 'none' } }),
          effectiveDamageType: '',
        }),
        modal: 'aoeCondition', effects: SYNTH_FAIL,
      },
      {
        // SYNTHETIC PROBE: no disk row carries an '' ladder byte. '' fails the
        // exact-slot truthy check (:52), is handed back by the highestBelow
        // rung (:57), and routes condition-only on falsiness (the !! guard :169).
        label: 'SYNTHETIC ladder [""] via highestBelow → aoeCondition',
        args: makeSavePathArgs({
          fullSpell: {
            name: 'Blank Ladder Probe', level: 1, school: 'Transmutation', range: '90 feet',
            duration: 'Concentration, up to 1 minute',
            damage: { damage_at_slot_level: { 1: '' } },
            dc: { dc_type: 'CON', dc_success: 'none' },
            area_of_effect: { type: 'sphere', size: 20 },
            automation: { type: 'save_only', saveType: 'CON', effects: { fail: SYNTH_FAIL } },
          },
          spell: castMirror({ name: 'Blank Ladder Probe', level: 1, school: 'Transmutation', range: '90 feet', dc: { dc_type: 'CON', dc_success: 'none' } }),
          effectiveDamageType: '',
        }),
        modal: 'aoeCondition', effects: SYNTH_FAIL,
      },
      {
        // SYNTHETIC PROBE: no disk row carries fail: [] — the only way the
        // length>0-vs-empty arm (:194) gets discriminated ([] is truthy as an
        // array, so a truthiness mutant would misroute this row).
        label: 'SYNTHETIC no damage + fail:[] (length 0 fails the >0 arm) → saveAttackAoe carrying literal "0" (:171)',
        args: makeSavePathArgs({
          fullSpell: {
            name: 'Empty Fail Probe', level: 1, school: 'Transmutation', range: '60 feet',
            duration: 'Instantaneous',
            damage: null,
            dc: { dc_type: 'DEX', dc_success: 'none' },
            area_of_effect: { type: 'sphere', size: 20 },
            automation: { type: 'save_only', saveType: 'DEX', effects: { fail: [] } },
          },
          spell: castMirror({ name: 'Empty Fail Probe', level: 1, school: 'Transmutation', range: '60 feet', dc: { dc_type: 'DEX', dc_success: 'none' } }),
          effectiveDamageType: '',
        }),
        modal: 'saveAttackAoe', damage: '0', range: 60, saveType: 'DEX', dcSuccess: 'none',
      },
      {
        label: 'REAL 5e Faerie Fire: no automation at all → saveAttackAoe carrying literal "0" (optional chain survives)',
        args: makeSavePathArgs({
          fullSpell: DISK_FAERIE_FIRE_5E,
          spell: castMirror(DISK_FAERIE_FIRE_5E),
          effectiveDamageType: '',
        }),
        modal: 'saveAttackAoe', damage: '0', range: 60, saveType: 'DEX', dcSuccess: 'none',
      },
    ];

    for (const row of rows) {
      const result = await handleSavePath(row.args);
      expect(result.automationPopup.modalName, row.label).toBe(row.modal);
      if (row.modal === 'saveAttackAoe') {
        expect(result.automationPopup.payload.damage, row.label).toBe(row.damage);
        expect(result.automationPopup.payload.range, row.label).toBe(row.range);
        expect(result.automationPopup.payload.saveType, row.label).toBe(row.saveType);
        expect(result.automationPopup.payload.dcSuccess, row.label).toBe(row.dcSuccess);
        // Condition effects never leak onto the damage arm.
        expect('effects' in result.automationPopup.payload, row.label).toBe(false);
      } else {
        // Raw fail array rides through BY IDENTITY; the damage arm's keys
        // (damage/dcSuccess) do NOT exist on aoeCondition — full schema is
        // owned by savePath-aoe-condition.
        expect(result.automationPopup.payload.effects, row.label).toBe(row.effects);
        expect('damage' in result.automationPopup.payload, row.label).toBe(false);
        expect('dcSuccess' in result.automationPopup.payload, row.label).toBe(false);
      }
    }

    // Neither arm rolls dice at cast time (bare spies — nothing canned).
    expect(rollExpression).toHaveBeenCalledTimes(0);
  });

  it('maps dc_success VALUES on the saveAttackAoe arm — numeric 0/0.5 to none/half (synthetic: no numeric dc_success exists on either disk), real-disk bytes pass through unmapped, and ?? precedence: numeric 0 on the fullSpell vetoes the cast rung while explicit null falls onto it and the map composes with the fallback', async () => {
    const rows = [
      // Synthetic numeric shapes (defensive against importer numeric forms;
      // disk census = strings only).
      { label: 'numeric 0 → "none"', fullDc: { dc_type: 'DEX', dc_success: 0 }, expected: 'none' },
      { label: 'numeric 0.5 → "half"', fullDc: { dc_type: 'DEX', dc_success: 0.5 }, expected: 'half' },
      { label: 'REAL disk Ice Knife byte "1d10" passes through unmapped', fullDc: DISK_ICE_KNIFE_5E.dc, expected: '1d10' },
      // REAL disk byte 'other' (5e Magic Circle's dc_success shape).
      { label: 'disk string "other" passes through unmapped', fullDc: { dc_type: 'CHA', dc_success: 'other' }, expected: 'other' },
      // ?? vs || (:84): numeric 0 is NOT nullish — it must VETO the cast rung
      // (a || mutant would fall back to the cast row's 'half').
      { label: 'numeric 0 on fullSpell vetoes the cast-rung "half"', fullDc: { dc_type: 'DEX', dc_success: 0 }, spellDc: { dc_type: 'DEX', dc_success: 'half' }, expected: 'none' },
      // Explicit null IS nullish — falls to the cast rung, and the VALUE MAP
      // composes with the fallback (0.5 on the cast row → 'half').
      { label: 'explicit null falls onto the cast rung; map composes (0.5 → "half")', fullDc: { dc_type: 'DEX', dc_success: null }, spellDc: { dc_type: 'DEX', dc_success: 0.5 }, expected: 'half' },
    ];
    for (const row of rows) {
      const result = await handleSavePath(makeSavePathArgs({
        fullSpell: { ...DISK_ICE_KNIFE_5E, dc: row.fullDc },
        ...(row.spellDc ? { spell: castMirror({ ...DISK_ICE_KNIFE_5E, dc: row.spellDc }) } : {}),
      }));
      expect(result.automationPopup.payload.dcSuccess, row.label).toBe(row.expected);
    }
  });

  it('folds metamagicHeighten to a STRICT boolean on both AoE arms — hasInvisible short-circuits true over a metaCtx string, a truthy metaCtx string coerces (raw never ships), both-falsy ships strict false with the key present; metamagicCareful truthy rides by value, falsy defaults false', async () => {
    // saveAttackAoe arm (:143).
    const invisibleWins = await handleSavePath(makeSavePathArgs({
      hasInvisible: true,
      metaCtx: { metamagicHeighten: 'Heightened' },
    }));
    expect(invisibleWins.automationPopup.payload.metamagicHeighten).toBe(true); // || short-circuit — the string never surfaces

    const coerced = await handleSavePath(makeSavePathArgs({
      metaCtx: { metamagicHeighten: 'Heightened', metamagicCareful: ['Goblin'] },
    }));
    expect(coerced.automationPopup.payload.metamagicHeighten).toBe(true); // truthy coerces; toBe rejects the raw string
    expect(coerced.automationPopup.payload.metamagicCareful).toEqual(['Goblin']); // || false never fires past truthy

    const off = await handleSavePath(makeSavePathArgs());
    expect('metamagicHeighten' in off.automationPopup.payload).toBe(true); // key-presence survives normalization
    expect(off.automationPopup.payload.metamagicHeighten).toBe(false); // fix#358: was undefined — ===false consumers no longer miss
    expect(off.automationPopup.payload.metamagicCareful).toBe(false);

    // aoeCondition arm (:112) — same fold when the hub pre-stamp is bypassed.
    // Armed→true on this arm is pinned by savePath-aoe-condition (Grease
    // hasInvisible fold) — cited, not re-grown.
    const condRow = { ...DISK_ARMS_OF_HADAR_2024, damage: undefined }; // Hadar minus its ladder: fail effects + no damage → condition-only (:194)
    const condOff = await handleSavePath(makeSavePathArgs({
      fullSpell: condRow,
      spell: castMirror(condRow),
    }));
    expect(condOff.automationPopup.modalName).toBe('aoeCondition');
    expect(condOff.automationPopup.payload.metamagicHeighten).toBe(false);
    expect(condOff.automationPopup.payload.metamagicCareful).toBe(false);
  });

  it('applies the innate-sorcery +1 to saveDc on the saveAttackAoe arm only when active — 17→18 / untouched 17', async () => {
    const on = await handleSavePath(makeSavePathArgs({ innateSorceryActive: true }));
    expect(on.automationPopup.payload.saveDc).toBe(18);

    const off = await handleSavePath(makeSavePathArgs({ innateSorceryActive: false }));
    expect(off.automationPopup.payload.saveDc).toBe(17);

    // Condition-arm +1 (:107) is pinned by savePath-aoe-condition (Grease 18 /
    // Entangle 17) — cited, not re-grown.
  });

  it('is pure per invocation — two identical casts return fresh non-identical payloads with byte-identical content, the spell reference rides by identity, and the shared disk row is never mutated in place', async () => {
    const args = makeSavePathArgs({
      fullSpell: DISK_ARMS_OF_HADAR_2024,
      spell: castMirror(DISK_ARMS_OF_HADAR_2024),
      effectiveDamageType: 'Necrotic',
    });
    const before = JSON.stringify(DISK_ARMS_OF_HADAR_2024);

    const first = await handleSavePath(args);
    const second = await handleSavePath(args);

    expect(first.automationPopup.payload).not.toBe(second.automationPopup.payload);
    expect(first.automationPopup.payload).toStrictEqual(second.automationPopup.payload);
    expect(first.automationPopup.payload.action.spell).toBe(DISK_ARMS_OF_HADAR_2024); // reference, not copy
    expect(JSON.stringify(DISK_ARMS_OF_HADAR_2024)).toBe(before); // input untouched
  });
});
