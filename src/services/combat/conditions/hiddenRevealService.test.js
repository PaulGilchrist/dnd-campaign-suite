// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
/* ------------------------------------------------------------------ */
/*  S302 — hiddenRevealService: the event-driven reveal seams (attack  */
/*  / spell-cast / damage-taken END the hidden state). Faces:          */
/*   - the 2014 hidden-te leg (filter the bucket; evict-to-delete when */
/*     the bucket empties).                                            */
/*   - the 2024 Hide-granted Invisible leg (the Hide buff is the marker */
/*     — removed WITH the bare 'invisible' condition).                 */
/*   - the POSITIVE-MARKER gate: spell Invisibility / Greater           */
/*     Invisibility (no Hide marker) are NEVER touched by these seams.  */
/*   - S306: the blessed hider — marker + Blessing of the Trickster     */
/*     coexist; the seam fires on the marker and the blessing row       */
/*     survives; the bare effect key alone never opens the gate.        */
/*   - the damage>0 guard + the not-hidden no-op (zero writes, zero    */
/*     logs) + the per-seam log reason.                                */
/*                                                                     */
/*  NO TIMERS — every seam fires only on its named game event.         */
/*  Campaign lockdown: test-campaign.                                   */
/* ------------------------------------------------------------------ */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
}));
vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import {
    revealHiddenOnAttackRoll,
    revealHiddenOnSpellCast,
    revealHiddenOnDamageTaken,
} from './hiddenRevealService.js';

const CAMPAIGN = 'test-campaign';
const ROGUE = 'HalfElfRogue';
const HIDE_BUFF = { name: 'Hide', effect: 'advantage_on_stealth' };

function seedStore({ targetEffects = null, activeBuffs = null, activeConditions = null } = {}) {
    getRuntimeValue.mockImplementation((charKey, key) => {
        if (charKey === 'campaign' && key === 'targetEffects') return targetEffects;
        if (key === 'activeBuffs') return activeBuffs;
        if (key === 'activeConditions') return activeConditions;
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    seedStore();
});

describe('the 2014 hidden-te leg', () => {
    it('an attack roll removes the hidden te rows (survivors keep the bucket) and logs the reason', () => {
        seedStore({
            targetEffects: [
                { target: ROGUE, effect: 'hidden', source: 'Hide', observers: ['Goblin 1'] },
                { target: ROGUE, effect: 'disadvantage_next_attack', source: 'Sneak Attack' },
            ],
        });
        const result = revealHiddenOnAttackRoll(ROGUE, CAMPAIGN);
        expect(result).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
            { target: ROGUE, effect: 'disadvantage_next_attack', source: 'Sneak Attack' },
        ], CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            type: 'condition',
            action: 'removed',
            characterName: ROGUE,
            condition: 'Hidden',
            reason: 'Hidden ends (made an attack roll)',
        }));
    });

    it('evicts the bucket outright (deleteRuntimeKey) when the hidden row was the only one', () => {
        seedStore({ targetEffects: [{ target: ROGUE, effect: 'hidden', source: 'Hide' }] });
        const result = revealHiddenOnSpellCast(ROGUE, CAMPAIGN);
        expect(result).toBe(true);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            reason: 'Hidden ends (cast a spell)',
        }));
    });

    it('the damage seam removes the hidden te and logs the damage reason', () => {
        seedStore({ targetEffects: [{ target: ROGUE, effect: 'hidden', source: 'Hide' }] });
        const result = revealHiddenOnDamageTaken(CAMPAIGN, ROGUE, 7);
        expect(result).toBe(true);
        expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            reason: 'Hidden ends (took damage)',
        }));
    });
});

describe('the 2024 Hide-granted Invisible leg', () => {
    it('removes the Hide buff AND the bare invisible condition, keeping other conditions', () => {
        seedStore({ activeBuffs: [HIDE_BUFF], activeConditions: ['invisible', 'fatigued'] });
        const result = revealHiddenOnAttackRoll(ROGUE, CAMPAIGN);
        expect(result).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeBuffs', [], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeConditions', ['fatigued'], CAMPAIGN);
    });

    it('leaves the condition bucket untouched when no invisible condition is present', () => {
        seedStore({ activeBuffs: [HIDE_BUFF], activeConditions: ['fatigued'] });
        const result = revealHiddenOnAttackRoll(ROGUE, CAMPAIGN);
        expect(result).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeBuffs', [], CAMPAIGN);
        expect(setRuntimeValue).not.toHaveBeenCalledWith(ROGUE, 'activeConditions', expect.anything(), CAMPAIGN);
    });
});

describe('the positive-marker gate — spell / GI invisibility is NEVER touched', () => {
    it('a spell Invisibility (no Hide marker) survives every seam — zero writes, zero logs', () => {
        seedStore({
            activeBuffs: [{ name: 'Invisibility', effect: 'invisible' }],
            activeConditions: ['invisible'],
            targetEffects: [{ target: ROGUE, effect: 'invisible', source: 'Invisibility' }],
        });
        expect(revealHiddenOnAttackRoll(ROGUE, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnDamageTaken(CAMPAIGN, ROGUE, 7)).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('Greater Invisibility (which does NOT end on a hostile action) survives every seam', () => {
        seedStore({
            activeBuffs: [{ name: 'GreaterInvisibility', effect: 'invisible' }],
            activeConditions: ['invisible'],
        });
        expect(revealHiddenOnAttackRoll(ROGUE, CAMPAIGN)).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

// S306 — the blessed hider: the grant side now ALWAYS stamps the Hide reveal
// marker (withHideStealthMarker merges instead of dropping), so these pins
// prove the seam side of the same contract — the marker fires the leg WITH
// the blessing row coexisting, and the bare effect key alone (a blessing
// without the marker) NEVER opens the gate.
describe('S306 — the blessed hider (Blessing of the Trickster × Hide marker)', () => {
    const BLESSING = { name: 'Blessing of the Trickster', effect: 'advantage_on_stealth', duration: 'long_rest' };

    it('blessing + Hide marker: the seam fires on the marker and the blessing row SURVIVES (merge semantics on the removal side)', () => {
        seedStore({ activeBuffs: [BLESSING, HIDE_BUFF], activeConditions: ['invisible'] });
        expect(revealHiddenOnAttackRoll(ROGUE, CAMPAIGN)).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeBuffs', [BLESSING], CAMPAIGN);
        expect(setRuntimeValue).toHaveBeenCalledWith(ROGUE, 'activeConditions', [], CAMPAIGN);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
            reason: 'Hidden ends (made an attack roll)',
        }));
    });

    it('a blessing WITHOUT the Hide marker never opens the gate — the effect key alone is not the marker (zero writes, zero logs)', () => {
        seedStore({
            activeBuffs: [BLESSING],
            activeConditions: ['invisible'],
        });
        expect(revealHiddenOnAttackRoll(ROGUE, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnSpellCast(ROGUE, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnDamageTaken(CAMPAIGN, ROGUE, 7)).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

describe('the not-hidden no-op + the damage guard', () => {
    it('a creature with no hidden state is a zero-write, zero-log no-op', () => {
        seedStore({ targetEffects: null, activeBuffs: null, activeConditions: null });
        expect(revealHiddenOnAttackRoll(ROGUE, CAMPAIGN)).toBe(false);
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('zero damage never reveals (the damage>0 guard) even when hidden', () => {
        seedStore({ targetEffects: [{ target: ROGUE, effect: 'hidden', source: 'Hide' }] });
        expect(revealHiddenOnDamageTaken(CAMPAIGN, ROGUE, 0)).toBe(false);
        expect(deleteRuntimeKey).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a missing creature name is a safe no-op', () => {
        expect(revealHiddenOnAttackRoll(null, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnSpellCast(undefined, CAMPAIGN)).toBe(false);
        expect(revealHiddenOnDamageTaken(CAMPAIGN, null, 5)).toBe(false);
    });
});
