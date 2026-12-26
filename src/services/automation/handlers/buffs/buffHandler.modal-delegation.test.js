// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25 — deterministic modal-delegation contract pins for buffHandler.
// One picker-lane table drives the three delegation lanes (Blessing of the
// Trickster, Corona of Light, Telepathic Speech): modal name + creature-target
// payload shape, the already-active popup (Telepathic Speech matches stored
// buffs by NAME, Corona matches by EFFECT; Trickster has NO guard — owner
// ruling #45), and null-combatSummary tolerance. confirmTelepathicSpeech
// adds: the nameless-action feature-name fallback, CHA miles (min 1) +
// level-minutes → rounds/sweep-class expiration, the Awakened-Mind-only
// awakenedMindTarget key, the toggle-off leg, and the ability_use log.
// All IO mocked; breaks only when a lane's contract intentionally changes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
  isBuffActive: vi.fn(),
}));

vi.mock('../class-warlock/tempTeleportHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../class-cleric-paladin/vowOfEnmityHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../class-druid/wildShapeCreatureBuilder.js', () => ({
  cleanupWildShape: vi.fn(),
}));

import { handle, confirmTelepathicSpeech } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as abilityLookup from '../../../../services/shared/abilityLookup.js';

const campaignName = 'test-campaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    level: 5,
    proficiency: 3,
    ...overrides,
  };
}

// Each picker lane is a separate handler in buffHandler.js. The table pins the
// three contract surfaces every lane shares: what its modal payload contains,
// what marks the feature already-active, and how a null combatSummary degrades.
const PICKER_LANES = [
  {
    label: 'tricksterBlessing',
    // Owner ruling #45 (wave 77): the caster-bucket "already active" guard is
    // RETIRED — this lane has NO active guard. Re-use RE-GRANTS at confirm on
    // the TARGET's bucket (useCharActionsModalHandlers), so a caster holding the
    // blessing still opens the picker (pinned below).
    hasActiveGuard: false,
    action: { name: 'Blessing of the Trickster', automation: { type: 'buff', effect: 'advantage_on_stealth' } },
    // This lane reads NEITHER action.name NOR stored buffs (the caster-bucket
    // guard is RETIRED) — the nameless action below only exercises the
    // no-guard path in the mutant-killer test further down.
    activeAction: { automation: { type: 'buff', effect: 'advantage_on_stealth' } },
    activeBuff: { name: 'Blessing of the Trickster' },
    popupFeatureName: 'Blessing of the Trickster',
    creatures: [
      { name: 'Ally1', type: 'player', currentHp: 10, maxHp: 10, size: 'Medium' },
      { name: 'Ally2', type: 'npc', currentHp: 5, maxHp: 8, size: 'Small' },
      { name: 'Enemy1', type: 'monster', currentHp: 20, maxHp: 25, size: 'Large' },
    ],
    expectedTargets: [
      { name: 'Ally1', currentHp: 10, maxHp: 10, size: 'Medium', type: 'player' },
      { name: 'Ally2', currentHp: 5, maxHp: 8, size: 'Small', type: 'npc' },
      { name: 'Enemy1', currentHp: 20, maxHp: 25, size: 'Large', type: 'monster' },
    ],
  },
  {
    label: 'coronaEnemySelection',
    hasActiveGuard: true,
    action: { name: 'Corona of Light', automation: { type: 'buff', effect: 'sunlight_aura' } },
    // This lane has NO default-name fallback (popup uses action.name directly)
    // and matches stored buffs by EFFECT. Targets pass through unmapped and
    // the caster is excluded.
    activeAction: { name: 'Corona of Light', automation: { type: 'buff', effect: 'sunlight_aura' } },
    activeBuff: { effect: 'sunlight_aura' },
    popupFeatureName: 'Corona of Light',
    creatures: [
      { name: 'TestHero', type: 'player', currentHp: 10, maxHp: 10 },
      { name: 'Enemy1', type: 'monster', currentHp: 20, maxHp: 25 },
    ],
    expectedTargets: [
      { name: 'Enemy1', type: 'monster', currentHp: 20, maxHp: 25 },
    ],
  },
  {
    label: 'telepathicSpeech',
    hasActiveGuard: true,
    action: { name: 'Telepathic Speech', automation: { type: 'buff', effect: 'telepathic_speech' } },
    activeAction: { name: 'Telepathic Speech', automation: { type: 'buff', effect: 'telepathic_speech' } },
    activeBuff: { name: 'Telepathic Speech' },
    popupFeatureName: 'Telepathic Speech',
    creatures: [
      { name: 'Ally1', type: 'player', currentHp: 10, maxHp: 10, size: 'Medium' },
      { name: 'TestHero', type: 'player', currentHp: 15, maxHp: 15, size: 'Medium' },
    ],
    expectedTargets: [
      { name: 'Ally1', currentHp: 10, maxHp: 10, size: 'Medium', type: 'player' },
    ],
  },
];

describe('buffHandler.handle - picker-lane delegation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue([]);
  });

  it.each(PICKER_LANES)('$label opens with mapped creature targets', async (lane) => {
    combatData.loadCombatSummary.mockResolvedValue({ creatures: lane.creatures });

    const result = await handle(lane.action, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe(lane.label);
    expect(result.payload.creatureTargets).toEqual(lane.expectedTargets);
  });

  // Owner ruling #45 (wave 77): the Trickster blessing's caster-bucket "already
  // active" guard is RETIRED (re-use re-grants at confirm on the TARGET's
  // bucket) — only the GUARDED lanes (Corona's effect match, Telepathic
  // Speech's name match) keep the already-active popup contract.
  const GUARDED_PICKER_LANES = PICKER_LANES.filter(lane => lane.hasActiveGuard);

  it.each(GUARDED_PICKER_LANES)('already-active popup for $popupFeatureName', async (lane) => {
    runtimeState.getRuntimeValue.mockReturnValue([lane.activeBuff]);

    const result = await handle(lane.activeAction, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('automation_info');
    expect(result.payload.description).toContain(lane.popupFeatureName);
    expect(result.payload.description).toContain('already active');
  });

  // #45/wave 77 mutant-killer: a caster HOLDING the blessing still opens the
  // picker — the retired caster-bucket guard would have returned the
  // "already active" popup here instead.
  it('tricksterBlessing: a caster holding the blessing still opens the picker (#45/wave 77 — no caster-bucket guard; re-use re-grants at confirm)', async () => {
    const lane = PICKER_LANES.find(l => l.label === 'tricksterBlessing');
    runtimeState.getRuntimeValue.mockReturnValue([lane.activeBuff]);
    combatData.loadCombatSummary.mockResolvedValue({ creatures: lane.creatures });

    const result = await handle(lane.activeAction, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('tricksterBlessing');
    expect(result.payload.creatureTargets).toEqual(lane.expectedTargets);
  });

  it.each(PICKER_LANES)('$label tolerates a null combatSummary', async (lane) => {
    combatData.loadCombatSummary.mockResolvedValue(null);

    const result = await handle(lane.action, makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe(lane.label);
    expect(result.payload.creatureTargets).toEqual([]);
  });
});

describe('buffHandler.confirmTelepathicSpeech', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue([]);
    runtimeState.setRuntimeValue.mockResolvedValue(undefined);
  });

  // Owner ruling D5 (2026-11-29): minutes-equal-level converts to rounds at
  // 1 round = 6 s; every reachable level (1–20 ⇒ 10–200 rounds) lands on the
  // 'combat' sweep rung (matrix in parkedSitesG3DrainMatrix.test.js).
  it.each([
    {
      label: 'Awakened Mind writes the target key with CHA-mile range and level-minutes duration',
      action: { name: 'Awakened Mind', automation: { type: 'buff', effect: 'telepathic_speech' } },
      featureName: 'Awakened Mind',
      level: 7,
      chaMod: 3,
      miles: '3 miles',
      minutes: '7 minutes',
      rounds: 70,
      writesTargetKey: true,
    },
    {
      label: 'nameless action falls back to Telepathic Speech; CHA 0 clamps to 1 mile (singular)',
      action: { automation: { type: 'buff', effect: 'telepathic_speech' } },
      featureName: 'Telepathic Speech',
      level: 1,
      chaMod: 0,
      miles: '1 mile',
      minutes: '1 minute',
      rounds: 10,
      writesTargetKey: false,
    },
  ])('$label', async ({ action, featureName, level, chaMod, miles, minutes, rounds, writesTargetKey }) => {
    const ps = makePlayerStats({
      name: 'Channeler',
      level,
      abilities: [{ name: 'Charisma', bonus: chaMod, save: chaMod }],
    });
    abilityLookup.getAbilityModifier.mockReturnValue(chaMod);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });

    const result = await confirmTelepathicSpeech(action, ps, campaignName, 'Listener');

    expect(result.type).toBe('popup');
    expect(result.payload.name).toBe(featureName);
    // The full parenthetical pins miles + minutes AND their singular/plural
    // forms — '1 mile' alone would also match a buggy '1 miles'.
    expect(result.payload.description).toContain(`(${miles}, ${minutes} duration)`);

    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'Channeler',
      targetName: 'Channeler',
      effects: [expect.objectContaining({ type: 'remove_active_buff' })],
      campaignName,
      rounds,
      until: 'combat',
    });

    // Only the Awakened Mind feature name persists the telepathic link.
    if (writesTargetKey) {
      expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Channeler', 'awakenedMindTarget', 'Listener', campaignName);
    } else {
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith('Channeler', 'awakenedMindTarget', expect.anything(), campaignName);
    }

    expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
      type: 'ability_use',
      characterName: 'Channeler',
      abilityName: featureName,
      description: expect.stringContaining(`activated ${featureName} with Listener`),
    }));
  });

  it('deactivates when already active: clears the target key, adds no expiration', async () => {
    const ps = makePlayerStats({
      name: 'Channeler',
      level: 5,
      abilities: [{ name: 'Charisma', bonus: 2, save: 5 }],
    });
    abilityLookup.getAbilityModifier.mockReturnValue(2);
    buffToggle.toggleBuff.mockReturnValue({ wasActive: true });

    const result = await confirmTelepathicSpeech(
      { name: 'Awakened Mind', automation: { effect: 'telepathic_speech' } },
      ps,
      campaignName,
      'Listener'
    );

    expect(result.type).toBe('popup');
    expect(result.payload.description).toContain('deactivated');
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Channeler', 'awakenedMindTarget', null, campaignName);
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });
});
