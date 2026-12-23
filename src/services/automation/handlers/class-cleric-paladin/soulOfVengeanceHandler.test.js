// @maintained-by-ai 2026-10-15
// Deterministic unit tests for the Soul of Vengeance reaction handler.
// All side-effecting dependencies (runtime store, log service, attack lookup)
// are mocked, so this suite pins the handler's input→output contract
// (guard popups, attack selection, attack_roll payload, ability_use logging)
// and needs no churn as the rest of the app evolves.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './soulOfVengeanceHandler.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { findLastAttack } from '../../common/damageRollback.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/damageRollback.js', () => ({
  findLastAttack: vi.fn(),
}));

const campaignName = 'test-campaign';

function makeAction(overrides = {}) {
  return {
    name: 'Soul of Vengeance',
    automation: { type: 'soul_of_vengeance', trigger: 'after_vow_of_enmity_target_attacks', ...overrides.automation },
    ...overrides,
  };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    attacks: [
      { name: 'Longsword', type: 'Action', range: 5, hitBonus: 6, damage: '1d8+3', damageType: 'Slashing' },
    ],
    ...overrides,
  };
}

// The handler only reads 'vowOfEnmityTarget' from the runtime store.
function setActiveVowTarget(vowTarget) {
  getRuntimeValue.mockImplementation((_name, key) =>
    key === 'vowOfEnmityTarget' ? vowTarget : null
  );
}

function setupLastAttack(attackerName) {
  findLastAttack.mockResolvedValue({
    attackEvent: {
      // #803 rollType gate (ruling 2026-12-19 :1119): Soul of Vengeance is an
      // attack-only lane, so the canonical trigger fixture is an attack record.
      rollType: 'attack',
      attackerName,
      targetName: 'Ally',
      d20: 15,
      bonus: 6,
      total: 21,
      targetAc: 14,
      hit: true,
      isCrit: false,
      damageType: 'Slashing',
      damageFormula: '1d8+3',
      attackName: 'Longsword',
    },
    attackerName,
    targetName: 'Ally',
    primaryDamage: 7,
    secondaryDamage: 0,
    totalDamage: 7,
    damageTypes: ['Slashing'],
  });
}

describe('soulOfVengeanceHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActiveVowTarget(null);
    findLastAttack.mockResolvedValue({
      attackEvent: null,
      attackerName: null,
      targetName: null,
      primaryDamage: 0,
      secondaryDamage: 0,
      totalDamage: 0,
      damageTypes: [],
    });
  });

  describe('guard popups', () => {
    it('should return popup when Vow of Enmity target is not set', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(result.payload.name).toBe('Soul of Vengeance');
      expect(result.payload.automationType).toBe('soul_of_vengeance');
      expect(result.payload.description).toContain('Vow of Enmity is not active');
      // S256 (Class D refusal-row family): 'vow_not_active' MINTED (the
      // X_not_active naming twin — tempTeleportHandler.js:112 illusion_not_active);
      // exact row before the unchanged popup, nothing spent (the counterattack
      // dispatch + ability_use are downstream of the gate).
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'soul_of_vengeance_refused',
        reason: 'vow_not_active',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: 'Soul of Vengeance refused: soul of Vengeance — Vow of Enmity is not active. Nothing spent.',
        timestamp: expect.any(Number),
      });
    });

    it('should return popup when no recent attack was found', async () => {
      setActiveVowTarget('Orc');
      // findLastAttack resolves with no attack event (beforeEach default)

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No recent attack found');
      // S253 (Class D refusal-row family): the W13=A refusal row rides the
      // popup — exact token/why/stamps; nothing spent (the counterattack
      // dispatch + ability_use are downstream of the gate).
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'soul_of_vengeance_refused',
        reason: 'no_recent_attack',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: 'Soul of Vengeance refused: soul of Vengeance — No recent attack found. This reaction must be used when a creature under Vow of Enmity makes an attack. Nothing spent.',
        timestamp: expect.any(Number),
      });
    });

    it.each([
      { label: 'save record', rollType: 'save' },
      { label: 'spell-save record', rollType: 'spell-save' },
      { label: 'record with no rollType (fail-closed)', rollType: undefined },
    ])('should refuse a $label from the Vow target — #803 rollType gate (ruling 2026-12-19 :1119)', async ({ rollType }) => {
      setActiveVowTarget('Orc');
      // The save lane stamps attackerName (saveProcessing stampPlayerSaveLastAttack),
      // so WITHOUT the rollType gate a save/spell record whose attackerName is the
      // Vow target would wrongly fire the counterattack. The gate refuses it.
      findLastAttack.mockResolvedValue({
        attackEvent: { rollType, attackerName: 'Orc', targetName: 'Ally', saveResult: 'failure' },
        attackerName: 'Orc',
        targetName: 'Ally',
        totalDamage: 0,
        damageTypes: [],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      // Exact refusal face: the "No recent attack found" popup — NOT an attack_roll.
      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No recent attack found');
      // S253: the compound gate (missing record / #803 non-attack stamp) shares
      // the one refusal face → the same W13=A row on every face.
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'soul_of_vengeance_refused',
        reason: 'no_recent_attack',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: 'Soul of Vengeance refused: soul of Vengeance — No recent attack found. This reaction must be used when a creature under Vow of Enmity makes an attack. Nothing spent.',
        timestamp: expect.any(Number),
      });
      // No counterattack logged (ability_use is the success path only).
      expect(addEntry).not.toHaveBeenCalledWith(campaignName, expect.objectContaining({ type: 'ability_use' }));
    });

    it('should return popup naming both parties when last attacker is not the Vow target', async () => {
      setActiveVowTarget('Orc');
      setupLastAttack('Goblin');

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Goblin');
      expect(result.payload.description).toContain('Orc');
      expect(result.payload.description).toContain('last attacker');
      // S256: 'attacker_not_vow_target' MINTED ('not_your_attack' would
      // misdescribe — the attacker may BE the holder; the blocker is attacker
      // ≠ the Vow target). Exact row before the unchanged popup.
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'soul_of_vengeance_refused',
        reason: 'attacker_not_vow_target',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: 'Soul of Vengeance refused: soul of Vengeance — The last attacker (Goblin) is not your Vow of Enmity target (Orc). Nothing spent.',
        timestamp: expect.any(Number),
      });
    });

    it('should return popup when no attacks are available', async () => {
      setActiveVowTarget('Orc');
      setupLastAttack('Orc');
      const stats = makePlayerStats({ attacks: [] });

      const result = await handle(makeAction(), stats, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('No melee attack available');
      // S256: 'no_melee_attack_available' REUSED (reactionDamageHandler.js:1151
      // fleet twin). Exact row before the unchanged popup; the counterattack
      // dispatch + ability_use never run (nothing spent).
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'automation',
        automationType: 'soul_of_vengeance_refused',
        reason: 'no_melee_attack_available',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: 'Soul of Vengeance refused: soul of Vengeance: No melee attack available for the counterattack. Nothing spent.',
        timestamp: expect.any(Number),
      });
    });
  });

  describe('attack selection', () => {
    it.each([
      {
        name: 'prefers melee over ranged',
        attacks: [
          { name: 'Crossbow', type: 'Action', range: 10, hitBonus: 6, damage: '1d8+3', damageType: 'Piercing' },
          { name: 'Longsword', type: 'Action', range: 5, hitBonus: 6, damage: '1d8+3', damageType: 'Slashing' },
        ],
        expectedAttack: 'Longsword',
      },
      {
        name: 'falls back to ranged when no melee available',
        attacks: [
          { name: 'Crossbow', type: 'Action', range: 10, hitBonus: 6, damage: '1d8+3', damageType: 'Piercing' },
        ],
        expectedAttack: 'Crossbow',
      },
    ])('should $name', async ({ attacks, expectedAttack }) => {
      setActiveVowTarget('Orc');
      setupLastAttack('Orc');
      const stats = makePlayerStats({ attacks });

      const result = await handle(makeAction(), stats, campaignName);

      expect(result.type).toBe('attack_roll');
      expect(result.payload.attack.name).toBe(expectedAttack);
    });
  });

  describe('successful counterattack', () => {
    it('should return attack_roll against the Vow target and log ability_use', async () => {
      setActiveVowTarget('Orc');
      setupLastAttack('Orc');

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('attack_roll');
      expect(result.payload.attack).toEqual(
        expect.objectContaining({
          name: 'Longsword',
          type: 'Action',
          range: 5,
          hitBonus: 6,
          damage: '1d8+3',
          damageType: 'Slashing',
        }),
      );
      expect(result.payload.targetName).toBe('Orc');
      expect(result.payload.sourceName).toBe('Soul of Vengeance');
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Soul of Vengeance',
        description: expect.stringContaining('Soul of Vengeance'),
        targetName: 'Orc',
      }));
    });

    it('should derive sourceName from the custom action name', async () => {
      setActiveVowTarget('Orc');
      setupLastAttack('Orc');

      const result = await handle(makeAction({ name: 'My Soul of Vengeance' }), makePlayerStats(), campaignName);

      expect(result.type).toBe('attack_roll');
      expect(result.payload.sourceName).toBe('My Soul of Vengeance');
    });
  });
});
