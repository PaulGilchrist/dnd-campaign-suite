// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1449: Sea Hag "Illusory Appearance" — formerly a FAIL(a) MISROUTE row:
// the caster's "spell save DC 13" (a CON caster stat) was transcribed into
// row-level save_dc/save_type, arming a real "DC 13 Constitution" chip that
// FORCED a saving throw on the armed target and paid NOTHING (save_effect ""
// → saveConditions []), while the disguise itself was never granted.
// Disguise Self is a save-less SELF cast. Fix: strip save_dc/save_type/
// attack_bonus (keys DELETED — the full-row verbatim pin proves it) + author
// automation:{type:"monster_self_buff", effect:"disguised", rounds:14400}
// (24 hours §37 hours×600) — the row rides the live MA-0655/0658/0780
// monsterSelfBuff seam with ZERO new chip-route code. te `disguised` is a
// DISTINCT key from `invisible`/`ethereal`: the sea-hag's own honest disk
// set is Claw / Death Glare / Illusory Appearance — NO Invisible Passage
// (that is the green-hag lane) — and the isMonsterSelfBuffRow filter proves
// exactly one row qualifies. RAW has NO uses limit → the MA-0020 gate stays
// honestly null (truth-table owner monsterAbilityUses.test.js, MA-0020 gate
// ladder it.each "unlimited row (no authored uses) → null"; the
// flow's zero-spend census proves it end-to-end); the already-active te
// latch is the ONLY gate. No attack/cast enders — RAW the disguise lasts
// the full duration (the bystander `invisible` survivor in the press flow
// proves this lane never touches the invisibility keys).
//
// selfBuff family map: owner monsterSelfBuff.test.js (duergar disk-row
// verbatim it.each, refusal-branch snapshot() zero-write census,
// popupPhrase + grant-copy exact toBe in the triple press, ender consumer
// "MA-0658 endSelfBuffOnTrigger ender consumer (sole owner)", enlarge leg
// "MA-0658 enlarge ender inside the grant seam", registry copy guards);
// ghost (ethereal at-will + Border Ethereal prose); green-hag (invisible
// 1/Day); imp/quasit (invisible, at will); sea-hag = THIS lane (disguised,
// at will, save-less). Chip arming → MonsterAction.self-buff.test.jsx
// (Sea Hag Illusory Appearance At Will entry). Registry te shape → golden
// targetEffectDefinitions.test.js roster census (#1012); its copy-guard
// table does NOT cover `disguised`, so this lane's 'not a target save'
// phrase pin stays here.
//
// Maintainer trim 2026-12-11 (family template, imp/quasit precedent):
// - anti-bleed it.each (3) REMOVED — twin grant copies are pinned by exact
//   toBe elsewhere (base grantDesc :236-243; ghost :107; succubus :174) and
//   twin popup copies by effect-specific phrase anchors (base popupPhrase
//   :244; succubus :175-179); the disguised-branch direction is owned by
//   this file's exact grant/popup pins below. The not.toContain mirrors
//   were weaker restatements of those exact pins.
// - direct gate-null call REMOVED (truth-table owner monsterAbilityUses.
//   test.js:122 + the flow's zero-spend census prove it end-to-end; imp
//   precedent).
// - 3× save_dc/save_type/attack_bonus `in`-false + order-sensitive
//   Object.keys keyset + separately-pinned description/automation → ONE
//   order-insensitive full-row verbatim toEqual (ghost/succubus #1142
//   template — strictly stronger: also pins the sanctioned legacy
//   empty-string keyset values).
// - full action-name census + legendary/lair/reactions empty-array census
//   REMOVED (data archaeology — brittle to unrelated disk growth; the
//   filter census is the self-buff-relevant claim; imp precedent).
// - press-2 te re-pin REMOVED (refusal-branch zero-write census owned by
//   base monsterSelfBuff.test.js snapshot() :249-252 on the same
//   effect-agnostic branch); press-1 ability_use log check REMOVED
//   (subsumed by logs length-1 + the grant pin); not-'use(s) left' popup
//   check REMOVED (subsumed by the exact popup pin — single call site).
// - post-press-3 Set(rounds) → expirations[1] toEqual expirations[0]
//   (green-hag/imp/quasit precedent: strictly stronger — the re-grant arms
//   the IDENTICAL stamp press-1's exact toEqual already pins).
// old->new: disk[1 keyset decomposition]→disk[1 full-row verbatim];
// flow[1 triple-press, censuses trimmed]; anti-bleed[3]→0 (owners cited).
//
// Maintainer audit 2026-12-25: both tests RE-VALIDATED against every cited
// owner — NO tests added/removed/rewritten (the file is already at minimum:
// 1 disk pin + 1 triple press, each unique). Findings: (1) the full-row
// toEqual IGNORES undefined properties, so the explicit
// uses/maxUses/usage toBeUndefined() checks are LOAD-BEARING (the only
// at-will absence pin) — do not "consolidate" them into the toEqual;
// (2) the longRest expiration pin, the disguised-branch grant/popup/
// refusal copy, the multi-word illusory_appearance_refused slug and the
// B4-5e cast-face stamp are pinned ONLY here (base triple press pins the
// innate/zero-stamp side; the registry copy-guard table omits `disguised`);
// (3) header line-number citations drifted with sibling edits — owners are
// cited by anchor name from here on, never by line number.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
  selfBuffRounds,
} from './monsterSelfBuff.js';
import { getEffectDefinition } from '../combat/conditions/targetEffectDefinitions.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';
// B4-5e: the cast-event record the proceeding press stamps (the sea-hag row
// is a CAST face — "The hag casts <strong>Disguise Self</strong>"; see
// monsterSelfBuff.js stampSelfBuffCastFace).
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

const seaHag = monstersData.find(m => m.index === 'sea-hag');
// BY NAME verbatim (#1086/#1094) — never positional.
const ILLUSORY_ROW = seaHag.actions.find(a => a.name === 'Illusory Appearance');
const SEA_HAG_DESC = "The hag casts <strong>Disguise Self</strong>, using Constitution as the spellcasting ability (spell save DC 13). The spell's duration is 24 hours.";

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1449 Illusory Appearance disk row (by name) — save-less misroute fixed, AT WILL ungated', () => {
  it('sea-hag Illusory Appearance pins the full keyset verbatim — save_dc/save_type/attack_bonus DELETED, automation disguised rounds:14400, no uses; it is the ONLY self-buff row on the sea hag', () => {
    expect(seaHag?.name).toBe('Sea Hag');
    // Full-row verbatim (#1142 shape, ghost/succubus template): ONE
    // order-insensitive toEqual — the MA-1449 misroute keys are DELETED (a
    // save-less SELF cast never arms a forced saving throw) and the disk
    // keeps ONLY the sanctioned (with legacy empty-string) keys — nothing
    // new may re-arm a chip.
    expect(ILLUSORY_ROW).toEqual({
      name: 'Illusory Appearance',
      description: SEA_HAG_DESC,
      save_effect: '',
      range: '',
      reach: '',
      recharge: '',
      // rounds:14400 = 24 hours on the round-counter seam, never wall-clock.
      automation: { type: 'monster_self_buff', effect: 'disguised', rounds: 14400 },
    });
    expect(isMonsterSelfBuffRow(ILLUSORY_ROW)).toBe(true);
    expect(selfBuffRounds(ILLUSORY_ROW)).toBe(14400);
    // RAW: no uses limit on this stat block → At Will (§57). The flow's
    // zero-spend census proves the MA-0020 gate stays honestly null
    // end-to-end (truth-table owner monsterAbilityUses.test.js, gate
    // ladder "unlimited row → null").
    expect(ILLUSORY_ROW.uses).toBeUndefined();
    expect(ILLUSORY_ROW.maxUses).toBeUndefined();
    expect(ILLUSORY_ROW.usage).toBeUndefined();
    // Discriminator exactly-once PER CARD (#1086): Claw / Death Glare stay
    // inert to this seam — and there is NO Invisible Passage on this card
    // (that is the green-hag lane).
    expect(seaHag.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Illusory Appearance']);
    // Registry te shape → golden targetEffectDefinitions.test.js:112 (#1012);
    // its copy-guard table does NOT cover `disguised`, so only this
    // ticket's save-less truth phrase is pinned here.
    expect(getEffectDefinition('disguised').description).toContain('not a target save');
  });
});

describe('MA-1449 honest triple press — save-less AT WILL zero-spend, real te latch, re-grant after the clock drops the te', () => {
  it('press 1 arms te `disguised` exact bytes on self, save-less, ZERO spend; PC decoy + bystander invisible untouched; press 2 refuses already_disguised zero-write; after the te drops, press 3 re-grants at will with still zero spend', async () => {
    // Loud PC decoy (#948/#1057): same effect key on another target must
    // neither block the hag's press nor be disturbed by it. Bystander te
    // `invisible` proves this lane never touches the invisibility keys.
    store[TE_KEY] = [
      { target: 'PC 1', effect: 'disguised', source: 'Archmage 1' },
      { target: 'PC 2', effect: 'invisible', source: 'Archmage 1' },
    ];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: ILLUSORY_ROW,
      monsterName: 'Sea Hag 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });

    // Press 1 — at will, save-less: remaining null, ZERO spend (§57 — the
    // uses store is NEVER written on this lane), no one rolls a save.
    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: 'disguised', rounds: 14400, remaining: null, thp: null, allyNames: [] });
    // te stamp exact producer bytes (#993): duration:minute, no bolster legs,
    // bystander + decoy byte-untouched.
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'disguised', source: 'Archmage 1' },
      { target: 'PC 2', effect: 'invisible', source: 'Archmage 1' },
      { target: 'Sea Hag 1', effect: 'disguised', source: 'Sea Hag 1', duration: 'minute', rounds: 14400, actionName: 'Illusory Appearance' },
    ]);
    // The ONE merged clock: rounds:14400 carries the day-scale 'longRest'
    // sweep class (≥24h ladder rung — the family's only longRest stamp pin;
    // drain/maturity owned by expirationQueue.test.js).
    expect(expirations).toEqual([{
      attackerName: 'Sea Hag 1',
      targetName: 'Sea Hag 1',
      campaignName: 'test-campaign',
      rounds: 14400,
      until: 'longRest',
      effects: [{ type: 'remove_target_effect', effectKey: 'disguised', source: 'Sea Hag 1', target: 'Sea Hag 1' }],
    }]);
    // The grant is the ONLY log — the sequence itself proves zero spend (no
    // ability_use leg; gate-null truth-table owner monsterAbilityUses.test.js).
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'disguised_granted', characterName: 'Sea Hag 1', abilityName: 'Illusory Appearance' });
    // §278: the `disguised` branch renders its OWN honest copy — exact bytes
    // carry the save-less truth ("never a target save") and the RAW
    // no-attack/cast-enders clause; the invisibility else-copy
    // ("turns invisible"/attack-enders) is absent transitively.
    expect(logs[0].description).toBe('Sea Hag 1 Illusory Appearance: te `disguised` armed on itself for 14400 rounds (24 hours) — the hag casts Disguise Self on itself (save-less SELF cast — the row\'s "spell save DC 13" is the hag\'s caster stat, never a target save); no attack/cast enders — RAW the disguise lasts the full duration. Truelook, physical inspection (DC 20 Intelligence (Investigation)) and dispel-magic are GM-enforced. At Will, no uses limit; a re-cast while disguised refuses zero-cost via the `illusory_appearance_refused` / already_disguised latch.');
    // Popup: disguised branch exact bytes — save-less truth + At Will, and
    // with no uses authored there is NO "use(s) left" counter (§57).
    expect(setPopupHtml).toHaveBeenCalledWith('<div class="mc-prerequisite-refusal"><h3>Sea Hag 1 is Disguised</h3><p>Sea Hag 1 casts Disguise Self on itself via Illusory Appearance — te `disguised` armed for 14400 rounds (24 hours) (one merged clock). Save-less SELF cast: no one rolls a save (the row\'s "spell save DC 13" is the hag\'s caster stat). Truelook / inspection / dispel-magic GM-enforced. At Will — no uses limit.</p></div>');
    // Zero-write census (#1026): the te store + the B4-5e cast record only —
    // no uses store, no foreign te removal writes. That IS the gate-null
    // proof end-to-end.
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
    // B4-5e: the sea-hag's Illusory Appearance is a CAST face ("The hag
    // casts <strong>Disguise Self</strong>"), so the proceeding press stamps
    // the campaign lastSpellCast record (#789 shape; cold board cache →
    // round 1) — the row's spell name is the record's spellName.
    expect(store[CAST_KEY]).toEqual({ casterName: 'Sea Hag 1', spellName: 'Disguise Self', round: 1, timestamp: expect.any(Number) });

    // Press 2 — latch read off REAL store bytes, not an injected fixture (#949).
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Zero-write census (#1026): one clock only — the refusal branch's store
    // zero-write is owned by base monsterSelfBuff.test.js snapshot() on the
    // same effect-agnostic branch.
    expect(expirations).toHaveLength(1);
    // The sequence proves the multi-word refusal slug ("Illusory Appearance"
    // → illusory_appearance_refused, §278 action-name-derived) AND zero
    // ability_use spend across both presses.
    expect(logs.map(l => l.automationType || l.type)).toEqual(['disguised_granted', 'illusory_appearance_refused']);
    expect(logs[1]).toMatchObject({ automationDetail: 'already_disguised', characterName: 'Sea Hag 1', abilityName: 'Illusory Appearance' });
    expect(logs[1].description).toBe('Sea Hag 1 is already disguised — Illusory Appearance refused, zero use spent. Refusal reason: already_disguised.');
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Already Disguised'));

    // The te drops at its 14400-round clock expiry (consumer bytes owned by
    // the expirationQueue lane; the invisible-only endSelfBuffOnTrigger
    // consumer is owned by monsterSelfBuff.test.js's ender-consumer block
    // — and disguised is NOT one of their keys: RAW the disguise has no
    // attack/cast enders).
    // Simulated here by clearing this lane's self te, honest to the next press.
    store[TE_KEY] = [
      { target: 'PC 1', effect: 'disguised', source: 'Archmage 1' },
      { target: 'PC 2', effect: 'invisible', source: 'Archmage 1' },
    ];

    // Press 3 — at will re-grant: ungated §57, STILL zero spend forever.
    const third = await press();
    expect(third).toEqual({ resolved: true, effectKey: 'disguised', rounds: 14400, remaining: null, thp: null, allyNames: [] });
    expect(store[TE_KEY]).toHaveLength(3);
    expect(expirations).toHaveLength(2);
    expect(logs.filter(l => l.type === 'ability_use')).toHaveLength(0);
    // Re-grant re-stamps the SAME cast record (at will, still zero spend).
    expect(Object.keys(store)).toEqual([TE_KEY, CAST_KEY]);
    // Seam clock is round-counter only — never wall-clock (MANDATORY flag):
    // the re-grant arms the IDENTICAL stamp press-1's exact toEqual pins.
    expect(expirations[1]).toEqual(expirations[0]);
  });
});