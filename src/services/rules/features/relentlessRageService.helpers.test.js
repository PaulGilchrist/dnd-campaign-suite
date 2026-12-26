// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
//
// 2026-12-25 pass: retargeted the case-insensitivity arm row — the old
// '2 * BARBARIAN_LEVEL' face passed even with the hardcoded arm's /i flag
// removed (the generic arm lowercases the field before resolving, so both
// arms yield 22 — the row discriminated nothing). '3 * LEVEL' isolates the
// GENERIC arm's resolver case-insensitivity: a resolver miss would be the
// silent 0 → clamp 1, never 21. All other rows verified as distinct
// discriminator faces; no removals (each it.each row pins one evaluator
// arm; sibling lanes own the clamp/write-budget/gate faces per below).
//
// HELPERS lane: owns heal-expression evaluation END-TO-END through the public
// surface — checkRelentlessRage() intercept → save-result success → committed
// currentHitPoints write. The #1402 dead-export census demoted
// evaluateHealExpression/getRuntimeUsesKey to module-private (zero non-test
// importers; applyDamage.js imports ONLY checkRelentlessRage); the old
// pure-call pins are retired, evaluator outcomes are pinned by the committed
// write. Disk rows (classes.json lv11, both rulesets) feed the drives as REAL
// inputs — invented nothing (#1362/#1399).
//
// LANE BOUNDARIES (cited, never re-pinned):
//  - disk canon text↔expression pairing, pre-prompt gate and DC ladder → the
//    check lane (relentlessRageService.checkRelentlessRage.test.js), which
//    cites THIS file's '#1399 disk law' test NAME for the end-to-end VALUES
//    (name retained verbatim below).
//  - clamp faces (evaluator 0/negative → the WRITE floors at 1, #1403), the
//    full success write budget, exact log bytes, one-shot consume and the
//    promptId guard → the saveResults lane. A ≤0 evaluation is
//    surface-indistinguishable by construction (Math.max(1, heal) collapses
//    every face to the same HP=1 write), so the zero-clamp face is owned
//    there, not duplicated here.
//  - latch key derivation → shared/usesKey.test.js; the 'relentlessRageUses'
//    reader/writer key byte, its single-read census and the 0→1→2 bump
//    sequence are pinned by the strict store fakes (any other key THROWS) and
//    saveResults 'increments uses after save'. This lane's former latch-key
//    test retired as REDUNDANT (2026-12-12 pass).
//  - death-save slot machine → deathSaves lane; addEntry-rejection resilience
//    → errors lane; dismiss hygiene → save-dismissed lane; the dispatcher
//    interception contract → applyDamage.relentlessRage.test.js.
//  - input purity census (#1395) rides EVERY drive: healCommitted snapshots
//    the comp BEFORE the check call and compares after the flush. The former
//    standalone purity test retired into this always-on census (2026-12-12:
//    the helper's old snapshot was taken AFTER the drive and was vacuous —
//    it passed even if comp had been mutated; fixed here).
//
// PRESERVED-CITED-BY: check lane cites '#1399 disk law, both rulesets' (kept
// verbatim). Cross-file removals: none performed (see maintenance summary).
// DETERMINISM: zero dice — every roll is a fixed detail byte authored here.
// NO-CLOCK: checkRelentlessRage resolves ONLY at the save-result prompt seam;
// the flush is a bounded fixed-tick microtask drain (no timers exist).

import { describe, it, expect, vi } from 'vitest';

// ── Load-isolation + seam mocks ──────────────────────────────

const { nextGuid } = vi.hoisted(() => {
  let seq = 0;
  return { nextGuid: () => `test-guid-${++seq}` };
});

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(),
}));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
}));

vi.mock('../../automation/common/savePrompt.js', () => ({
  createSaveListener: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { guid: vi.fn(() => nextGuid()) },
}));

// ── Imports ────────────────────────────────────────────────────

import { checkRelentlessRage } from './relentlessRageService.js';
import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../ui/logService.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import classes5e from '../../../../public/data/classes.json';
import classes2024 from '../../../../public/data/2024/classes.json';

const CAMPAIGN = 'test-campaign';
const NAME = 'TestBarbarian';

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

let saveSeq = 0;
const savePromptId = () => `save-prompt-${++saveSeq}`;

// Strict argument-keyed store fake: unknown owner/key/arity THROWS, so any
// store key the service must not touch — or a renamed latch key — dies here.
const READ_SPEC = {
  activeBuffs: 3,
  relentlessRageUses: 2, // arity-2 quirk — the getRuntimeUsesKey output byte
  hitPoints: 3, // success-leg maxHp for the hp_change row (B3-11) — never written
  activeConditions: 3, // success leg only
};
const WRITE_KEYS = new Set([
  'currentHitPoints',
  'deathSaves',
  'deathFailures',
  'isDead',
  'activeConditions',
  'relentlessRageUses',
]);

function makeStore(seed) {
  const state = { relentlessRageUses: 0, ...seed };
  const reads = [];
  const writes = [];
  runtimeState.getRuntimeValue.mockImplementation((name, key, ...rest) => {
    if (name !== NAME) throw new Error(`helpers lane: unexpected get owner '${name}'`);
    const arity = READ_SPEC[key];
    if (arity === undefined) throw new Error(`helpers lane: unexpected get key '${key}'`);
    if (arity !== rest.length + 2) throw new Error(`helpers lane: unexpected get arity ${rest.length + 2} for '${key}'`);
    if (arity === 3 && rest[0] !== CAMPAIGN) throw new Error(`helpers lane: unexpected get campaign '${rest[0]}'`);
    reads.push(key);
    return state[key];
  });
  runtimeState.setRuntimeValue.mockImplementation((name, key, value, ...rest) => {
    if (name !== NAME) throw new Error(`helpers lane: unexpected set owner '${name}'`);
    if (!WRITE_KEYS.has(key)) throw new Error(`helpers lane: unexpected set key '${key}'`);
    if (rest.length !== 1 || rest[0] !== CAMPAIGN) throw new Error(`helpers lane: unexpected set campaign/arity ${JSON.stringify(rest)} for '${key}'`);
    const stored = Array.isArray(value) ? [...value] : value;
    writes.push([key, stored]);
    state[key] = stored;
    return Promise.resolve();
  });
  return { state, reads, writes };
}

// REAL disk rows (both rulesets): lv11 Barbarian's Relentless Rage automation
// — the evaluator's lawful inputs, programmatic not invented.
const diskRows = [classes5e, classes2024].map(data =>
  data.find(c => c.name === 'Barbarian').class_levels[10].features
    .find(f => f.name === 'Relentless Rage')
);

function computed(healExpression, { level, classLevels } = {}) {
  return {
    name: NAME,
    ...(level === undefined ? {} : { level }),
    allFeatures: [
      {
        name: 'Relentless Rage',
        automation: {
          type: 'reaction_save_heal',
          saveType: 'CON',
          saveDc: 10,
          dcScaling: 0,
          healExpression,
        },
      },
    ],
    ...(classLevels ? { class: { class_levels: classLevels } } : {}),
  };
}

// Drive the public seam: check → save-result success → committed HP write.
// Returns the hp the surface actually committed (evaluator + #1403 clamp).
// The purity census (#1395) rides every drive: snapshot BEFORE the check call.
async function healCommitted(comp) {
  // hitPoints: the B3-11 success-leg maxHp read (hp_change row) — the lane
  // pins the committed HP write, not the row, so any finite seed serves.
  const store = makeStore({ activeBuffs: [{ name: 'Rage', effect: 'stance' }], hitPoints: 88 });
  const creature = { name: NAME, type: 'player', currentHp: 0 };
  createSaveListener.mockImplementation(() => ({ promptId: savePromptId() }));
  logService.addEntry.mockResolvedValue({});

  const before = JSON.parse(JSON.stringify(comp));
  const intercept = checkRelentlessRage(creature, comp, CAMPAIGN);
  expect(intercept).toEqual({ intercepted: true, awaitingSave: true });
  const promptId = createSaveListener.mock.results.at(-1).value.promptId;
  window.dispatchEvent(new CustomEvent('save-result', {
    detail: { promptId, success: true, roll: 17, saveBonus: 8, total: 25 },
  }));
  await flush();

  const hpWrite = store.writes.find(([key]) => key === 'currentHitPoints');
  expect(hpWrite, 'success leg must commit a currentHitPoints write').toBeDefined();
  expect(comp).toEqual(before); // input purity census (#1395)
  return hpWrite[1];
}

// ── Tests ──────────────────────────────────────────────────────

describe('evaluateHealExpression (demoted #1402 — rides the committed HP write)', () => {
  // NAME cited verbatim by the check lane header — keep the phrase intact.
  it('#1399 disk law, both rulesets: numeric literal 1 (5e "drop to 1") and the 2024 "2 * barbarian_level" land exactly — lying bare levels cannot fake the result', async () => {
    expect(diskRows[0].automation.healExpression).toBe(1); // 5e row: NUMBER literal
    expect(diskRows[1].automation.healExpression).toBe('2 * barbarian_level'); // 2024 row

    // 5e: literal 1 beats a lying bare level 11 (typeof arm first, no level chain)
    expect(await healCommitted(computed(1, { level: 11 }))).toBe(1);
    // STRING-shaped '1' via the #1399 numeric-literal arm — 1, NOT the level 11
    expect(await healCommitted(computed('1', { level: 11 }))).toBe(1);
    // 2024: class chain 20 behind lying bare level 3 → 40, never 6, never 20
    expect(await healCommitted(computed('2 * barbarian_level', { level: 3, classLevels: [{ name: 'Barbarian', level: 20 }] }))).toBe(40);
  });

  // One row per distinct evaluator arm face; each rides the committed write.
  it.each([
    { title: 'the hardcoded 2×barbarian_level arm shadows a larger parsed multiplier — 12×11 → 22, never 132', comp: computed('12 * barbarian_level', { level: 11 }), hp: 22 },
    { title: 'the hardcoded arm tolerates a discarded trailing +5 — 22, never 27', comp: computed('2 * barbarian_level + 5', { level: 11 }), hp: 22 },
    { title: 'the generic arm field resolver is case-insensitive — 3×LEVEL = 21 (a resolver miss would be the silent 0 → clamp 1)', comp: computed('3 * LEVEL', { level: 7 }), hp: 21 },
    { title: 'the anchored generic arm resolves the level field — 3×7 = 21', comp: computed('3 * level', { level: 7 }), hp: 21 },
    { title: 'a Barbarian-chain miss falls to the bare level — Fighter 20 ignored, 2×5 = 10, never 40', comp: computed('2 * barbarian_level', { level: 5, classLevels: [{ name: 'Fighter', level: 20 }] }), hp: 10 },
    { title: 'a trailing space defeats the anchored arm → level fallback — 7, not 49', comp: computed('7 * level ', { level: 7 }), hp: 7 },
    { title: 'dice text is unparseable → level fallback — 7, not a fabricated die', comp: computed('1d8+CON', { level: 7 }), hp: 7 },
    { title: 'a falsy expression → level fallback', comp: computed(undefined, { level: 7 }), hp: 7 },
    { title: 'a falsy expression with NO level key bottoms out at the ||1 clamp', comp: computed(undefined), hp: 1 },
  ])('evaluator arm: $title', async ({ comp, hp }) => {
    expect(await healCommitted(comp)).toBe(hp);
  });
});