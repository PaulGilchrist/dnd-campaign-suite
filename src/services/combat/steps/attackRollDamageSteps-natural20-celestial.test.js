// @maintained-by-ai 2026-11-28
// natural20 + celestial lane: owns attackRollDamageSteps.js steps[12]/[13] (buildNatural20-
// BonusesStep / buildCelestialRevelationStep, attackRollBonuses.js:442/:496).
//
// PRESERVED cites (#1029: automationBonuses cut its n20 condition block because THIS file is
// the strict condition-superset owner — both truth arms of `isNatural20 || d20Roll >= 20`
// plus missing-actions + all false-side arms, incl d20=19/9/undefined). Do not trim these.
// Re-verified 2026-11-28: automationBonuses.test.js keeps zero condition legs (its :525
// block cites this lane as CANON) — ownership claim still true, trio kept intact.
//
// 2026-11-28 (#2208 follow-through): the Necrotic Shroud dice-app leg was REMOVED as
// redundant — cla048 t2 (:202) already pins Shroud-buff active, find-by-name pairing across
// a Wings decoy, 'Necrotic'→[necrotic] lowercasing AND the exact `_Necrotic_Shroud_usedRound`
// stamp with strict-fake containment; the Wings dice leg here owns the roll/merge branch.
// The Inner Radiance leg gained the exact per-name stamp pin (the automationBonuses fold
// cites :570 as stamp-owner — the pin makes that claim honest; round stays the default 1).
// n20 success legs shed no stamps: `not.toHaveBeenCalled` falsifiers now sit on EVERY leg
// that appends (source natural20 handler has zero runtime writes, :455-492).
//
// Applied recs:
//   #1029/#1022 applied (SUPERSEDED by #1035 FIX): same_as_attack / force / missing
//     legs were byte-identical ONLY because the step never read extraDamageType
//     (dead-metadata finding logged as #1035). Now consumed: force-X appends the
//     authored type, same_as_attack appends ctx.attack.damageType, missing is a
//     zero-extra gate with console.error. Fold replaced by one pin per shape.
//   #1029 fold-CANON cited: app/stamp exact legs here are CANON for dice riders (cla048 uses
//     REAL roller, constants-only resolve-first — NdM bytes are owned here, per cla048's own
//     lane-split header :9-13). automationBonuses' Inner Radiance app+stamp folded here:
//     its stamp is oncePerTurn:true — inert vs disk truth, so its app bytes are NOT canonical.
//   #1023 applied: two toBeGreaterThan range legs and the duplicate '3' stamp leg
//     removed/absorbed into exact full-acc pins + exact stamp bytes (#973/#829);
//     oncePerTurn latch-inert kept as the ONLY falsifier of the stamp-guard (:519).
//   #1032 class dead-mock purge: rollExpressionDoubled/Maximized, attack-rider option,
//     bardic-state, resourceCheck, rangeValidation, savePrompt, mastery, automationService,
//     applyDamage mocks deleted — this lane provably never reaches them (cla048 runs the
//     real graph with a subset and passes; bare ctx needs no hit/distance/rider flags).
//   #1007 afterEach(vi.restoreAllMocks) added; #1026 stub made faithful (constants are
//     UNROLLABLE in the real roller -> null, flat `Number.isFinite(Number(expr))` branch
//     :480 now honestly exercised; old stub fabricating total:6 for '5' removed); #1021
//     campaign-keyed stamp bytes pinned on every write; #815 mid-value math hand-derived once
//     in the stub (d8→5, d6→4, d4→3, d12→7); #842 multi-rider loop falsifier added.
//
// old->new map: cond t1-t7 -> c1-c6 (#6≡#5 false-side low-value fold);
// n20 handler t1 -> exact bytes; t2+t5+t6+t7 -> dice fold (byte-identical per #1022);
// t3 -> strengthened exact acc; t4 -> + zero-stamp pin.
// celestial t1/t3 -> fold (both feed the same riders.length/rider-filter guards :504-517);
// t5+t12 -> exact dice-app fold (CANON, cited); t6+t10+t8 -> one stamp-leg per rider name
// (2026-11-28: Shroud leg dropped to cla048 t2, see above — Wings/Radiance names stay);
// t7 -> dropped (rider-mismatch duplicate of automationBonuses, weaker there too);
// t9 -> renamed (roll-null = zero-guard); t11 -> + never-stamps pin.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

// #1035 census source: imported, NEVER retyped (drift-throw in the disk-row pin).
const feats2024 = JSON.parse(readFileSync('public/data/2024/feats.json', 'utf8'));
const diskN20Automation = feats2024
  .find(f => f.index === 'boon-of-irresistible-offense')
  .benefits.find(b => b.name === 'Overwhelming Strike').automation;

// Faithful diceRoller stub (#1026/#815): NdM → each die floor(M/2)+1; constants are
// UNROLLABLE (real roller returns null) so flat-value paths are honestly exercised.
vi.mock('../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn((formula) => {
    const base = String(formula ?? '').replace(/\s*\[.*?\]\s*/g, '').trim();
    const match = base.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
    if (!match) return null;
    const count = parseInt(match[1], 10);
    const sides = parseInt(match[2], 10);
    const mod = match[3] ? parseInt(match[3], 10) : 0;
    const rolls = Array(count).fill(Math.floor(sides / 2) + 1);
    return { total: rolls.reduce((s, r) => s + r, 0) + mod, rolls, modifier: mod };
  }),
  parseConstant: vi.fn((formula) => {
    if (!formula) return null;
    const stripped = String(formula).replace(/\s*\[.*?\]\s*/g, '').trim();
    return /^[+-]?\d+$/.test(stripped) ? parseInt(stripped, 10) : null;
  }),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
  loadCombatSummary: vi.fn(() => Promise.resolve({ lastAttack: {} })),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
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

// ── Imports ──────────────────────────────────────────────────────

const { buildAttackRollDamageSteps } = await import('./attackRollDamageSteps.js');
const { createPipeline } = await import('../actionPipeline.js');
const { rollExpression } = await import('../../dice/diceRoller.js');
const { getRuntimeValue, setRuntimeValue } = await import('../../../hooks/runtime/useRuntimeState.js');
const { getCurrentCombatRound } = await import('../../encounters/combatData.js');
const { featureModules } = await import('./features/index.js');
const { getActiveBuffs } = await import('../../automation/common/buffToggle.js');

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

// Minimal passives ctx for the celestial step (bare ctx suffices — targetName-gated).
function celCtx(passives, overrides = {}) {
  return makeCtx({
    playerStats: { name: 'TestChar', automation: { passives } },
    ...overrides,
  });
}

// ── Tests ────────────────────────────────────────────────────────

describe('buildAttackRollDamageSteps - natural20Bonuses, celestialRevelation', () => {
  let steps;

  beforeEach(() => {
    vi.resetAllMocks();
    featureModules.length = 0;
    steps = buildAttackRollDamageSteps();
  });

  afterEach(() => { vi.restoreAllMocks(); });

  // ──────────────────────────────────────────────────────────────
  // natural20Bonuses (index 13) — PRESERVED condition superset (#1029)
  // ──────────────────────────────────────────────────────────────

  describe('natural20Bonuses step', () => {
    describe('condition', () => {
      const cond = (o) => steps[12].condition(makeCtx(o));

      it('true when ctx.isNatural20', () => expect(cond({
        isNatural20: true,
        playerStats: { automation: { actions: [] } },
      })).toBe(true));

      it('true when isNatural20 is false but d20Roll is 20 (fallback threshold)', () => expect(cond({
        isNatural20: false,
        d20Roll: 20,
        playerStats: { automation: { actions: [] } },
      })).toBe(true));

      it('false when isNatural20 is false and no d20Roll was rolled', () => expect(cond({
        isNatural20: false,
        playerStats: { automation: { actions: [] } },
      })).toBe(false));

      it('false when d20Roll is 19 (below threshold)', () => expect(cond({
        isNatural20: false,
        d20Roll: 19,
        playerStats: { automation: { actions: [] } },
      })).toBe(false));

      it('false when d20Roll is 9 (below threshold)', () => expect(cond({
        isNatural20: false,
        d20Roll: 9,
        playerStats: { automation: { actions: [] } },
      })).toBe(false));

      it('false when automation.actions is missing', () => expect(cond({
        isNatural20: true,
        playerStats: { automation: {} },
      })).toBe(false));
    });

    describe('handler', () => {
      it('returns ctx data unchanged when no row matches type+trigger filter (decoys; exact bytes)', async () => {
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          playerStats: { automation: { actions: [
            { name: 'Wrong Trigger', type: 'damage_bonus', trigger: 'weapon_attack_hit', extraDamageExpression: '1d6', extraDamageType: 'force' },
            { name: 'Wrong Type', type: 'attack_rider', trigger: 'natural_20_attack_roll', extraDamageExpression: '1d6', extraDamageType: 'force' },
          ] } },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // #1035 FIXED: extraDamageType is consumed — force-X appends the authored
      // type lowercased (pre-fix dead byte here was '+ 1d6 [Overwhelming Strike]',
      // extraDamageType 'force' discarded). #1029's byte-identical three-shape fold
      // is VOID post-fix: same_as_attack / explicit / missing now diverge (pinned
      // below, mutually distinguishable #1348).
      it('dice bonus with extraDamageType=force rolls and appends + 1d6 [force] (exact acc)', async () => {
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          playerStats: {
            automation: {
              actions: [
                {
                  name: 'Overwhelming Strike',
                  type: 'damage_bonus',
                  trigger: 'natural_20_attack_roll',
                  extraDamageExpression: '1d6',
                  extraDamageType: 'force',
                },
              ],
            },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 1d6 [force]', total: 15, rolls: [8, 3, 4] });
        expect(rollExpression).toHaveBeenCalledWith('1d6');
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      it('increased_ability_score flat + 5 appends authored type [thunder] (#1035: type consumed; flat branch :480-485)', async () => {
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          attack: { damageType: 'Slashing' },
          playerStats: {
            abilities: [{ name: 'Strength', bonus: 5 }],
            automation: {
              actions: [
                {
                  name: 'Overwhelming Strike',
                  type: 'damage_bonus',
                  trigger: 'natural_20_attack_roll',
                  extraDamageExpression: 'increased_ability_score',
                  extraDamageType: 'thunder',
                  abilityIncreased: 'Strength',
                },
              ],
            },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        // Flat branch (:480-485): constants are unrollable → total gains expr itself (+5).
        // Pre-fix flip (#1035): label was the dead '[Overwhelming Strike]' name byte.
        expect(r.data).toEqual({ formula: '1d8+3 + 5 [thunder]', total: 16, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      it('increased_ability_score with unknown ability appends + 0 [cold] and total unchanged', async () => {
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          playerStats: {
            abilities: [{ name: 'Dexterity', bonus: 5 }],
            automation: {
              actions: [
                {
                  name: 'Overwhelming Strike',
                  type: 'damage_bonus',
                  trigger: 'natural_20_attack_roll',
                  extraDamageExpression: 'increased_ability_score',
                  extraDamageType: 'cold',
                  abilityIncreased: 'Strength',
                },
              ],
            },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3 + 0 [cold]', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // #1035 same_as_attack arm: resolves to the attack's own damage type
      // (byte-style mirrors frenzyDamageLabel). Class A flip (#1098
      // attack-lane family): the typeless-attack leg now declines LOUD with
      // zero extra — the retired `|| 'Slashing'` fallback fabricated a label
      // for the corrupt face, and this test was its SOLE falsifier.
      it('extraDamageType=same_as_attack resolves the attack type; a typeless attack row declines loud with zero extra', async () => {
        const act = {
          name: 'Mirror Strike',
          type: 'damage_bonus',
          trigger: 'natural_20_attack_roll',
          extraDamageExpression: '2d8',
          extraDamageType: 'same_as_attack',
        };
        const base = {
          isNatural20: true,
          playerStats: { automation: { actions: [act] } },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        };
        const r = await steps[12].handler(makeCtx({ ...base, attack: { damageType: 'Piercing' } }));
        expect(r.data).toEqual({ formula: '1d8+3 + 2d8 [piercing]', total: 21, rolls: [8, 3, 5, 5] });
        expect(rollExpression).toHaveBeenCalledWith('2d8');
        // Corrupt-face refusal pin: makeCtx default attack:{} (typeless) —
        // loud console.error naming the row, ZERO extra (ctx bytes intact).
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r2 = await steps[12].handler(makeCtx(base)); // makeCtx default attack:{}
        expect(r2.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('Mirror Strike');
      });

      // #1035 missing arm: no extraDamageType = unauthored row — ZERO extra,
      // ctx bytes byte-intact, loud console.error. Pre-fix this appended
      // ' + 5 [Overwhelming Strike]' on metadata whose type was discarded.
      it('missing extraDamageType appends ZERO extra and logs console.error (ctx byte-intact)', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          playerStats: {
            abilities: [{ name: 'Strength', bonus: 5 }],
            automation: {
              actions: [
                {
                  name: 'Broken Strike',
                  type: 'damage_bonus',
                  trigger: 'natural_20_attack_roll',
                  extraDamageExpression: 'increased_ability_score',
                  abilityIncreased: 'Strength',
                },
              ],
            },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('Broken Strike');
      });

      // #1348 distinguishability: two riders sharing one dice byte, differing ONLY
      // in extraDamageType, land mutually-exclusive type bytes (pre-fix both were
      // identical — every label was the action name, the defect fingerprint).
      it('#1348: same 1d4 dice, force vs same_as_attack land distinct type bytes', async () => {
        const act = (name, extraDamageType) => ({
          name, type: 'damage_bonus', trigger: 'natural_20_attack_roll',
          extraDamageExpression: '1d4', extraDamageType,
        });
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          attack: { damageType: 'Piercing' },
          playerStats: {
            automation: { actions: [act('Force Rider', 'force'), act('Mirror Rider', 'same_as_attack')] },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        expect(r.data.formula).toBe('1d8+3 + 1d4 [force] + 1d4 [piercing]');
        expect(r.data.total).toBe(17); // 11 + 3 + 3 (d4→3 stub)
        expect(r.data.formula).not.toMatch(/Force Rider|Mirror Rider/);
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // #1035 real-disk-row pin (imported bytes, #1365 law): the ONLY natural_20
      // row in the corpus — 2024 feats.json Boon Of Irresistible Offense. These
      // three asserts are the drift-throw; if disk bytes change, this pin fails
      // BEFORE any expected-formula byte is trusted.
      it('DISK row boon-of-irresistible-offense: same_as_attack + increased_ability_score appends + 4 [slashing] (exact acc)', async () => {
        expect(diskN20Automation.trigger).toBe('natural_20_attack_roll');
        expect(diskN20Automation.extraDamageType).toBe('same_as_attack');
        expect(diskN20Automation.extraDamageExpression).toBe('increased_ability_score');
        const r = await steps[12].handler(makeCtx({
          isNatural20: true,
          attack: { damageType: 'Slashing' },
          playerStats: {
            abilities: [{ name: 'Strength', bonus: 4 }, { name: 'Dexterity', bonus: 3 }],
            automation: { actions: [{ name: 'Overwhelming Strike', ...diskN20Automation }] },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        }));
        // increased_ability_score (no abilityIncreased) → max(STR 4, DEX 3) = 4 flat;
        // same_as_attack → the attack's [slashing]. Pre-fix capture (#1035, this same
        // imported row): '1d8+3 + 4 [Overwhelming Strike]' — type byte discarded.
        expect(r.data).toEqual({ formula: '1d8+3 + 4 [slashing]', total: 15, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // fix#350(a) double-fire arm (#1035 queue, REFUTED-VERIFIED): the ledger row
      // claimed "stacks every nat20, no consumption stamp" vs the celestial sibling's
      // oncePerTurn latch. Pipeline-shape evidence refutes the defect: the runner is a
      // linear event chain (actionPipeline.js:23-68) — each run() visits
      // 'weapon_hit:applied' → natural20Bonuses exactly once, no step in
      // attackRollDamageSteps.js ever sets a nextEvent re-entry edge (grep: zero), and
      // resume() (:73-79) continues from the PAUSED step's emit, so a modal pause at
      // weaponHitBonuses re-enters AFTER, not over, this step. Proven live below with
      // the real createPipeline + real sibling steps.
      it('fix#350(a): natural20 handler fires EXACTLY once per attack pipeline, even through an upstream modal pause/resume (same-attack double-stack structurally impossible)', async () => {
        getCurrentCombatRound.mockReturnValue(1);
        getRuntimeValue.mockReturnValue(null);
        const n20 = steps[12];
        const spy = vi.fn((ctx) => n20.handler(ctx));

        const pipeline = createPipeline();
        pipeline
          .step(steps[11]) // real weaponHitBonuses — 'fire or cold' row forces the modal pause
          .step({ ...n20, handler: spy })
          .step({ name: 'terminal', subscribe: 'n20:applied', emit: 'terminal:done', handler: async () => ({ data: { terminalReached: true } }) });

        const ctx = makeCtx({
          isNatural20: true,
          attack: { damageType: 'Slashing', properties: [] },
          playerStats: {
            name: 'TestChar',
            abilities: [{ name: 'Strength', bonus: 4 }, { name: 'Dexterity', bonus: 3 }],
            automation: {
              actions: [
                { name: 'Type Choice Rider', type: 'damage_bonus', trigger: 'weapon_attack_hit', damageExpression: '1d8', damageType: 'fire or cold' },
                { name: 'Overwhelming Strike', ...diskN20Automation },
              ],
            },
            level: 5,
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        });
        const resumeRef = { current: null };

        await pipeline.run('automation:applied', ctx, resumeRef);
        expect(resumeRef.current?._pausedStep).toBe('weaponHitBonuses'); // paused at the modal, BEFORE n20
        expect(spy).not.toHaveBeenCalled();

        await pipeline.resume(ctx, resumeRef);
        expect(spy).toHaveBeenCalledTimes(1); // one visit per run-chain — even with re-entry
        expect(ctx.terminalReached).toBe(true); // chain completed past n20 → celestial lane
        expect(String(ctx.formula).match(/\+ 4 \[slashing\]/g)).toHaveLength(1); // appended exactly once
        expect(resumeRef.current).toBeNull();
      });

      // fix#350(a) RAW half: the disk rider text is per-attack-roll — "When you roll a
      // 20 on the d20 for an attack roll, you can deal extra damage..." (2024 feats.json
      // boon-of-irresistible-offense, Overwhelming Strike) — and the disk row carries NO
      // oncePerTurn flag (pinned below), while every celestial attack_rider rider on disk
      // DOES, which is exactly why the sibling latch is written data-driven
      // (`if (rider.oncePerTurn && ...)` :519 / `if (rider.oncePerTurn) stamp` :537):
      // mirrored to natural20 the latch would be INERT, and an UNconditional latch would
      // REFUSE the lawful second bonus on a Boon-holder's second nat20 attack (Extra
      // Attack) — the latch would be the defect. Two runs = two attacks = two bonuses.
      it('fix#350(a): disk row has no oncePerTurn; two attacks one turn each lawfully append once (per-attack RAW, no latch owed)', async () => {
        expect(diskN20Automation.oncePerTurn).toBeUndefined(); // sibling latch key absent on disk
        const mk = () => makeCtx({
          isNatural20: true,
          attack: { damageType: 'Slashing' },
          playerStats: {
            name: 'TestChar',
            abilities: [{ name: 'Strength', bonus: 4 }, { name: 'Dexterity', bonus: 3 }],
            automation: { actions: [{ name: 'Overwhelming Strike', ...diskN20Automation }] },
          },
          formula: '1d8+3',
          total: 11,
          rolls: [8, 3],
        });
        const attack1 = await steps[12].handler(mk());
        const attack2 = await steps[12].handler(mk()); // separate attack roll, same round (round stays 1)
        expect(attack1.data.formula).toBe('1d8+3 + 4 [slashing]');
        expect(attack2.data.formula).toBe('1d8+3 + 4 [slashing]'); // both attacks ride — RAW
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no consumption stamp exists or is owed
      });
    });
  });

  // ──────────────────────────────────────────────────────────────
  // celestialRevelation (index 13) — dice-rider app/stamp CANON (cla048 cite: NdM
  // bytes are sibling-owned; cla048 owns flat proficiency-token resolve + buff→rider
  // pairing incl. the Necrotic Shroud name, zero dice-app here; automationBonuses
  // #2208 fold keeps ONLY the bonusValue<=0 arm — this lane's 'not_a_dice' leg fails
  // on typeof, the other's on <=0). Guard suite is honest here: every guard leg sets
  // targetName so it REACHES its branch (:503). Zero-guard and latch-inert (:519)
  // kept per #1029.
  // ──────────────────────────────────────────────────────────────

  describe('celestialRevelation step', () => {
    const rider = (extra = {}) => ({
      type: 'attack_rider',
      trigger: 'hit',
      damageExpression: '1d8',
      damageType: 'radiant',
      name: 'Heavenly Wings',
      oncePerTurn: true, // disk truth per cla048 data lock :196-200
      ...extra,
    });

    it('returns empty data when no targetName is set (no roll, no stamp)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx([rider()], { formula: '1d8+3', total: 11, rolls: [8, 3] }));
      expect(r.data).toEqual({});
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Each guard leg below sets targetName + buffs so it REACHES its named branch —
    // automationBonuses' sibling guard legs omit targetName and all short-circuit here.
    it('returns empty data when passives carry no hit-triggered attack_rider with an expression', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx([
        { type: 'passive_rule', effect: 'some-effect' },
        { type: 'attack_rider', name: 'Heavenly Wings', damageType: 'radiant' },
      ], { targetName: 'Goblin' }));
      expect(r.data).toEqual({});
      expect(getActiveBuffs).not.toHaveBeenCalled();
    });

    it('returns empty data when no active buff matches the celestial registry', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Bless' }]);
      const r = await steps[13].handler(celCtx([rider()], { targetName: 'Goblin' }));
      expect(r.data).toEqual({});
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('rider-mismatch: wings buff active but passives carry only Necrotic Shroud → empty data', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx(
        [rider({ name: 'Necrotic Shroud', damageType: 'necrotic' })],
        { targetName: 'Goblin' },
      ));
      expect(r.data).toEqual({});
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('oncePerTurn latch-inert: stamp equals round → empty data, no roll, no stamp', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      getCurrentCombatRound.mockReturnValue(2);
      getRuntimeValue.mockImplementation((_key, prop) => (prop === '_Heavenly_Wings_usedRound' ? { round: 2, activeCreature: 'TestChar' } : null));
      const r = await steps[13].handler(celCtx([rider()], { targetName: 'Goblin' }));
      expect(r.data).toEqual({});
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the
    // corrupt-latch NaN gate on the DYNAMIC celestial _<rider>_usedRound key.
    // Non-record faces and corrupt-.round records are BOTH corrupt under the
    // canonical { round, activeCreature } shape — the guard must fail closed
    // (the spent skip face: rider skipped, zero writes) instead of answering
    // "not spent" and re-applying Heavenly Wings/Inner Radiance/Necrotic Shroud
    // in the same round. Pre-fix the '1d8' rider APPLIES on every corrupt face
    // (the 'Heavenly Wings rolls 1d8 and stamps' arm below pins those exact
    // bytes). The corrupt face is never repaired or overwritten; the unset
    // baseline is already CANON at that same stamp arm.
    it.each([
      ['a non-record string', 'Heavenly Wings'],
      ['a raw number', 4],
      ['a record with a non-numeric round', { round: 'abc' }],
      ['a record with a NaN round', { round: NaN }],
      ['a record with an Infinity round', { round: Infinity }],
    ])('round-latch NaN gate: corrupt _Heavenly_Wings_usedRound (%s) fails closed — no roll, no stamp, one loud console.error', async (_label, face) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const latchSeed = { _Heavenly_Wings_usedRound: face };
      getRuntimeValue.mockImplementation((_key, prop) => (prop === '_Heavenly_Wings_usedRound' ? latchSeed._Heavenly_Wings_usedRound : null));
      try {
        const r = await steps[13].handler(celCtx([rider()], { targetName: 'Goblin' }));
        expect(r.data).toEqual({});
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled(); // no stamp (no repair)
        expect(latchSeed._Heavenly_Wings_usedRound).toBe(face); // never repaired or overwritten
        expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
        expect(errSpy).toHaveBeenCalledWith('[celestialRevelation] Refusing celestial revelation rider — stored round latch is not a finite number:', 'TestChar', '_Heavenly_Wings_usedRound');
      } finally {
        errSpy.mockRestore();
      }
    });

    // Covers BOTH reject arms of the :529 guard: roller null AND unparseable token
    // (the `bonusValue <= 0` arm is owned by automationBonuses' '0' leg).
    it('unresolvable expression (roller null, parseConstant null) → empty data, no fabricated bonus', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx(
        [rider({ damageExpression: 'not_a_dice' })],
        { targetName: 'Goblin' },
      ));
      expect(r.data).toEqual({});
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('Heavenly Wings rolls 1d8 and stamps at round 3; second rider skipped when buff inactive (exact acc)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      getCurrentCombatRound.mockReturnValue(3);
      const r = await steps[13].handler(celCtx([
        rider(),
        rider({ name: 'Inner Radiance', damageExpression: '1d6' }),
      ], { targetName: 'Goblin', formula: '1d8+3', total: 11, rolls: [8, 3] }));
      expect(r.data).toEqual({ formula: '1d8+3 + 1d8 [radiant]', total: 16, rolls: [8, 3, 5] });
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('1d8');
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Heavenly_Wings_usedRound', { round: 3, activeCreature: 'TestChar' }, 'test-campaign');
    });

    it('Inner Radiance rolls 1d6 [radiant] and stamps _Inner_Radiance_usedRound (exact acc)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Inner Radiance' }]);
      const r = await steps[13].handler(celCtx(
        [rider({ name: 'Inner Radiance', damageExpression: '1d6' })],
        { targetName: 'Goblin', formula: '1d8', total: 5, rolls: [5] },
      ));
      expect(r.data).toEqual({ formula: '1d8 + 1d6 [radiant]', total: 9, rolls: [5, 4] });
      // SOLE falsifier of 'Inner Radiance' membership in the :510 registry name list
      // (cla048 exercises Wings + Shroud actives only) — and the per-name latch key,
      // the stamp bytes the automationBonuses #2208 fold cites this leg for.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Inner_Radiance_usedRound', { round: 1, activeCreature: 'TestChar' }, 'test-campaign');
    });
  });
});
