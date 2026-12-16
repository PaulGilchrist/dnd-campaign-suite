// PP23 / held item #25 integration pin (owner ruling SESSION 10,
// 2026-12-15) at the UPLOAD ingest seam: a drifted-name character JSON
// entered through the sheet's Upload lane stores CANONICAL spell names —
// the PUT/POST body carries the canonical spelling against the character's
// OWN ruleset master list, unknown/homebrew names byte-identical, and a
// spell-less upload never touches the loader (the guard the pre-fix
// fixtures ride on). Harness mirrors useCharacterManagement.test.js (the
// file-upload contract home); this focused file owns ONLY the boundary
// normalization leg of handleUploadChange.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useCharacterManagement from './useCharacterManagement.js';

vi.mock('lodash/cloneDeep', () => {
  const cloneDeep = vi.fn((val) => JSON.parse(JSON.stringify(val)));
  return { default: cloneDeep };
});

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

vi.mock('../../services/ui/utils.js', () => {
  const getName = vi.fn((n) => (typeof n === 'string' ? n : 'Unknown'));
  return { default: { getName } };
});

vi.mock('../../services/campaign/campaignService.js', () => ({
  deleteCharacter: vi.fn().mockResolvedValue(undefined),
  createCharacter: vi.fn(async (_campaign, characterData) => ({ character: JSON.parse(JSON.stringify(characterData)) })),
  updateCharacter: vi.fn(async () => ({ updatedAt: 999 })),
}));

// The boundary normalizer's ONLY dependency: the cached master-list loader.
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

import { loadSpells } from '../../services/ui/dataLoader.js';

// Fixture master lists mirroring the real ruleset split (Fire Bolt is 5e-only,
// Aura of Vitality is 2024-only in public/data/**).
const SPELLS_5E = [{ name: 'Fireball' }, { name: 'Fire Bolt' }, { name: 'Mage Hand' }];
const SPELLS_2024 = [{ name: 'Fireball' }, { name: 'Mage Hand' }, { name: 'Aura of Vitality' }];

function createMockFile(name, content) {
  return new File([content], name, { type: 'application/json' });
}

function createMockEvent(files) {
  return { target: { files } };
}

class MockFileReader {
  onload = null;
  onerror = null;

  readAsText(file) {
    file.text().then((content) => {
      if (this.onload) {
        this.onload({ target: { result: content } });
      }
    });
  }
}

// Stubbed roster-GET lane (the create-lane full disk refresh): the list GET
// answers the file names, each per-file GET echoes the roster row.
function stubRosterFetch(roster) {
  const fetchMock = vi.fn(async (url) => ({
    json: async () => {
      if (url === '/api/campaigns/test-campaign') {
        return { files: roster.map(c => `${c.name}.json`) };
      }
      return roster.find(c => url === `/api/campaigns/test-campaign/${encodeURIComponent(`${c.name}.json`)}`);
    },
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('useCharacterManagement — spell-name boundary normalization (PP23/#25)', () => {
  beforeEach(() => {
    vi.stubGlobal('FileReader', MockFileReader);
    vi.clearAllMocks();
    loadSpells.mockImplementation(async (version) => (version === '2024' ? SPELLS_2024 : SPELLS_5E));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('an existing-name upload with drifted spell names stores CANONICAL names (PUT body) against the character ruleset list', async () => {
    const { updateCharacter, createCharacter } = await import('../../services/campaign/campaignService.js');
    const existing = [{ name: 'Pippin', level: 5, updatedAt: 111 }];

    const { result } = renderHook(() => useCharacterManagement('test-campaign'));
    act(() => {
      result.current.setCharacters(existing);
    });

    const uploaded = {
      name: 'Pippin',
      level: 5,
      rules: '5e',
      spells: ['fireball', '  mage   hand  ', 'FIRE BOLT', 'Boom Dagger'],
    };
    await act(async () => {
      result.current.handleUploadChange(createMockEvent([createMockFile('Pippin.json', JSON.stringify(uploaded))]));
    });

    expect(loadSpells).toHaveBeenCalledWith('5e');
    expect(createCharacter).not.toHaveBeenCalled();
    // The PUT body carries canonical spellings; the unknown homebrew name and
    // the roster-loaded stamp echo ride through byte-identical.
    expect(updateCharacter).toHaveBeenCalledWith(
      'test-campaign',
      'Pippin.json',
      {
        name: 'Pippin',
        level: 5,
        rules: '5e',
        spells: ['Fireball', 'Mage Hand', 'Fire Bolt', 'Boom Dagger'],
        updatedAt: 111,
      },
      'Pippin.json',
    );
  });

  it('a new-name upload normalizes against the character ruleset list (2024) through the create lane', async () => {
    const { createCharacter } = await import('../../services/campaign/campaignService.js');
    const serverRow = { name: 'Newbie', level: 1, updatedAt: 555 };
    stubRosterFetch([serverRow]);
    createCharacter.mockResolvedValueOnce({ character: serverRow });

    const { result } = renderHook(() => useCharacterManagement('test-campaign'));
    const uploaded = { name: 'Newbie', level: 1, rules: '2024', spells: ['aura of vitality', 'fireball'] };
    await act(async () => {
      result.current.handleUploadChange(createMockEvent([createMockFile('Newbie.json', JSON.stringify(uploaded))]));
    });

    expect(loadSpells).toHaveBeenCalledWith('2024');
    expect(createCharacter).toHaveBeenCalledWith('test-campaign', {
      name: 'Newbie',
      level: 1,
      rules: '2024',
      spells: ['Aura of Vitality', 'Fireball'],
    });
  });

  it('a spell-less upload passes through BYTE-IDENTICAL with ZERO loader calls (the guard pre-fix fixtures ride on)', async () => {
    const { updateCharacter } = await import('../../services/campaign/campaignService.js');

    const { result } = renderHook(() => useCharacterManagement('test-campaign'));
    act(() => {
      result.current.setCharacters([{ name: 'Merry', level: 3 }]);
    });

    await act(async () => {
      result.current.handleUploadChange(createMockEvent([createMockFile('Merry.json', JSON.stringify({ name: 'Merry', level: 3 })) ]));
    });

    expect(loadSpells).not.toHaveBeenCalled();
    expect(updateCharacter).toHaveBeenCalledWith('test-campaign', 'Merry.json', { name: 'Merry', level: 3 }, 'Merry.json');
  });

  it('malformed spell-list entries ride through untouched (the seam never invents data)', async () => {
    const { updateCharacter } = await import('../../services/campaign/campaignService.js');

    const { result } = renderHook(() => useCharacterManagement('test-campaign'));
    act(() => {
      result.current.setCharacters([{ name: 'Merry', level: 3 }]);
    });

    const uploaded = { name: 'Merry', level: 3, rules: '5e', spells: [null, 42, 'fireball'] };
    await act(async () => {
      result.current.handleUploadChange(createMockEvent([createMockFile('Merry.json', JSON.stringify(uploaded))]));
    });

    // JSON round-trip keeps null/42 as-is; the drifted name canonicalizes.
    expect(updateCharacter).toHaveBeenCalledWith(
      'test-campaign',
      'Merry.json',
      { name: 'Merry', level: 3, rules: '5e', spells: [null, 42, 'Fireball'] },
      'Merry.json',
    );
  });
});