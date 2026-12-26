// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1369: Quasit "Invisibility" — formerly a zero-affordance prose-only row
// with a junk attack_bonus:0 "+0" chip (§490) and no automation; normalized
// onto the LIVE MA-0658/MA-0919 monster_self_buff seam by MA-1019's imp
// template: automation:{type:"monster_self_buff", effect:"invisible",
// rounds:600} + spellcasting_ability:"Charisma", junk stripped.
// Quasit-DISTINCT core (imp #1140 VERBATIM template): AT WILL — RAW innate
// invisibility authors NO uses/maxUses/usage, so the MA-0020 gate is
// honestly null (§230; gate-null truth-table owner
// monsterAbilityUses.test.js:122) and presses NEVER spend: no uses store,
// no ability_use log, no "use(s) left" popup copy. The REAL already-active
// te latch is the only gate. rounds:600 is the BINDING backstop on the
// round counter, never wall-clock (§37 hours×600); the RAW attack/cast
// enders (Rend / cast) are the real enders. Invisibility lives only at
// quasit actions[1]; Shape-Shift rides its own monster_shape_shift lane
// (#1371).
//
// selfBuff family map: owner monsterSelfBuff.test.js (duergar enlarged +
// invisible rows :108-117, triple-press snapshot() zero-write census
// :259-262, ender consumer :365-402, enlarge leg :327); ghost #1138
// (ethereal 8h at-will); green-hag #1139 (invisible 1/Day); imp #1140
// (invisible, at will); quasit = THIS lane (invisible, at will); the
// sprite + will-o-wisp at-will lanes have since shipped — their bytes are
// never absorbed here.
//
// Maintainer trim (#1138/#1139/#1140 family lessons, rec #1140 applied):
// - twin byte-mirror deleted: the quasit row is pinned verbatim here; the
//   at-will twin shape by the imp lane, duergar row by owner :108-117, hag
//   row by green-hag lane — identity follows transitively (delete-citing).
// - endSelfBuffOnTrigger attack/inert ender tests deleted: generic consumer
//   bytes for te `invisible` owned by monsterSelfBuff.test.js:365-402
//   (same key; #1138/#1139/#1140 precedent).
// - registry te bytes → golden targetEffectDefinitions.test.js:122/#1012;
//   description clauses additionally owned by monsterSelfBuff.test.js:143-146.
// - Rend/Scare inert pins folded into the isMonsterSelfBuffRow
//   discriminator filter (#1035); Shape-Shift bytes owned by
//   monsterShapeShift.ma1371-quasit.test.js (MA-1020 §216 stale-pin rule;
//   that file delegates the Invisibility mirror cut to THIS lane).
// - injected deps/activeTe fixtures PURGED — real registerTargetEffect/
//   getActiveTargetEffect run on a store-faithful runtime (#1137/#1091);
//   latch store-backed (#949); exact toBe stamps (#993); zero-write census
//   (#1026); loud PC decoy + bystander survivor (#948/#1057); seam clock
//   never wall-clock (MANDATORY).
// Maintainer pass 2026-12-11 (imp-lane template 2026-12-11 applied):
// Trims: spellcasting_ability disk pin removed (owned with behavioral
// context by MonsterAction.ma1016-fog-cloud-chip.test.jsx:121-122; the
// verbatim description already pins the Charisma claim); direct gate-null
// call removed (truth-table owner monsterAbilityUses.test.js:122 + the
// flow's zero-spend census prove it end-to-end); full-keyset Object.keys
// pin removed (order-sensitive data archaeology — imp/green-hag lanes pin
// no keyset; junk-key absence is behaviorally inert on an automation row);
// legendary/lair/reactions empty-array census removed (data archaeology —
// brittle to unrelated disk growth; the discriminator filter owns "only
// self-buff row" on the actions surface); press-2 te re-pin removed
// (refusal-branch zero-write census owned by base monsterSelfBuff.test.js
// snapshot() :259-262 on the same effect-agnostic branch); press-1 popup
// body re-pins removed (head 'turns invisible' kept as render anchor per
// green-hag; tail 'Ends on attack…' owned by base popupPhrase :201);
// post-press-3 clock-SET assertion REPLACED by expirations[1] toEqual
// expirations[0] — same line, strictly stronger: the re-grant arms the
// IDENTICAL round-counter stamp press-1's exact toEqual already pins.
// old->new: disk[4]→disk[1]; grant-flow[4]→flow[1 honest triple-press];
// enders[2]→0 (owner monsterSelfBuff.test.js:365-402); registry[1]→golden
// #1012.
// Maintainer pass 2026-12-25: citations re-verified against the CURRENT
// owner line numbers (duergar rows :190-197→:108-117; snapshot() census
// :259-262; ender consumer :355-392→:365-402; enlarge leg :317→:327;
// golden :113→:122; copy-guards :141→:143-146; popupPhrase :196→:201) —
// the owner file grew a B4-5e whole-DB cast-face census (:404-442) that
// shifted every citation below it. Family map updated: the sprite and
// will-o-wisp at-will lanes have shipped since 2026-12-11. Press-3
// cast-record comment aligned with what the census actually asserts (the
// re-stamp writes IDENTICAL bytes, so a value pin could not distinguish it
// — the zero-uses key census IS the contract). Tests UNCHANGED: 2 tests,
// each uniquely covering (the quasit-only disk-row pin + the honest
// at-will triple-press flow); no sibling lane owns the quasit row's bytes
// (the B4-5e census only derives the cast spell NAME, never the automation
// shape / uses-absence / discriminator uniqueness pinned in test 1).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
  selfBuffRounds,
} from './monsterSelfBuff.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';
// B4-5e: the cast-event record the proceeding press stamps (the quasit row
// is a CAST face — "The quasit casts <strong>Invisibility</strong> on
// itself"; see monsterSelfBuff.js stampSelfBuffCastFace).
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

const quasit = monstersData.find(m => m.index === 'quasit');
// BY NAME verbatim (#1086/#1094) — never positional.
const INVIS_ROW = quasit.actions.find(a => a.name === 'Invisibility');
const QUASIT_INVIS_DESC = 'The quasit casts <strong>Invisibility</strong> on itself, requiring no spell components and using Charisma as the spellcasting ability.';

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1369 Quasit Invisibility disk row (by name) — AT WILL, honestly ungated', () => {
  it('quasit Invisibility authors monster_self_buff automation verbatim, rounds:600, NO uses authored (§230 At Will honestly ungated); it is the ONLY self-buff row on the quasit', () => {
    expect(quasit?.name).toBe('Quasit');
    expect(INVIS_ROW.description).toBe(QUASIT_INVIS_DESC);
    expect(INVIS_ROW.automation).toEqual({ type: 'monster_self_buff', effect: 'invisible', rounds: 600 });
    expect(isMonsterSelfBuffRow(INVIS_ROW)).toBe(true);
    expect(selfBuffRounds(INVIS_ROW)).toBe(600);
    // RAW innate at will → no uses limit authored; the flow test below proves
    // the MA-0020 gate stays honestly null end-to-end (zero-spend census).
    expect(INVIS_ROW.uses).toBeUndefined();
    expect(INVIS_ROW.maxUses).toBeUndefined();
    expect(INVIS_ROW.usage).toBeUndefined();
    // Discriminator reach-guard (#1035): Rend/Scare stay inert and
    // Shape-Shift rides its own monster_shape_shift lane (bytes owned by
    // monsterShapeShift.ma1371-quasit.test.js, MA-1020 §216 — that file
    // delegates the Invisibility mirror cut to THIS lane).
    expect(quasit.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Invisibility']);
  });
});

describe('MA-1369 honest triple press — AT WILL zero-spend, real te latch, re-grant after ender', () => {
  it('press 1 arms te `invisible` exact bytes on self with ZERO spend; PC decoy untouched; press 2 refuses already_invisible zero-write; after the te drops, press 3 re-grants at will with still zero spend', async () => {
    // Loud PC decoy (#948/#1057): same effect key on another target must
    // neither block the quasit's press nor be disturbed by it.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: INVIS_ROW,
      monsterName: 'Quasit 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });

    // Press 1 — at will: remaining null, ZERO spend (§230 ungated — the
    // uses store is NEVER written on this lane).
    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'invisible', rounds: 600, remaining: null, thp: null, allyNames: [] });
    // te stamp exact producer bytes (#993): duration:minute, no bolster legs.
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'invisible', source: 'Archmage 1' },
      { target: 'Quasit 1', effect: 'invisible', source: 'Quasit 1', duration: 'minute', rounds: 600, actionName: 'Invisibility' },
    ]);
    expect(expirations).toEqual([{
      attackerName: 'Quasit 1',
      targetName: 'Quasit 1',
      campaignName: 'test-campaign',
      rounds: 600,
      until: 'rest',
      effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: 'Quasit 1', target: 'Quasit 1' }],
    }]);
    // The grant is the ONLY log — the sequence itself proves zero spend (no
    // ability_use leg; gate-null truth-table owner monsterAbilityUses.test.js).
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted']);
    expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'invisible_granted', characterName: 'Quasit 1', abilityName: 'Invisibility' });
    // Quasit renders the family else-copy verbatim — the duergar-residual
    // "or uses its Enlarge" clause is asserted honestly (quasit has no
    // Enlarge; the real enders are attack/cast, §70 advisory).
    expect(logs[0].description).toBe('Quasit 1 Invisibility: te `invisible` armed on itself for 600 rounds (1 hour) — ends when it attacks, casts a spell, or uses its Enlarge (attack/cast/enlarge enders drop the te with an `invisible_ended` log), or when its clock runs out. Concentration-break ender and invisibility advantage/disadvantage adjudication are GM-enforced.');
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('turns invisible'));
    // At Will, no uses authored → no uses counter in the popup (§230).
    expect(setPopupHtml).not.toHaveBeenCalledWith(expect.stringContaining('use(s) left'));
    // Zero-spend census (#1026): the te store + the B4-5e cast record only —
    // the uses store NEVER appears; that IS the gate-null proof end-to-end.
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
    // B4-5e: the quasit's Invisibility is a CAST face ("The quasit casts
    // <strong>Invisibility</strong> on itself"), so the proceeding press
    // stamps the campaign lastSpellCast record (#789 shape; cold board
    // cache → round 1) — the exact twin of the imp lane's adjudicated pin.
    expect(store[CAST_KEY]).toEqual({ casterName: 'Quasit 1', spellName: 'Invisibility', round: 1, timestamp: expect.any(Number) });

    // Press 2 — latch read off REAL store bytes, not an injected fixture (#949).
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Zero-write census (#1026): no second clock; the refusal branch's store
    // zero-write is owned by base monsterSelfBuff.test.js snapshot() on the
    // same effect-agnostic branch.
    expect(expirations).toHaveLength(1);
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted', 'invisibility_refused']);
    expect(logs[1]).toMatchObject({ automationDetail: 'already_invisible', characterName: 'Quasit 1', abilityName: 'Invisibility' });
    expect(logs[1].description).toBe('Quasit 1 is already invisible — Invisibility refused, zero use spent. Refusal reason: already_invisible.');
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Already Invisible'));

    // The te drops early via an attack/cast ender (consumer bytes owned by
    // monsterSelfBuff.test.js:365-402 — #1138/#1139/#1140 precedent).
    // Simulated here by clearing the harness store, honest to this lane's
    // next press.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];

    // Press 3 — at will re-grant: ungated §230, STILL zero spend forever.
    const third = await press();
    expect(third).toEqual({ resolved: true, effectKey: 'invisible', rounds: 600, remaining: null, thp: null, allyNames: [] });
    expect(store[TE_KEY]).toHaveLength(2);
    // Seam clock is round-counter only — never wall-clock (MANDATORY flag):
    // the re-grant arms the IDENTICAL stamp press-1's exact toEqual pins.
    expect(expirations).toHaveLength(2);
    expect(expirations[1]).toEqual(expirations[0]);
    expect(logs.filter(l => l.type === 'ability_use')).toHaveLength(0);
    // Re-grant leaves the SAME cast record standing (stampSelfBuffCastFace
    // re-stamps identical bytes on every resolved grant; at will, still zero
    // spend — the key census above is the zero-uses proof).
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
  });
});
