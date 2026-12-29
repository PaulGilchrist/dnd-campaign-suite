// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 09:23:31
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
// Added (run2#2266): poison dose roll null-face refusal pin (no-fallback law —
// the '|| 7' fabrication site now refuses loudly; zero damage writes).
// Added (fixpass#483): poison immune-face honest-claim pin (the `0 ||`
// falsy-conflation row claimed the raw rolled dose while the >0 gate skipped
// the HP write; the row now claims 0 Poison — resisted, exact bytes +
// zero-damage-write census; the unconditional condition leg still applies and
// is still claimed honestly).
// Added (family lane 2026-12-29): poison DC corrupt-row refusal battery
// (Class A no-fallback — resolvePoisonSaveDc inspects BOTH ability rows + PB
// directly; refusal fires before the prompt with zero writes and the
// poisonedWeaponsActive latch STAYS armed).
// Fold-cut map (2026-12-24 trim pass, old → new):
//   fixpass#651 resolved-finalDamage row → folded into the CLA-244 table
//                                         (per-row resolved engine value; the
//                                         no-await mutant still stamps
//                                         undefined → RED, and a hardcoded
//                                         finalDamage constant → RED)
//   no-'weapon' type faces x2            → one it.each (both-keys-absent /
//                                         race-face rows, per-row copy legs)
//   player finite + numeric-string      → one it.each (same expectations)
//   refusal table 'explicit null' row   → dropped: the strict store's `?? null`
//                                         makes it byte-identical to the
//                                         absent-bucket row (same path).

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
  // fixpass#651 (async-propagation trio site 3, #630 test idiom): the real engine
  // is ASYNC (applyDamage.js:1286) — a SYNC mock hides the un-awaited shape (the
  // census class): under no-await the log row stamps finalDamage: undefined and
  // the CLA-244 pin below goes RED. Async face only.
  applyDamageToTarget: vi.fn(async () => ({ finalDamage: 42 })),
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
// leg; the #384 corrupt-face rows seed non-finite bytes). `immunities` adds
// the defense face (fixpass#483: ['Poison'] resolves the dose to 0 — the
// immune face); absent = no key, every pre-existing fixture stays byte-identical.
// Returns the target creature so tests can observe HP after the handler runs.
function armPoison({ hit = true, saveSucceeds = false, currentHp = 30, immunities } = {}) {
  const goblin = immunities ? { name: 'Goblin', currentHp, immunities } : { name: 'Goblin', currentHp };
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

    // fixpass#651 (async-propagation trio site 3 — the log-row face): the engine is
    // ASYNC (applyDamage.js:1286); the site used to stamp `finalDamage: app?.finalDamage`
    // on the UN-AWAITED result — the row ALWAYS carried undefined. Each row below seeds
    // a DISTINCT resolved engine value (mockResolvedValueOnce), so the row pin proves
    // it reads the engine result, never a constant. Mutant-discriminating both ways:
    // drop the await → the row stamps undefined (Promise face) → RED; hardcode a
    // finalDamage constant → rows 2-3 (17/3 ≠ the factory's 42) → RED.
    // #52 family (Class-C — the #897 Contact Patron template): the step used
    // to hardcode `characters: null` into the engine's player branch
    // (findPlayerStatsForTarget, applyDamage.js:1467 → :1360) — the old
    // `characters: null` contract pin at the apply call below is RETIRED
    // (it masked the TypeError face). The step now forwards the REAL party
    // list — this file's canonical runtime-store read — pinned as exact bytes.
    it('CLA-244 RAW: rolls max(2,useCount)*spellLevel d12, applies exact table total, logs exact entry stamping the RESOLVED engine finalDamage', async () => {
      // Hand-derived once (#815): useCount 2, lvl 1 → 2*1=2; 2, 2 → 4; 3, 3 → 9.
      const partyList = [{ name: 'TestChar' }];
      runtimeStore.set('characters|characters', partyList);
      const rows = [
        { overchannelUseCount: 2, overchannelSpellLevel: 1, formula: '2d12', resolved: 42 },
        { overchannelUseCount: 2, overchannelSpellLevel: 2, formula: '4d12', resolved: 17 },
        { overchannelUseCount: 3, overchannelSpellLevel: 3, formula: '9d12', resolved: 3 },
      ];
      for (const { formula, resolved, ...ctxOverrides } of rows) {
        vi.clearAllMocks();
        applyDamageToTarget.mockResolvedValueOnce({ finalDamage: resolved });
        const roll = ROLL_TABLE[formula]; // byte→total lookup, never re-parse (#1032)
        const ctx = makeCtx({ overchannelActive: true, ...ctxOverrides });

        const result = await steps[16].handler(ctx);

        expect(rollExpression).toHaveBeenCalledTimes(1);
        expect(rollExpression).toHaveBeenCalledWith(formula);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledWith(
          { summaryId: 'cs-1' },
          'TestChar',
          roll.total,
          ['Necrotic'],
          { campaignName: 'test-campaign', characters: partyList, ignoreResistance: true, attackerName: 'TestChar' },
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
          finalDamage: resolved,
          note: 'Overchannel self-damage (ignores resistance/immunity)',
        });
        expect(result).toEqual({ data: {} });
      }
    });

    // #52 family (Class-C — the #897 Contact Patron template, the self-target
    // face): the step hardcoded `characters: null` into the engine's PLAYER
    // branch — findPlayerStatsForTarget (applyDamage.js:1467 → :1360
    // `characters.find`) TypeErrors on the caster's own player row, masked by
    // the engine mock and pinned as the "contract" at the old CLA-244 apply
    // pin (RETIRED above — the real-list bytes). The step now reads this
    // file's canonical runtime-store party-list read and refuses loudly when
    // it is absent: the pipeline's null = abort (actionPipeline.js:36, the
    // #1044 fix#69 token) is the EXPLICIT lane stop — { data: {} } would fire
    // 'damage:ready' and let proceedToDamage land unadjudicated damage.
    // Mutant: drop the guard → applyDamageToTarget fires (zero-write census
    // RED); return { data: {} } or undefined → the abort-token pin RED (only
    // literal null breaks the chain — undefined would throw on result.data).
    it.each([
      { desc: 'absent bucket (reads null)', seed: undefined },
      { desc: 'empty list', seed: [] },
    ])('overchannel self-damage REFUSED on a $desc character list — loud console.error, null abort token, zero writes, no throw (#52 family)', async ({ seed }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      if (seed !== undefined) runtimeStore.set('characters|characters', seed);
      const ctx = makeCtx({ overchannelActive: true, overchannelUseCount: 2, overchannelSpellLevel: 1 });

      await expect(steps[16].handler(ctx)).resolves.toBeNull();

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Overchannel self-damage REFUSED'));
      // Zero-write census on the refusal face: the guard fires before ANY
      // work — no summary load, no engine call, no log row, no store write.
      expect(loadCombatSummary).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      errSpy.mockRestore();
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
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({
        formula: '1d8+2',
        total: 11,
        rolls: [5, 6],
        modifier: 2,
        playerStats: poisonStats,
        setPopupHtml,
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
      // The popup claim still fires on the PRESENT face — the follow-on-1
      // suppression is absent-face-scoped only (full bytes per the lane law).
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Poisoned Weapons',
        description: '<strong>Goblin</strong> failed the CON save (DC 13).<br/>Took <strong>11 slashing</strong> + <strong>10 Poison</strong> = <strong>21 total damage</strong>.<br/><br/><em>Condition lasts until the end of your next turn.</em>',
      });
      expect(ctx.proceedWithDamage.mock.invocationCallOrder[0]).toBeLessThan(addCondition.mock.invocationCallOrder[0]);
      expect(result).toEqual({ data: { _done: true } });
    });

    // fixpass#628 (||-face sweep — no-fallback law on display faces, #469
    // absent-face precedent): the poison prompt's literal defaults
    // (|| '1d8' / || 'slashing' / || 'Weapon') fabricated prompt-copy legs AND
    // durable save_result ledger stamps whenever the lastAttack fields were
    // absent — the pipeline stamps lastAttack.damageFormula from
    // context.autoDamageFormula, which weapon attacks never set, so the '1d8+0'
    // face fired on EVERY weapon poison prompt. The honest absent face is null
    // (the save-prompt lane's own buildPromptPayload normalization; the stakes
    // line and the outcome row already handle null gracefully).
    // Mutant-discriminating: revert any literal → its field below goes RED.
    it('poison armed, lastAttack formula/type/name ABSENT → prompt config carries nulls — no fabricated 1d8/slashing/Weapon', async () => {
      runtimeStore.set('TestChar|poisonedWeaponsActive', true);
      runtimeStore.set('campaign|lastAttack', {
        hit: true,
        targetName: 'Goblin',
        primaryDamage: 11,
      });
      createSaveListener.mockImplementation(() => ({
        promptId: 'prompt-1',
        promise: Promise.resolve({ success: true }),
      }));
      loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', currentHp: 30 }] });
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats });

      const result = await steps[17].handler(ctx);

      expect(createSaveListener).toHaveBeenCalledWith('test-campaign', {
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        attackerName: 'TestChar',
        damageFormula: null,
        damageType: null,
        rawDamage: 11,
        sourceName: null,
      });
      expect(addEntry).toHaveBeenCalledTimes(1); // prompt row only — save succeeded, no outcome row
      expect(result).toEqual({ data: { _done: true } });
    });

    // fixpass#648 (sites A/B — display-literal fabrication, #628 sites 1-3
    // family): the prompt-row description and the outcome row/popup carried
    // `${lastAttack.damageType || 'weapon'}` / `lastAttack?.primaryDamageType
    // || 'weapon'` — fabricating a 'weapon' DAMAGE TYPE on every face where
    // the recorded attack carried none (the roll-phase writer stamps
    // damageType null for typeless attacks; primaryDamageType rides the
    // un-awaited proceedWithDamage handoff, absent on the common race face).
    // Honest shape: the prompt's own null-absent damageType (the
    // poisonSavePromptData fold) + gated copy legs — the type word drops, the
    // numeric claims stay (#480 numeric-default class). Mutant-discriminating:
    // revert either `|| 'weapon'` → the pinned rows claim 'weapon' (RED);
    // revert the fold to primaryDamageType-only → the race row loses
    // 'slashing' (RED); drop a type-leg gate → 'null' renders (RED).
    it.each([
      {
        desc: "damage type ABSENT (both keys)",
        lastAttack: { hit: true, targetName: 'Goblin', primaryDamage: 11 },
        promptTypeLeg: '',        // "take damage plus 2d8"
        outcomeTypeLeg: '',       // "(plus 11 damage)"
        popupTypeLeg: '',         // "<strong>11</strong>"
      },
      {
        desc: "primaryDamageType ABSENT but damageType 'slashing' present (the un-awaited-handoff race face)",
        lastAttack: { hit: true, targetName: 'Goblin', damageType: 'slashing', primaryDamage: 11 },
        promptTypeLeg: 'slashing ',
        outcomeTypeLeg: ' slashing',
        popupTypeLeg: ' slashing',
      },
    ])('poison armed, hit, failed save, $desc → NO fabricated \'weapon\' type in the prompt row, outcome row, or popup — type legs gate, numeric claims stay', async ({ lastAttack, promptTypeLeg, outcomeTypeLeg, popupTypeLeg }) => {
      runtimeStore.set('TestChar|poisonedWeaponsActive', true);
      runtimeStore.set('campaign|lastAttack', lastAttack);
      createSaveListener.mockImplementation(() => ({
        promptId: 'prompt-1',
        promise: Promise.resolve({ success: false }),
      }));
      loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', currentHp: 30 }] });
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats, setPopupHtml });

      const result = await steps[17].handler(ctx);

      expect(addEntry).toHaveBeenCalledTimes(2); // prompt row + ability_use row
      expect(addEntry).toHaveBeenNthCalledWith(1, 'test-campaign', {
        type: 'save_result',
        characterName: 'TestChar',
        targetName: 'Goblin',
        saveType: 'CON',
        saveDc: 13,
        description: `Poisoned weapon: Goblin must make a DC 13 CON save or take ${promptTypeLeg}damage plus 2d8 Poison damage and gain the Poisoned condition until the end of your next turn.`,
        success: null,
      });
      expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Poisoned Weapons',
        description: `Poison dose triggered on Goblin — target failed CON save (DC 13), took 10 Poison damage (plus 11${outcomeTypeLeg} damage) and gained Poisoned condition.`,
        targetName: 'Goblin',
      });
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Poisoned Weapons',
        description: `<strong>Goblin</strong> failed the CON save (DC 13).<br/>Took <strong>11${popupTypeLeg}</strong> + <strong>10 Poison</strong> = <strong>21 total damage</strong>.<br/><br/><em>Condition lasts until the end of your next turn.</em>`,
      });
      expect(result).toEqual({ data: { _done: true } });
    });

    // fixpass#483 (immune-face honesty — the no-fallback law's falsy-conflation
    // class): the IMMUNE face of the dose. The target carries Poison immunity,
    // so computePoisonDamageVsDefenses resolves actualPoisonDamage = 0 and the
    // `actualPoisonDamage > 0` gate SKIPS both the HP write and the lastAttack
    // secondary stamp. The old `took ${actualPoisonDamage || poisonDamage}` row
    // fell through `0 || 10` to the RAW rolled dose — claiming damage the engine
    // never dealt (log-honesty violation). The honest row now claims 0 Poison —
    // resisted, never the raw 2d8. The Poisoned condition still applies (the
    // condition leg is unconditional, the creature is present), so the row still
    // claims it. Strongest form: exact row bytes + zero-damage-write census +
    // the already-honest popup bytes.
    it('poison armed, hit, failed save, target POISON-IMMUNE → row claims 0 Poison (resisted), NEVER the raw 2d8 dose; HP untouched, no secondary stamp, Poisoned condition still applied', async () => {
      const goblin = armPoison({ saveSucceeds: false, immunities: ['Poison'] });
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats, setPopupHtml });

      const result = await steps[17].handler(ctx);

      // The dose WAS rolled (adjudicated) and resolved to 0 against immunity —
      // this is NOT a refusal face (the roll succeeded; the defense zeroed it).
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('2d8');
      // Zero-damage-write census: HP untouched (the >0 gate skipped the write),
      // no lastAttack secondary stamp (the dose is never consumed into the
      // campaign record). The dose-clear is the ONLY write.
      expect(goblin.currentHp).toBe(30);
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign')).toEqual([]);
      // The condition leg still runs (unconditional, creature present) — so the
      // row's "gained Poisoned condition" claim is TRUE and stays.
      expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({ creatureName: 'Goblin' }));
      // Exact rows: prompt row + the honest ability_use row (0 Poison — resisted).
      expect(addEntry).toHaveBeenCalledTimes(2);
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
        description: 'Poison dose triggered on Goblin — target failed CON save (DC 13), took 0 Poison damage — resisted (plus 11 slashing damage) and gained Poisoned condition.',
        targetName: 'Goblin',
      });
      // The popup was already honest on this face (it claims actualPoisonDamage,
      // never the raw dose) — pinned to prove the 0-Poison total.
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Poisoned Weapons',
        description: '<strong>Goblin</strong> failed the CON save (DC 13).<br/>Took <strong>11 slashing</strong> + <strong>0 Poison</strong> = <strong>11 total damage</strong>.<br/><br/><em>Condition lasts until the end of your next turn.</em>',
      });
      // The arming legs are upstream of the roll (requestPoisonedWeaponsSave) —
      // untouched on this face, same shape as the absent/null faces.
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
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

    it.each([
      { desc: 'finite number', seed: 30 },
      { desc: "numeric-string '30' (guard checks finiteness, not typeof)", seed: '30' },
    ])('player leg, $desc face untouched: 30 − 10 poison → 20 written, guard silent, absent tempHp never written', async ({ seed }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoisonOnPlayer({ currentHitPoints: seed });

      await steps[17].handler(playerPoisonCtx());

      expect(errSpy).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledTimes(3); // dose-clear + lastAttack record + HP write
      expect(setRuntimeValue).toHaveBeenCalledWith('Thorin', 'currentHitPoints', 20, 'test-campaign');
      expect(runtimeStore.get('Thorin|currentHitPoints')).toBe(20);
      expect(runtimeStore.has('Thorin|tempHp')).toBe(false);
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

    // fixpass#396 + follow-on 1 (lane canon adjudicated): the ABSENT-entry face
    // of the monster leg — targetName not on the board (SP-114 summon vanish
    // after the main damage killed it, or a mid-save board edit). The lookup
    // optional-chains, so `creature` arrives undefined and the leg used to
    // THROW a TypeError that stalled the pipeline (actionPipeline has no
    // try/catch). The honest shape: loud refusal, no throw, the step completes;
    // AND the caller's CLAIM legs are suppressed on this face — the corrupt-
    // VALUE faces' "dose/record/condition legs still run" shape does NOT extend
    // here (no target → no defense resolution, no condition applied, no HP
    // written: the popup/log/record claims would be falsehoods). The loud
    // refusal (applyPoisonHpDamage's own absence fence) stays the trace; ONE
    // honest row replaces the claims.
    it('monster leg, absent target (name not on the board) → loud refusal, no TypeError, step completes; claims SUPPRESSED — dose-clear-only write, no condition attempt, no popup, honest refusal row', async () => {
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
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats, setPopupHtml });

      const result = await steps[17].handler(ctx);

      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Refusing poison HP damage');
      expect(errSpy.mock.calls[0][0]).toContain('combatSummary entry absent');
      expect(errSpy.mock.calls[0][1]).toBe('Goblin');
      // The dose WAS rolled (adjudicated) and then refused — not skipped.
      expect(rollExpression).toHaveBeenCalledWith('2d8');
      // The step's honest outcome: it completes — the chain continues (no
      // unhandled TypeError stalling the mastery tail).
      expect(result).toEqual({ data: { _done: true } });
      // Claims SUPPRESSED on the absent face: the dose-clear is the ONLY write
      // (no lastAttack secondary stamp — the dose is never silently consumed
      // into the campaign record), no condition attempt, no popup claim.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign')).toEqual([]);
      expect(addCondition).not.toHaveBeenCalled();
      expect(setPopupHtml).not.toHaveBeenCalled();
      // ONE honest row replaces the claims: prompt row + refusal row, nothing else.
      expect(addEntry).toHaveBeenCalledTimes(2);
      expect(addEntry).toHaveBeenNthCalledWith(2, 'test-campaign', {
        type: 'ability_use',
        characterName: 'TestChar',
        abilityName: 'Poisoned Weapons',
        description: 'Poison dose on Goblin — target failed CON save (DC 13) but Goblin is absent from combatSummary; poison dose refused — no poison damage dealt, no Poisoned condition applied.',
        targetName: 'Goblin',
      });
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
    });

    // run2#2266 (no-fallback law): the dose roll's NULL face — the site carried
    // `rollResult?.total || 7`, a fabricated default asserting 7 poison damage
    // that was never rolled (dead default today: the formula is a hardcoded
    // '2d8' literal parseExpression always accepts — but ANY null face would
    // claim a phantom dose: HP write + lastAttack stamp + ability_use row +
    // popup). Honest shape (absent-face canon, #396/#469): loud refusal at the
    // roll site + ONE honest row replacing the claims, zero damage writes. The
    // target is PRESENT here — isolating the roll face from the absent face.
    it('poison dose roll null → loud refusal at the roll site, NO fabricated 7: dose-clear-only write, HP untouched, no condition, no popup, honest refusal row', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const goblin = armPoison({ saveSucceeds: false });
      rollExpression.mockImplementationOnce(() => null); // '2d8' dose roll fails
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: poisonStats, setPopupHtml });

      const result = await steps[17].handler(ctx);

      // Loud refusal tuple at the roll site — names the defect and the holder.
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy.mock.calls[0][0]).toContain('Refusing poison dose');
      expect(errSpy.mock.calls[0][0]).toContain('2d8 dose roll returned null');
      expect(errSpy.mock.calls[0][1]).toBe('Goblin');
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('2d8');
      // Zero damage writes: the dose-clear is the ONLY write (spent upstream by
      // requestPoisonedWeaponsSave), no lastAttack secondary stamp — no dose
      // (fabricated 7 included) is silently consumed into the campaign record.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', 'poisonedWeaponsActive', null, 'test-campaign');
      expect(setRuntimeValue.mock.calls.filter(c => c[0] === 'campaign')).toEqual([]);
      expect(goblin.currentHp).toBe(30); // never touched — no fabricated 7, no real dose
      // Claims SUPPRESSED on the null-roll face: no condition attempt, no popup.
      expect(addCondition).not.toHaveBeenCalled();
      expect(setPopupHtml).not.toHaveBeenCalled();
      // ONE honest row replaces the claims: prompt row + refusal row, nothing else.
      expect(addEntry).toHaveBeenCalledTimes(2);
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
        description: 'Poison dose on Goblin — target failed CON save (DC 13) but the 2d8 dose roll failed; poison dose refused — no poison damage dealt, no Poisoned condition applied.',
        targetName: 'Goblin',
      });
      // The arming legs are upstream of the roll (requestPoisonedWeaponsSave) —
      // untouched on this face, same adjudicated shape as the absent face.
      expect(ctx.autoDamageSecondaryName).toBe('Poison');
      expect(result).toEqual({ data: { _done: true } });
    });

    // ── Class A no-fallback law (PB-tail family, 2026-12-29): the poison DC's
    // corrupt-row faces. The retired `proficiency || 0` tail + the `?.bonus ?? 0`
    // tails FABRICATED a lower DC on a corrupt character row (a laundered 0 is
    // indistinguishable from a rules-true +0 — and under Math.max(DEX, INT) a
    // laundered face silently suppresses the true dominant ability when positive
    // or raises the max when both true faces are negative, so BOTH ability rows
    // must be real). resolvePoisonSaveDc inspects both ability rows + PB
    // directly (Number(undefined) → NaN; PB integer > 0) and FAILS CLOSED
    // before the prompt: loud console.error + ZERO writes — the
    // poisonedWeaponsActive latch STAYS armed (the poison is never consumed on
    // a data-error refusal), no save prompt, no rows, no dose roll; the
    // adjudicated attack still hands off. The healthy face is pinned
    // byte-identical by the DC-13 battery above (poisonStats: DEX 2 / INT 1 /
    // prof 3). Mutant-discriminating: restore any `|| 0` / `?? 0` tail → the
    // prompt arms with a fabricated DC (RED).
    it.each([
      { desc: 'PB 0', stats: { ...poisonStats, proficiency: 0 }, detail: { dexterityBonus: 2, intelligenceBonus: 1, proficiency: 0 } },
      { desc: 'PB missing', stats: { ...poisonStats, proficiency: undefined }, detail: { dexterityBonus: 2, intelligenceBonus: 1, proficiency: undefined } },
      { desc: "PB 'abc'", stats: { ...poisonStats, proficiency: 'abc' }, detail: { dexterityBonus: 2, intelligenceBonus: 1, proficiency: 'abc' } },
      { desc: 'PB 2.5 (non-integer)', stats: { ...poisonStats, proficiency: 2.5 }, detail: { dexterityBonus: 2, intelligenceBonus: 1, proficiency: 2.5 } },
      { desc: 'PB Infinity', stats: { ...poisonStats, proficiency: Infinity }, detail: { dexterityBonus: 2, intelligenceBonus: 1, proficiency: Infinity } },
      { desc: 'Dexterity row ABSENT (the laundered-0 max face)', stats: { ...poisonStats, abilities: [{ name: 'Intelligence', bonus: 1 }] }, detail: { dexterityBonus: undefined, intelligenceBonus: 1, proficiency: 3 } },
      { desc: 'Intelligence row ABSENT (the mirror max face)', stats: { ...poisonStats, abilities: [{ name: 'Dexterity', bonus: 2 }] }, detail: { dexterityBonus: 2, intelligenceBonus: undefined, proficiency: 3 } },
      { desc: "Dexterity bonus corrupt ('abc')", stats: { ...poisonStats, abilities: [{ name: 'Dexterity', bonus: 'abc' }, { name: 'Intelligence', bonus: 1 }] }, detail: { dexterityBonus: 'abc', intelligenceBonus: 1, proficiency: 3 } },
    ])('poison armed, hit, corrupt $desc → loud refusal BEFORE the prompt: zero writes, latch STAYS armed (poison not consumed), no dose roll, attack still hands off', async ({ stats, detail }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      armPoison({ saveSucceeds: false });
      const setPopupHtml = vi.fn();
      const ctx = makeCtx({ formula: '1d8+2', total: 11, rolls: [5, 6], modifier: 2, playerStats: stats, setPopupHtml });

      const result = await steps[17].handler(ctx);

      // The loud refusal names the defect and dumps the RAW corrupt bytes (not
      // the laundered values).
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledWith('[attackRollPostDamage] Refusing Poisoned Weapons save DC — Dexterity/Intelligence bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', 'TestChar', detail);
      // Zero-write census: no save prompt, no rows, no store writes — and the
      // latch is NOT cleared (the poison is never consumed on a data-error
      // refusal; it stays armed for a later attack).
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(runtimeStore.get('TestChar|poisonedWeaponsActive')).toBe(true);
      // No fabricated dose: the 2d8 never rolls, no condition, no popup, no
      // secondary-damage stamps.
      expect(rollExpression).not.toHaveBeenCalled();
      expect(addCondition).not.toHaveBeenCalled();
      expect(setPopupHtml).not.toHaveBeenCalled();
      // The attack itself is adjudicated upstream — it still hands off.
      expect(ctx.proceedWithDamage).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ data: { _done: true } });
      errSpy.mockRestore();
    });
  });
});
