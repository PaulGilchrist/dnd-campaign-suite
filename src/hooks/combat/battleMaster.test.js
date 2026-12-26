// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: hooks/combat — grant-side notification seam (NOT attack-post-processing consumption;
// that lives in attackPostProcessing.*.test.js). Module identity: battleMaster.js is the
// maneuver-SELECTION store reader + version-bump hook consumed by App.jsx (character-list
// memoization) and the name-scoped getKnownManeuvers seam consumed by
// attackPostProcessing.js's holder gate. Twin-surface convergence (gated :136 ruling —
// CONVERGE): the deprecated flat-4 getSuperiorityDice and the getKnownManeuvers twin
// lookup are RETIRED here — the ONE canonical reader (stored ?? getMaxSuperiorityDice
// level table) lives in combatSuperiorityUtils.js and drives the skill-check gate via
// targetResolution.js; getKnownManeuvers DELEGATES to that canonical reader (no second
// lookup in this module) — pinned verbatim below. The seam's absent-store default and
// holder-gate behavior are pinned END-TO-END by attackPostProcessing.superiorityGate.test.js
// (real, un-mocked module: cleared/absent legs require a length-0 return, holder leg a
// non-empty one), so this file does not re-pin them.
// Seams: grant/subscribe = runtime store (real, stateful — unmocked) → addStorageChangeListener
// → serial diff → version bump. No logging in this module (pure counter); turn-based mandate
// trivially satisfied (no timers, no wall-clock). Campaign pinned to test-campaign everywhere.
// Trim 2026-12-24 (falsification pass — each removed row passed even with the guard it
// named deleted): hook same-content-re-write row (setRuntimeValue's valuesEqual no-op
// suppresses the listener before the hook's serial guard — the unrelated-key row is the
// strong version of the same contract); hook no-BM-present row (a non-BM roster registers
// zero listeners regardless of the early-return guard — tautological given the serial's
// filter, which serial row 2 pins directly); getKnownManeuvers absent-store row (subsumed
// by the gate test's cleared/absent legs); isBattleMaster non-BM-class row (identical code
// path to the wrong-subclass row — the predicate never reads class.name). beforeEach no
// longer seeds BM2's selection so the serial row's "unwritten stores fall back to []" leg
// actually exercises the || [] branch (it previously read a seeded []).
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
    useBattleMasterSelectionVersion,
    battleMasterSelectionSerial,
    isBattleMaster,
    getKnownManeuvers,
    SELECTION_KEY,
} from './battleMaster.js';
import * as battleMasterModule from './battleMaster.js';
import { setRuntimeValue, clearRuntimeState } from '../runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';

const battleMaster = { name: 'BM', class: { name: 'Fighter', subclass: { name: 'Battle Master' } } };
const secondBattleMaster = { name: 'BM2', class: { name: 'Fighter', subclass: { name: 'Battle Master' } } };
const nonFighter = { name: 'Wizard', class: { name: 'Wizard', subclass: { name: 'Divination' } } };

beforeEach(() => {
    clearRuntimeState('BM');
    clearRuntimeState('BM2');
    clearRuntimeState('Wizard');
    setRuntimeValue('BM', SELECTION_KEY, [], CAMPAIGN);
    setRuntimeValue('Wizard', SELECTION_KEY, ['Trip Attack'], CAMPAIGN);
});

describe('isBattleMaster', () => {
    it.each([
        ['Battle Master subclass', battleMaster, true],
        ['other subclass on a Fighter-shaped sheet', { name: 'F', class: { name: 'Fighter', subclass: { name: 'Eldritch Knight' } } }, false],
        ['sheet with no class', { name: 'X' }, false],
        ['undefined', undefined, false],
    ])('accepts/rejects %s', (_label, character, expected) => {
        expect(isBattleMaster(character)).toBe(expected);
    });
});

describe('battleMasterSelectionSerial', () => {
    it.each([
        ['single Battle Master serializes selections as exact bytes', [battleMaster], 'BM:["Evasive Footwork"]'],
        ['non-Battle-Masters are omitted even with selections stored', [nonFighter], ''],
        ['multiple Battle Masters join with | and unwritten stores fall back to []',
            [battleMaster, secondBattleMaster], 'BM:["Evasive Footwork"]|BM2:[]'],
    ])('%s', (_label, characters, expected) => {
        setRuntimeValue('BM', SELECTION_KEY, ['Evasive Footwork'], CAMPAIGN);
        expect(battleMasterSelectionSerial(characters, CAMPAIGN)).toBe(expected);
    });
});

// Delegation-fidelity pin (gated :136 convergence): the seam must return the
// canonical reader's output VERBATIM — no second lookup, no transformation.
// The absent-store default ([] for an unwritten key) is NOT re-pinned here:
// attackPostProcessing.superiorityGate.test.js's cleared/absent legs prove it
// end-to-end through the real, un-mocked module (a non-array return would
// throw at attackPostProcessing.js's `.length === 0` holder gate).
describe('getKnownManeuvers — delegation seam', () => {
    it('returns the stored selection verbatim from the canonical reader', () => {
        setRuntimeValue('BM', SELECTION_KEY, ['Trip Attack', 'Feinting Attack'], CAMPAIGN);
        expect(getKnownManeuvers('BM', CAMPAIGN)).toEqual(['Trip Attack', 'Feinting Attack']);
    });
});

// battleMaster twin-surface convergence (gated :136 ruling): the flat-4
// getSuperiorityDice surface is RETIRED — its old pin ('unwritten store
// defaults to 4') is flipped into the retirement pin below. The dice max now
// comes ONLY from the canonical combatSuperiorityUtils reader (stored ??
// getMaxSuperiorityDice level table — never a guessed default): the reader
// itself is pinned in combatSuperiorityHandlerUtils.test.js (lv18 BM → 8,
// Superior Technique → 1, non-fighter → 0) and drives the skill-check gate
// in useLoggedDiceRollAttack.test.js's base lane.
describe('getSuperiorityDice — retired surface (converged onto combatSuperiorityUtils)', () => {
    it('battleMaster no longer exports the deprecated flat-4 reader', () => {
        expect(battleMasterModule.getSuperiorityDice).toBeUndefined();
    });
});

describe('useBattleMasterSelectionVersion', () => {
    // Row set = one row per distinct hook mechanism: positive bump; the serial
    // guard when a listener DOES fire (unrelated-key write — the strong form of
    // "content unchanged → no bump"; the same-content re-write form was removed
    // because the store's valuesEqual no-op never fires the listener, so that
    // row passed even with the serial guard deleted); multi-character listener
    // registration (second BM). The no-BM-present row was removed as
    // tautological — a non-BM roster registers zero listeners either way.
    it.each([
        ['bumps +1 when a Battle Master selection changes', [battleMaster], {}, 'BM', SELECTION_KEY, ['Evasive Footwork'], 1],
        ['silent when a listener fires but the serial is unchanged', [battleMaster], { BM: ['Evasive Footwork'] }, 'BM', 'superiorityDice', 3, 0],
        ['bumps +1 when the second of two Battle Masters changes', [battleMaster, secondBattleMaster], {}, 'BM2', SELECTION_KEY, ['Rally'], 1],
    ])('%s', (_label, characters, initialSelections, writeKey, writeKey2, value, expectedDelta) => {
        for (const [name, selections] of Object.entries(initialSelections)) {
            setRuntimeValue(name, SELECTION_KEY, selections, CAMPAIGN);
        }
        const { result } = renderHook(() => useBattleMasterSelectionVersion(characters, CAMPAIGN));
        const initial = result.current;

        act(() => {
            setRuntimeValue(writeKey, writeKey2, value, CAMPAIGN);
        });

        expect(result.current).toBe(initial + expectedDelta);
    });
});
