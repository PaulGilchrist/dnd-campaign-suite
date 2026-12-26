// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: step-BODY behavior of all three attack-roll chooser riders in attackRollRiders.js —
// CLA-188 Cunning Strike chooser, FT-022/023 Charger chooser, and the Superiority
// maneuver hit/miss chooser. Gates, suppression, prompt
// issuance, and passthrough bytes only — nothing else.
//
// Bardic Inspiration offense is NOT a rider here: the popup-inline `Bardic
// Inspiration - Offense (dN)` button is the single offense adjudication lane
// (owner decision 2026-11-18, bug-bi-offense-modal-rider-gate-arg-shape) —
// its bytes are owned by handlePlainDamage.popupData /
// useLoggedDiceRollDamage.popup-data / DiceRollResult lanes.
//
// Ownership split (cited, never re-pinned here — see each file's lane header):
//   names/subscribe/emit/order/step-keys golden census .. attackRollDamageSteps.test.js (#1039)
//   oncePerTurn.js latch internals (number/object stamps, popup text) .. real collaborator
//                                    running here against mocked stores; only "skip signal →
//                                    inert passthrough" is asserted at this seam
//   chooser filtering / MN-014 formatter bytes ........... combatSuperiorityQueries.mn014.test.js,
//                                    combatSuperiorityHandlerQuery.test.js
//   hook-side dispatch/resume/ledger/pause-strand ........ useAttackDamageResolution.maneuvers/
//                                    .skipManeuver/.cunningStrikeResume/.mn014/.mn015/.maneuveringAlly.test.js
//   Charger consumer reaction gate ....................... useAttackDamageResolution.opportunity-transport.test.js
//
// These steps roll no dice — they only offer choices and pass bytes through, so no dice
// stub exists here (inert-or-faithful, #1026). Zero wall-clock waits.
//
// #1348 abort-token contract (handler result is { data?, modal?, ... } — a bare null
// ABORTS the chain, actionPipeline.js): every inert/skip arm of all three riders is
// pinned here with an exact `{ data: ... }` literal, so a bare-null regression fails
// `toEqual` at that arm's test. The former standalone "#1348 return-shape census"
// re-drove those same arms a second time and was pruned as redundant (2026-11-28).
// The Cunning Strike stamp-shape forms (object + legacy number) are consumer-side
// pins DELEGATED to this seam by cunningStrikeUtils.test.js — keep them here; the
// charger's latch stamps are real-collaborator runs of oncePerTurn.js, whose own
// number/object stamp forms are pinned there, so only the object form is re-driven
// at this seam.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

// executeAttackRiderManeuver purged — attackRollRiders.js only imports the two getters.
vi.mock('../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
  getAttackRiderOptions: vi.fn(),
  getAttackRiderOptionsByContext: vi.fn(),
}));

import {
  buildAttackRiderManeuversStep,
  buildCunningStrikeStep,
  buildChargerStep,
} from './attackRollRiders.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../rules/combat/damageUtils.js';
import {
  getAttackRiderOptions,
  getAttackRiderOptionsByContext,
} from '../../automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';

const CAMPAIGN = 'test-campaign';
const HOLDER = 'AasimarTest';
const TARGET = 'Animated Rug of Smothering 1';

// Byte-distinct fixtures (#1022): hit-channel, miss-channel, and wrong-channel
// canary options are all distinguishable, so any channel cross-wiring fails loudly.
const HIT_OPTIONS = [{ name: 'Precision Strike', effect: 'attack_bonus' }];
const MISS_OPTIONS = [{ name: 'Evasive Reactions', effect: 'miss_save_bonus' }];
const CANARY_OPTIONS = [{ name: 'WRONG-CHANNEL CANARY', effect: 'canary' }];

const csPassive = { name: 'Devious Strikes', type: 'attack_rider' };

const chargerPassive = {
  name: 'Charge Attack',
  type: 'attack_rider',
  trigger: 'melee_hit_after_10ft_charge',
  chooseOne: true,
  oncePerTurn: true,
  options: [
    { name: 'Damage Bonus', effect: 'damage_bonus', damageExpression: '1d8' },
    { name: 'Push 10 ft', effect: 'push', value: 10, sizeLimit: 'one_size_larger' },
  ],
};

const csStep = buildCunningStrikeStep();
const chargerStep = buildChargerStep();
const maneuversStep = buildAttackRiderManeuversStep();

function makeCtx(overrides = {}) {
  return {
    hit: true,
    attack: { name: 'Shortsword', damage: '1d6+2', damageType: 'Piercing' },
    playerStats: {
      name: HOLDER,
      level: 14,
      automation: { actions: [], passives: [csPassive] },
    },
    campaignName: CAMPAIGN,
    mapName: null,
    buildCtxSync: vi.fn(() => Promise.resolve({ sneakAttackDice: 7 })),
    setAttackRiderModal: vi.fn(),
    ...overrides,
  };
}

function runtimeValues(values = {}) {
  getRuntimeValue.mockImplementation((key, prop) => values[prop] ?? null);
}

beforeEach(() => {
  vi.resetAllMocks();
  getCombatContext.mockResolvedValue({ round: 1, creatures: [] });
  getTargetFromAttacker.mockReturnValue({ name: TARGET });
  getCurrentCombatRound.mockReturnValue(1);
  getAttackRiderOptions.mockResolvedValue([]);
  getAttackRiderOptionsByContext.mockResolvedValue([]);
  runtimeValues({ lastAttack: { hit: true, attackerName: HOLDER } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('condition gates — all three riders', () => {
  const chargerStats = { name: HOLDER, automation: { passives: [chargerPassive] } };

  it.each([
    ['cunningStrike: hit', csStep, { hit: true }, true],
    ['cunningStrike: miss', csStep, { hit: false }, false],
    ['charger: miss', chargerStep, { hit: false, attack: { weaponType: 'melee' }, playerStats: chargerStats }, false],
    ['charger: reaction/opportunity attack (FT-103)', chargerStep, { hit: true, isOpportunityAttack: true, attack: { weaponType: 'melee' }, playerStats: chargerStats }, false],
    ['charger: ranged weapon', chargerStep, { hit: true, attack: { weaponType: 'ranged' }, playerStats: chargerStats }, false],
    ['charger: no automation object', chargerStep, { hit: true, attack: { weaponType: 'melee' }, playerStats: { name: HOLDER } }, false],
    ['charger: unarmed hit', chargerStep, { hit: true, attack: { weaponType: 'unarmed' }, playerStats: chargerStats }, true],
    ['charger: melee hit', chargerStep, { hit: true, attack: { weaponType: 'melee' }, playerStats: chargerStats }, true],
    ['attackRiderManeuvers: no prompt sink', maneuversStep, { popupHtml: { hit: true } }, false],
    ['attackRiderManeuvers: prompt sink present', maneuversStep, { popupHtml: { hit: true }, setAttackRiderManeuverPrompt: () => {} }, true],
  ])('%s → %s', (_label, step, ctx, expected) => {
    expect(step.condition(ctx)).toBe(expected);
  });
});

describe('buildAttackRiderManeuversStep — chooser channel routing', () => {
  // Step-body routing the hook lane delegates here (#1039 lane table: rider application).
  // Which choices exist per channel is owned by the query lane (mn014) — never re-driven.
  it.each([
    { label: 'hit with maneuvers → hit chooser, modal + prompt bytes', popup: { hit: true }, channel: 'hit', options: HIT_OPTIONS, infoHit: true },
    { label: 'crit-only popup → hit chooser', popup: { hit: false, isCrit: true }, channel: 'hit', options: HIT_OPTIONS, infoHit: true },
    { label: 'hit without maneuvers → inert {data:{}}', popup: { hit: true }, channel: 'hit', options: [], infoHit: true },
    { label: 'miss with miss-maneuvers → miss chooser, isMiss:true bytes', popup: { hit: false }, channel: 'miss', options: MISS_OPTIONS, infoHit: false },
    { label: 'miss without miss-maneuvers → inert {data:{}}', popup: { hit: false }, channel: 'miss', options: [], infoHit: false },
  ])('$label', async ({ popup, channel, options, infoHit }) => {
    if (channel === 'hit') {
      getAttackRiderOptions.mockResolvedValue(options);
      getAttackRiderOptionsByContext.mockResolvedValue(CANARY_OPTIONS);
    } else {
      getAttackRiderOptionsByContext.mockResolvedValue(options);
      getAttackRiderOptions.mockResolvedValue(CANARY_OPTIONS);
    }
    const setPrompt = vi.fn();
    const ctx = makeCtx({
      popupHtml: popup,
      attack: { name: 'Shortsword', weaponType: 'melee' },
      targetName: 'Goblin',
      setAttackRiderManeuverPrompt: setPrompt,
    });
    const result = await maneuversStep.handler(ctx);

    const info = { weaponType: 'melee', isUnarmedStrike: false, targetName: 'Goblin', hit: infoHit };
    if (channel === 'hit') {
      expect(getAttackRiderOptions).toHaveBeenCalledWith(ctx.playerStats, CAMPAIGN, info);
      expect(getAttackRiderOptionsByContext).not.toHaveBeenCalled();
    } else {
      expect(getAttackRiderOptionsByContext).toHaveBeenCalledWith(ctx.playerStats, CAMPAIGN, info, 'miss');
      expect(getAttackRiderOptions).not.toHaveBeenCalled();
    }

    if (options.length === 0) {
      expect(result).toEqual({ data: {} });
      expect(setPrompt).not.toHaveBeenCalled();
    } else {
      expect(result.modal.type).toBe('attackRiderManeuver');
      expect(result.modal.props).toEqual({
        maneuvers: options,
        attack: ctx.attack,
        popupHtml: popup,
        ...(channel === 'miss' ? { isMiss: true } : {}),
      });
      expect(setPrompt).toHaveBeenCalledWith(result.modal.props);
    }
  });
});

describe('buildCunningStrikeStep (CLA-188)', () => {
  it('qualifying hit → exact modal/data/sink bytes, campaign-keyed reads', async () => {
    const ctx = makeCtx();
    const result = await csStep.handler(ctx);
    expect(result.data).toEqual({ _cunningStrike: true, sneakDice: 7 });
    expect(result.modal.type).toBe('cunningStrike');
    expect(result.modal.props).toEqual({
      action: csPassive,
      playerStats: ctx.playerStats,
      campaignName: CAMPAIGN,
      targetName: TARGET,
    });
    expect(ctx.setAttackRiderModal).toHaveBeenCalledWith(result.modal.props);
    // 2-arg exact shape (dead-3rd-arg hygiene, fixpass#543): the real reader is
    // getRuntimeValue(characterKey, propertyName) — a character-keyed store lookup
    // with no campaign parameter (useRuntimeState.js:141). Mirrors the #493/#502
    // companions at the charger latch pins below.
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack');
    expect(getRuntimeValue).toHaveBeenCalledWith(HOLDER, '_CunningStrike_usedRound');
    expect(getRuntimeValue).toHaveBeenCalledWith(HOLDER, '_cunningStrikeSkippedRound');
    expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN);
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
  });

  it.each([
    ['no map → buildCtxSync only', null, 7],
    ['map present → buildCtx only', 'greypaw-forest', 4],
  ])('%s — WM-008: never consume one-shot attack te', async (_label, mapName, sneakDice) => {
    // Builder-distinct dice bytes: buildCtx=4 vs buildCtxSync=7 prove by the
    // returned sneakDice alone which builder actually ran.
    const buildCtx = vi.fn(() => Promise.resolve({ sneakAttackDice: 4 }));
    const ctx = makeCtx({ mapName, buildCtx });
    const result = await csStep.handler(ctx);
    expect(result.data).toEqual({ _cunningStrike: true, sneakDice });
    const used = mapName ? buildCtx : ctx.buildCtxSync;
    const idle = mapName ? ctx.buildCtxSync : buildCtx;
    expect(used).toHaveBeenCalledWith(ctx.attack, { consumeAttackTe: false });
    expect(idle).not.toHaveBeenCalled();
  });

  // W11(a) single-shape law: the used stamp is ALWAYS the { round,
  // activeCreature } record — the legacy bare-number face tolerance was
  // removed from resolveRoundStamp (cunningStrikeUtils.js), so the old
  // 'legacy number form' suppression row is retired with it (a non-record
  // face resolves to null = absent, never to a usable round). A current-round
  // used OR skip stamp suppresses the offer and the stamp is KEPT for the
  // whole round (charger-aligned latch): zero writes, zero target lookup.
  it.each([
    ['used', '_CunningStrike_usedRound'],
    ['skipped', '_cunningStrikeSkippedRound'],
  ])('%s stamp, object form in current round → suppressed, sneak dice pass through, zero side effects', async (_label, key) => {
    runtimeValues({ lastAttack: { hit: true }, [key]: { round: 1, activeCreature: HOLDER } });
    const ctx = makeCtx();
    const result = await csStep.handler(ctx);
    expect(result).toEqual({ data: { sneakDice: 7 } });
    expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('skipped stamp from an earlier round → one-shot clear AND the chooser re-arms', async () => {
    runtimeValues({ lastAttack: { hit: true }, _cunningStrikeSkippedRound: { round: 1, activeCreature: HOLDER } });
    getCurrentCombatRound.mockReturnValue(2);
    const ctx = makeCtx();
    const result = await csStep.handler(ctx);
    expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, '_cunningStrikeSkippedRound', null, CAMPAIGN);
    expect(result.modal?.type).toBe('cunningStrike');
  });

  it('used in an earlier round → re-armed (round 2 vs stamp round 1), zero writes', async () => {
    runtimeValues({ lastAttack: { hit: true }, _CunningStrike_usedRound: { round: 1, activeCreature: HOLDER } });
    getCurrentCombatRound.mockReturnValue(2);
    const ctx = makeCtx();
    const result = await csStep.handler(ctx);
    expect(result.modal?.type).toBe('cunningStrike');
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  // fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the
  // corrupt-latch NaN gate on the Cunning Strike offer seam. The former
  // resolveRoundStamp `raw?.round ?? null` face answered "not used" for every
  // corrupt face — the chooser RE-OFFERED and the sneak dice re-applied. The
  // canonical read + Number.isFinite guard fails closed: the chooser does NOT
  // re-offer, and the corrupt face is never repaired or overwritten. The unset
  // baseline is already CANON at 'qualifying hit' above (fresh → offer + sink
  // bytes; readLatchRound's null leg resolves 0, which never matches the round).
  // Representative faces — the corrupt shapes collapse into three distinct
  // coercion paths through readLatchRound: a non-record face has no .round
  // (a string or a bare number take the same path; the bare number pins the
  // retired legacy face — corrupt, NOT absent), a record's .round coerces to
  // NaN ('abc' and NaN are the same result), and Infinity is typeof-number
  // yet non-finite — the "finiteness, not typeof" case.
  it.each([
    ['a raw number (retired legacy face)', 4],
    ['a record with a non-numeric round', { round: 'abc' }],
    ['a record with an Infinity round', { round: Infinity }],
  ])('round-latch NaN gate: corrupt _CunningStrike_usedRound (%s) → the chooser does NOT re-offer, zero writes, one loud console.error', async (_label, face) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // A stale skip stamp rides alongside: the round-wrap hygiene eviction
      // would WRITE (null the skip) if the corrupt-face guard did not fail
      // closed BEFORE it — zero writes is only falsifiable with this seed.
      runtimeValues({ lastAttack: { hit: true }, _CunningStrike_usedRound: face, _cunningStrikeSkippedRound: { round: 1, activeCreature: HOLDER } });
      getCurrentCombatRound.mockReturnValue(2);
      const ctx = makeCtx();
      const result = await csStep.handler(ctx);
      expect(result).toEqual({ data: { sneakDice: 7 } }); // pass-through — no _cunningStrike offer
      expect(ctx.setAttackRiderModal).not.toHaveBeenCalled(); // chooser does not re-offer
      expect(setRuntimeValue).not.toHaveBeenCalled(); // no hygiene eviction, no stamp
      expect(getRuntimeValue(HOLDER, '_CunningStrike_usedRound')).toBe(face); // never repaired or overwritten
      expect(errSpy).toHaveBeenCalledTimes(1); // loud, exactly once per corrupt read
      expect(errSpy).toHaveBeenCalledWith('[attackRollRiders] Refusing Cunning Strike chooser offer — stored round latch is not a finite number:', HOLDER, '_CunningStrike_usedRound');
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each([
    ['no Cunning Strike passive', [], 7],
    ['sneak dice unavailable', [csPassive], 0],
  ])('%s → no prompt, sneak dice pass through unchanged', async (_label, passives, sneakAttackDice) => {
    const ctx = makeCtx({
      playerStats: { name: HOLDER, level: 14, automation: { actions: [], passives } },
      buildCtxSync: vi.fn(() => Promise.resolve({ sneakAttackDice })),
    });
    const result = await csStep.handler(ctx);
    expect(result).toEqual({ data: { sneakDice: sneakAttackDice } });
    expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
  });

  // The step-local matcher accepts the whole canonical CS family (mirrors
  // CUNNING_STRIKE_FEATURE_NAMES): 2024 class data ships 'Cunning Strike'
  // (Rogue 5) and 'Improved Cunning Strike' (Rogue 11) as attack_rider
  // passives. The Devious-Strikes-priority ordering with all three present
  // is pinned hook-side (useAttackDamageResolution.maneuvers.test.js); the
  // fallback arms are only drivable at this seam.
  it.each([
    ['Improved Cunning Strike'],
    ['Cunning Strike'],
  ])('family member %s (no Devious Strikes present) still offers the chooser', async (name) => {
    const passive = { name, type: 'attack_rider' };
    const ctx = makeCtx({
      playerStats: { name: HOLDER, level: 14, automation: { actions: [], passives: [passive] } },
    });
    const result = await csStep.handler(ctx);
    expect(result.modal?.type).toBe('cunningStrike');
    expect(result.modal?.props.action).toBe(passive);
  });

  it.each([
    ['miss', { hit: false }, null],
    ['crit-only lastAttack', { hit: false, isCrit: true }, 'cunningStrike'],
  ])('lastAttack outcome gates the rebuild — %s', async (_label, lastAttack, modalType) => {
    runtimeValues({ lastAttack });
    const ctx = makeCtx();
    const result = await csStep.handler(ctx);
    if (modalType) {
      expect(result.modal?.type).toBe('cunningStrike');
    } else {
      expect(result).toEqual({ data: { sneakDice: 0 } });
      expect(ctx.buildCtxSync).not.toHaveBeenCalled();
    }
  });
});

describe('buildChargerStep (FT-022/023)', () => {
  function chargerCtx(overrides = {}) {
    return makeCtx({
      attack: { name: 'Glaive', damage: '1d10+4', damageType: 'Slashing', weaponType: 'melee' },
      playerStats: { name: HOLDER, level: 8, automation: { actions: [], passives: [chargerPassive] } },
      ...overrides,
    });
  }

  it('melee hit → exact modal/data/sink bytes', async () => {
    const ctx = chargerCtx();
    const result = await chargerStep.handler(ctx);
    expect(result).toEqual({
      data: { _charger: true },
      modal: {
        type: 'charger',
        props: { action: chargerPassive, playerStats: ctx.playerStats, campaignName: CAMPAIGN, targetName: TARGET },
      },
    });
    expect(ctx.setAttackRiderModal).toHaveBeenCalledWith(result.modal.props);
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'lastAttack');
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
  });

  it.each([
    ['no charger passive', { name: HOLDER, level: 8, automation: { actions: [], passives: [] } }, { hit: true, attackerName: HOLDER }],
    ['passive does not match trigger/chooseOne', { name: HOLDER, level: 8, automation: { actions: [], passives: [{ name: 'Charge Attack', type: 'attack_rider', trigger: 'melee_hit_after_30ft_charge', chooseOne: false }] } }, { hit: true, attackerName: HOLDER }],
    ['lastAttack from another attacker', null, { hit: true, attackerName: 'Goblin' }],
    ['lastAttack was a miss', null, { hit: false, attackerName: HOLDER }],
  ])('%s → inert {data:{}}, no modal', async (_label, playerStats, lastAttack) => {
    runtimeValues({ lastAttack });
    const ctx = chargerCtx(playerStats ? { playerStats } : {});
    const result = await chargerStep.handler(ctx);
    expect(result).toEqual({ data: {} });
    expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
    expect(getCombatContext).not.toHaveBeenCalled();
  });

  // The used-vs-skipped distinction is oncePerTurn.js's own matrix
  // (oncePerTurn.test.js) — at this seam only the composition is pinned: a
  // current-round latch suppresses the chooser (inert passthrough), and the
  // latch keys are derived from the passive name and read 2-arg from the
  // holder's store (the former 3rd-arg pin recorded a dead argument
  // oncePerTurn.js stopped forwarding — fixpass#493).
  it('used + skipped stamps in current round suppress the chooser — holder-scoped, name-derived latch reads', async () => {
    runtimeValues({
      lastAttack: { hit: true, attackerName: HOLDER },
      _Charge_Attack_usedRound: { round: 1, activeCreature: HOLDER },
      _Charge_Attack_skippedRound: { round: 1, activeCreature: HOLDER },
    });
    const ctx = chargerCtx();
    const result = await chargerStep.handler(ctx);
    expect(result).toEqual({ data: {} });
    expect(ctx.setAttackRiderModal).not.toHaveBeenCalled();
    expect(getRuntimeValue).toHaveBeenCalledWith(HOLDER, '_Charge_Attack_usedRound');
    expect(getRuntimeValue).toHaveBeenCalledWith(HOLDER, '_Charge_Attack_skippedRound');
  });

  it('re-arms in round 2 — a latch stamped in an earlier round no longer suppresses the chooser', async () => {
    runtimeValues({ lastAttack: { hit: true, attackerName: HOLDER }, _Charge_Attack_usedRound: { round: 1, activeCreature: HOLDER } });
    getCombatContext.mockResolvedValue({ round: 2, creatures: [] });
    const ctx = chargerCtx();
    const result = await chargerStep.handler(ctx);
    expect(result.modal?.type).toBe('charger');
  });
});
