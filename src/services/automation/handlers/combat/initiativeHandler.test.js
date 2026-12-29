// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:10:21
// Deterministic unit lane for initiativeHandler.handle — the MANUAL initiative_action
// execution lane (routed via automation/index.js). All collaborators are mocked at
// module boundaries; pins the four effectHandlers contracts (classes.json-backed:
// bonus_initiative_allies, wild_shape_regen_on_initiative,
// regain_bardic_inspiration_on_initiative, regain_focus_points_and_heal) plus the
// unknown-effect fallback. The passive sheet-roll lane lives in useInitiativeEffects.*
// tests and the info-envelope lane in automationInfoBuilder/initiative.test.js —
// distinct seams, no overlap (docs/automations-manifest.json).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ───────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

// refusalLog.js and creaturePresence.js are deliberately NOT mocked:
// logFeatureRefusal runs for real into the mocked addEntry (pins the full
// refusal-row chain), and clearInitiativeArrival is a pure key-delete on the
// creature row — both cheap and side-effect-free at this seam.

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './initiativeHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as healingRoll from '../../common/healingRoll.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logService from '../../../ui/logService.js';
import storage from '../../../ui/storage.js';

// ── Helpers ─────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Bard',
    proficiency: 2,
    level: 3,
    hitPoints: 40,
    class: {
      name: 'Bard',
      class_levels: [
        { level: 1, bardic_die: 6 },
        { level: 2, bardic_die: 6 },
        { level: 3, bardic_die: 8 },
      ],
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Tandem Footwork',
    description: 'You and allies gain bonus to initiative.',
    automation: {
      type: 'initiative',
      effect: '',
      ...automation,
    },
  };
}

function makeCombatSummary(creatures = []) {
  return { round: 1, creatures };
}

function setupRuntimeMocks(mocks) {
  useRuntimeState.getRuntimeValue.mockImplementation((player, prop, camp) => {
    const key = `${player}:${prop}:${camp}`;
    if (key in mocks) {
      return mocks[key];
    }
    return undefined;
  });
}

function getSavedCombatSummary() {
  const call = storage.set.mock.calls.find(
    (c) => c[0] === 'combatSummary'
  );
  return call ? call[1] : null;
}

// ── Tests ───────────────────────────────────────────────────────

describe('initiativeHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupRuntimeMocks({});
    diceRoller.rollExpression.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(null);
  });

  describe('effect: bonus_initiative_allies', () => {
    it('refuses with a popup when the player is incapacitated — nothing spent, nothing logged', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': ['incapacitated'],
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('cannot be used while Incapacitated');
      expect(result.payload.name).toBe(action.name);
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('refuses with a popup + one refused-log row when no Bardic Inspiration uses remain', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 0,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('no uses remaining');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // W13=G12c promotion (G11-a list): the zero-uses refusal logs exactly one
      // '<feature-slug>_refused' row (via the real refusalLog helper) before the popup.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'tandem_footwork_refused',
        reason: 'no_bardic_inspiration_uses',
        description: 'Tandem Footwork refused: no uses of Bardic Inspiration remaining. Nothing spent.',
      }));
    });

    // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): a non-numeric
    // bardicInspirationUses bucket coerces to NaN through Number(), and
    // `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the gate and the
    // spend wrote NaN−1. The guard refuses with the gate's own popup: loud
    // console.error, ZERO writes, NO refusal-log row (a corrupt store is NOT a
    // uses-exhausted row — contrast the exhaustion test above, which logs one).
    // Finiteness, not typeof.
    // Two faces cover the whole guard: a NaN coercion ('abc') and a non-NaN
    // non-finite (Infinity) — both fail Number.isFinite on the same branch.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when bardicInspirationUses is %s', async (_label, uses) => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': uses,
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Tandem Footwork',
            automationType: 'initiative',
            description: 'Tandem Footwork requires a use of Bardic Inspiration, but you have no uses remaining.',
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Refusing Bardic Inspiration spend — stored bardicInspirationUses is not a finite number:',
          'Bard',
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string uses bucket still spends exactly 1', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': '3',
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });

      const result = await handle(action, ps, campaignName, null);

      // '3' coerces finite → spends down to 2 (guard checks finiteness, not typeof).
      expect(result.payload.type).toBe('initiative_buff');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard', 'bardicInspirationUses', 2, campaignName,
      );
    });

    // NaN-GATE family PART 2(3): the tandem-footwork ungated write (the else
    // branch — allies WITHOUT a rolled initiative). A corrupt tandemFootworkBonus
    // coerces to NaN and `NaN + bonusValue` RETURNS NaN into the store — this
    // write has NO gate of its own. The guard skips the corrupt ally (loud
    // console.error, zero writes for it); the finite BI spend still lands.
    // Two faces cover the guard branch: NaN coercion and non-NaN non-finite.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('skips the corrupt ally with zero writes when tandemFootworkBonus is %s', async (_label, bonus) => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
        'Ally1:tandemFootworkBonus:TestCampaign': bonus,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [10] });
      damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Ally1', type: 'player', initiative: '' },
      ]));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handle(action, ps, campaignName, null);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Refusing tandem-footwork bonus write — stored tandemFootworkBonus is not a finite number:',
          'Ally1',
        );
        // The corrupt ally's bonus write is skipped; only the finite BI spend lands.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
          'Ally1', 'tandemFootworkBonus', expect.anything(), campaignName,
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // NaN-GATE family PART 2(3) (log-accuracy dispatch 2026-12-16): the
    // initiative-number branch's Number(creature.initiative) coercion — a
    // corrupt stored initiative on a player row coerces to NaN, and
    // String(NaN + bonusValue) would STAMP "NaN" prose into the persisted
    // combatSummary (the initiative-tracker ordering face). The guard skips
    // the corrupt ally (loud console.error, ZERO writes for it, no affected
    // stamp) — the same shape as the tandem-footwork guard above; the finite
    // ally still gets the bonus. The '' → null default leg takes the else
    // branch, so non-finite here can ONLY be a corrupt stored initiative.
    // Finiteness, not typeof.
    // Two faces cover the guard branch: NaN coercion and non-NaN non-finite.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('skips the corrupt ally with zero writes when the stored initiative is %s', async (_label, initiative) => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [10] });
      damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Ally1', type: 'player', initiative },
        { name: 'Ally2', type: 'player', initiative: '12' },
      ]));
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handle(action, ps, campaignName, null);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Skipping initiative bonus — stored initiative is not a finite number:',
          'Ally1', initiative,
        );
        const saved = getSavedCombatSummary();
        const ally1 = saved.creatures.find((c) => c.name === 'Ally1');
        const ally2 = saved.creatures.find((c) => c.name === 'Ally2');
        // The corrupt ally keeps its stored value verbatim (no "NaN" stamp,
        // no bonus); the finite ally still gets +10.
        expect(ally1.initiative).toBe(initiative);
        expect(ally2.initiative).toBe('22');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
          'Ally1', 'tandemFootworkBonus', expect.anything(), campaignName,
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Accumulation covers both coercion faces in one run: a numeric-string
    // bucket ('3' → 8, guard checks finiteness, not typeof) and an absent
    // bucket (Ally4 → defaults to 0 → 5).
    it('accumulates tandemFootworkBonus for allies who have not rolled (string bucket coerces, absent defaults to 0)', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
        'Ally2:tandemFootworkBonus:TestCampaign': '3',
        // Ally4 has no runtime bonus → defaults to 0
      });
      diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5] });
      damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Ally2', type: 'player', initiative: '' },
        { name: 'Ally4', type: 'player', initiative: '' },
      ]));

      await handle(action, ps, campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Ally2',
        'tandemFootworkBonus',
        8,
        campaignName,
      );
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Ally4',
        'tandemFootworkBonus',
        5,
        campaignName,
      );
    });

    // B7-B #23 context: the roll resolves before the spend, so a null combat
    // context still spends and persists nothing beyond the BI write.
    it('spends one use and returns the initiative_buff popup; a null combat context persists nothing', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 8, rolls: [8] });

      const result = await handle(action, ps, campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'bardicInspirationUses',
        1,
        campaignName,
      );
      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('initiative_buff');
      expect(result.payload.formula).toBe('1d8');
      expect(result.payload.rolls).toEqual([8]);
      expect(result.payload.description).toContain('+8 to Initiative');
      expect(result.payload.automationType).toBe('initiative');
      expect(storage.set).not.toHaveBeenCalled();
    });

    // Owner ruling 1.5 migration (2026-12-21): the fixture previously relied on
    // the DELETED `|| 6` die default (empty class_levels). The pinned leg is
    // the uses-max proficiency fallback (`?? bardicMax`), which is orthogonal
    // to the die read — the fixture now carries a valid level-matching die so
    // the die gate resolves and the uses-max leg stays pinned on its own terms.
    it('treats missing runtime uses as max (proficiency fallback)', async () => {
      const ps = makePlayerStats({
        level: 3,
        proficiency: 3,
        class: { name: 'Other', class_levels: [{ level: 3, bardic_die: 6 }] },
      });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        // no bardicInspirationUses in runtime → resolveBardicMax falls back to proficiency (3)
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.type).toBe('initiative_buff');
      // proficiency fallback must supply max (3), consumed down to 2
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'bardicInspirationUses',
        2,
        campaignName,
      );
    });

    // Owner ruling 1.5 (2026-12-21, #926 Face-1 — FLIPPED): the `|| 6` die
    // default is DELETED. An absent or corrupt Bardic Inspiration die is a data
    // defect: validate-first refusal — loud console.error + defect-naming popup,
    // ZERO writes (no BI spend, no log row — a missing/corrupt die is NOT a
    // feature row), no roll. (Was: "falls back to a d6 when the class-level
    // entry has no bardic_die" — the bare behavioral pin of the deleted
    // fallback, migrated per the no-legacy policy. The 2024 disk authors the
    // die on every Bard row, so no disk arm reaches this face.)
    it.each([
      ['the level-matching entry has no die keys', { level: 99, class: { name: 'Bard', class_levels: [] } }, undefined],
      ['the flat bardic_die is a corrupt 0', { class: { name: 'Bard', class_levels: [{ level: 3, bardic_die: 0 }] } }, 0],
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before). Also
      // covers the non-numeric-string face (Number('abc') → NaN fails the same
      // branch).
      ['the flat bardic_die is a FRACTIONAL 1.5', { class: { name: 'Bard', class_levels: [{ level: 3, bardic_die: 1.5 }] } }, 1.5],
    ])('refuses loudly with zero writes when the Bardic Inspiration die — %s', async (_label, overrides, expectedRawDie) => {
      const ps = makePlayerStats(overrides);
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Tandem Footwork',
            automationType: 'initiative',
            description: 'Tandem Footwork: the stored Bardic Inspiration die is missing or corrupt — the bonus could not be rolled. Nothing changed.',
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Refusing bonus-initiative roll — Bardic Inspiration die is missing or corrupt:',
          'Bard', expectedRawDie,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Dual-key positive pins (owner ruling 1.5): the roll uses the DATA's die
    // byte-exact from the ruleset-correct key — 2024 flat `bardic_die`, 5e
    // `class_specific.bardic_inspiration_die`. Never a code-side ladder.
    it.each([
      ['the 2024 flat bardic_die', { class: { name: 'Bard', class_levels: [{ level: 3, bardic_die: 8 }] } }, '1d8'],
      ['the 5e class_specific bardic_inspiration_die', { class: { name: 'Bard', class_levels: [{ level: 3, class_specific: { bardic_inspiration_die: 10 } }] } }, '1d10'],
    ])('rolls the data\'s die byte-exact from the ruleset key — %s', async (_label, overrides, formula) => {
      const ps = makePlayerStats(overrides);
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7] });

      const result = await handle(action, ps, campaignName, null);

      expect(diceRoller.rollExpression).toHaveBeenCalledWith(formula);
      expect(result.payload.formula).toBe(formula);
      expect(result.payload.type).toBe('initiative_buff');
    });

    // B7-B #23 regression: the roll resolves BEFORE the BI spend, so an
    // unresolvable roll is a zero-write refusal — the pre-fix order decremented
    // the bucket first and the null-return ate the use silently. The name's
    // "nothing persisted" is now literally true for the BI bucket too.
    it('returns null when the dice roll is unavailable — no popup, nothing persisted', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue(null);

      const result = await handle(action, ps, campaignName, null);

      expect(result).toBeNull();
      expect(storage.set).not.toHaveBeenCalled();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('buffs allies with existing initiative, voids their arrival key, re-sorts and persists', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 10, rolls: [10] });
      damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Ally1', type: 'player', initiative: '12', initiativeArrival: 5 },
        { name: 'Ally3', type: 'player', initiative: '25' },
      ]));

      await handle(action, ps, campaignName, null);

      const saved = getSavedCombatSummary();
      expect(saved.creatures.map((c) => c.name)).toEqual(['Ally3', 'Ally1']);
      const ally1 = saved.creatures.find((c) => c.name === 'Ally1');
      expect(ally1.initiative).toBe('22');
      // Seam law (owner ruling 2026-12-09): a buff adjust is not a rejoin landing —
      // the arrival tie key must be voided so a stale key cannot bend a later tie.
      expect(ally1.initiativeArrival).toBeUndefined();
    });

    it('skips non-player creatures but still persists the board', async () => {
      const ps = makePlayerStats({ level: 3 });
      const action = makeAction({ effect: 'bonus_initiative_allies' });
      setupRuntimeMocks({
        'Bard:activeConditions:TestCampaign': [],
        'Bard:bardicInspirationUses:TestCampaign': 2,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });
      damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
        { name: 'Goblin', type: 'npc', initiative: '15' },
      ]));

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.type).toBe('initiative_buff');
      expect(storage.set).toHaveBeenCalledWith(
        'combatSummary',
        { round: 1, creatures: [{ name: 'Goblin', type: 'npc', initiative: '15' }] },
        campaignName,
      );
    });
  });

  describe('effect: wild_shape_regen_on_initiative', () => {
    function makeDruidStats(overrides = {}) {
      return makePlayerStats({
        level: 2,
        class: { name: 'Druid', class_levels: [{ level: 2, wild_shape: 3 }] },
        ...overrides,
      });
    }

    it('returns null when the class grants no Wild Shape (maxWS = 0)', async () => {
      const ps = makeDruidStats({
        class: { name: 'Druid', class_levels: [] },
      });
      const action = makeAction({ effect: 'wild_shape_regen_on_initiative' });

      const result = await handle(action, ps, campaignName, null);

      expect(result).toBeNull();
      expect(useRuntimeState.getRuntimeValue).not.toHaveBeenCalled();
    });

    it('does nothing when uses remain — "No need to regain" popup, no write', async () => {
      const ps = makeDruidStats();
      const action = makeAction({ effect: 'wild_shape_regen_on_initiative' });
      setupRuntimeMocks({
        'Bard:wildShapeUses:TestCampaign': 3,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No need to regain');
      expect(result.payload.description).toContain('3 Wild Shape use');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('regains exactly one use when current uses are 0', async () => {
      const ps = makeDruidStats();
      const action = makeAction({ effect: 'wild_shape_regen_on_initiative' });
      setupRuntimeMocks({
        'Bard:wildShapeUses:TestCampaign': 0,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('regained 1 use of Wild Shape');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'wildShapeUses',
        1,
        campaignName,
      );
    });

    it('honours a custom resourceKey from the automation (data-driven field)', async () => {
      const ps = makeDruidStats();
      const action = makeAction({
        effect: 'wild_shape_regen_on_initiative',
        resourceKey: 'myCustomResource',
      });
      setupRuntimeMocks({
        'Bard:myCustomResource:TestCampaign': 0,
      });

      await handle(action, ps, campaignName, null);

      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'myCustomResource',
        1,
        campaignName,
      );
    });

    // S279 census pin (wildShapeUses family canon `?? maxWS`): an ABSENT
    // bucket is the legitimate unseeded/FULL state (#1317 mid-session add) —
    // the regen must take the honest "No need to regain" face, never read
    // the absent face as fabricated emptiness and write the druid DOWN to 1.
    it('takes the "No need to regain" face when the bucket is ABSENT (unseeded full pool — S279 mid-session-add face)', async () => {
      const ps = makeDruidStats();
      const action = makeAction({ effect: 'wild_shape_regen_on_initiative' });
      setupRuntimeMocks({});

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No need to regain');
      expect(result.payload.description).toContain('3 Wild Shape use');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('effect: regain_bardic_inspiration_on_initiative', () => {
    it('does nothing when current uses already meet the target', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'regain_bardic_inspiration_on_initiative' });
      setupRuntimeMocks({
        'Bard:bardicInspirationUses:TestCampaign': 4,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('No need to regain');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('regains up to the default target (2) and reports the new count', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'regain_bardic_inspiration_on_initiative' });
      setupRuntimeMocks({
        'Bard:bardicInspirationUses:TestCampaign': 0,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('Regained Bardic Inspiration uses');
      expect(result.payload.description).toContain('Now have 2/2');
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'bardicInspirationUses',
        2,
        campaignName,
      );
    });

    it('caps regained uses at the proficiency max when the target exceeds it', async () => {
      const ps = makePlayerStats();
      const action = makeAction({
        effect: 'regain_bardic_inspiration_on_initiative',
        minTarget: 10,
      });
      setupRuntimeMocks({
        'Bard:bardicInspirationUses:TestCampaign': 0,
      });

      await handle(action, ps, campaignName, null);

      // maxBI = proficiency (2) → min(2, 10) = 2; uncapped would write 10.
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
        'Bard',
        'bardicInspirationUses',
        2,
        campaignName,
      );
    });
  });

  describe('effect: regain_focus_points_and_heal', () => {
    function makeMonkStats(overrides = {}) {
      return makePlayerStats({
        level: 3,
        class: { name: 'Monk', class_levels: [
          { level: 1, martial_arts_die: 4 },
          { level: 2, martial_arts_die: 4 },
          { level: 3, martial_arts_die: 6 },
        ]},
        hitPoints: 30,
        ...overrides,
      });
    }

    // CLA-372: refusal must reach the campaign log (family precedent
    // CLA-345/CLA-355/CLA-394), spending nothing.
    it('refuses when Uncanny Metabolism was already used this combat: popup + refused-log, zero HP/FP spend', async () => {
      const ps = makeMonkStats();
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': true,
        'Bard:currentHitPoints:TestCampaign': 50,
      });

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('cannot be used again until a long rest');
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        characterName: 'Bard',
        automationType: 'uncanny_metabolism_refused',
        name: 'Tandem Footwork',
      }));
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
    });

    // NaN-GATE next-wave census (#710 REAL DEFECT, 2026-12-19): the Uncanny
    // Metabolism HP fold `Number(stored) || 0` silently repaired a corrupt
    // bucket — corrupt HP → 0 → a heal computed from 0 → written. FAIL CLOSED:
    // loud console.error + defect-naming popup, ZERO writes (no HP write, no
    // focusPoints write, no used-latch, no log row — a corrupt store is NOT a
    // feature row). Finiteness, not typeof.
    // Two faces cover the guard branch: NaN coercion and non-NaN non-finite.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when currentHitPoints is %s', async (_label, hp) => {
      const ps = makeMonkStats();
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': hp,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Tandem Footwork',
            automationType: 'initiative',
            description: 'Tandem Footwork: the stored current HP is invalid — the healing could not be applied. Nothing changed.',
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Refusing Uncanny Metabolism heal — stored currentHitPoints is not a finite number:',
          'Bard', hp,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The UNSET leg stays the rules-true 0 baseline (#710 census triage): a
    // never-stamped bucket heals from 0 exactly as before — the guard refuses
    // ONLY a stored-but-non-finite value.
    it('keeps the rules-true 0 baseline for an unset HP bucket — heals from 0', async () => {
      const ps = makeMonkStats();
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.type).toBe('healing');
      expect(result.payload.targetCurrentHp).toBe(9);
      expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Bard', 'currentHitPoints', 9, campaignName);
    });

    it('heals martial-arts-die + level, logs healing to SSE and the ability_use row', async () => {
      const ps = makeMonkStats();
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 15,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.type).toBe('healing');
      expect(result.payload.formula).toBe('1d6 + 3');
      expect(result.payload.rolls).toEqual([6]);
      expect(result.payload.healAmount).toBe(9);
      expect(result.payload.targetCurrentHp).toBe(24);
      expect(result.payload.targetMaxHp).toBe(30);
      expect(result.payload.damageApplied).toBe(true);
      expect(result.payload.description).toContain('Rolled 6');
      expect(result.payload.description).toContain('<strong>9</strong>');
      expect(healingRoll.logHealingToSSE).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          targetName: 'Bard',
          sourceName: 'Tandem Footwork',
          actualHeal: 9,
          newHp: 24,
          maxHp: 30,
        }),
      );
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Tandem Footwork',
        description: expect.stringContaining('Rolled 6'),
      }));
    });

    it('caps healing at max HP and reports the capped amount to SSE', async () => {
      const ps = makeMonkStats({ hitPoints: 20 });
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 18,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });

      const result = await handle(action, ps, campaignName, null);

      expect(result.payload.targetCurrentHp).toBe(20);
      expect(result.payload.healAmount).toBe(9);
      // The SSE heal log must report the CAPPED amount (18 → 20), not the raw roll.
      expect(healingRoll.logHealingToSSE).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          actualHeal: 2,
          newHp: 20,
          maxHp: 20,
        }),
      );
    });

    // CLA-372: sequential awaits — exact write order, uncannyMetabolismUsed
    // latch LAST (last full-store snapshot, §6-#18). Focus Points are restored
    // only when the class data grants them; the latch order is invariant.
    it.each([
      {
        label: 'no focus points in class data',
        classLevels: [
          { level: 1, martial_arts_die: 4 },
          { level: 2, martial_arts_die: 4 },
          { level: 3, martial_arts_die: 6 },
        ],
        expectedWrites: [
          ['Bard', 'currentHitPoints', 22, campaignName],
          ['Bard', 'uncannyMetabolismUsed', true, campaignName],
        ],
      },
      {
        label: 'focus points granted by the class',
        classLevels: [
          { level: 1, martial_arts_die: 4 },
          { level: 2, martial_arts_die: 4, focus_points: 2 },
          { level: 3, martial_arts_die: 6, focus_points: 2 },
        ],
        expectedWrites: [
          ['Bard', 'currentHitPoints', 22, campaignName],
          ['Bard', 'focusPoints', 2, campaignName],
          ['Bard', 'uncannyMetabolismUsed', true, campaignName],
        ],
      },
    ])('write order ($label): HP first, focus points only when granted, used-latch LAST', async ({ classLevels, expectedWrites }) => {
      const ps = makeMonkStats({ class: { name: 'Monk', class_levels: classLevels } });
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 15,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 4, rolls: [4] });

      await handle(action, ps, campaignName, null);

      expect(useRuntimeState.setRuntimeValue.mock.calls).toEqual(expectedWrites);
    });

    // fixpass⚠#480 twin-family census (Class C — trackedResources
    // resolveFocusPointsMax seed-seam twin): a corrupt-TRUTHY focus_points face
    // launders through the `||` ladder into the `maxFP > 0` seed gate ('5' > 0,
    // Infinity > 0) and was written RAW into the focusPoints bucket; 'abc'
    // skipped the seed silently. Validate-first: non-finite → loud console.error
    // + seed NOTHING — the heal itself is a separate guarded face and still
    // commits. Finiteness, not typeof.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses to seed focusPoints loudly (heal intact) when the class authors %s', async (_label, fp) => {
      const ps = makeMonkStats({ class: { name: 'Monk', class_levels: [
        { level: 1, martial_arts_die: 4 },
        { level: 2, martial_arts_die: 4 },
        { level: 3, martial_arts_die: 6, focus_points: fp },
      ] } });
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 15,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        // The heal (a separate guarded face) still commits — only the seed rung refuses.
        expect(result.payload.type).toBe('healing');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Bard', 'currentHitPoints', 24, campaignName);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] handleUncannyMetabolism: refusing to regain Focus Points — the level-matching class_levels entry authors a non-finite focus_points (character:',
          'Bard', 'raw:', fp, ')',
        );
        // ZERO focusPoints seed — no corrupt value reaches the bucket.
        expect(useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'focusPoints')).toEqual([]);
        // The used-latch still rides the committed heal.
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Bard', 'uncannyMetabolismUsed', true, campaignName);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The finite-numeric face stays honored (resolveFocusPointsMax stance:
    // finiteness, not typeof) — but seeded NORMALIZED (Number('5') → 5), never
    // the raw string.
    it('seeds focusPoints normalized when the class authors a numeric string', async () => {
      const ps = makeMonkStats({ class: { name: 'Monk', class_levels: [
        { level: 1, martial_arts_die: 4 },
        { level: 2, martial_arts_die: 4 },
        { level: 3, martial_arts_die: 6, focus_points: '5' },
      ] } });
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 15,
      });
      diceRoller.rollExpression.mockReturnValue({ total: 6, rolls: [6] });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await handle(action, ps, campaignName, null);
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Bard', 'focusPoints', 5, campaignName);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('returns null when the dice roll is unavailable — no healing, no logs', async () => {
      const ps = makeMonkStats();
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 15,
      });
      diceRoller.rollExpression.mockReturnValue(null);

      const result = await handle(action, ps, campaignName, null);

      expect(result).toBeNull();
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });

    // No-fallback law (B5-13 / charter Class A): the fabricated `|| 4` die
    // default is retired — an absent or corrupt martial-arts die REFUSES loudly
    // with zero writes, never a silent 1d4+level heal. (Was: "falls back to a
    // d4 and the raw level when class data is absent" — the bare behavioral pin
    // of the deleted fallback, migrated per the no-legacy policy.)
    it.each([
      ['class data is absent', { level: 99, class: { name: 'Monk', class_levels: [] } }, undefined],
      ['the die is 0', { class: { name: 'Monk', class_levels: [{ level: 3, martial_arts_die: 0 }] } }, 0],
      // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
      // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
      // isFinite (the finite-and-positive contract admitted it before). Also
      // covers the non-numeric-string face (Number('abc') → NaN fails the same
      // branch).
      ['the die is a FRACTIONAL 1.5', { class: { name: 'Monk', class_levels: [{ level: 3, martial_arts_die: 1.5 }] } }, 1.5],
    ])('refuses loudly with zero writes when the martial-arts die — %s', async (_label, overrides, expectedRawDie) => {
      const ps = makeMonkStats(overrides);
      const action = makeAction({ effect: 'regain_focus_points_and_heal' });
      setupRuntimeMocks({
        'Bard:uncannyMetabolismUsed:TestCampaign': false,
        'Bard:currentHitPoints:TestCampaign': 10,
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(action, ps, campaignName, null);
        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Tandem Footwork',
            automationType: 'initiative',
            description: 'Tandem Footwork: the stored martial arts die is missing or corrupt — the healing could not be applied. Nothing changed.',
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[initiativeHandler] Refusing Uncanny Metabolism heal — martial arts die is missing or corrupt:',
          'Bard', expectedRawDie,
        );
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(healingRoll.logHealingToSSE).not.toHaveBeenCalled();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('unrecognised effect', () => {
    it.each([
      { description: 'Some custom effect.', expected: 'Some custom effect.' },
      { description: undefined, expected: '' },
    ])('echoes the action description in an info popup', async ({ description, expected }) => {
      const ps = makePlayerStats();
      const action = makeAction({ effect: 'some_unknown_effect' });
      action.description = description;

      const result = await handle(action, ps, campaignName, null);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toBe(expected);
      expect(result.payload.automationType).toBe('initiative');
    });
  });
});