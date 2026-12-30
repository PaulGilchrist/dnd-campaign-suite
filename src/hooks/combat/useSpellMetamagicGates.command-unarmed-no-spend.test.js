// bug-command-no-target-silent-slot-consumption (SP-080 family extension) —
// Command's choice modal (Approach/Drop/Flee/Grovel/Halt) is NOT a target
// picker: the armed initiative Target is the only target seam, and
// commandHandler resolves exactly that via targetResolver.resolveTarget and
// refuses unarmed casts with its own copy ("No target selected. Command has no
// effect."). Before the fix the unarmed cast PAID the slot + wrote the phantom
// cast row + fired the hidden-state reveal seam at modal open (pay-no-effect
// leak, §CLA-208), then CommandModal DISCARDED the handler's refusal popup —
// the player lost a slot for a spell with no effect and zero feedback.
// gateMetamagic now resolves the exact same armed target the handler will use
// (getCombatContext + targetResolver.resolveTarget) and refuses UNPAID in
// every unresolvable branch — no creatures in combat, no armed target, armed
// target no longer in combat — before prepareSpellCast/consumeMaterial/
// onExecute (no slot, no phantom cast row, no cast hand-off). The disk Command
// rows carry NO automation block on EITHER ruleset (name-side isCommandSpell
// match — the SP-080 5e-case twin; the 5e row differs only in casting_time).
// Refusal face: automation_info popup carrying the HANDLER'S OWN copy plus one
// `command_refused` automation log ending "Nothing spent." An armed valid
// target keeps the paid lane verbatim (wiring pinned: the gate consults THIS
// campaign + caster). Shared no-spend family pattern (twin:
// sp080-maze-no-target-no-spend): fixtures mirror public/data/2024/spells.json,
// table-drive cases, one gate() helper, paid-lane control.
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

function makeRogue() {
  return {
    name: 'AasimarTest',
    class: { name: 'Rogue' },
    level: 20,
    spellAbilities: { spell_slots_level_1: 4, saveDc: 14 },
  };
}

// Fixture mirrors public/data/2024/spells.json Command (lv1, Action, 60 feet,
// WIS save). The disk row carries NO automation block on EITHER ruleset — the
// table's 5e case pins that name-side shape (the 2014 row differs only in
// casting_time '1 action').
function makeCommand(overrides = {}) {
  return {
    name: 'Command',
    level: 1,
    casting_time: 'Action',
    range: '60 feet',
    dc: { dc_type: 'WIS', dc_success: 'none' },
    ...overrides,
  };
}

async function gate(spell, { isSorcerer = false } = {}) {
  const playerStats = makeRogue();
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

describe('Command unarmed cast — refused unpaid before any payment lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Snapshot semantics of the real prepareSpellCast (used by the paid-lane control).
    prepareSpellCast.mockImplementation(async (spell, passedCtx) => ({
      modifiedSpell: { ...spell },
      metaCtx: { ...passedCtx, slotConsumed: true },
      slotConsumed: true,
    }));
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'AasimarTest' }, { name: 'Goblin 1' }] });
    resolveTarget.mockResolvedValue(null);
  });

  const REFUSAL_CASES = [
    {
      name: 'no armed initiative target',
      resolved: null,
      popup: 'No target selected. Command has no effect.',
      reason: 'no_target',
      desc: 'Command refused: no target selected. Nothing spent.',
    },
    {
      name: 'no creatures in combat',
      combat: { creatures: [] },
      resolved: null,
      popup: 'No creatures in combat. Command has no effect.',
      reason: 'no_creatures',
      desc: 'Command refused: no creatures in combat. Nothing spent.',
    },
    {
      name: 'armed target no longer in combat',
      resolved: { target: { name: 'Goblin 2' } },
      popup: 'Target "Goblin 2" not found in combat. Command has no effect.',
      reason: 'no_target',
      desc: 'Command refused: target "Goblin 2" not found in combat. Nothing spent.',
    },
    {
      // The 2014/5e disk row carries no automation block (neither does the 2024
      // row) — isCommandSpell's name-side match must gate it identically (a
      // name-side-only regression would reopen the pay-no-effect hole while
      // every other case stayed green).
      name: '2014/5e disk row (name-side match, no automation block)',
      spell: { name: 'Command', level: 1, casting_time: '1 action', range: '60 feet', dc: { dc_type: 'WIS', dc_success: 'none' } },
      resolved: null,
      popup: 'No target selected. Command has no effect.',
      reason: 'no_target',
      desc: 'Command refused: no target selected. Nothing spent.',
    },
  ];

  describe.each(REFUSAL_CASES)('$name — refuse face verbatim, nothing spent', ({ combat, resolved, popup, reason, desc, spell }) => {
    it('spends nothing (no slot, no material, no cast hand-off) and emits the handler refusal face', async () => {
      if (combat) getCombatContext.mockResolvedValue(combat);
      resolveTarget.mockResolvedValue(resolved);

      const { onExecute, setPopupHtml } = await gate(spell ?? makeCommand());

      expect(prepareSpellCast).not.toHaveBeenCalled();
      expect(consumeMaterial).not.toHaveBeenCalled();
      expect(onExecute).not.toHaveBeenCalled();

      // The popup carries the HANDLER'S OWN refusal copy verbatim
      // (commandHandler.js: 'No target selected. Command has no effect.').
      expect(setPopupHtml).toHaveBeenCalledWith({
        type: 'automation_info',
        name: 'Command',
        automationType: 'command_refused',
        description: popup,
      });
      expect(addEntry).toHaveBeenCalledTimes(1);
      const refused = addEntry.mock.calls[0][1];
      expect(refused).toMatchObject({
        type: 'automation',
        automationType: 'command_refused',
        reason,
        characterName: 'AasimarTest',
        abilityName: 'Command',
      });
      expect(refused.description).toBe(desc);
    });
  });

  it('control: armed valid target keeps the paid lane verbatim — prepareSpellCast pays once, onExecute runs, zero refusals', async () => {
    resolveTarget.mockResolvedValue({ target: { name: 'Goblin 1' } });

    const { onExecute, setPopupHtml } = await gate(makeCommand());

    // The gate consults the SAME combat context + armed initiative target the
    // commandHandler will use (this campaign, this caster) before deciding not
    // to refuse — pin the wiring, not just the outcome.
    expect(getCombatContext).toHaveBeenCalledWith(CAMPAIGN);
    expect(resolveTarget).toHaveBeenCalledWith(CAMPAIGN, 'AasimarTest');
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
    expect(setPopupHtml).not.toHaveBeenCalled();
  });

  it('control: sorcerer unarmed Command is refused before the metamagic queue', async () => {
    const { onExecute, cfSetPending, setPopupHtml } = await gate(makeCommand(), { isSorcerer: true });

    expect(cfSetPending).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({ automationType: 'command_refused' }));
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1]).toMatchObject({ automationType: 'command_refused', reason: 'no_target' });
  });
});