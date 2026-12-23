// @maintained-by-ai 2026-12-11
// #1901 dominateHandler.beast — canonical home for dominateHandler.handle internals.
// FIRST of the dominate TRIO (#1901 beast / #1902 monster / #1903 person, back-to-back),
// and the trio is ONE spell-name-driven module, NOT charm-shell-style (#1883) config
// wrappers: automation/index.js maps dominate_beast/monster/person all to the same
// handleDominate — there is no per-spell config table. Every spell-flavored string
// derives from action.name inside the handler: rollType `save-${name.toLowerCase()
// .replace(/\s+/g,'-')}`, condition reason `${name} spell`, console prefix `[${name}] Error:`.
//
// Trio seam map (recorded 2026-10-16, re-verified at source 2026-12-11):
// - THIS file (#1901, Dominate Beast lane) owns dominateHandler.js handle() internals as
//   own composition: cast seam (buildSaveDc, storeSpellLastAttack unconditional, exact
//   no-target popup, createSaveListener exact keys incl. the metaCtx.metamagicHeighten→
//   disadvantage transport), success leg recordDominateSuccess (popup + save_result log +
//   addTargetResult ledger, ?? 0 defaults), failed leg applyDominateCharm (legacy
//   activeConditions charmed write with case-fold dedup/preserve + corrupt-state guards,
//   ZERO activeConditionMeta writes — differs from charmSpellUtils.applyCharmFailure by
//   design, pinned via setRuntimeValue call count), the dominate-distinct expiration
//   effects:[{type:'dominated'}] latch with its base G2 backstop clock (dominateHandler
//   is the ONLY writer of 'dominated' expirations — consumed by
//   applyDamage.findDomination/handleDominateRepeatSave, own lane), full-string
//   telepathic-link/command-issue note + popup, and the [Dominate Beast] log-rejection
//   catches (both addEntry catch sites pinned in one leg).
// - rollNpcSave DELEGATION is pinned here through the REAL charmSpellUtils (its
//   rollSaveForCreature/rollD20 deps remock under it). rollNpcSave internals (creature
//   passthrough arg order, 2d20 keep-high/keep-low, no-creature fallback) are canon in
//   the charm pair #1884/#1885 (see the seam map at charmSpellUtils.aura-immunity.test.js,
//   which assigns dominate consumers their own delegation-only lane). Siblings therefore
//   never re-run fallback internals here.
// - Trimmed OUT 2026-12-11 (same execution path, stronger owner elsewhere): the G2
//   drain-matrix legs (queue predicates on the {10,'combat'} row are owned by
//   dominateHandler.person.test.js's G2 slot leg + expirationQueue.test.js module canon;
//   the raw-arg half of the old leg is pinned exactly by the latch test below) and the
//   G5 upcast-ladder legs (resolveAuthoredDuration highest-rung-≤-slot selection + the
//   malformed/non-numeric loud legs are owned by dominateHandler.person.test.js; the
//   Monster rest-rung by dominateHandler.monster.test.js).
// - Downstream 'dominated' consumers live OUTSIDE this file: damage-triggered repeat saves
//   + domination end are applyDamage.findDomination/handleDominateRepeatSave (own lane);
//   turn-bound command enforcement is GM adjudication carried in the note/popup text — no
//   turn/initiative seam lives in this handler, and the command spell itself is
//   commandHandler's own lane.
// - Sibling lanes (#1902 monster / #1903 person): spell-name variants ONLY — derived
//   rollType 'save-dominate-monster'/'save-dominate-person', reason strings, own-name
//   popup/log full-strings. The internals canonized above must NOT be re-run there.
//   Service-side beast gating (Beast-type check, injury-advantage roll, slot refund) is
//   dominateBeastService.test.js; the monster/person trigger hop additionally carries
//   checkCompelledDuelAttackExpiry (triggerSpells.js) — service lanes, not this handler.
//
// Beast caller liveness (grep-verified 2026-10-16): triggerSpells.js handleDominateBeast →
// dominateBeastService.triggerDominateBeast (builds automation.type 'dominate_beast',
// advantage from target-not-full-health) → executeHandler → automation/index.js
// `dominate_beast: handleDominate`.
// Seam notes:
// - buildSaveDc stubbed to 16 (≠ automation.saveDc 15) so every DC pin proves the source
//   is buildSaveDc, not action.automation.saveDc.
// - makeAction MERGES automation overrides into the shell (never replaces).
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
  // setRuntimeObject/getAllStoreKeys satisfy the REAL zoneDurationClock →
  // expirationQueue → clearExpirationEffects chain (linked via dominateHandler's own
  // imports) against this mocked module.
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  rollSaveForCreature: vi.fn(),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
}));

// Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-immunity
// oracle (isConditionImmune2024) mocked wholesale: this file owns the handler's
// CONSULTATION of the gate, not the oracle's faces (charmImmunity.test.js owns
// those). importActual-spread keeps every other export real (the #990 /
// DURABLE-INFRA discipline); the false default keeps every pre-existing pin
// byte-identical. The person/monster siblings load the REAL oracle and stay dark
// (they pass no roster).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { handle } from './dominateHandler.js';
import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const campaignName = 'test-campaign';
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

// MERGE-style helper: automation overrides splice into the shell, not replace it.
function makeAction(automation = {}, rest = {}) {
  return {
    name: 'Dominate Beast',
    automation: { type: 'dominate_beast', saveType: 'WIS', saveDc: 15, ...automation },
    // G2 D1=B: backstop clock derives off this disk row ('Up to 1 minute' 5e /
    // 'Concentration, up to 1 minute' 2024 — same rung ⇒ {10,'combat'}).
    spell: { name: 'Dominate Beast', duration: 'Up to 1 minute' },
    ...rest,
  };
}

function setupBaseMocks(saveResult = { success: true }, isNpc = false) {
  resolveTarget.mockResolvedValue({
    target: { name: 'Goblin', type: isNpc ? 'npc' : 'player' },
    cs: {
      creatures: [
        { name: 'Goblin', type: isNpc ? 'npc' : 'player', saveBonuses: { WIS: 2 } },
      ],
    },
  });
  const lane = {
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  };
  createSaveListener.mockReturnValue(lane);
  createAutoResolvedSave.mockReturnValue(lane);
}

describe('dominateHandler.handle (Dominate Beast — trio canon)', () => {
  let windowEvents;
  beforeEach(() => {
    vi.clearAllMocks();
    buildSaveDc.mockReturnValue(DC);
    // Capture dispatched CustomEvents (save-result rides the NPC dispatch leg).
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
    it('no target: unconditional rollback snapshot, exact no-effect popup for null/empty/missing target, no prompt, no log', async () => {
      resolveTarget.mockResolvedValue(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Dominate Beast',
        saveType: 'WIS',
        saveDc: DC,
        attackScope: 'single',
      });
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Dominate Beast',
          description: 'No target selected. Dominate has no effect.',
        },
      });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();

      // Same guard also catches a resolved envelope with no usable name.
      for (const envelope of [{ target: null }, {}, { target: {} }]) {
        resolveTarget.mockResolvedValue(envelope);

        const empty = await handle(makeAction(), makePlayerStats(), campaignName, null);

        expect(empty.payload.description).toBe('No target selected. Dominate has no effect.');
      }
      expect(createSaveListener).not.toHaveBeenCalled();
    });

    // fixpass#1256 (S225 staged plan batch 1 — Dominate ×3, one shared handler):
    // the service resolves the PAID slot (generic lane: SP-007 metaCtx.slotLevel;
    // metamagic lane: modifiedSpell.level) and the stamp must record it. MUTANT:
    // revert the handler's overchannelSpellLevel cfg line → RED here.
    it('fixpass#1256 upcast falsifier: an upcast cast stamps the PAID slot level, not the base', async () => {
      setupBaseMocks({ success: true });

      // Paid lv6 vs the 5e row's disk-true base (level 4 — the fixture's spell
      // face carries it): a spell.level read would stamp 4 and redden this pin.
      await handle(
        makeAction({}, {
          spell: { name: 'Dominate Beast', level: 4, duration: 'Up to 1 minute' },
          spellSlotLevel: 6,
        }),
        makePlayerStats(),
        campaignName,
        null,
      );

      expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
        casterName: 'TestCaster',
        spellName: 'Dominate Beast',
        saveType: 'WIS',
        saveDc: DC,
        attackScope: 'single',
        overchannelSpellLevel: 6,
      });
    });

    it('opens WIS prompt with exact args, DC from buildSaveDc, mapName ignored, full-string cast log', async () => {
      setupBaseMocks();

      await handle(makeAction(), makePlayerStats(), campaignName, 'some-map');

      expect(buildSaveDc).toHaveBeenCalledWith({ type: 'dominate_beast', saveType: 'WIS', saveDc: 15 }, expect.any(Object));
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
        abilityName: 'Dominate Beast',
        description: 'TestCaster casts Dominate Beast on Goblin! Goblin must make a WIS save (DC 16) or become Charmed.',
        promptId: 'test-prompt-id',
      });
    });

    it('advantage and Heightened Spell transport ride the prompt and cast log', async () => {
      setupBaseMocks();

      await handle(makeAction({ advantage: true }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ advantage: true, disadvantage: false }));
      const advLog = addEntry.mock.calls.find(call => call[1]?.type === 'ability_use');
      expect(advLog[1].description).toBe('TestCaster casts Dominate Beast on Goblin! Goblin must make a WIS save (DC 16) with Advantage or become Charmed.');

      setupBaseMocks();

      await handle(makeAction({}, { metaCtx: { metamagicHeighten: true } }), makePlayerStats(), campaignName, null);

      expect(createSaveListener).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ advantage: false, disadvantage: true }));
    });

    it('missing automation defaults to {} at the buildSaveDc seam; the cast still completes', async () => {
      setupBaseMocks({ success: false });

      const result = await handle({ name: 'Dominate Beast' }, makePlayerStats(), campaignName, null);

      expect(buildSaveDc).toHaveBeenCalledWith({}, expect.any(Object));
      expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        saveType: 'WIS',
        saveDc: DC,
        advantage: false,
        disadvantage: false,
      }));
      expect(result.payload.description).toContain('Charmed');
    });
  });

  describe('NPC auto-save (rollNpcSave delegation — internals owned by pair #1884/#1885)', () => {
    it('delegates to charmSpellUtils.rollNpcSave and resolves via the prompt-free auto lane', async () => {
      rollSaveForCreature.mockReturnValue({ roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });
      setupBaseMocks({ success: false }, true);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      // Creature branch passthrough: arg order (creature, 'WIS', dc, disadvantage, advantage).
      expect(rollSaveForCreature).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Goblin', type: 'npc', saveBonuses: { WIS: 2 } }),
        'WIS',
        DC,
        false,
        false,
      );
      // Regression (bug-animal-friendship-npc-saveroll-prompt-mounts-stale-
      // after-auto-resolve): the auto-rolled save rides the prompt-free lane.
      expect(createAutoResolvedSave).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        targetName: 'Goblin',
        saveType: 'WIS',
        saveDc: DC,
        dcSuccess: 'none',
        condition: 'charmed',
      }), { roll: 8, total: 10, bonus: 2, success: false, rawRolls: [8, 12] });
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(sendSaveResult).not.toHaveBeenCalled();
      expect(windowEvents.filter(e => e.type === 'save-result')).toEqual([]);
    });

    it('advantage is forwarded on the delegation; player targets never delegate', async () => {
      rollSaveForCreature.mockReturnValue({ roll: 4, total: 6, bonus: 2, success: false, rawRolls: [4, 18] });
      setupBaseMocks({ success: false }, true);

      await handle(makeAction({ advantage: true }), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'WIS', DC, false, true);

      setupBaseMocks({ success: true });

      await handle(makeAction({ advantage: true }), makePlayerStats(), campaignName, null);

      expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
      // NPC leg rode the prompt-free auto lane; the player leg armed the
      // listener; neither books a saveResult any more.
      expect(createAutoResolvedSave).toHaveBeenCalledTimes(1);
      expect(createSaveListener).toHaveBeenCalledTimes(1);
      expect(sendSaveResult).not.toHaveBeenCalled();
    });
  });

  describe('successful save', () => {
    it('exact popup + save_result log + rollback ledger; zero condition/expiration writes; ?? 0 defaults', async () => {
      // Live lane-result shape: the awaited dispatch carries saveBonus (never a
      // bare bonus) — the copy must render the REAL number, not the ?? 0 default.
      setupBaseMocks({ success: true, roll: 12, total: 17, saveBonus: 5 });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Dominate Beast',
          description: 'Goblin succeeded on WIS save (DC 16) against Dominate Beast. Roll: 12 + 5 = 17.',
        },
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'save_result',
        characterName: 'TestCaster',
        rollType: 'save-dominate-beast',
        targetName: 'Goblin',
        saveDc: DC,
        saveType: 'WIS',
        success: true,
        description: 'Goblin succeeded on WIS save against Dominate Beast.',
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
      expect(addEntry).toHaveBeenCalledTimes(2);

      // Second cast without roll metadata: ?? 0 defaults pin popup and ledger shape.
      setupBaseMocks({ success: true });

      const bare = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(bare.payload.description).toBe('Goblin succeeded on WIS save (DC 16) against Dominate Beast. Roll: 0 + 0 = 0.');
      expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ roll: 0, total: 0 }));
    });
  });

  describe('failed save (own composition)', () => {
    // Charm mechanics: the dominate lane writes legacy activeConditions ONLY — an
    // activeConditionMeta write (charmSpellUtils.applyCharmFailure does one) would be a
    // SECOND setRuntimeValue call, so the count pin below proves the lane difference.
    it.each([
      { label: 'case-fold dedup preserves unrelated conditions', stored: ['frightened', 'Charmed'], expected: ['frightened', 'charmed'] },
      { label: 'null stored conditions are replaced by a lone charmed', stored: null, expected: ['charmed'] },
      { label: 'corrupt non-array stored conditions are replaced by a lone charmed', stored: 'not-an-array', expected: ['charmed'] },
    ])('charm write: $label', async ({ stored, expected }) => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue(stored);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(getRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', campaignName);
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', expected, campaignName);
    });

    it('registers the dominate-distinct dominated expiration latch exactly (sole writer, consumed by applyDamage.findDomination)', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'dominated', condition: 'charmed' }],
        campaignName,
        // G2 D1=B (owner ruling 2026-11-29): disk-row-derived backstop clock.
        // Beast row 'Up to 1 minute' ⇒ {rounds:10, until:'combat'}; the spell's
        // concentration + damage/repeat-save ender stay primary — first wins.
        rounds: 10,
        until: 'combat',
      });
    });

    it('ledger + condition/save_result logs + popup, full strings; roll/total default to 0', async () => {
      // Live lane-result shape: saveBonus rides the dispatch — the failed-leg
      // copy renders the real number (fixpass#2 Cat-1 misread class).
      setupBaseMocks({ success: false, roll: 5, total: 7, saveBonus: 2 });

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
        reason: 'Dominate Beast spell',
        // fixpass#1278 (Class D log-honesty): the two fabricated clauses
        // ("regards them as a friendly acquaintance" — charm-family text;
        // "ends if ... deal damage" — omitted the book's re-save) are gone;
        // the note is book-true in both editions (see dominateHandler.js).
        note: 'Goblin is Charmed by TestCaster. You have a telepathic link with the target as long as you are on the same plane of existence. You can use this link to issue commands to the target (no action required). The spell ends when the target takes damage and succeeds on a WIS save.',
        timestamp: expect.any(Number),
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-dominate-beast',
        success: false,
        description: 'Goblin failed WIS save against Dominate Beast and is Charmed.',
      }));
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Dominate Beast',
          description: 'Goblin failed WIS save (DC 16) against Dominate Beast. Roll: 5 + 2 = 7 — Goblin is Charmed by TestCaster. You have a telepathic link with the target and can issue commands to it (no action required). The spell ends if concentration is lost. A new combat or a rest ends it earlier.',
        },
      });

      setupBaseMocks({ success: false });

      await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(addTargetResult).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({ roll: 0, total: 0 }));
    });
  });

  describe('error handlers (log rejections never break the cast)', () => {
    it('rejections on BOTH the cast log and the failed-leg save_result log are caught under the [Dominate Beast] prefix; charm write and popup intact', async () => {
      setupBaseMocks({ success: false });
      getRuntimeValue.mockReturnValue([]);
      addEntry.mockImplementation((campaign, entry) => (
        entry.type === 'ability_use' || entry.type === 'save_result'
          ? Promise.reject(new Error('log write failed'))
          : Promise.resolve()
      ));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      await vi.waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledTimes(2);
      });
      expect(consoleSpy).toHaveBeenCalledWith('[Dominate Beast] Error:', expect.any(Error));
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
      expect(result.payload.description).toContain('Charmed');
      consoleSpy.mockRestore();
    });
  });

  // ── Ruling 5.7 (owner ruling 2026-12-21) — the 2024 GENERAL condition-
  // immunity gate (2024 PHB p.28). Dominate Person/Beast/Monster carry NO
  // per-spell immunity clause in either edition (Dominate is NOT one of the B2-4
  // charm-clause spells) → the 2024 gate STANDS ALONE. It fires BEFORE the
  // Restore Balance consult (an immune target never consumes the armed reaction).
  describe('Ruling 5.7 — 2024 general condition-immunity gate', () => {
    beforeEach(() => {
      isConditionImmune2024.mockResolvedValue(false);
    });

    it('a 2024 Charmed-immune target AUTOMATICALLY SUCCEEDS — no save prompt, save_result success + null-roll ledger, ZERO charmed writes, Restore Balance never consulted', async () => {
      setupBaseMocks({ success: false });
      isConditionImmune2024.mockResolvedValue(true);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, [{ name: 'Goblin' }]);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [{ name: 'Goblin' }], 'charmed');
      // No save prompt / auto-resolved save is armed for an immune target.
      expect(createSaveListener).not.toHaveBeenCalled();
      expect(createAutoResolvedSave).not.toHaveBeenCalled();
      // Auto-success ledger (roll/total null — no roll occurred).
      expect(addTargetResult).toHaveBeenCalledWith(campaignName, {
        targetName: 'Goblin',
        saveResult: 'success',
        roll: null,
        total: null,
        conditions: [],
        appliedDamage: 0,
      });
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'save_result',
        rollType: 'save-dominate-beast',
        targetName: 'Goblin',
        success: true,
        description: 'Goblin automatically succeeds on the save against Dominate Beast (immune to the Charmed condition).',
      }));
      // ZERO charmed condition write, NO expiration.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Dominate Beast',
          description: 'Goblin is immune to the Charmed condition — Dominate Beast has no effect.',
        },
      });
    });

    it('FALSIFIER: a NON-immune target takes the normal save (oracle false → prompt armed, charmed on fail)', async () => {
      setupBaseMocks({ success: false });
      isConditionImmune2024.mockResolvedValue(false);
      getRuntimeValue.mockReturnValue([]);

      await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Goblin', type: 'player' }, [], 'charmed');
      expect(createSaveListener).toHaveBeenCalled();
      expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
    });
  });
});
