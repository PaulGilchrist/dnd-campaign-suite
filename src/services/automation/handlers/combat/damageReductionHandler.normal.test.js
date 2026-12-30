// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:24:30
// damageReductionHandler — NORMAL (flat/typed) reduction lane of the damageReduction quint.
// Lane map (handle() flow in damageReductionHandler.js):
//   - equipment gates (requiresShield / requiresShieldOrWeapon) -> damageReductionHandler.test.js
//   - zero_on_success effect (Interpose Shield)                 -> damageReductionHandler.zero-on-success.test.js
//   - 'falling' trigger gate + reaction round latch (Slow Fall) -> damageReductionHandler.slow-fall.test.js
//   - damage-reduced-to-0 redirect modal (redirect / executeRedirect / redirectSaveDc) -> damageReductionHandler.redirect.test.js
//   - redirectAttack missile-throw leg (2014 ki→ranged attack) -> damageReductionHandler.missile-throw.test.js
//   - THIS FILE: attackTriggerRefusal (unknown-trigger fail-closed, no-attack,
//     target-scope gates, no_damage_dealt zero-damage gate), matchesTrigger
//     (non-falling branches — canonical home), rollReductionExpression
//     (numeric + dice paths, loud unresolvable refusal), applyDeflectHeal/
//     logDeflectHeal (ability_use + hp_change logging), popup composition,
//     and the Dampen Elements 'resistance' halving sentinel (30-ft ally scope
//     + damaged-creature heal routing).
//     Ruling context for each pinned behavior lives inline at the test.
// Turn-based only; no game timers.

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
  resolveDiceExpression: vi.fn((expr) => expr),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  // BATCH-3 (:1110) additive: the redirectAttack missile-throw leg resolves
  // through these canonical d20/dice primitives — carried so the handler's
  // static imports bind (the leg itself is pinned in .missile-throw.test.js).
  rollD20: vi.fn(),
  rollDisadvantage: vi.fn(),
  rollExpressionDoubled: vi.fn(),
  canRollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

// fixpass#709 rider 4: the halving row's 30-foot ally scope consults the
// fleet range check. Default fail-closed (false) — the ally-in-scope tests
// arm true explicitly; the holder path never consults it (targetName ===
// playerName short-circuits the scope branch before isWithinRange).
// BATCH-3 (:1110) additive: the handler now also imports rangeValidation
// (rangePairToFeet — the redirectAttack range vocabulary), which itself
// imports isDistanceInRange from this module — carried so the transitive
// named import binds.
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
  isDistanceInRange: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './damageReductionHandler.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as logService from '../../../ui/logService.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Defensive Reaction',
    automation: {
      type: 'damage_reduction',
      ...automation,
    },
  };
}

function setupMocks() {
  automationService.evaluateAutoExpression.mockReturnValue(5);
  diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
  logService.addEntry.mockResolvedValue({});
  damageRollback.findLastAttack.mockResolvedValue({
    attackEvent: { targetName: 'TestHero' },
    targetName: 'TestHero',
    totalDamage: 10,
    damageTypes: ['Slashing'],
  });
  damageUtils.getCombatContext.mockResolvedValue({ creatures: [] });
  applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 5 });
  rangeCheck.isWithinRange.mockResolvedValue(false);
}

// ── Tests ──────────────────────────────────────────────────────

describe('damageReductionHandler - normal damage reduction', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setupMocks();
  });

  // ── Popup composition ───────────────────────────────────────

  // fixpass#880 / #50 (owner ruling — handoff :2091): the fixture trigger was
  // 'When hit by an attack' — an UNRECOGNIZED string that sailed through
  // matchesSupplementalTrigger's bare `return true` fail-open into this
  // success popup. The fail-open is retired (the unknown-trigger regression
  // tests in 'trigger matching' pin the refusal face); this composition test
  // rides a RECOGNIZED trigger.
  it('evaluates the reduction expression, composes the popup, and flags the committed use', async () => {
    automationService.evaluateAutoExpression.mockReturnValue(7);
    applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 7 });
    const ps = makePlayerStats();
    const action = makeAction({ reductionExpression: '2d6+1', trigger: 'any_damage' });

    const result = await handle(action, ps, campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain('2d6+1 = 7');
    expect(result.payload.description).toContain('Trigger: any_damage');
    expect(result.payload.automation).toBe(action.automation);
    expect(result.payload.automationType).toBe('damage_reduction');
    // Ledger #21 Design I — damage reduced + heal applied (committed use);
    // charges the reaction.
    expect(result.resolved).toBe(true);
  });

  it('omits the trigger clause when no trigger is authored', async () => {
    const action = makeAction({ reductionExpression: '1d4' });

    const result = await handle(action, makePlayerStats(), campaignName, null);

    expect(result.payload.description).not.toContain('Trigger:');
  });

  // ── rollReductionExpression ─────────────────────────────────

  describe('rollReductionExpression', () => {
    it('returns zero when no reductionExpression is provided', async () => {
      const result = await handle(makeAction({}), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Deflect roll:</b> 0');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    });

    it('uses dice expression path when evaluateAutoExpression returns non-number', async () => {
      automationService.evaluateAutoExpression.mockReturnValue('2d6');
      diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [3, 4] });
      applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 7 });

      const result = await handle(makeAction({ reductionExpression: '2d6' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('2d6 = 7');
    });

    // fixpass#709 rider 2 (OWNER RULING SESSION 25 WAVE 1): the silent
    // {total: 0} fallback pin FLIPPED to the honest loud-refusal census —
    // console.error + the W13=A refusal row (token 'automation_unresolvable'
    // REUSED, bonusAttacksHandler twin) + the refusal popup, ZERO reduction,
    // and NO false-success ability_use / hp_change rows. The old pin asserted
    // the fabricated "Deflect roll: 0" success popup — the false-claim face
    // the no-fallback law bars.
    it('refuses loudly when the expression cannot be resolved — zero reduction, no false-success rows', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      automationService.evaluateAutoExpression.mockReturnValue(null);
      diceRoller.rollExpression.mockReturnValue(null);

      const result = await handle(makeAction({ reductionExpression: '2d6+1' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('could not be resolved');
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('could not be resolved'));
      // Zero reduction: no heal write, no success rows — the ONLY logged row
      // is the fleet refusal row.
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'defensive_reaction_refused',
        reason: 'automation_unresolvable',
        characterName: 'TestHero',
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).not.toContain('ability_use');
      expect(loggedTypes).not.toContain('hp_change');
      errorSpy.mockRestore();
    });
  });

  // ── Healing seam (applyDeflectHeal / logDeflectHeal) ────────

  describe('deflect healing', () => {
    it('clamps heal to total damage and logs the hp_change entry', async () => {
      automationService.evaluateAutoExpression.mockReturnValue(15);
      applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 10 });
      const ps = makePlayerStats({ computedStats: { currentHp: 12, maxHp: 20 } });

      const result = await handle(makeAction({ reductionExpression: '2d6+1' }), ps, campaignName, null);

      // reduction 15 vs damage 10: heal clamped, damage floored at 0 (no redirect set → normal exit)
      const cs = await damageUtils.getCombatContext(campaignName);
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(cs, 'TestHero', 10, campaignName);
      expect(result.payload.description).toContain('Damage reduced to:</b> <strong>0');
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'hp_change',
        targetName: 'TestHero',
        delta: 10,
        currentHp: 12,
        maxHp: 20,
        isHealing: true,
        sourceName: 'Defensive Reaction',
        note: '2d6+1 = 15 HP from 10 damage reduced by Defensive Reaction',
      });
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: expect.stringContaining('healed for 10 HP'),
      }));
    });

    it('reports no healing needed and skips applyHealingToTarget when combat context is null', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction({ reductionExpression: '1d4' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Reduce damage by');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: expect.stringContaining('no healing needed'),
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).not.toContain('hp_change');
    });
  });

  // ── Logging ─────────────────────────────────────────────────

  describe('logging', () => {
    it('adds log entry with ability_use type', async () => {
      const action = makeAction({ reductionExpression: '2d4' });

      await handle(action, makePlayerStats(), campaignName, null);

      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Defensive Reaction',
        description: 'TestHero used Defensive Reaction to reduce damage by 2d4 = 5 (healed for 5 HP).',
      });
    });

    it('does not throw when addEntry rejects (fire-and-forget logging)', async () => {
      logService.addEntry.mockRejectedValue(new Error('log save failed'));

      const result = await handle(makeAction({ reductionExpression: '2d6' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
    });

    it('logs the defensive_reaction_refused row when the trigger does not match', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'TestHero' },
        targetName: 'TestHero',
        totalDamage: 10,
        damageTypes: ['Fire'],
      });

      await handle(makeAction({ reductionExpression: '1d4', trigger: 'bludgeoning_piercing_slashing_damage' }), makePlayerStats(), campaignName, null);

      // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
      // automationType now follows the <feature-slug>_refused law — this row is
      // named 'Defensive Reaction', so the type is defensive_reaction_refused
      // (the retired hand-rolled bucket hardcode was damage_reduction_refused).
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        characterName: 'TestHero',
        automationType: 'defensive_reaction_refused',
        reason: 'trigger_condition_not_met',
        abilityName: 'Defensive Reaction',
        description: expect.stringContaining('does not match the trigger condition'),
      }));
    });
  });

  // ── Last-attack refusal gates ───────────────────────────────

  describe('attack trigger refusal', () => {
    it('returns popup when no attackEvent in lastAttack', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: null,
        targetName: 'TestHero',
        totalDamage: 10,
      });

      const result = await handle(makeAction({ reductionExpression: '2d6' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No recent attack found');
      // S168 census (#1185 O-2 — W13=A family): the genuine no-attack-record refusal
      // keeps the fleet row + popup BY DESIGN — token 'no_recent_attack' REUSED
      // byte-exact (psionicStrike/reactionDebuff/interception attack-domain twins);
      // why = the popup copy, first letter lowercased. The refusal row is the ONLY
      // logged row: zero ability_use/hp_change writes on the refusal path.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'defensive_reaction_refused',
        reason: 'no_recent_attack',
        characterName: 'TestHero',
        abilityName: 'Defensive Reaction',
        description: 'Defensive Reaction refused: no recent attack found. Defensive Reaction can only be used after taking damage in combat. Nothing spent.',
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).toEqual(['automation']);
    });

    it('returns popup when lastAttack targetName does not match player', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'OtherPlayer' },
        targetName: 'OtherPlayer',
        totalDamage: 10,
      });

      const result = await handle(makeAction({ reductionExpression: '2d6' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('The last attack did not target you');
      // S168 census: the genuine target-scope refusal keeps the fleet row — token
      // 'not_target_of_last_attack' REUSED (this lane's interveneShield gate — the
      // exact targetName !== holder check; reactionDamageHandler/spellThief twins).
      // Holder variant why; the refusal row is the ONLY logged row.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'defensive_reaction_refused',
        reason: 'not_target_of_last_attack',
        characterName: 'TestHero',
        abilityName: 'Defensive Reaction',
        description: 'Defensive Reaction refused: the last attack did not target you. Defensive Reaction can only be used when you are the target. Nothing spent.',
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).toEqual(['automation']);
      // Rider-4 boundary (fixpass#709): the 30-foot ally scope belongs to the
      // 'resistance' halving row ONLY — a static-expression row never consults
      // the range check, so its holder-only gate is unchanged (the byte-exact
      // refusal copy above carries no 'within 30 feet' clause).
      expect(rangeCheck.isWithinRange).not.toHaveBeenCalled();
    });
  });

  // ── matchesTrigger (canonical home for non-falling branches;
  //    'falling' branch owned by damageReductionHandler.slow-fall.test.js) ──

  describe('trigger matching', () => {
    const triggerTests = [
      { name: 'bludgeoning', damageTypes: ['Bludgeoning'], trigger: 'bludgeoning_piercing_slashing_damage', expectMatch: true },
      { name: 'piercing', damageTypes: ['Piercing'], trigger: 'bludgeoning_piercing_slashing_damage', expectMatch: true },
      { name: 'slashing', damageTypes: ['Slashing'], trigger: 'bludgeoning_piercing_slashing_damage', expectMatch: true },
      { name: 'fire (no match)', damageTypes: ['Fire'], trigger: 'bludgeoning_piercing_slashing_damage', expectMatch: false },
      // totalDamage census family: the zero-damage fixtures that used to ride
      // this table ('any_damage via damageTypes' totalDamage 0, 'any_damage
      // without damage', 'zero damage vs chosen-resistance trigger') no longer
      // REACH matchesTrigger — attackTriggerRefusal's no_damage_dealt damage
      // gate refuses them first (the typed zero-damage stamp used to pass the
      // `types.length > 0 || totalDamage > 0` leg — the :602 fail-claim the
      // census disproved). Their fixed-behavior faces are pinned in the
      // 'zero-damage damage gate' describe below.
      { name: 'any_damage via totalDamage', damageTypes: [], totalDamage: 10, trigger: 'any_damage', expectMatch: true },
      { name: 'ranged weapon', damageTypes: ['Piercing'], trigger: 'ranged_weapon_attack_hit', weaponType: 'ranged', expectMatch: true },
      { name: 'melee weapon (no match)', damageTypes: ['Slashing'], trigger: 'ranged_weapon_attack_hit', weaponType: 'melee', expectMatch: false },
      // fixpass#709 rider 3 (OWNER RULING SESSION 25 WAVE 1): the Dampen
      // Elements trigger — previously NO case, so the bare `return true`
      // fail-open let ANY damage type satisfy it. The five elemental types
      // match here; the non-elemental refusal face (full disk row, refusal row
      // + zero heal) is pinned in the Dampen sentinel block below.
      { name: 'acid vs elemental trigger', damageTypes: ['Acid'], trigger: 'acid_cold_fire_lightning_thunder_damage', expectMatch: true },
      { name: 'cold vs elemental trigger', damageTypes: ['Cold'], trigger: 'acid_cold_fire_lightning_thunder_damage', expectMatch: true },
      { name: 'fire vs elemental trigger', damageTypes: ['Fire'], trigger: 'acid_cold_fire_lightning_thunder_damage', expectMatch: true },
      { name: 'lightning vs elemental trigger', damageTypes: ['Lightning'], trigger: 'acid_cold_fire_lightning_thunder_damage', expectMatch: true },
      { name: 'thunder vs elemental trigger', damageTypes: ['Thunder'], trigger: 'acid_cold_fire_lightning_thunder_damage', expectMatch: true },
      // B2-2 (owner ruling 2026-12-20 BATCH 2): the three case-less triggers
      // that used to fall through to the `return true` fail-open now have
      // their own cases — each pin proves the fail-open closed on the
      // verifiable half (the nonmagical / chosen-type halves are owned by the
      // lanes that hold the data; see the matchesTrigger comments).
      { name: 'bludgeoning vs nonmagical B/P/S trigger', damageTypes: ['Bludgeoning'], trigger: 'nonmagical_bludgeoning_piercing_slashing', expectMatch: true },
      { name: 'fire (no match) vs nonmagical B/P/S trigger', damageTypes: ['Fire'], trigger: 'nonmagical_bludgeoning_piercing_slashing', expectMatch: false },
      { name: 'damage taken vs chosen-resistance trigger', damageTypes: ['Fire'], totalDamage: 10, trigger: 'damage_taken_of_chosen_resistance_type', expectMatch: true },
      { name: 'attack roll vs ally-hit trigger', damageTypes: ['Slashing'], trigger: 'creature_hits_ally_within_5ft', rollType: 'attack', expectMatch: true },
      { name: 'save record (no match) vs ally-hit trigger', damageTypes: ['Slashing'], trigger: 'creature_hits_ally_within_5ft', expectMatch: false },
    ];

    for (const tt of triggerTests) {
      it(`matches ${tt.name}`, async () => {
        damageRollback.findLastAttack.mockResolvedValue({
          attackEvent: { targetName: 'TestHero', ...(tt.weaponType ? { weaponType: tt.weaponType } : {}), ...(tt.rollType ? { rollType: tt.rollType } : {}) },
          targetName: 'TestHero',
          totalDamage: tt.totalDamage ?? 10,
          damageTypes: tt.damageTypes,
        });

        const result = await handle(makeAction({ reductionExpression: '1d4', trigger: tt.trigger }), makePlayerStats(), campaignName, null);

        if (tt.expectMatch) {
          expect(result.payload.description).toContain('Reduce damage by');
        } else {
          expect(result.payload.description).toContain('does not match the trigger condition');
        }
      });
    }

    // fixpass#880 / #50 (owner ruling — handoff :2091): the bare `return true`
    // fail-open tail of matchesSupplementalTrigger is RETIRED — an
    // unrecognized trigger string is a DATA DEFECT that must refuse loudly
    // (validate-first + console.error + the minted 'unknown_trigger' refusal
    // row + popup), never match. The old pin (trigger 'When hit by an attack'
    // → success popup, the fixture flipped above) asserted the fail-open.
    it('refuses an unrecognized trigger string loudly — fail-closed, zero writes (#50)', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction({ reductionExpression: '1d4', trigger: 'When hit by an attack' }), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('its trigger "When hit by an attack" is not recognized');
      expect(result.payload.description).toContain('Nothing spent.');
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('unrecognized trigger "When hit by an attack"'));
      // The fleet refusal row — the minted 'unknown_trigger' token (the
      // data-defect face is NOT 'trigger_condition_not_met', which describes a
      // recognized trigger that honestly did not match). The refusal row is
      // the ONLY logged row: zero ability_use/hp_change writes, no heal.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'defensive_reaction_refused',
        reason: 'unknown_trigger',
        characterName: 'TestHero',
        abilityName: 'Defensive Reaction',
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).toEqual(['automation']);
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('refuses the data-defect face before the situational gates — validate-first even with no attack record (#50)', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: null,
        targetName: 'TestHero',
        totalDamage: 0,
      });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction({ reductionExpression: '1d4', trigger: 'made_up_trigger' }), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('its trigger "made_up_trigger" is not recognized');
      expect(result.payload.description).not.toContain('No recent attack');
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('made_up_trigger'));
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  // ── Zero-damage damage gate (totalDamage census family — no_damage_dealt) ──

  // attackTriggerRefusal's damage gate: findLastAttack ALWAYS returns
  // totalDamage as a number, and 0 is engine-produced, not corrupt-only — a
  // zero-damage hit (immunity / Hand-of-Ultimate-Mercy clamp-to-0 / full
  // Arcane-Ward absorption stamps actualDamage 0 with damageTypes stamped
  // unconditionally) or a miss record (hit:false, no damage fields). The typed
  // trigger arms used to pass a typed zero-damage stamp (damageTypes
  // membership; 'any_damage' / chosen-resistance check `types.length > 0 ||
  // totalDamage > 0`), and 'creature_hits_ally_within_5ft' keys on rollType
  // only — a miss record passed. The fabricated 0 ran rollReductionExpression
  // anyway, then either FIRED the redirect flow (Focus/Ki spend + redirect
  // damage rolled at another creature for a 0-damage attack) or logged
  // "reduce damage by X" + the resolved:true charge. Fixed behavior: loud
  // refusal + ZERO writes + NO charge — and the gate sits INSIDE
  // attackTriggerRefusal, BEFORE gateFallingReaction's round-latch stamp
  // (the falling row below pins the load-bearing placement).
  describe('zero-damage damage gate (no_damage_dealt)', () => {
    const ZERO_DAMAGE_POPUP = 'The last attack dealt no damage. Defensive Reaction can only be used when the attack deals damage.';

    it.each([
      {
        label: 'typed zero-damage stamp (immunity-absorbed hit) vs any_damage',
        record: {
          attackEvent: { targetName: 'TestHero', attackerName: 'Goblin', rollType: 'attack', hit: true },
          targetName: 'TestHero',
          totalDamage: 0,
          primaryDamage: 0,
          secondaryDamage: 0,
          damageTypes: ['Fire'],
        },
        automation: { reductionExpression: '1d4', trigger: 'any_damage' },
      },
      {
        label: 'miss record (hit:false, no damage fields) vs creature_hits_ally_within_5ft',
        record: {
          attackEvent: { targetName: 'TestHero', attackerName: 'Goblin', rollType: 'attack', hit: false },
          targetName: 'TestHero',
          totalDamage: 0,
          damageTypes: [],
        },
        automation: { reductionExpression: '1d4', trigger: 'creature_hits_ally_within_5ft' },
      },
      {
        label: 'zero-damage falling record vs falling (latch must stay unstamped)',
        record: {
          attackEvent: { targetName: 'TestHero', trigger: 'falling' },
          trigger: 'falling',
          targetName: 'TestHero',
          totalDamage: 0,
          damageTypes: ['bludgeoning'],
        },
        automation: { reductionExpression: '2d6', trigger: 'falling' },
      },
    ])('refuses a $label — refusal face, zero writes, no charge', async ({ record, automation }) => {
      damageRollback.findLastAttack.mockResolvedValue(record);

      const result = await handle(makeAction(automation), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe(ZERO_DAMAGE_POPUP);
      // No reaction charge: the committed-use face (resolved:true) is reserved
      // for a real reduction.
      expect(result.resolved).toBeUndefined();
      // ZERO writes: no heal, no reduction roll (the fabricated 0 used to
      // consume both), no latch read or stamp (the gate precedes
      // gateFallingReaction), and the single log row is the fleet refusal —
      // token + why byte-exact (the file's charAt-lowercase idiom); no
      // ability_use/hp_change rows ride.
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(runtimeState.getRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'defensive_reaction_refused',
        reason: 'no_damage_dealt',
        characterName: 'TestHero',
        abilityName: 'Defensive Reaction',
        description: 'Defensive Reaction refused: the last attack dealt no damage. Defensive Reaction can only be used when the attack deals damage. Nothing spent.',
      }));
      const loggedTypes = logService.addEntry.mock.calls.map(c => c[1].type);
      expect(loggedTypes).toEqual(['automation']);
    });

    // A genuine positive-damage event STILL resolves past the gate — the
    // surviving trigger-table rows ('any_damage via totalDamage', 'damage
    // taken vs chosen-resistance trigger') pin the matchesTrigger legs; this
    // pin proves the gate's pass-through leg end to end (reduce + heal +
    // committed-use charge).
    it('still resolves a genuine positive-damage record past the gate', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'TestHero', attackerName: 'Goblin', rollType: 'attack', hit: true },
        targetName: 'TestHero',
        totalDamage: 10,
        primaryDamage: 10,
        secondaryDamage: 0,
        damageTypes: ['Slashing'],
      });

      const result = await handle(makeAction({ reductionExpression: '1d4', trigger: 'any_damage' }), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('Reduce damage by');
      expect(result.resolved).toBe(true);
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalled();
    });
  });

  // ── fixpass#709 (OWNER RULING SESSION 25 WAVE 1 — Dampen Elements
  //    "resistance" disposition): the halving sentinel, the 30-foot ally
  //    scope, and the damaged-creature heal routing. The disk row is
  //    READ-ONLY (classes.json:3005) — the ruling is code-side. ──────────

  describe('Dampen Elements resistance-halving sentinel', () => {
    // The full disk row shape (5e Cleric/Nature, level 6).
    function makeHalvingAction() {
      return {
        name: 'Dampen Elements',
        automation: {
          type: 'damage_reduction',
          reductionExpression: 'resistance',
          trigger: 'acid_cold_fire_lightning_thunder_damage',
          reaction: true,
          redirect: false,
          casting_time: '1 reaction',
        },
      };
    }

    function armElementalHit(targetName = 'TestHero', totalDamage = 14) {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName, attackerName: 'Goblin' },
        targetName,
        totalDamage,
        primaryDamage: totalDamage,
        secondaryDamage: 0,
        damageTypes: ['Fire'],
        primaryDamageType: 'Fire',
      });
    }

    // fixpass#709 rider 1 + the floor parity: an ODD triggering total is the
    // discriminating input — Math.floor(15/2) = 7, while round/ceil would give
    // 8 (applyDamage.js:55 canonical resistance math).
    it('halves the triggering damage, rounding DOWN, via the canonical resistance math — never the expression evaluator (rider 1)', async () => {
      armElementalHit('TestHero', 15);
      applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 7 });

      const result = await handle(makeHalvingAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('resistance = 7');
      // The sentinel never reaches the token vocabulary — that was the live
      // defect (evaluateAutoExpression('resistance') no-matched → the silent
      // {total: 0} fallback).
      expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      // Rules-equivalent retroactive resistance: the reduction (7 of 15) is
      // healed back to the damaged creature.
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'TestHero', 7, campaignName);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        description: 'TestHero used Dampen Elements to reduce damage by resistance = 7 (healed for 7 HP).',
      }));
    });

    it('refuses a non-elemental damage type on the full disk row — the trigger case closes the fail-open (rider 3)', async () => {
      damageRollback.findLastAttack.mockResolvedValue({
        attackEvent: { targetName: 'TestHero', attackerName: 'Goblin' },
        targetName: 'TestHero',
        totalDamage: 14,
        damageTypes: ['Slashing'],
      });

      const result = await handle(makeHalvingAction(), makePlayerStats(), campaignName, null);

      expect(result.payload.description).toContain('does not match the trigger condition');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      // W13=A conversion (same batch): <feature-slug>_refused law — this row is
      // named 'Dampen Elements' → dampen_elements_refused (the retired bucket
      // hardcode was damage_reduction_refused).
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'dampen_elements_refused',
        reason: 'trigger_condition_not_met',
      }));
    });

    it('passes an in-scope ally within 30 feet and heals the DAMAGED creature from the ally\'s own combat row, never the holder frame (rider 4)', async () => {
      armElementalHit('AllyPerson', 14);
      rangeCheck.isWithinRange.mockResolvedValue(true);
      applyHealing.applyHealingToTarget.mockResolvedValue({ actualHeal: 7 });
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [{ name: 'AllyPerson', type: 'player', currentHp: 20, maxHp: 30 }],
      });
      // Holder-frame trap: if the ally's HP were ever fabricated from the
      // holder's stats frame, the hp_change row would read 12/20 instead of
      // the ally's own combat-summary row.
      const ps = makePlayerStats({ computedStats: { currentHp: 12, maxHp: 20 } });

      const result = await handle(makeHalvingAction(), ps, campaignName, null);

      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('TestHero', 'AllyPerson', 30);
      expect(result.payload.description).toContain('resistance = 7');
      expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'AllyPerson', 7, campaignName);
      // The hp_change row names the healed ally and echoes the ALLY's own row
      // (never-fabricate law — the ally's HP is not derivable from the holder).
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'hp_change',
        targetName: 'AllyPerson',
        delta: 7,
        currentHp: 20,
        maxHp: 30,
      }));
    });

    it('refuses an ally beyond 30 feet with the feature-text scope copy (rider 4)', async () => {
      armElementalHit('AllyPerson', 14);
      rangeCheck.isWithinRange.mockResolvedValue(false);

      const result = await handle(makeHalvingAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('did not target you or a creature within 30 feet');
      expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
      // S168 census: the halving variant's refusal row — token 'not_target_of_last_attack'
      // REUSED; the why carries the 30-ft ally clause (the book scope), and the
      // feature slug law gives dampen_elements_refused for this named row.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'dampen_elements_refused',
        reason: 'not_target_of_last_attack',
        characterName: 'TestHero',
        abilityName: 'Dampen Elements',
        description: 'Dampen Elements refused: the last attack did not target you or a creature within 30 feet of you. Dampen Elements can only be used when you or a creature within 30 feet of you takes the triggering damage. Nothing spent.',
      }));
    });
  });
});
