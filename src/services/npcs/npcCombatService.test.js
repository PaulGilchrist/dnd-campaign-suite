// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane: npcCombatService.addNPCToInitiative — sole owner of NPC-initiative assembly
// (hard gate → dup check → unarmed refusal (needs-weapon, zero-write — the host
// arms NpcUnarmedConfirmModal, backlog 2026-11-17 EG) → roll → push → sort →
// storage.set → event → log fetch → callback).
//
// Cited, never re-driven here:
//   npcStatBlockUtils.test.js owns the gate predicates AND resolveNPCHitPoints
//     parsing; this file stubs the gates and pins the WIRING only (real resolver
//     rides importActual so the join lane pins true dice-parsing bytes).
//   npcCombatService.pending-oa-drop.test.js owns the clearAllPendingOas drop law.
//   initiativeService CANON #1079 owns the PC-side rollD20 seam; rollD20 is mocked
//     here only to pin NPC-side bonus arithmetic determinism.
//   combatData #1074 owns loadCombatSummary; here it is a canned transport stub.
//   Store-faithful campaign-keyed tuple #932/#1019 pinned once below; refusal
//     zero-write censuses #1026/#1095 inline per branch.
//   Log exact payload #app mandate (the row rides a direct fetch bypassing
//     logService, so it carries its own gate-passing audit `message`);
//     coercion/zero-is-data #945/#950; it.each #903; seams never wall-clock.
//
// Consumers (components/npcs/NPCs.test.jsx, sessions/Sessions.test.jsx) mock this
// service — they cover wiring only, no behavior duplicated there.
//
// 2026-12-11 trim: dropped the attack-capable-join case (gates are mocked — same
// execution path as every default happy path); bonus table 6→4 rows (one per
// distinct parseInt outcome); folded dice-HP + image fallback into one join case;
// sort case now feeds an UNSORTED board so the ordering assertion has teeth.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { npcHasStatBlock, npcHasAttacks } from '../encounters/npcStatBlockUtils.js';
import { rollD20 } from '../dice/diceRoller.js';
import { loadCombatSummary } from '../encounters/combatData.js';
import storage from '../ui/storage.js';
import { addNPCToInitiative } from './npcCombatService.js';

vi.mock('../encounters/npcStatBlockUtils.js', async (importActual) => ({
  ...(await importActual()),
  npcHasStatBlock: vi.fn(),
  npcHasAttacks: vi.fn(),
}));

vi.mock('../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

vi.mock('../encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../ui/utils.js', () => ({
  default: { guid: vi.fn(() => 'test-guid') },
}));

const CAMPAIGN = 'testCampaign';
const LOG_URL = `/api/campaigns/${encodeURIComponent(CAMPAIGN)}/log`;

const defaultNPC = () => ({ name: 'Goblin', armorClass: 12, hitPoints: 7 });

describe('npcCombatService - addNPCToInitiative', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    npcHasStatBlock.mockReturnValue(true);
    npcHasAttacks.mockReturnValue(true);
    rollD20.mockReturnValue(15);
    loadCombatSummary.mockResolvedValue(null);
    storage.set.mockImplementation(() => Promise.resolve());
    global.fetch = vi.fn(() => Promise.resolve({ ok: true }));
    // The service must never open a native dialog (backlog 2026-11-17 EG —
    // the unarmed prompt is the host's in-app NpcUnarmedConfirmModal): the spy
    // stays armed so any window.confirm call trips the censuses.
    vi.spyOn(window, 'confirm').mockReturnValue(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses an NPC lacking AC/HP: throws, zero reads, rolls, prompts, writes, or callbacks', async () => {
    npcHasStatBlock.mockReturnValue(false);
    const callback = vi.fn();

    await expect(addNPCToInitiative(CAMPAIGN, defaultNPC(), callback)).rejects.toThrow(/needs AC and HP/);

    expect(loadCombatSummary).not.toHaveBeenCalled();
    expect(rollD20).not.toHaveBeenCalled();
    expect(window.confirm).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(callback).not.toHaveBeenCalled();
  });

  describe('unarmed refusal (host arms the in-app Add-anyway confirm)', () => {
    it('returns needs-weapon with a zero-write census — no roll, prompt, write, or callback', async () => {
      npcHasAttacks.mockReturnValue(false);
      const callback = vi.fn();

      const result = await addNPCToInitiative(CAMPAIGN, defaultNPC(), callback);

      expect(result).toBe('needs-weapon');
      expect(rollD20).not.toHaveBeenCalled();
      expect(window.confirm).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
      expect(callback).not.toHaveBeenCalled();
    });

    it('adds the attack-less NPC when the host confirms with addUnarmed — same join bytes as an armed NPC', async () => {
      npcHasAttacks.mockReturnValue(false);
      const callback = vi.fn();

      const result = await addNPCToInitiative(CAMPAIGN, defaultNPC(), callback, { addUnarmed: true });

      expect(result).toBe('added');
      expect(window.confirm).not.toHaveBeenCalled();
      expect(storage.set).toHaveBeenCalledTimes(1);
      expect(storage.set.mock.calls[0][1].creatures[0]).toEqual(
        expect.objectContaining({ name: 'Goblin', type: 'npc', initiative: '15', maxHp: 7, currentHp: 7 })
      );
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('duplicate NPC check', () => {
    it('returns already with a zero-write census and no roll or prompt when an npc of that name is in initiative', async () => {
      // Unarmed gate disarmed too: the dup check must WIN over needs-weapon.
      npcHasAttacks.mockReturnValue(false);
      loadCombatSummary.mockResolvedValue({ round: 1, creatures: [{ type: 'npc', name: 'Goblin' }] });
      const callback = vi.fn();

      const result = await addNPCToInitiative(CAMPAIGN, defaultNPC(), callback);

      expect(result).toBe('already');
      expect(callback).toHaveBeenCalledTimes(1);
      expect(rollD20).not.toHaveBeenCalled();
      expect(window.confirm).not.toHaveBeenCalled();
      expect(storage.set).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('adds an NPC whose name matches only a pc creature', async () => {
      loadCombatSummary.mockResolvedValue({ round: 1, creatures: [{ type: 'pc', name: 'Goblin' }] });

      const result = await addNPCToInitiative(CAMPAIGN, defaultNPC());

      expect(result).toBe('added');
      const saved = storage.set.mock.calls[0][1];
      expect(saved.creatures.map((c) => c.name)).toEqual(['Goblin', 'Goblin']);
      expect(saved.creatures.filter((c) => c.type === 'npc')).toHaveLength(1);
    });
  });

  // initiativeBonus coercion outcome table (rollD20 stubbed at 15) — one row per
  // distinct parseInt outcome feeding `parseInt(bonus) || 0`: positive string,
  // negative string (sign preserved), zero is data #945/#950, junk → 0.
  // undefined-absent is exercised by every other test.
  it.each([
    ['+3', '18', 3],
    ['-2', '13', -2],
    [0, '15', 0],
    ['invalid', '15', 0],
  ])('initiativeBonus %s joins as initiative %s (parsed %s)', async (bonus, initiative, parsed) => {
    await addNPCToInitiative(CAMPAIGN, { ...defaultNPC(), initiativeBonus: bonus });

    const creature = storage.set.mock.calls[0][1].creatures[0];
    expect(creature.initiative).toBe(initiative);
    expect(creature.initiativeBonus).toBe(parsed);
  });

  describe('creature record', () => {
    it('pushes an exact minimal npc creature and starts a fresh round-1 summary', async () => {
      const result = await addNPCToInitiative(CAMPAIGN, defaultNPC());

      expect(result).toBe('added');
      const saved = storage.set.mock.calls[0][1];
      expect(saved.round).toBe(1);
      expect(saved.creatures).toEqual([
        {
          name: 'Goblin',
          type: 'npc',
          monsterType: undefined,
          initiative: '15',
          targetName: null,
          ac: 12,
          resistances: [],
          immunities: [],
          concentration: null,
          imagePath: '',
          initiativeBonus: 0,
          maxHp: 7,
          currentHp: 7,
          saveBonuses: {},
        },
      ]);
    });

    it('copies rich NPC fields verbatim — string HP coerced once, imagePath wins over image', async () => {
      await addNPCToInitiative(CAMPAIGN, {
        name: 'Goblin',
        type: 'humanoid',
        armorClass: 15,
        hitPoints: '18',
        initiativeBonus: '+2',
        damageResistances: ['fire', 'cold'],
        damageImmunities: ['poison'],
        imagePath: '/images/goblin.jpg',
        image: '/stale/goblin.png',
      });

      expect(storage.set.mock.calls[0][1].creatures[0]).toEqual({
        name: 'Goblin',
        type: 'npc',
        monsterType: 'humanoid',
        initiative: '17',
        targetName: null,
        ac: 15,
        resistances: ['fire', 'cold'],
        immunities: ['poison'],
        concentration: null,
        imagePath: '/images/goblin.jpg',
        initiativeBonus: 2,
        maxHp: 18,
        currentHp: 18,
        saveBonuses: {},
      });
    });

    it('joins dice-formatted HP at its resolved total — never NaN — and falls back to image', async () => {
      await addNPCToInitiative(CAMPAIGN, { ...defaultNPC(), hitPoints: '9 (2d8)', image: '/images/goblin.png' });

      const creature = storage.set.mock.calls[0][1].creatures[0];
      expect(creature.maxHp).toBe(9);
      expect(creature.currentHp).toBe(9);
      expect(creature.imagePath).toBe('/images/goblin.png');
    });
  });

  it('preserves round and existing creatures, then sorts the whole field descending', async () => {
    // Deliberately UNSORTED board with the join landing mid-pack: a dropped sort
    // would leave Hero ahead of Orc and the order assertion fails.
    loadCombatSummary.mockResolvedValue({
      round: 5,
      creatures: [
        { type: 'pc', name: 'Hero', initiative: '15' },
        { type: 'npc', name: 'Orc', initiative: '20' },
      ],
    });
    rollD20.mockReturnValue(17);

    const result = await addNPCToInitiative(CAMPAIGN, defaultNPC());

    expect(result).toBe('added');
    const saved = storage.set.mock.calls[0][1];
    expect(saved.round).toBe(5);
    expect(saved.creatures.map((c) => c.name)).toEqual(['Orc', 'Goblin', 'Hero']);
    expect(saved.creatures[2]).toEqual({ type: 'pc', name: 'Hero', initiative: '15' });
    expect(saved.creatures[1].initiative).toBe('17');
  });

  it('persists under the campaign-keyed combatSummary tuple and dispatches initiative-rolled', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');

    await addNPCToInitiative(CAMPAIGN, defaultNPC());

    const [key, summary, campaign] = storage.set.mock.calls[0];
    expect(key).toBe('combatSummary');
    expect(campaign).toBe(CAMPAIGN);
    expect(summary.round).toBe(1);
    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'initiative-rolled' })
    );
  });

  // Exact log payload #app mandate — full-body toEqual per natural-roll row.
  // total is the raw die (bonus is carried separately by design). The row rides
  // a direct fetch (bypasses logService), so it carries its own gate-passing
  // audit `message` (bug-log-schema-gate-rejects-app-own-combat-rows).
  it.each([
    [20, true, false],
    [1, false, true],
    [14, false, false],
  ])('logs a natural %s roll with an exact payload', async (die, isNat20, isNat1) => {
    rollD20.mockReturnValue(die);

    await addNPCToInitiative(CAMPAIGN, { ...defaultNPC(), initiativeBonus: '+3' });

    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe(LOG_URL);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      type: 'roll',
      characterName: 'Goblin',
      rollType: 'initiative',
      name: 'Initiative',
      rolls: [die],
      total: die,
      bonus: 3,
      mode: 'normal',
      isNatural20: isNat20,
      isNatural1: isNat1,
      message: `Goblin rolls initiative: ${die} (+3)`,
      timestamp: expect.any(Number),
      id: 'test-guid',
    });
  });

  it('still adds and persists when the log fetch rejects', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = vi.fn(() => Promise.reject(new Error('network error')));

    await expect(addNPCToInitiative(CAMPAIGN, defaultNPC())).resolves.toBe('added');
    expect(storage.set).toHaveBeenCalledTimes(1);

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});