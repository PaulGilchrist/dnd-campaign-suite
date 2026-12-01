// @maintained-by-ai 2026-10-15
// starryFormHandler: modal gate + constellation application lane.
// Deterministic seam: handle() → wildShapeUses consumption gate (level 10+ with a
// constellation already active skips consume) → constellation modal;
// applyConstellationOption() → duration-clock gate (Q8, 2026-11-29: unparseable
// authored duration = loud console.error + refusal popup, zero writes) → buff
// replacement + campaign targetEffect registration (skipSync) + ONE merged
// ceiling-clock addExpiration derived off the disk byte ('10_minutes' ⇒
// {rounds:100, until:'combat'}) + ability_use log. The bottom describes drive
// the REAL queue sweeps (drain matrix) and the REAL clearExpirationEffects
// dispatcher (revert-arm reuse proof). Owns modal/apply/clock only;
// starryFormArrowHandler.test.js owns the Archer attack_roll seam,
// starryFormDamage.test.js owns attack construction,
// twinklingConstellationHandler.test.js owns the switch lane,
// targetEffectDefinitions.test.js owns registry internals.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import classes2024 from '../../../../../public/data/2024/classes.json' with { type: 'json' };

import { handle, applyConstellationOption } from './starryFormHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration, processExpirationList, sweepCombatScopedExpirations, entryDrainsAtSweepSeam } from '../../../rules/effects/expirationQueue.js';
import { clearExpirationEffects } from '../../../rules/effects/clearExpirationEffects.js';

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
// for the raw-arg pins; everything else stays REAL so the drain-matrix legs
// drive the genuine queue + clearExpirationEffects dispatcher. The module
// graph this pulls in (clearExpirationEffects → concentration/services) is
// stubbed below so only the starry revert arms can fire.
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

    it('consumes a Wild Shape use when starry form is already active but player is below level 10', async () => {
      mockRuntime({ buffs: [archerBuff] });

      const result = await handle(makeAction(), makePlayerStats({ level: 5 }), campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('starryFormConstellation');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        1,
        campaignName,
      );
    });

    it('consumes a Wild Shape use and opens the modal when starry form is not active even at level 10+', async () => {
      mockRuntime();

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('starryFormConstellation');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        1,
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
      // W13=G12c promotion (G11-a): uses-counter arm logs exactly one row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'starry_form_refused',
        reason: 'no_uses_remaining',
        description: 'Starry Form refused: no uses remaining. Nothing spent.',
      }));
    });

    it('always decrements wildShapeUses even when a custom resourceKey is present', async () => {
      mockRuntime({ uses: 3 });

      const result = await handle(
        makeAction({ resourceKey: 'starryFormUses', uses: 5 }),
        makePlayerStats(),
        campaignName,
      );

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        2,
        campaignName,
      );
    });
  });

  describe('handle - uses: 0 reads the wild shape resource directly', () => {
    it('decrements the resource when uses is 0 and the resource is available', async () => {
      mockRuntime({ uses: 1 });

      const result = await handle(makeAction({ uses: 0 }), makePlayerStats(), campaignName);

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'wildShapeUses',
        0,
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

    it('replaces an existing Starry Form buff and preserves unrelated buffs', async () => {
      const mageArmor = { name: 'Mage Armor', effect: 'mage_armor' };
      mockRuntime({ buffs: [{ ...archerBuff }, mageArmor] });

      const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Chalice');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ effect: 'starry_form', constellation: 'Chalice' }),
        ]),
        campaignName,
      );
      expect(setRuntimeValue).not.toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ constellation: 'Archer' }),
        ]),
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

    it('applies Archer buff at level 10+ (2d8) and logs the ability use', async () => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Archer');
      expect(result.payload.description).toContain('2d8');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            effect: 'starry_form',
            constellation: 'Archer',
            resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          }),
        ]),
        campaignName,
      );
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

    it('describes Archer damage as 1d8 below level 10', async () => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats({ level: 5 }), campaignName, 'Archer');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Archer');
      expect(result.payload.description).toContain('1d8');
      expect(result.payload.description).not.toContain('2d8');
    });

    it('applies Chalice buff (2d8 healing scaling)', async () => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Chalice');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Chalice');
      expect(result.payload.description).toContain('2d8');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            effect: 'starry_form',
            constellation: 'Chalice',
            resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          }),
        ]),
        campaignName,
      );
    });

    it('applies Dragon buff with concentration benefit but no fly speed below level 10', async () => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats({ level: 5 }), campaignName, 'Dragon');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Dragon');
      expect(result.payload.description).toContain('Concentration Benefit');
      expect(result.payload.description).not.toContain('Fly Speed');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({ constellation: 'Dragon', resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'] }),
        ]),
        campaignName,
      );
    });

    it('applies Dragon buff with fly speed at level 10+', async () => {
      mockRuntime();

      const result = await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Dragon');

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Concentration Benefit');
      expect(result.payload.description).toContain('Fly Speed 20 feet (hover)');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            effect: 'fly_speed_20_hover',
            constellation: 'Dragon',
            flySpeed: 20,
            resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          }),
        ]),
        campaignName,
      );
    });
  });

  // ══ Q8 CEILING-CLOCK LANE (owner ruling 2026-11-29: STARRY FORM = 10
  // MINUTES — prose, automation bytes, and engine clock must ALL match;
  // AGENTS.md Duration policy universal ladder) ════════════════════════
  describe('Q8 ceiling clock (disk-derived, base form)', () => {
    const REFUSAL_COPY = 'Starry Form has no parseable authored duration — the form was not assumed (data defect: check the 2024 classes.json Starry Form automation row).';

    // Entry as the REAL addExpiration would store it (expirationQueue.js:33;
    // appliedRound from the mocked getCurrentCombatRound() ⇒ 1).
    function armedEntryFromCapture() {
      const args = addExpiration.mock.calls[0][0];
      return {
        target: playerName,
        effects: args.effects,
        appliedRound: 1,
        expiryRounds: args.rounds,
        expireOnCreatureName: null,
        until: args.until,
      };
    }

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

    it('drain matrix (universal ladder, class combat): drains at newCombat, shortRest, AND longRest seams; matures exactly at appliedRound+100; whichever-first wins', async () => {
      mockRuntime();
      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Archer');
      const entry = armedEntryFromCapture();
      expect(entry).toEqual({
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

      // Class predicate (expirationQueue SWEEP_CLASS_SEAMS.combat).
      expect(entryDrainsAtSweepSeam(entry, 'newCombat')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(entry, 'longRest')).toBe(true);

      // Round seam: SILENT + retained through appliedRound+99, matures at
      // +100 (count maturity is the "whichever-first" partner of the sweeps).
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(processExpirationList([entry], 100, playerName, campaignName, 'Nobody'))
        .toEqual({ processed: [entry], expiredCount: 0, changed: false });
      expect(spy).not.toHaveBeenCalled();
      expect(processExpirationList([entry], 101, playerName, campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
      spy.mockRestore();

      // Sweep seam EARLIER than maturity: newCombat drains it exactly once
      // and rewrites the store (NB-1 reload-merge → empty).
      const armed = [entry];
      getRuntimeValue.mockImplementation((name, key) =>
        (name === playerName && key === 'pendingExpirations' ? armed : []));
      setRuntimeValue.mockClear();
      expect(sweepCombatScopedExpirations({ campaignName, ownerName: playerName, seam: 'newCombat' })).toBe(1);
      expect(setRuntimeValue).toHaveBeenLastCalledWith(playerName, 'pendingExpirations', [], campaignName);
    });

    it('revert-arm proof through the REAL clearExpirationEffects dispatcher: buff stripped (unrelated kept), starry_form te stripped by source+target (other sources kept) — no duplicated revert logic', async () => {
      const otherBuff = { name: 'Bless', effect: 'bless' };
      const starryFormBuff = { name: 'Starry Form', effect: 'starry_form', constellation: 'Dragon', duration: '10_minutes' };
      const starryTe = { effect: 'starry_form', source: playerName, target: playerName, constellation: 'Dragon', duration: '10_minutes' };
      const otherTe = { effect: 'starry_form', source: 'OtherSorcerer', target: 'OtherSorcerer', constellation: 'Archer' };
      const unrelatedTe = { effect: 'bless', source: 'OtherSorcerer', target: playerName };

      // The base lane's clock effects are BYTE-IDENTICAL to the Twinkling
      // switch's expiry arm (twinklingConstellationHandler.js:182-192) — the
      // shared dispatcher arm, reused verbatim.
      mockRuntime();
      await applyConstellationOption(makeAction(), makePlayerStats(), campaignName, 'Dragon');
      const entry = armedEntryFromCapture();
      expect(entry.effects).toEqual([
        { type: 'remove_active_buff', buffName: 'Starry Form' },
        { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
      ]);

      getRuntimeValue.mockImplementation((name, key) => {
        if (name === playerName && key === 'activeBuffs') return [starryFormBuff, otherBuff];
        if (key === 'targetEffects') return [starryTe, otherTe, unrelatedTe];
        return [];
      });
      setRuntimeValue.mockClear();

      clearExpirationEffects(entry.effects, entry.target, playerName, campaignName, entry);

      expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'activeBuffs', [otherBuff], campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [otherTe, unrelatedTe], campaignName);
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
