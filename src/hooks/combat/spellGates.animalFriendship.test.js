// @maintained-by-ai 2026-10-15: 2026-10-14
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

// Data authority: 2024 Essentials row (the only spells.json carrying the
// upcast_at_slot_level ladder for Animal Friendship; 5e row has none —
// covered by the missing-data fallback test below).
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

describe('SP-002 gateAnimalFriendship — beast-only picker + upcast maxTargets threading', () => {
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

  it.each([2, 3, 9])('lv%d upcast threads the RAW +1/slot ladder (extractMaxTargets)', async (lv) => {
    const { handled, pending } = await gate({ ...AF, isUpcast: true, upcastLevel: lv });

    expect(handled).toBe(true);
    expect(pending.maxTargets).toBe(lv);
  });

  it('excludes non-beast monsters from the picker', async () => {
    getMonsterData.mockImplementation(async (name) =>
      name === 'Wolf 1' ? { type: 'beast' } : { type: 'humanoid' });

    const { pending } = await gate({ ...AF });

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

  it('the refusal row is written even without the popup sink (denial never depends on the UI)', async () => {
    getMonsterData.mockResolvedValue({ type: 'humanoid' });

    const cfSetPending = vi.fn();
    const handled = await tryGateSpell('Animal Friendship', CAMPAIGN, cfSetPending, {
      spell: { ...AF },
      metaCtx: {},
      playerStats: { name: 'Wild_Sage_Druid' },
      characters: [],
      isSorcerer: false,
    });

    expect(handled).toBe(true);
    expect(cfSetPending).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  it('refuses honestly when the only beast is a corpse (nothing living to charm)', async () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'Wild_Sage_Druid', type: 'player' },
        { name: 'Wolf', type: 'npc', currentHp: 0, maxHp: 11 },
      ],
    });

    const { handled, cfSetPending, setPopupHtml } = await gate({ ...AF });

    expect(handled).toBe(true);
    expect(cfSetPending).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      automationType: 'animal_friendship_refused',
      reason: 'no_beast',
    }));
  });

  // Regression: bug-animal-friendship-charms-defeated-corpse — resolveBeasts
  // had NO death filter, so a 0-HP wolf corpse stayed ENABLED in the picker
  // and the full charm chain (condition/clock/tracking key/log rows) landed
  // on the .creature-defeated card.
  it('excludes defeated beasts (0 HP = canonical isCreatureDead) from the picker', async () => {
    getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'Wild_Sage_Druid', type: 'player' },
        { name: 'Wolf', type: 'npc', currentHp: 0, maxHp: 11 },
        { name: 'Hawk', type: 'npc', currentHp: 5, maxHp: 5 },
      ],
    });

    const { handled, pending } = await gate({ ...AF });

    expect(handled).toBe(true);
    expect(pending.creatureTargets).toEqual(['Hawk']);
  });

  it('falls back to a cap of 1 when upcast data is missing (5e data row shape)', async () => {
    const { pending } = await gate({ name: 'Animal Friendship', level: 1, range: '30 feet', casting_time: 'Action' });

    expect(pending.maxTargets).toBe(1);
  });
});
