// @maintained-by-ai 2026-11-28
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Lane: buildAttackRollDamageSteps() idx 16 + 17 ─────────────────────────
// attackRollDamageSteps.js:25-26 composes:
//   idx 16 buildOverchannelStep()     (attackRollPostDamage.js:157-220)
//   idx 17 buildProceedToDamageStep() (attackRollPostDamage.js:371-388)
// Behavioral coverage only; names/subscribe/emit composition is cited to
// attackRollDamageSteps.test.js (structural lane, :189-190).
// The poisoned-weapons save flow (attackRollPostDamage.js:183-327) has NO
// other step-level coverage in the repo (grep poisonedWeaponsActive: UI-only)
// — this file is its CANON owner. Prompts await an event, never a timer.
// CANON (#2205-#2209): runtime fakes are an argument-keyed strict store that
// THROWS on unknown read-key/write-key bytes and off-lane campaign writes.
// Real getRuntimeValue is 2-param (characterKey, propertyName): the source's
// 3rd campaignName arg is a documented ignored quirk, so reads ignore it —
// writes pin the campaign byte. Transport/addEntry payloads pinned as full
// bytes, never objectContaining, on this lane.
// Fold-cut map (old → new):
//   overchannel condition x4            → condition truth table (1)
//   overchannel dice formulas x3      → replaced-oracle table: ROLL_TABLE maps
//                                         formula → exact total, never re-parsed (#1032)
//   'logs a damage entry' + 'calls applyDamageToTarget' → exact per-row payloads (#829)
//   'handles null rollExpression'     → RETIRED by #1044-attack-twin refusal battery
//                                         (old pin asserted the free ride: {data:{}} on
//                                         cost-null; now strip-and-flag x2 + abort x1)
//   proceed condition x5              → condition truth table (1)
//   'calls proceedWithDamage...' + 'returns _done' → one exact-handoff test (#951)
// Added (CANON, own lane): poisoned-weapons save fail/save/miss arms.

// ── Strict runtime store (#2205-#2209): only this lane's real traffic ──────
// Reads: (playerName, poisonedWeaponsActive), (campaign, lastAttack) x2,
// (characters, characters), (Thorin, currentHitPoints/tempHp) player-leg
// poison face. Writes: dose-clear + lastAttack secondary record + player-leg
// tempHp/HP bucket writes.
const CAMPAIGN = 'test-campaign';
const runtimeStore = new Map(); // `${owner}|${key}` → value
const READ_KEYS = new Set([
  'TestChar|poisonedWeaponsActive',
  'campaign|lastAttack',
  'characters|characters',
  'Thorin|currentHitPoints',
  'Thorin|tempHp',
]);
const WRITE_KEYS = new Set([
  'TestChar|poisonedWeaponsActive',
  'campaign|lastAttack',
  'Thorin|currentHitPoints',
  'Thorin|tempHp',
]);

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../dice/diceRoller.js', () => {
  // Deterministic replaced-oracle table (#1032): stub die value 7 on d12
  // (2d12→14, 4d12→28, 9d12→63), 5 on d8 (#1026 convention 2d8→10).
  const ROLL_TABLE = {
    '2d12': { total: 14, rolls: [7, 7], modifier: 0 },
    '4d12': { total: 28, rolls: [7, 7, 7, 7], modifier: 0 },
    '9d12': { total: 63, rolls: [7, 7, 7, 7, 7, 7, 7, 7, 7], modifier: 0 },
    '2d8': { total: 10, rolls: [5, 5], modifier: 0 },
  };
  return {
    ROLL_TABLE,
    rollExpression: vi.fn((formula) => {
      if (!ROLL_TABLE[formula]) throw new Error(`unexpected roll in endgame lane: ${formula}`);
      return ROLL_TABLE[formula];
    }),
    // Tripwires: named exports required by attackRollDamageCalc/attackRollBonuses
    // module bindings — must never roll in this lane (#1027 sentinels).
    rollExpressionDoubled: vi.fn(() => { throw new Error('crit doubling must not roll in endgame lane'); }),
    rollExpressionMaximized: vi.fn(() => { throw new Error('maximize must not roll in endgame lane'); }),
    parseConstant: vi.fn(() => { throw new Error('parseConstant must not run in endgame lane'); }),
  };
});

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => { throw new Error('round lookup must not run in endgame lane'); }),
  loadCombatSummary: vi.fn((campaignName) => {
    if (campaignName !== CAMPAIGN) throw new Error(`unexpected summary-load campaign: ${campaignName}`);
    return Promise.resolve({ summaryId: 'cs-1' });
  }),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((owner, key) => {
    const id = `${owner}|${key}`;
    if (!READ_KEYS.has(id)) throw new Error(`unexpected runtime read: ${id}`);
    return runtimeStore.get(id) ?? null;
  }),
  setRuntimeValue: vi.fn((owner, key, value, campaignName) => {
    const id = `${owner}|${key}`;
    if (!WRITE_KEYS.has(id)) throw new Error(`unexpected runtime write: ${id}`);
    if (campaignName !== CAMPAIGN) throw new Error(`unexpected write campaign: ${campaignName}`);
    if (value === null) runtimeStore.delete(id);
    else runtimeStore.set(id, value);
  }),
  setRuntimeObject: vi.fn(() => { throw new Error('setRuntimeObject must not run in endgame lane'); }),
}));

vi.mock('../../combat/automation/automationService.js', () => ({
  hasTwoWeaponFighting: vi.fn(() => false),
  collectWeaponMastery: vi.fn(),
}));

vi.mock('../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => ({ finalDamage: 42 })),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getAttackRiderOptions: vi.fn(() => Promise.resolve([])),
  getAttackRiderOptionsByContext: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
  hasBardicInspirationOffense: vi.fn(() => false),
  getBardicInspirationDieSize: vi.fn(() => null),
}));

vi.mock('../../automation/common/buffToggle.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: () => 'test-guid-123' },
}));

vi.mock('./features/index.js', () => ({
  featureModules: [],
}));

vi.mock('../../automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(() => ({ promptId: 'prompt-1', promise: Promise.resolve({ success: true }) })),
}));

vi.mock('../../combat/conditions/conditionSaveService.js', () => ({
  addCondition: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { rollExpression, rollExpressionDoubled, rollExpressionMaximized, ROLL_TABLE } = await import('../../dice/diceRoller.js');
const { loadCombatSummary } = await import('../../encounters/combatData.js');
const { addEntry } = await import('../../ui/logService.js');
const { applyDamageToTarget } = await import('../../rules/combat/applyDamage.js');
const { setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { createSaveListener } = await import('../../automation/common/savePrompt.js');
const { addCondition } = await import('../../combat/conditions/conditionSaveService.js');

// ── Helpers ───────────────────────────────────────────────────────

function makeCtx(overrides = {}) {
  return {
    attack: {},
    playerStats: {
      name: 'TestChar',
      abilities: [{ name: 'Strength', bonus: 3 }],
      automation: { actions: [], passives: [] },
      level: 5,
      proficiency: 3,
    },
    proceedWithDamage: vi.fn(),
    campaignName: 'test-campaign',
    ...overrides,
  };
}

// Arms the poisoned-weapons feature on the strict store: dose active, last
// attack recorded, save listener resolving to `saveSucceeds`. `currentHp`
// overrides the goblin fixture's entry face (default 30 — the finite monster
// leg; the #384 corrupt-face rows seed non-finite bytes). Returns the target
// creature so tests can observe HP after the handler runs.
function armPoison({ hit = true, saveSucceeds = false, currentHp = 30 } = {}) {
  const goblin = { name: 'Goblin', currentHp };
  runtimeStore.set('TestChar|poisonedWeaponsActive', true);
  runtimeStore.set('campaign|lastAttack', {
    hit,
    targetName: 'Goblin',
    damageFormula: '1d8',
    modifier: 2,
    damageType: 'slashing',
    primaryDamageType: 'slashing',
    primaryDamage: 11,
    attackName: 'Poisoned Dagger',
  });
  createSaveListener.mockImplementation(() => ({
    promptId: 'prompt-1',
    promise: Promise.resolve({ success: saveSucceeds }),
  }));
  loadCombatSummary.mockResolvedValue({ creatures: [goblin] });
  return goblin;
}

// The lastAttack bytes as recordPoisonSecondaryDamage rewrites them after a
// failed save (armed fixture + secondary stamp, #815: actualDamage 0 + 10).
const lastAttackAfterPoison = {
  hit: true,
  targetName: 'Goblin',
  damageFormula: '1d8',
  modifier: 2,
  damageType: 'slashing',
  primaryDamageType: 'slashing',
  primaryDamage: 11,
  attackName: 'Poisoned Dagger',
  secondaryDamage: 10,
  secondaryDamageType: 'Poison',
  actualDamage: 10,
};

// DC 13 hand-derived once (#815): 8 + max(dex 2, int 1) + prof 3.
const poisonStats = {
  name: 'TestChar',
  abilities: [{ name: 'Dexterity', bonus: 2 }, { name: 'Intelligence', bonus: 1 }],
  automation: { actions: [], passives: [] },
  proficiency: 3,
};

// ── Tests ────────────────────────────────────────────────────────

describe('buildAttackRollDamageSteps — endgame (idx 16 overchannel, idx 17 proceedToDamage)', () => {
  let steps;

  beforeEach(() => {
    vi.resetAllMocks();
    runtimeStore.clear();
    steps = buildAttackRollDamageSteps();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('overchannel step (idx 16)', () => {
    it('condition truth table: fires only when active AND useCount > 1', () => {
      const rows = [
        [{ overchannelActive: true, overchannelUseCount: 2 }, true],
        [{ overchannelActive: true, overchannelUseCount: 3 }, true],
        [{ overchannelActive: false, overchannelUseCount: 2 }, false],
        [{ overchannelActive: true, overchannelUseCount: 1 }, false],
        [{ overchannelActive: true, overchannelUseCount: 0 }, false],
        [{ overchannelActive: true, overchannelUseCount: undefined }, false],
      ];
      for (const [ctxOverrides, expected] of rows) {
        expect(steps[16].condition(makeCtx(ctxOverrides))).toBe(expected);
      }
    });

    it('CLA-244 RAW: rolls max(2,useCount)*spellLevel d12, applies exact table total, logs exact entry', async () => {
      // Hand-derived once (#815): useCount 2, lvl 1 → 2*1=2; 2, 2 → 4; 3, 3 → 9.
      const rows = [
        { overchannelUseCount: 2, overchannelSpellLevel: 1, formula: '2d12' },
        { overchannelUseCount: 2, overchannelSpellLevel: 2, formula: '4d12' },
        { overchannelUseCount: 3, overchannelSpellLevel: 3, formula: '9d12' },
      ];
      for (const { formula, ...ctxOverrides } of rows) {
        vi.clearAllMocks();
        const roll = ROLL_TABLE[formula]; // byte→total lookup, never re-parse (#1032)
        const ctx = makeCtx({ overchannelActive: true, ...ctxOverrides });

        const result = await steps[16].handler(ctx);

        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith(formula);
        expect(applyDamageToTarget).toHaveBeenCalledWith(
          { summaryId: 'cs-1' },
          'TestChar',
          roll.total,
          ['Necrotic'],
          { campaignName: 'test-campaign', characters: null, ignoreResistance: true, attackerName: 'TestChar' },
        );
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
          type: 'roll',
          characterName: 'TestChar',
          rollType: 'overchannel-damage',
          name: 'Overchannel',
          formula,
          rolls: roll.rolls,
          total: roll.total,
          modifier: 0,
          damageType: 'Necrotic',
          targetName: 'TestChar',
          finalDamage: 42,
          note: 'Overchannel self-damage (ignores resistance/immunity)',
        });
        expect(result).toEqual({ data: {} });
      }
    });

    it('#1044-attack-twin null cost roll refuses the metamagic: loud console.error + §5 refusal log + stripped base bytes (never the old {data:{}} free ride)', async () => {
      // RETIRED defect pin ('null roll → zero writes, empty data'): it asserted the
      // free ride — { data: {} } on cost-null fired 'damage:ready' and let
      // proceedToDamage land the UPSTREAM maximized bytes (rollBaseDamage
      // attackRollDamageCalc.js :85-88 baked 8x6=48 into ctx.total) with zero
      // necrotic self-damage paid. Honest shape now: strip-and-flag (fix#70 recipe).
      // Proof of the strip is the handoff landing on the plain base 30, not 48
      // (5+4+3+6+2+1+6+3=30, #815 hand-derived once), overchannelActive flipped to
      // false, overchannelRefused flagged. Costs nothing: no applyDamageToTarget,
      // no self-hit log, no maximizer/doubled contact, no runtime-latch burn
      // (#950/#1026 zero-applied-must-not-burn; useCount owned upstream).
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      rollExpression
        .mockImplementationOnce(() => null) // cost '2d12' fails
        .mockImplementationOnce(() => ({ total: 30, rolls: [5, 4, 3, 6, 2, 1, 6, 3], modifier: 0 })); // base '8d6'
      const ctx = makeCtx({
        overchannelActive: true,
        overchannelUseCount: 2,
        overchannelSpellLevel: 1,
        formula: '8d6',
        total: 48,
        rolls: [6, 6, 6, 6, 6, 6, 6, 6],
        modifier: 0,
      });

      const result = await steps[16].handler(ctx);

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Overchannel cost roll failed (2d12)'));
      expect(rollExpression).toHaveBeenCalledTimes(2); // cost, then plain base — never doubled (not a crit)
      expect(rollExpression).toHaveBeenNthCalledWith(1, '2d12');
      expect(rollExpression).toHaveBeenNthCalledWith(2, '8d6');
      expect(addEntry).toHaveBeenCalledTimes(1); // refusal only — never a costed-hit double log
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'automation',
        characterName: 'TestChar',
        automationType: 'overchannel_refused',
        abilityName: 'Overchannel',
        note: 'overchannel_refused',
        reason: 'cost roll failed (2d12)',
        description: 'Overchannel refused (cost roll failed: 2d12) — maximized bonus stripped, attack lands at base dice for 30. No necrotic self-damage rolled.',
        timestamp: expect.any(Number),
      });
      expect(result).toEqual({
        data: { formula: '8d6', total: 30, rolls: [5, 4, 3, 6, 2, 1, 6, 3], modifier: 0, overchannelActive: false, overchannelRefused: true },
      });
      expect(loadCombatSummary).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(rollExpressionMaximized).not.toHaveBeenCalled();
      expect(rollExpressionDoubled).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('#1044-attack-twin crit-refusal re-rolls through the doubling dispatcher: full refusal-log bytes, doubled total, single-set rolls', async () => {
      // overchannel beat crit upstream (maximized 4x6=24 carried in ctx.total); once
      // refused, the base is the CRIT cast: doubled 15x2=30 (5+4+3+3=15, #815),
      // rolls single set [5,4,3,3] — exact shape rollBaseDamage :88 would have
      // emitted without overchannel. 24→30 proves the doubled dispatcher ran.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      rollExpression.mockImplementationOnce(() => null); // cost '4d12' fails
      rollExpressionDoubled.mockImplementationOnce(() => ({ total: 30, rolls: [5, 4, 3, 3], doubledRolls: [5, 4, 3, 3, 5, 4, 3, 3], modifier: 0 }));
      const ctx = makeCtx({
        overchannelActive: true,
        overchannelUseCount: 2,
        overchannelSpellLevel: 2,
        isCrit: true,
        formula: '4d6',
        total: 24,
        rolls: [6, 6, 6, 6],
        modifier: 0,
      });

      const result = await steps[16].handler(ctx);

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Overchannel cost roll failed (4d12)'));
      expect(rollExpressionDoubled).toHaveBeenCalledWith('4d6');
      expect(rollExpression).toHaveBeenCalledTimes(1); // cost only — base went through the doubled dispatcher
      expect(rollExpressionMaximized).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'automation',
        characterName: 'TestChar',
        automationType: 'overchannel_refused',
        abilityName: 'Overchannel',
        note: 'overchannel_refused',
        reason: 'cost roll failed (4d12)',
        description: 'Overchannel refused (cost roll failed: 4d12) — maximized bonus stripped, attack lands at base dice for 30. No necrotic self-damage rolled.',
        timestamp: expect.any(Number),
      });
      expect(result).toEqual({
        data: { formula: '4d6', total: 30, rolls: [5, 4, 3, 3], modifier: 0, overchannelActive: false, overchannelRefused: true },
      });
      expect(loadCombatSummary).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('#1044-attack-twin double-failure resolves null — fix#69 abort token, never {data:{}}; refusal logged with abort wording', async () => {
      // Cost '2d12' AND base 'gibberish' both fail. Nothing honest exists to hand
      // steps[17] proceedToDamage — the old {data:{}} would have fired 'damage:ready'
      // with the maximized total. null breaks the chain (actionPipeline.js:36).
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      rollExpression
        .mockImplementationOnce(() => null) // cost roll fails
        .mockImplementationOnce(() => null); // base re-roll fails too
      const ctx = makeCtx({
        overchannelActive: true,
        overchannelUseCount: 2,
        overchannelSpellLevel: 1,
        formula: 'gibberish',
        total: 48,
        rolls: [6, 6, 6, 6, 6, 6, 6, 6],
        modifier: 0,
      });

      await expect(steps[16].handler(ctx)).resolves.toBeNull();

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Overchannel cost roll failed (2d12)'));
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'automation',
        characterName: 'TestChar',
        automationType: 'overchannel_refused',
        abilityName: 'Overchannel',
        note: 'overchannel_refused',
        reason: 'cost roll failed (2d12)',
        description: 'Overchannel refused (cost roll failed: 2d12) and base damage (gibberish) could not be rolled — attack aborted, no damage applied.',
        timestamp: expect.any(Number),
      });
      expect(loadCombatSummary).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  describe('proceedToDamage step (idx 17)', () => {
    it('condition truth table: gates on formula != null (0 proceeds; null/undefined withheld)', () => {
      const rows = [
        [{ formula: '1d6' }, true],
        [{ formula: 0 }, true],
        [{ formula: 10 }, true],
        [{}, false],
        [{ formula: null }, false],
      ];
      for (const [ctxOverrides, expected] of rows) {
        expect(steps[17].condition(makeCtx(ctxOverrides))).toBe(expected);
      }
    });

    it('hands off exact payload (incl. critLabels) to proceedWithDamage, returns _done; unarmed → zero save writes', async () => {
      const ctx = makeCtx({
        attack: { name: 'Greataxe', damage: '1d12' },
        formula: '1d12+4',
        total: 16,
        rolls: [12, 4],
        modifier: 4,
        critLabels: 'Natural 20',
      });

      const result = await steps[17].handler(ctx);

      expect(ctx.proceedWithDamage).toHaveBeenCalledWith({
        attack: { name: 'Greataxe', damage: '1d12' },
        formula: '1d12+4',
        total: 16,
        rolls: [12, 4],
        modifier: 4,
        critLabels: 'Natural 20',
        pipelineCtx: ctx,
      });
      expect(result).toEqual({ data: { _done: true } });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('poison armed, hit, failed save → exact CON prompt (DC 13), dose spent, 2d8 Poison secondary, HP 30→20, Poisoned applied', async () => {
      const goblin = armPoison({ saveSucceeds: false });
      const ctx = makeCtx({
        formula: '1d8+2',
        total: 11,
        rolls: [5, 6],
        modifier: 2,
        playerStats: poisonStats,
      });

      const result = await steps[17].handler(ctx);

      expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        attackerName: 'TestChar',
        damageFormula: '1d8+2',
        damageType: 'slashing',
        rawDamage: 11,
        sourceName: 'Poisoned Dagger',
      });
      expect(ctx.proceedWithDamage).toHaveBeenCalledTimes(1);
      expect(ctx.autoDamageSecondaryFormula).toBe('2d8');
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
      expect(ctx.autoDamageSecondaryDamageType).toBe('Poison');
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('2d8');
      expect(goblin.currentHp).toBe(20); // 30 − 10 (2d8 table total, unreduced)
      expect(setRuntimeValue).toHaveBeenCalledTimes(2); // dose-clear + secondary record
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', lastAttackAfterPoison, 'test-campaign');
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
        creatureName: 'Goblin',
        conditionDef: { key: 'poisoned', label: 'Poisoned' },
        ability: 'CON',
        dc: 13,
        campaignName: 'test-campaign',
      }));
      expect(addEntry).toHaveBeenCalledTimes(2); // prompt row + ability_use row, nothing else
      expect(addEntry).toHaveBeenNthCalledWith(1, 'test-campaign', {
        type: 'save_result',
        characterName: 'TestChar',
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        description: 'Poisoned weapon: Goblin must make a DC 13 CON save or take slashing damage plus 2d8 Poison damage and gain the Poisoned condition until the end of your next turn.',
        success: null,
      });
      expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Poisoned Weapons',
        description: 'Poison dose triggered on Goblin — target failed CON save (DC 13), took 10 Poison damage (plus 11 slashing damage) and gained Poisoned condition.',
        targetName: 'Goblin',
      });
      expect(ctx.proceedWithDamage.mock.invocationCallOrder[0]).toBeLessThan(addCondition.mock.invocationCallOrder[0]);
      expect(result).toEqual({ data: { _done: true } });
    });

    it('poison armed, hit, saved → dose spent (single write), prompt row only, no secondary, no condition, HP untouched', async () => {
      const goblin = armPoison({ saveSucceeds: true });
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

      const result = await steps[17].handler(ctx);

      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(ctx.autoDamageSecondaryFormula).toBeUndefined();
      expect(rollExpression).not.toHaveBeenCalled();
      expect(addCondition).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'save_result',
        characterName: 'TestChar',
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        description: 'Poisoned weapon: Goblin must make a DC 13 CON save or take slashing damage plus 2d8 Poison damage and gain the Poisoned condition until the end of your next turn.',
        success: null,
      });
      expect(goblin.currentHp).toBe(30);
      expect(ctx.proceedWithDamage).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ data: { _done: true } });
    });

    it('poison armed but attack missed → no prompt, zero writes, damage still handed off', async () => {
      armPoison({ hit: false });
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

      const result = await steps[17].handler(ctx);

      expect(createSaveListener).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(ctx.proceedWithDamage).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ data: { _done: true } });
    });

    // ── Poisoned-weapons PLAYER-leg HP write (applyPoisonHpDamage's isPlayer
    // branch — the NaN-GATE #377 raw-read face). The goblin rows above ride the
    // MONSTER leg (combatSummary currentHp); these rows pin the runtime-bucket
    // leg: a corrupt currentHitPoints bucket refuses loudly with ZERO bucket
    // writes (no tempHp decrement, no NaN re-stamp — the refusal precedes the
    // absorb leg), while finite and numeric-string faces ride untouched.
    function armPoisonOnPlayer({ currentHitPoints, tempHp } = {}) {
      runtimeStore.set('TestChar|poisonedWeaponsActive', true);
      runtimeStore.set('campaign|lastAttack', {
        hit: true,
        targetName: 'Thorin',
        damageFormula: '1d8',
        modifier: 2,
        damageType: 'slashing',
        primaryDamageType: 'slashing',
        primaryDamage: 11,
        attackName: 'Poisoned Dagger',
      });
      if (currentHitPoints !== undefined) runtimeStore.set('Thorin|currentHitPoints', currentHitPoints);
      if (tempHp !== undefined) runtimeStore.set('Thorin|tempHp', tempHp);
      createSaveListener.mockImplementation(() => ({
        promptId: 'prompt-1',
        promise: Promise.resolve({ success: false }),
      }));
      loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Thorin', type: 'player' }] });
    }

    const playerPoisonCtx = () => makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

    it.each([
      { desc: "string 'abc' bucket", seed: 'abc' },
      { desc: 'NaN bucket', seed: NaN },
      { desc: 'Infinity bucket', seed: Infinity },
    ])('player leg, corrupt $desc → loud refusal, ZERO Thorin writes (no tempHp decrement, no NaN re-stamp); dose/record/condition legs still run', async ({ seed }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoisonOnPlayer({ currentHitPoints: seed, tempHp: 4 });
      const ctx = playerPoisonCtx();

      const result = await steps[17].handler(ctx);

      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Refusing poison HP damage');
      expect(errSpy.mock.calls[0][1]).toBe('Thorin');
      expect(errSpy.mock.calls[0][2]).toBe(seed);
      // Zero-write census on the corrupt face: the only writes are the dose-clear
      // + lastAttack secondary record (separate legs); Thorin's bucket keys are
      // never touched — tempHp stays 4 (the refusal precedes the absorb leg) and
      // currentHitPoints keeps its corrupt byte (never re-stamped NaN).
      expect(setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(setRuntimeValue.mock.calls.filter(c => c[0] === 'Thorin')).toEqual([]);
      expect(runtimeStore.get('Thorin|currentHitPoints')).toBe(seed);
      expect(runtimeStore.get('Thorin|tempHp')).toBe(4);
      // The refusal is the HP leg's own: the dose/record/condition legs still run.
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({ creatureName: 'Thorin' }));
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
      expect(result).toEqual({ data: { _done: true } });
    });

    it('player leg, finite face untouched: 30 − 10 poison → 20 written, guard silent, absent tempHp never written', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoisonOnPlayer({ currentHitPoints: 30 });

      await steps[17].handler(playerPoisonCtx());

      expect(errSpy).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledTimes(3); // dose-clear + lastAttack record + HP write
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 20, 'test-campaign');
      expect(runtimeStore.get('Thorin|currentHitPoints')).toBe(20);
      expect(runtimeStore.has('Thorin|tempHp')).toBe(false);
    });

    it("player leg, numeric-string face untouched: '30' rides the same arithmetic (guard checks finiteness, not typeof)", async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoisonOnPlayer({ currentHitPoints: '30' });

      await steps[17].handler(playerPoisonCtx());

      expect(errSpy).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 20, 'test-campaign');
      expect(runtimeStore.get('Thorin|currentHitPoints')).toBe(20);
    });

    it('player leg, tempHp absorb face untouched on a finite bucket: 4 temp absorbs, HP 30 → 24, both bucket writes land', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoisonOnPlayer({ currentHitPoints: 30, tempHp: 4 });

      await steps[17].handler(playerPoisonCtx());

      expect(errSpy).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledTimes(4); // dose-clear + lastAttack + tempHp + HP
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'tempHp', 0, 'test-campaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 24, 'test-campaign');
    });

    // ── Poisoned-weapons MONSTER-leg HP write (applyPoisonHpDamage's else
    // branch — the NaN-GATE #384 raw-read face, the remaining unguarded sibling
    // of the #377 player-leg guard in the SAME function). The goblin rows above
    // pin the FINITE monster face (30 → 20, byte-identical untouched proof);
    // these rows pin the corrupt-face refusal: a non-finite currentHp on the
    // combatSummary entry refuses loudly with ZERO writes — the entry keeps its
    // corrupt byte, never re-stamped NaN — while the caller's dose/record/
    // condition legs still run (the #377 player-leg trace's refusal shape).
    function armPoisonOnMonster({ currentHp }) {
      return armPoison({ saveSucceeds: false, currentHp });
    }

    it.each([
      { desc: "string 'abc' entry", seed: 'abc' },
      { desc: 'NaN entry', seed: NaN },
      { desc: 'Infinity entry', seed: Infinity },
    ])('monster leg, corrupt $desc → loud refusal, entry keeps its corrupt byte (never re-stamped NaN); dose/record/condition legs still run', async ({ seed }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const goblin = armPoisonOnMonster({ currentHp: seed });
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

      const result = await steps[17].handler(ctx);

      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Refusing poison HP damage');
      expect(errSpy.mock.calls[0][1]).toBe('Goblin');
      expect(errSpy.mock.calls[0][2]).toBe(seed);
      // Zero-write census on the corrupt face: the only writes are the dose-clear
      // + lastAttack secondary record (separate legs — the monster leg never
      // touches the runtime store for HP, the entry IS the holder); the entry's
      // currentHp keeps its corrupt byte — `Math.max(0, corrupt - 10)` would
      // have re-stamped NaN on the SAME entry.
      expect(setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', lastAttackAfterPoison, 'test-campaign');
      expect(goblin.currentHp).toBe(seed);
      // The refusal is the HP leg's own: the dose/record/condition legs still run.
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({ creatureName: 'Goblin' }));
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
      expect(result).toEqual({ data: { _done: true } });
    });

    it("monster leg, numeric-string face untouched: '30' rides the same arithmetic (guard checks finiteness, not typeof)", async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const goblin = armPoisonOnMonster({ currentHp: '30' });

      await steps[17].handler(makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats }));

      expect(errSpy).not.toHaveBeenCalled();
      expect(goblin.currentHp).toBe(20); // '30' − 10 (2d8 table total) — Number() coerces, the write lands a number
      expect(setRuntimeValue).toHaveBeenCalledTimes(2); // dose-clear + secondary record — HP rides the entry, not the store
    });

    // fixpass#396: the ABSENT-entry face of the monster leg — targetName not on
    // the board (SP-114 summon vanish after the main damage killed it, or a
    // mid-save board edit). The lookup optional-chains, so `creature` arrives
    // undefined and the leg used to THROW a TypeError that stalled the pipeline
    // (actionPipeline has no try/catch). The honest shape: loud refusal, no
    // throw, the step completes; the caller's dose/record/condition legs still
    // run (the #377/#384 refusal shape — addCondition's own absence handling
    // covers the condition leg).
    it('monster leg, absent target (name not on the board) → loud refusal, no TypeError, step completes; dose/record/condition legs still run', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeStore.set('TestChar|poisonedWeaponsActive', true);
      runtimeStore.set('campaign|lastAttack', {
        hit: true,
        targetName: 'Goblin',
        damageFormula: '1d8',
        modifier: 2,
        damageType: 'slashing',
        primaryDamageType: 'slashing',
        primaryDamage: 11,
        attackName: 'Poisoned Dagger',
      });
      createSaveListener.mockImplementation(() => ({
        promptId: 'prompt-1',
        promise: Promise.resolve({ success: false }),
      }));
      loadCombatSummary.mockResolvedValue({ creatures: [] }); // the board carries no Goblin
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

      const result = await steps[17].handler(ctx);

      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Refusing poison HP damage');
      expect(errSpy.mock.calls[0][0]).toContain('combatSummary entry absent');
      expect(errSpy.mock.calls[0][1]).toBe('Goblin');
      // The step's honest outcome: it completes — the chain continues (no
      // unhandled TypeError stalling the mastery tail).
      expect(result).toEqual({ data: { _done: true } });
      // The caller's dose/record/condition legs still run: dose-clear +
      // lastAttack secondary record are the only writes; the condition leg
      // rides (its own absence handling no-ops on the empty board).
      expect(setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack', lastAttackAfterPoison, 'test-campaign');
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({ creatureName: 'Goblin' }));
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
    });
  });
});
