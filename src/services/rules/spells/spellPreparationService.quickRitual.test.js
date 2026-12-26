// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// FT-068 Quick Ritual CONSUME face — spellPreparationService.prepareSpellCast.
//
// Ritual-family lane split (who owns what):
//   quickRitual (THIS lane)  FT-068 Ritual Master Quick Ritual — popup opt-in
//                            spell.quickRitual === true + producer stamp
//                            spell._ritualMasterRitual === true (spellCalc2024)
//                            + holder automation ritualSpells{chosenSpells,quickRitual}
//                            + fresh counter _Ritual_Master_quickRitualUsed == null
//                            + !isUpcast  ->  slotless cast, counter stamped boolean true,
//                            ability_use log. Gate isQuickRitualGrant, consumeQuickRitual,
//                            payment branch in spellPreparationService.js.
//   ritualOnly sibling (.ritualOnly.test.js)         CLA-234 _ritualOnly Nature/Animal
//                            Speaker unlimited slotless rituals — folded there, not here.
//   ritualAdept sibling (.ritualAdept.test.js)       CLA-299 wizard spellbook rituals
//                            (auto face + popup ritualCast tick, metaCtx.ritualCastUsed)
//                            — folded there, not here.
//   popup face (SpellDetailPopup.quickRitual.test.jsx) checkbox UI, disabled-after-spend.
//   re-arm face (restRules-longRest.ritualMaster.test.js) long rest writes the NULL
//                            sentinel that this lane reads as "fresh".
//   producer face (spellCalc2024-ritualMaster.test.js) _ritualMasterRitual stamping.
//   arity-3 seam pin: owned by .cla130/.cla138 siblings, not re-pinned here.
//
// Disk rows: REAL bytes, drift-throw at load — the three pins below guard the exact
// fixture bytes the tests use (feat automation mirrored by ritualMasterPassive,
// Identify row spread by popupSpell). Census/absence claims no assertion uses are
// NOT pinned here (they would break this file on unrelated data edits).
//
// Flag map (produced vs NOT produced by this lane):
//   produces: '_Ritual_Master_quickRitualUsed' runtime write, metaCtx.quickRitualUsed,
//             result.freeCastUsed, result.metaCtx.{slotConsumed,freeCastUsed} envelope,
//             ability_use log 'Ritual Master (Quick Ritual)'.
//   never produces (absence pinned by toStrictEqual key-set): metaCtx.ritualCastUsed
//             (CLA-299), _ritualOnly (CLA-234), casting_time rewrite, baseLevel.
//
// NO-CLOCK: the consume write stamps the boolean constant true (#1309 — was an opaque
// Date.now() token). The A-row exact-stamp pin (toEqual [[holder, COUNTER, true, ...]])
// kills any clock token or arithmetic on the latch; the gate reads only == null, so
// decision-invariance over wall-clock follows from the value pins alone — no separate
// Date-spy test needed. R-counter0 pins the :0-swallow twin (== null treats 0 as SPENT).
//
// Kill-matrix (every mutant killed by a named row):
//   quickRitual === true -> truthy        | killed by row R-yes        ('yes' refused)
//   quickRitual === true -> != null       | killed by row R-false      (false refused)
//   used == null -> !used (falsy)         | killed by row R-counter0   (0 refused)
//   used == null -> === undefined         | killed by row A-null       (null allows)
//   drop !isUpcast                        | killed by row R-upcast     (lv2 paid)
//   drop _ritualMasterRitual check       | killed by row R-noStamp    (paid)
//   drop chosenSpells conjunct          | killed by row R-notChosen    (paid)
//   drop quickRitualHold                | killed by row R-nonholder    (paid)
//   spent-counter gate inverted/dropped | killed by rows R-spentBool / R-counter0
//   consume branch removed              | killed by every A-row        (paid, no latch)
//   stamp true -> Date.now()            | killed by A-row stamp pin    (exact true)

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ── Disk rows: REAL bytes, drift-throw at load ──
const feats2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/feats.json'), 'utf8'));
const diskFeat = feats2024.find(f => f.name === 'Ritual Master');
if (!diskFeat || diskFeat.type !== 'General Feat' || diskFeat.prerequisites?.level !== 4) {
  throw new Error('quickRitual-lane disk drift: 2024 feats.json Ritual Master header row changed — re-read the feat and update this lane');
}
const diskAuto = diskFeat.benefits?.find(b => b.type === 'spell')?.automation;
if (!diskAuto || diskAuto.type !== 'ritual_spells' || diskAuto.effect !== 'ritual_spells'
  || diskAuto.chosenSpells !== true || diskAuto.quickRitual !== true || diskAuto.casting_time !== 'passive') {
  throw new Error('quickRitual-lane disk drift: Ritual Master spell-benefit automation bytes changed — the runtime passive below mirrors passive.js coercion, re-verify');
}
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const diskIdentify = spells2024.find(s => s.name === 'Identify');
for (const [k, v] of Object.entries({
  level: 1, ritual: true, casting_time: '1 minute or Ritual', range: 'Touch',
  components: ['V', 'S', 'M'], concentration: false, duration: 'Instantaneous',
})) {
  if (JSON.stringify(diskIdentify?.[k]) !== JSON.stringify(v)) {
    throw new Error(`quickRitual-lane disk drift: 2024 spells.json 'Identify'.${k} changed (${JSON.stringify(diskIdentify?.[k])} !== ${JSON.stringify(v)}) — re-read the row and update this lane`);
  }
}

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => undefined);
  const clearRuntimeState = vi.fn();
  return { setRuntimeValue, getRuntimeValue, clearRuntimeState };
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
  addEntry: vi.fn(() => Promise.resolve({})),
}));

vi.mock('./metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

import { prepareSpellCast } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';
import { breakConcentration, addConcentration, cleanupConcentrationEffects } from '../../../services/combat/concentration/concentrationService.js';
import { addEntry } from '../../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const HOLDER = 'Elowen';   // holder wizard
const NONHOLDER = 'Bryn';  // non-holder wizard (no Ritual Master feat)
const COUNTER = '_Ritual_Master_quickRitualUsed';

// automation.ritualSpells row = passive.js 'ritual_spells' builder output:
// name from the feat benefit, casting_time 'passive', booleans !!-coerced,
// spellCastingAbility threaded by featBuffService from the feat ASI (inert here).
const ritualMasterPassive = {
  type: 'passive_rule',
  name: 'Ritual Spells',
  effect: 'ritual_spells',
  casting_time: 'passive',
  chosenSpells: true,
  quickRitual: true,
  spellCastingAbility: 'Intelligence',
  hasAutomation: true,
};

function wizardStats(name, { passive = ritualMasterPassive, slots = {} } = {}) {
  return {
    name,
    class: { name: 'Wizard' },
    level: 4,
    proficiency: 2,
    abilities: [{ name: 'Intelligence', bonus: 3 }],
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      saveDc: 13,
      spell_slots_level_1: 1,
      spell_slots_level_2: 1,
      ...slots,
    },
    automation: {
      actions: [], bonusActions: [], specialActions: [], passives: [],
      ritualSpells: passive ? [passive] : [],
    },
  };
}

// Spell = the REAL 2024 disk Identify row plus exactly the popup payload stamps the
// service reads (SpellDetailPopup carries quickRitual/ritualCast booleans;
// spellCalc2024 stamps _ritualMasterRitual + prepared:'Always' on chosen rows).
function popupSpell(spellPatches = {}) {
  return {
    ...diskIdentify,
    prepared: 'Always',
    spellCastingAbility: 'Intelligence',
    _ritualMasterRitual: true,
    quickRitual: true,
    ritualCast: false,
    ...spellPatches,
  };
}

function cast(spell, stats, options = {}) {
  return prepareSpellCast(spell, {}, {
    playerName: stats.name,
    playerStats: stats,
    campaignName: CAMPAIGN,
    isUpcast: false,
    freeCastAuthorized: false,
    ...options,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue(undefined);
});

describe('FT-068 Quick Ritual — prepareSpellCast consume face', () => {
  // A-rows: all five grant conjuncts true -> slotless cast, counter written once with
  // the boolean true latch (#1309: constant, no clock bytes — was a Date.now() token),
  // exact log, byte-pure modifiedSpell. The counter's fresh sentinel arrives BOTH shapes
  // the store can hand back: undefined (never used) and null (long-rest re-arm).
  it.each([
    ['A-undefined (never used)', undefined],
    ['A-null (long-rest re-arm byte)', null],
  ])('%s: fresh counter arms the slotless quick ritual, consuming the latch once', async (_label, counterValue) => {
    const stats = wizardStats(HOLDER);
    const spell = popupSpell();
    const frozen = JSON.parse(JSON.stringify(spell)); // byte snapshot
    getRuntimeValue.mockImplementation((_name, key) =>
      key === COUNTER ? counterValue : undefined);

    const result = await cast(spell, stats);

    expect(result.freeCastUsed).toBe(true);
    expect(result.slotConsumed).toBe(false);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      quickRitualUsed: true,
      slotConsumed: false,
      freeCastUsed: true,
    });
    // Quick = regular casting time, disk text untouched, zero new stamps, fresh copy.
    expect(result.modifiedSpell).not.toBe(spell);
    expect(result.modifiedSpell).toStrictEqual(spell);
    expect(result.modifiedSpell.casting_time).toBe('1 minute or Ritual');
    expect(spell).toStrictEqual(frozen); // input immutability, every row
    // Store writes exact-of-1: the latch only — no slot spent even though slots exist.
    // Stamp pin: boolean TRUE constant (#1309) — a re-introduced Date.now() dies here,
    // and with it any clock arithmetic on the latch (the gate reads presence only).
    expect(setRuntimeValue.mock.calls).toEqual([[HOLDER, COUNTER, true, CAMPAIGN]]);
    expect(setRuntimeValue.mock.calls[0][2]).toBe(true); // never a Number, never a clock
    expect(getRuntimeValue).toHaveBeenCalledWith(HOLDER, COUNTER, CAMPAIGN);
    // Log exact-of-1, campaign-locked, note bytes verbatim from consumeQuickRitual.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'ability_use',
      characterName: HOLDER,
      abilityName: 'Ritual Master (Quick Ritual)',
      spellName: 'Identify',
      note: 'Quick Ritual: cast Identify using its regular casting time — no spell slot consumed. You can\'t use Quick Ritual again until you finish a Long Rest.',
      timestamp: expect.any(Number),
    });
    // Ledger: counter write precedes the log, so a log failure can never re-free the cast.
    expect(setRuntimeValue.mock.invocationCallOrder[0])
      .toBeLessThan(addEntry.mock.invocationCallOrder[0]);
    // Identify is concentration:false on disk — the concentration face stays dark.
    expect(getCombatSummary).toHaveBeenCalledTimes(0);
    expect(breakConcentration).toHaveBeenCalledTimes(0);
    expect(addConcentration).toHaveBeenCalledTimes(0);
    expect(cleanupConcentrationEffects).toHaveBeenCalledTimes(0);
  });

  // R-rows: each row breaks exactly ONE grant conjunct (or one sentinel value) — the
  // cast must fall through to normal slot payment, never touch the latch, and never
  // emit the Quick Ritual log. metaCtx full-set toStrictEqual doubles as the
  // quickRitualUsed ABSENCE pin (no fabricated key).
  it.each([
    { label: 'R-spentBool: boolean true latch (current stamp shape) reads SPENT', seed: { [COUNTER]: true }, pay: ['spell_slots_level_1', 0] },
    { label: 'R-counter0: 0 is not null — == null reads SPENT (:0-swallow twin)', seed: { [COUNTER]: 0 }, pay: ['spell_slots_level_1', 0] },
    { label: 'R-false: checkbox unticked (popup always sends a boolean)', spell: { quickRitual: false }, seed: {}, pay: ['spell_slots_level_1', 0] },
    { label: 'R-yes: truthy-but-not-true is refused by === true', spell: { quickRitual: 'yes' }, seed: {}, pay: ['spell_slots_level_1', 0] },
    { label: 'R-noStamp: quickRitual ticked without the _ritualMasterRitual producer stamp', spell: { _ritualMasterRitual: undefined }, seed: {}, pay: ['spell_slots_level_1', 0] },
    { label: 'R-notChosen: grant entry without chosenSpells is not the Ritual Master row', passive: { ...ritualMasterPassive, chosenSpells: false }, seed: {}, pay: ['spell_slots_level_1', 0] },
    { label: 'R-upcast: upcast rides no quick ritual — pays the higher slot', opts: { isUpcast: true, upcastLevel: 2 }, seed: {}, pay: ['spell_slots_level_2', 0] },
    { label: 'R-nonholder: no Ritual Master feat at all — grant gate is stats-side', name: NONHOLDER, passive: null, seed: {}, pay: ['spell_slots_level_1', 0] },
  ])('$label: refused — normal slot payment applies, latch untouched, no quick log', async ({ spell = {}, seed, passive, name = HOLDER, opts = {}, pay }) => {
    const stats = wizardStats(name, { passive });
    getRuntimeValue.mockImplementation((_name, key) => seed[key]);

    const result = await cast(popupSpell(spell), stats, opts);

    expect(result.freeCastUsed).toBe(false);
    expect(result.slotConsumed).toBe(true);
    expect(result.metaCtx).toStrictEqual({
      oldConcentrationSpell: null,
      shouldSetConcentration: false,
      slotConsumed: true,
      freeCastUsed: false,
    });
    // Store writes exact-of-1: the slot only — the latch is never stamped.
    expect(setRuntimeValue.mock.calls).toEqual([[name, pay[0], pay[1], CAMPAIGN]]);
    expect(addEntry).toHaveBeenCalledTimes(0);
  });
});
