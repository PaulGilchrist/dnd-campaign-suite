// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// LootEntry lane: owned contract = the standalone loot log entry's OWN render
// bytes — header icon/title/fixed-epoch time, exact XP byte incl. \u00a0
// separator (#829 exact bytes over regex), exact ordered <li> item census
// (#781), XP→items adjacency inside .log-loot-details, falsy-field suppression
// asserting the surviving sibling's exact byte via details textContent (#842,
// and the #882 stray-"0" bug class), and honest empty details distinct from
// any placeholder. Producers also author encounterName/totalEncounterXp
// (useLootHandlers.js:48, autoRewardService.js:53) which this component does
// NOT render — pinned as current behavior in the full-entry test.
// NOT owned (cited): type:'loot' → root-class routing → LogEntryRendering.test.jsx
// (#879); loot bytes EMBEDDED within an encounter entry + XP byte there →
// LogEncounter.test.jsx (#878); producer payload bytes ('Gold coins' arrays,
// floor-split XP numbers) → useLootHandlers.test.jsx (#875) / autoRewardService.
// Family-standard setup (useLog fake, zero-network, zero added mocks) from
// log-test-utils.jsx; #827 rule: fixed timestamps, never assert Date.now() output.
// Old->new map: fullEntry kept; suppressionMatrix (#877 shape) extended to 7
// rows (+ null xpPerChar) and strengthened — each row now pins the details
// textContent, which subsumes the former stray-"0" innerHTML pin (#882),
// xpPerChar-27, and undefined/null-silence tests (removed as redundant: same
// execution paths).

import { beforeEach } from 'vitest';
import { loot, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const TS = 1700000000000; // fixed timestamp — never Date.now() in assertions

describe('Log > LootEntry', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  it('renders header, exact XP byte, exact ordered item bytes, and XP-before-items order', () => {
    setup(Log, [loot({
      timestamp: TS,
      encounterName: 'Combat',
      totalEncounterXp: 3000,
      xpPerChar: 1500,
      lootItems: ['Gold coins', 'Ring of Protection'],
    })]);
    expect(q('.log-loot .log-icon i')).toHaveClass('fa-coins');
    expect(q('.log-loot .log-name').textContent).toBe('Loot & XP Awarded');
    expect(q('.log-loot .log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-loot-xp i')).toHaveClass('fa-star');
    expect(q('.log-loot-xp').textContent).toBe('\u00a01,500 XP per character');
    expect([...document.querySelectorAll('.log-loot-items .log-loot-item')].map((n) => n.textContent))
      .toEqual(['Gold coins', 'Ring of Protection']);
    // Authored details order: XP line precedes the items list.
    expect([...q('.log-loot-details').children].map((n) => n.className))
      .toEqual(['log-loot-xp', 'log-loot-items']);
    // Producers author encounterName/totalEncounterXp; this component ignores them.
    expect(q('.log-loot').textContent).not.toContain('Combat');
    expect(q('.log-loot').textContent).not.toContain('3,000');
  });

  // Falsy-field suppression (#842) with surviving-sibling exact byte: each row
  // hides one section and pins the surviving sibling's exact text via the
  // details textContent, so absence is honest (not a blank-render false
  // positive) and no stray node can slip through — e.g. the #882 stray "0"
  // (old `xpPerChar && …` guard rendered the number 0 as a bare text node,
  // reachable when totalEncounterXp floors to 0; the guard is now > 0-only
  // and this matrix's 'xpPerChar 0' row pins the fixed behavior).
  it.each([
    ['xpPerChar 0', { xpPerChar: 0 }, '.log-loot-xp', 'Gold coins'],
    ['xpPerChar negative', { xpPerChar: -100 }, '.log-loot-xp', 'Gold coins'],
    ['xpPerChar undefined', { xpPerChar: undefined }, '.log-loot-xp', 'Gold coins'],
    ['xpPerChar null', { xpPerChar: null }, '.log-loot-xp', 'Gold coins'],
    ['lootItems empty', { lootItems: [] }, '.log-loot-items', '\u00a0750 XP per character'],
    ['lootItems null', { lootItems: null }, '.log-loot-items', '\u00a0750 XP per character'],
    ['lootItems undefined', { lootItems: undefined }, '.log-loot-items', '\u00a0750 XP per character'],
  ])('%s hides %s leaving exactly "%s" in details', (_label, override, hiddenSel, survivingText) => {
    setup(Log, [loot({ timestamp: TS, xpPerChar: 750, lootItems: ['Gold coins'], ...override })]);
    expect(q(hiddenSel)).not.toBeInTheDocument();
    expect(q('.log-loot-details').textContent).toBe(survivingText);
  });

  it('renders honest empty details — not a placeholder — when XP and items are undefined', () => {
    setup(Log, [loot({ timestamp: TS, xpPerChar: undefined, lootItems: undefined })]);
    expect(q('.log-loot-details')).toBeInTheDocument();
    expect(q('.log-loot-details').textContent).toBe('');
  });
});
