// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  modalSpells.js SPREAD GATE — handlePowerWordHeal / handlePowerWordKill */
/*  driven directly with INJECTED fakes (getTargetInfo + per-target      */
/*  apply fn). Owns the gate's branch behaviour ONLY:                   */
/*   - hub end-to-end (REAL gate + REAL helpers chain) ->               */
/*     spellCastService.powerWordHeal.test.js                           */
/*   - HP tiers / heal delta-0 silent skip -> helpers-powerWordKill /   */
/*     helpers-powerWordHeal .test.js                                   */
/*   - chooser + slot payment -> useSpellMetamagicGates.powerWord*Slots */
/*                                                                     */
/*  Pinned invariants:                                                 */
/*   - CLA-392 spread: the resolved first target is ALWAYS applied,     */
/*     plus metaCtx.multiTarget when distinct (!== dedupe). ONE         */
/*     getCombatContext(campaignName) per cast, forwarded to every apply */
/*     BY IDENTITY (toBe — a per-target-refetch/clone mutant fails).    */
/*     Zero-target casts fetch NOTHING yet still resolve { handled:      */
/*     true } with NO result key (exact key-set toEqual — the           */
/*     earlyReturns-modal arm consumes these bytes).                    */
/*   - Name gate: case-insensitive full-string compare; spell names come */
/*     from REAL disk rows (mixed case), so EVERY row already pins the   */
/*     lowercase compare — a dropped toLowerCase fails the whole matrix. */
/*     The gate serves the Heal/Kill names only; Stun/Fortify siblings  */
/*     and each other's names decline with zero side effects.           */
/*   - No HP filter: a currentHp-0 corpse STILL receives apply (corpse  */
/*     semantics live downstream in the helpers lane).                  */
/*   - #1471 guard-first symmetry: a nameless spell resolves            */
/*     { handled: false } on BOTH gates, no TypeError (last test).      */
/*                                                                     */
/*  Mocks == modalSpells.js's complete import list: shapechangeHandler  */
/*  (hijack census) + damageUtils.getCombatContext (shared snapshot     */
/*  source). The unit under test stays REAL. Campaign 'test-campaign'.  */
/*  NO-CLOCK: spread is instantaneous; no timers, no persistence.       */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

const { SHARED_SUMMARY } = vi.hoisted(() => ({
  SHARED_SUMMARY: {
    creatures: [
      { name: 'Thug 1', currentHp: 32 }, /* Thug hit_points 32 = monsters.json REAL; instance name = test-campaign maps/test-map.json */
      { name: 'Thug 2', currentHp: 0 },  /* documented synthetic corpse row — the gate must STILL apply it (no HP filter exists) */
    ],
  },
}));

vi.mock('../../../../automation/handlers/spells/shapechangeHandler.js', () => ({
  handle: vi.fn(),
}));
vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => SHARED_SUMMARY),
}));

import { handlePowerWordHeal, handlePowerWordKill } from './modalSpells.js';
import { handle as shapechangeStub } from '../../../../automation/handlers/spells/shapechangeHandler.js';
import { getCombatContext } from '../../../combat/damageUtils.js';

const CAMPAIGN = 'test-campaign';

/* Gate names from REAL disk rows — drift throws instead of silently
   testing fabricated fixtures. Kill: both disks. Heal: 2024-only.
   Stun (both) / Fortify (2024) are the NON-spread siblings. */
const disk = (rows, name, where) => {
  const row = rows.find(s => s.name === name);
  if (!row) throw new Error(`${name} disk row missing (${where}) — fixtures must be REAL rows`);
  return row.name;
};
const pwkName = disk(spells5e, 'Power Word Kill', '5e spells.json');
const pwhName = disk(spells2024, 'Power Word Heal', '2024 spells.json');
const stunName = disk(spells5e, 'Power Word Stun', '5e spells.json');
const fortifyName = disk(spells2024, 'Power Word Fortify', '2024 spells.json');
disk(spells2024, 'Power Word Kill', '2024 spells.json');

const makePlayerStats = () => ({ name: 'HeroesFeastBard', level: 20, class: { name: 'Bard' } });

const HANDLERS = [
  { label: 'handlePowerWordKill', fn: handlePowerWordKill, applyKey: 'applyPowerWordKillToTarget', spellName: pwkName },
  { label: 'handlePowerWordHeal', fn: handlePowerWordHeal, applyKey: 'applyPowerWordHealToTarget', spellName: pwhName },
];

/* File-root hook: clearAllMocks PRESERVES the hoisted stable-summary
   impl, so every test re-runs on the same neutral default with zero
   residue from previous tests (self-clearing, order-independent). */
beforeEach(() => {
  vi.clearAllMocks();
});

describe.each(HANDLERS)('$label spread gate (injected fake helpers)', ({ fn, applyKey, spellName }) => {
  it.each([
    { label: 'CLA-392 spread — first target plus distinct multiTarget, first applied first', target: { name: 'Thug 1' }, metaCtx: { multiTarget: 'Thug 2' }, expected: ['Thug 1', 'Thug 2'], fetches: 1 },
    { label: 'no multiTarget — the resolved first target still applies', target: { name: 'Thug 1' }, metaCtx: {}, expected: ['Thug 1'], fetches: 1 },
    { label: 'multiTarget-only — undefined first target survives ?. and spreads to the second', target: undefined, metaCtx: { multiTarget: 'Thug 2' }, expected: ['Thug 2'], fetches: 1 },
    { label: 'zero targets — snapshot never fetched, nothing applied, still handled', target: undefined, metaCtx: undefined, expected: [], fetches: 0 },
    { label: 'dedupe — multiTarget equal to first target applies exactly once', target: { name: 'Thug 1' }, metaCtx: { multiTarget: 'Thug 1' }, expected: ['Thug 1'], fetches: 1 },
  ])('$label', async ({ target, metaCtx, expected, fetches }) => {
    const playerStats = makePlayerStats();
    const getTargetInfo = vi.fn(async () => target);
    const apply = vi.fn(() => Promise.resolve());

    const result = await fn({
      spell: { name: spellName },
      metaCtx,
      getTargetInfo,
      playerStats,
      campaignName: CAMPAIGN,
      [applyKey]: apply,
    });

    /* Exact key-set envelope: { handled: true } with NO result key. */
    expect(result).toEqual({ handled: true });
    expect(getTargetInfo).toHaveBeenCalledTimes(1);
    expect(getTargetInfo).toHaveBeenCalledWith();
    expect(getCombatContext).toHaveBeenCalledTimes(fetches);
    if (fetches > 0) expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(apply).toHaveBeenCalledTimes(expected.length);
    expected.forEach((name, i) => {
      expect(apply).toHaveBeenNthCalledWith(i + 1, name, playerStats, CAMPAIGN, SHARED_SUMMARY);
      /* CLA-392 identity pins: ONE shared snapshot object (not clones)
         and the caller's playerStats forwarded by reference. */
      expect(apply.mock.calls[i][3]).toBe(SHARED_SUMMARY);
      expect(apply.mock.calls[i][1]).toBe(playerStats);
    });
  });

  it(`declines every other Power Word name with zero side effects (gate serves ${spellName} only)`, async () => {
    const getTargetInfo = vi.fn(async () => ({ name: 'Thug 1' }));
    const apply = vi.fn(() => Promise.resolve());
    const missNames = [pwkName, pwhName, stunName, fortifyName].filter(n => n !== spellName);
    for (const name of missNames) {
      const result = await fn({
        spell: { name },
        metaCtx: { multiTarget: 'Thug 2' },
        getTargetInfo,
        playerStats: makePlayerStats(),
        campaignName: CAMPAIGN,
        [applyKey]: apply,
      });
      expect(result).toEqual({ handled: false });
    }
    expect(getTargetInfo).toHaveBeenCalledTimes(0);
    expect(getCombatContext).toHaveBeenCalledTimes(0);
    expect(apply).toHaveBeenCalledTimes(0);
    expect(shapechangeStub).toHaveBeenCalledTimes(0);
  });
});

it('guard symmetry (#1471): a nameless spell resolves { handled: false } on BOTH gates — no TypeError, nothing applied, console untouched', async () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const getTargetInfo = vi.fn(async () => ({ name: 'Thug 1' }));
  const applyHeal = vi.fn(() => Promise.resolve());
  const applyKill = vi.fn(() => Promise.resolve());
  const shared = { metaCtx: {}, getTargetInfo, playerStats: makePlayerStats(), campaignName: CAMPAIGN };

  await expect(handlePowerWordHeal({ ...shared, spell: {}, applyPowerWordHealToTarget: applyHeal })).resolves.toEqual({ handled: false });
  await expect(handlePowerWordKill({ ...shared, spell: {}, applyPowerWordKillToTarget: applyKill })).resolves.toEqual({ handled: false });

  expect(getTargetInfo).toHaveBeenCalledTimes(0);
  expect(getCombatContext).toHaveBeenCalledTimes(0);
  expect(applyHeal).toHaveBeenCalledTimes(0);
  expect(applyKill).toHaveBeenCalledTimes(0);
  expect(errorSpy).toHaveBeenCalledTimes(0);
  expect(warnSpy).toHaveBeenCalledTimes(0);
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});