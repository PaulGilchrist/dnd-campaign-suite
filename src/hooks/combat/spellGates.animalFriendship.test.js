// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Deep lane for the Animal Friendship gate (spellGates.js gateAnimalFriendship) —
// useSpellMetamagicFlow.gate.test.js explicitly delegates it here (async gates
// sit outside its synchronous registry-breadth table). Scope boundary: the
// generic extractMaxTargets "N targets" parsing + defensive branches are owned
// by useSpellMetamagicFlow.upcast.test.js (Charm Monster / Banishment); the
// paid-slot threading and the 2024-row data-drift guard are owned by
// useSimpleSpellHandlers.animalFriendship.test.js; the downstream handler and
// its death-gate belt are owned by animalFriendshipHandler.test.js. This file
// pins ONLY the gate's own behavior: who the picker admits, the cap threading,
// and the honest refusal face.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells2024 from '../../../public/data/2024/spells.json';

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { tryGateSpell } from './spellGates.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';

// Data authority: the 2024 Essentials row is the only spells.json carrying the
// upcast_at_slot_level ladder for Animal Friendship (verified: the 5e row has
// none — the no-ladder cap-fallback row below pins that shape).
const AF = spells2024.find(s => s.name === 'Animal Friendship');

function makeCs() {
  return {
    creatures: [
      { name: 'Wild_Sage_Druid', type: 'player' },
      { name: 'Wolf 1', type: 'npc' },
      { name: 'Wolf 2', type: 'npc' },
    ],
  };
}

async function gate(spell) {
  const cfSetPending = vi.fn();
  const setPopupHtml = vi.fn();
  const handled = await tryGateSpell('Animal Friendship', CAMPAIGN, cfSetPending, {
    spell,
    metaCtx: {},
    playerStats: { name: 'Wild_Sage_Druid' },
    characters: [],
    isSorcerer: false,
    setPopupHtml,
  });
  return { handled, pending: cfSetPending.mock.calls[0]?.[1], cfSetPending, setPopupHtml };
}

describe('SP-002 gateAnimalFriendship — beast-only picker, upcast cap threading, honest refusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatSummary.mockReturnValue(makeCs());
    getMonsterData.mockResolvedValue({ type: 'beast' });
  });

  it('base lv1 offers beasts only (caster excluded) capped at 1, 30 ft', async () => {
    const { handled, pending } = await gate({ ...AF });

    expect(handled).toBe(true);
    expect(pending.creatureTargets).toEqual(['Wolf 1', 'Wolf 2']);
    expect(pending.maxTargets).toBe(1);
    expect(pending.range).toBe('30 feet');
    expect(pending.rangeFt).toBe(30);
    // arm-path control: a live beast arms the picker and writes NO refusal row
    expect(addEntry).not.toHaveBeenCalled();
  });

  // The gate wires extractMaxTargets(spell) into the picker cap with a `|| 1`
  // fallback. The ladder parsing itself is owned by the upcast lane; only this
  // gate's threading is pinned here.
  it.each([
    { label: 'lv2 upcast threads the RAW +1/slot ladder', spell: { ...AF, isUpcast: true, upcastLevel: 2 }, expected: 2 },
    { label: 'a row with no ladder (5e shape) falls back to a cap of 1', spell: { name: 'Animal Friendship', level: 1, range: '30 feet', casting_time: 'Action' }, expected: 1 },
  ])('$label', async ({ spell, expected }) => {
    const { handled, pending } = await gate(spell);

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(expected);
  });

  // One mixed board through the single resolveBeasts loop: a living Beast is
  // admitted; a humanoid is skipped by the type check; a 0-HP corpse Beast is
  // skipped by the death gate (canonical isCreatureDead monster model) BEFORE
  // any type lookup. Regression: bug-animal-friendship-charms-defeated-corpse —
  // without the death filter a corpse stayed enabled in the picker and the full
  // charm chain landed on the .creature-defeated card.
  it('picker admits only living Beasts — humanoids and 0-HP corpses are skipped', async () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'Wild_Sage_Druid', type: 'player' },
        { name: 'Wolf 1', type: 'npc' },
        { name: 'Wolf 2', type: 'npc' },
        { name: 'Wolf 3', type: 'npc', currentHp: 0, maxHp: 11 },
      ],
    });
    // Wolf 3 also resolves as a beast: if the death filter regressed, the
    // corpse would enter the picker and this test would fail.
    getMonsterData.mockImplementation(async (name) =>
      name === 'Wolf 2' ? { type: 'humanoid' } : { type: 'beast' });

    const { handled, pending } = await gate({ ...AF });

    expect(handled).toBe(true);
    expect(pending.creatureTargets).toEqual(['Wolf 1']);
  });

  // Regression: bug-animal-friendship-no-beast-cast-silent-noop — the async
  // gate's Promise was truthy at gateMetamagic, so the resolved-false face
  // silently swallowed the cast (no popup, no row, zero feedback). The clean
  // denial now mirrors gateRevivify's zero-corpse face: handled=true (the
  // gesture never dangles), verbatim refusal popup, exactly ONE
  // animal_friendship_refused row, and the picker never opens (zero spend).
  it('refuses a zero-beast cast honestly: popup naming the blocker + one animal_friendship_refused row, zero spend', async () => {
    getMonsterData.mockResolvedValue({ type: 'humanoid' });

    const { handled, cfSetPending, setPopupHtml } = await gate({ ...AF });

    expect(handled).toBe(true);
    expect(cfSetPending).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: 'Animal Friendship',
      automationType: 'animalFriendship',
      description: 'No Beast targets available for Animal Friendship. The spell needs a living Beast on the board. No spell slot was expended.',
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(entry).toEqual({
      type: 'automation',
      automationType: 'animal_friendship_refused',
      reason: 'no_beast',
      characterName: 'Wild_Sage_Druid',
      abilityName: 'Animal Friendship',
      spellName: 'Animal Friendship',
      description: 'Animal Friendship refused: no Beast targets are available. Nothing spent.',
      timestamp: expect.any(Number),
    });
  });
});