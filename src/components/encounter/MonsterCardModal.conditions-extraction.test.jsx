// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:20:13
// Conditions-extraction lane: extractConditionsFromSaveEffect (MonsterCardHelpers.js).
// This file is the declared owner of the canonical CONDITIONS word-list content —
// monsterLairActions.test.js "no-condition-prose census" delegates to it ("word-list
// unit owner: conditions-extraction.test.jsx"). Sole owner of the 'stunned' extraction
// and of the word-boundary negatives.
//
// Coverage map (describe-name pointers; line cites rot — batch #435 anti-rot):
// - Per-word positive extraction on REAL save_effect prose (per-ticket lanes):
//   prone → monsterRecharge.ma1970-quetzalcoatl-hurricane-breath +
//     saveProcessing.ma2021-thunderbird-wing-clap;
//   restrained → saveProcessing.ma1639-vampire-bite-recover +
//     monsterGrabSave.ma1931-king-kong-grab + saveProcessing.ma1665-vine-blight +
//     monsterRecharge.ma2059-ymir-glacier-wave;
//   blinded → saveProcessing.ma2078-zmey-dust-storm + shambling-mound-engulf-dc-success
//     + MonsterCardModal.legendary-uses-kraken;
//   deafened → monsterLegendaryUses.ma1982-scylla-shriek-save-effect;
//   frightened → saveProcessing.ma1392-vengeful-glare-frightened-only (save_effect
//     ['frightened'] vs description ['cursed','frightened','paralyzed'] exclusivity) +
//     saveProcessing.ma2026-tiamat-frightful-presence +
//     monsterRecharge.ma1932-king-kong-thunder-roar;
//   grappled → monsterGrabSave.ma1931-king-kong-grab + ma1639-vampire-bite-recover;
//   incapacitated → sphinx-of-lore-mind-rending-roar-dc-success + ma1639;
//   paralyzed → roarService.ma1502-sphinx-of-valor (stage-2 census sweep) +
//     MonsterCardModal.legendary-uses-ancient-silver (chill row);
//   petrified → MonsterCardModal.logic.test.jsx "passes saveConditions parsed from
//     save_effect to rollAttack" + gorgon-breath "fresh press arms the cone picker"
//     (capitalized Restrained/Petrified prose = case-insensitivity owner);
//   poisoned → monsterRecharge.ma1916-godzilla-atomic-breath + kraken +
//     MonsterCardModal.logic.test.jsx (Stinking Cloud chip seam);
//   charmed → MonsterAction.ma1546-succubus-charm-save-effect (onSaveRoll ['charmed']);
//   cursed → sphinx-of-secrets-curse-of-the-riddle-dc-success;
//   unconscious → MonsterCardModal.sleep-breath ARMED_RIDERS_INERT truth table (real
//     ladder prose → picker saveConditions ['incapacitated','unconscious']; the old
//     monsterRecharge.ma1940-ladon leg was purged — see that file's header).
// - Multi-condition harvest: ma1578-tarrasque-swallow buildSaveOptions
//   ['blinded','prone','restrained'] + ma1639 triple + monsterLairActions
//   "no-condition-prose census" (whole-DB sweep → [] on condition-free prose).
// - Absent/undefined save_effect guard → []: saveProcessing.ma2072-ziz-sky-screech.
// - Modal chip → rollSavingThrow ctx saveConditions seam: MonsterCardModal.logic.test.jsx
//   (non-empty ['poisoned']) + ma1863-behemoth-trumpet (empty []).
//
// This-pass trims: dropped the vacuous 'petrifying' boundary leg — 'petrified' is not
// a substring of 'petrifying', so it passed even under a broken substring matcher, and
// no monsters.json save_effect contains 'petrifying'; the blindedness/unconsciousness
// legs catch every looser-match class it could. MA-0501 petrifying-bite pins live in
// the petrify service lanes (extraction ≠ ladder behavior). Converted all stale
// line-number sibling cites to describe-name pointers (verified drift: ma1392
// :119→:120, logic :265→:275, behemoth-trumpet :206-213→:145, roarService :87→:138,
// silver :189→:182, sphinx-curse :43→:46, ladon :46→leg purged).

import { describe, it, expect } from 'vitest';
import { extractConditionsFromSaveEffect } from './MonsterCardHelpers.js';

describe('extractConditionsFromSaveEffect', () => {
  it('extracts every canonical condition word (census of Helpers CONDITIONS list)', () => {
    const CANONICAL = ['blinded', 'charmed', 'cursed', 'deafened', 'frightened', 'grappled',
      'incapacitated', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];
    for (const word of CANONICAL) {
      expect(extractConditionsFromSaveEffect(`the target is ${word}`)).toEqual([word]);
    }
  });

  it('does not match condition words as substrings of larger words', () => {
    expect(extractConditionsFromSaveEffect('the target suffers from blindedness')).toEqual([]);
    expect(extractConditionsFromSaveEffect('the target falls into unconsciousness')).toEqual([]);
  });
});