// @maintained-by-ai 2026-12-11
/* ------------------------------------------------------------------ */
/*  helpers.js magic-missile chain — module-direct sole-runner lane   */
/*                                                                    */
/*  FAMILY SPLIT (#1478/#1479): every execution/ consumer lane        */
/*  (noSavePath.test.js, index/earlyReturns/blockChecks lanes)        */
/*  mocks ./helpers.js wholesale, and helpers.test.js is shared-base  */
/*  (zero missile refs — verified). This lane REAL-RUNS the missile   */
/*  helper internals: isMagicMissile, rollTargetMissiles,             */
/*  resolveIgnoreResistance, applyMissileDamage, logMagicMissileSpell */
/*  and executeMagicMissile. The dart ladder is DERIVED from the disk */
/*  rows run LIVE-PATH (run-BK 2026-12-06: hardcoded                 */
/*  getMagicMissileCount DELETED — deriveMagicMissileDarts in         */
/*  core/spellDamageUtils.js reads damage_at_slot_level; the          */
/*  pure-unit lane spellDamageUtils.magicMissileDarts.test.js owns    */
/*  the derivation itself + its loud data-hole throws).               */
/*                                                                    */
/*  BOUNDARY (cited, not duplicated):                                 */
/*   - hub anchor: disk-row routing through executeSpellCast,         */
/*     swallowed rollDamage, hub log envelopes, the spellLevel split, */
/*     ruleset-aware lookupFullSpell, the auto-hit landmine battery   */
/*     (maximized/doubled/rollD20/rollDie/advantage all throw), the   */
/*     2024 upcast hub row and the zero-count target absent ......... */
/*     src/services/rules/spells/spellCastService.missile.test.js    */
/*     (its header delegates THIS lane: dart arithmetic, case gate,   */
/*     empty-distribution guard, Shield gate BOTH arms,               */
/*     resolveIgnoreResistance arms + passives==null throw, dice-     */
/*     queue honesty, decorative-roll discard — four hub tests were   */
/*     REMOVED there 2026-12-11 as redundant against this file, so    */
/*     this file is the sole owner of those faces)                    */
/*   - slotLevel->dart/formula/log ladder at EVERY disk tier, lv1     */
/*     fallback (implicit + explicit-undefined ctx shapes, arity),    */
/*     upcast queue honesty ........                                 */
/*     ./helpers.sp075-magicMissile-upcast.test.js                    */
/*   - delegation gate with mocked delegate (exact forward tuple) ... */
/*     ./noSavePath.test.js (T7)                                      */
/*   - the old healingEdgeCases MM zero-count row was DELETED per its */
/*     disposition header; zeroes-skip-cleanly is owned by this file's */
/*     multi-target test, zero-count-target-absent by the hub row.    */
/*  UNIQUE to this face: shield short-circuit ordering INSIDE         */
/*  applyMissileDamage (before resolveIgnoreResistance — a            */
/*  passives-less caster still cannot throw), the oneShot monster     */
/*  stamp exemption (#1456 RAW gate), resolveIgnoreResistance three   */
/*  arms, the decorative inline-dup roll in logMagicMissileSpell      */
/*  (#1357/58: 'N× 1d4 + 1' parses NULL by REAL diceRoller and is    */
/*  DISCARDED — the queue consumes nothing for it), slotLevel         */
/*  :0-swallow + null-summary fallback, and the count-1 bare-formula */
/*  ternary. The maximized-bake landmine is STRUCTURAL here: the dice */
/*  mock's rollExpressionMaximized THROWS on any call, so every test  */
/*  below fails if a bake ever reaches the auto-hit path; the         */
/*  explicit not-called battery lives at the hub.                     */
/*                                                                    */
/*  DISK EVIDENCE (re-verified 2026-12-11): REAL rows                */
/*  public/data/spells.json + public/data/2024/spells.json, exact     */
/*  name bytes 'Magic Missile', level 1, damage_at_slot_level the     */
/*  AGGREGATE ladder ('3d4 + 3' at lv1 ... '11d4 + 11' at lv9,       */
/*  2026-12-06 data fix) — the (lv+2)× total encodes DART-COUNT       */
/*  scaling at a constant per-dart '1d4 + 1'. description 'three      */
/*  glowing darts' + higher_level 'one more dart for each slot level  */
/*  above 1st' -> ladder darts = 2 + level, verified against disk     */
/*  programmatically, not RAW memory (#1365). No-crit/no-save: disk   */
/*  row carries no dc and auto-hits by text. casting_time differs:    */
/*  5e '1 action' vs 2024 'Action' — forwarded verbatim through the   */
/*  SAME line; pinned once at 5e face. Shield immunity law: the       */
/*  Shield SPELL disk row desc ("...you take no damage from magic     */
/*  missile") is the ONLY whole-volley immunity; the monster          */
/*  Shield-reaction stamp (buildShieldBuff in                          */
/*  components/encounter/MonsterCardHelpers.js) is oneShot AC vs ONE  */
/*  named triggering attack — NOT immunity (#1456).                   */
/*                                                                    */
/*  QUIRK CENSUS (function anchors):                                  */
/*  - isMagicMissile '&&' chain returns undefined for {} and null     */
/*    for {name:null} — falsy-not-false family, golden, console       */
/*    untouched (#1360); a null spell is an unguarded-deref TypeError. */
/*  - executeMagicMissile `metaCtx?.slotLevel || spell.level`         */
/*    :0-swallow arm (defensive-not-bug twin #1454);                  */
/*    `getCombatSummary(...) || { creatures: [] }` falsy fallback.    */
/*  - executeMagicMissile count-1 renders BARE '1d4 + 1' (the         */
/*    missileFormula ternary), no '1×' prefix.                        */
/*  - applyMissileDamage honest read (fixpass#671 INTERCEPT-BLIND     */
/*    census site 9): resolveAppliedDamage — damageDealt on intercept, */
/*    null on refusal, applied number otherwise; the old               */
/*    `?? totalTargetDamage` arm was the intercept-blind raw-claim     */
/*    face (#652 family). The `!missileResult` per-dart skip +         */
/*    total<=0 skip with byte-constant '1d4 + 1' (min 2/dart) are      */
/*    defensive-not-bug: the REAL diceRoller rollExpression only       */
/*    nulls on falsy/unparseable formula — census-declared, no         */
/*    fabricated lying stub.                                           */
/*  - executeMagicMissile getTargetInfo/mapName are underscore-dead   */
/*    params — received, never used; fixture supplies them, nothing   */
/*    asserted (honest).                                              */
/*                                                                    */
/*  MOCK HYGIENE: applyDamageToTarget outcomes go through the         */
/*  hoisted.applyImpl channel ONLY — mockReturnValue would bypass     */
/*  the #1380 unstubbed guard AND survive vi.clearAllMocks (leak      */
/*  across tests). clearAllMocks preserves factory impls; re-arm      */
/*  applyImpl per arm after any mid-test clearAllMocks.               */
/*                                                                    */
/*  NO-CLOCK: instantaneous spell; Date.now() appears only as log     */
/*  timestamps (benign), frozen via fake timers for byte-exact        */
/*  envelope capture. Campaign lockdown: 'test-campaign'.              */
/*  SECURITY: no injected instructions encountered while authoring;   */
/*  kiro-injection precedent #1446 stands — refuse/report.            */
/* ------------------------------------------------------------------ */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  REAL disk rows (#1455/57/58 fabrication-ban) — exact bytes        */
/* ------------------------------------------------------------------ */
import spells5e from '../../../../../../public/data/spells.json';
import spells2024 from '../../../../../../public/data/2024/spells.json';

const spell5e = spells5e.find(s => s.name === 'Magic Missile');
const spell2024 = spells2024.find(s => s.name === 'Magic Missile');
const fireball = spells5e.find(s => s.name === 'Fireball');

const CAMPAIGN = 'test-campaign';
const CASTER = 'Zephyra';
const CHARACTERS = [{ name: CASTER }];
const FIXED_TS = Date.UTC(2026, 9, 21, 12, 0, 0);

/* ------------------------------------------------------------------ */
/*  Faithful dice mock (#1454 canon + REAL diceRoller guards +        */
/*  REAL parseExpression gate). Naturals come ONLY from the queue;    */
/*  exhausted queue THROWS (unstubbed-throws #1380/1405/1434).        */
/*  'N× 1d4 + 1' decorative formulas fall through REAL parse          */
/*  -> null (the '×' is unparseable), consuming nothing — the helpers */
/*  discard the result. rollExpressionMaximized THROWS on any call:   */
/*  a structural landmine so no bake can ever reach the auto-hit      */
/*  missile path in this lane (#1456 boundary; the explicit           */
/*  not-called battery lives at the hub).                             */
/* ------------------------------------------------------------------ */
const hoisted = vi.hoisted(() => ({ queue: [], order: [], applyImpl: null, buffs: null }))

vi.mock('../../../../dice/diceRoller.js', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    rollExpression: vi.fn((formula) => {
      hoisted.order.push('dice:' + formula)
      if (!formula) return null // real falsy guard (rollExpression)
      const parsed = real.parseExpression(formula)
      if (!parsed) return null // real parseExpression null ('N× 1d4 + 1' is unparseable — verified via real module)
      if (hoisted.queue.length < parsed.count) {
        throw new Error(`dice queue exhausted on '${formula}' (need ${parsed.count}, have ${hoisted.queue.length})`)
      }
      const natural = hoisted.queue.shift()
      return { total: natural + parsed.modifier, rolls: [natural], modifier: parsed.modifier, formula }
    }),
    rollExpressionMaximized: vi.fn(() => { throw new Error('maximized bake must never reach auto-hit magic missile (#1456 owns no-crit)') }),
    applyHealingRerollOnes: vi.fn(() => { throw new Error('healing-reroll lane surface (#1455), not missile' ) }),
  }
})

const CS = { creatures: [{ name: 'Goblin A', maxHp: 30, currentHp: 30 }] }

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => { hoisted.order.push('summary'); return CS }),
}))

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn(),
  getRuntimeValue: vi.fn(() => { hoisted.order.push('buffs'); return hoisted.buffs }), // no shield buff by default
}))

vi.mock('../../../../rules/combat/applyDamage.js', () => ({
  // fixpass#630: async stub shape — the engine is async (applyDamage.js:1286);
  // a sync stub hides the un-awaited shape (the census class).
  applyDamageToTarget: vi.fn(async (...args) => {
    hoisted.order.push('apply')
    if (!hoisted.applyImpl) throw new Error('unstubbed applyDamageToTarget — every damage-applying test must define the outcome (#1380)')
    return hoisted.applyImpl(...args)
  }),
}))

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => { hoisted.order.push('log'); return Promise.resolve() }),
}))

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(() => { hoisted.order.push('invis') }),
}))

/* ---------------- SUT (never mocked) ---------------- */
import { isMagicMissile, executeMagicMissile } from './helpers.js';
import { getCombatSummary } from '../../../../../services/encounters/combatData.js';
import { getRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../../../rules/combat/applyDamage.js';
import { rollExpression } from '../../../../dice/diceRoller.js';
import { addEntry } from '../../../../ui/logService.js';
import { endInvisibilityOnHostileAction } from '../../../features/invisibilityService.js';

function makeServices(playerStats = { name: CASTER, automation: { passives: [] } }) {
  return {
    rollDamage: vi.fn(() => { hoisted.order.push('rollDamage') }),
    playerStats,
    getTargetInfo: vi.fn(async () => ({ name: 'Goblin A' })),
    campaignName: CAMPAIGN,
    mapName: null,
    characters: CHARACTERS,
  };
}

describe('helpers.js magic-missile chain — module-direct sole runner', () => {
  let consoleError;

  beforeEach(() => {
    vi.useFakeTimers({ now: FIXED_TS });
    vi.clearAllMocks(); // NOTE: clearAllMocks keeps implementations — taps in factory impls survive
    hoisted.buffs = null;
    hoisted.queue.length = 0;
    hoisted.order.length = 0;
    hoisted.applyImpl = null; // single channel for applyDamage outcomes — never mockReturnValue (header: MOCK HYGIENE)
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    consoleError.mockRestore();
  });

  describe('isMagicMissile — case gate + quirk face', () => {
    it('matches the REAL disk-row name bytes case-insensitively and rejects near-bytes/other disk rows; the && chain returns falsy-not-false and a null spell throws unguarded', () => {
      // disk-faithful names from BOTH ruleset rows
      expect(spell5e.name).toBe('Magic Missile');
      expect(spell2024.name).toBe('Magic Missile');
      expect(isMagicMissile(spell5e)).toBe(true);
      expect(isMagicMissile(spell2024)).toBe(true);
      expect(isMagicMissile({ name: 'magic missile' })).toBe(true);
      expect(isMagicMissile({ name: 'MAGIC MISSILE' })).toBe(true);
      // exact === case-gate trail: near bytes are FALSE (#1457 form)
      expect(isMagicMissile({ name: 'Magic Missile ' })).toBe(false);
      expect(isMagicMissile({ name: 'Magic Missiles' })).toBe(false);
      expect(isMagicMissile(fireball)).toBe(false);
      // quirk face: the '&&' short-circuit yields undefined/null, never false;
      // a null spell is an unguarded-deref TypeError — golden, console untouched.
      expect(isMagicMissile({})).toBeUndefined();
      expect(isMagicMissile({ name: null })).toBeNull();
      expect(() => isMagicMissile(null)).toThrow(TypeError);
      expect(consoleError).not.toHaveBeenCalled();
    });
  });

  describe('Magic Missile dart ladder — DISK-LAW pin (run-BK 2026-12-06: count derived from disk damage_at_slot_level; hardcoded getMagicMissileCount DELETED)', () => {
    it('both ruleset rows carry the (lv+2)d4 + (lv+2) aggregate ladder at tiers 1-9 — the spell TEXT ties dart count to slot level; live-path ladder proven by the cited owners', () => {
      // Disk bytes are the AGGREGATE total ladder (2026-12-06 data fix): tier lv
      // stores (lv+2)d4 + (lv+2) — dart-count scaling at a fixed per-dart '1d4 + 1'.
      // Fixed tier list: a deleted or added disk row fails the byte check loudly.
      for (const lv of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) {
        expect(spell5e.damage.damage_at_slot_level[lv]).toBe(`${Number(lv) + 2}d4 + ${Number(lv) + 2}`);
        expect(spell2024.damage.damage_at_slot_level[lv]).toBe(`${Number(lv) + 2}d4 + ${Number(lv) + 2}`);
      }
      // The dart count is DERIVED from the row (deriveMagicMissileDarts,
      // core/spellDamageUtils.js — pure-unit lane owns the derivation + its loud
      // data-hole throws), and the spell TEXT says so: three darts at 1st level,
      // one more per slot above.
      expect(spell5e.description[0]).toContain('three glowing darts');
      expect(spell2024.description[0]).toContain('three glowing darts');
      expect(spell5e.higher_level[0]).toContain('one more dart for each slot level above 1st');
      expect(spell2024.higher_level[0]).toContain('one more dart for each slot level above 1st');
      // LIVE-PATH owners (cited, not duplicated): every disk tier through
      // executeMagicMissile -> ./helpers.sp075-magicMissile-upcast.test.js
      // (2024 tiers 2-9 full envelope + 5e lv1 fallback both ctx shapes);
      // the hub 5e lv1 + 2024 lv2 rows -> ../spellCastService.missile.test.js;
      // dart rolls inside THIS file (multi-target walks slotLevel 2 -> 4 derived
      // darts live, single-target pins the per-dart '1d4 + 1' formula bytes).
    });
  });

  describe('executeMagicMissile — helper internals', () => {
    it('single target: queue naturals roll per-dart into a rolls ARRAY of dart totals, exact rollDamage/applyDamage/getRuntimeValue tuples, full call ORDER with the logMagicMissileSpell decorative inline-dup roll parsing null and discarded, exact spell-log envelope (shieldImmune silent-undefined golden)', async () => {
      const services = makeServices();
      hoisted.queue.push(1, 4, 3); // naturals -> dart totals 2, 5, 4 (each +1)
      hoisted.applyImpl = () => ({ finalDamage: 5, damageReduced: true }); // resistance-shaped recalc (#1449 element-wise)

      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 3 } }, services);

      // dice: 3 per-dart byte-constant formulas, then the decorative dup in logMagicMissileSpell
      expect(rollExpression.mock.calls).toEqual([['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['3× 1d4 + 1']]);
      // full-set exact payload, arity 1: rolls is a DARTS ARRAY of per-dart totals, not a scalar
      expect(services.rollDamage).toHaveBeenCalledTimes(1);
      expect(services.rollDamage.mock.calls[0]).toEqual([{
        name: 'Magic Missile (Goblin A)',
        formula: '3× 1d4 + 1',
        total: 11,
        rolls: [2, 5, 4],
        modifier: 0,
        context: { targetName: 'Goblin A', isAutoDamage: true, damageType: 'Force', isAutoHit: true },
      }]);
      // combatSummary identity + exact 5-tuple; ignoreResistance false from empty passives (resolveIgnoreResistance some-scan)
      expect(getCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
      expect(getRuntimeValue.mock.calls).toEqual([['Goblin A', 'activeBuffs', CAMPAIGN]]);
      expect(applyDamageToTarget).toHaveBeenCalledWith(CS, 'Goblin A', 11, ['Force'], { campaignName: CAMPAIGN, characters: CHARACTERS, ignoreResistance: false, attackerName: CASTER });
      expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith(CASTER, CAMPAIGN);
      // darts (rollTargetMissiles) precede buffs/apply (applyMissileDamage), then invis/rollDamage
      // -> the decorative dup (parses null, DISCARDED) -> addEntry
      expect(hoisted.order).toEqual(['summary', 'dice:1d4 + 1', 'dice:1d4 + 1', 'dice:1d4 + 1', 'buffs', 'apply', 'invis', 'rollDamage', 'dice:3× 1d4 + 1', 'log']);
      // exact spell-log envelope, exact key-set (toStrictEqual pins key PRESENCE),
      // frozen timestamp, 5e casting_time byte '1 action'
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry.mock.calls[0][0]).toBe(CAMPAIGN);
      expect(addEntry.mock.calls[0][1]).toStrictEqual({
        type: 'spell',
        characterName: CASTER,
        spellName: 'Magic Missile',
        spellLevel: 1,
        castingTime: '1 action',
        missileCount: 3,
        missileDamage: '1d4 + 1',
        damageType: 'Force',
        targets: [{ name: 'Goblin A', missiles: 3, rawDamage: 11, finalDamage: 5, shieldImmune: undefined }], // silent-undefined (getRuntimeValue null -> ?.some), NOT false — golden (#1469/#1480)
        totalRawDamage: 11,
        totalFinalDamage: 5,
        timestamp: FIXED_TS,
      });
      expect(consoleError).not.toHaveBeenCalled();
    });

    // fixpass#671 (INTERCEPT-BLIND census site 9 pin): the dart volley CAN
    // target a player ally — gateMagicMissile (spellGates.js:581-595) offers
    // every present creature via getCsAndTargets (no type filter) — so an
    // interceptor can absorb a dart-driven drop-to-0. Mutants: revert the gate
    // to `applyResult.finalDamage > 0` → the decoy 0 silences the invisibility
    // claim (RED); revert the value to `?? totalTargetDamage` → the decoy 0
    // stamps the spell log (RED).
    it('intercepted dart volley: invisibility fires on damageDealt and the spell log carries the applied amount, not the decoy (#671)', async () => {
      const services = makeServices();
      hoisted.queue.push(1, 4, 3); // naturals -> dart totals 2, 5, 4 (each +1) = 11 raw
      // Synchronous-intercept shape (applyDamage.js:852): DECOY finalDamage: 0,
      // the applied amount riding damageDealt.
      hoisted.applyImpl = () => ({ intercepted: true, finalDamage: 0, newHp: 1, oldHp: 6, damageDealt: 5, interceptedFeature: 'Undying Sentinel' });

      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 3 } }, services);

      expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith(CASTER, CAMPAIGN);
      expect(addEntry.mock.calls[0][1].targets).toStrictEqual([
        { name: 'Goblin A', missiles: 3, rawDamage: 11, finalDamage: 5, shieldImmune: undefined }, // silent-undefined golden (#1469/#1480)
      ]);
      expect(addEntry.mock.calls[0][1].totalFinalDamage).toBe(5);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('multi-target allocation walks distribution order, zeroes skip cleanly (no dice, no damage), a count-1 target renders the BARE formula (missileFormula ternary), and the decorative roll is SLOT-derived not allocation-summed', async () => {
      const services = makeServices();
      hoisted.queue.push(2, 2, 1); // A darts 3+3=6, B dart 1+1=2; Ogre(0) consumes nothing
      hoisted.applyImpl = (_cs, targetName) => (targetName === 'Goblin A'
        ? { finalDamage: 3, damageReduced: true }
        : { finalDamage: 2, damageReduced: false });

      await executeMagicMissile(spell5e, { slotLevel: 2, magicMissileDistribution: { 'Goblin A': 2, Ogre: 0, 'Goblin B': 1 } }, services);

      // dice consumed strictly in distribution order; Ogre's zero arm fires BEFORE any roll
      expect(rollExpression.mock.calls).toEqual([['1d4 + 1'], ['1d4 + 1'], ['1d4 + 1'], ['4× 1d4 + 1']]);
      expect(services.rollDamage.mock.calls.map(c => c[0])).toEqual([
        { name: 'Magic Missile (Goblin A)', formula: '2× 1d4 + 1', total: 6, rolls: [3, 3], modifier: 0, context: { targetName: 'Goblin A', isAutoDamage: true, damageType: 'Force', isAutoHit: true } },
        { name: 'Magic Missile (Goblin B)', formula: '1d4 + 1', total: 2, rolls: [2], modifier: 0, context: { targetName: 'Goblin B', isAutoDamage: true, damageType: 'Force', isAutoHit: true } },
      ]);
      expect(applyDamageToTarget.mock.calls.map(c => [c[1], c[2]])).toEqual([['Goblin A', 6], ['Goblin B', 2]]);
      // log: slot-derived missileCount 4 (ladder owned by sp075 lane, cited) vs only 3 darts actually rolled
      expect(addEntry.mock.calls[0][1].targets).toStrictEqual([
        { name: 'Goblin A', missiles: 2, rawDamage: 6, finalDamage: 3, shieldImmune: undefined },
        { name: 'Goblin B', missiles: 1, rawDamage: 2, finalDamage: 2, shieldImmune: undefined },
      ]);
      expect(addEntry.mock.calls[0][1].missileCount).toBe(4);
      expect(addEntry.mock.calls[0][1].spellLevel).toBe(2);
      expect(addEntry.mock.calls[0][1].totalRawDamage).toBe(8);
      expect(addEntry.mock.calls[0][1].totalFinalDamage).toBe(5);
    });

    it('returns undefined before ANY side effect when distribution is absent or empty (executeMagicMissile guard)', async () => {
      const absent = makeServices();
      expect(await executeMagicMissile(spell5e, undefined, absent)).toBeUndefined();
      await executeMagicMissile(spell5e, {}, absent);
      await executeMagicMissile(spell5e, { slotLevel: 3, magicMissileDistribution: {} }, absent);

      expect(rollExpression).not.toHaveBeenCalled();
      expect(getCombatSummary).not.toHaveBeenCalled();
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(absent.rollDamage).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('#1456 disk law: the Shield SPELL buff (toggleBuff bytes — name "Shield", effect "shield", NO oneShot) short-circuits INSIDE applyMissileDamage before ignore-resistance resolution: applyDamage unreached, passives-missing caster still never throws, darts and rollDamage still fire at full raw total, log spells shieldImmune with zero final damage', async () => {
      // Disk law (Shield SPELL disk row desc): "...and you take no damage from
      // magic missile" — blanket MM immunity is the Shield SPELL's own grant; the
      // same-name monster reaction is NOT it (next row). playerStats WITHOUT
      // automation.passives proves the short-circuit precedes resolveIgnore-
      // Resistance (direct-face ordering).
      const services = makeServices({ name: CASTER });
      hoisted.queue.push(3, 2); // dart totals 4 + 3 = 7
      hoisted.buffs = [{ name: 'Shield', effect: 'shield', sourceCharacter: CASTER }];

      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 2 } }, services);

      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
      expect(services.rollDamage.mock.calls[0][0].total).toBe(7); // cosmetic full-total roll survives the shield
      expect(addEntry.mock.calls[0][1].targets).toStrictEqual([{ name: 'Goblin A', missiles: 2, rawDamage: 7, finalDamage: 0, shieldImmune: true }]);
      expect(addEntry.mock.calls[0][1].totalFinalDamage).toBe(0);
    });

    it('#1456 RAW gate: a MONSTER shield-reaction stamp (buildShieldBuff bytes — oneShot:true, +5 AC vs ONE named triggering attack) does NOT grant whole-volley missile immunity — all dart damage flows through applyDamageToTarget, shieldImmune:false', async () => {
      // Monster Stamp disk law (buildShieldBuff in components/encounter/
      // MonsterCardHelpers.js + MA-1170 comment): the authored reaction row grants
      // acBonus against the triggering attack only — the Magic Missile immunity is
      // text reserved to the Shield spell disk row.
      // PRE-FIX capture: these stamp bytes zeroed the volley (applyDamage unreached,
      // shieldImmune:true) — full-missile-immunity-vs-RAW, the #1456 bug.
      const services = makeServices();
      hoisted.queue.push(3, 2); // dart totals 4 + 3 = 7
      hoisted.buffs = [{ effect: 'shield', acBonus: 5, oneShot: true, source: 'Shield', vsAttack: `${CASTER}:Magic Missile`, appliedRoundContext: { d20: 12, total: 14, targetAc: 11 }, timestamp: FIXED_TS }];
      hoisted.applyImpl = () => ({ finalDamage: 7, damageReduced: false });

      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 2 } }, services);

      expect(applyDamageToTarget).toHaveBeenCalledWith(CS, 'Goblin A', 7, ['Force'], { campaignName: CAMPAIGN, characters: CHARACTERS, ignoreResistance: false, attackerName: CASTER });
      expect(endInvisibilityOnHostileAction).toHaveBeenCalled();
      expect(addEntry.mock.calls[0][1].targets).toStrictEqual([{ name: 'Goblin A', missiles: 2, rawDamage: 7, finalDamage: 7, shieldImmune: false }]);
      expect(addEntry.mock.calls[0][1].totalFinalDamage).toBe(7);
    });

    it('resolveIgnoreResistance: only a SINGLE passive carrying BOTH auto_effect type AND ignore_resistance effect flips the forwarded flag — a split pair does NOT; missing passives THROWS with console.error after the dart was already rolled (alive direct; hub face REVISED fix#300 — fix#126 degrade un-shadowed the guard, see missile.test.js header)', async () => {
      const services = makeServices({ name: CASTER, automation: { passives: [{ type: 'auto_effect', effect: 'ignore_immunity' }, { type: 'feat', effect: 'ignore_resistance' }] } });
      hoisted.queue.push(2);
      hoisted.applyImpl = () => ({ finalDamage: 3, damageReduced: false });
      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 1 } }, services);
      expect(applyDamageToTarget.mock.calls[0][4]).toEqual({ campaignName: CAMPAIGN, characters: CHARACTERS, ignoreResistance: false, attackerName: CASTER });

      vi.clearAllMocks();
      hoisted.queue.length = 0;
      services.playerStats.automation.passives = [{ type: 'auto_effect', effect: 'ignore_resistance' }];
      hoisted.queue.push(1);
      hoisted.applyImpl = () => ({ finalDamage: 3, damageReduced: false }); // re-arm per arm — no cross-arm dependence
      await executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 1 } }, services);
      expect(applyDamageToTarget.mock.calls[0][4]).toEqual({ campaignName: CAMPAIGN, characters: CHARACTERS, ignoreResistance: true, attackerName: CASTER });

      vi.clearAllMocks();
      hoisted.queue.length = 0;
      hoisted.queue.push(3);
      const naked = makeServices({ name: CASTER }); // no automation at all
      await expect(executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 1 } }, naked))
        .rejects.toThrow('playerStats.automation.passives is required for ignore resistance check');
      // honest partial-side-effect pin: the dart ROLLED before the guard rejected — nothing downstream fired
      expect(rollExpression.mock.calls).toEqual([['1d4 + 1']]);
      expect(naked.rollDamage).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith('[spellCast] executeMagicMissile: playerStats.automation.passives is missing');
    });

    it('metaCtx.slotLevel 0 is :0-swallowed to spell.level 1 and a null summary substitutes { creatures: [] } before forwarding', async () => {
      const services = makeServices();
      hoisted.queue.push(1); // dart total 2
      hoisted.applyImpl = () => ({ finalDamage: 2, damageReduced: false });
      getCombatSummary.mockReturnValueOnce(null);

      await executeMagicMissile(spell5e, { slotLevel: 0, magicMissileDistribution: { 'Goblin A': 1 } }, services);

      // 0 || spell.level -> 1 -> 3 missiles -> decorative '3×', while the allocated single dart stays byte-bare (missileFormula ternary)
      expect(rollExpression.mock.calls).toEqual([['1d4 + 1'], ['3× 1d4 + 1']]);
      expect(services.rollDamage.mock.calls[0][0]).toEqual({ name: 'Magic Missile (Goblin A)', formula: '1d4 + 1', total: 2, rolls: [2], modifier: 0, context: { targetName: 'Goblin A', isAutoDamage: true, damageType: 'Force', isAutoHit: true } });
      expect(applyDamageToTarget.mock.calls[0][0]).toEqual({ creatures: [] });
      expect(addEntry.mock.calls[0][1].spellLevel).toBe(1);
      expect(addEntry.mock.calls[0][1].missileCount).toBe(3);
    });

    it('exhausted dice queue throws: the helper rolls EVERY allocated dart through rollExpression and never fabricates totals (rollTargetMissiles loop honesty)', async () => {
      const services = makeServices();
      hoisted.queue.push(1); // only 1 natural for 3 darts
      await expect(executeMagicMissile(spell5e, { magicMissileDistribution: { 'Goblin A': 3 } }, services)).rejects.toThrow(/queue exhausted on '1d4 \+ 1'/);
      expect(services.rollDamage).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
