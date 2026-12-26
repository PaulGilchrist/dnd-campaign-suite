// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// spellCastHandler .damage lane — SEPTET HEAD. Owns the damage-roll content of
// spellCastHandler.js: buildSpellDamageRoll (the strict roll payload), the
// damage feed of lookupSpellData, and the damage-vs-popup branch in handle().
//
// Production liveness (verified): sole prod caller is the automation dispatch
// table `free_spell: handleSpellCast` (src/services/automation/index.js:328);
// free_spell automations live in public/data/classes.json + feats.json and
// runtime campaign character JSON.
//
// Delegation (pinned below, NOT reimplemented): this handler NEVER applies
// damage — buildSpellDamageRoll emits { type:'roll', payload:{ rollType:
// 'damage', … } } and the dice-roll consumer pipeline owns application AND
// save-half semantics (full roll emitted here; half resolved downstream). The
// strict payload table in test 1 IS the delegation contract — keep it exact.
//
// ── spellCast SEPTET seam law ──
// Seven lanes share this handler (this .damage head, then .majesty #1967,
// .multiSpell #1968, .popup #1969, .resourceCost #1970, .specialCases #1971,
// .wildCompanion #1972). Canonical homes, cross-verified against the siblings:
//   • THIS FILE (.damage): roll payload strict table + known-damaging
//     short-circuit (fetch NOT called — #1969 pins the known-NON-damaging leg);
//     lowest-listed-slot formula; EE fold table (signed fold fix#1468(a),
//     CLA-120 marker dedupe, deny gates); #68 absent-passives loud degrade;
//     corrupt-row refusal (formula without damage_type — never a Radiant
//     default); popup-fallback faces; and rollExpression/EE-lookup never fire
//     on the earlier branches (#1972 explicitly delegates its roll pins here).
//   • SIBLINGS: their own payload/log/stamp pins stay canonical there; #1970
//     additionally pins counter-route rollExpression non-fire; #1971 owns
//     fetch-URL selection ('/data/2024/spells.json' vs '/data/spells.json')
//     and fetch-reject→popup. Do not re-pin foreign-canonical content here.
//
// 2026-12-25 audit pass (12 → 7 tests): strict-table + fetch short-circuit
//   merged (one cast, two contracts); the four EE-fold tests consolidated into
//   one parameterized table (the damageCalculation-cla120.test.js gate-table
//   pattern — that file owns the SHARED computeEmpoweredEvocation function;
//   this handler's own inline fold is separate code and stays pinned here);
//   the two popup-fallback tests merged; the earlier-branch seam test
//   STRENGTHENED — its old fixture (no known spells + rejecting fetch) passed
//   even if every earlier branch were deleted, so it now casts a KNOWN damaging
//   spell through each route: a fall-through would roll and fail. Guard (#68
//   mirror), corrupt-row refusal, and lowest-slot tests kept verbatim.
// No game timers — turn-based handler, none in tests either.
// ──────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/spells/postCastRiderService.js', () => ({
  getEmpoweredEvocationFeatures: vi.fn(() => []),
  getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

import { handle } from './spellCastHandler.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as postCastRiderService from '../../../../services/rules/spells/postCastRiderService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    level: 10,
    // #68 guard lane: the EE resolver degrades loud when automation.passives is
    // absent — the shared fixture carries the array so the guard stays quiet on
    // the fold rows. Feature presence is the mocked selector's seam; the
    // dedicated guard test below pins the absent face.
    automation: { passives: [] },
    ...overrides,
  };
}

function makeKnownSpell(overrides = {}) {
  return {
    name: 'Fire Bolt',
    school: 'Evocation',
    damage: { damage_at_slot_level: { '1': '1d10' }, damage_type: 'Fire' },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Divine Smite',
    automation: {
      type: 'free_spell',
      ...automation,
    },
  };
}

function wizardWith(spells) {
  return makePlayerStats({ spellAbilities: { spells } });
}

describe('spellCastHandler.damage - roll payload contract (buildSpellDamageRoll canonical)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    postCastRiderService.getEmpoweredEvocationFeatures.mockReturnValue([]);
    postCastRiderService.getEmpoweredEvocationIntModifier.mockReturnValue(0);
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  afterEach(() => {
    delete globalThis.fetch;
  });

  it('returns the full strict-table damage roll payload for a known damaging spell (delegation contract) — and never fetches: the known-spell lookup short-circuits', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    const ps = wizardWith([makeKnownSpell()]);
    diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7], modifier: 0 });

    const result = await handle(makeAction({ spell: 'Fire Bolt' }), ps, campaignName, null);

    // Exact payload = the contract consumed by the downstream roll pipeline.
    expect(result).toEqual({
      type: 'roll',
      payload: {
        rollType: 'damage',
        name: 'Fire Bolt',
        formula: '1d10',
        total: 7,
        rolls: [7],
        modifier: 0,
        contextConfig: {
          damageType: 'Fire',
          attackerName: 'TestWizard',
        },
      },
    });
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
    // Known-spell short-circuit: the sheet hit never reaches the network lookup.
    expect(fetchSpy).not.toHaveBeenCalled();
    // Delegation pins: this handler never applies damage, never logs the
    // damage event, and never stamps runtime state on the damage path —
    // application and campaign logging belong to the roll consumer.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('uses the lowest listed slot level formula regardless of insertion order (locked source semantics)', async () => {
    // Object.keys on integer-like keys enumerates ascending, so
    // damage_at_slot_level resolves the LOWEST listed slot's formula —
    // even when a higher level was authored first. Pinned as-is.
    const ps = wizardWith([makeKnownSpell({
      damage: { damage_at_slot_level: { '3': '3d10', '1': '1d10' }, damage_type: 'Fire' },
    })]);
    diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });

    const result = await handle(makeAction({ spell: 'Fire Bolt' }), ps, campaignName, null);

    expect(result.payload.formula).toBe('1d10');
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
  });

  it('Empowered Evocation fold table — signed fold on Evocation, CLA-120 marker dedupe, and every deny gate passes the raw formula through', async () => {
    // The fold lives INLINE in this handler (buildSpellDamageRoll) — the shared
    // computeEmpoweredEvocation (owned by damageCalculation-cla120.test.js) is a
    // different code path and is not duplicated here. The ' - N' rendering is
    // load-bearing: diceRoller.js parses [+-]\d+ modifier segments only
    // ('+-1' never rolls — #67 SaveAttackAoeModal lesson).
    const EE = [{ type: 'empowered_evocation' }];
    const rows = [
      {
        label: 'Evocation + feature + non-zero INT mod folds once, positive',
        spell: makeKnownSpell(),
        features: EE,
        intMod: 2,
        expectFormula: '1d10 + 2 [Empowered Evocation]',
        markers: 1,
        consultsIntMod: true,
      },
      {
        label: 'fix#1468(a): negative INT modifier folds SIGNED — the gate is !== 0, never > 0',
        spell: makeKnownSpell(),
        features: EE,
        intMod: -1, // INT 8 -> mod -1
        expectFormula: '1d10 - 1 [Empowered Evocation]',
        markers: 1,
        consultsIntMod: true,
      },
      {
        label: 'CLA-120 idempotent fold: an already-baked formula passes through — never a second term',
        spell: makeKnownSpell({
          damage: { damage_at_slot_level: { '1': '1d10 + 2 [Empowered Evocation]' }, damage_type: 'Fire' },
        }),
        features: EE,
        intMod: 2,
        expectFormula: '1d10 + 2 [Empowered Evocation]',
        markers: 1,
        consultsIntMod: true,
      },
      {
        label: 'non-Evocation school (Necromancy) skips the fold',
        spell: makeKnownSpell({ name: 'Chill Touch', school: 'Necromancy' }),
        features: EE,
        intMod: 2,
        expectFormula: '1d10',
        markers: 0,
        consultsIntMod: true,
      },
      {
        label: 'INT modifier 0 skips the fold',
        spell: makeKnownSpell(),
        features: EE,
        intMod: 0,
        expectFormula: '1d10',
        markers: 0,
        consultsIntMod: true,
      },
      {
        label: 'missing school skips the fold (no crash on undefined)',
        spell: makeKnownSpell({ school: undefined }),
        features: EE,
        intMod: 2,
        expectFormula: '1d10',
        markers: 0,
        consultsIntMod: true,
      },
      {
        label: 'absent EE feature skips the fold — the INT modifier is never even consulted',
        spell: makeKnownSpell(),
        features: [],
        intMod: 2,
        expectFormula: '1d10',
        markers: 0,
        consultsIntMod: false,
      },
    ];

    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

    for (const row of rows) {
      diceRoller.rollExpression.mockClear();
      postCastRiderService.getEmpoweredEvocationFeatures.mockClear();
      postCastRiderService.getEmpoweredEvocationIntModifier.mockClear();
      postCastRiderService.getEmpoweredEvocationFeatures.mockReturnValue(row.features);
      postCastRiderService.getEmpoweredEvocationIntModifier.mockReturnValue(row.intMod);

      const result = await handle(makeAction({ spell: row.spell.name }), wizardWith([row.spell]), campaignName, null);

      expect(result.payload.formula, row.label).toBe(row.expectFormula);
      // The resolved byte is exactly what the roller receives (pre-fold pin).
      expect(diceRoller.rollExpression, row.label).toHaveBeenCalledWith(row.expectFormula);
      expect(result.payload.formula.split('[Empowered Evocation]').length - 1, row.label).toBe(row.markers);
      if (row.consultsIntMod) {
        expect(postCastRiderService.getEmpoweredEvocationIntModifier, row.label).toHaveBeenCalled();
      } else {
        expect(postCastRiderService.getEmpoweredEvocationIntModifier, row.label).not.toHaveBeenCalled();
      }
    }
  });

  // fix#1468(a) guard mirror (#68 census): missing passives DEGRADE loud, never
  // die — pre-fix the unguarded selector throw killed the whole free-cast
  // automation lane (no roll, no popup) for any caster whose automation.passives
  // is absent (the #68 live-captured face). The byte-faithful selector mock
  // below (throw branch included) makes the pre-fix crash observable; the
  // resolver guard fires BEFORE the selector is reached.
  it('fix#1468(a) guard (#68 mirror): absent passives degrades loud — selector never reached, raw formula rolls', async () => {
    postCastRiderService.getEmpoweredEvocationFeatures.mockImplementation((playerStats) => {
      const rawPassives = playerStats.automation?.passives;
      if (rawPassives == null) throw new Error('Expected array, got ' + rawPassives);
      return rawPassives.filter((p) => p.type === 'empowered_evocation');
    });
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue();
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });

    const ps = wizardWith([makeKnownSpell()]);
    delete ps.automation; // the #68 face: automation (and passives) absent

    const result = await handle(makeAction({ spell: 'Fire Bolt' }), ps, campaignName, null);

    // Zero-term degrade: the EE adder is forfeited, the spell rolls its raw formula.
    expect(result.payload.formula).toBe('1d10');
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
    expect(postCastRiderService.getEmpoweredEvocationFeatures).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith('[spellCastHandler] empoweredEvocationPassives: playerStats.automation.passives is missing');
    errorSpy.mockRestore();
  });

  // No-fallback law (charter Class A — the searingVengeance/guardianOfFaith
  // `|| 'Radiant'` family): the retired `damage_type || 'Radiant'` tail
  // fabricated a type into contextConfig.damageType for corrupt rows. Census
  // (2026-12-22): every formula-bearing row in BOTH rulesets authors the type,
  // so the face is corrupt-only. Strongest form: loud refusal, zero fabricated
  // writes; the healthy typed-row face stays pinned by the strict table above.
  it('refuses corrupt damage rows loudly with zero fabricated writes — never fabricates Radiant when damage_type is absent', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockReturnValue();
    const ps = wizardWith([makeKnownSpell({
      name: 'Scorching Ray',
      damage: { damage_at_slot_level: { '1': '2d6' } },
    })]);
    diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7], modifier: 0 });

    const result = await handle(makeAction({ spell: 'Scorching Ray' }), ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toBe("Divine Smite refused: the damage type of spell 'Scorching Ray' could not be resolved. Nothing rolled.");
    // Zero fabricated writes: no dice roll, no runtime stamp; the press-facing
    // refusal row lands (the searingVengeance confirm-lane shape).
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    const refusalRow = logService.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'automation' && e.automationType === 'divine_smite_refused');
    expect(refusalRow.reason).toBe('damage_type_missing');
    expect(errorSpy).toHaveBeenCalledWith('[spellCastHandler] Refusing free cast — spell row carries a damage formula but no damage_type (never fabricate):', 'Scorching Ray');
    errorSpy.mockRestore();
  });

  it('popup-only fallback faces — damage without a formula and no damage never touch diceRoller or the EE lookup, and a failed roll degrades to a popup', async () => {
    // Face 1: damage present but no damage_at_slot_level — the optional-chain
    // short-circuit must yield null, not throw on Object.keys(undefined).
    const noFormula = makeKnownSpell({ name: 'Weird Spell', damage: { damage_type: 'Psychic' } });
    const noFormulaResult = await handle(makeAction({ spell: 'Weird Spell' }), wizardWith([noFormula]), campaignName, null);
    expect(noFormulaResult.type).toBe('popup');

    // Face 2: no damage key at all.
    const noDamage = makeKnownSpell({ name: 'Light', damage: undefined });
    const noDamageResult = await handle(makeAction({ spell: 'Light' }), wizardWith([noDamage]), campaignName, null);
    expect(noDamageResult.type).toBe('popup');

    // The no-data faces short-circuit BEFORE the roller AND before the EE
    // resolver (the resolver sits downstream of the formula guard).
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(postCastRiderService.getEmpoweredEvocationFeatures).not.toHaveBeenCalled();

    // Face 3: formula present but the roller fails — buildSpellDamageRoll yields
    // null and the grant popup takes over. Content (html/stamp) is #1969's;
    // this lane pins the type + the single rolled formula only.
    diceRoller.rollExpression.mockReturnValue(null);
    const failedRoll = await handle(makeAction({ spell: 'Fire Bolt' }), wizardWith([makeKnownSpell()]), campaignName, null);
    expect(failedRoll.type).toBe('popup');
    expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
  });

  it('every earlier branch owns its route — a known damaging spell cast through the wild-companion / majesty / counter / multi routes never reaches the damage roll', async () => {
    // STRENGTHENED 2026-12-25: the fixture carries a KNOWN damaging spell, so a
    // fall-through past an earlier branch would actually roll ('roll') and fail
    // this test. The old fixture (no known spells + rejecting fetch) fell through
    // to the popup anyway and passed even with every branch deleted.
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('no lookup on intercepted routes'));
    // A real return value so a fall-through produces a genuine 'roll' result —
    // an unmocked roller would return undefined and mask the fall-through as a
    // popup (the loop assertion alone would not catch it).
    diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
    const ps = wizardWith([makeKnownSpell()]); // Fire Bolt known + damaging

    const cases = [
      // multi-spell → handleMultiSpellFreeCast (#1968 owns the popup)
      makeAction({ name: 'Nature Spirit (multi)', spell: ['Fire Bolt', 'Cure Wounds'] }),
      // uses_expression route (#1970 owns counter + html)
      makeAction({ name: 'Fire Bolt Charge', spell: 'Fire Bolt', uses_expression: 'WIS modifier_min_1', usesMax: 2 }),
      // Mantle of Majesty (#1967 owns buffs/concentration) — the gate reads
      // ACTION.name, so this one is built action-shaped, not via makeAction.
      { name: 'Mantle of Majesty', automation: { type: 'free_spell', spell: 'Fire Bolt', concentration: true } },
      // CLA-388 wild companion (#1972 owns chooser/refusal; its roll pins are delegated here)
      makeAction({ name: 'Wild Companion', resourceCost: 'wild_companion', spell: 'Fire Bolt' }),
    ];

    for (const action of cases) {
      const result = await handle(action, ps, campaignName, null);
      expect(result.type, action.name).not.toBe('roll');
    }

    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(postCastRiderService.getEmpoweredEvocationFeatures).not.toHaveBeenCalled();
  });
});
