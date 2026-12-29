// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 23:50:34
// ---------------------------------------------------------------------------
// spellPreparationService.test.js — BASE lane of the spellPreparationService
// family: cantrip zero-payment dispatch + concentration management (the span
// the isFreeCastAuthorized oracle lane cites this file for) + the Psionic
// Sorcery book-granted-pool absorption faces. Everything else routes to a
// named sibling: payment ladder + PS SP ledger -> resource-flow; modifiedSpell
// transform bytes -> modifications; oracle gate truth table ->
// isFreeCastAuthorized; ritual faces -> ritualOnly/ritualAdept/quickRitual;
// named CLA/FT features -> their lanes (see the folder).
//
// Owned behavior (referenced by FUNCTION NAME — line numbers drift):
//   • prepareSpellCast cantrip early return — the zero-payment face: no store
//     reads/writes, no combat-summary consult, no concentration services, no
//     log row (the {...spell, baseLevel:0} transform byte is modifications T2).
//   • resolveConcentrationChange — every arm: the replace arm (break old +
//     persist + cleanup-before-set), the fresh arm, the null-summary guard,
//     the !isWgbSpell && spell.concentration && name !== 'Summon Aberration'
//     gate, and the Eyebite recast arm.
//   • isConcentrationTargetDepleted — all four arms: the CLA-398/SP-068
//     Hunter's Mark re-mark (absent/dead tracked target MOVES the mark;
//     living target / null tracked target are inert).
//   • applyNewConcentration — targetName carry (Hunter's Mark/Hex only) + the REAL
//     saveDc stamp; a corrupt/missing/non-finite saveDc is a loud refusal, never a
//     fabricated stamp (T3b).
//   • trackConcentrationBuff — the HM/Hex buff channel + the dedup guard (a
//     re-mark never re-stacks the buff row).
//   • applyConcentrationTracking — the Eyebite buff stamp + the
//     hunters_mark_remarked log row.
//   • applyPsionicSorceryPayment — the absorbing sorceryPoints read only: an
//     ABSENT bucket defaults to the book-granted pool, a STORED 0 is never
//     resurrected (the PS ledger/log bytes and refusal fall-throughs are
//     resource-flow's, whose fixture has no class_levels -> pool 0).
//
// FIXTURES (disk is law, fabrication-ban): every spell input is the REAL
// public/data/2024/spells.json row, loaded at import with drift-throw. The
// caster is the non-impersonating synthetic 'Mira' (structural probe); the
// campaign is 'test-campaign' on every tuple. MOCK CENSUS: 5 of the 7 direct
// import boundaries are mocked (runtime store — mem-backed; combatData;
// concentrationService; storage default.set; logService addEntry). The unit
// under test is NEVER mocked.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';

// ---------------------------------------------------------------------------
// Disk law (drift-throw): the eight rows this lane casts + load censuses.
// ---------------------------------------------------------------------------
const spells2024 = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));

function diskRow(name) {
  const row = spells2024.find(s => s.name === name);
  if (!row) throw new Error(`base-lane disk drift: '${name}' no longer exists in public/data/2024/spells.json`);
  return row;
}

const DISK = {
  firebolt: diskRow('Fire Bolt'),
  fireball: diskRow('Fireball'),
  sof: diskRow('Shield of Faith'),
  hm: diskRow("Hunter's Mark"),
  hex: diskRow('Hex'),
  eyebite: diskRow('Eyebite'),
  aberration: diskRow('Summon Aberration'),
  armsOfHadar: diskRow('Arms of Hadar'),
};

// [expectedLevel, expectedConcentration] — the bytes this lane's behavior keys on.
const DISK_BYTES = {
  'Fire Bolt': [0, false],
  'Fireball': [3, false], // Fireball NEVER concentrates on disk
  'Shield of Faith': [1, true],
  "Hunter's Mark": [1, true],
  'Hex': [1, true],
  'Eyebite': [6, true],
  'Summon Aberration': [4, true], // the resolveConcentrationChange name guard defends a REAL concentration:true row (design)
  'Arms of Hadar': [1, false],
};
for (const [name, [level, concentration]] of Object.entries(DISK_BYTES)) {
  const row = DISK[Object.keys(DISK).find(k => DISK[k].name === name)];
  if (row.level !== level || row.concentration !== concentration) {
    throw new Error(`base-lane disk drift: '${name}' byte changed (${JSON.stringify({ level: row.level, concentration: row.concentration })} !== ${JSON.stringify({ level, concentration })}) — re-read spells.json and update this lane`);
  }
}
// The cantrip gate is a strict `spell.level === 0` — a string '0' would ride the pay ladder.
const nonNumericLevel = spells2024.find(s => typeof s.level !== 'number');
if (nonNumericLevel) throw new Error(`base-lane disk drift: ${nonNumericLevel.name}.level is not a number — the strict cantrip gate would mis-dispatch`);

// ---------------------------------------------------------------------------
// Mocks — 5-of-7 census (see header). Unit under test never mocked.
// ---------------------------------------------------------------------------
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const mem = new Map();
  return {
    getRuntimeValue: vi.fn((_name, key) => (mem.has(key) ? mem.get(key) : undefined)),
    setRuntimeValue: vi.fn((_name, key, value) => { mem.set(key, value); }),
    clearRuntimeState: vi.fn(() => mem.clear()),
    __mem: mem,
  };
});

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../services/combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  addConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
}));

vi.mock('../../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue, __mem } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import * as storageService from '../../../services/ui/storage.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Mira'; // non-impersonating synthetic caster (structural probe)

function wizardStats({ slots = {} } = {}) {
  return {
    name: CASTER,
    class: { name: 'Wizard' },
    abilities: [{ name: 'Intelligence', bonus: 4 }],
    proficiency: 3,
    spellAbilities: { spellCastingAbility: 'Intelligence', toHit: 8, saveDc: 17, modifier: 4, ...slots },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
    hitPoints: 45,
  };
}

const csOf = (...creatures) => ({ creatures });
const casterRow = (overrides = {}) => ({ name: CASTER, concentration: null, ...overrides });

function resetLane() {
  vi.clearAllMocks();
  __mem.clear();
  getCombatSummary.mockReturnValue(null);
}

// Every row: purity guard on both inputs (service spreads copies, never mutates).
async function cast(spell, playerStats, options = {}) {
  const spellBefore = JSON.stringify(spell);
  const statsBefore = JSON.stringify(playerStats);
  const result = await prepareSpellCast(spell, {}, { playerName: CASTER, playerStats, campaignName: CAMPAIGN, ...options });
  expect(JSON.stringify(spell), 'input spell purity').toBe(spellBefore);
  expect(JSON.stringify(playerStats), 'playerStats purity').toBe(statsBefore);
  return result;
}

describe('prepareSpellCast — base lane: cantrip dispatch', () => {
  beforeEach(resetLane);

  it('T1: level-0 dispatch hits the cantrip early return — banked slots, combat data, concentration services and log are ALL dark even with a live concentration present (transform byte owned by modifications T2)', async () => {
    __mem.set('spell_slots_level_3', 2);
    getCombatSummary.mockReturnValue(csOf(casterRow({ concentration: { spell: 'Hex', dc: 15 } })));
    const result = await cast(DISK.firebolt, wizardStats({ slots: { spell_slots_level_3: 2 } }));

    expect(result.slotConsumed).toBe(false);
    expect(result.freeCastUsed).toBe(false);
    expect(result.metaCtx).toStrictEqual({}); // no management keys are ever written pre-early-return
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(getCombatSummary).not.toHaveBeenCalled();
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storageService.default.set).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(__mem.get('spell_slots_level_3')).toBe(2); // banked slot untouched
  });
});

describe('prepareSpellCast — concentration management (the oracle lane cedes this span to this file)', () => {
  beforeEach(resetLane);

  it('T2: replace-arm — breaks the old mark, persists, cleans up, sets the new one in read-ledger order; exact-of-2 write ledger (slot pay + buff row)', async () => {
    __mem.set('spell_slots_level_1', 2);
    const cs = csOf(casterRow({ concentration: { spell: DISK.sof.name, dc: 15 } }));
    getCombatSummary.mockReturnValue(cs);

    const result = await cast(DISK.hm, wizardStats({ slots: { spell_slots_level_1: 2 } }));

    expect(result.metaCtx.oldConcentrationSpell).toBe(DISK.sof.name);
    expect(result.metaCtx.shouldSetConcentration).toBe(true);
    expect(breakConcentration).toHaveBeenCalledTimes(1);
    expect(breakConcentration).toHaveBeenCalledWith(cs, CASTER);
    expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(1);
    expect(cleanupConcentrationEffects).toHaveBeenCalledWith(CASTER, DISK.sof.name, CAMPAIGN);
    expect(addConcentration).toHaveBeenCalledTimes(1);
    expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, DISK.hm.name, 17, null);
    // pinned honestly: the summary persists TWICE per replace (break-persist in
    // resolveConcentrationChange + set-persist in applyNewConcentration).
    expect(storageService.default.set).toHaveBeenCalledTimes(2);
    expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
    // invocation-call ledger: consult -> break -> persist -> cleanup -> re-consult -> set -> persist.
    const o = fn => fn.mock.invocationCallOrder;
    expect(o(getCombatSummary)[0]).toBeLessThan(o(breakConcentration)[0]);
    expect(o(breakConcentration)[0]).toBeLessThan(o(storageService.default.set)[0]);
    expect(o(storageService.default.set)[0]).toBeLessThan(o(cleanupConcentrationEffects)[0]);
    expect(o(getCombatSummary)[1]).toBeLessThan(o(addConcentration)[0]);
    expect(o(addConcentration)[0]).toBeLessThan(o(storageService.default.set)[1]);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'spell_slots_level_1', 1, CAMPAIGN],
      [CASTER, 'activeBuffs', [{ name: DISK.hm.name, effect: 'hunters_mark_concentration', duration: 'concentration' }], CAMPAIGN],
    ]);
  });

  it('T3: fresh-arm table — targetName carried for Hunter\'s Mark/Hex only, the REAL saveDc stamped, untracked spell writes no buff row, no break/cleanup on a fresh caster (corrupt-row refusal: T3b)', async () => {
    const rows = [
      { spell: DISK.hm, targetName: 'Goblin1', expectDc: 17, expectTarget: 'Goblin1', buffEffect: 'hunters_mark_concentration' },
      { spell: DISK.hex, targetName: 'Goblin2', expectDc: 17, expectTarget: 'Goblin2', buffEffect: 'hex_concentration' },
      { spell: DISK.sof, targetName: 'Goblin1', expectDc: 17, expectTarget: null, buffEffect: null },
    ];
    for (const row of rows) {
      resetLane();
      __mem.set('spell_slots_level_1', 1);
      const stats = wizardStats({ slots: { spell_slots_level_1: 1 } });
      const cs = csOf(casterRow({ targetName: row.targetName }));
      getCombatSummary.mockReturnValue(cs);

      const result = await cast(row.spell, stats);

      expect(result.metaCtx.shouldSetConcentration).toBe(true);
      expect(result.metaCtx.oldConcentrationSpell).toBeNull();
      expect(breakConcentration).not.toHaveBeenCalled();
      expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
      expect(addConcentration).toHaveBeenCalledTimes(1);
      expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, row.spell.name, row.expectDc, row.expectTarget);
      const slotWrite = [CASTER, 'spell_slots_level_1', 0, CAMPAIGN];
      expect(setRuntimeValue.mock.calls).toEqual(row.buffEffect
        ? [slotWrite, [CASTER, 'activeBuffs', [{ name: row.spell.name, effect: row.buffEffect, duration: 'concentration' }], CAMPAIGN]]
        : [slotWrite]);
    }
  });

  it('T4: guard arms — a non-concentration cast never consults combat data, and an off-table null summary sets nothing but still pays', async () => {
    __mem.set('spell_slots_level_3', 2);
    getCombatSummary.mockReturnValue(csOf(casterRow({ concentration: { spell: DISK.hex.name, dc: 15 } })));
    const fireball = await cast(DISK.fireball, wizardStats({ slots: { spell_slots_level_3: 2 } }));

    expect(fireball.metaCtx.shouldSetConcentration).toBe(false);
    expect(fireball.slotConsumed).toBe(true);
    expect(getCombatSummary).not.toHaveBeenCalled();
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storageService.default.set).not.toHaveBeenCalled();
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'spell_slots_level_3', 1, CAMPAIGN]]);

    // arm B: store-faithful REAL null (live getCombatSummary returns null off-combat).
    resetLane();
    __mem.set('spell_slots_level_1', 1);
    const sof = await cast(DISK.sof, wizardStats({ slots: { spell_slots_level_1: 1 } }));

    expect(getCombatSummary).toHaveBeenCalledTimes(1);
    expect(sof.metaCtx.shouldSetConcentration).toBe(false);
    expect(sof.metaCtx.oldConcentrationSpell).toBeNull();
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storageService.default.set).not.toHaveBeenCalled();
    expect(sof.slotConsumed).toBe(true);
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'spell_slots_level_1', 0, CAMPAIGN]]);
  });

  it('T5: Eyebite — fresh cast stamps concentration + the eyebite_concentration buff row; same-name recast breaks nothing, pays nothing, writes nothing', async () => {
    __mem.set('spell_slots_level_6', 2);
    const stats = wizardStats({ slots: { spell_slots_level_6: 2 } });
    const cs = csOf(casterRow());
    getCombatSummary.mockReturnValue(cs);

    const fresh = await cast(DISK.eyebite, stats);
    expect(fresh.metaCtx.shouldSetConcentration).toBe(true);
    expect(fresh.slotConsumed).toBe(true);
    expect(addConcentration).toHaveBeenCalledTimes(1);
    expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, DISK.eyebite.name, 17, null);
    expect(setRuntimeValue.mock.calls).toEqual([
      [CASTER, 'spell_slots_level_6', 1, CAMPAIGN],
      [CASTER, 'activeBuffs', [{ name: DISK.eyebite.name, effect: 'eyebite_concentration', duration: 'concentration' }], CAMPAIGN],
    ]);

    // recast while already concentrating on Eyebite itself: free, inert, zero writes.
    vi.clearAllMocks(); // mockClear keeps implementations; only call ledgers reset for the delta census
    getCombatSummary.mockReturnValue(csOf(casterRow({ concentration: { spell: DISK.eyebite.name, dc: 17 } })));

    const recast = await cast(DISK.eyebite, stats);
    expect(recast.metaCtx.shouldSetConcentration).toBe(false);
    expect(recast.metaCtx.oldConcentrationSpell).toBeNull();
    expect(recast.slotConsumed).toBe(false);
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(addConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(storageService.default.set).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled(); // the recast arm neither pays nor stamps — the buff never stacks
    expect(addEntry).not.toHaveBeenCalled();
    expect(__mem.get('spell_slots_level_6')).toBe(1); // banked lv6 slot survives the free recast
  });

  it('T6: exceptions table — Summon Aberration (name guard) and War God\'s Blessing casts (isWgbSpell guard) never break an existing concentration yet still pay their slot (payment authority is caller-supplied — armed oracle state in the store is not authoritative)', async () => {
    const rows = [
      { spell: DISK.aberration, arm: 'Summon Aberration name guard', seed: 1 },
      { spell: DISK.sof, arm: 'WGB active flag guard', seed: 2 },
    ];
    for (const row of rows) {
      resetLane();
      if (row.spell === DISK.sof) __mem.set('_War_Gods_Blessing_active', true); // the oracle gate would ALLOW — prepare never recomputes it
      __mem.set(`spell_slots_level_${row.spell.level}`, row.seed);
      const cs = csOf(casterRow({ concentration: { spell: DISK.hex.name, dc: 15 } }));
      getCombatSummary.mockReturnValue(cs);

      const result = await cast(row.spell, wizardStats({ slots: { [`spell_slots_level_${row.spell.level}`]: row.seed } }));

      expect(result.metaCtx.oldConcentrationSpell).toBeNull();
      expect(result.metaCtx.shouldSetConcentration).toBe(false);
      expect(breakConcentration).not.toHaveBeenCalled();
      expect(addConcentration).not.toHaveBeenCalled();
      expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
      expect(storageService.default.set).not.toHaveBeenCalled();
      expect(result.freeCastUsed).toBe(false); // armed oracle state in the store is NOT authoritative unless the caller passes freeCastAuthorized
      expect(result.slotConsumed).toBe(true); // the exception skips concentration handling, not payment
      expect(setRuntimeValue.mock.calls).toEqual([[CASTER, `spell_slots_level_${row.spell.level}`, row.seed - 1, CAMPAIGN]]);
    }
  });
});

describe('prepareSpellCast — applyNewConcentration corrupt-row refusal (Class A, no fabricated DC)', () => {
  let errSpy;
  beforeEach(() => {
    resetLane();
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errSpy.mockRestore();
  });

  it('T3b: missing / NaN / non-numeric saveDc — loud refusal naming spell + caster, NO fabricated concentration stamp (addConcentration and the summary persist both dark); the cast itself still proceeds (slot pay + Hunter\'s Mark buff row — trackConcentrationBuff is DC-free)', async () => {
    const rows = [
      { label: 'saveDc missing', corrupt: stats => { delete stats.spellAbilities.saveDc; } },
      { label: 'saveDc NaN (non-finite)', corrupt: stats => { stats.spellAbilities.saveDc = NaN; } },
      { label: 'saveDc non-numeric string', corrupt: stats => { stats.spellAbilities.saveDc = 'seventeen'; } },
    ];
    for (const row of rows) {
      resetLane(); // clears errSpy's call ledger between rows (implementation kept)
      __mem.set('spell_slots_level_1', 1);
      const stats = wizardStats({ slots: { spell_slots_level_1: 1 } });
      row.corrupt(stats);
      const cs = csOf(casterRow());
      getCombatSummary.mockReturnValue(cs);

      const result = await cast(DISK.hm, stats);

      // the decision layer is DC-blind — the refusal changes only the stamp lane
      expect(result.metaCtx.shouldSetConcentration, row.label).toBe(true);
      expect(result.metaCtx.oldConcentrationSpell, row.label).toBeNull();
      // the stamp lane refuses: no fabricated DC-10 concentration, no summary persist
      expect(addConcentration, row.label).not.toHaveBeenCalled();
      expect(storageService.default.set, row.label).not.toHaveBeenCalled();
      // loud refusal: names the spell, the defect, and the caster
      expect(errSpy, row.label).toHaveBeenCalledTimes(1);
      const [message, loggedName] = errSpy.mock.calls[0];
      expect(message, row.label).toContain(DISK.hm.name);
      expect(message, row.label).toContain('refusing to stamp a fabricated concentration DC');
      expect(loggedName, row.label).toBe(CASTER);
      // the cast still proceeds: slot pay + the DC-free Hunter's Mark buff row
      expect(setRuntimeValue.mock.calls).toEqual([
        [CASTER, 'spell_slots_level_1', 0, CAMPAIGN],
        [CASTER, 'activeBuffs', [{ name: DISK.hm.name, effect: 'hunters_mark_concentration', duration: 'concentration' }], CAMPAIGN],
      ]);
    }
  });
});

describe('prepareSpellCast — CLA-398/SP-068 Hunter\'s Mark re-mark', () => {
  beforeEach(resetLane);

  it('T7: post-kill recast MOVES the mark to the re-armed target — no break, no purge, addConcentration once, exact-of-1 log row (full-set + opaque timestamp), zero activeBuffs writes (trackConcentrationBuff dedup guard)', async () => {
    __mem.set('spell_slots_level_1', 2);
    __mem.set('activeBuffs', [{ name: DISK.hm.name, effect: 'hunters_mark_concentration', duration: 'concentration' }]);
    const cs = csOf(
      casterRow({ concentration: { spell: DISK.hm.name, dc: 17, target: 'Zombie 1' }, targetName: 'Bandit 1' }),
      { name: 'Zombie 1', currentHp: 0 },
      { name: 'Bandit 1', currentHp: 11 },
    );
    getCombatSummary.mockReturnValue(cs);

    const result = await cast(DISK.hm, wizardStats({ slots: { spell_slots_level_1: 2 } }));

    expect(result.metaCtx.shouldSetConcentration).toBe(true);
    expect(result.metaCtx.oldConcentrationSpell).toBeNull(); // null = the mark MOVES without a concentration break
    expect(breakConcentration).not.toHaveBeenCalled();
    expect(cleanupConcentrationEffects).not.toHaveBeenCalled();
    expect(addConcentration).toHaveBeenCalledTimes(1);
    expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, DISK.hm.name, 17, 'Bandit 1');
    expect(storageService.default.set).toHaveBeenCalledTimes(1);

    expect(addEntry).toHaveBeenCalledTimes(1);
    const [logCampaign, logRow] = addEntry.mock.calls[0];
    expect(logCampaign).toBe(CAMPAIGN);
    const { timestamp, ...row } = logRow;
    expect(typeof timestamp).toBe('number'); // opaque seam byte — no clock semantics
    expect(row).toStrictEqual({
      type: 'automation',
      automationType: 'hunters_mark_remarked',
      characterName: CASTER,
      spellName: DISK.hm.name,
      targetName: 'Bandit 1',
      description: `Concentration moved — ${DISK.hm.name} re-marked on Bandit 1.`,
    });

    // exact-of-1 write ledger: only the lv1 slot pay lands; the tracked buff row survives un-stacked.
    expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'spell_slots_level_1', 1, CAMPAIGN]]);
    expect(__mem.get('activeBuffs')).toHaveLength(1);
  });

  it('T8: isConcentrationTargetDepleted table — one arm per row: absent target and currentHitPoints:0 MOVE the mark; living target and null tracked target are inert; every row is zero-write', async () => {
    const rows = [
      { label: 'tracked target absent from summary', concentration: { spell: DISK.hm.name, dc: 17, target: 'Goblin 9' }, extra: null, moved: true },
      { label: 'currentHitPoints fallback byte 0', concentration: { spell: DISK.hm.name, dc: 17, target: 'Zombie 1' }, extra: { name: 'Zombie 1', currentHitPoints: 0 }, moved: true },
      { label: 'target alive (currentHp 8) — recast inert', concentration: { spell: DISK.hm.name, dc: 17, target: 'Zombie 1' }, extra: { name: 'Zombie 1', currentHp: 8 }, moved: false },
      { label: 'null tracked target is never depleted (armed targetName alone does not move)', concentration: { spell: DISK.hm.name, dc: 17, target: null }, extra: { name: 'Bandit 1', currentHp: 11 }, moved: false },
    ];
    for (const row of rows) {
      resetLane();
      // banked-0 + pre-tracked buff: EVERY row must be zero-write; verdicts are service-call ledgers only.
      __mem.set('spell_slots_level_1', 0);
      __mem.set('activeBuffs', [{ name: DISK.hm.name, effect: 'hunters_mark_concentration', duration: 'concentration' }]);
      const cs = csOf(
        casterRow({ concentration: row.concentration, targetName: 'Bandit 1' }),
        ...(row.extra ? [row.extra] : []),
      );
      getCombatSummary.mockReturnValue(cs);

      const result = await cast(DISK.hm, wizardStats({ slots: { spell_slots_level_1: 0 } }));

      expect(result.slotConsumed, row.label).toBe(false); // banked 0 honored (payment-gate home is resource-flow, incidental census)
      expect(setRuntimeValue, row.label).not.toHaveBeenCalled();
      expect(breakConcentration, row.label).not.toHaveBeenCalled();
      expect(cleanupConcentrationEffects, row.label).not.toHaveBeenCalled();
      expect(result.metaCtx.oldConcentrationSpell, row.label).toBeNull();
      expect(result.metaCtx.shouldSetConcentration, row.label).toBe(row.moved);
      if (row.moved) {
        expect(addConcentration).toHaveBeenCalledTimes(1);
        expect(addConcentration).toHaveBeenCalledWith(cs, CASTER, DISK.hm.name, 17, 'Bandit 1');
        expect(storageService.default.set).toHaveBeenCalledTimes(1);
        expect(storageService.default.set).toHaveBeenCalledWith('combatSummary', cs, CAMPAIGN);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1].targetName).toBe('Bandit 1');
      } else {
        expect(addConcentration).not.toHaveBeenCalled();
        expect(storageService.default.set).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
      }
    }
  });
});

// S279 absorption faces of applyPsionicSorceryPayment's `?? maxSP` read. The PS
// ledger/log bytes, the effective-level cost and the refusal fall-throughs are
// resource-flow's — its caster fixture carries no class_levels (pool 0), so it
// cannot reach the two bucket-read faces pinned here.
describe('prepareSpellCast — Psionic Sorcery SP read (book-granted pool absorption)', () => {
  beforeEach(resetLane);

  // Synthetic probe: the class shape matches the 5e disk column that
  // classRules.getSorcererFeatures reads (class_levels[].class_specific.
  // sorcery_points — 5 at level 5), so an ABSENT bucket absorbs a real
  // book-granted pool of 5. The passive lists Arms of Hadar — a REAL member of
  // the disk Psionic Sorcery spell list (Fireball is NOT on it).
  function psionicSorcererStats() {
    return {
      name: CASTER,
      level: 5,
      class: { name: 'Sorcerer', class_levels: [{ level: 5, class_specific: { sorcery_points: 5 } }] },
      abilities: [{ name: 'Charisma', bonus: 3 }],
      proficiency: 3,
      spellAbilities: { spellCastingAbility: 'Charisma', spell_slots_level_1: 0 },
      automation: {
        actions: [], bonusActions: [], specialActions: [],
        passives: [{ type: 'psionic_sorcery', psionicSpells: [DISK.armsOfHadar.name] }],
      },
      hitPoints: 40,
    };
  }

  it.each([
    { label: 'an ABSENT bucket pays from the book-granted pool (5 SP - lv1 cost = 4 left)', absent: true },
    { label: 'a STORED 0 is never resurrected to the pool — payment refused, zero writes', absent: false, seed: 0 },
  ])('$label', async ({ absent, seed }) => {
    if (!absent) __mem.set('sorceryPoints', seed);

    const result = await cast(DISK.armsOfHadar, psionicSorcererStats(), { usePsionicPayment: true });

    expect(result.slotConsumed).toBe(false); // fixture sits at 0 slots — honest no-consume either way
    if (absent) {
      // exact-of-1 ledger: the SP write only (the slot branch stays shut).
      expect(setRuntimeValue.mock.calls).toEqual([[CASTER, 'sorceryPoints', 4, CAMPAIGN]]);
      expect(result.metaCtx.psionicSorcery).toBe('sorceryPoints');
      expect(result.metaCtx.psionicCost).toBe(1);
    } else {
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(result.metaCtx.psionicSorcery).toBeUndefined();
    }
  });
});