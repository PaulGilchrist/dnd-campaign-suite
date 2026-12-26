// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-092 regression lane: 2024 canonical Prismatic Spray damage rays roll 12d6,
// half on a successful DEX save. The 5e twin stays 10d6 (RAW) — as of fixpass
// #1145's B4 sub-option-damage schema the 5e row JOINS the prismatic_spray
// automation lane (auto.damage '10d6' carries the 5e book formula; its
// typeless damage face retired to null, mirroring the 2024 twin).
//
// ── prismaticSpray SEXTET seam map (shared subject: prismaticSprayHandler.js) ──
// Fix SP-092 (commit 2dec3eff3): damage rays rolled 10d6 instead of canonical
// 12d6. Three fix sites: ① PRISMATIC_RAYS table, ② the rolled-formula thread,
// ③ public/data/2024/spells.json. This lane locks ② + ③ plus the corrupt-row
// entry guard; ①'s per-ray payload pin lives in .rays.
//   #1940 .handle        — core flow (combat context, target selection, storeSpellLastAttack, ray-dispatch counts)
//   #1941 .helpers       — isPrismaticSprayBlocked pure function (attackBlockers.js)
//   #1942 .rays          — per-ray EXACT save payloads (all 7 rays, incl. damageFormula '12d6' + damageType per ray), status application, targetEffects registry writes, no-expiration LANE G1
//   #1943 .save-results  — immunity skip, REAL computeDamageAfterSave half/full semantics (mixed cast), log plumbing, zero-damage guards, ability_use entries
//   #1944 .summaries     — summary popup text, mixed outcomes
//   lane (this) — .damage-regression: SP-092 formula locks only.
//
// This lane owns the three surfaces NO sibling pins:
//   ① Disk truth — the 2024 row authors automation.damage '12d6' matching its
//      prose; the 5e row authors '10d6' in the automation lane with the
//      typeless damage face retired to null (B4 schema, #1145).
//   ② Formula threading — rollExpression receives '12d6' exactly once (no
//      sibling asserts the formula handed to the roller) and the ability_use
//      log copy announces 12d6, never 10d6.
//   ③ Corrupt-row entry guard (charter Class A, fixpass#1158 S84a) — the
//      retired `auto.damage || '12d6'` fabrication tail is production-dead
//      (both disk rows author auto.damage; census in the handle() ENTRY
//      guard comment) and now refuses loud + zero writes. Mutant: restore the
//      tail → 12d6 rolls + the save prompt arms → every not.toHaveBeenCalled
//      assertion in the guard test reddens.
// Handoff:
//   • The half/full two-pass test that lived here was REMOVED as redundant
//     with .save-results' "save-outcome flow through the REAL
//     computeDamageAfterSave (mixed cast)" test — strictly stronger (real
//     half function, diverging saves per target, exact computeDamageAfterSave
//     args + applyDamageToTarget options + half/full prose + ledger). If that
//     sibling test is ever removed, half/full coverage MUST return here.
//   • The summaries lane's "falls back to 12d6" pin was trimmed in favor of
//     this lane's corrupt-row refusal pin (see its header).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('../../common/savePrompt.js', () => ({
  buildSaveDc: vi.fn(),
  createSaveListener: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
  storeSpellLastAttack: vi.fn(),
  addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(() => Promise.resolve()),
  computeDamageAfterSave: vi.fn((raw, success) => (success ? Math.floor(raw / 2) : raw)),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

import { handle } from './prismaticSprayHandler.js';
import * as savePrompt from '../../common/savePrompt.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as logService from '../../../ui/logService.js';
import * as damageRollback from '../../common/damageRollback.js';

const campaignName = 'TestCampaign';
const casterName = 'AberrantSorcerer';

const combatContext = {
  creatures: [
    { name: 'Thug 1', type: 'monster', weaknessesAndResistivities: { immunities: [] } },
    { name: casterName, gridX: 5, gridY: 10 },
  ],
  players: [{ name: casterName, gridX: 5, gridY: 10 }],
  placedItems: [],
};

const originalRandom = Math.random;

function forceRoll(dieValue, sides) {
  Math.random = () => (dieValue - 0.5) / sides;
}

function makeAction() {
  return {
    name: 'Prismatic Spray',
    automation: { type: 'prismatic_spray', saveType: 'DEX', damage: '12d6', saveDc: 'spell_save_dc' },
  };
}

function makePlayerStats() {
  return { name: casterName, level: 20, proficiency: 6, abilities: [{ name: 'Charisma', bonus: 5 }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  useRuntimeState.getRuntimeValue.mockReturnValue(null);
  damageUtils.getCombatContext.mockResolvedValue(combatContext);
  savePrompt.buildSaveDc.mockReturnValue(13);
});

afterEach(() => {
  Math.random = originalRandom;
});

describe('SP-092 rule data is truth', () => {
  const spells2024 = JSON.parse(readFileSync(join(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
  const spells5e = JSON.parse(readFileSync(join(process.cwd(), 'public/data/spells.json'), 'utf8'));

  it('2024 prismatic-spray automation.damage is 12d6 matching its prose', () => {
    const spell = spells2024.find(s => s.index === 'prismatic-spray');
    expect(spell.automation.damage).toBe('12d6');
    const prose = spell.description.join(' ');
    for (const ray of ['Red', 'Orange', 'Yellow', 'Green', 'Blue']) {
      expect(prose).toMatch(new RegExp(`${ray}\\.</b> Failed Save: 12d6`));
    }
    expect(prose).not.toMatch(/Failed Save: 10d6/);
  });

  // B4 schema (#1145) migration — strongest form: the 5e twin's old pins
  // (no automation + typeless damage_at_slot_level['7']) pinned the PRE-schema
  // typeless face. The schema retires that face honestly: the row joins the
  // 2024 twin's prismatic_spray automation lane (per-ray typed rays in
  // prismaticSprayHandler; auto.damage carries the 5e book formula) and the
  // typeless damage field retires to null — one canonical shape per edition.
  it('5e twin stays 10d6 per RAW via the prismatic_spray automation lane (B4 schema) — typeless damage face retired to null', () => {
    const spell = spells5e.find(s => s.index === 'prismatic-spray');
    expect(spell.automation).toMatchObject({ type: 'prismatic_spray', saveType: 'DEX', damage: '10d6', saveDc: 'spell_save_dc' });
    expect(spell.damage).toBeNull();
    expect(spell.description.join(' ')).toMatch(/10d6 fire damage/);
  });
});

describe('SP-092 handler locks: formula threading + corrupt-row refusal (2024 lane)', () => {
  it('rolls the damage formula as 12d6 exactly once and never announces 10d6', async () => {
    forceRoll(1, 8); // Red (fire)
    diceRoller.rollExpression.mockReturnValue({ total: 35 });
    savePrompt.createSaveListener.mockReturnValue({
      promptId: 'p1',
      promise: Promise.resolve({ success: false, roll: 3, total: 3 }),
    });

    await handle(makeAction(), makePlayerStats(), campaignName, null);

    // Fix-site ② threading: the ROLLED formula is the canonical 12d6, rolled
    // exactly once. No sibling lane asserts the formula handed to the roller
    // (their rollExpression mocks ignore the argument); the per-ray save-payload
    // pins (damageFormula '12d6' + damageType) live in .rays.
    expect(diceRoller.rollExpression).toHaveBeenCalledTimes(1);
    expect(diceRoller.rollExpression).toHaveBeenCalledWith('12d6');

    // The cast announcement carries the canonical formula; 10d6 (the retired
    // buggy roll / the 5e formula) appears nowhere in the log.
    const descriptions = logService.addEntry.mock.calls.map(c => c[1].description || '');
    expect(descriptions.some(d => d.includes('Red ray') && d.includes('12d6'))).toBe(true);
    expect(descriptions.some(d => d.includes('10d6'))).toBe(false);
  });

  // fixpass#1158 (S84a) PIN FLIP — this pin was "falls back to 12d6 when
  // automation omits damage", blessing the queueRaySave `|| '12d6'`
  // fabrication tail. The tail is RETIRED: production-dead since #1145 (BOTH
  // disk rows author auto.damage — 2024 '12d6' / 5e '10d6'; the census is
  // recorded in the handle() ENTRY guard comment), and it would fabricate the
  // 2024 formula for a hypothetical 5e row. The corrupt face now refuses
  // loud + zero writes. Mutant: restore the tail → 12d6 rolls + the save
  // prompt arms → every not.toHaveBeenCalled assertion below reddens.
  it('corrupt row without automation.damage refuses loudly — never fabricates 12d6', async () => {
    forceRoll(1, 8);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await handle(
      { name: 'Prismatic Spray', automation: { type: 'prismatic_spray', saveType: 'DEX', saveDc: 13 } },
      makePlayerStats(), campaignName, null,
    );

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('never fabricate'),
      expect.objectContaining({ type: 'prismatic_spray' }),
    );
    // Zero-write census: nothing rolled, no save prompt, no lastAttack stamp.
    expect(savePrompt.createSaveListener).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(damageRollback.storeSpellLastAttack).not.toHaveBeenCalled();
    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('Nothing rolled, nothing spent.');
    // The press-facing refusal row (refusalLog W13=A — the guard fires on a
    // press, before any spend).
    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'automation',
      automationType: 'prismatic_spray_refused',
      reason: 'damage_missing',
    }));
    consoleSpy.mockRestore();
  });
});
