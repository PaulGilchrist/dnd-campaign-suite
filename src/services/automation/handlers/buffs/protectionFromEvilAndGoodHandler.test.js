// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Handler lane for Protection from Evil and Good (SP-094): deterministic contract
// tests over mocked collaborators. Pins the popup payload, the single merged
// store writes (activeBuffs + warded types), targetEffects stale-row replacement
// on activation and precise removal on toggle-off, the owner-law expiration
// payload (finite 100 rounds + until:'combat'), the pendingExpirations ward-clock
// retirement on toggle-off, skipSync on deactivation writes, and the read-only
// helpers — this is the only lane that runs them for real (every consumer lane
// mocks this handler). Class A #1078 (the #1062 duration sibling): the retired
// `spell.duration || 'Concentration, up to 10 minutes'` fabrication is DELETED —
// both faces refuse LOUD with zero writes when the spell row carries no duration
// (the disk rows author it on BOTH rulesets); makeAction() now carries the honest
// disk row and dedicated refusal pins cover the corrupt face.
// Class A #1151 (S67): the retired `casting_time || '1 action'` buff-row tail is
// DELETED (INERT census — zero consumers of a buff row's castingTime); the buff
// row carries buffToggle's honest castingTime: '' — pinned as a deletion
// falsifier INSIDE the activation test (the fixture row carries casting_time
// '1 bonus action' and it still does not ride).
// The buff-entry shape itself is owned by buffToggle.test.js; consumer seams
// (contextBuilder-sync.pfeg, automationImmunities, badges, registry) mock this
// handler and live in their own lanes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  deleteRuntimeKey: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(() => 30),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

// ── Imports ────────────────────────────────────────────────────

import {
  handle,
  applyProtectionFromEvilAndGood,
  isProtectionFromEvilAndGoodActive,
  isCreatureWarded,
  getProtectionFromEvilAndGoodWardedTypes,
} from './protectionFromEvilAndGoodHandler.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../../services/ui/logService.js';
import * as combatData from '../../../../services/encounters/combatData.js';
import * as rangeValidation from '../../../../services/rules/combat/rangeValidation.js';
import * as targetResolver from '../../common/targetResolver.js';

// ── Helpers ────────────────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestHero';
const TARGET_NAME = 'Ally1';
const SPELL_NAME = 'Protection from Evil and Good';
const WARDED_TYPES = ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
const DEFAULT_DURATION = 'Concentration, up to 10 minutes';
// #481 FIX #5: the caster's spell-save DC (the cached builder value the
// sibling concentration lanes read — protectionFromEnergyHandler SP-103).
const SPELL_SAVE_DC = 15;

const PFEG_BUFF = { name: SPELL_NAME, effect: 'protection_from_evil_and_good' };

// A stale pfeag target-effect row for the target plus an unrelated row: used to
// prove activation REPLACES the target's own row and preserves everyone else's.
const STALE_TE_ROW = { target: TARGET_NAME, effect: 'protection_from_evil_and_good', source: 'OldCaster' };
const UNRELATED_TE_ROW = { target: 'Other', effect: 'shield_of_faith' };

// Caster pendingExpirations seeded for the toggle-off leg: this target's ward
// clock (must be retired) plus two unrelated entries (must survive untouched).
const PENDING_WARD_ENTRY = { target: TARGET_NAME, effects: [{ type: 'remove_active_buff', buffName: SPELL_NAME }] };
const PENDING_OTHER_BUFF_ENTRY = { target: TARGET_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Bless' }] };
const PENDING_OTHER_TARGET_ENTRY = { target: 'OtherTarget', effects: [{ type: 'remove_active_buff', buffName: SPELL_NAME }] };

function makePlayerStats(overrides = {}) {
  // #481 FIX #5: the honest caster row carries spellAbilities.saveDc — the
  // concentration stamp reads it (SP-103 sibling shape), never a fabricated 0.
  return { name: PLAYER_NAME, spellAbilities: { saveDc: SPELL_SAVE_DC }, ...overrides };
}

function makeAction(automation = {}) {
  return {
    name: SPELL_NAME,
    // Class A #1078: the honest disk row — BOTH rulesets author the duration
    // (the retired `|| 'Concentration, up to 10 minutes'` tail fabricated it
    // for rows without one; the corrupt face now refuses — see the refusal pins).
    // Class A #1110 fixture migration: the disk row ALSO authors range 'Touch'
    // — the retired `|| 'Touch'` tail (picker AND buff-row faces) is gone; a
    // row without a range is corrupt and both guards refuse it (see the refusal
    // pins). The buff row carries the validated range (pass-through).
    spell: { range: 'Touch', duration: DEFAULT_DURATION },
    automation: { type: 'protection_from_evil_and_good', ...automation },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('protectionFromEvilAndGoodHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    // Neutral defaults so tests are order-independent.
    targetResolver.resolveMapPositions.mockResolvedValue(null);
    runtimeState.getRuntimeValue.mockReturnValue([]);
    rangeValidation.rangeToFeet.mockReturnValue(30);
    combatData.getCombatSummary.mockReturnValue({ creatures: [] });
  });

  describe('handle', () => {
    it('returns the full target-selection popup contract for a mapped combat', async () => {
      targetResolver.resolveMapPositions.mockResolvedValue({ attackerPos: { x: 3, y: 4 } });
      rangeValidation.rangeToFeet.mockReturnValue(60);
      combatData.getCombatSummary.mockReturnValue({
        creatures: [
          { name: PLAYER_NAME, type: 'player' },
          { name: TARGET_NAME, type: 'creature' },
        ],
      });

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, 'test-map');

      // Caster already in the creature list → included once, unchanged order.
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'protectionFromEvilAndGood_target_selection',
          name: SPELL_NAME,
          creatureTargets: [PLAYER_NAME, TARGET_NAME],
          range: 'Touch',
          rangeFt: 60,
          duration: DEFAULT_DURATION,
          attackerPos: { x: 3, y: 4 },
        },
      });
      expect(targetResolver.resolveMapPositions).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        'test-map',
        PLAYER_NAME
      );
    });

    it('prepends the caster when absent and skips map resolution without a map', async () => {
      combatData.getCombatSummary.mockReturnValue({
        creatures: [
          { name: TARGET_NAME, type: 'creature' },
          { name: 'OtherCreature', type: 'creature' },
        ],
      });

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.creatureTargets).toEqual([PLAYER_NAME, TARGET_NAME, 'OtherCreature']);
      expect(result.payload.attackerPos).toBe(null);
      expect(targetResolver.resolveMapPositions).not.toHaveBeenCalled();
    });

    it('passes the row range through rangeToFeet and carries the row range/duration verbatim', async () => {
      const action = {
        name: SPELL_NAME,
        spell: { range: '30ft', duration: 'Up to 1 hour' },
        automation: { type: 'protection_from_evil_and_good' },
      };

      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(rangeValidation.rangeToFeet).toHaveBeenCalledWith('30ft');
      expect(result.payload.range).toBe('30ft');
      expect(result.payload.rangeFt).toBe(30);
      expect(result.payload.duration).toBe('Up to 1 hour');
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the retired
    // `|| 'Concentration, up to 10 minutes'` tail is DELETED — a
    // missing/blank duration refuses LOUD with the honest popup (NO spend claim
    // — POST-spend site, the lane DOUBLY paid [holy water + slot]: the W13=A
    // "Nothing spent." row would be a FALSE claim, #1119/#1157/#1163 doctrine);
    // the picker never carries a fabricated duration. Strongest form: addEntry
    // NOT called.
    it.each([
      { label: 'spell object is absent', action: { name: SPELL_NAME, automation: { type: 'protection_from_evil_and_good' } } },
      { label: 'spell object is empty', action: { name: SPELL_NAME, spell: {}, automation: { type: 'protection_from_evil_and_good' } } },
      { label: 'duration is blank', action: { name: SPELL_NAME, spell: { duration: '   ' }, automation: { type: 'protection_from_evil_and_good' } } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: SPELL_NAME,
          description: `${SPELL_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[protectionFromEvilAndGoodHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // Class A #1110 (S35) → 2026-12-27 no-false-claim extension (ADJUDICATION
    // BATCH #3 — the #1078/#1163 duration-face doctrine): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the honest popup (NO spend claim — the shared
    // refusal is POST-spend on the apply face, the lane DOUBLY paid [holy water
    // + slot]: the W13=A "Nothing spent." row would be a FALSE claim, the
    // #1078/#1163 doctrine). Strongest form: addEntry NOT called. Healthy
    // control: the picker tests above pin the authored range riding verbatim.
    it('refuses with zero writes when the spell row carries no range', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: SPELL_NAME, spell: { duration: 'Up to 10 minutes' }, automation: { type: 'protection_from_evil_and_good' } };
      const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: SPELL_NAME,
          description: `${SPELL_NAME} refused: the spell row's range could not be resolved — zero writes.`,
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[protectionFromEvilAndGoodHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend doctrine on the shared refusal: the false "Nothing spent."
      // W13=A row is GONE — the guard writes NOTHING (cast log AND refusal log
      // both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('includes only the caster when there is no combat summary', async () => {
      combatData.getCombatSummary.mockReturnValue(null);

      const result = await handle(makeAction(), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.creatureTargets).toEqual([PLAYER_NAME]);
    });
  });

  describe('applyProtectionFromEvilAndGood', () => {
    it('activates on a new target: single merged ward write, stale target effect replaced, concentration + expiration + log registered; the row casting_time does not ride the buff row (#1151)', async () => {
      const combatSummary = { creatures: [{ name: PLAYER_NAME, type: 'player' }] };
      combatData.getCombatSummary.mockReturnValue(combatSummary);
      // A stale pfeag row for this target (e.g. left by an older caster) plus an
      // unrelated row must survive activation untouched.
      runtimeState.getRuntimeValue.mockImplementation((charKey) =>
        charKey === 'campaign' ? [STALE_TE_ROW, UNRELATED_TE_ROW] : []
      );
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      // Class A #1151 (S67): the fixture row KEEPS casting_time '1 bonus action'
      // so the castingTime: '' pin below is a deletion falsifier — the value
      // exists on the row and still does not ride the buff row (the retired
      // `casting_time || '1 action'` tail is gone; the buff row carries
      // buffToggle's honest castingTime: '' mapping for the absent field).
      const action = {
        name: SPELL_NAME,
        spell: { range: 'Touch', duration: DEFAULT_DURATION, casting_time: '1 bonus action' },
        automation: { type: 'protection_from_evil_and_good' },
      };

      const result = await applyProtectionFromEvilAndGood(
        action,
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      // SP-094: activeBuffs + warded types land in ONE merged store write
      // (no racing per-key toggleBuff POST — the setRuntimeObject shape below
      // is the pin; the handler never routes through buffToggle.toggleBuff).
      expect(runtimeState.setRuntimeObject).toHaveBeenCalledWith(
        TARGET_NAME,
        {
          activeBuffs: [
            expect.objectContaining({
              name: SPELL_NAME,
              effect: 'protection_from_evil_and_good',
              duration: DEFAULT_DURATION,
              castingTime: '',
              sourceCharacter: PLAYER_NAME,
            }),
          ],
          protectionFromEvilAndGoodWardedTypes: WARDED_TYPES,
        },
        CAMPAIGN_NAME
      );

      // #481 FIX #5 (SP-103 sibling shape): the concentration stamps the
      // caster's spell-save DC — the retired literal `0` fabricated an
      // invincible concentration (every break check compares `total >= dc`;
      // DC-0 can never fail). Strongest form: the stamped dc IS the sheet
      // face, and is explicitly NOT 0.
      expect(concentrationService.addConcentration).toHaveBeenCalledWith(
        combatSummary,
        PLAYER_NAME,
        SPELL_NAME,
        SPELL_SAVE_DC
      );
      expect(concentrationService.addConcentration.mock.calls[0][3]).not.toBe(0);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'combatSummary',
        combatSummary,
        CAMPAIGN_NAME
      );
      expect(dispatchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'combat-summary-updated' })
      );

      // The target's stale row is REPLACED (not duplicated); the unrelated row
      // is preserved.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          UNRELATED_TE_ROW,
          { target: TARGET_NAME, effect: 'protection_from_evil_and_good', source: PLAYER_NAME, duration: 'concentration' },
        ],
        CAMPAIGN_NAME
      );

      // OWNER-LAW lane-5 (2026-11-29): authored 10-minute concentration ceiling
      // ⇒ FINITE 100 rounds at 1 round = 6 seconds + the until:'combat' sweep
      // marker (new initiative roll / short rest / long rest drain earlier);
      // anchorless — the retired Infinity+anchor hold drained the ward at the
      // warded creature's next turn, which the law supersedes.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: TARGET_NAME,
        effects: [
          { type: 'remove_active_buff', buffName: SPELL_NAME },
          { type: 'remove_target_effect', effectKey: 'protection_from_evil_and_good', source: PLAYER_NAME },
        ],
        campaignName: CAMPAIGN_NAME,
        rounds: 100,
        until: 'combat',
      });

      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({
          type: 'ability_use',
          characterName: PLAYER_NAME,
          abilityName: SPELL_NAME,
          description: expect.stringContaining('protected against'),
        })
      );

      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe(SPELL_NAME);
      expect(result.payload.description).toContain(`cast on ${TARGET_NAME}`);
    });

    it('describes self-cast when target equals caster', async () => {
      combatData.getCombatSummary.mockReturnValue({
        creatures: [{ name: PLAYER_NAME, type: 'player' }],
      });

      const result = await applyProtectionFromEvilAndGood(
        makeAction(),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        PLAYER_NAME
      );

      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.description).toContain('self-cast');
    });

    it('deactivates when already active: clears buff, warded types, target effect, pending ward clock, and concentration', async () => {
      runtimeState.getRuntimeValue.mockImplementation((charKey) => {
        if (charKey === TARGET_NAME) return [PFEG_BUFF];
        if (charKey === 'campaign') {
          return [
            { target: TARGET_NAME, effect: 'protection_from_evil_and_good', source: PLAYER_NAME },
            { target: 'Other', effect: 'protection_from_evil_and_good', source: 'OtherCaster' },
            { target: TARGET_NAME, effect: 'shield_of_faith' },
          ];
        }
        if (charKey === PLAYER_NAME) {
          return [PENDING_WARD_ENTRY, PENDING_OTHER_BUFF_ENTRY, PENDING_OTHER_TARGET_ENTRY];
        }
        return [];
      });
      const combatSummary = {
        creatures: [
          { name: PLAYER_NAME, type: 'player', concentration: { spell: SPELL_NAME } },
        ],
      };
      combatData.getCombatSummary.mockReturnValue(combatSummary);

      const result = await applyProtectionFromEvilAndGood(
        makeAction(),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      // SP-094: buff removed + warded types cleared in ONE merged store write.
      expect(runtimeState.setRuntimeObject).toHaveBeenCalledWith(
        TARGET_NAME,
        { activeBuffs: [], protectionFromEvilAndGoodWardedTypes: [] },
        CAMPAIGN_NAME
      );

      // Only this target's pfeag effect is removed; other entries untouched.
      // skipSync=true because the server already has the data (SSE echo guard).
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          { target: 'Other', effect: 'protection_from_evil_and_good', source: 'OtherCaster' },
          { target: TARGET_NAME, effect: 'shield_of_faith' },
        ],
        CAMPAIGN_NAME,
        true
      );

      // Toggle-off retires this target's pending ward clock so a stale 100-round
      // backstop cannot mature onto a later re-cast; unrelated expiration entries
      // (other buff, other target) survive untouched.
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        PLAYER_NAME,
        'pendingExpirations',
        [PENDING_OTHER_BUFF_ENTRY, PENDING_OTHER_TARGET_ENTRY],
        CAMPAIGN_NAME
      );

      expect(combatSummary.creatures[0].concentration).toBe(null);
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'combatSummary',
        combatSummary,
        CAMPAIGN_NAME
      );

      expect(result.payload.description).toContain('deactivated');
      expect(logService.addEntry).toHaveBeenCalledWith(
        CAMPAIGN_NAME,
        expect.objectContaining({
          type: 'ability_use',
          characterName: PLAYER_NAME,
          abilityName: SPELL_NAME,
          description: expect.stringContaining('deactivated'),
        })
      );
    });

    it('does not clear concentration when caster concentrates on another spell', async () => {
      runtimeState.getRuntimeValue.mockImplementation((charKey) => {
        if (charKey === TARGET_NAME) return [PFEG_BUFF];
        return [];
      });
      combatData.getCombatSummary.mockReturnValue({
        creatures: [
          { name: PLAYER_NAME, type: 'player', concentration: { spell: 'Other Spell' } },
        ],
      });

      await applyProtectionFromEvilAndGood(
        makeAction(),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign',
        'combatSummary',
        expect.anything(),
        CAMPAIGN_NAME
      );
    });

    it('activates without a combat summary: ward still written, no concentration bookkeeping', async () => {
      // getCombatSummary returns null when no board is loaded — the ward must
      // still land; only the concentration bookkeeping is skipped.
      combatData.getCombatSummary.mockReturnValue(null);
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      const result = await applyProtectionFromEvilAndGood(
        makeAction(),
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign',
        'combatSummary',
        expect.anything(),
        CAMPAIGN_NAME
      );
      expect(dispatchSpy).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeObject).toHaveBeenCalledWith(
        TARGET_NAME,
        expect.objectContaining({
          protectionFromEvilAndGoodWardedTypes: WARDED_TYPES,
        }),
        CAMPAIGN_NAME
      );
      expect(expirations.addExpiration).toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalled();
      expect(result.payload.description).toContain(`cast on ${TARGET_NAME}`);
    });

    // #481 FIX #5 (SP-103 sibling guard shape, protectionFromEnergyHandler): a
    // corrupt caster row (no spellAbilities.saveDc) refuses the concentration
    // STAMP loudly — zero concentration writes (no addConcentration, no
    // combatSummary write, no event) — while the ward/buff/clock/log legs are
    // unaffected (the ward still lands; only the break-DC registration is
    // refused rather than fabricated).
    it('refuses the concentration stamp with zero concentration writes when the caster row carries no spell save DC', async () => {
      const combatSummary = { creatures: [{ name: PLAYER_NAME, type: 'player' }] };
      combatData.getCombatSummary.mockReturnValue(combatSummary);
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

      const result = await applyProtectionFromEvilAndGood(
        makeAction(),
        makePlayerStats({ spellAbilities: undefined }),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      expect(errSpy).toHaveBeenCalledWith(
        '[protectionFromEvilAndGoodHandler] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):',
        PLAYER_NAME
      );
      expect(concentrationService.addConcentration).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
        'campaign',
        'combatSummary',
        expect.anything(),
        CAMPAIGN_NAME
      );
      expect(dispatchSpy).not.toHaveBeenCalled();
      // The non-concentration legs still land: ward write, ward clock, log.
      expect(runtimeState.setRuntimeObject).toHaveBeenCalledWith(
        TARGET_NAME,
        expect.objectContaining({
          protectionFromEvilAndGoodWardedTypes: WARDED_TYPES,
        }),
        CAMPAIGN_NAME
      );
      expect(expirations.addExpiration).toHaveBeenCalled();
      expect(logService.addEntry).toHaveBeenCalled();
      expect(result.payload.description).toContain(`cast on ${TARGET_NAME}`);
      errSpy.mockRestore();
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the apply face
    // refuses LOUD with ZERO writes on a duration-less row — the fabricated
    // duration never launders into the activation buff row / ward clock.
    it('refuses with zero writes when the spell row carries no duration', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyProtectionFromEvilAndGood(
        { name: SPELL_NAME, automation: { type: 'protection_from_evil_and_good' } },
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      expect(result.payload.description).toBe(`${SPELL_NAME} refused: the spell row's duration could not be resolved — zero writes.`);
      expect(errSpy).toHaveBeenCalledWith(
        '[protectionFromEvilAndGoodHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        undefined,
      );
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays the holy-water material AND the
      // slot BEFORE applyFn): the false "Nothing spent." W13=A row is GONE —
      // ZERO log rows (cast log AND refusal log both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // Class A #1110 (S35) → 2026-12-27 no-false-claim extension (ADJUDICATION
    // BATCH #3 — the #1078/#1163 duration-face doctrine): the APPLY face
    // refuses LOUD with ZERO writes on a range-less row — range rides the
    // activation buff row, so the fabricated 'Touch' must never launder into
    // the store (the retired `|| 'Touch'` buff-row tail is DELETED; the
    // validated face threads through activateProtection as a pass-through).
    it('refuses with zero writes when the spell row carries no range', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyProtectionFromEvilAndGood(
        { name: SPELL_NAME, spell: { duration: 'Up to 10 minutes' }, automation: { type: 'protection_from_evil_and_good' } },
        makePlayerStats(),
        CAMPAIGN_NAME,
        null,
        TARGET_NAME
      );

      expect(result.payload.description).toBe(`${SPELL_NAME} refused: the spell row's range could not be resolved — zero writes.`);
      expect(errSpy).toHaveBeenCalledWith(
        '[protectionFromEvilAndGoodHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
        { duration: 'Up to 10 minutes' },
      );
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays the holy-water material AND the
      // slot BEFORE applyFn): the false "Nothing spent." W13=A row is GONE —
      // ZERO log rows (cast log AND refusal log both absent).
      expect(logService.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('returns null without any writes when target is missing', async () => {
      for (const target of [null, '']) {
        const result = await applyProtectionFromEvilAndGood(
          makeAction(),
          makePlayerStats(),
          CAMPAIGN_NAME,
          null,
          target
        );

        expect(result).toBeNull();
      }
      expect(runtimeState.setRuntimeObject).not.toHaveBeenCalled();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });

  describe('isProtectionFromEvilAndGoodActive', () => {
    it('returns true only for an exact name+effect buff match', () => {
      runtimeState.getRuntimeValue.mockReturnValue([PFEG_BUFF]);
      expect(isProtectionFromEvilAndGoodActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);

      // Empty store, absent store (null), wrong effect, wrong name → all false.
      for (const stored of [
        [],
        null,
        [{ name: SPELL_NAME, effect: 'some_other_effect' }],
        [{ name: 'Other Spell', effect: 'protection_from_evil_and_good' }],
      ]) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        expect(isProtectionFromEvilAndGoodActive(PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
      }
    });
  });

  describe('isCreatureWarded', () => {
    it('matches warded types case-insensitively', () => {
      runtimeState.getRuntimeValue.mockReturnValue(WARDED_TYPES);

      expect(isCreatureWarded('Aberration', PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
      expect(isCreatureWarded('aberration', PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
      expect(isCreatureWarded('ABERRATION', PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
      expect(isCreatureWarded('Undead', PLAYER_NAME, CAMPAIGN_NAME)).toBe(true);
      expect(isCreatureWarded('Humanoid', PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
      expect(isCreatureWarded('Dragon', PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
    });

    it('returns false for empty ward list, falsy creatureType, or falsy playerName', () => {
      runtimeState.getRuntimeValue.mockReturnValue(WARDED_TYPES);
      for (const creatureType of ['', null, undefined]) {
        expect(isCreatureWarded(creatureType, PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
      }
      for (const playerName of ['', null, undefined]) {
        expect(isCreatureWarded('Aberration', playerName, CAMPAIGN_NAME)).toBe(false);
      }

      runtimeState.getRuntimeValue.mockReturnValue([]);
      expect(isCreatureWarded('Aberration', PLAYER_NAME, CAMPAIGN_NAME)).toBe(false);
    });
  });

  describe('getProtectionFromEvilAndGoodWardedTypes', () => {
    it('returns the stored array from the warded-types key; normalizes absent/malformed values to []', () => {
      runtimeState.getRuntimeValue.mockReturnValue(['Aberration', 'Fiend', 'Undead']);

      expect(getProtectionFromEvilAndGoodWardedTypes(PLAYER_NAME, CAMPAIGN_NAME)).toEqual([
        'Aberration',
        'Fiend',
        'Undead',
      ]);
      expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
        PLAYER_NAME,
        'protectionFromEvilAndGoodWardedTypes',
        CAMPAIGN_NAME
      );

      for (const stored of [null, undefined, 'not-an-array']) {
        runtimeState.getRuntimeValue.mockReturnValue(stored);
        expect(getProtectionFromEvilAndGoodWardedTypes(PLAYER_NAME, CAMPAIGN_NAME)).toEqual([]);
      }
    });
  });
});