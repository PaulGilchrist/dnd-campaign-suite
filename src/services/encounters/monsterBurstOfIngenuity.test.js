// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1510: Sphinx of Wonder "Burst of Ingenuity" (reactions[0]) — formerly a
// zero-affordance plain-text row: no automation (§60 gated lane unarmed),
// uses:"2/Day" STRING unparseable by every usage parser (MA-1502 NaN gate →
// zero counter, zero gate), grep-zero consumers app-wide. The Option-B
// conversion arms a gated buff-the-roller reaction
// automation{type:"reaction", trigger:"ability_check_or_save",
// effect:"burst_of_ingenuity", bonus:2, range_ft:30} + numeric uses:2/
// maxUses:2 (guardian_protection MA-1463 byte-twin lane, buff-the-roller
// first): press gates round-latch FIRST (MA-0013 shape) → uses gate (refuses
// at 0 with burst_of_ingenuity_refused, zero spend) → roller gate on the
// sphinx's OWN card-armed cs.targetName seam (MA-0882/MA-1463 press-time
// GM identification — self is RAW-legal, no self_target refusal; an
// already-armed roller refuses already_armed), every refusal LOG-ONLY §235d
// with no latch/uses/buff write. Met → latch + spend AWAITED (CLA-361) →
// ONE-SHOT activeBuffs {effect:'burst_of_ingenuity', saveBonus:2} stamp on
// the ROLLER (MA-1463 oneShot channel) → ONE anchor clock §38
// (expireOnCreatureName=sphinx — unused stamp dies at the sphinx's next
// turn-start, same-round expiry never fires §38) → ability_use spend log.
// The +2 folds + consumes at the roll seams (arm→next-resolve-consume §214,
// clear on roll not press): d20RollComputation.computeD20Roll folds
// check/skill (pendingSkillCheckBonus seam twin); saveProcessing.processNpcSave
// + SavePromptModal fold saves on the live warding_bond saveBonus channel
// (§76). MONSTER_REACTION_USES[burst_of_ingenuity] spends EVERY press
// (MA-0013 shield/jinx spend shape) — 2→1→0 then honest refusals.
//
// Family map (encounters/ monster-feature lanes):
// - Generic gated-reaction chip arm/dispatch: MonsterCardHelpers.gated-reaction.test.js
//   registry generics — this file pins ONLY the burst registry row (registry literal +
//   getGatedMonsterReaction / resolveMonsterGatedReaction dispatcher cited, not re-driven).
// - uses/latch/store machinery generics: monsterAbilityUses.test.js CANON (#1082, family CLOSED
//   #1080-#1083) — cited, generics not re-driven here; this lane pins burst-scoped tuples only.
// - Byte-twin defender lane: monsterGuardianProtection.test.js (MA-1463) owns guardian's
//   self_target refusal — burst differs: SELF IS RAW-LEGAL, so the self-legality leg lives HERE.
// - advisory family CLOSED (#1084-#1090): 30-ft gridless advisory rides the grant log as
//   honest copy only — pinned in the grant description bytes, no separate consumer.
//
// Old→new map (this file, trim passes):
// - 2026-12-11 trim: roller-gate unit test cut to the SELF-legality leg (no_target and
//   already_armed legs are the resolver refusal table's jobs; happy-path roller return is
//   the grant test's). Economy gate it.each cut to the single 0-byte usedRound leg
//   (round/uses refusal bytes are the resolver refusal table's; the spend-tuple pass legs
//   are the grant + second-press tests'). Bonus table drops the bonus:2 pass-through row
//   (disk-row + grant tests pin it end to end). bonus:0 end-to-end + missing-saveBonus
//   stamp CONSOLIDATED into one honest-zero it.each (identical consume/log legs).
// - disk-row pin / registry arm / grant press / refusal table / second-press spread /
//   consume fold / inert guards: kept verbatim (contract pins).
// - 2026-12-25 trim: corrupt-round gate + builder it.each (NaN/'abc'/undefined)
//   consolidated to ONE representative leg each — all three shapes hit the same
//   !Number.isFinite branch, so extra legs pin one line repeatedly with no
//   added confidence. The resolver-level corrupt leg ('abc') stays as-is.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isMonsterBurstOfIngenuityRow,
  burstOfIngenuityBonus,
  burstRollerGate,
  burstOfIngenuityGate,
  buildBurstOfIngenuityBuff,
  consumeBurstOfIngenuityBuff,
  resolveMonsterBurstOfIngenuityRow,
  BURST_OF_INGENUITY_BUFF_NAME,
} from './monsterBurstOfIngenuity.js';
import { getGatedMonsterReaction } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  getAllStoreKeys: vi.fn(() => []),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn(),
  processExpirationList: vi.fn(),
  expireForCreature: vi.fn(),
}));

import { addExpiration } from '../../services/rules/effects/expirationQueue.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const SPHINX = 'Sphinx of Wonder 1';
const ROLLER = 'Bandit 1';
const BYSTANDER = 'Priest 2';
const LATCH_KEY = '_burst_of_ingenuity_usedRound';

const sphinx = monstersData.find(m => m.index === 'sphinx-of-wonder');
const BURST_ROW = sphinx.reactions[0];

function makeCs({ rollerArmed = true } = {}) {
  return {
    round: 3,
    creatures: [
      { name: SPHINX, size: 'Tiny', targetName: rollerArmed ? ROLLER : null },
      { name: ROLLER, size: 'Medium' },
      { name: BYSTANDER, size: 'Medium' },
    ],
  };
}

// Holder-scoped decoy (#1050/#1057): an OFF-LANE burst stamp already living on a
// BYSTANDER must never gate the roller, never spend, never be consumed.
function bystanderDecoy() {
  return buildBurstOfIngenuityBuff(BURST_ROW, SPHINX, 2);
}

function makeDeps({ rollerBuffs = [] } = {}) {
  const store = { buffs: { [ROLLER]: rollerBuffs, [BYSTANDER]: [bystanderDecoy()] }, logs: [], latches: {}, uses: {} };
  const getRV = vi.fn((key, prop) => {
    if (prop === 'activeBuffs') return store.buffs[key] || [];
    return undefined;
  });
  const setRV = vi.fn((key, prop, value) => {
    if (prop === 'activeBuffs') store.buffs[key] = value;
    if (prop === LATCH_KEY) store.latches[key] = value;
    if (prop === 'monsterReactionUses') store.uses[key] = value;
    return Promise.resolve();
  });
  const log = vi.fn((campaign, entry) => { store.logs.push(entry); return Promise.resolve(); });
  return { store, getRV, setRV, log };
}

function resolveCall(overrides = {}) {
  const deps = makeDeps(overrides);
  const call = (cs = makeCs(), currentRound = 3, usedRound = 2, storedUses = {}) => resolveMonsterBurstOfIngenuityRow({
    action: BURST_ROW,
    monsterName: SPHINX,
    campaignName: CAMPAIGN,
    cs,
    currentRound,
    storedUses,
    usedRound,
    latchKey: LATCH_KEY,
    deps: { getRuntimeValue: deps.getRV, setRuntimeValue: deps.setRV, addEntry: deps.log },
  });
  return { ...deps, call };
}

describe('MA-1510 disk row + registry arm', () => {
  it('pins the sphinx-of-wonder Burst of Ingenuity automation byte-shape + numeric uses (MA-1502 string fixed)', () => {
    expect(BURST_ROW.name).toBe('Burst of Ingenuity');
    expect(BURST_ROW.trigger).toBe('The sphinx or another creature within 30 feet makes an ability check or a saving throw.');
    expect(BURST_ROW.description).toBe('The sphinx adds 2 to the roll.');
    expect(BURST_ROW.uses).toBe(2);
    expect(BURST_ROW.maxUses).toBe(2);
    expect(BURST_ROW.automation).toEqual({
      type: 'reaction',
      trigger: 'ability_check_or_save',
      effect: 'burst_of_ingenuity',
      bonus: 2,
      range_ft: 30,
    });
    expect(isMonsterBurstOfIngenuityRow(BURST_ROW)).toBe(true);
    expect(isMonsterBurstOfIngenuityRow({ name: 'Burst of Ingenuity' })).toBe(false);
  });

  it('arms the gated chip via getGatedMonsterReaction (registry lookup keys off automation.effect only; dispatcher seam MonsterCardHelpers.js:2282 cited, generic arm owned by gated-reaction.test.js)', () => {
    const def = getGatedMonsterReaction(BURST_ROW);
    expect(def).toEqual({ effect: 'burst_of_ingenuity', trigger: 'ability_check_or_save', label: 'Burst of Ingenuity', icon: 'fa-lightbulb' });
    expect(getGatedMonsterReaction({ name: 'Burst of Ingenuity' })).toBeNull();
  });
});

describe('MA-1510 roller + economy gates', () => {
  it('roller gate: SELF is RAW-legal ("the sphinx or another creature") — no self_target refusal, unlike the guardian twin (no_target/already_armed press refusals are owned by the refusal table below)', () => {
    const d = makeDeps();
    const selfArmed = { creatures: [{ name: SPHINX, targetName: SPHINX }] };
    expect(burstRollerGate({ cs: selfArmed, monsterName: SPHINX, getRV: d.getRV }).roller.name).toBe(SPHINX);
  });

  it('economy gate: 0-byte usedRound is honest — never a phantom same-round latch', () => {
    expect(burstOfIngenuityGate({ currentRound: 3, usedRound: 0, storedUses: {}, action: BURST_ROW })).toEqual({ ok: true, used: 0, limit: 2 });
  });
});

describe('MA-1510 resolver press', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('grants: press writes AWAITED in order latch→uses→stamp, exact campaign-pinned tuples, verbatim ONE-SHOT +2 stamp on the ROLLER only, ONE anchor clock, exact ability_use log bytes, NO popupHtml, bystander decoy survives', async () => {
    const { store, setRV, call } = resolveCall();
    const result = await call();
    expect(result).toMatchObject({ ok: true, bonus: 2, rollerName: ROLLER, remaining: 1 });
    expect(result.popupHtml).toBeUndefined();

    const [stamp] = store.buffs[ROLLER];
    expect(stamp).toMatchObject({
      effect: 'burst_of_ingenuity',
      name: BURST_OF_INGENUITY_BUFF_NAME,
      saveBonus: 2,
      oneShot: true,
      source: 'Burst of Ingenuity',
      grantedBy: SPHINX,
      grantedToRollTypes: ['check', 'skill', 'save'],
      grantedRound: 3,
    });

    // CLA-361/§39: latch AWAITED before uses spend before the stamp; every tuple campaign-pinned (#1019/#1021/#932).
    expect(setRV.mock.calls).toEqual([
      [SPHINX, LATCH_KEY, 3, CAMPAIGN],
      [SPHINX, 'monsterReactionUses', { burst_of_ingenuity: 1 }, CAMPAIGN],
      [ROLLER, 'activeBuffs', [stamp], CAMPAIGN],
    ]);

    expect(addExpiration).toHaveBeenCalledTimes(1);
    expect(addExpiration.mock.calls[0][0]).toEqual({
      attackerName: SPHINX,
      targetName: ROLLER,
      campaignName: CAMPAIGN,
      rounds: undefined,
      expireOnCreatureName: SPHINX,
      effects: [{ type: 'remove_active_buff', buffName: BURST_OF_INGENUITY_BUFF_NAME }],
    });

    expect(store.logs).toHaveLength(1);
    // §-class banned from the rendered grant copy (the #633/#634
    // semantic-inverse shape); the retained operational clause stays pinned.
    expect(store.logs[0].description).not.toContain('§');
    expect(store.logs[0].description).toContain('30-ft proximity GM-enforced (gridless advisory)');
    expect(store.logs[0]).toMatchObject({
      type: 'ability_use',
      characterName: SPHINX,
      abilityName: 'Burst of Ingenuity',
      description: `${SPHINX} uses Burst of Ingenuity (Reaction) — ${ROLLER} gains +2 on the next ability check or saving throw it makes (consumed on that roll). 30-ft proximity GM-enforced (gridless advisory). 2/Day · 1 left today.`,
    });

    // Holder-scoped: latch/uses key ONLY the card owner; the bystander's decoy stamp survives untouched.
    expect(store.buffs[BYSTANDER]).toHaveLength(1);
    expect(store.buffs[BYSTANDER][0]).toMatchObject({ effect: 'burst_of_ingenuity', grantedRound: 2 });
    expect(store.buffs[SPHINX]).toBeUndefined();
    expect(store.latches[BYSTANDER]).toBeUndefined();
    expect(store.uses[BYSTANDER]).toBeUndefined();
  });

  it.each([
    {
      name: 'round latch refuses FIRST — an unarmed card still answers round, not no_target',
      press: { cs: makeCs({ rollerArmed: false }), currentRound: 3, usedRound: 3, storedUses: {} },
      reason: 'round',
      message: 'Burst of Ingenuity: Reaction already used this round — refused.',
    },
    {
      name: 'uses exhausted at the numeric 2/Day limit',
      press: { cs: makeCs(), currentRound: 3, usedRound: 2, storedUses: { burst_of_ingenuity: 2 } },
      reason: 'uses',
      message: 'Burst of Ingenuity: 2/Day uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.',
    },
    {
      name: 'no roller armed (bystander burst decoy must NOT answer already_armed — the gate reads the armed card only)',
      press: { cs: makeCs({ rollerArmed: false }), currentRound: 3, usedRound: 2, storedUses: {} },
      reason: 'no_target',
      message: `Burst of Ingenuity: ${SPHINX} has no roller armed on the card — arm the creature about to make the ability check or saving throw first (gridless proxy for the RAW 30-ft proximity).`,
    },
    {
      name: 'already-armed roller refuses a double arm (one buff instance per roller)',
      press: { cs: makeCs(), currentRound: 3, usedRound: 2, storedUses: {}, rollerBuffs: [buildBurstOfIngenuityBuff(BURST_ROW, SPHINX, 3)] },
      reason: 'already_armed',
      message: `Burst of Ingenuity: ${ROLLER} is already carrying an armed +2 — one buff instance per roller; refused.`,
    },
  ])('$name — refused log-only §235d with ZERO spend', async ({ press, reason, message }) => {
    const { store, setRV, call } = resolveCall({ rollerBuffs: press.rollerBuffs });
    const r = await call(press.cs, press.currentRound, press.usedRound, press.storedUses);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(reason);
    expect(r.popupHtml).toBeUndefined();
    expect(setRV).not.toHaveBeenCalled();
    expect(addExpiration).not.toHaveBeenCalled();
    expect(store.buffs[ROLLER]).toHaveLength(press.rollerBuffs ? 1 : 0);
    expect(store.buffs[BYSTANDER]).toHaveLength(1);
    expect(store.buffs[BYSTANDER][0].effect).toBe('burst_of_ingenuity');
    const refused = store.logs.filter(l => l.automationType === 'burst_of_ingenuity_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({ type: 'automation', automationDetail: reason, characterName: SPHINX, abilityName: 'Burst of Ingenuity' });
    expect(refused[0].description).toBe(`Burst of Ingenuity refused (${reason}): ${message}`);
  });

  it('second press rides storedUses: spends 1→0 with the spread preserving off-lane bytes, log honest at 0 left today (fresh press owned by the grant test, press-at-0 by the refusal table — 2→1→0 end to end)', async () => {
    const { store, setRV, call } = resolveCall();
    const r = await call(makeCs(), 4, 3, { burst_of_ingenuity: 1, other_reaction: 5 });
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(0);
    const spendWrite = setRV.mock.calls.find(c => c[1] === 'monsterReactionUses');
    expect(spendWrite).toEqual([SPHINX, 'monsterReactionUses', { burst_of_ingenuity: 2, other_reaction: 5 }, CAMPAIGN]);
    // §-class banned from the rendered spend log copy (the #633/#634
    // semantic-inverse shape); the retained operational clause stays pinned.
    expect(store.logs[0].description).not.toContain('§');
    expect(store.logs[0].description).toContain('30-ft proximity GM-enforced (gridless advisory)');
    expect(store.logs[0].description).toBe(`${SPHINX} uses Burst of Ingenuity (Reaction) — ${ROLLER} gains +2 on the next ability check or saving throw it makes (consumed on that roll). 30-ft proximity GM-enforced (gridless advisory). 2/Day · 0 left today.`);
    expect(store.buffs[ROLLER]).toHaveLength(1);
  });
});

describe('MA-1510 roll-seam consume', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('armed roller check folds +2, the strip write is the ONLY store update (co-located warding_bond survives byte-identical), exact applied log bytes — and the same roller then rolls byte-inert zero (clear on roll, not press §214)', () => {
    const other = { effect: 'warding_bond', saveBonus: 1 };
    const buff = buildBurstOfIngenuityBuff(BURST_ROW, SPHINX, 3);
    let buffs = [other, buff];
    getRuntimeValue.mockImplementation(() => buffs);
    setRuntimeValue.mockImplementation((key, prop, value) => { buffs = value; return Promise.resolve(); });

    expect(consumeBurstOfIngenuityBuff(ROLLER, CAMPAIGN, { rollType: 'check', rollName: 'Acrobatics' })).toEqual({ bonus: 2, applied: true });
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue.mock.calls[0]).toEqual([ROLLER, 'activeBuffs', [other], CAMPAIGN]);

    const applied = addEntry.mock.calls[0];
    expect(applied[0]).toBe(CAMPAIGN);
    expect(applied[1]).toMatchObject({
      type: 'automation',
      automationType: 'burst_of_ingenuity_applied',
      characterName: SPHINX,
      targetName: ROLLER,
      abilityName: BURST_OF_INGENUITY_BUFF_NAME,
      description: `Burst of Ingenuity: +2 folded into ${ROLLER}'s check (Acrobatics) — buff consumed.`,
    });

    // ONE-SHOT — store-faithful: the strip already landed, so a second roll is honest zero.
    expect(consumeBurstOfIngenuityBuff(ROLLER, CAMPAIGN, { rollType: 'save', rollName: 'DEX' })).toEqual({ bonus: 0, applied: false });
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  it('initiative NEVER folds (RAW: ability check or saving throw only) — inert guards do not even READ the store; unarmed and null rollers are byte-inert zero', () => {
    getRuntimeValue.mockReturnValue([buildBurstOfIngenuityBuff(BURST_ROW, SPHINX, 3)]);
    expect(consumeBurstOfIngenuityBuff(ROLLER, CAMPAIGN, { rollType: 'initiative' })).toEqual({ bonus: 0, applied: false });
    expect(getRuntimeValue).not.toHaveBeenCalled();
    getRuntimeValue.mockReturnValue([]);
    expect(consumeBurstOfIngenuityBuff(ROLLER, CAMPAIGN, { rollType: 'check' })).toEqual({ bonus: 0, applied: false });
    expect(consumeBurstOfIngenuityBuff(null, CAMPAIGN, { rollType: 'save' })).toEqual({ bonus: 0, applied: false });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// #1091 (fix class #90/#195 zero-is-data + #223 dead-text): the resolver lane's
// gate-precedence pins above already prove round/uses refusals surface the GATE's
// own bytes (the round-first-unarmed-card leg and the uses long-rest-suffix leg —
// suffix text that never existed anywhere else), so the deleted REFUSAL_MESSAGES
// round/uses entries stay structurally unreachable. These legs pin the BONUS side:
// authored numerics (INCLUDING 0) pass through burstOfIngenuityBonus untouched;
// only missing/null/unparseable fall back to the documented RAW +2 default.
describe('#1091 bonus fallback honesty (zero-is-data, Number.isFinite gate)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { name: 'authored bonus:0 stays 0 — never silently upgraded to 2', bonus: 0, expected: 0 },
    { name: 'missing bonus falls back to the documented RAW +2 default', bonus: undefined, expected: 2 },
    { name: 'null bonus is missing-not-zero: documented RAW +2 default', bonus: null, expected: 2 },
    { name: 'MA-1502 unparseable bonus string falls back to the documented RAW +2 default', bonus: 'two', expected: 2 },
  ])('burstOfIngenuityBonus: $name', ({ bonus, expected }) => {
    expect(burstOfIngenuityBonus({ automation: { bonus } })).toBe(expected);
  });

  it.each([
    { name: 'producer-stamped bonus:0 (zero-is-data)', buff: () => buildBurstOfIngenuityBuff({ ...BURST_ROW, automation: { ...BURST_ROW.automation, bonus: 0 } }, SPHINX, 3) },
    { name: 'producer-inconsistent stamp missing saveBonus', buff: () => ({ effect: 'burst_of_ingenuity', grantedBy: SPHINX }) },
  ])('consume of a $name folds and logs honest 0', ({ buff }) => {
    let buffs = [buff()];
    getRuntimeValue.mockReturnValue(buffs);
    setRuntimeValue.mockImplementation((key, prop, value) => { buffs = value; return Promise.resolve(); });
    expect(consumeBurstOfIngenuityBuff(ROLLER, CAMPAIGN, { rollType: 'check' })).toEqual({ bonus: 0, applied: true });
    expect(addEntry.mock.calls[0][1].description).toBe(`Burst of Ingenuity: +0 folded into ${ROLLER}'s check — buff consumed.`);
  });
});

// #1178/S113 — corrupt-round guard pins (the #1174 S107 round-latch family,
// encounters sibling — canonical census: monsterGuardianProtection.js
// guardianProtectionGate). The corrupt pins ride RAW calls (the #1174
// fixture-launder lesson): the `call` helper's `currentRound = 3` default
// launders ONLY undefined — corrupt rounds below are passed explicitly,
// RAW (gate-level, resolver-level, and the exported builder's grantedRound
// stamp face).
describe('MA-1510 corrupt-round guard (#1178/S113 — round_corrupt refusal + grantedRound honest null, zero writes, loud)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // One representative corrupt shape per face: NaN / 'abc' / undefined all
  // hit the SAME !Number.isFinite branch (Number('abc') === Number(undefined)
  // === NaN) — three legs would pin one line three times.
  const BAD_ROUND = 'abc';

  it('burstOfIngenuityGate refuses a non-finite round — round_corrupt, exact message, loud console.error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const gate = burstOfIngenuityGate({ currentRound: BAD_ROUND, usedRound: 2, storedUses: {}, action: BURST_ROW });
      expect(gate).toEqual({ ok: false, reason: 'round_corrupt', message: 'Burst of Ingenuity: the combat round is unreadable — nothing rolled, nothing spent.' });
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(String(errorSpy.mock.calls[0][0])).toContain('[MA-1510] Burst of Ingenuity — corrupt combat round');
      expect(errorSpy.mock.calls[0][1]).toEqual({ currentRound: BAD_ROUND });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('the resolver refuses a corrupt round FIRST — before the roller gate (zero store reads), log-only round_corrupt row, loud console.error', async () => {
    const { store, setRV, getRV, call } = resolveCall();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const r = await call(makeCs(), 'abc', 2, {});
      expect(r).toMatchObject({ ok: false, reason: 'round_corrupt', message: 'Burst of Ingenuity: the combat round is unreadable — nothing rolled, nothing spent.' });
      expect(r.popupHtml).toBeUndefined();
      expect(setRV).not.toHaveBeenCalled();
      expect(getRV).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(store.latches).toEqual({});
      expect(store.buffs[ROLLER]).toHaveLength(0);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(String(errorSpy.mock.calls[0][0])).toContain('[MA-1510] Burst of Ingenuity — corrupt combat round');
      const refused = store.logs.filter(l => l.automationType === 'burst_of_ingenuity_refused');
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({ type: 'automation', automationDetail: 'round_corrupt', characterName: SPHINX, abilityName: 'Burst of Ingenuity' });
      expect(refused[0].description).toBe('Burst of Ingenuity refused (round_corrupt): Burst of Ingenuity: the combat round is unreadable — nothing rolled, nothing spent.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('buildBurstOfIngenuityBuff stamps the grantedRound forensic byte honest null on a non-finite round — never laundered to 0, loud console.error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const buff = buildBurstOfIngenuityBuff(BURST_ROW, SPHINX, BAD_ROUND);
      expect(buff.grantedRound).toBeNull();
      // The rest of the stamp is untouched — the guard touches ONLY the round byte.
      expect(buff.effect).toBe('burst_of_ingenuity');
      expect(buff.saveBonus).toBe(2);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(String(errorSpy.mock.calls[0][0])).toContain('[MA-1510] buildBurstOfIngenuityBuff — corrupt combat round');
      expect(errorSpy.mock.calls[0][1]).toEqual({ monsterName: SPHINX, currentRound: BAD_ROUND });
    } finally {
      errorSpy.mockRestore();
    }
  });
});
