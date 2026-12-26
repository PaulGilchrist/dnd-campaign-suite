// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1488 lane: Spectator "Spell Reflection" gated reaction — disk row
// automation {type:"reaction", effect:"spell_reflection", dcSuccess:"none"}
// arms the chip; press runs round-latch → two-faced spell identity → uses →
// caster-active → latch+spend AWAITED (CLA-361) → caster DEX save vs DC 12
// (createSaveListener seam, cites conditionSaveService CANON #1005) → 3d6
// Force, computeDamageAfterSave 'none' pays ZERO on success (MV-20 half-leak
// kill) → lastAttack identity stamp → spend log. Refusals log-only, popupHtml
// NEVER, zero-write (§235d).
//
// Cites: two-faced trigger is THIS file's contract (target-swap/redirect
// semantics own #1000; absorption-vs-reflection axis owned archlich #1087 —
// verified distinct, its disk row has NO automation and is used here only as
// a loud byte-inert decoy #948). thunderbird #2018 owns the advisory-decoy
// shape; getGatedMonsterReaction(spell_reflection) arm-key owned HERE.
// Round-latch-before-identity order cites turnState seams #1070/#0013 shape
// (round is a round counter, never wall-clock — no timers, per app MANDATE).
//
// Coverage map (7 blocks / 23 runs):
//  T1 row identity + arm-key + spec leg + admitted identity faces (unit)
//  T2 full miss+FAILED-save press — incl. the CLA-361 write-order pin
//  T3 save-SUCCESS pays ZERO — top-level + AoE targetResults fold (§893)
//  T4 refusal census it.each — every reason token: log-only, zero writes
//  T5 corrupt-round finiteness guard — NaN / 'abc' / undefined ride RAW
//  T6 re-press of the stamped attack refuses reacted, spend stays 1
//  T7 non-reflection rows byte-inert, default transports never touched
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSpellReflectionRow,
  spellReflectionIdentityRefusal,
  spellReflectionSpec,
  resolveMonsterSpellReflectionRow,
} from './monsterSpellReflection.js';
import { getGatedMonsterReaction } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
import { setRuntimeValue as moduleSetRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry as moduleAddEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';
const SPECTATOR = 'Spectator 1';
const CASTER = 'AberrantSorcerer';
const LATCH_KEY = '_spell_reflection_usedRound';

// Disk rows BY NAME, programmatic (#1086): the spectator row is the contract,
// the archlich "Spell Absorption" row (distinct mechanic #1087, no automation
// on disk) is the near-miss decoy.
const REFLECT_ROW = monstersData.find(m => m.index === 'spectator').reactions.find(r => r.name === 'Spell Reflection');
const ABSORPTION_DECOY = monstersData.find(m => m.index === 'archlich').reactions.find(r => r.name === 'Spell Absorption');

function spellAttackMiss({ targetName = SPECTATOR, attackerName = CASTER, ...rest } = {}) {
  return {
    rollType: 'spell-attack',
    attackerName,
    targetName,
    attackName: 'Fire Bolt',
    d20: 5,
    bonus: 6,
    total: 11,
    targetAc: 14,
    hit: false,
    damageSchool: 'evocation',
    timestamp: 1,
    ...rest,
  };
}

function spellSaveSuccess({ targetName = SPECTATOR, attackerName = CASTER, ...rest } = {}) {
  return {
    rollType: 'spell-save',
    attackerName,
    targetName,
    attackName: 'Fireball',
    saveType: 'DEX',
    saveDc: 12,
    saveResult: 'success',
    damageSchool: 'evocation',
    timestamp: 1,
    ...rest,
  };
}

function makeCs({ casterActive = true } = {}) {
  return {
    round: 3,
    creatures: [
      { name: SPECTATOR, type: 'npc', size: 'Medium', currentHp: 45 },
      { name: CASTER, type: 'player', currentHp: casterActive ? 41 : 0 },
    ],
  };
}

function makeDeps() {
  // store.ops is the WRITE/PROMPT LEDGER — one token per setRuntimeValue /
  // save-prompt / roll call, in call order. T2 pins the CLA-361 sequence with
  // it (latch+spend BEFORE the prompt); refusals assert nothing else moved.
  const store = { latches: {}, uses: {}, campaign: {}, ops: [], logs: [] };
  const setRV = vi.fn((key, prop, value) => {
    if (prop === LATCH_KEY) store.latches[key] = value;
    if (prop === 'monsterReactionUses') store.uses[key] = value;
    if (key === 'campaign') store.campaign[prop] = value;
    store.ops.push(prop === LATCH_KEY ? 'latch' : prop === 'monsterReactionUses' ? 'spend' : prop === 'lastAttack' ? 'stamp' : `write:${prop}`);
    return Promise.resolve();
  });
  const log = vi.fn((campaign, entry) => { store.logs.push(entry); return Promise.resolve(); });
  const createSaveListener = vi.fn(() => ({
    promptId: 'p1',
    promise: Promise.resolve({ success: false, roll: 4, saveBonus: 0, total: 4, saveDc: 12, saveType: 'DEX' }),
  }));
  const rollExpression = vi.fn(() => { store.ops.push('roll'); return { total: 11, rolls: [3, 4, 4] }; });
  const applyDamageToTarget = vi.fn(() => Promise.resolve({ ok: true }));
  return { store, setRV, log, createSaveListener, rollExpression, applyDamageToTarget };
}

function resolveCall(deps = makeDeps()) {
  const call = (lastAttack, opts = {}) => {
    const { cs = makeCs(), storedUses = {}, usedRound = 2, saveSuccess = false, action = REFLECT_ROW } = opts;
    // currentRound rides RAW through an `in` check, NOT a destructuring
    // default — a default would LAUNCH undefined → 3, laundering the exact
    // corrupt face (#1166[a] fixture-launder shape) T5 needs to pin.
    const currentRound = 'currentRound' in opts ? opts.currentRound : 3;
    deps.createSaveListener.mockImplementationOnce(() => {
      deps.store.ops.push('save');
      return {
        promptId: 'p1',
        promise: Promise.resolve({ success: saveSuccess, roll: saveSuccess ? 16 : 4, saveBonus: 0, total: saveSuccess ? 16 : 4, saveDc: 12, saveType: 'DEX' }),
      };
    });
    return resolveMonsterSpellReflectionRow({
      action,
      monsterName: SPECTATOR,
      campaignName: CAMPAIGN,
      lastAttack,
      cs,
      currentRound,
      storedUses,
      usedRound,
      latchKey: LATCH_KEY,
      deps: { setRuntimeValue: deps.setRV, addEntry: deps.log, createSaveListener: deps.createSaveListener, rollExpression: deps.rollExpression, applyDamageToTarget: deps.applyDamageToTarget },
    });
  };
  return { ...deps, call };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1488 row identity arms the gated chip', () => {
  it('disk row carries the effect-keyed automation, dc_success "none" half-leak kill, and spec numerics the press reads', () => {
    expect(REFLECT_ROW.automation).toMatchObject({ type: 'reaction', trigger: 'spell_miss_or_save_success', effect: 'spell_reflection' });
    expect(REFLECT_ROW.automation.dcSuccess).toBe('none'); // the old default "half" is the MV-20 leak
    expect(spellReflectionSpec(REFLECT_ROW).spec).toEqual({ saveDc: 12, formula: '3d6', saveType: 'DEX', damageType: 'Force', dcSuccess: 'none' });
    expect(REFLECT_ROW.usage).toBe('At Will');
    expect(REFLECT_ROW.uses).toBe(999);

    expect(isMonsterSpellReflectionRow(REFLECT_ROW)).toBe(true);
    expect(isMonsterSpellReflectionRow({ name: 'Spell Reflection' })).toBe(false); // pre-fix ungated save-shell shape must NOT arm
    expect(isMonsterSpellReflectionRow(ABSORPTION_DECOY)).toBe(false); // archlich absorption is a distinct mechanic #1087

    expect(getGatedMonsterReaction(REFLECT_ROW)).toEqual({ effect: 'spell_reflection', trigger: 'spell_miss_or_save_success', label: 'Spell Reflection', icon: 'fa-arrows-turn-right' });
    expect(getGatedMonsterReaction({ name: 'Spell Reflection' })).toBeNull();

    // The automation-level save_dc key does NOT stand in for automation.saveDc
    // — never a baked DC (the missing-DC 'spec' refusal leg is censused T4).
    expect(spellReflectionSpec({ automation: { type: 'reaction', effect: 'spell_reflection', save_dc: 12 } }).reason).toBe('spec');

    // Admitted identity faces beyond rollType (byte-mirror of the MA-0013
    // isSpellOriginLastAttack seam): attackType 'spell' and a damageSchool
    // both mark spell-origin even on a plain weapon rollType.
    expect(spellReflectionIdentityRefusal({ attackType: 'spell', targetName: SPECTATOR, hit: false, attackerName: CASTER }, SPECTATOR)).toBeNull();
    expect(spellReflectionIdentityRefusal({ rollType: 'attack', damageSchool: 'necrotic', targetName: SPECTATOR, hit: false, attackerName: CASTER }, SPECTATOR)).toBeNull();
  });
});

describe('MA-1488 press flow', () => {
  it('miss face + FAILED save: pre-resolve latch+spend, caster DEX prompt vs DC 12 dc_success none, full 3d6 hp_change, identity stamp, spend log, popupHtml never', async () => {
    const { store, call, createSaveListener, applyDamageToTarget } = resolveCall();
    const result = await call(spellAttackMiss());
    expect(result.ok).toBe(true);
    // saveSuccess return field removed (saveSuccess-unification ruling): the
    // save outcome is carried by the damage log row + lastAttack stamp.
    expect(result).not.toHaveProperty('saveSuccess');
    expect(result.finalDamage).toBe(11);
    expect(result.remaining).toBe(998);

    // CLA-361 order: latch + spend land BEFORE the save prompt is even
    // created, so a thrown save/damage step cannot leave the Reaction
    // refirable within the round (the write ledger, in call order).
    expect(store.ops).toEqual(['latch', 'spend', 'save', 'roll', 'stamp']);

    expect(createSaveListener.mock.calls[0][1]).toMatchObject({ targetName: CASTER, attackerName: SPECTATOR, saveType: 'DEX', saveDc: 12, dcSuccess: 'none', damageFormula: '3d6', damageType: 'Force', sourceName: 'Spell Reflection' });

    expect(store.latches[SPECTATOR]).toBe(3);
    expect(store.uses[SPECTATOR].spell_reflection).toBe(1);
    expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
    expect(applyDamageToTarget.mock.calls[0][1]).toBe(CASTER);
    expect(applyDamageToTarget.mock.calls[0][2]).toBe(11);

    expect(store.campaign.lastAttack).toMatchObject({ spellReflectionResolved: true, reflectedBy: SPECTATOR, reflectionTarget: CASTER, reflectionSaveSuccess: false, reflectionDamage: 11 });
    expect(store.logs.some(l => l.type === 'roll' && l.rollType === 'damage' && l.name === 'Spell Reflection Damage')).toBe(true);
    expect(store.logs.some(l => l.type === 'ability_use' && l.characterName === SPECTATOR)).toBe(true);
    expect(store.logs.every(l => l.popupHtml === undefined)).toBe(true);
  });

  it('save SUCCESS pays ZERO (top-level face and AoE targetResults fold) — spend still honest, no dice applied', async () => {
    const top = resolveCall();
    const r1 = await top.call(spellSaveSuccess(), { saveSuccess: true });
    expect(r1.ok).toBe(true);
    expect(r1.finalDamage).toBe(0);
    expect(top.applyDamageToTarget).not.toHaveBeenCalled();
    expect(top.store.uses[SPECTATOR].spell_reflection).toBe(1);
    expect(top.store.campaign.lastAttack).toMatchObject({ reflectionSaveSuccess: true, reflectionDamage: 0 });
    const rollLog = top.store.logs.find(l => l.type === 'roll' && l.rollType === 'damage');
    expect(rollLog.description).toContain('SUCCEEDED');
    expect(rollLog.description).toContain('0 damage');

    // AoE twin (§893 fold): Fireball aimed at the party, spectator folds save.
    const aoe = resolveCall();
    const r2 = await aoe.call(spellSaveSuccess({ targetName: 'Party of 4', saveResult: undefined, targetResults: [{ targetName: 'Bandit 1', saveResult: 'failure' }, { targetName: SPECTATOR, saveResult: 'success' }] }), { saveSuccess: true });
    expect(r2.ok).toBe(true);
    expect(r2.finalDamage).toBe(0);
    expect(aoe.applyDamageToTarget).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'nothing pending', lastAttack: null, ctx: {}, reason: 'no_pending_attack' },
    { name: 'weapon-form attack', lastAttack: { rollType: 'attack', targetName: SPECTATOR, hit: false, attackerName: CASTER }, ctx: {}, reason: 'spell' }, // admit-gate: only spell-origin answers
    { name: 'spell aimed elsewhere', lastAttack: spellAttackMiss({ targetName: 'Bandit 1' }), ctx: {}, reason: 'trigger' },
    { name: 'spell hit', lastAttack: spellAttackMiss({ hit: true, actualDamage: 7 }), ctx: {}, reason: 'outcome' },
    { name: 'save failed', lastAttack: spellSaveSuccess({ saveResult: 'failure' }), ctx: {}, reason: 'outcome' },
    { name: 'AoE fold failed', lastAttack: spellSaveSuccess({ targetName: 'Party of 4', saveResult: undefined, targetResults: [{ targetName: SPECTATOR, saveResult: 'failure' }] }), ctx: {}, reason: 'outcome' },
    { name: 'self-targeted spell', lastAttack: spellAttackMiss({ attackerName: SPECTATOR }), ctx: {}, reason: 'attacker' },
    { name: 'already reacted', lastAttack: spellAttackMiss({ spellReflectionResolved: true }), ctx: {}, reason: 'reacted' },
    { name: 'round latch outranks identity', lastAttack: null, ctx: { usedRound: 3 }, reason: 'round' }, // round-first, MA-0013 seam order #1070
    { name: 'uses exhausted', lastAttack: spellAttackMiss(), ctx: { storedUses: { spell_reflection: 999 } }, reason: 'uses' },
    { name: 'caster inactive', lastAttack: spellAttackMiss(), ctx: { cs: makeCs({ casterActive: false }) }, reason: 'caster_inactive' },
    { name: 'row missing spec numerics', lastAttack: spellAttackMiss(), ctx: { action: { name: 'Spell Reflection', automation: { type: 'reaction', effect: 'spell_reflection', damageExpression: '3d6' } } }, reason: 'spec' },
    // fixpass#1166 S100[b] — the three label faces join the spec legs with
    // their own reason tokens (#1142/#1152/#1158 family idiom). Census: the
    // SOLE disk row (Spectator) authors all three → corrupt-only; each row
    // below omits exactly one label face on an otherwise-valid automation.
    { name: 'row missing saveType', lastAttack: spellAttackMiss(), ctx: { action: { name: 'Spell Reflection', automation: { type: 'reaction', effect: 'spell_reflection', saveDc: 12, damageExpression: '3d6', damageType: 'Force', dcSuccess: 'none' } } }, reason: 'saveType' },
    { name: 'row missing damageType', lastAttack: spellAttackMiss(), ctx: { action: { name: 'Spell Reflection', automation: { type: 'reaction', effect: 'spell_reflection', saveDc: 12, damageExpression: '3d6', saveType: 'DEX', dcSuccess: 'none' } } }, reason: 'damageType' },
    { name: 'row missing dcSuccess', lastAttack: spellAttackMiss(), ctx: { action: { name: 'Spell Reflection', automation: { type: 'reaction', effect: 'spell_reflection', saveDc: 12, damageExpression: '3d6', saveType: 'DEX', damageType: 'Force' } } }, reason: 'dcSuccess' },
  ])('refusal — $name: log-only $reason, ZERO write (no latch, no spend, no stamp, no prompt)', async ({ lastAttack, ctx, reason }) => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // the spec legs log loud; afterEach restores
    const { store, call, setRV, createSaveListener } = resolveCall();
    const result = await call(lastAttack, ctx);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe(reason);
    expect(result.popupHtml).toBeUndefined();

    expect(setRV).not.toHaveBeenCalled(); // zero writes — latch/uses/stamp all untouched
    expect(createSaveListener).not.toHaveBeenCalled(); // no prompt

    expect(store.logs).toHaveLength(1); // the §235d log-only refusal transport
    expect(store.logs[0]).toMatchObject({ type: 'automation', automationType: 'spell_reflection_refused', automationDetail: reason, characterName: SPECTATOR });
    expect(store.logs[0].popupHtml).toBeUndefined();
  });

  // fixpass#1170 S106 — the corrupt-round data hole refuses LOUD across every
  // non-finite face (the gate's finiteness leg; the #1166[a] NaN-GATE family).
  // Census: the sole producer (MonsterCardHelpers dispatcher `Number(cs?.round
  // ?? 1)`) never hands a non-finite round on a healthy face — a non-numeric
  // cs.round is a runtime-store hole. The retired `|| 0` tail laundered NaN →
  // 0: `round > 0` FALSE → the round-latch gate SKIPPED (fail-open: the press
  // PROCEEDED to a second Reaction) and the raw corrupt round rode the latch.
  // Mutant: restore `|| 0` → the corrupt rows proceed (ok:true) → every
  // assertion below reddens. The undefined face rides the helper RAW (the
  // `in` check, not a destructuring default — a default would launder it).
  it.each([
    ['NaN', NaN],
    ['non-numeric string', 'abc'],
    ['undefined', undefined],
  ])('corrupt currentRound (%s) — loud console.error + log-only round_corrupt refusal, zero writes', async (_label, currentRound) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, call, setRV, createSaveListener } = resolveCall();
    const result = await call(spellAttackMiss(), { currentRound });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('round_corrupt');
    expect(result.popupHtml).toBeUndefined();
    // Loud (the guard's console.error — the data hole is never silent) and
    // carrying the corrupt context; the message prose itself is not pinned.
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][1]).toEqual({ monsterName: SPECTATOR, currentRound });
    // Zero writes — the refusal precedes the latch+spend (CLA-361).
    expect(setRV).not.toHaveBeenCalled();
    expect(createSaveListener).not.toHaveBeenCalled();
    // The §235d log-only refusal transport: exactly ONE row, the face's own token.
    expect(store.logs).toHaveLength(1);
    expect(store.logs[0]).toMatchObject({ type: 'automation', automationType: 'spell_reflection_refused', automationDetail: 'round_corrupt', characterName: SPECTATOR });
    expect(store.logs[0].popupHtml).toBeUndefined();
  });

  it('re-press of the stamped lastAttack refuses reacted even on a fresh round — spend stays at 1 (#949 replaces-not-stacks)', async () => {
    const { store, call } = resolveCall();
    const first = await call(spellAttackMiss());
    expect(first.ok).toBe(true);
    // Production re-reads the campaign lastAttack — the resolved stamp rides it.
    const second = await call({ ...store.campaign.lastAttack }, { currentRound: 4, usedRound: 3 });
    expect(second.ok).toBe(false);
    expect(second.reason).toBe('reacted');
    expect(store.uses[SPECTATOR].spell_reflection).toBe(1);
  });

  it('non-reflection rows are byte-inert through the resolver and never touch default transports', async () => {
    const bite = await resolveMonsterSpellReflectionRow({ action: { name: 'Bite' }, monsterName: SPECTATOR, campaignName: CAMPAIGN, lastAttack: spellAttackMiss(), cs: makeCs(), currentRound: 3, storedUses: {}, usedRound: 2, latchKey: LATCH_KEY, deps: {} });
    expect(bite).toEqual({ resolved: false, reason: 'not-spell-reflection' });

    const absorption = await resolveMonsterSpellReflectionRow({ action: ABSORPTION_DECOY, monsterName: 'Archlich', campaignName: CAMPAIGN, lastAttack: spellAttackMiss({ attackerName: SPECTATOR }), cs: makeCs(), currentRound: 3, storedUses: {}, usedRound: 2, latchKey: LATCH_KEY, deps: {} });
    expect(absorption).toEqual({ resolved: false, reason: 'not-spell-reflection' });

    expect(moduleSetRuntimeValue).not.toHaveBeenCalled();
    expect(moduleAddEntry).not.toHaveBeenCalled();
  });
});
