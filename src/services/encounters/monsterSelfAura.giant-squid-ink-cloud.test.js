// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// MA-0830: Giant Squid Ink Cloud (reactions[0], formerly a zero-affordance
// inert prose row with a cosmetic string uses) — BYTE-TWIN of MA-0813 (Giant
// Octopus): rides the MA-0554 self-aura byte-shape via the SAME registered te
// `ink_cloud` (NOT re-registered) through resolveSelfAuraRow, numeric
// maxUses:1 puts the chip counter on the MA-0020 monsterSpellUses economy,
// and the exhausted second click refuses with `ink_cloud_refused` + zero
// spend/zero te. The 15-ft Cube is modeled honestly at 8-ft centered radius
// (zone.radius_ft); swim-speed move, 1-minute/dispel clock and the
// underwater trigger stay advisory (GM-enforced) on the arm log + popup —
// no wall-clock seam.
//
// selfAura family split (cite-owner convention):
//   monsterSelfAura.test.js              MA-0554 base CANON — isSelfAuraRow
//     truth table, gated arm/spend/refusal machinery, double-spend guard,
//     inert non-zone rows, §70 fallback builders, darkmantle bytes. Never
//     re-driven here (detector legs on disk rows included).
//   monsterSelfAura.ink-cloud.test.js    MA-0813/MA-1251 — ink_cloud te
//     REGISTRATION golden (label/group/slot/description), giant-octopus and
//     octopus disk bytes, ungated zero-spend activation leg.
//   monsterAbilityUses.test.js           CANON #1082 — gate truth table and
//     uses-lane economy (fresh/spent retargeted there per rec #1135).
//   this file                            MA-0830 — giant-squid disk row
//     verbatim bytes + those bytes resolving: 8-ft centered self-arm, 1/Day
//     chip economy end-to-end (store-faithful refusal, zero-applied-must-not-
//     burn). The `ink_cloud_refused` refusal-slug pin lives ONLY here — the
//     ink-cloud lane retired its gated giant-octopus twin as a name/radius
//     substitution of this lifecycle (2026-12-11 pass).
//
// 2026-12-11 drift pass (prose-hygiene commits 904314a00/c8e8ee73c stripped
// internal authoring vocabulary from rendered monster prose): zone.advisory
// re-pinned to the current disk bytes. Sensible rendering — the strip removed
// the §62/§70 modeling notes ("Cube NOT parsed … modeled at centered
// radius", "No vision model"), while the surviving string keeps the rules
// (cube size, heavily-obscured duration + strong-current dispel, swim-speed
// move, trigger precondition, GM-enforced) and the centered-radius modeling
// lives in zone.radius_ft, which the full-row toEqual pins. Trimmed: the
// isSelfAuraRow detector leg (base truth table owns the predicate; the
// lifecycle below proves this row end-to-end — a rejected row fails the
// resolved:true tuple), the reactions-length + actions-name lines (no
// ink-cloud coverage; false-positive risk on future unrelated data edits)
// and the dead store.logs fixture field (tests read addEntry.mock.calls).
// Strengthened: the te-registration pin takes the FULL meta object (duration
// included), matching the sibling lane's exact-bytes style.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveSelfAuraRow } from './monsterSelfAura.js';
import monstersData from '../../../public/data/monsters.json';

const squid = monstersData.find(m => m.name === 'Giant Squid');
const REACTION_ROW = squid.reactions[0];

function makeDeps() {
  const store = {};
  return {
    store,
    registerTargetEffect: vi.fn(),
    getRuntimeValue: vi.fn(() => store.uses || {}),
    setRuntimeValue: vi.fn((c, k, v) => { store.uses = v; return Promise.resolve(); }),
    addEntry: vi.fn(() => Promise.resolve()),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-0830 giant squid disk data shape', () => {
  it('Ink Cloud reaction row carries verbatim self-zone bytes: 8-ft centered radius, numeric maxUses 1, save-less (advisory = current disk bytes)', () => {
    expect(REACTION_ROW.name).toBe('Ink Cloud');
    expect(REACTION_ROW.trigger).toBe('The squid takes damage while underwater.');
    expect(REACTION_ROW.description).toBe('The squid releases ink that fills a 15-foot <strong>Cube</strong> centered on itself, and the squid moves up to its Swim Speed. The Cube is <strong>Heavily Obscured</strong> for 1 minute or until a strong current or similar effect disperses the ink.');
    expect(REACTION_ROW.uses).toBe(1);
    expect(REACTION_ROW.usage).toBe('1/Day');
    expect(REACTION_ROW.maxUses).toBe(1);
    expect(REACTION_ROW.range).toBe('15-foot Cube');
    expect(REACTION_ROW.duration).toBe('1 minute (advisory)');
    // Save-less + no attack roll: the self-aura predicate accepts this row
    // and the save/attack seams never claim it (predicate truth table is
    // base-owned: monsterSelfAura.test.js — never re-proved here).
    expect(REACTION_ROW.save_dc).toBeUndefined();
    expect(REACTION_ROW.attack_bonus).toBeUndefined();
    expect(REACTION_ROW.zone).toEqual({
      self: true,
      radius_ft: 8,
      no_save: true,
      effect_key: 'ink_cloud',
      noun: 'ink',
      advisory: '15-foot Cube, heavily obscured for 1 minute or until a strong current disperses the ink; squid moves up to its Swim Speed; underwater trigger precondition — all GM-enforced.',
    });
  });
});

describe('MA-0830 activation', () => {
  it('day economy: press spends 1/Day, arms ink_cloud te on self radius 8 with advisory + advisory-clock prose; second press refuses ink_cloud_refused with zero extra te and zero extra spend', async () => {
    const deps = makeDeps();
    const setPopupHtml = vi.fn();
    const press = () => resolveSelfAuraRow({
      action: REACTION_ROW,
      monsterName: 'Giant Squid 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: deps.store.uses || {},
      deps,
    });

    // Fresh press: full arm — result tuple, exact te stamp, exact logs, popup.
    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'ink_cloud', radiusFt: 8, remaining: 0 });
    expect(deps.registerTargetEffect).toHaveBeenCalledWith(
      'test-campaign',
      'Giant Squid 1',
      'ink_cloud',
      'Giant Squid 1',
      { radiusFt: 8, noun: 'ink', duration: 'concentration' },
    );
    // Spend persisted to the MA-0020 monsterSpellUses store (never hand-set).
    expect(deps.store.uses).toEqual({ 'Ink Cloud': 1 });
    const logs = deps.addEntry.mock.calls.map(c => c[1]);
    const spend = logs.find(l => l.type === 'ability_use');
    expect(spend.description).toBe('Giant Squid 1 uses Ink Cloud — 1 use spent, 0 left today (resets at dawn, GM-enforced for monsters).');
    const arm = logs.find(l => l.automationType === 'self_aura_armed');
    expect(arm.characterName).toBe('Giant Squid 1');
    expect(arm.description).toMatch(/^Giant Squid 1 Ink Cloud: ink_cloud self aura armed on Giant Squid 1 \(radius 8 ft, no save\)\./);
    expect(arm.description).toContain(REACTION_ROW.zone.advisory);
    expect(arm.description).toMatch(/Duration 1 minute \(advisory\) — GM-enforced\.$/);
    expect(setPopupHtml.mock.calls[0][0]).toMatch(/Ink Cloud — 8-ft Aura/);
    expect(setPopupHtml.mock.calls[0][0]).toMatch(/0 use\(s\) left today/);

    // Exhausted press (store-faithful, no hand-reset): refuse loud, burn zero.
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'exhausted' });
    expect(deps.registerTargetEffect).toHaveBeenCalledTimes(1);
    expect(deps.setRuntimeValue).toHaveBeenCalledTimes(1);
    const refusal = deps.addEntry.mock.calls.map(c => c[1]).find(l => l.automationType === 'ink_cloud_refused');
    expect(refusal.characterName).toBe('Giant Squid 1');
    expect(refusal.description).toBe('Giant Squid 1 has already used Ink Cloud today (1/Day) — Ink Cloud refused. Uses reset at dawn; GM-enforced for monsters.');
    expect(setPopupHtml).toHaveBeenCalledTimes(2);
    expect(setPopupHtml.mock.calls[1][0]).toMatch(/Uses Exhausted/);
    expect(setPopupHtml.mock.calls[1][0]).toContain('Giant Squid 1 has already used Ink Cloud today (1/Day).');
  });
});
