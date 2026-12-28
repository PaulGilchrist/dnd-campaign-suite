// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// Crown of Madness cast lane — canonical home for crownOfMadnessHandler.handle.
// Live path (grep-verified 2026-10-16): spellCastService triggerSpells.js:255 'crown of madness'
// → crownOfMadnessService.triggerCrownOfMadness → executeHandler → automation/index.js:549
// `crown_of_madness: handleCrownOfMadness`.
//
// Seam map (recorded 2026-10-16, verified at source):
// - rollNpcSave DELEGATION is pinned here at crownOfMadnessHandler.js:182 (alongside
//   dominateHandler.js:174). rollNpcSave internals (2d20 keep-low, no-creature fallback)
//   are canon in the charm pair #1884/#1885 (seam map in charmSpellUtils.aura-immunity.test.js).
// - This handler does NOT consume handleCharmSpell — it owns a distinct single-target lane:
//   legacy activeConditions charmed write with NO aura-immunity gate (differs from
//   charmSpellUtils.applyCharmFailure by design), plus its own concentration +
//   combatSummary storage persist (storage.set + 'combat-summary-updated' event) that the
//   charm lane does not do. S247 FACE 3 (owner ruling 2026-12-23): applyCrownCharm NOW stamps
//   activeConditionMeta.charmed.crownRepeatSave — the SELF-CONTAINED repeat-WIS-save lane
//   marker (dc/ability/source/featureName ride ON the marker; the charmed meta slot is shared
//   with the charm lane, whose spread preserves a marker but overwrites a top-level dc, so a
//   top-level dc read could mis-roll the CoM repeat at a later charm's DC). Adjudicated at the
//   turn-end seam by crownOfMadnessService.applyCrownOfMadnessTurnEnd (the #756 B/D template).
//   All pinned below as own composition.
// - The end-of-turn repeat WIS save is now a LANDED turn-end lane (S247 FACE 3 — the #1271
//   "GM-adjudicated via the note/popup text" record is RETIRED); the 'on each of its turns'
//   melee-attack enforcement remains GM adjudication carried in the note/popup text. The
//   crown_of_madness te (targetEffectDefinitions.js:753) is a manual GM-registry entry owned
//   by targetEffectDefinitions.test.js. This handler produces no targetEffect.
// - NPC dispatch arity is honest (#23, owner ruling 2026-12-20): the crown lane forwards
//   (creature, dc, advantage, disadvantage) — the Heightened disadvantage rides the NPC
//   auto-roll like every other spell (B4-2's pinned asymmetry deliberately flipped; the
//   consult/cancel seam is pinned in crownOfMadnessHandler.restore-balance.test.js).
// Seam notes:
// - buildSaveDc is stubbed to 16 (≠ automation.saveDc 15) so every downstream pin proves the
//   DC source is buildSaveDc, not action.automation.saveDc.
// - storeSpellLastAttack fires BEFORE resolveTarget and unconditionally (pinned).
// - Turn-based: all writes are cast-time only; no timers, no wall-clock decay.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
  createAutoResolvedSave: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('./charmSpellUtils.js', () => ({
  rollNpcSave: vi.fn(),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
  addConcentration: vi.fn(),
}));

const combatSummaryRef = { creatures: [] };
vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => combatSummaryRef),
}));

vi.mock('../../../ui/storage.js', () => ({
  __esModule: true,
  default: {
    set: vi.fn(),
  },
}));

import { handle, CROWN_REPEAT_SAVE_MARKER } from './crownOfMadnessHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { rollNpcSave } from './charmSpellUtils.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';

const campaignName = 'TestCampaign';
// 16 ≠ automation.saveDc 15 → pins that DC flows from buildSaveDc.
const DC = 16;

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

// MERGE-style helper: automation/metaCtx overrides splice into the shell, not replace it.
function makeAction(automationOverrides = {}, rest = {}) {
  return {
    name: 'Crown of Madness',
    automation: { type: 'crown_of_madness', saveType: 'WIS', saveDc: 15, ...automationOverrides },
    ...rest,
  };
}

function setupBaseMocks(saveResult = { success: true }) {
  resolveTarget.mockResolvedValue({
    target: { name: 'Goblin', type: 'player' },
    cs: { creatures: [{ name: 'Goblin', type: 'player', saveBonuses: { WIS: 2 } }] },
  });
  createSaveListener.mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  });
}

function setupNpcMocks(saveResult = { success: false }) {
  const goblin = { name: 'Goblin', type: 'npc', saveBonuses: { WIS: 2 } };
  resolveTarget.mockResolvedValue({ target: goblin, cs: { creatures: [goblin] } });
  createAutoResolvedSave.mockReturnValue({
    promptId: null,
    promise: Promise.resolve(saveResult),
  });
  rollNpcSave.mockReturnValue({ roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });
  return goblin;
}

describe('crownOfMadnessHandler.handle', () => {
  let windowEvents;
  beforeEach(() => {
    vi.clearAllMocks();
    buildSaveDc.mockReturnValue(DC);
    getCombatSummary.mockReturnValue(combatSummaryRef);
    // Capture dispatched CustomEvents (save-result dispatch + combat-summary-updated).
    windowEvents = [];
    vi.spyOn(window, 'dispatchEvent').mockImplementation(event => {
      windowEvents.push(event);
      return true;
    });
  });

  afterEach(() => {
    window.dispatchEvent.mockRestore();
  });

  describe('cast seam (exact keys)', () => {
    it('no target: unconditional rollback before resolveTarget, exact no-effect popup, no prompt', async () => {
      resolveTarget.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Crown of Madness',
        saveType: 'WIS',
        saveDc: DC,
        attackScope: 'single',
      });
      // The rollback ledger fires BEFORE resolveTarget (pinned): a resolveTarget
      // failure must not lose the last-attack record.
      expect(storeSpellLastAttack.mock.invocationCallOrder[0])
        .toBeLessThan(resolveTarget.mock.invocationCallOrder[0]);
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Crown of Madness',
          description: 'No target selected. Crown of Madness has no effect.',
        },
      });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('opens WIS prompt with exact args, DC from buildSaveDc, mapName ignored, full-string cast log', async () => {
      setupBaseMocks();

      await handle(makeAction(), makePlayerStats(), campaignName, 'some-map');

      expect(buildSaveDc).toHaveBeenCalledWith({ type: 'crown_of_madness', saveType: 'WIS', saveDc: 15 }, expect.any(Object));
      expect(resolveTarget).toHaveBeenCalledWith(campaignName, 'TestCaster');
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        attackerName: 'TestCaster',
        saveType: 'WIS',
        saveDc: DC,
        dcSuccess: 'none',
        advantage: false,
        disadvantage: false,
        condition: 'charmed',
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Crown of Madness',
        description: 'TestCaster casts Crown of Madness on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.',
        promptId: 'test-prompt-id',
      });
    });

    it('advantage and Heightened Spell transport ride the prompt and cast log', async () => {
      setupBaseMocks();

      await handle(makeAction({ advantage: true }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ advantage: true, disadvantage: false }));
      const advLog = addEntry.mock.calls.find(call => call[1]?.type === 'ability_use');
      expect(advLog[1].description).toBe('TestCaster casts Crown of Madness on Goblin! Goblin must make a WIS save (DC 16) with Advantage or become Charmed.');

      setupBaseMocks();

      await handle(makeAction({}, { metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ advantage: false, disadvantage: true }));
    });

    it('action with no automation still casts: {} reaches buildSaveDc and the charm lands', async () => {
      setupBaseMocks({ success: false });

      const result = await handle({ name: 'Crown of Madness' }, makePlayerStats(), campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith({}, expect.any(Object));
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
      expect(result.payload.description).toContain('Charmed');
    });
  });

  describe('NPC auto-save (rollNpcSave delegation — internals owned by pair #1884/#1885)', () => {
    it('delegates to charmSpellUtils.rollNpcSave(creature, dc, advantage, disadvantage) and resolves via the prompt-free auto lane', async () => {
      const goblin = setupNpcMocks();

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rollNpcSave).toHaveBeenCalledWith(goblin, DC, false, false);
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): no prompt arm, no result booking, no dispatch.
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        attackerName: 'TestCaster',
        saveType: 'WIS',
        saveDc: DC,
        dcSuccess: 'none',
        advantage: false,
        disadvantage: false,
        condition: 'charmed',
      }, { roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      expect(windowEvents.filter(e => e.type === 'save-result').map(e => e.detail)).toEqual([]);
    });

    // NPC advantage forwarding is pinned in crownOfMadnessHandler.restore-balance.test.js
    // (consume-miss case), and player-targets-never-delegate is pinned THERE too —
    // only the absent-creature edge is owned here.
    it('forwards undefined creature when the target is absent from the combat summary creature list', async () => {
      setupNpcMocks();
      resolveTarget.mockResolvedValue({ target: { name: 'Goblin', type: 'npc' }, cs: { creatures: [] } });
      rollNpcSave.mockReturnValue({ roll: 10, total: 10, bonus: 0, success: false, rawRolls: [10, 10] });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(rollNpcSave).toHaveBeenCalledWith(undefined, DC, false, false);
    });
  });

  describe('successful save', () => {
    it('exact popup + save_result log + rollback ledger; zero condition/expiration/concentration writes', async () => {
      setupBaseMocks({ success: true, roll: 12, total: 17 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Crown of Madness',
          description: 'Goblin succeeded on WIS save against Crown of Madness.',
        },
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-crown-of-madness',
        targetName: 'Goblin',
        saveDc: DC,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save against Crown of Madness.',
      });
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: 12,
        total: 17,
        conditions: [],
        appliedDamage: 0,
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();

      // Second cast without roll metadata: ?? 0 defaults pin the rollback ledger shape.
      setupBaseMocks({ success: true });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ roll: 0, total: 0 }));
    });
  });

  describe('failed save (own composition)', () => {
    it('ledger + condition log + popup, full strings; roll/total default to 0', async () => {
      setupBaseMocks({ success: false, roll: 5, total: 7 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'failure',
        roll: 5,
        total: 7,
        conditions: ['charmed'],
        appliedDamage: 0,
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: 'Goblin',
        condition: 'Charmed',
        reason: 'Crown of Madness spell',
        note: 'Goblin is Charmed by TestCaster. On each of its turns, Goblin must use its action to make a melee attack against a creature chosen by TestCaster before moving. At the end of each of its turns, Goblin can repeat the Wisdom saving throw — on a success, the spell ends.',
        timestamp: expect.any(Number),
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        success: false,
        description: 'Goblin failed WIS save and is Charmed by Crown of Madness.',
      }));
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Crown of Madness',
          description: 'Goblin failed WIS save and is Charmed by Crown of Madness. On each of its turns, Goblin must use its action to make a melee attack against a creature chosen by TestCaster before moving. At the end of each of its turns, Goblin can repeat the Wisdom saving throw — on a success, the spell ends.',
        },
      });

      setupBaseMocks({ success: false, total: 7 });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ roll: 0, total: 7 }));
    });

    it('charmed dedups case-insensitively preserving other conditions; null/non-array storage replaced by a lone charmed', async () => {
      setupBaseMocks({ success: false });
      // Key-aware filter: applyCrownCharm interleaves an activeConditionMeta write
      // after each activeConditions write (the crownRepeatSave marker stamp), so
      // call-INDEX assertions would be brittle — filter by key instead.
      const conditionWrites = () => setRuntimeValue.mock.calls
        .filter(c => c[1] === 'activeConditions')
        .map(c => c[2]);

      getRuntimeValue.mockReturnValue(['frightened', 'Charmed']);
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(getRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', campaignName);
      expect(conditionWrites()).toEqual([['frightened', 'charmed']]);

      getRuntimeValue.mockReturnValue(null);
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(conditionWrites()).toEqual([['frightened', 'charmed'], ['charmed']]);

      getRuntimeValue.mockReturnValue('not-an-array');
      await handle(makeAction(), makePlayerStats(), campaignName, null);
      expect(conditionWrites()).toEqual([['frightened', 'charmed'], ['charmed'], ['charmed']]);
    });

    it('S247 FACE 3: stamps the SELF-CONTAINED crownRepeatSave marker on the charmed meta when the charm lands — dc/ability/source/featureName ride ON the marker, a foreign condition meta survives the spread', async () => {
      setupBaseMocks({ success: false });
      // Key-aware reads (applyCrownCharm reads BOTH activeConditions and
      // activeConditionMeta): empty conditions + a FOREIGN condition meta that
      // must survive the spread untouched.
      getRuntimeValue.mockImplementation((who, key) => {
        if (key === 'activeConditions') return [];
        if (key === 'activeConditionMeta') return { frightened: { dc: 99 } };
        return undefined;
      });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // The marker write: charmed.crownRepeatSave = { source, featureName, dc, ability }.
      // dc = buildSaveDc (stubbed 16), ability = action.automation.saveType 'WIS' lowered.
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditionMeta', {
        frightened: { dc: 99 },
        charmed: {
          [CROWN_REPEAT_SAVE_MARKER]: { source: 'TestCaster', featureName: 'Crown of Madness', dc: 16, ability: 'wis' },
        },
      }, campaignName);
    });

    // (A save SUCCESS never stamps the marker — already pinned by the
    // 'successful save' test's `expect(setRuntimeValue).not.toHaveBeenCalled()`.)

    it('persists expiration latch + concentration + combatSummary write-back and event', async () => {
      setupBaseMocks({ success: false });

      // Book-true fixture: the builder caches spellAbilities.saveDc for EVERY
      // spellcaster — the concentration stamp rides that exact DC (17).
      await handle(makeAction(), makePlayerStats({ spellAbilities: { saveDc: 17 }, proficiency: 4 }), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'charmed', condition: 'charmed' }],
        campaignName,
        rounds: 10,
        until: 'combat',
      });
      expect(addConcentration).toHaveBeenCalledWith(combatSummaryRef, 'TestCaster', 'Crown of Madness', 17);
      expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummaryRef, campaignName);
      expect(windowEvents.filter(e => e.type === 'combat-summary-updated')).toHaveLength(1);
    });

    it('stamps the cached spell-save DC verbatim when present (book-true, exact)', async () => {
      setupBaseMocks({ success: false });

      await handle(makeAction(), makePlayerStats({ spellAbilities: { saveDc: 17 }, proficiency: 4 }), campaignName, null);

      expect(addConcentration).toHaveBeenCalledWith(combatSummaryRef, 'TestCaster', 'Crown of Madness', 17);
    });

    it.each([
      { label: 'no saveDc, proficiency 4 — the retired `|| 8 + (proficiency || 2)` tail fabricated 12', stats: { proficiency: 4 } },
      { label: 'no saveDc, no proficiency — the retired `|| 2` tail fabricated 10', stats: { proficiency: undefined } },
    ])('refuses to stamp a fabricated concentration DC — $label (Class A, gated item 2)', async ({ stats }) => {
      setupBaseMocks({ success: false });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        await handle(makeAction(), makePlayerStats({ spellAbilities: undefined, ...stats }), campaignName, null);

        expect(addConcentration).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
      } finally {
        errSpy.mockRestore();
      }
    });

    it('null combatSummary: skips concentration and persist, charm still lands', async () => {
      setupBaseMocks({ success: false });
      getCombatSummary.mockReturnValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addConcentration).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
      expect(result.payload.description).toContain('Charmed');
    });
  });

  describe('error handlers (log rejections never break the cast)', () => {
    it('every addEntry rejection is caught individually; condition write and popup stay intact', async () => {
      setupBaseMocks({ success: false });
      // Reject ALL log calls: covers the cast log plus both failed-leg logs (condition,
      // save_result) — each site carries its own .catch, so one failure must not skip the rest.
      addEntry.mockRejectedValue(new Error('log failure'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction(), makePlayerStats({ spellAbilities: { saveDc: 17 } }), campaignName, null);

      await vi.waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('[crownOfMadness] Error:', expect.any(Error));
      });
      // Every rejected log produced exactly one caught error — no unhandled rejection, no dropped catch.
      expect(consoleSpy).toHaveBeenCalledTimes(addEntry.mock.calls.length);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
      expect(result.payload.description).toContain('Charmed');
      consoleSpy.mockRestore();
    });
  });
});
