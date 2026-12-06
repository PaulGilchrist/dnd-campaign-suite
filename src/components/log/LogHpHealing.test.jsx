// @maintained-by-ai 2026-11-28
// Healing lane (LogHpHealingEntry.jsx): owned contract = HEALING-side entry CONTENT
// bytes for the reachable arms of both exports — HpChangeEntry player-heal rows
// (bare 'Healed', source-paren '(<sourceName>)', note span, '— Dice maximized by
// Supreme Healing' suffix, rollInfo/formula/bonusDetails detail legs, '+N HP'
// delta + current/max remaining bytes) and the hp_change resurrection face
// ('Brought Back to Life' + fa-dove + Resurrection badge, HoUoM family since
// 2026-11-14). HealingEntry (type healing) plain bytes + healingName fallback.
// Trim pass 2026-11-28 (LogDeathSave #2203 pattern): heal-context and
// detail-legs rows consolidated into one leg-rich matrix row with exact
// className equality (pins sibling-class absence too, shedding the old
// not.toHaveClass juggling and the tautological name-distinguishability
// pins); exact resurrection-badge node lists per row; bare-zero row removed
// as cross-file duplicate — LogHpChange.test.jsx already pins the bare
// 'No HP Change' + log-hp-neutral + fa-circle-info branch (its :54-55 leg);
// the zero arm here keeps only the with-source paren + rollInfo legs the
// heal-clamp-at-full-HP producers actually send (#880: zero delta is honest
// neutral, never 'Healed 0'). CUT as dead branches (live-proof bisect):
// HealingEntry resurrection arm, popupText leg, and amount-absent leg —
// since the 2026-11-14 resurrection family split no addEntry producer emits
// type:'healing' with resurrection/popupText/healingName (HoUoM stamps
// resurrection on hp_change — handOfUltimateMercyHandler.js:177-187; the
// live type:'healing' producers giantAncestryDispatch.js:181 /
// giantAncestryTraits.js:228 emit neither field; healingRoll.js:109-118 and
// spellCast helpers.js:245-248 carry popupText/healingName on POPUP payloads
// only; no disk campaign log holds healing-resurrection rows). Source-cleanup
// recommendation filed; tests no longer pin unreachable chrome.
// CUT (owners cited): damage/temp legs + zero-bare arm + breakdown matrix →
// LogHpChange.test.jsx; type→component routing + healing vs healing_pool icon
// disambiguation → LogEntryRendering.test.jsx (#879); metamagic/healing_pool
// lanes → LogMetamagicPool.test.jsx; formatTimestamp bytes → log-utils.test.js;
// producer payloads → healService/healingRoll tests.
import { beforeEach } from 'vitest';
import { hp, heal, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const FIXED_TS = 1700000000000;

describe('Log > healing lane (LogHpHealingEntry)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // HpChangeEntry player-heal arm (type hp_change, delta >= 0, no threshold/
  // isTemp/resurrection): one row per reachable label branch, each leg-rich.
  // Exact root className equality simultaneously asserts the polarity class and
  // the absence of every sibling (log-hp-damage/log-temp-hp/log-hp-neutral) and
  // of the resurrection chrome. Row 3 = clamp-at-full-HP producer shape (#880);
  // its bare twin lives in LogHpChange.test.jsx (cross-file owner, see header).
  it.each([
    ['bare heal arm — empty sourceName byte survives (#842 falsy leg)',
      { delta: 8 },
      'log-entry log-hp-change log-healing', 'fa-heart', 'Healed', [],
      '+8 HP 20/25 remaining'],
    ['every heal-context leg at once — source paren + note + maximize suffix + rollInfo/formula/bonusDetails',
      { delta: 11, sourceName: 'Cleric', note: 'Cure Wounds', maximizeHealingDice: true,
        rollInfo: '2d8+5 (13)', formula: '2d8+5', bonusDetails: [{ amount: 2, name: 'Fortified Health' }] },
      'log-entry log-hp-change log-healing', 'fa-heart',
      'Healed (Cleric), Cure Wounds — Dice maximized by Supreme Healing', [],
      '+11 HP 20/25 remaining (2d8+5 (13))2d8+5 plus 2 [Fortified Health]'],
    ['zero delta at full HP with producer context — neutral arm, source paren + rollInfo (#880)',
      { delta: 0, currentHp: 25, sourceName: 'Cleric', rollInfo: '2d8+5 (13)' },
      'log-entry log-hp-change log-hp-neutral', 'fa-circle-info',
      'No HP Change (Cleric)', [],
      '0 HP 25/25 remaining (2d8+5 (13))'],
  ])('renders hp_change heal leg: %s', (_label, overrides, rootCls, iconCls, name, badges, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry').className).toBe(rootCls);
    expect(q('.log-icon i')).toHaveClass(iconCls);
    expect(q('.log-character').textContent).toBe('Gimli');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-name').textContent).toBe(name);
    expect([...document.querySelectorAll('.log-resurrection-badge')].map((n) => n.textContent))
      .toEqual(badges);
    expect(q('.log-hp-details').textContent).toBe(detailsText);
  });

  // Resurrection face (2026-11-14 resurrection log-family split): HoUoM's audit
  // row rides the hp_change family with its resurrection:true discriminator —
  // the lane must carry the 'Brought Back to Life' chrome (dove + badge +
  // log-resurrection class) beside the family delta/current-max bytes.
  it('renders HpChangeEntry resurrection rows with the dove + badge face', () => {
    setup(Log, [hp({
      timestamp: FIXED_TS, delta: 31, currentHp: 31, maxHp: 112,
      sourceName: 'Disciplined_Monk', note: 'Hand of Ultimate Mercy', resurrection: true,
    })]);
    expect(q('.log-entry').className).toBe('log-entry log-hp-change log-healing log-resurrection');
    expect(q('.log-icon i')).toHaveClass('fa-dove');
    expect(q('.log-character').textContent).toBe('Gimli');
    expect(q('.log-name').textContent).toBe('Brought Back to Life, Hand of Ultimate Mercy');
    expect([...document.querySelectorAll('.log-resurrection-badge')].map((n) => n.textContent))
      .toEqual(['Resurrection']);
    expect(q('.log-hp-details').textContent).toBe('+31 HP 31/112 remaining');
  });

  // HealingEntry (type healing) reachable arms only: the label expression's two
  // legs (sourceName wins, healingName fallback on falsy sourceName) plus the
  // 'Healed for N HP' byte. Exact root className excludes resurrection chrome.
  it.each([
    ['plain heal via sourceName', {}, 'Healed (Cleric)'],
    ['falsy sourceName falls back to healingName',
      { sourceName: '', healingName: 'Healing Word' }, 'Healed (Healing Word)'],
  ])('renders HealingEntry: %s', (_label, overrides, name) => {
    setup(Log, [heal({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry').className).toBe('log-entry log-healing');
    expect(q('.log-icon i')).toHaveClass('fa-heart');
    expect(q('.log-character').textContent).toBe('Frodo');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-name').textContent).toBe(name);
    expect([...document.querySelectorAll('.log-resurrection-badge')].map((n) => n.textContent))
      .toEqual([]);
    expect(q('.log-hp-details').textContent).toBe('Healed for 10 HP');
  });
});
