// @maintained-by-ai 2026-11-28
// HpChangeEntry damage lane (type hp_change): owned contract = DAMAGE-side entry CONTENT
// bytes — sourceName/note RENDER (#880 fix, was swallowed by !isDamage guards; the
// multi-target-spread fixture bytes it mirrors the shape deleted-multiTargetHandler
// used to author — handler + HANDLER_MAP key removed 2026-11-29), knockout
// prefix TYPE-SPLIT (player 'Knocked Unconscious —' vs monster 'Defeated —'), zero-delta
// honest neutral arm (#880), breakdown modifier legs (resistant/immune/reduced badges;
// 'vulnerable' and other authored statuses render the type byte bare — honest absence
// pin), temp-HP leg (no current/max bytes), NPC threshold names + delta!==0 falsy guard
// (#842), time header presence (formatTimestamp bytes owned elsewhere).
// CUT (owners cited): type→component routing → LogEntryRendering.test.jsx (#879);
// healing-side legs + resurrection face + zero-with-source arm → LogHpHealing.test.jsx
// (#880); producer payloads → combatLoggingService/damage-pipeline tests.
// Trim pass 2026-11-28: damageMatrix basic-damage and multi-target-spread rows folded
// into one (same SignChangeName label+note path, only the delta byte differed); other
// rows each pin a distinct branch (knockout type-split ×2, zero arm; threshold
// dead-monster/dead-player/bloodied/recovering/zero-guard; breakdown badge arms, bare
// vulnerable arm, reduced-feat arm; temp suppression).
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
  // sourceName/note bytes multiTargetHandler.js:124-131 authored (was swallowed by
  // !isDamage guards; that producer was deleted 2026-11-29 — the row shape stays a
  // real log-contract fixture); zero delta is the honest neutral arm (was mislabeled
  // 'Healed' via isDamage = delta < 0). Producers hit zero for real at
  // handlePlainDamage.js:1136 -(totalDamageDealt) (the deleted multiTargetHandler.js:125
  // delta-0 arm went with the handler).
  it.each([
    ['damage with authored sourceName/note — both bytes render (#880 fix, was swallow);'
      + 'fixture is the multi-target-spread shape deleted-multiTargetHandler authored',
      { sourceName: 'Zar', note: 'Burning Hands (multi-target spread)' },
      'Takes Damage (Zar), Burning Hands (multi-target spread)', 'log-hp-damage', 'fa-heart-crack', '-5 HP 20/25 remaining'],
    // Downed prefix is TYPE-SPLIT (ZA 2026-11-23 backlog): the same
    // isUnconscious byte reads 'Knocked Unconscious' only beside the canonical
    // isPlayer stamp; a threshold-less monster knockout row reads 'Defeated'.
    ['knockout (player row carries the canonical isPlayer stamp)', { delta: -10, currentHp: 0, isUnconscious: true, isPlayer: true }, 'Knocked Unconscious — Takes Damage', 'log-hp-damage', 'fa-heart-crack', '-10 HP 0/25 remaining'],
    ['knockout (monster row carries no isPlayer stamp)', { delta: -10, currentHp: 0, isUnconscious: true }, 'Defeated — Takes Damage', 'log-hp-damage', 'fa-heart-crack', '-10 HP 0/25 remaining'],
    ['zero delta — honest neutral arm, never \'Healed\' (#880 fix)',
      { delta: 0 }, 'No HP Change', 'log-hp-neutral', 'fa-circle-info', '0 HP 20/25 remaining'],
  ])('renders %s entry bytes', (_label, overrides, name, polarityCls, iconCls, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry')).toHaveClass('log-hp-change', polarityCls);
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
  // damage content lane is here). Unrecognized authored statuses (incl. 'vulnerable')
  // get the type byte bare — honest absence pin.
  it.each([
    ['resistant, immune and normal types', -10,
      [{ damageType: 'fire', status: 'resistant' }, { damageType: 'cold', status: 'immune' }, { damageType: 'bludgeoning', status: 'normal' }],
      '-10 HPfireResistance, coldImmune, bludgeoning', ['fire', 'cold', 'bludgeoning'], 1, 1],
    ['vulnerable with no badge byte', -3, [{ damageType: 'radiant', status: 'vulnerable' }],
      '-3 HPradiant', ['radiant'], 0, 0],
  ])('renders breakdown for %s', (_label, delta, breakdown, breakdownText, types, resBadges, immBadges) => {
    setup(Log, [hp({ delta, damageBreakdown: breakdown, timestamp: FIXED_TS })]);
    expect(q('.log-hp-delta').textContent).toBe(breakdownText);
    expect([...document.querySelectorAll('.log-damage-type')].map((n) => n.textContent)).toEqual(types);
    expect([...document.querySelectorAll('.log-resistance-badge')].map((n) => n.textContent)).toEqual(Array(resBadges).fill('Resistance'));
    expect([...document.querySelectorAll('.log-immunity-badge')].map((n) => n.textContent)).toEqual(Array(immBadges).fill('Immune'));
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
  it('renders a fully THP-absorbed hit with the shield face and temp transition', () => {
    setup(Log, [hp({ delta: 0, tempHpAbsorbed: 8, tempHpBefore: 25, tempHpAfter: 17, timestamp: FIXED_TS })]);
    expect(q('.log-entry')).toHaveClass('log-hp-change', 'log-temp-hp');
    expect(q('.log-icon i')).toHaveClass('fa-shield');
    expect(q('.log-name').textContent).toBe('Damage Absorbed by Temp HP');
    expect(q('.log-hp-details').textContent).toBe('8 damage absorbed by temp HP (25→17)');
  });

  it('renders a partially absorbed damage row with both legs truthful', () => {
    setup(Log, [hp({ delta: -3, currentHp: 22, tempHpAbsorbed: 5, tempHpBefore: 5, tempHpAfter: 0, timestamp: FIXED_TS })]);
    expect(q('.log-entry')).toHaveClass('log-hp-change', 'log-hp-damage');
    expect(q('.log-icon i')).toHaveClass('fa-heart-crack');
    expect(q('.log-name').textContent).toBe('Takes Damage');
    expect(q('.log-hp-details').textContent).toBe('-3 HP 5 absorbed by temp HP (5→0) 22/25 remaining');
  });

  // NPC lane (threshold set): name byte with signed-delta parentheses, NPC details are
  // delta-only (no current/max), and the delta!==0 guard leaves 'Defeated' bare with
  // zero delta while the entry survives (falsy-leg sibling bytes — #842 class).
  // The dead flag is TYPE-SPLIT: a player row's threshold 'dead' byte rides
  // 'Knocked Unconscious' (players at 0 HP are DYING, never 'Defeated').
  it.each([
    ['dead overkill', { threshold: 'dead', delta: -20 }, 'Defeated (-20)', 'log-hp-damage', 'fa-heart-crack', '-20 HP'],
    ['dead player (threshold rides player copy)', { threshold: 'dead', delta: -20, isPlayer: true }, 'Knocked Unconscious (-20)', 'log-hp-damage', 'fa-heart-crack', '-20 HP'],
    ['bloodied', { threshold: 'bloodied', delta: -15 }, 'Bloodied (-15)', 'log-hp-damage', 'fa-heart-crack', '-15 HP'],
    ['recovering heal byte', { threshold: 'recovering', delta: 10 }, 'Recovering (+10)', 'log-healing', 'fa-heart', '+10 HP'],
    ['zero delta drops only the parentheses (neutral polarity, #880 fix)', { threshold: 'dead', delta: 0 }, 'Defeated', 'log-hp-neutral', 'fa-circle-info', '0 HP'],
  ])('renders %s NPC threshold bytes', (_label, overrides, name, polarityCls, iconCls, detailsText) => {
    setup(Log, [hp({ timestamp: FIXED_TS, ...overrides })]);
    expect(q('.log-entry')).toHaveClass('log-hp-change', polarityCls);
    expect(q('.log-icon i')).toHaveClass(iconCls);
    expect(q('.log-name').textContent).toBe(name);
    expect(q('.log-hp-details').textContent).toBe(detailsText);
    expect(q('.log-hp-current')).toBeNull();
  });
});
