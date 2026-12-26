// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-0655/0658 self-buff BASE seam canon — Duergar "Enlarge" + "Invisibility".
// One chip click: already-active latch → MA-0020 uses gate → spend FIRST
// (double-spend guard) → register te ON SELF → ONE merged addExpiration
// clock (§37 single-clock, round-counter — NEVER wall-clock, #app MANDATORY)
// → grant log. Refusals are zero-spend. STR adv + rest-rearm stay §70
// advisory on the grant/popup copy.
//
// Family ownership map — this file holds ONLY the duergar base seam plus the
// ender consumer the family cites; every other face lives in its owner:
//   MA-0020 gate/spend/double-spend-guard/refusal bytes →
//     monsterAbilityUses.test.js (guard mechanics + refusal log exact bytes)
//   clock drain matrix + maturity law + sweepClassForRounds ladder →
//     expirationQueue.test.js (sweep-class ladder, SWEEP_CLASS_SEAMS,
//     processExpirationList maturity — this file only pins the STAMPS the
//     seam writes, exact toEqual inside the triple press)
//   registry te shape (label/icon/cls/group/exactly-once) → golden
//     targetEffectDefinitions.test.js #1012 (:119 enlarged / :122 invisible);
//     only the consumer-quoted description clauses stay here (the registry
//     descriptions render as badge tooltips — ConditionEffectBadges :823 /
//     StatusBadges :36 — so the copy guards are consumer-facing).
//   enlarged damage-doubling consumer (canonical 1d8+2 / 1d6+2 / flat
//     pass-through legs + the strength_based disk guard) →
//     MonsterCardModal.enlarged-damage.test.jsx
//   per-monster lanes (imp/green-hag/quasit/sprite/wisp/ziz/ghost/sea-hag)
//     cite the ender consumer below and hold their own rows; succubus/
//     bolster hold their own rows without citing the ender consumer.
//
// Maintainer trim 2026-12-11: lane-D ladder-flip describe REMOVED — stamp
// contract (rounds:10→until:combat, rounds:600→until:rest, rounds:2→no key)
// pinned by the triple-press exact expirations toEqual + the Ziz lane's exact
// toEqual; drain/maturity owned verbatim by expirationQueue.test.js. strength_
// based disk pins removed from the not-self-buff refusal (behaviorally owned
// by the modal doubling consumer). doublePrimaryDiceCount canonical/flat legs
// removed (modal consumer owns them) — unique legs kept: multi-die, no-
// modifier, no-space, falsy guard. Builder copy toBe deduped against the
// triple press (full grant/refusal description pinned ONCE at the seam); the
// builders keep the duration-note branches, refusal slugs + popup shape.
// Ender it.each cast leg folded into the attack leg (pure parameter
// pass-through; the 'enlarge' trigger is owned by the grant-seam ender test).
//
// Maintainer pass 2026-12-25: citation drift corrected — golden registry
// pins re-located (:119/:122, was :110/:113); ender-consumer citation
// census re-counted at 8 citing lanes (imp/green-hag/quasit/sprite/wisp/
// ziz/ghost/sea-hag) — succubus/bolster never cited it, so the describe
// title's "x7" is stale → "x8 by the per-monster lanes". Triple press
// strengthened: exact cumulative log-count pins after each phase (the log
// SEQUENCE spend→grant→refusal→ender→refusal is the seam contract; a silent
// extra log on any refusal/ender path now fails). NOTE for the orchestrator:
// sibling citations imp/sprite/wisp ":355-392" are stale (consumer now
// :365-402) — other-file edits, reported not implemented.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
  buildSelfBuffGrantLog,
  buildAlreadyEnlargedRefusalLog,
  buildAlreadyEnlargedRefusalPopup,
  doublePrimaryDiceCount,
  selfBuffRounds,
  endSelfBuffOnTrigger,
  selfBuffCastSpellName,
} from './monsterSelfBuff.js';
import { getEffectDefinition } from '../combat/conditions/targetEffectDefinitions.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';
// B4-5e: the cast-event record key — the duergar rows must NEVER write it
// (innate state applications, not spell casts; see monsterSelfBuff.js
// stampSelfBuffCastFace).
const CAST_KEY = 'campaign|lastSpellCast|test-campaign';
const usesKey = (name) => `${name}|monsterSpellUses|test-campaign`;
const expKey = (name) => `${name}|pendingExpirations|test-campaign`;

// Store-faithful runtime (#1137): plain KV semantics — the REAL
// registerTargetEffect/getActiveTargetEffect/spendMonsterAbilityUse run on
// top, so the already-active latch and the spend economy are store-backed,
// not injected fixtures (#949).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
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
// addExpiration recorder: expirationQueue consumer lanes own queue behavior;
// here the exact ONE-merged-clock stamp IS the contract (§37).
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: (entry) => { expirations.push(entry); },
  KEY: 'pendingExpirations',
}));

const duergar = monstersData.find(m => m.index === 'duergar');
const ENLARGE_ROW = duergar.actions.find(a => a.name === 'Enlarge');
const WAR_PICK = duergar.actions.find(a => a.name === 'War Pick');
const JAVELIN = duergar.actions.find(a => a.name === 'Javelin');
const INVIS_ROW = duergar.actions.find(a => a.name === 'Invisibility');

const snapshot = () => JSON.parse(JSON.stringify(store));

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-0655/0658 disk rows — canonical duergar anchors + admission truth', () => {
  it.each([
    ['Enlarge', ENLARGE_ROW, 'enlarged', 10],
    ['Invisibility', INVIS_ROW, 'invisible', 600],
  ])('%s row authors monster_self_buff automation + uses verbatim', (_name, row, effect, rounds) => {
    expect(row.automation).toEqual({ type: 'monster_self_buff', effect, rounds });
    expect(row.uses).toBe(1);
    expect(row.maxUses).toBe(1);
    expect(row.usage).toEqual({ type: 'recharge after rest', rest_types: ['short', 'long'] });
    expect(isMonsterSelfBuffRow(row)).toBe(true);
    expect(selfBuffRounds(row)).toBe(rounds);
  });

  it('row-admission census: duergar weapons and degenerate automation shapes never admitted; rounds fallback honest', () => {
    expect(isMonsterSelfBuffRow(WAR_PICK)).toBe(false);
    expect(isMonsterSelfBuffRow(JAVELIN)).toBe(false);
    expect(isMonsterSelfBuffRow({ name: 'No Automation' })).toBe(false);
    expect(isMonsterSelfBuffRow({ automation: { type: 'monster_self_buff' } })).toBe(false);
    expect(selfBuffRounds({ automation: { type: 'monster_self_buff', effect: 'enlarged' } })).toBe(10);
  });

  it('non-self-buff row never resolves — WAR_PICK refuses not-self-buff with zero writes, zero logs, zero clock', async () => {
    const result = await resolveMonsterSelfBuffRow({
      action: WAR_PICK,
      monsterName: 'Duergar 1',
      campaignName: 'test-campaign',
      setPopupHtml: vi.fn(),
      storedUses: {},
      deps: {},
    });
    expect(result).toEqual({ resolved: false, reason: 'not-self-buff' });
    expect(store).toEqual({});
    expect(logs).toHaveLength(0);
    expect(expirations).toHaveLength(0);
  });
});

describe('registry copy guards (shape bytes → golden #1012)', () => {
  it.each([
    ['enlarged', ['doubles its damage dice on Strength-based weapon attacks']],
    ['invisible', ['until it attacks, casts a spell, or uses its Enlarge', 'concentration is broken, up to 1 hour']],
  ])('te "%s" consumer-quoted description clauses stay in force', (effect, phrases) => {
    const def = getEffectDefinition(effect);
    expect(def).toBeDefined();
    for (const phrase of phrases) {
      expect(def.description, `${effect}: ${phrase}`).toContain(phrase);
    }
  });
});

describe('doublePrimaryDiceCount (canonical 1d8+2/1d6+2/flat legs owned by the modal consumer test)', () => {
  it.each([
    ['2d6 + 2', '4d6 + 2'],
    ['1d8', '2d8'],
    ['1d8+2', '2d8+2'],
    [null, null],
  ])('doubles dice count only, modifier untouched: %s → %s', (formula, doubled) => {
    expect(doublePrimaryDiceCount(formula)).toBe(doubled);
  });
});

describe('builders — duration-note branches + refusal slugs (full copy pinned once at the seam)', () => {
  it('grant log duration-note branches (sub-minute / minutes / hours-plural) + actionless fallback', () => {
    expect(buildSelfBuffGrantLog({ monsterName: 'Duergar 1', action: ENLARGE_ROW, effectKey: 'enlarged', rounds: 2 }).description).toContain('armed on itself for 2 rounds —');
    expect(buildSelfBuffGrantLog({ monsterName: 'Duergar 1', action: INVIS_ROW, effectKey: 'invisible', rounds: 60 }).description).toContain('armed on itself for 60 rounds (6 minutes) —');
    expect(buildSelfBuffGrantLog({ monsterName: 'Empyrean', action: { name: 'Rally' }, effectKey: 'enlarged', rounds: 1200 }).description).toContain('armed on itself for 1200 rounds (2 hours) —');
    expect(buildSelfBuffGrantLog({ monsterName: 'Blob', effectKey: 'enlarged', rounds: 2 }).abilityName).toBe('Self Buff');
  });

  it('refusal slug derives from the action name; popup shape exact bytes; actionless fallback', () => {
    expect(buildAlreadyEnlargedRefusalLog({ monsterName: 'Duergar 1', action: ENLARGE_ROW, effectKey: 'enlarged' }).automationType).toBe('enlarge_refused');
    expect(buildAlreadyEnlargedRefusalLog({ monsterName: 'Duergar 1', action: INVIS_ROW, effectKey: 'invisible' }).automationType).toBe('invisibility_refused');
    expect(buildAlreadyEnlargedRefusalPopup({ monsterName: 'Duergar 1', action: ENLARGE_ROW, effectKey: 'enlarged' })).toBe('<div class="mc-prerequisite-refusal"><h3>Already Enlarged</h3><p>Duergar 1 is already enlarged — Enlarge refused. No use spent; the existing Enlarge clock keeps running.</p></div>');
    expect(buildAlreadyEnlargedRefusalLog({ monsterName: 'Blob', effectKey: 'enlarged' }).automationType).toBe('enlarged_refused');
  });
});

describe('MA-0655/0658 honest triple press — store-faithful: grant → already-active → (RAW ender) → exhausted', () => {
  it.each([
    {
      // Lane G3 gate-widen (owner ruling D7 2026-11-29): selfBuffClockUntil
      // is now self-gating via sweepClassForRounds — the disk-authored
      // rounds:10 (1 minute) Enlarge row gains the 'combat' class
      // (initiative/rest prune beside the +10 maturity; the attack/cast/
      // enlarge ender stays the RAW primary ender).
      effect: 'enlarged', row: ENLARGE_ROW, rounds: 10, until: 'combat',
      grantDesc: 'Duergar 1 Enlarge: te `enlarged` armed on itself for 10 rounds (1 minute) — damage dice on Strength-based weapon attacks doubled by the attack-damage consumer. STR checks/saves advantage and rest-rearm are GM-enforced.',
      popupPhrase: 'grows to Large',
    },
    {
      // Lane D ladder flip: the disk-authored 600-round (1 hour) row now
      // arms its clock with the class DERIVED via sweepClassForRounds ⇒
      // 'rest' (drains at short/long rest, never at initiative).
      effect: 'invisible', row: INVIS_ROW, rounds: 600, until: 'rest',
      grantDesc: 'Duergar 1 Invisibility: te `invisible` armed on itself for 600 rounds (1 hour) — ends when it attacks, casts a spell, or uses its Enlarge (attack/cast/enlarge enders drop the te with an `invisible_ended` log), or when its clock runs out. Concentration-break ender and invisibility advantage/disadvantage adjudication are GM-enforced.',
      popupPhrase: 'Ends on attack, spell cast, or Enlarge',
    },
  ])('$effect: press 1 spends before arming ONE merged rounds:$rounds clock; press 2 refuses already-$effect zero-spend off the REAL store latch; ender drops te; press 3 refuses exhausted with the distinct MA-0020 token', async ({ effect, row, rounds, until, grantDesc, popupPhrase }) => {
    const monster = 'Duergar 1';
    // Loud PC decoy (#948/#1057): same effect key on another target neither
    // blocks the press nor is ever disturbed.
    store[TE_KEY] = [{ target: 'PC 1', effect, source: 'Archfey', duration: 'minute' }];
    const setPopupHtml = vi.fn();
    const press = () => resolveMonsterSelfBuffRow({
      action: row,
      monsterName: monster,
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: store[usesKey(monster)] || {},
      deps: {},
    });

    const first = await press();
    expect(first).toEqual({ resolved: true, effectKey: effect, rounds, remaining: 0, thp: null, allyNames: [] });
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect, source: 'Archfey', duration: 'minute' },
      { target: monster, effect, source: monster, duration: 'minute', rounds, actionName: row.name },
    ]);
    expect(expirations).toEqual([{
      attackerName: monster,
      targetName: monster,
      campaignName: 'test-campaign',
      rounds,
      ...(until ? { until } : {}),
      effects: [{ type: 'remove_target_effect', effectKey: effect, source: monster, target: monster }],
    }]);
    // Spend BEFORE arming evidence: ability_use is log[0], grant log[1] — exact bytes.
    expect(logs).toHaveLength(2);
    expect(logs[0]).toEqual({
      type: 'ability_use',
      characterName: monster,
      abilityName: row.name,
      description: `Duergar 1 uses ${row.name} — 1 use spent, 0 left today (resets at dawn, GM-enforced for monsters).`,
      timestamp: expect.any(Number),
    });
    expect(logs[1]).toEqual({
      type: 'automation',
      automationType: `${effect}_granted`,
      characterName: monster,
      abilityName: row.name,
      description: grantDesc,
      timestamp: expect.any(Number),
    });
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining(popupPhrase));
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('0 use(s) left'));
    // B4-5e zero-stamp pin: the duergar rows are INNATE state applications
    // ("magically increases/turns invisible" — the Invisibility row's
    // "casts a spell" is the ENDER clause, not a cast claim), so the
    // cast-event gate record is NEVER written on this lane.
    expect(store[CAST_KEY]).toBeUndefined();

    // Press 2 — te latch read off REAL store bytes; latch wins before the
    // now-exhausted uses gate (storedUses comes from the store too).
    const afterFirst = snapshot();
    const second = await press();
    expect(second).toEqual({ resolved: false, reason: 'already-active' });
    expect(snapshot()).toEqual(afterFirst); // zero-write census (#1026)
    expect(logs).toHaveLength(3); // refusal path emits EXACTLY ONE log — spend + grant + this
    expect(logs[2].automationDetail).toBe(`already_${effect}`);
    expect(logs[2].description).toBe(`Duergar 1 is already ${effect} — ${row.name} refused, zero use spent. Refusal reason: already_${effect}.`);
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining(`Already ${effect.charAt(0).toUpperCase()}${effect.slice(1)}`));

    // RAW end trigger drops the self te via the real consumer.
    const dropped = await endSelfBuffOnTrigger({ campaignName: 'test-campaign', monsterName: monster, effectKey: effect, trigger: 'attack', actionName: 'War Pick', deps: {} });
    expect(dropped).toBe(true);
    expect(store[TE_KEY]).toEqual([{ target: 'PC 1', effect, source: 'Archfey', duration: 'minute' }]);
    expect(logs).toHaveLength(4); // the ender adds EXACTLY ONE `_ended` log

    // Press 3 — te gone, uses spent: exhausted gate refusal carries the
    // DISTINCT MA-0020 token (no already_X detail, "has already used … today").
    const third = await press();
    expect(third).toEqual({ resolved: false, reason: 'exhausted' });
    expect(logs).toHaveLength(5); // exhausted refusal adds EXACTLY ONE log — no re-spend, no grant
    const exhaustedLog = logs[logs.length - 1];
    expect(exhaustedLog.automationType).toBe(`${effect === 'enlarged' ? 'enlarge' : 'invisibility'}_refused`);
    expect(exhaustedLog.automationDetail).toBeUndefined();
    expect(exhaustedLog.description).toBe(`Duergar 1 has already used ${row.name} today (1/Day) — ${row.name} refused. Uses reset at dawn; GM-enforced for monsters.`);
    expect(store[TE_KEY]).toEqual([{ target: 'PC 1', effect, source: 'Archfey', duration: 'minute' }]);
    expect(store[usesKey(monster)]).toEqual({ [row.name]: 1 });
    expect(expirations).toHaveLength(1);
    expect(setPopupHtml).toHaveBeenLastCalledWith(expect.stringContaining('Uses Exhausted'));
  });
});

describe('mid-flight double-spend guard (#1136-class fix#79 census — silent log-only refusal closed)', () => {
  it('gate fresh on stale snapshot but store already spent: refuses exhausted — zero te, zero spend write, reason-distinct "Already Buffing" popup exact bytes, grant NEVER lands', async () => {
    const monster = 'Duergar 1';
    // Raced second click: its storedUses snapshot is stale (fresh gate), but
    // the winning click already burned the 1/Day use in the live store while
    // no te is visible yet (registered synchronously AFTER the spend) — the
    // spendMonsterAbilityUse double-spend guard refuses mid-flight (guard
    // mechanics + refusal log bytes owned by monsterAbilityUses.test.js).
    store[usesKey(monster)] = { Enlarge: 1 };
    // Injected store-faithful deps honoring the production TWO-arg
    // getRuntimeValue signature so the spendMonsterAbilityUse re-read
    // actually sees the raced write.
    const deps = {
      getRuntimeValue: (name, key) => store[`${name}|${key}|test-campaign`],
      setRuntimeValue: (name, key, value, campaign) => { store[`${name}|${key}|${campaign}`] = value; return Promise.resolve(); },
    };
    const setPopupHtml = vi.fn();
    const result = await resolveMonsterSelfBuffRow({
      action: ENLARGE_ROW,
      monsterName: monster,
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {}, // stale mid-flight snapshot slips past the gate
      deps,
    });
    expect(result).toEqual({ resolved: false, reason: 'exhausted' });
    expect(store[TE_KEY]).toBeUndefined(); // zero te
    expect(store[usesKey(monster)]).toEqual({ Enlarge: 1 }); // store unchanged, zero burn (#1026)
    expect(expirations).toHaveLength(0); // zero clock
    expect(logs).toHaveLength(1); // the MA-0020 refusal only — no ability_use, no grant
    expect(logs[0].automationType).toBe('enlarge_refused');
    // FIX#79 recipe (#1136 precedent): the raced second click now ANSWERS in
    // the UI — reason-distinct 'Already Buffing' (never the 'Uses Exhausted'
    // gate headline, never the 'Already Enlarged' te-latch headline — #1348),
    // same mc-prerequisite-refusal family cls.
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith('<div class="mc-prerequisite-refusal"><h3>Already Buffing</h3><p>Duergar 1 is already buffing via Enlarge — a preceding click spent the 1/Day use. Enlarge refused: no second use spent, no buff re-applied. Uses reset at dawn (GM-enforced for monsters).</p></div>');
  });
});

describe('MA-0658 enlarge ender inside the grant seam', () => {
  it('granting Enlarge while invisible drops self te invisible + cancels its clock KV + ends_on_enlarge byte log; enlarged still granted', async () => {
    const monster = 'Duergar 1';
    store[TE_KEY] = [{ target: monster, effect: 'invisible', source: monster, duration: 'minute', rounds: 600, actionName: 'Invisibility' }];
    store[expKey(monster)] = [{
      target: monster,
      effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: monster, target: monster }],
      appliedRound: 1,
      expiryRounds: 600,
      expireOnCreatureName: null,
    }];
    const result = await resolveMonsterSelfBuffRow({
      action: ENLARGE_ROW,
      monsterName: monster,
      campaignName: 'test-campaign',
      setPopupHtml: vi.fn(),
      storedUses: {},
      deps: {},
    });
    expect(result.resolved).toBe(true);
    expect(store[TE_KEY]).toEqual([
      { target: monster, effect: 'enlarged', source: monster, duration: 'minute', rounds: 10, actionName: 'Enlarge' },
    ]);
    expect(store[expKey(monster)]).toEqual([]);
    expect(expirations).toHaveLength(1);
    expect(logs.map(l => l.automationType || l.type)).toEqual(['ability_use', 'invisible_ended', 'enlarged_granted']);
    expect(logs[1]).toEqual({
      type: 'automation',
      automationType: 'invisible_ended',
      automationDetail: 'ends_on_enlarge',
      characterName: monster,
      abilityName: 'Enlarge',
      description: "Duergar 1's invisible ends on enlarge — te `invisible` dropped and its expiration clock cancelled.",
      timestamp: expect.any(Number),
    });
  });
});

describe('MA-0658 endSelfBuffOnTrigger ender consumer (sole owner — cited x8 by the per-monster lanes)', () => {
  it('attack trigger: drops the self te, cancels the merged clock entry, decoys survive, ONE exact byte log (the "enlarge" trigger is owned by the grant-seam ender test)', async () => {
    const monster = 'Duergar 1';
    store[TE_KEY] = [
      { target: monster, effect: 'invisible', source: monster },
      { target: 'PC 1', effect: 'bless', source: 'Cleric' },
    ];
    store[expKey(monster)] = [
      { target: monster, effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: monster, target: monster }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null },
      { target: monster, effects: [{ type: 'remove_target_effect', effectKey: 'other', source: 'X', target: monster }], appliedRound: 1, expiryRounds: 5, expireOnCreatureName: null },
    ];
    const dropped = await endSelfBuffOnTrigger({ campaignName: 'test-campaign', monsterName: monster, effectKey: 'invisible', trigger: 'attack', actionName: 'War Pick', deps: {} });
    expect(dropped).toBe(true);
    expect(store[TE_KEY]).toEqual([{ target: 'PC 1', effect: 'bless', source: 'Cleric' }]);
    expect(store[expKey(monster)]).toEqual([
      { target: monster, effects: [{ type: 'remove_target_effect', effectKey: 'other', source: 'X', target: monster }], appliedRound: 1, expiryRounds: 5, expireOnCreatureName: null },
    ]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({
      type: 'automation',
      automationType: 'invisible_ended',
      automationDetail: 'ends_on_attack',
      characterName: monster,
      abilityName: 'War Pick',
      description: "Duergar 1's invisible ends on attack — te `invisible` dropped and its expiration clock cancelled.",
      timestamp: expect.any(Number),
    });
  });

  it('inert without a SELF-origin te: PC-sourced te and empty/absent stores return false with zero writes and zero logs (#1026)', async () => {
    const monster = 'Duergar 1';
    expect(await endSelfBuffOnTrigger({ campaignName: 'test-campaign', monsterName: monster, effectKey: 'invisible', trigger: 'attack', actionName: 'War Pick', deps: {} })).toBe(false);
    store[TE_KEY] = [{ target: monster, effect: 'invisible', source: 'Drow Mage 1' }];
    expect(await endSelfBuffOnTrigger({ campaignName: 'test-campaign', monsterName: monster, effectKey: 'invisible', trigger: 'attack', actionName: 'War Pick', deps: {} })).toBe(false);
    expect(store).toEqual({ [TE_KEY]: [{ target: monster, effect: 'invisible', source: 'Drow Mage 1' }] });
    expect(logs).toHaveLength(0);
  });
});

describe('B4-5e whole-DB cast-face census — every on-disk monster_self_buff row classified (the 5 cast rows stamp; the 7 innate rows do not)', () => {
  it('copy-claim derivation: the five "casts [the] <strong>Spell</strong>" rows derive their exact spell name; the seven innate rows (two carrying the "casts a spell" ENDER clause) derive null', () => {
    const rows = [];
    for (const m of monstersData) {
      for (const arr of [m.actions, m.legendary_actions]) {
        for (const a of (arr || [])) {
          if (a?.automation?.type === 'monster_self_buff') rows.push({ key: `${m.index}/${a.name}`, row: a });
        }
      }
    }
    expect(rows).toHaveLength(12);
    // CAST face — the row copy claims the cast; the stamp inherits the
    // copy's claim (the B4-5 COPY-VS-RAW precedent). Per-lane behavioral
    // pins own the exact record (imp/quasit/sprite/sea-hag/ghost tests).
    const cast = rows.filter(r => selfBuffCastSpellName(r.row));
    expect(cast.map(r => `${r.key}=${selfBuffCastSpellName(r.row)}`).sort()).toEqual([
      'ghost/Ethereality=Ethereality',
      'imp/Invisibility=Invisibility',
      'quasit/Invisibility=Invisibility',
      'sea-hag/Illusory Appearance=Disguise Self',
      'sprite/Invisibility=Invisibility',
    ].sort());
    // INNATE face — "magically …" state applications; stamping these would
    // fabricate a spell-cast trigger event (a non-cast is not a cast).
    // duergar/Invisibility + green-hag carry the ender-clause trap
    // ("casts a spell") — zero-stamp pinned behaviorally by this file's
    // triple press + the green-hag lane pin.
    const inert = rows.filter(r => !selfBuffCastSpellName(r.row));
    expect(inert.map(r => r.key).sort()).toEqual([
      'duergar/Enlarge',
      'duergar/Invisibility',
      'empyrean/Bolster',
      'green-hag/Invisible Passage',
      'succubus-incubus/Etherealness',
      'will-o-wisp/Invisibility',
      'ziz/Blinding Ascent',
    ].sort());
  });
});
