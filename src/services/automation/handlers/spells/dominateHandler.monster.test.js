// @maintained-by-ai 2026-12-11
// #1902 dominateHandler.monster — NAME-VARIANT lane of the dominate trio
// (#1901 beast / THIS monster / #1903 person). Internals canon lives in
// dominateHandler.beast.test.js (read its header first): cast-seam keys, the
// no-target branch, NPC auto-save delegation, charm mechanics (dedup/latch/
// ledger defaults) and the console-catch template are NOT re-run here; the
// resolveTarget-beats-decoy disambiguation belongs to the #1903 person lane.
//
// Unique here (2026-12-11 audit):
// 1. Hour-scale REST-rung backstop clock: Monster's disk row is 'Up to 1 hour'
//    ⇒ {600,'rest'} — a NEW initiative roll must NEVER drain it (the
//    person/beast 'combat' rung does drain), rests do, maturity at +600.
// 2. DISK ANCHOR: every clock leg rides the REAL public/data/spells.json row
//    (5e duration + upcast ladder {8:'1_hour', 9:'8_hours'}; the 2024 row is
//    hour-scale with NO ladder) — the hand-copied ladder fixture is gone and a
//    drift guard pins the row (precedent:
//    useSimpleSpellHandlers.animalFriendship.test.js data-drift guard).
// 3. Monster-name plumbing strings: rollType 'save-dominate-monster', reason
//    'Dominate Monster spell', and the class-true rest-rung early-end copy
//    'A rest ends it earlier.' (vs the person lane's combat-rung copy).
//
// Trimmed this pass as REDUNDANT vs #1901 beast canon (same handler, same
// branches, full strings already pinned there): the no-target early-return
// popup and the '[Dominate Monster] Error:' console prefix — name-variant
// re-runs of one shared template added zero confidence.
//
// Caller-shape note: the REAL trigger hop (triggerSpells.js →
// dominateMonsterService.triggerDominateMonster) builds the automation shell
// WITHOUT saveType; that shell shape is pinned by dominateMonsterService.test.js
// (service lane), so the literal here is fixture-only. The handler hardcodes
// saveType:'WIS' at prompt/ledger/rollback regardless.
// Seam notes:
// - buildSaveDc stubbed to 17 (≠ shell saveDc 15) so every DC pin proves the
//   source is buildSaveDc, not action.automation.saveDc (DC trap pattern).
// - Turn-based: all writes are cast-time only; no timers, no wall-clock decay.
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
  // G2 drain-matrix legs drive the REAL clearExpirationEffects merged-write lane.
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

import { handle } from './dominateHandler.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
// G2 drain-matrix legs drive the REAL queue predicates (module unmocked here).
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
// Disk anchor: the real spell rows every clock leg below consumes (no hand-copies).
import spells5e from '../../../../../public/data/spells.json';
import spells2024 from '../../../../../public/data/2024/spells.json';

const campaignName = 'test-campaign';
// 17 ≠ service-shell saveDc 15 → pins that DC flows from buildSaveDc.
const DC = 17;

const MONSTER_ROW = spells5e.find(s => s.name === 'Dominate Monster');
const MONSTER_ROW_2024 = spells2024.find(s => s.name === 'Dominate Monster');

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

// dominateMonsterService.js:38-48 shell shape — note the ABSENT saveType (the
// beast lane's shell carries it) and automation.targetName the handler ignores.
// spell is the REAL disk row; slotLevel optional (absent = base-duration path).
function makeServiceShell(slotLevel) {
  const shell = {
    name: 'Dominate Monster',
    automation: { type: 'dominate_monster', saveDc: 15, targetName: 'Goblin', advantage: false },
    spell: MONSTER_ROW,
  };
  if (slotLevel !== undefined) shell.spellSlotLevel = slotLevel;
  return shell;
}

function setupBaseMocks(saveResult = { success: true }) {
  resolveTarget.mockResolvedValue({
    target: { name: 'Goblin', type: 'player' },
    cs: { creatures: [{ name: 'Goblin', type: 'player', saveBonuses: { WIS: 2 } }] },
  });
  buildSaveDc.mockReturnValue(DC);
  createSaveListener.mockReturnValue({
    promptId: 'test-prompt-id',
    promise: Promise.resolve(saveResult),
  });
}

describe('dominateHandler.handle (Dominate Monster — name-variant lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saveType-less monster service shell: exact cast seam, WIS hardcoded, monster-name full strings', async () => {
    // Live lane-result shape: the awaited dispatch carries saveBonus (never a
    // bare bonus) — the copy must render the REAL number (fixpass#2 idiom).
    setupBaseMocks({ success: true, roll: 12, total: 17, saveBonus: 5 });

    const result = await handle(makeServiceShell(), makePlayerStats(), campaignName, null);

    // Shell reaches buildSaveDc byte-identical (no saveType), DC trap 17 ≠ 15.
    expect(buildSaveDc).toHaveBeenCalledWith(
      { type: 'dominate_monster', saveDc: 15, targetName: 'Goblin', advantage: false },
      expect.any(Object),
    );
    // Prompt target is resolveTarget's, not automation.targetName; saveType 'WIS' is the
    // handler's hardcode, disambiguated for the trio only through this saveType-less shell.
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
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Dominate Monster',
      saveType: 'WIS',
      saveDc: DC,
      attackScope: 'single',
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Dominate Monster',
      description: 'TestCaster casts Dominate Monster on Goblin! Goblin must make a WIS save (DC 17) or become Charmed.',
      promptId: 'test-prompt-id',
    });

    // Success leg monster-name plumbing: unique rollType + own-name popup/prose.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Dominate Monster',
        description: 'Goblin succeeded on WIS save (DC 17) against Dominate Monster. Roll: 12 + 5 = 17.',
      },
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-dominate-monster',
      targetName: 'Goblin',
      saveDc: DC,
      saveType: 'WIS',
      success: true,
      description: 'Goblin succeeded on WIS save against Dominate Monster.',
    });
  });

  // fixpass#1256 (S225 staged plan batch 1 — Dominate ×3, one shared handler):
  // the service resolves the PAID slot (generic lane: SP-007 metaCtx.slotLevel;
  // metamagic lane: modifiedSpell.level) and the stamp must record it. MUTANT:
  // revert the handler's overchannelSpellLevel cfg line → RED here.
  it('fixpass#1256 upcast falsifier: an upcast cast stamps the PAID slot level, not the disk-row base', async () => {
    setupBaseMocks({ success: true });

    // Paid lv9 vs the real 5e disk row's base (level 8, ladder {8,9}) — a
    // spell.level read would stamp 8 and redden this pin.
    await handle(makeServiceShell(9), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, {
      casterName: 'TestCaster',
      spellName: 'Dominate Monster',
      saveType: 'WIS',
      saveDc: DC,
      attackScope: 'single',
      overchannelSpellLevel: 9,
    });
  });

  it('failed-save prose derives the monster name: rollType, reason, rest-rung early-end copy', async () => {
    // Live lane-result shape: saveBonus rides the dispatch — the failed-leg
    // copy renders the real number (fixpass#2 Cat-1 misread class).
    setupBaseMocks({ success: false, roll: 5, total: 7, saveBonus: 2 });
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeServiceShell(), makePlayerStats(), campaignName, null);

    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'save_result',
      rollType: 'save-dominate-monster',
      success: false,
      description: 'Goblin failed WIS save against Dominate Monster and is Charmed.',
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'condition',
      action: 'applied',
      characterName: 'Goblin',
      condition: 'Charmed',
      reason: 'Dominate Monster spell',
    }));
    // Class-true sweep copy: the 'rest' rung never claims an initiative roll
    // (the person lane's 'combat' rung copy says 'A new combat or a rest...').
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Dominate Monster',
        description: 'Goblin failed WIS save (DC 17) against Dominate Monster. Roll: 5 + 2 = 7 — Goblin is Charmed by TestCaster. You have a telepathic link with the target and can issue commands to it (no action required). The spell ends if concentration is lost. A rest ends it earlier.',
      },
    });
    // Charm mechanics themselves (dedup, latch shape, single-write count) are #1901 canon —
    // only the monster-name identity of the write is checked here.
    expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['charmed'], campaignName);
  });

  describe('REST-rung backstop clock (real disk row — hour scale)', () => {
    it('data-drift guard: 5e row authors the hour base + {8:1_hour, 9:8_hours} ladder; 2024 row is hour-scale with NO ladder', () => {
      expect(MONSTER_ROW.duration).toBe('Up to 1 hour');
      expect(MONSTER_ROW.upcast_at_slot_level).toEqual({ 8: '1_hour', 9: '8_hours' });
      expect(MONSTER_ROW_2024.duration).toBe('Concentration, up to 1 hour');
      // G5 Data Authority: the 2024 row authors NO upcast prose — silence is not
      // a license to invent a ladder, so 2024 casts ride the base byte at every slot.
      expect(MONSTER_ROW_2024.upcast_at_slot_level).toBeUndefined();
    });

    it('base cast: exact raw-arg {600,rest} — survives newCombat, drains at rests, matures at +600', async () => {
      setupBaseMocks({ success: false, roll: 5, total: 7 });
      getRuntimeValue.mockReturnValue([]);
      await handle(makeServiceShell(), makePlayerStats(), campaignName, null);
      expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'dominated', condition: 'charmed' }],
        campaignName,
        rounds: 600,
        until: 'rest',
      }));
      const row = { target: 'Goblin', effects: [{ type: 'dominated', condition: 'charmed' }], appliedRound: 7, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' };
      // Hour-scale law: a new initiative roll must NEVER drain this clock.
      expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(false);
      expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
      expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
      expect(processExpirationList([row], 606, 'TestCaster', campaignName, 'Nobody'))
        .toEqual({ processed: [row], expiredCount: 0, changed: false });
      expect(processExpirationList([row], 607, 'TestCaster', campaignName, 'Nobody'))
        .toEqual({ processed: [], expiredCount: 1, changed: true });
    });

    // G5 (owner ruling W3=A 2026-11-30): the ladder legs consume the REAL disk
    // row — slot 8 re-authors the base byte ('1_hour' ⇒ {600,'rest'}), slot 9
    // upgrades to '8_hours' ⇒ {4800,'rest'}. Highest authored rung ≤ slot wins.
    it.each([
      [8, 600, 'rest'],
      [9, 4800, 'rest'],
    ])('slot %i on the disk ladder → clock {rounds:%i, until:%s}', async (slotLevel, rounds, until) => {
      setupBaseMocks({ success: false, roll: 5, total: 7 });
      getRuntimeValue.mockReturnValue([]);

      await handle(makeServiceShell(slotLevel), makePlayerStats(), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'dominated', condition: 'charmed' }],
        campaignName,
        rounds,
        until,
      }));
    });
  });
});