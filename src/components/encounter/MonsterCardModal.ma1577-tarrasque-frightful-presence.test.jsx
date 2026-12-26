// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-1577: Tarrasque "Frightful Presence" (actions row, DC 17 Wisdom, frightened).
// The FIX was pure data: the row gained structured
//   success_immunity:{effect:'frightful_presence_immunity',duration:'24_hours',duration_minutes:1440}
//   repeat_save:{condition:'frightened',save_type:'Wisdom',duration_minutes:1}
// (byte-shape of the VERIFIED live twin Adult Blue Dracolich FP row, MA-0048/0044),
// turning the prose-only EOT repeat-save + 24h immunity LIVE with zero code change,
// plus cosmetic housekeeping "ofthe tarrasque's"→"of the tarrasque's" (FP row only).
// This file owns (2026-12-11 trim): the tarrasque FP disk-row identity, the
// save_effect frightened harvest, and the typo byte-scope. The former row-driven
// arm→EOT-success/failure chain tests were REMOVED as redundant — identical
// execution paths with STRONGER pins (exact result objects + exact log wording)
// live in siblings; the service file's MA-0163 (Ancient Black DC 21 WIS) and
// MA-0147 (Adult White CHA) row-driven lanes strictly dominate the DC-17 re-runs
// (its header already logged the overlap as "report-only"):
// - service body (track/grant/turn-end, finite 10-round until:'combat' ladder,
//   14400-round until:'longRest' immunity + over-conversion tripwire, PC prompt
//   shape, NPC auto-roll incl. boundary): frightfulPresenceService.test.js
// - fork routing (repeat_save with NO effect key ⇒ FP legacy leg, not
//   repeatSaveService — the row's absence of the key is pinned by the full-row
//   toEqual below): saveProcessing.frightful-presence.test.js
// - FP row-click refusal gate: saveProcessing.ma1997-smaug-frightful-presence.test.js
// - save transport (repeatSave + successImmunity forwarded verbatim from an FP
//   actions row): MonsterCardModal.dracolich-fp.test.jsx +
//   MonsterCardModal.secondary-save-transport.test.js
// - immunity sweep/drain matrix (longRest-only, dedup, race):
//   clearExpirationEffects.frightful-presence.test.js
// - tarrasque siblings: Bite grapple MA-1573, Swallow MA-1578 (whose header
//   delegates the Swallow typo-residual byte + FP presence guard HERE).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import monstersData from '../../../public/data/monsters.json';
import { extractConditionsFromSaveEffect } from './MonsterCardHelpers.js';

const RAW = readFileSync('public/data/monsters.json', 'utf8');
const FP = monstersData.find((m) => m.index === 'tarrasque').actions.find((a) => a.name === 'Frightful Presence');

describe('MA-1577 tarrasque FP disk row', () => {
  it('full-row toEqual identity: structured success_immunity + repeat_save objects (not booleans, MA-0147), damageless DC 17 WIS frightened row, save_effect harvests frightened only, typo fixed and scoped to this row only', () => {
    // toEqual exhaustiveness also locks the row's ABSENCES: no damage_dice_primary
    // (control row), no dc_success (Smaug/Tiamat shapeless lineage), and no
    // repeat_save.effect key — the absence that routes the failed save to
    // trackFrightfulPresence instead of the generic repeatSaveService fork.
    expect(FP).toEqual({
      name: 'Frightful Presence',
      description: "Each creature of the tarrasque's choice within 120 feet of it and aware of it must succeed on a DC 17 Wisdom saving throw or become frightened for 1 minute. A creature can repeat the saving throw at the end of each of its turns, with disadvantage if the tarrasque is within line of sight, ending the effect on itself on a success. If a creature's saving throw is successful or the effect ends for it, the creature is immune to the tarrasque's Frightful Presence for the next 24 hours.",
      save_dc: 17,
      save_type: 'Wisdom',
      success_immunity: { effect: 'frightful_presence_immunity', duration: '24_hours', duration_minutes: 1440 },
      repeat_save: { condition: 'frightened', save_type: 'Wisdom', duration_minutes: 1 },
      save_effect: 'Failure: become frightened for 1 minute A creature can repeat the saving throw at the end of each of its turns with disadvantage, ending the effect on itself on a success. The creature is immune to this effect for the next 24 hours.',
    });
    expect(extractConditionsFromSaveEffect(FP.save_effect)).toEqual(['frightened']);
    // Byte-scope of the cosmetic fix: fixed bytes once file-wide, typo gone,
    // untouched Swallow-row twin typo stays put (fix scope = FP row only).
    expect(RAW.split("of the tarrasque's choice").length - 1).toBe(1);
    expect(RAW.split("ofthe tarrasque's").length - 1).toBe(0);
    expect(RAW).toContain('within 10 feet ofthe tarrasque');
  });
});
