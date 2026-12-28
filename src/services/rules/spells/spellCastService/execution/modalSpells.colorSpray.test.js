// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:04:09
/* ------------------------------------------------------------------ */
/*  modalSpells.js handleColorSpray — REAL producer unit (S291, Class  */
/*  C family-extension of S247's #1337 HP-pool wiring).                */
/*                                                                     */
/*  THE FACE: 5e Color Spray (2014 PHB p.222) has NO save — "Roll     */
/*  6d10; the total is how many hit points of creatures this spell    */
/*  can affect." The no-dc 5e disk row routes here to the             */
/*  ColorSprayModal HP-pool chooser (mirror of handleSleep's 5e       */
/*  no-dc branch). The 2024 row (dc CON — the book-true 2024 save     */
/*  model: CON save, blinded on a failed save) DECLINES and keeps its  */
/*  landed save-path lane (saveOnlyHandler). The dc-presence           */
/*  discriminator is handleSleep's, roles mirrored.                    */
/*                                                                     */
/*  LAYER MAP (do not duplicate): hub wiring to this producer is      */
/*  earlyReturns-modal.test.js (handleColorSpray MOCKED there); HP-    */
/*  pool resolution is colorSprayService.hpPool.test.js; the modal UI  */
/*  is ColorSprayModal.test.jsx; executor routing is                   */
/*  useSpellCastExecutor.modalRouting.test.js. THIS file owns the      */
/*  producer bytes ONLY.                                               */
/*                                                                     */
/*  FIXTURES: REAL disk rows (both rulesets) + premise guards — if     */
/*  the 5e row regains a dc or the 2024 row loses its dc, the         */
/*  discriminator pins would be pinning a fiction.                     */
/*                                                                     */
/*  MOCKS: modalSpells.js's two module-level imports (shapechange     */
/*  handler, damageUtils) are cut — neither is used by this arm; the  */
/*  unit under test stays REAL.                                        */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi } from 'vitest';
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
// #1264's stripped face: the 5e row is the NO-SAVE HP-pool model (no dc);
// the 2024 row carries the CON save.
if (disk5e.dc !== undefined) throw new Error('5e Color Spray row carries a dc again — #1264 premise drifted');
if (!disk2024.dc) throw new Error('2024 Color Spray row lost its dc — the save-face decline premise drifted');

const playerStats = { name: 'TestWizard' };

describe('handleColorSpray — the 5e HP-pool producer (mirror of handleSleep\'s no-dc branch)', () => {
  it('the 5e row (no dc) is handled — exact colorSpray modal bytes; NO save fields, NO roster transport, NO face discriminator', () => {
    const result = handleColorSpray({ fullSpell: disk5e, playerStats, campaignName: CAMPAIGN });

    // toStrictEqual pins the COMPLETE key set: any saveDc/saveType/hpPool/
    // characters key — even an undefined-valued one — fails this assertion.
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
    // The payload's spell IS the cast envelope — passthrough identity, not a clone.
    expect(result.result.automationPopup.payload.spell).toBe(disk5e);
  });

  it('the 2024 row (dc CON — the book-true save model) DECLINES — the landed save-path lane keeps it (saveOnlyHandler blinded staging)', () => {
    const result = handleColorSpray({ fullSpell: disk2024, playerStats, campaignName: CAMPAIGN });

    expect(result).toStrictEqual({ handled: false });
  });

  it.each([
    ['another spell name (the name gate)', spells5e.find(s => s.name === 'Sleep')],
    ['nameless envelope (#1471 guard-first law)', {}],
  ])('%s declines with { handled: false } and never throws', (_label, fullSpell) => {
    expect(handleColorSpray({ fullSpell, playerStats, campaignName: CAMPAIGN })).toStrictEqual({ handled: false });
  });
});
