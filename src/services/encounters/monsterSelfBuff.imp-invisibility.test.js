// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1019: Imp "Invisibility" rides the monster_self_buff seam:
// automation:{type:"monster_self_buff", effect:"invisible", rounds:600}.
// Imp-DISTINCT core (#1139 family map): AT WILL — RAW innate invisibility
// authors NO uses/maxUses, so the MA-0020 gate is honestly null (§230 At
// Will ungated; truth-table owner monsterAbilityUses.test.js gate-null row)
// and presses NEVER spend: no uses store, no ability_use log, no "use(s)
// left" popup copy. The REAL already-active te latch is the only gate.
// rounds:600 is the BINDING backstop on the round counter, never wall-clock
// (§37 hours×600); the RAW attack/cast enders are the real enders.
// B4-5e: this row is the lane's adjudicated CAST face ("The imp casts
// <strong>Invisibility</strong> on itself") — the proceeding press stamps the
// campaign lastSpellCast record; zero-spend censuses are [TE_KEY, CAST_KEY].
//
// Ownership map (deliberately NOT tested here — do not re-add):
// - generic te `invisible` enders (attack/inert/enlarge) + refusal-branch
//   zero-write snapshot + popup phrase tails: owner monsterSelfBuff.test.js
//   (ender consumer ~:355-392, copy-guards ~:141/:196).
// - gate-null truth table: monsterAbilityUses.test.js; the flow's zero-spend
//   census proves it end-to-end here.
// - registry te bytes: golden targetEffectDefinitions.test.js (#1012).
// - Shape-Shift lane + imp flight bytes: monsterShapeShift.ma1020-imp.test.js
//   (#1020 §216); the isMonsterSelfBuffRow discriminator stays as this
//   lane's own reach-guard (#1035).
// - sibling lanes own their own monsters verbatim: ghost #1138, green-hag
//   #1139 (1/Day twin), quasit/sprite/wisp — never absorbed here.
// Harness laws: real registerTargetEffect/getActiveTargetEffect on a
// store-faithful runtime (#1137/#1091); latch store-backed (#949); exact
// toBe stamps (#993); zero-write census (#1026); loud PC decoy + bystander
// survivor (#948/#1057); seam clock never wall-clock (MANDATORY).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
  selfBuffRounds,
} from './monsterSelfBuff.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';
// B4-5e: the cast-event record the proceeding press stamps (the imp row is a
// CAST face — see monsterSelfBuff.js stampSelfBuffCastFace).
const CAST_KEY = 'campaign|lastSpellCast|test-campaign';

// Store-faithful runtime (#1137): plain KV semantics only — the REAL
// registerTargetEffect/getActiveTargetEffect run on top of it, so the
// already-active latch is store-backed, not an injected fixture (#949).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (scope, key, campaign) => store[`${scope}|${key}|${campaign}`],
  setRuntimeValue: (scope, key, value, campaign) => {
    store[`${scope}|${key}|${campaign}`] = value;
    return Promise.resolve();
  },
  getAllStoreKeys: () => [],
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: (campaign, entry) => {
    logs.push(entry);
    return Promise.resolve();
  },
}));
// addExpiration recorder: the expirationQueue consumer lane owns its own
// tests; here the exact ONE merged clock stamp IS the contract.
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: (entry) => { expirations.push(entry); },
  KEY: 'pendingExpirations',
}));

const imp = monstersData.find(m => m.index === 'imp');
// BY NAME verbatim (#1086/#1094) — never positional.
const INVIS_ROW = imp.actions.find(a => a.name === 'Invisibility');
const IMP_DESC = 'The imp casts <strong>Invisibility</strong> on itself, requiring no spell components and using Charisma as the spellcasting ability.';

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1019 Imp Invisibility disk row (by name) — AT WILL, honestly ungated', () => {
  it('imp Invisibility authors monster_self_buff automation verbatim, rounds:600, NO uses authored (§230 At Will honestly ungated); it is the ONLY self-buff row on the imp', () => {
    expect(imp?.name).toBe('Imp');
    expect(INVIS_ROW.description).toBe(IMP_DESC);
    expect(INVIS_ROW.automation).toEqual({ type: 'monster_self_buff', effect: 'invisible', rounds: 600 });
    expect(isMonsterSelfBuffRow(INVIS_ROW)).toBe(true);
    expect(selfBuffRounds(INVIS_ROW)).toBe(600);
    // RAW innate at will → no uses limit authored; the flow test below proves
    // the MA-0020 gate stays honestly null end-to-end (zero-spend census).
    expect(INVIS_ROW.uses).toBeUndefined();
    expect(INVIS_ROW.maxUses).toBeUndefined();
    expect(INVIS_ROW.usage).toBeUndefined();
    // Discriminator reach-guard (#1035): Sting stays inert and Shape-Shift
    // rides its own monster_shape_shift lane (bytes owned by
    // monsterShapeShift.ma1020-imp.test.js, MA-1020 §216).
    expect(imp.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Invisibility']);
  });
});

describe('MA-1019 honest triple press — AT WILL zero-spend, real te latch, re-grant after ender', () => {
  it('press 1 arms te `invisible` exact bytes on self with ZERO spend; PC decoy untouched; press 2 refuses already_invisible zero-write; after the te drops, press 3 re-grants at will with still zero spend', async () => {
    // Loud PC decoy (#948/#1057): same effect key on another target must
    // neither block the imp's press nor be disturbed by it.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: INVIS_ROW,
      monsterName: 'Imp 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });

    // Press 1 — at will: remaining null, ZERO spend (vs green-hag #1139's
    // uses:1 1/Day twin lane — imp never writes a uses store).
    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'invisible', rounds: 600, remaining: null, thp: null, allyNames: [] });
    // te stamp exact producer bytes (#993): duration:minute, no bolster legs.
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'invisible', source: 'Archmage 1' },
      { target: 'Imp 1', effect: 'invisible', source: 'Imp 1', duration: 'minute', rounds: 600, actionName: 'Invisibility' },
    ]);
    expect(expirations).toEqual([{
      attackerName: 'Imp 1',
      targetName: 'Imp 1',
      campaignName: 'test-campaign',
      rounds: 600,
      until: 'rest',
      effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: 'Imp 1', target: 'Imp 1' }],
    }]);
    // The grant is the ONLY log — the sequence itself proves zero spend (no
    // ability_use leg; gate-null truth-table owner monsterAbilityUses.test.js).
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted']);
    expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'invisible_granted', characterName: 'Imp 1', abilityName: 'Invisibility' });
    // Imp renders the family else-copy verbatim — the duergar-residual
    // "or uses its Enlarge" clause is asserted honestly (imp has no
    // Enlarge; the real enders are attack/cast, §70 advisory).
    expect(logs[0].description).toBe('Imp 1 Invisibility: te `invisible` armed on itself for 600 rounds (1 hour) — ends when it attacks, casts a spell, or uses its Enlarge (attack/cast/enlarge enders drop the te with an `invisible_ended` log), or when its clock runs out. Concentration-break ender and invisibility advantage/disadvantage adjudication are GM-enforced.');
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('turns invisible'));
    // At Will, no uses authored → no uses counter in the popup (§230).
    expect(setPopupHtml).not.toHaveBeenCalledWith(expect.stringContaining('use(s) left'));
    // Zero-spend census (#1026): the te store + the B4-5e cast record only —
    // the uses store NEVER appears; that IS the gate-null proof end-to-end.
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
    // B4-5e: the imp's Invisibility is a CAST face — "The imp casts
    // <strong>Invisibility</strong> on itself" (the row MA-1019 migrated OFF
    // the utility cast lane onto this seam) — so the proceeding press stamps
    // the campaign lastSpellCast record (#789 shape; cold board cache
    // → round 1). The creature_within_5ft_casts_spell gate (Mage Slayer
    // face) was blind to this genuine monster spell cast pre-fix.
    expect(store[CAST_KEY]).toEqual({ casterName: 'Imp 1', spellName: 'Invisibility', round: 1, timestamp: expect.any(Number) });

    // Press 2 — latch read off REAL store bytes, not an injected fixture (#949).
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Zero-write census (#1026): no second clock; the refusal branch's store
    // zero-write is owned by base monsterSelfBuff.test.js snapshot() on the
    // same effect-agnostic branch.
    expect(expirations).toHaveLength(1);
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted', 'invisibility_refused']);
    expect(logs[1]).toMatchObject({ automationDetail: 'already_invisible', characterName: 'Imp 1', abilityName: 'Invisibility' });
    expect(logs[1].description).toBe('Imp 1 is already invisible — Invisibility refused, zero use spent. Refusal reason: already_invisible.');
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Already Invisible'));

    // The te drops early via an attack/cast ender (consumer bytes owned by
    // monsterSelfBuff.test.js:355-392 — #1138/#1139 precedent). Simulated
    // here by clearing the harness store, honest to this lane's next press.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];

    // Press 3 — at will re-grant: ungated §230, STILL zero spend forever.
    const third = await press();
    expect(third).toEqual({ resolved: true, effectKey: 'invisible', rounds: 600, remaining: null, thp: null, allyNames: [] });
    // Exact bytes, not just length: the re-grant must arm the SAME producer
    // stamp press-1 pins (a length-only check would pass on wrong bytes).
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'invisible', source: 'Archmage 1' },
      { target: 'Imp 1', effect: 'invisible', source: 'Imp 1', duration: 'minute', rounds: 600, actionName: 'Invisibility' },
    ]);
    // Seam clock is round-counter only — never wall-clock (MANDATORY flag):
    // the re-grant arms the IDENTICAL stamp press-1's exact toEqual pins.
    expect(expirations).toHaveLength(2);
    expect(expirations[1]).toEqual(expirations[0]);
    expect(logs.filter(l => l.type === 'ability_use')).toHaveLength(0);
    // Re-grant re-stamps the SAME cast record (at will, still zero spend).
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
  });
});
