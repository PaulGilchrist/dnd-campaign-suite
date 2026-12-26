// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Unit tests for the save-prompt selectors in savePromptUtils.js — the
// rules folded at the GM save-prompt seam.
//
// Mock boundaries (true seams only, mirroring concentrationPromptRoll.te-
// disadvantage.test.js):
// - Runtime store: one getRuntimeValue mock backed by state variables
//   (targetEffects, per-name activeConditions / selectedAllies /
//   holyNimbusActive). Tests mutate plain data, never re-stub branches.
// - Combat summary: getCombatSummary is a data-service seam for the
//   Holy Nimbus tests only.
// The REAL selectors abilitySaveDisadvantageActive, getAllyList and
// utils.getName run against realistic shapes — te matching, ability
// normalization and ally-scope logic are production behavior here.
//
// Covered elsewhere, not repeated here:
// - abilitySaveDisadvantageActive matcher truth table (MA-1352 key list,
//   CLA-107 hex_save_disadvantage uppercase chooser key, saveType spelling
//   equivalence classes, foreign target, missing ability clause, inert
//   inputs) ... services/combat/conditions/targetEffectDefinitions.test.js
//   — only the selector-side fold is pinned here, once.
// - Modal roll/render contracts with these selectors wired in REAL:
//   SavePromptModal.evasion-effects.test.jsx, SavePromptModal.holy-aura.test.jsx,
//   ConcentrationPromptModal.holy-aura.test.jsx, ConcentrationPromptModal.test.jsx
// - Prompt production (savePrompt handlers): savePromptHandlers.*.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Runtime-store state (single mocked seam) ──────────────────────────
let targetEffects = [];
let activeConditions = {};   // creatureName -> [conditions]
let selectedAllies = {};     // grantorName -> [ally names]
let nimbusActive = new Set();// grantorNames with holyNimbusActive truthy
let storeCampaigns = [];     // campaignName of every read, for scoping checks

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (name, key, campaignName) => {
    storeCampaigns.push(campaignName);
    if (key === 'targetEffects') return targetEffects;
    if (key === 'activeConditions') return activeConditions[name] || [];
    if (key === 'selectedAllies') return selectedAllies[name] || null;
    if (key === 'holyNimbusActive') return nimbusActive.has(name);
    return null;
  },
  setRuntimeValue: vi.fn(),
}));

// Data-service seam (Holy Nimbus reads the combat summary for attacker type).
let combatCreatures = [];
vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: () => ({ creatures: combatCreatures }),
}));

import { getSaveDisadvantage, getHolyAuraSaveAdvantage, getHolyNimbusSaveAdvantage, promptQueueCounterText } from './savePromptUtils.js';

const CAMPAIGN = 'test-campaign';
const ALL_SAVES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

beforeEach(() => {
  targetEffects = [];
  activeConditions = {};
  selectedAllies = {};
  nimbusActive = new Set();
  storeCampaigns = [];
  combatCreatures = [];
});

describe('getSaveDisadvantage — prompt-level flag', () => {
  it('is false without a current prompt, true when the prompt carries its own disadvantage flag', () => {
    expect(getSaveDisadvantage(null, CAMPAIGN)).toBe(false);
    expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'WIS', disadvantage: true }, CAMPAIGN)).toBe(true);
  });

  it('keeps the condition/te lanes silent without a saveType (flag still wins), and unrelated te never fire', () => {
    // Missing saveType: the lanes must not guess a save type — but the
    // prompt's own flag is honored regardless.
    activeConditions['Thug 1'] = ['slow', 'charmed'];
    targetEffects = [{ target: 'Thug 1', effect: 'dex_save_disadvantage', source: 'Wizard' }];
    expect(getSaveDisadvantage({ targetName: 'Thug 1' }, CAMPAIGN)).toBe(false);
    expect(getSaveDisadvantage({ targetName: 'Thug 1', disadvantage: true }, CAMPAIGN)).toBe(true);

    // Non-save-disadvantage te on the same target must not fold onto a DEX save.
    activeConditions['Thug 1'] = [];
    targetEffects = [
      { target: 'Thug 1', effect: 'holy_aura', source: 'Cleric' },
      { target: 'Thug 1', effect: 'speed_zero', source: 'Wizard' },
    ];
    expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'DEX' }, CAMPAIGN)).toBe(false);
  });
});

describe('getSaveDisadvantage — SP-109 slow / charmed / Otto\'s DEX-save rules', () => {
  // Each DEX-only lane must fire ON ITS OWN (no co-requisite) and stay
  // silent on the other five save types. Condition rows use mixed case and
  // the positive row a lowercase saveType, pinning case-folding on both
  // sides of the comparison.
  const lanes = [
    ['the slow condition', () => { activeConditions['Thug 1'] = ['Slow']; }],
    ['the charmed condition', () => { activeConditions['Thug 1'] = ['CHARMED']; }],
    ['the dex_save_disadvantage te', () => { targetEffects = [{ target: 'Thug 1', effect: 'dex_save_disadvantage', source: 'Wizard' }]; }],
    ['the Otto\'s Irresistible Dance te', () => { targetEffects = [{ target: 'Thug 1', effect: 'ottos_irresistible_dance', source: 'Dancer' }]; }],
  ];

  it.each(lanes)('%s alone gives disadvantage on DEX saves only', (_lane, setup) => {
    setup();
    expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'dex' }, CAMPAIGN)).toBe(true);
    for (const saveType of ALL_SAVES.filter(s => s !== 'DEX')) {
      expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType }, CAMPAIGN)).toBe(false);
    }
  });

  it('never applies to another creature or an unaffected creature', () => {
    activeConditions['Thug 1'] = ['slow'];
    targetEffects = [
      { target: 'Thug 1', effect: 'dex_save_disadvantage', source: 'Wizard' },
      { target: 'Thug 1', effect: 'ottos_irresistible_dance', source: 'Dancer' },
    ];
    expect(getSaveDisadvantage({ targetName: 'Other 1', saveType: 'DEX' }, CAMPAIGN)).toBe(false);
    expect(getSaveDisadvantage({ targetName: 'Zombie 1', saveType: 'DEX' }, CAMPAIGN)).toBe(false);
  });
});

// CLA-107's hex_save_disadvantage shares this exact selector call site, and
// the matcher's key list + uppercase-chooser-key fold is pinned in
// targetEffectDefinitions.test.js — one wiring proof here covers both rules.
describe('getSaveDisadvantage — MA-1352 ability-scoped ability_save_disadvantage te', () => {
  it('folds the te\'s chosen ability (full word or abbreviation) ahead of the DEX gate, never on the other five saves', () => {
    targetEffects = [{ target: 'Thug 1', effect: 'ability_save_disadvantage', ability: 'int', source: 'Psychic Gray Ooze 1', duration: 'until_start_of_next_turn' }];
    expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'Intelligence' }, CAMPAIGN)).toBe(true);
    expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'INT' }, CAMPAIGN)).toBe(true);
    for (const saveType of ALL_SAVES.filter(s => s !== 'INT')) {
      expect(getSaveDisadvantage({ targetName: 'Thug 1', saveType }, CAMPAIGN)).toBe(false);
    }
  });
});

describe('getHolyAuraSaveAdvantage', () => {
  it('protects the roller who carries the holy_aura te on every save ability', () => {
    targetEffects = [{ target: 'testTarget', effect: 'holy_aura', source: 'Cleric' }];
    for (const saveType of ALL_SAVES) {
      expect(getHolyAuraSaveAdvantage({ targetName: 'testTarget', saveType }, CAMPAIGN)).toBe(true);
    }
  });

  it('does not protect a roller when the holy_aura te belongs to another creature', () => {
    targetEffects = [{ target: 'OtherAlly', effect: 'holy_aura', source: 'Cleric' }];
    expect(getHolyAuraSaveAdvantage({ targetName: 'testTarget', saveType: 'WIS' }, CAMPAIGN)).toBe(false);
  });

  it('is false without a prompt target or with an empty store', () => {
    expect(getHolyAuraSaveAdvantage(null, CAMPAIGN)).toBe(false);
    expect(getHolyAuraSaveAdvantage({ saveType: 'WIS' }, CAMPAIGN)).toBe(false);
    expect(getHolyAuraSaveAdvantage({ targetName: 'testTarget', saveType: 'WIS' }, CAMPAIGN)).toBe(false);
  });
});

describe('getHolyNimbusSaveAdvantage', () => {
  const TARGET = 'testTarget';
  const prompt = { targetName: TARGET, saveType: 'WIS' };
  const cleric = { name: 'Cleric 1' };

  function setAttacker(name, monsterType) {
    combatCreatures = [{ name, type: 'monster', monsterType }];
  }

  it('is false without an attacker on the prompt', () => {
    expect(getHolyNimbusSaveAdvantage(prompt, [cleric], CAMPAIGN)).toBe(false);
  });

  it('is false when the attacker is absent from the combat summary', () => {
    setAttacker('Someone Else', 'fiend');
    nimbusActive.add('Cleric 1');
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Balor 1' }, [cleric], CAMPAIGN)).toBe(false);
  });

  it('is false for non-fiend, non-undead attackers', () => {
    setAttacker('Giant Rat 1', 'beast');
    nimbusActive.add('Cleric 1');
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Giant Rat 1' }, [cleric], CAMPAIGN)).toBe(false);
  });

  it('is false when no character has Holy Nimbus active', () => {
    setAttacker('Balor 1', 'fiend');
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Balor 1' }, [cleric], CAMPAIGN)).toBe(false);
  });

  it.each([
    ['fiend', 'Balor 1'],
    ['undead', 'Wight 1'],
  ])('grants advantage against a %s attacker from a player whose active nimbus covers the target', (_type, attackerName) => {
    setAttacker(attackerName, _type);
    nimbusActive.add('Cleric 1');
    selectedAllies['Cleric 1'] = [TARGET];
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName }, [cleric], CAMPAIGN)).toBe(true);
  });

  it('does not cover a target excluded from an explicit multi-ally nimbus list', () => {
    setAttacker('Balor 1', 'fiend');
    nimbusActive.add('Cleric 1');
    selectedAllies['Cleric 1'] = ['Cleric 1', 'Ranger 2'];
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Balor 1' }, [cleric], CAMPAIGN)).toBe(false);
  });

  it('honors a default (unlisted) single-entry ally scope, covering any target', () => {
    // getAllyList defaults to [grantor] (length 1), which the house model
    // reads as "self-selected" — the nimbus covers whoever is saving.
    setAttacker('Balor 1', 'fiend');
    nimbusActive.add('Cleric 1');
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Balor 1' }, [cleric], CAMPAIGN)).toBe(true);
  });

  it('also honors Holy Nimbus carried by a non-player creature in the summary', () => {
    combatCreatures = [
      { name: 'Balor 1', type: 'monster', monsterType: 'fiend' },
      { name: 'Devoted Monk NPC', type: 'npc' },
    ];
    nimbusActive.add('Devoted Monk NPC');
    expect(getHolyNimbusSaveAdvantage({ ...prompt, attackerName: 'Balor 1' }, [], CAMPAIGN)).toBe(true);
  });
});

describe('campaign scoping', () => {
  it('reads the runtime store under the campaign it was handed', () => {
    targetEffects = [{ target: 'Thug 1', effect: 'dex_save_disadvantage', source: 'Wizard' }];
    activeConditions['Thug 1'] = ['slow'];
    getSaveDisadvantage({ targetName: 'Thug 1', saveType: 'DEX' }, CAMPAIGN);
    getHolyAuraSaveAdvantage({ targetName: 'Thug 1', saveType: 'DEX' }, CAMPAIGN);
    expect(storeCampaigns.length).toBeGreaterThan(0);
    expect(storeCampaigns.every(campaign => campaign === CAMPAIGN)).toBe(true);
  });
});

// Backlog 2026-12-01 run J: the armed face used to index the LIVE array
// "(x of N)", so it re-baselined as heads drained — "(1 of 3)" → "(1 of 2)" —
// and an adjudicator could not tell a lost prompt from a consumed one. Both
// faces now show the pending count BEHIND the current prompt only:
// " (N remaining)", no denominator at all.
describe('promptQueueCounterText — pending-count-only queue copy', () => {
  const p = (id, result) => ({ promptId: id, result });

  it('pending behind the armed head decrements as heads drain — never re-indexes a shrinking total', () => {
    const prompts = [p('a'), p('b'), p('c')];
    expect(promptQueueCounterText(prompts, prompts[0])).toBe(' (2 remaining)');
    const drained = prompts.slice(1);
    expect(promptQueueCounterText(drained, drained[0])).toBe(' (1 remaining)');
    const last = drained.slice(1);
    expect(promptQueueCounterText(last, last[0])).toBeNull();
  });

  it('resolved prompts behind the current head leave the tally (QE 2026-11-19 tail rule)', () => {
    const prompts = [p('a'), { ...p('b'), result: { success: true } }, p('c')];
    expect(promptQueueCounterText(prompts, prompts[0])).toBe(' (1 remaining)');
  });

  it('renders no counter for a single prompt (armed or resolved) or a null current prompt', () => {
    const armed = [p('a')];
    expect(promptQueueCounterText(armed, armed[0])).toBeNull();
    const resolved = [p('a', { success: true })];
    expect(promptQueueCounterText(resolved, resolved[0])).toBeNull();
    expect(promptQueueCounterText([], null)).toBeNull();
  });

  it('appending mid-answer grows the count instead of freezing a mount-time total', () => {
    // Criterion: queues grow dynamically — a total captured at mount would lie.
    const prompts = [p('a'), p('b')];
    expect(promptQueueCounterText(prompts, prompts[0])).toBe(' (1 remaining)');
    const grown = [...prompts, p('c')];
    expect(promptQueueCounterText(grown, grown[0])).toBe(' (2 remaining)');
  });

  it('pid-less bare-target twins still count (identity, not promptId, separates entries)', () => {
    // Legacy bare savePrompt-<Target> echoes carry no promptId: an
    // undefined === undefined comparison would drop the queued twin.
    const prompts = [{ targetName: 'Alpha' }, { targetName: 'Beta' }];
    expect(promptQueueCounterText(prompts, prompts[0])).toBe(' (1 remaining)');
  });
});