// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-2071: Ziz "Blinding Ascent" legendary child (legendary_actions, by name)
// rides the LIVE monster_self_buff seam: automation:{type:"monster_self_buff",
// effect:"invisible", rounds:2} — formerly a prose-only row that spent a
// legendary use unconditionally and died in the console.error at
// MonsterCardModal resolveLegendaryRowMechanic. Ziz-DISTINCT core: LEGENDARY
// CHILD economy — the row authors NO uses/maxUses (§165 phantom-counter ban),
// so the internal MA-0020 gate is honestly null and this seam NEVER spends;
// the shared header pool ("Legendary Action Uses: 3") is spent UPSTREAM by
// resolveLegendaryRow→expendLegendaryUse (owner: monsterLegendaryUses.test.js
// + MonsterCardModal.legendary-uses lanes). rounds:2 is the adjudicated
// round-clock approximation of RAW "until the start of his next turn".
//
// Ownership map (deliberately NOT asserted here — do not re-add):
// - already-active refusal (slug derivation, popup bytes) + re-grant after the
//   te drops: monsterSelfBuff.test.js (builders + triple-press snapshot) and
//   the imp flow test on the same gate-null branch. This lane keeps the ONE
//   press that is ziz-distinct.
// - grant-log copy: sub-minute duration-note branch + invisibility else-copy
//   owned by monsterSelfBuff.test.js builders; te `invisible` registry bytes
//   by golden targetEffectDefinitions.test.js.
// - No-`until` ladder class on a rounds:2 clock: this lane's exact
//   expirations toEqual is the owner (cited by the base stamp-contract note).
// - Cast-face classification (ziz/Blinding Ascent = INNATE): base whole-DB
//   census; this file's zero-write census proves it end-to-end for the row.
// - Sibling ziz lanes: Solar Flare → monsterRecharge.ma2067; Wing Shield →
//   monsterActionAdvisory.ma2068; Sky Screech → saveProcessing.ma2072.
// Harness laws: real registerTargetEffect/getActiveTargetEffect on a
// store-faithful runtime; latch store-backed; exact toBe stamps; zero-write
// census; loud PC decoy; seam clock never wall-clock (MANDATORY).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isMonsterSelfBuffRow,
  resolveMonsterSelfBuffRow,
} from './monsterSelfBuff.js';
import monstersData from '../../../public/data/monsters.json';

const { store, logs, expirations } = vi.hoisted(() => ({ store: {}, logs: [], expirations: [] }));
const TE_KEY = 'campaign|targetEffects|test-campaign';

// Store-faithful runtime: plain KV semantics only — the REAL
// registerTargetEffect/getActiveTargetEffect run on top of it, so the
// already-active latch is store-backed, not an injected fixture.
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
// tests; here the exact ONE merged rounds:2 clock stamp IS the contract.
vi.mock('../../services/rules/effects/expirations.js', () => ({
  addExpiration: (entry) => { expirations.push(entry); },
  KEY: 'pendingExpirations',
}));

const ziz = monstersData.find(m => m.index === 'ziz');
// BY NAME verbatim — never positional.
const ASCENT = ziz.legendary_actions.find(a => a.name === 'Blinding Ascent');
const HEADER = ziz.legendary_actions.find(a => a.name === 'Legendary Action Uses: 3');
const ASCENT_DESC = 'Ziz rises into the sun, becoming invisible until the start of his next turn.';

beforeEach(() => {
  Object.keys(store).forEach(k => delete store[k]);
  logs.length = 0;
  expirations.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MA-2071 Ziz Blinding Ascent disk row (by name) — legendary child, §165 honestly ungated', () => {
  it('Blinding Ascent authors monster_self_buff/invisible rounds:2 verbatim with NO own uses (the header keeps the ONLY counter); it is the ONLY self-buff row among Ziz legendary actions', () => {
    expect(ziz?.name).toBe('Ziz');
    expect(ASCENT.description).toBe(ASCENT_DESC);
    expect(ASCENT.automation).toEqual({ type: 'monster_self_buff', effect: 'invisible', rounds: 2 });
    // §165 phantom-counter ban: the child authors NO uses/maxUses → the
    // internal MA-0020 gate stays honestly null (the flow test's zero-spend
    // census below proves it end-to-end); the counter lives on the header
    // ONLY, spent upstream by the legendary lane.
    expect(ASCENT.uses).toBeUndefined();
    expect(ASCENT.maxUses).toBeUndefined();
    expect(HEADER.uses).toBe(3);
    // Discriminator exactly-once + reach-guard: the header itself stays inert
    // to the filter (sibling bytes: Wing delegate → ma2068, Sky Screech →
    // ma2072 — their own lanes).
    expect(ziz.legendary_actions.filter(isMonsterSelfBuffRow).map(a => a.name)).toEqual(['Blinding Ascent']);
  });
});

describe('MA-2071 press — legendary child zero-spend, real te latch bytes, innate face stamps no cast', () => {
  it('press 1 arms te `invisible` on self rounds:2 with ONE merged clock carrying NO `until` marker (this lane owns that control) and ZERO spend — no uses store, no lastSpellCast (innate face), PC decoy untouched', async () => {
    // Loud PC decoy: same effect key on another target must neither block
    // Ziz's press nor be disturbed by it.
    store[TE_KEY] = [{ target: 'PC 1', effect: 'invisible', source: 'Archmage 1' }];
    const setPopupHtml = vi.fn();

    // Legendary child: gate null (§165) → remaining null, ZERO spend by this
    // seam (the Modal header spend is owned by the monsterLegendaryUses
    // lanes, never re-driven here).
    const result = await resolveMonsterSelfBuffRow({
      action: ASCENT,
      monsterName: 'Ziz 1',
      campaignName: 'test-campaign',
      setPopupHtml,
      storedUses: {},
      deps: {},
    });
    expect(result).toEqual({ resolved: true, effectKey: 'invisible', rounds: 2, remaining: null, thp: null, allyNames: [] });
    // te stamp exact producer bytes: duration:minute, no bolster legs.
    expect(store[TE_KEY]).toEqual([
      { target: 'PC 1', effect: 'invisible', source: 'Archmage 1' },
      { target: 'Ziz 1', effect: 'invisible', source: 'Ziz 1', duration: 'minute', rounds: 2, actionName: 'Blinding Ascent' },
    ]);
    // The ONE merged clock: rounds:2 with NO `until` key (sub-minute ladder
    // class-1) — this exact toEqual is the owner of that control (cited by
    // the base monsterSelfBuff.test.js stamp-contract note).
    expect(expirations).toEqual([{
      attackerName: 'Ziz 1',
      targetName: 'Ziz 1',
      campaignName: 'test-campaign',
      rounds: 2,
      effects: [{ type: 'remove_target_effect', effectKey: 'invisible', source: 'Ziz 1', target: 'Ziz 1' }],
    }]);
    // The grant is the ONLY log — the sequence itself proves zero spend (no
    // ability_use leg; gate-null truth-table owner monsterAbilityUses.test.js).
    expect(logs.map(l => l.automationType || l.type)).toEqual(['invisible_granted']);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.stringContaining('turns invisible via Blinding Ascent'));
    // Zero-write census: across the press only the te store is touched — no
    // uses store (this seam spends NOTHING, the economy lives upstream on the
    // header) and no lastSpellCast record (the row is an INNATE state
    // application, "Ziz rises into the sun" — a non-cast is not a cast).
    expect(Object.keys(store)).toEqual([TE_KEY]);
  });
});