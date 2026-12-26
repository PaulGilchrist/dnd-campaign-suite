// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// EncounterEntry lane: owns ONLY encounter log-entry RENDER bytes — leg
// polarity (container class, icon, title) for every live action, exact
// ordered roster bytes (roster census #781), exact xp bytes (#875
// exemplar: exact numbers, not regex), falsy-field suppression asserting
// the surviving sibling byte (#842), and loud console.error + neutral
// fallback for unknown actions (#878).
//
// LIVE-PRODUCER CENSUS (re-verified 2026-12-25 across src + server): FOUR
// actions are emitted — 'started' (encounterToInitiative.js:131,
// autoEncounterService.js:61 — encounterName + monsters), 'joined'
// (EncounterBuilder.jsx:383, quickMonsterSpawn.js:108 — encounterName +
// monsters) and 'loot_awarded' (useLootHandlers.js:219,
// autoRewardService.js:86 — encounterName/xpPerChar/totalEncounterXp;
// producers suppress the duplicate lootItems list since 2026-10-29-AC, the
// sibling type:'loot' row owns the per-line record). 'completed'
// (createCreatureHandlers.js:259 confirmClear — encounterName + xpPerChar +
// closing bank) shares the rewards render branch with loot_awarded, so the
// rewards leg is byte-pinned once via loot_awarded. WITH-lootItems rows are
// resurrection landmines: #199 (2026-12-15) retired the dead lootItems
// render arm — a stuffed list must render NOTHING on encounter rows, pinned
// on the rewards leg below.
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

  // Full live-producer enum: every action renders a mutually
  // distinguishable class/icon/title triple (#1348). Silent-fallback
  // regression (#878 fix): each action renders its OWN leg, never another
  // leg's title (joined is not 'Encounter Completed').
  it.each([
    ['started', 'log-encounter-start', 'fa-skull', 'Encounter Started'],
    ['joined', 'log-encounter-joined', 'fa-right-to-bracket', 'Encounter Joined'],
    ['completed', 'log-encounter-end', 'fa-trophy', 'Encounter Completed'],
    ['loot_awarded', 'log-encounter-rewards', 'fa-coins', 'Loot Awarded'],
  ])('action "%s" renders the %s leg: class, icon, title, fixed-epoch time', (action, legCls, iconCls, title) => {
    setup(Log, [enc({ timestamp: TS, action })]);
    expect(q('.log-entry')).toHaveClass('log-entry', 'log-encounter', legCls);
    expect(q('.log-encounter .log-icon i')).toHaveClass(iconCls);
    expect(q('.log-name').textContent).toBe(title);
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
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

  // Live joined payload (EncounterBuilder.jsx:383 / quickMonsterSpawn.js:108:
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

  // Rewards leg — live loot_awarded producer shape plus the two suppression
  // laws, pinned once (completed shares this branch): exact xp byte with
  // star icon; monsters in the payload never render (rewards leg hides the
  // roster); and a stuffed lootItems list must render NOTHING — #199 retired
  // the loot arm, the sibling type:'loot' row owns the per-line record, so
  // any resurrection flips this red.
  it('rewards leg renders exact xp bytes; payload monsters and stuffed lootItems render nothing', () => {
    const { container } = setup(Log, [enc({ timestamp: TS, action: 'loot_awarded', encounterName: 'Combat', xpPerChar: 27, totalEncounterXp: 55, monsters: ['Troll'], lootItems: ['Sword'] })]);
    expect(q('.log-entry')).toHaveClass('log-encounter-rewards');
    expect(q('.log-name').textContent).toBe('Loot Awarded');
    expect(q('.log-encounter .log-icon i')).toHaveClass('fa-coins');
    expect(q('.log-encounter-xp i')).toHaveClass('fa-star');
    expect(q('.log-encounter-xp').textContent).toBe('\u00a027 XP per character');
    expect(container.querySelector('.log-encounter-monsters')).toBeNull();
    expect(container.querySelector('.log-encounter-loot')).toBeNull();
    expect(container.textContent).not.toContain('Troll');
    expect(container.textContent).not.toContain('Sword');
  });

  // Falsy-field suppression, keyed on the LIVE actions: each hidden branch
  // asserts the surviving sibling's exact byte (#842). The undefined monsters
  // row guards the `entry.monsters &&` operand, the [] row guards the
  // `.length > 0` operand — distinct operands, both kept.
  it.each([
    ['joined', { monsters: [] }, '.log-encounter-monsters', '.log-encounter-name', 'Orc Ambush'],
    ['joined', { monsters: undefined }, '.log-encounter-monsters', '.log-encounter-name', 'Orc Ambush'],
    ['loot_awarded', { xpPerChar: 0 }, '.log-encounter-xp', '.log-encounter-name', 'Orc Ambush'],
  ])('%s with falsy field hides %s while sibling renders exact byte "%s"', (action, override, hiddenSel, siblingSel, siblingText) => {
    setup(Log, [enc({ timestamp: TS, action, ...override })]);
    expect(q(hiddenSel)).not.toBeInTheDocument();
    expect(q(siblingSel).textContent).toBe(siblingText);
  });
});