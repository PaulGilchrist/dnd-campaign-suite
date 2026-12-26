// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Lane map — sacredWeapon (attack step, sacredWeapon.js): while the Sacred Weapon passive
// is armed, a melee/unarmed attack's damageType is converted to the channeller's
// damageTypeChoice read from the campaign-keyed activeBuffs store.
// Owned elsewhere (cite, do NOT re-drive here):
//   - sacredWeaponHandler.test.js — store write: activation stamps the buff entry;
//     damageTypeChoice is null when no damage-type option was chosen.
//   - automationCollector.sacredWeapon.test.js — collector emits the exact passive
//     { name:'Sacred Weapon', effect:'sacred_weapon' } consumed by the handler gate.
//   - sacredWeaponRowActivation.test.js / CharActions.sacredWeapon2024 — row click and UI choice.
// Here: condition weapon gate + null-safety guards, handler exact-byte passive gate,
// campaign-keyed store read, verbatim prevData pass-through, zero console noise on success.
// Quirk pinned honestly: condition gates on passives PRESENCE only (an empty array passes);
// the handler's exact match is the true gate. The handler is weapon-agnostic (the condition
// is the sole weapon gate) — the application run goes unarmed to prove it.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────
// Pure: the source's only import is getRuntimeValue (sacredWeapon.js:1).

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { sacredWeapon } from './sacredWeapon.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

// ── Helpers ───────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const PALADIN = 'Paladin1';

function makeCtx(overrides = {}) {
  return {
    campaignName: CAMPAIGN,
    playerStats: { name: PALADIN },
    attack: {},
    ...overrides,
  };
}

function withPassives(passives) {
  return { name: PALADIN, automation: { passives } };
}

const SW_PASSIVE = { name: 'Sacred Weapon', effect: 'sacred_weapon' };

// Faithful campaign-keyed store: only the (PALADIN, activeBuffs, CAMPAIGN) lane serves
// real buffs; other characters/campaigns return decoy lanes, never consulted.
function armBuffStore(buffs) {
  getRuntimeValue.mockImplementation((name, key, campaign) =>
    name === PALADIN && key === 'activeBuffs' && campaign === CAMPAIGN ? buffs : []
  );
}

// ── Tests ────────────────────────────────────────────────────────

describe('sacredWeapon', () => {
  let logSpy;
  let errorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    // Zero-noise contract: the source carries no debug console bytes — every path leaves
    // console.log untouched; only the null-stats defect arm is allowed to console.error.
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Truth table over consulted bytes (condition, sacredWeapon.js:6-7). The empty-passives
  // row pins the presence-only quirk honestly: condition true is NOT enough to apply —
  // the handler gate below shows the empty array yields null.
  it.each([
    ['melee, armed passive', 'melee', [SW_PASSIVE], true],
    ['unarmed, armed passive', 'unarmed', [SW_PASSIVE], true],
    ['melee, empty passives array (presence-only check)', 'melee', [], true],
    ['ranged (armed passive present)', 'ranged', [SW_PASSIVE], false],
    ['automation missing', 'melee', undefined, false],
  ])('condition: %s → %s', (_label, weaponType, passives, expected) => {
    const ctx = makeCtx({
      attack: { weaponType },
      playerStats: passives === undefined ? { name: PALADIN } : withPassives(passives),
    });
    expect(sacredWeapon.condition(ctx)).toBe(expected);
  });

  // Null-safety guards: a nullish byte never throws — weaponOk short-circuits first, then
  // the optional-chained playerStats guard declines (pipeline skips the step silently,
  // attack chain intact). Condition paths are console-silent.
  it('returns false (no throw, silent) on nullish attack or playerStats', () => {
    expect(sacredWeapon.condition({ attack: null, playerStats: null })).toBe(false);
    expect(sacredWeapon.condition({ attack: { weaponType: 'melee' }, playerStats: null })).toBe(false);
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  // Null-stats handler arm: only reachable by DIRECT call (the runner consults the guarded
  // condition first), so missing stats is a caller defect: loud console.error + family skip
  // byte null — zero store reads, zero ctx mutation, never a TypeError abort.
  it('loud-declines with the skip byte when invoked directly with null playerStats', async () => {
    const ctx = makeCtx({
      attack: { weaponType: 'melee', damageType: 'slashing' },
      playerStats: null,
    });
    const prevData = { formula: '1d8+3', total: 11 };

    const result = await sacredWeapon.handler(ctx, prevData);

    expect(result).toBe(null);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(ctx.attack).toEqual({ weaponType: 'melee', damageType: 'slashing' });
  });

  // Passive gate (sacredWeapon.js:18-19): every refusal returns null, burns no store read,
  // and mutates nothing. Exact-=== byte contract: near-miss casing/effect refuses; the
  // collector that produces the exact bytes is pinned in its own lane.
  it.each([
    ['passives null (|| [] guard)', null],
    ['no Sacred Weapon passive', [{ name: 'Divine Sense', effect: 'divine_sense' }]],
    ['wrong effect byte', [{ name: 'Sacred Weapon', effect: 'wrong_effect' }]],
    ['lowercase name byte', [{ name: 'sacred weapon', effect: 'sacred_weapon' }]],
  ])('handler returns null and touches nothing when %s', async (_label, passives) => {
    const ctx = makeCtx({
      attack: { weaponType: 'melee', damageType: 'slashing' },
      playerStats: withPassives(passives),
    });
    const prevData = { formula: '1d8+3', total: 11 };

    const result = await sacredWeapon.handler(ctx, prevData);

    expect(result).toBe(null);
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(ctx.attack).toEqual({ weaponType: 'melee', damageType: 'slashing' });
  });

  // The one application run (exact full result): campaign-keyed store read; radiant-flavoured
  // decoys on the WRONG campaign and WRONG character lanes are never consulted ('Psychic'
  // must never land); the buff's choice OVERWRITES existing damageType while other attack
  // bytes are preserved; prevData passes through verbatim (same reference). Runs unarmed:
  // the handler is weapon-agnostic — the condition is the sole weapon gate.
  it('converts the attack damage type from the campaign-keyed buff, verbatim pass-through', async () => {
    getRuntimeValue.mockImplementation((name, key, campaign) => {
      if (name === PALADIN && key === 'activeBuffs' && campaign === CAMPAIGN) {
        return [
          { name: 'Bless', effect: 'bless' },
          { name: 'Sacred Weapon', effect: 'sacred_weapon', damageTypeChoice: 'Radiant' },
        ];
      }
      // decoy lanes: same feature, different choice byte — must never be read
      return [{ name: 'Sacred Weapon', effect: 'sacred_weapon', damageTypeChoice: 'Psychic' }];
    });

    const ctx = makeCtx({
      attack: { weaponType: 'unarmed', damageType: 'slashing', ability: 'str' },
      playerStats: withPassives([SW_PASSIVE]),
    });
    const prevData = { formula: '1d8+3', total: 11 };

    const result = await sacredWeapon.handler(ctx, prevData);

    expect(getRuntimeValue).toHaveBeenCalledTimes(1);
    expect(getRuntimeValue).toHaveBeenCalledWith(PALADIN, 'activeBuffs', CAMPAIGN);
    expect(ctx.attack).toEqual({ weaponType: 'unarmed', damageType: 'Radiant', ability: 'str' });
    expect(result).toEqual({ data: prevData });
    expect(result.data).toBe(prevData);
    // Success-path zero-noise pin: no debug litter in prod.
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  // Passive armed but nothing converts (sacredWeapon.js:21-23): a null store row (|| []
  // guard) and a falsy damageTypeChoice (the handler stores null when no option chosen)
  // both pass prevData through untouched. Buff find-filtering is proven by the application
  // run above (Bless precedes the Sacred Weapon buff in the same store).
  it.each([
    ['store null (|| [] guard)', null],
    ['buff damageTypeChoice null (stored shape)', [{ ...SW_PASSIVE, damageTypeChoice: null }]],
  ])('passes prevData through untouched when %s', async (_label, buffs) => {
    armBuffStore(buffs);
    const ctx = makeCtx({
      attack: { weaponType: 'melee', damageType: 'piercing' },
      playerStats: withPassives([SW_PASSIVE]),
    });
    const prevData = { formula: '1d8+3', total: 11 };

    const result = await sacredWeapon.handler(ctx, prevData);

    expect(result).toEqual({ data: prevData });
    expect(result.data).toBe(prevData);
    expect(ctx.attack.damageType).toBe('piercing');
  });
});
