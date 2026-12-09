// Unit-level owner of the sheet deep-link PARSER (backlog
// sheet-deeplink-precedence 2026-12-09): URL shape recognition only.
// Adoption/consumption law lives in hooks/ui/useSheetDeepLink.test.js; the
// App wiring lives in App.sheet-deeplink.test.jsx.
import { describe, it, expect } from 'vitest';
import { parseSheetDeepLink } from './sheetDeepLink.js';

const loc = (pathname, search) => ({ pathname, search });

describe('parseSheetDeepLink', () => {
  it('parses the canonical sheet link: path name + campaign param', () => {
    expect(parseSheetDeepLink(loc('/character/QAFighter24', '?campaign=test-campaign')))
      .toEqual({ campaign: 'test-campaign', characterName: 'QAFighter24' });
  });

  it('decodes percent-escaped names and surrounding whitespace', () => {
    expect(parseSheetDeepLink(loc('/character/Wild%20Sage%20Druid', '?campaign=Camp%20One')))
      .toEqual({ campaign: 'Camp One', characterName: 'Wild Sage Druid' });
  });

  it('accepts a trailing slash on the name segment', () => {
    expect(parseSheetDeepLink(loc('/character/Legolas/', '?campaign=x')))
      .toEqual({ campaign: 'x', characterName: 'Legolas' });
  });

  it('parses each face independently: a bare path or a bare param', () => {
    expect(parseSheetDeepLink(loc('/character/Legolas', '')))
      .toEqual({ campaign: null, characterName: 'Legolas' });
    expect(parseSheetDeepLink(loc('/', '?campaign=test-campaign')))
      .toEqual({ campaign: 'test-campaign', characterName: null });
  });

  it('a non-sheet path never yields a character name', () => {
    expect(parseSheetDeepLink(loc('/initiative', '?campaign=test-campaign')))
      .toEqual({ campaign: 'test-campaign', characterName: null });
    expect(parseSheetDeepLink(loc('/character', '?campaign=c')))
      .toEqual({ campaign: 'c', characterName: null });
    expect(parseSheetDeepLink(loc('/character/a/b', '')))
      .toEqual({ campaign: null, characterName: null });
  });

  it('blank params and empty segments normalize to null', () => {
    expect(parseSheetDeepLink(loc('/', '?campaign=   ')))
      .toEqual({ campaign: null, characterName: null });
    expect(parseSheetDeepLink(loc('/', '')))
      .toEqual({ campaign: null, characterName: null });
  });

  it('a malformed percent-escape falls back to the raw segment (never throws)', () => {
    expect(parseSheetDeepLink(loc('/character/100%%hero', '')))
      .toEqual({ campaign: null, characterName: '100%%hero' });
  });

  it('a stubbed location without pathname/search parses to nulls without throwing', () => {
    expect(parseSheetDeepLink({ hostname: 'localhost' }))
      .toEqual({ campaign: null, characterName: null });
    expect(parseSheetDeepLink(undefined))
      .toEqual({ campaign: null, characterName: null });
  });
});
