// @maintained-by-ai 2026-12-11
// MA-1720: Will-o'-Wisp "Invisibility" — formerly a prose-only inert row
// (name + description ONLY, zero affordance; SelfBuffLink short-circuits
// without the structured automation key). NOW normalized onto the LIVE
// MA-1019 imp / MA-1522 sprite byte-shape automation:{type:
// "monster_self_buff", effect:"invisible", rounds:600}. The wisp description
// stays byte-unchanged (no <strong> wrap). WISP-DISTINCT core (disk-verified
// 2026-12-11): the row carries NO spellcasting_ability — every twin's row
// (sprite/imp/quasit) authors spellcasting_ability:"Charisma"; the wisp's is
// innate magic, not a spell cast, so the absence is a unique contract pinned
// here (focused toBeUndefined, not an order-sensitive full-keyset). At will —
// disk authors NO uses/maxUses/usage, so the MA-0020 gate is honestly null
// (truth-table owner monsterAbilityUses.test.js:122) and presses NEVER spend:
// no uses store, no ability_use log, no "use(s) left" popup copy. rounds:600
// is the BINDING backstop on the round counter, never wall-clock. RAW "until
// it attacks or uses its Consume Life, or until its concentration ends": the
// attack ender is live via MonsterCardModal endSelfBuffOnTrigger; Consume
// Life is a bonus-action TRAIT (traits[], not actions[] — disk-honest pin
// below: no automation, no chip); the concentration-break ender stays §70
// advisory — same residual as the sprite/imp twins.
//
// selfBuff family map: owner monsterSelfBuff.test.js (duergar enlarged +
// invisible rows :190-197; refusal zero-write census snapshot() :249-252;
// popupPhrase tail :196; enlarge leg :317; endSelfBuffOnTrigger ender
// consumer sole owner :355-392); ghost #1138 (ethereal 8h at-will);
// green-hag #1139 (invisible 1/Day); imp #1140 (invisible, at will);
// quasit #1142 (invisible, at will; canonical template); sprite #1144
// (invisible, at will); sea-hag #1143 (disguised); wisp = THIS lane
// (invisible, at will; its bytes never absorbed cross-lane).
//
// Maintainer pass 2026-12-11 (imp/quasit/sprite-lane template applied):
// citations re-verified against current owner line numbers (ender consumer
// :327-405→:355-392; golden :110→targetEffectDefinitions.test.js:113).
// Trims: direct gate-null call removed (truth-table owner
// monsterAbilityUses.test.js:122 + the flow's zero-spend census prove it
// end-to-end); full-keyset Object.keys pin removed (order-sensitive data
// archaeology — the wisp-DISTINCT part, spellcasting_ability ABSENCE,
// survives as a focused pin, disk-verified unique vs sprite/imp/quasit);
// legendary/lair/reactions empty-array census removed (data archaeology —
// brittle to unrelated disk growth; the discriminator filter owns "only
// self-buff row" on the actions surface); press-2 te re-pin removed
// (refusal-branch zero-write census owned by base monsterSelfBuff.test.js
// snapshot() :249-252 on the same effect-agnostic branch); press-1 popup
// tail re-pins removed (head 'turns invisible' kept as render anchor;
// 'te `invisible` armed'/'Ends on attack…' tail owned by base popupPhrase
// :196); press-1 log length + ability_use filter REPLACED by the log
// SEQUENCE toEqual — strictly stronger; press-2 refusal pin strengthened to
// toMatchObject (characterName + abilityName attribution); post-press-3
// clock-SET assertion REPLACED by expirations[1] toEqual expirations[0] —
// same line, strictly stronger: the re-grant arms the IDENTICAL round-
// counter stamp press-1's exact toEqual already pins (imp/quasit/sprite
// 2026-12-11 precedent).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
  selfBuffRounds,
} from './monsterSelfBuff.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';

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

const wisp = monstersData.find(m => m.index === 'will-o-wisp');
// BY NAME verbatim (#1086/#1094) — never positional.
const INVIS_ROW = wisp.actions.find(a => a.name === 'Invisibility');
const WISP_INVIS_DESC = "The will-o'-wisp and its light magically become invisible until it attacks or uses its Consume Life, or until its concentration ends (as if concentrating on a spell).";
const WISP = "Will-o'-Wisp 1";

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-1720 Will-o\'-Wisp Invisibility disk row (by name) — AT WILL, honestly ungated', () => {
  it('wisp Invisibility authors monster_self_buff automation verbatim, rounds:600, NO uses authored (§230 At Will honestly ungated); it is the ONLY self-buff row on the wisp', () => {
    expect(wisp?.name).toBe('Will-o\'-Wisp');
    expect(INVIS_ROW.description).toBe(WISP_INVIS_DESC);
    expect(INVIS_ROW.automation).toEqual({ type: 'monster_self_buff', effect: 'invisible', rounds: 600 });
    expect(isMonsterSelfBuffRow(INVIS_ROW)).toBe(true);
    expect(selfBuffRounds(INVIS_ROW)).toBe(600);
    // RAW innate at will → no uses limit authored; the flow test below proves
    // the MA-0020 gate stays honestly null end-to-end (zero-spend census).
    expect(INVIS_ROW.uses).toBeUndefined();
    expect(INVIS_ROW.maxUses).toBeUndefined();
    expect(INVIS_ROW.usage).toBeUndefined();
    // WISP-DISTINCT (disk-verified 2026-12-11): innate magic, not a spell
    // cast — the row authors NO spellcasting_ability, unlike every twin's
    // row (sprite/imp/quasit all carry "Charisma"). Unique wisp contract.
    expect(INVIS_ROW.spellcasting_ability).toBeUndefined();
    // Discriminator reach-guard (#1035): Shock stays an attack row, inert to
    // self-buff, exactly once.
    expect(wisp.actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Invisibility']);
    // Wisp quirk (§70 advisory): Consume Life — the RAW ender named in the
    // description — is a bonus-action TRAIT (traits[], not actions[]): no
    // automation, no chip, no consumer.
    const consumeLife = wisp.traits.find(t => t.name === 'Consume Life');
    expect(consumeLife).toBeDefined();
    expect(consumeLife.automation).toBeUndefined();
  });
});

describe('MA-1720 honest triple press — AT WILL zero-spend, real te latch, re-grant after ender', () => {
  it('press 1 arms te `invisible` exact bytes on self with ZERO spend; PC decoy untouched; press 2 refuses already_invisible zero-write; after the te drops, press 3 re-grants at will with still zero spend', async () => {
    // Loud PC decoy (#948/#1057): same effect key on another target must
    // neither block the wisp's press nor be disturbed by it.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: INVIS_ROW,
      monsterName: WISP,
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
      { target: WISP, effect: 'invisible', source: WISP, duration: 'minute', rounds: 600, actionName: 'Invisibility' },
    ]);
    expect(expirations).toEqual([{
      attackerName: WISP,
      targetName: WISP,
      campaignName: 'test-campaign',
      rounds: 600,
      until: 'rest',
      effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: WISP, target: WISP }],
    }]);
    // The grant is the ONLY log — the sequence itself proves zero spend (no
    // ability_use leg; gate-null truth-table owner monsterAbilityUses.test.js).
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted']);
    expect(logs[0]).toMatchObject({ type: 'automation', automationType: 'invisible_granted', characterName: WISP, abilityName: 'Invisibility' });
    // The wisp renders the family else-copy verbatim — the duergar-residual
    // "or uses its Enlarge" clause is asserted honestly (the wisp has no
    // Enlarge; the real enders are attack/Consume Life, §70 advisory) (#1140).
    expect(logs[0].description).toBe("Will-o'-Wisp 1 Invisibility: te `invisible` armed on itself for 600 rounds (1 hour) — ends when it attacks, casts a spell, or uses its Enlarge (attack/cast/enlarge enders drop the te with an `invisible_ended` log), or when its clock runs out. Concentration-break ender and invisibility advantage/disadvantage adjudication are GM-enforced (§70 advisory).");
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('turns invisible'));
    // At Will, no uses authored → no uses counter in the popup (§230).
    expect(setPopupHtml).not.toHaveBeenCalledWith(expect.stringContaining('use(s) left'));
    // Zero-spend census (#1026): only the te store was ever written — the
    // uses store NEVER appears; that IS the gate-null proof end-to-end.
    expect(Object.keys(store)).toEqual([TE_KEY]);

    // Press 2 — latch read off REAL store bytes, not an injected fixture (#949).
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    // Zero-write census (#1026): no second clock; the refusal branch's store
    // zero-write is owned by base monsterSelfBuff.test.js snapshot() :249-252
    // on the same effect-agnostic branch.
    expect(expirations).toHaveLength(1);
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted', 'invisibility_refused']);
    expect(logs[1]).toMatchObject({ automationDetail: 'already_invisible', characterName: WISP, abilityName: 'Invisibility' });
    expect(logs[1].description).toBe("Will-o'-Wisp 1 is already invisible — Invisibility refused, zero use spent. Refusal reason: already_invisible.");
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Already Invisible'));

    // The te drops early via a Shock-attack ender (consumer bytes owned by
    // monsterSelfBuff.test.js:355-392). Simulated here by clearing the
    // harness store, honest to this lane's next press.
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
    expect(Object.keys(store)).toEqual([TE_KEY]);
  });
});
