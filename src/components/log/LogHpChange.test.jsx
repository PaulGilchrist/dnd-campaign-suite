// @maintained-by-ai 2026-12-13
// HpChangeEntry damage lane (type hp_change): owned contract = DAMAGE-side entry CONTENT
// bytes — sourceName/note RENDER (#880 fix, was swallowed by !isDamage guards; the
// multi-target-spread fixture bytes it mirrors the shape deleted-multiTargetHandler
// used to author — handler + HANDLER_MAP key removed 2026-11-29), knockout prefix
// TYPE-SPLIT (player 'Knocked Unconscious —' vs monster 'Defeated —'), zero-delta
// honest neutral arm (#880), breakdown modifier legs (resistant/immune badges;
// 'normal' and 'vulnerable' authored statuses render the type byte bare — honest
// absence pin), reduced-feat leg (source named, pre→post bytes + title), temp-HP leg
// (no current/max bytes), temp-HP absorb disclosure (full → shield face, partial →
// damage face + absorbed leg), NPC threshold names + delta!==0 falsy guard (#842),
// time header presence (formatTimestamp bytes owned elsewhere). Root class is pinned
// by exact className equality (house idiom from LogHpHealing.test.jsx — pins the
// polarity class AND the absence of every sibling polarity class).
// CUT (owners cited): type→component routing → LogEntryRendering.test.jsx (#879);
// healing-side legs + resurrection face + zero-with-source arm → LogHpHealing.test.jsx
// (#880); header separator law → LogHpHealing.header-separators.test.jsx; producer
// payloads → combatLoggingService/damage-pipeline tests.
// Trim pass 2026-12-13: the bare-vulnerable breakdown row folded into the
// resistant/immune/normal row (same DamageBreakdown lane — one row now pins all four
// status arms and the exact badge counts); the two temp-HP absorb tests consolidated
// into one parameterized pair (identical assertion shape). Every remaining row pins a
// distinct branch (source+note label, knockout type-split ×2, zero arm, reduced-feat,
// temp leg, threshold dead-monster/dead-player/bloodied/recovering/zero-guard).
import { screen } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { hp, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

const FIXED_TS = 1700000000000;

describe('Log > HpChangeEntry (damage lane)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // Player damage legs: label byte (incl. knockout em-dash prefix), polarity class,
  // icon, exact delta+current/max detail bytes. #880 FIXED: damage now RENDERS the
  // sourceName/note bytes producers author onto it (was swallowed by !isDamage
  // guards); zero delta is the honest neutral arm (was mislabeled 'Healed' via
  // isDamage = delta < 0). Producers hit zero for real at handlePlainDamage.js:1136
  // -(totalDamageDealt) (full-resistance damage).
  it.each([
    ['damage with authored sourceName/note — both bytes render (#880 fix, was swallow);'
      + 'fixture is the multi-target-spread shape deleted-multiTargetHandler authored',
      { sourceName: 'Zar', note: 'Burning Hands (multi-target spread)' },
      'log-entry log-hp-change log-hp-damage', 'fa-heart-crack',
      'Takes Damage (Zar), Burning Hands (multi-target spread)', '-5 HP 20/25 remaining'],
    // Downed prefix is TYPE-SPLIT (ZA 2026-11-23 backlog): the same
    // isUnconscious byte reads 'Knocked Unconscious' only beside the canonical
    // isPlayer stamp; a threshold-less monster knockout row reads 'Defeated'.
    ['knockout (player row carries the canonical isPlayer stamp)',
      { delta: -10, currentHp: 0, isUnconscious: true, isPlayer: true },
      'log-entry log-hp-change log-hp-damage', 'fa-heart-crack',
      'Knocked Unconscious — Takes Damage', '-10 HP 0/25 remaining'],
    ['knockout (monster row carries no isPlayer stamp)',
      { delta: -10, currentHp: 0, isUnconscious: true },
      'log-entry log-hp-change log-hp-damage', 'fa-heart-crack',
      'Defeated — Takes Damage', '-10 HP 0/25 remaining'],
    ['zero delta — honest neutral arm, never \'Healed\' (#880 fix)',
      { delta: 0 },
      'log-entry log-hp-change log-hp-neutral', 'fa-circle-info',
      'No HP Change', '0 HP 20/25 remaining'],
  ])('renders %s entry bytes', (_label, overrides, rootCls, iconCls, name, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry').className).toBe(rootCls);
    expect(q('.log-icon i')).toHaveClass(iconCls);
    expect(q('.log-character').textContent).toBe('Gimli');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(q('.log-name').textContent).toBe(name);
    expect(q('.log-hp-details').textContent).toBe(detailsText);
    // Note byte lives in its own formula span inside .log-name — match the authored
    // fixture byte for byte (source/note distinguishability, #1348 family).
    const notes = Array.from(q('.log-name').querySelectorAll('.log-dice-formula')).map((n) => n.textContent);
    expect(notes).toEqual(overrides.note ? [overrides.note] : []);
  });

  // Damage breakdown modifier legs (bytes relocated from LogHpHealing.test.jsx, the
  // damage content lane is here). One row pins every reachable status arm: resistant
  // and immune badges, and the bare type byte for BOTH 'normal' and 'vulnerable'
  // (unrecognized authored statuses get no badge — honest absence pin; the exact
  // badge-count lists fail if either did render one).
  it('renders breakdown badges for resistant/immune and bare type bytes for normal/vulnerable', () => {
    setup(Log, [hp({
      delta: -10, timestamp: FIXED_TS,
      damageBreakdown: [
        { damageType: 'fire', status: 'resistant' },
        { damageType: 'cold', status: 'immune' },
        { damageType: 'bludgeoning', status: 'normal' },
        { damageType: 'radiant', status: 'vulnerable' },
      ],
    })]);
    expect(q('.log-hp-delta').textContent).toBe('-10 HPfireResistance, coldImmune, bludgeoning, radiant');
    expect([...document.querySelectorAll('.log-damage-type')].map((n) => n.textContent))
      .toEqual(['fire', 'cold', 'bludgeoning', 'radiant']);
    expect([...document.querySelectorAll('.log-resistance-badge')].map((n) => n.textContent)).toEqual(['Resistance']);
    expect([...document.querySelectorAll('.log-immunity-badge')].map((n) => n.textContent)).toEqual(['Immune']);
    expect(q('.log-hp-current').textContent).toBe(' 20/25 remaining');
  });

  // DB 2026-11-06 backlog: feat damage-reduction ('reduced' status, e.g. Heavy
  // Armor Master 7→1) renders through the SAME breakdown lane — source named,
  // pre→post bytes visible — re-using the resistance badge class.
  it('renders a feat-reduction breakdown entry with source and pre→post bytes', () => {
    const breakdown = [
      { damageType: 'Bludgeoning', amount: 1, resisted: false, status: 'reduced', source: 'Heavy Armor Master', reducedFrom: 7, reducedBy: 6 },
    ];
    setup(Log, [hp({ delta: -1, damageBreakdown: breakdown, timestamp: FIXED_TS })]);
    expect(q('.log-hp-delta').textContent).toBe('-1 HPBludgeoningHeavy Armor Master 7→1');
    const badge = q('.log-resistance-badge');
    expect(badge.textContent).toBe('Heavy Armor Master 7→1');
    expect(badge.getAttribute('title')).toBe('Heavy Armor Master reduces Bludgeoning damage from 7 to 1');
    expect(document.querySelectorAll('.log-immunity-badge')).toHaveLength(0);
  });

  // Temp-HP absorption leg: shield+label, and current/max bytes suppressed (!isTemp).
  it('renders temp-HP leg with shield and no current/max bytes', () => {
    setup(Log, [hp({ delta: 12, isTempHp: true, currentHp: 5, timestamp: FIXED_TS })]);
    expect(q('.log-entry')).toHaveClass('log-hp-change', 'log-temp-hp');
    expect(q('.log-icon i')).toHaveClass('fa-shield');
    expect(q('.log-name').textContent).toBe('Temporary Hit Points');
    expect(q('.log-hp-details').textContent).toBe('+12 HP');
    expect(q('.log-hp-current')).toBeNull();
    expect(screen.queryByText(/5\/25/)).not.toBeInTheDocument();
  });

  // Temp-HP absorb disclosure (2026-11-30 temp-HP-absorb-copy backlog): a fully
  // absorbed hit (delta 0 + stamp) rides the shield face with the temp-HP
  // transition — never the zero-CHP 'No HP Change' label; a partially absorbed
  // hit keeps the damage face and appends the absorbed leg. Rows without the
  // stamp render the legacy bytes (pinned by every case above).
  it.each([
    ['fully absorbed hit — shield face, temp transition, never the zero label',
      { delta: 0, tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17 },
      'log-entry log-hp-change log-temp-hp', 'fa-shield', 'Damage Absorbed by Temp HP',
      '8 damage absorbed by temp HP (25→17)'],
    ['partially absorbed hit — damage face with the absorbed leg appended',
      { delta: -3, currentHp: 22, tempHpAbsorbed: 5, tempHpBefore: 5, tempHpAfter: 0 },
      'log-entry log-hp-change log-hp-damage', 'fa-heart-crack', 'Takes Damage',
      '-3 HP 5 absorbed by temp HP (5→0) 22/25 remaining'],
  ])('renders temp-HP absorb: %s', (_label, overrides, rootCls, iconCls, name, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry').className).toBe(rootCls);
    expect(q('.log-icon i')).toHaveClass(iconCls);
    expect(q('.log-name').textContent).toBe(name);
    expect(q('.log-hp-details').textContent).toBe(detailsText);
  });

  // NPC lane (threshold set): name byte with signed-delta parentheses, NPC details are
  // delta-only (no current/max), and the delta!==0 guard leaves 'Defeated' bare with
  // zero delta while the entry survives (falsy-leg sibling bytes — #842 class).
  // The dead flag is TYPE-SPLIT: a player row's threshold 'dead' byte rides
  // 'Knocked Unconscious' (players at 0 HP are DYING, never 'Defeated').
  it.each([
    ['dead overkill', { threshold: 'dead', delta: -20 }, 'log-entry log-hp-change log-hp-damage', 'fa-heart-crack', 'Defeated (-20)', '-20 HP'],
    ['dead player (threshold rides player copy)', { threshold: 'dead', delta: -20, isPlayer: true }, 'log-entry log-hp-change log-hp-damage', 'fa-heart-crack', 'Knocked Unconscious (-20)', '-20 HP'],
    ['bloodied', { threshold: 'bloodied', delta: -15 }, 'log-entry log-hp-change log-hp-damage', 'fa-heart-crack', 'Bloodied (-15)', '-15 HP'],
    ['recovering heal byte', { threshold: 'recovering', delta: 10 }, 'log-entry log-hp-change log-healing', 'fa-heart', 'Recovering (+10)', '+10 HP'],
    ['zero delta drops only the parentheses (neutral polarity, #880 fix)', { threshold: 'dead', delta: 0 }, 'log-entry log-hp-change log-hp-neutral', 'fa-circle-info', 'Defeated', '0 HP'],
  ])('renders %s NPC threshold bytes', (_label, overrides, rootCls, iconCls, name, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry').className).toBe(rootCls);
    expect(q('.log-icon i')).toHaveClass(iconCls);
    expect(q('.log-name').textContent).toBe(name);
    expect(q('.log-hp-details').textContent).toBe(detailsText);
    expect(q('.log-hp-current')).toBeNull();
  });
});