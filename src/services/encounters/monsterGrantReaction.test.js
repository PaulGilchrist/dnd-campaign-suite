// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0882 service lane: monsterGrantReaction resolver — Gnoll Pack Lord "Incite
// Rampage" chip click (automation {type:"monster_grant_reaction", effect:
// "incite_rampage", range_ft:60}). One click = recharge gate FIRST (live MA-0031
// monsterRechargeGate — a spent row refuses even with a target armed), then the
// GM-armed-target seam (REAL getTargetFromAttacker over an injected combat
// summary — RAW ANOTHER creature ≤60 ft; unarmed/self-armed refuse), then the
// already-incited gate (re-grant on a live target refuses rather than stacks or
// double-spends — refuses-not-replaces #949); all refusals zero-spend/zero-te/
// zero-clock (#1026). Met → spendMonsterRecharge FIRST (ability_use log before
// grant log), stamp te `incite_rampage` on the TARGET with exactly ONE rounds:1
// addExpiration clock (reaction window clears at the next-round seam — never
// wall-clock, #app MANDATORY), grant log + popup, campaign-keyed writes (#1019).
//
// 2026-12-24 audit-and-trim pass: already-incited mock made ARGUMENT-AWARE
// (campaign+target+effectKey must match — a wrong query returns null, the
// resolver would proceed to grant, and the refusal assertions fail: #949
// mutation guard); refusal log census tightened to EXACTLY ONE log total
// (was filter-by-type, which let extra non-refusal rows slip); dropped the
// sibling-owned ability_use shape restatement (monsterRecharge.test.js owns it
// byte-for-byte), the mock-echo store.recharge pin (setRuntimeValue exact args
// is strictly stronger — it carries the campaign key), the vacuous store.te
// null pin (registerTargetEffect not-called implies it), the cosmetic
// `range: '60 feet'` disk pin (no reader in this lane — resolver + chip both
// read automation.range_ft), and two duplicate copy pins (popup 'Recharge 5-6
// spent' rides the log pin; the 'Rampage Bonus Action prerequisite' advisory
// rides the chip-surface idiom guard in MonsterAction.grant-reaction.test.jsx).
// The #633 idiom guard (GM-adjudicated / no §) STAYS on the grant log — the
// persistent GM-facing surface is a separate string from the chip tooltip.
//
// Cite-owner table:
//   te key existence + definition bytes ..... targetEffectDefinitions.test.js #820 golden census ('incite_rampage' row)
//   recharge gate math + ability_use shape .. monsterRecharge.test.js (MA-0031; live-consumed here, shape not restated)
//   reaction-bucket economy ................. CANON turnState #1070; trigger predicate #1018; generic gate machinery MonsterCardHelpers.gated-reaction.test.js #1091
//   chip render / press routing ............. MonsterAction.grant-reaction.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isMonsterGrantReactionRow,
  grantReactionRangeFt,
  resolveMonsterGrantReactionRow,
} from './monsterGrantReaction.js';
import monstersData from '../../../public/data/monsters.json';

// Hermetic tripwires: the resolver prefers injected deps everywhere, so these
// module mocks are never consumed by the current paths — they exist so a
// refactor that drops a deps preference fails a clean assertion instead of
// hitting the real store/log/expiry modules (production MonsterCardModal.jsx
// calls the resolver WITHOUT deps, so the module imports are the live lane).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

const packLord = monstersData.find(m => m.index === 'gnoll-pack-lord');
const INCITE_ROW = packLord.actions.find(a => a.name === 'Incite Rampage');
const BONE_WHIP = packLord.actions.find(a => a.name === 'Bone Whip');

function makeDeps({ rechargeMap = {}, cs = null, activeTe = null } = {}) {
  const store = { recharge: { ...rechargeMap }, logs: [] };
  return {
    store,
    registerTargetEffect: vi.fn(),
    // Argument-aware (mirrors the real getActiveTargetEffect filter): only a
    // query for the armed target's OWN live te under THIS effect key resolves.
    // A wrong-target/wrong-key/wrong-campaign query returns null → the resolver
    // proceeds to grant → the refusal assertions below fail (#949 guard).
    getActiveTargetEffect: vi.fn((campaign, target, effectKey) =>
      activeTe && campaign === 'test-campaign' && target === activeTe.target && effectKey === activeTe.effect
        ? activeTe
        : null),
    addExpiration: vi.fn(),
    getRuntimeValue: vi.fn((characterKey, propertyName) => {
      if (propertyName === 'monsterRecharge') return store.recharge;
      return undefined;
    }),
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (propertyName === 'monsterRecharge') store.recharge = value;
      return Promise.resolve();
    }),
    addEntry: vi.fn((campaignName, entry) => { store.logs.push(entry); return Promise.resolve(); }),
    getCombatContext: vi.fn(async () => cs ?? {
      creatures: [
        { name: 'Gnoll Pack Lord 1', targetName: 'Bandit 1' },
        { name: 'Bandit 1' },
      ],
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('MA-0882 disk shape + row predicate', () => {
  it('Incite Rampage authors the grant automation with recharge 5-6; predicate reads it, other rows never arm the affordance', () => {
    expect(INCITE_ROW.automation).toEqual({ type: 'monster_grant_reaction', effect: 'incite_rampage', range_ft: 60 });
    // '5-6' drives the threshold-5 gate pinned in the refusal + press tests
    expect(INCITE_ROW.recharge).toBe('5-6');
    expect(isMonsterGrantReactionRow(INCITE_ROW)).toBe(true);
    expect(grantReactionRangeFt(INCITE_ROW)).toBe(60);
    // no row, no automation, and type-without-effect rows are never grant affordances
    expect(isMonsterGrantReactionRow(BONE_WHIP)).toBe(false);
    expect(isMonsterGrantReactionRow({ name: 'Multiattack', automation: { type: 'monster_grant_reaction' } })).toBe(false);
    expect(isMonsterGrantReactionRow(undefined)).toBe(false);
  });
});

describe('MA-0882 refusal economy — zero spend, zero te, zero clock (#1026)', () => {
  it.each([
    { name: 'spent recharge', rechargeMap: { 'Incite Rampage': { recharged: false, threshold: 5 } }, reason: 'not-recharged', detail: undefined, token: 'not recharged', popup: 'Not Recharged' },
    { name: 'unarmed target', cs: { creatures: [{ name: 'Gnoll Pack Lord 1', targetName: null }, { name: 'Bandit 1' }] }, reason: 'no-target', detail: 'no_target', token: 'no_target', popup: 'No Target Armed' },
    { name: 'self-armed target (RAW another creature)', cs: { creatures: [{ name: 'Gnoll Pack Lord 1', targetName: 'Gnoll Pack Lord 1' }] }, reason: 'self-target', detail: 'self_target', token: 'self_target', popup: 'Cannot Incite Yourself' },
    { name: 'already-incited target (refuses, not stacks #949)', activeTe: { target: 'Bandit 1', effect: 'incite_rampage', source: 'Gnoll Pack Lord 1' }, reason: 'already-active', detail: 'already_incite_rampage', token: 'already_incite_rampage', popup: 'Already Incited' },
  ])('$name: refuses $reason with exactly one refusal log and zero spend/te/clock', async ({ rechargeMap, cs, activeTe, reason, detail, token, popup }) => {
    const deps = makeDeps({ rechargeMap, cs, activeTe });
    const setPopupHtml = vi.fn();
    const result = await resolveMonsterGrantReactionRow({
      action: INCITE_ROW,
      monsterName: 'Gnoll Pack Lord 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      deps,
    });
    expect(result).toEqual({ resolved: false, reason });
    expect(deps.registerTargetEffect).not.toHaveBeenCalled();
    expect(deps.addExpiration).not.toHaveBeenCalled();
    expect(deps.setRuntimeValue).not.toHaveBeenCalled(); // never burn recharge on a refusal
    // exactly ONE log, and it is the refusal row — no silent extra entries
    expect(deps.store.logs).toHaveLength(1);
    const [refusal] = deps.store.logs;
    expect(refusal.automationType).toBe('incite_rampage_refused');
    expect(refusal.automationDetail).toBe(detail);
    expect(refusal.description).toContain(token);
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining(popup));
  });

  it('out-of-lane row resolves nothing, logs nothing, pops nothing', async () => {
    const deps = makeDeps();
    const setPopupHtml = vi.fn();
    const result = await resolveMonsterGrantReactionRow({
      action: BONE_WHIP,
      monsterName: 'Gnoll Pack Lord 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      deps,
    });
    expect(result).toEqual({ resolved: false, reason: 'not-grant-reaction' });
    expect(deps.store.logs).toHaveLength(0);
    expect(setPopupHtml).not.toHaveBeenCalled();
  });
});

describe('MA-0882 grant press', () => {
  it('press: spends FIRST, stamps te incite_rampage on the target with ONE rounds:1 clock, exact 2-log census + popup, campaign-keyed, zero extra writes', async () => {
    const deps = makeDeps();
    const setPopupHtml = vi.fn();
    const result = await resolveMonsterGrantReactionRow({
      action: INCITE_ROW,
      monsterName: 'Gnoll Pack Lord 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      deps,
    });
    expect(result).toEqual({ resolved: true, effectKey: 'incite_rampage', targetName: 'Bandit 1', rangeFt: 60 });
    // exact producer te bytes on the TARGET (#993/#1080)
    expect(deps.registerTargetEffect).toHaveBeenCalledTimes(1);
    expect(deps.registerTargetEffect).toHaveBeenCalledWith('test-campaign', 'Bandit 1', 'incite_rampage', 'Gnoll Pack Lord 1', {
      duration: 'rounds',
      rounds: 1,
      actionName: 'Incite Rampage',
    });
    // ONE rounds:1 expiration clock — window clears at the next-round seam, never wall-clock
    expect(deps.addExpiration).toHaveBeenCalledTimes(1);
    expect(deps.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Gnoll Pack Lord 1',
      targetName: 'Bandit 1',
      campaignName: 'test-campaign',
      rounds: 1,
      effects: [{ type: 'remove_target_effect', effectKey: 'incite_rampage', source: 'Gnoll Pack Lord 1', target: 'Bandit 1' }],
    });
    // log census is exactly TWO: ability_use spend (shape owned by
    // monsterRecharge.test.js) BEFORE the grant log — spend-first double-spend
    // guard, and no silent extra entries.
    expect(deps.store.logs).toHaveLength(2);
    expect(deps.store.logs[0].type).toBe('ability_use');
    const grant = deps.store.logs[1];
    expect(grant.automationType).toBe('incite_rampage_granted');
    expect(grant.description).toContain('`incite_rampage`');
    expect(grant.description).toContain('can take a Reaction to make one melee attack (GM-enforced)');
    // §-class banned from the rendered grant copy (the #633 semantic-inverse
    // shape): the prerequisite + range clauses ride the registry incite_rampage
    // idiom "GM-adjudicated" with the §-markers dropped.
    expect(grant.description).not.toContain('§');
    expect(grant.description).toContain('GM-adjudicated');
    expect(grant.description).toContain('Recharge 5-6 spent');
    // the ONLY store write is the spent stamp — campaign-keyed (#1019); zero
    // dice rolled here (d6 5-6 recovery rides rollMonsterRecharges, the
    // monsterRecharge lane #1072).
    expect(deps.setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(deps.setRuntimeValue).toHaveBeenCalledWith('Gnoll Pack Lord 1', 'monsterRecharge', { 'Incite Rampage': { recharged: false, threshold: 5 } }, 'test-campaign');
    expect(deps.addEntry.mock.calls.every(([campaign]) => campaign === 'test-campaign')).toBe(true);
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('Bandit 1'));
  });
});
