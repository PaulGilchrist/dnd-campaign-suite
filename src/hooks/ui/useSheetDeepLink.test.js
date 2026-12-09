// Unit-level owner of the sheet deep-link ADOPTION lane (backlog
// sheet-deeplink-precedence 2026-12-09): one-shot auto-select retirement,
// the enter-seam target precedence rules, and the post-rollback precedence.
// URL parsing itself is owned by sheetDeepLink.test.js; App wiring by
// App.sheet-deeplink.test.jsx.
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useSheetDeepLink } from './useSheetDeepLink.js';

const ROSTER = [{ name: 'Aragorn' }, { name: 'Legolas' }];

function stubLocation(pathname, search) {
  Object.defineProperty(window, 'location', {
    value: { hostname: 'localhost', reload: () => {}, pathname, search },
    writable: true,
    configurable: true,
  });
}

const ORIGINAL_LOCATION = window.location;

describe('useSheetDeepLink', () => {
  beforeEach(() => {
    sessionStorage.clear();
    stubLocation('/character/Legolas', '?campaign=test-campaign');
  });

  afterEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, 'location', {
      value: ORIGINAL_LOCATION,
      writable: true,
      configurable: true,
    });
  });

  it('a sheet deep link auto-selects the URL campaign and hands the named sheet to the enter seam', () => {
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.autoSelectCampaign).toBe('test-campaign');
    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBe(ROSTER[1]);
  });

  it('the character target is one-shot: a second entry into the same campaign restores normally', () => {
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBe(ROSTER[1]);
    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBeNull();
  });

  it('a deep-linked name NOT on the roster is an honest miss (null, no throw) and still consumes the link', () => {
    stubLocation('/character/NobodyHero', '?campaign=test-campaign');
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBeNull();
    // The link never re-fires against a later roster that happens to include it.
    expect(result.current.takeDeepLinkedCharacter('test-campaign', [...ROSTER, { name: 'NobodyHero' }])).toBeNull();
  });

  it('the target never leaks into a DIFFERENT campaign than the link named', () => {
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.takeDeepLinkedCharacter('other-campaign', ROSTER)).toBeNull();
    // …and the linked campaign entry still works afterwards.
    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBe(ROSTER[1]);
  });

  it('a path-only link (no campaign) adopts the name on the FIRST entered campaign', () => {
    stubLocation('/character/Legolas', '');
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.autoSelectCampaign).toBeNull();
    expect(result.current.takeDeepLinkedCharacter('any-campaign', ROSTER)).toBe(ROSTER[1]);
  });

  it('entering a campaign retires the URL auto-select so the picker never re-fires', () => {
    const { result } = renderHook(() => useSheetDeepLink(null));
    expect(result.current.autoSelectCampaign).toBe('test-campaign');

    act(() => { result.current.retireDeepLinkAutoSelect(); });

    expect(result.current.autoSelectCampaign).toBeNull();
  });

  it('a plain load (no deep link) exposes nothing and restores normally', () => {
    stubLocation('/', '');
    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.autoSelectCampaign).toBeNull();
    expect(result.current.takeDeepLinkedCharacter('test-campaign', ROSTER)).toBeNull();
  });

  it('the post-rollback notice outranks the URL campaign param, and its banner/consume pass through', () => {
    stubLocation('/character/Legolas', '?campaign=url-campaign');
    sessionStorage.setItem('postRestoreNotice', JSON.stringify({
      campaign: 'notice-campaign',
      restored: 'snap.zip',
    }));

    const { result } = renderHook(() => useSheetDeepLink(null));

    expect(result.current.autoSelectCampaign).toBe('notice-campaign');
    expect(result.current.restoredSnapshot).toBe('snap.zip');
    expect(result.current.consumeRestore('notice-campaign')).toBe(true);
  });
});
