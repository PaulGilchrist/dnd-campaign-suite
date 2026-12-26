// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1579: Tarrasque legendary_actions[0] "General" header authors uses:3
// (adult-blue-dracolich MA-0050 byte-twin, §MA-1456/§MA-1494 header+counter+
// spend-gate fingerprint). Pre-fix the row had NO numeric uses →
// legendaryHeaderAction null → no .mc-legendary-header-row counter and the
// children rendered ungated plain text. Sanctioned cosmetic housekeeping
// same-pass: "ofanother creature's turn" → "of another creature's turn" in
// THIS row only.
//
// 4-lane tarrasque ownership (#1102 owner table, cited by the ma1580/ma1581/
// ma1582 headers):
//   ma1579 (general) → header uses:3 bytes + counter arm + cost-1 pool walk (this file)
//   ma1580 (Attack)  → delegates_to:"Claw" delegate seam
//   ma1581 (Move)    → advisory:"movement" child seam
//   ma1582 (Chomp)   → delegates_to:"Bite" + MA-1883 cost-2 spend
// Generic gate/expend/refusal/regain vocabulary is owned by
// monsterLegendaryUses.test.js (MA-0021): header/max/remaining census,
// expend-gate truth-table (turn/own-turn/exhausted), lifecycle + refusal
// vocabulary describes — cited, not re-driven here.
//
// old→new (this pass, 3→2 tests):
//   data-bytes old:39-58 + counter-arm old:60-68 → FUSED: the arm IS the
//     regression this lane exists for; one lock test keeps every assertion.
//   economy old:70-119 → TRIMMED to the cost-1 pool walk: press spends 3→2
//     with the max stamped from the real header + the no-lair tail (the
//     "General" header carries no "(N in Lair)" marker — fixpass#506
//     data-driven contract, King Kong shape), regain re-arms the next
//     boundary. The turn-latch / own-turn / exhausted legs were transitive
//     duplicates of the MA-0021 generics (gate truth-table + lifecycle +
//     refusal vocabulary) — deleted per this file's own cite-not-re-drive
//     law. The dracolich "ofanother" twin pin is dropped: the row-scoped
//     proof is historical, and the twin's typo is a data-fix candidate
//     (Data Authority / class B), not a standing lock.
//   storage.js mock deleted: every seam this lane exercises is deps-injected;
//     applyHealingToTarget — the module's only real-storage consumer — is
//     never called here.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  legendaryHeaderAction,
  legendaryMaxUses,
  legendaryUsesRemaining,
  expendLegendaryUse,
  regainLegendaryUses,
} from './monsterLegendaryUses.js';
import monstersData from '../../../public/data/monsters.json';

const tarrasque = monstersData.find(m => m.index === 'tarrasque');

describe('MA-1579 data lock + counter arm: "General" header uses:3, exact-once', () => {
  it('header locks the fixed bytes and arms 3/3 where pre-fix it resolved null; children carry no shadowing uses', () => {
    const header = tarrasque.legendary_actions[0];
    expect(Object.keys(header)).toEqual(['name', 'uses', 'description']);
    expect(header.name).toBe('General');
    expect(header.uses).toBe(3);
    // Exact-byte lock subsumes the contains-faces: "of another creature's
    // turn" (typo closed), RAW count 3 + regain clause carried.
    expect(header.description).toBe("The tarrasque can take 3 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The tarrasque regains spent legendary actions at the start of its turn.");
    // Absence canary (§165 one-counter): uses lives ONLY on the header —
    // no child row shadows it. Child row bytes are owned by sibling lanes
    // (ma1580 Attack / ma1581 Move / ma1582 Chomp), cited not re-pinned.
    for (const child of tarrasque.legendary_actions.slice(1)) {
      expect(child.uses).toBeUndefined();
    }
    // The MA-1579 regression itself: pre-fix this resolved null (no numeric
    // uses on the header → no counter → ungated children).
    expect(legendaryHeaderAction(tarrasque)).toBe(header);
    expect(legendaryMaxUses(header, {})).toBe(3);
    expect(legendaryUsesRemaining(header, {})).toBe(3);
  });
});

describe('MA-1579 Tarrasque cost-1 pool walk is live through the real expend/regain seam', () => {
  let store;
  let logs;
  let deps;
  let cs;
  beforeEach(() => {
    store = {};
    logs = [];
    cs = { round: 1, activeCreatureName: 'Bandit 1' };
    deps = {
      getRuntimeValue: (name, key) => store[`${name}.${key}`] ?? null,
      setRuntimeValue: vi.fn((name, key, value) => { store[`${name}.${key}`] = value; return Promise.resolve(); }),
      addEntry: vi.fn((_c, entry) => { logs.push(entry); return Promise.resolve(); }),
      getCombatContext: vi.fn(() => Promise.resolve(cs)),
    };
  });

  it('press after another turn spends 3→2 with the max stamped from the real header + no-lair tail; turn-start regain re-arms the next boundary', async () => {
    const press = () => expendLegendaryUse({ monsterName: 'Tarrasque 1', monster: tarrasque, actionName: 'Attack', campaignName: 'test-campaign', deps });

    const first = await press();
    expect(first).toEqual({ spent: true, remaining: 2, max: 3 });
    expect(store['Tarrasque 1.monsterLegendaryUses']).toEqual({ max: 3, used: 1 });
    // fixpass#506 data-driven tail: the "General" header carries no
    // "(N in Lair)" marker → the spend log gets NO lair advisory.
    const spend = logs.find(e => e.type === 'ability_use');
    expect(spend.description).toBe("Tarrasque 1 expends a legendary use for Attack after Bandit 1's turn — 2 of 3 left (regain at the start of Tarrasque 1's turn).");

    const regain = await regainLegendaryUses({ monsterName: 'Tarrasque 1', campaignName: 'test-campaign', deps });
    expect(regain).toEqual({ regained: true, max: 3 });
    expect(store['Tarrasque 1.monsterLegendaryUses']).toEqual({ max: 3, used: 0 });

    cs.activeCreatureName = 'Bandit 2';
    const after = await press();
    expect(after).toEqual({ spent: true, remaining: 2, max: 3 });
  });
});