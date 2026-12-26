// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// #1902 dominateHandler.monster — NAME-VARIANT lane of the dominate trio
// (#1901 beast / THIS monster / #1903 person). Internals canon lives in
// dominateHandler.beast.test.js (read its header first): cast-seam keys, the
// no-target branch, NPC auto-save delegation, charm mechanics (dedup/latch/
// ledger defaults), the success/failure full-string templates (incl. the
// saveBonus lane-result read) and the console-catch template are NOT re-run
// here; the resolveTarget-beats-decoy disambiguation, the G5 ladder-
// SELECTION canon (loud malformed/non-numeric legs) and the 2024 no-ladder
// leg belong to the #1903 person lane.
//
// Unique here (2026-12-25 audit):
// 1. Hour-scale REST-rung backstop clock: the monster disk row is 'Up to 1
//    hour' ⇒ {600,'rest'} — a NEW initiative roll must NEVER drain it (the
//    person/beast 'combat' rung does drain), rests do, maturity at +600.
// 2. DISK ANCHOR: every clock leg rides the REAL public/data/spells.json row
//    (5e duration + upcast ladder {8:'1_hour', 9:'8_hours'}; the 2024 row is
//    hour-scale with NO ladder) — a drift guard pins the rows (precedent:
//    dominateHandler.person.test.js).
// 3. saveType-less service shell: the REAL trigger hop (triggerSpells.js →
//    dominateMonsterService.triggerDominateMonster) builds the automation
//    shell WITHOUT saveType (that shape is pinned by
//    dominateMonsterService.test.js, service lane — the literal here is
//    fixture-only). The beast shell CARRIES saveType, so only this lane can
//    prove the handler's saveType:'WIS' at the prompt/ledger seam is a
//    HARDCODE, not an echo of automation.saveType.
// 4. Class-true REST-rung early-end copy 'A rest ends it earlier.' — the
//    'rest' rung never claims an initiative roll (the combat-rung copy says
//    'A new combat or a rest ends it earlier.', pinned by #1901).
//
// Trimmed this pass (2026-12-25) as REDUNDANT vs #1901 beast canon / #1903
// person lane — one shared handler that branches on the spell name NOWHERE,
// so every name-variant string is one template: the fixpass#1256 upcast
// falsifier (beast AND person each pin the same handler line — a third copy
// of a name-independent stamp adds nothing), the success-leg full-string
// re-run incl. the 'save-dominate-monster' slug (a pure function of
// shell.name through the regex #1901 pins), the failed-leg rollType/reason/
// charm-write identity pins (#1901 pins the templates + charm mechanics; the
// person lane trimmed the same family 2026-12-11), and the no-target popup /
// console prefix (#1901 pins both as a strict superset).
// Seam notes:
// - buildSaveDc stubbed to 17 (≠ shell saveDc 15): the handler's DC source
//   is buildSaveDc on every leg (DC-trap pattern); no saveDc string is
//   re-pinned here — the ledger template is #1901 canon.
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
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
// G2 drain-matrix legs drive the REAL queue predicates (module unmocked here).
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
// Disk anchor: the real spell rows every clock leg below consumes (no hand-copies).
import spells5e from '../../../../../public/data/spells.json';
import spells2024 from '../../../../../public/data/2024/spells.json';

const campaignName = 'test-campaign';
// 17 ≠ shell saveDc 15 → pins that DC flows from buildSaveDc.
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

  it('saveType-less monster service shell: WIS hardcoded at prompt+ledger; failed-save copy carries the class-true REST-rung early-end', async () => {
    setupBaseMocks({ success: false, roll: 5, total: 7, saveBonus: 2 });
    getRuntimeValue.mockReturnValue([]);

    const result = await handle(makeServiceShell(), makePlayerStats(), campaignName, null);

    // The real service shell carries NO saveType — if the handler echoed
    // automation.saveType instead of hardcoding, both pins would read undefined.
    expect(createSaveListener).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveType: 'WIS' }));
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({ saveType: 'WIS' }));

    // Class-true sweep copy: the 'rest' rung NEVER claims an initiative roll
    // (the combat-rung copy says 'A new combat or a rest ends it earlier.').
    expect(result.payload.description).toContain('A rest ends it earlier.');
    expect(result.payload.description).not.toContain('new combat');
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