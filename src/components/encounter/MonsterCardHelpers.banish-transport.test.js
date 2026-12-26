// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-18
// MA-0104 helper lane: parseBanishTransportClause truth-table owner (MonsterCardHelpers.js:254-257
// — guard / case-insensitive match / non-match) + BY-name disk fixture arming (#387) for the
// Adult + Ancient Gold Dragon Banish rows. 2026-12-11 drift fix-up + trim: owner prose-hygiene
// commits 904314a00/c8e8ee73c stripped TE tokens and engine vocabulary from rendered monster
// prose, retiring the stale /banished_demiplane te granted/ description pin — the te grant is
// derived by the parser from the save_effect clause independently of any prose token
// (MonsterCardHelpers.js:256), pinned below on both real disk rows; no code ever read the token.
// Trimmed as owned elsewhere: Adult numerics + Adult description clauses (legendary-uses.test.jsx
// :224-225 parameterized save-row sweep — its current red is the Adult Red row, Gold passes);
// Ancient numerics (banish-success-damage.test.jsx:123-127); click->save-context wiring
// (banish-demiplane.test.jsx:121 / banish-success-damage.test.jsx:145, consumer
// MonsterCardModal.jsx:2206); Soul Tome "trapped" discrimination (soul-tome-trap.test.js:29);
// dream-plane lair discrimination (monsterLairActions.test.js 'dream-plane join' test); failed-save te consumer
// behavior (saveProcessing.demiplane-transport.test.js — its /GM-enforced/ pin is the
// hardcoded grant-log copy, saveProcessing.js:1355, not disk prose). Unique here: the unit
// truth table, the disk clause wording the parser's short regex does not cover (duration
// semantics + GM-enforced reappearance register), and disk->parser arming on both gold rows.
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

  it('disk fixtures BY NAME: Adult Gold Dragon Banish save_effect carries the full clause (duration + GM-enforced reappearance register) and arms the te; Ancient Gold Dragon Banish arms the te', () => {
    const adult = banishRow('Adult Gold Dragon');
    expect(adult.save_effect).toMatch(/transported to a harmless demiplane until the start of the dragon's next turn/i);
    expect(adult.save_effect).toMatch(/reappearance placement GM-enforced/i);
    expect(parseBanishTransportClause(adult.save_effect)).toEqual({ effect: 'banished_demiplane' });

    const ancient = banishRow('Ancient Gold Dragon');
    expect(parseBanishTransportClause(ancient.save_effect)).toEqual({ effect: 'banished_demiplane' });
  });
});
