// @maintained-by-ai 2026-12-12
/* ------------------------------------------------------------------ */
/*  DIRECT lane: handleTashasHideousLaughter (triggerSpells.js) —    */
/*  fix#358 guard three-state, mirroring the faerie-sibling template  */
/*  (handleFaerieFire; same law as handleImprisonment and             */
/*  handleRemoveCurse fix#353):                                        */
/*   - truthy service payload -> { handled:true,                       */
/*     result:{ automationPopup:<verbatim identity> } }                */
/*   - falsy (null/undefined)    -> bare { handled:true }              */
/*   - non-gate name             -> { handled:false }, zero dispatch   */
/*  The retired RAW-forward (service modal envelope shipped UNWRAPPED) */
/*  must stay structurally impossible: toStrictEqual pins the wrapped  */
/*  shape, toBe pins zero-rebuild identity.                            */
/*                                                                     */
/*  Mock boundary: ONLY triggerSpells.js's feature forwarder           */
/*  tashasHideousLaughterService — the host handler is REAL, never     */
/*  mocked. The canned modal is the REAL producer shape from           */
/*  tashasHideousLaughterService.js, not a fabricated outcome; the     */
/*  falsy legs probe the guard's falsy-collapse arm (the service's     */
/*  unconditional truthy return is producer behavior; the host stays   */
/*  three-state per sibling law).                                      */
/*  Fixtures: REAL disk rows BOTH rulesets — 2024 + 5e 'Tasha's       */
/*  Hideous Laughter' (canonical SRD name) — existence-first           */
/*  drift-throw census; synthetic decline names match no gate.         */
/*  Campaign 'test-campaign' lockdown. NO-CLOCK: instantaneous         */
/*  dispatch; zero Date/timers here.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

vi.mock('../../../features/tashasHideousLaughterService.js', () => ({
  triggerTashasHideousLaughter: vi.fn(async () => null),
}));

import { triggerTashasHideousLaughter } from '../../../features/tashasHideousLaughterService.js';
import { handleTashasHideousLaughter } from './triggerSpells.js';

/* existence-census-first: REAL disk rows or throw. */
const tasha2024 = spells2024.find(s => s.name === "Tasha's Hideous Laughter");
const laughter5e = spells5e.find(s => s.name === "Tasha's Hideous Laughter");
const fireBolt5e = spells5e.find(s => s.name === 'Fire Bolt');
for (const [label, row] of [
  ['Tasha\'s Hideous Laughter 2024', tasha2024],
  ['Tasha\'s Hideous Laughter 5e', laughter5e],
  ['Fire Bolt 5e', fireBolt5e],
]) {
  if (!row) throw new Error(`disk drift: ${label} missing from public/data/ disk JSON`);
}

const playerStats = { name: 'SyntheticCaster', level: 7 };

// REAL producer shape, from tashasHideousLaughterService.js.
const modal = () => ({
  type: 'modal',
  modalName: 'tashasLaughter',
  payload: {
    action: { name: "Tasha's Hideous Laughter", automation: { type: 'tashas_laughter' } },
    playerStats,
    campaignName: 'test-campaign',
    saveType: 'WIS',
    saveDc: 15,
    spellSlotLevel: 1,
    metamagicHeighten: undefined,
  },
});

const cast = (spell, overrides = {}) => handleTashasHideousLaughter({
  spell,
  metaCtx: {},
  spellSaveDc: 15,
  playerStats,
  campaignName: 'test-campaign',
  mapName: 'test-map',
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('handleTashasHideousLaughter — fix#358 guard three-state (faerie-sibling template mirror)', () => {
  it('truthy popup payload propagates WRAPPED under automationPopup with verbatim identity — the retired RAW-forward shape is structurally impossible', async () => {
    const m = modal();
    triggerTashasHideousLaughter.mockResolvedValueOnce(m);

    const result = await cast(tasha2024, { metaCtx: { slotLevel: 1 } });

    expect(result).toStrictEqual({ handled: true, result: { automationPopup: m } });
    expect(result.result.automationPopup).toBe(m); // zero-rebuild identity, not a deep clone
  });

  it('gate folds case: a lowercased 5e disk row dispatches identically and propagates wrapped', async () => {
    const m = modal();
    triggerTashasHideousLaughter.mockResolvedValueOnce(m);

    const result = await cast({ ...laughter5e, name: "tasha's hideous laughter" });

    expect(triggerTashasHideousLaughter).toHaveBeenCalledTimes(1);
    expect(result.result.automationPopup).toBe(m);
  });

  it.each([
    ['null (declined)', null],
    ['undefined (declined)', undefined],
  ])('falsy service return %s collapses to bare { handled:true } (sibling falsy-collapse arm)', async (_label, swallowed) => {
    triggerTashasHideousLaughter.mockResolvedValueOnce(swallowed);

    const result = await cast(tasha2024);

    expect(result).toStrictEqual({ handled: true });
    expect(triggerTashasHideousLaughter).toHaveBeenCalledTimes(1);
  });

  it('forwards (spell, {...metaCtx, spellSaveDc, characters}, playerStats, campaignName, mapName) — fresh merged ctx, everything else by identity', async () => {
    const metaCtx = { slotLevel: 3 };
    const roster = [{ name: 'RosterEscort' }];

    await cast(tasha2024, { metaCtx, spellSaveDc: 17, characters: roster });

    expect(triggerTashasHideousLaughter).toHaveBeenCalledTimes(1);
    const call = triggerTashasHideousLaughter.mock.calls[0];
    expect(call).toHaveLength(5);
    expect(call[0]).toBe(tasha2024);
    // #35 roster transport: characters rides metaCtx into the service
    // (handleStinkingCloud :388 idiom) — same-reference roster for the
    // modal's inline ruling-5.7 condition-immunity gate.
    expect(call[1]).toStrictEqual({ slotLevel: 3, spellSaveDc: 17, characters: roster });
    expect(call[1]).not.toBe(metaCtx); // fresh object — the caller's metaCtx is never mutated or aliased
    expect(call[1].characters).toBe(roster);
    expect(metaCtx.characters).toBeUndefined(); // caller purity: the hub never stamps characters onto the caller's metaCtx
    expect(call[2]).toBe(playerStats);
    expect(call[3]).toBe('test-campaign');
    expect(call[4]).toBe('test-map');
  });

  it('declines every non-gate name with exact { handled:false } bytes and zero service call', async () => {
    for (const spell of [
      fireBolt5e,
      { name: 'Tasha Hideous Laughter' }, // apostrophe dropped — exact-literal gate (#1388 class)
      { name: '' },
      {},
    ]) {
      const result = await cast(spell);
      expect(result, String(spell.name)).toStrictEqual({ handled: false });
    }
    expect(triggerTashasHideousLaughter).not.toHaveBeenCalled();
  });
});