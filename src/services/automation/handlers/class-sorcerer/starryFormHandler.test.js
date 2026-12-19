// @maintained-by-ai 2026-12-10
// starryFormHandler: modal gate + constellation application lane.
// Deterministic seam: handle() → wildShapeUses consumption gate (level 10+
// with a constellation already active skips consume; otherwise the disk
// economy runs — the 2024 row carries no `uses` byte and declares
// resourceKey 'wildShapeUses' (the SESSION 20 ruling fixed the dead
// 'starryFormUses' byte); the handler never reads resourceKey: the
// textbook says "expend a use of your Wild Shape feature", so the one
// canonical spend key is 'wildShapeUses' in both branches) → constellation
// modal; applyConstellationOption() → duration-clock gate (Q8, 2026-11-29:
// unparseable authored duration = loud console.error + refusal popup, zero
// writes) → buff replacement (exact pin) + campaign targetEffect registration
// (skipSync) + ONE merged ceiling-clock addExpiration derived off the disk
// byte ('10_minutes' ⇒ {rounds:100, until:'combat'}) + ONE ability_use log
// + SF3 revert-then-arm dedupe (fix#48).
// Engine-internal behavior is NOT re-driven here (the old drain-matrix and
// revert-arm legs were engine re-proofs, now covered by their own suites):
// queue sweep/maturity classes → rules/effects/expirationQueue.test.js; the
// dispatcher's remove_active_buff / FT-082 remove_target_effect arms →
// clearExpirationEffects.test.js + clearAllExpirationEffects_additional.
// test.js. This file pins only the handler's contract BYTES. Owns
// modal/apply/clock only; starryFormArrowHandler.test.js owns the Archer
// attack_roll seam, starryFormDamage.test.js owns attack construction,
// twinklingConstellationHandler.test.js owns the switch lane,
// targetEffectDefinitions.test.js owns registry internals.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import classes2024 from '../../../../../public/data/2024/classes.json' with { type: 'json' };

import { handle, applyConstellationOption } from './starryFormHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Partial mock (animalShapesService.test.js recipe): addExpiration is CAPTURED
// for the raw-arg pins; the rest stays REAL only so the handler's genuine
// module graph (zoneDurationClock → expirationQueue → turnStartEffects/...)
// loads under jsdom — this file drives no queue engine itself (owned by
// expirationQueue.test.js). The stubs below cut the graph's leaves.
vi.mock('../../../rules/effects/expirationQueue.js', async (importOriginal) => ({
  ...(await importOriginal()),
  addExpiration: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
  getActiveCreatureName: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../ui/utils.js', () => ({
  default: { getName: vi.fn((v) => String(v)) },
}));

vi.mock('../../../ui/storage.js', () => ({
  default: { set: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

vi.mock('../../spells/polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('../../spells/animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('../../spells/truePolymorphService.js', () => ({ revertTruePolymorph: vi.fn() }));
vi.mock('../../spells/shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
vi.mock('../../../combat/summons/summonedCreatureService.js', () => ({ removeSummonedCreatures: vi.fn() }));

const campaignName = 'test-campaign';
const playerName = 'TestSorcerer';

const archerBuff = { name: 'Starry Form', effect: 'starry_form', constellation: 'Archer' };

// TEXTBOOK LAW BY-name (Q8, owner ruling 2026-11-29): the 2024 classes.json
// Starry Form row — prose "The form lasts for 10 minutes" AND automation
// duration '10_minutes' (migrated from the self-contradicting '1_minute' in
// the same change). No concentration anywhere in the row (2024 dropped it;
// the row ends early on dismiss/Incapacitated/re-use instead).
const starryFeature = classes2024
  .find((c) => c.name === 'Druid')
  .majors.find((m) => m.name === 'Circle of the Stars')
  .features.find((f) => f.name === 'Starry Form');
const starryAuto = starryFeature.automation.find((a) => a.type === 'starry_form');

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Starry Form',
    automation: { type: 'starry_form', uses: 2, duration: '10_minutes', ...automation },
  };
}

// Keyed runtime router: activeBuffs, wildShapeUses, and targetEffects resolved independently.
function mockRuntime({ buffs = [], uses = 2, targetEffects = [] } = {}) {
  getRuntimeValue.mockImplementation((caster, key) => {
    if (key === 'activeBuffs') return buffs;
    if (key === 'targetEffects') return targetEffects;
    return uses;
  });
}

describe('starryFormHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle - constellation modal and consume gate', () => {
    it('opens constellation modal without consuming or logging when starry form is already active at level 10+', async () => {
      mockRuntime({ buffs: [archerBuff] });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'starryFormConstellation',
        payload: expect.objectContaining({ campaignName }),
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    // The consume gate is `!active || !twinkled`: each disjunct must be
    // sufficient on its own (active-but-below-10, below-10-but-inactive).
    // W10(a) (artifact-678 rank 88): the spend moved to confirm — the open
    // leg is zero-write, the decrement lands at applyConstellationOption.
    it.each([
      { label: 'starry form active but player below level 10', buffs: [archerBuff], level: 5 },
      { label: 'starry form not active even at level 10+', buffs: [], level: 10 },
    ])('opens the modal with zero writes and spends one Wild Shape use at confirm: $label', async ({ buffs, level }) => {
      mockRuntime({ buffs, uses: 3 });

      const result = await handle(makeAction(), makePlayerStats({ level }), campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('starryFormConstellation');
      // W10(a): the picker-open leg is zero-write — a cancelled pick wastes
      // nothing.
      expect(setRuntimeValue).not.toHaveBeenCalled();

      await applyConstellationOption(makeAction(), makePlayerStats({ level }), campaignName, 'Archer');

      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        2,
        campaignName,
      );
    });

    it('blocks with popup and touches nothing when wildShapeUses is exhausted', async () => {
      mockRuntime({ uses: 0 });
      const action = makeAction();

      const result = await handle(action, makePlayerStats(), campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Starry Form',
          automationType: 'starry_form',
          description: 'Starry Form has no uses remaining.',
          automation: action.automation,
        },
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=G12c promotion (G11-a): press-path zero-uses refusal logs exactly one row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'starry_form_refused',
        reason: 'no_uses_remaining',
        description: 'Starry Form refused: no uses remaining. Nothing spent.',
      }));
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric wildShapeUses
    // bucket coerces to NaN through Number(), and `NaN <= 0` is FALSE —
    // pre-fix a corrupt bucket sailed the gate and the spend wrote NaN−1.
    // spendWildShapeUseOrRefuse's guard refuses with the leg's own popup:
    // loud console.error, ZERO writes, NO W13=G12c refusal row (a corrupt
    // store is NOT a uses-exhausted row). Finiteness, not typeof.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an object', {}],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when wildShapeUses is %s — NaN would sail past `<= 0` into the spend', async (_label, uses) => {
      mockRuntime({ buffs: [], uses });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction();

        const result = await handle(action, makePlayerStats(), campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Starry Form',
            automationType: 'starry_form',
            description: 'Starry Form has no uses remaining.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[starryForm] Refusing use spend — stored wildShapeUses is not a finite number:',
          playerName,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // A corrupt store is NOT a uses-exhausted row: no refusal row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string uses bucket passes the gate silently at open and spends exactly 1 at confirm', async () => {
      // The guard checks FINITENESS, not typeof — '3' coerces finite and
      // rides through the gate to the modal. W10(a): the open leg is
      // zero-write; the spend lands at confirm.
      mockRuntime({ buffs: [], uses: '3' });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

      expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'wildShapeUses', 2, campaignName);
    });
  });

  describe('handle - the disk economy lane (no `uses` byte: reads wildShapeUses directly)', () => {
    // The 2024 disk row carries no `uses` and declares resourceKey
    // 'wildShapeUses' (the SESSION 20 ruling fixed the dead
    // 'starryFormUses' byte); the builder envelope mirrors the row (uses: 0).
    // Textbook law: "expend a use of your Wild Shape feature" — so the
    // canonical spend key is 'wildShapeUses' and handle() never reads
    // auto.resourceKey. Pinned here on the production envelope shape (this
    // replaces the old synthetic "custom resourceKey" test, whose law is
    // branch-independent: handle() never reads auto.resourceKey).
    it('decrements wildShapeUses at confirm on the production envelope (uses: 0 + resourceKey wildShapeUses)', async () => {
      mockRuntime({ uses: 3 });

      const result = await handle(
        makeAction({ uses: 0, resourceKey: 'wildShapeUses' }),
        makePlayerStats(),
        campaignName,
      );

      expect(result.type).toBe('modal');
      // W10(a) (artifact-678 rank 88): the open leg is zero-write.
      expect(setRuntimeValue).not.toHaveBeenCalled();

      await applyConstellationOption(
        makeAction({ uses: 0, resourceKey: 'wildShapeUses' }),
        makePlayerStats(),
        campaignName,
        'Archer',
      );

      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        2,
        campaignName,
      );
    });

    it('blocks when the resource is zero and uses is 0', async () => {
      mockRuntime({ uses: 0 });
      const action = makeAction({ uses: 0 });

      const result = await handle(action, makePlayerStats(), campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Starry Form',
          automationType: 'starry_form',
          description: 'Starry Form has no uses remaining.',
          automation: action.automation,
        },
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=G12c promotion (G11-a): wild-shape-economy arm logs exactly one row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'starry_form_refused',
        reason: 'no_wild_shape_uses',
        description: 'Starry Form refused: no Wild Shape uses remaining. Nothing spent.',
      }));
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): the class-data default arm of
    // spendWildShapeUseOrRefuse carries the SAME corrupt-bucket leak — the
    // guard refuses loudly, ZERO writes, NO refusal row. Finiteness, not typeof.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an object', {}],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when wildShapeUses is %s on the disk-economy arm', async (_label, uses) => {
      mockRuntime({ buffs: [], uses });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ uses: 0 });

        const result = await handle(action, makePlayerStats(), campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Starry Form',
            automationType: 'starry_form',
            description: 'Starry Form has no uses remaining.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[starryForm] Refusing use spend — stored wildShapeUses is not a finite number:',
          playerName,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('applyConstellationOption', () => {
    // Invalid option is inert: popup only, zero state writes, zero logs, zero clocks.
    it('returns error popup for invalid constellation name without writing or logging', async () => {
      const action = makeAction();

      const result = await applyConstellationOption(action, makePlayerStats(), campaignName, 'Invalid');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Starry Form',
          automationType: 'starry_form',
          description: 'Invalid constellation: Invalid',
          automation: action.automation,
        },
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
    });

    it('replaces the existing Starry Form buff exactly: unrelated kept, full new entry shape', async () => {
      const mageArmor = { name: 'Mage Armor', effect: 'mage_armor' };
      mockRuntime({ buffs: [{ ...archerBuff }, mageArmor] });

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      // Exact-array pin: stale Archer buff spliced out, unrelated buff kept,
      // new entry carries the full shape (duration rides the disk byte,
      // Q8 fix#32 "disk wins"; resistanceTypes on every base-form option).
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        [
          mageArmor,
          {
            name: 'Starry Form',
            effect: 'starry_form',
            constellation: 'Chalice',
            duration: '10_minutes',
            hasAutomation: true,
            resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          },
        ],
        campaignName,
      );
    });

    it('registers the constellation targetEffect on campaign with skipSync, replacing only prior entries from this source', async () => {
      const selfStale = { ...archerBuff, effect: 'starry_form', source: playerName, target: playerName, constellation: 'Archer', duration: '10_minutes' };
      const otherStarry = { effect: 'starry_form', source: 'OtherSorcerer', target: 'OtherSorcerer', constellation: 'Dragon', duration: '10_minutes' };
      const unrelated = { effect: 'bless', source: 'OtherSorcerer', target: playerName };
      mockRuntime({ targetEffects: [selfStale, otherStarry, unrelated] });

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      // Exact pin: self-stale removed, other sources preserved, new entry appended,
      // skipSync=true (SSE-echoed data must never re-POST — see AGENTS.md gotcha).
      // Q8 (2026-11-29): the stamped duration byte rides the migrated disk row.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          otherStarry,
          unrelated,
          {
            effect: 'starry_form',
            source: playerName,
            target: playerName,
            constellation: 'Chalice',
            duration: '10_minutes',
          },
        ],
        campaignName,
        true,
      );
    });

    it('writes exactly one ability_use log with the full description on apply', async () => {
      mockRuntime();

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

      // One Choose = exactly one ability_use row (CLA-368 double-apply law).
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: playerName,
          abilityName: 'Starry Form',
          description: 'TestSorcerer assumed Starry Form with the Archer constellation. Ranged Spell Attack: 2d8 + Wisdom Modifier Radiant damage. Wild Shape use consumed.',
          timestamp: expect.any(Number),
        }),
      );
    });

    it.each([
      ['Archer', 5, 'Archer constellation chosen. Ranged Spell Attack: 1d8 + Wisdom Modifier Radiant damage.'],
      ['Archer', 10, 'Archer constellation chosen. Ranged Spell Attack: 2d8 + Wisdom Modifier Radiant damage.'],
      ['Chalice', 10, 'Chalice constellation chosen. Healing Spell Ally Buff: 2d8 + Wisdom Modifier HP to ally within 30 feet.'],
    ])('describes the %s option at level %d (full string)', async (option, level, expected) => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats({ level }), campaignName, option);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe(expected);
    });

    it('gives Dragon the concentration benefit at every level, fly speed + fly buff stamp only at level 10+', async () => {
      mockRuntime();

      const low = await applyConstellationOption(makeAction(), makePlayerStats({ level: 5 }), campaignName, 'Dragon');
      expect(low.payload.description).toBe('Dragon constellation chosen. Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10.');
      // Below 10 the buff keeps the base starry_form effect — no fly stamp.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        [expect.objectContaining({ effect: 'starry_form', constellation: 'Dragon' })],
        campaignName,
      );

      const high = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Dragon');
      expect(high.payload.description).toBe('Dragon constellation chosen. Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10. Fly Speed 20 feet (hover).');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        [expect.objectContaining({ effect: 'fly_speed_20_hover', constellation: 'Dragon', flySpeed: 20 })],
        campaignName,
      );
    });

    // ── W10(a) SPEND ON CONFIRM (artifact-678 rank 88 fleet audit) ──
    // The ONE Wild Shape decrement for the whole press lives in confirm:
    // the picker-open leg (handle) is zero-write, a cancelled pick (onClose)
    // wastes nothing, and a confirmed pick spends exactly once.

    it('spends exactly one Wild Shape use at confirm (W10(a) spend-on-confirm)', async () => {
      mockRuntime({ buffs: [], uses: 2 });

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

      const usesCalls = setRuntimeValue.mock.calls.filter(c => c[1] === 'wildShapeUses');
      expect(usesCalls).toEqual([[playerName, 'wildShapeUses', 1, campaignName]]);
    });

    it('refuses at confirm with the W13 row and ZERO writes when uses are exhausted during picker dwell', async () => {
      mockRuntime({ buffs: [], uses: 0 });

      const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Starry Form',
          automationType: 'starry_form',
          description: 'Starry Form has no uses remaining.',
          automation: expect.any(Object),
        },
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      // W13=G12c: exactly one refusal row, nothing spent.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'starry_form_refused',
        reason: 'no_uses_remaining',
        description: 'Starry Form refused: no uses remaining. Nothing spent.',
      }));
    });

    it('refuses loudly with zero writes and no refusal row when stored uses are corrupt at confirm — NaN-GATE family face', async () => {
      mockRuntime({ buffs: [], uses: 'abc' });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

        expect(result.payload.description).toBe('Starry Form has no uses remaining.');
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[starryForm] Refusing use spend — stored wildShapeUses is not a finite number:',
          playerName,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // A corrupt store is NOT a uses-exhausted row: no refusal row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('a twinkled re-choose (form already active at level 10+) spends NOTHING at confirm', async () => {
      mockRuntime({ buffs: [archerBuff], uses: 2 });

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'wildShapeUses')).toEqual([]);
    });
  });

  // ══ Q8 CEILING-CLOCK LANE (owner ruling 2026-11-29: STARRY FORM = 10
  // MINUTES — prose, automation bytes, and engine clock must ALL match;
  // AGENTS.md Duration policy universal ladder) ════════════════════════
  describe('Q8 ceiling clock (disk-derived, base form)', () => {
    const REFUSAL_COPY = 'Starry Form has no parseable authored duration — the form was not assumed (data defect: check the 2024 classes.json Starry Form automation row).';

    it('DISK BY-name anchor: the row is self-consistent at 10 minutes, carries NO concentration, and the emitted stamps + clock ride those bytes', async () => {
      // Prose ∧ byte agree post-migration; the standing-textbook check: 2024
      // Starry Form has no "Concentration, up to …" narration and no
      // concentration flag — its enders are dismiss/Incapacitated/re-use.
      expect(starryFeature.description).toContain('The form lasts for 10 minutes.');
      expect(starryFeature.description).not.toMatch(/Concentration, up to/);
      expect(starryAuto.duration).toBe('10_minutes');
      expect(starryAuto.concentration).toBeUndefined();
      expect(starryFeature.concentration).toBeUndefined();

      mockRuntime();
      const diskAction = { name: starryFeature.name, automation: starryAuto };
      await applyConstellationOption(diskAction, makePlayerStats(), campaignName, 'Chalice');

      // Buff + te stamps ride the disk byte verbatim (fallback laundering gone).
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([expect.objectContaining({ name: 'Starry Form', duration: '10_minutes' })]),
        campaignName,
      );
      // Clock DERIVED off that byte: 10 min ⇒ 100 rounds @ 1 round = 6 s +
      // the ladder class 'combat' — exact raw-arg capture. The effects arm
      // is the VERBATIM Twinkling-expiry revert (fix#41/#43): buff + te.
      expect(addExpiration).toHaveBeenCalledTimes(1);
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: playerName,
        targetName: playerName,
        effects: [
          { type: 'remove_active_buff', buffName: 'Starry Form' },
          { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
        ],
        campaignName,
        rounds: 100,
        until: 'combat',
      });
    });

    it('marker is DERIVED, never hardcoded: an overridden 1_hour byte arms {600, rest} off the same parser — class follows the byte', async () => {
      mockRuntime();
      await applyConstellationOption(makeAction({ duration: '1_hour' }), makePlayerStats(), campaignName, 'Archer');
      expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 600, until: 'rest' }));
    });

    it('unparseable/missing duration is a data defect: LOUD console.error + refusal popup, ZERO writes, ZERO clocks, ZERO logs (no fabricated clock)', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      for (const duration of [undefined, '', 'until cured']) {
        mockRuntime();
        const action = makeAction();
        if (duration === undefined) delete action.automation.duration;
        else action.automation.duration = duration;

        const result = await applyConstellationOption(action, makePlayerStats(), campaignName, 'Archer');

        expect(result, String(duration)).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Starry Form',
            automationType: 'starry_form',
            description: REFUSAL_COPY,
            automation: action.automation,
          },
        });
        expect(spy).toHaveBeenCalledWith(`[starryForm] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        vi.clearAllMocks();
      }
      spy.mockRestore();
    });
  });

  // ══ SF3 RE-CHOOSE CLOCK DEDUPE (lane G10, owner ruling 2026-11-30,
  // fix#48 NEW QUEUE) ═══════════════════════════════════════════════════
  // Choosing a constellation while a prior-mode Starry Form clock is armed
  // must REVERT-THEN-ARM (cancelStarryFormClock): the buff splice + te filter
  // already swap the mode, and the queue cancel deletes the prior clock entry
  // BEFORE the fresh addExpiration, so a re-choose leaves exactly ONE starry
  // clock + ONE te. Foreign-caster clock entries survive untouched; a
  // missing/corrupt queue fabricates no queue write (CLA-053 presence law).
  describe('SF3 re-choose clock dedupe (revert-then-arm)', () => {
    const ownClock = () => ({
      target: playerName,
      effects: [
        { type: 'remove_active_buff', buffName: 'Starry Form' },
        { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
      ],
      appliedRound: 1,
      expiryRounds: 100,
      expireOnCreatureName: null,
      until: 'combat',
    });
    const foreignClock = () => ({
      target: playerName,
      effects: [{ type: 'remove_target_effect', effectKey: 'starry_form', source: 'OtherDruid', target: 'OtherDruid' }],
      appliedRound: 40,
      expiryRounds: 100,
      expireOnCreatureName: null,
    });

    it('cancels the prior ceiling clock BEFORE arming (revert-then-arm order) — exactly ONE surviving starry clock, foreign clock byte-identical', async () => {
      const foreign = foreignClock();
      let queue = [foreign, ownClock()];
      const seq = [];
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === 'activeBuffs') return [{ ...archerBuff }];
        if (key === 'targetEffects') return [];
        if (key === 'pendingExpirations') return queue;
        return 2;
      });
      setRuntimeValue.mockImplementation((name, key, value) => {
        if (key === 'pendingExpirations') { queue = value; seq.push('cancel'); }
        return Promise.resolve();
      });
      addExpiration.mockImplementationOnce(() => { seq.push('arm'); });

      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      // The cancel write lands first; the fresh arm (real addExpiration would
      // append the pinned byte-shape entry) is the only clock armed after it.
      expect(seq).toEqual(['cancel', 'arm']);
      expect(queue).toEqual([foreign]);
      expect(queue[0]).toBe(foreign); // survives byte-identical
      expect(addExpiration).toHaveBeenCalledTimes(1);

      // ONE te with the switched mode (no stacking): the source-keyed te
      // filter above already replaces, this pins it end-to-end.
      const teWrite = setRuntimeValue.mock.calls.find(c => c[0] === 'campaign' && c[1] === 'targetEffects');
      const starryTes = teWrite[2].filter(te => te.effect === 'starry_form');
      expect(starryTes).toHaveLength(1);
      expect(starryTes[0]).toEqual({
        effect: 'starry_form',
        source: playerName,
        target: playerName,
        constellation: 'Chalice',
        duration: '10_minutes',
      });
    });

    it.each([[null], [undefined], ['corrupt']])(
      'a %p stored queue fabricates no queue write and never blocks the fresh arm',
      async (queueValue) => {
        getRuntimeValue.mockImplementation((name, key) => {
          if (key === 'activeBuffs') return [];
          if (key === 'targetEffects') return [];
          if (key === 'pendingExpirations') return queueValue;
          return 2;
        });
        setRuntimeValue.mockImplementation(() => Promise.resolve());

        await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

        expect(setRuntimeValue).not.toHaveBeenCalledWith(
          playerName, 'pendingExpirations', expect.anything(), campaignName,
        );
        expect(addExpiration).toHaveBeenCalledTimes(1);
      },
    );
  });
});