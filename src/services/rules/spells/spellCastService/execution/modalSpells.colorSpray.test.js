// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
/* ------------------------------------------------------------------ */
/*  S291 (owner ruling 2026-12-23 — "all book written rules to be    */
/*  honestly implemented"; Class C family-extension of S247's #1337) */
/*  — modalSpells.js handleColorSpray PRODUCER, REAL unit.           */
/*                                                                     */
/*  The 5e Color Spray HP-POOL face (2014 PHB p.222: NO save —        */
/*  "Roll 6d10; the total is how many hit points of creatures this   */
/*  spell can affect"). #1264 stripped the 5e row's fabricated save */
/*  block (a verbatim copy of the 2024 row) markers-only; this arm   */
/*  routes the no-dc row to the ColorSprayModal hpPool chooser — the */
/*  MIRROR of handleSleep's 5e no-dc branch (earlyReturns-modal      */
/*  owns the Sleep producer lane; THIS face is the Color Spray one). */
/*                                                                     */
/*  THE DC DISCRIMINATOR (handleSleep's, roles mirrored): the 2024  */
/*  row (dc CON — the book-true 2024 save model: CON save, blinded  */
/*  on a failed save) DECLINES here and keeps its landed save-path  */
/*  lane (saveOnlyHandler); the 5e row (no dc) gets the hpPool      */
/*  payload. Exact payload bytes pinned; NO save fields ride the    */
/*  face (5e Color Spray has no save); ColorSprayModal is SINGLE-  */
/*  FACE so no hpPool discriminator + no characters roster          */
/*  transport (the book names NO immunity clause — the gates read   */
/*  the targets' own activeConditions in the runtime store).        */
/*                                                                     */
/*  FIXTURES: REAL disk rows pulled live (preflight catch): the 5e */
/*  row carries NEITHER face after #1264 (no dc, no automation);   */
/*  the 2024 row carries dc. Campaign locked 'test-campaign'.      */
/*                                                                     */
/*  NAMELESS-ENVELOPE SYMMETRY (#1471 guard-first law): the        */
/*  `fullSpell.name &&` guard declines {} with NO throw — the same */
/*  law handleSleep/handleSilence carry.                           */
/*                                                                     */
/*  MOCK ROSTER vs REAL import list (#1440): modalSpells.js imports */
/*  exactly {handle} from shapechangeHandler (:1) and                */
/*  {getCombatContext} from damageUtils (:2) — both mocked          */
/*  direct-path; neither is used by this arm.                       */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

vi.mock('../../../../automation/handlers/spells/shapechangeHandler.js', () => ({
  handle: vi.fn(),
}));
vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

import { handleColorSpray } from './modalSpells.js';

const CAMPAIGN = 'test-campaign';

/* Preflight: REAL disk bytes or the lane refuses to run. */
const disk5e = spells5e.find(s => s.name === 'Color Spray');
const disk2024 = spells2024.find(s => s.name === 'Color Spray');
if (!disk5e || !disk2024) throw new Error('Color Spray disk row missing — fixtures must be REAL rows');
// #1264's stripped face: the 5e row is the NO-SAVE HP-pool model (no dc, no
// automation); the 2024 row carries the CON save. If either premise drifted,
// the discriminator pins below would be pinning a fiction.
if (disk5e.dc !== undefined) throw new Error('5e Color Spray row carries a dc again — #1264 premise drifted');
if (!disk2024.dc) throw new Error('2024 Color Spray row lost its dc — the save-face decline premise drifted');

const playerStats = { name: 'TestWizard' };

describe('handleColorSpray — the 5e HP-pool producer (S291, mirror of handleSleep\'s no-dc branch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('the 5e row (no dc) is handled: emits the exact colorSpray modal bytes with the unmerged fullSpell identity; NO save fields, NO roster transport, NO face discriminator', () => {
    const result = handleColorSpray({ fullSpell: disk5e, playerStats, campaignName: CAMPAIGN });

    expect(result.handled).toBe(true);
    expect(result.result).toStrictEqual({
      automationPopup: {
        type: 'modal',
        modalName: 'colorSpray',
        payload: {
          action: { name: 'Color Spray' },
          spell: disk5e,
          playerStats,
          campaignName: CAMPAIGN,
        },
      },
    });
    // The payload's spell IS the cast envelope (identity, not a clone).
    expect(result.result.automationPopup.payload.spell).toBe(disk5e);
    // NO save fields ride the face (5e Color Spray has no save).
    expect(result.result.automationPopup.payload.saveDc).toBeUndefined();
    expect(result.result.automationPopup.payload.saveType).toBeUndefined();
    // Single-face modal: no hpPool discriminator, no characters roster.
    expect(Object.keys(result.result.automationPopup.payload).sort()).toEqual(
      ['action', 'campaignName', 'playerStats', 'spell'],
    );
  });

  it('the 2024 row (dc CON — the book-true save model) DECLINES — the landed save-path lane keeps it (saveOnlyHandler blinded staging)', () => {
    const result = handleColorSpray({ fullSpell: disk2024, playerStats, campaignName: CAMPAIGN });

    expect(result).toStrictEqual({ handled: false });
  });

  it('another spell name declines (the name gate)', () => {
    const sleep = spells5e.find(s => s.name === 'Sleep');
    expect(handleColorSpray({ fullSpell: sleep, playerStats, campaignName: CAMPAIGN })).toStrictEqual({ handled: false });
  });

  it('a nameless envelope declines with NO throw (#1471 guard-first law — the `fullSpell.name &&` guard)', () => {
    expect(() => handleColorSpray({ fullSpell: {}, playerStats, campaignName: CAMPAIGN })).not.toThrow();
    expect(handleColorSpray({ fullSpell: {}, playerStats, campaignName: CAMPAIGN })).toStrictEqual({ handled: false });
  });
});
