// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 12:11:07
// Unit lane for cleanupAuraTargetOnDamage (aura tracking-list removal + log on damage).
// Condition removal itself lives in applyDamage.js; the applyDamage call-site
// (cleanupAvengingAngelAuras) is covered by applyDamage tests, not here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { cleanupAuraTargetOnDamage } from './avengingAngelHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';
const playerName = 'TestPaladin';

describe('avengingAngelHandler.cleanupAuraTargetOnDamage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function mockAuraTargets(targets) {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'avengingAngelAuraTargets') return targets;
      return null;
    });
  }

  describe('target present in aura list', () => {
    it('should clear the entire aura targets list and log the removal when removing the only target', async () => {
      mockAuraTargets(['Goblin']);

      await cleanupAuraTargetOnDamage(playerName, 'Goblin', campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'avengingAngelAuraTargets',
        [],
        campaignName,
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'condition',
        action: 'removed',
        characterName: 'Goblin',
        condition: 'Frightened',
        reason: 'took damage (Frightful Aura)',
      }));
    });

    it('should remove only the damaged target and preserve other aura targets', async () => {
      mockAuraTargets(['Goblin1', 'Goblin2', 'Goblin3']);

      await cleanupAuraTargetOnDamage(playerName, 'Goblin2', campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'avengingAngelAuraTargets',
        ['Goblin1', 'Goblin3'],
        campaignName,
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'condition',
        action: 'removed',
        characterName: 'Goblin2',
        condition: 'Frightened',
        reason: 'took damage (Frightful Aura)',
      }));
    });
  });

  describe('target not present in aura list', () => {
    it('should be a no-op when target is absent from the list', async () => {
      mockAuraTargets(['Goblin1', 'Goblin3']);

      await cleanupAuraTargetOnDamage(playerName, 'Goblin2', campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('aura targets key unset (|| [] guard)', () => {
    it('should be a no-op when the aura targets value is null', async () => {
      mockAuraTargets(null);

      await cleanupAuraTargetOnDamage(playerName, 'Goblin', campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('should be a no-op when the aura targets value is undefined', async () => {
      mockAuraTargets(undefined);

      await cleanupAuraTargetOnDamage(playerName, 'Goblin', campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('addEntry rejection handling', () => {
    it('should still update aura targets when addEntry rejects', async () => {
      mockAuraTargets(['Goblin']);
      addEntry.mockRejectedValue(new Error('log write failed'));

      await cleanupAuraTargetOnDamage(playerName, 'Goblin', campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'avengingAngelAuraTargets',
        [],
        campaignName,
      );
      expect(addEntry).toHaveBeenCalled();
    });
  });
});
