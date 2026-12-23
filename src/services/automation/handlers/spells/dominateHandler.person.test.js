// @maintained-by-ai 2026-12-11
// #1903 dominateHandler.person — NAME-VARIANT lane of the dominate trio
// (#1901 beast / #1902 monster / THIS person). Internals canon lives in
// dominateHandler.beast.test.js (read its header first): cast seam keys, the
// no-target branch, NPC auto-save delegation, charm mechanics (dedup/latch/
// ledger defaults), failed-leg full strings and the '[name] Error:' console
// template are NOT re-run here.
//
// Unique here (2026-12-11 audit):
// 1. resolveTarget-beats-decoy disambiguation: the shell's automation carries
//    targetName 'Decoy Villager' (≠ resolveTarget's 'Goblin') and the handler
//    must still prompt/log the resolveTarget pick — the trio's ONLY shell
//    where the two names disagree (the beast shell has no targetName; the
//    monster shell's matches resolveTarget's).
// 2. DISK ANCHOR: every clock leg rides the REAL public/data/spells.json rows
//    (5e 'Up to 1 minute' + upcast ladder {5:'1_minute', 6:'10_minutes',
//    7:'1_hour', 8:'8_hours', 9:'8_hours'}; the 2024 row is minute-scale with
//    NO ladder) — the hand-copied PERSON_LADDER fixture is gone and a
//    drift guard pins the rows (precedent: dominateHandler.monster.test.js).
// 3. G5 upcast-ladder selection canon (owner ruling W3=A 2026-11-30):
//    highest-authored-rung-≤-slot over the REAL ladder + the LOUD
//    malformed-byte / non-numeric-key no-guess legs — owned HERE per the
//    #1901 header's seam map.
// 4. Combat-rung drain matrix: owner of the {10,'combat'} dominated-row queue
//    predicates per the #1901 trim note (module canon: expirationQueue.test.js).
// 5. Person-name success-leg plumbing: rollType 'save-dominate-person' +
//    own-name full strings on the real disk-row shell.
//
// Trimmed this pass as REDUNDANT vs #1901 beast canon (same handler, which
// branches on the spell name NOWHERE — every name-variant string is one
// shared template): the no-target early-return popup (beast pins null + empty
// envelopes + rollback/no-prompt/no-log as a strict superset), the
// '[Dominate Person] Error:' console prefix (beast pins the template at BOTH
// catch sites with full strings), and the failed-save name-variant prose
// (rollType/reason/popup are the same templates beast pins with its own name;
// the combat-rung early-end copy is byte-identical there — the monster lane
// kept its variant ONLY for the unique rest-rung copy).
//
// Caller-shape note: the REAL trigger hop (triggerSpells.js →
// dominatePersonService.triggerDominatePerson) builds the automation shell
// WITHOUT saveType; that shell shape is pinned by dominatePersonService.test.js
// (service lane), so the literal here is fixture-only. The handler hardcodes
// saveType:'WIS' at prompt/ledger/rollback regardless.
// Seam notes:
// - buildSaveDc stubbed to 18 (≠ shell saveDc 15) so every DC pin proves the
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
  // setRuntimeObject/getAllStoreKeys satisfy the REAL expirationQueue →
  // zoneDurationClock chain (linked via dominateHandler's own imports)
  // against this mocked module.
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
import { addEntry } from '../../../ui/logService.js';
import { storeSpellLastAttack } from '../../common/damageRollback.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
// G2 drain-matrix legs drive the REAL queue predicates (module unmocked here).
import { entryDrainsAtSweepSeam, processExpirationList } from '../../../rules/effects/expirationQueue.js';
// Disk anchor: the real spell rows every clock leg below consumes (no hand-copies).
import spells5e from '../../../../../public/data/spells.json';
import spells2024 from '../../../../../public/data/2024/spells.json';

const campaignName = 'test-campaign';
// 18 ≠ service-shell saveDc 15 → pins that DC flows from buildSaveDc (DC trap).
const DC = 18;

const PERSON_ROW = spells5e.find(s => s.name === 'Dominate Person');
const PERSON_ROW_2024 = spells2024.find(s => s.name === 'Dominate Person');

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Charisma', bonus: 3 }],
    ...overrides,
  };
}

// dominatePersonService.js shell shape — note the ABSENT saveType (service-lane
// pinned, not re-claimed) and a DECOY automation.targetName so the
// resolveTarget precedence is genuinely disambiguated for the trio.
// spell is the REAL disk row; slotLevel optional (absent = base-duration path).
function makeServiceShell(slotLevel) {
  const shell = {
    name: 'Dominate Person',
    automation: { type: 'dominate_person', saveDc: 15, targetName: 'Decoy Villager', advantage: false },
    spell: PERSON_ROW,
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

describe('dominateHandler.handle (Dominate Person — name-variant lane, trio close)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('success cast on the real disk-row shell: resolveTarget beats decoy automation.targetName; save-dominate-person rollType + own-name strings', async () => {
    // Live lane-result shape: the awaited dispatch carries saveBonus (never a
    // bare bonus) — the copy must render the REAL number (fixpass#2 idiom).
    setupBaseMocks({ success: true, roll: 12, total: 17, saveBonus: 5 });

    const result = await handle(makeServiceShell(), makePlayerStats(), campaignName, null);

    // Shell reaches buildSaveDc byte-identical (no saveType); DC trap 18 ≠ 15.
    expect(buildSaveDc).toHaveBeenCalledWith(
      { type: 'dominate_person', saveDc: 15, targetName: 'Decoy Villager', advantage: false },
      expect.any(Object),
    );
    // Trio disambiguation: prompt/ledger target is resolveTarget's Goblin, never
    // the shell's Decoy Villager; saveType 'WIS' is the handler's hardcode.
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
    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      spellName: 'Dominate Person',
      saveType: 'WIS',
      saveDc: DC,
    }));
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestCaster',
      abilityName: 'Dominate Person',
      description: 'TestCaster casts Dominate Person on Goblin! Goblin must make a WIS save (DC 18) or become Charmed.',
      promptId: 'test-prompt-id',
    });
    // Unique person-lane rollType + own-name success prose.
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Dominate Person',
        description: 'Goblin succeeded on WIS save (DC 18) against Dominate Person. Roll: 12 + 5 = 17.',
      },
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'save_result',
      characterName: 'TestCaster',
      rollType: 'save-dominate-person',
      targetName: 'Goblin',
      saveDc: DC,
      saveType: 'WIS',
      success: true,
      description: 'Goblin succeeded on WIS save against Dominate Person.',
    });
  });

  // fixpass#1256 (S225 staged plan batch 1 — Dominate ×3, one shared handler):
  // the service resolves the PAID slot (generic lane: SP-007 metaCtx.slotLevel;
  // metamagic lane: modifiedSpell.level) and the stamp must record it — the
  // #1253 trace proved the economy charges the upcast slot while the
  // stamp-side context resolved base. MUTANT: revert the handler's
  // overchannelSpellLevel cfg line → RED here.
  it('fixpass#1256 upcast falsifier: an upcast cast stamps the PAID slot level, not the disk-row base', async () => {
    setupBaseMocks({ success: true });

    // Paid lv6 vs the real 5e disk row's base (level 5) — a spell.level read
    // would stamp 5 and redden this pin.
    await handle(makeServiceShell(6), makePlayerStats(), campaignName, null);

    expect(storeSpellLastAttack).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      spellName: 'Dominate Person',
      overchannelSpellLevel: 6,
    }));
  });

  it('G2 D1=B base cast (Person, combat rung): exact raw-arg {10,combat} off the disk row + drain matrix vs the real queue', async () => {
    setupBaseMocks({ success: false, roll: 5, total: 7 });
    getRuntimeValue.mockReturnValue([]);

    await handle(makeServiceShell(), makePlayerStats(), campaignName, null);

    expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
      attackerName: 'TestCaster',
      targetName: 'Goblin',
      effects: [{ type: 'dominated', condition: 'charmed' }],
      campaignName,
      rounds: 10,
      until: 'combat',
    }));
    const row = { target: 'Goblin', effects: [{ type: 'dominated', condition: 'charmed' }], appliedRound: 7, expiryRounds: 10, expireOnCreatureName: null, until: 'combat' };
    expect(entryDrainsAtSweepSeam(row, 'newCombat')).toBe(true);
    expect(entryDrainsAtSweepSeam(row, 'shortRest')).toBe(true);
    expect(entryDrainsAtSweepSeam(row, 'longRest')).toBe(true);
    expect(processExpirationList([row], 16, 'TestCaster', campaignName, 'Nobody'))
      .toEqual({ processed: [row], expiredCount: 0, changed: false });
    expect(processExpirationList([row], 17, 'TestCaster', campaignName, 'Nobody'))
      .toEqual({ processed: [], expiredCount: 1, changed: true });
  });

  // G5 (owner ruling W3=A 2026-11-30 — UPCAST DATA ENRICHMENT): the 5e disk
  // row authors the established upcast_at_slot_level shape, byte-true to the
  // row's OWN higher_level prose ("6th-level slot → 10 minutes; 7th-level
  // → 1 hour; 8th level or higher → 8 hours"). The engine picks the HIGHEST
  // AUTHORED RUNG ≤ action.spellSlotLevel and parses it through the canonical
  // clauseDurationClock. The G2 leg above is the no-slot base path,
  // byte-identical. The 2024 row authors NO upcast prose — 2024 casts ride
  // the base byte at every slot (a rung is never invented — MA-1215).
  describe('G5 upcast-ladder boundary legs (Person disk ladder)', () => {
    it('data-drift guard: 5e row authors the minute base + {5..9} ladder; 2024 row is minute-scale with NO ladder', () => {
      expect(PERSON_ROW.duration).toBe('Up to 1 minute');
      expect(PERSON_ROW.upcast_at_slot_level).toEqual({ 5: '1_minute', 6: '10_minutes', 7: '1_hour', 8: '8_hours', 9: '8_hours' });
      expect(PERSON_ROW_2024.duration).toBe('Concentration, up to 1 minute');
      // G5 Data Authority: the 2024 row authors NO upcast prose — silence is not
      // a license to invent a ladder, so 2024 casts ride the base byte at every slot.
      expect(PERSON_ROW_2024.upcast_at_slot_level).toBeUndefined();
    });

    it.each([
      [5, 10, 'combat'],
      [6, 100, 'combat'],
      [7, 600, 'rest'],
      [8, 4800, 'rest'],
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

    it('2024 row (no authored ladder): base byte drives every slot', async () => {
      setupBaseMocks({ success: false, roll: 5, total: 7 });
      getRuntimeValue.mockReturnValue([]);
      const shell = makeServiceShell(9);
      shell.spell = PERSON_ROW_2024;

      await handle(shell, makePlayerStats(), campaignName, null);

      expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 10, until: 'combat' }));
    });

    it('malformed ladder byte is LOUD and arms NO clock (dominated latch still registers)', async () => {
      const localSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      setupBaseMocks({ success: false, roll: 5, total: 7 });
      getRuntimeValue.mockReturnValue([]);
      const shell = makeServiceShell(6);
      shell.spell = { ...PERSON_ROW, upcast_at_slot_level: { 6: 'who-knows' } };

      await handle(shell, makePlayerStats(), campaignName, null);

      expect(localSpy).toHaveBeenCalledWith(expect.stringContaining('who-knows'));
      // Latch registers with the full dominate-distinct shape; the unparseable
      // byte arms NO clock (rounds/until stay undefined — never a guess).
      const expiryArg = addExpiration.mock.calls[0][0];
      expect(expiryArg).toEqual(expect.objectContaining({
        attackerName: 'TestCaster',
        targetName: 'Goblin',
        effects: [{ type: 'dominated', condition: 'charmed' }],
        campaignName,
      }));
      expect(expiryArg.rounds).toBeUndefined();
      expect(expiryArg.until).toBeUndefined();
      localSpy.mockRestore();
    });

    it('non-numeric ladder key is LOUD and the rung is ignored (real disk base byte drives)', async () => {
      const localSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      setupBaseMocks({ success: false, roll: 5, total: 7 });
      getRuntimeValue.mockReturnValue([]);
      const shell = makeServiceShell(6);
      shell.spell = { ...PERSON_ROW, upcast_at_slot_level: { sixth: '10_minutes' } };

      await handle(shell, makePlayerStats(), campaignName, null);

      expect(localSpy).toHaveBeenCalledWith(expect.stringContaining('Non-numeric upcast_at_slot_level key'));
      expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 10, until: 'combat' }));
      localSpy.mockRestore();
    });
  });
});