// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-080 no-spend family (§CLA-208 pay-no-effect) gate lane: Maze has no chooser
// modal, so gateMetamagic resolves the exact same armed initiative target mazeHandler
// will use (getCombatContext + targetResolver.resolveTarget) and refuses UNPAID in
// every unresolvable branch — no creatures in combat, no armed target, armed target
// no longer in combat, and the 2014/5e row shape (name-side isMazeSpell match, no
// automation block — the disk 5e Maze row) — before prepareSpellCast/
// consumeMaterial/addEntry (no slot, no caster concentration, no phantom cast).
// Refusal face: automation_info popup plus one `maze_refused` automation log ending
// "Nothing spent." An armed valid target keeps the paid lane verbatim (wiring
// pinned: the gate consults THIS campaign + caster). Unlike sp079's deferred
// chooser, the gate fires before the sorcerer metamagic queue too.
// Shared no-spend family pattern (twin: sp079-mass-suggestion): fixtures mirror
// public/data/2024/spells.json, table-drive cases, one gate() helper, paid-lane
// control (the ordinary-spell control lives in sp079 — not repeated here).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gateMetamagic } from './useSpellMetamagicGates.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { consumeMaterial } from '../../services/rules/spells/materialComponents.js';
import { addEntry } from '../../services/ui/logService.js';
import { resolveTarget } from '../../services/automation/common/targetResolver.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 0),
  getMaxSorceryPoints: vi.fn(() => 0),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('./spellGates.js', () => ({
  tryGateSpell: vi.fn(() => false),
}));

vi.mock('./useSpellMetamagicHelpers.js', () => ({
  getCreatureTargets: vi.fn(() => []),
}));

vi.mock('../../services/automation/common/targetResolver.js', () => ({
  resolveTarget: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

const CAMPAIGN = 'test-campaign';

function makeWizard() {
  return {
    name: 'DivinationWizard',
    class: { name: 'Wizard' },
    level: 20,
    spellAbilities: { spell_slots_level_8: 1, saveDc: 19 },
  };
}

// Fixture mirrors public/data/2024/spells.json Maze (lv8, Action, 60 feet,
// concentration, automation { type: 'maze', range: '60 feet' } — NO save
// markers in the data: B2-3 ruling 2026-12-20, Maze grants no saving throw,
// so the row carries no saveType/saveDc). The 2014/5e row carries no automation
// block at all — the table's 5e case pins that name-side shape.
function makeMaze(overrides = {}) {
  return {
    name: 'Maze',
    level: 8,
    casting_time: 'Action',
    range: '60 feet',
    concentration: true,
    automation: { type: 'maze', range: '60 feet' },
    ...overrides,
  };
}

async function gate(spell, { isSorcerer = false } = {}) {
  const playerStats = makeWizard();
  const onExecute = vi.fn();
  const setPopupHtml = vi.fn();
  const cfSetPending = vi.fn();
  await gateMetamagic(spell, {}, {
    hasMaterial: () => true,
    setPopupHtml,
    isSorcerer,
    playerStats,
    campaignName: CAMPAIGN,
    cfSetPending,
    setSecondaryTargetModal: vi.fn(),
    characters: [],
    onExecute,
  });
  return { onExecute, setPopupHtml, cfSetPending };
}

describe('SP-080 unarmed Maze cast — refused unpaid before any payment lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Snapshot semantics of the real prepareSpellCast (used by the paid-lane control).
    prepareSpellCast.mockImplementation(async (spell, passedCtx) => ({
      modifiedSpell: { ...spell },
      metaCtx: { ...passedCtx, slotConsumed: true },
      slotConsumed: true,
    }));
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'DivinationWizard' }, { name: 'Androsphinx 1' }] });
    resolveTarget.mockResolvedValue(null);
  });

  const REFUSAL_CASES = [
    {
      name: 'no armed initiative target',
      resolved: null,
      popup: 'No target selected. Maze has no effect.',
      reason: 'no_target',
      desc: 'Maze refused: no target selected. Nothing spent.',
    },
    {
      name: 'no creatures in combat',
      combat: { creatures: [] },
      resolved: null,
      popup: 'No creatures in combat. Maze has no effect.',
      reason: 'no_creatures',
      desc: 'Maze refused: no creatures in combat. Nothing spent.',
    },
    {
      name: 'armed target no longer in combat',
      resolved: { target: { name: 'Androsphinx 2' } },
      popup: 'Target "Androsphinx 2" not found in combat. Maze has no effect.',
      reason: 'no_target',
      desc: 'Maze refused: target "Androsphinx 2" not found in combat. Nothing spent.',
    },
    {
      // The 2014/5e disk row has automation: null — isMazeSpell's name-side
      // match must gate it identically (the automation.type side is the 2024
      // shape above; a name-side-only regression would reopen the pay-no-effect
      // hole for 5e campaigns while every other case stayed green).
      name: '2014/5e row (name-side match, no automation block)',
      spell: { name: 'Maze', level: 8, casting_time: '1 action', range: '60 feet', concentration: true },
      resolved: null,
      popup: 'No target selected. Maze has no effect.',
      reason: 'no_target',
      desc: 'Maze refused: no target selected. Nothing spent.',
    },
  ];

  describe.each(REFUSAL_CASES)('$name — refuse face verbatim, nothing spent', ({ combat, resolved, popup, reason, desc, spell }) => {
    it('spends nothing (no slot, no material, no cast log) and emits the handler refusal face', async () => {
      if (combat) getCombatContext.mockResolvedValue(combat);
      resolveTarget.mockResolvedValue(resolved);

      const { onExecute, setPopupHtml } = await gate(spell ?? makeMaze());

      expect(prepareSpellCast).not.toHaveBeenCalled();
      expect(consumeMaterial).not.toHaveBeenCalled();
      expect(onExecute).not.toHaveBeenCalled();

      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Maze',
        automationType: 'maze_refused',
        description: popup,
      });
      expect(addEntry).toHaveBeenCalledTimes(1);
      const refused = addEntry.mock.calls[0][1];
      expect(refused).toMatchObject({
        type: 'automation',
        automationType: 'maze_refused',
        reason,
        characterName: 'DivinationWizard',
        abilityName: 'Maze',
      });
      expect(refused.description).toBe(desc);
    });
  });

  it('control: armed valid target keeps the paid lane verbatim — prepareSpellCast pays once, onExecute runs, zero refusals', async () => {
    resolveTarget.mockResolvedValue({ target: { name: 'Androsphinx 1' } });

    const { onExecute, setPopupHtml } = await gate(makeMaze());

    // The gate consults the SAME combat context + armed initiative target the
    // mazeHandler will use (this campaign, this caster) before deciding not to
    // refuse — pin the wiring, not just the outcome.
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(resolveTarget).toHaveBeenCalledWith(CAMPAIGN, 'DivinationWizard');
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
  });

  it('control: sorcerer unarmed Maze is refused before the metamagic queue (unlike sp079 deferred chooser)', async () => {
    const { onExecute, cfSetPending, setPopupHtml } = await gate(makeMaze(), { isSorcerer: true });

    expect(cfSetPending).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ automationType: 'maze_refused' }));
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1]).toMatchObject({ automationType: 'maze_refused', reason: 'no_target' });
  });
});
