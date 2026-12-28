// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// CLA-147: Frenzy must roll exactly ONE rage_damage_d6 group on the triggering
// hit. contextBuilder-sync no longer bakes the rider into autoDamageFormula —
// attackRollBonuses.applyFrenzyBonuses is the single owner of roll + application
// + the _frenzyUsedRound latch.
//
// Ticket-distinct lane (CLA-147 ticket-decision table):
//   gate byte   : latch unset (used !== round, campaign-pinned consult) + hit + raging/reckless/STR
//   apply bytes : REAL resolveDiceExpression (unmocked) maps 'rage_damage_d6' → '4d6'
//                 at lv20 (rage_damage 4), rolled ONCE, exact formula ' + 4d6 [slashing]',
//                 rolls carried, latch stamped once per turn with round byte.
//   falsifier   : armed latch + rider already carried in the incoming formula →
//                 formula byte-identical, ZERO dice rolls, ZERO writes (pre-fix live
//                 fingerprint duplicated '... + 4d6 [slashing] + 4d6 [slashing]').
// Family split: generic guard arms on this same step (miss / not reckless / not raging /
//   not STR / latch-already-used, flat '2' loud decline) → attackRollDamageSteps-automationBonuses.test.js (#936 fold).
//   No-bake contextBuilder side of the ticket → contextBuilder-sync.frenzy-cla147.test.js.
//   Hook-level end-to-end wiring (lv10 2d6, re-arm on round advance) →
//   useAttackDamageResolution.automationDamage.test.js.
// 2026-12-11 trim: 'canonical rage_damage_d6 still applies' REMOVED — byte-identical
//   duplicate of the lane junction (same stats/formula/rolls; only the action name differed).
//   'unknown future token' REMOVED — same dice-shape gate branch as the 'rage_damage'
//   token-resolved arm, strictly weaker input flavor. The two multi-action #1026 arms
//   CONSOLIDATED into one [null, land, land] test falsifying continue-past-null AND
//   append-past-success AND once-per-turn (not per-action) stamping in a single pass.
// 2026-12-25 pass: re-audited against the sibling coverage map —
//   attackRollDamageSteps-automationBonuses.test.js (generic-guard CANON: 5 frenzy clause
//   guards + flat-decline — ALL ride the flat '2' fixture, which the dice-shape gate
//   independently zeros, so they cannot falsify a guard REMOVAL) ·
//   useAttackDamageResolution.automationDamage.test.js (hook-level gate faces end-to-end)
//   · contextBuilder-sync.frenzy-cla147.test.js (no-bake side). All 7 arms KEPT — each
//   falsifies a distinct mutant (fire/skip pair, typeless-label loud refusal,
//   write-only-if-applied + re-arm, loop continue/append/once-stamp, corrupt-latch
//   fail-closed ×5 faces, token-table flat refusal naming the resolved bytes). The
//   armed-latch arm below (dice fixture) is the ONLY unmasked step-level falsifier of
//   the latch gate. TRIMMED: the tautological getRuntimeValue oracle in the corrupt-latch
//   loop — a mock store cannot observe a 'repair'; setRuntimeValue-not-called already
//   pins the face untouched (it is the only write lane).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((f) => {
    if (!f) return null;
    const base = f.replace(/\s*\[.*?\]\s*/g, '').trim();
    if (!base) return null;
    const m = base.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (m) {
      const c = parseInt(m[1], 10), s = parseInt(m[2], 10), mod = m[3] ? parseInt(m[3], 10) : 0;
      const rolls = Array(c).fill(Math.floor(s / 2) + 1);
      return { total: rolls.reduce((a, b) => a + b, 0) + mod, rolls, modifier: mod };
    }
    const n = base.match(/^(\d+)$/);
    if (n) return { total: parseInt(n[1], 10), rolls: [parseInt(n[1], 10)], modifier: 0 };
    return null;
  }),
  rollExpressionDoubled: vi.fn(),
  rollExpressionMaximized: vi.fn(),
  parseConstant: vi.fn((f) => {
    const n = String(f || '').replace(/\s*\[.*?\]\s*/g, '').trim().match(/^(\d+)$/);
    return n ? parseInt(n[1], 10) : null;
  }),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(() => null),
}));
vi.mock('../../automation/common/buffToggle.js', () => ({ getActiveBuffs: vi.fn(() => []) }));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../rules/effects/expirations.js', () => ({ addExpiration: vi.fn() }));
vi.mock('../brutalStrikeSelection.js', () => ({ selectBrutalStrikeRiders: vi.fn(() => []) }));

const { buildAutomationBonusesStep } = await import('./attackRollBonuses.js');
const { rollExpression } = await import('../../dice/diceRoller.js');
const { getCurrentCombatRound } = await import('../../../encounters/combatData.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { addExpiration } = await import('../../rules/effects/expirations.js');

// Frenzy (2024 Barbarian, public/data/2024/classes.json) — verbatim automation shape.
const FRENZY_ACTION = {
  type: 'damage_bonus',
  trigger: 'reckless_attack_hit_while_raging',
  damageExpression: 'rage_damage_d6',
  damageType: 'same_as_weapon',
  oncePerTurn: true,
};

// lv20 Barbarian: rage_damage 4 → (REAL, unmocked) resolveDiceExpression maps
// 'rage_damage_d6' → '4d6'.
function frenzyStats() {
  return {
    name: 'DraconicDragon',
    level: 20,
    proficiency: 6,
    abilities: [{ name: 'Strength', bonus: 5 }, { name: 'Dexterity', bonus: 2 }],
    // fixpass#1259 twin shape (#18 family) paired pin: the token builder reads
    // the level-matching row BY LEVEL (fleet .find idiom) — the ladder rows
    // carry their level field like every disk row does.
    class: { class_levels: Array.from({ length: 20 }, (_, i) => ({ level: i + 1, rage_damage: i === 19 ? 4 : 2 })) },
    automation: { actions: [FRENZY_ACTION], passives: [] },
  };
}

// The exact formula contextBuilder-sync emits post-CLA-147 for a Longsword STR
// attack while raging: weapon+STR + flat rage bake — no frenzy dice. The step
// owns the '4d6' rider end-to-end.
function laneCtx(overrides = {}) {
  const { frenzyUsedRound = null, ...rest } = overrides;
  getRuntimeValue.mockImplementation((_, key) => {
    if (key === 'activeBuffs') {
      return [
        { damageBonusExpression: 'rage_damage' }, // raging
        { effect: 'advantage_attacks_advantage_against' }, // reckless
      ];
    }
    if (key === '_frenzyUsedRound') return frenzyUsedRound;
    return null;
  });
  return {
    playerStats: frenzyStats(),
    campaignName: 'test-campaign',
    attack: { name: 'Longsword', damageType: 'Slashing', abilityName: 'Strength' },
    hit: true,
    formula: '1d8+5 plus 4',
    total: 13,
    rolls: [8],
    ...rest,
  };
}

describe('CLA-147 Frenzy — single rider owner (attackRollBonuses)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
  });

  it('unarmed latch: lv20 STR hit resolves rage_damage_d6→4d6, rolls it ONCE, exact formula + rolls + total, stamps latch once', async () => {
    const r = await buildAutomationBonusesStep().handler(laneCtx());

    // CLA-147 regression falsifier: exactly one rider group on the exact lane formula.
    expect(r.data.formula).toBe('1d8+5 plus 4 + 4d6 [slashing]');
    // deterministic mock RNG: '4d6' → [4,4,4,4]; base weapon roll carried untouched.
    expect(r.data.rolls).toEqual([8, 4, 4, 4, 4]);
    expect(r.data.total).toBe(29);
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('4d6');

    // round + latch consulted campaign-pinned; latch stamped once per turn.
    expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_frenzyUsedRound', { round: 1, activeCreature: 'DraconicDragon' }, 'test-campaign');

    // rider rides the formula only — no targetEffects/expiration side lanes.
    expect(addExpiration).not.toHaveBeenCalled();
  });

  // Class A corrupt-face refusal pin (#1098 attack-lane family — the
  // frenzyDamageLabel `|| 'Slashing'` tail): same_as_weapon resolves to the
  // attack row's OWN type (disk census: both Frenzy rows declare
  // 'same_as_weapon'; attack rows derive damage_type from equipment.json,
  // zero typeless) — a typeless attack row is corrupt-only: decline LOUD with
  // zero contribution, latch untouched (no dice, no bytes, no stamp). The
  // retired tail would have fabricated '[slashing]' here.
  it('same_as_weapon frenzy with a typeless attack row declines loud — zero contribution, latch untouched', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await buildAutomationBonusesStep().handler(laneCtx({ attack: { name: 'Longsword', abilityName: 'Strength' } }));

    expect(r.data.formula).toBe('1d8+5 plus 4'); // zero rider appended
    expect(r.data.rolls).toEqual([8]);
    expect(r.data.total).toBe(13);
    expect(rollExpression).not.toHaveBeenCalled(); // declined BEFORE the roll
    expect(setRuntimeValue).not.toHaveBeenCalled(); // latch untouched
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('no damageType');
    errSpy.mockRestore();
  });

  it('armed latch + rider already carried in formula: byte-identical pass-through, zero rolls, zero writes', async () => {
    // Post-application state: latch stamped this round AND the incoming formula already
    // carries the rider group (the pre-fix double-application fingerprint input).
    const carried = {
      frenzyUsedRound: { round: 1, activeCreature: 'DraconicDragon' },
      formula: '1d8+5 plus 4 + 4d6 [slashing]',
      total: 29,
      rolls: [8, 4, 4, 4, 4],
    };
    const r = await buildAutomationBonusesStep().handler(laneCtx(carried));

    expect(r.data.formula).toBe(carried.formula);
    expect(r.data.rolls).toEqual(carried.rolls);
    expect(r.data.total).toBe(carried.total);
    // short-circuit proof: the whole step rolled nothing and wrote nothing this invocation.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // ── #1026 latch-honesty falsifier arms ─────────────────────────────────────
  // Pre-fix defect (attackRollBonuses.js :91): the _frenzyUsedRound stamp sat
  // UNCONDITIONALLY after the rider loop — with every rollExpression returning
  // null (:86 continue) the loop applied ZERO rider bytes yet still burned the
  // frenzy for the round. Fix (#1026): appliedFlag written inside the loop;
  // stamp gated on it (write-only-if-applied, the applyWeaponHitBonus/
  // consumeWeaponHitUses :336→:347 guard family in this same file, mirroring
  // epitomeEmpoweredStrikes.js :22/:31 and the fix#61(d) dirty-guard shape).
  describe('#1026 stamp write-only-if-applied', () => {
    afterEach(() => { rollExpression.mockReset(); });

    // stateful latch store so sequential handler invocations consult real bytes
    function statefulRuntime() {
      const store = {};
      getRuntimeValue.mockImplementation((_, key) => {
        if (key === 'activeBuffs') {
          return [
            { damageBonusExpression: 'rage_damage' }, // raging
            { effect: 'advantage_attacks_advantage_against' }, // reckless
          ];
        }
        return store[key] ?? null;
      });
      setRuntimeValue.mockImplementation((_, key, value) => { store[key] = value; });
      return store;
    }

    const rollOnce = (n) =>
      rollExpression.mockImplementationOnce(() => ({ total: 4 * n, rolls: Array(4).fill(n), modifier: 0 }));

    it('all-null rolls: no rider bytes, ZERO latch writes; next attack still gains the rider and stamps once', async () => {
      const store = statefulRuntime();
      rollExpression.mockReturnValue(null);
      const step = buildAutomationBonusesStep();

      const r1 = await step.handler(laneCtx());
      // #1026-fix: burned-round fingerprint ('formula byte-identical BUT stamped') flips to honest.
      expect(r1.data.formula).toBe('1d8+5 plus 4'); // zero rider appended
      expect(r1.data.rolls).toEqual([8]);
      expect(r1.data.total).toBe(13);
      // attempt happened (gates passed) but nothing landed ⇒ the write-only-if-applied guard holds
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('4d6');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(store._frenzyUsedRound).toBeUndefined(); // frenzy NOT burned for the round

      // falsifier for latch-not-burned: second attack this round is still eligible
      rollOnce(4);
      const r2 = await step.handler(laneCtx());
      expect(r2.data.formula).toBe('1d8+5 plus 4 + 4d6 [slashing]');
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_frenzyUsedRound', { round: 1, activeCreature: 'DraconicDragon' }, 'test-campaign');
      expect(store._frenzyUsedRound).toEqual({ round: 1, activeCreature: 'DraconicDragon' });
    });

    it('three frenzy actions [null, land, land]: null arm skipped, both landed groups append, latch stamped exactly once', async () => {
      // Consolidated #1026 multi-action falsifier: continue-past-null (a failed roll
      // must not abort the loop), append-past-success (every landed rider appends),
      // and the stamp is ONCE PER TURN, not once per action.
      const store = statefulRuntime();
      const ctx = laneCtx();
      ctx.playerStats.automation.actions = [FRENZY_ACTION, FRENZY_ACTION, FRENZY_ACTION];
      rollExpression.mockReturnValueOnce(null); // first action's roll fails
      rollOnce(4); // second lands: 16
      rollOnce(3); // third lands: 12

      const r = await buildAutomationBonusesStep().handler(ctx);
      expect(r.data.formula).toBe('1d8+5 plus 4 + 4d6 [slashing] + 4d6 [slashing]');
      expect(r.data.rolls).toEqual([8, 4, 4, 4, 4, 3, 3, 3, 3]);
      expect(r.data.total).toBe(41);
      expect(rollExpression).toHaveBeenCalledTimes(3); // null arm + two landed arms
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('DraconicDragon', '_frenzyUsedRound', { round: 1, activeCreature: 'DraconicDragon' }, 'test-campaign');
      expect(store._frenzyUsedRound).toEqual({ round: 1, activeCreature: 'DraconicDragon' });
    });
  });

  // ── ROUND-LATCH FAMILY FIX WAVE BATCH D (fixpass#849 census F5/F6) ─────────
  // The corrupt-latch NaN gate on _frenzyUsedRound: the canonical
  // { round, activeCreature } read + Number.isFinite refusal. Non-record faces
  // and corrupt-.round records are BOTH corrupt under the canonical shape — the
  // guard must fail closed (no dice, no formula bytes, no stamp) instead of
  // answering "not used" and re-firing the frenzy 4d6 in the same round. The
  // unset baseline is already CANON at the top of this lane ('unarmed latch' —
  // fresh fires + stamps the record; readLatchRound's null leg resolves 0,
  // which never matches round 1).
  describe('round-latch NaN gate: corrupt _frenzyUsedRound fails closed', () => {
    it('five corrupt faces: no dice, no bytes, no stamp, one loud console.error, face untouched', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        for (const face of ['Frenzy', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
          const ctx = laneCtx({ frenzyUsedRound: face });
          errSpy.mockClear();

          const r = await buildAutomationBonusesStep().handler(ctx);

          expect(r.data.formula).toBe('1d8+5 plus 4'); // zero rider bytes
          expect(r.data.rolls).toEqual([8]);
          expect(r.data.total).toBe(13);
          expect(rollExpression).not.toHaveBeenCalled(); // no dice
          expect(setRuntimeValue).not.toHaveBeenCalled(); // no stamp
          expect(addExpiration).not.toHaveBeenCalled();
          // 'face untouched' is fully pinned by setRuntimeValue-not-called above —
          // setRuntimeValue is the only write lane (the mock store cannot observe a repair).
          expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
          expect(errSpy).toHaveBeenCalledWith('[attackRollBonuses] Refusing frenzy bonus — stored round latch is not a finite number:', 'DraconicDragon', '_frenzyUsedRound');
        }
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  // ── ledger silent-zero hardening arm (owner-approved) ───────────────────────
  // attackRollBonuses.applyFrenzyBonuses used to end its loop at
  // `if (!r) continue;` — the REAL diceRoller (parseExpression :46) rolls dice
  // ONLY, so any flat resolved token fell through with zero contribution and zero
  // noise. Disk census: both Frenzy riders (public/data/classes.json:466 +
  // 2024/classes.json:888) author the canonical 'rage_damage_d6'. Post-fix the
  // step shape-gates the RESOLVED bytes BEFORE rolling: flat tokens decline LOUD,
  // contribute nothing, and leave the _frenzyUsedRound latch untouched. This arm
  // is the token-table lens: bare 'rage_damage' is a LEGAL flat token of the
  // automationExpressions table (automationExpressions.js :154, ordered after
  // rage_damage_d6 :153) but NOT frenzy law (dice-only extra damage, both disk
  // descriptions) → mid-lv value '4' → loud decline naming the resolved bytes.
  describe('ledger silent-zero: unrecognized frenzy expressions are loud', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    const ctxWithExpr = (damageExpression) =>
      laneCtx({ playerStats: { ...frenzyStats(), automation: { actions: [{ ...FRENZY_ACTION, name: 'Frenzy', damageExpression }], passives: [] } } });

    it("bare 'rage_damage' flat token → console.error with resolved bytes, zero contribution, no roll, no stamp", async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const r = await buildAutomationBonusesStep().handler(ctxWithExpr('rage_damage'));
      // resolves to flat '4' (lv20 rage_damage) — dice-shape guard rejects pre-roll.
      expect(r.data.formula).toBe('1d8+5 plus 4');
      expect(r.data.rolls).toEqual([8]);
      expect(r.data.total).toBe(13);
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('unrecognized frenzy expression: "rage_damage"'));
      // the REAL (unmocked) token table resolved 'rage_damage' → '4' — the decline
      // must name the RESOLVED bytes, not just echo the authored token.
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('(resolves to "4")'));
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('zero contribution, latch untouched'));
    });
  });
});
