// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  helpers.js BASE lane — shared direct-unit residuals only.         */
/*                                                                    */
/*  OWNERSHIP (2026-12-12 pass):                                      */
/*   applyHexEffects (helpers.js:20-87) — THIS lane (H1+H2), delegated */
/*     verbatim by spellCastService.hexEffects.test.js:11 ('helpers.   */
/*     test.js owns applyHexEffects DIRECT unit bytes') and :352      */
/*     ('rounds byte itself owned by helpers.test.js'). Hub-routed     */
/*     store bytes + CLA-107 chooser gate: hexEffects lane; Hex cast   */
/*     LOG shape: execution-early-resolutions.test.js (helper mocked   */
/*     there — this file is the only DIRECT importer).                */
/*   triggerArcaneWard (helpers.js:89-114) — THIS lane keeps ONLY what */
/*     the cast seam (spellCastService.featureTriggers.test.js) cannot */
/*     reach: :91-94 passives-missing DIRECT throw + exact message     */
/*     (seam T6b sees it only hub-swallowed), :95 SECOND passive arm   */
/*     (raw passive_rule form — the seam's collector passive is the    */
/*     normalized type 'arcane_ward'), :103 slotLevel fallback to the  */
/*     disk row. The seam owns: happy-path exact 5-tuple both rulesets */
/*     (T1), school/slot-less-cantrip/passive-mismatch near-misses on  */
/*     the REAL usesSpellSlot (T2), rejection swallow (T6a — dropped   */
/*     from this file as a duplicate), hub catch census (T6b).         */
/*   refundSpellBreakerSlot / triggerDispelMagic / applyPowerWord* /   */
/*   triggerExpertDivination / applyRegenerateSpell / missile lanes:   */
/*   helpers-spellBreaker / -dispelMagic / -powerWordHeal /            */
/*   -powerWordKill / -expertDivination / -regenerate / -magicMissile  */
/*   + helpers.sp075-magicMissile-upcast .test.js — NOT here.          */
/*                                                                    */
/*  MOCKS (12): every vi.mock maps to a helpers.js import whose graph  */
/*  must not load (runtime store, barrels, combat, dice). The pure     */
/*  zero-import leaves stay REAL on purpose: durationLadder            */
/*  (sweepClassForRounds DERIVES the 'rest' marker under test),        */
/*  spellUtils (usesSpellSlot — unmocked 2026-12-12: deterministic     */
/*  pure predicate, mocking it was over-mocking), targetEffectsBucket  */
/*  (writes through the mocked store; its deleteRuntimeKey import is   */
/*  carried by the mock factory for fidelity), spellDamageUtils.       */
/*                                                                    */
/*  FIXTURES: REAL disk rows, existence-censused at load — Hex 2024    */
/*  ('Concentration, up to 1 hour', concentration:true, 2024-only),    */
/*  Fireball 2024 (guard row), Arcane Lock 5e lv2 Abjuration, Aid 2024 */
/*  lv2 Abjuration (slot-fallback row). Lowercase 'hex'/'HEX' rows in  */
/*  H2 are synthetic case-trail probes for the :21 exact ===, not disk. */
/*                                                                    */
/*  DURATION LAW pin (H1): Hex 'up to 1 hour' stores FINITE rounds:600 */
/*  + until:'rest' DERIVED via the real sweepClassForRounds (1 round = */
/*  6 s; AGENTS.md Duration policy — hour-scale clocks drain at rest   */
/*  seams, never at an initiative roll). Queue drain/maturity          */
/*  SEMANTICS are owned by expirationQueue.test.js (maturity truth     */
/*  table + class×seam matrix incl. sweepClassForRounds(600)==='rest') */
/*  and concentrationBackstopDrainMatrix.test.js (per-family 600/rest  */
/*  drain on the real consumer) — the 2026-12-12 pass dropped this     */
/*  file's hand-rebuilt drain-matrix duplicate; H1 pins the PRODUCER   */
/*  bytes the sweeps claim.                                            */
/*                                                                    */
/*  KILL-MATRIX (declared analytically): 'always-add-save-te' killed   */
/*  by H1 arm-1 exact 1-set; 'push-not-replace' + 'stale-ability-      */
/*  survives' killed by arm-2 positional/bystander equality;           */
/*  'in-place mutation of the store read' killed by arm-2 SAME-        */
/*  REFERENCE seed purity; 'name-lowercase-accepts' killed by H2 case  */
/*  trail; ':25 ||[] fallback dropped' killed by arm-1 undefined seed; */
/*  'passives === undefined only' killed by A1 null row; 'no-?. crash' */
/*  killed by A1 exact message; ':95 second passive arm dropped'       */
/*  killed by r1 raw-form dispatch; ':103 fallback dropped' killed by  */
/*  r2 disk-level byte.                                                */
/*                                                                    */
/*  Old->new map: 6 tests -> 4. Dropped: Hex rest-class drain matrix   */
/*  (redundant — see DURATION LAW above) and the rejection-swallow     */
/*  duplicate (featureTriggers T6a owns it at the seam, stronger).     */
/*  A1 trimmed to 2 rows; A3 r2 (usesSpellSlot false) folded out —     */
/*  seam T2-r2 owns it on the REAL predicate. Campaign lockdown:       */
/*  test-campaign.                                                     */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cloneDeep } from 'lodash';
import spells2024 from '../../../../../../public/data/2024/spells.json';
import spells5e from '../../../../../../public/data/spells.json';

const HEX_DISK = spells2024.find(s => s.name === 'Hex');
if (!HEX_DISK) throw new Error('disk census: Hex row missing from public/data/2024/spells.json');
const FIREBALL24 = spells2024.find(s => s.name === 'Fireball');
if (!FIREBALL24) throw new Error('disk census: Fireball row missing from public/data/2024/spells.json');
const ARCANE_LOCK5E = spells5e.find(s => s.name === 'Arcane Lock');
if (!ARCANE_LOCK5E || ARCANE_LOCK5E.level !== 2) throw new Error('disk census: Arcane Lock lv2 missing from public/data/spells.json');
const AID24 = spells2024.find(s => s.name === 'Aid');
if (!AID24 || AID24.level !== 2) throw new Error('disk census: Aid lv2 missing from public/data/2024/spells.json');

/* ------------------------------------------------------------------ */
/*  Mocks — helpers.js import graph isolation (census in header).     */
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  // Carried for module fidelity: targetEffectsBucket.js (REAL here) imports it.
  deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));
vi.mock('../../../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));
vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));
vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));
vi.mock('../../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));
vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
  applyHealingRerollOnes: vi.fn(),
}));
vi.mock('../../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));
vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

import {
  applyHexEffects,
  triggerArcaneWard,
} from './helpers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../effects/expirations.js';
import { onAbjurationSpellCast } from '../../../../automation/handlers/class-wizard/arcaneWardHandler.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'TestWizard';

function makePlayerStats(passives = []) {
  return {
    name: CASTER,
    level: 10,
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    automation: { passives },
  };
}

describe('helpers.js BASE lane', () => {
  let consoleError;
  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /* H1 — DIRECT unit census (delegated verbatim by hexEffects:11/:352). */
  /* Two arms, full-set equality on BOTH the stored tes and the merged   */
  /* expiry object. Arm 1 seeds the store UNDEFINED (kills the :25        */
  /* '|| []' fallback byte); arm 2 seeds stale legs + a bystander by SAME */
  /* REFERENCE, so the purity assertion kills any in-place mutation of    */
  /* the store read and pins in-place positional replacement + the        */
  /* target/source triple match (:30/:50). No weak matchers.             */
  it('Hex direct unit: both Eldritch arms write exact full-set tes stamps and arm ONE merged remove_target_effect clock with rounds:600 + until:rest (finite hour-scale rest-class per the 2026-11-29 OWNER duration law); stale legs replaced in place, bystanders preserved positionally, store seed and inputs never mutated', () => {
    const bystander = { target: 'Goblin', effect: 'sanctuary', source: 'Cleric One' };
    const arms = [
      {
        label: 'base Hex, undefined store (kills :25 ||[] fallback)',
        passives: [],
        seed: undefined,
        expectedStored: [
          { target: 'Goblin', effect: 'hex_ability_check_disadvantage', source: CASTER, ability: 'DEX', duration: 'hex_duration' },
        ],
        expectedExpiry: [{ type: 'remove_target_effect', effectKey: 'hex_ability_check_disadvantage', source: CASTER, target: 'Goblin' }],
      },
      {
        label: 'Eldritch Hex, stale legs + bystander (in-place replace)',
        passives: [{ name: 'Eldritch Hex', type: 'conditional_disadvantage' }],
        seed: [
          { target: 'Goblin', effect: 'hex_ability_check_disadvantage', source: CASTER, ability: 'STR', duration: 'stale' },
          bystander,
          { target: 'Goblin', effect: 'hex_save_disadvantage', source: CASTER, ability: 'STR', duration: 'stale' },
        ],
        expectedStored: [
          { target: 'Goblin', effect: 'hex_ability_check_disadvantage', source: CASTER, ability: 'DEX', duration: 'hex_duration' },
          bystander,
          { target: 'Goblin', effect: 'hex_save_disadvantage', source: CASTER, ability: 'DEX', duration: 'hex_duration' },
        ],
        expectedExpiry: [
          { type: 'remove_target_effect', effectKey: 'hex_ability_check_disadvantage', source: CASTER, target: 'Goblin' },
          { type: 'remove_target_effect', effectKey: 'hex_save_disadvantage', source: CASTER, target: 'Goblin' },
        ],
      },
    ];

    for (const { label, passives, seed, expectedStored, expectedExpiry } of arms) {
      vi.mocked(setRuntimeValue).mockClear();
      vi.mocked(addExpiration).mockClear();
      vi.mocked(getRuntimeValue).mockClear();
      const seedCopy = cloneDeep(seed);
      // SAME reference per call: the helper must copy before replacing legs,
      // so an in-place-mutation mutant fails the seed-purity assert below.
      getRuntimeValue.mockImplementation(() => seed);
      const playerStats = makePlayerStats(passives);
      const spell = cloneDeep(HEX_DISK);

      applyHexEffects(spell, playerStats, CAMPAIGN, 'Goblin', 'DEX');

      // Exact write tuple through the REAL targetEffectsBucket (4 args,
      // campaign present) vs the store read (:25, 2 args — no campaign).
      expect(setRuntimeValue.mock.calls, label).toEqual([
        ['campaign', 'targetEffects', expectedStored, CAMPAIGN],
      ]);
      // OWNER DURATION LAW pin: 'Concentration, up to 1 hour' => FINITE
      // rounds:600 at 1 round = 6 s + the sweep class DERIVED by the real
      // sweepClassForRounds (600 => 'rest'; hour-scale clocks drain at rest
      // seams, NEVER at an initiative roll). Concentration stays
      // concentration — this clock is the auto-success backstop.
      expect(addExpiration.mock.calls, label).toEqual([
        [{ attackerName: CASTER, targetName: 'Goblin', effects: expectedExpiry, campaignName: CAMPAIGN, rounds: 600, until: 'rest' }],
      ]);
      // Inputs pristine: the store read is copied (:26), never mutated.
      if (seed !== undefined) expect(seed, label).toEqual(seedCopy);
      expect(playerStats.automation.passives, label).toEqual(passives);
      expect(consoleError, label).not.toHaveBeenCalled();
    }
  });

  /* H2 — guard table (:21 name gate incl. case trail on the exact ===,   */
  /* :23 arg guards). Zero store read, zero write, zero clock, console    */
  /* untouched. Falsy coverage: null + '' per guarded arg.                */
  it('Hex guards short-circuit before any store read: non-Hex disk row, lowercase/uppercase near-bytes, null/empty target, null/empty ability — zero reads, writes, clocks, console output', () => {
    const rows = [
      { label: 'non-Hex (2024 disk Fireball)', spell: FIREBALL24, target: 'Goblin', ability: 'DEX' },
      { label: 'lowercase near-byte', spell: { name: 'hex' }, target: 'Goblin', ability: 'DEX' },
      { label: 'uppercase near-byte', spell: { name: 'HEX' }, target: 'Goblin', ability: 'DEX' },
      { label: 'target null', spell: HEX_DISK, target: null, ability: 'DEX' },
      { label: 'target empty string', spell: HEX_DISK, target: '', ability: 'DEX' },
      { label: 'ability null', spell: HEX_DISK, target: 'Goblin', ability: null },
      { label: 'ability empty string', spell: HEX_DISK, target: 'Goblin', ability: '' },
    ];
    for (const { label, spell, target, ability } of rows) {
      const snap = cloneDeep({ spell, target, ability });
      applyHexEffects(spell, makePlayerStats(), CAMPAIGN, target, ability);
      expect(getRuntimeValue, label).not.toHaveBeenCalled();
      expect(setRuntimeValue, label).not.toHaveBeenCalled();
      expect(addExpiration, label).not.toHaveBeenCalled();
      expect(consoleError, label).not.toHaveBeenCalled();
      expect({ spell, target, ability }, label).toEqual(snap);
      vi.mocked(getRuntimeValue).mockClear();
    }
  });

  /* A1 — passives-missing DIRECT throw (:91-94): the seam (featureTriggers  */
  /* T6b) only sees it hub-swallowed; this pins the exact reject message and */
  /* the console byte, and that the throw precedes any dispatch. Two rows:  */
  /* automation absent (kills a no-?. crash mutant via the exact message)   */
  /* and passives:null (kills a === undefined-only mutant).                 */
  it('triggerArcaneWard throws the exact passives-required byte and console.errors once when automation is absent or passives:null — before any dispatch', async () => {
    const rows = [
      { label: 'automation absent', stats: { ...makePlayerStats(), automation: undefined } },
      { label: 'passives null', stats: makePlayerStats(null) },
    ];
    for (const { label, stats } of rows) {
      await expect(
        triggerArcaneWard(ARCANE_LOCK5E, { slotLevel: 2 }, stats, CAMPAIGN),
        label,
      ).rejects.toThrow('playerStats.automation.passives is required for Arcane Ward');
      expect(consoleError.mock.calls.map(c => c[0]), label).toEqual([
        '[spellCast] triggerArcaneWard: playerStats.automation.passives is missing',
      ]);
      expect(onAbjurationSpellCast, label).not.toHaveBeenCalled();
      consoleError.mockClear();
    }
  });

  /* A3 — the two direct arms the cast seam does NOT reach: the :95 SECOND  */
  /* passive arm (raw passive_rule form — the seam's collector passive is    */
  /* the normalized type 'arcane_ward') and the :103 slotLevel fallback to   */
  /* the disk row (metaCtx {} — the REAL usesSpellSlot falls through to      */
  /* spell.level). Exact 5-tuple each time it fires.                         */
  it('triggerArcaneWard direct arms: raw passive_rule arcane_ward row fires once with the exact 5-tuple (5e Arcane Lock), and a slot-less metaCtx falls back to the 2024 disk Aid lv2 byte', async () => {
    // r1 — passive_rule raw positive arm, explicit slotLevel.
    const stats1 = makePlayerStats([{ type: 'passive_rule', effect: 'arcane_ward' }]);
    await triggerArcaneWard(ARCANE_LOCK5E, { slotLevel: 2 }, stats1, CAMPAIGN);
    expect(onAbjurationSpellCast.mock.calls).toEqual([
      [{ name: 'Arcane Ward', automation: { type: 'arcane_ward' } }, stats1, 'Arcane Lock', 2, CAMPAIGN],
    ]);
    expect(consoleError).not.toHaveBeenCalled();

    // r2 — :103 fallback: metaCtx {} -> disk level 2 (Aid, 2024 Abjuration).
    vi.clearAllMocks();
    const stats2 = makePlayerStats([{ type: 'arcane_ward' }]);
    await triggerArcaneWard(AID24, {}, stats2, CAMPAIGN);
    expect(onAbjurationSpellCast.mock.calls).toEqual([
      [{ name: 'Arcane Ward', automation: { type: 'arcane_ward' } }, stats2, 'Aid', 2, CAMPAIGN],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });
});