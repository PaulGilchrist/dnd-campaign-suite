// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 23:31:42
// Last-write note 2026-12-29 (comment-only tidy — owner-ruled item 6d: the
// header's "sibling 30/10 copies live in warpingImplosionHandler.js:23 /
// radianceOfDawnHandler.js:117" claim corrected against current code — both
// siblings retired the 30/10 tail in the Class A B5-13 census and now refuse
// loudly with their own pins; zero behavior change, the @maintained-by-ai
// marker above is preserved untouched).
// saveAttackHandler range-resolution contract (Class A B5-13 census lane —
// gated.md item 3, 2026-12-27): the ROW is the sole author of every picker
// gate. This file deliberately runs the REAL rangeToFeet (NO rangeValidation
// mock — the whole point is the authored byte arriving as feet: '60 feet' →
// 60, '15_ft' → 15), proving the three things the retired universal
// `emanation_30ft ? 30 : 10` tail got wrong: (1) the per-spell authored
// range is what the modal carries (Grease's condition picker gated at a
// fabricated 10 ft against its authored 60 ft); (2) EVERY picker leg
// (condition/heal/aoe) reads the row's range and refuses loudly with zero
// writes when the row authors no usable range — never a silent 30/10;
// (3) the retired Aquatic-Affinity runtime-key override is a dead leak — the
// 2024 key scopes to the Wrath-of-the-Sea Emanation lane ONLY and can never
// override a save-attack picker's range (seeded, it stays inert). Cross-file lanes — do not
// cross-remove: routing/cost/expiration pins in saveAttackHandler.handle.test.js
// / handle-2.test.js / .spend-on-confirm.test.js (those mock rangeToFeet → 30
// and pin the baseRange leg; spend-on-confirm pins the real Barbarian
// Intimidating Presence row's routing); the sibling emanation handlers
// (warpingImplosionHandler.js, radianceOfDawnHandler.js) retired their
// 30/10 tails in the same Class A B5-13 census — both now resolve the row's
// authored range first and refuse loudly (never a silent 30/10) with their
// own pins, untouched by this lane.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports (rangeValidation.js intentionally NOT mocked) ───

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getAttackerTargetName: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

// W13=A refusal rows (refusalLog.js) ride logService — mocked for call capture.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// NOTE: automationExpressions.js and rangeValidation.js are intentionally
// NOT mocked — resolveScaling and the real range parser are pure and the
// authored-bytes-arrive-as-feet contract IS the pin here.

// ── Imports ────────────────────────────────────────────────────

import { handle } from './saveAttackHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 5,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Breath Weapon',
    automation: {
      type: 'save_attack',
      ...automation,
    },
  };
}

// Argument-keyed re-seed for getRuntimeValue: only the named runtime keys
// return their values, everything else reads null (spend-on-confirm idiom).
function seedRuntime(entries = {}) {
  runtimeState.getRuntimeValue.mockImplementation((_name, key) =>
    Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null
  );
}

// ── Tests ──────────────────────────────────────────────────────

describe('saveAttackHandler - per-spell range authorship (Class A B5-13)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    savePrompt.buildSaveDc.mockReturnValue(13);
    damageUtils.getCombatContext.mockResolvedValue({});
    damageUtils.getAttackerTargetName.mockReturnValue(null);
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  describe('the row\'s authored range is the picker gate (real rangeToFeet)', () => {
    it.each([
      {
        title: 'Grease-shaped condition row carries the AUTHORED 60 feet, never the retired : 10 fallback',
        automation: { shape: 'square', range: '60 feet', conditionInflicted: 'Prone', saveType: 'DEX', duration: '1 minute' },
        expectedFeet: 60,
      },
      {
        title: 'emanation_30ft row carries its AUTHORED 15 feet — the shape token can never smuggle the retired ? 30',
        automation: { shape: 'emanation_30ft', range: '15_ft', conditionInflicted: 'Frightened' },
        expectedFeet: 15,
      },
    ])('$title', async ({ automation, expectedFeet }) => {
      // Row 1 disk face: public/data/spells.json Grease save_attack row —
      // shape 'square', range '60 feet' (SRD: "Slick grease covers the ground
      // in a 10-foot square centered on a point within range" — range 60
      // feet). The pre-fix condition leg never read auto.range and gated the
      // picker at the fabricated 10 ft; the retired ': 10' tail would still
      // gate this row at 10, so 60 is discriminating.
      // Row 2: the emanation_30ft shape token's NAME implies 30 — the retired
      // `emanation_30ft ? 30 : 10` string branch. The authored range byte is
      // the sole author: '15_ft' on that shape must gate at 15 (a resurrected
      // shape branch would say 30). The real disk row (2024/classes.json:933
      // Barbarian Intimidating Presence, '30_ft') rides this same leg — but
      // its faithful 30 is indistinguishable from a resurrected shape branch,
      // so this lane pins the discriminating face instead; the real row's
      // routing is pinned in .spend-on-confirm.test.js.
      const result = await handle(
        makeAction(automation),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.modalName).toBe('setCondition');
      expect(result.payload.rangeFeet).toBe(expectedFeet);
    });

    it('Land\'s Aid-shaped heal row: the authored 60_ft range flows into the heal picker (wild-shape gate, zero writes)', async () => {
      // Disk face: public/data/2024/classes.json Druid Land's Aid — "choose
      // a point within 60 feet. Creatures in a 10-foot-radius Sphere".
      const result = await handle(
        makeAction({ shape: 'sphere', range: '60_ft', damage: '2d6', healExpression: '2d6', resourceCost: 'wild_shape' }),
        makePlayerStats({ class: { class_levels: [{ level: 5, wild_shape: 2 }] } }),
        campaignName,
        null,
      );

      expect(result.modalName).toBe('saveAttackHeal');
      expect(result.payload.rangeFeet).toBe(60);
      // W10(a) picker gate: zero writes at handle time.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('5e Breath Weapon row (variable→cone): the authored 15_ft range flows into the AoE modal', async () => {
      // Disk face: public/data/races.json Dragonborn Breath Weapon — SRD
      // Draconic Ancestry cone face "15 ft. cone" (the app resolves the
      // variable shape to cone; the 30-ft line face is a separate shape-
      // authoring gap, reported not fixed here). The pre-fix face gated at
      // the fabricated 10 ft.
      const result = await handle(
        makeAction({ shape: 'variable', range: '15_ft', damage: '2d6', damageType: 'variable' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.modalName).toBe('saveAttackAoe');
      expect(result.payload.range).toBe(15);
    });

    it('2024 Breath Weapon line option: optionDetails overrides the authored base (30_ft line beats 15_ft cone)', async () => {
      // Disk face: public/data/2024/races.json — "either a 15-foot Cone or a
      // 30-foot Line ... (choose the shape each time)"; the base range covers
      // the unchosen/variable→cone face, the line option overrides it.
      seedRuntime({ '_Breath_Weapon_option': 'line' });
      const result = await handle(
        makeAction({ shape: 'variable', range: '15_ft', damage: '1d10', hasOptions: true, optionDetails: { line: { shape: 'line', range: '30_ft' } } }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.modalName).toBe('saveAttackAoe');
      expect(result.payload.range).toBe(30);
    });
  });

  describe('corrupt/absent range: loud refusal, zero writes (never a silent 30/10)', () => {
    let errSpy;
    beforeEach(() => {
      errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      errSpy.mockRestore();
    });

    // Every picker leg (condition/heal/aoe) carries the same null-range
    // guard — one row per leg pins all three sites. The emanation_30ft face
    // also kills the retired ? 30 branch: resurrected, it would silently
    // fabricate 30 here instead of refusing.
    it.each([
      { title: 'condition leg (emanation_30ft — the retired ? 30 branch face)', automation: { shape: 'emanation_30ft', conditionInflicted: 'Frightened' } },
      { title: 'heal leg (sphere)', automation: { shape: 'sphere', damage: '2d6', healExpression: '2d6' } },
      { title: 'aoe leg (cone)', automation: { shape: 'cone', damage: '2d6' } },
    ])('$title: honest refusal popup + loud console.error', async ({ automation }) => {
      const result = await handle(
        makeAction(automation),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('no usable range');
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('[saveAttackHandler] Refusing emanation range'),
        expect.anything(),
        expect.anything(),
      );
      // Zero writes: the picker routes have only GATEd at this point — the
      // refusal wastes nothing (no uses decrement, no expiration armed).
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.getRuntimeValue).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('Uses'),
      );
    });

    it('unparseable authored range (\'self\') refuses loudly — the authored leg validates', async () => {
      const result = await handle(
        makeAction({ shape: 'square', range: 'self', conditionInflicted: 'Prone' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('no usable range');
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('unparseable or non-positive'),
        'self',
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('a seeded aquaticAffinityEmanationRange CANNOT override the range — the leak-read is killed (the 2024 key belongs to the Wrath-of-the-Sea Emanation lane, never this gate)', async () => {
      // PHB 2024 scopes Aquatic Affinity to the Wrath-of-the-Sea Emanation
      // ONLY. The retired third authority read this runtime key (CharSheet.jsx:184
      // writes it for that feature's own consumption lane) and let an unrelated
      // feature's aura override EVERY save-attack picker's range. The read is
      // deleted: seeded, the key is inert here — a row that authors no usable
      // range still refuses loudly, never gating at the aura's 25 ft, and the
      // gate never even consults the key.
      seedRuntime({ aquaticAffinityEmanationRange: '25' });
      const result = await handle(
        makeAction({ shape: 'emanation_10_ft', conditionInflicted: 'frightened' }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('no usable range');
      expect(errSpy).toHaveBeenCalledWith(
        expect.stringContaining('[saveAttackHandler] Refusing emanation range'),
        expect.anything(),
        expect.anything(),
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.getRuntimeValue.mock.calls.some(([, key]) => key === 'aquaticAffinityEmanationRange')).toBe(false);
    });
  });
});