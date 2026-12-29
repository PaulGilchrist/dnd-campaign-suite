// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:02:25
// Canonical lane for the Inspiring Movement seam of reactionBonusHandler.js
// (handleInspiringMovement / applyInspiringMovement / resolveInspiringMovementUses /
// appendAgileStrikes). Fully mocked, deterministic, no timers. Bend Fate /
// applyD20Modifier / AC bonus / Leap Aside / Veer are canonical in
// reactionBonusHandler.test.js (main lane); Unbreakable Majesty lives in its own
// lane; UI lanes (useCharActionsModalHandlers.inspiration, CharReactions.*) pin
// delegation only.
//
// Invariants pinned here (history):
// - fixpass#597: the addEntry log's no-provocation claim is gated on noOAs like the
//   stamps/popup (pre-fix it was hardcoded in BOTH ally-ternary branches). The
//   noOAs:false test pins the claim-absence + ally-mention log pair (mutant pair).
// - fixpass#842 / SESSION 29 wave-77 (digest #25): readInspiringMovementUses is a
//   SINGLE-operand finitude guard — corrupt stored bucket AND absent-stored +
//   corrupt usesMax are both refused with a defect-naming popup, zero writes, no
//   refusal row. The corrupt-value rows span the guard's mutant-minimal set
//   only: the NaN literal kills a `??`→`||` substitution, Infinity kills an
//   isNaN-only guard ('abc'/{} coerce to the same NaN path as the literal).
// - Owner ruling 1.5 (2026-12-21): the Agile Strikes Bardic die is DATA — an
//   absent/zero/corrupt/fractional die skips the chain with a loud console.error,
//   never a fabricated d6.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, applyInspiringMovement } from './reactionBonusHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as automationIndex from '../../index.js';

// ── Mocks (hoisted) ────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

// The real ../../index.js pulls the whole automation registry — mock the dispatch
// seam the Agile Strikes chain reaches through.
vi.mock('../../index.js', () => ({
  executeHandler: vi.fn(),
}));

// ── Constants & Helpers ────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'Bard',
    proficiency: 2,
    level: 3,
    speed: 30,
    abilities: [
      { name: 'Strength', bonus: 3 },
      { name: 'Dexterity', bonus: 1 },
      { name: 'Constitution', bonus: 2 },
      { name: 'Intelligence', bonus: 0 },
      { name: 'Wisdom', bonus: 1 },
      { name: 'Charisma', bonus: 3 },
    ],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Inspiring Movement',
    automation: {
      effect: 'self_and_ally_reactive_movement',
      duration: '',
      uses_expression: null,
      usesMax: null,
      uses: 0,
      resourceKey: null,
      allyRange: '30 ft',
      noOAs: true,
      ...automation,
    },
  };
}

// 2024 College of Dance data shape: resourceCost 'bardic_inspiration', no uses metadata.
function make2024Action(overrides = {}) {
  return makeAction({
    resourceCost: 'bardic_inspiration',
    uses_expression: null,
    usesMax: null,
    uses: 0,
    ...overrides,
  });
}

function trackedBard(max = 5) {
  return makePlayerStats({
    name: 'Bard',
    _trackedResources: { bardicInspirationUses: { current: max, max } },
  });
}

function makeCombatSummary(creatures) {
  return { creatures };
}

function biCalls() {
  return useRuntimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'bardicInspirationUses');
}

// ── handleInspiringMovement — no creatures ─────────────────────

describe('handleInspiringMovement — no map, no creatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([]));
  });

  it('returns an info popup describing the movement when no creatures are in play', async () => {
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Inspiring Movement');
    expect(result.payload.description).toContain('You may move up to 15 ft');
    expect(result.payload.description).toContain('does not provoke Opportunity Attacks');
  });

  it('omits the no-provocation claim from the info popup when noOAs is false', async () => {
    const result = await handle(makeAction({ noOAs: false }), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('You may move up to 15 ft');
    expect(result.payload.description).not.toContain('does not provoke');
  });

  // 30→15 is pinned by the ally-picker modal test (halfSpeed: 15 at default
  // speed); an ODD speed pins the Math.floor (35→17, never '17.5 ft'), 40
  // pins the division itself, and the falsy row pins the `|| 30` default.
  it.each([
    ['speed 40', 40, '20 ft'],
    ['odd speed 35 floors to 17', 35, '17 ft'],
    ['falsy speed defaults to 30', undefined, '15 ft'],
  ])('derives half-speed from player speed (%s)', async (_label, speed, expected) => {
    const result = await handle(makeAction(), makePlayerStats({ speed }), campaignName, null);

    expect(result.payload.description).toContain(`up to ${expected}`);
  });
});

// ── handleInspiringMovement — with creatures ───────────────────

describe('handleInspiringMovement — with creatures, no map', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
  });

  it('returns the ally-picker modal with targets excluding the bard itself', async () => {
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Bard', currentHp: 30, maxHp: 30, size: 'Medium', type: 'humanoid' },
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('inspiringMovementAlly');
    expect(result.payload.creatureTargets).toEqual([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]);
    expect(result.payload.halfSpeed).toBe(15);
    expect(result.payload.noOAs).toBe(true);
  });
});

// ── handleInspiringMovement — uses resolution & exhaustion ─────

describe('handleInspiringMovement — uses resolution & exhaustion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses with an info popup and one refusal log row when uses are exhausted', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));

    const result = await handle(makeAction({ usesMax: 3 }), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('no uses remaining');
    expect(result.payload.description).toContain('Long Rest');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    // W13=G12c promotion (G11-b list): exactly one refusal row.
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'inspiring_movement_refused',
      reason: 'no_uses_remaining',
      description: 'Inspiring Movement refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
    }));
  });

  it('prefers uses_expression over the tracked Bardic Inspiration fallback', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'HexWarlock', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));

    const result = await handle(
      make2024Action({ uses_expression: 'level' }),
      trackedBard(5),
      campaignName,
      null
    );

    expect(result.type).toBe('modal');
    expect(result.payload.usesMax).toBe(3);
  });

  it('falls back to the tracked Bardic Inspiration pool when the data has no uses metadata', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'HexWarlock', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));

    const result = await handle(make2024Action(), trackedBard(5), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.payload.usesMax).toBe(5);
    expect(result.payload.usesKey).toBe('bardicInspirationUses');
  });
});

// ── handleInspiringMovement — NaN-GATE corrupt uses bucket (fixpass#842
// FENCE B lane 4, entry leg) ─────────────────────────────────────────
// Both legs share readInspiringMovementUses (ONE canonical guard shape per
// file): a corrupt stored bucket coerces to NaN, `NaN <= 0` is FALSE —
// pre-fix the zero gate PASSED and the commit spend would write NaN−1
// (counter back to "full" = infinite uses). SINGLE-operand guard per the
// SESSION 29 wave-77 absent-stored ruling (digest #25 residual) — the
// default leg is the uses_expression evaluator / automation-data fallback
// chain (not provably finite), so the guard validates the resolved counter's
// finitude REGARDLESS of stored presence: a PRESENT non-finite bucket AND
// an ABSENT stored bucket flowing the corrupt usesMax leg are both refused —
// defect-naming popup, ZERO writes, NO no_uses_remaining refusal row
// (developer guard). Finiteness, not typeof. The unset (null) baseline leg
// is pinned by the "prefers uses_expression" / consumption-matrix tests.

describe('handleInspiringMovement — NaN-GATE corrupt uses bucket (entry leg)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Mutant-minimal rows: the NaN literal kills a `??`→`||` substitution
  // (NaN || 3 → 3 would slip past the gate); Infinity kills an isNaN-only
  // guard. 'abc'/{} coerce to the SAME NaN path as the literal — dropped.
  it.each([
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses (%s) before the modal with a defect-naming popup, zero writes and no refusal row', async (_label, stored) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(stored);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));
    const action = makeAction({ usesMax: 3 });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Inspiring Movement',
          description: 'Inspiring Movement could not be used — its stored bardicInspirationUses counter is invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Inspiring Movement uses gate — bardicInspirationUses is not a finite number (corrupt stored bucket or corrupt uses max):',
        'Bard',
        { stored, usesMax: 3 },
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling): the
  // it.each above corrupts the STORED bucket. Here the stored bucket is ABSENT
  // and the usesMax leg is non-finite. The `usesMax > 0` entry gate blocks an
  // 'abc'/NaN max (gate-SKIP — a different, write-free face), so the reachable
  // corrupt-max face is the ±Infinity evaluator / tracked-data leg: `Infinity
  // > 0` PASSES, currentUses = Number(null ?? Infinity) = Infinity, `Infinity
  // <= 0` FALSE → the zero gate would PASS → the spend would write Infinity−1
  // = infinite uses. The single-operand guard validates the resolved counter
  // REGARDLESS of stored presence.
  it('corrupt uses max (±Infinity) + ABSENT stored refuses before the modal — defect-naming popup, zero writes, no refusal row (wave-77 absent-stored ruling, digest #25)', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(null); // stored ABSENT
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));
    const action = make2024Action();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // trackedBard(Infinity) → bardicInspirationUses.max = Infinity → usesMax = Infinity.
      const result = await handle(action, trackedBard(Infinity), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Inspiring Movement',
          description: 'Inspiring Movement could not be used — its stored bardicInspirationUses counter is invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Inspiring Movement uses gate — bardicInspirationUses is not a finite number (corrupt stored bucket or corrupt uses max):',
        'Bard',
        { stored: null, usesMax: Infinity },
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
      // The guard fires inside the uses gate — before the combat-context read.
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ── handleInspiringMovement / applyInspiringMovement — corrupt-PB
// uses_expression (No-fallback law B5-13 / charter Class A, the PB-tail
// family) ─────────────────────────────────────────────────────────
// A proficiency-dependent `uses_expression` evaluated against a
// corrupt/missing proficiency bonus LAUNDERS the hole: evaluateUses
// substitutes `playerStats.proficiency || 0`, so the fabricated 0 either
// fails the `usesMax > 0` entry gate (→ UNLIMITED-uses mode, free movement)
// or `dataMax || bardicMax` misroutes it into the tracked Bardic-Inspiration
// bucket. resolveInspiringMovementUses now refuses LOUDLY (console.error +
// null) BEFORE any uses math; both legs surface the defect-naming popup with
// ZERO writes and NO refusal-log row (W13-A/PP143: a corrupt character row is
// NOT a feature-refusal row). Mutant-discriminating: revert the resolver to
// the `|| 0` / fallback chain and these censuses go RED. The legit unlimited
// path (NO uses_expression — the disk Inspiring Movement row) and healthy
// PB-based uses are pinned UNCHANGED below.

describe('Inspiring Movement — corrupt-PB uses_expression (PB-tail family)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Mutant-minimal corrupt-PB rows (mirrors the Defensive-Duelist PB census in
  // reactionBonusHandler.test.js): undefined/'abc' → NaN (kills a
  // Number-isInteger guard), 0 → the <=0 leg, 3.5 → the fractional leg.
  it.each([
    ['undefined proficiency', undefined],
    ['non-numeric proficiency', 'abc'],
    ['zero proficiency', 0],
    ['fractional proficiency', 3.5],
  ])('entry leg refuses %s + a proficiency uses_expression — no unlimited-mode flip, zero writes, no refusal row', async (_label, proficiency) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));
    const action = makeAction({ uses_expression: 'proficiency_bonus' });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, makePlayerStats({ proficiency }), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Inspiring Movement',
          description: 'Inspiring Movement could not be used — your proficiency bonus is missing or invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Inspiring Movement uses resolution — uses_expression depends on proficiency_bonus but the proficiency bonus is missing/corrupt (corrupt character row; never fabricate a uses count or fall through to unlimited/Bardic-fallback):',
        'Bard', 'proficiency_bonus', proficiency,
      );
      // No unlimited-mode flip: the refusal precedes the combat-context read
      // (pre-fix the fabricated 0 skipped the uses gate and reached it).
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      // Zero writes / no refusal row.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // The Bardic-misroute face: resourceCost 'bardic_inspiration' + a corrupt-PB
  // proficiency expression. Pre-fix `dataMax || bardicMax` misroutes the
  // fabricated 0 into the tracked pool and the commit leg SPENDS it. Post-fix
  // the whole commit refuses — no spend, no stamps, no expiration, no log.
  it('commit leg refuses a corrupt-PB proficiency expression — no Bardic misroute, zero writes, no refusal row', async () => {
    const action = make2024Action({ uses_expression: 'proficiency_bonus' });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await applyInspiringMovement({
        action,
        playerStats: makePlayerStats({
          proficiency: 0,
          _trackedResources: { bardicInspirationUses: { current: 5, max: 5 } },
        }),
        campaignName,
        allyName: 'HexWarlock',
        halfSpeed: 15,
        noOAs: true,
      });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Inspiring Movement',
          description: 'Inspiring Movement could not be used — your proficiency bonus is missing or invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Inspiring Movement uses resolution — uses_expression depends on proficiency_bonus but the proficiency bonus is missing/corrupt (corrupt character row; never fabricate a uses count or fall through to unlimited/Bardic-fallback):',
        'Bard', 'proficiency_bonus', 0,
      );
      // No Bardic misroute: the tracked pool is NEVER touched (no spend write),
      // and no movement stamp / expiration / log row fires.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // Healthy PB-based uses are UNCHANGED: a valid PB evaluates the expression
  // and the uses gate proceeds to the ally-picker modal with the resolved max.
  it('healthy PB-based uses are unchanged — a valid proficiency expression resolves and reaches the modal', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([
      { name: 'Fighter', currentHp: 20, maxHp: 30, size: 'Medium', type: 'humanoid' },
    ]));

    const result = await handle(makeAction({ uses_expression: 'proficiency_bonus' }), makePlayerStats({ proficiency: 2 }), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('inspiringMovementAlly');
    expect(result.payload.usesMax).toBe(2);
  });
});

// ── applyInspiringMovement — grants ────────────────────────────

describe('applyInspiringMovement — grants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(3);
  });

  // One consolidated happy-path contract for the noOAs:true commit (grants +
  // expirations, log honesty, returned popup) — a single invocation, all
  // observable surfaces asserted.
  it('stamps self and ally with the grants, logs the use with the ally and the claim, and returns the usage popup', async () => {
    const result = await applyInspiringMovement({
      action: makeAction({ noOAs: true }),
      playerStats: makePlayerStats({ name: 'Bard' }),
      campaignName,
      allyName: 'Fighter',
      halfSpeed: 15,
      noOAs: true,
    });

    // Self grant.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Bard', 'inspiringMovementNoOA', true, campaignName
    );
    expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'Bard', targetName: 'Bard', effects: [{ type: 'inspiring_movement_no_oa' }], campaignName, rounds: undefined, expireOnCreatureName: 'Bard' });

    // Ally grant.
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Fighter', 'inspiringMovementGranted', true, campaignName
    );
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Fighter', 'inspiringMovementNoOA', true, campaignName
    );
    expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'Bard', targetName: 'Fighter', effects: [{ type: 'inspiring_movement_no_oa' }], campaignName, rounds: undefined, expireOnCreatureName: 'Bard' });
    expect(expirations.addExpiration).toHaveBeenCalledWith({ attackerName: 'Bard', targetName: 'Fighter', effects: [{ type: 'inspiring_movement_granted' }], campaignName, rounds: undefined, expireOnCreatureName: 'Bard' });

    // The log names the ally and carries the no-provocation claim — present
    // and backed by the stamped no-OA state (noOAs:true).
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: 'Bard',
        abilityName: 'Inspiring Movement',
        description: expect.stringContaining('Ally: Fighter. Movement does not provoke Opportunity Attacks.'),
      })
    );

    // The usage popup reports the full move.
    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.name).toBe('Inspiring Movement');
    expect(result.payload.description).toContain('Bard used Inspiring Movement (Dance)');
    expect(result.payload.description).toContain('15 ft');
    expect(result.payload.description).toContain('Fighter');
    expect(result.payload.description).toContain('does not provoke Opportunity Attacks');
  });

  it('keeps no-OA off both self and ally when noOAs is false', async () => {
    const result = await applyInspiringMovement({
      action: makeAction({ noOAs: false }),
      playerStats: makePlayerStats({ name: 'Bard' }),
      campaignName,
      allyName: 'Fighter',
      halfSpeed: 15,
      noOAs: false,
    });

    // Movement grant still reaches the ally…
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Fighter', 'inspiringMovementGranted', true, campaignName
    );
    expect(expirations.addExpiration).toHaveBeenCalledWith(
      expect.objectContaining({ targetName: 'Fighter', effects: [{ type: 'inspiring_movement_granted' }] })
    );
    // …but no-OA does not — for EITHER leg (the self stamp mirrors the ally
    // gate), and the popup drops the no-provocation sentence.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Bard', 'inspiringMovementNoOA', true, campaignName
    );
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'Fighter', 'inspiringMovementNoOA', true, campaignName
    );
    expect(expirations.addExpiration).not.toHaveBeenCalledWith(
      expect.objectContaining({ effects: [{ type: 'inspiring_movement_no_oa' }] })
    );
    expect(result.payload.description).not.toContain('does not provoke');
    // …and the LOG tells the same honest story (fixpass#597): the ally is still
    // named, but the no-provocation claim is ABSENT — the pre-fix log hardcoded
    // it in both ternary branches, claiming a state the stamped gate never grants.
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({ description: expect.stringContaining('Ally: Fighter') })
    );
    expect(logService.addEntry).not.toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({ description: expect.stringContaining('does not provoke') })
    );
  });
});

// ── applyInspiringMovement — Bardic Inspiration consumption ────

describe('applyInspiringMovement — Bardic Inspiration consumption', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([]));
  });

  it.each([
    ['runtime key unset — defaults to tracked max', null, 4],
    ['runtime key set — consumes the live value', 3, 2],
  ])('decrements tracked Bardic Inspiration (%s)', async (_label, runtimeVal, remaining) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(runtimeVal);

    const result = await applyInspiringMovement({
      action: make2024Action(),
      playerStats: trackedBard(5),
      campaignName,
      allyName: 'HexWarlock',
      halfSpeed: 15,
      noOAs: true,
    });

    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
      'Bard', 'bardicInspirationUses', remaining, campaignName
    );
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        description: expect.stringContaining(`Expended 1 Bardic Inspiration (${remaining} remaining)`),
      })
    );
    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Expended 1 Bardic Inspiration');
  });

  it('never decrements below zero when uses are 0', async () => {
    useRuntimeState.getRuntimeValue.mockReturnValue(0);

    await applyInspiringMovement({
      action: make2024Action(),
      playerStats: trackedBard(5),
      campaignName,
      allyName: 'HexWarlock',
      halfSpeed: 15,
      noOAs: true,
    });

    expect(biCalls()).toHaveLength(0);
  });

  it('does not consume when the action carries no uses metadata', async () => {
    // Bare makeAction(): no resourceCost, no uses metadata — a tracked pool
    // exists but must NOT be touched (spend is gated on the 2024 data shape).
    await applyInspiringMovement({
      action: makeAction(),
      playerStats: trackedBard(5),
      campaignName,
      allyName: 'HexWarlock',
      halfSpeed: 15,
      noOAs: true,
    });

    expect(biCalls()).toHaveLength(0);
  });
});

// ── applyInspiringMovement — NaN-GATE corrupt tracked bucket (fixpass#842
// FENCE B lane 5, commit leg) ───────────────────────────────────────
// The commit-time re-check refuses the WHOLE activation on the corrupt
// face (fail-closed): consumeInspiringMovementUse returns null, the guard
// returns the defect-naming popup BEFORE any movement stamp — no uses spend,
// no inspiringMovement* latches, no expirations, no log row (the loud
// console.error already fired inside readInspiringMovementUses). A corrupt
// bucket must not grant the movement for free nor fabricate an
// "Expended … NaN remaining" note. Finiteness, not typeof.

describe('applyInspiringMovement — NaN-GATE corrupt tracked bucket (commit leg)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([]));
  });

  // Mutant-minimal rows (same rationale as the entry leg): the NaN literal
  // kills a `??`→`||` substitution; Infinity kills an isNaN-only guard.
  // 'abc'/{} coerce to the SAME NaN path as the literal — dropped.
  it.each([
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses (%s) the whole commit — no stamps, no spend, no log row', async (_label, stored) => {
    useRuntimeState.getRuntimeValue.mockReturnValue(stored);
    const action = make2024Action();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await applyInspiringMovement({
        action,
        playerStats: trackedBard(5),
        campaignName,
        allyName: 'HexWarlock',
        halfSpeed: 15,
        noOAs: true,
      });

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Inspiring Movement',
          description: 'Inspiring Movement could not be used — its stored bardicInspirationUses counter is invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Inspiring Movement uses gate — bardicInspirationUses is not a finite number (corrupt stored bucket or corrupt uses max):',
        'Bard',
        { stored, usesMax: 5 },
      );
      // Zero-write census: no uses spend, no movement stamps, no expirations,
      // no log row.
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ── applyInspiringMovement — Agile Strikes chain ───────────────

describe('applyInspiringMovement — Agile Strikes chain', () => {
  // Owner ruling 1.5 migration (2026-12-21): the fixture previously relied on
  // the DELETED `|| 6` chain default (no class data at all). The chain now
  // dispatches the DATA's die — the fixture carries a valid level-matching die.
  const agilePlayer = () => makePlayerStats({
    name: 'Bard',
    class: { name: 'Bard', class_levels: [{ level: 3, bardic_die: 8 }] },
    automation: { passives: [{ type: 'passive_rule', effect: 'agile_strike' }] },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(5);
    damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary([]));
  });

  it('skips agile_strike entirely when no enemy target is resolved', async () => {
    damageUtils.getTargetFromAttacker.mockReturnValue(null);

    const result = await applyInspiringMovement({
      action: make2024Action(),
      playerStats: agilePlayer(),
      campaignName,
      allyName: 'HexWarlock',
      halfSpeed: 15,
      noOAs: true,
    });

    expect(automationIndex.executeHandler).not.toHaveBeenCalled();
    expect(result.payload.name).toBe('Inspiring Movement');
    expect(result.payload.description).not.toContain('No target selected');
  });

  it('appends the agile strike result but keeps the Inspiring Movement popup when a target exists', async () => {
    damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Wight 1' });
    automationIndex.executeHandler.mockResolvedValue({
      type: 'popup',
      payload: { type: 'automation_info', name: 'Agile Strikes', description: 'Hit for 5 Bludgeoning damage' },
    });

    const result = await applyInspiringMovement({
      action: make2024Action(),
      playerStats: agilePlayer(),
      campaignName,
      allyName: 'HexWarlock',
      halfSpeed: 15,
      noOAs: true,
    });

    // Chain composition owned by this seam: the DATA's bardic die (owner
    // ruling 1.5 — the `|| 6` default is DELETED), dispatched via registry.
    expect(automationIndex.executeHandler).toHaveBeenCalledWith(
      { name: 'Agile Strikes', automation: { type: 'agile_strike', bardicDie: 8 } },
      expect.objectContaining({ name: 'Bard' }),
      campaignName,
      null
    );
    expect(result.payload.name).toBe('Inspiring Movement');
    expect(result.payload.description).toContain('HexWarlock');
    expect(result.payload.description).toContain('Agile Strikes: Hit for 5 Bludgeoning damage');
  });

  // Owner ruling 1.5 (2026-12-21, Theme-1 die family — NEW): an absent or
  // corrupt Bardic Inspiration die SKIPS the Agile Strikes chain with a loud
  // console.error — the Inspiring Movement result stands, ZERO writes (no
  // strike dispatched, no fabricated d6 attack).
  it.each([
    ['class data is missing', undefined, undefined],
    ['the level-matching die is a corrupt 0', [{ level: 3, bardic_die: 0 }], 0],
    ['the 5e class_specific die is non-numeric', [{ level: 3, class_specific: { bardic_inspiration_die: 'abc' } }], 'abc'],
    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
    // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
    // isFinite (the finite-and-positive contract admitted it before).
    ['the flat bardic_die is a FRACTIONAL 1.5', [{ level: 3, bardic_die: 1.5 }], 1.5],
  ])('skips the Agile Strikes chain with a loud refusal when %s', async (_label, classLevels, rawDie) => {
    damageUtils.getTargetFromAttacker.mockReturnValue({ name: 'Wight 1' });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await applyInspiringMovement({
        action: make2024Action(),
        playerStats: makePlayerStats({
          name: 'Bard',
          ...(classLevels === undefined ? {} : { class: { name: 'Bard', class_levels: classLevels } }),
          automation: { passives: [{ type: 'passive_rule', effect: 'agile_strike' }] },
        }),
        campaignName,
        allyName: 'HexWarlock',
        halfSpeed: 15,
        noOAs: true,
      });

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[reactionBonusHandler] Refusing Agile Strikes chain — Bardic Inspiration die is missing or corrupt:',
        'Bard', rawDie,
      );
      expect(automationIndex.executeHandler).not.toHaveBeenCalled();
      expect(result.payload.name).toBe('Inspiring Movement');
      expect(result.payload.description).not.toContain('Agile Strikes');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});