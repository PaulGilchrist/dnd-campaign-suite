// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  DIRECT lane for handleGenericAutomation (triggerSpells.js) — the   */
/*  REAL metaCtx fold + envelope identity, observable ONLY with the    */
/*  real gate (every hub lane mocks the handler wholesale).            */
/*                                                                     */
/*  Owns here (unique, never re-grown):                                */
/*   - shallow fold: fresh outer object, inner values (selectedTargets */
/*     array etc.) shared BY REFERENCE, caller object untouched, exact */
/*     key set verbatim — the generic lane stamps NO spellSaveDc (that */
/*     spread belongs to the name-dispatch handlers).                  */
/*   - undefined/empty tolerance: omitted metaCtx spreads to a fresh   */
/*     {} (golden spread, no TypeError); an explicit {} is rebuilt,    */
/*     never passed through by identity.                               */
/*   - envelope carries action.spell by reference — spell-level flags  */
/*     ride uncloned.                                                  */
/*   - missing executeHandler rejects with TypeError: fail loud, no    */
/*     try/catch swallow, console untouched.                            */
/*                                                                     */
/*  Owned elsewhere (cited, never re-grown): gate truth table + result */
/*  shaping + disk-row purity = triggerSpells.test.js; hub forwarding  */
/*  envelope + hub-side fold purity = index.generic-metaCtx.test.js;   */
/*  real-join envelope key set + arity-5 executeHandler tuple =        */
/*  earlyReturns-generic.test.js.                                      */
/*                                                                     */
/*  Fixtures: REAL disk rows BOTH rulesets, existence-first +          */
/*  drift-throw. executeHandler is the injected envelope param (caller */
/*  seam), not a module mock — canned returns are boundary bytes.      */
/*  Synthetic non-impersonating caster; campaign lockdown              */
/*  'test-campaign'. NO-CLOCK: dispatch is instantaneous.              */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

import { handleGenericAutomation } from './triggerSpells.js';

/* existence-first: REAL disk rows or throw (drift guard). */
const diskRow2024 = spells2024.find(s => s.name === 'Prismatic Spray' && s.automation?.type);
const diskRow5e = spells5e.find(s => s.name === 'Barkskin' && s.automation?.type);
if (!diskRow2024) throw new Error('disk drift: 2024 Prismatic Spray automation row missing from public/data/2024/spells.json');
if (!diskRow5e) throw new Error('disk drift: 5e Barkskin automation row missing from public/data/spells.json');

function makePlayerStats() {
  return { name: 'SyntheticCaster', level: 7, proficiency: 6 };
}

describe('handleGenericAutomation — metaCtx fold + envelope identity (direct lane, real gate)', () => {

  it('shallow-folds a stamped metaCtx: fresh outer object, exact key set verbatim (no spellSaveDc on this lane), inner selectedTargets BY REFERENCE, caller untouched, spell rides by reference', async () => {
    const executeHandler = vi.fn(async () => null);
    const spell = diskRow2024; // REAL row: automation { type: 'prismatic_spray', saveType: 'DEX', damage: '12d6', saveDc: 'spell_save_dc' }
    const metaCtx = { selectedTargets: ['Zombie 1', 'Zombie 2'], slotLevel: 7, metamagicHeighten: true, targetName: 'Zombie 1' };

    await handleGenericAutomation({ spell, executeHandler, playerStats: makePlayerStats(), campaignName: 'test-campaign', mapName: 'test-map', characters: [], metaCtx });

    expect(executeHandler).toHaveBeenCalledTimes(1);
    const action = executeHandler.mock.calls[0][0];
    // Wholesale shallow fold — exact key set, nothing fabricated (no spellSaveDc stamped here).
    expect(action.metaCtx).toEqual(metaCtx);
    expect(action.metaCtx).not.toBe(metaCtx); // fresh outer object
    // Inner survives the fold by reference — the pin no hub lane makes (they use toEqual).
    expect(action.metaCtx.selectedTargets).toBe(metaCtx.selectedTargets);
    // Envelope carries the disk row by reference — spell-level flags ride uncloned.
    expect(action.spell).toBe(spell);
    // Caller purity: triggerSpells never mutates metaCtx mid-flight.
    expect(metaCtx).toEqual({ selectedTargets: ['Zombie 1', 'Zombie 2'], slotLevel: 7, metamagicHeighten: true, targetName: 'Zombie 1' });
  });

  it('collapses omitted or empty metaCtx to a fresh {}: undefined spread must not throw, and an explicit {} is rebuilt rather than passed through', async () => {
    const executeHandler = vi.fn(async () => null);

    // A) metaCtx OMITTED entirely — { ...undefined } → {} (golden spread, must not TypeError).
    await handleGenericAutomation({ spell: diskRow2024, executeHandler, playerStats: makePlayerStats(), campaignName: 'test-campaign', mapName: 'test-map', characters: [] });
    const actionA = executeHandler.mock.calls[0][0];
    expect(actionA.metaCtx).toEqual({});

    // B) explicit empty object — still folded FRESH, never passed through by identity.
    const emptyCtx = {};
    await handleGenericAutomation({ spell: diskRow5e, executeHandler, playerStats: makePlayerStats(), campaignName: 'test-campaign', mapName: 'test-map', characters: [], metaCtx: emptyCtx });
    const actionB = executeHandler.mock.calls[1][0];
    expect(actionB.metaCtx).toEqual({});
    expect(actionB.metaCtx).not.toBe(emptyCtx);

    expect(executeHandler).toHaveBeenCalledTimes(2);
  });

  it('rejects with TypeError when executeHandler is absent — the unguarded call fails loud, console untouched (no silent swallow)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(handleGenericAutomation({ spell: diskRow2024, playerStats: makePlayerStats(), campaignName: 'test-campaign', mapName: 'test-map', characters: [], metaCtx: {} }))
      .rejects.toThrow(/executeHandler is not a function/);

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
