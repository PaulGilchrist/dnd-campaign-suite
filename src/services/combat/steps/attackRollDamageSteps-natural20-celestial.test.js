// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:16:55
// Lane: attackRollDamageSteps.js steps[12]/[13] — buildNatural20BonusesStep /
// buildCelestialRevelationStep (attackRollBonuses.js:665/:746).
//
// OWNERSHIP MAP — siblings cite these legs; keep them honest:
// • natural20 CONDITION superset: both truth arms of `isNatural20 || d20Roll >= 20`
//   + missing-actions + all false-side arms (d20 19/9/undefined), as one
//   truth-table it.each. automationBonuses.test.js keeps zero condition legs and
//   cites this lane as CANON.
// • natural20 HANDLER arms: decoy type+trigger filter; dice-app with explicit and
//   same_as_attack types (#1348 distinguishability, full-acc rolls pin); flat
//   ability legs (+named, unknown→0); unresolvable-type loud refusals (missing /
//   typeless same_as_attack — the retired `|| 'Slashing'` fabrication face); the
//   DISK-row drift pin (2024 feats.json boon-of-irresistible-offense, imported
//   bytes never retyped, incl. the oncePerTurn-ABSENT data pin — per-attack RAW:
//   a latch here would refuse a Boon-holder's second nat20 attack, Extra Attack);
//   and the real-pipeline once-per-attack pin through a modal pause/resume
//   (fix#350(a) refutation). Loud refusal arms the lenient stubs cannot pose
//   (missing expression, unknown token, numeric-string coercion) live in
//   attackRollBonuses-silentZero-census.test.js; the Math.max(STR,DEX) STR<DEX
//   ordering leg lives in attackRollDamageSteps-automationBonuses.test.js.
// • celestial GUARD suite: every guard leg sets targetName so it REACHES its
//   branch — targetless, riders-filter (buffs never read), registry gate
//   (shared-name falsifier), rider-mismatch, spent-latch skip, corrupt-latch
//   fail-closed. The automationBonuses sibling cedes this whole suite here. The
//   weapon-hit sibling keeps the full 5-face corrupt-latch census at its own
//   gate; the 'abc'/number faces are subsumed here (identical Number() outputs
//   at the same !Number.isFinite guard).
// • celestial dice-app + stamp CANON: NdM dice-rider bytes are owned here
//   (cla048 runs a constants-only roller that throws on NdM). The Inner Radiance
//   append + _Inner_Radiance_usedRound stamp leg is the sole falsifier of that
//   registry name (Wings/Shroud stamps are cla048-owned, stronger there); the
//   '0' → finite-0 reject arm (bonusValue <= 0) is automationBonuses-owned —
//   this lane's 'not_a_dice' leg fails on the typeof arm.
//
// Dice stub is faithful to the real roller: NdM → each die floor(M/2)+1;
// constants are UNROLLABLE (real roller returns null) so flat/parseConstant
// paths are honestly exercised. Neither step writes runtime state except the
// celestial oncePerTurn stamp — every other append/refusal leg pins
// setRuntimeValue NOT called (the natural20 disk row carries no oncePerTurn).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

// Disk census source: imported, NEVER retyped (drift-throw in the disk-row pin).
const feats2024 = JSON.parse(readFileSync('public/data/2024/feats.json', 'utf8'));
const diskN20Automation = feats2024
  .find(f => f.index === 'boon-of-irresistible-offense')
  .benefits.find(b => b.name === 'Overwhelming Strike').automation;

// Faithful diceRoller stub: NdM → each die floor(M/2)+1 (d8→5, d6→4, d4→3, d12→7);
// constants are UNROLLABLE (real roller returns null) so flat-value paths are
// honestly exercised.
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

// Minimal passives ctx for the celestial step (targetName-gated). Honest
// producer level/PB (level 5 → floor(4/4)+2 = 3) — the eager level/PB gate
// (gated.md item 9) refuses a row without one.
function celCtx(passives, overrides = {}) {
  return makeCtx({
    playerStats: { name: 'TestChar', level: 5, proficiency: 3, automation: { passives } },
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
  // natural20Bonuses (index 12) — condition superset + handler arms
  // ──────────────────────────────────────────────────────────────

  describe('natural20Bonuses step', () => {
    describe('condition', () => {
      const cond = (o) => steps[12].condition(makeCtx(o));
      const withActions = { automation: { actions: [] } };

      it.each([
        ['true when ctx.isNatural20', { isNatural20: true, playerStats: withActions }, true],
        ['true when isNatural20 is false but d20Roll is 20 (fallback threshold)', { isNatural20: false, d20Roll: 20, playerStats: withActions }, true],
        ['false when isNatural20 is false and no d20Roll was rolled', { isNatural20: false, playerStats: withActions }, false],
        ['false when d20Roll is 19 (one below threshold)', { isNatural20: false, d20Roll: 19, playerStats: withActions }, false],
        ['false when d20Roll is 9 (far below threshold)', { isNatural20: false, d20Roll: 9, playerStats: withActions }, false],
        ['false when automation.actions is missing', { isNatural20: true, playerStats: { automation: {} } }, false],
      ])('condition truth table: %s', (_label, overrides, expected) => {
        expect(cond(overrides)).toBe(expected);
      });
    });

    describe('handler', () => {
      it('returns ctx data unchanged when no row matches the type+trigger filter (decoys; exact bytes)', async () => {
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

      it('dice rider with extraDamageType=force rolls and appends + 1d6 [force] (exact acc)', async () => {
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

      it('increased_ability_score with abilityIncreased appends the flat bonus + 5 [thunder] (flat branch)', async () => {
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
        // Flat branch: constants are unrollable → total gains the resolved value (+5).
        expect(r.data).toEqual({ formula: '1d8+3 + 5 [thunder]', total: 16, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      it('increased_ability_score naming an ability the sheet lacks appends + 0 [cold] and total unchanged', async () => {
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

      // Unresolvable extraDamageType = the append gate: every authored
      // natural_20_attack_roll row on disk carries a consumable type; without
      // one the rider contributes ZERO extra (loud, ctx byte-intact). The
      // retired `|| 'Slashing'` tail fabricated a label for the corrupt
      // same_as_attack face (Class A #1098 attack-lane family) — these two
      // faces are its falsifiers. Positive same_as_attack resolution is pinned
      // at the #1348 leg below.
      it.each([
        ['missing extraDamageType (unauthored metadata)', { name: 'Broken Strike', type: 'damage_bonus', trigger: 'natural_20_attack_roll', extraDamageExpression: 'increased_ability_score', abilityIncreased: 'Strength' }],
        ['same_as_attack on a typeless attack row', { name: 'Mirror Strike', type: 'damage_bonus', trigger: 'natural_20_attack_roll', extraDamageExpression: '2d8', extraDamageType: 'same_as_attack' }],
      ])('unresolvable extraDamageType (%s) refuses loud with zero extra — bytes intact, no roll, no stamp', async (_label, action) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
          const r = await steps[12].handler(makeCtx({
            isNatural20: true,
            playerStats: {
              abilities: [{ name: 'Strength', bonus: 5 }],
              automation: { actions: [action] },
            },
            formula: '1d8+3',
            total: 11,
            rolls: [8, 3],
          }));
          expect(r.data).toEqual({ formula: '1d8+3', total: 11, rolls: [8, 3] });
          expect(rollExpression).not.toHaveBeenCalled();
          expect(setRuntimeValue).not.toHaveBeenCalled();
          expect(errSpy).toHaveBeenCalledTimes(1);
          expect(String(errSpy.mock.calls[0][0])).toContain(action.name);
        } finally {
          errSpy.mockRestore();
        }
      });

      // #1348 distinguishability: two riders sharing one dice byte, differing
      // ONLY in extraDamageType, land mutually-exclusive type bytes (pre-fix
      // both were identical — every label was the action name, the defect
      // fingerprint). Also the multi-row loop falsifier: both riders append in
      // order, each with its own resolved label.
      it('#1348: same 1d4 dice, force vs same_as_attack land distinct type bytes (exact acc)', async () => {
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
        expect(r.data).toEqual({ formula: '1d8+3 + 1d4 [force] + 1d4 [piercing]', total: 17, rolls: [8, 3, 3, 3] });
        expect(r.data.formula).not.toMatch(/Force Rider|Mirror Rider/);
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // Real-disk-row pin: the ONLY natural_20 row in the corpus — 2024
      // feats.json Boon Of Irresistible Offense. The three field asserts are
      // the drift-throw; if disk bytes change, this pin fails BEFORE any
      // expected-formula byte is trusted. oncePerTurn is ABSENT on disk (RAW:
      // "When you roll a 20 on the d20 for an attack roll…") — the sibling
      // celestial latch is data-driven (`if (rider.oncePerTurn && …)`), so an
      // unconditional latch here would be the defect: it would refuse the
      // lawful second bonus on a Boon-holder's second nat20 attack (Extra
      // Attack). The handler is write-free, so two attacks in one round each
      // lawfully append (pinned by the zero-write assert on every fresh call).
      it('DISK row boon-of-irresistible-offense: same_as_attack + increased_ability_score appends + 4 [slashing]; row carries NO oncePerTurn', async () => {
        expect(diskN20Automation.trigger).toBe('natural_20_attack_roll');
        expect(diskN20Automation.extraDamageType).toBe('same_as_attack');
        expect(diskN20Automation.extraDamageExpression).toBe('increased_ability_score');
        expect(diskN20Automation.oncePerTurn).toBeUndefined();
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
        // same_as_attack → the attack's [slashing].
        expect(r.data).toEqual({ formula: '1d8+3 + 4 [slashing]', total: 15, rolls: [8, 3] });
        expect(setRuntimeValue).not.toHaveBeenCalled();
      });

      // fix#350(a) refutation pin: the ledger row claimed the n20 lane "stacks
      // every nat20, no consumption stamp" vs the celestial sibling's
      // oncePerTurn latch. The runner is a linear event chain — each run()
      // visits 'weapon_hit:applied' → natural20Bonuses exactly once, no step
      // sets a re-entry edge, and resume() continues from the PAUSED step's
      // emit. Proven live with the real createPipeline + real sibling steps:
      // a modal pause upstream must not double-fire this step on resume.
      it('fix#350(a): natural20 handler fires EXACTLY once per attack pipeline, even through an upstream modal pause/resume', async () => {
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
    });
  });

  // ──────────────────────────────────────────────────────────────
  // celestialRevelation (index 13) — guard suite + dice-app/stamp
  // CANON (see header ownership map). Guard legs are honest here:
  // every one sets targetName so it REACHES its named branch.
  // ──────────────────────────────────────────────────────────────

  describe('celestialRevelation step', () => {
    const rider = (extra = {}) => ({
      type: 'attack_rider',
      trigger: 'hit',
      damageExpression: '1d8',
      damageType: 'radiant',
      name: 'Heavenly Wings',
      oncePerTurn: true, // disk truth per cla048 data lock
      ...extra,
    });

    it('condition: true when passives exist, false when missing — the handler reads passives unguarded, so the condition is the crash gate', () => {
      expect(steps[13].condition(makeCtx({ playerStats: { automation: { passives: [] } } }))).toBe(true);
      expect(steps[13].condition(makeCtx({ playerStats: { automation: {} } }))).toBe(false);
    });

    it('returns empty data when no targetName is set (no roll, no stamp)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx([rider()], { formula: '1d8+3', total: 11, rolls: [8, 3] }));
      expect(r.data).toEqual({});
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns empty data when passives carry no hit-triggered attack_rider with an expression (buffs never read)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      const r = await steps[13].handler(celCtx([
        { type: 'passive_rule', effect: 'some-effect' },
        { type: 'attack_rider', name: 'Heavenly Wings', damageType: 'radiant' },
      ], { targetName: 'Goblin' }));
      expect(r.data).toEqual({});
      expect(getActiveBuffs).not.toHaveBeenCalled();
    });

    // Registry-gate falsifier: the buff name matches a PASSIVE RIDER's name but
    // is NOT in the celestial registry. A non-matching buff alone would pass
    // even with the gate dropped (the rider-mismatch guard would catch the
    // pair anyway) — the shared name makes the registry gate itself observable:
    // drop it and this rider pairs, applies + 1d8 [radiant], and stamps.
    it('registry gate: a buff outside the registry never triggers a rider — even one whose name matches a passive rider', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Bless' }]);
      const r = await steps[13].handler(celCtx([rider({ name: 'Bless' })], { targetName: 'Goblin' }));
      expect(r.data).toEqual({});
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('rider-mismatch: wings buff active but passives carry only Necrotic Shroud → empty data (no borrowed rider)', async () => {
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

    // Corrupt-latch NaN gate on the celestial _<rider>_usedRound key: non-
    // record faces and corrupt-.round records BOTH resolve non-finite under
    // readLatchRound, and the guard must FAIL CLOSED (spent skip, zero writes,
    // one loud console.error) instead of answering "not spent" and re-applying
    // the rider in the same round. Three faces cover the guard's mutation
    // space: a non-record face (no .round → NaN), a NaN round (catches a
    // typeof-based guard), an Infinity round (catches a Number.isNaN swap —
    // the only face where isFinite and isNaN diverge). The weapon-hit sibling
    // keeps the full 5-face census at its own gate.
    it.each([
      ['a non-record string', 'Heavenly Wings'],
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

    // Covers the typeof reject arm of the bonusValue guard (roller null AND
    // parseConstant null). The resolved-but-finite `bonusValue <= 0` arm is
    // owned by automationBonuses' '0' leg — this face never reaches it.
    it('unresolvable expression (roller null, parseConstant null) refuses loud with no fabricated bonus', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      getActiveBuffs.mockReturnValue([{ name: 'Heavenly Wings' }]);
      try {
        const r = await steps[13].handler(celCtx(
          [rider({ damageExpression: 'not_a_dice' })],
          { targetName: 'Goblin' },
        ));
        expect(r.data).toEqual({});
        expect(rollExpression).toHaveBeenCalledWith('not_a_dice');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(errSpy).toHaveBeenCalledWith('[celestialRevelation] Unresolvable rider damage expression "not_a_dice"');
      } finally {
        errSpy.mockRestore();
      }
    });

    // Dice-app CANON: NdM bytes are owned here (cla048's constants-only roller
    // throws on NdM). Sole falsifier of the 'Inner Radiance' registry name and
    // its per-name latch key. The Heavenly Wings rider is a decoy FIRST in
    // passives with its buff INACTIVE: selection drifting to riders[0] or to
    // the wrong buff name applies/rolls/stamps 1d8 instead — caught by the
    // exact-bytes + call-count pins below.
    it('Inner Radiance dice rider appends 1d6 [radiant] and stamps _Inner_Radiance_usedRound; the Wings decoy rider is skipped (exact acc)', async () => {
      getActiveBuffs.mockReturnValue([{ name: 'Inner Radiance' }]);
      const r = await steps[13].handler(celCtx([
        rider(), // Heavenly Wings decoy — buff inactive, must not roll or stamp
        rider({ name: 'Inner Radiance', damageExpression: '1d6' }),
      ], { targetName: 'Goblin', formula: '1d8', total: 5, rolls: [5] }));
      expect(r.data).toEqual({ formula: '1d8 + 1d6 [radiant]', total: 9, rolls: [5, 4] });
      expect(rollExpression).toHaveBeenCalledTimes(1);
      expect(rollExpression).toHaveBeenCalledWith('1d6');
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestChar', '_Inner_Radiance_usedRound', { round: 1, activeCreature: 'TestChar' }, 'test-campaign');
    });
  });
});