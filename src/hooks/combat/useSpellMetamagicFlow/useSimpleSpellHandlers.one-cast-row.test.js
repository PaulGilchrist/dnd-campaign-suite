// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
// ONE canonical `spell` chronicle row per confirm commit
// (bug-animal-friendship-double-spell-cast-row, 2026-12-04; a8c248a0c law).
// Every Animal Friendship confirm landed TWO type:'spell' rows: the shared
// createConfirmHandler seam stamp PLUS the canonical full-description row the
// execution pipeline writes (runAnimalFriendship → onExecute → executeSpellCast
// → logGenericSpellCast, execution/index.js:871). Fix shape: the revivify
// options.deferCastLog opt-in vocabulary extended as options.castLogOwnedByExecution
// — the seam stamps NOTHING on execution-owned lanes. This file owns both halves:
// (1) the SEAM gate on the REAL useConfirmableFlow — a flagged paid confirm pays
// the slot, runs the runner, fires the rider and writes ZERO type:'spell' rows;
// an unflagged lane keeps the byte-identical single seam row (default unchanged);
// (2) the SPEC WIRING — animalFriendship/cureWounds/prismatic_spray (the runners
// that hand off to onExecute) carry castLogOwnedByExecution:true, while hex
// (logGenericSpellCast early-returns for it — the seam row is its ONLY row),
// revivify (deferCastLog twin) and the plain chooser lanes stay unflagged.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import spells2024 from '../../../../public/data/2024/spells.json';

// Automock every heavy runner dependency imported by useSimpleSpellHandlers
// (useSimpleSpellHandlers.animalFriendship.test.js template) — this test drives
// the REAL createConfirmHandler + the REAL spec loop, never the service bodies.
vi.mock('../../../services/automation/index.js');
vi.mock('../../../services/rules/features/faerieFireService.js');
vi.mock('../../../services/rules/features/healService.js');
vi.mock('../../../services/rules/features/foresightService.js');
vi.mock('../../../services/rules/features/holdMonsterService.js');
vi.mock('../../../services/rules/features/charmPersonService.js');
vi.mock('../../../services/rules/features/charmMonsterService.js');
vi.mock('../../../services/rules/features/banishmentService.js');
vi.mock('../../../services/rules/features/revivifyService.js');
vi.mock('../../../services/rules/features/healingWordService.js');
vi.mock('../../../services/automation/handlers/spells/polymorphService.js');
vi.mock('../../../services/rules/features/greaterRestorationService.js');
vi.mock('../../../services/rules/features/removeCurseService.js');
vi.mock('../../../services/rules/features/regenerateService.js');
vi.mock('../../../services/automation/handlers/buffs/trueSeeingHandler.js');
vi.mock('../../../services/automation/handlers/spells/windWalkHandler.js');
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: { slotConsumed: true } })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));
vi.mock('../../../services/rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

import { useConfirmableFlow } from '../useConfirmableFlow.js';
import { useSimpleSpellHandlers } from './useSimpleSpellHandlers.js';
import { addEntry } from '../../../services/ui/logService.js';
import { triggerPostCastRiderSaves } from '../../../services/rules/spells/postCastRiderService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'FixtureLandDruid';
const AF = spells2024.find(s => s.name === 'Animal Friendship');

function makePending() {
  return {
    spell: { ...AF },
    spellName: AF.name,
    spellLevel: AF.level,
    castingTime: AF.casting_time,
    range: AF.range,
    creatureTargets: ['Wolf'],
  };
}

function renderConfirmFlow(options) {
  const playerStats = {
    name: CASTER,
    class: { name: 'Druid' },
    level: 1,
    spellAbilities: { spell_slots_level_1: 4 },
  };
  const { result } = renderHook(() => useConfirmableFlow(playerStats, CAMPAIGN));
  const pending = makePending();
  act(() => { result.current.setPending('animalFriendship', pending); });
  const applyFn = vi.fn(async () => {});
  const confirm = result.current.createConfirmHandler('animalFriendship', applyFn, (p, sel) => sel, options);
  return { result, pending, applyFn, confirm };
}

describe('createConfirmHandler — options.castLogOwnedByExecution (one-canonical-row law)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('execution-owned lane: paid confirm pays the slot, runs the runner and the rider, stamps ZERO type:spell rows', async () => {
    const { result, pending, applyFn, confirm } = renderConfirmFlow({ castLogOwnedByExecution: true });

    let refusal;
    await act(async () => { refusal = await confirm(['Wolf']); });

    expect(refusal).toBeUndefined();
    expect(pending.slotConsumed).toBe(true);
    expect(applyFn).toHaveBeenCalledTimes(1);
    expect(result.current.getPending('animalFriendship')).toBeNull();
    // The rider seam is untouched by the log gate (CLA-033 opt-out lives in the runner).
    expect(triggerPostCastRiderSaves).toHaveBeenCalledTimes(1);
    // THE REGRESSION PIN: no seam twin — the canonical full-description row is
    // the execution pipeline's job (logGenericSpellCast, live-witnessed on the AF lane).
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('unflagged control lane: default behavior byte-identical — exactly ONE seam row', async () => {
    const { pending, applyFn, confirm } = renderConfirmFlow({});

    await act(async () => { await confirm(['Wolf']); });

    expect(applyFn).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: CASTER,
      targetName: 'Wolf',
      targets: ['Wolf'],
      spellName: 'Animal Friendship',
      spellLevel: 1,
    }));
    expect(pending.slotConsumed).toBe(true);
  });
});

describe('SIMPLE_SPELL_SPECS wiring — castLogOwnedByExecution on the onExecute hand-off runners', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function captureSpecOptions() {
    const optionsByName = {};
    // Pure factory (no React hooks inside — animalFriendship.test.js alias idiom).
    const buildHandlers = useSimpleSpellHandlers;
    buildHandlers({
      createConfirmHandler: (name, applyFn, getTargets, options) => {
        optionsByName[name] = options;
        return vi.fn();
      },
      createSkipHandler: () => vi.fn(),
      playerStats: { name: CASTER },
      campaignName: CAMPAIGN,
      setPopupHtml: vi.fn(),
      getPending: () => null,
      cfClearPending: vi.fn(),
      onExecute: vi.fn(),
      characters: [],
    });
    return optionsByName;
  }

  it('animalFriendship, cureWounds and prismatic_spray (onExecute hand-offs) carry the flag', () => {
    const options = captureSpecOptions();
    for (const spec of ['animalFriendship', 'cureWounds', 'prismatic_spray']) {
      expect(options[spec], spec).toEqual(expect.objectContaining({ castLogOwnedByExecution: true }));
    }
  });

  it('hex (logGenericSpellCast early-returns — seam row is its ONLY row), revivify (deferCastLog twin) and plain chooser lanes stay unflagged', () => {
    const options = captureSpecOptions();
    expect(options.hex).toEqual({ deferCastLog: false, castLogOwnedByExecution: false });
    expect(options.bless).toEqual({ deferCastLog: false, castLogOwnedByExecution: false });
    expect(options.revivify).toEqual({ deferCastLog: true, castLogOwnedByExecution: false });
  });
});
