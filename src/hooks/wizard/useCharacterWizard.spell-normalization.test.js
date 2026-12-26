// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// PP23 / held item #25 integration pins (owner ruling SESSION 10,
// 2026-12-15) at the WIZARD ingest seams ONLY: handleWizardComplete (create)
// and handleEditWizardComplete (edit — the lane the level-up handoff rides via
// LevelUpCelebration's "Open wizard"). The pins prove the hook ROUTES every
// persisted payload through normalizeCharacterSpellList and stores its RESULT:
// drift repairs, unknown/canonical names ride byte-identical, the master list
// follows the character's rules, and a spell-less save never invents a spells
// key. Do NOT re-add here: the normalizer's fold matrix / shape classes /
// no-op law are pinned at the strongest level in
// services/character/spellNameNormalization.test.js, and the UPLOAD seam in
// hooks/management/useCharacterManagement.spell-normalization.test.js.
// Harness mirrors useCharacterWizard.test.js; this focused file owns ONLY the
// boundary-normalization wiring leg.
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
  it('create lane: the full boundary matrix in one save — drift repairs, canonical picker names and unknown names ride byte-identical (the shared-no-op law), against the character ruleset list', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({
        name: 'Test Char',
        rules: '5e',
        spells: ['fireball', '  mage   hand  ', 'FIRE BOLT', 'Mage Hand', 'Boom Dagger'],
      });
    });

    // The happy path must stay SILENT: the mocked console.error would
    // otherwise hide a swallowed save-flow error (e.g. a broken post-create
    // roster refetch) behind an otherwise-passing payload assertion.
    expect(console.error).not.toHaveBeenCalled();
    expect(loadSpells).toHaveBeenCalledWith('5e');
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      rules: '5e',
      // case + space drift → canonical; the already-canonical 'Mage Hand'
      // (what the picker always stores) and the homebrew 'Boom Dagger' pass
      // through untouched — normalization never invents or mangles a name.
      spells: ['Fireball', 'Mage Hand', 'Fire Bolt', 'Mage Hand', 'Boom Dagger'],
    });
  });

  it('create lane: the master list follows the character ruleset forwarded through the payload (2024-only name)', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({
        name: 'Test Char',
        rules: '2024',
        spells: ['aura of vitality', 'fireball'],
      });
    });

    // If the hook dropped `rules` from the payload the loader would fall back
    // to 5e and 'aura of vitality' would pass through unnormalized.
    expect(console.error).not.toHaveBeenCalled();
    expect(loadSpells).toHaveBeenCalledWith('2024');
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      rules: '2024',
      spells: ['Aura of Vitality', 'Fireball'],
    });
  });

  it('edit lane: drift an earlier upload stored repairs on the wizard re-save (the level-up handoff rides this lane), unknown names byte-identical', async () => {
    const { result } = renderWizard();

    act(() => {
      result.current.handleEditCharacter({ name: 'Old Timer', rules: '5e', level: 1, updatedAt: 42 });
    });
    await act(async () => {
      await result.current.handleEditWizardComplete({
        name: 'Old Timer',
        rules: '5e',
        level: 1,
        spells: ['fireball', 'mage   hand', 'Boom Dagger'],
      });
    });

    expect(console.error).not.toHaveBeenCalled();
    expect(loadSpells).toHaveBeenCalledWith('5e');
    // Equal levels → no level-change toll; the PUT body carries canonical
    // names, the homebrew name untouched, and the loaded updatedAt echo.
    expect(campaignService.updateCharacter).toHaveBeenCalledWith(
      'TestCampaign',
      'Old_Timer.json',
      {
        name: 'Old Timer',
        rules: '5e',
        level: 1,
        spells: ['Fireball', 'Mage Hand', 'Boom Dagger'],
        updatedAt: 42,
      },
      'Old_Timer.json',
    );
  });

  it('a spell-less wizard save passes through with ZERO loader calls (no spells key invented)', async () => {
    const { result } = renderWizard();
    stubCreateRosterRefresh({ name: 'Test Char', id: 'char-1' });

    await act(async () => {
      await result.current.handleWizardComplete({ name: 'Test Char', class: 'Wizard' });
    });

    expect(console.error).not.toHaveBeenCalled();
    expect(loadSpells).not.toHaveBeenCalled();
    expect(campaignService.createCharacter).toHaveBeenCalledWith('TestCampaign', {
      name: 'Test Char',
      class: 'Wizard',
    });
  });
});
