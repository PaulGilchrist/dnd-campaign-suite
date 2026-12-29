// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:08:30
// spellValidation.js prose-stoplist channel (backlog 2026-11-06): the cantrip-capture guard
// split into two drop channels — benign RAW quantifier prose ('two', 'another', …) is dropped
// at console.debug (sheet-open noise, zero app fault), while a real catalog miss on a
// plausible spell name KEEPS console.error (#1530 loud-drop contract preserved). Extraction is
// unregressed: catalog hits still canonicalize exactly as before.
//
// Sibling split: spellValidation.test.js owns the full extraction/contract matrix (STRUCT
// fixtures pinned there are not re-grown here); THIS file locks only the drop-channel split
// across BOTH ruleset versions — two parameterized rows:
//   1. hit leg + stoplist breadth (two/one/three/another all debug-drop, zero console.error)
//   2. real-miss kinds (single-token 'Mend' AND multi-word 'mending light') both stay loud
//
// Fixtures: the spell catalog is the REAL disk data for both versions (drift throws at load);
// feature prose appears ONLY as clearly-labeled STRUCT fixtures — they impersonate no real
// entity. Mock census: spellValidation.js:7 imports exactly 5 dataLoader exports.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../ui/dataLoader.js', () => ({
  loadClassData: vi.fn(),
  loadRaceData: vi.fn(),
  loadBackgroundData: vi.fn(),
  loadFeatData: vi.fn(),
  loadSpells: vi.fn(),
}));

import * as dataLoader from '../../ui/dataLoader.js';
import { getSpellSources } from './spellValidation.js';

const disk = (p) => JSON.parse(readFileSync(resolve(process.cwd(), 'public', p), 'utf8'));
const spells5e = disk('data/spells.json');
const spells2024 = disk('data/2024/spells.json');

// Precondition: the fixture tokens must actually sit on / off BOTH catalogs, or the rows below
// prove nothing. Thaumaturgy is lowercase prose on disk (case-fold rescue); 'Mend' is a
// plausible near-miss existing in NEITHER catalog.
expect(spells5e.some((s) => s.name === 'Thaumaturgy')).toBe(true);
expect(spells2024.some((s) => s.name === 'Thaumaturgy')).toBe(true);
expect(spells5e.some((s) => s.index === 'mend' || s.name === 'Mend')).toBe(false);
expect(spells2024.some((s) => s.index === 'mend' || s.name === 'Mend')).toBe(false);

// Race-armed fixture: the race extractor threads `version` into the catalog lookup for BOTH
// rulesets (string descriptions coerce identically — no version quirk in play here).
const raceWith = (description) => async (version) => {
  vi.mocked(dataLoader.loadRaceData).mockResolvedValue([
    { name: 'STRUCT Race', traits: [{ description }] },
  ]);
  return getSpellSources({ class: { name: 'Wizard' }, race: { name: 'STRUCT Race' } }, version);
};

let consoleError;
let consoleDebug;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(dataLoader.loadClassData).mockResolvedValue([]);
  vi.mocked(dataLoader.loadBackgroundData).mockResolvedValue([]);
  vi.mocked(dataLoader.loadFeatData).mockResolvedValue([]);
  vi.mocked(dataLoader.loadSpells).mockImplementation(async (version = '5e') =>
    version === '2024' ? spells2024 : spells5e,
  );
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  consoleDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('spellValidation prose-stoplist drop channel', () => {
  it.each(['5e', '2024'])(
    '%s: catalog hits extract unchanged while every stoplisted quantifier debug-drops with zero console.error',
    async (version) => {
      const sources = await raceWith(
        'You know the thaumaturgy cantrip. You learn two cantrips of your choice. ' +
          'You know one cantrip. You learn three cantrips at 5th level. You learn another cantrip later.',
      )(version);

      // hit leg: lowercase prose still canonicalized to the titled disk name (AC3, unregressed)
      expect(sources.race.cantrips).toStrictEqual(['Thaumaturgy']);
      // stoplist-breadth leg: each quantifier drops quietly at debug, in prose order,
      // with the channel message unchanged apart from the channel itself
      expect(consoleDebug).toHaveBeenCalledTimes(4);
      expect(consoleDebug).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining(`dropping non-spell token "two" captured from feature text (not in ${version} spell catalog)`),
      );
      expect(consoleDebug).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining(`dropping non-spell token "one" captured from feature text (not in ${version} spell catalog)`),
      );
      expect(consoleDebug).toHaveBeenNthCalledWith(
        3,
        expect.stringContaining(`dropping non-spell token "three" captured from feature text (not in ${version} spell catalog)`),
      );
      expect(consoleDebug).toHaveBeenNthCalledWith(
        4,
        expect.stringContaining(`dropping non-spell token "another" captured from feature text (not in ${version} spell catalog)`),
      );
      expect(consoleError).not.toHaveBeenCalled();
    },
  );

  it.each(['5e', '2024'])(
    '%s: real catalog misses (single-token and multi-word) still fire console.error, debug stays clean',
    async (version) => {
      const sources = await raceWith(
        'You know the Mend cantrip. You know the mending light cantrip.',
      )(version);

      expect(sources.race.cantrips).toStrictEqual([]);
      expect(consoleError).toHaveBeenCalledTimes(2);
      expect(consoleError).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining(`dropping non-spell token "Mend" captured from feature text (not in ${version} spell catalog)`),
      );
      // the stoplist must NOT swallow multi-word clause fragments — real parse failures stay loud
      expect(consoleError).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining(`dropping non-spell token "mending light" captured from feature text (not in ${version} spell catalog)`),
      );
      expect(consoleDebug).not.toHaveBeenCalled();
    },
  );
});
