// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/* ------------------------------------------------------------------ */
/*  DIRECT gate lane for handleGenericAutomation (triggerSpells.js) —  */
/*  REAL module, zero vi.mock; executeHandler is the INJECTED envelope */
/*  param (a pure byte-recorder, never a hollowed module). Owns the   */
/*  gate truth table + result shaping:                                 */
/*   decline {handled:false}, zero dispatch: automation absent/falsy/  */
/*   type-falsy; effects.fail OR effects.success truthy; name folded   */
/*   into SERVICE_HANDLED_SPELLS.                                      */
/*   consume {handled:true} + dispatch once: everything else; handler  */
/*   result truthy -> {handled:true, result:{automationPopup:<id>}},   */
/*   falsy (null/undefined/false/0/'') -> bare {handled:true}.         */
/*   The effects arms test TRUTHINESS, not key presence — present-but- */
/*   falsy effects PASS. Spell names fold via (name || '').toLowerCase */
/*   for the set lookup ONLY; the raw name key rides the action even   */
/*   when undefined.                                                   */
/*                                                                     */
/*  Split (cited, never re-grown): whole-disk routing census (exact    */
/*  consumed/declined lists — effects.fail + shield rows; counts live  */
/*  in earlyReturns-generic.test.js, not re-cited here) + envelope key */
/*  set + arity-5 caller-opts threading + popup verbatim =             */
/*  earlyReturns-generic.test.js (real gate, hub side); metaCtx fold   */
/*  + action.spell identity + arity-1 envelope + caller metaCtx purity */
/*  = triggerSpells.metaCtx.test.js; hub forwarding envelope           */
/*  (index.js:1397 leg) = index.generic-metaCtx.test.js (gate mocked   */
/*  there). Effects.success                                            */
/*  is disk-dead in BOTH editions (census 2026-12-12) — guarded here   */
/*  synthetically against future disk bytes. Fixtures: REAL disk rows  */
/*  BOTH rulesets, existence-census-first (drift-throw; names looked   */
/*  up, never hand-shaped); synthetic probes named 'Synthetic          */
/*  Gateprobe' (matches no disk name). Campaign 'test-campaign'        */
/*  lockdown. NO-CLOCK: the gate is instantaneous — zero timers.       */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

import { handleGenericAutomation, handleEnhanceAbility, SERVICE_HANDLED_SPELLS } from './triggerSpells.js';

/* existence-census-first: REAL disk rows or throw. */
const barkskin5e = spells5e.find(s => s.name === 'Barkskin' && s.automation?.type);
const bladeWard2024 = spells2024.find(s => s.name === 'Blade Ward' && s.automation?.type === 'blade_ward');
// #1264: the 5e Color Spray row's fabricated dc+automation were REMOVED (2014 book:
// no save — 6d10 HP pool; the block was a verbatim copy of the 2024 row), so the 5e
// effects.fail disk pin moves to Entangle — the 5e row whose book-true effects.fail
// shape (save_only/STR + restrained) survives.
const entangle5e = spells5e.find(s => s.name === 'Entangle' && s.automation?.type && s.automation?.effects?.fail);
const colorSpray2024 = spells2024.find(s => s.name === 'Color Spray' && s.automation?.type && s.automation?.effects?.fail);
const compulsion5e = spells5e.find(s => s.name === 'Compulsion' && !s.automation);
for (const [label, row] of [
  ['Barkskin automation 5e', barkskin5e],
  ['Blade Ward blade_ward 2024', bladeWard2024],
  ['Entangle effects.fail 5e', entangle5e],
  ['Color Spray effects.fail 2024', colorSpray2024],
  ['Compulsion no-automation 5e', compulsion5e],
]) {
  if (!row) throw new Error(`disk drift: ${label} missing from public/data/ disk JSON`);
}

const playerStats = { name: 'SyntheticCaster', level: 5 };
const characters = [{ name: 'SyntheticCaster', level: 5 }];
const recorder = (returnValue) => vi.fn(async () => returnValue);

async function gate(spell, executeHandler = recorder(null)) {
  const result = await handleGenericAutomation({
    spell, executeHandler, playerStats,
    campaignName: 'test-campaign', mapName: 'test-map', characters,
  });
  return { result, executeHandler };
}

describe('handleGenericAutomation — gate truth table + result shaping (direct lane, zero mocks)', () => {

  it('gate-passing REAL disk rows (BOTH rulesets) dispatch exactly once and shape the handler return three-state — truthy wrapped verbatim under automationPopup, falsy quintuple collapses to bare {handled:true} — and disk rows are never mutated', async () => {
    const popup = { type: 'popup', payload: { text: 'boundary bytes' } };
    const before = new Map([barkskin5e, bladeWard2024].map(row => [row, cloneDeep(row)]));

    for (const row of [barkskin5e, bladeWard2024]) {
      // truthy leg: verbatim identity inside a fresh outer envelope.
      const truthy = await gate(row, recorder(popup));
      expect(truthy.executeHandler, row.name).toHaveBeenCalledTimes(1);
      expect(truthy.result, row.name).toStrictEqual({ handled: true, result: { automationPopup: popup } });
      expect(truthy.result.result.automationPopup, `${row.name} popup identity`).toBe(popup);

      // falsy leg: every falsy payload evaporates at the wrap check.
      for (const swallowed of [null, undefined, false, 0, '']) {
        const { result, executeHandler } = await gate(row, recorder(swallowed));
        expect(executeHandler, `${row.name} dispatched despite ${JSON.stringify(swallowed)}`).toHaveBeenCalledTimes(1);
        expect(result, `${row.name} handler returned ${JSON.stringify(swallowed)}`).toStrictEqual({ handled: true });
      }
    }

    // purity: the gate reads disk rows, never stamps them.
    for (const [row, snapshot] of before) {
      expect(row, `${row.name} unmutated`).toStrictEqual(snapshot);
    }
  });

  it('structural no-automation arms decline with exact {handled:false} bytes and zero dispatch — disk Compulsion (automation absent) + present-but-falsy type probe', async () => {
    // Two shapes cover the falsy `automation?.type` evaluation: the disk row
    // (automation key ABSENT) and the only shape a naive `if (automation)`
    // guard would miss — automation present, type falsy. (null/{}/undefined
    // automation all evaluate identically to the absent case — not retested.)
    const declineRows = [
      { label: 'disk Compulsion (automation absent, real disk bytes)', spell: compulsion5e },
      { label: "synthetic type '' falsy", spell: { name: 'Synthetic Gateprobe', automation: { type: '' } } },
    ];
    for (const { label, spell } of declineRows) {
      const { result, executeHandler } = await gate(spell);
      expect(result, label).toStrictEqual({ handled: false });
      expect(executeHandler, `${label} must not dispatch`).not.toHaveBeenCalled();
    }
  });

  it('effects arms test TRUTHINESS not key presence: disk effects.fail rows decline BOTH rulesets; truthy effects.success declines (disk-dead arm guarded synthetically); present-but-falsy effects PASS; absent/null name folds for the lookup but the raw name key rides the action', async () => {
    for (const row of [entangle5e, colorSpray2024]) {
      const { result, executeHandler } = await gate(row);
      expect(result, `${row.name} effects.fail decline`).toStrictEqual({ handled: false });
      expect(executeHandler, `${row.name} must not dispatch`).not.toHaveBeenCalled();
    }

    // effects.success truthy: 0 disk rows carry it in either edition (census
    // 2026-12-12) — the arm is disk-dead today, guarded here against future bytes.
    const guard = await gate({ name: 'Synthetic Gateprobe', automation: { type: 'buff', effects: { success: 'save-fail-popup' } } });
    expect(guard.result, 'effects.success truthy decline (dead-twin guard)').toStrictEqual({ handled: false });
    expect(guard.executeHandler, 'effects.success must not dispatch').not.toHaveBeenCalled();

    const passRows = [
      { label: "effects.fail '' present-but-falsy", spell: { name: 'Synthetic Gateprobe', automation: { type: 'buff', effects: { fail: '' } } } },
      { label: 'effects.success false present-but-falsy', spell: { name: 'Synthetic Gateprobe', automation: { type: 'buff', effects: { success: false } } } },
      { label: 'effects key neither fail nor success', spell: { name: 'Synthetic Gateprobe', automation: { type: 'buff', effects: { neutral: 'x' } } } },
      { label: 'name ABSENT — implicit-undefined key carried', spell: { automation: { type: 'buff' } } },
      { label: 'name null — folds to "" for the lookup only', spell: { name: null, automation: { type: 'buff' } } },
    ];
    for (const { label, spell } of passRows) {
      const { result, executeHandler } = await gate(spell);
      expect(executeHandler, `${label} must dispatch`).toHaveBeenCalledTimes(1);
      expect(result, label).toStrictEqual({ handled: true });
      const [action] = executeHandler.mock.calls[0];
      // the name key survives even when its value is undefined (JSON would drop it).
      expect(Object.keys(action), `${label} name key carried`).toContain('name');
      expect(action.name, `${label} raw name carried`).toBe(spell.name);
    }
  });

  it('SERVICE_HANDLED registry (live-iterated, never retyped): every member declines lowercase AND TitleCase bytes with zero dispatch, members are lowercase by contract, and every member matches an exactly-named disk row in at least one edition — zero dead shields', async () => {
    for (const member of SERVICE_HANDLED_SPELLS) {
      // lowercase-by-contract: the gate folds names with toLowerCase, so a
      // non-lowercase member would be an unreachable dead shield.
      expect(member, `set member "${member}" must be lowercase`).toBe(member.toLowerCase());

      const lower = await gate({ name: member, automation: { type: 'buff' } });
      expect(lower.result, `${member} declines`).toStrictEqual({ handled: false });
      expect(lower.executeHandler, `${member} must not dispatch`).not.toHaveBeenCalled();

      const titleCased = member.charAt(0).toUpperCase() + member.slice(1);
      const tc = await gate({ name: titleCased, automation: { type: 'buff' } });
      expect(tc.result, `${titleCased} declines (case fold)`).toStrictEqual({ handled: false });
      expect(tc.executeHandler, `${titleCased} must not dispatch`).not.toHaveBeenCalled();

      // disk alignment: a member matching zero rows in BOTH editions is a
      // typo'd dead shield (history: the retired bare-'hideous laughter'
      // twin went inert when the 5e disk row migrated to the canonical name).
      const diskHits = [...spells5e, ...spells2024].filter(s => (s.name || '').toLowerCase() === member).length;
      expect(diskHits, `dead registry row: "${member}" matches no disk name in either edition`).toBeGreaterThan(0);
    }
  });

});

// ── handleEnhanceAbility synth (Class A #1115 — S43 X3 census) ──
// The synth's fabricated `range: 'Touch'` field is DELETED (guarded absence —
// a book-true literal is still a fabrication, #1092 S16 lineage). The synth
// exists ONLY to carry the dispatch key for the automation-free 5e row: its
// ONLY consumer was enhanceAbilityHandler.handle's popup `automation` payload
// field — the automation_info renderer (CharSheet.modals renderPopup) reads
// name+description only — and the confirm lane
// (useTwoStageHandlers handleEnhanceAbilityConfirm) builds its OWN action off
// the gate pending (row-sourced range via spellGates resolveGateRange). The
// 2024 row's own automation (which authors range 'Touch' itself) passes
// through byte-identical — the disk is the sole author on that lane.
describe('handleEnhanceAbility — bare synth (Class A #1115 — the fabricated Touch tail is DELETED)', () => {
  const enhanceAbility5e = spells5e.find(s => s.name === 'Enhance Ability' && !s.automation);
  const enhanceAbility2024 = spells2024.find(s => s.name === 'Enhance Ability' && s.automation?.type === 'enhance_ability');
  for (const [label, row] of [
    ['Enhance Ability no-automation 5e', enhanceAbility5e],
    ['Enhance Ability enhance_ability 2024', enhanceAbility2024],
  ]) {
    if (!row) throw new Error(`disk drift: ${label} missing from public/data/ disk JSON`);
  }

  it('dispatches the automation-free 5e row with the BARE synth — no fabricated range field', async () => {
    const executeHandler = recorder(null);
    const result = await handleEnhanceAbility({
      spell: enhanceAbility5e, metaCtx: {}, playerStats,
      campaignName: 'test-campaign', mapName: 'test-map', characters, executeHandler,
    });
    expect(result).toStrictEqual({ handled: true });
    expect(executeHandler).toHaveBeenCalledTimes(1);
    const action = executeHandler.mock.calls[0][0];
    expect(action.automation).toStrictEqual({ type: 'enhance_ability' });
    expect(action.automation.range).toBeUndefined();
  });

  it("passes the 2024 row's own automation through byte-identical (disk range rides the row, never the synth)", async () => {
    const executeHandler = recorder(null);
    await handleEnhanceAbility({
      spell: enhanceAbility2024, metaCtx: {}, playerStats,
      campaignName: 'test-campaign', mapName: 'test-map', characters, executeHandler,
    });
    const action = executeHandler.mock.calls[0][0];
    expect(action.automation).toStrictEqual(enhanceAbility2024.automation);
  });
});