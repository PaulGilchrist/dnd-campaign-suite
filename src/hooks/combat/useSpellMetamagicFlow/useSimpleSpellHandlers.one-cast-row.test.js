// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:22:07
// ONE canonical `spell` chronicle row per confirm commit (bug-animal-friendship-double-spell-cast-row,
// 2026-12-04; a8c248a0c law): every Animal Friendship confirm used to land TWO type:'spell' rows —
// the createConfirmHandler seam stamp PLUS the canonical full-description row the execution pipeline
// writes (runAnimalFriendship → onExecute → executeSpellCast → logGenericSpellCast). Fix shape: the
// revivify options.deferCastLog opt-in vocabulary extended as options.castLogOwnedByExecution — the
// seam stamps NOTHING on execution-owned lanes. This file owns the SEAM GATE A/B on the REAL
// useConfirmableFlow: a flagged paid confirm pays the slot, runs the runner, fires the rider and
// writes ZERO type:'spell' rows; the unflagged lane keeps its byte-identical single seam row
// (default unchanged — the contrast also pins that the gate never suppresses the default row).
// Owned elsewhere: WHICH specs carry the flag — useSimpleSpellHandlers.confirm-targets-sweep.test.js
// (all-spec census: the three onExecute hand-offs true, every other lane false); the deferCastLog
// twin's behavior — useSpellMetamagicFlow.revivifyRefusal.test.js (refusal → zero rows, success →
// exactly ONE deferred row) + special-paths.rollback.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import spells2024 from '../../../../public/data/2024/spells.json';

// Automock only useConfirmableFlow's own import chain (log sink, runtime store,
// spell preparation, post-cast riders) — this test drives the REAL confirm
// seam, never the runner/service bodies.
vi.mock('../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));
vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: { slotConsumed: true } })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));
vi.mock('../../../services/rules/spells/postCastRiderService.js', () => ({
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

import { useConfirmableFlow } from '../useConfirmableFlow.js';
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
    creatureTargets: ['Wolf'],
  };
}

function renderConfirmFlow(options) {
  const { result } = renderHook(() => useConfirmableFlow({ name: CASTER }, CAMPAIGN));
  const pending = makePending();
  act(() => { result.current.setPending('animalFriendship', pending); });
  const applyFn = vi.fn(async () => {});
  const confirm = result.current.createConfirmHandler('animalFriendship', applyFn, (p, sel) => sel, options);
  return { result, pending, applyFn, confirm };
}

// The A/B contrast IS the regression pin: one lane, one option flag, and the
// seam-row census is the only difference.
const LANE_ROWS = [
  {
    label: 'execution-owned lane (castLogOwnedByExecution: true)',
    options: { castLogOwnedByExecution: true },
    // The canonical full-description row is the execution pipeline's job
    // (logGenericSpellCast, live-witnessed on the AF lane) — no seam twin.
    seamRows: 0,
  },
  {
    label: 'unflagged control lane (default)',
    options: {},
    seamRows: 1,
  },
];

describe('createConfirmHandler — options.castLogOwnedByExecution (one-canonical-row law)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(LANE_ROWS)('$label: paid confirm pays the slot, runs the runner and the rider, stamps $seamRows type:spell seam row(s)', async ({ options, seamRows }) => {
    const { result, pending, applyFn, confirm } = renderConfirmFlow(options);

    let refusal;
    await act(async () => { refusal = await confirm(['Wolf']); });

    expect(refusal).toBeUndefined();
    expect(pending.slotConsumed).toBe(true);
    expect(applyFn).toHaveBeenCalledTimes(1);
    expect(result.current.getPending('animalFriendship')).toBeNull();
    // The rider seam is untouched by the log gate (CLA-033 opt-out lives in the runner).
    expect(triggerPostCastRiderSaves).toHaveBeenCalledTimes(1);
    // THE REGRESSION PIN: the log gate suppresses ONLY the seam row — the
    // flagged lane lands no seam twin, the default lane its single row.
    expect(addEntry).toHaveBeenCalledTimes(seamRows);
    if (seamRows === 1) {
      // The default 'pre' seam row: picker truth stamped byte-identically.
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'spell',
        characterName: CASTER,
        targetName: 'Wolf',
        targets: ['Wolf'],
        spellName: 'Animal Friendship',
        spellLevel: 1,
      }));
    }
  });
});