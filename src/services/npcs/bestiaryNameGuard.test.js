// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:14:08
// Pure-lane pins for the client bestiary-name gate service: the predicate
// mirrors server/routes/npcs.js `isBestiaryMonsterName` semantics EXACTLY
// (trim + lowercase, exact match against the monsters.json name-set), the
// hint copy is byte-identical to the server's `bestiaryNameError()` (the PUT
// lane quotes the name it trims at npcs.js, matching this module's trim),
// the name-set is fetched ONCE via the cached dataLoader, and a failed load
// fails OPEN (null set → gate inert → server 400 stays the backstop).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLoadMonsters = vi.fn();
vi.mock('../ui/dataLoader.js', () => ({
  loadMonsters: (...args) => mockLoadMonsters(...args),
}));

// Fresh module instance per test: the memoized name-set promise is
// module-level by design (fetch once app-wide).
let guard;
beforeEach(async () => {
  vi.resetModules();
  mockLoadMonsters.mockReset();
  guard = await import('./bestiaryNameGuard.js');
});

describe('bestiaryNameGuard — server-guard mirror', () => {
  it.each([
    ['bare array', [{ name: 'Goblin' }, { name: 'Ogre' }, { nope: 1 }], ['goblin', 'ogre']],
    ['{ monsters: [...] } wrapper', { monsters: [{ name: 'Goblin' }] }, ['goblin']],
  ])('builds the lower-cased name-set from the %s shape, once (module memo)', async (_label, monstersData, expectedNames) => {
    mockLoadMonsters.mockResolvedValue(monstersData);
    const first = await guard.loadBestiaryMonsterNames();
    const second = await guard.loadBestiaryMonsterNames();

    expect(mockLoadMonsters).toHaveBeenCalledTimes(1); // fetched ONCE (module memo)
    expect(second).toBe(first); // same memoized result
    expect([...second].sort()).toEqual(expectedNames); // lower-cased; nameless rows dropped
  });

  it('predicate mirrors the server: trim + case-fold, exact match only, inert while unset', async () => {
    const nameSet = new Set(['goblin']);
    expect(guard.isBestiaryMonsterName('Goblin', nameSet)).toBe(true);
    expect(guard.isBestiaryMonsterName('  GOBLIN  ', nameSet)).toBe(true); // PUT-lane trim
    expect(guard.isBestiaryMonsterName('Goblins', nameSet)).toBe(false); // never substring
    expect(guard.isBestiaryMonsterName('', nameSet)).toBe(false);
    expect(guard.isBestiaryMonsterName('Goblin', null)).toBe(false); // loading/failed
  });

  it('fails OPEN when the data cannot load — null set, gate inert', async () => {
    mockLoadMonsters.mockRejectedValue(new Error('monsters.json unavailable'));
    const nameSet = await guard.loadBestiaryMonsterNames();
    expect(nameSet).toBeNull();
    expect(guard.isBestiaryMonsterName('Goblin', nameSet)).toBe(false);
  });

  it('hint copy is byte-identical to the server bestiaryNameError() (no invented vocabulary)', () => {
    // Pinned verbatim from server/routes/npcs.js `bestiaryNameError` — change BOTH lanes together.
    expect(guard.bestiaryNameError('Goblin')).toBe(
      '"Goblin" is a published monster — monsters join through the Encounter Builder ' +
      'with their real stat block. NPCs are for custom characters with their own name.'
    );
    // The server PUT lane quotes the TRIMMED name (it trims before calling).
    expect(guard.bestiaryNameError('  goblin ')).toBe(guard.bestiaryNameError('goblin'));
  });
});