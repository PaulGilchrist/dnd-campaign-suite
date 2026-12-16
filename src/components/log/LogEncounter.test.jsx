// @maintained-by-ai 2026-11-28
// EncounterEntry lane: owns ONLY encounter log-entry RENDER bytes — leg
// polarity (container class, icon, title) for every action arm, exact
// ordered roster bytes (roster census #781), exact xp bytes (#875
// exemplar: exact numbers, not regex), falsy-field suppression asserting
// the surviving sibling byte (#842), and loud console.error + neutral
// fallback for unknown actions (#878/#1348 enum-cover).
//
// LIVE-PRODUCER CENSUS (re-verified 2026-11-28 across src + server): only
// two actions are emitted — 'joined' (EncounterBuilder.jsx:360,
// quickMonsterSpawn.js:98 — encounterName + monsters) and 'loot_awarded'
// (useLootHandlers.js:212, autoRewardService.js:79 — encounterName/
// xpPerChar/totalEncounterXp; producers suppress the duplicate lootItems
// list since 2026-10-29-AC, the sibling type:'loot' row owns the per-line
// record). The 'started'/'completed' legs are DEAD BRANCHES (🗑): no live
// src/server producer emits them — honest-pinned below per the LogHpHealing
// recipe; per the owner no-legacy policy (AGENTS.md) the source should drop
// those arms and these pins retire with them (reported, not implemented
// here). WITH-lootItems rows were the same honest-pin recipe until #199
// (2026-12-15) retired the dead lootItems render arm — they are now
// resurrection landmines: a stuffed list must render NOTHING on encounter
// rows (the sibling type:'loot' row owns the per-line record).
// CUT (owners cited): container type-dispatch → LogEntryRendering.test.jsx
// (#876); producer payload bytes → producers' own suites; formatTimestamp →
// log-utils.test.js; shared kit/.ct-* classes → Log.kit-classes.test.jsx.
// Family-standard setup (useLog fake, zero-network) from log-test-utils.jsx;
// #876 rule: fixed-epoch timestamps, never assert Date.now() output.
import { beforeEach, vi } from 'vitest';
import { enc, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const TS = 1700000000000; // fixed timestamp — never Date.now() in assertions

describe('Log > EncounterEntry', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // Full producer-enum + defensive UNKNOWN arm (Live-Producer Census above):
  // every arm renders a mutually distinguishable class/icon/title triple
  // (#1348). 🗑 marks the dead started/completed legs. Silent-fallback
  // regression (#878 fix): joined/loot_awarded render their OWN legs, never
  // the completed leg's 'Encounter Completed' + trophy.
  it.each([
    ['started', 'log-encounter-start', 'fa-skull', 'Encounter Started'], // 🗑 dead leg
    ['joined', 'log-encounter-joined', 'fa-right-to-bracket', 'Encounter Joined'],
    ['completed', 'log-encounter-end', 'fa-trophy', 'Encounter Completed'], // 🗑 dead leg
    ['loot_awarded', 'log-encounter-rewards', 'fa-coins', 'Loot Awarded'],
    ['quantum-tunneled', 'log-encounter-neutral', 'fa-circle-info', 'Encounter Update'],
  ])('action "%s" renders the %s leg: class, icon, title, fixed-epoch time', (action, legCls, iconCls, title) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    setup(Log, [enc({ timestamp: TS, action })]);
    expect(q('.log-entry')).toHaveClass('log-entry', 'log-encounter', legCls);
    expect(q('.log-encounter .log-icon i')).toHaveClass(iconCls);
    expect(q('.log-name').textContent).toBe(title);
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    errorSpy.mockRestore();
  });

  // Unknown action logs loudly and renders the neutral fallback (mirrors the
  // #876/#877 house pattern, LogConditionEntry.jsx:32-35). Stuffing every
  // leg's fields into the payload must still render header-only.
  it('unknown action logs console.error and renders neutral fallback with all leg details suppressed', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = setup(Log, [enc({ timestamp: TS, action: 'quantum-tunneled', xpPerChar: 750, monsters: ['Troll'] })]);
    expect(q('.log-entry')).toHaveClass('log-encounter-neutral');
    expect(q('.log-entry')).not.toHaveClass('log-encounter-end');
    expect(q('.log-icon i')).toHaveClass('fa-circle-info');
    expect(q('.log-name').textContent).toBe('Encounter Update');
    expect(container.querySelector('.log-encounter-monsters')).toBeNull();
    expect(container.querySelector('.log-encounter-xp')).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('quantum-tunneled'), expect.anything());
    errorSpy.mockRestore();
  });

  // Live joined payload (EncounterBuilder.jsx:360 / quickMonsterSpawn.js:98:
  // encounterName + monsters): exact ordered roster bytes with the
  // comma+nbsp separator recipe; the xp field is suppressed (this leg
  // never owns rewards, never the completion trophy).
  it('joined leg renders exact ordered roster bytes and suppresses rewards', () => {
    const { container } = setup(Log, [enc({ timestamp: TS, action: 'joined', encounterName: 'Orc Ambush', monsters: ['1x Goblin', '2x Troll'], xpPerChar: 750 })]);
    expect(q('.log-entry')).toHaveClass('log-encounter-joined');
    expect(q('.log-name').textContent).toBe('Encounter Joined');
    expect([...container.querySelectorAll('.log-encounter-monsters .log-encounter-monster')].map((n) => n.textContent))
      .toEqual(['1x Goblin,\u00a0', '2x Troll\u00a0']);
    expect(q('.log-encounter .log-icon i')).toHaveClass('fa-right-to-bracket');
    expect(q('.log-encounter .log-icon i')).not.toHaveClass('fa-trophy');
    expect(container.querySelector('.log-encounter-xp')).toBeNull();
  });

  // Live loot_awarded producer shape (2026-10-29-AC suppression): encounterName
  // 'Combat' + xpPerChar + totalEncounterXp, NO lootItems. Rewards leg renders
  // the exact xp byte with star icon; no roster, no crash.
  it('loot_awarded live producer shape renders exact xp bytes with no roster', () => {
    const { container } = setup(Log, [enc({ timestamp: TS, action: 'loot_awarded', encounterName: 'Combat', xpPerChar: 27, totalEncounterXp: 55 })]);
    expect(q('.log-entry')).toHaveClass('log-encounter-rewards');
    expect(q('.log-name').textContent).toBe('Loot Awarded');
    expect(q('.log-encounter .log-icon i')).toHaveClass('fa-coins');
    expect(q('.log-encounter-xp i')).toHaveClass('fa-star');
    expect(q('.log-encounter-xp').textContent).toBe('\u00a027 XP per character');
    expect(container.querySelector('.log-encounter-monsters')).toBeNull();
  });

  // 🗑 DEAD-LEG honest pins: started/completed share the same two render
  // branches as their live siblings (showMonsters/showRewards), so one
  // container-scoped test keeps both dead arms byte-honest — roster +
  // cross-leg suppression on started, star/xp + roster suppression on
  // completed. The completed payload deliberately stuffs lootItems: #199
  // retired the loot arm, so the stuffed list must render NOTHING — any
  // resurrection flips this pin red. Delete this test with the arms.
  it('🗑 dead started/completed legs render their detail bytes with cross-leg suppression', () => {
    const start = setup(Log, [enc({ timestamp: TS, action: 'started', monsters: ['Gob x4', 'Troll'], xpPerChar: 750 })]);
    expect([...start.container.querySelectorAll('.log-encounter-monsters .log-encounter-monster')].map((n) => n.textContent))
      .toEqual(['Gob x4,\u00a0', 'Troll\u00a0']);
    expect(start.container.querySelector('.log-encounter-xp')).toBeNull();

    const end = setup(Log, [enc({ timestamp: TS, action: 'completed', monsters: ['Troll'], xpPerChar: 750, lootItems: ['Sword', 'Potion of Healing'] })]);
    expect(end.container.querySelector('.log-encounter-monsters')).toBeNull();
    expect(end.container.querySelector('.log-encounter-xp').textContent).toBe('\u00a0750 XP per character');
    expect(end.container.querySelector('.log-encounter-loot')).toBeNull();
  });

  // Falsy-field suppression, keyed on the LIVE actions: each hidden branch
  // asserts the surviving sibling's exact byte (#842). joined roster branch is
  // the same code path started used; xpPerChar <= 0 is the live-reachable
  // guard on the rewards leg.
  it.each([
    ['joined', { monsters: [] }, '.log-encounter-monsters', '.log-encounter-name', 'Orc Ambush'],
    ['joined', { monsters: undefined }, '.log-encounter-monsters', '.log-encounter-name', 'Orc Ambush'],
    ['loot_awarded', { xpPerChar: 0 }, '.log-encounter-xp', '.log-encounter-name', 'Orc Ambush'],
  ])('%s with falsy field hides %s while sibling renders exact byte "%s"', (action, override, hiddenSel, siblingSel, siblingText) => {
    setup(Log, [enc({ timestamp: TS, action, ...override })]);
    expect(q(hiddenSel)).not.toBeInTheDocument();
    expect(q(siblingSel).textContent).toBe(siblingText);
  });

  // #199 (2026-12-15) resurrection landmine: the encounter row's lootItems
  // render arm is retired — per-line loot belongs to the sibling type:'loot'
  // row (LogLootEntry.jsx). A stuffed lootItems list must render NOTHING on
  // an encounter row; any resurrection of the arm flips this red.
  it('lootItems stuffed on a rewards-leg row renders no loot list', () => {
    const { container } = setup(Log, [enc({ timestamp: TS, action: 'loot_awarded', encounterName: 'Orc Ambush', xpPerChar: 750, lootItems: ['Sword'] })]);
    expect(container.querySelector('.log-encounter-loot')).toBeNull();
    expect(container.textContent).not.toContain('Sword');
    expect(q('.log-encounter-xp').textContent).toBe('\u00a0750 XP per character');
  });
});
