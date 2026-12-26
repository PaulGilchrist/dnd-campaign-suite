// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/* ------------------------------------------------------------------ */
/*  modalSpells.js handleSilence — range/aoe PARSING in isolation     */
/*  (#1471 + fix#107 twin close-out; fixpass#1012 integer gate).      */
/*                                                                     */
/*  BOUNDARY: spellCastService.noformula-modals.test.js owns the       */
/*  silenceTargetSelection hub payload bytes + metaCtx.slotLevel       */
/*  precedence; features/silenceService.test.js owns the #1413 zone    */
/*  lane. THIS file owns ONLY the module's own numeric-first size /    */
/*  feet-mile range parsing plus the no-fallback refusal laws — the    */
/*  silenceService FEET/MILE/RADIUS_TOKEN_RE helpers are module-       */
/*  private there, so this mirror is the sole home of the fixed        */
/*  parser law.                                                        */
/*                                                                     */
/*  LAWS PINNED: (1) numeric-first size — 5e disk area_of_effect.size  */
/*  is NUMBER (the old .match(/(\d+)-foot-radius/) threw TypeError     */
/*  on it); (2) plural feet/miles token set (the old /(\d+)-?foot/     */
/*  matched ZERO plural forms); (3) integer-and-positive size gate     */
/*  (fixpass#1012 — fractional sizes refused, zero fabrication);       */
/*  (4) LOUD refuse of out-of-contract tokens to the documented        */
/*  Silence RAW defaults 120ft range / 20ft sphere (no-fallbacks law   */
/*  — the gate is name==='silence', so any unmatched token is          */
/*  out-of-contract input and must be heard, not swallowed);           */
/*  (5) Class A slot-level guard — a level-less row is refused with    */
/*  { handled: false } + loud error, never a fabricated `|| 2` (#1080); */
/*  (6) guard-first symmetry — a nameless envelope declines with no    */
/*  throw (#1471).                                                     */
/*                                                                     */
/*  FIXTURES: REAL disk rows pulled live (preflight throws on drift):  */
/*  5e Silence range '120 feet' + size NUMBER 20; 2024 Silence size    */
/*  STRING '20-foot-radius'. Off-disk tokens are documented synthetic  */
/*  contract probes — the ledger cites plural-120 and numeric-size as  */
/*  the crash class. Campaign locked 'test-campaign'. NO-CLOCK:        */
/*  parsing is instantaneous; no timers, no state.                     */
/*                                                                     */
/*  MOCKS: modalSpells.js imports exactly {handle} (shapechangeHandler */
/*  ) and {getCombatContext} (damageUtils) — both mocked direct-path   */
/*  and censused times(0): this arm must not touch them. The unit      */
/*  under test stays REAL.                                             */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

vi.mock('../../../../automation/handlers/spells/shapechangeHandler.js', () => ({
  handle: vi.fn(),
}));
vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

import { handleSilence } from './modalSpells.js';
import { handle as shapechangeStub } from '../../../../automation/handlers/spells/shapechangeHandler.js';
import { getCombatContext } from '../../../combat/damageUtils.js';

const CAMPAIGN = 'test-campaign';

/* Preflight: REAL disk bytes or the lane refuses to run. */
const disk5e = spells5e.find(s => s.name === 'Silence');
const disk2024 = spells2024.find(s => s.name === 'Silence');
if (!disk5e || !disk2024) throw new Error('Silence disk row missing — fixtures must be REAL rows');
if (!(typeof disk5e.area_of_effect?.size === 'number')) throw new Error('5e Silence size no longer numeric — crash-class premise drifted');
if (typeof disk2024.area_of_effect?.size !== 'string') throw new Error('2024 Silence size no longer a string — parity premise drifted');

const COMBAT_SUMMARY = { players: [{ name: 'TestWizard' }], creatures: [{ name: 'Goblin1' }] };
const getCombatSummary = vi.fn(() => COMBAT_SUMMARY);

/* Runs handleSilence with a mocked console.error; asserts the loud-error
   count and hands the full result + the error spy to an optional check
   callback (for payload-level / message-content pins) before restoring. */
function run(spell, errorCount, check) {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const result = handleSilence({
      spell,
      metaCtx: {},
      playerStats: { name: 'TestWizard' },
      campaignName: CAMPAIGN,
      getCombatSummary,
    });
    if (check) check(result, errorSpy);
    return result;
  } finally {
    expect(errorSpy).toHaveBeenCalledTimes(errorCount);
    errorSpy.mockRestore();
  }
}

describe('handleSilence size/range parsing + refusal laws (#107 twin)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    /* #1348 arms — same-name inputs, differing honest outputs.
       #1080 Class A: every probe carries the REAL Silence level (disk 5e = 2)
       — the retired `|| 2` tail previously masked the missing face; the
       guard's own refusal is pinned in the Class A test below. */
    { label: 'REAL 5e disk row: numeric area_of_effect.size survives (old .match TypeError killed) and plural-feet range parses', spell: { name: 'Silence', level: disk5e.level, range: disk5e.range, area_of_effect: disk5e.area_of_effect }, range: 120, aoeRadius: 20, errors: 0 },
    { label: 'REAL 2024 disk row: string size and plural-feet range parse with zero loud noise', spell: { name: 'Silence', level: disk2024.level, range: disk2024.range, area_of_effect: disk2024.area_of_effect }, range: 120, aoeRadius: 20, errors: 0 },
    { label: 'plural feet off-disk range parses its own number (old digit-hyphen-foot regex matched ZERO plurals -> silent 120 drop)', spell: { name: 'Silence', level: disk5e.level, range: '60 feet' }, range: 60, aoeRadius: 20, errors: 0 },
    { label: 'abbrev ft range parses', spell: { name: 'Silence', level: disk5e.level, range: '60 ft' }, range: 60, aoeRadius: 20, errors: 0 },
    { label: 'mile range converts honestly (5 miles -> 26400 ft)', spell: { name: 'Silence', level: disk5e.level, range: '5 miles' }, range: 26400, aoeRadius: 20, errors: 0 },
    { label: 'numeric size of another value passes through untouched (no 20-flatten)', spell: { name: 'Silence', level: disk5e.level, range: '120 feet', area_of_effect: { type: 'sphere', size: 60 } }, range: 120, aoeRadius: 60, errors: 0 },
    { label: '2024-style spaced string size parses', spell: { name: 'Silence', level: disk5e.level, area_of_effect: { size: '10-foot Emanation' } }, range: 120, aoeRadius: 10, errors: 0 },
    { label: 'loud-refuse garbage range -> documented 120ft default, error HEARD once', spell: { name: 'Silence', level: disk5e.level, range: 'Self' }, range: 120, aoeRadius: 20, errors: 1 },
    { label: 'loud-refuse non-positive numeric size -> documented 20ft sphere default, error HEARD once', spell: { name: 'Silence', level: disk5e.level, area_of_effect: { size: 0 } }, range: 120, aoeRadius: 20, errors: 1 },
    { label: 'loud-refuse garbage string size -> 20ft sphere default, error HEARD once', spell: { name: 'Silence', level: disk5e.level, area_of_effect: { size: 'huge' } }, range: 120, aoeRadius: 20, errors: 1 },
    { label: 'missing range + missing aoe fall SILENTLY to the documented RAW defaults (null arms precede the loud arms)', spell: { name: 'Silence', level: disk5e.level }, range: 120, aoeRadius: 20, errors: 0 },
  ])('$label', ({ spell, range, aoeRadius, errors }) => {
    const action = run(spell, errors).result.automationPopup.payload.action;
    expect(action).toEqual({ name: 'Silence', automation: { type: 'silence', aoeRadius, range } });
    expect(getCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
    expect(getCombatContext).toHaveBeenCalledTimes(0);
    expect(shapechangeStub).toHaveBeenCalledTimes(0);
  });

  // fixpass#1012 (Theme-1 die family — #1006 Class C follow-on): the
  // finite-and-positive contract ADMITTED FRACTIONAL numeric area sizes
  // (size: 1.5 → a junk 1.5-ft radius riding the payload). Number.isInteger
  // subsumes isFinite — a fractional face is refused here too (loud
  // console.error + the documented 20ft sphere default, zero fabrication:
  // the fractional value rides NOWHERE in the payload, neither the action
  // nor the top-level aoeRadius field the modal reads). Disk truth: ALL
  // 5e aoe rows are integer NUMBERs (2024 rows are strings → the \d+
  // regex arm), so the tightened gate refuses only corrupt data.
  it('fixpass#1012: a FRACTIONAL numeric size (1.5) is refused — loud error naming the value, documented 20ft default, the fraction rides nowhere', () => {
    const action = run({ name: 'Silence', level: disk5e.level, area_of_effect: { type: 'sphere', size: 1.5 } }, 1, (result, errorSpy) => {
      const payload = result.result.automationPopup.payload;
      expect(payload.aoeRadius).toBe(20);
      expect(JSON.stringify(payload)).not.toContain('1.5');
      expect(String(errorSpy.mock.calls[0][0])).toContain('Non-positive/non-integer numeric area_of_effect.size 1.5');
    }).result.automationPopup.payload.action;
    expect(action).toEqual({ name: 'Silence', automation: { type: 'silence', aoeRadius: 20, range: 120 } });
  });

  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
  // retired `|| 2` tail fabricated Silence's base level onto a corrupt cast
  // row. Validate-first refuses a level-less row LOUDLY with { handled:
  // false } — no modal, no roster fetch, no fabricated level.
  it('Class A no-fallback law: a level-less Silence row is loudly refused — { handled: false }, no modal, no roster fetch', () => {
    run({ name: 'Silence' }, 1, (result, errorSpy) => {
      expect(result).toEqual({ handled: false });
      expect(getCombatSummary).toHaveBeenCalledTimes(0);
      expect(String(errorSpy.mock.calls[0][0])).toContain('slot level is missing');
    });
  });

  // #1471 guard-first law: handleSilence carries the `spell.name &&` guard —
  // a nameless envelope declines with NO throw and zero side effects.
  it('#1471 guard-first symmetry: a nameless envelope declines { handled: false } with NO throw and zero side effects', () => {
    run({}, 0, (result) => {
      expect(result).toEqual({ handled: false });
      expect(getCombatSummary).toHaveBeenCalledTimes(0);
    });
  });
});