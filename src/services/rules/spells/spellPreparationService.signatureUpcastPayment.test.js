// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SIGNATURE UPCAST-PAYMENT lane — CLA-312 (2024 Wizard lv20 'Signature Spells'), PAYMENT face of
// spellPreparationService: which EFFECTIVE cast levels ride free (exactly lv3, once per spell,
// rest re-arm) and which PAY a slot (every higher level).
//
// OTHER LANES, owned elsewhere (not re-grown here): authorization-oracle internals
// (isFreeCastAuthorized.test.js — it cedes the Mastery+Signature faces TO this file), lv1/lv2
// Mastery pair (spellMasteryPayment.test.js), generic slot ladder + banked-0 refusal + refuted-
// flag mechanism (resource-flow.test.js), feat-level gate (featFreeCastBaseLevel.test.js),
// rollback producer (incrementFreeCastResource.test.js — restoreSignatureLatch is LEVEL-UNGATED
// after the #1512 follow-up; the old spellLevel===3 restore gate is gone), rest re-arm null
// writes (restRules-shortRest/longRest.test.js), NR-granted lv3 stamp ride + one-log-row pin
// (uncovered.prepareSpellCast.test.js X1).
//
// DISK LAW (read at load, drift-throw): public/data/2024/classes.json Wizard .class_levels[19]
// (level 20) .features[0] 'Signature Spells' (automation.type 'signature_spells'): "Choose two
// level 3 spells in your spellbook as your signature spells. You always have these spells
// prepared, and you can cast each of them once at level 3 without expending a spell slot. When
// you do so, you can't cast them in this way again until you finish a Short or Long Rest. To
// cast either spell at a higher level, you must expend a spell slot." FREE set = lv3-exact, once
// per spell, latch fresh = null (rest re-arm; NO CLOCK here). PAID set = every effective level
// > 3. Caller law: gateLevel = isUpcast ? upcastLevel : spell.level (the gateLevel rows in
// useCustomHandlers.js / useComplexSpellHandlers.js / useTwoStageHandlers.js).
//
// LIVE SEAMS (by FUNCTION — line refs drift, function names don't):
//   authorize — masteryOrSavantFreeCast (selection includes && spellLevel === 3 && !used);
//     consumed via FREE_CAST_CHECKS. Caller-flag intersection resolveFreeCastPayment (flag &&
//     LIVE list re-read — a lying flag pays normally; the mechanism itself is resource-flow's,
//     ceded).
//   stamp — consumeSpecialFreeCastFlags signature arm, reached ONLY on the free lane
//     (consumeSpellResource chain). fixpass#72 facet (b): the stamp's level input is the
//     EFFECTIVE cast level — consumeFreeCast threads effectiveSpellLevel through
//     decrementFreeCastResource — so a free upcast never burns the lv3 entitlement; the
//     cross-lane regression face is pinned at the foot of this file.
//   pay — consumeUpcastSlot (cast-level key spell_slots_level_${effectiveSpellLevel}, banked-0
//     deny), consumeBaseSlot; the modifiedSpell {level, baseLevel} stamp and the metaCtx
//     payment envelope (SP-005 carries the refusal truth).
//   Latch bytes: 'SignatureSpells_selection' [spell1, spell2] (signatureSpellsHandler.js);
//     used-key SignatureSpells_<spellName.replace(/\s+/g,'_')>_used; fresh = null (rest re-arm).
//     Slot keys + lv20 max bank are disk bytes: class_levels[19].spellcasting 4/3/3/3/3/2/2/1/1.
//
// PAYMENT LEDGER MATRIX (mutually-distinguishable write-tuples; bank = disk lv20 max; live mem
// store — consume reads what it wrote; campaign locked 'test-campaign'):
//   lv3 free fresh      | write exactly [latch,true]                 | ZERO spell_slots reads/writes
//   lv3 second, spent   | write [spell_slots_level_3, 3->2]          | latch stays true (no re-stamp)
//   lv4 / lv9 upcast    | [spell_slots_level_4, 3->2] / [..._9, 1->0] | latch null; lv3 entitlement survives
//   lv5 banked 0 DENY   | ZERO writes                                | modifiedSpell stays upcast (caller aborts)
//
// KILL MATRIX (mutant -> killing row):
//   authorize `=== 3` -> `>= 3`         | matrix lv4-9 deny loop flips true (needs the FRESH latch)
//   authorize `!used` -> true           | matrix spent-deny row fails
//   stamp level gate dropped            | upcast rows' latch-null pins fail
//   stamp effective->base level         | cross-lane free lv5 upcast row fails (fixpass#72 facet b)
//   free lane also pays (drop `!isFreeCast`) | pair-row zero-slot-read census fails
//   pay key = base level                | lv4/lv9 rows' write tuple fails
//   pay guard `<=0` -> `<0`             | DENY row writes -1 — zero-writes census fails
//   pay guard `<=0` -> `<=1`            | lv9 bank-1->0 row refuses
//
// MOCK CENSUS: 5 mocked module boundaries — useRuntimeState (LIVE mem store: a missing key answers
// null, REAL useRuntimeState.js getRuntimeValue semantics), combatData(null),
// concentrationService(trio), storage, logService. REAL: metamagicRules (canned-hollowing ban —
// isPsionicSpell/hasPsionicSorcery compute over the fixture passives []), castingTimeUtils (never
// reached on these rows). Fixture ships an automation skeleton + spellAbilities so passive/psionic
// lookups never short-circuit. NO-CLOCK: zero timers; only rest rules null the latch (cited).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cloneDeep } from 'lodash';

// ── Disk rows: REAL bytes, drift-throw at load ──
const spells5e = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));
const spells2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
const classes2024 = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/classes.json'), 'utf8'));

const wizard = classes2024.find(c => c.name === 'Wizard');
const lv20 = wizard.class_levels.find(l => l.level === 20);
const sigFeature = lv20.features.find(f => f.name === 'Signature Spells');
if (!sigFeature || sigFeature.automation?.type !== 'signature_spells') {
  throw new Error('disk drift: 2024 Wizard lv20 Signature Spells row missing');
}
if (wizard.class_levels.filter(l => (l.features || []).some(f => (f.name || '').startsWith('Signature Spells'))).length !== 1) {
  throw new Error('disk drift: more than one Signature Spells row — re-scan dead twins');
}
for (const clause of [
  'Choose two level 3 spells',
  'once at level 3 without expending a spell slot',
  "can't cast them in this way again until you finish a Short or Long Rest",
  'To cast either spell at a higher level, you must expend a spell slot',
]) {
  if (!sigFeature.description.includes(clause)) {
    throw new Error(`CLA-312 disk law drifted: missing '${clause}'`);
  }
}
const diskFireball = spells2024.find(s => s.name === 'Fireball');
const diskSlow = spells2024.find(s => s.name === 'Slow');
const diskCounterspell = spells2024.find(s => s.name === 'Counterspell');
const diskClairvoyance = spells2024.find(s => s.name === 'Clairvoyance');
const fb5e = spells5e.find(s => s.name === 'Fireball');
if (!diskFireball || diskFireball.level !== 3 || !diskSlow || diskSlow.level !== 3 ||
  !diskCounterspell || diskCounterspell.level !== 3 || !fb5e || fb5e.level !== 3) {
  throw new Error('disk drift: spell name/level bytes changed (both rulesets)');
}
if (!diskClairvoyance || diskClairvoyance.level !== 3 || diskClairvoyance.school !== 'Divination') {
  throw new Error('disk drift: Clairvoyance lv3 Divination row missing (2024) — cross-lane regression face');
}
const lv20Bank = cloneDeep(
  Object.fromEntries(Object.entries(lv20.spellcasting).filter(([k]) => /^spell_slots_level_\d+$/.test(k))));
if (lv20Bank.spell_slots_level_3 !== 3 || lv20Bank.spell_slots_level_9 !== 1) {
  throw new Error('disk drift: lv20 spellcasting bank changed');
}

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const setRuntimeValue = vi.fn();
  const getRuntimeValue = vi.fn(() => null);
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

import { prepareSpellCast, isFreeCastAuthorized } from './spellPreparationService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

const CASTER = 'DivinationWizard';
const CAMPAIGN = 'test-campaign';
const LATCH = 'SignatureSpells_Fireball_used';
const LADDER = /^spell_slots_level_\d+$/;

function makeStats() {
  return {
    name: CASTER,
    level: 20,
    rules: '2024',
    class: { name: wizard.name },
    spellAbilities: { spellCastingAbility: wizard.spell_casting_ability, ...cloneDeep(lv20Bank) },
    automation: { actions: [], bonusActions: [], specialActions: [], passives: [] },
  };
}

// Live mem store (store-faithfulness): consume reads exactly what it wrote; a missing key answers
// null (REAL useRuntimeState getRuntimeValue), so the falsy-map rows see store truth.
function liveRuntime(initial = {}) {
  const store = {
    SignatureSpells_selection: [diskFireball.name, diskSlow.name], // signatureSpellsHandler.js writes [spell1, spell2]
    ...cloneDeep(lv20Bank),
    ...initial,
  };
  getRuntimeValue.mockImplementation((_name, key) => (key in store ? store[key] : null));
  setRuntimeValue.mockImplementation((_name, key, value) => { store[key] = value; });
  return store;
}

// Caller-faithful effective-level gate (the gateLevel law: isUpcast ? upcastLevel : spell.level).
const gate = (spellName, effectiveLevel, stats) =>
  isFreeCastAuthorized(CASTER, spellName, effectiveLevel, stats, CAMPAIGN);

const payWrites = () => setRuntimeValue.mock.calls.filter(c => LADDER.test(String(c[1])));
const latchWrites = () => setRuntimeValue.mock.calls.filter(c => String(c[1]).startsWith('SignatureSpells_'));

describe('CLA-312 — Signature Spells upcast payment (2024 Wizard lv20)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
  });

  it('authorization matrix — fresh latch authorizes lv3 exactly; spent, off-list, lowercase and every lv4-9 upcast deny', () => {
    const stats = makeStats();
    // Falsy-map on the used latch. The live store answers null for an ABSENT key (REAL
    // useRuntimeState getRuntimeValue), so the rest re-arm's null byte takes the identical path:
    liveRuntime();
    expect(gate('Fireball', 3, stats)).toBe(true);                    // absent -> null -> fresh
    liveRuntime({ [LATCH]: false });
    expect(gate('Fireball', 3, stats)).toBe(true);                    // false = fresh (rollback write byte)
    liveRuntime({ [LATCH]: true });
    expect(gate('Fireball', 3, stats)).toBe(false);                   // spent -> refuse
    liveRuntime();
    expect(gate(diskCounterspell.name, 3, stats)).toBe(false);        // name-exact: off-list lv3 denies
    expect(gate('fireball', 3, stats)).toBe(false);                   // case trail: selection is case-exact
    // Level gate: EXACTLY lv3 rides free — every upcast level denies even with a fresh latch
    // (the fresh re-arm above is load-bearing: against a spent latch even a `>= 3` mutant denies
    // via the used-check, so only a fresh store kills the level-gate mutant).
    for (const lv of [4, 5, 6, 7, 8, 9]) {
      expect(gate('Fireball', lv, stats)).toBe(false);
    }
  });

  it('once-per-rest pair ledger on ONE live store: lv3 free stamps the latch, second lv3 pays the slot', async () => {
    const stats = makeStats();
    const store = liveRuntime();
    const spell = { ...diskFireball };

    const readMark = getRuntimeValue.mock.calls.length;
    const metaCtxIn = {};
    const r1 = await prepareSpellCast(spell, metaCtxIn, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: gate('Fireball', 3, stats),
    });

    expect(r1.freeCastUsed).toBe(true);
    expect(r1.slotConsumed).toBe(false);
    expect(r1.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, freeCastUsed: true, slotConsumed: false });
    expect(setRuntimeValue.mock.calls).toStrictEqual([[CASTER, LATCH, true, CAMPAIGN]]); // exact-of-1: no slot paid alongside
    expect(store[LATCH]).toBe(true);                                    // consume reads what it wrote
    expect(r1.modifiedSpell.level).toBe(3);
    expect('baseLevel' in r1.modifiedSpell).toBe(false);              // no level change -> no baseLevel stamp
    expect(r1.modifiedSpell).not.toBe(spell);                         // fresh copy
    expect(spell.level).toBe(3);                                      // input purity
    expect(metaCtxIn).toStrictEqual({});                              // input envelope untouched
    // Free-path census: during the cast the slot ladder was NEVER consulted
    expect(getRuntimeValue.mock.calls.slice(readMark).filter(c => LADDER.test(String(c[1])))).toEqual([]);

    // phase 2 — SAME store: latch now true, authorization live-denies, base lv3 slot pays
    const auth2 = gate('Fireball', 3, stats);
    expect(auth2).toBe(false);                                        // reads the stamped byte back
    const r2 = await prepareSpellCast(spell, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: false, freeCastAuthorized: auth2,
    });
    expect(r2.freeCastUsed).toBe(false);
    expect(r2.slotConsumed).toBe(true);
    expect(payWrites()).toStrictEqual([[CASTER, 'spell_slots_level_3', 2, CAMPAIGN]]); // 3->2, cast level only
    expect(latchWrites()).toHaveLength(1);                        // phase-1 stamp is still the ONLY latch write
    expect(store.spell_slots_level_3).toBe(2);
    expect(r2.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, freeCastUsed: false, slotConsumed: true });
  });

  // Rows: lv4 = nearest the free boundary (bank 3->2), lv9 = top of the ladder (bank 1->0 — the
  // only row that kills a `<=0` -> `<=1` pay-guard mutant). The write key is level-generic
  // (spell_slots_level_${effectiveSpellLevel}) — middle levels re-execute the identical path and
  // kill no additional mutant.
  it.each([4, 9])('lv%d upcast pays spell_slots_level_%d exactly once and leaves the lv3 entitlement intact', async (lv) => {
    const stats = makeStats();
    const store = liveRuntime();
    const bankBefore = store[`spell_slots_level_${lv}`];
    const freeCastAuthorized = gate('Fireball', lv, stats);       // caller gateLevel at the CAST level
    expect(freeCastAuthorized).toBe(false);

    const r = await prepareSpellCast({ ...diskFireball }, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: true, upcastLevel: lv, freeCastAuthorized,
    });

    expect(r.slotConsumed).toBe(true);
    expect(r.freeCastUsed).toBe(false);
    expect(setRuntimeValue.mock.calls).toStrictEqual([[CASTER, `spell_slots_level_${lv}`, bankBefore - 1, CAMPAIGN]]); // exact-of-1, cast-level key (CLA-312 core)
    expect(store[`spell_slots_level_${lv}`]).toBe(bankBefore - 1);
    expect(store[LATCH] ?? null).toBe(null);                      // free-cast key NEVER burned by an upcast
    expect(gate('Fireball', 3, stats)).toBe(true);                // next lv3 cast is still free
    expect(r.modifiedSpell.level).toBe(lv);
    expect(r.modifiedSpell.baseLevel).toBe(3);
    expect(r.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, freeCastUsed: false, slotConsumed: true });
  });

  // The generic banked-0 denial (zero writes, metaCtx refusal truth, purity) is pinned on the
  // SAME execution path by resource-flow.test.js row U-zero; this row keeps only the faces that
  // are unique HERE: a refused upcast still returns the UPCAST modifiedSpell (the caller aborts
  // via metaCtx.slotConsumed=false — SP-005) and nothing at all is written, so the lv3
  // entitlement cannot be burned by a refusal.
  it('lv5 banked at 0: refusal writes nothing and the modifiedSpell stays upcast — caller aborts via metaCtx', async () => {
    const stats = makeStats();
    liveRuntime({ spell_slots_level_5: 0 });
    const freeCastAuthorized = gate('Fireball', 5, stats);
    expect(freeCastAuthorized).toBe(false);

    const r = await prepareSpellCast({ ...diskFireball }, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: true, upcastLevel: 5, freeCastAuthorized,
    });

    expect(r.slotConsumed).toBe(false);
    expect(r.freeCastUsed).toBe(false);
    expect(setRuntimeValue).toHaveBeenCalledTimes(0);               // consumeUpcastSlot `<= 0` guard — never writes -1
    expect(r.metaCtx).toStrictEqual({ oldConcentrationSpell: null, shouldSetConcentration: false, freeCastUsed: false, slotConsumed: false });
    expect(r.modifiedSpell.level).toBe(5);                          // still upcast — abort is caller-side via metaCtx
  });

  // CLA-312 CROSS-LANE regression (fixpass#72 facet b): a free UPCAST of a Signature-selected
  // spell must NOT burn the once-per-rest lv3 entitlement. Reachability: the Natural Recovery
  // authorize branch (gate #1, runtimeSelectionFreeCast) is level-UNGATED — its disk law is
  // "one level 1+ prepared spell ... without expending a spell slot, once per Long Rest" (no
  // base-level restriction) — so a Signature-selected lv3 spell listed in naturalRecoveryFreeCast
  // rides free at any level; PRE-fix consumeFreeCast passed the BASE level (3) down, so
  // consumeSpecialFreeCastFlags stamped SignatureSpells_<Spell>_used for a lv5 cast that is not
  // "in this way" per the disk law. POST-fix the stamp evaluates the EFFECTIVE level, so only the
  // NR grant is consumed and the lv3 Signature grant survives. (This row's vehicle WAS the
  // Divination Savant lane — removed un-backed by owner ruling 2026-12-14: both classes.json
  // Savant rows grant spellbook COPY only, never a free cast.) Clairvoyance = lv3 Divination —
  // the lv20 "two level 3 spells" Signature choice. The NR AUTHORIZE itself stays ceded to
  // isFreeCastAuthorized.test.js gate #1; this row pins the SIGNATURE stamp side only.
  it('free lv5 upcast of a Signature-selected spell rides the Natural Recovery lane and leaves the lv3 Signature latch unburned', async () => {
    const stats = makeStats();
    const store = liveRuntime({
      SignatureSpells_selection: [diskClairvoyance.name, diskSlow.name],
      naturalRecoveryFreeCast: [diskClairvoyance.name],
    });

    const freeCastAuthorized = gate('Clairvoyance', 5, stats);   // caller gateLevel at the CAST level
    expect(freeCastAuthorized).toBe(true);                        // NR branch authorizes the lv5 upcast (level-ungated)

    const r = await prepareSpellCast({ ...diskClairvoyance }, {}, {
      playerName: CASTER, playerStats: stats, campaignName: CAMPAIGN,
      isUpcast: true, upcastLevel: 5, freeCastAuthorized,
    });

    expect(r.freeCastUsed).toBe(true);                            // free via the NR lane
    expect(r.slotConsumed).toBe(false);                           // no slot expended
    // The lv3 Signature entitlement SURVIVES a free upcast (CLA-312 fix — the core assertion):
    expect(store['SignatureSpells_Clairvoyance_used'] ?? null).toBe(null);
    // exact write census: ONLY the NR grant consume — no Signature stamp, no slot write
    expect(setRuntimeValue.mock.calls).toStrictEqual([
      [CASTER, 'naturalRecoveryFreeCast', null, CAMPAIGN],
      [CASTER, 'naturalRecoveryFreeCastUsed', true, CAMPAIGN],
    ]);
    expect(store.naturalRecoveryFreeCast).toBe(null);              // the cast rode the NR grant
    expect(gate('Clairvoyance', 3, stats)).toBe(true);            // the lv3 Signature grant is still fresh afterwards
    expect(r.modifiedSpell.level).toBe(5);
    expect(r.modifiedSpell.baseLevel).toBe(3);
  });
});