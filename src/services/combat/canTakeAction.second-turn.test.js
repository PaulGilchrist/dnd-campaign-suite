// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * LANE: canTakeAction.js turnLockDenial — CLA-360 (Second Turn) seam
 * (bug-turnlock-denies-holder-on-own-second-turn, owner ruling 2026-11-09:
 * the twin row IS the holder's extra turn — the holder and their companions
 * must pass the turn-lock while their `(Second Turn)` twin is active).
 * The activeHolderName value arrives from assertCanAct.js readActiveCreature
 * (the shared ST remap); the impure wrapper/audit sinks are pinned in
 * assertCanAct.second-turn.test.js, not re-derived here.
 * NON-ST faces (activeHolderName null) and the master-switch fast path are
 * owned by canTakeAction.test.js — no duplicate rows here.
 * Exact verdict bytes (#829).
 */
import { canTakeAction } from './canTakeAction.js';
import { spend, registerCompanion, hasBudget } from './turnState.js';

const ON = { mode: 'on', turnLock: true, actionEconomy: true };
const ALLOW = { allowed: true, reason: null };
const DENY = (reason, rule) => ({ allowed: false, reason, rule });

const TWIN = 'EvasiveFighter (Second Turn)';
const HOLDER = 'EvasiveFighter';

/** Explicit falsy defaults (#940) — mirrors canTakeAction.test.js ctx(). */
const ctx = (over = {}) => ({
    enforcement: { ...ON },
    creatureName: HOLDER,
    bucket: 'action',
    activeCreatureName: TWIN,
    activeHolderName: HOLDER,
    turnState: null,
    cannotAct: false,
    cannotActActions: false,
    cannotActReason: null,
    isAway: false,            // away deltas owned by canTakeAction.away.test.js
    hasBudget,
    ...over,
});

const spent = (name, bucket, state = {}) => spend(state, name, bucket).turnState;

describe('canTakeAction turn-lock × (Second Turn) seam (CLA-360)', () => {
    it.each([
        // ---- ST-seam allows (the twin is the holder's own turn) ----
        ['holder acts on the action bucket while their twin is active', {}, ALLOW],
        ['§18 D2 + ST seam: companion owned by the holder acts while the twin is active',
            { creatureName: 'Wolf 1', turnState: registerCompanion({}, 'Wolf 1', HOLDER) }, ALLOW],
        ['ST seam: holder with a spent action still pays economy, never turn-lock',
            { turnState: spent(HOLDER, 'action') }, DENY('No action left this turn.', 'actionEconomy')],
        // ---- ST-seam denials (exact reason bytes name the ACTING-ROW twin) ----
        ['a DIFFERENT creature is denied while the twin is active — copy names the twin row',
            { creatureName: 'ElderPaladin' },
            DENY(`It is ${TWIN}'s turn — ElderPaladin cannot act now.`, 'turnLock')],
        ['companion of a DIFFERENT owner is denied while the twin is active',
            { creatureName: 'Wolf 1', turnState: registerCompanion({}, 'Wolf 1', 'FeyRanger') },
            DENY(`It is ${TWIN}'s turn — Wolf 1 cannot act now.`, 'turnLock')],
    ])('%s', (title, over, expected) => {
        expect(canTakeAction(ctx(over)), title).toEqual(expected);
    });
});