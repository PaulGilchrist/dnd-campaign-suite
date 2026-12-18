// @maintained-by-ai 2026-12-14
// Healing lane (LogHpHealingEntry.jsx): owned contract = HEALING-side entry CONTENT
// bytes for the reachable arms of both exports — HpChangeEntry player-heal rows
// (bare 'Healed', source-paren '(<sourceName>)', note span, '— Dice maximized by
// Supreme Healing' suffix, rollInfo/formula/bonusDetails detail legs, '+N HP'
// delta + current/max remaining bytes) and the hp_change resurrection face
// ('Brought Back to Life' + fa-dove + Resurrection badge — HoUoM family since
// 2026-11-14, W11(a)-extended 2026-12-18 to every resurrection-family writer:
// Revivify + Revivification stamp the same discriminator). HealingEntry (type
// healing) plain bytes.
// Trim pass 2026-12-13: HealingEntry healingName-fallback row REMOVED as a dead
// branch. Producer census (every addEntry call site emitting type:'healing') is
// exactly giantAncestryDispatch.js / giantAncestryTraits.js (Stones of
// Endurance, live via the automation/index.js stones_endurance registration);
// both emit `sourceName`, which is the field HealingEntry reads for its
// 'Healed (<sourceName>)' label — so the live row is fully sourced and the
// old 'Healed (undefined)' face is retired. The healingName leg is gone from
// the label expression entirely. Cut pass 2026-12-14 (fixpass#198):
// HealingEntry resurrection arm (fa-dove / 'Brought Back to Life'), popupText
// leg and amount-absent leg REMOVED as live-proof dead — the producer census
// above (the sole two type:'healing' writers) emits none of those fields and
// always stamps a numeric amount; HoUoM stamps resurrection:true on hp_change
// (class-cleric-paladin/handOfUltimateMercyHandler.js:175-187, rendered by
// HpChangeEntry); healingRoll.js:61-80 and spellCast helpers.js:244-253 carry
// popupText/healingName on POPUP payloads only; no on-disk campaign-log.json
// holds a healing row at all.
// CUT (owners cited): damage/temp legs + bare-zero arm + breakdown matrix →
// LogHpChange.test.jsx; zero-with-source header bytes →
// LogHpHealing.header-separators.test.jsx; type→component routing + healing vs
// healing_pool icon disambiguation → LogEntryRendering.test.jsx (#879);
// metamagic/healing_pool lanes → LogMetamagicPool.test.jsx; formatTimestamp has
// no exact-byte owner (pattern-level coverage lives in the component suites —
// locale-byte pins judged brittle, run2#2985); producer payloads →
// healService/healingRoll tests.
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
  // of the resurrection chrome. Row 2 is the SOLE owner of the maximize suffix
  // and the rendered BonusHealing ' plus N [name]' lane (house-wide grep: no
  // other test pins either). Row 3 = clamp-at-full-HP producer shape —
  // healingRoll.js logHealingToSSE stamps rollInfo even when the heal clamps to
  // zero, so the neutral arm must still carry it (#880: zero delta is honest
  // neutral, never 'Healed 0'); the bare zero twin lives in LogHpChange.test.jsx
  // and the with-source header bytes in LogHpHealing.header-separators.test.jsx
  // (cross-file owners, see header).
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
  // log-resurrection class) beside the family delta/current-max bytes. Fixture
  // mirrors the live producer shape (handOfUltimateMercyHandler.js:175-187:
  // delta/currentHp/maxHp/sourceName/note/resurrection). Sole owner of the
  // resurrection face in the suite (house-wide grep: 'Brought Back to Life'
  // and 'Dice maximized' pinned nowhere else).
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

  // W11(a) ruling (2026-12-18): the resurrection face is FAMILY-WIDE — every
  // resurrection-family writer stamps resurrection:true on its hp_change row
  // (HoUoM since 2026-11-14; Revivify + Revivification since W11(a)). This row
  // mirrors revivifyService.js's stamped producer shape (delta 1 / 1 HP / note
  // 'Revivify') so the dove + badge contract is pinned for the Revivify family
  // too — the defect class W11(a) fixed was a Revivify row rendering as a plain
  // 'Healed' heart row with no dove/badge.
  it('renders a Revivify-family resurrection row (W11(a) stamp) with the dove + badge face', () => {
    setup(Log, [hp({
      timestamp: FIXED_TS, delta: 1, currentHp: 1, maxHp: 30,
      sourceName: 'Cleric', note: 'Revivify', resurrection: true,
    })]);
    expect(q('.log-entry').className).toBe('log-entry log-hp-change log-healing log-resurrection');
    expect(q('.log-icon i')).toHaveClass('fa-dove');
    expect(q('.log-character').textContent).toBe('Gimli');
    expect(q('.log-name').textContent).toBe('Brought Back to Life, Revivify');
    expect([...document.querySelectorAll('.log-resurrection-badge')].map((n) => n.textContent))
      .toEqual(['Resurrection']);
    expect(q('.log-hp-details').textContent).toBe('+1 HP 1/30 remaining');
  });

  // HealingEntry (type healing) reachable arm: plain heal bytes — source-paren
  // label + 'Healed for N HP' details. (The
  // healingName-fallback row was removed 2026-12-13 as dead — see header census;
  // the live producer shape is a filed source bug, not pinned here.)
  it('renders HealingEntry plain heal bytes', () => {
    setup(Log, [heal({ timestamp: FIXED_TS })]);
    expect(q('.log-entry').className).toBe('log-entry log-healing');
    expect(q('.log-icon i')).toHaveClass('fa-heart');
    expect(q('.log-character').textContent).toBe('Frodo');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-name').textContent).toBe('Healed (Cleric)');
    expect(q('.log-hp-details').textContent).toBe('Healed for 10 HP');
  });
});