// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:14:46
// MA-0104 helper lane: parseBanishTransportClause unit truth-table owner (MonsterCardHelpers.js:254-257
// — guard / case-insensitive match / non-match) + Adult Gold Dragon Banish BY-name disk fixture
// (#387): the full save_effect clause wording the parser's short regex does not cover (duration
// semantics + GM-enforced reappearance register) and the disk->parser arm on that real row.
// 2026-12-27 trim: Ancient Gold leg removed — the Ancient row's disk->parser arm is pinned
// end-to-end by MonsterCardModal.banish-success-damage.test.jsx:146 (context.demiplaneTransport
// toEqual through the full modal), and both gold rows share the identical matched substring, so
// the unit parser gains no branch coverage from the Ancient row. Delegates (verified on current
// disk): Adult numerics + description clauses (MonsterCardModal.legendary-uses.test.jsx:279-280
// save-row sweep); Adult click->save-context wiring (MonsterCardModal.banish-demiplane.test.jsx:108-128);
// Ancient numerics + click wiring (banish-success-damage.test.jsx:121-148); Soul Tome "trapped"
// discrimination (MonsterCardHelpers.soul-tome-trap.test.js:29-30); dream-plane lair discrimination
// (services/encounters/monsterLairActions.test.js:393-400); failed-save te consumer behavior
// (saveProcessing.demiplane-transport.test.js — its /GM-enforced/ pin is the hardcoded grant-log
// copy, saveProcessing.js:1487, not disk prose). Unique here: the unit truth table and the Adult
// disk clause wording + arm.
import { describe, it, expect } from 'vitest';
import { parseBanishTransportClause } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const banishRow = (monsterName) => monstersData
  .find(m => m.name === monsterName)
  .legendary_actions.find(a => a.name === 'Banish');

describe('MA-0104 parseBanishTransportClause', () => {
  it('truth table: the transport clause (case-insensitive) arms the te; non-match and non-string guard return null', () => {
    expect(parseBanishTransportClause('Transported to a Harmless Demiplane until the start of the dragon’s next turn')).toEqual({ effect: 'banished_demiplane' });
    expect(parseBanishTransportClause('Target is Poisoned.')).toBeNull();
    expect(parseBanishTransportClause(null)).toBeNull();
    expect(parseBanishTransportClause(undefined)).toBeNull();
    expect(parseBanishTransportClause(42)).toBeNull();
  });

  it('disk fixture BY NAME: Adult Gold Dragon Banish save_effect carries the full clause (duration + GM-enforced reappearance register) and arms the te', () => {
    const adult = banishRow('Adult Gold Dragon');
    expect(adult.save_effect).toMatch(/transported to a harmless demiplane until the start of the dragon's next turn/i);
    expect(adult.save_effect).toMatch(/reappearance placement GM-enforced/i);
    expect(parseBanishTransportClause(adult.save_effect)).toEqual({ effect: 'banished_demiplane' });
  });
});
