// PP23 / held item #25 integration pins (owner ruling SESSION 10,
// 2026-12-15) at the WIZARD ingest seams: handleWizardComplete (create) and
// handleEditWizardComplete (edit — the lane the level-up handoff rides via
// LevelUpCelebration's "Open wizard"). The creation wizard is ALREADY a
// picker (WizardStepSpells stores the clicked canonical spell.name), so the
// create-lane pin doubles as the shared-no-op law: canonical names pass
// through BYTE-IDENTICAL. The edit-lane pins add the forward-looking repair:
// drift an earlier upload stored leaves on disk canonicalizes on the next
// wizard re-save. Harness mirrors useCharacterWizard.test.js; this focused
// file owns ONLY the boundary normalization leg.
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/campaign/campaignService.js', () => ({
  createCharacter: vi.fn(),
  updateCharacter: vi.fn(),
}));
vi.mock('../../services/rules/features/mageArmorService.js', () => ({
  endMageArmorOnDonning: vi.fn(async () => true),
}));
vi.mock('../../services/automation/handlers/class-other/elfishLineageHandler.js', () => ({
  stampElfishLineageRuntime: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-other/fiendishLegacyHandler.js', () => ({
  stampFiendishLegacyRuntime: vi.fn(),
  stampFiendishLegacyAbilityRuntime: vi.fn(),
}));
// The boundary normalizer's ONLY dependency: the cached master-list loader.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

import { useCharacterWizard } from './useCharacterWizard.js';
import * as campaignService from '../../services/campaign/campaignService.js';
import { loadSpells } from '../../services/ui/dataLoader.js';

// Fixture master lists mirroring the real ruleset split (Fire Bolt is 5e-only,
// Aura of Vitality is 2024-only in public/data/**).
const SPELLS_5E = [{ name: 'Fireball' }, { name: 'Fire Bolt' }, { name: 'Mage Hand' }];
const SPELLS_2024 = [{ name: 'Fireball' }, { name: 'Mage Hand' }, { name: 'Aura of Vitality' }];

const originalConsoleError = console.error;

beforeEach(() => {
  vi.clearAllMocks();
  // Cold-success defaults; the hook reads result.character / result.updatedAt.
  campaignService.createCharacter.mockResolvedValue({ character: { name: 'Test Char' } });
  campaignService.updateCharacter.mockResolvedValue({ updatedAt: 500 });
  loadSpells.mockImplementation(async (version) => (version === '2024' ? SPELLS_2024 : SPELLS_5E));
  global.fetch = vi.fn();
  console.error = vi.fn();
});

afterEach(() => {
  console.error = originalConsoleError;
});

function renderWizard(campaignName = 'TestCampaign') {
  const setCharacters = vi.fn();
  const setActiveCharacter = vi.fn();
  const { result } = renderHook(() => useCharacterWizard(campaignName));
  act(() => {
    result.current.setCharacterCallbacks({ setCharacters, setActiveCharacter });
  });
  return { result, setCharacters, setActiveCharacter };
}

// The post-create roster refresh is hook-owned inline fetching (not the
// service): the list GET answers the file names, the per-file GET the row.
function stubCreateRosterRefresh(character) {
  global.fetch
    .mockResolvedValueOnce({ ok: true, json: async () => ({ files: [`${character.name}.json`] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => character });
}

describe('useCharacterWizard — spell-name boundary normalization (PP23/#25)', () => {
  it('create lane: drifted spell names normalize against the character ruleset list before the service call', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({
        name: 'Test Char',
        rules: '5e',
        spells: ['fireball', '  mage   hand  ', 'FIRE BOLT', 'Boom Dagger'],
      });
    });

    expect(loadSpells).toHaveBeenCalledWith('5e');
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      rules: '5e',
      spells: ['Fireball', 'Mage Hand', 'Fire Bolt', 'Boom Dagger'],
    });
  });

  it('create lane: canonical picker names pass through BYTE-IDENTICAL — the wizard is already safe (shared-no-op law)', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });
    const canonical = ['Fireball', 'Mage Hand'];

    await act(async () => {
      await result.current.handleWizardComplete({ name: 'Test Char', rules: '5e', spells: canonical });
    });

    const payload = campaignService.createCharacter.mock.calls[0][1];
    expect(payload.spells).toEqual(canonical);
    canonical.forEach((name, i) => expect(payload.spells[i]).toBe(name));
  });

  it('create lane: the master list follows the character ruleset (2024)', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({
        name: 'Test Char',
        rules: '2024',
        spells: ['aura of vitality', 'fireball'],
      });
    });

    expect(loadSpells).toHaveBeenCalledWith('2024');
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      rules: '2024',
      spells: ['Aura of Vitality', 'Fireball'],
    });
  });

  it('edit lane: drift an earlier upload stored repairs on the wizard re-save (the level-up handoff rides this lane)', async () => {
    const { result } = renderWizard();

    act(() => {
      result.current.handleEditCharacter({ name: 'Old Timer', rules: '5e', level: 1, updatedAt: 42 });
    });
    await act(async () => {
      await result.current.handleEditWizardComplete({
        name: 'Old Timer',
        rules: '5e',
        level: 1,
        spells: ['fireball', 'mage   hand'],
      });
    });

    expect(loadSpells).toHaveBeenCalledWith('5e');
    // Equal levels → no level-change toll; the PUT body carries canonical names.
    expect(campaignService.updateCharacter).toHaveBeenCalledWith(
      'TestCampaign',
      'Old_Timer.json',
      {
        name: 'Old Timer',
        rules: '5e',
        level: 1,
        spells: ['Fireball', 'Mage Hand'],
        updatedAt: 42,
      },
      'Old_Timer.json',
    );
  });

  it('edit lane: canonical names pass through BYTE-IDENTICAL (picker law on the edit lane too)', async () => {
    const { result } = renderWizard();
    const canonical = ['Fireball', 'Mage Hand'];

    act(() => {
      result.current.handleEditCharacter({ name: 'Old Timer', rules: '5e', updatedAt: 42 });
    });
    await act(async () => {
      await result.current.handleEditWizardComplete({ name: 'Old Timer', rules: '5e', spells: canonical });
    });

    const payload = campaignService.updateCharacter.mock.calls[0][2];
    expect(payload.spells).toEqual(canonical);
    canonical.forEach((name, i) => expect(payload.spells[i]).toBe(name));
  });

  it('a spell-less wizard save passes through with ZERO loader calls (no spells key invented)', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({ name: 'Test Char', class: 'Wizard' });
    });

    expect(loadSpells).not.toHaveBeenCalled();
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      class: 'Wizard',
    });
  });
});