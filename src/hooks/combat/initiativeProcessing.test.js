// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Seam: processInitiativeRoll — the initiative-roll tail: popup rebuild, tracker
// write, and `initiative-rolled` dispatch. (Roll-side Cosmic Omen / tandem-footwork
// folding is covered in useLoggedDiceRollAttack.test.js; the away-PC split-party
// lane lives in initiativeProcessing.away.test.js.)
// CLA-372: rolling initiative must NOT clear the Uncanny Metabolism once-per-Long-Rest
// latch (uncannyMetabolismUsed) — Long Rest (restRules-longRest.js) is its only reset.
// CLA-065: the tail popup bonus/bonusDetail and tracker initiative must carry the folded
// Cosmic Omen ±1d6, not just the base bonus.
import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest';

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 0),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
  default: { getName: (n) => (typeof n === 'string' ? n.split(' ')[0] : n) },
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: { set: vi.fn() },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  loadCombatSummary: vi.fn(async () => null),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
  clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
  clearHuntersMarkConcentration: vi.fn(),
}));

vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
  maybeGrantThiefsReflexesSecondTurn: vi.fn(),
}));

import { processInitiativeRoll } from './initiativeProcessing.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { clearHuntersMarkConcentration } from '../../services/rules/effects/restRules.js';

const campaignName = 'TestCampaign';
const characterName = 'Disciplined_Monk';

function armedCombatSummary() {
  // Goblin listed FIRST unrolled-order-wise: the roll must stamp AND re-sort
  // the board descending (15 before 5).
  const summary = {
    round: 1,
    creatures: [
      { type: 'monster', name: 'Goblin', initiative: '5' },
      { type: 'player', name: characterName, initiative: '' },
    ],
  };
  loadCombatSummary.mockResolvedValue(summary);
  return summary;
}

function rollInitiative(overrides = {}) {
  const setPopupHtml = vi.fn();
  const dispatched = [];
  const listener = (e) => dispatched.push(e.detail);
  window.addEventListener('initiative-rolled', listener);
  onTestFinished(() => window.removeEventListener('initiative-rolled', listener));

  return processInitiativeRoll({
    characterName,
    campaignName,
    context: {},
    bonus: 3,
    effectiveD20Roll: 12,
    r1: 9,
    r2: 3,
    setPopupHtml,
    availableSuperiorityManeuvers: [],
    cosmicOmenAppliedBonus: 0,
    characters: [],
    ...overrides,
  }).then(() => ({ setPopupHtml, dispatched }));
}

describe('processInitiativeRoll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(0);
    // Neutralize any mockResolvedValue armed by a previous test.
    loadCombatSummary.mockResolvedValue(null);
  });

  it('stamps + sorts the tracker, voids a leftover arrival tie key, dispatches initiative-rolled, and never touches the CLA-372 uncannyMetabolismUsed latch', async () => {
    const combatSummary = armedCombatSummary();
    const monk = combatSummary.creatures.find((c) => c.name === characterName);
    // Stale-key seam law (ruling 2026-12-09): a fresh roll is not a rejoin
    // landing — the arrival tie key is voided with the stamped value.
    monk.initiativeArrival = 2;
    const { setPopupHtml, dispatched } = await rollInitiative();

    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      rollType: 'initiative',
      rolls: [9, 3],
      bonus: 3,
      bonusDetail: undefined,
    }));
    expect(combatSummary.creatures.map((c) => c.name)).toEqual([characterName, 'Goblin']);
    expect(monk.initiative).toBe('15');
    expect(monk.initiativeArrival).toBeUndefined();
    expect(dispatched).toEqual([{ characterName, roll: 15 }]);
    expect(clearHuntersMarkConcentration).toHaveBeenCalledWith(characterName, campaignName);
    expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'uncannyMetabolismUsed')).toHaveLength(0);
  });

  it('folds a pending tandemFootworkBonus into the stamped initiative and consumes it', async () => {
    getRuntimeValue.mockImplementation((name, prop) => (prop === 'tandemFootworkBonus' ? 2 : 0));
    const combatSummary = armedCombatSummary();

    await rollInitiative();

    expect(combatSummary.creatures[0].initiative).toBe('17'); // 12 d20 + 3 bonus + 2 tandem
    expect(setRuntimeValue).toHaveBeenCalledWith(characterName, 'tandemFootworkBonus', 0, campaignName);
  });

  it.each([
    { omen: 4, detail: '(+4 from Weal)' },
    { omen: -2, detail: '(-2 from Woe)' },
  ])('CLA-065: folds Cosmic Omen $omen into popup, tracker, and event', async ({ omen, detail }) => {
    const combatSummary = armedCombatSummary();
    const monk = combatSummary.creatures.find((c) => c.name === characterName);
    const roll = 6 - 1 + omen; // d20 6 + base bonus −1 ± omen
    const { setPopupHtml, dispatched } = await rollInitiative({
      bonus: -1,
      effectiveD20Roll: 6,
      r1: 6,
      r2: 11,
      cosmicOmenAppliedBonus: omen,
      cosmicOmenDetail: detail,
    });

    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      bonus: -1 + omen,
      bonusDetail: detail,
      cosmicOmenAppliedBonus: omen,
    }));
    expect(monk.initiative).toBe(String(roll));
    expect(dispatched).toEqual([{ characterName, roll }]);
  });
});
