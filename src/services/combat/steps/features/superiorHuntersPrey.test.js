// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Unit lane — superiorHuntersPrey.js decision bytes with MOCKED collaborators.
 *
 * Family map (hunter-prey domain): hunterPreyHandler.test.js owns the
 * "_Hunter's_Prey_choice" prompt; rules-hunterPrey.test.js owns the Horde
 * Breaker marker; superiorHunterPreyHandler.test.js owns the automation
 * status payload. colossusSlayer.test.js cites THIS lane as the owner of the
 * 1d6→1d10 Foe-Slayer ladder (source :49-50). The integration sibling
 * (superiorHuntersPrey.integration.test.js) owns the REAL-module proofs:
 * real-store round-4 selection chain, real grid map-filter, POST
 * persistence, same-round denial + round-5 re-offer, exact modal copy
 * (title/confirmLabel/featureDescription/targets+HP ladder), exact log
 * bytes, and the once-per-turn latch round-trip.
 *
 * Unit-lane ownership (mock seams the integration lane deliberately can't
 * spy): condition passives bytes; every early-return gate with
 * zero-side-effect falsifiers; the Foe-Slayer die ladder (lvl-19 boundary +
 * class gate); campaign-keyed latch READ/WRITE call bytes and the round-0
 * strict-=== falsifier (0===0 blocks; a truthiness guard would wrongly
 * re-fire — integration cannot run round 0); the gate-time round capture (a
 * round advance AFTER the offer but BEFORE confirm cannot move the stamp —
 * exactly ONE round read per offer, never a confirm-time re-read, source
 * :111-113); the fixpass#849 census F7 corrupt-latch NaN gate (Batch A: fail
 * closed — pass-through refusal, zero writes, one loud console.error); exact
 * applyDamageToTarget opts bytes; the no-mapName → rangeCheck-never-consulted
 * gate.
 *
 * Mock hygiene: faithful campaign-keyed store mock (value lookup by key,
 * never call-scanning); deterministic dice table (1d6→4, 1d10→9); latch key
 * '_Superior_Hunters_Prey_UsedRound' (no apostrophe) verbatim;
 * zero-side-effect gates on every denial path; no wall-clock timers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

// Faithful to the real async contract (applyDamage.js:991 resolves
// {finalDamage, oldHp, newHp, ...} at :1052) — a sync mock would mask
// a missing await at source :76.
vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(async () => ({})),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ──────────────────────────────────────────────────────

import { superiorHuntersPrey } from './superiorHuntersPrey.js';

import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCurrentCombatRound, loadCombatSummary } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addEntry } from '../../../ui/logService.js';

// ── Helpers ──────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const LATCH = '_Superior_Hunters_Prey_UsedRound'; // no apostrophe — verbatim
const PREV = { formula: '1d8+3', total: 11, rolls: [8, 3] };

// Faithful campaign-keyed store shape — value lookup by key, never call-scanning.
let rt;

const ranger = (extra = {}) => ({
  name: 'Ranger1',
  concentration: { spell: "Hunter's Mark", target: 'Orc1' },
  ...extra,
});

// Arm the happy-path collaborators; returns the combat summary loadCombatSummary
// will resolve so the chain can pin applyDamage's first-arg identity.
function armOffer({ round = 1, creatures = [ranger(), { name: 'Orc1' }, { name: 'Goblin1', currentHp: 5, maxHp: 10 }] } = {}) {
  const summary = { round, creatures };
  getCombatContext.mockResolvedValue({ creatures });
  getCurrentCombatRound.mockReturnValue(round);
  loadCombatSummary.mockResolvedValue(summary);
  return summary;
}

async function open(overrides = {}) {
  const setSecondaryTargetModal = vi.fn();
  const ctx = {
    campaignName: CAMPAIGN,
    playerStats: { name: 'Ranger1', level: 1, class: { name: 'Ranger' } },
    targetName: 'Orc1',
    setSecondaryTargetModal,
    ...overrides,
  };
  const result = await superiorHuntersPrey.handler(ctx, PREV);
  return { ctx, result, setSecondaryTargetModal };
}

const denied = (result, modal, name) => {
  expect(result, name).toEqual({ data: PREV });
  expect(modal, name).not.toHaveBeenCalled();
};

// ── Tests ────────────────────────────────────────────────────────

describe('superiorHuntersPrey', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rt = new Map();
    getRuntimeValue.mockImplementation((name, key) => rt.get(`${name}.${key}`) ?? null);
    // Deterministic dice table: 1d6→4, 1d10→9.
    rollExpression.mockImplementation((formula) =>
      formula === '1d10' ? { total: 9, rolls: [9], modifier: 0, formula: '1d10' }
        : { total: 4, rolls: [4], modifier: 0, formula: '1d6' });
    applyDamageToTarget.mockImplementation(async (_cs, _name, amount) => ({ finalDamage: amount, newHp: 1 }));
    addEntry.mockResolvedValue(undefined);
    loadCombatSummary.mockResolvedValue({ creatures: [] });
  });

  describe('condition', () => {
    it('true only for the superior_hunter_prey passive byte', () => {
      expect(superiorHuntersPrey.condition({
        playerStats: { automation: { passives: [{ type: 'superior_hunter_prey' }] } },
      })).toBe(true);
    });

    // One row per falsifiable mutation of `(automation?.passives || []).some`:
    // missing automation drops the `?.`; null passives drops the `|| []`;
    // foreign passives drops the type filter (empty array would not).
    it.each([
      ['automation missing', {}],
      ['passives null', { automation: { passives: null } }],
      ['other passives only', { automation: { passives: [{ type: 'hex' }, { type: 'divine_favor' }] } }],
    ])('false when %s', (_label, playerStats) => {
      expect(superiorHuntersPrey.condition({ playerStats })).toBe(false);
    });
  });

  describe('handler — gates deny with zero side effects', () => {
    it('null combat context returns prevData before any round or latch read', async () => {
      getCombatContext.mockResolvedValue(null);

      const { result, setSecondaryTargetModal } = await open();

      expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
      denied(result, setSecondaryTargetModal, 'null context');
      expect(getCurrentCombatRound).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Attacker/concentration gates (findHuntersMarkAttacker, source :31-36).
    // Each leg falsifies a different optional-chain/link: absent attacker
    // drops `atk?.`; null concentration drops `concentration?.`; another spell
    // drops the name comparison; a mark on another creature — or with NO
    // target — drops the :34 target guard (its undefined target never equals
    // the current target; a mark requires a target — the dead
    // unrestricted-mark allowance was removed, owner ruling 2026-12-18).
    // Wrong-spell and wrong-target legs carry a hit-able Goblin1 mark + Orc1
    // decoy so a dropped guard would OPEN a modal — honest distinguishers.
    it.each([
      ['attacker absent', [{ name: 'SomeoneElse' }, { name: 'Orc1' }]],
      ['creatures undefined', undefined],
      ['concentration null', [{ name: 'Ranger1', concentration: null }, { name: 'Orc1' }]],
      ['concentration on another spell', [{ name: 'Ranger1', concentration: { spell: 'Hex', target: 'Orc1' } }, { name: 'Orc1' }]],
      ['mark on a different target', [{ name: 'Ranger1', concentration: { spell: "Hunter's Mark", target: 'Goblin1' } }, { name: 'Orc1' }, { name: 'Goblin1' }]],
      ['mark with no target (dead unrestricted-mark allowance removed)', [{ name: 'Ranger1', concentration: { spell: "Hunter's Mark" } }, { name: 'Orc1' }]],
    ])('%s returns prevData with no round read, modal, or latch write', async (_label, creatures) => {
      getCombatContext.mockResolvedValue({ creatures });
      getCurrentCombatRound.mockReturnValue(1);

      const { result, setSecondaryTargetModal } = await open();

      denied(result, setSecondaryTargetModal, _label);
      expect(getCurrentCombatRound).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Post-gate denials: unresolvable mark (:47) or no valid candidate (:54).
    it.each([
      ['marked target absent from creatures', [{ name: 'Ranger1', concentration: { spell: "Hunter's Mark", target: 'Ghost1' } }, { name: 'Orc1' }]],
      ['only attacker and mark remain (no candidate)', [{ name: 'Ranger1', concentration: { spell: "Hunter's Mark", target: 'Orc1' } }, { name: 'Orc1' }]],
    ])('%s returns prevData with no modal or roll', async (_label, creatures) => {
      armOffer({ creatures });

      const { result, setSecondaryTargetModal } = await open();

      denied(result, setSecondaryTargetModal, _label);
      expect(rollExpression).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });
  });

  it('once-per-round latch is strict ===: same-round blocks, and the round-0 record blocks too (a truthiness guard would wrongly re-fire)', async () => {
    // Round 3 with latch 3 → blocked.
    armOffer({ round: 3 });
    rt.set(`Ranger1.${LATCH}`, { round: 3, activeCreature: 'Ranger1' });
    const blocked = await open();
    denied(blocked.result, blocked.setSecondaryTargetModal, 'same-round 3/3');

    // Round 0 with latch round 0 → still blocked: strict === pins the round-0
    // record; a truthiness guard would wrongly re-fire (integration cannot run
    // round 0).
    armOffer({ round: 0 });
    rt.set(`Ranger1.${LATCH}`, { round: 0, activeCreature: 'Ranger1' });
    const zero = await open();
    denied(zero.result, zero.setSecondaryTargetModal, 'round-0 record');
  });

  // fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the
  // corrupt-latch NaN gate. Non-record faces and corrupt-.round records are
  // BOTH corrupt under the canonical { round, activeCreature } shape — the
  // guard must fail closed (refuse, zero writes) instead of answering
  // "not used" and re-offering the spread chooser.
  it('round-latch NaN gate: a corrupt latch fails closed — no chooser, no roll, zero writes, one loud console.error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    armOffer({ round: 4 });

    for (const face of ['Superior', 4, { round: 'abc' }, { round: NaN }, { round: Infinity }]) {
      rt.set(`Ranger1.${LATCH}`, face);
      errSpy.mockClear();

      const { result, setSecondaryTargetModal } = await open();

      denied(result, setSecondaryTargetModal, `corrupt face ${String(face)}`);
      expect(rollExpression).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled(); // zero writes — no latch stamp
      expect(rt.get(`Ranger1.${LATCH}`)).toBe(face);  // the corrupt face is never repaired or overwritten
      expect(errSpy).toHaveBeenCalledTimes(1);        // loud, exactly once per corrupt read
    }
  });

  // Upgrade ladder — owner of the bytes colossusSlayer.test.js cites.
  // Hand-derived once: Foe Slayer is the Ranger level-20 capstone
  // (PHB Ranger, Foe Slayer) → 1d10; everything else (incl. level 19 boundary
  // and non-Ranger classes) stays 1d6. The lvl-1 1d6 base case is pinned by
  // the integration chain (real store, level-1 Ranger rolls 1d6).
  it.each([
    ['Ranger lvl 19 — just below the ladder', 19, 'Ranger', '1d6'],
    ['Ranger lvl 20 — Foe Slayer', 20, 'Ranger', '1d10'],
    ['Fighter lvl 20 — class gate', 20, 'Fighter', '1d6'],
  ])('%s offers and rolls %s', async (_label, level, className, die) => {
    armOffer();

    const { setSecondaryTargetModal } = await open({
      playerStats: { name: 'Ranger1', level, class: { name: className } },
    });
    expect(setSecondaryTargetModal.mock.calls[0][0].featureDescription).toContain(`${die} Force`);

    await setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin1');
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith(die);
  });

  describe('handler — selection resolution', () => {
    it('full chain at round 4: campaign-scoped reads, exact applyDamage/latch bytes, gate-time stamp survives a round advance before confirm, closes modal, never consults rangeCheck', async () => {
      const summary = armOffer({ round: 4 });
      rt.set('characters.characters', [{ name: 'Ranger1' }]);

      const { setSecondaryTargetModal } = await open();
      // The round advances while the chooser is open: the stamp must stay
      // GATE-time (source :111-113 — the press that earned the spread, never
      // a confirm-time re-read). A re-read mutant stamps 5 and fails both pins.
      getCurrentCombatRound.mockReturnValue(5);
      await setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin1');

      // Mocked-collaborator call bytes the integration lane never spies.
      // (Exact log bytes are integration-owned.)
      expect(getCurrentCombatRound).toHaveBeenCalledWith(CAMPAIGN); // CLA-346: not pinned to 1
      expect(getCurrentCombatRound).toHaveBeenCalledTimes(1);       // gate-time capture — zero confirm-time reads
      expect(getRuntimeValue).toHaveBeenCalledWith('Ranger1', LATCH, CAMPAIGN);
      expect(getRuntimeValue).toHaveBeenCalledWith('characters', 'characters', CAMPAIGN);
      expect(loadCombatSummary).toHaveBeenCalledWith(CAMPAIGN);
      expect(applyDamageToTarget).toHaveBeenCalledWith(summary, 'Goblin1', 4, ['Force'], {
        campaignName: CAMPAIGN, characters: [{ name: 'Ranger1' }], ignoreResistance: false, attackerName: 'Ranger1',
      });
      expect(setRuntimeValue).toHaveBeenCalledWith('Ranger1', LATCH, { round: 4, activeCreature: 'Ranger1' }, CAMPAIGN);
      expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
      // Mapless campaign never consults rangeCheck (:101 branch skipped).
      expect(isWithinRange).not.toHaveBeenCalled();
      // Popup updater bytes are owned verbatim by the integration lane;
      // this chain runs without setPopupHtml, exercising the guard-false path.
    });

    it('falsy selection (null) is ignored — no roll, no damage, no latch, no close', async () => {
      armOffer();

      const { setSecondaryTargetModal } = await open();
      await setSecondaryTargetModal.mock.calls[0][0].onTargetSelected(null);

      expect(rollExpression).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(setSecondaryTargetModal).not.toHaveBeenCalledWith(null); // only the open call
    });

    it('onSkip closes the modal with zero roll, damage, log, or latch write', async () => {
      armOffer();

      const { setSecondaryTargetModal } = await open();
      setSecondaryTargetModal.mock.calls[0][0].onSkip();

      expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
      expect(rollExpression).not.toHaveBeenCalled();
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('null dice closes the modal and burns nothing', async () => {
      armOffer();
      rollExpression.mockReturnValue(null);

      const { setSecondaryTargetModal } = await open();
      await setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin1');

      expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('null combat summary skips applyDamage but still logs, stamps the latch, and closes', async () => {
      armOffer({ round: 4 });
      loadCombatSummary.mockResolvedValue(null);

      const { setSecondaryTargetModal } = await open();
      await setSecondaryTargetModal.mock.calls[0][0].onTargetSelected('Goblin1');

      expect(applyDamageToTarget).not.toHaveBeenCalled();
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
        type: 'roll', characterName: 'Ranger1', rollType: 'damage', name: "Superior Hunter's Prey",
        formula: '1d6 [Superior Hunters Prey]', rolls: [4], total: 4, modifier: 0, damageType: 'Force',
        targetName: 'Goblin1', finalDamage: undefined,
      });
      expect(setRuntimeValue).toHaveBeenCalledWith('Ranger1', LATCH, { round: 4, activeCreature: 'Ranger1' }, CAMPAIGN);
      expect(setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    });
  });
});
